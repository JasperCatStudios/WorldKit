import { getSettings } from './settings.js';
import { LOG_PREFIX, debugLog, PRODUCT_NAME } from './constants.js';
import { applyPhonetics, speechFor, cleanToneTable, inlineNames, chatterboxTable, CHATTERBOX_TONES, DEFAULT_TONE_TAGS } from './tts-text.js';
import { engineOf, engineReadsAudioTags, engineTakesTone, engineFingerprint, generateEleven, ENGINES } from './tts-engines.js';
import { getCached, putCached, hasCached } from './tts-cache.js';
import { contentKey } from './image-dedupe.js';
import { ELEVEN_TAGS } from './eleven-tags.js';

/** The delivery tags in force: the owner's table when they have edited it, else the starting one. */
export function toneTable(settings = getSettings()) {
    const own = cleanToneTable(settings.ttsToneTable);
    return Object.keys(own).length ? own : DEFAULT_TONE_TAGS;
}

/**
 * The table used to read a line aloud: the saved list on top of every tag Worldkit knows, so a known tag that is not in the
 * saved list is still understood (turned into the engine's audio tag, or dropped) instead of being spoken as a word.
 */
export function speechTable(settings = getSettings()) {
    const known = {};
    for (const t of ELEVEN_TAGS) known[t.name] = t.word;
    return { ...DEFAULT_TONE_TAGS, ...known, ...toneTable(settings) };
}

/** The standalone tag names for reading aloud (the same wider list). */
export function speechInline(settings = getSettings()) {
    return inlineNames(speechTable(settings), settings.deliveryInline);
}

/**
 * The tags a model is told it may use. While Chatterbox reads the lines and delivery is sent to it, only the ones it can act on;
 * otherwise the whole table. Tags already in a chat are still understood through toneTable and speechTable.
 */
export function offeredToneTable(settings = getSettings()) {
    const table = toneTable(settings);
    if (!settings.ttsEnabled || settings.ttsToneTags === false || !engineTakesTone(settings)) return table;
    return chatterboxTable(table, toneInline(settings));
}

/** The standalone (inline) delivery tags in force: pacing and reaction tags that have no closing tag. */
export function toneInline(settings = getSettings()) {
    return inlineNames(toneTable(settings), settings.deliveryInline);
}

/**
 * A small AllTalk client (fork).
 *
 * Worldkit speaks for itself instead of going through SillyTavern's TTS extension, so a
 * voice belongs to a character rather than to a name in somebody else's voice map, and
 * nothing in SillyTavern has to be changed. AllTalk is spoken to over its own HTTP
 * API: /api/ready, /api/voices and /api/tts-generate. The Chatterbox server answers the same
 * three, at its own address, and also takes the name of a delivery tag (`tone`).
 *
 * Playback is a queue of one: pieces are generated one ahead of the one playing, so a
 * speaker change is not a pause, and stopping clears everything.
 */

function base() {
    const settings = getSettings();
    const url = engineOf(settings) === 'chatterbox' ? settings.chatterboxUrl || 'http://localhost:8004' : settings.alltalkUrl || 'http://localhost:7851';
    return String(url).trim().replace(/\/+$/, '');
}

/** Whether the server answers. */
export async function alltalkReady() {
    try {
        const response = await fetch(`${base()}/api/ready`);
        return response.ok && String(await response.text()).trim() === 'Ready';
    } catch {
        return false;
    }
}

/** The voice files the server offers. */
export async function alltalkVoices() {
    try {
        const response = await fetch(`${base()}/api/voices`);
        if (!response.ok) return [];
        const data = await response.json();
        return Array.isArray(data?.voices) ? data.voices.map(String) : [];
    } catch (err) {
        console.warn(LOG_PREFIX, `${ENGINES[engineOf()]} voices unavailable`, err);
        return [];
    }
}

/** Generates one piece of speech with whichever engine is chosen, as a playable URL. */
async function generate(text, voice, tone) {
    const engine = engineOf();
    if (engine === 'elevenlabs') return generateEleven(text, voice);
    return generateAlltalk(text, voice, tone);
}

/** Generates one piece of speech through AllTalk or Chatterbox and returns it as a playable URL. */
async function generateAlltalk(text, voice, tone = '') {
    const settings = getSettings();
    const chatterbox = engineOf(settings) === 'chatterbox';
    const name = chatterbox ? 'Chatterbox' : 'AllTalk';
    const body = new URLSearchParams({
        text_input: text,
        text_filtering: 'standard',
        character_voice_gen: voice,
        narrator_enabled: 'false',
        narrator_voice_gen: voice,
        text_not_inside: 'character',
        language: String(settings.alltalkLanguage || 'en'),
        output_file_name: 'sillynpc_output',
        output_file_timestamp: 'true',
        autoplay: 'false',
        autoplay_volume: '0.8',
    });
    if (chatterbox && tone) body.set('tone', tone);
    const response = await fetch(`${base()}/api/tts-generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
        body,
    });
    if (chatterbox && response.status === 404) throw new Error(`Chatterbox has no voice called "${voice}". Pick one of its voices on the character's page or in the Voices settings.`);
    if (!response.ok) throw new Error(`${name} answered ${response.status}`);
    const data = await response.json();
    const path = String(data?.output_file_url || '');
    if (!path) throw new Error(`${name} returned no audio.`);
    // Version 1 returns a full address, version 2 a path on the server.
    const url = /^https?:/i.test(path) ? path : `${base()}${path}`;
    const audio = await fetch(url);
    if (!audio.ok) throw new Error(`Could not fetch the audio (${audio.status}).`);
    return await audio.blob();
}

/** @type {{ text: string, voice: string, key: string, tone: string, ready: Promise<Blob>|null, onState?: (state: 'playing'|'done') => void }[]} */
const queue = [];
let playing = false;
let current = null;
let epoch = 0;

/** The saved audio when this exact line in this exact voice was made before, else a new request (then saved, unless the line says not to). */
async function obtain(item) {
    const saved = await getCached(item.key);
    if (saved) {
        debugLog('Voice: replaying a saved line');
        return saved;
    }
    const blob = await generate(item.text, item.voice, item.tone);
    if (item.save !== false) putCached(item.key, blob).then(() => document.dispatchEvent(new Event('worldkit-tts-saved')));
    return blob;
}

/** Starts getting a piece in the background, once. */
function prepare(item) {
    if (!item.ready) {
        item.ready = obtain(item);
        item.ready.catch(() => { /* reported where it is awaited */ });
    }
    return item.ready;
}

/** Tells whoever asked for a line how far it is, and the page who is talking (a moving portrait moves its mouth). */
function report(item, state) {
    try { item.onState?.(state); } catch { /* the button may be gone */ }
    if (state === 'done' && !item.started) return;
    item.started = state === 'playing';
    document.dispatchEvent(new CustomEvent('worldkit-tts-talking', { detail: { who: item.who, talking: item.started } }));
}

async function pump() {
    if (playing) return;
    playing = true;
    const mine = epoch;
    try {
        while (queue.length && mine === epoch) {
            const item = queue.shift();
            // The next piece is made while this one plays.
            if (queue[0]) prepare(queue[0]);
            let url;
            try {
                url = URL.createObjectURL(await prepare(item));
            } catch (err) {
                console.warn(LOG_PREFIX, 'Speech failed', err);
                toastr.warning(`Voice could not be generated: ${err.message || err}`, PRODUCT_NAME, { preventDuplicates: true });
                report(item, 'done');
                continue;
            }
            if (mine !== epoch) { URL.revokeObjectURL(url); report(item, 'done'); break; }
            await new Promise((resolve) => {
                const audio = new Audio(url);
                current = audio;
                const done = () => { URL.revokeObjectURL(url); if (current === audio) current = null; resolve(); };
                audio.addEventListener('ended', done, { once: true });
                audio.addEventListener('error', done, { once: true });
                audio.play().then(() => { if (current === audio) report(item, 'playing'); }, done);
            });
            report(item, 'done');
        }
    } finally {
        playing = false;
        // Something was queued after this run was told to stop.
        if (queue.length) pump();
    }
}

/** What would be sent to the engine for a line, and the key its audio is saved under; null when there is nothing to say. */
function lineFor(voice, text, tone = '') {
    const settings = getSettings();
    const said = applyPhonetics(String(text ?? ''), settings.characters || []);
    const spoken = speechFor(said, {
        tone,
        table: speechTable(settings),
        inline: speechInline(settings),
        audioTags: settings.ttsToneTags !== false && engineReadsAudioTags(settings),
    }).trim();
    if (!spoken || !voice) return null;
    // Chatterbox is told the tag beside the words, so the tag is part of what makes its audio different.
    const asked = String(tone || '').toLowerCase();
    const told = settings.ttsToneTags !== false && engineTakesTone(settings) && CHATTERBOX_TONES.includes(asked) ? asked : '';
    return { spoken, tone: told, key: contentKey(`${engineFingerprint(settings)}|${voice}|${told ? `${told}|` : ''}${spoken}`) };
}

/** Whether this line in this voice is already saved, so pressing its button plays it at no cost. */
export async function isLineSaved(voice, text, tone = '') {
    const line = lineFor(voice, text, tone);
    return line ? hasCached(line.key) : false;
}

/**
 * Queues text to be read in a voice file. Returns false when there is nothing to read. `save: false` plays it without keeping the audio.
 * `who` is the speaker's name; `onState` hears 'playing' when the sound starts and 'done' once it ended, failed or was stopped.
 */
export function speakWith(voice, text, { tone = '', save = true, who = '', onState } = {}) {
    const settings = getSettings();
    if (!settings.ttsEnabled) return false;
    // Names are said the way their cards spell them out; delivery tags become the engine's audio
    // tag (Eleven v3) or vanish (everything else). Closing tags never reach an engine.
    const line = lineFor(voice, text, tone);
    if (!line) return false;
    const { spoken, key } = line;
    queue.push({ text: spoken, voice, key, tone: line.tone, ready: null, save, who, onState });
    debugLog(`Voice queued ${spoken.length} characters in ${voice}`);
    pump();
    return true;
}

/** Stops what is playing and empties the queue. */
export function stopSpeech() {
    epoch++;
    for (const item of queue.splice(0)) report(item, 'done');
    if (current) {
        const audio = current;
        current = null;
        try { audio.pause(); } catch { /* already gone */ }
        // A paused clip never ends on its own; this lets the queue move on and clean up.
        audio.dispatchEvent(new Event('ended'));
    }
}
