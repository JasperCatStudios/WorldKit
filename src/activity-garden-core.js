/**
 * The garden (fork): how plants grow and what a care visit is, without the screen.
 *
 * Six beds. Every plant wants care: it is left happy when its soil is damp (not a puddle) and it has no weeds, beetles or brown leaves.
 * One visit looks after every plant that wants care, against a clock. Then they rest until the next day of the story: one visit a day
 * counts, so waiting on the same day (story hours or real ones) or going back to an earlier date gives no extra visit. A plant that is
 * left happy three visits in a row can be harvested. One visit that leaves it unhappy starts its streak again; it does not shrink. A plant that never lost its streak is golden and gives the most.
 *
 * Neighbours matter: a different kind next door keeps beetles away, the same plant next door brings them.
 * Pure: no DOM, no SillyTavern imports. Times are seconds unless the name says ms.
 */
export const MAX_PLOTS = 6;
export const GARDEN_COLS = 3;
export const STREAK = 3;
/** Damp enough, and too much. */
export const DAMP = 0.5;
export const PUDDLE = 1;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const whole = (v) => Math.floor(Number(v)) || 0;
const by = (d, easy, normal, hard) => (d === 'easy' ? easy : d === 'hard' ? hard : normal);

/* ------------------------------------------------------------------ the garden */

/**
 * The garden, repaired: { plots: [{ id, seed, produce, kind, needs, yield, planted, bed, streak, best, breaks, last }], next }.
 * needs: how fussy the plant is, 1 to 3. last: { day, at } of its last care, or null. A plot from before streaks (a list of tended days)
 * keeps what it had grown.
 */
export function normalizeGarden(raw) {
    const r = obj(raw);
    const plots = [];
    for (const p of Array.isArray(r.plots) ? r.plots : []) {
        if (plots.length >= MAX_PLOTS) break;
        const q = obj(p);
        const seed = text(q.seed, 60);
        const produce = text(q.produce, 60);
        if (!seed || !produce) continue;
        const needs = clamp(whole(q.needs) || 1, 1, 3);
        const planted = text(q.planted, 90);
        const tended = (Array.isArray(q.tended) ? q.tended : []).map(d => text(d, 90)).filter(Boolean);
        const old = q.streak === undefined;
        const grown = tended.filter(d => d !== planted).length;
        const streak = old ? (grown >= needs ? STREAK : Math.min(STREAK - 1, grown)) : clamp(whole(q.streak), 0, STREAK);
        const l = obj(q.last);
        const last = old ? (tended.length ? { day: tended[tended.length - 1], at: 0 } : q.wateredFirst ? { day: planted, at: 0 } : null) : (text(l.day, 90) ? { day: text(l.day, 90), at: Math.max(0, whole(l.at)) } : null);
        plots.push({
            id: text(q.id, 20) || `p${plots.length + 1}`, seed, produce, kind: text(q.kind, 24) || 'food', needs, yield: clamp(whole(q.yield) || 1, 1, 5), planted,
            bed: Number.isInteger(q.bed) && q.bed >= 0 && q.bed < MAX_PLOTS ? q.bed : -1,
            streak, best: clamp(Math.max(whole(q.best), streak), 0, STREAK), breaks: clamp(whole(q.breaks), 0, 99), last,
        });
    }
    // Plots with no place get the free beds in order; two plots in one bed keep the first there.
    const taken = new Set();
    for (const p of plots) { if (p.bed >= 0 && !taken.has(p.bed)) taken.add(p.bed); else p.bed = -1; }
    for (const p of plots) if (p.bed < 0) { let b = 0; while (taken.has(b)) b++; p.bed = b; taken.add(b); }
    const used = new Set(plots.map(p => p.id));
    let next = whole(r.next) || 1;
    while (used.has(`p${next}`)) next += 1;
    return { plots, next };
}

export const isReady = (plot) => plot.streak >= STREAK;

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const dayNumber = (year, month, day) => { const d = new Date(Date.UTC(2000, 0, 1)); d.setUTCFullYear(year, month - 1, day); return Math.round(d.getTime() / 86400000); };
/**
 * Where a day key (activity-store-core.js#dayKey) stands among the others of its kind, as a count of days, or null when it
 * cannot be told: "story:Sunday, February 07, 1182" and "device:2026-12-25". The weekday and the case of the month do not
 * count, so one date written two ways is one day.
 */
export function dayOrder(key) {
    const k = String(key ?? '');
    let m = /^device:(-?\d{1,6})-(\d{1,2})-(\d{1,2})$/.exec(k);
    if (m) return { kind: 'device', n: dayNumber(Number(m[1]), Number(m[2]), Number(m[3])) };
    m = /^story:.*?([A-Za-z]+)\s+(\d{1,2}),?\s+(-?\d{1,6})\s*$/.exec(k);
    const month = m ? MONTH_NAMES.indexOf(m[1].toLowerCase()) + 1 : 0;
    if (month && Number(m[2]) >= 1 && Number(m[2]) <= 31) return { kind: 'story', n: dayNumber(Number(m[3]), month, Number(m[2])) };
    return null;
}
/** A date this many days or more before the last care is taken for the story starting over (or a slip of the pen put right), not a step back. */
export const REWIND_DAYS = 7;
/**
 * Whether a plant wants care now: never cared for, or a later day of the story than its last care. One visit a day: hours
 * on the same day do not count, and a date a few days earlier (a swipe, an edit, the story going back) does not either.
 * Two keys that cannot be put in order (another kind, or a date that cannot be read) count as another day when they differ.
 */
export function isDue(plot, day) {
    if (isReady(plot)) return false;
    const l = plot.last;
    if (!l) return true;
    if (l.day === day) return false;
    const was = dayOrder(l.day); const now = dayOrder(day);
    if (!was || !now || was.kind !== now.kind) return true;
    return now.n > was.n || was.n - now.n >= REWIND_DAYS;
}
/** When it wants care again, in words. */
export const laterText = () => 'tomorrow, on the next day of the story';
/** A plant in one line. */
export function plotText(plot, day) {
    if (isReady(plot)) return 'ready to harvest';
    const n = STREAK - plot.streak;
    return `${isDue(plot, day) ? 'wants care now' : 'cared for today, come back tomorrow'}; ${n} more good visit${n === 1 ? '' : 's'} in a row`;
}
/** How big it is, 0 to 1. A lost streak does not shrink it. */
export const growthOf = (plot) => 0.18 + (0.82 * plot.best) / STREAK;

/** The beds next to a bed (left, right, above, below) in the 3 by 2 layout. */
export function neighbourBeds(bed) {
    if (!(Number.isInteger(bed) && bed >= 0 && bed < MAX_PLOTS)) return [];
    const col = bed % GARDEN_COLS;
    return [col > 0 && bed - 1, col < GARDEN_COLS - 1 && bed + 1, bed - GARDEN_COLS, bed + GARDEN_COLS].filter(b => b !== false && b >= 0 && b < MAX_PLOTS);
}
/** Which neighbours help a plant (another kind) and which crowd it (the same plant). */
export function companionsOf(garden, plot) {
    const near = new Set(neighbourBeds(plot?.bed));
    const next = (garden?.plots || []).filter(p => p.id !== plot.id && near.has(p.bed));
    const same = (p) => p.produce.toLowerCase() === plot.produce.toLowerCase();
    return { crowded: next.filter(same).map(p => p.produce), helped: next.filter(p => !same(p) && p.kind !== plot.kind).map(p => p.produce) };
}
export function companionText({ helped = [], crowded = [] } = {}) {
    return [helped.length && `helped by the ${helped[0]} next to it`, crowded.length && 'crowded by the same plant next to it'].filter(Boolean).join(', but ');
}

/** Plants a seed. A full garden refuses. */
export function plantSeed(garden, seed, day, bed = -1) {
    const g = normalizeGarden(garden);
    if (g.plots.length >= MAX_PLOTS) return { garden: g, ok: false, reason: `The garden has room for ${MAX_PLOTS} plants.` };
    const name = text(seed?.name, 60);
    const produce = text(seed?.produce, 60);
    if (!name || !produce) return { garden: g, ok: false, reason: 'That is not a seed.' };
    const used = new Set(g.plots.map(p => p.bed));
    let at = Number.isInteger(bed) && bed >= 0 && bed < MAX_PLOTS && !used.has(bed) ? bed : -1;
    if (at < 0) { at = 0; while (used.has(at)) at++; }
    const plot = { id: `p${g.next}`, seed: name, produce, kind: text(seed.kind, 24) || 'food', needs: clamp(whole(seed.needs) || 1, 1, 3), yield: clamp(whole(seed.yield) || 1, 1, 5), planted: text(day, 90), bed: at, streak: 0, best: 0, breaks: 0, last: null };
    g.plots.push(plot);
    g.next += 1;
    return { garden: g, ok: true, plot };
}

export const QUALITY = Object.freeze([{ id: 'golden', more: 2, note: 'golden, lovingly grown' }, { id: 'fine', more: 1, note: 'carefully grown' }, { id: 'plain', more: 0, note: 'home grown' }]);
export const qualityOf = (plot) => QUALITY[Math.min(2, plot.breaks)];
/** Takes the harvest and clears the bed: more for a plant that kept its streak. */
export function harvestPlot(garden, plotId) {
    const g = normalizeGarden(garden);
    const at = g.plots.findIndex(p => p.id === plotId);
    if (at < 0) return { garden: g, ok: false, reason: 'No such plant.' };
    const plot = g.plots[at];
    if (!isReady(plot)) return { garden: g, ok: false, reason: 'It is not ready yet.' };
    const quality = qualityOf(plot);
    const qty = plot.yield + quality.more;
    g.plots.splice(at, 1);
    return { garden: g, ok: true, qty, quality: quality.id, item: { name: plot.produce, qty, kind: plot.kind, note: quality.note } };
}

/* ------------------------------------------------------------------ a care visit */

/** Everything that wants care now, with what is wrong with it. The clock starts with startVisit. */
export function newVisit(garden, { day = '', difficulty = 'normal', assist = false, helper = false, rng = Math.random } = {}) {
    const v = { difficulty, assist, helper: helper ? 6 : 0, help: 6, rng, pots: [], started: false, over: false, left: 0, time: 0 };
    for (const plot of garden.plots) if (isDue(plot, day)) addPot(v, garden, plot);
    if (v.pots.length > 1) v.pots[Math.floor(rng() * v.pots.length)].bee = { a: 0 };
    return v;
}
export function addPot(v, garden, plot) {
    const r = (a, b) => a + v.rng() * (b - a);
    const near = companionsOf(garden, plot);
    const m = by(v.difficulty, 0.7, 1, 1.35) * (0.7 + 0.15 * plot.needs) * (v.assist ? 0.75 : 1);
    const bugs = plot.best ? r(0, 1.5) * m * (near.helped.length ? 0.5 : 1) + (near.crowded.length ? 0.7 : 0) : 0;
    const list = (n, make) => Array.from({ length: Math.min(3, Math.round(n)) }, (_, k) => make(k));
    v.pots.push({
        id: plot.id, bed: plot.bed, name: plot.produce, wet: r(0.05, 0.32), done: false, puddle: false, bee: null,
        weeds: list(r(0.2, 1.8) * m, k => ({ x: r(0.35, 0.8) * (k % 2 ? 1 : -1), s: r(0.8, 1.2), taps: 0 })),
        bugs: list(bugs, () => ({ a: r(0, 6), r: r(0.2, 0.5) })),
        dead: list(plot.best ? r(0.1, 1.6) * m : 0, k => ({ s: k % 2 ? -1 : 1, h: r(0.3, 0.75) })),
    });
}
export function startVisit(v) {
    v.started = true;
    v.time = v.left = Math.round((8 + 4.5 * v.pots.length) * by(v.difficulty, 1.3, 1, 0.78) * (v.assist ? 1.5 : 1));
}
export const potOf = (v, id) => v.pots.find(p => p.id === id) || null;
export const jobsOf = (p) => p.weeds.length + p.bugs.length + p.dead.length;
export const isTidy = (p) => p.wet >= DAMP && p.wet <= PUDDLE && !jobsOf(p);
/** Clears one thing: 'weeds', 'bugs' or 'dead'. */
export function clearJob(v, p, kind, k = 0) {
    if (!v.started || v.over || !p[kind]?.[k]) return false;
    p[kind].splice(k, 1);
    return true;
}
export function shooBee(p) { const had = Boolean(p.bee); p.bee = null; return had; }
/** Waters a plant for dt seconds. */
export function waterPot(v, p, dt) { if (v.started && !v.over) p.wet = Math.min(1.25, p.wet + dt * 0.42); }

/** Moves the clock on. Events: happy, puddle, help (the partner cleared one thing), all, over. */
export function stepVisit(v, dt) {
    const events = [];
    if (!v.started || v.over) return events;
    v.left = Math.max(0, v.left - dt);
    for (const p of v.pots) {
        for (const b of p.bugs) b.a += dt * 0.9;
        if (p.bee) p.bee.a += dt * 1.6;
        // A puddle drains slowly, so too much water costs time and not the plant.
        if (p.wet > PUDDLE) { p.wet = Math.max(PUDDLE - 0.02, p.wet - dt * 0.035); if (!p.puddle) { p.puddle = true; events.push({ type: 'puddle', pot: p }); } } else p.puddle = false;
        const tidy = isTidy(p);
        if (tidy && !p.done) events.push({ type: 'happy', pot: p });
        p.done = tidy;
    }
    if (v.helper && (v.help -= dt) <= 0) {
        v.help = v.helper;
        const p = [...v.pots].sort((a, b) => jobsOf(b) - jobsOf(a))[0];
        const kind = ['weeds', 'dead', 'bugs'].find(k => p?.[k].length);
        if (kind) { p[kind].pop(); events.push({ type: 'help', pot: p, kind }); }
    }
    if (v.pots.every(p => p.done)) { v.over = true; events.push({ type: 'all' }); } else if (v.left <= 0) { v.over = true; events.push({ type: 'over' }); }
    return events;
}
export function endVisit(v) { v.over = true; }

/** Ends a visit in the garden: happy plants go one up, the others start their streak again. */
export function settleVisit(garden, v, { day = '', nowMs = 0 } = {}) {
    const g = normalizeGarden(garden);
    const happy = []; const unhappy = []; const lost = [];
    for (const pot of v.pots) {
        const plot = g.plots.find(p => p.id === pot.id);
        if (!plot) continue;
        plot.last = { day: text(day, 90), at: nowMs };
        if (isTidy(pot)) { plot.streak = Math.min(STREAK, plot.streak + 1); plot.best = Math.max(plot.best, plot.streak); happy.push(plot); } else { if (plot.streak) lost.push(plot); plot.streak = 0; plot.breaks += 1; unhappy.push(plot); }
    }
    return { garden: g, happy, unhappy, lost, ready: happy.filter(isReady) };
}

/* ------------------------------------------------------------------ what it is worth */

const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.2 };
/** acts: a number from 0 to 1 for each plant cared for, planted or harvested. */
export function gardenRewards(acts) {
    const avg = acts.length ? acts.reduce((a, b) => a + b, 0) / acts.length : 0;
    const grade = avg >= 0.9 ? 'perfect' : avg >= 0.65 ? 'good' : avg >= 0.35 ? 'fair' : 'poor';
    return { grade, levelXp: Math.round(6 * WORTH[grade]) };
}
/** The garden in words, for the partner's talk. */
export function describeGarden(garden, v, day, nowMs) {
    if (v?.started && !v.over) return `caring for the plants: ${v.pots.filter(p => p.done).length} of ${v.pots.length} are happy, ${v.pots.reduce((n, p) => n + jobsOf(p), 0)} weeds, beetles and brown leaves left`;
    if (!garden.plots.length) return 'an empty garden, nothing planted yet';
    return garden.plots.map(p => `${p.produce}: ${isReady(p) ? 'ready to harvest' : isDue(p, day) ? 'wants care' : 'cared for today'}`).join(', ');
}

/** How a plant is drawn: its shape and its colour, from its name. */
const LOOKS = [
    [/mush|cap\b|fung/i, 'mushroom', '#5fc8ff'], [/cherry blossom|bonsai|sapling|\btree/i, 'tree', '#6a9a48'], [/sunflower/i, 'flower', '#f2b632'], [/chrysanthemum/i, 'flower', '#f0b13e'], [/lavender|violet|iris/i, 'flower', '#9a7ad8'], [/camellia|rose|carnation|poppy|lily/i, 'flower', '#d8435a'], [/snowdrop|daisy|verona|blossom|flower|bloom|tulip/i, 'flower', '#f0e4ff'],
    [/tomato|cherr|apple|strawberr|chil|pepper/i, 'berry', '#e04636'], [/pumpkin|persimmon|orange|peach|apricot|currant/i, 'berry', '#ef8530'], [/eggplant|grape|plum|berr/i, 'berry', '#7a55c0'], [/edamame|bean|pea\b|peas|cucumber|lime/i, 'berry', '#8fc24a'],
    [/herb|shiso|mint|basil|tea|clover|spinach|onion|leek|grass|weed/i, 'leafy', '#5fa050'], [/cabbage|lettuce|kale/i, 'cabbage', '#9cc977'], [/daikon|radish|turnip|carrot|potato|root|tato/i, 'cabbage', '#7fae58'],
];
export function lookOf(plot) {
    const hit = LOOKS.find(([re]) => re.test(plot.produce));
    if (hit) return { kind: hit[1], col: hit[2] };
    let h = 0; for (const ch of plot.produce) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return /food/i.test(plot.kind) ? { kind: h % 2 ? 'cabbage' : 'berry', col: ['#e04636', '#8fc24a', '#7a55c0', '#ef8530'][h % 4] } : { kind: 'flower', col: ['#d8435a', '#f2b632', '#9a7ad8', '#ff8ad0'][h % 4] };
}
