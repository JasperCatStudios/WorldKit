/**
 * Careful players for the workbench crafts (Gigai Workshop, Sealing Tags, Sewing, Gadgetry), one with a finger and one with the action button. Each
 * is called every 16 ms with the step's state S, the step itself, the bench b and the hands h: { down(x, y), to(x, y), up(), hold(on), tap(), next() },
 * and does what a person would do by looking. Places are in the bench's own units.
 */
const JOINT = { head: [50, 45], armL: [41.5, 48], armR: [58.5, 48], legs: [50, 66], legL: [45.6, 66], legR: [54.4, 66], hair: [50, 32] };
const HANG = { head: 17, hair: 5 };
const lean = (S) => S.a + S.va * 0.35;

export const FINGER = {
    crane(S, m, b, h) { if (S.fall) return; const id = b.made.G.look.parts[S.i]; if (!id) return; const [x, y] = JOINT[id]; const to = [x, y - 9 - (HANG[id] || 0)]; if (S.part !== S.i) { S.part = S.i; h.up(); h.down(...to); S.n = 0; return; } h.to(...to); if (++S.n > 40 && Math.abs(S.hx - to[0]) < 0.6 && Math.abs(S.hy - to[1]) < 0.6 && Math.abs(S.a) < 0.05 && Math.abs(S.va) < 0.1) h.up(); },
    nerves(S, m, b, h) { if (S.phase !== 'plug' || S.tick % 30) return; const i = S.order.findIndex((_, j) => S.plugged[j] === undefined); if (i < 0) return; h.down(...m.plug(i)); h.to(...m.PORT[S.order[i]]); h.up(...m.PORT[S.order[i]]); },
    heart(S, m, b, h) { const q = S.beats.find(z => !z.lead && z.v === null); if (q && S.t >= q.at - 0.01) { h.down(50, 40); h.up(); } },
    walk(S, m, b, h) { const e = lean(S); if (S.down > 0) { h.up(); return; } const x = 50 - Math.max(-1, Math.min(1, e * 2.4)) * 30; if (!b.down) h.down(x, 70); else h.to(x, 70); },
    grind(S, m, b, h) { S.fa = (S.fa ?? 0) + 0.1; const p = [50 + Math.cos(S.fa) * 15, 55 + Math.sin(S.fa) * 15]; if (S.v > 0.755) { h.up(); h.next(); } else if (!b.down) h.down(...p); else h.to(...p); },
    write(S, m, b, h) { const t = m.lines[S.i]; if (!t) return; if (S.now !== S.i || !S.on) { S.now = S.i; S.along = S.d; h.up(); h.down(...t.at(S.d)); return; } S.along = Math.min(t.total + 1, S.along + 0.6); h.to(...t.at(S.along)); },
    ward(S, m, b, h) { if (S.tick % 14) return; const q = S.motes.find(z => !z.back && z.t > 0.3); if (q) { h.down(q.x, q.y); h.up(); } },
    stamp(S, m, b, h) { const q = m.at[S.i]; if (!q) return; if (S.on) { if (S.press > m.mid - 0.01) h.up(); } else if (S.rest <= 0 && Math.hypot(S.x - q[0], S.y - q[1]) < 2.9) h.down(50, 60); },
    iron(S, m, b, h) { const q = S.spots.find(z => z.w > 0); if (!q) { h.up(); return; } const p = [q.x + Math.cos(S.tick * 0.12) * 5, q.y + Math.sin(S.tick * 0.12) * 5]; if (!b.down) { h.down(...p); return; } const d = Math.hypot(p[0] - S.x, p[1] - S.y); const k = Math.min(1, 0.9 / (d || 1)); h.to(S.x + (p[0] - S.x) * k, S.y + (p[1] - S.y) * k); },
    cut(S, m, b, h) { const t = b.made.G.line; if (!S.on) { S.along = S.d; h.up(); h.down(...t.at(S.d)); return; } S.along = Math.min(t.total + 1, S.along + 0.6); h.to(...t.at(S.along)); },
    seam(S, m, b, h) { const pin = S.pins.some(q => !q.out && q.s - S.d < 6 && q.s > S.d); const x = 50 - S.X(S.d + 0.6); if (pin && S.v > S.slow * 0.85) { h.up(); return; } if (!b.down) { S.base = x - S.c - 50; h.down(50, 80); S.at = 50; return; } S.at += Math.max(-1, Math.min(1, x - 50 - S.c)); h.to(S.at, 80); },
    buttons(S, m, b, h) { if (S.away > 0 || S.tick % 24) return; h.down(...m.at(S.hole)); h.to(...m.at(S.hole + 1)); h.up(...m.at(S.hole + 1)); },
    cogs(S, m, b, h) { if (S.tick % 30) return; const i = S.pegs.findIndex((_, j) => !S.tray.some(w => w.on === j)); const j = S.tray.findIndex(w => w.on < 0 && w.r === S.pegs[i]?.r); if (i < 0 || j < 0) return; h.down(...m.home(j)); h.to(S.pegs[i].x, S.pegs[i].y); h.up(S.pegs[i].x, S.pegs[i].y); },
    circuit(S, m, b, h) { if (S.tick % 14) return; const q = m.next(); if (q) { h.down(...m.mid(q)); h.up(); } },
    wave(S, m, b, h) { if (S.away > 0) { h.up(); return; } if (!b.down) { h.down(50, 50); S.px = 50; S.py = 50; return; } const go = (d) => Math.max(-0.8, Math.min(0.8, d)); S.px += go((S.F - S.f) * 72); S.py -= go((S.A - S.a) * 60); h.to(S.px, S.py); },
    test(S, m, b, h) { const q = S.list.find(z => m.up(z) && !z.cat && S.t - z.at > 0.35); if (q) { h.down(...[[24, 34], [76, 34], [20, 64], [80, 64], [50, 17]][q.s]); h.up(); } },
    knot(S, m, b, h) { if (S.snapped > 0) { h.up(); return; } if (!b.down) { h.down(60, 50); S.r = 0; return; } S.r += Math.max(-0.7, Math.min(0.7, ((S.lo + S.hi) / 2 - S.T) * 12)); h.to(60 + S.r, 50); },
};
export const KEYS = {
    crane(S, m, b, h) { if (S.fall) return; const id = b.made.G.look.parts[S.i]; if (id && S.t > 0.6 && Math.abs(m.joint()[0] - JOINT[id][0]) < 0.6 && Math.abs(m.joint()[1] - JOINT[id][1]) < 4) h.tap(); },
    nerves(S, m, b, h) { if (S.phase !== 'plug' || S.t < 0.1) return; const i = S.order.findIndex((_, j) => S.plugged[j] === undefined); const free = S.limbs.filter(l => !Object.values(S.plugged).includes(l)); if (free[S.hop % free.length] === S.order[i]) h.tap(); },
    heart(S, m, b, h) { const q = S.beats.find(z => !z.lead && z.v === null); if (q && S.t >= q.at - 0.01) h.tap(); },
    walk(S, m, b, h) { if (S.tick % 9 === 0) h.hold(lean(S) < 0); },
    grind(S, m, b, h) { h.hold(S.v < 0.755); },
    write(S, m, b, h) { const t = m.lines[S.i]; if (t) h.hold(S.d < t.total - 0.4); },
    ward(S, m, b, h) { if (S.tick % 6 === 0 && S.motes.some(z => !z.back && m.edge(z) < m.rim * 0.6)) h.tap(); },
    stamp(S, m, b, h) { const q = m.at[S.i]; if (!q) return; if (S.on) { if (S.press > m.mid - 0.01) h.hold(false); } else if (S.rest <= 0 && Math.hypot(S.x - q[0], S.y - q[1]) < 2.9) h.hold(true); },
    iron(S, m, b, h) { h.hold(S.spots.some(z => z.w > 0 && Math.hypot(z.x - S.x, z.y - S.y) < 8)); },
    cut(S, m, b, h) { if (S.turn) h.hold(false); else h.hold(S.d < m.stops[S.stop] - 0.4); },
    seam(S, m, b, h) { const pin = S.pins.some(q => !q.out && q.s - S.d < 6 && q.s > S.d); h.hold(!(pin && S.v > S.slow * 0.85) && Math.abs(-S.c - S.X(S.d + 1)) < 1); },
    buttons(S, m, b, h) { if (!(S.away > 0) && m.now() === S.hole && S.tick % 8 === 0) h.tap(); },
    cogs(S, m, b, h) { const n = S.pegs.findIndex((_, j) => !S.tray.some(w => w.on === j)); const c = m.choices(); if (n >= 0 && c[S.hop % c.length] === S.pegs[n].r && S.ht > 0.25) h.tap(); },
    circuit(S, m, b, h) { const q = m.shown(); if (q && m.fits(q) && S.self > 0.25) h.tap(); },
    wave(S, m, b, h) { if (!(S.away > 0) && (S.phase === 'f' ? Math.abs(S.f - S.F) : Math.abs(S.a - S.A)) < 0.015) h.tap(); },
    test(S, m, b, h) { const q = S.list.find(m.up); if (q && !q.cat && S.t - q.at > 0.35) h.tap(); },
    knot(S, m, b, h) { h.hold(S.snapped <= 0 && S.T < (S.lo + S.hi) / 2); },
};
/** Somebody ordinary: they see things a quarter of a second late, and are a little off. */
const late = (S, k) => { (S.seen ||= []).push([S.a, S.va]); const [a, va] = S.seen[Math.max(0, S.seen.length - 16)]; return a + va * k; };
const off = (S, k) => { S.shake ??= 7; S.shake = (S.shake * 16807) % 2147483647; return (S.shake / 2147483647 - 0.5) * 2 * k; };
export const ORDINARY = {
    finger: { ...FINGER, cogs(S, m, b, h) { if (S.tick % 30) return; S.tries = (S.tries || 0) + 1; if (S.tries % 3 === 1) { const i = S.pegs.findIndex((_, j) => !S.tray.some(w => w.on === j)); const j = S.tray.findIndex(w => w.on < 0 && w.r > S.pegs[i]?.r); if (i >= 0 && j >= 0) { h.down(...m.home(j)); h.up(S.pegs[i].x, S.pegs[i].y); return; } } FINGER.cogs(S, m, b, h); }, wave(S, m, b, h) { S.off ??= [off(S, 0.05), off(S, 0.05)]; if (S.away > 0) S.off = null; else FINGER.wave({ ...S, F: S.F + S.off[0], A: S.A + S.off[1], get px() { return S.px; }, set px(v) { S.px = v; }, get py() { return S.py; }, set py(v) { S.py = v; } }, m, b, h); }, test(S, m, b, h) { const q = S.list.find(z => m.up(z) && S.t - z.at > 0.9); if (q && !(q.cat && S.hit)) { h.down(...[[24, 34], [76, 34], [20, 64], [80, 64], [50, 17]][q.s]); h.up(); } }, seam(S, m, b, h) { const x = -S.X(S.d - S.v * 0.22); if (S.pins.some(q => !q.out && q.s - S.d < 6 && q.s > S.d) && S.v > S.slow * 0.9) { h.up(); return; } if (!b.down) { h.down(50, 80); S.at = 50; return; } S.at += Math.max(-1, Math.min(1, x - S.c)); h.to(S.at, 80); }, write(S, m, b, h) { const t = m.lines[S.i]; if (!t) return; if (S.now !== S.i || !S.on) { S.now = S.i; S.along = S.d; h.up(); h.down(...t.at(S.d)); return; } S.along = Math.min(t.total + 1, S.along + 0.7); const [x, y] = t.at(S.along); if (S.tick % 9 === 0) { S.ox = off(S, 4.5); S.oy = off(S, 4.5); } h.to(x + (S.ox || 0), y + (S.oy || 0)); }, heart(S, m, b, h) { const q = S.beats.find(z => !z.lead && z.v === null); if (q && q !== S.q) { S.q = q; S.when = q.at + off(S, 0.13); } if (q && S.t >= S.when) { h.down(50, 40); h.up(); } }, walk(S, m, b, h) { const e = late(S, 0.3); if (S.down > 0) { h.up(); return; } if (Math.abs(e) < 0.06) { h.up(); return; } const x = 50 - Math.sign(e) * 24; if (!b.down) h.down(x, 70); else h.to(x, 70); } },
    keys: { ...KEYS, cogs(S, m, b, h) { S.wait = (S.wait ?? 60) - 1; if (S.wait > 0) return; const n = S.pegs.findIndex((_, j) => !S.tray.some(w => w.on === j)); const c = m.choices(); if (n >= 0 && (c[S.hop % c.length] === S.pegs[n].r || (S.wrong < 2 && c.length > 1)) && S.ht > 0.4) { h.tap(); S.wait = 30; } }, wave(S, m, b, h) { if (S.p !== S.phase + S.n) { S.p = S.phase + S.n; S.miss1 = off(S, 0.09); } if (!(S.away > 0) && Math.abs((S.phase === 'f' ? S.f - S.F : S.a - S.A) - S.miss1) < 0.02) h.tap(); }, test(S, m, b, h) { const q = S.list.find(m.up); if (q && !(q.cat && S.hit) && S.t - q.at > 0.85) h.tap(); }, seam(S, m, b, h) { if (S.tick % 12 === 0) KEYS.seam(S, m, b, h); }, knot(S, m, b, h) { if (S.tick % 14 === 0) KEYS.knot(S, m, b, h); }, cut(S, m, b, h) { if (S.w !== S.stop) { S.w = S.stop; S.miss = off(S, 4); } if (S.turn) h.hold(false); else h.hold(S.d < m.stops[S.stop] + S.miss); }, write(S, m, b, h) { const t = m.lines[S.i]; if (!t) return; if (S.w !== S.i) { S.w = S.i; S.miss = off(S, 5); } h.hold(S.d < t.total + S.miss); }, walk(S, m, b, h) { const e = late(S, 0.3); if (S.tick % 5 === 0) h.hold(e < 0); } },
};
