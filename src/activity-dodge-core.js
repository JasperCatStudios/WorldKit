/**
 * Survival Dodge (fork): the rules, with no screen. Everything that comes is announced first: a dart by a line, a blast by a circle, a
 * sweep by a band across the field. Stay out of it for 75 seconds. Three hits end it. Pure: no DOM, no SillyTavern imports.
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const LASTS = 75; export const LIVES = 3; export const DOT = 0.16; /** The quick step: how long it lasts, how much faster it is, and the wait until the next. */ export const STEP = Object.freeze({ last: 0.16, fast: 2.6, wait: 2.2 }); const AREA = 150; const SPEED = 7.5;
const LEVELS = { easy: { warn: 1.3, gap: 1.35, most: 5, dart: 5.6 }, normal: { warn: 1.05, gap: 1.02, most: 8, dart: 6.8 }, hard: { warn: 0.85, gap: 0.78, most: 11, dart: 8 } };
/** What a very good run scores: the top of the leaderboard. */
export const topDodge = (difficulty) => ({ easy: 10000, hard: 11000 }[difficulty] || 10500);
const threat = (label, color) => Object.freeze({ label, color });
export const DODGES = Object.freeze({
    fe: { title: 'Mock Battle Gauntlet', profs: ['authority', 'flying', 'riding'], job: 'The whole class is shooting at you, and the professor is counting. Stay on your feet.', thing: ['vulnerary', 'vulneraries'], sky: ['#5f7a4a', '#7c9660'], me: '#d8b45a', dart: threat('an arrow', '#f1e3c4'), blast: threat('Bolganone', '#ff7a45'), sweep: threat('Thunder', '#ffe25a') },
    bleach: { title: 'Cero Barrage', profs: ['hoho'], job: 'An Arrancar has you in its sights. Nobody can stand against that much reiatsu, so do not be there.', thing: ['reishi orb', 'reishi orbs'], sky: ['#d9d6cc', '#bfbab0'], me: '#1d1c22', dart: threat('a Bala', '#d6402f'), blast: threat('a Cero', '#c22c6a'), sweep: threat('a Gran Rey Cero', '#4a5fd0') },
    bc: { title: 'Spell Storm', profs: ['mana_sensory', 'mana_control'], job: 'Three squads throw their spells at once. Feel the mana before it comes.', thing: ['mana mote', 'mana motes'], sky: ['#2c2745', '#453c66'], me: '#8ff0d8', dart: threat('a fireball', '#ff8a4a'), blast: threat('a lightning strike', '#ffe25a'), sweep: threat('the water dragon', '#5fb4ff') },
    aot: { title: 'Forest Escape', profs: ['odm'], job: 'Titans on every side, and the horses are gone. Stay out of reach until the others come.', thing: ['gas canister', 'gas canisters'], sky: ['#3d5a3a', '#557a4c'], me: '#c9a876', dart: threat('a thrown rock', '#d8cbb8'), blast: threat('a grabbing hand', '#e0a584'), sweep: threat('a sweeping arm', '#e8b896') },
});
const PLAIN = { title: 'Survival Dodge', profs: [], job: 'Things come from every side. Stay out of their way.', thing: ['star', 'stars'], sky: ['#35506b', '#4b6d8c'], me: '#ffe9b0', dart: threat('a dart', '#f4f4f4'), blast: threat('a blast', '#ff8a5c'), sweep: threat('a sweep', '#ffe25a') };
export const dodgeOf = (world) => DODGES[world] || PLAIN;

/** aspect: width by height of the picture; the field always has the same room, so a phone and a wide screen are equally hard. me: runnerOf(); quick people move a little faster. */
export function newDodge({ world = '', difficulty = 'normal', rng = Math.random, me = null, assist = false, aspect = 1.6 }) {
    const a = clamp(Number(aspect) || 1.6, 0.6, 2.2); const w = Math.sqrt(AREA * a); const h = AREA / w; const lv = LEVELS[difficulty] || LEVELS.normal;
    return { skin: dodgeOf(world), difficulty, rng, w, h, lv: { ...lv, warn: lv.warn * (assist ? 1.25 : 1), gap: lv.gap * (assist ? 1.15 : 1) }, speed: SPEED * (1 + 0.08 * clamp(Number(me?.speed) || 0, 0, 1)),
        x: w / 2, y: h / 2, vx: 0, vy: 0, clock: 0, wait: 1.4, thingAt: 4, dash: 0, rest: 0, lives: LIVES, safe: 0, threats: [], things: [], got: 0, raw: 0, near: 0, hits: [], over: false, won: false, best: 0, since: 0,
        get points() { return Math.round(this.raw); }, get bestCombo() { return Math.round(this.best); } };
}
function send(s) {
    const { rng } = s; const late = s.clock / LASTS; const roll = rng(); const warn = s.lv.warn * (1 - 0.18 * late);
    const type = s.clock < 8 || roll < 0.52 ? 'dart' : roll < 0.8 || s.threats.some(t => t.type === 'sweep') ? 'blast' : 'sweep';
    const t = { type, born: s.clock, warn, hit: false };
    if (type === 'dart') {
        const side = Math.floor(rng() * 4); const along = rng();
        [t.x, t.y] = side === 0 ? [-0.3, along * s.h] : side === 1 ? [s.w + 0.3, along * s.h] : side === 2 ? [along * s.w, -0.3] : [along * s.w, s.h + 0.3];
        const ax = s.x + (rng() - 0.5) * 3; const ay = s.y + (rng() - 0.5) * 3; const d = Math.hypot(ax - t.x, ay - t.y) || 1; const v = s.lv.dart * (1 + 0.35 * late);
        Object.assign(t, { vx: (ax - t.x) / d * v, vy: (ay - t.y) / d * v, r: 0.26, last: 9 });
    } else if (type === 'blast') Object.assign(t, { x: clamp(s.x + (rng() - 0.5) * 5, 1, s.w - 1), y: clamp(s.y + (rng() - 0.5) * 5, 1, s.h - 1), r: 1.55 + 0.4 * late, last: 0.4 });
    else { const flat = rng() < 0.5; Object.assign(t, { flat, at: flat ? clamp(s.y + (rng() - 0.5) * 2, 1, s.h - 1) : clamp(s.x + (rng() - 0.5) * 2, 1, s.w - 1), r: 0.85, warn: warn * 1.15, last: 0.45 }); }
    s.threats.push(t); return t;
}
/** Whether a spot is inside a threat that is there now. */
export function touches(t, x, y, clock, room = DOT) {
    if (clock < t.born + t.warn) return false;
    if (t.type === 'sweep') return Math.abs((t.flat ? y : x) - t.at) < t.r + room;
    return Math.hypot(x - t.x, y - t.y) < t.r + room;
}
/**
 * Time passes. input: { x, y } from -1 to 1 for keys, or { to: [x, y] } to go there; dash: true for a quick step. Returns [{ type: 'warn'|'fire'|'hit'|'thing'|'won'|'over', … }].
 */
export function stepDodge(s, input, dt) {
    const out = []; let left = Math.min(0.1, Math.max(0, dt));
    while (left > 1e-6 && !s.over) { const d = Math.min(left, 1 / 60); tick(s, input, d, out); left -= d; }
    return out;
}
function tick(s, input, dt, out) {
    s.clock += dt; s.safe = Math.max(0, s.safe - dt);
    s.rest = Math.max(0, s.rest - dt); s.dash = Math.max(0, s.dash - dt);
    // A quick step needs a way to go: standing still it is kept.
    if (input.dash && !s.rest && (input.to ? Math.hypot(input.to[0] - s.x, input.to[1] - s.y) > 0.3 : input.x || input.y)) { s.dash = STEP.last; s.rest = STEP.wait; out.push({ type: 'dash', x: s.x, y: s.y }); }
    const fast = s.speed * (s.dash ? STEP.fast : 1); let ix = clamp(input.x || 0, -1, 1); let iy = clamp(input.y || 0, -1, 1); let v = fast;
    if (input.to) { const dx = input.to[0] - s.x; const dy = input.to[1] - s.y; const d = Math.hypot(dx, dy); if (d < 0.02) ix = iy = 0; else { ix = dx / d; iy = dy / d; v = Math.min(fast, d / dt); } } else { const d = Math.hypot(ix, iy); if (d > 1) { ix /= d; iy /= d; } }
    s.vx = ix * v; s.vy = iy * v; s.x = clamp(s.x + s.vx * dt, 0.35, s.w - 0.35); s.y = clamp(s.y + s.vy * dt, 0.35, s.h - 0.35);
    s.wait -= dt;
    if (s.wait <= 0) {
        const late = s.clock / LASTS; s.wait = s.lv.gap * (1.25 - 0.6 * late) * (0.7 + 0.6 * s.rng());
        if (s.threats.length < s.lv.most) { const t = send(s); out.push({ type: 'warn', kind: t.type }); }
    }
    s.raw += 100 * dt; s.since += 100 * dt; s.best = Math.max(s.best, s.since / 100);
    for (const t of s.threats) {
        const age = s.clock - t.born - t.warn; if (age < 0) continue;
        if (!t.fired) { t.fired = true; out.push({ type: 'fire', kind: t.type }); }
        if (t.type === 'dart') { t.x += t.vx * dt; t.y += t.vy * dt; if (t.x < -1 || t.x > s.w + 1 || t.y < -1 || t.y > s.h + 1) t.done = true; }
        if (age > t.last) t.done = true;
        if (!t.done && !t.hit && !s.safe && touches(t, s.x, s.y, s.clock)) {
            t.hit = true; s.lives--; s.safe = 1.5; s.since = 0; s.hits.push(s.skin[t.type].label); out.push({ type: 'hit', why: s.skin[t.type].label, x: s.x, y: s.y });
            if (s.lives <= 0) { s.over = true; out.push({ type: 'over' }); return; }
        }
    }
    s.threats = s.threats.filter(t => !t.done);
    if (s.clock > s.thingAt && s.things.length < 2) { s.thingAt = s.clock + 4.5; s.things.push({ x: 1 + s.rng() * (s.w - 2), y: 1 + s.rng() * (s.h - 2), until: s.clock + 7 }); }
    s.things = s.things.filter((t) => { if (Math.hypot(t.x - s.x, t.y - s.y) < 0.75) { s.got++; s.raw += 250; out.push({ type: 'thing', x: t.x, y: t.y }); return false; } return s.clock < t.until; });
    if (s.clock >= LASTS) { s.raw += s.lives * 500; s.over = true; s.won = true; out.push({ type: 'won' }); }
}
/** A careful player, for the tests: goes to the safest spot nearby. */
export function careful(s) {
    let best = [0, 0]; let least = Infinity;
    for (let k = 0; k < 17; k++) {
        const a = (k / 16) * Math.PI * 2; const dir = k === 16 ? [0, 0] : [Math.cos(a), Math.sin(a)]; let cost = k === 16 ? 0 : 0.05;
        for (const ahead of [0.1, 0.2, 0.35, 0.5, 0.7, 0.95]) {
            const x = clamp(s.x + dir[0] * s.speed * ahead, 0.35, s.w - 0.35); const y = clamp(s.y + dir[1] * s.speed * ahead, 0.35, s.h - 0.35); const at = s.clock + ahead;
            for (const t of s.threats) { const on = t.type === 'dart' ? { ...t, x: t.x + t.vx * Math.max(0, at - Math.max(s.clock, t.born + t.warn)), y: t.y + t.vy * Math.max(0, at - Math.max(s.clock, t.born + t.warn)) } : t; if (t.type !== 'dart' && at > t.born + t.warn + t.last) continue; if (touches(on, x, y, at, 0.4)) cost += 10 / ahead; else if (t.type !== 'dart' && touches(on, x, y, Infinity, 0.3)) cost += 0.4; }
            cost += Math.hypot(x - s.w / 2, y - s.h / 2) * 0.02;
        }
        if (cost < least) { least = cost; best = dir; }
    }
    return { x: best[0], y: best[1] };
}
const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.3 };
export function dodgeRewards(s) {
    const grade = s.won ? (s.lives >= 2 ? 'perfect' : 'good') : s.clock >= 50 ? 'good' : s.clock >= 25 ? 'fair' : 'poor';
    const profXp = Math.round(24 * WORTH[grade] * ({ easy: 0.85, hard: 1.2 }[s.difficulty] || 1));
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * WORTH[grade]) };
}
export const dodgeTold = (s) => (s.won ? `Still standing after ${LASTS} seconds, ${s.hits.length ? `hit ${s.hits.length === 1 ? 'once' : 'twice'}` : 'without a scratch'}.` : `${Math.floor(s.clock)} seconds, then ${s.hits.at(-1)} ended it.`);
