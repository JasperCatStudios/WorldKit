/**
 * WorldKit Cognition: the story record (fork).
 *
 * Memories belong to one person, so what happened in the story reached the block only when somebody in
 * the scene had a memory of it that ranked. The reader also keeps every event it finds, and those were never
 * looked up. This picks the events (and the memories that have no event) that fit the newest message, then the
 * latest ones, and writes them in story order under their dates. Each line says who here knows it, so nobody
 * learns what they were not told. Secrets are never part of it: they stay with their owners' own sections.
 *
 * Also here: the date a kept record really has, and finding people again after a chat moved to an install
 * where their cards have new IDs.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { wordScores, memorySearchText } from './cognition-search-core.js';
import { storyDay } from './cognition-loops-core.js';

const tokens = (text) => Math.ceil(String(text ?? '').length / 4);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isPlayer = (id) => String(id || '').startsWith('player:');

export const STORY_HEADING = '[WHAT HAPPENED EARLIER IN THE STORY (a record, oldest first; each line says who here knows it, and nobody else may use or hint at it)]';

/** At most this share of the room goes to what fits the newest message; the rest goes to the latest events. */
export const FIT_SHARE = 0.65;
/** How much the last messages count next to the newest one. */
export const WINDOW_WEIGHT = 0.5;
/** Below this, an event does not fit the message. */
export const FIT_FLOOR = 0.2;

/** What happened with its facts, as one text. */
const told = (x) => [clean(x?.summary), clean(x?.narrative)].filter(Boolean).map((t, i, all) => (i < all.length - 1 && !/[.!?…"']$/.test(t) ? `${t}.` : t)).join(' ');

/** What an event is searched by: its summary and facts, its place and the names of who was there. */
export function eventSearchText(e, roster = null) {
    const names = roster ? (e?.participants || []).map(id => roster.nameOf(id)).filter(Boolean) : [];
    return [told(e), clean(e?.place), names.join(', ')].filter(Boolean).join(' ');
}

/** Everything the record may hold, as { id, text, search, date, order, messageId, knows, event }. */
export function storyItems(store, roster) {
    const secret = new Set();
    const knowers = new Map();
    for (const k of store.knowledge || []) {
        if (k.status && k.status !== 'current') continue;
        if (k.believed_version || k.awareness !== 'full') continue;
        if (!knowers.has(k.event_id)) knowers.set(k.event_id, []);
        knowers.get(k.event_id).push(k.holder);
    }
    const out = [];
    for (const e of store.events || []) {
        if (e.secret) { secret.add(e.id); continue; }
        if (e.kind !== 'event' || !clean(e.summary)) continue;
        const unaware = new Set(e.unaware || []);
        const knows = [...(e.participants || []), ...(e.witnesses || []).map(w => w.id), ...(knowers.get(e.id) || [])].filter(id => id && !unaware.has(id));
        out.push({ id: e.id, text: told(e), search: eventSearchText(e, roster), date: e.date || '', order: e.story_order || 0,
            messageId: e.source?.type === 'chat' ? e.source.messageId : null, knows: new Set(knows), event: true, said: saidLine(e.quotes) });
    }
    for (const m of store.memories || []) {
        // A memory of an event is that event's line already; a memory of a secret one is not for the record.
        if (m.event_id || !clean(m.summary)) continue;
        out.push({ id: m.id, text: told(m), search: `${memorySearchText(m)} ${clean(m.narrative)} ${roster.nameOf(m.holder) || ''}`, date: m.date || '', order: m.story_order || 0,
            messageId: m.source?.type === 'chat' ? m.source.messageId : null, knows: new Set([m.holder]), event: false });
    }
    return out;
}

/** Most of a quote that goes in the record. */
const SAID_MOST = 160;
/** The first words said aloud in a record, as "Ichigo said: "…"", or ''. Quotes are words said, never thoughts (spoken-core.js). */
export function saidLine(quotes) {
    const q = (Array.isArray(quotes) ? quotes : []).find(x => clean(x?.speaker) && clean(x?.text));
    if (!q) return '';
    const words = clean(q.text);
    return `${clean(q.speaker)} said: "${words.length > SAID_MOST ? `${words.slice(0, SAID_MOST).replace(/\s+\S*$/, '')}…` : words}"`;
}

const wordSet = (s) => new Set(clean(s).toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(x => x.length > 2));
function alike(a, b) {
    if (!a.size || !b.size) return 0;
    let both = 0;
    for (const w of a) if (b.has(w)) both++;
    return both / (a.size + b.size - both);
}

/**
 * The record for one reply.
 *
 * @param {object} store
 * @param {object} roster
 * @param {{ scene: string[], newest?: string, recentText?: string, recentIds?: Set<number>|null, similarity?: Map<string, number>|null,
 *           searches?: string[], skip?: Set<string>, budget?: number }} opts
 *   newest: the message being answered; searches: the recall agent's own searches; skip: memories and events the
 *   block writes out already; budget: approx tokens, 0 for none; latest: false leaves the latest events out (the story so far tells them).
 * @returns {{ text: string, tokens: number, kept: string[] }}
 */
export function buildStoryRecord(store, roster, { scene = [], newest = '', recentText = '', recentIds = null, similarity = null, searches = [], skip = new Set(), budget = 0, latest = true, important = null, mode = 'off' } = {}) {
    const none = { text: '', tokens: 0, kept: [] };
    if (!(budget > 0)) return none;
    const items = storyItems(store, roster).filter(x => !skip.has(x.id) && !(recentIds?.size && x.messageId !== null && recentIds.has(Number(x.messageId))));
    if (!items.length) return none;
    const textOf = (x) => x.search;
    const near = wordScores(items, newest, { textOf });
    const wide = wordScores(items, recentText, { textOf });
    const found = searches.map(q => wordScores(items, q, { textOf }));
    const fit = (x) => Math.max(near.get(x.id) || 0, WINDOW_WEIGHT * (wide.get(x.id) || 0), ...found.map(f => 0.9 * (f.get(x.id) || 0)), 0)
        + 0.5 * (similarity?.get(x.id) || 0);
    const canon = roster.canon || ((id) => id);
    const here = [...new Set(scene.map(canon))].filter(id => roster.has(id));
    const nameOf = (id) => roster.nameOf(id) || '';
    const whoKnows = (x) => {
        // A memory with no event only says who keeps it, not who else was there.
        if (!x.event) return `from ${[...x.knows].map(id => nameOf(canon(id))).filter(Boolean)[0] || 'someone'}'s memory`;
        const known = new Set([...x.knows].map(canon));
        const names = [...new Set(here.filter(id => known.has(id)).map(nameOf).filter(Boolean))];
        if (names.length && names.length === new Set(here.map(nameOf).filter(Boolean)).size) return 'everyone here knows';
        if (names.length) return `known here to ${names.join(', ')}`;
        const others = [...new Set([...known].map(nameOf).filter(Boolean))].slice(0, 4);
        return others.length ? `nobody here knows; ${others.join(', ')} ${others.length > 1 ? 'do' : 'does'}` : 'nobody here knows';
    };
    // What was said goes with the events that fit the newest message, not with those that only fill the room.
    const lineOf = (x, said) => `- ${/[.!?…"']$/.test(x.text) ? x.text : `${x.text}.`}${said && x.said ? ` ${x.said}` : ''} (${whoKnows(x)})`;

    let used = tokens(STORY_HEADING) + 2;
    // How late in the story each happened: by its message, since a message can be read long after the ones that follow it.
    const byOrder = [...items].sort((a, b) => a.order - b.order);
    const late = new Map();
    let upTo = -1;
    for (const x of byOrder) {
        if (Number.isInteger(x.messageId)) { upTo = Math.max(upTo, x.messageId); late.set(x.id, x.messageId); } else late.set(x.id, upTo + 0.5);
    }
    const kept = [];
    const dates = new Set();
    const add = (x, room, said = false) => {
        const words = wordSet(x.text);
        if (kept.some(k => alike(k.words, words) >= 0.7)) return true;
        let line = lineOf(x, said);
        const dateCost = dates.has(x.date) ? 0 : tokens(x.date) + 1;
        // No room for what was said as well: the line alone.
        if (said && used + tokens(line) + 1 + dateCost > room) line = lineOf(x, false);
        const cost = tokens(line) + 1 + dateCost;
        if (used + cost > room) return false;
        used += cost;
        dates.add(x.date);
        kept.push({ ...x, line, words });
        return true;
    };
    // What happened in a scene marked important: with "Always sent", first and in the whole room; with "Sent before others", first of what fits.
    const marked = (x) => mode !== 'off' && Boolean(important?.has(x.id));
    if (mode === 'always') for (const x of items.filter(marked).sort((a, b) => late.get(b.id) - late.get(a.id) || b.order - a.order)) if (!add(x, budget, true)) break;
    const ranked = items.map(x => ({ x, s: fit(x) + (marked(x) ? 1 : 0) })).filter(r => r.s >= FIT_FLOOR).sort((a, b) => b.s - a.s || b.x.order - a.x.order);
    for (const r of ranked) if (!add(r.x, budget * FIT_SHARE, true)) break;
    const have = new Set(kept.map(k => k.id));
    if (latest) for (const x of [...items].sort((a, b) => late.get(b.id) - late.get(a.id) || b.order - a.order)) if (!have.has(x.id) && !add(x, budget)) break;
    if (!kept.length) return none;

    // Story order: by day where the dates can be read (a message can be read late), then as they were kept.
    const dayOf = (x) => storyDay(x.date);
    kept.sort((a, b) => {
        const [da, db] = [dayOf(a), dayOf(b)];
        if (da && db && da !== db) return da < db ? -1 : 1;
        return late.get(a.id) - late.get(b.id) || a.order - b.order;
    });
    const lines = [STORY_HEADING];
    let last = null;
    for (const k of kept) {
        if (k.date !== last && (k.date || last)) lines.push(k.date ? `${k.date}:` : 'Date not known:');
        last = k.date;
        lines.push(k.line);
    }
    const text = lines.join('\n');
    return { text, tokens: tokens(text), kept: kept.map(k => k.id) };
}

/* ---- the date a record really has ---------------------------------------------------------- */

/**
 * Records read late were given the story's date at that moment instead of their own message's. Puts the date of
 * the message each came from on every record nobody has changed since. Changes the store in place.
 *
 * @param {object} store
 * @param {(messageId: number) => string} dateAt the date written on that message itself, or ''
 * @param {(date: string) => boolean} [only] only records whose date now passes this are put right
 * @returns {number} how many records got another date
 */
export function repairDates(store, dateAt, only = () => true) {
    let n = 0;
    const seen = new Map();
    const right = (rec) => {
        const id = rec.source?.messageId;
        if (rec.source?.type !== 'chat' || !Number.isInteger(id) || rec.created_at !== rec.updated_at) return '';
        if (!seen.has(id)) seen.set(id, String(dateAt(id) || ''));
        return seen.get(id);
    };
    const differs = (old, now) => now && storyDay(now) && storyDay(old) !== storyDay(now);
    for (const list of ['events', 'memories', 'moments']) {
        for (const rec of store[list] || []) {
            const now = right(rec);
            if (!differs(rec.date, now) || !only(rec.date)) continue;
            rec.date = now;
            if (list === 'events') rec.date_precision = 'day';
            n++;
        }
    }
    for (const k of store.knowledge || []) {
        const now = right(k);
        if (k.since && differs(k.since.date, now) && only(k.since.date)) { k.since.date = now; n++; }
    }
    return n;
}

/* ---- people whose cards have new IDs ------------------------------------------------------- */

/** Every person's ID the store uses, the player's left out. */
export function idsInStore(store) {
    const ids = new Set();
    walkIds(store, (id) => { ids.add(id); return id; });
    return ids;
}

/** Passes every person's ID in the store through `change`. */
function walkIds(store, change) {
    const one = (o, key) => { if (o && typeof o[key] === 'string' && o[key] && !isPlayer(o[key])) o[key] = change(o[key]); };
    const many = (o, key) => { if (Array.isArray(o?.[key])) o[key] = [...new Set(o[key].map(id => (typeof id === 'string' && id && !isPlayer(id) ? change(id) : id)))]; };
    for (const m of [...(store.memories || []), ...(store.archive?.index || [])]) { one(m, 'holder'); for (const q of m.quotes || []) one(q, 'speaker'); }
    for (const r of [...(store.relationships || []), ...(store.moments || [])]) { one(r, 'from'); one(r, 'to'); }
    for (const k of store.knowledge || []) { one(k, 'holder'); one(k, 'source_char'); }
    for (const e of store.events || []) {
        one(e, 'by'); many(e, 'participants'); many(e, 'unaware');
        for (const w of e.witnesses || []) one(w, 'id');
        for (const q of e.quotes || []) one(q, 'speaker');
        if (e.secret) many(e.secret, 'owners');
    }
    for (const l of store.loops || []) { one(l, 'owes'); one(l, 'to'); many(l, 'aware'); }
    for (const d of store.deaths || []) { one(d, 'who'); one(d, 'by'); }
    for (const r of store.reputation || []) one(r, 'who');
}

const fold = (s) => clean(s).toLowerCase();

/** Keeps the name each ID in the store goes by now, so the person can be found if their card gets another ID. */
export function noteNames(store, roster) {
    const names = { ...(store.names || {}) };
    for (const id of idsInStore(store)) {
        const name = roster.has(id) ? clean(roster.nameOf(id)) : '';
        if (name) names[id] = name.slice(0, 80);
    }
    store.names = names;
    return names;
}

/**
 * Gives everything kept under an ID no card has any more to the one card with that person's name. A name no card or
 * several cards have is left alone and reported. Changes the store in place.
 *
 * @param {object} store
 * @param {object} roster
 * @param {Record<string, string>} [more] names known from elsewhere (the chat's scene list), by ID
 * @returns {{ moved: Map<string, string>, lost: string[] }} lost: the IDs nobody could be found for
 */
export function relinkPeople(store, roster, more = {}) {
    const names = { ...more, ...(store.names || {}) };
    const byName = new Map();
    for (const p of roster.people || []) {
        if (p.player) continue;
        const key = fold(p.name);
        byName.set(key, byName.has(key) ? null : p.id);
    }
    const moved = new Map();
    const lost = [];
    // Names written as they are in the story ("Yoruichi" as who said a quote) are no IDs.
    const looksLikeId = (id) => id in names || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id);
    for (const id of idsInStore(store)) {
        if (roster.has(id) || !looksLikeId(id)) continue;
        const to = byName.get(fold(names[id]));
        if (names[id] && to) moved.set(id, to); else lost.push(id);
    }
    if (moved.size) {
        walkIds(store, (id) => moved.get(id) || id);
        for (const map of [store.pronouns, store.feelings]) {
            for (const [from, to] of moved) if (map && typeof map === 'object' && from in map) { if (!(to in map)) map[to] = map[from]; delete map[from]; }
        }
        for (const [from, to] of moved) store.backstoryOff = (store.backstoryOff || []).map(id => (id.startsWith(`back:${from}:`) ? `back:${to}:${id.slice(from.length + 6)}` : id));
        for (const [from, to] of moved) { if (store.names?.[from]) { store.names[to] = store.names[from]; delete store.names[from]; } }
    }
    return { moved, lost };
}
