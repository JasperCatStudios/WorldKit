import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { makeFinder, plainWhereAlone, versionsPrompt, recordOf, claimKind, fold } from './who-core.js';

/**
 * The one finder of WorldKit (fork): which card a name means in the open chat. The rules are in who-core.js; this file
 * gives them the cards, the scene, this chat's factions and what the player answered.
 *
 * Kept with the chat:
 *   metadata.worldkit_who.chosen   { "kisuke": card id }: the version a plain name means here
 *   message.extra.worldkit_who     { swipe: { "kisuke": card id } }: who a plain name was in that message, so a
 *                                  message keeps its portraits when the scene moves on
 * Nothing is written while no two cards share a name.
 */

const KEY = 'worldkit_who';
const SCENE_KEY = 'sillynpc_scene';
/** Fired with { name, cards } when a name fits several versions and nothing settles it. */
export const WHO_ASK_EVENT = 'worldkit-who-ask';
/** Fired with { name, id } when the player answered, so what waited can go on. */
export const WHO_CHOSEN_EVENT = 'worldkit-who-chosen';

const cards = () => getSettings().characters || [];
const myName = () => String(getContext()?.name1 || '');

export function finder(list = cards()) {
    return makeFinder(list, { renames: getSettings().categoryRenames || {}, playerName: myName() });
}

/** The versions chosen for this chat, by folded name. */
export function chosenVersions() {
    const kept = getContext()?.chatMetadata?.[KEY]?.chosen;
    return kept && typeof kept === 'object' ? kept : {};
}

/** Chooses the version a plain name means in this chat; '' takes the choice back. */
export function chooseVersion(name, id) {
    const context = getContext();
    const meta = context?.chatMetadata;
    const key = fold(name);
    if (!meta || !context.chatId || !key) return false;
    const chosen = { ...chosenVersions() };
    if (id) chosen[key] = String(id); else delete chosen[key];
    meta[KEY] = { ...(meta[KEY] && typeof meta[KEY] === 'object' ? meta[KEY] : {}), chosen };
    context.saveMetadataDebounced?.();
    asked.delete(`${context.chatId}|${key}`);
    eventSource.emit(WHO_CHOSEN_EVENT, { name, id: String(id || '') });
    return true;
}

/** The ids of who is in the scene. A name kept without an id counts when the chat alone settles it. */
function sceneIds(f, base) {
    const present = getContext()?.chatMetadata?.[SCENE_KEY]?.present;
    const ids = [];
    for (const p of Array.isArray(present) ? present : []) {
        const card = (p?.id && f.byId(p.id)) || f.find(p?.name, base).card;
        if (card) ids.push(String(card.id));
    }
    return ids;
}

/** What find() is told about the open chat, or about one of its messages. */
function about(f, { messageId = null } = {}) {
    let active = [];
    try { active = getActiveCharacters(); } catch { /* no chat */ }
    const base = { chatIds: active.map(c => String(c.id)), chosen: chosenVersions() };
    const chat = getContext()?.chat || [];
    if (messageId === null || !chat[messageId]) return { ...base, sceneIds: sceneIds(f, base) };
    const message = chat[messageId];
    const said = f.namedIn(message.mes).cards.map(c => String(c.id));
    const last = Number(messageId) >= chat.length - 1;
    return {
        ...base,
        kept: message.extra?.[KEY]?.[String(message.swipe_id ?? 0)] || {},
        // The scene is about now, so it settles the latest message only. An older one goes by its own words.
        sceneIds: last ? [...sceneIds(f, base), ...said] : said,
    };
}

/** Names already asked about, so the box comes once: `chat|name`. */
const asked = new Set();

/** Asks the player whom a name means, once for each name in a chat. `again`: they asked for the box themselves. */
export function askWho(name, among, { again = false } = {}) {
    const context = getContext();
    const key = `${context?.chatId}|${fold(name)}`;
    if (!context?.chatId || !fold(name) || fold(name) === fold(myName()) || (asked.has(key) && !again)) return;
    asked.add(key);
    eventSource.emit(WHO_ASK_EVENT, { name: String(name).trim(), cards: among });
}

/**
 * Who a name means.
 * @param {string} name a card's id, or a name as the story wrote it
 * @param {{ messageId?: number|null, ask?: boolean, keep?: boolean, using?: object }} [opts]
 *   messageId: the message the name stands in (left out: now, in the scene as it is).
 *   ask: when nothing settles it, ask the player. keep: remember the answer with that message.
 *   using: a finder() made before, for many names in a row.
 * @returns {{ card: object|null, how: string, among: object[] }}
 */
export function whoIs(name, { messageId = null, ask = false, keep = false, using = null } = {}) {
    const f = using || finder();
    // Nobody shares this name: no need to look at the chat at all.
    const first = f.candidates(name);
    if (first.among.length <= 1) return { card: first.among[0] || null, how: first.how, among: first.among };
    const out = f.find(name, about(f, { messageId }));
    if (!out.card && ask) askWho(name, out.among);
    if (out.card && keep && messageId !== null && ['scene', 'chat', 'chosen'].includes(out.how)) keepWith(messageId, name, out.card.id);
    return out;
}

let saveTimer = null;
function keepWith(messageId, name, id) {
    const context = getContext();
    const message = context?.chat?.[messageId];
    if (!message) return;
    const swipe = String(message.swipe_id ?? 0);
    message.extra = message.extra || {};
    const mine = message.extra[KEY] = message.extra[KEY] || {};
    mine[swipe] = { ...mine[swipe], [fold(name)]: String(id) };
    // A reply that is still being written saves the chat itself; this covers a choice made later.
    clearTimeout(saveTimer);
    const chatId = context.chatId;
    saveTimer = setTimeout(() => {
        const now = getContext();
        if (now?.chatId === chatId && !document.body?.dataset?.generating) now.saveChat?.();
    }, 2500);
}

/** The card a name belongs to (its name first, then its aliases), or null when nobody or not settled. */
export function findCardForName(name) {
    if (!name) return null;
    return whoIs(name).card;
}

/** The card with exactly this name or key, or null: for lists kept under a character's name, where an alias is not one. */
export function cardNamed(name) {
    if (!name) return null;
    const { card, how } = whoIs(name);
    return how === 'alias' || how === 'id' ? null : card;
}

/** What a card goes by in WorldKit's lists: its name, with the faction when another card shares the name. */
export function keyOf(card) {
    if (!card?.name) return '';
    const n = fold(card.name);
    let same = 0;
    for (const c of cards()) if (fold(c?.name) === n) same += 1;
    return same > 1 ? finder().keyOf(card) : String(card.name).trim();
}

/** The name somebody is kept under: their card's key, or the name itself for someone with no card. */
export function resolveCanonicalName(name) {
    const { card } = whoIs(name);
    return card ? keyOf(card) : String(name ?? '').trim();
}

/** Whether a name is one card's among several of the same name. */
export const hasVersions = (name) => finder().candidates(name).among.length > 1;

/* ---- the story prompt ------------------------------------------------------------------ */

/** Who is in the scene, or named with their faction in the latest messages or in what is being typed. */
export function aroundIds(f = finder()) {
    if (!f.groups.length) return [];
    let typed = '';
    try { typed = String(document.getElementById('send_textarea')?.value || ''); } catch { /* no page */ }
    const chat = (getContext()?.chat || []).filter(m => m && !m.is_system);
    const text = [...chat.slice(-2).map(m => String(m.mes || '')), typed].join('\n');
    return [...new Set([...about(f).sceneIds, ...f.namedIn(text).cards.map(c => String(c.id))])];
}

/** A block for the story model: with one version around, the names in it are the plain ones. */
export function forStory(text) {
    if (!text) return text;
    const f = finder();
    return f.groups.length ? plainWhereAlone(text, f, about(f), aroundIds(f)) : text;
}

/** The line that asks the story model to write the faction, or '' while there is nobody to mix up. */
export function currentVersionsPrompt() {
    const f = finder();
    return f.groups.length ? versionsPrompt(f, aroundIds(f)) : '';
}

/* ---- records kept under a name ---------------------------------------------------------- */

const BACKUP_KEY = 'worldkit_before_ids';

/** Keeps a copy of a record as it was before it went over to a card, in the chat it is from. */
function backUp(store, record) {
    const meta = getContext()?.chatMetadata;
    if (!meta) throw new Error('no chat to keep the copy in');
    const list = Array.isArray(meta[BACKUP_KEY]) ? meta[BACKUP_KEY] : [];
    meta[BACKUP_KEY] = [...list, { store, at: Date.now(), record: structuredClone(record) }].slice(-60);
}

/**
 * Finds somebody's record in a list kept by name, and puts their card's id on it. A record from before ids is found by
 * its name and moved to the card on its first use, with a copy kept first; if that fails it stays exactly as it was.
 * @param {string} store what the list is, for the copy
 * @param {{ name: string, id?: string }[]} list
 * @param {string} name
 * @param {(record: object, from: string, to: string) => void} [moved] told when a record took another name
 */
export function recordFor(store, list, name, moved = null) {
    const { card, among } = whoIs(name);
    const living = new Set(cards().map(c => String(c?.id)));
    // A name nothing settles is nobody's yet: it gets the entry under that very name, never one that is a card's.
    if (!card) return list.find(r => fold(r.name) === fold(name) && (among.length < 2 || !r.id || !living.has(String(r.id)))) || null;
    const key = keyOf(card);
    const plain = String(card.name).trim();
    // An entry under the plain name is this version's only when the plain name means this version in this chat.
    const was = [];
    if (fold(plain) !== fold(key)) {
        const f = finder();
        const { sceneIds: _now, ...chat } = about(f);
        if (f.find(plain, chat).card === card) was.push(plain);
    }
    const record = recordOf(list, { id: card.id, key, was }, id => living.has(id));
    const kind = claimKind(record, { id: card.id, key });
    if (!kind) return record;
    try {
        if (kind === 'moved') {
            backUp(store, record);
            const from = record.name;
            record.name = key;
            moved?.(record, from, key);
        }
        record.id = String(card.id);
    } catch (err) {
        console.warn('[Worldkit] a record stays under its old name', err);
    }
    return record;
}

/** The id to put on a new record for a name, or '' for someone with no card. */
export const idFor = (name) => String(whoIs(name).card?.id || '');
