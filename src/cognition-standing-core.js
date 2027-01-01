/**
 * WorldKit Cognition: how circles stand with each other (fork).
 *
 * Standing is one score for a pair of circles, from -100 to 100, shared by both (Jessie, Dec 21). It is never stored as a total: the
 * world holds where the pair starts (`standing` on its record, beside the conflicts), each chat holds a list of gains and losses,
 * and the score is the start plus the sum of the list. Taking one change away is therefore exact, whatever came after it, and a
 * swipe, a delete or an undo needs no saved "before". The score is held inside its range once, after the sum, so the order of the
 * changes never matters.
 *
 *   on the world:   { id, a, b, score, note }                      a and b are circle IDs, one entry a pair
 *   in the chat:    { id, world, a, b, delta, size, why, by, ... }  a and b are circle names, as story changes keep names
 *
 * Prompts get words (a band, and whether it got better or worse lately), never the number.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { circleById, circleByName, countsIn, membersOf, isFormer, pathOf } from './cognition-circles-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();
const whole = (v, lo, hi, d = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) || 0 : d; };

export const STANDING_MIN = -100;
export const STANDING_MAX = 100;
/** Best first: the lowest score of each band, the word prompts use and the label on the screen. */
export const STANDING_BANDS = Object.freeze([
    Object.freeze({ id: 'close', label: 'Close', from: 60 }),
    Object.freeze({ id: 'warm', label: 'Warm', from: 20 }),
    Object.freeze({ id: 'neutral', label: 'Neutral', from: -19 }),
    Object.freeze({ id: 'cold', label: 'Cold', from: -59 }),
    Object.freeze({ id: 'hostile', label: 'Hostile', from: -100 }),
]);
/** What a change is worth, by the word it was given in. */
export const STANDING_SIZES = Object.freeze({ small: 5, big: 15, huge: 30 });
/** Where a change came from. */
export const STANDING_BY = Object.freeze(['read', 'hand', 'fight', 'truce', 'war', 'import']);
/** Changes within this many steps of story order count as "lately". */
export const TREND_STEPS = 20;
/** Past this many changes in one chat, the oldest are added up into one carried number a pair. */
export const STANDING_KEEP = 500;
const CANON_CAP = 400;

let counter = 0;
const newId = (p) => {
    counter = (counter + 1) % 1296;
    return `${p}_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
};

export const clampStanding = (n) => whole(n, STANDING_MIN, STANDING_MAX);
/** The band of a score: { id, label, from }. */
export const bandOf = (score) => STANDING_BANDS.find(b => clampStanding(score) >= b.from) || STANDING_BANDS[STANDING_BANDS.length - 1];
/** A pair's key, the same whichever way round. */
export const standingKey = (a, b) => [a, b].sort().join('|');

/** 'small', 'big', 'huge' or '' from the words a small model uses. */
export function standingSize(word) {
    const w = fold(word);
    if (STANDING_SIZES[w]) return w;
    if (/^(minor|slight|slightly|little|a little|tiny|low|minimal)$/.test(w)) return 'small';
    if (/^(medium|moderate|large|major|significant|much|high|strong)$/.test(w)) return 'big';
    if (/^(massive|enormous|extreme|very big|very large|total|critical|severe)$/.test(w)) return 'huge';
    return '';
}

/** The size a number of points is closest to. */
export function sizeOfDelta(delta) {
    const n = Math.abs(Number(delta) || 0);
    return n >= 23 ? 'huge' : n >= 10 ? 'big' : 'small';
}

/** 1 for up, -1 for down, 0 for a word that is neither. */
export function standingWay(word) {
    const w = fold(word);
    if (/^(up|better|improved?|improves|raised?|rise|gain|increased?|warmer|positive|\+.*)$/.test(w)) return 1;
    if (/^(down|worse|worsened?|worsens|lowered?|fall|loss|decreased?|colder|negative|-.+)$/.test(w)) return -1;
    return 0;
}

/* ---- on the world ------------------------------------------------------------------------ */

export function normalizeStandingStart(raw) {
    const r = isObj(raw) ? raw : {};
    return { id: str(r.id, 60) || newId('sd'), a: str(r.a, 60), b: str(r.b, 60), score: clampStanding(r.score), note: str(r.note, 300) };
}

/** A world's starting standings, repaired: both circles exist, never a circle with itself, one a pair, none that say nothing. */
export function normalizeStandings(raw, circles) {
    const ids = new Set((circles || []).map(c => c.id));
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
        const s = normalizeStandingStart(item);
        const key = standingKey(s.a, s.b);
        if (!ids.has(s.a) || !ids.has(s.b) || s.a === s.b || seen.has(key) || (!s.score && !s.note)) continue;
        if (out.some(x => x.id === s.id)) s.id = newId('sd');
        seen.add(key);
        out.push(s);
        if (out.length >= CANON_CAP) break;
    }
    return out;
}

export const standingStart = (world, a, b) => (world?.standing || []).find(s => standingKey(s.a, s.b) === standingKey(a, b)) || null;

/** Sets where a pair starts, in place. A start of 0 with no note is taken out. */
export function setStandingStart(world, a, b, { score, note } = {}) {
    if (!circleById(world.circles || [], a) || !circleById(world.circles || [], b) || a === b) return false;
    const had = standingStart(world, a, b);
    const next = normalizeStandingStart({ ...had, a: had?.a || a, b: had?.b || b, score: score ?? had?.score ?? 0, note: note ?? had?.note ?? '' });
    if (!had && !next.score && !next.note) return false;
    if (had && had.score === next.score && had.note === next.note) return false;
    world.standing = (world.standing || []).filter(s => s !== had);
    if (next.score || next.note) world.standing.push(next);
    return true;
}

/* ---- in the chat ------------------------------------------------------------------------- */

/** One gain or loss. The store adds its story order, its source and its times. */
export function normalizeStandingChange(raw) {
    const r = isObj(raw) ? raw : {};
    const size = standingSize(r.size) || sizeOfDelta(r.delta);
    return {
        id: str(r.id, 60) || newId('st'),
        world: str(r.world, 120),
        a: str(r.a, 80),
        b: str(r.b, 80),
        // By hand it may go the whole way at once: from hostile to close.
        delta: r.by === 'hand' ? whole(r.delta, -200, 200) : whole(r.delta, -30, 30),
        size,
        why: str(r.why, 200),
        /** The story's date, as the scene clock wrote it. */
        date: str(r.date, 80),
        by: STANDING_BY.includes(r.by) ? r.by : 'read',
        /** The fight a change came from, so undoing the fight takes it back. */
        fight: str(r.fight, 80),
    };
}

/** What older changes added up to, by circle names: [{ a, b, sum }], one a pair. */
export function normalizeStandingBase(raw) {
    const out = [];
    for (const r of Array.isArray(raw) ? raw : []) {
        if (!isObj(r)) continue;
        const [a, b] = [str(r.a, 80), str(r.b, 80)];
        const sum = whole(r.sum, -1e6, 1e6);
        if (!a || !b || fold(a) === fold(b) || !sum) continue;
        const had = out.find(x => standingKey(fold(x.a), fold(x.b)) === standingKey(fold(a), fold(b)));
        if (had) had.sum += sum; else out.push({ a, b, sum });
    }
    return out.filter(x => x.sum).slice(0, 2000);
}

/** Adds the oldest changes past `keep` to the carried numbers, in place. Every score stays what it was. Returns how many went. */
export function foldStanding(store, keep = STANDING_KEEP) {
    const list = store.standing || [];
    if (list.length <= keep) return 0;
    const old = [...list].sort((x, y) => (x.story_order || 0) - (y.story_order || 0)).slice(0, list.length - keep);
    const gone = new Set(old);
    store.standing = list.filter(x => !gone.has(x));
    store.standingBase = normalizeStandingBase([...(store.standingBase || []), ...old.map(x => ({ a: x.a, b: x.b, sum: x.delta }))]);
    return old.length;
}

/* ---- the score ---------------------------------------------------------------------------- */

/**
 * Every pair of circles that has a standing, as this chat has it.
 *
 * @param {object} world The world as the chat's story has it.
 * @param {{ standing?: object[], standingBase?: object[], order?: number }|null} store
 * @returns {Map<string, { a: string, b: string, score: number, band: object, start: number, sum: number, note: string,
 *                         trend: 'better'|'worse'|'', why: string, changes: object[] }>}
 *   by standingKey of the circle IDs. changes: newest first. why: what the last change that way was about, or the start's note.
 */
export function standingsOf(world, store) {
    const circles = world?.circles || [];
    const out = new Map();
    const pair = (a, b) => {
        const key = standingKey(a, b);
        if (!out.has(key)) out.set(key, { a, b, start: 0, sum: 0, note: '', changes: [] });
        return out.get(key);
    };
    const byName = new Map();
    const idOf = (name) => { const k = fold(name); if (!byName.has(k)) byName.set(k, circleByName(circles, name)?.id || ''); return byName.get(k); };
    for (const s of world?.standing || []) Object.assign(pair(s.a, s.b), { start: s.score, note: s.note });
    for (const x of store?.standingBase || []) {
        const [a, b] = [idOf(x.a), idOf(x.b)];
        if (a && b && a !== b) pair(a, b).sum += x.sum;
    }
    for (const x of store?.standing || []) {
        const [a, b] = [idOf(x.a), idOf(x.b)];
        if (!a || !b || a === b) continue;
        const p = pair(a, b);
        p.sum += x.delta;
        p.changes.push(x);
    }
    for (const p of out.values()) settleStanding(p, store?.order || 0);
    return out;
}

/** Works out an entry's score, band, trend and reason from its start, its sum and its changes, in place. Reputations use it too. */
export function settleStanding(p, latest = 0, band = bandOf) {
    p.score = clampStanding(p.start + p.sum);
    p.band = band(p.score);
    p.changes.sort((x, y) => (y.story_order || 0) - (x.story_order || 0));
    const lately = p.changes.filter(x => (x.story_order || 0) > latest - TREND_STEPS);
    const way = Math.sign(lately.reduce((n, x) => n + x.delta, 0));
    p.trend = way > 0 ? 'better' : way < 0 ? 'worse' : '';
    p.why = way ? lately.find(x => Math.sign(x.delta) === way && x.why)?.why || '' : p.note;
    return p;
}

/** The score as it was right after one of an entry's changes: what came later is left out. */
export function scoreAfter(entry, id) {
    const at = entry.changes.findIndex(x => x.id === id);
    return clampStanding(entry.start + entry.sum - entry.changes.slice(0, Math.max(0, at)).reduce((n, x) => n + x.delta, 0));
}

/** The standing of one pair, neutral when nothing is known of it. */
export function standingBetween(world, store, a, b) {
    return standingsOf(world, store).get(standingKey(a, b)) || { a, b, start: 0, sum: 0, note: '', changes: [], score: 0, band: bandOf(0), trend: '', why: '' };
}

/** A pair in words, for a prompt: "Blue Lions and Black Eagles: cold, worse lately (a public insult at the duel)." '' when neutral and quiet. */
export function standingLine(entry, circles) {
    const [a, b] = [circleById(circles, entry.a)?.name, circleById(circles, entry.b)?.name];
    if (!a || !b || (entry.band.id === 'neutral' && !entry.trend)) return '';
    const why = entry.why.replace(/[.!?\s]+$/, '');
    return `${a} and ${b}: ${entry.band.label.toLowerCase()}${entry.trend ? `, ${entry.trend} lately` : ''}${why ? ` (${why})` : ''}.`;
}

/** One change in words, for a list on the screen: "Blue Lions and Black Eagles: down, small (a public insult)." */
export function standingChangeLine(change) {
    const c = normalizeStandingChange(change);
    return `${c.a} and ${c.b}: ${c.delta < 0 ? 'down' : 'up'}, ${c.size}${c.why ? ` (${c.why.replace(/[.!?\s]+$/, '')})` : ''}.`;
}

/**
 * The standings one person in the scene should have in mind, as conflictLinesFor picks conflicts: their circle and someone there
 * from the other (3), or their circle and the other named lately (2). A pair with a secret circle only for someone in that circle,
 * and someone's secret membership counts only for who may know of it.
 *
 * @param {object} world
 * @param {Map} standings standingsOf(...)
 * @param {{ me: string, sceneKeys?: (string|null)[], said?: (name: string) => boolean }} opts
 * @returns {{ line: string, score: number, key: string, secret: boolean }[]} the strongest feelings first
 */
export function standingLinesFor(world, standings, { me, sceneKeys = [], said = () => false }) {
    const circles = world?.circles || [];
    const out = [];
    for (const [key, entry] of standings || []) {
        const inA = countsIn(circles, entry.a, me);
        const inB = countsIn(circles, entry.b, me);
        // In neither, there is no side to take; in both, their own two circles are only told when someone from one of them is there.
        if (!inA && !inB) continue;
        const hidden = [entry.a, entry.b].filter(id => circleById(circles, id)?.secret || pathOf(circles, id).some(c => c.secret));
        if (hidden.some(id => !countsIn(circles, id, me))) continue;
        const others = inA && inB ? [entry.a, entry.b] : [inA ? entry.b : entry.a];
        const there = others.some(id => membersOf(circles, id, { viewer: me }).some(m => m.key !== me && !isFormer(m.role) && sceneKeys.includes(m.key)));
        const named = !there && others.some((id) => { const c = circleById(circles, id); return c && [c.name, ...c.aliases].some(n => said(n)); });
        if (!there && !named) continue;
        const line = standingLine(entry, circles);
        if (line) out.push({ line, score: there ? 3 : 2, key, secret: hidden.length > 0, strong: Math.abs(entry.score) });
    }
    return out.sort((a, b) => b.score - a.score || b.strong - a.strong).map(({ strong, ...x }) => x);
}

/* ---- what a fight does, when that is switched on --------------------------------------------- */

/** At most this many pairs from one fight. */
const FIGHT_PAIRS = 4;

/**
 * The pairs of circles a fight was between: someone of one on each side. Only circles they are openly and directly in, and not a
 * circle with people on both sides, which was not fighting as one.
 * @param {object[]} circles
 * @param {string[]} sideA Person keys. @param {string[]} sideB
 * @returns {[string, string][]} circle IDs
 */
export function fightPairs(circles, sideA, sideB) {
    const of = (keys) => (circles || []).filter(c => !c.secret && !pathOf(circles, c.id).some(p => p.secret)
        && c.members.some(m => keys.includes(m.key) && !m.secret && !isFormer(m.role)));
    const [a, b] = [of(sideA || []), of(sideB || [])];
    const both = new Set((circles || []).filter(c => [sideA, sideB].every(s => (s || []).some(k => countsIn(circles, c.id, k)))).map(c => c.id));
    const out = [];
    for (const x of a) for (const y of b) if (!both.has(x.id) && !both.has(y.id) && out.length < FIGHT_PAIRS) out.push([x.id, y.id]);
    return out;
}

/** Takes back what one fight did, in place. Returns how many changes went. */
export function dropFightStanding(store, fight) {
    const before = (store.standing || []).length;
    if (!fight) return 0;
    store.standing = (store.standing || []).filter(x => x.fight !== fight);
    return before - store.standing.length;
}

/* ---- what a conflict and a standing say together ------------------------------------------ */

/**
 * What to offer when a pair's standing and its conflict say opposite things, or null: hostile while they count as allies, or close
 * while they are at odds. Only ever a suggestion.
 */
export function conflictSuggestion(entry, conflict) {
    if (!entry || !conflict) return null;
    if (entry.band.id === 'hostile' && conflict.kind === 'allied') return { kind: 'feud', text: 'They are down as allies, but their standing is hostile.' };
    if (entry.band.id === 'close' && conflict.kind !== 'allied') return { kind: 'allied', text: 'They are down as being at odds, but their standing is close.' };
    return null;
}

/* ---- one pair into the world, and circles that go -------------------------------------------- */

/**
 * Adds what a chat made of a pair to where the world has it start, in place. The names come from the chat's story, so a world that
 * does not have both circles takes nothing.
 */
export function addToStart(world, nameA, nameB, sum) {
    const [a, b] = [circleByName(world.circles || [], nameA), circleByName(world.circles || [], nameB)];
    if (!a || !b || a === b || !sum) return false;
    return setStandingStart(world, a.id, b.id, { score: clampStanding((standingStart(world, a.id, b.id)?.score || 0) + sum) });
}

/** Which of a chat's changes are about a pair (or, with no `b`, about one circle), by circle ID. */
function aboutPair(circles, a, b = '') {
    return (x) => {
        const [xa, xb] = [circleByName(circles, x.a)?.id, circleByName(circles, x.b)?.id];
        if (!b) return xa === a || xb === a;
        return Boolean(xa && xb) && standingKey(xa, xb) === standingKey(a, b);
    };
}

/** Takes a pair's changes (or, with no `b`, one circle's) out of the chat, in place. Returns how many. */
export function dropStandingChanges(store, circles, a, b = '') {
    const mine = aboutPair(circles, a, b);
    const n = (store.standing || []).filter(mine).length;
    store.standing = (store.standing || []).filter(x => !mine(x));
    store.standingBase = (store.standingBase || []).filter(x => !mine(x));
    return n;
}

/** What removing a circle does to standings, in words, or '' when it has none. */
export function standingGoWarning(world, store, circleId) {
    const n = [...standingsOf(world, store).values()].filter(e => e.a === circleId || e.b === circleId).length;
    return n ? `Its standing with ${n === 1 ? 'one circle goes' : `${n} circles goes`} too.` : '';
}

/* ---- files: by circle name ------------------------------------------------------------------ */

export function standingToFile(world) {
    const name = (id) => circleById(world.circles || [], id)?.name || '';
    return (world.standing || []).filter(s => name(s.a) && name(s.b)).map(s => ({ a: name(s.a), b: name(s.b), score: s.score, note: s.note }));
}

export function standingFromFile(list, circles) {
    const out = [];
    for (const r of Array.isArray(list) ? list : []) {
        if (!isObj(r)) continue;
        const [a, b] = [circleByName(circles, r.a), circleByName(circles, r.b)];
        if (a && b) out.push({ a: a.id, b: b.id, score: r.score, note: r.note });
    }
    return normalizeStandings(out, circles);
}

/** Two worlds' starts laid together: a pair already in `into` stays as it is. `ids` maps the other world's circle IDs to this one's. */
export function mergeStandings(into, extra, ids) {
    const out = [...(into || [])];
    for (const s of extra || []) {
        const [a, b] = [ids.get(s.a), ids.get(s.b)];
        if (!a || !b || a === b || out.some(x => standingKey(x.a, x.b) === standingKey(a, b))) continue;
        out.push({ ...s, a, b });
    }
    return out;
}

/** One chat's gains and losses for a story file, oldest first, what was folded before them. */
export function standingChangesToFile(store) {
    return [
        ...(store?.standingBase || []).map(x => ({ a: x.a, b: x.b, sum: x.sum, folded: true })),
        ...[...(store?.standing || [])].sort((x, y) => (x.story_order || 0) - (y.story_order || 0))
            .map(x => { const { a, b, delta, size, why, date, by } = normalizeStandingChange(x); return { a, b, delta, size, why, date, by }; }),
    ];
}

/**
 * The changes of a story file that this chat does not have yet, and the folded sums for pairs it has none for. A file brought in
 * twice adds nothing the second time; two changes that read the same in the file are still two.
 * @returns {{ add: object[], base: object[], skipped: number }}
 */
export function standingChangesFromFile(store, list) {
    const keyOf = (x) => [standingKey(fold(x.a), fold(x.b)), x.delta, fold(x.why)].join('\n');
    const have = new Map();
    for (const x of store?.standing || []) have.set(keyOf(x), (have.get(keyOf(x)) || 0) + 1);
    const add = [];
    const base = [];
    let skipped = 0;
    for (const r of Array.isArray(list) ? list : []) {
        if (!isObj(r)) continue;
        if (r.folded) {
            const [x] = normalizeStandingBase([r]);
            if (!x) continue;
            const pairIs = (y) => standingKey(fold(y.a), fold(y.b)) === standingKey(fold(x.a), fold(x.b));
            if ((store?.standingBase || []).some(pairIs)) skipped++; else base.push(x);
            continue;
        }
        const x = normalizeStandingChange({ ...r, id: '', fight: '' });
        if (!x.a || !x.b || fold(x.a) === fold(x.b) || !x.delta) continue;
        const left = have.get(keyOf(x)) || 0;
        if (left > 0) { have.set(keyOf(x), left - 1); skipped++; continue; }
        add.push(x);
    }
    return { add, base, skipped };
}
