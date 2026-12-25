import { DRILLS } from '../../src/drill-games/index.js';
import { H, clamp } from '../../src/drill-games/kit.js';
import { ready, nearest, far, zone } from '../../src/drill-games/weapons.js';
import { zoneAt, dance, kata } from '../../src/drill-games/lance.js';
import { TAP } from '../../src/drill-games/devil.js';
import { SPOTS, LANES } from '../../src/drill-games/bc.js';

/** Robots that play the drill games for the tests: well, or carelessly. */
const { sword, axe, brawling, relic, authority, reason, faith, kido, cero, training } = DRILLS;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a)), wrap = wrapA;
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), gapOf = gap, dirTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

/** Robots for the checks: 'key' plays with the button, 'point' with the mouse, 'thumb' drags like a finger. care 1 plays well, 0 badly. */
export function lancer(s, how, care = 1) {
    const b = s.bot ||= { n: 0, was: false, down: false }; let to = null, go = false, orbit = false; const rnd = () => s.rng();
    if (s.foes) { const g = dance.goal(s); if (g) { const d = gap(g, s), T = g.kind === 'T', L = dance.line(s, s.aim), on = Math.abs(wrapA(dirTo(s, g) - s.aim)) < 0.12, z = L.length ? zoneAt(s, L[0].u) : -1; const [vx, vy] = dance.drift(s, T && g.state === 'aim'); to = { x: s.x + vx * 60, y: s.y + vy * 60 }; orbit = T && g.state === 'aim'; const open = s.t < g.open && z >= 0, tip = z === 2 && !(L[0].f.push > 0); go = on && !s.wait && s.t > b.n && (T ? open : tip || open || (d < 70 && g.wind > 0.2)); if (care < 0.5) { to = { x: s.x + Math.cos(s.t * 0.7) * 50, y: s.y + Math.sin(s.t * 1.1) * 50 }; go = rnd() < 0.03; orbit = Math.sin(s.t) > 0; } } }
    else { const q = kata.now(s); if (q) { const d = gap(s, q); to = { x: q.x, y: q.y }; go = Boolean(kata.target(q)) && d < 12 && !s.wait && s.t > b.n; orbit = d > 9; if (care < 0.5) { to = { x: q.x + Math.cos(s.t) * 90, y: q.y + Math.sin(s.t) * 90 }; go = rnd() < 0.03; orbit = rnd() < 0.5; } } }
    if (how === 'key') { if (b.tap > 0) { b.tap--; const hold = b.tap > 2, i = { x: 0, y: 0, hold, press: hold && !b.was, letGo: !hold && b.was }; b.was = hold; return i; } if (go && !b.was) { b.tap = 6; b.n = s.t + 0.2; } const hold = orbit && !go, i = { x: 0, y: 0, hold, press: hold && !b.was, letGo: !hold && b.was }; b.was = hold; return i; }
    if (how === 'thumb') { if (b.lift) { b.lift = false; b.down = false; return { x: b.x, y: b.y, up: true, over: false }; } if (go && b.down) { b.lift = true; return { x: b.x, y: b.y, down: true, over: true }; } if (go) { b.n = s.t + 0.2; b.x = 200; b.y = 400; b.down = true; b.lift = true; return { x: 200, y: 400, hit: true, down: true, over: true }; } if (!to) return { x: 0, y: 0 }; const dx = to.x - s.x, dy = to.y - s.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 40) * 46; if (d < 6 && b.down) { b.lift = true; return { x: b.x, y: b.y, down: true, over: true }; } if (d < 6) return { x: 0, y: 0 }; const hit = !b.down; b.down = true; if (hit) { b.x = 200; b.y = 400; return { x: 200, y: 400, hit, down: true, over: true }; } b.x = 200 + dx / d * k; b.y = 400 + dy / d * k; return { x: b.x, y: b.y, down: true, over: true, moved: true }; }
    if (go) b.n = s.t + 0.2; const i = { x: to?.x ?? s.x, y: to?.y ?? s.y, over: true, moved: !go, hit: go, down: go }; return i;
}

const BOTS = {
    sword(s, key, care, b) {
        const L = s.foes.filter(f => ready(s, f)); if (b.run?.length) return { drag: b.run.shift() }; if (s.dash || s.wait || s.t < b.n || !L.length) return {}; const f = nearest(s, L);
        if (care > 0.5 && sword.risk(s)) { if (sword.guard(sword.slide(s, sword.risk(s)), s.lv.room) < 2) return {}; b.n = s.t + 0.15; return key ? { hold: true } : { tap: { x: f.x, y: f.y } }; } if (key) { if (care > 0.5 ? zone('sword', Math.abs(sword.side(s)), s.lv.room) === 2 && f.wind < 0.1 : s.rng() < 0.03) { b.n = s.t + 0.1; return { hold: true }; } return {}; }
        if (care < 0.5) { b.n = s.t + 1; b.run = [{ x: s.x, y: s.y }, { x: s.rng() * s.W, y: s.rng() * H }]; } else { b.n = s.t + 0.25; const P = sword.way(s, f, 44); b.run = [P[0], { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2 }, P[1]]; } return { drag: b.run.shift() };
    },
    axe(s, key, care, b) { const L = s.foes.filter(f => ready(s, f)), f = nearest(s, L); if (!f) return {}; const q = axe.hits(s, L), full = s.lift >= axe.FULL, risk = L.some(p => p.wind > 0.45 / s.lv.pace), blue = q.filter(p => p.z === 2 && !(p.f.push > 0)); let hold = far(f, s) < 300; if (s.lost || s.wait) hold = false; else if (s.lift > 0.1 && ((full && blue.length && (blue.length === L.length || q.some(p => p.u < 104) || s.lift > 2)) || (risk && q.length) || s.lift > axe.TIRED - 0.2)) hold = false; if (care < 0.5) hold = s.t % 3 < 2.6; const p = { x: f.x, y: f.y }; return key ? { hold } : hold ? { drag: p } : { at: p }; },
    brawling(s, key, care, b) { let side = 0; const P = brawling.now(s); if (s.flurry > 0) side = -(s.lastSide || 1); else if (P && s.t - s.up > (care > 0.5 ? 0.25 : 0.6)) side = (P.swing ? -P.side : P.side) * (care < 0.5 && s.rng() < 0.6 ? -1 : 1); if (key) { if (b.go > 0) { b.go--; return { hold: true }; } if (b.off > 0) { b.off--; return {}; } if (side && !s.wait) { b.go = side > 0 ? 14 : 3; b.off = 5; return { hold: true }; } return {}; } if (!side || s.wait || s.t < b.n) return {}; b.n = s.t + 0.12; return { tap: { x: s.W / 2 + side * 100, y: 250 } }; },
    relic(s, key, care, b) { if (s.mode === 'charge') { const hold = care > 0.5 ? s.crack < 0.45 : true; return key ? { hold } : hold ? { drag: { x: s.cx, y: s.cy } } : {}; } if (s.mode !== 'trace') return {}; if (care < 0.5) return key ? { hold: s.t % 1 < 0.5 } : { drag: { x: s.cx, y: s.cy } }; if (key) return { hold: !s.moving || relic.bright(s.d, s.strokes[s.rounds[s.round][s.k]].len) }; const p = relic.spot(s, s.k, s.d + 6); return { drag: p }; },
};

/** Robots for the checks. how: 'key' (one button) or 'point'. care 1: plays well, 0: badly. Returns the input for this step. */
function feTrainee(s, how, care = 1) {
    const b = s.bot ||= { was: false, down: false, n: 0 }, key = how === 'key'; let hold = false, at = null, tap = false; const late = (1 - care) * (0.5 + s.rng());
    if (/kata|dance/.test(s.id)) return lancer(s, how, care);
    if (BOTS[s.id]) { const q = BOTS[s.id](s, key, care, b); if (key) { const i = { x: 0, y: 0, hold: Boolean(q.hold), press: Boolean(q.hold && !b.was), letGo: !q.hold && b.was }; b.was = Boolean(q.hold); return i; } const p = q.drag || q.tap || q.at, on = Boolean(q.drag || q.tap), i = { x: p?.x ?? 0, y: p?.y ?? 0, over: Boolean(p), moved: Boolean(p), down: on, hit: on && !b.down, up: !on && b.down }; b.down = on && !q.tap; return i; }
    if (s.id === 'armor') { const T = s.threat; hold = Boolean(T && T.kind !== 'magic' && s.t > T.lands - 0.4 + late && !(T.met && s.t > T.lands + 0.12)); if (care < 0.2) hold = s.rng() < 0.5 ? b.was : !b.was; if (!key) { const i = { x: 300, y: 300, over: true, down: hold, hit: hold && !b.down, up: !hold && b.down }; b.down = hold; return i; } }
    if (s.id === 'authority') { const P = authority.power(s), f = s.foes.filter(f => (f.n < P || (s.spirit >= 1 && f.n < Math.ceil(s.n * 1.6) + 2)) && !s.foes.some(q => q.n >= P && q !== f && Math.hypot(q.x - f.x, q.y - f.y) < 110)).sort((a, c) => a.n - c.n)[0], q = care > 0.5 && !f ? [...s.lost].sort((a, c) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(c.x - s.x, c.y - s.y))[0] : f || s.foes[0]; const g = q || { x: s.W / 2, y: 300 }; if (care < 0.5 && s.t > b.n) { b.n = s.t + 1; b.g = { x: s.rng() * s.W, y: s.rng() * H }; } const to = care < 0.5 && b.g ? b.g : g;
        const danger = care > 0.5 && s.foes.filter(q => q !== f && q.n >= P).map(q => ({ q, d: Math.hypot(q.x - s.x, q.y - s.y) })).sort((a, c) => a.d - c.d)[0]; let aim = to; if (danger && danger.d < 150) { const q = danger.q, side = Math.sign((to.x - s.x) * (q.y - s.y) - (to.y - s.y) * (q.x - s.x)) || 1, dx = (s.x - q.x) / danger.d, dy = (s.y - q.y) / danger.d; aim = { x: clamp(s.x + dx * 60 - dy * side * -70, 40, s.W - 40), y: clamp(s.y + dy * 60 + dx * side * -70, 100, H - 30) }; }
        const ready = f && s.spirit >= 1 && Math.hypot(f.x - s.x, f.y - s.y) < 150;
        if (key) { if (b.tap > 0) { b.tap--; hold = b.tap > 2; } else if (s.t > b.n) { const go = care < 0.5 || f && (f.n < s.n || s.spirit >= 1); if (ready && s.goal === f && s.spirit >= 1) { b.tap = 26; hold = true; b.n = s.t + 0.6; } else if (!s.auto || (go && s.goal !== f)) { b.tap = 6; hold = true; b.n = s.t + (care < 0.5 ? 1.5 : 0.2); } } } else { const tapNow = ready && !b.tapped; const i = { x: aim.x, y: aim.y, over: true, moved: true, down: tapNow, hit: tapNow, up: b.tapped }; b.tapped = tapNow; return i; } }
    if (s.id === 'reason') { const f = reason.front(s)[0], best = s.ways.map((w, k) => [w.p.length * (f && f.weak === w.e ? 2 : 1), k]).sort((a, c) => c[0] - a[0])[0]; if (key) hold = Boolean(f && s.t > b.n && !s.wait && best && (s.pick === best[1] || care < 0.5) && s.t - s.pickAt > 0.15); if (key && hold) b.n = s.t + 0.5 + late * 4; if (!key) { if (!b.run?.length && f && s.t > b.n && best) { b.run = s.ways[care < 0.5 ? s.ways.length - 1 : best[1]].p.flatMap(k => [k, k, k, k]); b.n = s.t + 1.4 + late * 5; } if (b.run?.length) { const q = reason.spot(s, b.run.shift()), i = { ...q, over: true, moved: true, down: true, hit: !b.down }; b.down = true; return i; } const i = { x: 0, y: 0, over: false, up: b.down }; b.down = false; return i; } }
    if (/faith|healing/.test(s.id)) { const P = s.sick[s.who], free = s.phase === 'idle' && P && !P.end && s.ways.length && s.t > b.n; if (key) hold = Boolean(free && !b.was && (care < 0.5 || s.pick === 0)); else { if (!b.run?.length && free) { const w = care < 0.5 ? s.ways.at(-1) : s.ways[0], p = faith.spot(s, w.a), q = faith.spot(s, w.b); b.run = [p, p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, q]; b.n = s.t + 0.3; } if (b.run?.length) { const i = { ...b.run.shift(), over: true, moved: true, down: true, hit: !b.down }; b.down = true; return i; } const i = { x: 0, y: 0, over: false, up: b.down }; b.down = false; return i; } }
    if (key) { const i = { x: 0, y: 0, hold, press: hold && !b.was, letGo: !hold && b.was }; b.was = hold; return i; }
    if (at && care < 0.5) { at.x += (s.rng() - 0.5) * 260; at.y += (s.rng() - 0.5) * 260; }
    const i = { x: at?.x ?? 0, y: at?.y ?? 0, over: Boolean(at), moved: Boolean(at), hit: Boolean(tap), down: Boolean(tap) }; return i;
}

const BOT = {
    guard(s, key, care, b) { const n = s.blows.find(q => !q.done && q.from <= s.t); if (!n || n.lands - s.t > (care > 0.5 ? 0.4 : 0.1) || s.at === n.spot || s.t < b.n) return {}; b.n = s.t + 0.13; if (care < 0.5 && s.rng() < 0.6) return {}; return key ? { hold: true } : { tap: { x: s.x, y: SPOTS[n.spot] } }; },
    sensing(s, key, care, b) { if (s.wait || s.t < b.n) return {}; const L = s.all.filter(q => q.at <= s.t && !q.gone && s.t - q.seen < 0.5 && gapOf(q, s) < s.reach).sort((a, c) => gapOf(a, s) - gapOf(c, s)), f = L[0]; if (care < 0.5) { b.n = s.t + 0.8; return key ? { hold: true } : { tap: { x: s.rng() * s.W, y: 320 } }; } if (!f || f.friend) return {}; b.n = s.t + 0.3; return key ? { hold: true } : { tap: { x: f.x, y: f.y } }; },
    kido(s, key, care, b) {
        const L = s.foes.filter(f => !f.gone && f.x < s.W - 20).sort((a, c) => a.x - c.x), f = L[0]; if (!f) return {}; if (care < 0.5) { const hold = s.t % 1.9 < 1.5, p = { x: s.W * (0.4 + 0.4 * Math.sin(s.t)), y: 300 }; return key ? { hold } : hold ? { drag: p } : { at: p }; }
        const free = L.find(q => kido.free(s, q)), held = L.filter(q => s.t < q.bound).length; if (!s.on && b.act !== 'cast' && free === f && f.x < s.W * 0.62 && !held && !s.wait && L.length > 1) { b.act = 'bind'; b.till = s.t + 0.08; }
        const t = kido.best(s, 100), p = { x: t.x, y: t.y }; if (b.act === 'bind') { const hold = s.t < b.till, q = { x: free?.x ?? f.x, y: free?.y ?? f.y }; if (!hold) b.act = ''; return key ? { hold } : hold ? { drag: q } : { at: q }; }
        const need = L.some(q => q.k === 'g') || L.length > 2 ? 0.8 : 0.45, hold = !(s.on && s.chant >= (f.x < s.x + 130 ? 0.2 : need)); b.act = hold ? 'cast' : ''; return key ? { hold } : hold ? { drag: p } : { at: p };
    },
    cero(s, key, care, b) {
        const L = s.foes.filter(f => !f.gone && f.x < s.W - 10), foes = L.filter(f => f.k !== 'p').sort((a, c) => a.x - c.x), o = cero.hand(s), dirTo = (q) => Math.atan2(q.y - 34 - o.y, q.x - o.x), clear = foes.filter(f => !L.some(q => q.k === 'p' && Math.abs(dirTo(q) - dirTo(f)) < Math.atan(34 / Math.max(40, q.x - o.x)) + 0.03)), f = clear.includes(b.foe) ? b.foe : clear[0] || foes[0]; b.foe = f; if (care < 0.5) return key ? { hold: true } : { drag: { x: s.W, y: 300 + Math.sin(s.t) * 200 } }; if (!f) return {};
        const soul = L.some(q => q.k === 'p' && Math.abs(Math.atan2(q.y - 34 - o.y, q.x - o.x) - s.a) < Math.atan(cero.body.p * 1.4 / Math.max(40, q.x - o.x)) + 0.02); if (key) { const hit = foes.some(q => cero.on(s, q) || (s.firing && Math.abs(Math.atan2(q.y - 34 - o.y, q.x - o.x) - s.a) < 0.16)); return { hold: !soul && hit && (s.firing || s.fuel > 0.3) }; }
        const p = { x: f.x, y: f.y - 34 }, near = Math.abs(Math.atan2(p.y - o.y, p.x - o.x) - s.a) < 0.12; return !soul && near && (s.firing || s.fuel > 0.3) ? { drag: p } : { at: p };
    },
    fullbring(s, key, care, b) {
        const L = s.foes.filter(f => !f.gone && s.t > f.at + 0.2), f = L.sort((a, c) => gapOf(a, s) - gapOf(c, s))[0]; if (care < 0.5) return key ? { hold: s.t % 5 < 4.6 } : { drag: { x: s.W * 0.2, y: 400 } }; if (!f) return {}; const T = s.held;
        if (key) return !T && b.was ? {} : { hold: !(T && s.grip < 0.18) && !(T && s.t - s.fresh > 0.7 && gapOf(f, s) > 150 && gapOf(f, s) < 330 && s.t > (b.n || 0) && (b.n = s.t + 1.2)) };
        if (!T) { if (b.down) return {}; const q = s.things.filter(k => !k.broken).sort((a, c) => gapOf(a, f) - gapOf(c, f))[0]; return q ? { drag: { x: q.x, y: q.y } } : {}; } if (s.grip < 0.1) return {}; const d = gapOf(T, f) || 1; if (!b.over || s.t > b.over.t) b.over = { t: s.t + 0.42, x: clamp(f.x + (f.x - T.x) / d * 90, 30, s.W - 30), y: clamp(f.y - 22 + (f.y - T.y) / d * 90, 100, H - 30) }; return { drag: b.over };
    },
};
/** A robot that plays, for the checks. how: key or point. care: 1 plays well, 0 plays carelessly. */
function bleachTrainee(s, how, care = 1) {
    const b = s.bot ||= { was: false, down: false, n: 0 }, key = how === 'key'; const q = (BOT[s.id] || BOTS[{ zanjutsu: 'sword', hakuda: 'brawling' }[s.id]])(s, key, care, b); if ('hit' in q || 'up' in q) return q;
    if (key) { const i = { x: 0, y: 0, hold: Boolean(q.hold), press: Boolean(q.hold && !b.was), letGo: Boolean(!q.hold && b.was) }; b.was = Boolean(q.hold); return i; }
    const p = q.drag || q.tap || q.at, on = Boolean(q.drag || q.tap), i = { x: p?.x ?? 0, y: p?.y ?? 0, over: Boolean(p), moved: Boolean(p), down: on, hit: on && !b.down, up: !on && b.down }; b.down = on && !q.tap; return i;
}

/** Plays by itself, for the tests: only the button. care 0 to 1. */
export function student(s, care = 1) {
    const b = s.bot ||= { was: false, tap: 0 }; const out = (hold) => { const i = { hold, press: hold && !b.was, letGo: !hold && b.was }; b.was = hold; return i; };
    if (b.tap > 0) { b.tap--; return out(b.tap > 2); } const N = s.nacht;
    if (training.ready(s) && !b.was && (N?.state === 'open' || (!N && (s.foes.some(f => f.kind === 'brute') || s.foes.length > 2)))) { b.tap = 6; return out(true); }
    const f = N && /aim|dash/.test(N.state) ? N : [...s.foes].sort((p, q) => p.d / (p.kind === 'brute' ? 1.5 : 1) - q.d / (q.kind === 'brute' ? 1.5 : 1))[0]; if (!f || s.one || s.rng() > 0.02 + care) return out(false);
    if (s.leash) { if (b.rest && s.strain > 0.12) return out(false); b.rest = false; if (s.strain > 0.72) { b.rest = true; return out(false); } if (s.signs.some(q => [0, Math.PI].some(o => { const d = wrap(q.a - s.a - o); return d > 0 && d < 0.5; }))) return out(false); }
    const off = Math.min(Math.abs(wrap(f.a - s.a)), Math.abs(wrap(f.a + Math.PI - s.a))); if (b.was && s.held < TAP + 0.02) return out(true); return out(off > (b.was ? 0.07 : 0.24));
}

/** The Black Clover games that are not shared. */
const BC = {
    control(s, key, care, b) { const C = DRILLS.control, m = C.middle(s, s.d + s.speed * 0.16), q = s.motes.find(k => !k.done && k.d > s.d && k.d - s.d < 90), to = care > 0.5 ? (q ? q.y : m) : m + Math.sin(s.t * 1.3) * 150; const hold = s.y + s.vy * 0.1 > to; return key ? { hold } : hold ? { drag: { x: 300, y: 300 } } : {}; },
    shaping(s, key, care, b) { if (s.stage !== 'draw') return {}; const S = DRILLS.shaping; if (key) { if (s.waiting) { b.gap = b.was ? 4 : (b.gap || 0) - 1; return { hold: care < 0.5 ? s.t % 3 < 2.7 : b.gap <= 0 }; } return { hold: true }; } b.u = Math.min(1, s.u + 0.012); const [x, y] = S.at(s, b.u), off = care > 0.5 ? 0 : 34 * Math.sin(s.t * 5); return { drag: { x: x + off, y: y + off } }; },
    squad(s, key, care, b) { if (s.t < (b.n || 0)) return {}; const next = s.foes.filter(f => !f.done && f.at <= s.t).sort((p, q) => p.x - q.x), w = next[0]?.wave, L = next.filter(f => f.wave === w); if (!L.length) return {}; const wrong = L.filter(f => s.lanes[f.lane] !== f.weak); if (care > 0.5 ? !wrong.length : s.rng() < 0.98) return {}; if (key) { b.n = s.t + 0.2; return { hold: true }; } const f = wrong[0] || L[0]; b.n = s.t + 0.15; const from = s.picked >= 0 ? f.lane : s.lanes.indexOf(f.weak); return { tap: { x: s.x, y: LANES[from] } }; },
    riding(s, key, care, b) { const q = s.things.find(k => !k.done && k.d + k.w > s.d); if (s.y > 0) return key ? { hold: q?.type === 'stream' || q?.type === 'wall' } : q ? { drag: { x: 1, y: 1 } } : {}; const go = q && q.d - s.d < (care > 0.5 ? 78 : 18 + s.rng() * 8) && s.t > (b.n || 0); if (!go) return {}; b.n = s.t + 0.2; return key ? { hold: true } : { drag: { x: 1, y: 1 } }; },
};
function bcTrainee(s, how, care) {
    const b = s.bot ||= { was: false, down: false, n: 0 }, key = how === 'key', q = BC[s.id](s, key, care, b);
    if (key) { const i = { x: 0, y: 0, hold: Boolean(q.hold), press: Boolean(q.hold && !b.was), letGo: Boolean(!q.hold && b.was) }; b.was = Boolean(q.hold); return i; }
    const p = q.drag || q.tap, on = Boolean(p), i = { x: p?.x ?? b.x ?? 0, y: p?.y ?? b.y ?? 0, over: on, moved: on, down: on, hit: on && !b.down, up: !on && b.down }; if (p) Object.assign(b, p); b.down = on && !q.tap; return i;
}
/** Plays a step of any drill game. how: 'key' (the action button), 'point' (the mouse) or, for the lance, 'thumb'. care: 1 plays well, 0 carelessly. */
export function play(s, how, care = 1) {
    if (s.id === 'training') return { x: 0, y: 0, turn: 0, ...student(s, care || 0.03) };
    if (BC[s.id]) return bcTrainee(s, how, care);
    const id = { sense: 'sensing', skin: 'guard' }[s.id] || s.id;
    if (BOT[id] || /zanjutsu|hakuda/.test(id)) { const real = s.id; s.id = id; try { return bleachTrainee(s, how, care); } finally { s.id = real; } }
    return feTrainee(s, how, care);
}
