/**
 * WorldKit Cognition: who died in this story (fork).
 *
 * A list kept in the chat, one entry a death, each with how it came and the scene's date, time and place when the story says them.
 * Someone who turns out to live, or is brought back, gets an entry of their own with `back`: the newest entry about a person
 * counts. Nothing is ever overwritten, so undo, a swipe and a delete are exact.
 *
 *   { id, who, how, date, time, place, from, by, fight, back, ... }   who is a name: the player and people with no card die too
 *
 * While everybody is alive there is nothing: no lines in the prompt, no part in the tracker, no tab.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { findPronouns } from './cognition-names-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();
const byOrder = (x, y) => (x.story_order || 0) - (y.story_order || 0);
const bare = (s) => str(s).replace(/[.!?\s]+$/, '');

/** Where a death was learned: a reply read, by hand, a fight, a mission, a file. */
export const DEATH_BY = Object.freeze(['read', 'hand', 'battle', 'mission', 'import']);

/** One entry. The store adds its story order, its source and its times. */
export function normalizeDeath(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60),
        who: str(r.who, 80),
        how: str(r.how, 240),
        /** The scene, as its header wrote it. Each is '' when the story did not say. */
        date: str(r.date, 80), time: str(r.time, 40), place: str(r.place, 160),
        /** The fight or the mission it happened in, in words. */
        from: str(r.from, 160),
        by: DEATH_BY.includes(r.by) ? r.by : 'read',
        fight: str(r.fight, 80),
        back: r.back === true,
    };
}

/* ---- who is dead now ------------------------------------------------------------------------ */

/**
 * Everyone who is dead as this chat has it, the latest death first.
 * @param {{ deaths?: object[], kinChanges?: object[] }|null} store kinChanges: a death an earlier version noted for the family tree
 *   counts when the person has no entry here; it is marked `kin`.
 * @param {(name: string) => string} [keyOf] One key for all of a person's names.
 */
export function deadNow(store, keyOf = fold) {
    const last = new Map();
    const older = (store?.kinChanges || []).filter(c => c.op === 'death' && c.who).map(c => ({ ...normalizeDeath({ id: c.id, who: c.who }), story_order: c.story_order, source: c.source, kin: true }));
    for (const x of [...older.sort(byOrder), ...[...(store?.deaths || [])].sort(byOrder)]) last.set(keyOf(x.who), x);
    return [...last.values()].filter(x => !x.back).sort((a, b) => byOrder(b, a));
}

export const isDead = (store, who, keyOf = fold) => deadNow(store, keyOf).some(x => keyOf(x.who) === keyOf(who));

/** Everyone who came back, by key: the family tree of this chat shows them alive again. */
export function backNow(store, keyOf = fold) {
    const last = new Map();
    for (const x of [...(store?.deaths || [])].sort(byOrder)) last.set(keyOf(x.who), x);
    return [...last.values()].filter(x => x.back);
}

/* ---- in words --------------------------------------------------------------------------------- */

/** "Chapel Ruins, Friday, February 07, 1182, 07:24 AM", of what is known. */
export const deathScene = (d) => [d.place, d.date, d.time].filter(Boolean).join(', ');

/** What a row says next to the name: "stabbed by Monica. Chapel Ruins, Friday, ..." */
export function deathWords(d) {
    const how = bare(d.how);
    const from = d.from && !fold(how).includes(fold(d.from)) ? (d.by === 'mission' ? `on the mission ${d.from}` : d.from) : '';
    const first = d.back ? (how ? `alive again: ${how}` : 'alive again') : [how, from].filter(Boolean).join(', ') || 'died';
    return [first, deathScene(d)].filter(Boolean).join('. ');
}

/** One entry on its own: "Jeralt died: stabbed by Monica. Chapel Ruins, Friday, ..." */
export function deathLine(d) {
    const words = deathWords(d);
    if (d.back) return `${d.who} is ${words}`;
    return words === 'died' ? `${d.who} died` : words.startsWith('died. ') ? `${d.who} ${words}` : `${d.who} died: ${words}`;
}

export const DEATHS_HEADING = 'Died in this story (they take no part in what happens now, only in memories, dreams or flashbacks; someone who was not there may not have heard):';

/** The lines for a prompt: whoever was named lately first, then the latest, at most `most`. [] while everybody is alive. */
export function deathLines(store, { most = 8, said = () => false, keyOf = fold } = {}) {
    const dead = deadNow(store, keyOf);
    return [...dead.filter(d => said(d.who)), ...dead.filter(d => !said(d.who))].slice(0, Math.max(0, most)).map(d => `${deathLine(d)}.`);
}

/* ---- the reading pass --------------------------------------------------------------------------- */

export const DEATH_RULES = [
    '- deaths: only when the NEW MESSAGE shows a named person die, or shows for certain that they are dead. Not someone who is hurt, unconscious, missing or feared dead, not a threat, a lie, a dream, a memory or a play, and not a death from before this story.',
    '  who: their ID from PEOPLE, or their name when they are not listed. Leave out nameless people, such as a guard. how: in a few words with names, how they died.',
].join('\n');
export const DEATH_SHAPE = ' "deaths":[{"who":"C1","how":""}]';

export const RETURN_RULES = '- returned: only when the NEW MESSAGE shows someone from DEAD SO FAR alive now: they were brought back, or never died. Not a memory, a dream or a ghost. who: their name from that list. how: in a few words. Someone on that list is never in deaths again.';
export const RETURN_SHAPE = ' "returned":[{"who":"","how":""}]';

/** At most this many deaths from one message. */
const PER_READ = 8;
const NAMELESS = /^(an?|the|one|two|three|four|five|some|several|many|all|every|each|both|unknown|unnamed|nameless|someone|somebody|nobody|everyone|he|she|they|it|him|her|them)\b/i;

/**
 * Keeps the deaths and returns a reading found, each noted on the read, so undo, a swipe or a regenerate takes it back.
 *
 * @param {object} store
 * @param {object} answer Its `deaths` and `returned`, and any "death" in its `family` list.
 * @param {{ table: object, roster: object, read: object, source: object, scene?: { date: string, time: string, place: string }, text?: string,
 *           add: Function, note: Function, now?: number }} ctx
 *   text: what was read; someone with no card is only kept when their name is in it. add, note: addRecord and noteAdded.
 * @returns {{ added: object[], dropped: object[] }}
 */
export function applyDeathPass(store, answer, { table, roster, read, source, scene = {}, text = '', add, note, now = Date.now() }) {
    const added = [];
    const dropped = [];
    const keyOf = whoKey(roster);
    const list = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
    const nameFor = (raw) => {
        const id = table.real(raw);
        if (id) return roster.nameOf(id);
        const name = str(raw, 80);
        if (!name || /^(p|c\d+)$/i.test(name) || NAMELESS.test(name)) return '';
        const known = roster.idOf(name);
        if (known) return roster.nameOf(known);
        return fold(text).includes(fold(name)) ? name : '';
    };
    const keep = (raw, back) => {
        const who = nameFor(raw.who);
        if (!who) { dropped.push({ what: `${back ? 'return' : 'death'} ${str(raw.who, 80)}`, why: 'nobody it can be sure of' }); return; }
        if (isDead(store, who, keyOf) !== back) return; // Already dead, or not dead to begin with.
        const rec = add(store, 'death', { who, how: findPronouns(str(raw.how, 240)).length ? '' : str(raw.how, 240), date: scene.date, time: scene.time, place: scene.place, by: 'read', back, source }, { now });
        note(read, 'death', rec.id);
        added.push({ kind: 'death', id: rec.id, label: deathLine(rec) });
    };
    const deaths = [...list(answer?.deaths), ...list(answer?.family).filter(f => /^(death|died)$/i.test(str(f.type))).map(f => ({ who: f.who, how: f.how }))];
    for (const d of deaths.slice(0, PER_READ)) keep(d, false);
    for (const d of list(answer?.returned).slice(0, PER_READ)) keep(d, true);
    return { added, dropped };
}

/** One key for all of a person's names: their ID in the roster (the player and their persona card are one), else the name itself. */
export const whoKey = (roster) => (name) => { const id = roster?.idOf?.(name); return id ? (roster.canon ? roster.canon(id) : id) : fold(name); };

/** The date, time and place a scene header gives (scene-header.js), as an entry keeps them; blanks for what it does not say. */
export const sceneOf = (scene) => (scene?.source === 'header' ? { date: str(scene.dateText, 80), time: str(scene.timeText, 40), place: str(scene.place, 160) } : { date: '', time: '', place: '' });

/** Takes a fight's deaths out, in place: its record was removed. Returns how many. */
export function dropFightDeaths(store, fight) {
    const n = (store.deaths || []).length;
    if (fight) store.deaths = (store.deaths || []).filter(x => x.fight !== fight);
    return n - (store.deaths || []).length;
}

/* ---- files ------------------------------------------------------------------------------------------ */

export const deathKey = (x) => [fold(x.who), Boolean(x.back), fold(x.how), fold(x.date), fold(x.time)].join('\n');
