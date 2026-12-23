/**
 * Hands-on garden beds (fork): what tending a plot is, without the screen. Tending used to be one timing tap; now each plot is a bed
 * of soil cells to look after for a few seconds:
 *
 *   water   dry cells (brown) need the watering can held over them until they are damp, but not flooded;
 *   weeds   come up here and there and are pulled with a tap;
 *   pests   crawl about and nibble until they are shooed with a tap;
 *   prune   brown leaves are snipped with a tap (cutting a green leaf hurts the plant);
 *   sun     fallen leaves shade the bed and are swept off with a sweep (or a tap).
 *
 * Each plot has a need of its own each day (water, sun or pruning), which shapes its bed, and its neighbours matter: a vegetable next
 * to a flower or herb is helped (fewer pests, more care), and two beds of the same plant side by side are crowded (more pests).
 *
 * The screen feeds in time and the player's input (stepBed) and draws what bedView says; bedResult turns the session into the
 * 'perfect', 'good' or 'miss' a tending counts as, plus whether the need was met. Chance is injected as `rng`.
 * Pure: no DOM, no SillyTavern imports.
 */

export const BED_COLS = 5;
export const BED_ROWS = 3;
export const BED_CELLS = BED_COLS * BED_ROWS;
export const NEEDS = Object.freeze(['water', 'sun', 'prune']);
export const NEED_TEXT = Object.freeze({ water: 'thirsty: water the dry soil', sun: 'shaded: sweep the fallen leaves off', prune: 'overgrown: snip the brown leaves' });
export const NEED_ICON = Object.freeze({ water: 'fa-droplet', sun: 'fa-sun', prune: 'fa-scissors' });
/** Damp enough, and not flooded. */
export const BAND = Object.freeze([0.45, 0.85]);
export const FLOOD = 1;
export const GARDEN_COLS = 3;
export const BED_SLOTS = 6;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const DIFFS = ['easy', 'normal', 'hard'];
const diffOf = (d) => (DIFFS.includes(d) ? d : 'normal');

const hashOf = (text) => { let h = 2166136261; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };

/** A plot's need on a day: the same all day, a different one most days. */
export function plotNeed(plot, day) {
    return NEEDS[hashOf(`${plot?.id || ''}|${plot?.seed || ''}|${day || ''}`) % NEEDS.length];
}

/** The beds next to a bed (left, right, above, below) in the garden's 3 by 2 layout. */
export function neighbourBeds(bed) {
    const b = Math.floor(Number(bed));
    if (!(b >= 0 && b < BED_SLOTS)) return [];
    const col = b % GARDEN_COLS;
    const out = [];
    if (col > 0) out.push(b - 1);
    if (col < GARDEN_COLS - 1 && b + 1 < BED_SLOTS) out.push(b + 1);
    if (b - GARDEN_COLS >= 0) out.push(b - GARDEN_COLS);
    if (b + GARDEN_COLS < BED_SLOTS) out.push(b + GARDEN_COLS);
    return out;
}

/**
 * How a plot's neighbours affect it: `helped` lists the neighbours that help (a different kind of plant: flowers and herbs keep pests
 * off vegetables, and the other way round they are pollinated), `crowded` the neighbours of the same plant.
 */
export function companionsOf(garden, plot) {
    const plots = Array.isArray(garden?.plots) ? garden.plots : [];
    const around = new Set(neighbourBeds(plot?.bed));
    const helped = [];
    const crowded = [];
    for (const p of plots) {
        if (p === plot || p.id === plot?.id || !around.has(p.bed)) continue;
        if (String(p.produce).toLowerCase() === String(plot.produce).toLowerCase()) crowded.push(p.produce);
        else if ((p.kind === 'plant') !== (plot.kind === 'plant')) helped.push(p.produce);
    }
    return { helped, crowded };
}

/** What the plot card says about its neighbours, or ''. */
export function companionText({ helped = [], crowded = [] } = {}) {
    const bits = [];
    if (helped.length) bits.push(`helped by the ${helped.join(' and the ')} next door`);
    if (crowded.length) bits.push('crowded: pests like rows of the same plant');
    return bits.join('; ');
}

/**
 * A new bed for a tending session.
 * @param {{ need?: string, difficulty?: string, assist?: boolean, helped?: boolean, crowded?: boolean }} opts
 */
export function newBed({ need = 'water', difficulty = 'normal', assist = false, helped = false, crowded = false } = {}, rng = Math.random) {
    const d = diffOf(difficulty);
    const cells = Array.from({ length: BED_CELLS }, () => ({ moisture: 0.55 + rng() * 0.15, weed: false, leaf: '', debris: false }));
    const pick = (n, ok = () => true) => {
        const free = cells.map((c, i) => i).filter(i => ok(cells[i]));
        const out = [];
        while (out.length < n && free.length) out.push(free.splice(Math.floor(rng() * free.length), 1)[0]);
        return out;
    };
    const want = { easy: 0, normal: 1, hard: 2 }[d];
    if (need === 'water') for (const i of pick({ easy: 6, normal: 8, hard: 10 }[d])) cells[i].moisture = 0.05 + rng() * 0.25;
    if (need === 'sun') for (const i of pick({ easy: 4, normal: 6, hard: 7 }[d])) cells[i].debris = true;
    if (need === 'prune') {
        for (const i of pick({ easy: 3, normal: 4, hard: 5 }[d])) cells[i].leaf = 'brown';
        for (const i of pick({ easy: 2, normal: 3, hard: 4 }[d], c => !c.leaf)) cells[i].leaf = 'green';
    }
    for (const i of pick(1 + want, c => !c.leaf && !c.debris)) cells[i].weed = true;
    const pestRate = (helped ? 0.5 : 1) * (crowded ? 2 : 1) * ({ easy: 0.04, normal: 0.07, hard: 0.11 }[d]);
    return {
        need: NEEDS.includes(need) ? need : 'water', difficulty: d, cells, pests: [], t: 0,
        duration: ({ easy: 16000, normal: 14000, hard: 12000 }[d]) * (assist ? 1.3 : 1),
        rate: 0.95 * (assist ? 1.25 : 1),       // moisture a second under the can
        pestRate, nextPest: 2500 + rng() * 2000, pestId: 0,
        counts: {
            weeds: cells.filter(c => c.weed).length, weedsPulled: 0, pests: 0, pestsShooed: 0, bites: 0,
            brown: cells.filter(c => c.leaf === 'brown').length, snipped: 0, greenCut: 0,
            debris: cells.filter(c => c.debris).length, swept: 0, flooded: 0,
        },
        over: false, finishedEarly: false, helped: Boolean(helped), crowded: Boolean(crowded),
    };
}

/**
 * Moves the bed on. `input`: { tool: 'can' | 'hand', cell: number (the cell under the pointer or cursor, -1 for none), held: boolean,
 * touched: number[] (cells the hand went over or tapped since the last frame) }. Returns the events.
 */
export function stepBed(s, dtMs, input = {}, rng = Math.random) {
    const events = [];
    if (s.over) return events;
    const dt = clamp(Number(dtMs) || 0, 0, 200);
    s.t += dt;
    const sec = dt / 1000;
    // The soil dries slowly in the sun.
    for (const c of s.cells) c.moisture = clamp(c.moisture - 0.012 * sec, 0, 1.2);
    if (input.tool === 'can' && input.held && input.cell >= 0 && input.cell < BED_CELLS) {
        const c = s.cells[input.cell];
        const before = c.moisture;
        c.moisture = clamp(c.moisture + s.rate * sec, 0, 1.2);
        // A little splashes onto the cells around it.
        for (const n of cellNeighbours(input.cell)) s.cells[n].moisture = clamp(s.cells[n].moisture + s.rate * 0.12 * sec, 0, 1.2);
        if (before < BAND[0] && c.moisture >= BAND[0]) events.push({ type: 'damp', cell: input.cell });
        if (before < FLOOD && c.moisture >= FLOOD) { s.counts.flooded += 1; events.push({ type: 'flood', cell: input.cell }); }
    }
    if (input.tool === 'hand') for (const cell of input.touched || []) events.push(...touchCell(s, cell));
    // Pests come and crawl from cell to cell; one that sits still nibbles.
    s.nextPest -= dt;
    if (s.nextPest <= 0) {
        s.nextPest = 1000 / Math.max(0.01, s.pestRate) * (0.6 + rng() * 0.8);
        if (s.pests.length < 3) {
            const cell = Math.floor(rng() * BED_CELLS);
            s.pests.push({ id: ++s.pestId, cell, still: 0 });
            s.counts.pests += 1;
            events.push({ type: 'pest', cell });
        }
    }
    for (const p of s.pests) {
        p.still += dt;
        if (p.still > 1600) {
            p.still = 0;
            s.counts.bites += 1;
            events.push({ type: 'bite', cell: p.cell });
            const ns = cellNeighbours(p.cell);
            p.cell = ns[Math.floor(rng() * ns.length)];
        }
    }
    if (s.t >= s.duration) { s.over = true; events.push({ type: 'done' }); }
    else if (allDone(s)) { s.over = true; s.finishedEarly = true; events.push({ type: 'done', early: true }); }
    return events;
}

/** A tap or a sweep of the hand on a cell: a pest first, then a weed, then a leaf, then fallen leaves. */
export function touchCell(s, cell) {
    if (s.over || !(cell >= 0 && cell < BED_CELLS)) return [];
    const pest = s.pests.find(p => p.cell === cell);
    if (pest) { s.pests = s.pests.filter(p => p !== pest); s.counts.pestsShooed += 1; return [{ type: 'shoo', cell }]; }
    const c = s.cells[cell];
    if (c.weed) { c.weed = false; s.counts.weedsPulled += 1; return [{ type: 'pull', cell }]; }
    if (c.leaf === 'brown') { c.leaf = ''; s.counts.snipped += 1; return [{ type: 'snip', cell }]; }
    if (c.leaf === 'green') { c.leaf = ''; s.counts.greenCut += 1; return [{ type: 'cut-green', cell }]; }
    if (c.debris) { c.debris = false; s.counts.swept += 1; return [{ type: 'sweep', cell }]; }
    return [];
}

/** Ends the session now (the player pressed Done). */
export function finishBed(s) { if (!s.over) { s.over = true; s.finishedEarly = allDone(s); } }

function cellNeighbours(i) {
    const col = i % BED_COLS;
    const out = [];
    if (col > 0) out.push(i - 1);
    if (col < BED_COLS - 1) out.push(i + 1);
    if (i - BED_COLS >= 0) out.push(i - BED_COLS);
    if (i + BED_COLS < BED_CELLS) out.push(i + BED_COLS);
    return out;
}

const inBand = (c) => c.moisture >= BAND[0] && c.moisture < FLOOD;
const dampShare = (s) => s.cells.filter(inBand).length / BED_CELLS;

/** Nothing left to do: damp all over, no weeds, pests, brown leaves or fallen leaves. */
export function allDone(s) {
    return dampShare(s) >= 0.86 && !s.cells.some(c => c.weed || c.leaf === 'brown' || c.debris) && !s.pests.length;
}

/**
 * How the session went: { score 0..1, quality 'perfect' | 'good' | 'miss', needMet, parts }. The day's need weighs most.
 */
export function bedResult(s) {
    const k = s.counts;
    const ratio = (done, of) => (of > 0 ? clamp(done / of, 0, 1) : 1);
    const water = clamp(dampShare(s) - 0.04 * k.flooded, 0, 1);
    const weeds = ratio(k.weedsPulled, k.weeds);
    const pests = clamp(1 - 0.12 * k.bites - 0.15 * s.pests.length, 0, 1);
    const prune = clamp(ratio(k.snipped, k.brown) - 0.25 * k.greenCut, 0, 1);
    const sun = ratio(k.swept, k.debris);
    const parts = { water, weeds, pests, prune, sun };
    const needScore = parts[s.need];
    const others = ['water', 'weeds', 'pests'].filter(p => p !== s.need).map(p => parts[p]);
    const score = Math.round((needScore * 0.6 + (others.reduce((n, v) => n + v, 0) / others.length) * 0.4 + (s.finishedEarly ? 0.05 : 0)) * 100) / 100;
    const quality = score >= 0.85 ? 'perfect' : score >= 0.55 ? 'good' : 'miss';
    return { score: clamp(score, 0, 1), quality, needMet: needScore >= 0.8, parts };
}

/** What the screen draws: each cell's state, the pests and the time left. */
export function bedView(s) {
    const pestAt = new Set(s.pests.map(p => p.cell));
    return {
        cells: s.cells.map((c, i) => ({
            moisture: c.moisture, soil: c.moisture >= FLOOD ? 'flooded' : c.moisture >= BAND[0] ? 'damp' : c.moisture >= 0.3 ? 'dry' : 'parched',
            weed: c.weed, leaf: c.leaf, debris: c.debris, pest: pestAt.has(i),
        })),
        left: clamp(1 - s.t / s.duration, 0, 1),
        todo: {
            dry: s.cells.filter(c => c.moisture < BAND[0]).length, weeds: s.cells.filter(c => c.weed).length, pests: s.pests.length,
            brown: s.cells.filter(c => c.leaf === 'brown').length, debris: s.cells.filter(c => c.debris).length,
        },
    };
}

/** The session in plain words, for the partner's talk. */
export function describeBed(s, produce = 'the plants') {
    const r = bedResult(s);
    const need = { water: 'watering', sun: 'clearing the shade from', prune: 'pruning' }[s.need];
    return `${need} ${produce}: ${r.needMet ? 'done well' : 'not quite done'}, ${s.counts.weedsPulled} weed${s.counts.weedsPulled === 1 ? '' : 's'} pulled, ${s.counts.pestsShooed} pest${s.counts.pestsShooed === 1 ? '' : 's'} shooed`;
}

/** The cell under a point of the bed (x and y from 0 to 1 across and down), or -1. */
export function cellAt(x, y) {
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return -1;
    return Math.min(BED_ROWS - 1, Math.floor(y * BED_ROWS)) * BED_COLS + Math.min(BED_COLS - 1, Math.floor(x * BED_COLS));
}
