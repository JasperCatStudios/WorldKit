import { pickFish, catchWeight } from './activity-harvest-core.js';

/**
 * Fishing extras (fork): where the line lands, what is on the hook, and the journal of what was caught. The wait, the hook and the
 * reel are still activity-harvest-core.js; this decides which fish bites and how long it takes.
 *
 *   The cast is aimed: a longer cast lands further out. Close in are the shallows (small, quick fish), then the reeds, then the deep
 *   water (big, rare fish that take their time). On the screen the player pulls back and lets go, or holds the button to charge the
 *   cast and lets go at the power they want.
 *   Lures: a worm gets quick bites from small fish, a spinner draws the middling ones, a feather fly is for the big and rare ones.
 *   The journal keeps, per chat, each kind of fish caught, how many, and the heaviest.
 *
 * Pure: no DOM, no SillyTavern imports. Chance is injected as `rng`.
 */

export const SPOTS = Object.freeze([
    { id: 'shallows', label: 'the shallows', from: 0, to: 0.4, favours: 1, wait: 0.8 },
    { id: 'reeds', label: 'the reeds', from: 0.4, to: 0.72, favours: 2, wait: 1 },
    { id: 'deep', label: 'the deep water', from: 0.72, to: 1.01, favours: 3, wait: 1.3 },
]);
export const LURES = Object.freeze([
    { id: 'worm', label: 'Worm', icon: 'fa-worm', blurb: 'Quick bites from small fish.', favours: 1, wait: 0.75 },
    { id: 'spinner', label: 'Spinner', icon: 'fa-circle-notch', blurb: 'Draws the middling ones.', favours: 2, wait: 1 },
    { id: 'fly', label: 'Feather fly', icon: 'fa-feather', blurb: 'For the big, rare fish. They take their time.', favours: 3, wait: 1.25 },
]);
/** How long a full charge of the cast takes, there and back (the power rises, then falls again if held on). */
export const CHARGE_MS = 1400;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Where a cast of this power (0 to 1) lands. */
export const spotOf = (power) => SPOTS.find(s => power >= s.from && power < s.to) || SPOTS[SPOTS.length - 1];

/** The cast's power after holding for `ms`: up to full and back down, again and again, so the release is what counts. */
export function chargePower(ms) {
    const t = (Math.max(0, Number(ms) || 0) % (CHARGE_MS * 2)) / CHARGE_MS;
    return t <= 1 ? t : 2 - t;
}

/** The power of a pull-back cast: how far back it was pulled, as a share of the pond's height (a short tug is a short cast). */
export const pullPower = (dragShare) => clamp(Number(dragShare) / 0.7 || 0, 0, 1);

/**
 * The fish table weighted for a spot and a lure: a fish whose difficulty matches what the spot and the lure favour is three times as
 * likely, one far from it a third as likely. Its size still comes from the table.
 */
export function weightedTable(table, spot, lure) {
    const want = ((spot?.favours || 2) + (lure?.favours || 2)) / 2;
    return (table || []).map(f => {
        const d = Math.abs((Number(f.difficulty) || 1) - want);
        const k = d < 0.6 ? 3 : d < 1.1 ? 1 : 0.35;
        return { ...f, weight: (Number(f.weight) || 0) * k };
    });
}

/** The fish that bites, for a spot and a lure. */
export const fishFor = (table, spot, lure, rng = Math.random) => pickFish(weightedTable(table, spot, lure), rng);

/** How long the wait for a bite is: 2 to 6 seconds, longer in deep water and with a fly, shorter in the shallows and with a worm. */
export function biteDelayFor(spot, lure, rng = Math.random) {
    return Math.round((2000 + rng() * 4000) * (spot?.wait || 1) * (lure?.wait || 1));
}

/* ------------------------------------------------------------------ the journal */

/**
 * Notes the landed fish of a session in the journal: { [name]: { count, best, first } }. Returns { journal, newKinds, records }:
 * the kinds caught for the first time, and the kinds whose heaviest catch went up (with the new weight).
 */
export function noteCatches(journal, results, day = '') {
    const out = { ...(journal || {}) };
    const newKinds = [];
    const records = [];
    for (const r of results || []) {
        if (!r?.caught || !r.fish?.name) continue;
        const name = String(r.fish.name).slice(0, 60);
        const weight = catchWeight(r.fish, r.quality);
        const had = out[name];
        if (!had) { out[name] = { count: 1, best: weight, first: String(day).slice(0, 80) }; if (!newKinds.includes(name)) newKinds.push(name); continue; }
        const best = Math.max(had.best || 0, weight);
        if (best > (had.best || 0) && !newKinds.includes(name)) records.push({ name, weight: best });
        out[name] = { ...had, count: (had.count || 0) + 1, best };
    }
    return { journal: out, newKinds, records };
}

/** The journal as lines for the screen: every kind in the table, caught or not ("???" for one not caught yet). */
export function journalRows(journal, table) {
    const names = [...new Set([...(table || []).map(f => f.name), ...Object.keys(journal || {})])];
    return names.map(name => {
        const j = (journal || {})[name];
        return j ? { name, caught: true, count: j.count, best: j.best } : { name: '???', real: name, caught: false, count: 0, best: 0 };
    });
}
