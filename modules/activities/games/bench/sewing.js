import { GOLD, MINT, BAD, TAU, clamp, mean, near, mix, smooth, straight, track } from './bench.js';

/**
 * Sewing on the bench (fork): cloth made into something. Five things to do, each its own little game:
 *   iron     glide a hot iron over the creases, and never let it rest
 *   cut      take the scissors round the chalk line
 *   seam     the sewing machine: the pedal runs it, the hand keeps the seam under the needle, and pins want it slow
 *   buttons  thread through the holes, crosswise (only for things with buttons)
 *   knot     pull the thread tight, but not too tight
 * What the hands did stays on the thing: the cut edge and the stitches. Used by bench.js.
 */
/** What each recipe is cut out as: the chalk line, and whether it runs in curves. */
const SHAPES = {
    pouch: { pts: [[30, 24], [70, 24], [73, 40], [80, 62], [74, 80], [50, 87], [26, 80], [20, 62], [27, 40]], curve: true },
    square: { pts: [[22, 24], [78, 24], [78, 80], [22, 80]] },
    scarf: { pts: [[10, 38], [90, 38], [90, 66], [10, 66]] },
    toy: { pts: [[50, 90], [66, 87], [72, 74], [65, 60], [75, 49], [77, 34], [74, 15], [62, 23], [50, 21], [38, 23], [26, 15], [23, 34], [25, 49], [35, 60], [28, 74], [34, 87]], curve: true },
    coat: { pts: [[40, 16], [60, 16], [78, 27], [90, 58], [78, 63], [69, 45], [71, 88], [29, 88], [31, 45], [22, 63], [10, 58], [22, 27]] },
    quilt: { pts: [[14, 20], [86, 20], [86, 84], [14, 84]] },
    ribbon: { pts: [[10, 40], [90, 40], [80, 52], [90, 64], [10, 64], [20, 52]] },
};
const SHAPE_OF = { 'cloth-pouch': 'pouch', handkerchief: 'square', scarf: 'scarf', 'stuffed-toy': 'toy', 'warm-coat': 'coat', 'patchwork-quilt': 'quilt', 'spirit-ribbon': 'ribbon' };
const HOLES = [[-7.4, -7.4], [7.4, 7.4], [7.4, -7.4], [-7.4, 7.4]];
const ROUND = [0, 2, 1, 3];              // the holes as the needle goes round them

/** The sewing room: a wooden table under a window. */
function table(b) {
    const { p, cx, view: v } = b; const g = cx.createLinearGradient(0, v.t, 0, v.b); g.addColorStop(0, '#c89a6a'); g.addColorStop(1, '#8a5c3c'); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
    for (let x = Math.floor(v.l / 17) * 17; x < v.r; x += 17) { p.box(x, v.t, 0.5, v.b - v.t, 0, '#5b382430'); p.line([[x + 6, v.t], [x + 7.6, 50], [x + 5.4, v.b]], 0.3, '#5b38241c'); }
    cx.save(); cx.globalAlpha = 0.14; cx.fillStyle = '#fff6d8'; for (const x of [-20, 22]) { cx.beginPath(); cx.moveTo(x, v.t); cx.lineTo(x + 32, v.t); cx.lineTo(x + 62, v.b); cx.lineTo(x + 24, v.b); cx.fill(); } cx.restore();
}
/** Spools, a pin cushion and a tape measure, where there is room beside the work. */
function clutter(b, G) {
    const { p, view: v } = b; if (v.r < 106) return; const x = Math.min(114, v.r - 9);
    [[22, G.thread], [38, '#a3413a'], [54, '#4f7d8c']].forEach(([y, c]) => { p.oval(x + 1, y + 1.4, 6.6, 6.6, '#0003'); p.oval(x, y, 6.4, 6.4, '#d9b27c'); p.oval(x, y, 5, 5, c); for (const r of [4.2, 3.4, 2.6]) p.ring(x, y, r, 0.25, '#0003'); p.oval(x, y, 1.7, 1.7, '#6b4630'); });
    const l = Math.max(-14, v.l + 10); p.oval(l + 1, 31, 8.4, 8.4, '#0003'); p.oval(l, 30, 8.2, 8.2, '#b84a4a'); p.oval(l - 2, 27.4, 3, 2, '#ffffff30'); [[-3, -2, '#ffd65a'], [2, -4, '#fff'], [4, 1, '#7ddc9c'], [-1, 3, '#6cc3ff'], [-5, 2, '#fff']].forEach(([a, q, c]) => p.oval(l + a, 30 + q, 0.9, 0.9, c));
    for (let i = 0; i < 9; i++) p.box(l - 5 + i * 0.4, 50 + i * 4.4, 7, 4.4, 0, i % 2 ? '#f6d467' : '#f0c94e');
}
/** The weave of a cloth, laid over whatever shape is clipped. */
function weave(b, m, x0, y0, x1, y1) {
    const { p } = b; const dark = mix(m.color, '#3a2620', 0.2); const light = mix(m.color, '#ffffff', 0.35);
    if (m.id === 'hemp-cloth') { for (let x = x0; x < x1; x += 3) p.box(x, y0, 0.45, y1 - y0, 0, `${dark}90`); for (let y = y0; y < y1; y += 3) p.box(x0, y, x1 - x0, 0.45, 0, `${light}90`); }
    else if (m.id === 'wool-cloth') for (let y = y0; y < y1 + 6; y += 5) { const z = []; for (let x = x0, i = 0; x <= x1 + 4; x += 4, i++) z.push([x, y - (i % 2) * 3]); p.line(z, 1, `${dark}80`); }
    else if (m.id === 'silk-cloth') for (let x = x0 - 40; x < x1; x += 16) p.line([[x, y1], [x + 40, y0]], 4, `${light}60`);
    else for (let y = y0 + 3, i = 0; y < y1; y += 7, i++) for (let x = x0 + 3 + (i % 2) * 4; x < x1; x += 8) p.oval(x, y, 0.8, 0.8, `${mix(m.color, '#b8655a', 0.65)}b0`);
}
function clipped(cx, pts, fn) { cx.save(); cx.beginPath(); cx.moveTo(...pts[0]); for (const q of pts.slice(1)) cx.lineTo(...q); cx.closePath(); cx.clip(); fn(); cx.restore(); }

/** The thing itself, as far as it is made. */
function piece(b, G, { stitches = false, trims = 0, face = false } = {}) {
    const { p, cx } = b; const { cloth, cloth2, kind } = G; const out = G.edge || G.line.points; cx.save(); cx.translate(1.2, 1.8); p.shape(out, '#0004'); cx.restore(); p.shape(out, cloth.color);
    clipped(cx, out, () => {
        weave(b, cloth, 6, 8, 94, 94);
        if (kind === 'quilt') for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if ((i + j) % 2) { p.box(14 + i * 12, 20 + j * 12.8, 12, 12.8, 0, cloth2.color); clipped(cx, [[14 + i * 12, 20 + j * 12.8], [26 + i * 12, 20 + j * 12.8], [26 + i * 12, 32.8 + j * 12.8], [14 + i * 12, 32.8 + j * 12.8]], () => weave(b, cloth2, 14 + i * 12, 20 + j * 12.8, 26 + i * 12, 32.8 + j * 12.8)); }
        if (kind === 'coat') { p.shape([[42, 12], [58, 12], [50, 40]], mix(cloth.color, '#2a1a20', 0.55)); p.line([[50, 38], [50, 90]], 0.6, mix(cloth.color, '#2a1a20', 0.5)); p.box(34, 66, 11, 9, 1, mix(cloth.color, '#2a1a20', 0.16)); p.box(55, 66, 11, 9, 1, mix(cloth.color, '#2a1a20', 0.16)); }
        if (kind === 'toy') { p.oval(50, 76, 11, 11, `${mix(cloth.color, '#ffffff', 0.55)}`); for (const s of [-1, 1]) p.shape([[50 + s * 24, 20], [50 + s * 24.6, 32], [50 + s * 16, 26]], mix(cloth.color, '#d98a8a', 0.6)); }
        if (kind === 'scarf') for (const x of [18, 23, 77, 82]) p.box(x, 36, 2, 32, 0, mix(cloth2?.color || cloth.color, '#8a3a3a', 0.5));
        p.line([...out, out[0]], 3, `${mix(cloth.color, '#3a2620', 0.5)}55`);
    });
    if (kind === 'coat') { p.shape([[41, 15], [50, 40], [44, 44], [35, 19]], mix(cloth.color, '#2a1a20', 0.22)); p.shape([[59, 15], [50, 40], [56, 44], [65, 19]], mix(cloth.color, '#2a1a20', 0.22)); }
    if (kind === 'scarf') for (const s of [0, 1]) for (let y = 40; y < 66; y += 3) p.line([[s ? 90 : 10, y], [s ? 95 : 5, y + 0.6]], 0.8, cloth.color);
    if (stitches) {
        // The stitches as they were sewn: where the seam ran off, it runs off here.
        clipped(cx, out, () => { const t = track([...out, out[0]]); const n = Math.floor(t.total / 4.2); for (let i = 0; i < n; i++) { const d = i * 4.2; const e = G.errs.length ? G.errs[Math.floor(i / n * G.errs.length)] : 0; const [x, y] = t.at(d); const a = t.dir(d); const side = Math.sign((50 - x) * -Math.sin(a) + (52 - y) * Math.cos(a)) || 1; const k = side * 3.4 + clamp(e, -5, 5) * 0.55; const ox = -Math.sin(a) * k; const oy = Math.cos(a) * k; p.line([[x + ox - Math.cos(a) * 1.1, y + oy - Math.sin(a) * 1.1], [x + ox + Math.cos(a) * 1.1, y + oy + Math.sin(a) * 1.1]], 0.75, G.thread); } });
    }
    if (kind === 'pouch' && stitches) { p.line(smooth([[26, 35], [40, 37.4], [60, 37.4], [74, 35]], 2), 1.6, mix(G.thread, '#8a3a3a', 0.6)); for (const s of [-1, 1]) { p.line(smooth([[50, 37], [50 + s * 6, 45], [50 + s * 4, 54]], 1), 1.4, mix(G.thread, '#8a3a3a', 0.6)); p.oval(50 + s * 4, 55, 1.6, 1.6, '#b8655a'); } }
    G.spots.slice(0, trims).forEach(([x, y]) => button(b, G, x, y, kind === 'toy' ? 3.4 : 2.9));
    if (face) { p.oval(50, 45, 2, 1.4, '#7a4238'); p.line(smooth([[45, 48], [47.6, 50.4], [50, 47.4], [52.4, 50.4], [55, 48]], 0.6), 0.8, '#7a4238'); for (const s of [-1, 1]) p.oval(50 + s * 16, 46, 2.6, 1.7, '#e88a8a70'); }
}
function button(b, G, x, y, r, holes = true) {
    const { p } = b; const c = G.trim?.color || '#8b5a2b'; p.oval(x + r * 0.08, y + r * 0.12, r, r, '#0004'); p.oval(x, y, r, r, mix(c, '#000000', 0.25)); p.oval(x - r * 0.03, y - r * 0.05, r * 0.94, r * 0.94, c); p.ring(x, y, r * 0.74, r * 0.07, mix(c, '#000000', 0.22)); p.oval(x - r * 0.36, y - r * 0.44, r * 0.3, r * 0.16, '#ffffff50', -0.6);
    if (holes && r < 10) { p.line([[x - r * 0.28, y - r * 0.28], [x + r * 0.28, y + r * 0.28]], r * 0.16, G.thread); p.line([[x + r * 0.28, y - r * 0.28], [x - r * 0.28, y + r * 0.28]], r * 0.16, G.thread); }
}

/* ------------------------------------------------------------------ 1. the iron */
function iron(b, G) {
    const count = 5 + G.level * 2; const spots = []; for (let i = 0; i < 400 && spots.length < count; i++) { const q = { x: b.rnd(20, 80), y: b.rnd(24, 80), a: b.rnd(0, Math.PI), w: 1 }; if (spots.every(o => Math.hypot(o.x - q.x, o.y - q.y) > 15)) spots.push(q); }
    // The way the iron takes by itself: from crease to crease, always the nearest next.
    const way = [[16, 20]]; const left = [...spots]; while (left.length) { const l = way[way.length - 1]; left.sort((m, n) => Math.hypot(m.x - l[0], m.y - l[1]) - Math.hypot(n.x - l[0], n.y - l[1])); const q = left.shift(); way.push([q.x, q.y]); } const path = track(straight([...way, way[1]], 1)); const loop = path.total;
    const S = { spots, x: 82, y: 84, heat: 0, burns: [], t: 0, d: 0, v: 0, lx: 82, ly: 84, on: false, puff: 0 };
    const worth = () => 1 - S.burns.length * 0.17 - Math.max(0, S.t - 20 - G.level * 3) * 0.012; const smoothed = () => mean(spots.map(q => 1 - q.w));
    return {
        S, start: () => b.say('Iron the creases out of the cloth.', b.keys ? 'The iron glides by itself. Hold to press it down on a crease, and let go when it is flat.' : 'Drag the iron over every crease. Keep it moving: where it rests, it scorches.'), so: () => worth() * smoothed(),
        tick(dt) {
            S.t += dt; S.on = b.keys ? b.held : b.down;
            if (b.keys) { const under = spots.some(q => q.w > 0 && Math.hypot(q.x - S.x, q.y - S.y) < 8); S.d = (S.d + dt * (S.on ? 7 : 21) * b.pace); if (S.d > loop) S.d = 0; const [x, y] = path.at(S.d); S.x += (x - S.x) * Math.min(1, dt * 10); S.y += (y - S.y) * Math.min(1, dt * 10); if (S.on) S.heat += dt * (under ? 0.15 : 1.15) * b.pace / b.tol; }
            else { const v = Math.hypot(S.x - S.lx, S.y - S.ly) / Math.max(dt, 1e-3); S.v += (v - S.v) * Math.min(1, dt * 9); if (S.on) S.heat = Math.max(0, S.heat + dt * (S.v < 9 ? 1.25 * b.pace / b.tol : -1.6)); }
            S.lx = S.x; S.ly = S.y; if (!S.on) S.heat = Math.max(0, S.heat - dt * 1.6);
            if (S.on) { b.sound('steam'); if ((S.puff -= dt) < 0) { S.puff = 0.16; b.bits(S.x + b.rnd(-6, 6), S.y - 8, '#ffffffb0', 1, 34); } for (const q of spots) if (q.w > 0 && Math.hypot(q.x - S.x, q.y - S.y) < 9.5) { q.w -= dt * 2.1; if (q.w <= 0) { q.w = 0; b.sound('place'); b.pop(q.x, q.y - 6, 'Smooth', '#fff'); } } }
            if (S.heat > 1) { S.heat = 0; S.burns.push([S.x, S.y]); b.pop(S.x, S.y - 10, 'It scorches!', BAD); b.sound('bad'); b.buzz(40); b.bits(S.x, S.y - 6, '#6b5a50', 10, 40); }
            if (spots.every(q => q.w <= 0)) b.done(worth());
        },
        down(x, y) { S.x = S.lx = x; S.y = S.ly = y; S.v = 20; }, move(x, y, down) { S.x = clamp(x, 8, 92); S.y = clamp(y, 10, 92); if (!down) { S.lx = S.x; S.ly = S.y; } },
        paint(cx) {
            const { p } = b; table(b); clutter(b, G); p.box(5, 8, 92, 88, 3, '#0003'); p.box(3.4, 6, 92, 88, 3, '#d8dde2'); p.box(8, 11, 84, 78, 1, '#0002'); p.box(7, 10, 84, 78, 0.6, G.cloth.color); clipped(cx, [[7, 10], [91, 10], [91, 88], [7, 88]], () => weave(b, G.cloth, 7, 10, 91, 88));
            for (const q of spots) if (q.w > 0) { cx.save(); cx.translate(q.x, q.y); cx.rotate(q.a); cx.globalAlpha = clamp(q.w * 1.3); for (const [o, l] of [[-3.4, 6], [0, 8.4], [3.4, 5.4]]) { p.line(smooth([[-l, o], [-l * 0.3, o - 2], [l * 0.35, o + 1.6], [l, o]], 1), 1.5, mix(G.cloth.color, '#2a1a20', 0.5)); p.line(smooth([[-l, o + 1.2], [-l * 0.3, o - 0.8], [l * 0.35, o + 2.8], [l, o + 1.2]], 1), 0.8, '#ffffffa0'); } cx.restore(); }
            for (const [x, y] of S.burns) { cx.globalAlpha = 0.55; p.oval(x, y, 7, 8.6, '#8a5a2c'); p.oval(x, y, 4.8, 6.2, '#4a2a18'); cx.globalAlpha = 1; }
            const up = S.on ? 0 : 3.4; cx.save(); cx.translate(S.x, S.y); cx.globalAlpha = 0.3; cx.save(); cx.translate(1 + up, 1.6 + up); plate(cx, '#000'); cx.restore(); cx.globalAlpha = 1; cx.translate(0, -up); plate(cx, S.heat > 0.45 ? mix('#c3cbd6', '#ff6a3a', (S.heat - 0.45) * 1.6) : '#c3cbd6'); cx.save(); cx.scale(0.84, 0.84); plate(cx, '#3f6f8c'); cx.restore(); p.box(-3, -4, 6, 14, 3, '#28485c'); p.box(-2, -5.4, 4, 13, 2, '#f0e6d2'); p.oval(0, -8, 1.2, 1.2, S.on ? '#ff6a3a' : '#7ddc9c'); cx.restore();
            if (S.heat > 0.3) p.ring(S.x, S.y - up, 14.5, 1.5, BAD, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(S.heat));
        },
    };
}
const plate = (cx, c) => { cx.fillStyle = c; cx.beginPath(); cx.moveTo(0, -14); cx.bezierCurveTo(6, -8, 9, 0, 8.6, 9); cx.quadraticCurveTo(8.4, 12, 5, 12); cx.lineTo(-5, 12); cx.quadraticCurveTo(-8.4, 12, -8.6, 9); cx.bezierCurveTo(-9, 0, -6, -8, 0, -14); cx.fill(); };

/* ------------------------------------------------------------------ 2. the scissors */
function cut(b, G) {
    const t = G.line; const S = { d: 0, on: false, px: 0, py: 0, x: t.at(0)[0], y: t.at(0)[1], off: [], strays: 0, stop: 0, got: [], edge: [t.at(0)], turn: false, open: 0, fall: 0 };
    const stops = G.stops; const worth = () => (S.got.length ? mean(S.got) : near(mean(S.off), 0.9 * b.tol, 5.6 * b.tol)) - S.strays * 0.12;
    const over = () => { G.edge = S.edge.length > 20 ? S.edge : null; b.done(worth()); };
    return {
        S, stops, start: () => b.say('Cut the cloth along the chalk line.', b.keys ? 'Hold to cut. Let go at each gold mark to turn the cloth, then hold again.' : 'Start at the gold dot and take the scissors round the line. You may lift them and go on.'), so: () => worth() * (S.d / t.total),
        tick(dt) {
            S.open += dt * (S.on ? 9 : 0);
            if (!S.on) return;
            if (b.keys) {
                S.d += dt * 25 * b.pace; const at = stops[S.stop]; if (S.d > at + 6) { S.on = false; S.turn = true; S.got.push(0.1); b.pop(...t.at(at), 'Too far!', BAD); b.sound('bad'); S.d = at; S.stop += 1; if (S.stop >= stops.length) over(); }
                const [x, y] = t.at(S.d); S.x = x; S.y = y; if (S.on) { S.edge.push([x, y]); b.sound('snip'); } return;
            }
            const ox = S.x; const oy = S.y; const far = Math.hypot(S.px - S.x, S.py - S.y); const go = Math.min(far * Math.min(1, dt * 14), 58 * dt); if (far > 0.05) { S.x += (S.px - S.x) / far * go; S.y += (S.py - S.y) / far * go; }
            const q = t.near(S.x, S.y, S.d, 8); const step = Math.hypot(S.x - ox, S.y - oy); if (step > 0.12) { b.sound('snip'); S.off.push(q.off); S.edge.push([S.x, S.y]); } if (q.d > S.d) S.d = q.d;
            if (q.off > 9.5 * b.tol) { S.on = false; S.strays += 1; [S.x, S.y] = t.at(S.d); b.pop(S.x, S.y - 5, 'Off the line', BAD); b.sound('bad'); return; }
            if (S.d > t.total - 1.4) { S.on = false; over(); }
        },
        down(x, y) { const [sx, sy] = t.at(S.d); if (Math.hypot(x - sx, y - sy) > 11 * Math.max(1, b.tol)) { b.pop(sx, sy - 6, S.d > 1 ? 'Go on from here' : 'Start here', GOLD); return; } S.on = true; S.x = sx; S.y = sy; S.px = x; S.py = y; }, move(x, y, down) { if (down) { S.px = x; S.py = y; } }, up() { S.on = false; },
        press() { S.on = true; S.turn = false; },
        release() { if (!S.on) return; S.on = false; const at = stops[S.stop]; const short = at - S.d; if (short > 9) return; const v = near(short, 1.8 * b.tol, 8); S.got.push(v); b.pop(...t.at(at), v > 0.85 ? 'Snip!' : 'Close', v > 0.85 ? GOLD : '#fff'); b.sound('place'); S.d = at; S.stop += 1; if (S.stop >= stops.length) over(); },
        rest(dt) { S.fall += dt; },
        paint(cx) {
            const { p } = b; table(b); clutter(b, G); const fall = clamp(S.fall * 1.4); const sheet = () => { p.box(7, 10, 86, 82, 0.6, G.cloth.color); clipped(cx, [[7, 10], [93, 10], [93, 92], [7, 92]], () => weave(b, G.cloth, 7, 10, 93, 92)); };
            cx.save(); cx.globalAlpha = 1 - fall; cx.translate(0, fall * 26); p.box(8.4, 12, 86, 82, 0.6, '#0003'); sheet(); cx.restore(); if (fall > 0) piece(b, G);
            if (!fall) { p.line([...t.points, t.points[0]], 0.9, '#fff', { dash: [2.4, 1.6] }); if (S.edge.length > 1) { p.line(S.edge, 1.5, '#4a2f28'); p.line(S.edge, 0.5, '#8a5c3c'); } }
            if (fall) return;
            if (b.keys) stops.forEach((d, i) => { if (i >= S.stop) { const [x, y] = t.at(d); p.oval(x, y, i === S.stop ? 2.8 : 1.6, i === S.stop ? 2.8 : 1.6, GOLD); } }); else if (!S.on) { const [x, y] = t.at(S.d); p.oval(x, y, 3 + Math.sin(b.time * 6) * 0.7, 3 + Math.sin(b.time * 6) * 0.7, GOLD); const [gx, gy] = t.at(S.d + 14 * (b.time % 1)); p.oval(gx, gy, 1.2, 1.2, '#fff'); }
            const a = t.dir(S.d + 1); const wide = 0.1 + 0.26 * Math.abs(Math.sin(S.open)); cx.save(); cx.translate(S.x, S.y); cx.rotate(a); for (const s of [-1, 1]) { cx.save(); cx.translate(-6, 0); cx.rotate(s * wide); p.shape([[0, -1.3 * s], [13, 0], [0, 1 * s]], '#dfe6ee'); p.line([[0, 0], [-8, -4 * s]], 2, '#c0392b'); p.ring(-12, -6 * s, 4, 1.9, '#c0392b'); cx.restore(); } p.oval(-6, 0, 1, 1, '#5c626f'); cx.restore();
        },
    };
}

/* ------------------------------------------------------------------ 3. the sewing machine */
function seam(b, G) {
    const total = 118 + 26 * G.level; const f = [b.rnd(0, 6), b.rnd(0, 6)]; const amp = 9 + G.level * 2.2; const X = (s) => (amp * Math.sin(s * 0.052 + f[0]) + amp * 0.42 * Math.sin(s * 0.105 + f[1])) * clamp(s / 26);
    const pins = Array.from({ length: 1 + G.level }, (_, i) => ({ s: total * (i + 0.8) / (1.4 + G.level), out: false })); const top = (24 + 2 * G.level) * b.pace; const slow = 12.5 * b.pace * Math.max(1, b.tol);
    const S = { d: 0, v: 0, c: 0, grab: null, errs: [], sewn: [], clack: 0, needle: 0, X, total, pins, slow, top, next: 0, said: '' };
    const worth = () => near(mean(S.errs.map(Math.abs), 9), 0.9 * b.tol, 6.4 * b.tol) - S.clack * 0.12; const coming = () => pins.find(q => !q.out && q.s - S.d < 17 && q.s > S.d);
    return {
        S, start: () => b.say('Sew along the chalk seam.', b.keys ? 'Hold for the pedal; the foot guides the cloth by itself, but only when you go slowly. Ease off in the bends and before each pin.' : 'Hold to run the machine and move left or right to keep the line under the needle. Let go for a moment before each pin.'), so: () => worth() * (S.d / total),
        tick(dt) {
            const run = b.keys ? b.held : b.down; S.v += ((run ? top : 0) - S.v) * Math.min(1, dt * (run ? 1.5 : 5.5)); if (S.v < 0.2) S.v = 0; S.d += S.v * dt; S.needle += S.v * dt * 1.5;
            if (b.keys) { const want = -X(S.d + 0.5); S.c += clamp(want - S.c, -10 * dt * b.tol, 10 * dt * b.tol); }
            if (S.v > 1) b.sound('stitch');
            while (S.next <= S.d) { const e = -S.c - X(S.next); S.errs.push(e); S.sewn.push([-S.c, S.next]); S.next += 2.6; }
            for (const q of pins) if (!q.out && S.d >= q.s) { q.out = true; if (S.v > slow) { S.clack += 1; b.pop(50, 34, 'Clack! Slower at pins', BAD); b.sound('bad'); b.buzz(40); S.v *= 0.3; b.bits(50, 50, '#dfe6ee', 8); } else { b.pop(50, 34, 'Pin out', '#fff'); b.sound('place'); } }
            if (S.d >= total) { G.errs = S.errs; b.done(worth()); }
        },
        down(x) { S.grab = [x, S.c]; }, move(x, y, down) { if (down && S.grab) S.c = clamp(S.grab[1] + x - S.grab[0], -34, 34); }, up() { S.grab = null; },
        paint(cx) {
            const { p, view: v } = b; table(b); const Y = (s) => 52 + (s - S.d); const from = S.d - (52 - v.t) - 4; const to = S.d + (v.b - 52) + 4; const cloth = [];
            // The machine's bed, then the cloth going away under the foot.
            p.box(v.l, 26, v.r - v.l, 42, 2, '#33515c'); p.box(v.l, 26, v.r - v.l, 1.4, 0, '#6f97a6'); p.box(38, 40, 24, 24, 2, '#aab7c0');
            for (let s = Math.max(-6, from); s <= Math.min(total + 8, to); s += 4) cloth.push([50 + S.c + X(s) * 0.7 - 27, Y(s)]); const back = []; for (let s = Math.min(total + 8, to); s >= Math.max(-6, from); s -= 4) back.push([50 + S.c + X(s) * 0.7 + 27, Y(s)]); const all = [...cloth, ...back];
            if (all.length > 3) { p.shape(all.map(([x, y]) => [x + 1.4, y + 1.4]), '#0003'); p.shape(all, G.cloth.color); clipped(cx, all, () => { cx.save(); const o = S.d % 24; cx.translate(S.c, -o); weave(b, G.cloth, 0, v.t - 4, 100, v.b + 30); cx.restore(); }); }
            const chalk = []; for (let s = Math.max(0, S.d - 1); s <= Math.min(total, to); s += 2) chalk.push([50 + S.c + X(s), Y(s)]); p.line(chalk, 5.4 * Math.min(1.2, b.tol), '#ffffff38'); p.line(chalk, 1, '#fff', { dash: [3, 2] });
            const st = S.sewn; for (let i = 0; i < st.length; i++) { const y = Y(st[i][1]); if (y > v.t - 3) p.line([[50 + S.c + st[i][0], y - 0.8], [50 + S.c + st[i][0], y + 0.8]], 1.1, G.thread); }
            for (const q of pins) if (!q.out && q.s < to) { const x = 50 + S.c + X(q.s); const y = Y(q.s); p.line([[x - 8, y], [x + 7, y]], 0.8, '#dfe6ee'); p.oval(x + 8.4, y, 2, 2, '#ff5a6e'); p.oval(x + 7.8, y - 0.6, 0.6, 0.6, '#fff'); }
            // The arm of the machine with foot and needle.
            p.box(44, 44, 12, 15, 1.4, '#0003'); p.box(43.4, 43, 4.4, 15, 1.2, '#cfd8df'); p.box(52.2, 43, 4.4, 15, 1.2, '#cfd8df'); p.box(43.4, 41, 13.2, 4, 1.2, '#e6edf2'); const up = 2.2 + 2.2 * Math.sin(S.needle * TAU / 3.2); p.oval(50, 52, 1.2, 1.2, '#0006'); p.line([[50, 34 - up], [50, 52 - up]], 1, '#f5f8fa'); p.line([[50, 32], [50, 52 - up]], 0.4, G.thread);
            p.box(39, v.t - 3, 22, 41 - v.t, 3, '#1e3a45'); p.box(40, v.t - 3, 20, 39 - v.t, 3, '#2f6273'); p.box(42, v.t, 3, 34 - v.t, 1.4, '#ffffff22'); p.words('W', 53, 24, 6, GOLD, { halo: '', font: 'Georgia, serif' });
            // The pedal: how fast, and how fast a pin allows.
            const near2 = coming(); p.gauge(clamp(v.r - 11, 86, 104), 22, 4.6, 56, clamp(S.v / top), 0, clamp(slow / top), near2 && S.v > slow ? '#ff6a4d' : GOLD); if (near2) p.words(S.v > slow ? 'Slow! Pin' : 'Pin', 50, 74, 6, S.v > slow ? BAD : MINT);
            p.box(20, 95.5, 60, 1.8, 0.9, '#0006'); p.box(20, 95.5, 60 * clamp(S.d / total), 1.8, 0.9, GOLD);
        },
    };
}

/* ------------------------------------------------------------------ 4. the buttons */
function buttons(b, G) {
    const count = G.spots.length; const hop = 0.46 / b.pace * (b.assist ? 1.15 : 1); const S = { n: 0, hole: 0, drag: null, miss: 0, t: 0, away: 0, x: 50, y: 50 };
    const at = (i) => [50 + HOLES[i][0], 54 + HOLES[i][1]]; const worth = () => 1 - S.miss * 0.08; const now = () => ROUND[Math.floor(S.t / hop) % 4];
    const say = () => b.say(`Sew on button ${S.n + 1} of ${count}.`, b.keys ? 'The needle goes round the holes. Press when it is on the gold one.' : 'Pull the thread from the gold hole to the ringed one, crosswise.');
    function through() { S.hole += 1; b.sound('pull'); b.buzz(10); b.bits(...at(S.hole - 1), G.thread, 4); if (S.hole >= 4) { S.n += 1; S.hole = 0; S.away = 0.7; b.sound('place'); b.pop(50, 28, ['On it goes', 'Snug', 'There'][S.n % 3], GOLD); if (S.n >= count) b.done(worth()); else say(); } }
    const oops = (x, y) => { S.miss += 1; b.pop(x, y, 'Ouch, a finger!', BAD); b.sound('bad'); };
    return {
        S, at, now, start: say, so: () => worth() * (S.n / count),
        tick(dt) { S.away = Math.max(0, S.away - dt); if (!S.away) S.t += dt; }, rest(dt) { S.away = Math.max(0, S.away - dt); },
        down(x, y) { if (S.away) return; const a = at(S.hole); if (Math.hypot(x - a[0], y - a[1]) < 7.6) { S.drag = [x, y]; b.sound('pick'); } else if (Math.hypot(x - 50, y - 54) < 26) oops(x, y - 6); }, move(x, y, down) { S.x = x; S.y = y; if (down && S.drag) S.drag = [x, y]; },
        up(x, y) { if (!S.drag) return; S.drag = null; const z = at(S.hole + 1); if (Math.hypot(x - z[0], y - z[1]) < 7.6) { S.hole += 1; through(); } else if (Math.hypot(x - at(S.hole)[0], y - at(S.hole)[1]) > 6) oops(x, y - 6); },
        press() { if (S.away) return; if (now() === S.hole) through(); else oops(...at(now())); },
        paint(cx) {
            const { p, view: v } = b; p.box(v.l, v.t, v.r - v.l, v.b - v.t, 0, G.cloth.color); weave(b, G.cloth, v.l, v.t, v.r, v.b); const g = cx.createRadialGradient(50, 50, 20, 50, 50, 90); g.addColorStop(0, '#0000'); g.addColorStop(1, '#0007'); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
            // The small picture says where this button goes.
            cx.save(); cx.translate(v.l + 3, v.b - 29); cx.scale(0.26, 0.26); p.box(0, 4, 100, 94, 8, '#fff6e4d0'); piece(b, G, { stitches: true, trims: S.n }); if (G.spots[S.n]) p.ring(...G.spots[S.n], 6, 2.4, '#d6483c'); cx.restore();
            const done = S.away > 0; const hole = done ? 4 : S.hole; button(b, G, 50, 54, 24, false); const c = mix(G.trim?.color || '#8b5a2b', '#000000', 0.6); for (let i = 0; i < 4; i++) p.oval(...at(i), 2.9, 2.9, c);
            const thread = (m, n) => { p.line([m, n], 3, '#0004'); p.line([m, n], 2.2, G.thread); }; if (hole >= 2) thread(at(0), at(1)); if (hole >= 4) thread(at(2), at(3)); if (hole % 2 === 1) thread(at(hole - 1), b.keys ? at(now()) : [S.x, S.y]); if (S.drag) thread(at(S.hole), S.drag); if (done) return;
            const beat = Math.sin(b.time * 6) * 0.5; p.ring(...at(S.hole), 5 + beat, 1.5, GOLD); if (!b.keys && S.hole % 2 === 0) p.ring(...at(S.hole + 1), 5, 1, '#fff');
            const [nx, ny] = b.keys ? at(now()) : S.drag || [at(S.hole)[0] + 6, at(S.hole)[1] - 6]; cx.save(); cx.translate(nx, ny); cx.rotate(0.6); p.line([[0, 0], [0, -26]], 1.4, '#eef3f7'); p.line([[0, -20], [0, -24]], 0.6, '#5c626f'); cx.restore(); p.line(smooth([[nx + 13, ny - 19], [nx + 24, ny - 12], [nx + 36, ny - 20]], 1), 0.9, G.thread);
        },
    };
}

/* ------------------------------------------------------------------ 5. the knot */
function knot(b, G) {
    const lo = 0.56; const hi = lo + 0.22 * Math.min(1.35, b.tol); const S = { T: 0, tight: 0, snaps: 0, good: 0, all: 0, from: null, x: 78, y: 52, slip: 0, st: 0, snapped: 0, lo, hi };
    const worth = () => clamp(S.good / Math.max(0.4, S.all) * 1.3) - S.snaps * 0.22;
    return {
        S, start: () => b.say('Pull the thread tight and hold it there.', b.keys ? 'Hold to pull, let go to ease off. Keep the marker in the green until the knot is tight.' : 'Drag away from the cloth. Keep the marker in the green until the knot is tight; pull too hard and it snaps.'), so: () => worth() * S.tight,
        tick(dt) {
            if (S.snapped > 0) { S.snapped -= dt; S.T = 0; return; }
            S.st += dt; S.slip = Math.sin(S.st * 1.7) * 0.07 * b.pace + Math.sin(S.st * 2.9 + 1) * 0.05 * b.pace;
            if (b.keys) S.T = clamp(S.T + (b.held ? 0.62 : -0.5) * dt * b.pace, 0, 1.1); else { const want = b.down && S.from ? Math.hypot(S.x - S.from[0], S.y - S.from[1]) / 42 + S.slip * (S.from ? 1 : 0) : 0; S.T += (clamp(want, 0, 1.1) - S.T) * Math.min(1, dt * 9); }
            const inside = S.T >= lo && S.T <= hi; if (S.T > 0.3 || S.all) S.all += dt * (S.T > 0.3 ? 1 : 0.5); if (inside) { S.good += dt; S.tight = Math.min(1, S.tight + dt / 1.9); b.sound('pull'); }
            if (S.T > 1) { S.snaps += 1; S.snapped = 0.9; S.tight = Math.max(0, S.tight - 0.35); S.from = null; b.pop(66, 40, 'Snap!', BAD); b.sound('bad'); b.buzz(40); }
            if (S.tight >= 1) b.done(worth());
        },
        down(x, y) { S.from = [x, y]; S.x = x; S.y = y; }, move(x, y, down) { if (down) { S.x = x; S.y = y; if (!S.from) S.from = [x, y]; } }, up() { S.from = null; },
        paint(cx) {
            const { p } = b; table(b); clutter(b, G); cx.save(); cx.translate(-14, 0); piece(b, G, { stitches: true, trims: G.spots.length, face: G.kind === 'toy' }); cx.restore();
            const kx = 58; const ky = 62; const hx = kx + 18 + S.T * 20 + (S.T > hi ? Math.sin(b.time * 60) * 0.7 : 0); const hy = ky - 20 - S.T * 8; const c = S.T > hi ? mix(G.thread, '#ff3a2a', 0.7) : G.thread; const loose = 1 - S.T;
            p.oval(kx, ky, 11, 11, '#0003'); p.oval(kx, ky, 10.4, 10.4, G.cloth.color); const r = 2 + 5.4 * (1 - S.tight); for (const s of [-1, 1]) { cx.save(); cx.translate(kx, ky); cx.rotate(s * 0.7); p.ring(0, -r * 0.8, r, 1.7, '#0004'); p.ring(0, -r * 0.8, r, 1.3, G.thread); cx.restore(); } p.oval(kx, ky, 2.2, 2.2, G.thread);
            if (S.snapped > 0) { p.line(smooth([[kx, ky], [kx + 8, ky - 4], [kx + 11, ky + 3]], 1), 1.4, G.thread); p.line(smooth([[88, 36], [81, 40], [79, 46]], 1), 1.4, G.thread); } else p.line(smooth([[kx, ky], [(kx + hx) / 2, (ky + hy) / 2 + loose * 14], [hx, hy]], 1), 1.4, c);
            // Finger and thumb.
            for (const [o, a] of [[-2, -0.5], [2.4, 0.1]]) { cx.save(); cx.translate(hx, hy + o); cx.rotate(a); p.box(-1, -2.6, 22, 5.2, 2.6, '#c98f6b'); p.box(-1, -2.9, 22, 5, 2.5, '#e9b692'); p.box(-0.4, -2.2, 3.4, 3.4, 1.6, '#f7d9c4'); cx.restore(); }
            p.gauge(22, 89, 56, 5, clamp(S.T), lo, hi, S.T > hi ? '#ff6a4d' : GOLD); p.ring(kx, ky, 14, 1.8, '#0006'); if (S.tight > 0) p.ring(kx, ky, 14, 1.8, MINT, -Math.PI / 2, -Math.PI / 2 + TAU * S.tight);
        },
    };
}

export const SEWING = {
    name: 'Sewing',
    steps(made) {
        const of = (tag, n = 0) => made.materials.filter(m => (m?.tags || []).includes(tag))[n]; const level = clamp(made.level || 1, 1, 3); const cloth = of('cloth') || { id: 'cotton-cloth', color: '#e8e1d0' }; const trim = of('trim');
        const kind = SHAPE_OF[made.id] || (trim ? 'coat' : level === 1 ? 'pouch' : 'quilt'); const shape = SHAPES[kind]; const closed = [...shape.pts, shape.pts[0]]; const line = track(shape.curve ? smooth(closed, 1) : straight(closed, 1));
        // Where the cloth has to be turned: the corners, or every so often round a curve.
        const stops = shape.curve ? Array.from({ length: 6 }, (_, i) => line.total * (i + 1) / 6) : closed.slice(1).map((_, i) => closed.slice(1, i + 2).reduce((d, q, j) => d + Math.hypot(q[0] - closed[j][0], q[1] - closed[j][1]), 0));
        const thread = of('thread')?.color || '#d9d2c3'; const far = (c1, c2) => { const f = (q) => parseInt(q.slice(1, 3), 16) + parseInt(q.slice(3, 5), 16) + parseInt(q.slice(5, 7), 16); return Math.abs(f(c1) - f(c2)); };
        const G = { level, kind, cloth, cloth2: of('cloth', 1), trim, thread: far(thread, cloth.color) < 130 ? mix(thread, '#7a2f2a', 0.7) : thread, line, stops, edge: null, errs: [], spots: !trim ? [] : kind === 'toy' ? [[41, 38], [59, 38]] : [[50, 50], [50, 62], [50, 74]] };
        made.G = G;
        return [
            { id: 'iron', title: 'Iron the cloth', weight: 1, how: { point: 'Drag the iron over every crease, and never let it rest.', key: 'the iron glides by itself; hold on a crease, let go when it is flat.' }, make: b => iron(b, G) },
            { id: 'cut', title: 'Cut it out', weight: 1.5, how: { point: 'Take the scissors round the chalk line from the gold dot.', key: 'hold to cut, and let go at each gold mark.' }, make: b => cut(b, G) },
            { id: 'seam', title: 'Sew the seam', weight: 2.5, how: { point: 'Hold to run the machine, and move left or right to keep the line under the needle. Slow down for pins.', key: 'hold for the pedal, and ease off in bends and before pins.' }, make: b => seam(b, G) },
            ...(G.spots.length ? [{ id: 'buttons', title: 'Sew on the buttons', weight: 1, how: { point: 'Pull the thread crosswise from the gold hole to the ringed one.', key: 'press when the needle is on the gold hole.' }, make: b => buttons(b, G) }] : []),
            { id: 'knot', title: 'Tie it off', weight: 1, how: { point: 'Drag the thread tight and hold it in the green.', key: 'hold to pull, let go to ease off, and stay in the green.' }, make: b => knot(b, G) },
        ];
    },
    finale(b, t) {
        const { p, cx, made, view: v } = b; const G = made.G; table(b); const g = cx.createRadialGradient(50, 54, 6, 50, 54, 72); g.addColorStop(0, '#fff4d0d0'); g.addColorStop(1, '#fff4d000'); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
        cx.save(); cx.translate(50, 58); cx.rotate(Math.sin(t * 3) * 0.04); const k = 0.82 * (1 + 0.05 * Math.max(0, 1 - t) * Math.sin(t * 16)); cx.scale(k, k); cx.translate(-50, -52); piece(b, G, { stitches: true, trims: G.spots.length, face: G.kind === 'toy' }); cx.restore();
        p.words(made.name, 50, 9, 7, GOLD, { weight: 800 }); if (t < 1.6 && b.rnd() < 0.3) b.bits(b.rnd(20, 80), b.rnd(25, 80), b.rnd() < 0.5 ? GOLD : '#fff', 1, 12);
    },
};
