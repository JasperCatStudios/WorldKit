import { GOLD, MINT, BAD, TAU, clamp, mean, near, mix, smooth } from './bench.js';

/**
 * Gadgetry on the bench (fork): an invention put together and made to work. Four things to do, each its own little game:
 *   cogs      put the right wheels on the pegs, until the motor turns the last one: try things out, it is a puzzle
 *   circuit   turn the tiles until the current runs from the battery to the lamp
 *   wave      two knobs in one hand: make the wave on the screen the same as the one it should be
 *   test      the first run: thump whatever pops loose, and leave the cat alone
 * Used by bench.js.
 */
const KINDS = { 'soul-candy': 'candy', 'reiatsu-sensor': 'sensor', 'barrier-charm': 'barrier', 'spirit-lantern': 'lantern', 'signal-charm': 'signal', 'memory-replacer': 'flash' };
const SIZES = [6.4, 9.2, 12.4];
const CAT = '#26222e';

/** The inventor's corner: a pegboard with tools over a green mat. */
function shop(b, floor = 80) {
    const { p, cx, view: v } = b; const wall = cx.createLinearGradient(0, v.t, 0, floor); wall.addColorStop(0, '#1f3438'); wall.addColorStop(1, '#37595a'); cx.fillStyle = wall; cx.fillRect(v.l, v.t, v.r - v.l, floor - v.t);
    for (let x = Math.ceil(v.l / 8) * 8; x < v.r; x += 8) for (let y = Math.ceil(v.t / 8) * 8; y < floor - 3; y += 8) p.oval(x, y, 0.55, 0.55, '#0004');
    if (v.r > 112) { const x = v.r - 12; p.line([[x, 22], [x, 44]], 2.4, '#8b98a3'); p.ring(x, 19, 3.2, 1.9, '#8b98a3', -0.9, 4); p.line([[x - 9, 20], [x - 9, 32]], 1.3, '#c9d3da'); p.box(x - 11, 32, 4, 12, 1.6, '#c9573f'); p.box(v.l + 4, 16, 17, 23, 1, '#2c5f9a'); for (const y of [21, 26, 31]) p.line([[v.l + 7, y], [v.l + 18, y]], 0.5, '#bcd8f5'); p.ring(v.l + 12, 27, 5, 0.6, '#bcd8f5'); }
    const mat = cx.createLinearGradient(0, floor, 0, v.b); mat.addColorStop(0, '#8a6a48'); mat.addColorStop(1, '#4d3828'); cx.fillStyle = mat; cx.fillRect(v.l, floor, v.r - v.l, v.b - floor + 1); p.box(v.l, floor - 0.6, v.r - v.l, 1.2, 0, '#d8b98a60');
}
/** A cog: r is where its teeth meet the next one's. */
function cog(p, x, y, r, a, c, lit = false, size = 1) {
    const n = Math.round(r * 1.25); r *= size; const deep = 1.05 * size; const pts = []; for (let i = 0; i < n * 4; i++) { const k = (i % 4) < 2 ? r + deep : r - deep; const t = a + (i + [0.12, -0.12, -0.2, 0.2][i % 4]) / (n * 4) * TAU; pts.push([x + Math.cos(t) * k, y + Math.sin(t) * k]); }
    p.shape(pts.map(([q, w]) => [q + 0.7, w + 1]), '#0005'); if (lit) p.glow(GOLD, 7); p.shape(pts, c); p.plain(); p.oval(x, y, r * 0.74, r * 0.74, mix(c, '#000000', 0.16)); p.oval(x, y, r * 0.66, r * 0.66, c);
    for (let i = 0; i < 5; i++) { const t = a + i / 5 * TAU; p.oval(x + Math.cos(t) * r * 0.42, y + Math.sin(t) * r * 0.42, r * 0.13, r * 0.13, mix(c, '#1a1420', 0.6)); } p.oval(x, y, 1.7 * size, 1.7 * size, '#e6edf2'); p.oval(x, y, 0.7 * size, 0.7 * size, '#4a4f5a');
}

/* ------------------------------------------------------------------ 1. the cogs */
/** Wheels in a row that just touch, from the motor to the last one, all on the board and none in another's way. */
export function trainOf(count, rnd) {
    for (let tries = 0; tries < 4000; tries++) {
        const list = [{ x: 15, y: 28 + rnd() * 30, r: 8 }]; let ok = true;
        for (let i = 0; i <= count && ok; i++) {
            const r = i === count ? 9 : SIZES[Math.floor(rnd() * 3)]; const l = list[list.length - 1]; const a = (rnd() - 0.5) * 2.5; const d = l.r + r; const q = { x: l.x + Math.cos(a) * d, y: l.y + Math.sin(a) * d, r };
            ok = q.x + r < 95 && q.y - r > 12 && q.y + r < 69 && list.slice(0, -1).every(o => Math.hypot(o.x - q.x, o.y - q.y) > o.r + r + 2.6); list.push(q);
        }
        const sizes = new Set(list.slice(1, -1).map(q => q.r)); if (ok && sizes.size > 1) return list;
    }
    return [{ x: 15, y: 40, r: 8 }, ...Array.from({ length: count }, (_, i) => { const r = SIZES[i % 2]; return { x: 23 + r + Array.from({ length: i }, (__, j) => SIZES[j % 2] * 2).reduce((m, n) => m + n, 0), y: 40, r }; }), { x: 32 + Array.from({ length: count }, (__, j) => SIZES[j % 2] * 2).reduce((m, n) => m + n, 0), y: 40, r: 9 }];
}
function cogs(b, G) {
    const count = 2 + G.level; const line = trainOf(count, () => b.rnd()); const pegs = line.slice(1, -1); const motor = line[0]; const end = line[line.length - 1];
    const tray = [...pegs.map(q => q.r), SIZES[Math.floor(b.rnd(0, 3))]].map((r) => ({ r, on: -1 })); for (let i = tray.length - 1; i > 0; i--) { const j = Math.floor(b.rnd() * (i + 1)); [tray[i], tray[j]] = [tray[j], tray[i]]; }
    const S = { pegs, tray, drag: null, x: 50, y: 50, wrong: 0, t: 0, spin: 0, run: 0, hop: 0, ht: 0, live: 0, shake: 0 };
    const home = (i) => [50 + (i - (tray.length - 1) / 2) * 15.5, 85]; const on = (i) => tray.find(q => q.on === i); const colors = { [SIZES[0]]: mix(G.wire, '#ffffff', 0.12), [SIZES[1]]: '#c9a24e', [SIZES[2]]: '#8fa3b0' };
    /** How many wheels turn, counted from the motor. */
    function turning() { let n = 0; let was = motor; for (let i = 0; i < pegs.length; i++) { const w = on(i); if (!w || Math.abs(Math.hypot(pegs[i].x - was.x, pegs[i].y - was.y) - was.r - w.r) > 0.6) return n; n += 1; was = { ...pegs[i], r: w.r }; } return n; }
    const worth = () => 1 - Math.max(0, S.wrong - 1) * 0.07 - Math.max(0, S.t - 26 - G.level * 9) * 0.008; const choices = () => [...new Set(tray.filter(q => q.on < 0).map(q => q.r))].sort((m, n) => m - n);
    function put(w, i) {
        const q = pegs[i]; const others = [motor, end, ...pegs.map((o, j) => ({ ...o, r: j === i ? 0 : on(j)?.r || 0, j })).filter(o => o.r)];
        const big = others.some(o => Math.hypot(o.x - q.x, o.y - q.y) < o.r + w.r - 0.6); const small = b.keys && w.r !== q.r;
        if (big || small) { S.wrong += 1; S.shake = 0.4; b.pop(q.x, q.y - 8, big ? 'Too big, it jams' : 'It turns nothing', BAD); b.sound('bad'); w.on = -1; return; }
        w.on = i; b.sound('place'); b.buzz(12); const n = turning(); if (n > S.live) { b.pop(q.x, q.y - 8, ['It turns!', 'Clickety-click', 'There it goes'][n % 3], GOLD); b.bits(q.x, q.y, GOLD, 7); } else if (i <= n) { S.wrong += 1; b.pop(q.x, q.y - 8, 'It does not reach', '#fff'); } S.live = n;
        if (n === pegs.length) b.done(worth());
    }
    return {
        S, home, choices, start: () => b.say('Fit the cogs so the motor turns the last wheel.', b.keys ? 'Cogs come up one after another: press when the right size is on the lit peg.' : 'Drag cogs onto the pegs. Too big jams, too small turns nothing. Drag one off to try another.'), so: () => worth() * turning() / pegs.length,
        tick(dt) { S.t += dt; S.spin += dt * 2.2; S.shake = Math.max(0, S.shake - dt); S.live = turning(); S.ht += dt; if (S.ht > 0.95 / b.pace) { S.ht = 0; S.hop += 1; } },
        rest(dt) { S.run += dt; S.spin += dt * (2.2 + S.run * 5); },
        down(x, y) { let best = null; let d = 11; tray.forEach((w, i) => { const [hx, hy] = w.on < 0 ? home(i) : [pegs[w.on].x, pegs[w.on].y]; const e = Math.hypot(hx - x, hy - y); if (e < Math.max(8, w.on < 0 ? 8 : w.r) && e < d) { d = e; best = w; } }); if (!best) return; best.on = -1; S.drag = best; S.x = x; S.y = y; S.live = turning(); b.sound('pick'); },
        move(x, y) { S.x = x; S.y = y; },
        up(x, y) { const w = S.drag; if (!w) return; S.drag = null; const i = pegs.map((q, j) => [j, Math.hypot(q.x - x, q.y - y)]).filter(([j, d]) => !on(j) && d < 9.5).sort((m, n) => m[1] - n[1])[0]; if (i) put(w, i[0]); else b.sound('tap'); },
        press() { const n = turning(); const old = on(n); if (old) old.on = -1; const c = choices(); const r = c[S.hop % c.length]; S.ht = 0; put(tray.find(w => w.on < 0 && w.r === r), n); },
        paint(cx) {
            const { p, view: v } = b; shop(b, 72); const live = turning(); const all = live === pegs.length;
            p.box(4, 9, 92, 62, 3, '#0004'); p.box(4, 8, 92, 61, 3, mix(G.casing, '#26343a', 0.55)); for (const [x, y] of [[8, 12], [92, 12], [8, 65], [92, 65]]) { p.oval(x, y, 1.6, 1.6, '#d6dee4'); p.line([[x - 0.9, y - 0.5], [x + 0.9, y + 0.5]], 0.5, '#4a4f5a'); }
            const jig = S.shake > 0 ? Math.sin(b.time * 70) * 0.5 : 0; let way = 1; const angle = (q, k, prev) => S.spin * 8 / q * k + prev;
            pegs.forEach((q, i) => { if (on(i)) return; const next = i === live; p.oval(q.x, q.y, 3.4, 3.4, '#0005'); p.oval(q.x, q.y, 2.4, 2.4, '#d6dee4'); if (next) p.ring(q.x, q.y, 4.6 + Math.sin(b.time * 5) * 0.6, 0.9, GOLD); if (b.assist && next) p.ring(q.x, q.y, q.r, 0.5, '#ffffff70'); });
            cog(p, motor.x, motor.y, motor.r, angle(motor.r, 1, 0) + jig * 0.1, '#d86a4a', true); p.words('⚡', motor.x, motor.y - 0.1, 6, '#fff');
            pegs.forEach((q, i) => { const w = on(i); way = -way; if (w && w !== S.drag) cog(p, q.x, q.y, w.r, i < live ? angle(w.r, way, 0.12 * i) : 0.2, colors[w.r], i < live); });
            cog(p, end.x, end.y, end.r, all ? angle(end.r, -way, 0) : 0.1, all ? GOLD : '#8d86a8', all); p.words('★', end.x, end.y, 7, all ? '#fff' : '#d9d2ee');
            // The tray: every wheel at half its size, so the small and the large can be told apart.
            p.box(clamp(50 - tray.length * 8.6, v.l, 50), 76, Math.min(v.r - v.l, tray.length * 17.2), 18, 3, '#0005'); tray.forEach((w, i) => { const [x, y] = home(i); if (w.on < 0 && w !== S.drag) cog(p, x, y, w.r, 0.2, colors[w.r], false, 0.6); else p.ring(x, y, 3, 0.4, '#ffffff30'); });
            if (S.drag) { const i = pegs.findIndex((q, j) => !on(j) && Math.hypot(q.x - S.x, q.y - S.y) < 9.5); const [x, y] = i >= 0 ? [pegs[i].x, pegs[i].y] : [S.x, S.y]; cx.globalAlpha = 0.9; cog(p, x, y, S.drag.r, 0.2, colors[S.drag.r]); cx.globalAlpha = 1; }
            if (b.keys && !all) { const c = choices(); const q = pegs[live]; if (q && c.length) { cx.globalAlpha = 0.72; const r = c[S.hop % c.length]; cog(p, q.x, q.y, r, 0.2, colors[r]); cx.globalAlpha = 1; } }
        },
    };
}

/* ------------------------------------------------------------------ 2. the circuit */
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** A tile's open sides: a straight wire or a bend, turned `turn` times. */
const sides = (q) => (q.bend ? [0, 1] : [0, 2]).map(s => (s + q.turn) % 4);
/** The current's way from the battery (on the left) to the lamp (on the right), not too straight. */
function wayOf(cols, rows, rnd) {
    const start = Math.floor(rnd() * rows); let best = null;
    for (let tries = 0; tries < 300; tries++) {
        const path = [[0, start]]; const been = new Set([`0,${start}`]);
        for (let i = 0; i < cols * rows; i++) { const [x, y] = path[path.length - 1]; if (x === cols - 1 && path.length >= cols + 2) return path; const go = STEP.map(([a, c]) => [x + a, y + c]).filter(([a, c]) => a >= 0 && c >= 0 && a < cols && c < rows && !been.has(`${a},${c}`)); if (!go.length) break; const q = go[Math.floor(rnd() * go.length)]; path.push(q); been.add(`${q[0]},${q[1]}`); }
        if (path[path.length - 1][0] === cols - 1 && (!best || path.length > best.length)) best = path;
    }
    return best || Array.from({ length: cols }, (_, x) => [x, start]);
}
function circuit(b, G) {
    const cols = G.level === 1 ? 3 : 4; const rows = G.level === 3 ? 4 : 3; const path = wayOf(cols, rows, () => b.rnd()); const size = Math.min(72 / cols, 66 / rows); const ox = 50 - cols * size / 2; const oy = 51 - rows * size / 2;
    const tiles = Array.from({ length: cols * rows }, (_, i) => ({ x: i % cols, y: Math.floor(i / cols), bend: b.rnd() < 0.6, turn: Math.floor(b.rnd(0, 4)), a: 0, right: null })); const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : tiles[y * cols + x]); let need = 0;
    path.forEach(([x, y], i) => { const q = at(x, y); const dir = (o) => STEP.findIndex(([a, c]) => a === o[0] - x && c === o[1] - y); const s = [i ? dir(path[i - 1]) : 3, i < path.length - 1 ? dir(path[i + 1]) : 1]; q.bend = (s[0] + s[1]) % 2 === 1; q.right = s; const good = [0, 1, 2, 3].filter(t => sides({ ...q, turn: t }).every(k => s.includes(k))); const off = 1 + Math.floor(b.rnd(0, q.bend ? 3 : 1)); q.turn = (good[0] - off + 4) % 4; need += q.bend ? off : 1; });
    for (const q of tiles) q.a = q.turn; const end = path[path.length - 1];
    const S = { tiles, path, turns: 0, miss: 0, t: 0, self: 0, need, lit: [], on: false, run: 0 };
    const fits = (q) => sides(q).every(k => q.right.includes(k)); const next = () => path.map(([x, y]) => at(x, y)).find(q => !fits(q));
    function flow() { const lit = []; let q = at(0, path[0][1]); let from = 3; S.on = false; while (q && !lit.includes(q)) { const s = sides(q); if (!s.includes(from)) break; lit.push(q); const out = s.find(k => k !== from); if (q.x === cols - 1 && q.y === end[1] && out === 1) { S.on = true; break; } from = (out + 2) % 4; q = at(q.x + STEP[out][0], q.y + STEP[out][1]); } S.lit = lit; }
    flow();
    const worth = () => (b.keys || S.miss ? 1 - S.miss * 0.08 : 1) - Math.max(0, S.turns - need - 4 - G.level * 2) * 0.03 - Math.max(0, S.t - 26 - G.level * 12) * 0.008; const mid = (q) => [ox + (q.x + 0.5) * size, oy + (q.y + 0.5) * size];
    function turned(q) { const was = S.lit.length; flow(); if (S.lit.length > was) { b.sound('pick'); b.bits(...mid(S.lit[S.lit.length - 1]), G.glow, 5); } if (S.on) { b.pop(50, 40, 'It lights up!', GOLD); b.bits(...mid(q), GOLD, 12); b.done(worth()); } }
    return {
        S, mid, next, fits, start: () => b.say('Turn the tiles until the current reaches the lamp.', b.keys ? 'The ringed tile turns by itself. Press when it joins the lit wire to the gold arrow.' : `${b.touch ? 'Tap' : 'Click'} a tile to turn it. The current starts at the battery on the left.`), so: () => (S.on ? 1 : worth() * Math.max(0, path.findIndex(([x, y]) => !S.lit.includes(at(x, y)))) / path.length),
        tick(dt) {
            S.t += dt; S.run += dt; for (const q of tiles) q.a += (q.turn - q.a) * Math.min(1, dt * 16);
            if (b.keys) { const q = next(); if (S.now !== q) { S.now = q; S.self = 0; } S.self += dt; if (q && S.self > 0.8 / b.pace) { S.self = 0; S.ready = true; S.seen = (S.seen || 0) + 1; } }
        },
        rest(dt) { S.run += dt; for (const q of tiles) q.a += (q.turn - q.a) * Math.min(1, dt * 16); },
        /** With the button the tile shows its next places in turn; this is the one shown now. */
        shown: () => { const q = next(); return q && { ...q, turn: (q.turn + (S.seen || 0)) % 4 }; },
        down(x, y) { const q = at(Math.floor((x - ox) / size), Math.floor((y - oy) / size)); if (!q) return; q.turn += 1; S.turns += 1; b.sound('tap'); b.buzz(8); turned(q); },
        press() { const q = next(); if (!q) return; const s = this.shown(); if (fits(s)) { q.turn = s.turn; q.a = s.turn; S.seen = 0; S.self = 0; b.sound('place'); b.buzz(12); b.pop(mid(q)[0], mid(q)[1] - 6, 'Bzzt!', GOLD); turned(q); } else { S.miss += 1; b.pop(mid(q)[0], mid(q)[1] - 6, 'No contact', BAD); b.sound('bad'); } },
        paint(cx) {
            const { p } = b; shop(b, 90); p.box(ox - 5, oy - 4, cols * size + 10, rows * size + 10, 3, '#0005'); p.box(ox - 5, oy - 5, cols * size + 10, rows * size + 10, 3, '#1d5b46'); p.box(ox - 4, oy - 4, cols * size + 8, 1, 0.5, '#ffffff25');
            const now = b.keys ? next() : null; const wire = (pts, on, w = size * 0.13) => { if (on) p.glow(G.glow, 8); p.line(pts, w, on ? mix(G.glow, '#ffffff', 0.4) : G.wire); p.plain(); };
            const sy = oy + (path[0][1] + 0.5) * size; const ey = oy + (end[1] + 0.5) * size;
            const e = size / 2; const shape = (q) => (q.bend ? smooth([[0, -e], [0, -e * 0.45], [e * 0.16, -e * 0.16], [e * 0.45, 0], [e, 0]], 1) : [[0, -e], [0, e]]); const turnOf = (q) => (q === now ? q.turn + (S.seen || 0) : q.a) * TAU / 4;
            for (const q of tiles) { const [x, y] = mid(q); const h = e - 0.7; p.box(x - h, y - h, h * 2, h * 2, 1.6, S.lit.includes(q) ? '#2f7a60' : '#26694f'); p.box(x - h, y - h, h * 2, 0.6, 0.3, '#ffffff20'); }
            for (const q of tiles) { cx.save(); cx.translate(...mid(q)); cx.rotate(turnOf(q)); p.line(shape(q), size * 0.13 + 1.3, '#0c2b22'); cx.restore(); }
            for (const q of tiles) {
                const [x, y] = mid(q); const lit = S.lit.includes(q);
                cx.save(); cx.translate(x, y); const self = q === now; cx.rotate(turnOf(q)); wire(shape(q), lit && !self); if (!q.bend) { p.box(-size * 0.13, -size * 0.17, size * 0.26, size * 0.34, 1, '#e4d3a8'); for (const [k, c] of [[-0.08, '#c0504d'], [0, '#4b3a2a'], [0.08, GOLD]]) p.box(-size * 0.13, size * k - 0.5, size * 0.26, 1, 0, c); } cx.restore();
                if (self) { p.ring(x, y, size * 0.46, 1.2, GOLD); const i = path.findIndex(([a, c]) => a === q.x && c === q.y); for (const [k, c] of [[q.right[1], GOLD], [q.right[0], '#fff']]) { const [dx, dy] = STEP[k]; const [ax, ay] = [x + dx * size * 0.5, y + dy * size * 0.5]; p.shape([[ax + dx * 3, ay + dy * 3], [ax - dx + dy * 2.6, ay - dy + dx * 2.6], [ax - dx - dy * 2.6, ay - dy - dx * 2.6]].map(([m, n]) => (c === GOLD ? [m, n] : [m - dx * 2, n - dy * 2])), i >= 0 ? c : '#0000'); } }
            }
            // The battery and the lamp.
            wire([[ox - 6, sy], [ox + 0.4, sy]], true); p.box(ox - 14, sy - 6, 9, 12, 1.4, '#2a2d38'); p.box(ox - 14, sy - 6, 9, 4, 1.4, '#d9a441'); p.box(ox - 11.4, sy - 7.6, 3.8, 2, 0.6, '#d6dee4'); p.words('+', ox - 9.5, sy + 1.6, 5, '#fff', { halo: '' });
            const lx = ox + cols * size + 10; wire([[lx - 10.4, ey], [lx - 4, ey]], S.on); p.box(lx - 2.4, ey + 3, 4.8, 4.6, 0.8, '#8b98a3'); if (S.on) p.glow(GOLD, 24); p.oval(lx, ey - 1, 5.4, 5.4, S.on ? '#fff3b8' : '#51626a'); p.plain(); p.line([[lx - 1.8, ey + 1.6], [lx - 1, ey - 2], [lx, ey], [lx + 1, ey - 2], [lx + 1.8, ey + 1.6]], 0.6, S.on ? '#d98a1f' : '#9fb0b8'); p.oval(lx - 2, ey - 3.2, 1.2, 0.8, '#ffffff80', -0.6);
            // A spark that runs along the lit wire.
            if (S.lit.length) { const pts = [[ox, sy], ...S.lit.map(mid)]; const k = (S.run * 3.2) % pts.length; const i = Math.floor(k); if (pts[i + 1]) { const f = k - i; p.glow('#fff', 8); p.oval(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, 1.4, 1.4, '#fff'); p.plain(); } }
        },
    };
}

/* ------------------------------------------------------------------ 3. the wave */
function wave(b, G) {
    const rounds = G.level === 1 ? 2 : 3; const S = { n: 0, f: 0.5, a: 0.5, F: 0.5, A: 0.5, t: 0, all: 0, lock: 0, errs: [], got: [], miss: 0, phase: 'f', sweep: 0, grab: null, away: 0 };
    const place = () => { S.F0 = b.rnd(0.12, 0.88); S.A0 = b.rnd(0.25, 0.92); S.F = S.F0; S.A = S.A0; for (let i = 0; i < 60; i++) { S.f = b.rnd(0.05, 0.95); S.a = b.rnd(0.12, 0.95); if (Math.hypot(S.f - S.F, S.a - S.A) > 0.42) break; } S.t = 0; S.lock = 0; S.errs = []; S.phase = 'f'; S.sweep = b.rnd(0, 0.3); };
    place(); const off = () => Math.hypot(S.f - S.F, S.a - S.A); const free = 0.085 * b.tol;
    const say = () => b.say(`Match the glowing wave. Signal ${S.n + 1} of ${rounds}.`, b.keys ? (S.phase === 'f' ? 'First the width: press when your wave has as many bends.' : 'Now the height: press when it is just as tall.') : 'Drag left or right for more or fewer bends, and up or down for taller or flatter. Hold it steady when it fits.');
    function got(v) { S.got.push(v); S.n += 1; b.sound('good'); b.buzz(20); b.pop(50, 20, v > 0.85 ? 'Crystal clear!' : 'Signal found', v > 0.85 ? GOLD : '#fff'); b.bits(50, 44, G.glow, 12); S.grab = null; if (S.n >= rounds) { b.done(mean(S.got) - S.miss * 0.08); return; } S.away = 0.8; }
    return {
        S, start: say, so: () => S.got.reduce((q, v) => q + v, 0) / rounds - S.miss * 0.08,
        tick(dt) {
            S.all += dt; if (S.away > 0) { S.away -= dt; if (S.away <= 0) { place(); say(); } return; }
            S.t += dt; const shaky = 0.012 * G.level * b.drift; if (!b.keys) { S.F = clamp(S.F0 + Math.sin(S.t * 1.1) * shaky, 0.05, 0.95); S.A = clamp(S.A0 + Math.sin(S.t * 1.5 + 1) * shaky, 0.1, 1); }
            if (b.keys) { S.sweep += dt * 0.36 * b.pace; const k = S.sweep % 2; const at = k < 1 ? k : 2 - k; if (S.phase === 'f') { S.f = at; S.a = S.A; } else S.a = 0.12 + at * 0.88; return; }
            const e = off(); if (e < free) { S.lock += dt / 0.9; S.errs.push(e); b.sound('pull'); } else S.lock = Math.max(0, S.lock - dt * 1.6);
            if (S.lock >= 1) got(near(mean(S.errs), 0.055 * b.tol, 0.2 * b.tol) - clamp((S.t - 9) * 0.02, 0, 0.45));
        },
        rest(dt) { S.all += dt; },
        down(x, y) { S.grab = [x, y, S.f, S.a]; }, move(x, y, down) { if (down && S.grab && !(S.away > 0)) { S.f = clamp(S.grab[2] + (x - S.grab[0]) / 72); S.a = clamp(S.grab[3] - (y - S.grab[1]) / 60, 0.05, 1); } else if (down) S.grab = [x, y, S.f, S.a]; }, up() { S.grab = null; },
        press() {
            if (S.away > 0) return; const e = S.phase === 'f' ? Math.abs(S.f - S.F) : Math.abs(S.a - S.A);
            if (e > 0.17 * Math.max(1, b.tol)) { S.miss += 1; b.pop(50, 24, 'Not the same', BAD); b.sound('bad'); return; }
            const v = near(e, 0.035 * b.tol, 0.24 * b.tol); b.sound('place'); if (S.phase === 'f') { S.half = v; S.phase = 'a'; S.sweep = b.rnd(0, 0.2) + (S.A > 0.55 ? 0 : 1); b.pop(50, 24, v > 0.85 ? 'Spot on' : 'Close', v > 0.85 ? GOLD : '#fff'); say(); } else got((S.half + v) / 2);
        },
        paint(cx) {
            const { p } = b; shop(b, 84); const e = off(); const ok = S.away > 0 || e < free || S.n >= rounds; const tone = ok ? MINT : mix(GOLD, '#ff7a5c', clamp((e - free) * 2.2));
            // A scope with a round-cornered screen and its two knobs.
            p.box(5, 10, 90, 76, 6, '#0005'); p.box(5, 8, 90, 76, 6, mix(G.casing, '#4d3a30', 0.45)); p.box(11, 9, 78, 1.2, 0.6, '#ffffff38'); p.box(10, 14, 80, 48, 5, '#06140f'); cx.save(); cx.beginPath(); cx.roundRect(11, 15, 78, 46, 4); cx.clip();
            for (let x = 17; x < 90; x += 8) p.box(x, 14, 0.25, 48, 0, '#1f5a45'); for (let y = 22; y < 62; y += 8) p.box(10, y, 80, 0.25, 0, '#1f5a45'); p.box(10, 37.8, 80, 0.4, 0, '#2f8a68');
            const line = (f, a, w, c, glow) => { const pts = []; for (let x = 10; x <= 90; x += 0.8) pts.push([x, 38 - Math.sin((x - 50) / 80 * TAU * (1 + f * 4) + S.all * 3) * a * 20]); if (glow) p.glow(c, glow); p.line(pts, w, c); p.plain(); };
            line(S.F, S.A, 5, `${G.glow}55`, 8); line(S.F, S.A, 1.2, `${mix(G.glow, '#ffffff', 0.5)}a0`); line(S.f, S.a, 1.6, tone, 6); cx.restore();
            const knob = (x, v, word, on) => { p.oval(x + 0.6, 73.4, 7, 7, '#0005'); p.oval(x, 72.4, 6.8, 6.8, '#2a2d38'); p.oval(x, 72, 5.4, 5.4, on ? '#5a6075' : '#434858'); const a = -2.3 + v * 4.6 - Math.PI / 2; p.line([[x + Math.cos(a) * 2, 72 + Math.sin(a) * 2], [x + Math.cos(a) * 5, 72 + Math.sin(a) * 5]], 1.3, on ? GOLD : '#fff'); p.words(word, x + (x < 50 ? 16 : -16), 72.4, 4, '#fff'); };
            knob(18, S.f, '↔ bends', !b.keys || S.phase === 'f'); knob(82, S.a, '↕ height', !b.keys || S.phase === 'a');
            p.ring(50, 72.4, 5.4, 1.8, '#0006'); if (S.lock > 0) p.ring(50, 72.4, 5.4, 1.8, MINT, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(S.lock)); p.words(`${Math.min(S.n + 1, rounds)}/${rounds}`, 50, 72.7, 4, '#fff');
            if (!b.keys && S.t < 4 && S.all < 5) { const k = Math.sin(b.time * 3) * 4; p.words('↔', 50 + k, 91.5, 7, '#fff'); }
        },
    };
}

/* ------------------------------------------------------------------ the gadget itself */
/** What was built, about 44 high round 0, 0. on: 0 to 1, how awake it is. */
function gadget(b, G, on = 0, t = 0) {
    const { p, cx } = b; const { casing: c, glow: g, wire: w } = G; const dark = mix(c, '#1c2028', 0.45); const light = mix(c, '#ffffff', 0.35); const blink = 0.5 + 0.5 * Math.sin(t * 5); const bright = mix('#4a5560', g, 0.25 + 0.75 * on); p.oval(0, 23, 22, 2.6, '#0004');
    const bolt = (x, y) => { p.oval(x, y, 1.2, 1.2, light); p.line([[x - 0.7, y], [x + 0.7, y]], 0.35, dark); };
    if (G.kind === 'candy') {
        // A sweet dispenser with a glass dome.
        p.box(-13, 2, 26, 20, 3, dark); p.box(-13, 1, 26, 20, 3, '#c0503f'); p.box(-8, 10, 16, 8, 2, '#6b2a24'); p.oval(0, 14, 3, 3, light); p.line([[-2, 14], [2, 14]], 1, dark); p.oval(0, -8, 14, 13, `${g}38`); for (const [i, [x, y]] of [[-7, -1], [0, 0], [7, -1], [-4, -6], [4, -6], [-9, -7], [9, -7], [0, -11]].entries()) { p.oval(x, y + (on ? Math.sin(t * 7 + i) * 0.6 * on : 0), 3, 3, [g, '#f2b8c6', '#ffe08a'][i % 3]); p.oval(x - 0.9, y - 1, 0.8, 0.6, '#ffffffa0'); } p.ring(0, -8, 13.6, 0.8, '#ffffff70'); p.box(-6, -24, 12, 4, 2, '#c0503f'); p.oval(-6, -13, 1.6, 4, '#ffffff50', 0.5);
        if (on) { const k = (t * 0.7) % 1; p.oval(Math.sin(k * 9) * 2 + 14 * k, 15 + 10 * k - 14 * k * (1 - k), 3, 3, g); }
    } else if (G.kind === 'sensor') {
        p.line([[8, -14], [13, -24]], 1.2, w); if (on) p.glow(g, 10); p.oval(13, -25, 2.2, 2.2, bright); p.plain(); p.box(-14, -15, 28, 38, 4, dark); p.box(-14, -16, 28, 38, 4, c); p.oval(0, -2, 11, 11, '#1a2220'); p.oval(0, -2, 10, 10, '#f4ecd8'); cx.save(); cx.strokeStyle = '#d9584a'; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, -1, 7.4, -0.9, -0.15); cx.stroke(); cx.restore(); for (let i = 0; i < 7; i++) { const a = Math.PI + i / 6 * Math.PI; p.line([[Math.cos(a) * 8, -1 + Math.sin(a) * 8], [Math.cos(a) * 9.4, -1 + Math.sin(a) * 9.4]], 0.5, '#4a4f5a'); }
        const a = -Math.PI + 0.3 + on * (1.9 + Math.sin(t * 9) * 0.35); p.line([[0, 0], [Math.cos(a) * 8, Math.sin(a) * 8]], 1, '#b0342a'); p.oval(0, 0, 1.4, 1.4, '#33363f'); for (const x of [-7, 0, 7]) { p.oval(x, 15, 2.2, 2.2, dark); p.oval(x, 14.7, 1.8, 1.8, on && Math.floor(t * 6) % 3 === (x + 7) / 7 ? g : light); }
    } else if (G.kind === 'barrier') {
        if (on) { cx.globalAlpha = 0.3 * on; p.oval(0, 0, 32 + blink, 28 + blink, g); cx.globalAlpha = 0.9 * on; for (const k of [0, 1, 2]) p.ring(0, 0, 27 + Math.sin(t * 4 + k) - k * 6, 0.6, '#ffffff', k + t, k + t + 2.2); cx.globalAlpha = 1; }
        p.line(smooth([[-6, -16], [-9, -24], [0, -27], [9, -24], [6, -16]], 1), 1.3, w); const hex = (r) => Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6 + TAU / 12) * r, 2 + Math.sin(i * TAU / 6 + TAU / 12) * r]); p.shape(hex(20), dark); p.shape(hex(18.4), c); p.shape(hex(12), dark); if (on) p.glow(g, 16); p.shape(hex(10.4), bright); p.plain(); p.shape([[-4, -3], [0, -6], [3, -4], [-2, 2]], '#ffffff70'); for (const [x, y] of hex(15.2)) bolt(x, y);
    } else if (G.kind === 'lantern') {
        p.ring(0, -20, 6, 1.4, w, Math.PI, TAU); p.shape([[-13, -13], [13, -13], [8, -20], [-8, -20]], c); p.box(-14, -14, 28, 3, 1, dark); if (on) p.glow(g, 26 * on); p.box(-11, -11, 22, 28, 2, `${mix(g, '#ffffff', 0.2)}${on ? '90' : '40'}`); p.plain(); const s = (0.4 + on * 0.75) * (1 + 0.06 * Math.sin(t * 11)); cx.save(); cx.translate(0, 11); cx.scale(s, s); cx.fillStyle = bright; cx.beginPath(); cx.moveTo(0, -20); cx.bezierCurveTo(9, -9, 8, 0, 0, 2); cx.bezierCurveTo(-8, 0, -9, -9, 0, -20); cx.fill(); p.oval(0, -4, 2.8, 4.6, '#ffffffd0'); cx.restore(); for (const x of [-11, -0.7, 9.6]) p.box(x, -11, 1.4, 28, 0.4, dark); p.box(-14, 16, 28, 6, 1.6, dark); p.box(-14, 15, 28, 6, 1.6, c); bolt(-10, 18); bolt(10, 18);
    } else if (G.kind === 'signal') {
        for (const s of [-1, 1]) { p.line(smooth([[s * 4, -10], [s * 7, -18], [s * 13, -21]], 1), 1.2, w); p.oval(s * 13.6, -21.4, 1.9, 1.9, bright); if (on) for (const k of [0, 1, 2]) { cx.globalAlpha = on * (1 - ((t * 1.4 + k / 3) % 1)); p.ring(s * 13.6, -21.4, 3 + ((t * 1.4 + k / 3) % 1) * 10, 0.8, g); cx.globalAlpha = 1; } }
        p.oval(0, 6, 16, 15.4, mix(w, '#1c2028', 0.45)); p.oval(0, 5, 15.6, 15, w); p.oval(-5, -2, 4.4, 3, '#ffffff50', -0.5); p.box(-15, 5, 30, 2, 1, mix(w, '#1c2028', 0.5)); for (const s of [-1, 1]) { p.oval(s * 5, 1, 1.3, on ? 1.7 : 0.4, '#2a2028'); p.oval(s * 8, 3.2, 1.6, 0.8, '#ff9a8a90'); } p.ring(0, 11, 3.4, 1, '#2a2028', 0.3, Math.PI - 0.3); p.line([[-11, 18], [11, 18]], 1.4, '#c0504d');
    } else if (G.kind === 'flash') {
        // A pocket flash with a bellows and a big button.
        p.box(-9, 0, 18, 22, 2.4, dark); p.box(-9, -1, 18, 22, 2.4, c); for (let i = 0; i < 4; i++) p.box(-9.6, 5 + i * 3, 19.2, 1.5, 0.7, i % 2 ? dark : light); p.line([[0, 0], [0, -6]], 3, dark); p.box(-15, -21, 30, 16, 5, dark); p.box(-15, -22, 30, 16, 5, c); if (on) p.glow(g, 22 * on); p.oval(0, -14, 9, 6, '#1a2028'); p.oval(0, -14, 8, 5, on && Math.sin(t * 4) > 0.3 ? '#ffffff' : bright); p.plain(); p.oval(0, 18.4, 2, 1.6, '#c0503f'); bolt(-12, -9); bolt(12, -9);
        if (on && Math.sin(t * 4) > 0.3) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2; p.line([[Math.cos(a) * 15, -14 + Math.sin(a) * 11], [Math.cos(a) * 25, -14 + Math.sin(a) * 17]], 1, '#ffffffb0'); }
    } else {
        p.box(-15, -10, 30, 32, 3, dark); p.box(-15, -11, 30, 32, 3, c); cog(p, -5, 4, 7, t * on, w, on > 0.5); if (on) p.glow(g, 14); p.oval(8, -4, 3.4, 3.4, bright); p.plain(); p.line([[0, -11], [0, -20]], 1.4, w); p.oval(0, -21, 2.4, 2.4, bright); for (const y of [8, 12, 16]) p.box(5, y, 7, 1.4, 0.6, dark);
    }
}

/* ------------------------------------------------------------------ 4. the test run */
const SPOTS = [[24, 34], [76, 34], [20, 64], [80, 64], [50, 17]];
function test(b, G) {
    const count = 7 + G.level * 2; const life = 1.55 / b.pace * (b.assist ? 1.15 : 1); const list = []; let at = 0.9; let was = -1; const cats = new Set(); while (cats.size < 1 + G.level) cats.add(2 + Math.floor(b.rnd(0, count + G.level - 1)));
    for (let i = 0; i < count + cats.size; i++) { let s = Math.floor(b.rnd(0, SPOTS.length)); if (s === was) s = (s + 1) % SPOTS.length; was = s; list.push({ at, s, cat: cats.has(i), type: Math.floor(b.rnd(0, 3)), v: null, gone: 0 }); at += life + b.rnd(0.05, 0.3); if (!b.keys && G.level > 1 && i % 3 === 2) at -= life * 0.4; }
    const S = { list, t: 0, stray: 0, hit: 0, x: 50, y: 50, thump: 0, hop: 0, life }; const faults = list.filter(q => !q.cat); const up = (q) => q.v === null && S.t >= q.at && S.t < q.at + life;
    const worth = () => faults.reduce((n, q) => n + (q.v || 0), 0) / faults.length - S.stray * 0.04 - S.hit * 0.14; const power = () => faults.filter(q => q.v > 0).length / faults.length;
    function hit(q) {
        q.gone = 1e-6; S.thump = 1; S.hop = 1; [S.x, S.y] = SPOTS[q.s]; b.buzz(18);
        if (q.cat) { q.v = 0; S.hit += 1; b.pop(...SPOTS[q.s], 'Mrow! Not the cat!', BAD); b.sound('bad'); return; }
        q.v = near(S.t - q.at, life * 0.62, life * 1.5); b.sound('stamp'); b.pop(SPOTS[q.s][0], SPOTS[q.s][1] - 8, ['Bonk!', 'Thump!', 'Back in!', 'Fixed!'][list.indexOf(q) % 4], q.v > 0.9 ? GOLD : '#fff'); b.bits(...SPOTS[q.s], q.type === 1 ? '#ffffff' : GOLD, 9);
    }
    return {
        S, up, start: () => b.say('Switch it on, and thump whatever pops loose!', b.keys ? 'Press when a bolt, steam or a spark comes out. Never when it is the cat.' : `${b.touch ? 'Tap' : 'Click'} each bolt, puff of steam and spark before it is gone. Leave the cat alone.`), so: worth,
        tick(dt) {
            S.t += dt; S.thump = Math.max(0, S.thump - dt * 5); S.hop = Math.max(0, S.hop - dt * 3);
            for (const q of list) { if (!q.told && S.t >= q.at) { q.told = true; b.sound(q.cat ? 'tap' : q.type === 1 ? 'steam' : 'pick'); } if (q.gone) q.gone += dt; if (q.v === null && S.t >= q.at + life) { q.v = q.cat ? 1 : 0; q.gone = 1e-6; if (!q.cat) { b.pop(...SPOTS[q.s], 'It got away', BAD); b.sound('bad'); } } }
            const last = list[list.length - 1]; if (last.v !== null && S.t > last.at + 0.5) b.done(worth());
        },
        rest(dt) { S.t += dt; S.thump = Math.max(0, S.thump - dt * 5); },
        down(x, y) { S.x = x; S.y = y; const q = list.filter(up).map(o => [o, Math.hypot(SPOTS[o.s][0] - x, SPOTS[o.s][1] - y)]).filter(o => o[1] < 13).sort((m, n) => m[1] - n[1])[0]; if (q) hit(q[0]); else { S.stray += 1; S.thump = 1; b.sound('thud'); } },
        move(x, y) { S.x = x; S.y = y; },
        press() { const q = list.find(up); if (q) hit(q); else { S.stray += 1; S.thump = 1; b.sound('thud'); b.pop(50, 88, 'Nothing there', '#fff'); } },
        paint(cx) {
            const { p, view: v } = b; shop(b, 82); const on = power(); const rattle = b.calm ? 0 : 0.5 + 0.8 * list.filter(up).filter(q => !q.cat).length;
            cx.save(); cx.translate(50 + Math.sin(b.time * 47) * rattle * 0.6, 50 + Math.cos(b.time * 53) * rattle * 0.5 + S.hop * 1.6); cx.scale(1.24 + S.hop * 0.04, 1.24 - S.hop * 0.06); gadget(b, G, 0.15 + on * 0.85, b.time); cx.restore();
            for (const q of list) {
                const show = up(q) || (q.gone > 0 && q.gone < 0.22); if (!show) continue; const [x, y] = SPOTS[q.s]; const age = S.t - q.at; const k = q.gone ? 1 - q.gone / 0.22 : Math.min(1, age * 7); const jig = Math.sin(b.time * 34) * (q.cat ? 0 : 0.7);
                cx.save(); cx.translate(x + jig, y); cx.scale(k, k);
                if (q.cat) { const tail = Math.sin(b.time * 5) * 0.4; p.line(smooth([[6, 6], [12, 2], [11 + tail * 6, -6]], 1), 2, CAT); p.oval(0, 5, 7.6, 5.6, CAT); p.oval(0, -2.4, 6.4, 5.6, CAT); for (const s of [-1, 1]) { p.shape([[s * 6, -4], [s * 5.4, -11], [s * 1.6, -7]], CAT); p.oval(s * 2.5, -2.8, 1.5, 1.7, GOLD); p.oval(s * 2.5, -2.8, 0.5, 1.4, '#000'); p.oval(s * 3, 9.4, 2, 1.4, mix(CAT, '#ffffff', 0.15)); } p.oval(0, -0.4, 0.7, 0.5, '#f0a0a0'); p.words('♥', 9, -9, 4, '#ff9ab0'); }
                else {
                    p.ring(0, 0, 9.4, 1.3, '#0006'); p.ring(0, 0, 9.4, 1.3, mix(MINT, '#ff6a4d', clamp(age / life)), -Math.PI / 2, -Math.PI / 2 + TAU * clamp(1 - age / life));
                    if (q.type === 0) { p.box(-1.8, -1, 3.6, 8, 0.8, '#9aa7b2'); for (const o of [1, 3, 5]) p.line([[-1.8, o + 0.6], [1.8, o - 0.4]], 0.5, '#56616b'); p.oval(0, -2.6, 5, 3.6, '#d6dee4'); p.line([[-2.6, -2.6], [2.6, -2.6]], 1, '#56616b'); }
                    else if (q.type === 1) for (let i = 0; i < 5; i++) p.oval(Math.sin(i * 2.4 + b.time * 6) * 3.4, 4 - i * 2.4, 3 + i * 0.5, 2.8 + i * 0.4, `#ffffff${['e0', 'c8', 'a8', '88', '60'][i]}`);
                    else { p.glow(G.glow, 12); p.shape([[1, -7.4], [-4.4, 1], [-0.6, 1], [-1.6, 7.4], [4.6, -2], [0.8, -2]], '#ffe45a'); p.plain(); }
                }
                cx.restore();
            }
            // The mallet follows the hand; with the button it lands by itself.
            if (!b.touch || S.thump > 0) { const swing = -0.7 + S.thump * 0.75; cx.save(); cx.translate(S.x + 3, S.y + 3); cx.rotate(swing + 0.5); p.line([[0, 0], [15, 15]], 2, '#8b5a2b'); cx.rotate(Math.PI / 4); p.box(-4, -6, 8, 12, 2, '#b5493c'); p.box(-4, -6, 8, 2.4, 1, '#d97a68'); cx.restore(); }
            p.gauge(clamp(50 - 30, v.l + 4, 50), 94, 60, 3, on, 0, 0, MINT); p.words('power', 50, 90.4, 3.6, '#fff');
        },
    };
}

export const GADGETRY = {
    name: 'Gadgetry',
    steps(made) {
        const of = (tag) => made.materials.find(m => (m?.tags || []).includes(tag)); const level = clamp(made.level || 1, 1, 3);
        const G = { level, kind: KINDS[made.id] || 'box', casing: of('casing')?.color || of('binder')?.color || of('part')?.color || '#b0b8c0', wire: of('wire')?.color || '#cc7a3a', glow: of('reishi')?.color || '#8fd8ff' };
        if (G.kind === 'sensor') G.casing = mix(G.casing, '#4f7d8c', 0.6);
        made.G = G;
        return [
            { id: 'cogs', title: 'Fit the cogs', weight: 1, how: { point: 'Drag cogs onto the pegs until the motor turns the last wheel.', key: 'cogs come up one after another; press on the size that fits.' }, make: b => cogs(b, G) },
            { id: 'circuit', title: 'Join the circuit', weight: 1, how: { point: 'click a tile to turn it, until the current reaches the lamp.', key: 'a tile turns by itself; press when it joins the wire to the arrow.' }, make: b => circuit(b, G) },
            { id: 'wave', title: 'Tune the wave', weight: 1.2, how: { point: 'Drag sideways for more bends and up for a taller wave, until yours matches.', key: 'the wave changes by itself; press when the bends match, then the height.' }, make: b => wave(b, G) },
            { id: 'test', title: 'The first test run', weight: 1.3, how: { point: 'click what pops loose to thump it back in, but not the cat.', key: 'press when something pops loose, but not for the cat.' }, make: b => test(b, G) },
        ].map(s => ({ ...s, how: { ...s.how, point: s.how.point[0].toUpperCase() + s.how.point.slice(1) } }));
    },
    finale(b, t) {
        const { p, cx, made, view: v } = b; shop(b, 82); const g = cx.createRadialGradient(50, 50, 6, 50, 50, 64); g.addColorStop(0, '#fff4d0a0'); g.addColorStop(1, '#fff4d000'); cx.fillStyle = g; cx.fillRect(v.l, v.t, v.r - v.l, v.b - v.t);
        cx.save(); cx.translate(50, 56); const k = 1.36 * (1 + 0.06 * Math.max(0, 1 - t) * Math.sin(t * 16)); cx.scale(k, k); gadget(b, made.G, clamp(t * 1.5), t); cx.restore();
        p.words(made.name, 50, 9, 7, GOLD, { weight: 800 }); if (t < 1.6 && b.rnd() < 0.3) b.bits(b.rnd(20, 80), b.rnd(25, 80), b.rnd() < 0.5 ? GOLD : made.G.glow, 1, 12);
    },
};
