/**
 * Archery Range (fork): the rules of the aiming game, without the screen.
 *
 * Ten shots in four rounds: find the range, then wind, then targets that move, then one long shot that counts three times. A shot is a
 * real flight: it takes time, drops and drifts. With aim help on, the sight already allows for the drop, so only the wind is left.
 * Three ways to aim, chosen by the player:
 *   point  move the sight, hold to draw, let go to shoot
 *   pull   press on the target, pull back to draw, let go to shoot
 *   taps   a line sweeps across and then another up and down: one tap stops the first, the next one shoots
 *
 * Lengths are metres, times seconds: x to the right, y up, z away; the eye is 1.6 m above the ground. An aim is a direction, as metres to
 * the side and up for each metre away. Pure: no DOM, no SillyTavern imports.
 */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const by = (d, easy, normal, hard) => (d === 'easy' ? easy : d === 'hard' ? hard : normal);
export const EYE = 1.6;
const START = 0.6;

/** v: how fast a shot flies, g: how much it drops, wind: how much it drifts, hold: how long a full draw stays steady. `profs`: skills it trains, best first. */
export const WEAPONS = Object.freeze({
    longbow: Object.freeze({ id: 'longbow', label: 'Longbow', blurb: 'Wood and string: it drops, and the wind takes it.', look: 'bow', v: 52, g: 9.8, wind: 1, hold: 1.6, profs: ['bow'], scene: 'forest', action: 'Draw' }),
    tome: Object.freeze({ id: 'tome', label: 'Fire magic', blurb: 'A slow ball of fire that burns the target.', look: 'fire', v: 44, g: 1.5, wind: 0.35, hold: 1.3, profs: ['reason'], stat: 'mag', scene: 'forest', action: 'Cast' }),
    kido: Object.freeze({ id: 'kido', label: 'Kidō', blurb: 'Red fire from an open hand. It burns the target. A cero works the same way.', look: 'fire', v: 44, g: 1.5, wind: 0.35, hold: 1.3, profs: ['kido', 'cero', 'bala'], stat: 'kido', scene: 'woods', action: 'Gather' }),
    spirit: Object.freeze({ id: 'spirit', label: 'Spirit bow', blurb: 'A Quincy\'s bow of light: fast, and nearly straight.', look: 'bow', glow: '#6fc8ff', wood: '#8fd4ff', v: 60, g: 3, wind: 0.5, hold: 1.1, profs: ['archery', 'aim_precision'], scene: 'woods', action: 'Draw' }),
    light: Object.freeze({ id: 'light', label: 'Light arrows', blurb: 'Three at once when drawn full, but it does not wait long.', look: 'bow', glow: '#ffd75a', wood: '#ffe9a0', v: 56, g: 5, wind: 0.7, hold: 1, split: true, profs: ['mana_control'], stat: 'mag', scene: 'kingdom', action: 'Draw' }),
    rifle: Object.freeze({ id: 'rifle', label: 'Training rifle', blurb: 'Very fast. It sways more in the hands.', look: 'gun', v: 110, g: 9.8, wind: 0.6, hold: 2.2, profs: ['guns'], scene: 'walls', action: 'Steady' }),
});
/** What each world shoots with (ids of the combat types); any other world has the longbow and fire. */
const WORLD_WEAPONS = { fe: ['longbow', 'tome'], bleach: ['kido', 'spirit'], bc: ['light'], aot: ['rifle'] };
export const weaponsOf = (world) => (WORLD_WEAPONS[world] || ['longbow', 'tome']).map(id => WEAPONS[id]);
export const AIMS = Object.freeze(['point', 'pull', 'taps']);

export const ROUNDS = Object.freeze([
    Object.freeze({ title: 'Find your range', wind: 0, worth: 1, targets: [{ z: 12, x: -1.5 }, { z: 20, x: 1.2 }, { z: 28, x: -0.4 }] }),
    Object.freeze({ title: 'The wind rises', wind: 1, worth: 1, targets: [{ z: 16, x: 1.6 }, { z: 24, x: -1.6 }, { z: 30, x: 0.4 }] }),
    Object.freeze({ title: 'They move', wind: 0.4, worth: 1, targets: [{ z: 14, x: 0, move: 'slide' }, { z: 18, x: 0, move: 'swing' }, { z: 22, x: 0, move: 'bob' }] }),
    Object.freeze({ title: 'One long shot, for triple', wind: 0.7, worth: 3, targets: [{ z: 40, x: 0.6, gold: true }] }),
]);
export const SHOTS = ROUNDS.reduce((n, r) => n + r.targets.length, 0);
/** The most the rings can add up to. */
export const FULL = ROUNDS.reduce((n, r) => n + r.targets.length * r.worth * 10, 0);
const STREAK = 20;

/**
 * @param {{ weapon: string, aim?: string, help?: boolean, difficulty?: string, assist?: boolean, me?: object, them?: object, rng?: () => number }} o
 *   me, them: runnerOf() of the player and of the partner (activity-stat-core.js)
 */
export function newArchery({ weapon, aim = 'point', help = true, difficulty = 'normal', assist = false, me = {}, them = null, rng = Math.random }) {
    const s = {
        weapon: WEAPONS[weapon] || WEAPONS.longbow, aim: AIMS.includes(aim) ? aim : 'point', help: Boolean(help || assist), difficulty, rng,
        steady: by(difficulty, 0.5, 1, 1.6) * (assist ? 0.6 : 1) * (1 - 0.35 * (me.handling ?? 0.3)), quick: 1.4 + 0.5 * (me.speed ?? 0.3), patience: 1 + 0.7 * (me.power ?? 0.3), reach: 0.06 * (me.skill || 0),
        size: by(difficulty, 0.85, 0.7, 0.58) * (assist ? 1.15 : 1), gale: by(difficulty, 0.5, 1, 1.6), them,
        round: 0, i: 0, n: 0, t: 0, at: { x: 0, y: 0 }, drawing: false, draw: 0, held: 0, sweep: { stage: 'x', t: 0 }, shots: [], stuck: [], burn: 0, target: null, wind: 0, wait: 0, ready: 1.2,
        hits: [], theirs: [], points: 0, chain: 0, bestChain: 0, over: false,
    };
    setTarget(s);
    return s;
}

function setTarget(s) {
    const r = ROUNDS[s.round];
    s.target = { ...r.targets[s.i], r: s.size, y: 1.5, t: 0 };
    s.wind = r.wind ? r.wind * s.gale * (s.rng() < 0.5 ? -1 : 1) * (2.2 + s.rng() * 3) : 0;
    s.stuck = []; s.shots = []; s.scored = false; s.draw = 0; s.held = 0; s.drawing = false; s.burn = 0; s.sweep = { stage: 'x', t: 0 };
}

/** Where the middle of a target is after t seconds. One that bobs ducks behind a low wall, and its top always shows. */
export function targetAt(T, t = T.t) {
    if (T.move === 'slide') return { x: Math.sin(t * 1.05) * 1.85, y: T.y };
    if (T.move === 'swing') return { x: Math.sin(t * 1.9) * 1.5, y: T.y + 0.5 * (1 - Math.cos(Math.sin(t * 1.9))) };
    if (T.move === 'bob') return { x: 0, y: T.y - 0.55 + 0.55 * clamp(Math.sin(t * 1.3) * 1.8 + 0.7, -1, 1) };
    return { x: T.x, y: T.y };
}
/** Whether the sight allows for the drop by itself. */
export const helped = (s) => s.help || s.aim === 'taps';
export const speedOf = (s) => (helped(s) ? s.weapon.v : s.weapon.v * (0.45 + 0.55 * Math.min(1, s.draw)));
/** How far the wind takes a shot to the side at the target, as an aim. */
export const driftOf = (s) => { const t = (s.target.z - START) / speedOf(s); return (0.5 * s.wind * s.weapon.wind * t * t) / s.target.z; };
/** How far a full draw drops at a distance, as an aim: the marks under the sight. */
export const dropOf = (s, z) => (0.5 * s.weapon.g * (z / s.weapon.v) ** 2) / z;
/** Whether a full draw has been held too long. */
export const tired = (s) => s.held > s.weapon.hold * s.patience * (s.help ? 2 : 1);

/** Where the sight really points: the hand is never quite still, least of all when it tires. */
export function sightOf(s) {
    if (s.aim === 'taps') return { ...s.at };
    const k = s.steady * (s.weapon.look === 'gun' ? 1.5 : 1) * (s.help ? 0.45 : 1);
    const late = Math.max(0, s.held - s.weapon.hold * s.patience * (s.help ? 2 : 1)) * 1.5;
    const a = (s.draw < 0.98 ? 0.0029 : 0.001) * k + late * 0.005;
    const shake = late * 0.0014;
    return { x: s.at.x + (Math.sin(s.t * 2.1) + Math.sin(s.t * 3.7) * 0.6) * a + Math.sin(s.t * 31) * shake, y: s.at.y + (Math.cos(s.t * 1.7) + Math.sin(s.t * 4.3) * 0.5) * a * 0.8 + Math.cos(s.t * 37) * shake };
}
export const aimAt = (s, x, y) => { s.at.x = clamp(x, -0.32, 0.32); s.at.y = clamp(y, -0.2, 0.2); };
const free = (s) => !s.over && !s.shots.length && s.wait <= 0;
/** Starts drawing (point: it draws by itself while held). */
export function hold(s) { if (free(s) && s.aim !== 'taps') { s.drawing = true; s.draw = 0; s.held = 0; } }
/** pull: how far the string is back, 0 to 1. Returns true the moment it is full. */
export function pullTo(s, d) { if (!free(s)) return false; const was = s.draw; s.drawing = false; s.draw = clamp(d, 0, 1); return was < 1 && s.draw >= 1; }
export function letDown(s) { s.drawing = false; if (!s.shots.length) { s.draw = 0; s.held = 0; } }

/** Lets go. Too little draw is no shot. Returns whether something flew. */
export function loose(s) {
    const enough = s.draw >= (s.drawing ? 0.55 : 0.3);
    s.drawing = false;
    if (!free(s) || !enough) { letDown(s); return false; }
    const v = speedOf(s); const d = sightOf(s); const z = s.target.z;
    if (helped(s)) { const k = z / (z - START); d.x *= k; d.y = d.y * k + (0.5 * s.weapon.g * (z - START)) / (v * v); }
    const shot = (o) => ({ x: 0, y: EYE, z: START, vx: (d.x + o) * v, vy: d.y * v, vz: v, trail: [], done: false });
    s.shots = [shot(0)];
    if (s.weapon.split && s.draw >= 1 && !tired(s)) s.shots.push(shot(-0.012), shot(0.012));
    s.draw = 0; s.held = 0;
    return true;
}
/** taps: stops the first line, then shoots. Returns 'line', 'shot' or ''. */
export function tap(s) {
    if (!free(s) || s.aim !== 'taps' || s.ready > 0.9) return '';
    if (s.sweep.stage === 'x') { s.sweep = { stage: 'y', t: 0 }; return 'line'; }
    s.draw = 1;
    loose(s);
    s.sweep = { stage: 'x', t: 0 };
    return 'shot';
}

/** The partner's shot: the better their sheet, the nearer the middle. */
function theirShot(s, worth) {
    const p = s.them || {};
    const able = 0.5 * (p.skill ?? 0.35) + 0.35 * (p.handling ?? 0.4) + 0.15 * (p.speed ?? 0.4);
    const mean = 5.4 + 4 * able + by(s.difficulty, -0.9, 0, 0.7);
    return clamp(Math.round(mean + (s.rng() + s.rng() - 1) * 3), 0, 10) * worth;
}
function settle(s, ring, off) {
    const worth = ROUNDS[s.round].worth;
    s.scored = true;
    const got = ring * worth;
    s.chain = ring >= 9 ? s.chain + 1 : 0;
    s.bestChain = Math.max(s.bestChain, s.chain);
    const gained = got * 10 + (s.chain > 1 ? STREAK * Math.min(5, s.chain - 1) : 0);
    s.points += gained;
    s.hits.push(got);
    const rival = theirShot(s, worth);
    s.theirs.push(rival);
    s.wait = s.weapon.look === 'fire' && ring ? 2 : 1.35;
    return { type: ring ? 'hit' : 'miss', ring, got, gained, off, chain: s.chain, rival };
}

/** Moves the time on. Returns what happened: 'full' (drawn), 'hit' or 'miss', 'ground', 'next', 'round', 'over'. */
export function stepArchery(s, dt) {
    const events = [];
    for (let left = Math.min(0.1, Math.max(0, dt)); left > 1e-6 && !s.over; left -= 1 / 120) step(s, Math.min(left, 1 / 120), events);
    return events;
}
function step(s, dt, events) {
    s.t += dt;
    s.ready = Math.max(0, s.ready - dt);
    const T = s.target;
    const flying = s.shots.some(a => !a.done);
    T.t += dt * (flying ? 0.6 : 1);
    if (s.drawing) { const was = s.draw; s.draw = Math.min(1, s.draw + dt * s.quick); if (was < 1 && s.draw >= 1) events.push({ type: 'full' }); }
    if (s.draw >= 1 && !s.shots.length) s.held += dt;
    if (s.aim === 'taps' && free(s)) {
        const q = by(s.difficulty, 1, 1.4, 1.9);
        s.sweep.t += dt;
        if (s.sweep.stage === 'x') s.at.x = Math.sin(s.sweep.t * q) * 0.168; else s.at.y = -Math.cos(s.sweep.t * q * 1.1) * 0.065;
    }
    if (s.stuck.length) s.burn += dt;
    // A shot is slowed a little, so the eye can follow it.
    if (flying) for (const [i, a] of s.shots.entries()) if (!a.done) fly(s, a, dt * 0.8, i, events);
    if (s.shots.length && !s.scored && s.shots.every(a => a.done)) events.push(settle(s, 0, 9));
    if (s.wait > 0 && (s.wait -= dt) <= 0) {
        s.n++; s.i++;
        let title = '';
        if (s.i >= ROUNDS[s.round].targets.length) { s.round++; s.i = 0; title = ROUNDS[s.round]?.title || ''; }
        if (s.round >= ROUNDS.length) { s.over = true; s.round = ROUNDS.length - 1; s.i = ROUNDS[s.round].targets.length - 1; events.push({ type: 'over' }); return; }
        setTarget(s);
        events.push({ type: 'next' });
        if (title) { s.ready = 1.2; events.push({ type: 'round', title }); }
    }
}
function fly(s, a, dt, i, events) {
    a.trail.push([a.x, a.y, a.z]);
    if (a.trail.length > 30) a.trail.shift();
    const from = { ...a };
    a.vy -= s.weapon.g * dt; a.vx += s.wind * s.weapon.wind * dt;
    a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
    const T = s.target;
    if (from.z < T.z && a.z >= T.z) {
        const k = (T.z - from.z) / (a.z - from.z); const p = targetAt(T);
        const dx = from.x + (a.x - from.x) * k - p.x; const dy = from.y + (a.y - from.y) * k - p.y;
        const off = Math.max(0, Math.hypot(dx, dy) / T.r - s.reach);
        if (off <= 1 && !(T.move === 'bob' && p.y + dy < 0.95)) {
            a.done = true;
            s.stuck.push({ dx, dy });
            if (!s.scored) events.push(settle(s, Math.max(1, 10 - Math.floor(off * 10)), off));
            return;
        }
        if (T.move === 'bob' && p.y + dy < 0.95) { a.done = true; events.push({ type: 'ground', x: from.x, z: T.z }); return; }
    }
    if (a.y <= 0 || a.z > 70) { a.done = true; if (a.y <= 0) events.push({ type: 'ground', x: a.x, z: Math.min(a.z, 60), i }); }
}

const sum = (l) => l.reduce((a, b) => a + b, 0);
export const scoreOf = (s) => ({ mine: sum(s.hits), theirs: sum(s.theirs) });
export function archeryOutcome(s) { const o = scoreOf(s); return { ...o, winner: o.mine > o.theirs ? 'player' : o.mine < o.theirs ? 'rival' : 'draw' }; }
const WORTH = { poor: 0.3, fair: 0.6, good: 0.85, perfect: 1 };
/** The grade and the pay. */
export function archeryRewards(s) {
    const share = scoreOf(s).mine / FULL;
    const grade = share >= 0.85 ? 'perfect' : share >= 0.62 ? 'good' : share >= 0.35 ? 'fair' : 'poor';
    const profXp = Math.round(24 * WORTH[grade] * by(s.difficulty, 0.85, 1, 1.2));
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * WORTH[grade]) };
}
/** The shots as an exam counts them: near the middle is perfect, on the inner half good, anything else a miss. */
export const archeryResults = (s) => s.hits.map((h, i) => { const ring = i === SHOTS - 1 ? h / 3 : h; return ring >= 8 ? 'perfect' : ring >= 5 ? 'good' : 'miss'; });
/** What a faultless round scores: the top of its leaderboard. */
export const topArchery = () => FULL * 10 + STREAK * Array.from({ length: SHOTS - 1 }, (_, i) => Math.min(5, i + 1)).reduce((a, b) => a + b, 0);
/** The round in plain words, for the partner's talk and the record. `rival` is who shoots against the player, '' for nobody. */
export function describeArchery(s, rival = '') {
    const o = archeryOutcome(s);
    if (!s.over) return `${s.weapon.label.toLowerCase()} on the range, shot ${Math.min(SHOTS, s.n + 1)} of ${SHOTS}: the player has ${o.mine}${rival ? `, ${rival} has ${o.theirs}` : ''}`;
    return `${s.weapon.label.toLowerCase()} on the range: ${!rival ? `${o.mine} of ${FULL}` : `${o.mine} to ${o.theirs}, ${o.winner === 'player' ? `the player beat ${rival}` : o.winner === 'draw' ? `a draw with ${rival}` : `${rival} won`}`}; ${s.hits.filter((h, i) => h >= 10 && (i < SHOTS - 1 || h === 30)).length} bullseyes`;
}
