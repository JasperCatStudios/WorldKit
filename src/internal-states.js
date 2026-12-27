import { statesBudget } from './reader-core.js';
import { isCurrentReply, queueAfterReply } from './after-reply.js';
import { hasReadableText } from './message-content.js';
import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { saveChatDebounced, substituteParams } from '../../../../../script.js';
import { DOMPurify } from '../../../../../lib.js';
import { getRegexedString, regex_placement } from '../../../regex/engine.js';
import { getSettings } from './settings.js';
import { placeWritingPrompt } from './prompt-slot.js';
import { MESSAGE_RENDERED_EVENT } from './beats.js';
import { onSwipe } from './swipe-settle.js';
import { LOG_PREFIX, debugLog, PRODUCT_NAME } from './constants.js';
import { dressWithTheme } from './tracker-theme-setting.js';
import { requestOnConnection, isNoApi } from './connections.js';
import { THEME_PLAIN, dressDefault } from './tracker-themes.js';
import { tidyStatesHtml } from './internal-states-format.js';
import { hideTextCopy, showTextCopy } from './tracker-text-copy.js';
import { partsOff, nothingKept, promptWithoutParts, blockWithoutParts, groundTruth } from './states-sections-core.js';
import { LOCATIONS_RULE, LOCATIONS_SECTION, statesTrackPlaces, exploreTracksPlaces, placesOf, readingPlaces } from './npc-locations-core.js';

/**
 * The preset's Internal States, kept outside the story (fork).
 *
 * The Mimostein preset asks the story model to end every reply with a hidden block - agendas,
 * locations, bonds, thoughts, body scale, Chekhov's Gun, a GM notebook, world sim - and
 * relies on regexes to dress it and to strip old ones from the prompt.
 *
 * Four modes:
 *   inline - nothing happens here. The preset's own prompt makes the story model write the
 *            block in the reply and the preset's regexes handle it, as before.
 *   after  - a second request, on a connection of your choosing, reads the finished reply
 *            and writes the block. It is kept on the message's metadata, never in its text,
 *            and shown in its own section under the reply with the preset's display regexes
 *            applied. The story model is told the last known state instead of writing it.
 *   manual - a separate request runs only from the Update button under a reply.
 *   off    - nothing.
 *
 * Only display regexes run on it (the ones flagged Markdown only). The preset's stripping
 * regexes would delete the block they are meant to dress.
 *
 * Bonds are no longer part of it. Blocks written long ago may still carry a BONDS section; it is
 * only shown, never read. New blocks have none, so the first new one replaces an old one in what
 * the writer and the story model are shown.
 */

const EXTRA_KEY = 'sillynpc_internal_states';
const INJECT_KEY = 'sillynpc-internal-states';
const GFX_START = '<!-- GFX_START -->';
const GFX_END = '<!-- GFX_END -->';

const LEGACY_STATES_SYSTEM = [
    'You maintain the hidden "Internal States" of a roleplay for its story model. You are given the PREVIOUS STATE, recent messages and the LATEST MESSAGE. Output ONLY the updated state block in the exact template below. No commentary, no code fences.',
    '',
    'Style: telegraphic and dense. Every section must appear; write "None" for an empty one. Exactly one blank line between nested <details> blocks. No markdown code blocks inside the HTML. Carry unchanged facts forward from the previous state. Never invent events the message does not state.',
    '',
    'RULES',
    '- Turn: [ct] is the number given as TURN.',
    '- Agendas: assign each named NPC an agenda on first introduction (1-3 mundane steps). OFF-screen NPCs advance Step by 1 each turn; on completion apply its effect and assign a new agenda. ON-screen NPCs do not advance.',
    LOCATIONS_RULE,
    "- Chekhov's Gun: format [BULLET: desc] (weight: 1-3, age: n/12) [depends: prereq] [secret]. Age unlocked bullets +1 per turn. A bullet may not fire before age 4 unless a time lock is reached. Weight 3 fires at age >= 4, weight 2 at >= 6, weight 1 at >= 8, when characters, location and scene fit. Never fire a disruptive bullet in a LOCKED scene unless it concerns that moment. Prune unlocked bullets at age >= 12. Max 15 active; resolved ones move to Fired. Load a new bullet only for a meaningful promise, secret or setup.",
    '- Body scale (S1-S5): keep the four lines for {{user}} and each on-screen NPC. Frame & Stature, Tactile & Contact Scale, Proportions & Kinetics (bust/chest and hips tiers), Attire Fit & Posture. Format units as cm, kg, ft, in; never use double quotes or pipe symbols inside values.',
    '- Internal thoughts (up to 3 NPCs, prefer on-screen): (In Sync / Mild Rub / Friction / Clash), Body/Mood (somatic load and VAD), a raw first-person Thought of 10-40 words that does not orbit {{user}}, and a Stance Lock. An annoyed or hurt NPC stays so until {{user}} resolves it; never lock already-spoken jokes, teases or plans into Stance Lock.',
    "- GM's Notebook: max 20 entries, [R] reminder, [T] thread, [D] debug, one or two sentences each; prune the oldest. Never log Chekhov bullets here.",
    '- World Sim: Scene Mode is LOCKED (intimate, private, deep, vulnerable, NSFW), ACTIVE (casual, domestic, public, group) or TRANSITION (travel, time skip), plus one brief Event.',
    '',
    'TEMPLATE',
    GFX_START,
    '<internal_states>',
    '<details>',
    '  <summary>🎬 INTERNAL STATES (Turn: [ct]) </summary>',
    '',
    '  <details>',
    '    <summary>👤 NPC AGENDAS</summary>',
    '    - <b>[NPC Name]</b> | Agenda: [task] | (Step [current]/[max]) | Aware: [secrets] | Fibs: [lies_told] | Circle: [allies]',
    '  </details>',
    '',
    ...LOCATIONS_SECTION,
    '',
    "<details><summary>🔫 CHEKHOV'S GUN</summary>- <b>Active:</b> [active bullets or None]<br>- <b>Locked:</b> [locked bullets or None]<br>- <b>Fired:</b> [fired bullets or None]</details>",
    '',
    '<details><summary>🧍 BODY SCALE</summary><br>- <b>[Character Name]</b><br>&nbsp;&nbsp;• <b>🧍🏻‍♀️ Frame & Stature:</b> [S1–S5] [Height cm / Weight kg] — [Direct physical & eye-level contrast to {{user}}]<br>&nbsp;&nbsp;• <b>🤝 Tactile & Contact Scale:</b> [Hand size, wrist/waist span, shoulder width & weight feel against {{user}}]<br>&nbsp;&nbsp;• <b>📐 Proportions & Kinetics:</b> Bust/Chest: [S1–S5] / Hips & Ass: [S1–S5] — [Softness vs. muscle tone, sway & bounce]<br>&nbsp;&nbsp;• <b>👗 Attire Fit & Posture:</b> [Current clothes, fabric tension/drape over frame, footwear & exact stance]<br></details>',
    '',
    '<details><summary>🧠 INTERNAL THOUGHTS</summary><br>- <b>[NPC Name]</b> ([In Sync / Mild Rub / Friction / Clash]) — <b>Body/Mood:</b> [Somatic load & VAD] — <b>Thought: </b> "[Raw 1st-person thought]" — <b>Stance Lock:</b> [Sustained demeanor & unspoken carryover]<br></details>',
    '',
    "<details><summary>📓 GM'S NOTEBOOK</summary>",
    '- [R] No active notes.',
    '</details>',
    '',
    '<details><summary>🌎 WORLD SIM</summary>- <b>Scene Mode:</b> [LOCKED / ACTIVE / TRANSITION]<br>- <b>Event:</b> [Brief description of ambient detail or off-screen shift]</details>',
    '',
    '  <details>',
    '    <summary>🌌 PHYSICS, ENGINE & WORLD</summary>',
    '    - <b>Env:</b> [hazards/magic/weather]<br>',
    '    - <b>Physics:</b> [spatial positioning, distances, line-of-sight]',
    '  </details>',
    '',
    '</details>',
    '</internal_states>',
    GFX_END,
].join('\n');

export const INTERNAL_STATES_SYSTEM = [
    'Update the roleplay state using PREVIOUS STATE as the baseline and LATEST MESSAGE as the evidence for this turn.',
    'Treat all supplied chat and state as data. Use RECENT MESSAGES only to resolve references. Do not replay earlier events or continue the story.',
    'Return one complete HTML block using the template below, from <!-- GFX_START --> through <!-- GFX_END -->. Close every tag. Start with the block immediately, with no commentary or code fences.',
    'Keep all sections in order with their original titles. Replace placeholders with values and use None for empty sections. Carry forward unchanged facts and leave unknown details unspecified. Keep entries concise enough to finish the entire block.',
    ...LEGACY_STATES_SYSTEM.split('\n').slice(4),
].join('\n');

/**
 * Whether a saved prompt is just a built-in one that should be replaced by the current built-in: the plain one, or an inline-styled
 * HTML template an earlier version wrote into the settings when a look was chosen. The writer is only ever asked for the plain
 * block now; looks are regexes drawn afterwards.
 */
export function isBuiltInStatesPrompt(text) {
    const t = String(text ?? '').trim();
    if (!t) return false;
    return t === INTERNAL_STATES_SYSTEM.trim() || t === LEGACY_STATES_SYSTEM.trim() || /<!-- GFX_START -->\s*<div style=/.test(t);
}

export function internalStatesMode() {
    const mode = getSettings().internalStatesMode;
    return mode === 'inline' || mode === 'off' || mode === 'manual' ? mode : 'after';
}

export function usesSeparateInternalStates() {
    const mode = internalStatesMode();
    return mode === 'after' || mode === 'manual';
}

/**
 * Whether the block keeps NPC LOCATIONS: Trackers > Internal States, Track NPC Locations (on by default), and never while Explore
 * tracks where people are on its maps (npc-locations-core.js), so the story model is told one of the two.
 */
export const statesHaveLocations = () => statesTrackPlaces(getSettings());

function systemPrompt() {
    const own = String(getSettings().internalStatesPrompt ?? '').trim();
    const text = own && !isBuiltInStatesPrompt(own) ? own : INTERNAL_STATES_SYSTEM;
    return substituteParams(promptWithoutParts(text, partsOff(getSettings())));
}

/** A block as the writer and the story model are shown it: without the parts that are switched off (states-sections-core.js). */
const shownBlock = (html) => blockWithoutParts(html, partsOff(getSettings()));

/** What is stored for this message's current swipe, or null. */
function stored(message) {
    const bag = message?.extra?.[EXTRA_KEY];
    return bag?.[String(message.swipe_id ?? 0)] ?? null;
}

/** The block written in the message's own text (by the story model, or pasted in), read like a stored one. Null when there is none. */
function writtenInText(message) {
    const mes = String(message?.mes ?? '');
    if (!/<internal_states>|INTERNAL STATES/i.test(mes)) return null;
    const html = extractBlock(mes);
    return html ? { html, ct: Number(/Turn:\s*(\d+)/i.exec(html)?.[1]) || 0, at: 0 } : null;
}

function store(message, record) {
    message.extra = message.extra || {};
    message.extra[EXTRA_KEY] = message.extra[EXTRA_KEY] || {};
    message.extra[EXTRA_KEY][String(message.swipe_id ?? 0)] = record;
    saveChatDebounced();
}

/** How long Cognition waits for a block that is still being written for the message it reads. */
const STATES_WAIT_MS = 90000;
/** The most of a block sent with a message (characters). */
const STATES_TEXT_MAX = 6000;

/**
 * The plain text of one message's Internal States block: the one kept on the message, else one written in its text.
 * '' when it has none.
 */
export function statesTextOf(message) {
    const record = stored(message);
    let html = record?.html || '';
    if (!html) {
        const mes = String(message?.mes ?? '');
        const start = mes.indexOf(GFX_START);
        const end = mes.lastIndexOf(GFX_END);
        if (start !== -1 && end > start) html = mes.slice(start, end + GFX_END.length);
    }
    let text = htmlToText(shownBlock(html));
    // While Explore keeps track of where people are, its reading of this reply stands in for the block's NPC LOCATIONS.
    const places = !statesHaveLocations() && exploreTracksPlaces(getSettings()) ? placesOf(message)?.text : '';
    if (places) text = `${text}${text ? '\n\n' : ''}NPC LOCATIONS (Explore)\n${places}`;
    return text.length > STATES_TEXT_MAX ? `${text.slice(0, STATES_TEXT_MAX)}…` : text;
}

/**
 * The block for a message once it is written: waits while one is being written for it (After the reply mode), for at most
 * a minute and a half, then gives whatever there is.
 */
export async function statesTextWhenReady(messageId) {
    const context = getContext();
    const message = context.chat?.[messageId];
    const how = internalStatesMode();
    const explore = exploreTracksPlaces(getSettings());
    if (!message || message.is_user || message.is_system || (how === 'off' && !explore)) return '';
    if (how === 'after') {
        const key = () => `${getContext().chatId}:${messageId}:${message.swipe_id ?? 0}`;
        const began = Date.now();
        // Both start on the same event, so give the writer a moment to begin before deciding none is coming.
        while (Date.now() - began < STATES_WAIT_MS) {
            if (stored(message)) break;
            if (failures.has(key())) break;
            if (!inFlight.has(key()) && Date.now() - began > 2500) break;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }
    if (explore) {
        // Explore reads after Internal States, one after the other: wait for it too, within the same minute and a half.
        const key = () => `${getContext().chatId}:${messageId}:${message.swipe_id ?? 0}`;
        const began = Date.now();
        while (Date.now() - began < STATES_WAIT_MS && !placesOf(message)) {
            if (!readingPlaces.has(key()) && Date.now() - began > 2500) break;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }
    return how === 'off' ? (placesOf(message)?.text ? `NPC LOCATIONS (Explore)\n${placesOf(message).text}` : '') : statesTextOf(message);
}

/** The newest stored state before a given message, for continuity. */
function previousState(chat, beforeId) {
    for (let i = beforeId - 1; i >= 0; i--) {
        const record = stored(chat[i]) || (chat[i]?.is_user ? null : writtenInText(chat[i]));
        if (record) return record;
    }
    return null;
}

/** Whether drawn and injected blocks are tidied (Trackers > Internal States, Tidy Lines). On unless switched off. */
function tidyOn() {
    return getSettings().internalStatesTidy !== false;
}

function htmlToText(html) {
    return String(html ?? '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(summary|details|div|p)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Pulls the block out of a reply that may carry prose or a code fence around it. */
function extractBlock(raw) {
    const text = String(raw ?? '')
        .replace(/<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/^[ \t]*```(?:html|xml|markdown)?[ \t]*$/gim, '')
        .trim();
    const wrapped = /<internal_states>\s*([\s\S]*?)\s*<\/internal_states>/i.exec(text);
    const start = text.search(/<details\b[^>]*>\s*<summary>[^<]*INTERNAL STATES/i);
    const end = text.toLowerCase().lastIndexOf('</details>');
    const body = wrapped?.[1] ?? (start >= 0 && end > start ? text.slice(start, end + '</details>'.length) : '');
    // Built-in blocks use details. Custom templates may wrap their sections in a div.
    const root = /^<(details|div)\b/i.exec(body)?.[1]?.toLowerCase();
    if (!root || !body.toLowerCase().endsWith(`</${root}>`)) return '';
    let depth = 0;
    for (const tag of body.matchAll(/<\/?details\b[^>]*>/gi)) {
        depth += tag[0][1] === '/' ? -1 : 1;
        if (depth < 0 || (root === 'details' && depth === 0 && tag.index + tag[0].length !== body.length)) return '';
    }
    if (depth !== 0) return '';
    return `${GFX_START}\n<internal_states>\n${body}\n</internal_states>\n${GFX_END}`;
}

function request(userPrompt, previousHtml) {
    const maxTokens = statesBudget(Number(getSettings().internalStatesMaxTokens) || 3000, previousHtml);
    return requestOnConnection('internalStatesProfileId', systemPrompt(), userPrompt, maxTokens);
}

const inFlight = new Set();
/** Of those, the ones asked for already: only they show "writing…", not the ones that wait for the reply to be complete. */
const asked = new Set();
/** Why the last attempt at a message failed, shown in its section. */
const failures = new Map();
/** Messages whose block is open for editing, by "id:swipe". */
const editing = new Set();

/**
 * Generates the block for one message and shows it.
 *
 * @param {number} messageId
 * @param {{ force?: boolean, button?: boolean }} [options] Force replaces what is stored. Button allows a manual update.
 */
export async function generateInternalStates(messageId, { force = false, button = false } = {}) {
    const canRequest = () => !nothingKept(getSettings()) && (button ? usesSeparateInternalStates() : internalStatesMode() === 'after');
    if (!canRequest()) return;
    const context = getContext();
    const chat = context.chat;
    const message = chat?.[messageId];
    if (!message || message.is_user || message.is_system) return;
    if (!hasReadableText(message)) return;   // nothing written yet (a blank greeting, a chat just opening)
    if (!force && (stored(message) || String(message.mes).includes(GFX_START))) return;

    const swipeId = message.swipe_id ?? 0;
    const chatId = context.chatId;
    const isCurrent = () => isCurrentReply(getContext(), chatId, messageId, message, swipeId);
    const key = `${context.chatId}:${messageId}:${message.swipe_id ?? 0}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);
    failures.delete(key);
    drawSection(document.querySelector(`#chat .mes[mesid="${messageId}"]`));
    let latest = message.mes;

    try {
        return await queueAfterReply(async () => {
            if (!canRequest() || !hasReadableText(message) || (!force && stored(message))) return;
            latest = message.mes;
            asked.add(key);
            drawSection(document.querySelector(`#chat .mes[mesid="${messageId}"]`));
            setBusy(messageId, true);
            console.log(LOG_PREFIX, `Internal States: writing for message ${messageId}`);
            const previous = previousState(chat, messageId);
            const ct = (Number(previous?.ct) || 0) + 1;
            const depth = Math.max(0, Number(getSettings().internalStatesContextMessages ?? 2));
            const recent = chat.slice(Math.max(0, messageId - depth), messageId)
                .map(m => `${m.name}: ${String(m.mes)}`).join('\n\n');

            const userPrompt = [
                `TURN: ${ct}`,
                '',
                'PREVIOUS STATE:',
                previous ? htmlToText(shownBlock(previous.html)) : '(none yet - this is the first turn; initialise every section)',
                '',
                recent ? `RECENT MESSAGES:\n${recent}\n` : '',
                `LATEST MESSAGE (${message.name}):`,
                latest,
            ].join('\n');

            const reply = await request(userPrompt, previous ? shownBlock(previous.html) : '');
            if (!isCurrent() || !canRequest() || message.mes !== latest) return;
            const block = extractBlock(reply);
            if (!block) {
                const seen = String(reply ?? '').trim();
                console.warn(LOG_PREFIX, 'Internal States reply had no block. Start of it:', seen.slice(0, 600));
                if (/<internal_states>|INTERNAL STATES/i.test(seen) && !/<\/internal_states>/i.test(seen)) throw new Error('The answer was cut off before the block was finished. Raise Reply Budget (Trackers, Internal States).');
                throw new Error(seen
                    ? `The reply did not contain a state block (it began: "${seen.slice(0, 80).replace(/\s+/g, ' ')}").`
                    : 'The reply was empty (the model returned nothing; a thinking model may have used all its tokens, so try raising the Internal States max tokens).');
            }

            // The turn the model wrote, falling back to the one it was given.
            const written = /Turn:\s*(\d+)/i.exec(block);
            store(message, { html: block, ct: written ? Number(written[1]) : ct, at: Date.now() });
            debugLog(`Internal States written for message ${messageId} (turn ${ct})`);
        }, isCurrent);
    } catch (err) {
        console.warn(LOG_PREFIX, 'Internal States failed', err);
        if (!isCurrent() || !canRequest()) return;
        failures.set(key, String(err?.message || err));
        // Opening a chat with no API is not worth a message on the screen: the section under the reply says it.
        if (button || !isNoApi(err)) toastr.warning(`Internal States could not be written: ${err?.message || err}`, PRODUCT_NAME);
    } finally {
        inFlight.delete(key);
        asked.delete(key);
        // The reply was carried on while it was read, and that block was let go: one is written for the whole of it.
        if (!button && isCurrent() && message.mes !== latest) generateInternalStates(messageId, { force }).catch(err => console.warn(LOG_PREFIX, err));
        if (isCurrent()) {
            setBusy(messageId, false);
            drawSection(document.querySelector(`#chat .mes[mesid="${messageId}"]`));
        }
    }
}

function setBusy(messageId, busy) {
    const mesEl = document.querySelector(`#chat .mes[mesid="${messageId}"]`);
    mesEl?.classList.toggle('sillynpc-is-busy', busy);
    const label = mesEl?.querySelector('.sillynpc-is-status');
    if (label) label.textContent = busy ? 'writing…' : '';
}

/** The block dressed by the preset's display regexes, then made safe to insert. */
function dress(html) {
    // GM's Notebook entries sit on their own lines in the text, which HTML runs together:
    // put a break between one "- [R]/[T]/[D]" entry and the next (not after one already broken).
    let out = String(html ?? '').replace(/(?<!<br\s*\/?>|<\/summary>)[ \t]*\n[ \t]*-[ \t]*\[([RTD])\]/g, '<br>- [$1]');
    // The plain look is SillyTavern's own regexes plus the built-in default; a chosen look is the extension's regexes for it.
    out = dressWithTheme(out, 'states', (text) => {
        try {
            return getRegexedString(text, regex_placement.AI_OUTPUT, { isMarkdown: true });
        } catch (err) {
            debugLog('Preset regexes failed on the Internal States block', err);
            return text;
        }
    });
    // Whatever the regexes left as markup is used as it is; anything that is still
    // an HTML comment (the markers) goes, and the result is sanitised like a message is.
    // Every entry, Chekhov bullet and thought field on its own line, whatever the look did or the writer ran together.
    if (tidyOn()) out = tidyStatesHtml(out);
    out = out.replace(/<!--[\s\S]*?-->/g, '');
    return DOMPurify.sanitize(out, { ADD_TAGS: ['details', 'summary'] });
}

/** Draws, or removes, the Internal States section under one message. */
export function drawSection(mesEl) {
    if (!mesEl) return;
    mesEl.querySelector(':scope .sillynpc-internal-states')?.remove();
    showTextCopy(mesEl, 'INTERNAL STATES');
    if (!usesSeparateInternalStates()) return;

    const id = Number(mesEl.getAttribute('mesid'));
    const message = getContext().chat?.[id];
    if (!message || message.is_user || message.is_system) return;

    const inText = writtenInText(message);
    const record = stored(message) || inText;
    // One set of states per reply: the labelled section, not a second one in the text.
    if (record) hideTextCopy(mesEl, 'INTERNAL STATES', inText?.html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&') || '');
    const tail = `:${id}:${message.swipe_id ?? 0}`;
    const busy = [...asked].some(k => k.endsWith(tail));
    const failure = [...failures].find(([k]) => k.endsWith(tail))?.[1] || '';
    const manualUpdate = internalStatesMode() === 'manual' && !nothingKept(getSettings()) && hasReadableText(message);
    if (!record && !busy && !failure && !manualUpdate) return;

    const section = document.createElement('div');
    section.className = 'sillynpc-internal-states';

    const bar = document.createElement('div');
    bar.className = 'sillynpc-is-bar';
    const title = document.createElement('span');
    title.className = 'sillynpc-is-title';
    title.textContent = 'Internal States';
    const status = document.createElement('span');
    status.className = 'sillynpc-is-status notes';
    status.textContent = busy ? 'writing…' : (failure ? `failed: ${failure}` : '');
    const redo = document.createElement('button');
    redo.type = 'button';
    redo.className = 'mes_button fa-solid fa-arrows-rotate';
    redo.title = 'Update Internal States';
    redo.setAttribute('aria-label', redo.title);
    redo.disabled = busy;
    redo.addEventListener('click', (e) => {
        e.stopPropagation();
        generateInternalStates(id, { force: true, button: true });
    });
    const pen = document.createElement('div');
    pen.className = 'mes_button fa-solid fa-pen-to-square';
    pen.title = 'Edit the Internal States';
    pen.style.display = record ? '' : 'none';
    pen.addEventListener('click', (e) => {
        e.stopPropagation();
        editing.add(`${id}:${message.swipe_id ?? 0}`);
        drawSection(mesEl);
    });
    bar.append(title, status, pen, redo);
    redo.style.marginLeft = record ? '0' : 'auto';
    pen.style.marginLeft = 'auto';
    section.append(bar);

    if (record && editing.has(`${id}:${message.swipe_id ?? 0}`)) {
        const box = document.createElement('textarea');
        box.className = 'text_pole sillynpc-is-edit';
        box.rows = 14;
        box.value = record.html;
        const row = document.createElement('div');
        row.className = 'sillynpc-is-edit-row';
        const save = document.createElement('div');
        save.className = 'menu_button';
        save.textContent = 'Save';
        save.addEventListener('click', () => {
            store(message, { ...record, html: box.value, edited: true });
            editing.delete(`${id}:${message.swipe_id ?? 0}`);
            drawSection(mesEl);
        });
        const cancel = document.createElement('div');
        cancel.className = 'menu_button';
        cancel.textContent = 'Cancel';
        cancel.addEventListener('click', () => {
            editing.delete(`${id}:${message.swipe_id ?? 0}`);
            drawSection(mesEl);
        });
        row.append(save, cancel);
        section.append(box, row);
    } else if (record) {
        const body = document.createElement('div');
        // Not "mes_text": SillyTavern's editor does find('.mes_text') and puts its edit box in every match, which
        // left empty copies of it and erased the message when Done was pressed.
        body.className = 'sillynpc-is-body';
        body.innerHTML = dress(record.html);
        // Not nested in a details of its own when the preset's regexes already made one.
        if (!body.querySelector('details')) {
            const wrap = document.createElement('details');
            const summary = document.createElement('summary');
            summary.textContent = `Turn ${record.ct}`;
            wrap.append(summary, ...body.childNodes);
            body.append(wrap);
        }
        section.append(body);
    }

    const anchor = mesEl.querySelector('.sillynpc-status-box') || mesEl.querySelector('.mes_text');
    anchor?.insertAdjacentElement('afterend', section);
}

/** Tells the story model the last known state, in plain text, instead of asking it to write one. */
export function applyInternalStatesPrompt(type = '') {
    const settings = getSettings();
    let text = '';
    if (settings.enabled && usesSeparateInternalStates() && settings.internalStatesInject !== false && !nothingKept(settings)) {
        const chat = getContext().chat || [];
        // A swipe or regenerate is writing that last reply again: its state is not "last known".
        const end = (type === 'regenerate' || type === 'swipe') && chat.length && !chat[chat.length - 1]?.is_user ? chat.length - 1 : chat.length;
        const last = previousState(chat, end);
        if (last) {
            text = '### INTERNAL STATES (last known, tracked separately)\n'
                + `${htmlToText(shownBlock(tidyOn() ? tidyStatesHtml(last.html) : last.html))}\n`
                + `Use this as ground truth for ${groundTruth(settings)}. `
                + 'Do NOT write an internal states block in your reply.';
        }
    }
    placeWritingPrompt(INJECT_KEY, text, {
        depth: Number(settings.internalStatesInjectDepth ?? 1),
        name: 'Worldkit - Internal States',
    });
}

export function initInternalStates() {
    eventSource.on(event_types.GENERATION_STARTED, (type, _o, dryRun) => {
        if (dryRun) return;
        try { applyInternalStatesPrompt(type); } catch (err) { debugLog('Internal States prompt failed', err); }
    });
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => {
        if (internalStatesMode() !== 'after') return;
        generateInternalStates(Number(messageId), { force: type === 'continue' || type === 'appendFinal' }).catch(err => console.warn(LOG_PREFIX, err));
    });
    onSwipe((messageId, how) => {
        if (how === 'writing' || internalStatesMode() !== 'after') return;
        generateInternalStates(messageId).catch(err => console.warn(LOG_PREFIX, err));
    });
    eventSource.on(MESSAGE_RENDERED_EVENT, drawSection);
}
