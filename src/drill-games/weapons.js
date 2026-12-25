import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
import { CRESTS } from './crests.js';
const TAU2 = Math.PI * 2, turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a)), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Mock battles seen from above: waves of foes that walk up, lift their weapon and strike. Everything is decided at arm's length. */
export const field = (id, o, sizes, tight) => { const s = base(id, o); Object.assign(s, { x: s.W / 2, y: 320, foes: [], wave: -1, rest: 1, tight, sizes, total: sizes.join('').length * 2, felled: 0, wait: 0, hurtAt: -9 }); return s; };
const nearest = (s, L = s.foes.filter(f => !f.gone)) => [...L].sort((a, b) => far(a, s) - far(b, s))[0];
export function waves(s, dt, lines) {
    if (s.foes.some(f => !f.gone)) return; s.rest -= dt; if (s.rest > 0) return; if (++s.wave >= s.sizes.length) { s.over ||= 'done'; return; } const w = [...s.sizes[s.wave]], a0 = s.rng() * TAU2; tell(s, 'portal'); if (lines[s.wave]) speak(s, lines[s.wave]);
    s.foes = s.foes.filter(f => s.t - f.gone < 0.7).concat(w.map((k, n) => { const a = a0 + (n / w.length - (s.tight ? 0.5 : 0)) * (s.tight || TAU2) + (s.rng() - 0.5) * 0.4, x = clamp(s.W / 2 + Math.cos(a) * s.W * 0.6, 34, s.W - 34), y = clamp(300 + Math.sin(a) * 260, 100, H - 26); return { kind: k, x, y, at: s.t + n * 0.18, wind: 0, push: 0, px: 0, py: 0, look: Math.atan2(s.y - y, s.x - x), hp: k === 'w' ? 1 : 2 }; })); s.rest = 0.9;
}
export function march(s, dt, near, fast, safe, text) {
    const p = s.lv.pace, L = s.foes.filter(f => !f.gone && s.t > f.at + 0.35); for (const f of L) {
        if (f.push > 0) { f.push -= dt; f.x = clamp(f.x + f.px * dt, 28, s.W - 28); f.y = clamp(f.y + f.py * dt, 92, H - 20); f.wind = 0; continue; }
        const d = far(f, s) || 1, want = Math.atan2(s.y - f.y, s.x - f.x); f.look += clamp(turnTo(want - f.look), -2.1 * p * dt, 2.1 * p * dt); if (s.t < f.open) { f.wind = 0; continue; } if (d > near) { f.wind = Math.max(0, f.wind - dt * 2); const v = fast * (f.kind === 'w' ? 1.6 : f.kind === 'a' ? 0.8 : 1) * p; f.x += (s.x - f.x) / d * v * dt; f.y += (s.y - f.y) / d * v * dt; }
        else { f.wind += dt; if (f.wind > (s.swingTime || 0.8) / p) { f.wind = 0; if (!safe) { s.hurtAt = s.t; tell(s, 'hurt', { x: s.x, y: s.y - 30 }); slip(s, text); shove(f, s, 330); } } }
        for (const q of L) if (q !== f) { const e = far(f, q); if (e < 44) { f.x += (f.x - q.x || 1) / (e || 1) * 50 * dt; f.y += (f.y - q.y) / (e || 1) * 50 * dt; } }
    } if (s.t > 170) s.over ||= 'done';
}
export const shove = (f, s, v) => { const d = far(f, s) || 1; f.push = 0.28; f.px = (f.x - s.x) / d * v; f.py = (f.y - s.y) / d * v; }, ready = (s, f) => !f.gone && s.t > f.at + 0.2;

/** The colours on the weapon. 0 red: handle, only a shove. 1 green: one damage. 2 blue: two damage, and the only thing that beats shields and armour. */
export const PARTS = { sword: [0, 15, 32, 56], lance: [0, 92, 146, 206], axe: [0, 60, 94, 142] };
const zone = (id, d, room = 1) => { const [, g, b, e] = PARTS[id], w = (room - 1) * 16; return d < g - w ? 0 : d < b - w ? 1 : d <= e + w ? 2 : -1; };
/** One hit on one foe. Says whether it fell. */
function hurt(s, f, z, a, n) {
    if (f.open && s.t < f.open) z = 2; const at = { x: f.x, y: f.y - 30 }; f.hitAt = s.t; f.zone = z; s.mark = { z, at: s.t };
    if (z === 0 || (z === 1 && f.kind !== 'b' && f.kind !== 'w')) { shove(f, s, z ? 230 : 520); tell(s, 'clash', at); if (z === 0) { s.combo = 0; if (!s.saidRed) { s.saidRed = true; speak(s, 'That was the red part. Hit with the blue!'); } } else if (!s.saidHard) { s.saidHard = true; speak(s, s.words?.hard || 'Shields and stone only give way to the blue part.'); } return false; }
    f.hp -= z; s.score += z * 5; if (f.hp > 0) { shove(f, s, 230); tell(s, 'strike', at); return false; } f.gone = s.t; f.dir = a; s.felled++; if (z === 2) s.good++; tell(s, z === 2 ? 'perfect' : 'strike', { ...at, n: gain(s, (z === 2 ? 20 : 8) * n) }); return true;
}

/* ---- Sword: slash past them, parry what comes ----------------------------------------------------- */
/** words: { shield, hard, many }, what the teacher says in the words of the world. */
export const makeSword = (id, words) => {
const sword = {
    make: (o) => Object.assign(field(id, o, ['bb', 'bbb', 'bbs', 'bbbb', 'sbs', 'bbsbb', 'bsbsb', 'sbbsbb'], 0), { path: [], dash: null, long: 0, sway: 0, swingTime: 1.3, words }),
    most: (s) => 560 * Math.sqrt(s.lv.room), side: (s) => 34 + 30 * Math.sin(s.sway),
    /** How close a line comes to a foe, and how far along it that is. */
    pass(P, f) { let best = [1e9, 0], sum = 0; for (let n = 1; n < P.length; n++) { const a = P[n - 1], b = P[n], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, u = clamp(((f.x - a.x) * dx + (f.y - a.y) * dy) / l / l, 0, 1), d = Math.hypot(f.x - a.x - dx * u, f.y - a.y - dy * u); if (d < best[0]) best = [d, sum + l * u]; sum += l; } return { d: best[0], at: best[1], sum }; },
    /** A straight cut that passes f at a chosen distance. */
    way(s, f, off) { const a = Math.atan2(f.y - s.y, f.x - s.x), d = far(f, s) || 1, b = a + Math.asin(clamp(off / Math.max(d, off + 1), -0.95, 0.95)); return [{ x: s.x, y: s.y }, { x: clamp(s.x + Math.cos(b) * (d + 74), 24, s.W - 24), y: clamp(s.y + Math.sin(b) * (d + 74), 90, H - 18) }]; },
    go(s, P) { if (P.length < 2) return; const hits = s.foes.filter(f => ready(s, f)).map(f => ({ f, ...sword.pass(P, f) })).filter(q => zone('sword', q.d, s.lv.room) >= 0).sort((a, b) => a.at - b.at); s.dash = { path: P, n: 1, hits, run: 0, cuts: 0 }; s.trail = [[s.x, s.y]]; tell(s, 'jump'); },
    risk: (s) => s.foes.filter(f => ready(s, f) && f.wind * s.lv.pace > 0.25 && !(s.t < f.open)).sort((a, b) => b.wind - a.wind)[0],
    /** Where the foe's weapon is on the blade: 0 at the tip (red), then green, 1 at the hilt (blue, the strong part). */
    slide: (s, f) => clamp((f.wind * s.lv.pace - 0.25) / (s.swingTime - 0.25), 0, 1), guard: (q, room = 1) => (q < 0.36 ? 0 : q < 0.66 - (room - 1) * 0.12 ? 1 : 2),
    parry(s) { const f = sword.risk(s); if (!f) return false; const z = sword.guard(sword.slide(s, f), s.lv.room), at = { x: (f.x + s.x) / 2, y: (f.y + s.y) / 2 - 30 }; s.face = f.x - s.x; s.parried = s.t; s.guarded = { z, at: s.t }; s.mark = { z, at: s.t }; f.wind = 0;
        if (!z) { shove(f, s, 150); s.combo = 0; tell(s, 'clash', at); if (!s.saidWeak) { s.saidWeak = true; speak(s, 'Too early, that was the weak tip. Let it slide down to the blue.'); } return true; }
        for (const q of s.foes) if (q === f || (ready(s, q) && far(q, s) < 118)) { q.wind = 0; if (z === 2) q.open = s.t + 2.4 * s.lv.room; shove(q, s, z === 2 ? 150 : 260); } s.score += z * 10; tell(s, z === 2 ? 'made' : 'guard', at); if (z === 2 && !s.saidParry) { s.saidParry = true; speak(s, 'A perfect parry! Now they are wide open, any cut is a blue one.'); } return true; },
    step(s, dt, i) {
        waves(s, dt, { 0: 'Slash past them, so that the blue edge meets them. Straight through is too close!', 1: 'Their weapon slides down your blade. Tap while it is on the blue part to parry!', 2: words.shield }); s.wait = Math.max(0, s.wait - dt); s.sway += dt * 2.1 * s.lv.pace; march(s, dt, 88, 46, Boolean(s.dash) || s.t - (s.parried ?? -9) < 0.25, 'Parry when the weapon flashes, or be gone before it falls!');
        if (s.dash) { let go = 1300 * dt; const D = s.dash; while (go > 0 && D.n < D.path.length) { const to = D.path[D.n], d = far(to, s), q = Math.min(d, go), a = Math.atan2(to.y - s.y, to.x - s.x); s.x += Math.cos(a) * q; s.y += Math.sin(a) * q; s.face = Math.cos(a); s.trail.push([s.x, s.y]); D.run += q; go -= q; if (d <= q + 0.01) D.n++; while (D.hits.length && D.hits[0].at <= D.run + 0.5) { const h = D.hits.shift(); if (hurt(s, h.f, Math.max(0, zone('sword', h.d, s.lv.room)), a, D.cuts + 1)) D.cuts++; } } if (D.n >= D.path.length) { if (D.cuts > 2) speak(s, `${D.cuts} ${words.many}`); s.dash = null; s.wait = 0.14; s.ended = s.t; } return; }
        s.goal = nearest(s, s.foes.filter(q => ready(s, q))); if (i.press) { s.keys = true; if (sword.parry(s)) return; if (s.goal && !s.wait) sword.go(s, sword.way(s, s.goal, sword.side(s))); return; }
        if (i.hit) { s.keys = false; s.path = [{ x: s.x, y: s.y }]; s.long = 0; s.drawing = true; s.first = i; s.drag = false; s.downAt = s.t; if (sword.parry(s)) { s.drawing = false; s.path = []; return; } }
        if (s.drawing && i.down) { if (Math.hypot(i.x - s.first.x, i.y - s.first.y) > 14) s.drag = true; if (!s.drag) return; const e = s.path.at(-1), d = Math.hypot(i.x - e.x, i.y - e.y), room = sword.most(s) - s.long; if (d > 5 && room > 1) { const q = Math.min(d, room); s.path.push({ x: clamp(e.x + (i.x - e.x) / d * q, 24, s.W - 24), y: clamp(e.y + (i.y - e.y) / d * q, 90, H - 18) }); s.long += q; } }
        else if (s.drawing) { s.drawing = false; if (s.drag && !s.wait) sword.go(s, s.path); s.path = []; }
    },
    progress: (s) => clamp(s.felled * 2 / s.total, 0, 1),
};
    return sword;
};
/* ---- Axe: over the head and down -------------------------------------------------------------------- */
export const axe = {
    FULL: 0.85, TIRED: 2.9, make: (o) => Object.assign(field('axe', o, ['bb', 'bbb', 'bab', 'bbbb', 'aba', 'bbabb', 'abbab', 'babbabb'], 1.5), { lift: 0, smash: null, aim: 0 }),
    hits(s, L) { const wide = 54 * Math.sqrt(s.lv.room); return L.map(f => { const dx = f.x - s.x, dy = f.y - s.y, u = dx * Math.cos(s.aim) + dy * Math.sin(s.aim), v = Math.abs(dy * Math.cos(s.aim) - dx * Math.sin(s.aim)); return { f, u, z: u < -10 || v > wide ? -1 : zone('axe', Math.max(0, u), s.lv.room) }; }).filter(q => q.z >= 0); },
    step(s, dt, i) {
        waves(s, dt, { 0: 'Hold to lift the axe over your head. Let go, and it comes down in front of you!', 2: 'A Golem. Lift all the way, and hit it with the blue blade.', 5: 'Let them bunch up in front of the blade.' }); s.wait = Math.max(0, s.wait - dt); march(s, dt, 56, 40, false, 'They were faster. Bring it down before their weapons fall!'); if (s.hurtAt === s.t) { s.lost = s.lift > 0; s.lift = 0; }
        const hold = i.hold || i.down, L = s.foes.filter(f => ready(s, f)); let to = null; if (i.hold || i.press) s.keys = true; else if (i.moved || i.hit) s.keys = false; if (s.keys) to = nearest(s, L); else if (i.over) to = i; if (to && !s.wait) { const d = far(to, s); if (d > 12) s.aim += clamp(turnTo(Math.atan2(to.y - s.y, to.x - s.x) - s.aim), -7 * dt, 7 * dt); if (d > 165) { const v = (hold ? 60 : 140) * dt; s.x = clamp(s.x + (to.x - s.x) / d * v, 40, s.W - 40); s.y = clamp(s.y + (to.y - s.y) / d * v, 110, H - 30); } }
        if (!hold) { const had = s.lift; s.lift = 0; if (s.lost) { s.lost = false; return; } if (had < 0.08 || s.wait) return; s.wait = 0.34; const full = had >= axe.FULL * 0.92; s.smash = { at: s.t, a: s.aim, x: s.x, y: s.y, full }; tell(s, 'smash', { x: s.x + Math.cos(s.aim) * 110, y: s.y + Math.sin(s.aim) * 110 }); let n = 0; const H2 = axe.hits(s, L); for (const { f, z } of H2) if (hurt(s, f, full ? z : Math.min(1, z), s.aim, n + 1)) n++; if (full) for (const f of L) if (!f.gone && !(f.push > 0) && far(f, s) < 112) { f.wind = 0; shove(f, s, 420); } if (n > 2) speak(s, `${n} with one blow. The ground is still shaking!`); if (!H2.length) s.combo = 0; return; }
        if (s.lost || s.wait) return; const was = s.lift; s.lift += dt * Math.sqrt(s.lv.pace); if (was < axe.FULL && s.lift >= axe.FULL) tell(s, 'knot'); if (s.lift > axe.TIRED) { s.lift = 0; s.lost = true; s.wait = 0.7; tell(s, 'miss'); speak(s, 'Your arms gave out. Do not hold it up there for ever.'); s.combo = 0; }
    },
    progress: (s) => clamp(s.felled * 2 / s.total, 0, 1),
};

/* ---- Brawling: pad work, left and right --------------------------------------------------------- */
export const makeBoxing = (id) => {
const brawling = {
    make(o) {
        const s = base(id, o), r = s.rng; Object.assign(s, { sets: [], set: -1, n: 0, rest: 1.4, up: 0, punch: null, flurry: 0, wait: 0, next: null }); const long = [2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 8]; for (const [k, len] of long.entries()) { let side = r() < 0.5 ? -1 : 1; s.sets.push(Array.from({ length: len }, (_, n) => { if (n && r() < (k < 2 ? 1 : 0.68)) side = -side; const swing = k > 2 && n > 0 && r() < 0.2; return { side, swing, low: r() < 0.35, r: r() }; })); } s.total = long.reduce((a, b) => a + b, 0) + 10; return s;
    },
    now: (s) => (s.rest > 0 || s.flurry ? null : s.sets[s.set]?.[s.n]), time: (s) => lerp(1.5, 0.95, clamp(s.set / 10, 0, 1)) / s.lv.pace * Math.sqrt(s.lv.room),
    step(s, dt, i) {
        s.wait = Math.max(0, s.wait - dt); let side = 0; if (i.hit) side = i.x < s.W / 2 ? -1 : 1; else if (i.turn && i.turn !== s.turned) side = i.turn; s.turned = i.turn; if (i.press) s.held = 0; if (i.hold) { s.held = (s.held || 0) + dt; if (s.held >= 0.2 && !s.right) { s.right = true; side = 1; } } else if (i.letGo) { if (!s.right) side = -1; s.right = false; }
        if (s.flurry > 0) { s.flurry -= dt; if (side && side !== s.lastSide) { s.lastSide = side; s.punch = { at: s.t, side, ok: true }; s.count++; if (s.count <= 30) { s.score += 10; } if (s.count % 3 === 0 && s.count <= 30) gain(s, 10); tell(s, 'strike', { x: s.W / 2 + side * 96, y: 250, n: 10 }); } else if (side) { s.punch = { at: s.t, side, ok: false }; tell(s, 'miss'); } if (s.flurry <= 0) { s.over = 'done'; speak(s, `${s.count} hits! Shake out your hands.`); } return; }
        if (s.rest > 0) { s.rest -= dt; if (s.rest <= 0) { s.set++; s.n = 0; s.up = s.t; s.clean = true; if (s.set >= s.sets.length) { s.flurry = 6; s.count = 0; s.lastSide = 0; speak(s, 'Last one: left, right, left, right, as fast as you can!'); tell(s, 'lesson'); return; } if (s.set === 0) speak(s, 'Hands up. Hit the pad I show you: left, right!'); if (s.set === 3) speak(s, 'When a red pad swings at you, slip to the other side!'); tell(s, 'portal'); } return; }
        const P = brawling.now(s); if (!P) return; const on = () => { s.n++; s.up = s.t; if (s.n >= s.sets[s.set].length) { s.rest = 0.85 / Math.sqrt(s.lv.pace); if (s.clean) { s.score += 10 * s.sets[s.set].length; tell(s, 'made'); speak(s, ['Good. Again!', 'Clean combination!', 'Nice and sharp.', 'That is how you do it!'][s.set % 4]); } } };
        if (side && !s.wait) { const right = P.swing ? -P.side : P.side; s.wait = 0.07; s.punch = { at: s.t, side, ok: side === right, slip: P.swing && side === right, low: P.low }; if (side === right) { const quick = s.t - s.up < 0.45; tell(s, P.swing ? 'guard' : quick ? 'perfect' : 'strike', { x: s.W / 2 + P.side * 96, y: P.low ? 300 : 210, n: gain(s, quick ? 15 : 10) }); on(); } else { s.clean = false; tell(s, 'oops', { x: s.W / 2 + side * 96, y: 250 }); if (P.swing) s.hurtAt = s.t; slip(s, P.swing ? 'Right into it! Slip away from the red pad.' : side < 0 ? 'That was your left. I showed you the right.' : 'That was your right. I showed you the left.'); on(); } return; }
        if (s.t - s.up > brawling.time(s)) { s.clean = false; tell(s, 'miss'); if (P.swing) s.hurtAt = s.t; slip(s, P.swing ? 'It got you. Slip to the other side!' : 'Too slow. Do not think, hit!'); on(); }
    },
    progress: (s) => clamp((s.set + (s.flurry ? 0 : s.n / (s.sets[s.set]?.length || 1))) / (s.sets.length + 1), 0, 1),
};
    return brawling;
};
/** Longer strokes become curves (Catmull-Rom); short ones stay straight, with their corners. */
const smooth = (l) => { if (l.length < 4 || l.length > 12) return l; const out = [l[0]]; for (let i = 0; i < l.length - 1; i++) { const a = l[Math.max(0, i - 1)], b = l[i], c = l[i + 1], d = l[Math.min(l.length - 1, i + 2)]; for (let k = 1; k <= 8; k++) { const t = k / 8, f = (n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t); out.push([f(0), f(1)]); } } return out; };
/* ---- Hero's Relic: the Crest itself --------------------------------------------------------------- */
export const relic = {
    make(o) {
        const s = base('relic', o); s.crest = CRESTS[o.crest] ? o.crest : 'flame'; const [, col, own] = CRESTS[s.crest], real = o.lines?.length ? o.lines : null, raw = real || own, wide = s.W > 760, R = Math.min(172, s.W * 0.33); Object.assign(s, { col, R, cx: s.W / 2, cy: 284, mode: 'rest', rest: 1.3, round: -1, k: 0, d: 0, flare: 0, charge: 0, tries: 0, wide, spent: 0 });
        s.strokes = raw.map(l => { const P = (real ? l : smooth(l)).map(([x, y]) => [s.cx + x * R, s.cy + y * R]), out = [[...P[0], 0]]; let len = 0; for (let i = 1; i < P.length; i++) { const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), m = Math.max(1, Math.ceil(L / 7)); for (let k = 1; k <= m; k++) out.push([lerp(P[i - 1][0], P[i][0], k / m), lerp(P[i - 1][1], P[i][1], k / m), len + L * k / m]); len += L; } return { P: out, len }; });
        // The small lines of a real Crest are not traced: they light up with the others.
        const n = real ? Math.max(1, Math.min(8, s.strokes.filter(q => q.len > R * 0.4).length)) : s.strokes.length, a = Math.ceil(n / 3), b = Math.ceil(n * 2 / 3), all = [...Array(n).keys()]; s.rounds = [all.slice(0, a), all.slice(a, b), all.slice(b), all].filter(l => l.length); s.main = n; s.total = s.rounds.flat().length + s.rounds.length; return s;
    },
    spot(s, k = s.k, d = s.d) { const q = s.strokes[s.rounds[s.round][k]]; if (!q) return { x: s.cx, y: s.cy }; const i = q.P.findIndex(p => p[2] >= d), p = q.P[i < 0 ? q.P.length - 1 : i]; return { x: p[0], y: p[1] }; },
    /** With one button: hold on the bright parts, let go on the dark ones. */
    bright: (d, len) => { const n = Math.max(1, Math.round(len / 190)), u = d / len * n % 1; return u < 0.66 || d > len - 4; },
    step(s, dt, i) {
        if (i.press) s.keys = true; else if (i.hit || i.moved) s.keys = false; s.flash = Math.max(0, (s.flash || 0) - dt);
        if (s.mode === 'rest') { s.rest -= dt; if (s.rest > 0) return; if (++s.round >= s.rounds.length) { s.over = 'done'; s.round--; return; } s.k = 0; s.d = 0; s.tries = 0; s.mode = 'trace'; s.wait = 0; s.moving = false; tell(s, 'lesson'); speak(s, s.round === 0 ? 'Your Crest is in your blood. Follow its light, and it will answer.' : s.round === s.rounds.length - 1 ? 'Now the whole Crest, from beginning to end.' : 'It remembers you. Go on, the next part.'); return; }
        if (s.mode === 'trace') {
            const q = s.strokes[s.rounds[s.round][s.k]], p = relic.spot(s), beat = Math.max(0, Math.sin(s.t * 3.4)); s.beat = beat; const by = Math.hypot(i.x - p.x, i.y - p.y), held = i.over && (i.down || !s.touched); if (i.hit) s.touched = false; const near = !s.keys && i.over && by < 50 * Math.sqrt(s.lv.room), bright = relic.bright(s.d, q.len); void held;
            if (!s.moving) { s.wait += dt; if (near || (s.keys && i.hold)) { s.moving = true; s.edge = s.t; s.was = true; } else if (s.wait > 7) { s.wait = 0; s.tries = 3; s.flare = 1; } else return; }
            if (bright !== s.was) { s.was = bright; s.edge = s.t; } const good = s.keys ? i.hold === bright || s.t - s.edge < 0.26 * s.lv.room : near; s.sync = good; s.d += (good ? 1 : 0.3) * (205 + 130 * beat) * Math.min(1.1, s.lv.pace) * dt; s.flare = clamp(s.flare + (good ? -0.5 : 1.15 * s.lv.pace / Math.sqrt(s.lv.room)) * dt, 0, 1);
            if (s.flare >= 1) { s.flare = 0.2; s.d = 0; s.moving = false; s.wait = 0; s.tries++; s.hurtAt = s.t; tell(s, 'hurt', { x: p.x, y: p.y }); slip(s, 'It flared up. Breathe, and stay with the light.'); if (s.tries >= 3) { s.tries = 0; relic.on(s); } return; }
            if (s.d >= q.len) { s.tries = 0; tell(s, 'perfect', { x: p.x, y: p.y, n: gain(s, 25) }); relic.on(s); } return;
        }
        if (s.mode === 'charge') {
            const on = i.down || i.hold; if (!on && !s.charge) { s.wait += dt; if (s.wait > 9) { s.mode = 'strike'; s.power = 0; s.at = s.t; slip(s, 'You let the moment pass.'); } return; } s.crack = clamp((s.charge - s.burst + 0.3 * s.lv.room) / (0.3 * s.lv.room), 0, 1);
            if (on) { s.charge += 0.4 * s.lv.pace * dt; if (s.charge >= s.burst) { s.mode = 'strike'; s.power = 0; s.at = s.t; s.hurtAt = s.t; tell(s, 'hurt', { x: s.cx, y: s.cy }); slip(s, 'Too much! When the sign cracks, let go.'); } return; }
            if (s.charge < 0.18) { s.charge = 0; return; } s.power = clamp(s.charge / 1.05, 0.1, 1); s.mode = 'strike'; s.at = s.t; s.fallen = Math.round(10 * s.power); s.score += s.fallen * 10; const n = gain(s, 20); tell(s, 'counter', { x: s.cx, y: s.cy, n }); speak(s, s.fallen > 9 ? 'All ten! The Relic is yours, body and soul.' : s.fallen > 6 ? `${s.fallen} of ten. That was a real awakening.` : `${s.fallen} of ten. Hold it longer, until the sign begins to crack.`); return;
        }
        if (s.mode === 'strike' && s.t - s.at > 2.1) { s.mode = 'rest'; s.rest = 0.5; s.charge = 0; s.crack = 0; }
    },
    on(s) { s.d = 0; s.k++; s.moving = false; s.wait = 0; s.flare *= 0.4; if (s.k < s.rounds[s.round].length) return; s.mode = 'charge'; s.charge = 0; s.crack = 0; s.wait = 0; s.burst = 0.85 + s.rng() * 0.45; tell(s, 'made', { x: s.cx, y: s.cy }); speak(s, 'It is awake! Hold to gather its power, and let go before the sign breaks.'); },
    progress: (s) => clamp((s.round + (s.mode === 'trace' ? s.k / s.rounds[s.round].length * 0.8 : s.mode === 'charge' ? 0.8 : 1)) / s.rounds.length, 0, 1),
};
export { nearest, far, zone };
