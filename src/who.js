import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { makeFinder, plainWhereAlone, versionsPrompt, followCards, renameInTurns, fold } from './who-core.js';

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
/** Fired with { name, cards, text, onPick } when a name fits several versions and nothing settles it. */
export const WHO_ASK_EVENT = 'worldkit-who-ask';
/** Fired with { name, id } when the player answered, so what waited can go on. */
export const WHO_CHOSEN_EVENT = 'worldkit-who-chosen';

const cards = () => getSettings().characters || [];
/** The player's name in this chat. */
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

/**
 * Notes that a plain name was this card's up to now: a second card of the same name just came to a chat the first was
 * already in. Messages from before then stay with the first, whatever is chosen for the chat later.
 */
export function noteFirst(from, id, until = null) {
    const context = getContext();
    const meta = context?.chatMetadata;
    const card = findById(id);
    const key = fold(from);
    if (!meta || !card || key !== fold(card.name) || fold(keyOf(card)) === key) return;
    if (meta[KEY]?.first?.[key] || chosenVersions()[key]) return;
    const last = until ?? (context.chat?.length || 0) - 1;
    if (!(last > 0)) return;
    meta[KEY] = { ...(meta[KEY] && typeof meta[KEY] === 'object' ? meta[KEY] : {}) };
    meta[KEY].first = { ...meta[KEY].first, [key]: { id: String(id), until: last } };
    context.saveMetadataDebounced?.();
}
const findById = (id) => cards().find(c => String(c?.id) === String(id)) || null;

/** The names that were one card's when message `messageId` was written: see noteFirst. */
function firstOwners(messageId) {
    const first = getContext()?.chatMetadata?.[KEY]?.first;
    return Object.fromEntries(Object.entries(first && typeof first === 'object' ? first : {}).filter(([, v]) => Number(messageId) < v?.until).map(([k, v]) => [k, v.id]));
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
        kept: { ...firstOwners(messageId), ...message.extra?.[KEY]?.[String(message.swipe_id ?? 0)] },
        // The scene is about now, so it settles the latest message only. An older one goes by its own words.
        sceneIds: last ? [...sceneIds(f, base), ...said] : said,
    };
}

/** Whether the player said this name is them, or nobody of the cast, in this chat (the tracker keeps it with the chat). */
function decided(name) {
    return Boolean(getContext()?.chatMetadata?.sillynpc_status_state?.castDecisions?.[fold(name)]);
}

/** Names already asked about, so the box comes once: `chat|name`. */
const asked = new Set();

/**
 * Asks the player whom a name means, once for each name in a chat. `again`: they asked for the box themselves.
 * With `onPick` the question is about something else than this chat's story (`text` says what), and the answer goes there.
 */
export function askWho(name, among, { again = false, text = '', onPick = null } = {}) {
    const context = getContext();
    const key = `${onPick ? text : context?.chatId}|${fold(name)}`;
    if ((!onPick && !context?.chatId) || !fold(name) || fold(name) === fold(myName()) || decided(name) || (asked.has(key) && !again)) return;
    asked.add(key);
    eventSource.emit(WHO_ASK_EVENT, { name: String(name).trim(), cards: among, text, onPick });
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

/** Every card, those that share a name as copies that carry their key as the name: for pure code that goes by names. */
export function keyedCards() {
    const f = finder();
    return f.groups.length ? cards().map(c => (f.isVersioned(c) ? { ...c, name: f.keyOf(c) } : c)) : cards();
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

/** What the chat alone tells, for records that are kept: who is in the scene just now says nothing about them. */
function aboutChat(f) {
    const { sceneIds: _now, ...rest } = about(f);
    return rest;
}

/** The same for others that keep records by name: with a message, what that message tells; without, only the chat. */
export const aboutFor = (f, messageId = null) => (messageId === null ? aboutChat(f) : about(f, { messageId }));

/** Brings a tracker's store ({ people, turns }) up to date with the cards: see followCards. `what` names it in the copies kept. */
export function followStore(what, store) {
    try {
        const f = finder();
        return followCards(store.people, f, {
            about: aboutChat(f),
            backUp: r => backUp(what, r),
            moved: (from, to, r) => {
                renameInTurns(store.turns, from, to);
                if (r.id) noteFirst(from, r.id);
            },
        });
    } catch (err) {
        console.warn('[Worldkit] records stay under the names they had', err);
        return 0;
    }
}

/**
 * The same for data kept under names as keys (threads, streaks): `registry` ([{ name, id }], saved with the data) holds
 * whose card each name is, and `move(from, to)` moves everything under one name to another.
 *
 * @param {{ name: string, id?: string }[]} registry changed in place
 * @param {string[]} names every name the data has now
 * @param {{ move: (from: string, to: string) => void, copy?: (name: string) => void, chat?: boolean, ask?: string }} opts
 *   copy: keeps a copy of what is under a name before it goes to a card for the first time. chat: whether the open chat
 *   may tell which of several people a name is; data that is not of one chat asks the player instead, in the words `ask`.
 * @returns {boolean} whether anything changed
 */
export function followNames(registry, names, { move, copy = null, chat = true, ask = '' }) {
    try {
        const f = finder();
        const had = JSON.stringify(registry);
        const now = new Set(names.map(fold).filter(Boolean));
        const kept = registry.filter(r => r?.name && now.has(fold(r.name)));
        for (const n of names) if (fold(n) && fold(n) !== fold(myName()) && !kept.some(r => fold(r.name) === fold(n))) kept.push({ name: String(n) });
        followCards(kept, f, { about: chat ? aboutChat(f) : {}, backUp: r => copy?.(r.name), moved: (from, to) => move(from, to) });
        registry.splice(0, registry.length, ...kept);
        if (ask && f.groups.length) {
            for (const r of kept) {
                if (r.id && f.byId(r.id)) continue;
                const { among } = f.candidates(r.name);
                const free = among.filter(c => !kept.some(x => String(x.id || '') === String(c.id)));
                if (among.length < 2 || !free.length) continue;
                askWho(r.name, free, { text: ask, onPick: (id) => {
                    // The first time it goes to a card, so a copy is kept of how it was; with no copy, nothing moves.
                    try { copy?.(r.name); } catch (err) { console.warn('[Worldkit] no copy could be made, so it stays where it was', err); return; }
                    r.id = String(id);
                    followNames(registry, names, { move, copy, chat, ask });
                } });
            }
        }
        return JSON.stringify(registry) !== had;
    } catch (err) {
        console.warn('[Worldkit] what is kept under names stays where it was', err);
        return false;
    }
}

/** Somebody's record in a store that followStore() was run on, or null. */
export function recordFor(store, name) {
    const list = store?.people || [];
    // The player's record is theirs whatever cards are called.
    if (fold(name) === fold(myName())) return list.find(r => fold(r.name) === fold(name)) || null;
    const { card, how, among } = whoIs(name);
    if (card && how !== 'alias' && how !== 'id') {
        return list.find(r => String(r.id || '') === String(card.id)) || list.find(r => !r.id && fold(r.name) === fold(keyOf(card))) || null;
    }
    // A name nothing settles is nobody's yet: it never gets a record that is a card's.
    const f = among.length > 1 ? finder() : null;
    return list.find(r => fold(r.name) === fold(name) && !(f && r.id && f.byId(r.id))) || null;
}

/** The name and id a new record for somebody is kept under. Someone without a card is only a name. */
export function recordName(name) {
    if (fold(name) === fold(myName())) return { name: String(name).trim(), id: '' };
    const { card, how } = whoIs(name);
    return card && how !== 'alias' && how !== 'id' ? { name: keyOf(card), id: String(card.id) } : { name: String(name ?? '').trim(), id: '' };
}

/** The id of the card a name belongs to, or ''. */
export const idFor = (name) => String(whoIs(name).card?.id || '');

/* ---- reading a reply --------------------------------------------------------------------- */

/**
 * What a reader proposed for the people of one message, each row under the name that person is kept under.
 * `waiting` holds the names nothing settles: their rows are left out until the player has said whose they are.
 * @param {{ name: string }[]} rows
 * @param {number} messageId
 */
export function settleRows(rows, messageId) {
    const f = finder();
    if (!f.groups.length) return { rows: rows || [], waiting: [] };
    const out = [];
    const waiting = [];
    for (const row of rows || []) {
        if (fold(row?.name) === fold(myName()) || decided(row?.name)) { out.push(row); continue; }
        const { card, how, among } = whoIs(row?.name, { messageId, using: f });
        if (!card && among.length > 1) { waiting.push(row.name); askWho(row.name, among); continue; }
        out.push(card && how !== 'alias' && how !== 'id' ? { ...row, name: f.keyOf(card) } : row);
    }
    return { rows: out, waiting };
}

/** A message's text with each speaker tag that several cards fit written with the faction, for the readers. */
export function tellApart(text, messageId, pattern) {
    const f = finder();
    if (!f.groups.length) return String(text ?? '');
    return String(text ?? '').replace(pattern, (whole, ...m) => {
        const said = [m[0], m[1]].find(x => typeof x === 'string' && x.trim());
        const { card, among } = said ? whoIs(said, { messageId, using: f }) : {};
        return card && among.length > 1 ? whole.replace(said.trim(), () => f.keyOf(card)) : whole;
    });
}

/** The names in a message's speaker tags that nothing settles, each once. */
export function unsettledIn(text, messageId, pattern) {
    const f = finder();
    if (!f.groups.length) return [];
    const out = new Map();
    for (const m of String(text ?? '').matchAll(pattern)) {
        const said = String(m[1] ?? m[2] ?? '').trim();
        if (!said || out.has(fold(said)) || fold(said) === fold(myName()) || decided(said)) continue;
        const { card, among } = whoIs(said, { messageId, using: f });
        if (!card && among.length > 1) out.set(fold(said), { name: said, among });
    }
    return [...out.values()];
}
