/**
 * WorldKit Cognition: one way to sort what is kept, for the tracker under a reply (fork; the Cognition screen names its scenes from here too):
 * by character, by activity, or by kind (how it always was).
 *
 * An entry is shown once, whoever it is about. By character it stands under the person it belongs to (who remembers, who sees, who
 * promised), and everyone else it is about gets a line that leads to it instead of a copy. Asked for one person, everything about them
 * stands together.
 *
 * An activity is something that happened. Under one reply each thing that happened is a heading, with what came of it below. The
 * screen's lists hold hundreds of them, so there the heading is the scene (the place and the story day), or the hunt,
 * game or other activity it came from.
 *
 * People are IDs all through, so two characters of one name stay two. Pure: no DOM, no SillyTavern imports.
 */

import { keyWords } from './cognition-record-core.js';

export const GROUP_BY = Object.freeze({ character: 'By character', activity: 'By activity', kind: 'By kind' });

/** What the entries of nobody in particular go under. */
export const NOBODY = 'Nobody in particular';
const NAMED = 'name:';

const lower = (s) => String(s ?? '').trim().toLowerCase();
const eventIdOf = (kind, r) => (kind === 'event' ? r.id : r?.event_id || '');

/** What the sorting asks of a store, looked up once: its events, where each message took place, and what each activity is called. */
export function groupIndex(store) {
    const events = new Map((store?.events || []).map(e => [e.id, e]));
    const scenes = new Map();
    for (const list of [store?.events, store?.memories]) for (const r of list || []) {
        const at = r.source?.messageId;
        if (r.source?.type === 'chat' && r.place && Number.isInteger(at) && !scenes.has(at)) scenes.set(at, { place: r.place, date: r.date });
    }
    // A memory of an activity is titled with its name; the moment shared then has the same key. A view's change has its own reading.
    const activities = new Map();
    for (const m of store?.memories || []) if (m.source?.type === 'activity' && m.source.key) activities.set(`${m.source.key}|${m.holder}`, { label: m.title, date: m.date });
    const moments = new Map((store?.moments || []).map(m => [`act:${m.id}`, m]));
    for (const r of store?.reads || []) if (r.pass === 'activity') activities.set(r.key, { label: r.label, date: moments.get(r.key)?.date });
    return { events, scenes, activities };
}

/**
 * The activity an entry came from, as it was saved: { label, date }, or null. A view is its activity's while that was the last to change it.
 * @param {object} r
 * @param {{ activities: Map }} index from groupIndex
 */
export function activityOf(r, index) {
    const view = r?.changed_by !== undefined && r.changed_by !== '';
    const key = view ? r.changed_by : r?.source?.key;
    if (view ? !String(key).startsWith('act:') : r?.source?.type !== 'activity') return null;
    const kept = index.activities.get(key) || index.activities.get(`${key}|${r.holder || r.from}`) || index.activities.get(`act:${r.id}`);
    return { label: r.source?.label || kept?.label || '', date: r.date || kept?.date || '' };
}

/** The heading of an activity: { key, title }, and apart: its name, the story day, and that it is one. */
export const activityHeading = ({ label, date }) => ({
    key: `activity|${lower(label)}|${lower(date)}`, title: [label ? `${label} (activity)` : 'An activity', date].filter(Boolean).join(' · '),
    name: label || 'An activity', day: date || '', activity: true,
});

/**
 * Who an entry is about, one ID each, the person it belongs to first. Someone who only saw it happen is not counted: in a full room that
 * would be everybody. Family, circle and death entries keep names, so `idOf` finds their person; one it cannot find goes by the name.
 * @param {string} kind memory, event, knowledge, moment, relationship, change, loop, closed, kinChange, reputation, death or dead
 * @param {object} r the record
 * @param {{ events?: Map, canon?: Function, idOf?: Function }} [o]
 * @returns {string[]}
 */
export function peopleOf(kind, r, { events = new Map(), canon = (id) => id, idOf = () => '' } = {}) {
    if (!r) return [];
    const named = (name) => (lower(name) ? idOf(name) || `${NAMED}${String(name).trim()}` : '');
    const ofEvent = (e) => {
        if (!e) return [];
        // A claim about something else is about its teller and the people of that something, not about everyone it was told to: a
        // family tree's cover story is told to the whole cast (Jessica, Dec 31: Isshin's story stood under Uryu and 38 others).
        const covered = e.kind === 'claim' && e.about ? events.get(e.about) : null;
        if (covered) return [e.by, ...(covered.secret?.owners || []), ...(covered.participants || [])];
        return [e.kind === 'claim' ? e.by : '', ...(e.secret?.owners || []), ...(e.participants || [])];
    };
    const raw = {
        memory: () => [r.holder, ...ofEvent(events.get(r.event_id))],
        knowledge: () => [r.holder, r.source_char, ...ofEvent(events.get(r.event_id))],
        event: () => ofEvent(r),
        moment: () => [r.from, r.to], relationship: () => [r.from, r.to], change: () => [r.from, r.to],
        loop: () => [r.owes, r.to], closed: () => [r.owes, r.to],
        // A fight or a truce is between circles, not people.
        kinChange: () => (['conflict', 'truce'].includes(r.op) ? [] : [named(r.who), ['join', 'leave'].includes(r.op) ? '' : named(r.with)]),
        reputation: () => [named(r.who)], death: () => [named(r.who)], dead: () => [named(r.who)],
    }[kind]?.() || [];
    return [...new Set(raw.filter(Boolean).map(id => canon(id) || id))];
}

/** The name to show for an ID that peopleOf gave. */
export const personName = (id, nameOf) => (id.startsWith(NAMED) ? id.slice(NAMED.length) : nameOf(id) || 'Someone');

/** The names of a roster's people, also of cards that are gone. Where a card has the player's own name, the player is told apart from it. */
export function namesOf(roster, store) {
    const same = Boolean(roster.player) && roster.people.some(p => !p.player && lower(p.name) === lower(roster.player.name));
    return (id) => { const name = roster.nameOf(id) || store?.names?.[id] || ''; return same && id === roster.player.id ? `${name} (you)` : name; };
}

/** Everyone the entries are about, most entries first, then by name: [{ id, name, count }]. */
export function peopleIn(items, people, nameOf) {
    const count = new Map();
    for (const it of items) for (const id of people(it)) count.set(id, (count.get(id) || 0) + 1);
    return [...count].map(([id, n]) => ({ id, name: personName(id, nameOf), count: n })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * Entries under the people they are about, each entry once.
 * @param {object[]} items in the order they are to stand
 * @param {{ people: (item: object) => string[], nameOf: Function, only?: string }} o only: everything about this one person, together
 * @returns {{ id: string, title: string, items: object[], count: number, also: { count: number, under: string[] } | null }[]}
 *   People with an entry of their own come first. count: all that is about them; also: what of it stands under other people, and under whom.
 */
export function byCharacter(items, { people, nameOf, only = '' }) {
    if (only) {
        const mine = items.filter(it => people(it).includes(only));
        return mine.length ? [{ id: only, title: personName(only, nameOf), items: mine, count: mine.length, also: null }] : [];
    }
    const groups = new Map();
    const of = (id) => { if (!groups.has(id)) groups.set(id, { id, items: [], more: 0, under: new Set() }); return groups.get(id); };
    for (const it of items) {
        const [home = '', ...rest] = people(it);
        of(home).items.push(it);
        for (const id of rest) { const g = of(id); g.more += 1; g.under.add(home); }
    }
    return [...groups.values()].map(g => ({
        id: g.id, title: g.id ? personName(g.id, nameOf) : NOBODY, items: g.items, count: g.items.length + g.more,
        also: g.more ? { count: g.more, under: [...g.under].map(id => personName(id, nameOf)) } : null,
    })).sort((a, b) => Number(!a.id) - Number(!b.id) || Number(!a.items.length) - Number(!b.items.length) || b.count - a.count || a.title.localeCompare(b.title));
}

/* ---- activities under one reply ------------------------------------------------------------ */

/**
 * What came of each thing that happened in a reply. An entry goes with the event it was kept with. One kept with none goes with the event
 * that has all of its people and shares the most words with it; when two fit alike, or none does, it is left out of them all.
 * @param {{ kind: string, record: object }[]} items
 * @param {{ people: (item: object) => string[], words: (item: object) => string, names?: string[] }} o names: words that tell no event from another
 * @returns {{ head: object|null, items: object[] }[]} the last one has no head when something fits nowhere
 */
export function byEvent(items, { people, words, names = [] }) {
    const plain = new Set(names.flatMap(n => [...keyWords(n)]));
    const telling = (text) => [...keyWords(text)].filter(w => !plain.has(w));
    const groups = items.filter(it => it.kind === 'event').map(head => ({ head, items: [], who: new Set(people(head)), said: new Set(telling(`${head.record.summary} ${head.record.narrative || ''}`)) }));
    const rest = [];
    for (const it of items) {
        if (it.kind === 'event') continue;
        const id = eventIdOf(it.kind, it.record);
        const own = id && groups.find(g => g.head.record.id === id);
        if (own) { own.items.push(it); continue; }
        const mine = people(it);
        const fit = !mine.length ? [] : groups.filter(g => mine.every(p => g.who.has(p)));
        const said = telling(words(it));
        const ranked = fit.map(g => ({ g, n: said.filter(w => g.said.has(w)).length })).sort((a, b) => b.n - a.n);
        if (ranked.length === 1 || (ranked.length && ranked[0].n > ranked[1].n)) ranked[0].g.items.push(it);
        else rest.push(it);
    }
    const out = groups.map(({ head, items: under }) => ({ head, items: under }));
    if (rest.length) out.push({ head: null, items: rest });
    return out;
}

/* ---- scenes, for the long lists ------------------------------------------------------------ */

/** "Karakura Town - Urahara Shop - Main Room" and "Urahara Shop - Main Room" are one place: the town in front comes and goes. */
const placeParts = (place) => String(place || '').split(/\s+[-–—]\s+|\s*,\s*/).map(s => s.trim()).filter(Boolean).slice(-2);

/**
 * The scene an entry is from: { key, title, name, day, activity }, or the activity. Its own place and day, else its event's, else those of the message it was read from.
 * @param {string} kind
 * @param {object} r
 * @param {{ events: Map, scenes: Map, activities: Map }} index from groupIndex
 */
export function sceneOf(kind, r, index) {
    const played = activityOf(r, index);
    if (played) return activityHeading(played);
    const ev = kind === 'event' ? null : index.events.get(r?.event_id);
    // A view says which reading changed it last; its source is the first one.
    const at = r?.changed_by ? Number.parseInt(r.changed_by, 10) : r?.source?.messageId;
    const seen = [r, ev, index.scenes.get(at)].filter(Boolean);
    const place = placeParts(seen.find(x => x.place)?.place);
    const date = seen.find(x => x.date)?.date || '';
    if (!place.length && !date) return { key: '', title: 'No scene noted', name: 'No scene noted', day: '', activity: false };
    return { key: `${place.map(lower).join('/')}|${lower(date)}`, title: [place.join(', '), date].filter(Boolean).join(' · '), name: place.join(', ') || 'Place not noted', day: date, activity: false };
}

/** Entries under a heading each, headings in the order they first come up; the one with no key last. */
export function byHeading(items, headingOf) {
    const groups = new Map();
    for (const it of items) {
        const { key, title } = headingOf(it);
        if (!groups.has(key)) groups.set(key, { id: key, title, items: [], count: 0, also: null });
        const g = groups.get(key);
        g.items.push(it); g.count += 1;
    }
    return [...groups.values()].sort((a, b) => Number(!a.id) - Number(!b.id));
}

/** "Ichigo", "Ichigo and Rukia", "Ichigo, Rukia and 3 others" */
export function shortNames(names, most = 3) {
    if (names.length <= most) return names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    return `${names.slice(0, most - 1).join(', ')} and ${names.length - most + 1} others`;
}
