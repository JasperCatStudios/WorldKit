import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { cardNamed } from './who.js';
import { beatsOfMessage, MESSAGE_RENDERED_EVENT } from './beats.js';
import { justPutBack } from './swipe-settle.js';
import { LOG_PREFIX, debugLog, PRODUCT_NAME } from './constants.js';
import { genderOfFace, genderOfName } from './default-portraits.js';
import { alltalkReady, alltalkVoices, speakWith, stopSpeech, speechTable, speechInline, isLineSaved } from './alltalk.js';
import { toneAt } from './tts-text.js';
import { engineOf, elevenReady, elevenVoices } from './tts-engines.js';

/**
 * A voice per character (fork), spoken through AllTalk, Chatterbox or ElevenLabs directly.
 *
 * A character's voice is a voice file chosen on their page and kept on their record. Speakers
 * with no card are read in a generic voice for their gender, the player in their own, and
 * anything else in the default - all chosen in the Voices settings.
 *
 * What happens here is who says what. A reply is read by beat: each tagged line goes to its
 * speaker's voice. Only "quoted" speech and (thoughts) are read; actions and description never.
 * Nothing in SillyTavern's own TTS is used, so it can stay off.
 */

/** Settings keys holding the voice file for people who have no card of their own. */
export const VOICE_KEYS = {
    female: 'ttsVoiceFemale',
    male: 'ttsVoiceMale',
    default: 'ttsVoiceDefault',
    player: 'ttsVoicePlayer',
};

/** Whether voices are switched on. Off is the default, and then nothing here speaks or complains. */
export function ttsEnabled() {
    return !!getSettings().ttsEnabled;
}

/** Whether the voice engine answers, and if not, why in one sentence. */
export async function ttsStatus() {
    const engine = engineOf();
    if (engine === 'elevenlabs') {
        return await elevenReady()
            ? { ready: true, reason: '' }
            : { ready: false, reason: 'ElevenLabs gave no voices. The key is set in the SillyTavern TTS extension panel (choose ElevenLabs there once). Reload the page after adding it, and check the server console.' };
    }
    if (!await alltalkReady()) {
        return { ready: false, reason: `${engine === 'chatterbox' ? 'Chatterbox' : 'AllTalk'} is not answering. Check its address under Voices in the Modules or Writing Rules settings, and that it is running.` };
    }
    return { ready: true, reason: '' };
}

/** The voices the chosen engine offers, as { value, label }. */
let voicesAsked = null;
/** The next picker asks the server again: its address was changed. */
export function forgetVoices() { voicesAsked = null; }
/**
 * The voices on offer. Asked once for a little while: every redraw of a page with voice pickers
 * (two on Appearance alone) asked the voice server again.
 */
export async function voiceChoices() {
    const engine = engineOf();
    if (voicesAsked && voicesAsked.engine === engine && Date.now() - voicesAsked.at < 30000) return voicesAsked.list;
    const list = (async () => {
        if (engine === 'elevenlabs') return elevenVoices();
        return (await alltalkVoices()).map(v => ({ value: v, label: v }));
    })();
    voicesAsked = { engine, at: Date.now(), list };
    // A failed or empty answer is not kept: the next picker asks again.
    list.then((v) => { if (!v?.length && voicesAsked?.list === list) voicesAsked = null; }, () => { if (voicesAsked?.list === list) voicesAsked = null; });
    return list;
}

/**
 * What in a beat is spoken: the words inside "quotes", and (thoughts) in parentheses.
 *
 * Nothing else. Actions, description and stage directions are never read, whoever's
 * paragraph they are in.
 *
 * @param {object} beat
 * @returns {{ text: string, thought: boolean }[]} In reading order.
 */
export function spokenSegments(beat) {
    const text = String(beat.text ?? '');
    const out = [];
    const table = speechTable();
    const inline = speechInline();
    // Delivery marked in the page itself: the display regexes leave data-tone on what they restyle.
    const marked = [...(beat.element?.querySelectorAll?.('[data-tone]') || [])]
        .map(node => ({ tone: String(node.getAttribute('data-tone') || '').toLowerCase(), text: String(node.textContent ?? '') }))
        .filter(node => node.tone && node.text);
    const regex = /"([^"]+)"|“([^”]+)”|«([^»]+)»|\(([^)]+)\)/g;
    for (const m of text.matchAll(regex)) {
        const thought = m[4] !== undefined;
        const spoken = String(m[1] ?? m[2] ?? m[3] ?? m[4]).trim();
        if (!spoken) continue;
        // Tags still in the text (no display regex), else the page's marks.
        const tone = toneAt(text, m.index, table, inline) || (marked.find(node => node.text.includes(spoken))?.tone ?? '');
        out.push({ text: spoken, thought, tone });
    }
    // Some renderers drop the quote marks and keep only a <q> element.
    if (!out.length && beat.element?.querySelectorAll) {
        for (const q of beat.element.querySelectorAll('q')) {
            const spoken = String(q.textContent ?? '').replace(/^["“]|["”]$/g, '').trim();
            if (spoken) out.push({ text: spoken, thought: false });
        }
    }
    return out;
}

/** The voice file for somebody, by their record; '' when none is set. */
function recordVoice(name) {
    const char = cardNamed(name);
    return String(char?.ttsVoice || '').trim();
}

/** Which voice file reads a beat, or '' when it is not to be read. */
function voiceForBeat(beat) {
    const settings = getSettings();
    const fallback = String(settings[VOICE_KEYS.default] || '').trim();
    if (beat.isNarration) return settings.ttsSpeakNarration ? fallback : '';
    if (beat.isPersona) return String(settings[VOICE_KEYS.player] || '').trim() || fallback;

    const own = recordVoice(beat.speaker);
    if (own) return own;
    // A stranger: the generic voice for their gender - their face, else what their name says.
    const src = beat.avatars?.[0]?.getAttribute?.('src') || '';
    const gender = genderOfFace(src) || genderOfName(beat.speaker || '');
    return String(settings[VOICE_KEYS[gender]] || '').trim() || fallback;
}

/**
 * Reads one rendered message aloud, a voice per speaker.
 *
 * @param {HTMLElement} mesEl A `.mes` from the chat.
 * @returns {Promise<number>} How many pieces were queued.
 */
export async function speakMessage(mesEl) {
    if (!ttsEnabled()) return 0;
    const status = await ttsStatus();
    if (!status.ready) {
        toastr.info(status.reason, PRODUCT_NAME);
        return 0;
    }
    stopSpeech();

    let queued = 0;
    for (const beat of beatsOfMessage(mesEl)) queued += queueBeat(beat);
    if (!queued) toastr.info('Nothing to read: no "quoted" speech or (thoughts) with a voice set.', PRODUCT_NAME);
    debugLog(`Voices: queued ${queued} piece(s)`);
    return queued;
}

/** Queues the speech of one beat in its speaker's voice. Returns how many pieces were queued. */
function queueBeat(beat) {
    const settings = getSettings();
    const voice = voiceForBeat(beat);
    if (!voice) return 0;
    let queued = 0;
    for (const segment of spokenSegments(beat)) {
        if (segment.thought && !settings.ttsSpeakThoughts) continue;
        if (speakWith(voice, segment.text, { tone: segment.tone, who: beat.speaker || '' })) queued++;
    }
    return queued;
}

const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const unquoted = (text) => plain(text).replace(/^["\u201c\u00ab]+|["\u201d\u00bb]+$/g, '').trim();

/** The beat as one speaker's: in a paragraph with two portraits, a line belongs to the last portrait before it. */
function speakerBefore(beat, node) {
    if (!beat.ambiguous) return beat;
    const lead = beat.avatars.filter(a => a.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1) || beat.avatars[0];
    return { ...beat, avatars: [lead], speaker: lead.dataset.charName || null, isPersona: lead.dataset.persona === 'true' };
}

/**
 * Every spoken line of a message: each "quote" in a speaker's paragraph, where its button goes, and how it is said. A paragraph
 * whose quotes are not marked in the page gets one entry at its end for all of its speech.
 * @returns {{ after: Element|null, host: Element, beat: object, pieces: { text: string, tone: string }[] }[]}
 */
function linesOf(mesEl) {
    const lines = [];
    for (const beat of beatsOfMessage(mesEl)) {
        if (beat.isNarration && !getSettings().ttsSpeakNarration) continue;
        const speech = spokenSegments(beat).filter(s => !s.thought);
        if (!speech.length) continue;
        const quotes = [...beat.element.querySelectorAll('q')].filter(q => !q.parentElement.closest('q') && unquoted(q.textContent));
        if (!quotes.length) {
            const words = beat.element.querySelector('.sillynpc-speech-text') || beat.element;
            lines.push({ after: null, host: words, beat, pieces: speech.map(s => ({ text: s.text, tone: s.tone || '' })) });
            continue;
        }
        const left = [...speech];
        for (const q of quotes) {
            const text = unquoted(q.textContent);
            // The same words twice in a paragraph: taken in order.
            const at = left.findIndex(s => plain(s.text) === text);
            const tone = (at >= 0 ? left.splice(at, 1)[0].tone : q.closest('[data-tone]')?.getAttribute('data-tone')) || '';
            // Outside a styled delivery ([whisper] and so on), so the button does not whisper too.
            const styled = q.closest('[data-tone]');
            const after = styled && beat.element.contains(styled) && styled !== beat.element && styled.querySelectorAll('q').length === 1 ? styled : q;
            lines.push({ after, host: after.parentElement, beat: speakerBefore(beat, q), pieces: [{ text, tone }] });
        }
    }
    return lines;
}

/** Reads one spoken line, or stops it when it is already being read. Audio made before is replayed (see tts-cache.js), at no cost. */
async function readLine(btn, line) {
    const busy = btn.classList.contains('is-reading');
    stopSpeech();
    if (busy) return;
    const mark = (on) => btn.classList.toggle('is-reading', on);
    mark(true);
    const status = await ttsStatus();
    if (!status.ready) {
        toastr.info(status.reason, PRODUCT_NAME);
        mark(false);
        return;
    }
    const voice = voiceForBeat(line.beat);
    let left = 0;
    for (const piece of line.pieces) {
        if (speakWith(voice, piece.text, { tone: piece.tone, who: line.beat.speaker || '', onState: (state) => { if (state === 'done' && --left <= 0) mark(false); } })) left++;
    }
    if (left) return;
    mark(false);
    toastr.info(voice ? 'There is nothing to read in this line.' : `${line.beat.speaker || 'This line'} has no voice yet. Pick one on their Worldkit page, or a default voice in the Voices settings.`, PRODUCT_NAME);
}

/** A Read aloud button right after each spoken line. Drawn afresh each time, so none is doubled or left behind. */
function ensureLineButtons(mesEl) {
    if (!mesEl?.querySelectorAll) return;
    mesEl.querySelectorAll('.sillynpc-speak-line').forEach(b => b.remove());
    if (!ttsEnabled()) return;
    for (const line of linesOf(mesEl)) {
        const btn = document.createElement('span');
        btn.className = 'sillynpc-speak-line fa-solid fa-volume-low';
        btn.title = 'Read this line aloud';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'Read this line aloud');
        btn.tabIndex = 0;
        btn._line = line;
        const go = (e) => {
            e.stopPropagation();
            e.preventDefault();
            readLine(btn, line).catch(err => { btn.classList.remove('is-reading'); console.warn(LOG_PREFIX, 'Reading the line failed', err); });
        };
        btn.addEventListener('click', go);
        btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
        if (line.after) line.after.after(btn); else line.host.append(btn);
    }
    markSavedLines(mesEl);
}

/** Draws or removes the buttons on every message on screen: after voices are switched on or off. */
export function refreshSpeakButtons() {
    for (const mesEl of document.querySelectorAll('#chat .mes')) {
        if (!ttsEnabled()) mesEl.querySelector('.sillynpc-speak-btn')?.remove();
        ensureSpeakButton(mesEl);
        ensureLineButtons(mesEl);
    }
}

/**
 * Marks the buttons whose line is already saved (a fuller icon with a different tooltip), so you can see
 * which lines replay instantly. A line with several pieces counts as saved only when every piece is.
 */
async function markSavedLines(mesEl) {
    try {
        for (const btn of mesEl?.querySelectorAll?.('.sillynpc-speak-line') || []) {
            const { beat, pieces } = btn._line || {};
            if (!beat) continue;
            const voice = voiceForBeat(beat);
            let saved = Boolean(voice);
            for (const piece of pieces) {
                if (!saved) break;
                saved = await isLineSaved(voice, piece.text, piece.tone);
            }
            btn.classList.toggle('is-saved', saved);
            btn.classList.toggle('fa-volume-high', saved);
            btn.classList.toggle('fa-volume-low', !saved);
            btn.title = saved ? 'Read this line aloud (saved: plays at once)' : 'Read this line aloud';
        }
    } catch (err) {
        debugLog('Marking saved lines failed', err);
    }
}

/** Re-marks every message on screen, after a line was saved or the voice settings changed. */
function markAllSavedLines() {
    if (!ttsEnabled()) return;
    for (const mesEl of document.querySelectorAll('#chat .mes')) markSavedLines(mesEl);
}

/** Reads a line in somebody's voice, by name. For the phone and the games. `save: false` plays it without keeping the audio. */
export async function speakNamed(name, text, { save = true, tone = '', onState } = {}) {
    if (!ttsEnabled()) return false;
    const settings = getSettings();
    const voice = recordVoice(name) || String(settings[VOICE_KEYS.default] || '').trim();
    if (!voice) {
        toastr.info(`${name} has no voice yet. Pick one on their Worldkit page.`, PRODUCT_NAME);
        return false;
    }
    return speakWith(voice, text, { save, tone, who: name, onState });
}

/** Whether this person has a voice to read lines in (their own, or the default one). */
export function hasVoiceFor(name) {
    return Boolean(recordVoice(name) || String(getSettings()[VOICE_KEYS.default] || '').trim());
}

/** Reads one line in a voice file. For the test buttons. tone: a delivery tag to read it in (for engines that understand audio tags). */
export async function previewVoice(voice, line = 'This is what I sound like.', { tone = '' } = {}) {
    if (!ttsEnabled()) {
        toastr.info('Voices are switched off. Turn them on at the top of this page first.', PRODUCT_NAME, { preventDuplicates: true });
        return false;
    }
    const status = await ttsStatus();
    if (!status.ready) {
        toastr.info(status.reason, PRODUCT_NAME);
        return false;
    }
    if (!voice) {
        toastr.info('Pick a voice first.', PRODUCT_NAME);
        return false;
    }
    stopSpeech();
    return speakWith(voice, line, { tone });
}

/** A speaker button in the message toolbar: read this message, a voice per speaker. */
function ensureSpeakButton(mesEl) {
    const toolbar = mesEl?.querySelector?.('.extraMesButtons');
    if (!ttsEnabled() || !toolbar || toolbar.querySelector('.sillynpc-speak-btn')) return;

    const btn = document.createElement('div');
    btn.className = 'mes_button sillynpc-speak-btn fa-solid fa-comment-dots';
    btn.title = 'Read aloud, a voice per character';
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        speakMessage(mesEl).catch(err => console.warn(LOG_PREFIX, 'Reading the message failed', err));
    });
    toolbar.insertBefore(btn, toolbar.firstChild);
}

/** The last message read automatically, so a redraw does not read it again. */
let lastSpokenKey = '';
let generationEndedAt = 0;

function onMessageDecorated(mesEl) {
    ensureSpeakButton(mesEl);
    ensureLineButtons(mesEl);
    if (!ttsEnabled() || !getSettings().ttsAutoSpeak) return;
    try {
        const id = Number(mesEl?.getAttribute?.('mesid'));
        const chat = getContext()?.chat;
        if (!Array.isArray(chat) || id !== chat.length - 1) return;
        const message = chat[id];
        if (!message || message.is_user || message.is_system) return;

        // Same message, same text: a redraw. A swipe or an edit changes the text.
        const key = `${getContext().chatId}:${id}:${String(message.mes).length}:${String(message.mes).slice(-40)}`;
        if (key === lastSpokenKey) return;
        // Only a reply that has just arrived, not every message in a chat being loaded, nor the old reply after a swipe that failed.
        if (Date.now() - generationEndedAt > 15000 || justPutBack(id)) return;
        lastSpokenKey = key;
        speakMessage(mesEl).catch(err => console.warn(LOG_PREFIX, 'Reading the reply failed', err));
    } catch (err) {
        console.warn(LOG_PREFIX, 'Voice auto-read failed', err);
    }
}

/** Wires the events. Called once at start-up. */
export function initTts() {
    eventSource.on(event_types.GENERATION_ENDED, () => { generationEndedAt = Date.now(); });
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => { generationEndedAt = Date.now(); });
    eventSource.on(MESSAGE_RENDERED_EVENT, onMessageDecorated);
    document.addEventListener('worldkit-tts-saved', markAllSavedLines);
    eventSource.on(event_types.CHAT_CHANGED, () => {
        stopSpeech();
        // A reply that ended in the chat just left must not read the new chat's last message aloud.
        generationEndedAt = 0;
        lastSpokenKey = '';
    });
}
