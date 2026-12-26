/**
 * Careful players for the workbench crafts (Gigai Workshop, Sealing Tags, Sewing), one with a finger and one with the action button. Each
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
};
export const KEYS = {
    crane(S, m, b, h) { if (S.fall) return; const id = b.made.G.look.parts[S.i]; if (id && S.t > 0.6 && Math.abs(m.joint()[0] - JOINT[id][0]) < 0.6 && Math.abs(m.joint()[1] - JOINT[id][1]) < 4) h.tap(); },
    nerves(S, m, b, h) { if (S.phase !== 'plug' || S.t < 0.1) return; const i = S.order.findIndex((_, j) => S.plugged[j] === undefined); const free = S.limbs.filter(l => !Object.values(S.plugged).includes(l)); if (free[S.hop % free.length] === S.order[i]) h.tap(); },
    heart(S, m, b, h) { const q = S.beats.find(z => !z.lead && z.v === null); if (q && S.t >= q.at - 0.01) h.tap(); },
    walk(S, m, b, h) { if (S.tick % 9 === 0) h.hold(lean(S) < 0); },
};
/** Somebody ordinary: they see things a quarter of a second late, and are a little off. */
const late = (S, k) => { (S.seen ||= []).push([S.a, S.va]); const [a, va] = S.seen[Math.max(0, S.seen.length - 16)]; return a + va * k; };
const off = (S, k) => { S.shake ??= 7; S.shake = (S.shake * 16807) % 2147483647; return (S.shake / 2147483647 - 0.5) * 2 * k; };
export const ORDINARY = {
    finger: { ...FINGER, heart(S, m, b, h) { const q = S.beats.find(z => !z.lead && z.v === null); if (q && q !== S.q) { S.q = q; S.when = q.at + off(S, 0.13); } if (q && S.t >= S.when) { h.down(50, 40); h.up(); } }, walk(S, m, b, h) { const e = late(S, 0.3); if (S.down > 0) { h.up(); return; } if (Math.abs(e) < 0.06) { h.up(); return; } const x = 50 - Math.sign(e) * 24; if (!b.down) h.down(x, 70); else h.to(x, 70); } },
    keys: { ...KEYS, walk(S, m, b, h) { const e = late(S, 0.3); if (S.tick % 5 === 0) h.hold(e < 0); } },
};
