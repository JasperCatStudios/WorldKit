import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { world_names, loadWorldInfo } from '../../../../world-info.js';
import { name1, setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { buildQueryText, stripHtml } from './vector-core.js';
import { meaningSearches } from './cognition-search-core.js';
import { vectorSettings, currentSource } from './vector-service.js';
import { moduleInUse, panelData, searchLoreEntries, syncModule, VECTORS_CHANGED_EVENT } from './vectors.js';
import { agentSearches } from './cognition-inject.js';
import { allLore, changeLore, loreList } from './lore-entries-store.js';
import { buildLoreBlock, findByWords, partsOf, rankFound, sentByLorebook } from './lore-entries-core.js';

/**
 * Lore Entries: the SillyTavern side (fork).
 *
 * Before each story reply the last messages are searched against every part of every entry that is on, by meaning and by
 * words, and the entries found are put in the prompt whole. SillyTavern works out its own lorebook entries after that, so
 * the block is made once more when it says which it sent: none goes twice, and its room goes to the next one.
 *
 * Lorebooks are only ever read here.
 */

const INJECT_KEY = 'worldkit_lore_entries';
/** Fired when the entries, their state or what the last reply was sent change. */
export const LORE_CHANGED_EVENT = 'worldkit-lore-changed';
const changed = () => eventSource.emit(LORE_CHANGED_EVENT);

const placeOf = (scope) => (scope === 'all' ? 'all' : '');

/* ---- lorebooks, read only ---------------------------------------------------------------------- */

export const lorebookNames = () => (Array.isArray(world_names) ? [...world_names] : []);

/** The entries of one lorebook as { uid, title, text, off }, by title. Empty ones are left out. */
export async function lorebookEntries(world) {
    const data = await loadWorldInfo(world);
    if (!data?.entries) throw new Error(`The lorebook "${world}" could not be read.`);
    return Object.values(data.entries).filter(e => String(e?.content ?? '').trim())
        .map(e => ({ uid: Number(e.uid), title: String(e.comment || '').trim() || [e.key].flat().filter(Boolean)[0] || `Entry ${e.uid}`, text: String(e.content), off: Boolean(e.disable) }))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }) || a.uid - b.uid);
}

/** Books saved a moment ago: a renamed book is saved under its new name before the old one goes. */
const justSaved = new Map();

/** Reads the picked entries from their lorebooks again. Returns whether any changed. Never throws. */
export async function refreshLinks() {
    let any = false;
    const names = lorebookNames();
    // SillyTavern has not read its list of lorebooks yet: nothing is gone, it is only early.
    if (!names.length) return false;
    for (const e of allLore()) {
        if (!e.link) continue;
        try {
            let { world } = e.link;
            const { uid } = e.link;
            if (!names.includes(world)) {
                const moved = [...justSaved].find(([name, data]) => names.includes(name) && String(data?.entries?.[uid]?.content ?? '') === e.text);
                if (moved) [world] = moved;
            }
            const data = names.includes(world) ? await loadWorldInfo(world) : { entries: {} };
            // A book that did not load says nothing about its entries.
            if (!data?.entries) continue;
            const now = data.entries[uid];
            const text = String(now?.content ?? '');
            const patch = {};
            if (world !== e.link.world) patch.link = { world, uid };
            if (!text.trim()) { if (!e.gone) patch.gone = true; } else {
                if (e.gone) patch.gone = false;
                if (text !== e.text) patch.text = text;
                const title = String(now.comment || '').trim();
                if (title && title !== e.title) patch.title = title;
            }
            if (!Object.keys(patch).length) continue;
            await changeLore(e.scope, e.id, patch);
            any = true;
        } catch (err) { debugLog('Lore entries: a lorebook could not be read', err); }
    }
    if (any) changed();
    return any;
}

/* ---- getting entries ready to be found -------------------------------------------------------------- */

const busy = new Set();
/** Whether entries are being read right now. */
export const loreBusy = () => busy.size > 0;

/** Brings the search in line with the lists. Never throws. Returns the first problem in words, or ''. */
export async function makeLoreReady() {
    if (!moduleInUse('lore')) { changed(); return ''; }
    let error = '';
    await Promise.all(['chat', 'all'].map(async (scope) => {
        // A chat that never had an entry is left as it is.
        if (!loreList(scope).length && !panelDataSafe(scope)?.lastSync) return;
        const run = {};
        busy.add(run);
        changed();
        try {
            const r = await syncModule('lore', { mode: 'manual', scope: placeOf(scope), quiet: true, onProgress: () => changed() });
            if (r.error) error ||= r.error;
        } catch (err) { error ||= String(err?.message || err); } finally { busy.delete(run); }
    }));
    changed();
    return error;
}
function panelDataSafe(scope) { try { return panelData('lore', placeOf(scope)); } catch { return null; } }

let timer = null;
function readySoon() {
    if (!vectorSettings().autoVectorize) return;
    clearTimeout(timer);
    timer = setTimeout(() => { makeLoreReady().then(e => { if (e) console.warn(LOG_PREFIX, 'Lore entries not ready', e); }); }, 1500);
}

/** Every entry with its state: 'off', 'ready', 'waiting' or 'failed' (and then why). */
export function loreRows() {
    const known = new Map();
    for (const scope of ['chat', 'all']) for (const r of panelDataSafe(scope)?.rows || []) known.set(`${scope}|${r.id}`, r);
    return allLore().map((e) => {
        const r = known.get(`${e.scope}|${e.id}`);
        if (!e.on) return { ...e, state: 'off', error: '' };
        return { ...e, state: r?.state === 'done' ? 'ready' : r?.error ? 'failed' : 'waiting', error: r?.error || '' };
    });
}

/* ---- finding ------------------------------------------------------------------------------------- */

/**
 * The entries that fit what is being said, best first.
 * @param {{ text: string, weight: number }[]} searches
 * @param {string} newest the message being answered, for the search by words
 * @returns {Promise<{ found: object[], how: 'meaning'|'words'|'none', error: string }>}
 */
async function find(searches, newest) {
    const docs = allLore().filter(e => e.on && e.text.trim());
    if (!docs.length || !searches.length) return { found: [], how: 'none', error: '' };
    const { lists, error } = await searchLoreEntries(searches.map(s => s.text));
    const ranked = [];
    const unique = [...new Set(searches.map(s => s.text))];
    (lists || []).forEach((places, i) => {
        const { weight } = searches.find(s => s.text === unique[i]);
        for (const ids of places) ranked.push({ ids, weight });
    });
    const parts = docs.map(e => ({ id: e.id, title: e.title, parts: partsOf(e.text, e.title) }));
    // Beside the meaning, words must agree on more before they bring in an entry the meaning did not.
    ranked.push({ ids: findByWords(parts, newest, { least: lists ? 3 : 2 }), weight: 0.9 });
    if (!lists) for (const s of searches.filter(x => x.agent)) ranked.push({ ids: findByWords(parts, s.text), weight: 0.8 });
    const byId = new Map(docs.map(e => [e.id, e]));
    return { found: rankFound(ranked).map(id => byId.get(id)).filter(Boolean), how: lists ? 'meaning' : 'words', error };
}

/** What the story reply being written is answering. Your own message is still in the message box when a reply starts. */
function listen(type) {
    const chat = [...(getContext()?.chat || [])].filter(m => m && !m.is_system);
    const again = type === 'regenerate' || type === 'swipe';
    if (again && chat.length && !chat[chat.length - 1].is_user) chat.pop();
    if (!type || type === 'normal') {
        let typed = '';
        try { typed = String(document.getElementById('send_textarea')?.value || '').trim(); } catch { /* no page */ }
        if (typed && !typed.startsWith('/')) chat.push({ is_user: true, name: name1, mes: typed });
    }
    return chat;
}

function searchesFor(chat) {
    const newest = stripHtml(chat[chat.length - 1]?.mes || '');
    const out = meaningSearches(newest).map(text => ({ text, weight: 1 }));
    const wide = buildQueryText(chat, { count: vectorSettings().queryMessages });
    if (wide) out.push({ text: wide, weight: 0.5 });
    return { newest, searches: out };
}

/** For the page's "Try it": what these words would bring back, and what would be sent. */
export async function tryLore(words) {
    await refreshLinks();
    const text = String(words || '').trim();
    const r = await find(text ? [{ text, weight: 1 }] : [], text);
    return { ...r, ...build(r.found, []) };
}

/* ---- the prompt ----------------------------------------------------------------------------------- */

const ROLES = { system: extension_prompt_roles.SYSTEM, user: extension_prompt_roles.USER, assistant: extension_prompt_roles.ASSISTANT };

function build(found, activated) {
    const s = vectorSettings().modules.lore;
    return buildLoreBlock(found, { room: s.room, most: s.recall, already: e => sentByLorebook(e, activated) });
}

/** What this story reply found, until the next one; null when none is being written. */
let turn = null;
/** What the last story reply was sent, for the page. */
let last = null;
export const lastLoreSent = () => last;

function clear() { setExtensionPrompt(INJECT_KEY, '', extension_prompt_types.IN_CHAT, 0, false); }

function place() {
    const block = build(turn.found, turn.activated);
    const short = (e) => ({ id: e.id, title: e.title, tokens: e.tokens, free: e.free });
    last = { at: Date.now(), how: turn.how, error: turn.error, tokens: block.tokens, sent: block.sent.map(short), left: block.left.map(short), already: block.already.map(short) };
    const s = vectorSettings();
    if (block.text) setExtensionPrompt(INJECT_KEY, block.text, extension_prompt_types.IN_CHAT, s.injectDepth, false, ROLES[s.injectRole]);
    else clear();
    if (block.left.length) debugLog(`Lore entries left out whole, no room: ${block.left.map(e => `${e.title} (${e.tokens})`).join(', ')}`);
}

async function onGenerationStarted(type, _options, dryRun) {
    if (dryRun) return;
    turn = null;
    // A quiet request is never a story reply: the block stays as the last one set it.
    if (type === 'quiet') return;
    try {
        if (!getSettings().enabled || !moduleInUse('lore') || !allLore().some(e => e.on)) { last = null; clear(); return; }
        // Your lorebook may have been edited since: what is sent is always what it says now.
        if (await refreshLinks()) readySoon();
        const { newest, searches } = searchesFor(listen(type));
        for (const text of agentSearches()) searches.push({ text, weight: 0.8, agent: true });
        turn = { ...await find(searches, newest), activated: [] };
        place();
    } catch (err) {
        turn = null;
        last = null;
        clear();
        debugLog('Lore entries were not added to this reply', err);
    }
    changed();
}

function onLorebookSent(entries) {
    if (!turn || !Array.isArray(entries)) return;
    try {
        turn.activated = entries;
        if (turn.found.some(e => sentByLorebook(e, entries))) { place(); changed(); }
    } catch (err) { debugLog('Lore entries: could not leave out what the lorebook sent', err); }
}

export function initLoreEntries() {
    // After Cognition's own listener, so the recall agent has said what to look for.
    eventSource.on(event_types.GENERATION_STARTED, onGenerationStarted);
    eventSource.on(event_types.WORLD_INFO_ACTIVATED, onLorebookSent);
    eventSource.on(event_types.WORLDINFO_UPDATED, async (name, data) => {
        justSaved.delete(name);
        justSaved.set(name, data);
        if (justSaved.size > 5) justSaved.delete(justSaved.keys().next().value);
        if (allLore().some(e => e.link) && await refreshLinks()) readySoon();
    });
    eventSource.on(event_types.CHAT_CHANGED, async () => {
        turn = null;
        last = null;
        clear();
        changed();
        await refreshLinks();
        readySoon();
    });
    // Switched on, or another model or address: the entries are made ready for it.
    let was = '';
    eventSource.on(VECTORS_CHANGED_EVENT, () => {
        const src = currentSource();
        const now = `${moduleInUse('lore')}|${src.model}|${src.apiUrl}`;
        if (now !== was) { was = now; if (moduleInUse('lore')) readySoon(); }
        changed();
    });
}
