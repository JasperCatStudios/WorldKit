/**
 * WorldKit Cognition: backstory, and one person's memories day by day (fork).
 *
 * What a character already remembers when a story starts. It is written on the card (char.backstory), so it belongs to the
 * character and comes along into every chat; a chat can leave a piece out (store.backstoryOff). Nothing of it is copied into
 * a chat: before anything is sent, withBackstory() lays it over the chat's store as memories of that person, so it is
 * picked by the same rules as the rest, and a change on the card counts everywhere at once.
 *
 * The rest is what the profile's Memories page reads: the open chat's memories of one person, by story day and scene.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { str, newId, normalizeMemory, TEXT, UNLISTED_PREFIX } from './cognition-store-core.js';
import { peopleOf, sceneOf } from './cognition-group-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Most pieces one card keeps. */
export const BACKSTORY_MOST = 200;
/** How much a piece matters, plain and with "Matters a lot" ticked (80 and more goes even when nothing brings it up). */
export const BACKSTORY_IMPORTANCE = Object.freeze({ plain: 60, big: 85 });
export const BACKSTORY_TITLE = 'Before the story';
export const BACKSTORY_PREFIX = 'back:';

/** One piece, repaired: { id, text, when, about: { to, name }, big }. about goes by name too, so it survives a move to another install. */
export function normalizeBackstoryPiece(raw) {
    const r = isObj(raw) ? raw : {};
    const about = isObj(r.about) ? r.about : { name: r.about };
    return {
        id: str(r.id, 60).replace(/[^\w-]/g, '') || newId('bs'),
        text: str(r.text, TEXT.summary),
        when: str(r.when, TEXT.date),
        about: { to: str(about.to, 120), name: str(about.name, TEXT.name) },
        big: r.big === true,
    };
}

/** A card's backstory, repaired: pieces with text, each ID once. Safe on garbage. */
export function normalizeBackstory(raw) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
        const p = normalizeBackstoryPiece(item);
        if (!p.text) continue;
        if (seen.has(p.id)) p.id = newId('bs');
        seen.add(p.id);
        out.push(p);
        if (out.length >= BACKSTORY_MOST) break;
    }
    return out;
}

/** For a character file: IDs of people mean nothing elsewhere, so only their name goes. {} when there is none. */
export function backstoryForExport(raw) {
    const list = normalizeBackstory(raw);
    return list.length ? { backstory: list.map(p => ({ id: p.id, text: p.text, ...(p.when ? { when: p.when } : {}), ...(p.about.name ? { about: p.about.name } : {}), ...(p.big ? { big: true } : {}) })) } : {};
}

/** The ID a piece goes by as a memory, and in a chat's list of what it leaves out. It holds the card's, so two cards never share one. */
export const backstoryId = (charId, pieceId) => `${BACKSTORY_PREFIX}${charId}:${pieceId}`;
export const isBackstoryId = (id) => String(id || '').startsWith(BACKSTORY_PREFIX);

/** Who a piece is about, by the name they go by now; '' for nobody in particular. */
export function aboutName(piece, roster) {
    const { to, name } = piece.about;
    if (to && roster?.has?.(to)) return roster.nameOf(to);
    return name || (to.startsWith(UNLISTED_PREFIX) ? to.slice(UNLISTED_PREFIX.length) : '');
}

/** One piece as a memory of its character. */
export function backstoryMemory(charId, piece, roster) {
    const about = aboutName(piece, roster);
    return {
        ...normalizeMemory({
            holder: charId, title: BACKSTORY_TITLE, summary: piece.text, date: piece.when, type: 'experience',
            importance: piece.big ? BACKSTORY_IMPORTANCE.big : BACKSTORY_IMPORTANCE.plain, triggers: about ? [about] : [], source: { type: 'hand' },
        }, 0),
        // Not shortened with the rest: a long card ID must not cost the piece its own.
        id: backstoryId(charId, piece.id),
        backstory: true,
    };
}

/**
 * Every piece that counts in this chat, as memories. The player's own card gives none: what the player remembers is theirs.
 * @param {object} store
 * @param {object[]} characters
 * @param {object} roster makeRoster(...)
 */
export function backstoryMemories(store, characters, roster) {
    const off = new Set(store?.backstoryOff || []);
    const out = [];
    for (const c of Array.isArray(characters) ? characters : []) {
        if (!c?.id || !Array.isArray(c.backstory) || !c.backstory.length) continue;
        const id = String(c.id);
        if (!roster.has(id) || roster.get(id)?.player) continue;
        for (const p of normalizeBackstory(c.backstory)) if (!off.has(backstoryId(id, p.id))) out.push(backstoryMemory(id, p, roster));
    }
    return out;
}

/** A copy of the store with everyone's backstory among the memories. For what is sent or searched only: never save it. */
export function withBackstory(store, characters, roster) {
    if (!store) return store;
    const extra = backstoryMemories(store, characters, roster);
    return extra.length ? { ...store, memories: store.memories.concat(extra) } : store;
}

/** Leaves a piece out of this chat, or takes it back in. */
export function setBackstoryOff(store, id, off) {
    const list = new Set(store.backstoryOff || []);
    if (off) list.add(id); else list.delete(id);
    store.backstoryOff = [...list];
    return off;
}

/* ---- one person's memories by day ---------------------------------------------------------- */

const WEEKDAY = /^(?:sun|mon|tues|wednes|thurs|fri|satur)day,?\s+/i;
/** A story day without its weekday, so "Saturday, May 2, 2026" and "May 2, 2026" are one. */
export const plainDate = (date) => str(date, TEXT.date).replace(WEEKDAY, '');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Where a plain date stands among others, or null when it cannot be told ("the third day of frost"). */
function dayNumber(label) {
    const m = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{1,4}))?$/i.exec(label);
    const month = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
    return month < 0 ? null : { year: m[3] ? Number(m[3]) : null, n: month * 40 + Number(m[2]) };
}

/** What a scene's heading says besides its day, and that day. */
function placeAndDay({ key, title }) {
    const tail = key.split('|').pop() || '';
    if (!tail) return { place: key ? title : '', day: '' };
    return { place: title.length > tail.length ? title.slice(0, -tail.length).replace(/\s*·\s*$/, '') : '', day: title.slice(-tail.length) };
}

/**
 * What one person remembers in this chat, newest day first. Older memories, whose full text waits in the chat's memory file, are
 * in it by their index line, so no file is read.
 * @param {object} store
 * @param {string} who the character's ID
 * @param {object} index groupIndex(store)
 * @param {{ canon?: Function }} [o]
 * @returns {{ total: number, days: { key: string, label: string, count: number,
 *   scenes: { key: string, place: string, memories: { m: object, with: string[] }[], views: { to: string, status: string }[] }[] }[] }}
 */
export function memoryDays(store, who, index, { canon = (id) => id } = {}) {
    const days = new Map();
    let total = 0;
    const sceneFor = (kind, r) => {
        const found = sceneOf(kind, r, index);
        const { place, day } = placeAndDay(found);
        const label = plainDate(day);
        const dayKey = label.toLowerCase();
        if (!days.has(dayKey)) days.set(dayKey, { key: dayKey, label, count: 0, order: -1, scenes: new Map() });
        const d = days.get(dayKey);
        if (!d.scenes.has(found.key)) d.scenes.set(found.key, { key: found.key, place, order: -1, memories: [], views: [] });
        const s = d.scenes.get(found.key);
        // Memories say when a scene was; a changed view only where there are none.
        if (kind === 'memory' || !s.memories.length) {
            d.order = Math.max(d.order, r.story_order || 0);
            s.order = Math.max(s.order, r.story_order || 0);
        }
        return { d, s };
    };
    for (const m of [...(store.memories || []), ...(store.archive?.index || [])]) {
        if (m.holder !== who) continue;
        const { d, s } = sceneFor('memory', m);
        s.memories.push({ m, with: peopleOf('memory', m, { events: index.events, canon }).filter(id => id !== who) });
        d.count += 1;
        total += 1;
    }
    // When they came to see somebody differently: only what the story changed, and only when the words are other ones.
    for (const rel of store.relationships || []) {
        if (rel.from !== who || !rel.to) continue;
        let before = '';
        for (const st of [...(rel.history || []), rel]) {
            const status = st.status;
            if (!status || status === before) continue;
            before = status;
            const type = st.source?.type;
            if (type !== 'chat' && type !== 'activity') continue;
            const probe = { holder: who, from: who, source: st.source, story_order: st.story_order };
            if (!sceneOf('view', probe, index).key) continue;
            sceneFor('view', probe).s.views.push({ to: canon(rel.to), status });
        }
    }
    const byOrder = (a, b) => b.order - a.order;
    // An early message read again gets a late place in the order, so days go by their dates whenever every one can be told.
    const at = new Map([...days.values()].filter(d => d.key).map(d => [d, dayNumber(d.label)]));
    const known = [...at.values()];
    const dated = known.every(Boolean) && new Set(known.map(x => x.year === null)).size < 2;
    // The year is only said when there is more than one.
    const oneYear = dated && known.length > 0 && known[0].year !== null && known.every(x => x.year === known[0].year);
    const byDay = (a, b) => (dated && a.key && b.key ? at.get(b).year - at.get(a).year || at.get(b).n - at.get(a).n : 0) || byOrder(a, b);
    return {
        total,
        // What has no day goes last.
        days: [...days.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || byDay(a, b)).map(d => ({
            key: d.key, label: oneYear && at.get(d) ? d.label.replace(/,?\s+\d{1,4}$/, '') : d.label, count: d.count,
            scenes: [...d.scenes.values()].sort(byOrder).map(({ key, place, memories, views }) => ({ key, place, memories: memories.sort((a, b) => (b.m.story_order || 0) - (a.m.story_order || 0)), views })),
        })),
    };
}

/**
 * A day with only its `most` weightiest memories, in their scenes; a scene left with nothing goes.
 * @returns {{ scenes: object[], left: number }} left: how many are not shown
 */
export function strongestOf(day, most) {
    if (day.count <= most) return { scenes: day.scenes, left: 0 };
    const keep = new Set(day.scenes.flatMap(s => s.memories.map(x => x.m)).sort((a, b) => (b.importance || 0) - (a.importance || 0) || (b.story_order || 0) - (a.story_order || 0)).slice(0, most));
    return { scenes: day.scenes.map(s => ({ ...s, memories: s.memories.filter(x => keep.has(x.m)) })).filter(s => s.memories.length || s.views.length), left: day.count - keep.size };
}
