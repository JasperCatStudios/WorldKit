/**
 * The phone's Contacts (fork, Dec 25 2026). In place of switching people on in "Who is online", everyone can text the
 * player unless muted; people come online at random through the story day, and only somebody online texts first; people
 * the player saved show by name and anybody else as a number until saved; factions switched off for the chat stay off the
 * phone. Pure: modules/phone/phone.js reads the settings and the story and calls these.
 *
 *   muted   name -> true   they never text first, take part in no invite or other text that comes by itself
 *   saved   name -> true   a contact: shown by name; anybody else who writes shows as a number
 *   fav     name -> true   a favourite: first in the list, starred
 *
 * Who may text first: online now, not muted, not with the player in the scene, and somebody who has a conversation with the
 * player already, is saved, or whom the player was with lately or shares a circle with (phone-invites-core.js), so that 200
 * characters do not all send a first message.
 */

const str = (v, max = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** A name -> true map, repaired. */
export function nameSet(raw) {
    const out = {};
    if (!isObj(raw)) return out;
    for (const [k, v] of Object.entries(raw)) if (v === true && str(k)) out[str(k)] = true;
    return out;
}

/** The share online at once, in percent: whole, 5 to 100. */
export const ONLINE_DEFAULT = 30;
export const onlineShare = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(5, n)) : ONLINE_DEFAULT; };

/**
 * The first time the new Contacts run: everybody the player had switched on, or has a conversation with, is saved, so no
 * one they know turns into a number. Returns the saved map; `done` tells the caller not to run it again.
 * @param {{ active?: object, threads?: object, saved?: object }} s
 * @param {(id: string) => boolean} isPerson an id that is one character (not a group or an extra chat)
 */
export function firstSaved(s, isPerson) {
    const saved = nameSet(s?.saved);
    for (const [k, v] of Object.entries(isObj(s?.active) ? s.active : {})) if (v && isPerson(k)) saved[k] = true;
    for (const [k, th] of Object.entries(isObj(s?.threads) ? s.threads : {})) if (Array.isArray(th) && th.length && isPerson(k)) saved[k] = true;
    return saved;
}

const hash = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return h >>> 0; };

/** Which part of the day it is: night, morning, afternoon, evening. People go on and off line between them. */
export function onlineSeed({ dateText = '', hour = 0 } = {}) {
    return `${str(dateText, 80)}|${Math.floor((Math.max(0, Math.min(23, Number(hour) || 0))) / 6)}`;
}

/** Whether somebody is online in this part of the day: about `share` percent of everyone, a different set each part. */
export const isOnline = (name, seed, share = ONLINE_DEFAULT) => hash(`${str(name)}|${seed}`) % 100 < onlineShare(share);

/** How long ago somebody offline was last seen, in hours (1 to 9), the same all through one part of the day. */
export const seenHoursAgo = (name, seed) => 1 + (hash(`seen|${str(name)}|${seed}`) % 9);

/** A phone number for somebody not saved: always the same for one name, "(555) 014-2271". */
export function unknownNumber(name) {
    const h = hash(`number|${str(name)}`);
    const mid = String(h % 1000).padStart(3, '0');
    const end = String(Math.floor(h / 1000) % 10000).padStart(4, '0');
    return `(555) ${mid}-${end}`;
}

/** The line under a name in Contacts. */
export function statusLine({ muted = false, inScene = false, online = false, seen = 0, saved = true }) {
    const base = muted ? 'Muted' : inScene ? 'With you in the scene' : online ? 'Online' : `Offline, seen ${seen || 1} h ago`;
    return saved ? base : `${base} · not saved`;
}

/** Whether somebody may text the player first now (see the top of this file). */
export function mayTextFirst({ muted = false, inScene = false, online = false, hasThread = false, saved = false, known = false }) {
    return !muted && !inScene && online && (hasThread || saved || known);
}

export const CONTACT_SORTS = Object.freeze(['online', 'faction', 'az']);

/**
 * Orders Contacts: favourites first within each part. 'online': online now, then the rest; 'faction': by the Characters
 * menu's order; 'az': by name. Returns the names with the heading each starts (null when the heading is the one before).
 * @param {string[]} names
 * @param {{ sort: string, online: (n: string) => boolean, fav: (n: string) => boolean, factionOf: (n: string) => string, factionRank: (n: string) => number }} how
 * @returns {{ name: string, head: string|null }[]}
 */
export function sortContacts(names, { sort, online, fav, factionOf, factionRank }) {
    const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
    const favFirst = (a, b) => (fav(b) ? 1 : 0) - (fav(a) ? 1 : 0);
    const mode = CONTACT_SORTS.includes(sort) ? sort : 'online';
    const headOf = mode === 'faction' ? (n) => factionOf(n) || 'No faction'
        : mode === 'az' ? (n) => (fav(n) ? 'Favourites' : (n.trim()[0] || '#').toUpperCase())
            : (n) => (online(n) ? 'Online now' : 'Offline');
    const list = names.slice().sort(mode === 'faction' ? (a, b) => (factionRank(a) - factionRank(b)) || favFirst(a, b) || byName(a, b)
        : mode === 'az' ? (a, b) => favFirst(a, b) || byName(a, b)
            : (a, b) => ((online(b) ? 1 : 0) - (online(a) ? 1 : 0)) || favFirst(a, b) || byName(a, b));
    let last = null;
    return list.map(name => { const h = headOf(name); const head = h !== last ? h : null; last = h; return { name, head }; });
}
