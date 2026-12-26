import { GOLD, MINT, BAD, TAU, clamp, mean, near, mix, smooth, straight, track } from './bench.js';

/**
 * Sealing Tags on the bench (fork): a paper charm. Four things to do, each its own little game:
 *   grind    rub the ink stick round the stone until the ink is as dark as the sample
 *   write    write the sign with a brush, stroke by stroke: the brush leaves what the hand really did
 *   ward     the spirit energy leaks out of the wet ink: catch it before it leaves the paper
 *   stamp    the seal sways over its place: press when it is right, hold until the print is even, and lift
 * Used by bench.js. Nothing here pays or says anything to a partner.
 */
const s = (...pts) => ({ pts });          // a stroke with straight sides
const c = (...pts) => ({ pts, curve: true });
/** The signs, as strokes in the order they are written; 0 to 1 across and down. */
const SIGNS = {
    stop: [s([0.52, 0.1], [0.52, 0.84]), s([0.54, 0.44], [0.84, 0.44]), s([0.26, 0.42], [0.26, 0.84]), s([0.06, 0.87], [0.95, 0.87])],
    call: [c([0.16, 0.16], [0.42, 0.09], [0.66, 0.2], [0.44, 0.36], [0.2, 0.55], [0.3, 0.8], [0.62, 0.86], [0.86, 0.68], [0.76, 0.46], [0.54, 0.5], [0.5, 0.66], [0.62, 0.7])],
    bind: [s([0.12, 0.2], [0.88, 0.2]), s([0.24, 0.35], [0.24, 0.6]), s([0.24, 0.35], [0.76, 0.35], [0.76, 0.6]), s([0.26, 0.59], [0.74, 0.59]), s([0.5, 0.03], [0.5, 0.97]), c([0.46, 0.62], [0.32, 0.77], [0.08, 0.91]), c([0.54, 0.62], [0.68, 0.76], [0.93, 0.91])],
    ward: [s([0.24, 0.05], [0.24, 0.45]), s([0.24, 0.05], [0.76, 0.05], [0.76, 0.45]), s([0.5, 0.06], [0.5, 0.44]), s([0.26, 0.25], [0.74, 0.25]), s([0.26, 0.45], [0.74, 0.45]), c([0.48, 0.49], [0.34, 0.62], [0.05, 0.73]), c([0.52, 0.49], [0.68, 0.62], [0.96, 0.73]), c([0.38, 0.68], [0.36, 0.84], [0.22, 0.98]), s([0.64, 0.68], [0.64, 0.99])],
};
const SIGN_OF = { 'plain-ward-tag': 'stop', 'calling-tag': 'call', 'binding-tag': 'bind', 'barrier-seal': 'ward' };
const PAPER = { x: 17, y: 3, w: 66, h: 94 };
const place = ([x, y]) => [50 + (x - 0.5) * 54, 40 + (y - 0.5) * 54];
const boxes = (n) => (n === 1 ? [[50, 84]] : n === 2 ? [[41, 84], [59, 84]] : [[34, 84], [50, 84], [66, 84]]);

/** The desk seen from above, with a lamp on it. */
function desk(b) {
    const { p, cx, view: v } = b; const g = cx.createLinearGradient(v.l, 0, v.r, 0); g.addColorStop(0, '#3a2320'); g.addColorStop(0.5, '#6b4334'); g.addColorStop(1, '#3a2320'); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
    for (let y = Math.floor(v.t / 11) * 11; y < v.b; y += 11) { p.box(v.l, y, v.r - v.l, 0.5, 0, '#0003'); p.line([[v.l, y + 4], [v.l + (v.r - v.l) * 0.4, y + 5.4], [v.r, y + 3.6]], 0.25, '#00000026'); }
    const lamp = cx.createRadialGradient(50, 40, 8, 50, 46, 88); lamp.addColorStop(0, '#ffd89a40'); lamp.addColorStop(1, '#0b050a90'); cx.fillStyle = lamp; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
}
/** What lies beside the paper where there is room: the brush rest and the ink stone. */
function beside(b, G) {
    const { p, view: v } = b; if (v.r < 104) return; const x = Math.min(112, v.r - 12);
    p.box(x - 10, 56, 21, 30, 3, '#17151b'); p.box(x - 9, 55, 19, 29, 3, '#34323d'); p.box(x - 7, 57, 15, 19, 6, '#1b1a22'); p.oval(x + 0.5, 66, 6.4, 7.6, G.ink); p.oval(x - 1.6, 63, 2, 1.2, '#ffffff30');
    const l = Math.max(-12, v.l + 12); p.box(l - 9, 20, 18, 40, 2, '#0003'); for (const [y, col] of [[24, '#a3413a'], [33, '#c9a35c'], [42, '#5b7d6a'], [51, '#7a6aa8']]) { p.box(l - 8, y, 16, 6, 3, col); p.box(l - 8, y, 16, 1.6, 0.8, '#ffffff30'); }
}
function paper(b, G, glow = 0) {
    const { p, cx } = b; const { x, y, w, h } = PAPER;
    if (glow) p.glow(G.spirit, 20 * glow); p.box(x, y, w, h, 1, '#0004'); p.plain(); p.box(x - 0.6, y - 0.8, w, h, 1, G.paper);
    cx.globalAlpha = 0.16; for (let i = 0; i < 26; i++) { const a = (i * 47.3) % w; const q = (i * 71.9) % h; p.line([[x + a, y + q], [x + Math.min(w - 1, a + 4 + i % 5), y + q + (i % 3) - 1]], 0.25, '#7a5f3a'); } cx.globalAlpha = 1;
    p.line([[x + 3, y + 3], [x + w - 4, y + 3], [x + w - 4, y + h - 5], [x + 3, y + h - 5]], 0.45, '#b3402d90', { close: true }); p.line([[x + 4.4, y + 4.4], [x + w - 5.4, y + 4.4], [x + w - 5.4, y + h - 6.4], [x + 4.4, y + h - 6.4]], 0.2, '#b3402d70', { close: true });
}
function written(b, G, { color = G.ink, glow = 0 } = {}) {
    const { p } = b;
    // The glow is one soft line under each stroke: a glow on every little piece would be far too slow on a phone.
    if (glow) { p.glow(G.spirit, 12 * glow); for (const k of G.strokes) p.line(k.pts.map(q => [q[0], q[1]]), 3.6, G.spirit); p.plain(); }
    for (const k of G.strokes) { for (const [x, y, r] of k.blobs || []) p.oval(x, y, r, r * 0.92, color); for (let i = 1; i < k.pts.length; i++) p.line([k.pts[i - 1], k.pts[i]].map(q => [q[0], q[1]]), (k.pts[i - 1][2] + k.pts[i][2]) / 2, color); }
}
function print(b, G, m) {
    const { p, cx } = b; const r = m.r; cx.save(); cx.translate(m.x, m.y); cx.rotate(m.a || 0); cx.globalAlpha = clamp(0.35 + m.v * 0.85); const red = '#c2321f';
    if (m.v > 0.95) { cx.globalAlpha = 0.35; p.box(-r - 1.4, -r - 1.2, r * 2 + 2.8, r * 2 + 2.6, 2, red); cx.globalAlpha = 1; }
    p.box(-r, -r, r * 2, r * 2, 1.2, red); p.line([[-r * 0.72, -r * 0.72], [r * 0.72, -r * 0.72], [r * 0.72, r * 0.72], [-r * 0.72, r * 0.72]], r * 0.12, G.paper, { close: true });
    p.line([[0, -r * 0.5], [0, r * 0.5]], r * 0.13, G.paper); p.line([[-r * 0.42, -r * 0.2], [r * 0.42, -r * 0.2]], r * 0.13, G.paper); p.line([[-r * 0.42, r * 0.22], [r * 0.42, r * 0.22]], r * 0.13, G.paper);
    if (m.v < 0.45) for (let i = 0; i < 8; i++) p.oval(((i * 37) % 17 / 8.5 - 1) * r * 0.8, ((i * 53) % 19 / 9.5 - 1) * r * 0.8, r * 0.17, r * 0.12, G.paper);
    cx.restore();
}

/* ------------------------------------------------------------------ 1. the ink */
function grind(b, G) {
    const mid = 0.76; const half = 0.075 * b.tol; const at = [50, 55];
    const S = { v: 0, a: -1, last: null, fast: 0, spill: 0, x: 65, y: 55, drops: 0, turning: 0 };
    const pale = '#aeb9c4'; const inkAt = (v) => mix(pale, G.ink, clamp(v * 1.05) ** 1.4);
    const worth = () => near(S.v - mid, half, half * 3.6) - S.spill * 0.1;
    const end = () => b.done(worth(), S.v < mid - half * 2.6 ? 'Rather watery' : S.v > mid + half * 2.6 ? 'Thick as mud' : '');
    return {
        S, so: worth, get button() { return !b.keys && S.v > 0.25 ? 'The ink is ready' : ''; }, next: end,
        start: () => b.say('Grind the ink until it is as dark as the sample.', b.keys ? 'Hold to grind. Let go when the marker is in the green.' : 'Rub the ink stick round and round on the stone. Then press "The ink is ready".'),
        tick(dt) {
            if (b.keys && b.held) { S.a += dt * 6 * b.pace; S.v += dt * 0.155 * b.pace; S.x = at[0] + Math.cos(S.a) * 15; S.y = at[1] + Math.sin(S.a) * 15; b.sound('grind'); S.turning = 1; }
            S.fast = Math.max(0, S.fast - dt * 26); S.turning = Math.max(0, S.turning - dt * 3);
            if (S.fast > 13) { S.fast = 0; S.spill += 1; b.sound('spill'); b.pop(50, 30, 'Splash! Slower', BAD); b.bits(S.x, S.y, G.ink, 14, 40); }
            if (S.v > 1.1) end();
        },
        down(x, y) { S.last = Math.atan2(y - at[1], x - at[0]); S.x = x; S.y = y; },
        move(x, y, down) { if (!down || S.last === null) return; const now = Math.atan2(y - at[1], x - at[0]); let d = now - S.last; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; S.last = now; const r = Math.hypot(x - at[0], y - at[1]); if (r < 3) return; d = clamp(Math.abs(d), 0, 0.9); S.a = now; const k = Math.min(1, 21 / r); S.x = at[0] + (x - at[0]) * k; S.y = at[1] + (y - at[1]) * k; S.v += d * 0.021; S.fast += d; if (d > 0.02) { b.sound('grind'); S.turning = 1; } },
        up() { S.last = null; }, release() { if (S.v > 0.42) end(); },
        paint(cx) {
            const { p } = b; desk(b);
            p.box(17, 14, 68, 80, 7, '#0005'); p.box(15, 11, 68, 80, 7, '#26242d'); p.box(16.4, 12, 65.2, 77, 6, '#3f3c49'); p.oval(50, 55, 27, 28, '#23212b'); p.oval(50, 55.6, 25, 26, inkAt(S.v));
            const swirl = (i) => { const a = S.a - i * 0.13; return [at[0] + Math.cos(a) * (15 + i * 0.16), at[1] + Math.sin(a) * (15 + i * 0.16)]; }; cx.globalAlpha = 0.25 + 0.4 * S.turning; p.line(Array.from({ length: 38 }, (_, i) => swirl(i)), 1.6, mix(inkAt(S.v), '#ffffff', 0.35)); cx.globalAlpha = 1; p.oval(41, 42, 7, 3, '#ffffff26', -0.5);
            // The sample above the well: the dark that is wanted, and the ink as it is now.
            p.box(24, 15.5, 52, 12, 1.4, '#f4ecd8'); p.box(27, 18, 22, 7, 3, inkAt(mid)); p.box(51, 18, 22, 7, 3, inkAt(S.v)); p.words('this dark', 38, 21.7, 3.2, '#fff'); p.words('yours', 62, 21.7, 3.2, '#fff');
            p.gauge(87, 22, 4.6, 64, clamp(S.v / 1.1), (mid - half) / 1.1, (mid + half) / 1.1);
            cx.save(); cx.translate(S.x, S.y); cx.rotate(0.35); p.box(-5.4, -21, 12, 25, 1.4, '#0005'); p.box(-6.4, -22, 12, 25, 1.4, '#17141b'); p.box(-5, -20.4, 9.2, 17, 1, '#2b2733'); p.words('墨', -0.4, -12, 7, GOLD, { halo: '' }); cx.restore();
        },
    };
}

/* ------------------------------------------------------------------ 2. the sign */
function write(b, G) {
    const lines = G.sign.map(k => { const pts = k.pts.map(place); return track(k.curve ? smooth(pts, 1) : straight(pts, 1)); });
    const S = { i: 0, d: 0, on: false, px: 0, py: 0, bx: 0, by: 0, off: [], stops: 0, still: 0, got: [], over: 0, wob: 0, strays: 0, blots: 0 };
    const now = () => lines[S.i]; const say = () => b.say(`Write stroke ${S.i + 1} of ${lines.length}.`, b.keys ? 'Hold to draw. Let go when the brush reaches the ring.' : `Put the brush on the gold dot and draw along the pale line to the ring, in one go. Don't stand still: the ink blots.`);
    const ink = () => (G.strokes[S.i] ||= { pts: [], blobs: [] });
    const lay = (x, y, w) => { const k = ink(); const l = k.pts[k.pts.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - y) > 0.5) k.pts.push([x, y, l ? l[2] + (w - l[2]) * 0.35 : w * 0.7]); };
    function finish(v) {
        v = clamp(v - S.stops * 0.1 - S.strays * 0.16 - S.blots * 0.12); S.got.push(v); S.on = false; const [x, y] = now().at(now().total); b.pop(x, y - 5, v > 0.85 ? 'Beautiful' : v > 0.55 ? 'Good' : 'Shaky', v > 0.85 ? GOLD : '#fff'); b.sound(v > 0.55 ? 'place' : 'thud'); b.buzz(10);
        S.i += 1; S.d = 0; S.off = []; S.stops = S.over = S.strays = S.blots = S.still = 0;
        if (S.i >= lines.length) { b.done(mean(S.got)); return; } say();
    }
    const worth = () => S.got.reduce((q, v) => q + v, 0) / lines.length;
    return {
        S, lines, start: say, so: worth,
        tick(dt) {
            const t = now(); if (!t || !S.on) return;
            if (b.keys) {
                const pace = clamp(t.total / 1.15, 15, 42) * b.pace; S.d += pace * dt; S.wob += dt; const over = S.d - t.total; const e = t.dir(Math.min(S.d, t.total)); const [x, y] = t.at(S.d); const w = Math.sin(S.wob * 7) * 0.35;
                S.bx = x + (over > 0 ? Math.cos(e) * over : 0) - Math.sin(e) * w; S.by = y + (over > 0 ? Math.sin(e) * over : 0) + Math.cos(e) * w; lay(S.bx, S.by, 4.4); b.sound('brush'); if (over > 9) finish(0.2); return;
            }
            const k = Math.min(1, dt * 16); const ox = S.bx; const oy = S.by; S.bx += (S.px - S.bx) * k; S.by += (S.py - S.by) * k; const v = Math.hypot(S.bx - ox, S.by - oy) / Math.max(dt, 1e-3);
            const q = t.near(S.bx, S.by, S.d - 1, 9); if (q.d > S.d) S.d = q.d; S.off.push(q.off);
            lay(S.bx, S.by, 5.4 - clamp(v / 70) * 2.6); if (v > 4) { S.still = 0; b.sound('brush'); } else S.still += dt * b.blot;
            if (S.still > 0.7) { const blobs = ink().blobs; const last = blobs[blobs.length - 1]; if (last && Math.hypot(last[0] - S.bx, last[1] - S.by) < 3) last[2] = Math.min(6, last[2] + dt * 3 * b.blot); else { blobs.push([S.bx, S.by, 3]); S.blots += 1; b.pop(S.bx, S.by - 6, 'It blots! Keep moving', BAD); b.sound('spill'); } }
            if (q.off > 11 * b.tol) { S.on = false; S.strays += 1; b.pop(S.bx, S.by, 'Off the line', BAD); b.sound('bad'); return; }
            if (S.d >= t.total - 1.1) finish(near(mean(S.off), 1 * b.tol, 6 * b.tol));
        },
        down(x, y) { const t = now(); if (!t) return; const [sx, sy] = t.at(S.d); if (Math.hypot(x - sx, y - sy) > 10 * Math.max(1, b.tol)) { b.pop(sx, sy - 6, S.d ? 'Go on from here' : 'Start here', GOLD); return; } S.on = true; S.still = 0; S.px = x; S.py = y; S.bx = sx + (x - sx) * 0.4; S.by = sy + (y - sy) * 0.4; if (S.d > 1) S.stops += 1; },
        move(x, y, down) { S.px = x; S.py = y; if (!down) { S.hx = x; S.hy = y; } },
        up() { if (!S.on) return; S.on = false; const t = now(); if (t && S.d > t.total * 0.88) finish(near(mean(S.off), 1 * b.tol, 6 * b.tol)); },
        press() { if (!now()) return; S.on = true; if (S.d > 1) S.stops += 1; },
        release() { const t = now(); if (!S.on || !t) return; S.on = false; const left = t.total - S.d; if (left > Math.max(9, t.total * 0.4)) return; finish(near(left, 2.4 * b.tol, 11)); },
        paint(cx) {
            const { p } = b; desk(b); beside(b, G); paper(b, G); cx.globalAlpha = 0.2; lines.forEach((t, i) => { if (i > S.i) p.line(t.points, 4.4, '#8a7f8e'); }); cx.globalAlpha = 1;
            const t = now(); if (t) { p.line(t.points, 6 * Math.min(1.25, b.tol), '#e9b0a066'); p.line(t.part(S.d, t.total), 0.7, '#b3402d', { dash: [2, 1.6] }); }
            written(b, G); if (!t) return;
            const [ex, ey] = t.at(t.total); p.ring(ex, ey, 3.6, 0.9, '#b3402d'); const [x, y] = t.at(S.d); if (!S.on) { p.oval(x, y, 3.8 + Math.sin(b.time * 6) * 0.6, 3.8 + Math.sin(b.time * 6) * 0.6, GOLD); p.words(String(S.i + 1), x, y + 0.2, 4.6, '#2a1a10', { halo: '' }); const [gx, gy] = t.at(S.d + (b.time * 0.6 % 1) * (t.total - S.d)); p.oval(gx, gy, 1.5, 1.5, '#b3402d'); }
            const [hx, hy] = S.on ? [S.bx, S.by] : [x + 7, y + 7]; cx.save(); cx.translate(hx, hy); cx.rotate(0.62 + (S.on ? 0 : 0.12)); p.line([[0, -9], [0, -46]], 3.4, '#0003'); p.line([[0, -10], [0, -46]], 2.8, '#c49a5a'); p.line([[-0.7, -12], [-0.7, -44]], 0.6, '#ffffff50'); p.box(-1.9, -13, 3.8, 4.6, 0.6, '#5b3a2a'); p.shape([[-2.2, -8.6], [2.2, -8.6], [1.8, -4], [0, 0.6], [-1.8, -4]], G.ink); cx.restore();
        },
    };
}

/* ------------------------------------------------------------------ 3. the leaking spirit */
function ward(b, G) {
    const count = 8 + G.level * 3; const every = 0.82 / b.pace; const rim = 13;
    const S = { t: 0, born: 0, motes: [], caught: 0, lost: 0, empty: 0, flash: 0 };
    const edge = (m) => Math.min(m.x - PAPER.x, PAPER.x + PAPER.w - m.x, m.y - PAPER.y, PAPER.y + PAPER.h - m.y);
    const from = () => { const k = G.strokes.filter(q => q.pts.length); const q = k[Math.floor(b.rnd() * k.length)]?.pts || [[50, 40]]; return q[Math.floor(b.rnd() * q.length)]; };
    const worth = () => S.caught / count - S.empty * 0.03;
    function take(m) { m.back = 0.0001; m.fx = m.x; m.fy = m.y; S.caught += 1; b.sound('pick'); b.buzz(10); b.bits(m.x, m.y, G.spirit, 6); }
    return {
        S, edge, rim, so: worth, start: () => b.say('Catch the spirit energy before it leaves the paper!', b.keys ? 'Press when a light is inside the gold rim.' : 'Each light that leaks out of the ink: press on it.'),
        tick(dt) {
            S.t += dt; S.flash = Math.max(0, S.flash - dt * 4);
            if (S.born < count && S.t > 0.4 + S.born * every) { S.born += 1; const [x, y] = from(); const a = Math.atan2(y - 50, x - 50) + b.rnd(-0.9, 0.9); S.motes.push({ x, y, a, v: b.rnd(9, 13) * b.pace * (0.7 + 0.3 * b.drift), t: 0, turn: b.rnd(-0.7, 0.7) }); }
            for (const m of S.motes) { m.t += dt; if (m.back) { m.back += dt * 2.6; continue; } m.a += m.turn * dt * Math.cos(m.t * 2); m.x += Math.cos(m.a) * m.v * dt; m.y += Math.sin(m.a) * m.v * dt; if (edge(m) < 0) { m.gone = true; S.lost += 1; b.sound('bad'); b.pop(clamp(m.x, 20, 80), clamp(m.y, 10, 90), 'It got away', BAD); } }
            S.motes = S.motes.filter(m => !m.gone && !(m.back > 1)); if (S.born >= count && !S.motes.length) b.done(worth());
        },
        down(x, y) { const m = S.motes.filter(q => !q.back).map(q => [q, Math.hypot(q.x - x, q.y - y)]).sort((i, j) => i[1] - j[1])[0]; if (m && m[1] < 9 * Math.max(1, b.tol)) take(m[0]); else { S.empty += 1; b.sound('tap'); } },
        press() { S.flash = 1; const some = S.motes.filter(q => !q.back && edge(q) < rim); if (some.length) some.forEach(take); else { S.empty += 1; b.sound('tap'); } },
        paint(cx) {
            const { p } = b; const full = clamp(S.caught / count); desk(b); beside(b, G); paper(b, G, 0.2 + full * 0.5);
            if (b.keys) { const w = rim; cx.globalAlpha = 0.32 + S.flash * 0.4; const { x, y, w: pw, h } = PAPER; p.box(x, y, pw, w, 0, GOLD); p.box(x, y + h - w, pw, w, 0, GOLD); p.box(x, y + w, w, h - 2 * w, 0, GOLD); p.box(x + pw - w, y + w, w, h - 2 * w, 0, GOLD); cx.globalAlpha = 1; }
            written(b, G, { color: mix(G.ink, G.spirit, full * 0.75), glow: 0.3 + full });
            for (const m of S.motes) { let { x, y } = m; if (m.back) { const k = clamp(m.back); x = m.fx + (50 - m.fx) * k; y = m.fy + (40 - m.fy) * k; } const close = !m.back && edge(m) < rim; p.glow(G.spirit, 14); p.oval(x, y, 3 + Math.sin(m.t * 9) * 0.4, 3 + Math.sin(m.t * 9) * 0.4, '#ffffff'); p.plain(); p.ring(x, y, 4.6, 0.8, close ? '#ff6a4d' : G.spirit); if (!m.back) p.line([[x - Math.cos(m.a) * 5, y - Math.sin(m.a) * 5], [x - Math.cos(m.a) * 11, y - Math.sin(m.a) * 11]], 1.1, `${G.spirit}90`); }
            p.words(`${S.caught} of ${count}`, 50, 93, 4.4, '#fff');
        },
    };
}

/* ------------------------------------------------------------------ 4. the seal */
function stamp(b, G) {
    const at = boxes(G.level); const r = G.level === 1 ? 7 : 6; const mid = 0.66; const half = 0.12 * b.tol;
    const S = { i: 0, t: b.rnd(0, 3), press: 0, on: false, x: 50, y: 84, got: [], lift: 1, rest: 0 };
    const say = () => b.say(at.length > 1 ? `Press seal ${S.i + 1} of ${at.length}.` : 'Press the seal.', 'Press when the seal is over the red square, hold until the ring is green, then let go.');
    function lift() {
        if (!S.on) return; S.on = false; const [x, y] = at[S.i]; const off = Math.hypot(S.x - x, S.y - y); const v = near(off, 1.7 * b.tol, 10) * 0.62 + near(S.press - mid, half, half * 3.4) * 0.38; G.prints.push({ x: S.x, y: S.y, r, v: S.press, a: (S.x - x) * 0.012 }); S.got.push(v);
        b.pop(S.x, S.y - 13, v > 0.85 ? 'Crisp!' : off > 4 ? 'Off centre' : S.press < mid - half ? 'Too light' : S.press > mid + half ? 'Smudged' : 'Good', v > 0.85 ? GOLD : '#fff'); b.sound(v > 0.5 ? 'good' : 'bad'); S.press = 0; S.lift = 1; S.rest = 0.5; S.i += 1; if (S.i >= at.length) b.done(mean(S.got)); else say();
    }
    const down = () => { if (S.on || S.rest > 0 || !at[S.i]) return; S.on = true; b.sound('stamp'); b.buzz(30); b.bits(S.x, S.y + 5, '#c2321f', 8); };
    return {
        S, at, start: say, so: () => S.got.reduce((q, v) => q + v, 0) / at.length, down, up: lift, press: down, release: lift, mid, half,
        tick(dt) {
            S.rest = Math.max(0, S.rest - dt);
            if (S.on) { S.lift = 0; S.press += dt * 0.72 * b.pace; if (S.press > 1.15) lift(); return; }
            S.t += dt * b.pace; const [x, y] = at[S.i] || [50, 84]; S.lift = Math.min(1, S.lift + dt * 4); S.x = x + Math.sin(S.t * 1.75) * 17; S.y = y + Math.sin(S.t * 3.5 + 0.3) * 2.6 * G.level ** 0.5;
        },
        paint(cx) {
            const { p } = b; desk(b); beside(b, G); paper(b, G, 0.6); written(b, G, { color: mix(G.ink, G.spirit, 0.7), glow: 0.9 });
            at.forEach(([x, y], i) => { if (i >= S.i) { p.line([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], i === S.i ? 1 : 0.5, '#c2321f', { close: true, dash: [2, 1.3] }); if (i === S.i) { p.line([[x - 2, y], [x + 2, y]], 0.6, '#c2321f'); p.line([[x, y - 2], [x, y + 2]], 0.6, '#c2321f'); } } });
            for (const m of G.prints) print(b, G, m); if (!at[S.i]) return;
            const up = S.lift * 7; const w = r * 2 + 1; cx.globalAlpha = 0.35; p.box(S.x - w / 2 + 1, S.y - r + 1, w, r * 2 + 1, 1.4, '#000'); cx.globalAlpha = S.on ? 1 : 0.92;
            p.box(S.x - w / 2, S.y - r - up - 15, w, 15 + r * 2 * 0.55, 1.6, '#8c3b2c'); p.box(S.x - w / 2, S.y - r - up - 15, w * 0.3, 15 + r * 1.1, 1.6, '#b85a42'); p.box(S.x - w / 2, S.y - r - up + r * 0.7, w, r * 1.3, 0.6, '#d9b98a'); p.oval(S.x, S.y - r - up - 15, w / 2, 2.6, '#c4694f'); p.line([[S.x, S.y - r - up - 6], [S.x, S.y - r - up + 2]], 0.9, GOLD); cx.globalAlpha = 1;
            const near2 = Math.hypot(S.x - at[S.i][0], S.y - at[S.i][1]) < 2.6 * b.tol; if (!S.on && near2) p.ring(at[S.i][0], at[S.i][1], r + 4.4, 1.2, GOLD);
            if (S.on) { const [x, y] = [S.x, S.y - 6]; p.ring(x, y, 14.5, 2.6, '#000a'); const A = (q) => -Math.PI / 2 + clamp(q / 1.15) * TAU; p.ring(x, y, 14.5, 2.4, MINT, A(mid - half), A(mid + half)); p.ring(x, y, 14.5, 1.2, '#fff', A(0), A(S.press)); }
        },
    };
}

export const SEALING = {
    name: 'Sealing Tags',
    steps(made) {
        const of = (tag) => made.materials.find(m => (m?.tags || []).includes(tag)); const level = clamp(made.level || 1, 1, 3); const potent = of('ink');
        const G = { level, sign: SIGNS[SIGN_OF[made.id]] || SIGNS[['stop', 'bind', 'ward'][level - 1]], ink: potent?.color || '#1d1a22', paper: of('paper')?.color || '#f4ecd8', cord: of('cord')?.color || '', spirit: potent?.id === 'cinnabar-ink' ? '#ff9a5c' : '#7cc8ff', strokes: [], prints: [] };
        made.G = G;
        return [
            { id: 'grind', title: 'Grind the ink', weight: 1, how: { point: 'Rub the ink stick round the stone until the ink is as dark as the sample.', key: 'hold to grind, and let go when the marker is in the green.' }, make: b => grind(b, G) },
            { id: 'write', title: 'Write the sign', weight: 3, how: { point: 'Draw each stroke with the brush, from the gold dot along the pale line to the ring.', key: 'hold to draw, and let go at the ring.' }, make: b => write(b, G) },
            { id: 'ward', title: 'Hold the spirit in', weight: 1.5, how: { point: 'Lights leak out of the ink. Click each one before it leaves the paper.', key: 'press when a light is in the gold rim.' }, make: b => ward(b, G) },
            { id: 'stamp', title: 'Press the seal', weight: 1.5, how: { point: 'Press when the seal is over the red square, hold until the ring is green, then let go.', key: 'the same: press, hold, let go.' }, make: b => stamp(b, G) },
        ];
    },
    finale(b, t) {
        const { p, cx, made, view: v } = b; const G = made.G; desk(b); const g = cx.createRadialGradient(50, 50, 6, 50, 50, 70); g.addColorStop(0, `${G.spirit}aa`); g.addColorStop(1, `${G.spirit}00`); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
        cx.save(); cx.translate(50, 56 + Math.sin(t * 2.4) * 1.4); cx.rotate(Math.sin(t * 1.7) * 0.03); cx.scale(0.8, 0.8); cx.translate(-50, -50); paper(b, G, 1); written(b, G, { color: mix(G.ink, G.spirit, 0.55), glow: 0.8 + Math.sin(t * 6) * 0.3 }); for (const m of G.prints) print(b, G, m);
        if (G.cord) { p.line([[17, 7], [36, 9], [50, 6.4], [64, 9], [83, 7]], 1.8, G.cord); for (const d of [-1, 1]) { p.line(smooth([[50, 7], [50 + d * 7, 2], [50 + d * 9, 8], [50, 7]], 1), 1.5, G.cord); p.line([[50, 7], [50 + d * 4, 20]], 1.5, G.cord); p.box(50 + d * 4 - 1.3, 19, 2.6, 6, 0.8, G.cord); } } cx.restore();
        p.words(made.name, 50, 8, 7, GOLD, { weight: 800 }); if (t < 1.6 && b.rnd() < 0.35) b.bits(b.rnd(22, 78), b.rnd(20, 90), G.spirit, 1, 14);
    },
};
