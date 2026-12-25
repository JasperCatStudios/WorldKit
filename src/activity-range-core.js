/**
 * The shooting range of Moving Targets (fork): the rules of the 'track' drill move, without the screen.
 *
 * Targets come at three distances (the far ones are small and worth more) and move in four ways: along a rail, popping up from
 * behind a fence, swinging on a rope, or tossed through the air. Some are gold and worth three times as much. Now and then a friend
 * crosses the range: hitting one costs points and the combo. Five hits fill Focus, which slows the range for a few seconds. The last
 * targets of a run pop up together.
 *
 * Every target is one round of the drill (hit it, or it gets away), so the grades, rewards, spar and exams of the other moves hold.
 * Places are shares of the range, 0 to 1 across and down. Sizes are shares of its width; `aspect` is its height for its width and
 * `unit` the size of a middle target, and the screen sets both when it knows how large it is drawn (see sizeRange).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const LANES = Object.freeze({
    far: Object.freeze({ y: 0.47, scale: 0.62, worth: 1.5 }),
    mid: Object.freeze({ y: 0.58, scale: 0.85, worth: 1 }),
    near: Object.freeze({ y: 0.73, scale: 1.12, worth: 0.7 }),
});
export const FOCUS_FULL = 5;
export const FOCUS_MS = 3500;
export const FOCUS_SPEED = 0.32;
export const FRIEND_COST = 50;
export const GOLD_WORTH = 3;
/** The share of a target's radius that is the bullseye. */
export const BULLSEYE = 0.42;

const by = (d, easy, normal, hard) => (d === 'easy' ? easy : d === 'hard' ? hard : normal);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** A new range for a drill run `s`. The rush at the end is as long as the spar, or four targets without one. */
export function newRange(s) {
    const rush = s.rounds < 6 ? 0 : s.spar ? s.rounds - s.spar.from : 4;
    return { targets: [], made: 0, ids: 0, nextIn: 650, focus: 0, slow: 0, rushAt: s.rounds - rush, rush, rushed: false, aspect: 0.625, unit: 0.051 };
}

/** Tells the range how it is drawn: its height for its width, and the radius of a middle target as a share of the width. */
export function sizeRange(s, { aspect, unit }) {
    if (!s.range) return;
    if (aspect > 0.2 && aspect < 3) s.range.aspect = aspect;
    if (unit > 0.01 && unit < 0.3) s.range.unit = unit;
}

function spawn(s, kind, pace, set = {}) {
    const g = s.range;
    const rng = s.rng;
    const one = (list) => list[Math.floor(rng() * list.length)];
    const lane = set.lane || one(['far', 'mid', 'mid', 'near']);
    const how = set.how || one({ near: ['pop', 'rail'], far: ['rail', 'swing'], mid: ['rail', 'pop', 'swing', 'toss'] }[lane]);
    const dir = rng() < 0.5 ? 1 : -1;
    const slower = by(s.difficulty, 1.35, 1, 0.82) * (s.assist ? 1.25 : 1) / pace;
    const life = { rail: 9000, pop: 2300, toss: 2300, swing: 4200 }[how] * slower;
    const t = {
        id: g.ids++, kind, lane, how, dir, at: 0, life, phase: rng() * Math.PI * 2,
        x: how === 'pop' ? 0.16 + rng() * 0.68 : how === 'swing' ? 0.25 + rng() * 0.5 : dir > 0 ? -0.08 : 1.08,
        speed: (0.17 + g.made * 0.004) * (0.8 + rng() * 0.4) * (0.6 + 0.8 * clamp(s.drill.wobble ?? 0.6, 0, 1)) * (s.drill.speed || 1) / slower,
        size: LANES[lane].scale * (s.drill.ring || 1) * (s.twist === 'small' ? 0.75 : 1) * by(s.difficulty, 1.15, 1, 0.88) * (s.assist ? 1.15 : 1),
        gold: kind === 'mark' && rng() < 0.14, hidden: 0, px: 0, py: 0, turn: 0, ...set,
    };
    if (t.gold) t.size *= 0.82;
    place(t, g.aspect);
    g.targets.push(t);
    return t;
}

/** Where a target is now. */
function place(t, aspect) {
    const y = LANES[t.lane].y;
    const sec = t.at / 1000;
    if (t.how === 'rail') { t.px = t.x; t.py = y - 0.045 + Math.sin(sec * 5 + t.phase) * 0.006; }
    else if (t.how === 'pop') {
        const up = clamp(Math.min(1, t.at / 220, (t.life - t.at) / 220), 0, 1);
        t.px = t.x; t.py = y + 0.11 - 0.16 * up; t.hidden = 1 - up;
    } else if (t.how === 'swing') {
        t.turn = Math.sin(sec * 1.9 + t.phase) * 0.75;
        const rope = y + 0.02;
        t.px = t.x + Math.sin(t.turn) * rope * aspect * 0.8;
        t.py = Math.cos(t.turn) * rope - 0.05;
    } else {
        const k = t.at / t.life;
        t.px = t.dir > 0 ? -0.05 + 1.1 * k : 1.05 - 1.1 * k;
        t.py = 0.72 - Math.sin(k * Math.PI) * 0.5;
        t.turn = sec * 3 * t.dir;
    }
}

const radius = (s, t) => s.range.unit * t.size;
/** 'live' while there is something to hit. */
const showPhase = (s) => { s.phase = s.range.targets.some(t => t.kind === 'mark' && seen(t)) ? 'live' : 'gap'; };
const seen = (t) => t.hidden <= 0.6 && t.px > 0 && t.px < 1;

/**
 * Moves the range on by `dt` ms. `judge(quality, extra)` records a round and returns its event; `pace` is the run's pace now.
 */
export function stepRange(s, dt, events, judge, pace) {
    const g = s.range;
    const slowed = g.slow > 0 ? FOCUS_SPEED : 1;
    g.slow = Math.max(0, g.slow - dt);
    const d = dt * slowed;
    g.nextIn -= d;
    const live = g.targets.filter(t => t.kind === 'mark').length;
    if (g.made < s.rounds && g.nextIn <= 0) {
        if (g.rush && g.made >= g.rushAt) {
            if (!live) {
                const n = s.rounds - g.made;
                for (let i = 0; i < n; i++) spawn(s, 'mark', 1, { how: 'pop', lane: i % 2 ? 'mid' : 'near', x: n < 2 ? 0.5 : 0.18 + (i * 0.64) / (n - 1), life: (3400 + i * 350) * by(s.difficulty, 1.35, 1, 0.82) * (s.assist ? 1.25 : 1) });
                g.made = s.rounds;
                g.rushed = true;
                events.push({ type: 'rush', count: n });
            }
        } else if (live < 2) {
            spawn(s, 'mark', pace);
            g.made += 1;
            if (g.made > 2 && s.rng() < (s.twist === 'feint' ? 0.85 : 0.4)) spawn(s, 'friend', pace);
            g.nextIn = 750 + s.rng() * 500;
            events.push({ type: 'appear', index: g.made - 1 });
        }
    }
    for (const t of g.targets) {
        t.at += d;
        if (t.how === 'rail') t.x += t.dir * t.speed * (1 + 0.6 * Math.sin((t.at / 1000) * 2.4 + t.phase)) * (d / 1000);
        place(t, g.aspect);
        if (t.at > t.life || (t.how === 'rail' && (t.x < -0.1 || t.x > 1.1))) {
            t.gone = true;
            if (t.kind === 'mark' && !s.over) events.push(judge('miss', { late: true, target: { ...t } }));
        }
    }
    g.targets = g.targets.filter(t => !t.gone);
    showPhase(s);
}

/** A shot at a place, or Focus. Returns the events. */
export function actRange(s, a, judge) {
    const g = s.range;
    if (a.type === 'focus') {
        if (g.focus < FOCUS_FULL) return [];
        g.focus = 0;
        g.slow = FOCUS_MS;
        return [{ type: 'focus' }];
    }
    if (a.type !== 'shot') return [];
    const reach = Number(a.reach) > 0 ? Number(a.reach) : 1;
    let hit = null;
    let near = 1;
    for (const t of g.targets) {
        if (!seen(t)) continue;
        const off = Math.hypot(Number(a.x) - t.px, (Number(a.y) - t.py) * g.aspect) / (radius(s, t) * reach);
        if (off <= near) { near = off; hit = t; }
    }
    if (!hit) { s.combo = 0; return [{ type: 'stray' }]; }
    g.targets = g.targets.filter(t => t !== hit);
    showPhase(s);
    if (hit.kind === 'friend') {
        s.combo = 0;
        g.focus = 0;
        const cost = Math.min(s.points, FRIEND_COST);
        s.points -= cost;
        return [{ type: 'friend', cost, target: { ...hit } }];
    }
    g.focus = Math.min(FOCUS_FULL, g.focus + 1);
    return [judge(near <= BULLSEYE ? 'perfect' : 'good', { worth: LANES[hit.lane].worth * (hit.gold ? GOLD_WORTH : 1), target: { ...hit } })];
}

/** What the screen draws: the targets, the best one to aim at (`mark`), Focus and how long it still slows things. */
export function rangeView(s) {
    const g = s.range;
    const targets = g.targets.map(t => ({ id: t.id, kind: t.kind, how: t.how, lane: t.lane, x: t.px, y: t.py, r: radius(s, t), rope: t.x, turn: t.turn, hidden: t.hidden, gold: t.gold, at: t.at, seen: seen(t) }));
    const mark = targets.filter(t => t.kind === 'mark' && t.seen).sort((a, b) => a.id - b.id)[0] || null;
    return { live: Boolean(mark), targets, mark, r: mark?.r || 0, bullseye: BULLSEYE, focus: g.focus, slow: g.slow, rushed: g.rushed };
}
