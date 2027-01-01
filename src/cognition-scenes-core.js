/**
 * WorldKit Cognition: the chat's entries laid out scene by scene, for the Cognition screen (fork).
 *
 * The screen's menu is the story: scenes and activities by day, and in each what happened and what each person took from it. The same
 * entries can be looked at by who they are about. Whose mind is shown narrows all of it to one person.
 *
 * An entry is something one person holds: a memory, what someone knows, how someone sees another, a moment toward someone, a secret,
 * unfinished business. What happened itself belongs to the scene, not to a person. An entry WorldKit can place in no scene goes in a
 * last one of its own, so nothing is ever out of reach.
 *
 * People are IDs all through, so two characters of one name stay two. Pure: no DOM, no SillyTavern imports.
 */

import { activityChanges, addRecord, isPlayerId } from './cognition-store-core.js';
import { knowsLoop, loopScore } from './cognition-loops-core.js';
import { whoKnowsEvent } from './cognition-view-core.js';
import { activityHeading, groupIndex, peopleOf, sceneOf } from './cognition-group-core.js';

/** The kinds of entry, in the order they stand under a person. */
export const ENTRY_KINDS = Object.freeze({
    relationship: 'Relationships', moment: 'Moments', memory: 'Memories', knowledge: 'Knowledge', secret: 'Secrets', loop: 'Unfinished business',
});

const lower = (s) => String(s ?? '').trim().toLowerCase();

/** Whether a text holds every word typed. */
export function matchesQuery(text, query) {
    const words = lower(query).split(/\s+/).filter(Boolean);
    const hay = lower(text);
    return words.every(w => hay.includes(w));
}

/**
 * Where in the story each record stands, as a message number. A record not read from a message (an activity, one written by hand) stands
 * just after the newest message read before it was made: `story_order` counts what was kept, so an older message read later has a high one.
 */
function placer(store) {
    const read = [];
    for (const list of [store.events, store.memories, store.knowledge]) for (const r of list || []) {
        if (r.source?.type === 'chat' && Number.isInteger(r.source.messageId)) read.push([r.story_order || 0, r.source.messageId]);
    }
    read.sort((a, b) => a[0] - b[0]);
    let most = 0;
    for (const x of read) { most = Math.max(most, x[1]); x[1] = most; }
    return (r) => {
        const changed = r.changed_by ? Number.parseInt(r.changed_by, 10) : NaN;
        if (Number.isInteger(changed)) return changed;
        if (r.source?.type === 'chat' && Number.isInteger(r.source.messageId)) return r.source.messageId;
        let lo = 0; let hi = read.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (read[mid][0] <= (r.story_order || 0)) lo = mid + 1; else hi = mid; }
        return lo ? read[lo - 1][1] + 0.5 : 0;
    };
}

/**
 * Every entry of the chat and every scene.
 *
 * @param {object} store
 * @param {{ canon?: Function, idOf?: Function }} [roster]
 * @returns {{ entries: Entry[], scenes: Map<string, Scene>, events: Map }}
 * @typedef {{ key: string, kind: string, r: object, ev: object|null, who: string, to: string, about: string[], scene: string, at: number, order: number }} Entry
 *   who: whose it is ('' for nobody); to: the other side of a view or a moment; about: everyone else it is about
 * @typedef {{ key: string, name: string, day: string, activity: boolean, at: number, from: number|null, until: number|null, entries: Entry[], events: object[] }} Scene
 *   from, until: the messages it was read from
 */
export function layOut(store, { canon = (id) => id, idOf = () => '' } = {}) {
    const index = groupIndex(store);
    const at = placer(store);
    const id = (x) => (x ? canon(x) || x : '');
    const scenes = new Map();
    const entries = [];
    const sceneFor = (heading, pos, r) => {
        if (!scenes.has(heading.key)) scenes.set(heading.key, { ...heading, at: -1, from: null, until: null, entries: [], events: [] });
        const s = scenes.get(heading.key);
        s.at = Math.max(s.at, pos);
        if (r.source?.type === 'chat' && Number.isInteger(pos)) { s.from = Math.min(s.from ?? pos, pos); s.until = Math.max(s.until ?? pos, pos); }
        return s;
    };
    const add = (kind, groupKind, r, who, { ev = null, to = '', heading = null, key = `${kind}:${r.id}`, people = null } = {}) => {
        const pos = at(r);
        const s = sceneFor(heading || sceneOf(groupKind, r, index), pos, r);
        const me = id(who);
        const about = (people || peopleOf(groupKind, r, { events: index.events, canon, idOf })).filter(p => p !== me);
        const entry = { key, kind, r, ev, who: me, to: id(to), about, scene: s.key, at: pos, order: r.story_order || 0 };
        entries.push(entry);
        s.entries.push(entry);
    };
    for (const e of store.events || []) {
        sceneFor(sceneOf('event', e, index), at(e), e).events.push(e);
        for (const owner of e.secret ? new Set(e.secret.owners.map(id)) : []) add('secret', 'event', e, owner, { ev: e, key: `secret:${e.id}:${owner}` });
    }
    for (const m of store.memories || []) add('memory', 'memory', m, m.holder, { ev: index.events.get(m.event_id) || null });
    for (const k of store.knowledge || []) {
        const ev = index.events.get(k.event_id);
        if (!ev || k.status !== 'current') continue;
        // Whoever keeps a secret knows it: the secret says so already, unless they have a part of it wrong.
        if (ev.secret?.owners.some(o => id(o) === id(k.holder)) && k.awareness === 'full' && !k.believed_version) continue;
        add('knowledge', 'knowledge', k, k.holder, { ev });
    }
    for (const r of store.relationships || []) {
        if (id(r.from) === id(r.to)) continue;
        add('relationship', 'relationship', r, r.from, { to: r.to });
        // The view stands with whatever changed it last. Every other activity that changed it is told too, with that activity.
        for (const a of activityChanges(store, r.id)) {
            if (r.changed_by !== a.key) add('relationship', 'relationship', r, r.from, { to: r.to, key: `relationship:${r.id}:${a.key}`, heading: activityHeading(index.activities.get(a.key) || a) });
        }
    }
    for (const m of store.moments || []) add('moment', 'moment', m, m.from, { to: m.to });
    for (const l of store.loops || []) add('loop', 'loop', l, l.owes || l.to || '');
    return { entries, scenes, events: index.events };
}

/** Whether an entry is in someone's mind: it is theirs, or the other side of it is, or it is unfinished business they know of. */
export const isIn = (entry, who) => entry.who === who || (entry.kind === 'loop' ? knowsLoop(entry.r, who) || entry.about.includes(who) : entry.to === who);

/** Whether someone was part of what happened. */
export const tookPart = (ev, who, canon = (id) => id) => [ev.by, ...(ev.participants || []), ...(ev.secret?.owners || [])].some(p => p && canon(p) === who);

/**
 * What someone heard said in a scene, and the notes of it that are theirs to know: from what happened that they took part in
 * or saw (not what they slept through or were kept out of), and from their own memories. With nobody given, everyone's.
 * Quotes are words said aloud, never thoughts (spoken-core.js).
 *
 * @returns {{ said: { speaker: string, text: string }[], notes: string[] }} oldest first, each once
 */
export function heardIn(scene, who = '', canon = (id) => id) {
    const said = [];
    const notes = [];
    const seen = new Set();
    const squash = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const say = (q) => {
        const text = String(q?.text || '').trim();
        const speaker = String(q?.speaker || '').trim();
        const k = squash(text);
        if (!text || !speaker || k.length < 3 || seen.has(k)) return;
        seen.add(k);
        said.push({ speaker, text });
    };
    const there = (ev) => {
        if (!who) return true;
        if ((ev.unaware || []).some(id => canon(id) === who)) return false;
        if (ev.secret) return tookPart(ev, who, canon);
        return tookPart(ev, who, canon) || (ev.witnesses || []).some(w => w?.id && canon(w.id) === who);
    };
    for (const ev of [...(scene?.events || [])].sort((a, b) => (a.story_order || 0) - (b.story_order || 0))) {
        if (!there(ev)) continue;
        for (const q of ev.quotes || []) say(q);
        const note = String(ev.narrative || '').trim();
        if (note && !notes.includes(note)) notes.push(note);
    }
    for (const e of scene?.entries || []) if (e.kind === 'memory' && (!who || e.who === who)) for (const q of e.r?.quotes || []) say(q);
    return { said, notes };
}

/* ---- order and filters ----------------------------------------------------------------- */

const newer = (a, b) => b.at - a.at || b.order - a.order;
/** What a list can be ordered by. best: how much an entry weighs; the kinds it can be asked for ([] is every kind). */
export const ORDERS = Object.freeze({
    new: { label: 'Newest first', kinds: [], compare: newer },
    old: { label: 'Oldest first', kinds: [], compare: (a, b) => newer(b, a) },
    important: { label: 'Most important', kinds: ['memory'], best: (e) => e.r.importance },
    felt: { label: 'Felt most strongly', kinds: ['memory'], best: (e) => e.r.emotional_intensity },
    sure: { label: 'Surest first', kinds: ['knowledge'], best: (e) => e.r.confidence },
    unsure: { label: 'Least sure first', kinds: ['knowledge'], best: (e) => 100 - e.r.confidence },
    widest: { label: 'Most people know', kinds: ['secret'], best: (e, o) => whoKnowsEvent(o.store, e.ev, o.canon).length },
    pressing: { label: 'Most pressing first', kinds: ['loop'], best: (e, o) => (e.r.status === 'open' ? 1 + loopScore(e.r, o.store.order || 0) : 0) },
});

/**
 * The filters each kind has, on top of its order: [id, label, [[value, words], ...], test(entry, value, o)]. The first value is "any".
 * o: { store, canon, isStale(loop), isPlayer(id), remembered(memory) } what a test cannot tell from the entry alone.
 */
export const FILTERS = Object.freeze({
    memory: [
        ['type', 'Kind of memory', null, (e, v) => e.r.type === v],
        ['with', 'Who else remembers', [['', 'Anyone or nobody'], ['shared', 'Others remember it too'], ['pinned', 'Pinned only']], (e, v, o) => (v === 'pinned' ? e.r.pinned : o.remembered(e.r))],
    ],
    knowledge: [
        ['aware', 'How much they know', [['', 'Any amount'], ['full', 'Knows all of it'], ['partial', 'Knows part of it'], ['suspicion', 'Suspects it'], ['rumor', 'Heard a rumour']], (e, v) => e.r.awareness === v],
        ['what', 'Which', [['', 'All of it'], ['secret', 'Other people\'s secrets'], ['wrong', 'Believes something else'], ['untrue', 'Not true or unsure']],
            (e, v) => (v === 'secret' ? Boolean(e.ev.secret) : v === 'wrong' ? Boolean(e.r.believed_version) : e.ev.truth !== 'true')],
    ],
    relationship: [
        ['rules', 'Which', [['', 'Everyone'], ['notmutual', 'Not mutual'], ['romance', 'Romance on'], ['family', 'Family'], ['player', 'With you']],
            (e, v, o) => (v === 'notmutual' ? e.r.rules?.notMutual : v === 'romance' ? e.r.rules?.romance?.on : v === 'family' ? e.r.rules?.family : o.isPlayer(e.to) || o.isPlayer(e.who))],
    ],
    secret: [
        ['known', 'Who knows', [['', 'Anyone'], ['alone', 'Nobody else knows'], ['unaware', 'Someone did not know']],
            (e, v, o) => { const st = whoKnowsEvent(o.store, e.ev, o.canon); return v === 'unaware' ? st.some(p => p.stand === 'unaware') : !st.some(p => p.stand !== 'keeps' && p.stand !== 'unaware'); }],
    ],
    loop: [
        ['status', 'Open or settled', [['', 'Open and settled'], ['open', 'Still open'], ['settled', 'Settled'], ['stale', 'Maybe stale']],
            (e, v, o) => (v === 'open' ? e.r.status === 'open' : v === 'settled' ? e.r.status !== 'open' : e.r.status === 'open' && o.isStale(e.r))],
        ['loop', 'Kind of business', null, (e, v) => e.r.kind === v],
    ],
    moment: [],
});

/** The orders that fit a kind ('' for all of them). */
export const ordersFor = (kind) => Object.entries(ORDERS).filter(([, o]) => !o.kinds.length || o.kinds.includes(kind));

/** What is left of the entries: one person's (who), of one kind, through that kind's filters. */
export function narrow(entries, { who = '', kind = '', filters = {}, o = {} } = {}) {
    const tests = (FILTERS[kind] || []).filter(([id]) => filters[id]);
    return entries.filter(e => (!who || isIn(e, who)) && (!kind || e.kind === kind) && tests.every(([id, , , test]) => test(e, filters[id], o)));
}

/** Entries in an order. The same pair is one entry in a scene when one person's mind is shown: the card has both sides. */
export function arrange(entries, order = 'new', o = {}) {
    const by = ORDERS[order] || ORDERS.new;
    if (!by.best) return [...entries].sort(by.compare);
    const worth = new Map(entries.map(e => [e, by.best(e, o)]));
    return [...entries].sort((a, b) => worth.get(b) - worth.get(a) || newer(a, b));
}

/** One of each pair of people, the side of `who` first. */
export function onePerPair(entries, who) {
    const has = new Map();
    for (const e of entries) if (e.kind === 'relationship') { const other = e.who === who ? e.to : e.who; const k = `${e.scene}|${other}`; if (!has.has(k) || e.who === who) has.set(k, e); }
    return entries.filter(e => e.kind !== 'relationship' || has.get(`${e.scene}|${e.who === who ? e.to : e.who}`) === e);
}

/**
 * The scenes to list, in order, each with what is left in it: { scene, entries, events }. The one for what has no scene is last.
 * With an order that weighs entries, the scene with the weightiest one comes first.
 *
 * @param {ReturnType<typeof layOut>} laid
 * @param {{ who?: string, kind?: string, filters?: object, order?: string, query?: string, textOf?: Function, canon?: Function, o?: object }} want
 *   textOf(entry or event): what a search looks in. A scene whose own name or day fits keeps all it has.
 */
export function listScenes(laid, { who = '', kind = '', filters = {}, order = 'new', query = '', textOf = () => '', canon = (id) => id, o = {} } = {}) {
    const out = [];
    const strict = Boolean(kind);
    for (const scene of laid.scenes.values()) {
        let entries = narrow(scene.entries, { who, kind, filters, o });
        if (who) entries = onePerPair(entries, who);
        let events = scene.events;
        if (!entries.length && (strict || !(who ? events.some(e => tookPart(e, who, canon)) : events.length))) continue;
        if (query && !matchesQuery(`${scene.name} ${scene.day}`, query)) {
            // Words split between the scene and an entry fit too: "inn wheel".
            const near = `${scene.name} ${scene.day} `;
            entries = entries.filter(e => matchesQuery(near + textOf(e), query));
            events = events.filter(e => matchesQuery(near + textOf(e), query));
            if (!entries.length && (strict || !events.length)) continue;
        }
        out.push({ scene, entries: arrange(entries, order, o), events });
    }
    const by = ORDERS[order]?.best;
    if (by) { const top = new Map(out.map(x => [x, x.entries.length ? by(x.entries[0], o) : -1])); out.sort((a, b) => top.get(b) - top.get(a) || b.scene.at - a.scene.at); } else {
        out.sort((a, b) => (order === 'old' ? a.scene.at - b.scene.at : b.scene.at - a.scene.at));
    }
    return out.sort((a, b) => Number(!a.scene.key) - Number(!b.scene.key));
}

/** Listed scenes under their story days, days in the order they first come up. A day is one group, also when the story goes back to it. */
export function byDay(list) {
    const days = new Map();
    for (const x of list) {
        const key = x.scene.key ? lower(x.scene.day) : '-';
        if (!days.has(key)) days.set(key, { key, title: x.scene.key ? x.scene.day || 'Day not noted' : 'Without a scene', scenes: [] });
        days.get(key).scenes.push(x);
    }
    return [...days.values()];
}

/** Everyone the entries are about, most first: [{ id, count }]. '' is for what is about nobody else. */
export function aboutWhom(entries) {
    const count = new Map();
    for (const e of entries) for (const p of e.about.length ? e.about : ['']) count.set(p, (count.get(p) || 0) + 1);
    return [...count].map(([id, n]) => ({ id, count: n })).sort((a, b) => Number(!a.id) - Number(!b.id) || b.count - a.count);
}

/** The people of a scene with something in it, most first: [{ id, entries }]. '' is for what is nobody's. */
export function takenBy(entries) {
    const by = new Map();
    for (const e of entries) { if (!by.has(e.who)) by.set(e.who, []); by.get(e.who).push(e); }
    return [...by].map(([id, list]) => ({ id, entries: list })).sort((a, b) => Number(!a.id) - Number(!b.id) || b.entries.length - a.entries.length);
}

/**
 * The scene that holds a record, and its entry there: { scene, entry }. Something that happened has no entry of its own unless someone
 * keeps it secret or `who` knows it.
 * @param {string} kind memory, knowledge, relationship, moment, loop, event or secret
 */
export function findRecord(laid, kind, id, who = '') {
    const own = kind === 'event' || kind === 'secret' ? null : laid.entries.find(e => e.kind === kind && e.r.id === id);
    if (own) return { scene: own.scene, entry: own.key };
    const about = laid.entries.find(e => (e.kind === 'secret' || e.kind === 'knowledge') && e.ev?.id === id && (!who || e.who === who));
    for (const s of laid.scenes.values()) if (s.events.some(e => e.id === id)) return { scene: s.key, entry: about?.scene === s.key ? about.key : `event:${id}` };
    return null;
}

/** The scene a message was read into: the one with the most entries from it, else the last one before it. '' and null: none. */
export function sceneOfMessage(laid, messageId) {
    const tally = new Map();
    for (const s of laid.scenes.values()) {
        const n = [...s.entries.map(e => e.r), ...s.events].filter(r => r.source?.type === 'chat' && r.source.messageId === messageId).length;
        if (n && s.key) tally.set(s.key, n);
    }
    if (tally.size) return [...tally].sort((a, b) => b[1] - a[1])[0][0];
    const before = [...laid.scenes.values()].filter(s => s.key && s.from !== null && s.from <= messageId).sort((a, b) => b.from - a.from)[0];
    return before?.key ?? null;
}

/* ---- scenes marked important ----------------------------------------------------------------- */

/** Whether a scene is marked important (Jessica, Jan 1). */
export function isImportant(store, key) {
    return Boolean(key) && (store.important || []).includes(key);
}

/** Marks a scene important, or takes the mark off. Changes the store in place; whether anything changed. */
export function markImportant(store, key, on = true) {
    if (!key) return false;
    const list = store.important || (store.important = []);
    const at = list.indexOf(key);
    if (on && at < 0) { list.push(key); return true; }
    if (!on && at >= 0) { list.splice(at, 1); return true; }
    return false;
}

/** The IDs of the events and memories in scenes marked important, for what is sent (cognition-recall-core.js, cognition-story-core.js). */
export function importantRecords(store) {
    const keys = new Set(store.important || []);
    const out = new Set();
    if (!keys.size) return out;
    const index = groupIndex(store);
    for (const e of store.events || []) if (keys.has(sceneOf('event', e, index).key)) out.add(e.id);
    for (const m of store.memories || []) if (keys.has(sceneOf('memory', m, index).key)) out.add(m.id);
    return out;
}

/** Words that say two people met for the first time. */
const MET = /\b(?:meet|meets|met|meeting)\b[^.!?]{0,60}\bfirst time\b|\bfirst (?:time )?(?:meets?|met|meeting|encounter)\b|\bintroduc(?:e|ed|es|ing|tion)\b|\bfirst laid eyes\b/i;

const pairOf = (a, b) => [a, b].sort().join('+');

/** Whether a scene is marked as where two people first met (by hand, or by "Add how they first met"). */
export function isMeeting(store, key, a, b) {
    return Boolean(key) && (store.meetings || []).includes(`${key}|${pairOf(a, b)}`);
}

/** Marks a scene as where two people first met, or takes the mark off. A pair has one first meeting: marking another moves it. */
export function markMeeting(store, key, a, b, on = true) {
    if (!key || !a || !b || a === b) return false;
    const item = `${key}|${pairOf(a, b)}`;
    const list = store.meetings || [];
    const next = list.filter(x => !x.endsWith(`|${pairOf(a, b)}`));
    if (on) next.push(item);
    const changed = next.length !== list.length || next.some((x, i) => x !== list[i]);
    store.meetings = next;
    return changed;
}

/**
 * Where each person first met the person a page is about (Jessica, Jan 1: "the first meeting … its own unique look"). A scene marked by
 * hand counts first; else the earliest scene whose words say they met, in what that person keeps about them there. A pair whose meeting is
 * not in the story has none, so it is never guessed from the earliest scene alone ("for uryu and ichigo i dont have how they first met").
 *
 * @param {object} store
 * @param {[string, Entry[]][]} list scenes with their entries, as a person's page has them
 * @param {string} who whom the page is about
 * @returns {Map<string, string[]>} scene key → who met `who` there first
 */
export function firstMeetings(store, list, who) {
    const met = new Map();
    const marked = new Map();
    for (const x of store.meetings || []) {
        const at = x.lastIndexOf('|');
        const [a, b] = x.slice(at + 1).split('+');
        if (a === who || b === who) marked.set(a === who ? b : a, x.slice(0, at));
    }
    const textOf = (e) => [e.r?.title, e.r?.summary, e.r?.text, e.r?.status, e.ev?.summary].filter(Boolean).join(' ');
    for (const [key, mine] of list) {
        if (!key) continue;
        for (const e of mine) {
            if (!e.who || e.who === who || marked.has(e.who) || !MET.test(textOf(e))) continue;
            const had = met.get(e.who);
            if (!had || e.at < had.at) met.set(e.who, { key, at: e.at });
        }
    }
    const shown = new Set(list.map(([key]) => key));
    const out = new Map();
    const put = (key, holder) => { if (!shown.has(key)) return; if (!out.has(key)) out.set(key, []); out.get(key).push(holder); };
    for (const [holder, key] of marked) put(key, holder);
    for (const [holder, { key }] of met) put(key, holder);
    return out;
}

/**
 * "Add how they first met", where the story has no first meeting for two people (Jessica, Jan 1: optional). An event of the two of them
 * at the place and day written, kept before everything else in the story, with a memory of it for each one who is not the player, and its
 * scene marked as their first meeting. Changes the store in place; the event.
 */
export function addFirstMeeting(store, { a, b, place = '', date = '', text = '', source = { type: 'hand' }, now = Date.now() }) {
    const words = String(text || '').trim();
    if (!a || !b || a === b) throw new Error('A first meeting needs two different people.');
    if (!words) throw new Error('Write what happened when they met.');
    if (!String(place || '').trim()) throw new Error('Write where they met, so it has a scene.');
    // Story order 0: before anything read from the chat, so it is the oldest on a timeline.
    const ev = addRecord(store, 'event', { summary: words, place, date, participants: [a, b], source }, { now });
    ev.story_order = 0;
    for (const holder of [a, b]) {
        if (isPlayerId(holder)) continue;
        addRecord(store, 'memory', { holder, event_id: ev.id, title: 'First meeting', type: 'bond', summary: words, place, date, importance: 70, source }, { now }).story_order = 0;
    }
    markMeeting(store, sceneOf('event', ev, groupIndex(store)).key, a, b, true);
    return ev;
}
