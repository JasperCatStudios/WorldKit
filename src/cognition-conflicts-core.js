/**
 * WorldKit Cognition: conflicts between circles (fork).
 *
 * A conflict is between two circles, or between one circle and everyone outside it. It has a
 * kind (rivals, a feud, at war, distrust, or allied), one line on what it is about, how heated it
 * is, and it can be secret, known only to the members of its circles.
 *
 * It lives on the world's record beside the circles, as `conflicts`:
 *   { id, a, b, kind, about, heat, secret }   (a and b are circle IDs; b is '' for outsiders)
 * A chat's story can start, change or end one as a story change (op 'conflict' or 'truce').
 *
 * The story gets a conflict only when it matters: members of both sides are in the scene, or one
 * side is there and the other is named lately. A conflict with outsiders goes in when a member is
 * in the scene with someone who is not in the circle.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { countsIn, circleById, circleByName } from './cognition-circles-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();

export const CONFLICT_KINDS = Object.freeze(['rivals', 'feud', 'war', 'distrust', 'allied']);
export const CONFLICT_KIND_LABELS = Object.freeze({ rivals: 'Rivals', feud: 'A feud', war: 'At war', distrust: 'Distrust', allied: 'Allied' });
export const HEATS = Object.freeze(['low', 'medium', 'high']);
export const HEAT_LABELS = Object.freeze({ low: 'Quiet for now', medium: 'Steady', high: 'Running high' });
export const CONFLICT_CAP = 200;

/** Words the reading pass or a person may use for a kind. */
const KIND_WORDS = Object.freeze({
    rival: 'rivals', rivals: 'rivals', rivalry: 'rivals', feud: 'feud', feuding: 'feud', war: 'war', 'at war': 'war', fighting: 'war',
    distrust: 'distrust', mistrust: 'distrust', suspicion: 'distrust', allied: 'allied', allies: 'allied', alliance: 'allied', ally: 'allied',
});
export const conflictKind = (v) => KIND_WORDS[fold(v)] || '';

let counter = 0;
const conflictId = () => {
    counter = (counter + 1) % 1296;
    return `kx_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
};

export function normalizeConflict(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || conflictId(),
        a: str(r.a, 60),
        b: str(r.b, 60),
        kind: conflictKind(r.kind) || 'rivals',
        about: str(r.about, 300),
        heat: HEATS.includes(r.heat) ? r.heat : 'medium',
        secret: Boolean(r.secret),
    };
}

/** The key of a conflict's two sides, the same whichever way round they are given. */
export const sidesKey = (a, b) => (b ? [a, b].sort().join('|') : `${a}|`);

/** A world's conflicts, repaired: both circles must exist, a side never fights itself, one per pair. */
export function normalizeConflicts(raw, circles) {
    const ids = new Set((circles || []).map(c => c.id));
    const out = [];
    const seen = new Set();
    for (const r of Array.isArray(raw) ? raw : []) {
        const c = normalizeConflict(r);
        if (!ids.has(c.a) || (c.b && !ids.has(c.b)) || c.a === c.b) continue;
        const key = sidesKey(c.a, c.b);
        if (seen.has(key) || out.some(x => x.id === c.id)) continue;
        seen.add(key);
        out.push(c);
        if (out.length >= CONFLICT_CAP) break;
    }
    return out;
}

/** The conflict between two circles (b '' for outsiders), or null. */
export function conflictBetween(conflicts, a, b = '') {
    const key = sidesKey(a, b);
    return (conflicts || []).find(c => sidesKey(c.a, c.b) === key) || null;
}

/** Every conflict a circle is a side of. */
export const conflictsOf = (conflicts, id) => (conflicts || []).filter(c => c.a === id || c.b === id);

/** A conflict as one sentence, by circle names: "Fen Watch and The Reed Knives are at war: the eel trade. It is running high." */
export function conflictSentence(conflict, circles) {
    const a = circleById(circles, conflict.a)?.name;
    const b = conflict.b ? circleById(circles, conflict.b)?.name : '';
    if (!a || (conflict.b && !b)) return '';
    let line;
    if (b) {
        line = {
            rivals: `${a} and ${b} are rivals`, feud: `${a} and ${b} have a feud`, war: `${a} and ${b} are at war`,
            distrust: `${a} and ${b} distrust each other`, allied: `${a} and ${b} are allies`,
        }[conflict.kind];
    } else {
        line = {
            rivals: `${a} treats everyone outside it as rivals`, feud: `${a} feuds with everyone outside it`, war: `${a} is at war with everyone outside it`,
            distrust: `${a} distrusts everyone outside it`, allied: `${a} welcomes everyone outside it as allies`,
        }[conflict.kind];
    }
    line += conflict.about ? `: ${conflict.about.replace(/[.!?]*$/, '.')}` : '.';
    if (conflict.heat === 'high') line += ' Feelings are running high.';
    if (conflict.heat === 'low') line += ' It is quiet for now.';
    if (conflict.secret) line += ' Only their members know of it.';
    return line;
}

/** Which side someone is on: 'a', 'b' (for outsiders: anyone not in a), or ''. */
export function sideOf(circles, conflict, key) {
    if (!key) return conflict.b ? '' : 'b';
    if (countsIn(circles, conflict.a, key)) return 'a';
    if (conflict.b ? countsIn(circles, conflict.b, key) : true) return 'b';
    return '';
}

/**
 * The conflicts one person in the scene should have in mind, as sentences, with a score for
 * choosing (3: both sides here, 2: one side here and the other named lately).
 *
 * @param {object} world
 * @param {{ me: string, sceneKeys: (string|null)[], said: (name: string) => boolean }} opts
 *   sceneKeys: the world key of everyone else in the scene, null for someone the world does not
 *   know (the player, a stranger), who is outside every circle.
 * @returns {{ line: string, score: number, id: string }[]}
 */
export function conflictLinesFor(world, { me, sceneKeys = [], said = () => false }) {
    const circles = world.circles || [];
    const out = [];
    for (const c of world.conflicts || []) {
        const mine = sideOf(circles, c, me);
        if (!mine) continue;
        // An outsider knows of a circle's quarrel with outsiders only when it is not secret.
        if (c.secret && !(mine === 'a' || (c.b && mine === 'b'))) continue;
        const other = mine === 'a' ? 'b' : 'a';
        const there = sceneKeys.some(k => sideOf(circles, c, k) === other);
        const otherCircle = circleById(circles, other === 'a' ? c.a : c.b);
        const named = Boolean(otherCircle) && [otherCircle.name, ...otherCircle.aliases].some(n => said(n));
        const score = there ? 3 : named ? 2 : 0;
        if (!score) continue;
        const line = conflictSentence(c, circles);
        if (line) out.push({ line, score, id: c.id });
    }
    return out;
}

/** The public conflicts of a circle, for its recall note. */
export function conflictNoteLines(world, circleId) {
    return conflictsOf(world.conflicts, circleId).filter(c => !c.secret).map(c => conflictSentence(c, world.circles || [])).filter(Boolean);
}

/* ---- files: by circle name -------------------------------------------------------------- */

export function conflictsToFile(world) {
    const name = (id) => circleById(world.circles || [], id)?.name || '';
    return (world.conflicts || [])
        .filter(c => name(c.a) && (!c.b || name(c.b)))
        .map(c => ({ a: name(c.a), b: c.b ? name(c.b) : '', kind: c.kind, about: c.about, heat: c.heat, secret: c.secret }));
}

export function conflictsFromFile(list, circles) {
    const out = [];
    for (const r of Array.isArray(list) ? list : []) {
        if (!isObj(r)) continue;
        const a = circleByName(circles, r.a);
        const b = r.b ? circleByName(circles, r.b) : null;
        if (!a || (r.b && !b)) continue;
        out.push(normalizeConflict({ ...r, id: '', a: a.id, b: b?.id || '' }));
    }
    return normalizeConflicts(out, circles);
}

/** What removing a circle does to its conflicts, in words, or '' when it has none. */
export function conflictsGoWarning(world, circleId) {
    const n = conflictsOf(world.conflicts, circleId).length;
    return n ? `Its ${n === 1 ? 'conflict goes' : `${n} conflicts go`} too.` : '';
}
