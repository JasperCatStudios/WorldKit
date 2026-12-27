import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { requestOnProfile } from './connections.js';
import { REREAD_DEFAULTS, estimateTokens } from './cognition-reread-core.js';
import { wordScores } from './cognition-search-core.js';
import { hasReadableText, isAppNote } from './message-content.js';
import { dateOfMessage, readSceneHeader } from './scene-header.js';
import { META_KEY } from './calendar-core.js';
import { forStory } from './who.js';
import { promptSteps } from './tag-filter.js';
import { LOG_PREFIX, PRODUCT_NAME, debugLog } from './constants.js';
import { syncSoFarSentences, searchSoFarSentences, VECTORS_CHANGED_EVENT } from './vectors.js';
import { cognitionSettings, cognitionStore, saveCognitionStore, cognitionRoster, playerName } from './cognition.js';
import { profileConnection, learnLocalContext, storyText } from './cognition-extract.js';
import { waitUntilIdle } from './after-reply.js';
import {
    alignSoFar, coveredIds, standing, nextRun, runsDue, nextFold, addPart, addFold, removePart, fixPart, undoFix, shortOver, messageKey, messagePrint, stampPrints, printsOf, editedSince, roughTokens,
    buildPartPrompt, buildFoldPrompt, readAccount, soFarText, detailsText, leaveOutCovered,
    accountSentences, sentenceSpans, replaceSentence, MEANING_FLOOR,
} from './cognition-sofar-core.js';
import { scenesOf, sceneTitle, linkedTo, changeRecords, undoRecords } from './cognition-record-core.js';

/**
 * WorldKit Cognition: the story so far, the SillyTavern side (fork). Writes the account on its own connection, sends it
 * at the start of the chat, and leaves the messages it covers out of the prompt. The chat itself is never changed.
 * Every rule is in cognition-sofar-core.js.
 */

const INJECT_KEY = 'worldkit_story_so_far';
/** Before every message of the chat that is still sent. */
const AT_THE_START = 10000;
/** More parts due than this are not written behind your back: the screen's button does it. */
const AUTO_MOST = 2;
/** What a thinking model may use before it writes. */
const REPLY_TOKENS = 6000;

let writing = null;
let lastWhy = '';
/** The messages the block that is set now stands for: { chatId, ids }. Only these are left out, so nothing is ever missing from both. */
let sent = null;
/** Whether the block is set. */
let shown = false;
const told = new Set();

export const soFarOn = () => { const cs = cognitionSettings(); return Boolean(getSettings().enabled && cs.enabled && cs.soFar.on); };
export const soFarWriting = () => writing;
export const stopSoFar = () => { if (writing) writing.stop = true; };

const CHANGED = 'worldkit-sofar-changed';
export const SOFAR_CHANGED_EVENT = CHANGED;
const changed = () => { eventSource.emit(CHANGED); };

/** The account's own connection, else the re-read one, else Cognition's. Never the main API. */
export const soFarConnection = () => profileConnection(['cognitionStoryProfileId', 'cognitionRereadProfileId', 'cognitionProfileId'],
    'Pick a connection profile for Cognition story so far (or for Cognition) under Connections first. It is not written on your main API.');

function readable(chat) {
    const out = [];
    const scenes = scenesNow(chat);
    chat.forEach((m, id) => { if (m && !isAppNote(m) && hasReadableText(m)) out.push({ id, tokens: roughTokens(m.mes), hidden: Boolean(m.is_system), place: scenes[id].place }); });
    return out;
}

/** What each message's scene header says, kept while its text stays the same: a long chat is read many times. */
const headers = new WeakMap();
function headerOf(m) {
    const have = headers.get(m);
    if (have && have.mes === m.mes) return have;
    const h = readSceneHeader(m.mes);
    const now = { mes: m.mes, place: h?.place || '', date: h?.dateText || '' };
    headers.set(m, now);
    return now;
}
/** Where and when each message takes place; one that does not say goes on from the one before. */
function scenesNow(chat) {
    let place = '';
    let date = '';
    return chat.map((m) => {
        if (m) { const h = headerOf(m); place = h.place || place; date = h.date || date; }
        return { place, date };
    });
}

function limits(conn = null) {
    const s = cognitionSettings().soFar;
    const fits = conn?.ok ? Math.max(1200, Math.floor((conn.contextTokens - 2500) * 0.6)) : Infinity;
    return { keepTokens: s.keepTokens, partTokens: Math.min(s.partTokens, fits) };
}

/** What the screen says about it. */
export function soFarStatus() {
    const store = cognitionStore();
    const chat = getContext()?.chat || [];
    if (!store) return null;
    const conn = soFarConnection();
    const messages = readable(chat);
    const covered = coveredIds(store.soFar);
    const parts = standing(store.soFar);
    return {
        conn, parts, short: overRoom(store), covered: messages.filter(m => covered.has(m.id)).length, messages: messages.length, due: runsDue(messages, covered, limits(conn)),
        tokens: roughTokens(soFarText(store.soFar)), spared: messages.reduce((n, m) => n + (covered.has(m.id) && !chat[m.id].is_system ? m.tokens : 0), 0), why: lastWhy,
    };
}

/** Another summary extension that sends its own account of this chat, by name, or ''. */
export function otherSummary() {
    try {
        const s = getContext()?.extensionSettings || {};
        const off = (s.disabledExtensions || []).some(x => /summaryception/i.test(x));
        const layers = getContext()?.chatMetadata?.summaryception?.layers;
        return !off && s.summaryception?.enabled && Array.isArray(layers) && layers.flat().length ? 'Summaryception' : '';
    } catch { return ''; }
}

/* ---- writing ----------------------------------------------------------------------------- */

/** What only some people know of these messages, as the reader found it. */
function secretsIn(store, roster, ids) {
    const here = new Set(ids);
    return store.events.filter(e => e.secret && e.source?.type === 'chat' && here.has(e.source.messageId)).slice(0, 12).map(e => {
        const who = (e.secret.owners || []).map(id => roster.nameOf(id)).filter(Boolean).join(', ');
        return `${e.summary}${who ? ` (${who})` : ''}`;
    });
}

/** The messages of a part as they read now, and the request to tell them. */
function pagesOf(chat, store, roster, run) {
    const messages = run.map(id => ({ speaker: chat[id].is_user ? `${chat[id].name} (the player)` : String(chat[id].name || ''), text: storyText(chat[id].mes, id), key: messageKey(chat[id]), raw: String(chat[id].mes) }));
    const size = messages.reduce((n, m) => n + roughTokens(m.raw), 0);
    const before = standing(store.soFar).filter(p => p.to < run[0]).pop();
    const days = getContext()?.chatMetadata?.[META_KEY]?.days;
    const date = dateOfMessage(chat, run[0], { days });
    const prompt = buildPartPrompt({
        player: playerName(), earlier: before?.text || '', date, messages, secrets: secretsIn(store, roster, run),
        words: Math.round(Math.max(70, Math.min(320, 260 * size / 8000))),
    });
    return { messages, date, prompt };
}

async function ask(conn, prompt) {
    const room = conn.contextTokens - estimateTokens(prompt.system) - estimateTokens(prompt.user) - 200;
    let why = '';
    let failed = false;
    for (let go = 0; go < 2; go++) {
        if (go) await new Promise(r => setTimeout(r, 2000));
        try {
            const r = readAccount(await requestOnProfile(conn.id, prompt.system, prompt.user, Math.max(500, Math.min(REPLY_TOKENS, room))));
            if (r.text) return r;
            why = r.why;
            failed = false;
        } catch (err) { why = String(err?.message || err); failed = true; }
    }
    // failed: the connection itself, which a shorter request does not mend.
    return { text: '', why, failed };
}

/**
 * Writes the parts that are due, oldest first, and folds the oldest when the account outgrows its room.
 * Everything written so far is kept when it stops.
 *
 * @param {{ onProgress?: (done: number, total: number) => void, foldsOnly?: boolean }} [opts] foldsOnly: write no new part, only what brings the account back into its room;
 *   aside: it runs by itself, so it steps aside for each story reply that is being written
 * @returns {Promise<{ written: number, folded: number, why: string }>}
 */
export async function writeSoFar({ onProgress = () => {}, foldsOnly = false, aside = false } = {}) {
    const out = { written: 0, folded: 0, why: '' };
    if (writing) return { ...out, why: 'it is being written already' };
    if (!soFarOn()) return { ...out, why: 'Story so far is off' };
    const mine = { stop: false, done: 0, total: 0 };
    writing = mine;
    const context = getContext();
    const { chatId, chat } = context;
    try {
        await learnLocalContext(['cognitionStoryProfileId', 'cognitionRereadProfileId', 'cognitionProfileId']);
        const conn = soFarConnection();
        if (!conn.ok) return { ...out, why: conn.why };
        const same = () => getContext()?.chatId === chatId && !mine.stop && soFarOn();
        const pause = () => (conn.remote ? new Promise(r => setTimeout(r, REREAD_DEFAULTS.remotePauseMs)) : null);
        const opts = limits(conn);
        mine.total = runsDue(readable(chat), coveredIds(cognitionStore()?.soFar), opts);
        changed();
        // After a part the model could not write, the next ones are shorter until one works.
        let most = Infinity;
        while (same()) {
            if (aside && !await waitUntilIdle(same)) break;
            const store = cognitionStore();
            if (!store) break;
            const roster = cognitionRoster();
            const group = nextFold(store.soFar, cognitionSettings().soFar.budgetTokens);
            if (group) {
                const r = await ask(conn, buildFoldPrompt({ player: playerName(), parts: group, words: Math.round(Math.min(420, Math.max(160, group.reduce((n, p) => n + p.text.length, 0) / 6 * 0.5))) }));
                if (!same()) break;
                const now = cognitionStore();
                if (!r.text) { out.why = r.why; break; }
                // Changed by hand or taken away while the model wrote: this fold is out of date, so it is planned again.
                if (!group.every(p => now.soFar.parts.find(x => x.id === p.id)?.text === p.text)) continue;
                // A fold no shorter than its parts would be made again and again.
                if (r.text.length >= group.reduce((n, p) => n + p.text.length, 0) * 0.95) { out.why = 'the model did not make the older parts shorter'; break; }
                addFold(now.soFar, group, r.text);
                out.folded++;
                saveCognitionStore();
                changed();
                await pause();
                continue;
            }
            if (foldsOnly) break;
            const due = nextRun(readable(chat), coveredIds(store.soFar), opts);
            if (!due) break;
            const run = due.slice(0, most);
            const { messages, date, prompt } = pagesOf(chat, store, roster, run);
            const r = await ask(conn, prompt);
            if (!same()) break;
            if (!r.text) {
                if (run.length < 2 || r.failed) { out.why = r.why; break; }
                most = Math.ceil(run.length / 2);
                debugLog(`Story so far: messages ${run[0]} to ${run[run.length - 1]}: ${r.why}, trying fewer at once`);
                await pause();
                continue;
            }
            most = Infinity;
            // The chat may have changed while the model wrote: only an account of what is still there is kept.
            if (!run.every((id, i) => chat[id] && messageKey(chat[id]) === messages[i].key && String(chat[id].mes) === messages[i].raw)) continue;
            const now = cognitionStore();
            addPart(now.soFar, { ids: run, keys: messages.map(m => m.key), prints: run.map(id => messagePrint(chat[id])), date, until: dateOfMessage(chat, run[run.length - 1], { days: getContext()?.chatMetadata?.[META_KEY]?.days }), text: r.text });
            out.written++;
            mine.done++;
            saveCognitionStore();
            onProgress(mine.done, Math.max(mine.total, mine.done));
            changed();
            await pause();
        }
        if (mine.stop) out.why = 'stopped';
        return out;
    } finally {
        lastWhy = out.why === 'stopped' ? '' : out.why;
        writing = null;
        changed();
    }
}

/** After a reply: what fell out of the newest messages gets its part. A long backlog waits for the button. */
async function keepUp() {
    if (!soFarOn() || writing) return;
    await waitUntilIdle();
    const s = soFarOn() && !writing ? soFarStatus() : null;
    if (!s?.conn.ok || !s.due) return;
    const chatId = getContext()?.chatId;
    if (s.due > AUTO_MOST) {
        if (told.has(chatId)) return;
        told.add(chatId);
        toastr.info(`This chat has about ${s.due} parts of its story so far still to write. Until then those messages are sent as they are. Open Cognition, Story record, and press Catch up.`, PRODUCT_NAME, { timeOut: 12000 });
        return;
    }
    const r = await writeSoFar({ aside: true });
    if (r.why) debugLog('Story so far:', r.why);
}

/* ---- the story record: reading and fixing it ---------------------------------------------- */

/** Whether some older parts are due to be told shorter. */
const overRoom = (store) => Boolean(nextFold(store.soFar, cognitionSettings().soFar.budgetTokens));

/**
 * The record scene by scene, for the screen: every part written from the messages, oldest first, with where it took
 * place, the short version that is sent for it, and which of its messages were edited since.
 */
export function soFarScenes() {
    const store = cognitionStore();
    const chat = getContext()?.chat || [];
    if (!store) return [];
    const scenes = scenesNow(chat);
    return store.soFar.parts.filter(p => !p.of.length).sort((a, b) => a.from - b.from).map((p) => {
        const short = shortOver(store.soFar, p.id);
        return {
            id: p.id, from: p.from, to: p.to, ids: p.ids, title: sceneTitle(scenesOf(p, scenes)), date: p.until && p.until !== p.date ? `${p.date} to ${p.until}` : p.date,
            text: p.text, hand: p.hand, edited: editedSince(p, chat), short: short && { id: short.id, from: short.from, to: short.to, text: short.text, hand: short.hand },
        };
    });
}

/** The messages a part tells of, as the reader sees them. */
export function soFarMessages(ids) {
    const chat = getContext()?.chat || [];
    return (ids || []).filter(id => chat[id]).map(id => ({ id, speaker: String(chat[id].name || ''), text: storyText(chat[id].mes, id) }));
}

/** What can be taken back, newest last: { label, parts: undoFix's, records: undoRecords' }. For the open chat, until it is closed or a message is deleted. */
let undos = [];
const UNDO_MOST = 30;
const remember = (step) => { undos.push(step); if (undos.length > UNDO_MOST) undos.shift(); };
export const lastSoFarFix = () => undos[undos.length - 1]?.label || '';

/** Saves, lines the numbers up, and has what is due to be told shorter written a moment later. */
function kept() {
    saveCognitionStore();
    changed();
    refoldSoon();
}

export function undoSoFar() {
    const step = undos.pop();
    const store = step ? cognitionStore() : null;
    if (!store) return { ok: false, records: 0 };
    let ok = true;
    const chat = getContext()?.chat || [];
    // A message deleted since moved the others: what comes back is lined up first.
    for (const f of step.parts) alignSoFar({ parts: (f.gone || []).filter(p => !p.of.length) }, chat);
    for (const f of [...step.parts].reverse()) ok = undoFix(store.soFar, f) && ok;
    alignSoFar(store.soFar, chat);
    const records = undoRecords(store, step.records);
    kept();
    return { ok: ok && records === step.records.length, records };
}

/** The short versions over a part that somebody changed by hand. */
export function handMadeOver(id) {
    const store = cognitionStore();
    const short = store && shortOver(store.soFar, id);
    return Boolean(short?.hand);
}

/** Puts new words in a part. `again`: they were written anew from its messages, so edits up to now are told. */
export function fixSoFarPart(id, text, { keepHand = false, again = false } = {}) {
    const store = cognitionStore();
    const part = store?.soFar.parts.find(p => p.id === id);
    if (!part) return false;
    const chat = getContext()?.chat || [];
    const done = fixPart(store.soFar, id, text, { keepHand, hand: !again, prints: again ? printsOf(part, chat) : null });
    if (!done) return false;
    remember({ label: again ? 'The scene was written again.' : 'Your fix is saved.', parts: [done], records: [] });
    kept();
    return true;
}

/** The edited messages of a part changed nothing it tells. */
export function soFarStillRight(id) {
    const store = cognitionStore();
    const part = store?.soFar.parts.find(p => p.id === id);
    const done = part && fixPart(store.soFar, id, part.text, { prints: printsOf(part, getContext()?.chat || []) });
    if (!done) return false;
    remember({ label: 'Marked as still right.', parts: [done], records: [] });
    kept();
    return true;
}

/** Takes a scene out; its messages are sent again until it is written anew. */
export function removeSoFarPart(id) {
    const store = cognitionStore();
    if (!store) return;
    const { gone } = removePart(store.soFar, id);
    if (gone.length) remember({ label: 'The scene was taken out.', parts: [{ gone }], records: [] });
    kept();
}

/** Has a short version told anew from the scenes behind it. */
export function dropSoFarShort(id) {
    const store = cognitionStore();
    if (!store) return;
    const { gone } = removePart(store.soFar, id);
    if (gone.length) remember({ label: 'The short version was set aside.', parts: [{ gone }], records: [] });
    kept();
}

export function clearSoFar() { const s = cognitionStore(); if (!s) return; s.soFar.parts = []; undos = []; saveCognitionStore(); clear(); changed(); }

/**
 * Asks for one scene to be told again from its messages as they are now. Nothing is kept: the screen shows both.
 * @returns {Promise<{ text: string, why: string }>}
 */
export async function tellSoFarAgain(id) {
    if (writing) return { text: '', why: 'something is being written already' };
    const { chatId, chat } = getContext() || {};
    const mine = { stop: false, done: 0, total: 1 };
    writing = mine;
    changed();
    try {
        await learnLocalContext(['cognitionStoryProfileId', 'cognitionRereadProfileId', 'cognitionProfileId']);
        const conn = soFarConnection();
        if (!conn.ok) return { text: '', why: conn.why };
        const store = cognitionStore();
        const part = store?.soFar.parts.find(p => p.id === id);
        const run = part?.ids.filter(i => chat[i]) || [];
        if (!run.length) return { text: '', why: 'its messages are gone' };
        const { prompt } = pagesOf(chat, store, cognitionRoster(), run);
        const r = await ask(conn, prompt);
        if (mine.stop || getContext()?.chatId !== chatId) return { text: '', why: 'stopped' };
        return { text: r.text, why: r.text ? '' : r.why };
    } finally {
        writing = null;
        changed();
    }
}

/** What else may hold the mistake that was just put right (cognition-record-core.js#linkedTo). */
export function soFarLinks(partId, before, after, own = []) {
    const store = cognitionStore();
    if (!store) return { list: [], more: 0 };
    const chat = getContext()?.chat || [];
    const roster = cognitionRoster();
    const dates = new Map();
    for (const m of chat) { const d = String(m?.send_date ?? ''); dates.set(d, (dates.get(d) || 0) + 1); }
    // A record follows its message by send date, so one date for several messages says nothing.
    const isMessage = (src) => Boolean(src.sendDate) && dates.get(src.sendDate) === 1 && String(chat[src.messageId]?.send_date ?? '') === src.sendDate;
    return linkedTo(store, { partId, before, after, nameOf: id => roster.nameOf(id) || '', isMessage, own });
}

/** Changes what was ticked, all in one step that can be taken back. @returns {number} how many changed */
export function changeSoFarLinks(items, { keepHand = false } = {}) {
    const store = cognitionStore();
    if (!store) return 0;
    const parts = [];
    let n = 0;
    // From the last sentence to the first, so the numbers of those still to come stay right.
    for (const x of items.filter(i => i.kind === 'record').sort((a, b) => b.index - a.index)) {
        const part = store.soFar.parts.find(p => p.id === x.part);
        const f = x.fields[0];
        if (!part || !f.to.trim() || f.to === f.text || sentenceSpans(part.text)[x.index]?.text !== f.text) continue;
        const done = fixPart(store.soFar, part.id, replaceSentence(part.text, x.index, f.to), { keepHand });
        if (done) { parts.push(done); n++; }
    }
    const records = changeRecords(store, items);
    n += records.length;
    if (n) { remember({ label: `${n} linked ${n === 1 ? 'record' : 'records'} changed.`, parts, records }); kept(); }
    return n;
}

let refoldTimer = null;
/** A moment, so several fixes in a row are told in one go. */
const REFOLD_WAIT_MS = 8000;
/** After a fix set a short version aside: a new one, when the account is over its room without it. */
function refoldSoon() {
    clearTimeout(refoldTimer);
    refoldTimer = setTimeout(async () => {
        try {
            if (writing) { refoldSoon(); return; }
            const store = soFarOn() ? cognitionStore() : null;
            if (!store || !overRoom(store) || !soFarConnection().ok) return;
            await waitUntilIdle();
            if (writing) { refoldSoon(); return; }
            const r = await writeSoFar({ foldsOnly: true, aside: true });
            if (r.why) debugLog('Story so far: a short version was not written', r.why);
        } catch (err) { console.warn(LOG_PREFIX, 'Story so far: a short version was not written', err); }
    }, REFOLD_WAIT_MS);
}

/* ---- sending ----------------------------------------------------------------------------- */

function clear() {
    sent = null;
    shown = false;
    setExtensionPrompt(INJECT_KEY, '', extension_prompt_types.IN_CHAT, AT_THE_START, false);
}

/**
 * The messages the next prompt will still hold word for word, when the covered ones are left out; else null. What the model
 * reads in full needs no second telling.
 */
export function sentInFull() {
    if (!soFarOn() || !cognitionSettings().soFar.leaveOut) return null;
    const store = cognitionStore();
    if (!store?.soFar.parts.length) return null;
    const covered = coveredIds(store.soFar);
    return new Set((getContext()?.chat || []).map((m, i) => i).filter(i => !covered.has(i) && !getContext().chat[i].is_system));
}

/** Whether the account goes to the story with the next reply. */
export const soFarSent = () => soFarOn() && Boolean(cognitionStore()?.soFar.parts.length);

/** What folding left out that touches on the newest message, or ''. `words` and `meaning` are what to look for each way. */
export async function soFarDetails({ words = [], meaning = [] } = {}) {
    const budget = cognitionSettings().soFar.detailTokens;
    const store = soFarOn() ? cognitionStore() : null;
    // Nothing folded, nothing left out: then there is nothing to search for.
    if (!store || !(budget > 0) || !store.soFar.parts.some(p => p.of.length)) return '';
    const found = await searchSoFarSentences(meaning, { floor: MEANING_FLOOR });
    return detailsText(store.soFar, { queries: words, score: wordScores, budget, meaning: found });
}

let syncTimer = null;
/** The sentences' vectors follow the account a moment after it changes, and not while it is being written. */
function syncSoon() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
        const store = soFarOn() && !writing && getContext()?.chatMetadata ? cognitionStore() : null;
        if (store?.soFar.parts.length) syncSoFarSentences(accountSentences(store.soFar)).then(r => { if (r.inserted || r.removed) debugLog('Story so far: sentences for the meaning search', r); });
    }, 2500);
}

/** Sets or clears the block. Never throws: a failure clears it, and then every message is sent. */
export function applySoFar() {
    try {
        clear();
        const store = soFarOn() ? cognitionStore() : null;
        const text = store ? soFarText(store.soFar) : '';
        if (!text) return;
        setExtensionPrompt(INJECT_KEY, forStory(text), extension_prompt_types.IN_CHAT, AT_THE_START, false, extension_prompt_roles.SYSTEM);
        shown = true;
        if (cognitionSettings().soFar.leaveOut) sent = { chatId: getContext().chatId, ids: coveredIds(store.soFar) };
    } catch (err) {
        clear();
        console.warn(LOG_PREFIX, 'Story so far could not be sent', err);
    }
}

function leaveOut(promptChat) {
    if (!sent || sent.chatId !== getContext()?.chatId) return;
    const n = leaveOutCovered(promptChat, getContext().chat, sent.ids);
    if (n) debugLog(`Story so far: ${n} older messages left out of the prompt`);
}

function align() {
    clear();
    const store = getContext()?.chatMetadata ? cognitionStore() : null;
    if (!store?.soFar.parts.length) return;
    const gone = alignSoFar(store.soFar, getContext().chat || []);
    // A record from before edits were noticed: from here on they are.
    const marked = stampPrints(store.soFar, getContext().chat || []);
    if (gone) debugLog(`Story so far: ${gone} parts told of messages that are gone`);
    if (gone || marked) saveCognitionStore();
}

export function initCognitionSoFar() {
    promptSteps.push(leaveOut);
    eventSource.on(CHANGED, syncSoon);
    // The vectors may have been switched on, or emptied, after the account was written.
    eventSource.on(VECTORS_CHANGED_EVENT, syncSoon);
    eventSource.on(event_types.GENERATION_STARTED, (type, _options, dryRun) => { if (!dryRun && type !== 'quiet') applySoFar(); });
    const line = () => { try { align(); } catch (err) { console.warn(LOG_PREFIX, 'Story so far could not line up with this chat', err); } changed(); };
    eventSource.on(event_types.CHAT_CHANGED, () => { undos = []; clearTimeout(refoldTimer); line(); });
    // A regenerate deletes the old reply after the prompt was set, so what was set is set again for the chat as it is now.
    eventSource.on(event_types.MESSAGE_DELETED, () => { const had = shown; line(); if (had) applySoFar(); });
    // The account does not follow an edit by itself; the record says which scene to look at.
    let editTimer = null;
    const onEdit = () => { clearTimeout(editTimer); editTimer = setTimeout(changed, 300); };
    eventSource.on(event_types.MESSAGE_EDITED, onEdit);
    eventSource.on(event_types.MESSAGE_UPDATED, onEdit);
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => { keepUp().catch(err => console.warn(LOG_PREFIX, 'Story so far', err)); });
}
