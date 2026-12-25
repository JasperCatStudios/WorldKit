/**
 * How sharp a game's picture is drawn (fork). A phone's screen has far more dots than its graphics chip can fill sixty
 * times a second, so a game starts as sharp as is worth seeing and gives a little up only when this device proves slow:
 * first the soft glows, then the dots. Where that does not help (a slow page, a screen that is slow by itself) it is
 * taken back, so nobody gets a blurred picture for nothing.
 *
 * A game asks `sharp()` once a frame while it sizes its canvas, and `soft(n)` for the blur of a glow.
 */

/** From best to plainest: the most dots per point, and whether glows are drawn. */
export const LEVELS = Object.freeze([{ dots: 2, glow: true }, { dots: 2, glow: false }, { dots: 1.6, glow: false }, { dots: 1.3, glow: false }, { dots: 1, glow: false }]);
const SLOW_MS = 21;      // under 48 frames a second
const FRAMES = 40;       // measured before anything is decided
const WARM = 12;         // not counted after a change: a new canvas costs a few frames
const HELPED = 0.93;     // a step has to make a frame at least this much shorter
const PAUSE_MS = 250;    // a longer gap is a pause, not a slow frame

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The measuring by itself, so it can be tested: tell it the time of every frame, read `level()`. */
export function createPace() {
    let level = 0; let last = 0; let skip = WARM; let gaps = [];
    let before = 0;      // the frame time before the running trial of steps, 0 when none runs
    let kept = 0;        // the level the trial began at
    let settled = false;
    const go = (to) => { level = to; gaps = []; skip = WARM; };
    return {
        level: () => level,
        frame(now) {
            const gap = now - last;
            if (gap > 0 && gap < 2) return;                          // asked twice in one frame
            last = now;
            if (settled || !(gap > 0)) return;
            if (gap > PAUSE_MS) { gaps = []; skip = WARM; return; }
            if (skip > 0) { skip--; return; }
            gaps.push(gap);
            if (gaps.length < FRAMES) return;
            const ms = median(gaps); gaps = [];
            // A step that helped is kept, and is what the next is measured against.
            if (before && ms < before * HELPED) { kept = level; before = 0; }
            if (ms <= SLOW_MS) { before = 0; kept = level; return; }
            if (level < LEVELS.length - 1) { before ||= ms; go(level + 1); return; }
            if (before) go(kept);
            settled = true;
        },
    };
}

// One for the page: a phone that is slow in one game is slow in the next.
const pace = createPace();

/** Dots per point for a game's canvas on this screen. Call it once a frame. */
export function sharp(most = 2) {
    pace.frame(performance.now());
    return Math.min(most, LEVELS[pace.level()].dots, globalThis.devicePixelRatio || 1);
}
/** The blur of a glow: as asked, or none on a device that cannot keep up with it. */
export const soft = (blur) => (LEVELS[pace.level()].glow ? blur : 0);
