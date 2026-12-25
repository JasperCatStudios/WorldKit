import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
/**
 * Two ideas for the lance. In both the feet matter as much as the thrust: the lance has a red shaft, a green middle and a blue tip, and where you
 * stand decides which part lands. Moving: the mouse leads and a click thrusts; on a phone drag anywhere to walk and tap to thrust.
 */
export const PART = [0, 92, 146, 206]; const TAU = Math.PI * 2, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), dirTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const reach = (s) => { const w = (s.lv.room - 1) * 16; return [0, PART[1] - w, PART[2] - w, PART[3] + w]; };
export const zoneAt = (s, d) => { const P = reach(s); return d < P[1] ? 0 : d < P[2] ? 1 : d <= P[3] ? 2 : -1; };
/** Reads the hands: which way to walk (a vector up to 1) and whether to thrust. */
function hands(s, i, dt) {
    let vx = 0, vy = 0, thrust = false; if (i.finger) s.hover = undefined; else if (i.moved && !i.down && !i.hit) s.hover = s.t; if (i.hit) { s.keys = false; s.from = { x: i.x, y: i.y, at: s.t }; s.walked = false; s.mouse = s.hover !== undefined; if (s.mouse) thrust = true; }
    if (i.press) { s.keys = true; s.held = 0; } if (i.hold) s.held += dt; if (s.keys) return { vx, vy, thrust: i.letGo && s.held < 0.2, hold: i.hold && s.held >= 0.2 };
    if (s.hover !== undefined && s.mouse !== false && i.over) { const d = Math.hypot(i.x - s.x, i.y - s.y); if (d > 10) { const k = Math.min(1, d / 50); vx = (i.x - s.x) / d * k; vy = (i.y - s.y) / d * k; } }
    else if (i.down && s.from) { const dx = i.x - s.from.x, dy = i.y - s.from.y, d = Math.hypot(dx, dy); if (d > 12) { s.walked = true; const k = Math.min(1, d / 46); vx = dx / d * k; vy = dy / d * k; } s.stick = { x: s.from.x, y: s.from.y, dx, dy }; }
    else if (s.from) { if (!s.walked && s.t - s.from.at < 0.35) thrust = true; s.from = null; s.stick = null; }
    return { vx, vy, thrust, hold: false };
}
const walk = (s, vx, vy, v, dt) => { s.x = clamp(s.x + vx * v * dt, 36, s.W - 36); s.y = clamp(s.y + vy * v * dt, 104, H - 30); s.pace += Math.hypot(vx, vy) * v * dt; };
const push = (f, from, v) => { const d = gap(f, from) || 1; f.push = 0.28; f.px = (f.x - from.x) / d * v; f.py = (f.y - from.y) / d * v; };

/* ---- 1: Dance of Distance ------------------------------------------------------------------------ */
export const dance = {
    make(o) { const s = base('dance', o); Object.assign(s, { x: s.W / 2, y: 330, aim: 0, foes: [], wave: -1, rest: 1, wait: 0, pace: 0, hurtAt: -9, spin: 1, sizes: ['b', 'bb', 'bbb', 'bsb', 'wbb', 'bbbb', 'swsb', 'bbbbb', 'wbwb', 'bsbwb', 'T'] }); s.foesAll = s.sizes.join('').length - 1; s.total = s.foesAll * 2 + 8; return s; },
    live: (s) => s.foes.filter(f => !f.gone && s.t > f.at + 0.3), goal: (s) => [...dance.live(s)].sort((a, b) => gap(a, s) - gap(b, s))[0],
    /** Who a thrust along angle a would reach, nearest first. */
    line(s, a) { const P = reach(s); return dance.live(s).map(f => { const dx = f.x - s.x, dy = f.y - s.y; return { f, u: dx * Math.cos(a) + dy * Math.sin(a), v: Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) }; }).filter(q => q.u > 0 && q.u < P[3] + 95 && q.v < 30 * Math.sqrt(s.lv.room)).sort((p, q) => p.u - q.u); },
    /** For one button: give ground, stay out of the corners, come back when they are far. */
    drift(s, hold) {
        const g = dance.goal(s); if (!g) { const d = Math.hypot(s.W / 2 - s.x, 320 - s.y); return d > 20 ? [(s.W / 2 - s.x) / d * 0.6, (320 - s.y) / d * 0.6] : [0, 0]; } const d = gap(g, s), a = dirTo(g, s), T = g.kind === 'T'; if (hold) { if (s.t - (s.circled ?? -9) > 0.25) { const c = wrapA(dirTo(s, { x: s.W / 2, y: 320 }) - a); s.spin = Math.abs(c) < 0.05 ? s.spin : Math.sign(c); if (T && g.state === 'aim') { const v = (s.y - g.y) * Math.cos(g.lane) - (s.x - g.x) * Math.sin(g.lane); if (Math.abs(v) > 10) s.spin = Math.sign(v); const nx = s.x + Math.cos(a + 1.57 * s.spin) * 60, ny = s.y + Math.sin(a + 1.57 * s.spin) * 60; if (nx < 36 || nx > s.W - 36 || ny < 104 || ny > H - 30) s.spin = -s.spin; } } s.circled = s.t; const w = d > 210 ? 1.75 : 1.5; return [Math.cos(a + w * s.spin), Math.sin(a + w * s.spin)]; }
        const want = 182; let k = clamp((want - d) / 26, -1, 1); if (g.push > 0) k = Math.min(0, k); if (T && g.state === 'aim') k = 0; let vx = Math.cos(a) * k, vy = Math.sin(a) * k; const e = 74, wx = s.x < e ? 1 : s.x > s.W - e ? -1 : 0, wy = s.y < 104 + e ? 1 : s.y > H - 30 - e ? -1 : 0; if ((wx || wy) && k > 0) { const side = Math.sign(wrapA(dirTo(s, { x: s.W / 2, y: 320 }) - a)) || 1; vx = Math.cos(a + side * 1.45); vy = Math.sin(a + side * 1.45); } return [vx, vy];
    },
    step(s, dt, i) {
        const p = s.lv.pace, h = hands(s, i, dt); s.wait = Math.max(0, s.wait - dt); if (s.t > 175) s.over ||= 'done';
        if (!s.foes.some(f => !f.gone)) { s.rest -= dt; if (s.rest <= 0) { if (++s.wave >= s.sizes.length) { s.over ||= 'done'; return; } s.rest = 0.9; const w = [...s.sizes[s.wave]], side = s.x > s.W / 2 ? Math.PI : 0, a0 = side + (s.rng() - 0.5) * 0.7; s.foes = w.map((k, n) => { const a = a0 + (n - (w.length - 1) / 2) * 0.5 + (s.wave > 5 && n % 3 === 2 ? Math.PI : 0); return { kind: k, x: clamp(s.x + Math.cos(a) * s.W * 0.62, 40, s.W - 40), y: clamp(320 + Math.sin(a) * 260, 118, H - 36), at: s.t + n * 0.2, wind: 0, push: 0, hp: k === 'w' ? 1 : k === 'T' ? 8 : 2, state: 'pace', st: 0, turn: s.rng() < 0.5 ? -1 : 1 }; }); tell(s, 'portal'); const say = { 0: 'Let them come. Step back until they stand at the tip, then thrust!', 1: 'Thrust, step back, thrust. Your feet do half the work.', 2: 'Circle until they stand in one line. One thrust, all of them.', 3: 'A shield only gives way to the tip.', 4: 'Wolves are quicker than you. Meet them at the tip.', 10: 'Now me. When I aim, step aside. Then I am open!' }[s.wave]; if (say) speak(s, say); } }
        /* the feet */
        let { vx, vy } = h; if (s.keys) [vx, vy] = dance.drift(s, h.hold); else if (i.turn) { vx = i.turn; } if (s.lunge > 0) { s.lunge -= dt; vx = Math.cos(s.aim) * 1.5; vy = Math.sin(s.aim) * 1.5; } else if (s.wait > 0.12) { vx *= 0.35; vy *= 0.35; } walk(s, vx, vy, 172, dt); s.vx = vx; const g = dance.goal(s); if (g && !(s.lunge > 0)) s.aim += clamp(wrapA(dirTo(s, g) - s.aim), -8 * dt, 8 * dt);
        /* the thrust: forward, with a step */
        if (h.thrust && !s.wait) {
            s.wait = 0.4; s.lunge = 0.11; s.thrust = { at: s.t, a: s.aim }; let n = 0, tip = false; const L = dance.line(s, s.aim), P = reach(s);
            for (const { f, u } of L) { let z = zoneAt(s, u); if (z < 0) { if (!tip || u > P[3] + 95) break; z = 2; } if (z === 2) tip = true; if (s.t < f.open) z = 2; f.hitAt = s.t; f.zone = z; s.mark = { z, at: s.t }; const at = { x: f.x, y: f.y - 30 };
                if (z === 0 || (z === 1 && f.kind === 's')) { push(f, s, z ? 230 : 460); s.combo = z ? s.combo : 0; tell(s, 'clash', at); if (!z && !s.saidRed) { s.saidRed = true; speak(s, 'That was only the shaft. More distance!'); } continue; }
                const dmg = f.kind === 'T' ? (s.t < f.open ? 2 : 0) : z; if (f.kind === 'T') { if (!dmg) { tell(s, 'guard', at); f.zone = undefined; f.hitAt = -9; f.parried = s.t; if (f.state === 'pace') f.st = Math.max(f.st, 1.1 / p); if (!s.saidParry) { s.saidParry = true; speak(s, 'Parried. Make me miss first, then strike!'); } continue; } const d2 = Math.min(dmg, f.hp); f.hp -= d2; const was = s.good; const q = gain(s, 20 * d2); s.good = was + d2; tell(s, d2 > 1 ? 'counter' : 'strike', { ...at, n: q }); push(f, s, 300); f.open = 0; f.state = 'pace'; f.st = 0; if (f.hp <= 0) { f.gone = s.t; f.yield = true; n++; tell(s, 'made'); speak(s, 'Enough! You own the distance now.'); } continue; }
                f.hp -= dmg; if (f.hp > 0) { push(f, s, 230); tell(s, 'strike', at); continue; } n++; f.gone = s.t; f.dir = s.aim; if (z === 2) s.good++; tell(s, z === 2 ? 'perfect' : 'strike', { ...at, n: gain(s, (z === 2 ? 20 : 8) * n) }); }
            s.thrust.tip = tip; if (n > 1) { s.score += n * 20; speak(s, `${n} in one line. That is the dance!`); } if (!L.length) { s.combo = 0; tell(s, 'miss'); }
        }
        /* the others */
        const L = dance.live(s); for (const f of L) {
            if (f.push > 0) { f.push -= dt; f.x = clamp(f.x + f.px * dt, 28, s.W - 28); f.y = clamp(f.y + f.py * dt, 96, H - 22); f.wind = 0; continue; } if (s.t < f.open) { f.wind = 0; continue; } const d = gap(f, s) || 1, a = dirTo(f, s);
            if (f.kind === 'T') { dance.duel(s, f, d, a, dt); continue; }
            if (f.wind > 0) { f.wind += dt; if (f.wind > 0.7 / p) { f.wind = 0; f.swung = s.t; if (d < 96) { s.hurtAt = s.t; tell(s, 'hurt', { x: s.x, y: s.y - 30 }); slip(s, 'Too close. Give ground before they swing!'); push(f, s, 380); } else { f.open = s.t + 1.5 * s.lv.room; s.score += 10; tell(s, 'guard', { x: f.x, y: f.y - 30 }); if (!s.saidOpen) { s.saidOpen = true; speak(s, 'They missed you. Now they are wide open!'); } } } continue; }
            if (d < 74) { f.wind = 0.01; continue; } const v = (f.kind === 'w' ? 118 : f.kind === 's' ? 54 : 66) * p; f.x += Math.cos(a) * v * dt; f.y += Math.sin(a) * v * dt; for (const q of L) if (q !== f) { const e = gap(f, q); if (e < 40) { f.x += (f.x - q.x || 1) / (e || 1) * 46 * dt; f.y += (f.y - q.y) / (e || 1) * 46 * dt; } }
        } s.foes = s.foes.filter(f => !f.gone || s.t - f.gone < 1.4);
    },
    /** The teacher keeps the distance too: circles, aims along a lane, thrusts through it, and is open after a miss. */
    duel(s, f, d, a, dt) {
        const p = s.lv.pace; f.st += dt; if (f.state === 'pace') { const k = clamp((d - 205) / 30, -1, 1); f.x = clamp(f.x + (Math.cos(a) * k + Math.cos(a + 1.57 * f.turn) * 0.5) * 112 * p * dt, 40, s.W - 40); f.y = clamp(f.y + (Math.sin(a) * k + Math.sin(a + 1.57 * f.turn) * 0.5) * 112 * p * dt, 118, H - 36); f.aim = a; if (f.st > 1.5 / p && d < 270) { f.state = 'aim'; f.st = 0; f.lane = a; if (s.rng() < 0.4) f.turn = -f.turn; tell(s, 'move'); } }
        else if (f.state === 'aim') { if (f.st < 0.4) f.lane += clamp(wrapA(a - f.lane), -2 * dt, 2 * dt); f.aim = f.lane; if (f.st > 1.05 / p) { f.state = 'out'; f.st = 0; f.swung = s.t; tell(s, 'jump'); const dx = s.x - f.x, dy = s.y - f.y, u = dx * Math.cos(f.lane) + dy * Math.sin(f.lane), v = Math.abs(dy * Math.cos(f.lane) - dx * Math.sin(f.lane)); if (u > 0 && u < 300 && v < 36) { s.hurtAt = s.t; tell(s, 'hurt', { x: s.x, y: s.y - 30 }); slip(s, 'Step aside when I aim. Do not run straight back!'); f.state = 'pace'; } else { f.open = s.t + 1.7 * s.lv.room; tell(s, 'guard', { x: f.x, y: f.y - 30 }); } } }
        else if (f.st > 0.1) { f.state = 'pace'; f.st = 0; }
    },
    progress: (s) => clamp((s.wave + (s.foes.length && s.foes.every(f => f.gone) ? 1 : 0)) / s.sizes.length, 0, 1),
};

/* ---- 4: Lance Kata ------------------------------------------------------------------------------- */
/** S step, B step back, T thrust, U turn and thrust behind you. */
export const FORMS = ['ST', 'SST', 'SBT', 'STU', 'SSBT', 'SUST', 'SBTUST', 'STBTSUSST'];
export const kata = {
    make(o) {
        const s = base('kata', o), r = s.rng; Object.assign(s, { x: s.W / 2, y: 330, aim: 0, pace: 0, form: -1, n: 0, rest: 1.4, wait: 0, forms: [], hurtAt: -9, shadow: { x: s.W / 2, y: 330 } }); const inside = (p, m = 60) => p.x > m && p.x < s.W - m && p.y > 116 + (m > 50 ? 24 : 0) && p.y < H - 48, MID = 176; s.total = 0;
        for (const f of FORMS) { const L = []; let at = { x: s.W / 2 + (r() - 0.5) * 80, y: 330 }, face = r() < 0.5 ? 0 : Math.PI; const next = (from, a, d) => { for (let k = 0; k < 40; k++) { const q = a + (k ? (r() - 0.5) * (0.6 + k * 0.16) : 0), p = { x: from.x + Math.cos(q) * d, y: from.y + Math.sin(q) * d * 0.9 }; if (inside(p)) return { p, a: q }; } const q = dirTo(from, { x: s.W / 2, y: 320 }); return { p: { x: from.x + Math.cos(q) * d * 0.6, y: from.y + Math.sin(q) * d * 0.6 }, a: q }; };
            const dummy = (from, a) => { for (let k = 0; k < 60; k++) { const q = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.11, p = { x: from.x + Math.cos(q) * MID, y: from.y + Math.sin(q) * MID }; if (inside(p, 30)) return { p, a: q }; } return { p: { x: from.x + (from.x < s.W / 2 ? MID : -MID), y: from.y }, a: from.x < s.W / 2 ? 0 : Math.PI }; };
            for (const c of f) { if (c === 'S' || c === 'B') { const q = next(at, c === 'S' ? face + (r() - 0.5) * 1.3 : face + Math.PI, c === 'S' ? 118 : 92); at = q.p; if (c === 'S') face = q.a; L.push({ c, ...at }); s.total++; } else { const q = dummy(at, c === 'U' ? face + Math.PI : face); face = q.a; L.push({ c, x: at.x, y: at.y, dx: q.p.x, dy: q.p.y }); s.total += 2; } } s.forms.push(L); } return s;
    },
    now: (s) => (s.rest > 0 ? null : s.forms[s.form]?.[s.n]), time: (s, q) => (q.c === 'S' || q.c === 'B' ? 2.1 : 2.5) * (s.keys ? 1.35 : 1) / s.lv.pace * Math.sqrt(s.lv.room),
    target: (q) => (q.dx === undefined ? null : { x: q.dx, y: q.dy }),
    next(s) { s.n++; s.at = s.t; const F = s.forms[s.form]; if (s.n < F.length) return; s.rest = 1.2; if (s.clean) { s.score += 20 * F.length; tell(s, 'made'); speak(s, ['Good. Again, a little further.', 'Light feet. Good.', 'Like water. Go on!', 'Every step in its place.'][s.form % 4]); } },
    step(s, dt, i) {
        const h = hands(s, i, dt); s.wait = Math.max(0, s.wait - dt); if (s.rest > 0) { s.rest -= dt; if (s.rest <= 0) { if (++s.form >= s.forms.length) { s.form--; s.over = 'done'; s.rest = 9; return; } s.n = 0; s.at = s.t; s.clean = true; tell(s, 'lesson'); const say = { 0: 'Do as my shadow does. Step onto the mark, then thrust.', 2: 'One step back is not a retreat. It gives the lance room.', 3: 'Turn! There is always somebody behind you.', 7: 'The whole form, from beginning to end.' }[s.form]; if (say) speak(s, say); } }
        const q = kata.now(s), D = q && kata.target(q); let { vx, vy } = h; if (s.keys) { vx = vy = 0; if (h.hold && q) { const a = s.leg ??= dirTo(s, q); vx = Math.cos(a) * 0.82; vy = Math.sin(a) * 0.82; } else s.leg = undefined; } else if (i.turn) vx = i.turn; if (s.wait > 0.14) { vx *= 0.2; vy *= 0.2; } walk(s, vx, vy, 185, dt); s.vx = vx;
        const S = s.shadow; if (q) { S.x += (q.x - S.x) * Math.min(1, dt * 7); S.y += (q.y - S.y) * Math.min(1, dt * 7); } const want = D ? dirTo(s, D) : Math.hypot(vx, vy) > 0.2 ? Math.atan2(vy, vx) : s.aim; s.aim += clamp(wrapA(want - s.aim), -11 * dt, 11 * dt); if (!q) return;
        if (!D) { const near = gap(s, q); if (near < 26 * Math.sqrt(s.lv.room) && (!s.keys || !h.hold || near < 7)) { const n = gain(s, 5); tell(s, 'mote', { x: q.x, y: q.y, n }); s.stamp = { x: q.x, y: q.y, at: s.t }; s.leg = undefined; kata.next(s); return; } }
        else if (h.thrust && !s.wait) { s.wait = 0.36; const d = gap(s, D), z = zoneAt(s, d), a = dirTo(s, D); s.aim = a; s.thrust = { at: s.t, a, tip: z === 2 }; if (z < 0) { tell(s, 'miss'); s.combo = 0; if (!s.saidFar) { s.saidFar = true; speak(s, 'Out of reach. Stand on the mark.'); } return; } s.mark = { z, at: s.t }; s.struck = { ...D, at: s.t, a, z }; const at = { x: D.x, y: D.y - 30 }; if (z) { if (z === 2) s.good++; tell(s, z === 2 ? 'perfect' : 'strike', { ...at, n: gain(s, z === 2 ? 25 : 10) }); if (z < 2) s.clean = false; } else { s.clean = false; tell(s, 'clash', at); slip(s, 'That was the shaft. Stand further away.'); } kata.next(s); return; }
        if (s.t - s.at > kata.time(s, q)) { s.clean = false; s.hurtAt = s.t; tell(s, 'miss'); slip(s, D ? 'Thrust when your feet are set.' : 'Follow my shadow, do not lose it.'); kata.next(s); }
    },
    progress: (s) => clamp((s.form + (s.rest > 0 && s.form >= 0 ? 1 : s.n / (s.forms[s.form]?.length || 1))) / s.forms.length, 0, 1),
};
