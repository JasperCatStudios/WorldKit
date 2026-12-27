/**
 * WorldKit Cognition: putting an entry right under the reply it was read from (fork).
 *
 * The tracker under a reply lists what the reader kept. When the reader got one wrong, the person fixes it there, and three things
 * have to hold afterwards:
 *   - the fix is what is stored, searched and sent, so it changes the record itself;
 *   - the entry is still that reply's, so its undo, a swipe, a regenerate or a delete takes it back like the others;
 *   - reading the reply again, or swiping back to it, brings the fix and not the wrong version, and never both.
 *
 * So each fix is also written down, beside the reply's kept answer (cognition-fix.js keeps them on the message, by swipe):
 *   { kind, pass, id, was, now, rows?, event?, eventId?, without? }
 *   kind: a kind of the store, or 'view' (how one person sees another) or 'closed' (how unfinished business ended).
 *   pass: the reading it belongs to, 'light' or 'check'. id: the record it is on now.
 *   was: the entry as the reader wrote it. now: as the person left it.
 *   rows: for something that happened, who knew of it. event, eventId: what a memory, moment or thing learned was about.
 *   without: people who did not know of it, whose memories of it were taken out.
 *   gone: the person took the entry out, so a reading that says it again keeps it out.
 * Once a reading is kept, applyFixes finds what the reader said again by its people and its words, and puts the fix over it. What the
 * reader left out this time is added back.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import {
    KINDS, TEXT, addRecord, editRecord, getRecord, removeRecord, undoOne, undoChange, undoClose, noteAdded, noteChanged, noteClosed, restoreSuperseded,
    findRelationship, setRelationshipState, normalizeRelationship, normalizeSource, isPlayerId, str,
} from './cognition-store-core.js';
import { setEventAwareness } from './cognition-knowledge-core.js';
import { LOOP_ENDS } from './cognition-loops-core.js';
import { overlap } from './cognition-recall-core.js';

const fold = (s) => str(s).toLowerCase();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The kind a fix is kept under, for a row of the tracker. */
export const fixKind = (kind) => (kind === 'relationship' || kind === 'change' ? 'view' : kind === 'dead' ? 'death' : kind);
const storeKind = (kind) => (kind === 'view' ? 'relationship' : kind === 'closed' ? 'loop' : kind);

/** What is the record's own and not its words: a fix never carries it over to another record. */
const OWN = ['id', 'created_at', 'updated_at', 'story_order', 'source'];
const OWN_OF = {
    event: ['about'], memory: ['event_id'], moment: ['event_id'], knowledge: ['event_id', 'status'],
    loop: ['status', 'why', 'closed_order', 'touched', 'seen_msg', 'start_day', 'start_clock'],
};
const ONLY = { view: ['from', 'to', 'status', 'stance_tags', 'summary'], closed: ['text', 'status', 'why'] };

/** An entry as it reads now, without what is the record's own. */
export function snapshotOf(kind, rec) {
    const keep = ONLY[kind] || Object.keys(rec).filter(k => !OWN.includes(k) && !(OWN_OF[kind] || []).includes(k));
    return structuredClone(Object.fromEntries(keep.map(k => [k, rec[k]])));
}

export const recordOf = (store, kind, id) => getRecord(store, storeKind(kind), id);

/** Where a fixed entry says it came from: the person's own words, on that reply. */
const sourceOf = (read) => (read ? normalizeSource({ type: 'hand', key: read.key, messageId: read.messageId, swipeId: read.swipeId, sendDate: read.sendDate }) : { type: 'hand' });

/* ---- which entries a reading holds -------------------------------------------------------- */

/** The IDs of the entries of one kind that a read holds now. */
function idsIn(store, read, kind) {
    if (kind === 'closed') return read.closed.map(c => c.id).filter(id => { const l = getRecord(store, 'loop', id); return l && l.status !== 'open'; });
    const made = read.added.filter(a => a.kind === storeKind(kind)).map(a => a.id);
    if (kind === 'view') for (const c of read.changed) if (!made.includes(c.id) && getRecord(store, 'relationship', c.id)?.changed_by === read.key) made.push(c.id);
    return made.filter(id => recordOf(store, kind, id));
}

const listed = (read, f) => (f.kind === 'closed' ? read.closed.some(c => c.id === f.id)
    : read.added.some(a => a.kind === storeKind(f.kind) && a.id === f.id) || (f.kind === 'view' && read.changed.some(c => c.id === f.id)));

/**
 * The read an entry belongs to. A view belongs to whichever read changed it last; the words of settled business to the read that
 * made it. null for one no read holds (made by hand, or its read's undo was let go).
 */
export function readOf(store, kind, id, key = '') {
    const holds = (r) => listed(r, { kind, id });
    if (kind === 'view') {
        const by = getRecord(store, 'relationship', id)?.changed_by;
        const last = by && store.reads.find(r => r.key === by && holds(r));
        if (last) return last;
    }
    return (key && store.reads.find(r => r.key === key && holds(r))) || store.reads.find(holds) || null;
}

/* ---- telling whether two entries are the same one ------------------------------------------ */

const KIN_GROUP = { join: 'circle', leave: 'circle', conflict: 'conflict', truce: 'conflict', birth: 'child', adopted: 'child' };
/** Kinds told apart by who they are about alone: a reading holds one for each. */
const ABOUT = {
    view: (r) => `${r.from}>${r.to}`,
    standing: (r) => [fold(r.a), fold(r.b)].sort().join('|'),
    reputation: (r) => `${fold(r.who)}|${fold(r.circle)}`,
    death: (r) => `${fold(r.who)}|${Boolean(r.back)}`,
    kinChange: (r) => `${KIN_GROUP[r.op] || r.op}|${[r.who, r.with, r.name, r.circle].map(fold).filter(Boolean).sort().join('|')}`,
};
const WORDS = {
    memory: (r) => `${r.title} ${r.summary}`, event: (r) => r.summary, knowledge: (r) => `${r.believed_version} ${r.explanation}`, moment: (r) => r.text, loop: (r) => r.text, closed: (r) => r.text,
};
const PEOPLE = {
    memory: (r) => r.holder, event: (r) => `${r.kind}|${r.by}`, knowledge: (r) => r.holder, moment: (r) => `${r.from}>${r.to}`, loop: (r) => r.owes, closed: () => '',
};
/** Words shared, out of all used: the same thing said again by the same people, and a near-copy whoever it is given to. */
const LIKE = 0.35;
const COPY = 0.6;

/** How sure it is that `rec` is the entry `side` (a fix's was or now) tells of, 0 to 1. */
function likeness(store, fix, side, rec) {
    const { kind } = fix;
    if (ABOUT[kind]) return ABOUT[kind](side) === ABOUT[kind](rec) ? 1 : 0;
    const [a, b] = [WORDS[kind](side), WORDS[kind](rec)];
    const words = fold(a) === fold(b) ? 1 : overlap(a, b);
    if (PEOPLE[kind](side) !== PEOPLE[kind](rec)) return words >= 0.7 ? words * 0.9 : 0;
    // What one person learned about one event is one entry, however it is worded.
    if (kind === 'knowledge' && fix.event && words < 0.8) {
        const ev = getRecord(store, 'event', rec.event_id);
        if (ev && (ev.id === fix.eventId || overlap(ev.summary, fix.event) >= COPY)) return 0.8;
    }
    return words >= LIKE ? words : 0;
}
const matches = (store, fix, id) => {
    if (fix.kind === 'closed' && fix.id === id) return 1;
    const rec = recordOf(store, fix.kind, id);
    return Math.max(likeness(store, fix, fix.now, rec), likeness(store, fix, fix.was, rec) * 0.99);
};

/* ---- what goes with an entry --------------------------------------------------------------- */

/** The rows that say who knew of an event, apart from what the tracker lists as learned. */
function rowsOf(store, eventId) {
    const own = new Set(store.reads.flatMap(r => r.added.filter(a => a.kind === 'knowledge').map(a => a.id)));
    return store.knowledge.filter(k => k.event_id === eventId && !own.has(k.id));
}

/** What the fix keeps besides the words: who knew, and the event it is about. */
function noteAround(store, fix, rec) {
    if (fix.kind === 'event') fix.rows = rowsOf(store, rec.id).map(k => snapshotOf('knowledge', k));
    if (['memory', 'moment', 'knowledge'].includes(fix.kind)) {
        const ev = getRecord(store, 'event', rec.event_id);
        if (ev) Object.assign(fix, { event: ev.summary, eventId: ev.id });
    }
}

/** The event a fixed entry was about, in a reading made anew. */
function eventFor(store, read, fix) {
    if (fix.eventId && getRecord(store, 'event', fix.eventId)) return fix.eventId;
    if (!fix.event) return '';
    const best = idsIn(store, read, 'event').map(id => ({ id, n: overlap(getRecord(store, 'event', id).summary, fix.event) })).sort((a, b) => b.n - a.n)[0];
    return best?.n >= LIKE ? best.id : '';
}

/* ---- changing one entry -------------------------------------------------------------------- */

/** One side's view, put right. When it was about two other people it moves to them, and the first two go back to how they stood. Returns its ID. */
function setView(store, read, id, next, now) {
    let rel = getRecord(store, 'relationship', id);
    const source = sourceOf(read);
    const old = { from: rel.from, to: rel.to };
    if (next.from !== old.from || next.to !== old.to) {
        const changed = read.changed.some(c => c.id === id);
        const there = findRelationship(store, next.from, next.to);
        if (!changed && !there) Object.assign(rel, { from: next.from, to: next.to });
        else {
            if (changed) undoChange(store, read.key, id);
            else {
                // Only the view goes: the moments these two shared stay, unlike when a relationship is deleted.
                store.relationships.splice(store.relationships.indexOf(rel), 1);
                read.added.splice(read.added.findIndex(a => a.kind === 'relationship' && a.id === id), 1);
            }
            const set = setRelationshipState(store, next.from, next.to, {}, { now, source });
            rel = set.rel;
            if (set.created) noteAdded(read, 'relationship', rel.id);
            else if (!read.added.some(a => a.kind === 'relationship' && a.id === rel.id)) noteChanged(read, rel.id, set.before);
        }
        // What changed it is kept as a moment between the same two, and goes along.
        for (const a of read.added) {
            const m = a.kind === 'moment' && getRecord(store, 'moment', a.id);
            if (m && m.from === old.from && m.to === old.to) Object.assign(m, { from: next.from, to: next.to });
        }
    }
    const { status, stance_tags, summary } = normalizeRelationship({ ...rel, status: next.status, stance_tags: next.stance_tags, summary: next.summary }, now);
    Object.assign(rel, { status, stance_tags, summary, source, changed_by: read.key, updated_at: now });
    return rel.id;
}

/** How unfinished business ended, put right. The business itself may be an older reply's, so where it came from stays. */
function setEnd(store, id, next) {
    const loop = getRecord(store, 'loop', id);
    if (LOOP_ENDS.includes(next.status)) loop.status = next.status;
    loop.why = str(next.why, 300);
}

/** Lays a fix over a record of a reading. Returns the ID it is on, which is another one when a view moved to two other people. */
function putFix(store, read, fix, id, now) {
    const source = sourceOf(read);
    if (fix.kind === 'view') return setView(store, read, id, fix.now, now);
    if (fix.kind === 'closed') { setEnd(store, id, fix.now); return id; }
    const rec = recordOf(store, fix.kind, id);
    if (fix.kind === 'knowledge' && rec.holder !== fix.now.holder) restoreSuperseded(store, read, id);
    editRecord(store, fix.kind, id, { ...fix.now, source }, { now });
    if (fix.kind === 'event') {
        for (const k of rowsOf(store, id)) removeRecord(store, 'knowledge', k.id);
        for (const k of fix.rows || []) addRecord(store, 'knowledge', { ...k, event_id: id, source }, { now });
        for (const holder of fix.without || []) for (const m of store.memories.filter(x => x.holder === holder && x.event_id === id)) undoOne(store, 'memory', m.id);
    }
    return id;
}

/** Adds an entry the reader left out this time. Returns its ID, or '' when there is nothing to hang it on. */
function addBack(store, read, fix, side, now) {
    const source = sourceOf(read);
    if (fix.kind === 'closed') {
        const loop = getRecord(store, 'loop', fix.id) || store.loops.find(l => l.status === 'open' && fold(l.text) === fold(side.text));
        return loop && noteClosed(store, read, loop.id, LOOP_ENDS.includes(side.status) ? side.status : 'kept', side.why) ? loop.id : '';
    }
    if (fix.kind === 'view') {
        const set = setRelationshipState(store, side.from, side.to, side, { now, source });
        if (set.created) noteAdded(read, 'relationship', set.rel.id); else noteChanged(read, set.rel.id, set.before);
        return set.rel.id;
    }
    if (fix.kind === 'death' && store.deaths.some(d => ABOUT.death(d) === ABOUT.death(side))) return '';
    const more = {};
    if (['memory', 'moment', 'knowledge'].includes(fix.kind)) {
        more.event_id = eventFor(store, read, fix);
        if (fix.kind === 'knowledge' && !more.event_id) return '';
    }
    const rec = addRecord(store, fix.kind, { ...structuredClone(side), ...more, source }, { now });
    noteAdded(read, fix.kind, rec.id);
    return rec.id;
}

/** Takes one entry of a read out again, as its undo does. */
function takeOut(store, read, kind, id) {
    if (kind === 'closed') return undoClose(store, read.key, id);
    if (kind === 'view' && read.changed.some(c => c.id === id)) return undoChange(store, read.key, id);
    return undoOne(store, storeKind(kind), id);
}

/**
 * Puts a person's fixes over a reading that was just kept (a second reading, or a swipe that came back). Changes the store, the
 * read and the fixes' own `id`.
 * @returns {number} how many fixes hold
 */
export function applyFixes(store, read, fixes, { now = Date.now() } = {}) {
    // What happened comes first: memories and things learned hang on it.
    const mine = (fixes || []).filter(f => f?.pass === read.pass && f.was && f.now && (KINDS[f.kind] || ONLY[f.kind])).sort((a, b) => (b.kind === 'event') - (a.kind === 'event'));
    if (!mine.length) return 0;
    const pairs = mine.flatMap(fix => idsIn(store, read, fix.kind).map(id => ({ fix, id, n: matches(store, fix, id) }))).filter(p => p.n > 0).sort((a, b) => b.n - a.n);
    const on = new Map();
    const taken = new Set();
    for (const p of pairs) {
        const slot = `${p.fix.kind}|${p.id}`;
        if (on.has(p.fix) || taken.has(slot)) continue;
        on.set(p.fix, p.id);
        taken.add(slot);
    }
    // A second telling of the same thing would leave the wrong version beside the fix.
    for (const { fix, id, n } of pairs) {
        if (taken.has(`${fix.kind}|${id}`) || n < COPY || !recordOf(store, fix.kind, id)) continue;
        takeOut(store, read, fix.kind, id);
    }
    let held = 0;
    for (const fix of mine.filter(f => f.gone)) {
        // Only the same thing said again: something else by the same people is news.
        const hit = pairs.find(p => p.fix === fix && p.id === on.get(fix) && p.n >= COPY);
        if (hit && recordOf(store, fix.kind, hit.id)) takeOut(store, read, fix.kind, hit.id);
        held++;
    }
    for (const fix of mine.filter(f => !f.gone)) {
        const id = on.get(fix) || addBack(store, read, fix, fix.now, now);
        if (!id) continue;
        fix.id = putFix(store, read, fix, id, now);
        held++;
    }
    return held;
}

/* ---- the person's own change ---------------------------------------------------------------- */

const need = (ok, words) => { if (!ok) throw new Error(words); };

/** Says what is missing, in words for the form, before anything is changed. */
function check(kind, r) {
    switch (kind) {
        case 'memory':
            need(r.holder, 'Pick who remembers it.');
            need(!isPlayerId(r.holder), 'Cognition keeps no memories for you, only for the characters. Pick a character, or remove this one.');
            need(str(r.summary) || str(r.title), 'Write what they remember.');
            break;
        case 'event': need(str(r.summary), 'Write what happened.'); need(r.kind !== 'claim' || r.by, 'Pick who said it.'); break;
        case 'knowledge':
            need(r.holder, 'Pick who learned it.');
            need(!isPlayerId(r.holder), 'Cognition keeps what the characters know, not what you know. Pick a character, or remove this one.');
            break;
        case 'moment': case 'view':
            need(r.from && r.to, 'Pick both people.');
            need(r.from !== r.to, 'Pick two different people.');
            need(str(kind === 'view' ? r.status : r.text), kind === 'view' ? 'Write how they see them, in a few words.' : 'Write what happened between them.');
            break;
        case 'loop': need(str(r.text), 'Write what is left open.'); break;
        case 'standing': need(r.a && r.b, 'Pick both circles.'); need(fold(r.a) !== fold(r.b), 'Pick two different circles.'); break;
        case 'reputation': need(r.who, 'Pick whose reputation it is.'); need(r.circle, 'Pick the circle.'); break;
        case 'death': need(r.who, 'Pick who died.'); break;
        case 'kinChange':
            if (KIN_GROUP[r.op] === 'conflict') { need(r.circle, 'Pick the circle.'); need(fold(r.circle) !== fold(r.with), 'Pick two different circles.'); break; }
            need(r.who, 'Pick who it is about.');
            if (r.op === 'partner') { need(r.with, 'Pick both people.'); need(fold(r.who) !== fold(r.with), 'Pick two different people.'); }
            if (KIN_GROUP[r.op] === 'child') need(r.name, 'Write the child\'s name.');
            if (KIN_GROUP[r.op] === 'circle') need(r.circle, 'Pick the circle.');
            break;
        default: break;
    }
}

/** "Mira learned from Tom: the gate is shut" names both people, so it follows when only the people were changed. */
function learnedWords(rec, patch, nameOf) {
    const text = rec.explanation;
    if (!text || (patch.explanation ?? text) !== text) return null;
    const [who, by] = [nameOf(rec.holder), nameOf(rec.source_char)];
    const [newWho, newBy] = [nameOf(patch.holder ?? rec.holder), nameOf(patch.source_char ?? rec.source_char)];
    if (!who || (who === newWho && by === newBy)) return null;
    for (const start of [by && `${who} learned from ${by}:`, `${who} learned:`]) {
        if (start && text.startsWith(start)) return `${newWho} learned${newBy ? ` from ${newBy}` : ''}:${text.slice(start.length)}`;
    }
    return text.startsWith(who) ? `${newWho}${text.slice(who.length)}` : null;
}

/** Who said something and who heard it: the hearers' own rows follow, and so do the words they took it for. */
function setClaim(store, ev, { by = ev.by, to = null }, before, nameOf, source, now) {
    const heard = [...new Set((to || before.participants.filter(id => id !== before.by)).filter(id => id && id !== by))];
    ev.participants = [...(String(by).startsWith('npc:') ? [] : [by]), ...heard];
    ev.witnesses = ev.witnesses.filter(w => heard.includes(w.id));
    const doubt = (who, teller, said) => `${nameOf(who)} does not believe what ${nameOf(teller)} said: ${said}`;
    for (const k of rowsOf(store, ev.id)) {
        if (!heard.includes(k.holder)) { removeRecord(store, 'knowledge', k.id); continue; }
        const patch = {};
        if (k.believed_version === before.summary) patch.believed_version = ev.summary;
        if (k.source_char === before.by) patch.source_char = by;
        if (k.explanation === str(doubt(k.holder, before.by, before.summary), TEXT.explanation)) patch.explanation = doubt(k.holder, by, ev.summary);
        if (Object.keys(patch).length) editRecord(store, 'knowledge', k.id, { ...patch, source }, { now });
    }
    for (const id of heard) {
        if (isPlayerId(id) || store.knowledge.some(k => k.event_id === ev.id && k.holder === id)) continue;
        addRecord(store, 'knowledge', { holder: id, event_id: ev.id, awareness: 'full', method: 'told', source_char: by, confidence: 80, believed_version: ev.summary, since: { date: ev.date }, source }, { now });
    }
}

/**
 * Changes one entry as the person wrote it, and writes the fix down so it outlasts the reading.
 *
 * @param {object} store
 * @param {{ kind: string, id: string, patch: object, people?: object[], heard?: string[]|null, without?: string[] }} change
 *   people: for something that happened, who stands differently to it now ([{ id, state, part, from }], AWARE_STATES).
 *   heard: for something said, everyone who heard it. without: whose memories of it go, since they did not know of it.
 * @param {{ read?: object|null, fixes?: object[], nameOf?: Function, now?: number }} ctx
 *   read: the read that holds it (readOf); without one it is a plain edit by hand. fixes: that reply's fixes, added to in place.
 * @returns {string} the ID the entry has now
 */
export function fixEntry(store, { kind, id, patch, people = [], heard = null, without = [] }, { read = null, fixes = [], nameOf = () => '', now = Date.now() } = {}) {
    const rec = recordOf(store, kind, id);
    need(rec, 'This entry is gone, so there is nothing to change.');
    check(kind, { ...rec, ...patch });
    const source = sourceOf(read);
    let fix = read && fixes.find(f => f.kind === kind && f.id === id && f.pass === read.pass);
    if (read && !fix) { fix = { kind, pass: read.pass, id, was: snapshotOf(kind, rec) }; fixes.push(fix); }
    let at = id;
    if (kind === 'view') {
        if (read) at = setView(store, read, id, { ...snapshotOf('view', rec), ...patch }, now);
        else setRelationshipState(store, rec.from, rec.to, patch, { now, source });
    } else if (kind === 'closed') {
        setEnd(store, id, { ...rec, ...patch });
    } else {
        const next = { ...patch };
        if (kind === 'knowledge') {
            const words = learnedWords(rec, patch, nameOf);
            if (words) next.explanation = words;
            if (read && next.holder && next.holder !== rec.holder) restoreSuperseded(store, read, id);
        }
        // Whoever was only taken for the one who made it does not know of it for that.
        if (kind === 'loop' && next.aware && next.owes !== undefined && next.owes !== rec.owes && same([...next.aware].sort(), [...rec.aware].sort())) next.aware = next.aware.filter(x => x !== rec.owes);
        const before = kind === 'event' ? { summary: rec.summary, by: rec.by, participants: [...rec.participants] } : null;
        editRecord(store, kind, id, { ...next, source }, { now });
        if (kind === 'event') {
            if (rec.kind === 'claim') setClaim(store, rec, { by: rec.by, to: heard }, before, nameOf, source, now);
            for (const c of people) setEventAwareness(store, id, c.id, { state: c.state, part: c.part, from: c.from, name: nameOf(c.id), source, now });
            for (const holder of without) for (const m of store.memories.filter(x => x.holder === holder && x.event_id === id)) undoOne(store, 'memory', m.id);
            if (fix && (without.length || people.length)) {
                const back = people.filter(c => c.state !== 'unaware' && c.state !== 'none').map(c => c.id);
                fix.without = [...new Set([...(fix.without || []), ...without])].filter(x => !back.includes(x));
            }
        }
    }
    if (fix) {
        const done = recordOf(store, kind, at);
        fix.id = at;
        fix.now = snapshotOf(kind, done);
        noteAround(store, fix, done);
    }
    return at;
}

/**
 * Takes one entry out as the person asked, and writes that down, so reading its reply again, or swiping back to it, keeps it out.
 * @param {{ read?: object|null, fixes?: object[] }} ctx As fixEntry takes it.
 */
export function removeEntry(store, kind, id, { read = null, fixes = [] } = {}) {
    const rec = recordOf(store, kind, id);
    if (!rec) return false;
    if (read) {
        let fix = fixes.find(f => f.kind === kind && f.id === id && f.pass === read.pass);
        if (!fix) { fix = { kind, pass: read.pass, id, was: snapshotOf(kind, rec) }; fixes.push(fix); }
        Object.assign(fix, { now: snapshotOf(kind, rec), gone: true });
    }
    return undoOne(store, storeKind(kind), id);
}

/**
 * The entry a form was opened on, in the reading that has replaced its own since: the same one read again, or, when the reader left
 * it out, the old one added back.
 * @returns {string} its ID, or '' when it cannot be placed
 */
export function findAgain(store, read, { kind, id, was, event = '', eventId = '' }, { now = Date.now() } = {}) {
    if (recordOf(store, kind, id)) return id;
    if (!read) return '';
    const fix = { kind, id, was, now: was, event, eventId };
    const best = idsIn(store, read, kind).map(x => ({ x, n: matches(store, fix, x) })).filter(p => p.n > 0).sort((a, b) => b.n - a.n)[0];
    return best ? best.x : addBack(store, read, fix, was, now);
}

/** What findAgain needs to know of an entry, taken when its form opens. */
export function traceOf(store, kind, id) {
    const rec = recordOf(store, kind, id);
    if (!rec) return null;
    const out = { kind, id, was: snapshotOf(kind, rec) };
    noteAround(store, out, rec);
    delete out.rows;
    return out;
}

/**
 * Brings a reply's fixes in line with its entries: one that was removed since is no longer a fix, and one changed again elsewhere
 * (the Cognition screen, the Story record) is kept as it reads now.
 * @returns {{ fixes: object[], changed: boolean }}
 */
export function followFixes(store, read, fixes) {
    let changed = false;
    const kept = fixes.filter((f) => {
        if (f.pass !== read.pass || f.gone) return true;
        const rec = recordOf(store, f.kind, f.id);
        const stored = f.kind === 'memory' && store.archive?.index?.some(e => e.id === f.id);
        if (!listed(read, f) || (!rec && !stored) || (f.kind === 'closed' && rec.status === 'open')) { changed = true; return false; }
        if (!rec || (f.kind === 'view' && rec.changed_by !== read.key)) return true;
        if (rec.source?.type === 'hand' && !rec.source.key && f.kind !== 'closed') { rec.source = sourceOf(read); changed = true; }
        const now = snapshotOf(f.kind, rec);
        const rows = f.kind === 'event' ? rowsOf(store, rec.id).map(k => snapshotOf('knowledge', k)) : f.rows;
        if (!same(now, f.now) || !same(rows, f.rows)) { f.now = now; if (rows) f.rows = rows; changed = true; }
        return true;
    });
    return { fixes: kept, changed };
}
