/**
 * Tea Time extras (fork): pouring the cup by tilting the pot, and whisking matcha. The rules without the screen.
 *
 * Pouring: the further the pot is tilted (0 to 1), the faster the tea flows, with a small lag as it starts and stops. Fill the cup
 * to the line: a little under or over is fine, far under is a mean cup, and past the brim spills. The pour ends when the player says
 * so, or a moment after they stop pouring.
 *
 * Whisking (matcha only): strokes back and forth build froth while their pace is in the band (about 3 to 7 strokes a second); too
 * slow does little, too fast splashes some froth away. It lasts a few seconds.
 *
 * Time is fed in by the screen. Pure: no DOM, no SillyTavern imports.
 */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const POUR_DEFAULTS = Object.freeze({ target: 0.8, tol: 0.07, maxFlow: 0.32, lagMs: 300, idleEndMs: 1500, limitMs: 14000 });

/** A new pour. `ease` above 1 widens the band (a touch screen, or "Easier timing"). */
export function newPour({ ease = 1 } = {}) {
    return { ...POUR_DEFAULTS, tol: POUR_DEFAULTS.tol * clamp(ease, 0.6, 1.6), level: 0, flow: 0, tilt: 0, t: 0, idle: 0, poured: false, spilled: 0, over: false };
}

/** Moves the pour on: `tilt` is how far the pot is tipped now (0 to 1). Returns events: 'start', 'line', 'spill', 'done'. */
export function stepPour(p, dtMs, tilt = 0) {
    const events = [];
    if (p.over) return events;
    const dt = clamp(Number(dtMs) || 0, 0, 200);
    p.t += dt;
    p.tilt = clamp(Number(tilt) || 0, 0, 1);
    // The flow follows the tilt with a lag, so a quick tip does not empty the pot at once.
    const want = p.maxFlow * p.tilt ** 1.5;
    p.flow += (want - p.flow) * clamp(dt / p.lagMs, 0, 1);
    if (p.flow < 0.002) p.flow = 0;
    const before = p.level;
    p.level += p.flow * dt / 1000;
    if (p.flow > 0.01) { if (!p.poured) events.push({ type: 'start' }); p.poured = true; p.idle = 0; } else if (p.poured) p.idle += dt;
    if (before < p.target - p.tol && p.level >= p.target - p.tol) events.push({ type: 'line' });
    if (p.level > 1) { p.spilled += p.level - 1; p.level = 1; if (before < 1) events.push({ type: 'spill' }); }
    if ((p.poured && p.idle >= p.idleEndMs) || p.t >= p.limitMs) { p.over = true; events.push({ type: 'done' }); }
    return events;
}

/** The player says the cup is poured. */
export function endPour(p) { p.over = true; }

/** How well the cup was poured, 0 to 1: full marks within half the band of the line, less further off, little for a spill. */
export function pourScore(p) {
    const off = Math.abs(p.level - p.target);
    let s = off <= p.tol / 2 ? 1 : off <= p.tol ? 0.8 : off <= p.tol * 2.5 ? 0.5 : 0.2;
    if (p.spilled > 0) s = Math.min(s, 0.3);
    return s;
}

/** A word for the pour. */
export const pourWord = (p) => (p.spilled > 0 ? 'spilled over' : p.level < p.target - p.tol * 2.5 ? 'a little mean' : p.level < p.target - p.tol ? 'a touch short' : 'poured just right');

/* ------------------------------------------------------------------ matcha */

export const WHISK_DEFAULTS = Object.freeze({ band: [3, 7], durationMs: 6000, perStroke: 0.045 });

/** Matcha is whisked; other teas are not. */
export const needsWhisk = (teaName) => /matcha/i.test(String(teaName || ''));

export function newWhisk({ ease = 1 } = {}) {
    const [lo, hi] = WHISK_DEFAULTS.band;
    const widen = clamp(ease, 0.6, 1.6);
    return { band: [lo / widen, hi * widen], durationMs: WHISK_DEFAULTS.durationMs * widen, froth: 0, t: 0, strokes: [], splashes: 0, lastDir: 0, over: false };
}

/** One stroke, one way (-1 or 1). A stroke the same way as the last one is not a new stroke. Returns 'froth', 'splash', 'slow' or ''. */
export function whiskStroke(w, dir) {
    if (w.over) return '';
    const d = Math.sign(Number(dir) || 0);
    if (!d || d === w.lastDir) return '';
    w.lastDir = d;
    w.strokes.push(w.t);
    w.strokes = w.strokes.filter(x => w.t - x <= 1000);
    const rate = w.strokes.length;          // strokes in the last second
    if (rate > w.band[1]) { w.splashes += 1; w.froth = clamp(w.froth - 0.03, 0, 1); return 'splash'; }
    if (rate < w.band[0]) { w.froth = clamp(w.froth + WHISK_DEFAULTS.perStroke * 0.3, 0, 1); return 'slow'; }
    w.froth = clamp(w.froth + WHISK_DEFAULTS.perStroke, 0, 1);
    return 'froth';
}

/** Moves the whisking on; the froth settles a little when the whisk stops. */
export function stepWhisk(w, dtMs) {
    if (w.over) return [];
    const dt = clamp(Number(dtMs) || 0, 0, 200);
    w.t += dt;
    if (!w.strokes.length || w.t - w.strokes[w.strokes.length - 1] > 400) w.froth = clamp(w.froth - 0.02 * dt / 1000, 0, 1);
    if (w.t >= w.durationMs) { w.over = true; return [{ type: 'done' }]; }
    return [];
}

/** The strokes in the last second, for the screen's pace meter. */
export const whiskRate = (w) => w.strokes.filter(x => w.t - x <= 1000).length;

export const whiskWord = (w) => (w.froth >= 0.75 ? 'beautifully frothy' : w.froth >= 0.45 ? 'nicely frothed' : 'thin and flat');
