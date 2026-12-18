/**
 * WorldKit Cognition: keeping the loops the light pass found (fork). The loops themselves, and
 * how they are scored and shown, are in cognition-loops-core.js; this file is the part that needs
 * the store and the name checks, kept apart so the store can use the loop shapes without a cycle.
 *
 * A loop is kept only with a quote: words that really are in the message read, so a loop is
 * always something someone said, never something the reader guessed. A loop said again is not
 * kept twice; the one already here is touched instead, so it stays warm.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { addRecord, noteAdded, noteClosed, str, TEXT, genderLookup } from './cognition-store-core.js';
import { namedText } from './cognition-extract-core.js';
import { loopKind, LOOP_ENDS, sameLoop, quoteIn, isOpen, loopLine, endedLine, normalizeLoop, loopsRunOut } from './cognition-loops-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const listOf = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** At most this many loops started, and settled, in one read. */
export const LOOPS_PER_READ = 6;

/** How a settled loop's "how" may be said, repaired to one of LOOP_ENDS. */
const END_WORDS = Object.freeze({ done: 'kept', paid: 'kept', answered: 'kept', fulfilled: 'kept', met: 'kept', resolved: 'kept', carried: 'kept', failed: 'broken', missed: 'expired', passed: 'expired', abandoned: 'dropped', cancelled: 'dropped', canceled: 'dropped', forgiven: 'dropped' });
const endOf = (v) => {
    const w = String(v ?? '').trim().toLowerCase();
    return LOOP_ENDS.includes(w) ? w : END_WORDS[w] || 'kept';
};

/**
 * Keeps the loops a light pass found and settles the ones it says were settled. Everything is
 * noted on the read, so undoing the read takes the new loops away and opens the settled ones again.
 *
 * @param {object} store
 * @param {object} answer The light pass's answer (its "loops" and "settled").
 * @param {{ table: object, roster: object, read: object, source: object, message: string, refs?: Map<string,string>, now?: number }} ctx
 *   message: the NEW MESSAGE only (quotes must be in it). refs: L1… to loop IDs, from openLoopsTable.
 * @returns {{ added: { kind: string, id: string, label: string }[], dropped: { what: string, why: string }[] }}
 */
export function applyLoopPass(store, answer, { table, roster, read, source, message, refs = new Map(), day = '', clock = 'scene', now = Date.now(), strict = false }) {
    const added = [];
    const dropped = [];
    const a = isObj(answer) ? answer : {};
    const allNames = roster.people.map(p => p.name);
    const genderOf = genderLookup(store, roster);
    const nameOf = (id) => roster.nameOf(id);
    const drop = (what, why) => dropped.push({ what: clip(what, 80), why });

    for (const l of listOf(a.loops).slice(0, LOOPS_PER_READ * 2)) {
        if (added.filter(x => x.kind === 'loop').length >= LOOPS_PER_READ) break;
        const owes = table.real(l.owes ?? l.who ?? l.by);
        if (!owes) { drop(`loop by ${l.owes ?? 'nobody'}`, 'not someone it was given'); continue; }
        const to = table.real(l.to);
        const heard = (Array.isArray(l.heard_by) ? l.heard_by : []).map(table.real).filter(Boolean);
        const quote = str(l.quote, 300);
        if (!quoteIn(quote, message)) { drop(l.text || quote || 'a loop', 'no words from the message'); continue; }
        const own = [owes, to].filter(Boolean).map(nameOf);
        const said = namedText(str(l.text, 300), own, allNames, { genderOf });
        if (!said.text) { drop(quote, 'no text'); continue; }
        if (!said.ok && strict) { drop(said.text, `pronouns (${said.pronouns.join(', ')})`); continue; }
        const due = namedText(str(l.due, 80), own, allNames, { genderOf });
        const days = l.due_days === null || l.due_days === undefined || l.due_days === '' ? null : Number(l.due_days);
        const loop = normalizeLoop({
            kind: loopKind(l.kind), text: said.text, quote, owes, to: to && to !== owes ? to : '', aware: heard, due: due.ok ? due.text : '',
            seen_msg: Number.isInteger(source?.messageId) ? source.messageId : -1,
            start_day: day, start_clock: clock, due_days: day && Number.isFinite(days) && days >= 0 ? days : null,
        }, now);
        const already = store.loops.find(x => isOpen(x) && sameLoop(x, loop));
        if (already) {
            already.touched = Math.max(already.touched, store.order || 0);
            if (Number.isInteger(source?.messageId) && source.messageId > (already.seen_msg ?? -1)) already.seen_msg = source.messageId;
            continue;
        }
        const rec = addRecord(store, 'loop', { ...loop, source }, { now });
        rec.touched = rec.story_order;
        noteAdded(read, 'loop', rec.id);
        added.push({ kind: 'loop', id: rec.id, label: loopLine(rec) });
    }

    for (const x of listOf(a.settled).slice(0, LOOPS_PER_READ)) {
        const id = refs.get(String(x.ref ?? ''));
        if (!id) { drop(`settled ${x.ref ?? '?'}`, 'not an open loop it was given'); continue; }
        const loop = store.loops.find(l => l.id === id);
        if (!loop || !isOpen(loop)) continue;
        const own = [loop.owes, loop.to].filter(Boolean).map(nameOf);
        const why = namedText(str(x.why, TEXT.short), own, allNames, { genderOf });
        if (!noteClosed(store, read, id, endOf(x.how), why.ok || !strict ? why.text : '')) continue;
        added.push({ kind: 'closed', id, label: endedLine(loop) });
    }
    return { added, dropped };
}

/**
 * Closes the open loops whose time ran out by `day` (a story day, YYYY-MM-DD), as "ran out", on
 * this read, so its undo, a swipe or a delete opens them again.
 * @returns {{ kind: 'closed', id: string, label: string }[]}
 */
export function expireLoops(store, day, read, clock = 'scene') {
    const out = [];
    for (const loop of loopsRunOut(store, day, clock)) {
        const why = `Its time ran out: ${loop.due || `${loop.due_days} ${loop.due_days === 1 ? 'day' : 'days'}`} from ${loop.start_day}, and the story is at ${day}.`;
        if (noteClosed(store, read, loop.id, 'expired', why)) out.push({ kind: 'closed', id: loop.id, label: endedLine(loop) });
    }
    return out;
}
