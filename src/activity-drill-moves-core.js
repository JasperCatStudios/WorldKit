import { zoneWidth, sweepMs, hitQuality } from './activity-harvest-core.js';

/**
 * Drill moves (fork): the rules of every kind of training drill, without the screen. A drill is data (see activity-drill-core.js); its
 * `mechanic` picks one of these moves:
 *
 *   target  a mark crosses a lane; press when it is inside the ring (the first drill kind).
 *   popup   marks pop up on a 3 by 3 field and fade; tap each one before it is gone. A quick tap is worth more.
 *   swipe   an arrow shows the way to strike; swipe (or press the arrow key) that way just as the ring closes.
 *   sigil   numbered points appear; draw through them in order before the spell fizzles.
 *   beat    notes slide down two or three lanes; step in the right lane as each one reaches the line.
 *   track   a target glides about the range, speeding up and slowing down; aim and hit it before it gets away. The bullseye is
 *           worth the most.
 *
 * Every move shares the same run: rounds that are each 'perfect', 'good' or 'miss' (so the grades, rewards and exam judging of
 * activity-drill-core.js work for all of them), a combo that grows with every hit and quickens the pace, points that are worth more
 * on a long combo, an optional spar (the last rounds against the partner, whose rolls come from their skill), and an optional exam
 * twist ('feint', 'fast' or 'small').
 *
 * The screen feeds in time (stepMoveRun) and the player's actions (actMoveRun), and draws what moveView says. Chance is injected as
 * `rng`, so a test can play any move. Pure: no DOM, no SillyTavern imports.
 */

export const MOVE_MECHANICS = Object.freeze(['target', 'popup', 'swipe', 'sigil', 'beat', 'track']);
/** The track range's height for its width (the stage is 16 by 10); a shot can say its own when the stage is drawn taller. */
export const TRACK_ASPECT = 0.625;
export const TWISTS = Object.freeze(['feint', 'fast', 'small']);
export const TWIST_TEXT = Object.freeze({
    feint: 'Watch for feints: a fake mark, a flipped arrow, a false point or a ghost note.',
    fast: 'It runs faster than usual.',
    small: 'The window to hit it is smaller.',
});
export const POINTS = Object.freeze({ perfect: 100, good: 60, miss: 0 });
export const COMBO_STEP = 0.1;
export const COMBO_CAP = 10;
/** How much faster each hit in a row makes the drill (3% a hit, up to 10 hits). */
export const PACE_STEP = 0.03;
export const SPAR_ROUNDS = 3;
export const SPAR_PACE = 1.2;
export const DIRS = Object.freeze(['up', 'right', 'down', 'left', 'up-right', 'down-right', 'down-left', 'up-left']);
const DIR_VEC = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0], 'up-right': [1, -1], 'down-right': [1, 1], 'down-left': [-1, 1], 'up-left': [-1, -1] };

const DIFFS = ['easy', 'normal', 'hard'];
const diffOf = (d) => (DIFFS.includes(d) ? d : 'normal');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const by = (d, table) => table[diffOf(d)];

/** The pace now: faster with each hit in a row, faster still in a spar and with the 'fast' twist. */
export function paceOf(state) {
    const combo = Math.min(COMBO_CAP, state.combo);
    const spar = inSpar(state) ? SPAR_PACE : 1;
    return (1 + PACE_STEP * combo) * spar * (state.twist === 'fast' ? 1.25 : 1) * (state.drill.speed || 1);
}
const easier = (state) => (state.assist ? 1.4 : 1);
const smaller = (state) => (state.twist === 'small' ? 0.75 : 1);

/** Whether the round being played belongs to the spar. */
export const inSpar = (state) => Boolean(state.spar) && state.results.length >= state.spar.from;

/* ------------------------------------------------------------------ the moves */

/** The 3 by 3 field: cell 0 is top left, 8 bottom right. */
const POPUP = {
    start(s) {
        const life = by(s.difficulty, { easy: 1700, normal: 1250, hard: 900 }) * easier(s) * smaller(s) / paceOf(s);
        const cell = Math.floor(s.rng() * 9);
        let decoy = -1;
        if (s.twist === 'feint' && s.rng() < 0.6) { decoy = Math.floor(s.rng() * 8); if (decoy >= cell) decoy += 1; }
        s.cur = { cell, decoy, life, at: 0 };
    },
    step(s) { return s.cur.at > s.cur.life ? 'miss' : null; },
    act(s, a) {
        if (a.type !== 'cell') return null;
        if (a.cell === s.cur.decoy) return 'miss';
        if (a.cell !== s.cur.cell) return 'stray';
        return s.cur.at <= s.cur.life * 0.4 ? 'perfect' : 'good';
    },
    view(s) {
        const c = s.cur;
        const left = clamp(1 - c.at / c.life, 0, 1);
        return { cells: [{ cell: c.cell, kind: 'mark', left }, ...(c.decoy >= 0 ? [{ cell: c.decoy, kind: 'decoy', left }] : [])] };
    },
};

/** An arrow and a closing ring: the ring closes at 70% of the window, and the strike is timed against that moment. */
const SWIPE = {
    start(s) {
        const dirs = s.difficulty === 'hard' ? DIRS : DIRS.slice(0, 4);
        const window = by(s.difficulty, { easy: 1500, normal: 1150, hard: 850 }) * easier(s) / paceOf(s);
        const dir = dirs[Math.floor(s.rng() * dirs.length)];
        let first = dir;
        if (s.twist === 'feint' && s.rng() < 0.6) { const others = dirs.filter(d => d !== dir); first = others[Math.floor(s.rng() * others.length)]; }
        s.cur = { dir, first, window, at: 0, flipAt: window * 0.35, tol: window * 0.3 * smaller(s) };
    },
    step(s) { return s.cur.at > s.cur.window ? 'miss' : null; },
    act(s, a) {
        if (a.type !== 'dir') return null;
        const c = s.cur;
        if (a.dir !== shownDir(c)) return 'miss';
        const off = Math.abs(c.at - c.window * 0.7);
        return off <= c.tol * 0.4 ? 'perfect' : off <= c.tol ? 'good' : 'miss';
    },
    view(s) {
        const c = s.cur;
        return { dir: shownDir(c), feinted: c.first !== c.dir && c.at >= c.flipAt, ring: clamp(1 - c.at / (c.window * 0.7), 0, 1), left: clamp(1 - c.at / c.window, 0, 1) };
    },
};
const shownDir = (c) => (c.at < c.flipAt ? c.first : c.dir);

/** Numbered points to draw through in order (a decoy point, crossed out, must be left alone). */
const SIGIL = {
    start(s) {
        const n = by(s.difficulty, { easy: 3, normal: 4, hard: 5 });
        const pts = [];
        for (let tries = 0; pts.length < n + (s.twist === 'feint' ? 1 : 0) && tries < 400; tries++) {
            const p = [0.14 + s.rng() * 0.72, 0.16 + s.rng() * 0.68];
            if (pts.every(q => Math.hypot(q[0] - p[0], (q[1] - p[1]) * 0.62) > 0.17)) pts.push(p);
        }
        while (pts.length < n) pts.push([0.15 + 0.7 * (pts.length / n), 0.5]);
        const points = pts.slice(0, n).map(([x, y], i) => ({ x, y, n: i + 1, hit: false, decoy: false }));
        if (pts.length > n) points.push({ x: pts[n][0], y: pts[n][1], n: 0, hit: false, decoy: true });
        const limit = (1200 + 650 * n) * easier(s) * smaller(s) / paceOf(s);
        s.cur = { points, next: 1, mistakes: 0, limit, at: 0, n };
    },
    step(s) { return s.cur.at > s.cur.limit ? 'miss' : null; },
    act(s, a) {
        if (a.type !== 'point') return null;
        const c = s.cur;
        const p = c.points[a.index];
        if (!p || p.hit) return null;
        if (p.decoy) return 'miss';
        if (p.n !== c.next) { c.mistakes += 1; return c.mistakes >= 2 ? 'miss' : 'stray'; }
        p.hit = true;
        c.next += 1;
        if (c.next <= c.n) return 'progress';
        return c.mistakes === 0 && c.at <= c.limit * 0.55 ? 'perfect' : c.mistakes <= 1 ? 'good' : 'miss';
    },
    view(s) {
        const c = s.cur;
        return { points: c.points.map(p => ({ ...p })), next: c.next, left: clamp(1 - c.at / c.limit, 0, 1) };
    },
};

/** The lane drill: the first drill kind, kept as it was (a mark crosses, press inside the ring), now with combos and twists. */
const TARGET = {
    start(s) {
        const width = Math.min(0.9, zoneWidth(s.difficulty, s.assist) * (s.drill.ring || 1) * smaller(s));
        const sweep = Math.round(sweepMs(s.difficulty, s.assist) / paceOf(s));
        const wobble = clamp((s.drill.wobble || 0) + (s.twist === 'feint' ? 0.5 : 0), 0, 1.2);
        s.cur = { center: 0.2 + s.rng() * 0.6, width, sweep, wobble, phase: s.rng() * Math.PI * 2, at: 0 };
    },
    step(s) { return s.cur.at > s.cur.sweep * 2 ? 'miss' : null; },
    act(s, a) {
        if (a.type !== 'press') return null;
        return hitQuality(laneMark(s.cur), s.cur.center, s.cur.width);
    },
    view(s) { return { mark: laneMark(s.cur), center: s.cur.center, width: s.cur.width }; },
};
/** Where the lane mark is: across and back, with the wobble bending time so it seems to speed up and slow down. */
export function laneMark(c) {
    const t = Math.max(0, c.at);
    const bent = Math.max(0, t + c.wobble * 0.35 * c.sweep * Math.sin((t / c.sweep) * Math.PI * 1.7 + c.phase));
    const cycle = (bent / c.sweep) % 2;
    return cycle <= 1 ? cycle : 2 - cycle;
}

/**
 * A moving target on an open range (Moving Targets): it glides in a straight line, bounces off the edges, changes speed (the drill's
 * wobble) and on harder drills turns now and then. A shot is a point on the range; inside the bullseye is perfect, inside the target
 * good, and outside a stray (the combo breaks, the round goes on). With the 'feint' twist a red target glides too: leave it alone.
 */
const TRACK = {
    start(s) {
        const r = by(s.difficulty, { easy: 0.1, normal: 0.085, hard: 0.07 }) * (s.drill.ring || 1) * (s.assist ? 1.25 : 1) * smaller(s);
        const life = by(s.difficulty, { easy: 3400, normal: 2800, hard: 2300 }) * easier(s) / paceOf(s);
        const speed = by(s.difficulty, { easy: 0.26, normal: 0.34, hard: 0.42 }) * paceOf(s);
        const spawn = () => {
            const a = s.rng() * Math.PI * 2;
            return { x: r + s.rng() * (1 - 2 * r), y: r / TRACK_ASPECT + s.rng() * (1 - 2 * r / TRACK_ASPECT), vx: Math.cos(a), vy: Math.sin(a), turnIn: 700 + s.rng() * 900 };
        };
        const mark = spawn();
        const decoy = s.twist === 'feint' && s.rng() < 0.6 ? spawn() : null;
        s.cur = { mark, decoy, r, life, speed, wobble: clamp(s.drill.wobble || 0, 0, 1.2), phase: s.rng() * Math.PI * 2, at: 0, lastAt: 0, strays: 0 };
    },
    step(s) {
        const c = s.cur;
        const dt = c.at - c.lastAt;
        c.lastAt = c.at;
        // Speeds up and slows down with the wobble, as the old lane mark did.
        const v = c.speed * (1 + c.wobble * 0.7 * Math.sin(c.at / 380 + c.phase));
        for (const m of [c.mark, c.decoy]) if (m) glide(m, v, dt, c.r, s);
        return c.at > c.life ? 'miss' : null;
    },
    act(s, a) {
        if (a.type !== 'shot') return null;
        const c = s.cur;
        const aspect = Number(a.aspect) > 0 ? Number(a.aspect) : TRACK_ASPECT;
        const reach = Number(a.reach) > 0 ? Number(a.reach) : 1;
        const dist = (m) => Math.hypot(Number(a.x) - m.x, (Number(a.y) - m.y) * aspect) / (c.r * reach);
        if (c.decoy && dist(c.decoy) <= 1 && dist(c.decoy) < dist(c.mark)) return 'miss';
        const d = dist(c.mark);
        if (d <= BULLSEYE) return 'perfect';
        if (d <= 1) return 'good';
        c.strays += 1;
        return 'stray';
    },
    view(s) {
        const c = s.cur;
        const left = clamp(1 - c.at / c.life, 0, 1);
        return { mark: { x: c.mark.x, y: c.mark.y }, decoy: c.decoy ? { x: c.decoy.x, y: c.decoy.y } : null, r: c.r, bullseye: BULLSEYE, left };
    },
};
/** The share of the target's radius that is the bullseye. */
export const BULLSEYE = 0.45;
function glide(m, v, dt, r, s) {
    const sec = dt / 1000;
    m.x += m.vx * v * sec;
    m.y += (m.vy * v * sec) / TRACK_ASPECT;
    const ry = r / TRACK_ASPECT;
    if (m.x < r) { m.x = r; m.vx = Math.abs(m.vx); } else if (m.x > 1 - r) { m.x = 1 - r; m.vx = -Math.abs(m.vx); }
    if (m.y < ry) { m.y = ry; m.vy = Math.abs(m.vy); } else if (m.y > 1 - ry) { m.y = 1 - ry; m.vy = -Math.abs(m.vy); }
    if (s.difficulty !== 'easy') {
        m.turnIn -= dt;
        if (m.turnIn <= 0) {
            const a = Math.atan2(m.vy, m.vx) + (s.rng() - 0.5) * (s.difficulty === 'hard' ? 2.2 : 1.4);
            m.vx = Math.cos(a); m.vy = Math.sin(a);
            m.turnIn = 700 + s.rng() * 900;
        }
    }
}

const SEQUENTIAL = { popup: POPUP, swipe: SWIPE, sigil: SIGIL, target: TARGET, track: TRACK };
const GAP_MS = 520;

/* ------------------------------------------------------------------ the beat lanes (notes overlap, so it has its own loop) */

function beatParams(s) {
    return {
        lanes: s.difficulty === 'hard' ? 3 : 2,
        travel: by(s.difficulty, { easy: 1800, normal: 1400, hard: 1100 }),
        interval: by(s.difficulty, { easy: 900, normal: 700, hard: 540 }),
        tol: by(s.difficulty, { easy: 170, normal: 130, hard: 95 }) * easier(s) * smaller(s),
    };
}

function beatSpawn(s) {
    const b = s.beat;
    const p = beatParams(s);
    const pace = paceOf(s);
    const ghost = s.twist === 'feint' && b.spawned > 0 && s.rng() < 0.22;
    b.notes.push({ id: b.spawned, lane: Math.floor(s.rng() * p.lanes), born: s.t, hitAt: s.t + p.travel / pace, travel: p.travel / pace, ghost, judged: '' });
    if (!ghost) b.real += 1;
    b.spawned += 1;
    // A hard drill sometimes puts the next note on the half beat.
    const half = s.difficulty === 'hard' && s.rng() < 0.25 ? 0.5 : 1;
    b.nextAt = s.t + (p.interval * half) / pace;
}

/* ------------------------------------------------------------------ the run */

/**
 * A new run.
 * @param {object} drill a normalized drill (activity-drill-core.js)
 * @param {{ difficulty?: string, assist?: boolean, rng?: () => number, twist?: string, mechanic?: string,
 *           spar?: { tier: number } | null, rounds?: number }} [opts] `mechanic` overrides the drill's own (the exam mixes moves)
 */
export function newMoveRun(drill, { difficulty = 'normal', assist = false, rng = Math.random, twist = '', mechanic = '', spar = null, rounds } = {}) {
    const mech = MOVE_MECHANICS.includes(mechanic) ? mechanic : MOVE_MECHANICS.includes(drill?.mechanic) ? drill.mechanic : 'target';
    const total = clamp(Math.round(Number(rounds) || Number(drill?.rounds) || 6), 3, 20);
    const s = {
        drill: { speed: 1, ring: 1, wobble: 0, ...drill }, mechanic: mech, difficulty: diffOf(difficulty), assist: Boolean(assist), rng,
        twist: TWISTS.includes(twist) ? twist : '', rounds: total,
        t: 0, results: [], over: false, combo: 0, bestCombo: 0, points: 0,
        phase: 'gap', gapLeft: 650, cur: null,
        spar: spar ? { from: Math.max(0, total - SPAR_ROUNDS), tier: clamp(Math.round(Number(spar.tier) || 0), 0, 4), mine: 0, theirs: 0, rolls: [] } : null,
        beat: mech === 'beat' ? { notes: [], spawned: 0, real: 0, nextAt: 650 } : null,
    };
    return s;
}

/** Records a judged round: the result, the combo, the points, and the partner's roll in a spar. Returns the round event. */
function judge(s, quality, extra = {}) {
    const spar = inSpar(s);
    s.results.push(quality);
    if (quality === 'miss') s.combo = 0;
    else { s.combo += 1; s.bestCombo = Math.max(s.bestCombo, s.combo); }
    const gained = Math.round(POINTS[quality] * (1 + COMBO_STEP * Math.min(COMBO_CAP, Math.max(0, s.combo - 1))));
    s.points += gained;
    let roll = '';
    if (spar) {
        s.spar.mine += POINTS[quality];
        roll = partnerRoll(s.spar.tier, s.rng);
        s.spar.rolls.push(roll);
        s.spar.theirs += POINTS[roll];
    }
    if (s.results.length >= s.rounds) s.over = true;
    return { type: 'round', quality, gained, combo: s.combo, index: s.results.length - 1, spar, roll, ...extra };
}

/** How the partner does in one round of a spar, by their skill tier (0 to 4). */
export function partnerRoll(tier, rng = Math.random) {
    const t = clamp(Number(tier) || 0, 0, 4);
    const r = rng();
    const perfect = 0.2 + 0.1 * t;
    const miss = 0.3 - 0.05 * t;
    return r < perfect ? 'perfect' : r < 1 - miss ? 'good' : 'miss';
}

/** Moves the run on by `dtMs`. Returns what happened: [{ type: 'appear' | 'round' | 'note', ... }]. */
export function stepMoveRun(s, dtMs) {
    const events = [];
    if (s.over) return events;
    let left = Math.max(0, Number(dtMs) || 0);
    while (left > 0 && !s.over) {
        const dt = Math.min(25, left);
        left -= dt;
        s.t += dt;
        if (s.mechanic === 'beat') { stepBeat(s, events); continue; }
        if (s.phase === 'gap') {
            s.gapLeft -= dt;
            if (s.gapLeft <= 0) { SEQUENTIAL[s.mechanic].start(s); s.phase = 'live'; events.push({ type: 'appear', index: s.results.length, spar: inSpar(s) }); }
            continue;
        }
        s.cur.at += dt;
        const timedOut = SEQUENTIAL[s.mechanic].step(s);
        if (timedOut) { events.push(judge(s, timedOut, { late: true })); s.phase = 'gap'; s.gapLeft = GAP_MS; }
    }
    return events;
}

function stepBeat(s, events) {
    const b = s.beat;
    const p = beatParams(s);
    if (b.real < s.rounds && s.t >= b.nextAt) { beatSpawn(s); events.push({ type: 'appear', index: b.spawned - 1, spar: inSpar(s) }); }
    for (const n of b.notes) {
        if (n.judged || s.t <= n.hitAt + p.tol) continue;
        if (n.ghost) { n.judged = 'left'; continue; }
        n.judged = 'miss';
        events.push(judge(s, 'miss', { late: true, note: n.id }));
        if (s.over) break;
    }
    // Notes long past are dropped, so the list stays short.
    b.notes = b.notes.filter(n => s.t - n.hitAt < 900);
}

/**
 * The player acts: { type: 'press' } (target), { type: 'cell', cell } (popup), { type: 'dir', dir } (swipe), { type: 'point', index }
 * (sigil), { type: 'lane', lane } (beat), { type: 'shot', x, y, aspect?, reach? } (track: a point on the range, 0 to 1 across and
 * down; `aspect` is the range's height for its width as drawn, `reach` widens the target for a keyboard aim). Returns the events: a judged round, a 'progress' (a sigil point), or a 'stray' (a wrong
 * tap that breaks the combo but is not a round).
 */
export function actMoveRun(s, action) {
    if (s.over || !action) return [];
    if (s.mechanic === 'beat') return actBeat(s, action);
    if (s.phase !== 'live') {
        // A press between rounds is a stray: it breaks the combo, so mashing does not pay.
        if (action.type !== 'point') { s.combo = 0; return [{ type: 'stray' }]; }
        return [];
    }
    const q = SEQUENTIAL[s.mechanic].act(s, action);
    if (!q) return [];
    if (q === 'stray') { s.combo = 0; return [{ type: 'stray' }]; }
    if (q === 'progress') return [{ type: 'progress', next: s.cur.next }];
    const ev = judge(s, q);
    s.phase = 'gap';
    s.gapLeft = GAP_MS;
    return [ev];
}

function actBeat(s, a) {
    if (a.type !== 'lane') return [];
    const p = beatParams(s);
    const near = s.beat.notes.filter(n => !n.judged && n.lane === a.lane && Math.abs(s.t - n.hitAt) <= p.tol * 1.6)
        .sort((x, y) => Math.abs(s.t - x.hitAt) - Math.abs(s.t - y.hitAt))[0];
    if (!near) { s.combo = 0; return [{ type: 'stray' }]; }
    if (near.ghost) { near.judged = 'miss'; return [judge(s, 'miss', { note: near.id, ghost: true })]; }
    const off = Math.abs(s.t - near.hitAt);
    const q = off <= p.tol * 0.4 ? 'perfect' : off <= p.tol ? 'good' : 'miss';
    near.judged = q;
    return [judge(s, q, { note: near.id })];
}

/** What the screen draws now. */
export function moveView(s) {
    const base = { mechanic: s.mechanic, round: Math.min(s.rounds, s.results.length + 1), rounds: s.rounds, combo: s.combo, points: s.points, spar: inSpar(s), live: s.phase === 'live' };
    if (s.mechanic === 'beat') {
        const p = beatParams(s);
        return { ...base, live: true, lanes: p.lanes, notes: s.beat.notes.map(n => ({ id: n.id, lane: n.lane, ghost: n.ghost, judged: n.judged, y: clamp((s.t - n.born) / n.travel, 0, 1.3) })) };
    }
    if (s.phase !== 'live' || !s.cur) return base;
    return { ...base, ...SEQUENTIAL[s.mechanic].view(s) };
}

/** Which way a swipe went, from where it started and ended (stage units, y down), or '' for a swipe too short to count. */
export function swipeDir(dx, dy, { eight = false, min = 0.06 } = {}) {
    const len = Math.hypot(dx, dy);
    if (!(len >= min)) return '';
    const angle = Math.atan2(dy, dx);
    if (eight) {
        const i = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
        return ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'][i];
    }
    return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

/** The direction keys: arrows and WASD. Returns a direction or ''. Two keys at once make a diagonal on a hard drill. */
export function keyDir(code) {
    return { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Numpad8: 'up', Numpad2: 'down', Numpad4: 'left', Numpad6: 'right', Numpad9: 'up-right', Numpad3: 'down-right', Numpad1: 'down-left', Numpad7: 'up-left' }[code] || '';
}

/** Combines two held direction keys into a diagonal ('up' and 'right' make 'up-right'). */
export function combineDirs(a, b) {
    if (!a || !b || a === b) return a || b || '';
    const [x1, y1] = DIR_VEC[a] || [0, 0];
    const [x2, y2] = DIR_VEC[b] || [0, 0];
    const x = Math.sign(x1 + x2);
    const y = Math.sign(y1 + y2);
    return Object.keys(DIR_VEC).find(k => DIR_VEC[k][0] === x && DIR_VEC[k][1] === y) || a;
}

/** The key that steps in each lane: 2 lanes use left and right (or A and D), 3 lanes add down (or S) for the middle. */
export function laneOfKey(code, lanes) {
    if (lanes === 3) return { ArrowLeft: 0, KeyA: 0, ArrowDown: 1, KeyS: 1, ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2 }[code] ?? -1;
    return { ArrowLeft: 0, KeyA: 0, KeyF: 0, ArrowRight: 1, KeyD: 1, KeyJ: 1 }[code] ?? -1;
}

/** The popup field's keys: the number row as a 3 by 3 keypad (1 2 3 on top), or the number pad as it is laid out (7 8 9 on top). */
export function cellOfKey(code) {
    const row = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8 };
    const pad = { Numpad7: 0, Numpad8: 1, Numpad9: 2, Numpad4: 3, Numpad5: 4, Numpad6: 5, Numpad1: 6, Numpad2: 7, Numpad3: 8 };
    return row[code] ?? pad[code] ?? -1;
}

/** The spar's result: { mine, theirs, winner: 'player' | 'partner' | 'draw' }, or null when there was no spar. */
export function sparOutcome(s) {
    if (!s.spar || !s.spar.rolls.length) return null;
    const { mine, theirs } = s.spar;
    return { mine, theirs, winner: mine > theirs ? 'player' : theirs > mine ? 'partner' : 'draw' };
}

/** The run in plain words, for the partner's talk. */
export function describeMoveRun(s, mark = 'target') {
    const good = s.results.filter(q => q !== 'miss').length;
    const bits = [`${good} of ${s.results.length} ${mark} rounds hit`, `${s.points} points`];
    if (s.bestCombo >= 3) bits.push(`a best combo of ${s.bestCombo}`);
    const spar = sparOutcome(s);
    if (spar) bits.push(spar.winner === 'player' ? 'winning the spar so far' : spar.winner === 'partner' ? 'losing the spar so far' : 'level in the spar');
    return bits.join(', ');
}

/* ------------------------------------------------------------------ personal bests */

/** The best scores kept in the chat: { [drillId]: { points, combo, day } }, repaired. */
export function normalizeBests(raw) {
    const out = {};
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    for (const [k, v] of Object.entries(r).slice(-60)) {
        const id = String(k).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
        const points = Math.max(0, Math.min(1e7, Math.round(Number(v?.points) || 0)));
        if (!id || !points) continue;
        out[id] = { points, combo: Math.max(0, Math.min(999, Math.round(Number(v?.combo) || 0))), day: String(v?.day ?? '').slice(0, 80) };
    }
    return out;
}

/** Records a run against the bests. Returns { bests, isBest, previous }. */
export function noteBest(bests, drillId, { points, combo }, day = '') {
    const all = normalizeBests(bests);
    const id = String(drillId ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
    const previous = all[id] || null;
    const isBest = Boolean(id) && points > 0 && (!previous || points > previous.points);
    if (isBest) all[id] = { points: Math.round(points), combo: Math.round(combo || 0), day: String(day).slice(0, 80) };
    return { bests: all, isBest, previous };
}
