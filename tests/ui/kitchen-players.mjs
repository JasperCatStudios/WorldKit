/**
 * Careful players for every mechanic of the Busy Kitchen, one with a finger and one with the keys. Each is called every 16 ms with the
 * stage's state and the hands: { down(x, y), to(x, y), up(), key(code), hold(code, on) }, and does what a person would do by looking.
 */
const near = (a, b, d) => Math.abs(a - b) < d;
const steer = (h, dx, dy, d = 0.03) => { h.hold('ArrowRight', dx > d); h.hold('ArrowLeft', dx < -d); h.hold('ArrowDown', dy > d); h.hold('ArrowUp', dy < -d); };
/** Goes along a list of points with the finger, a little each time. */
function trace(S, h, pts, speed) {
    S.pi ??= 0; const p = pts[S.pi]; if (!p) { h.up(); return true; }
    if (p === 'up') { h.up(); S.pi++; S.pp = null; return false; }
    if (!S.pp) { h.down(...p); S.pp = [...p]; S.pi++; return false; }
    const d = Math.hypot(p[0] - S.pp[0], p[1] - S.pp[1]); const k = Math.min(1, speed / (d || 1));
    S.pp = [S.pp[0] + (p[0] - S.pp[0]) * k, S.pp[1] + (p[1] - S.pp[1]) * k]; h.to(...S.pp); if (k === 1) S.pi++;
    return false;
}
/** Most of what is in the pan is golden on both sides. */
const tossed = (S) => { const all = S.p.flatMap(q => q.b).sort((a, b) => a - b); return all[Math.floor(all.length * 0.2)] > 0.6 || all.at(-1) > 1.02; };
const goldNow = (b) => b > 0.72;
const zig = (x0, x1, y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / n; return i % 2 ? [[x1, y], [x0, y]] : [[x0, y], [x1, y]]; }).flat();
const swipe = (h, d, c, r) => { const [x, y] = [[1, 0], [0, 1], [-1, 0], [0, -1]][d]; h.down(c.x, c.y); h.to(c.x + x * r, c.y + y * r); h.up(); };
const ARROW = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
const stirAt = (S) => 0.55 * 9 * S.dir;

export const FINGER = {
    chop(S, G, M, h) { const f = M.f(); if (S.slide > 0.05 || S.pause || S.tick % 12) return; const m = S.marks.find(q => q.cut === null); if (m) { h.down(f.x0 + f.w * m.u, f.y); h.up(); } },
    peel(S, G, M, h) { const q = M.f(); const i = S.p.findIndex(p => p < 1); if (S.in > 0.05 || i < 0) { h.up(); S.y = 0; return; } const x = q.x + q.w * (i + 0.5) / 5; if (!S.y || S.strip !== i) { h.up(); S.strip = i; S.y = q.y + 2; h.down(x, S.y); return; } S.y += q.h * 0.016 * 1.1; h.to(x, S.y); },
    grate(S, G, M, h) { const q = M.f(); if (S.p > 0.88) { h.up(); h.next(); return; } if (S.clog > 0.95) { h.up(); h.down(q.x, q.y - 6); h.up(); S.o = 0; return; } S.a = (S.a || 0) + 0.35; const y = q.y + q.h * (0.5 + 0.35 * Math.sin(S.a)); if (!S.o) { S.o = 1; h.down(q.x, y); } else h.to(q.x, y); },
    scale(S, G, M, h) { const q = M.f(); const pts = [0, 1, 2, 3, 4].flatMap(r => { const y = q.y + ((r + 0.5) / 5 - 0.5) * q.h; return [[q.x + q.w, y], [q.x - 4, y], 'up']; }); if (trace(S, h, pts, q.w * 0.03)) S.pi = 0; },
    crack(S, G, M, h) { if (S.open) return; if (S.shell.length) { const b = M.b(), s = S.shell[0]; h.down(b.x + s.x * b.r, b.y + s.y * b.r * 0.6); h.up(); return; } if (near(M.v(), 0.62, 0.03)) { h.down(5, 5); h.up(); } },
    whisk(S, G, M, h) { FINGER.stir(S, G, M, h); },
    stir(S, G, M, h) { const c = M.c(); S.fa = (S.fa || 0) + stirAt(S) * 0.016; const p = [c.x + Math.cos(S.fa) * c.r * 0.6, c.y + Math.sin(S.fa) * c.r * 0.6 * 0.62]; if (!S.o1) { S.o1 = 1; h.down(...p); } else h.to(...p); },
    gather(S, G, M, h) { if (S.show > 0 || S.tick % 20) return; const a = M.at(S.all.indexOf(S.list[S.n])); h.down(a.x, a.y); h.up(); },
    squeeze(S, G, M, h) { if (S.v + S.vv >= S.to - 0.015) { h.up(); h.next(); return; } if (S.tick % 26) return; S.d = -(S.d || 1); h.down(200, 100); h.to(200 + S.d * 80, 100); h.up(); },
    pour(S, G, M, h) { if (S.rest || S.all) { h.up(); S.o1 = 0; return; } const to = S.pours[S.n].to; const drip = S.tilt > 0.3 ? 0.42 * G.lv.k * (S.tilt - 0.3) ** 2 / 2 / 2.6 : 0; if (S.lv + drip < to - 0.012) { if (!S.o1) { S.o1 = 1; h.down(9, 9); } } else { h.up(); S.o1 = 0; } },
    knead(S, G, M, h) { if (!S.did && S.t < 0.04) swipe(h, S.d, M.c(), 90); },
    roll(S, G, M, h) { if (S.rest) return; const c = M.c(); if (S.w < S.want[0] - 0.02) { S.d = -(S.d || 1); h.down(c.x, c.y); h.to(c.x + S.d * 60, c.y); h.up(); } else if (S.h < S.want[1] - 0.02) { S.d = -(S.d || 1); h.down(c.x, c.y); h.to(c.x, c.y + S.d * 60); h.up(); } else h.next(); },
    fold(S, G, M, h) { if (S.rest) return; if (S.st === 0) { if (S.v < 0.6) { if (!S.held) h.down(50, 50); } else h.up(); } else if (S.tick % 14 === 0) swipe(h, S.turn[S.k], M.c(), 90); },
    pound(S, G, M, h) { if (!S.did && M.ph() > 0.7) { h.down(9, 9); h.up(); } },
    draw(S, G, M, h) { const c = M.c(); trace(S, h, S.path.flatMap(l => [...l.map(([x, y]) => [c.x + x * c.r, c.y + y * c.r * c.k]), 'up']), 9); },
    score(S, G, M, h) { FINGER.draw(S, G, M, h); },
    toss(S, G, M, h) { const p = M.pan(); if (tossed(S)) h.next(); else if (S.air <= 0 && S.p.reduce((a, q) => a + q.b[q.side], 0) / S.p.length > Math.min(0.72, S.go || 0.12)) { S.go = (S.go || 0.12) + 0.09; h.down(p.x, p.y); h.to(p.x, p.y - 90); h.up(); } },
    flip(S, G, M, h) { const r = M.span(); if (S.z > 0) { if (S.o1) h.to(S.gx + (S.cx - S.gp) * r, 200); return; } if (S.end) return; h.up(); S.o1 = 0; if (goldNow(S.b[S.side])) { S.o1 = 1; S.gx = 200; S.gp = S.px; h.down(200, 300); h.to(200, 200); } },
    fry(S, G, M, h) { if (S.tick % 6) return; const i = S.p.findIndex(q => q.st === 1 && goldNow(q.b)); const j = S.p.findIndex(q => q.st === 0); const pick = i >= 0 ? i : S.p.filter(q => q.st === 1).length < 3 ? j : -1; if (pick >= 0) { const a = M.at(pick); h.down(a.x, a.y); h.up(); } },
    skim(S, G, M, h) { const f = [...S.foam].sort((a, b) => b.s - a.s)[0]; if (!f) { h.up(); S.o1 = 0; return; } const c = M.c(); S.w = -(S.w || 1); const p = [c.x + (f.x + S.w * 0.12) * c.r, c.y + f.y * c.r * 0.62]; if (!S.o1) { S.o1 = 1; h.down(...p); } else h.to(...p); },
    drain(S, G, M, h) { const [a, z] = M.band(); const on = S.tilt + S.v * 0.32 < (a + z) / 2; if (on && !S.o1) { S.o1 = 1; h.down(9, 9); } else if (!on && S.o1) { S.o1 = 0; h.up(); } },
    thread(S, G, M, h) { const w = S.want[S.n]?.[S.on.length]; const b = S.belt.filter(q => near(q.x, 0.5, 0.065)).sort((x, y) => Math.abs(x.x - 0.5) - Math.abs(y.x - 0.5))[0]; if (!S.stab && b && b.k === w && near(b.x, 0.5, 0.03)) { h.down(9, 9); h.up(); } },
    grill(S, G, M, h) { const i = S.s.findIndex(s => !s.off && goldNow(s.b[s.side])); if (i >= 0) { const a = M.at(i); h.down(a.x, a.y); h.up(); } },
    bake(S, G, M, h) { if (S.b > 0.84) { h.next(); return; } if (S.h < 0.45 && S.tick % 6 === 0) { h.down(9, 9); h.up(); } },
    spread(S, G, M, h) { const c = M.c(), p = M.pot(); if (S.load < 0.05) { S.back = S.back || S.pp; h.to(p.x, p.y); return; } if (S.pi > 0 && M.cov() > 0.97) { h.up(); h.next(); return; } trace(S, h, [...zig(c.x - c.w / 2, c.x + c.w / 2, c.y - c.h * 0.46, c.y + c.h * 0.46, 8), ...zig(c.x - c.w / 2, c.x + c.w / 2, c.y - c.h * 0.46, c.y + c.h * 0.46, 8)], c.w * 0.03); if (S.back) S.back = null; },
    season(S, G, M, h) { const i = [0, 1, 2].find(k => S.v[k] < S.o.taste[k] - 0.01); if (i === undefined) { h.up(); h.next(); return; } const j = M.at(i); if (S.held !== i) { h.up(); h.down(j.x, j.y + 10); } S.w = -(S.w || 1); h.to(j.x, j.y + 10 + S.w * 9); },
    stack(S, G, M, h) { if (!S.fall && !S.rest && near(S.x, M.top(), 0.1)) { h.down(9, 9); h.up(); } },
};
export const KEYS = {
    ...FINGER,
    chop(S, G, M, h) { h.key('Tab'); if (S.slide > 0.05 || S.pause) return; const n = S.marks.length + 1; if (S.marks.some(m => m.cut === null && Math.abs(m.u - S.hover) * n < 0.12)) h.key('Space'); },
    peel(S, G, M, h) { const i = S.p.findIndex(p => p < 1); h.hold('Space', S.in <= 0.1 && S.sel === i); if (i >= 0 && S.sel !== i) h.key(S.sel < i ? 'ArrowRight' : 'ArrowLeft'); },
    grate(S, G, M, h) { if (S.p > 0.88) h.next(); else if (S.clog > 0.95) h.key('ArrowLeft'); else if (S.tick % 8 === 0) h.key(S.k === 'ArrowUp' ? 'ArrowDown' : 'ArrowUp'); },
    scale(S, G, M, h) { h.key('Tab'); const s = S.c.filter(q => q.on && M.inside(q)); if (!s.length) return; const row = Math.min(...s.map(q => q.v)); const line = s.filter(q => q.v === row); const right = Math.max(...line.map(q => q.u)); if (S.go !== row) { h.hold('Space', false); if (S.kx < right + 0.04 || Math.abs(S.ky - row) > 0.04) { steer(h, right + 0.08 - S.kx, row - S.ky); return; } S.go = row; } h.hold('Space', true); steer(h, -1, 0); if (S.kx < Math.min(...line.map(q => q.u)) - 0.04) S.go = null; },
    crack(S, G, M, h) { if (S.open) return; if (S.shell.length || near(M.v(), 0.62, 0.03)) h.key('Space'); },
    whisk(S, G, M, h) { KEYS.stir(S, G, M, h); },
    stir(S, G, M, h) { h.hold('Space', S.w * S.dir / 9 < 0.57); },
    gather(S, G, M, h) { if (S.show > 0 || S.tick % 8) return; const i = S.all.indexOf(S.list[S.n]); const cols = 4; if (S.sel === i) h.key('Space'); else if (Math.floor(S.sel / cols) !== Math.floor(i / cols)) h.key(S.sel < i ? 'ArrowDown' : 'ArrowUp'); else h.key(S.sel < i ? 'ArrowRight' : 'ArrowLeft'); },
    squeeze(S, G, M, h) { if (S.v + S.vv >= S.to - 0.015) { h.next(); return; } if (S.tick % 26 === 0) h.key(S.side === 1 ? 'ArrowLeft' : 'ArrowRight'); },
    pour(S, G, M, h) { if (S.rest || S.all) { h.hold('Space', false); return; } const drip = S.tilt > 0.3 ? 0.42 * G.lv.k * (S.tilt - 0.3) ** 2 / 2 / 2.6 : 0; h.hold('Space', S.lv + drip < S.pours[S.n].to - 0.012); },
    knead(S, G, M, h) { if (!S.did && S.t < 0.04) h.key(ARROW[S.d]); },
    roll(S, G, M, h) { h.hold('ArrowRight', !S.rest && S.w < S.want[0] - 0.02); h.hold('ArrowUp', !S.rest && S.w >= S.want[0] - 0.02 && S.h < S.want[1] - 0.02); if (!S.rest && S.w >= S.want[0] - 0.02 && S.h >= S.want[1] - 0.02) h.next(); },
    fold(S, G, M, h) { h.hold('Space', !S.rest && S.st === 0 && S.v < 0.6); if (!S.rest && S.st === 1 && S.tick % 14 === 0) h.key(ARROW[S.turn[S.k]]); },
    pound(S, G, M, h) { if (!S.did && M.ph() > 0.7) h.key('Space'); },
    draw(S, G, M, h) { h.key('Tab'); const pts = S.path.flatMap(l => [...l, 'up']); S.pi ??= 1; const p = pts[S.pi]; if (!p) { h.hold('Space', false); steer(h, 0, 0); return; } if (p === 'up') { h.hold('Space', false); S.move = 1; S.pi++; return; } const dx = p[0] - S.cur.x, dy = p[1] - S.cur.y; if (Math.hypot(dx, dy) < 0.03) { S.move = 0; S.pi++; return; } h.hold('Space', !S.move); const flat = Math.abs(dx) * 1.4 > Math.abs(dy); steer(h, flat || S.tick % Math.max(1, Math.round(Math.abs(dy) / 1.4 / Math.max(0.01, Math.abs(dx)))) === 0 ? dx : 0, !flat || S.tick % Math.max(1, Math.round(Math.abs(dx) * 1.4 / Math.max(0.01, Math.abs(dy)))) === 0 ? dy : 0, 0.008); },
    score(S, G, M, h) { KEYS.draw(S, G, M, h); },
    toss(S, G, M, h) { if (tossed(S)) h.next(); else if (S.air <= 0 && S.p.reduce((a, q) => a + q.b[q.side], 0) / S.p.length > Math.min(0.72, S.go || 0.12)) { S.go = (S.go || 0.12) + 0.09; h.key('Space'); } },
    flip(S, G, M, h) { if (S.z > 0) { steer(h, S.cx - S.px, 0, 0.02); return; } steer(h, 0, 0); if (!S.end && goldNow(S.b[S.side])) h.key('Space'); },
    fry(S, G, M, h) { if (S.tick % 6) return; const i = S.p.findIndex(q => q.st === 1 && goldNow(q.b)); const j = S.p.findIndex(q => q.st === 0); const pick = i >= 0 ? i : S.p.filter(q => q.st === 1).length < 3 ? j : -1; if (pick >= 0) h.key(`Digit${pick + 1}`); },
    skim(S, G, M, h) { h.key('Tab'); const f = [...S.foam].sort((a, b) => b.s - a.s)[0]; h.hold('Space', Boolean(f)); steer(h, f ? f.x - S.kx : 0, f ? f.y - S.ky : 0, 0.06); },
    drain(S, G, M, h) { const [a, z] = M.band(); h.hold('Space', S.tilt + S.v * 0.32 < (a + z) / 2); },
    thread(S, G, M, h) { const w = S.want[S.n]?.[S.on.length]; const b = S.belt.filter(q => near(q.x, 0.5, 0.03))[0]; if (!S.stab && b && b.k === w) h.key('Space'); },
    grill(S, G, M, h) { const i = S.s.findIndex(s => !s.off && goldNow(s.b[s.side])); if (i >= 0) h.key(`Digit${i + 1}`); },
    bake(S, G, M, h) { if (S.b > 0.84) h.next(); else if (S.h < 0.45 && S.tick % 6 === 0) h.key('Space'); },
    spread(S, G, M, h) {
        h.key('Tab');
        const c = M.c(), p = M.pot();
        if (M.cov() > 0.97) { h.next(); return; }
        if (S.load < 0.05) S.dip = 1;
        if (S.load >= 1) S.dip = 0;
        if (S.dip) { steer(h, p.x - S.x, p.y - S.y, 8); return; }
        // Row by row, there and back, and again from the top while there are bare spots.
        S.way ??= zig(c.x - c.w / 2, c.x + c.w / 2, c.y - c.h * 0.44, c.y + c.h * 0.44, 8);
        const [x, y] = S.way[(S.pi ??= 0) % S.way.length];
        if (near(x, S.x, 9) && near(y, S.y, 9)) S.pi++;
        steer(h, x - S.x, y - S.y, 8);
    },
    season(S, G, M, h) { const i = [0, 1, 2].find(k => S.v[k] < S.o.taste[k] - 0.01); if (i === undefined) { h.hold('Space', false); h.next(); return; } h.hold('Space', S.sel === i); if (S.sel !== i) h.key(S.sel < i ? 'ArrowRight' : 'ArrowLeft'); },
    stack(S, G, M, h) { if (!S.fall && !S.rest && near(S.x, M.top(), 0.1)) h.key('Space'); },
};
