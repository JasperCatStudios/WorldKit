/**
 * WorldKit Cognition: what a circle thinks of one person (fork). The player's name with a house, a captain's with their squad.
 *
 * It is kept exactly as two circles' standing is (cognition-standing-core.js): one score from -100 to 100, never stored as a total.
 * The world holds where it starts, each chat a list of gains and losses, and the score is the start plus the sum of the list, so
 * undo, a swipe and a delete are exact. The person goes by name, since the player and people with no card have a reputation too.
 *
 *   on the world:   { id, who, circle, score, note }                 who is a name, circle a circle ID, one entry a pair
 *   in the chat:    { id, who, circle, delta, size, why, by, ... }   circle is a circle name, as story changes keep names
 *
 * Prompts get words, never the number.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { circleById, circleByName, countsIn, membersOf, isFormer, pathOf } from './cognition-circles-core.js';
import { bandOf, clampStanding, standingSize, sizeOfDelta, settleStanding, STANDING_KEEP } from './cognition-standing-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (s) => str(s).toLowerCase();
const whole = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) || 0 : 0; };
const byOrder = (x, y) => (x.story_order || 0) - (y.story_order || 0);

/** The bands of a standing, in the words that fit one person. */
export const REPUTATION_LABELS = Object.freeze({ close: 'Honored', warm: 'Liked', neutral: 'Neutral', cold: 'Disliked', hostile: 'Hated' });
export const REPUTATION_BY = Object.freeze(['read', 'hand', 'import']);
const CANON_CAP = 1000;

let counter = 0;
const newId = (p) => {
    counter = (counter + 1) % 1296;
    return `${p}_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
};

export const reputationBand = (score) => { const b = bandOf(score); return { ...b, label: REPUTATION_LABELS[b.id] }; };
export const reputationKey = (circle, who) => `${circle}|${who}`;

/* ---- on the world ------------------------------------------------------------------------ */

/** A world's starting reputations, repaired: the circle exists, someone is named, one a pair, none that say nothing. */
export function normalizeReputations(raw, circles) {
    const ids = new Set((circles || []).map(c => c.id));
    const out = [];
    const seen = new Set();
    for (const r of Array.isArray(raw) ? raw : []) {
        if (!isObj(r)) continue;
        const x = { id: str(r.id, 60) || newId('rs'), who: str(r.who, 80), circle: str(r.circle, 60), score: clampStanding(r.score), note: str(r.note, 300) };
        const key = reputationKey(x.circle, fold(x.who));
        if (!x.who || !ids.has(x.circle) || seen.has(key) || (!x.score && !x.note)) continue;
        if (out.some(y => y.id === x.id)) x.id = newId('rs');
        seen.add(key);
        out.push(x);
        if (out.length >= CANON_CAP) break;
    }
    return out;
}

/** `keyOf` gives one person's names one key (the roster's ID, say); without it a name is itself. */
export const reputationStart = (world, who, circle, keyOf = fold) => (world?.reputation || []).find(x => x.circle === circle && keyOf(x.who) === keyOf(who)) || null;

/** Sets where someone starts with a circle, in place. A start of 0 with no note is taken out. */
export function setReputationStart(world, who, circle, { score, note } = {}, keyOf = fold) {
    if (!str(who) || !circleById(world.circles || [], circle)) return false;
    const had = reputationStart(world, who, circle, keyOf);
    const next = { id: had?.id || newId('rs'), who: had?.who || str(who, 80), circle, score: clampStanding(score ?? had?.score ?? 0), note: str(note ?? had?.note ?? '', 300) };
    if (!had && !next.score && !next.note) return false;
    if (had && had.score === next.score && had.note === next.note) return false;
    world.reputation = (world.reputation || []).filter(x => x !== had);
    if (next.score || next.note) world.reputation.push(next);
    return true;
}

/* ---- in the chat ------------------------------------------------------------------------- */

/** One gain or loss. The store adds its story order, its source and its times. */
export function normalizeReputationChange(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        id: str(r.id, 60) || newId('rp'),
        who: str(r.who, 80),
        circle: str(r.circle, 80),
        delta: r.by === 'hand' ? whole(r.delta, -200, 200) : whole(r.delta, -30, 30),
        size: standingSize(r.size) || sizeOfDelta(r.delta),
        why: str(r.why, 200),
        /** The story's date, as the scene clock wrote it. */
        date: str(r.date, 80),
        by: REPUTATION_BY.includes(r.by) ? r.by : 'read',
    };
}

const sameWho = (x, y) => fold(x.who) === fold(y.who) && fold(x.circle) === fold(y.circle);

/** What older changes added up to, by name: [{ who, circle, sum }], one a pair. */
export function normalizeReputationBase(raw) {
    const out = [];
    for (const r of Array.isArray(raw) ? raw : []) {
        if (!isObj(r)) continue;
        const x = { who: str(r.who, 80), circle: str(r.circle, 80), sum: whole(r.sum, -1e6, 1e6) };
        if (!x.who || !x.circle || !x.sum) continue;
        const had = out.find(y => sameWho(x, y));
        if (had) had.sum += x.sum; else out.push(x);
    }
    return out.filter(x => x.sum).slice(0, 2000);
}

/** Adds the oldest changes past `keep` to the carried numbers, in place. Every score stays what it was. Returns how many went. */
export function foldReputation(store, keep = STANDING_KEEP) {
    const list = store.reputation || [];
    if (list.length <= keep) return 0;
    const old = new Set([...list].sort(byOrder).slice(0, list.length - keep));
    store.reputation = list.filter(x => !old.has(x));
    store.reputationBase = normalizeReputationBase([...(store.reputationBase || []), ...[...old].map(x => ({ who: x.who, circle: x.circle, sum: x.delta }))]);
    return old.size;
}

/* ---- the score ---------------------------------------------------------------------------- */

/**
 * Everyone who has a reputation with a circle, as this chat has it.
 *
 * @param {object} world The world as the chat's story has it.
 * @param {{ reputation?: object[], reputationBase?: object[], order?: number }|null} store
 * @param {(name: string) => string} [keyOf] One key for all of a person's names.
 * @returns {Map<string, { who: string, whoKey: string, circle: string, score: number, band: object, start: number, sum: number,
 *                         note: string, trend: string, why: string, changes: object[] }>}
 *   by reputationKey(circle ID, person key). changes: newest first.
 */
export function reputationsOf(world, store, keyOf = fold) {
    const circles = world?.circles || [];
    const out = new Map();
    const entry = (who, circle) => {
        const whoKey = keyOf(who);
        const key = reputationKey(circle, whoKey);
        if (!out.has(key)) out.set(key, { who, whoKey, circle, start: 0, sum: 0, note: '', changes: [] });
        return out.get(key);
    };
    const idOf = (name) => circleByName(circles, name)?.id || '';
    for (const x of world?.reputation || []) Object.assign(entry(x.who, x.circle), { start: x.score, note: x.note });
    for (const x of store?.reputationBase || []) { const id = idOf(x.circle); if (id) entry(x.who, id).sum += x.sum; }
    for (const x of store?.reputation || []) {
        const id = idOf(x.circle);
        if (!id || !x.who) continue;
        const p = entry(x.who, id);
        p.sum += x.delta;
        p.changes.push(x);
    }
    for (const p of out.values()) settleStanding(p, store?.order || 0, reputationBand);
    return out;
}

/** In words, for a prompt: "How Blue Lions see Byleth: liked, better lately (pulled Dimitri out of the fire)." '' when neutral and quiet. */
export function reputationLine(entry, circles) {
    const circle = circleById(circles, entry.circle)?.name;
    if (!circle || (entry.band.id === 'neutral' && !entry.trend)) return '';
    const why = entry.why.replace(/[.!?\s]+$/, '');
    return `How ${circle} see ${entry.who}: ${entry.band.label.toLowerCase()}${entry.trend ? `, ${entry.trend} lately` : ''}${why ? ` (${why})` : ''}.`;
}

/** One change in words, for a list on the screen: "Byleth with Blue Lions: up, small (kept a promise)." */
export function reputationChangeLine(change) {
    const c = normalizeReputationChange(change);
    return `${c.who} with ${c.circle}: ${c.delta < 0 ? 'down' : 'up'}, ${c.size}${c.why ? ` (${c.why.replace(/[.!?\s]+$/, '')})` : ''}.`;
}

/**
 * The reputations one person in the scene should have in mind: what their own circle thinks of someone there (3) or named lately
 * (2), and what a circle thinks of them, when someone of it is there or it is named. A secret circle's only for someone in it.
 *
 * @param {object} world
 * @param {Map} reputations reputationsOf(...), with the roster's IDs as person keys
 * @param {{ me: string, meWho: string, sceneKeys?: (string|null)[], sceneWho?: string[], said?: (name: string) => boolean }} opts
 *   me, sceneKeys: person keys of the world. meWho, sceneWho: the same people as the reputations have them.
 * @returns {{ line: string, score: number, key: string, secret: boolean }[]} the strongest feelings first
 */
export function reputationLinesFor(world, reputations, { me, meWho, sceneKeys = [], sceneWho = [], said = () => false }) {
    const circles = world?.circles || [];
    const out = [];
    for (const [key, entry] of reputations || []) {
        const circle = circleById(circles, entry.circle);
        if (!circle) continue;
        const inIt = countsIn(circles, entry.circle, me);
        const secret = Boolean(circle.secret || pathOf(circles, entry.circle).some(c => c.secret));
        if (secret && !inIt) continue;
        let there = false;
        let named = false;
        if (entry.whoKey === meWho) {
            there = membersOf(circles, entry.circle, { viewer: me }).some(m => m.key !== me && !isFormer(m.role) && sceneKeys.includes(m.key));
            named = [circle.name, ...circle.aliases].some(n => said(n));
        } else if (inIt) {
            there = sceneWho.includes(entry.whoKey);
            named = said(entry.who);
        }
        if (!there && !named) continue;
        const line = reputationLine(entry, circles);
        if (line) out.push({ line, score: there ? 3 : 2, key, secret, strong: Math.abs(entry.score) });
    }
    return out.sort((a, b) => b.score - a.score || b.strong - a.strong).map(({ strong, ...x }) => x);
}

/* ---- into the world, and circles that go ---------------------------------------------------- */

/** Which of a chat's changes are about a circle (by ID), and about one person when `who` is given. */
const about = (circles, circle, who, keyOf) => (x) => circleByName(circles, x.circle)?.id === circle && (!who || keyOf(x.who) === keyOf(who));

/** Takes a circle's changes (or one person's with it) out of the chat, in place. Returns how many. */
export function dropReputationChanges(store, circles, circle, who = '', keyOf = fold) {
    const mine = about(circles, circle, who, keyOf);
    const n = (store.reputation || []).filter(mine).length;
    store.reputation = (store.reputation || []).filter(x => !mine(x));
    store.reputationBase = (store.reputationBase || []).filter(x => !mine(x));
    return n;
}

/** What removing a circle does to reputations, in words, or '' when it has none. */
export function reputationGoWarning(world, store, circle, keyOf = fold) {
    const n = [...reputationsOf(world, store, keyOf).values()].filter(e => e.circle === circle).length;
    return n ? `What it thinks of ${n === 1 ? 'one person goes' : `${n} people goes`} too.` : '';
}

/* ---- files: by name ------------------------------------------------------------------------- */

export function reputationToFile(world) {
    const name = (id) => circleById(world.circles || [], id)?.name || '';
    return (world.reputation || []).filter(x => name(x.circle)).map(x => ({ who: x.who, circle: name(x.circle), score: x.score, note: x.note }));
}

export function reputationFromFile(list, circles) {
    return normalizeReputations((Array.isArray(list) ? list : []).filter(isObj)
        .map(r => ({ who: r.who, circle: circleByName(circles, r.circle)?.id || '', score: r.score, note: r.note })), circles);
}

/** Two worlds' starts laid together: what `into` has stays as it is. `ids` maps the other world's circle IDs to this one's. */
export function mergeReputations(into, extra, ids) {
    const out = [...(into || [])];
    for (const x of extra || []) {
        const circle = ids.get(x.circle);
        if (circle && !out.some(y => y.circle === circle && fold(y.who) === fold(x.who))) out.push({ ...x, circle });
    }
    return out;
}

/** One chat's gains and losses for a story file, oldest first, what was folded before them. */
export function reputationChangesToFile(store) {
    return [
        ...(store?.reputationBase || []).map(x => ({ who: x.who, circle: x.circle, sum: x.sum, folded: true })),
        ...[...(store?.reputation || [])].sort(byOrder)
            .map(x => { const { who, circle, delta, size, why, date, by } = normalizeReputationChange(x); return { who, circle, delta, size, why, date, by }; }),
    ];
}

/**
 * The changes of a story file that this chat does not have yet, and the folded sums for pairs it has none for. A file brought in
 * twice adds nothing the second time; two changes that read the same in the file are still two.
 * @returns {{ add: object[], base: object[], skipped: number }}
 */
export function reputationChangesFromFile(store, list) {
    const keyOf = (x) => [fold(x.who), fold(x.circle), x.delta, fold(x.why)].join('\n');
    const have = new Map();
    for (const x of store?.reputation || []) have.set(keyOf(x), (have.get(keyOf(x)) || 0) + 1);
    const add = [];
    const base = [];
    let skipped = 0;
    for (const r of Array.isArray(list) ? list : []) {
        if (!isObj(r)) continue;
        if (r.folded) {
            const [x] = normalizeReputationBase([r]);
            if (!x) continue;
            if ((store?.reputationBase || []).some(y => sameWho(x, y))) skipped++; else base.push(x);
            continue;
        }
        const x = normalizeReputationChange({ ...r, id: '' });
        if (!x.who || !x.circle || !x.delta) continue;
        const left = have.get(keyOf(x)) || 0;
        if (left > 0) { have.set(keyOf(x), left - 1); skipped++; continue; }
        add.push(x);
    }
    return { add, base, skipped };
}
