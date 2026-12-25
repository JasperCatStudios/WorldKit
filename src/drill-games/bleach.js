import { H, clamp, base, tell, speak, gain, slip } from './kit.js';
import { makeSword, makeBoxing, field, waves, march, shove } from './weapons.js';
import { makeSense, makeGuard } from './bc.js';
import { makeMatch } from './match.js';
/** The Bleach drills. Five are games every world shares; Kidō, Cero and Fullbring are new. */
const gapOf = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Hollows that come from the right in packs. kinds: h Hollow, q quick, g Gillian, p a lost soul (spare it). */
function pack(s, kinds, tight) { const mid = 170 + s.rng() * 250; [...kinds].forEach((k, n) => s.foes.push({ k, x: s.W + 40 + n % 2 * 46 + s.rng() * 30, y: clamp(tight ? mid + (n - (kinds.length - 1) / 2) * 44 : 130 + (n + 0.2 + s.rng() * 0.6) / kinds.length * 350, 120, 490), v: { h: 70, q: 112, g: 36, p: 66 }[k] * s.lv.pace * (s.W / 960) ** 0.6, hp: k === 'g' ? 3 : 1, look: Math.floor(s.rng() * 4), heat: 0, bound: -9 })); }
const flow = (s, dt, lines, tight) => { if (s.foes.some(f => !f.gone && f.k !== 'p')) return true; for (const f of s.foes) if (!f.gone) { f.gone = s.t; f.how = 'safe'; s.score += 20; tell(s, 'friend', { x: f.x, y: f.y - 30, n: 20 }); } s.rest -= dt; if (s.rest > 0) return false; if (++s.wave >= s.packs.length) { s.wave--; s.over ||= 'done'; return false; } s.foes = []; pack(s, s.packs[s.wave], tight); s.rest = 0.7; tell(s, 'portal'); if (lines[s.wave]) speak(s, lines[s.wave]); return true; };
const reached = (s, f, text) => { f.gone = s.t; f.how = 'through'; s.hurtAt = s.t; tell(s, 'hurt', { x: s.x, y: f.y }); slip(s, text); };
const share = (s) => clamp(s.foes.length ? (s.wave + s.foes.filter(f => f.gone).length / s.foes.length) / s.packs.length : 0, 0, 1);

/* ---- Kidō: Bakudō holds them, Hadō strikes them ------------------------------------------------- */
export const SPELLS = [['Hadō 4: Byakurai', '#cfe6ff'], ['Hadō 31: Shakkahō', '#ff5a4a'], ['Hadō 33: Sōkatsui', '#4aa8ff']];
const kido = {
    make(o) { const s = base('kido', o); return Object.assign(s, { x: Math.max(54, s.W * 0.09), y: 320, foes: [], wave: -1, rest: 1, packs: ['hh', 'hhh', 'hqh', 'hhhh', 'gqh', 'hqhqh', 'ghhh', 'hqhhqh', 'gqhqhg'], total: 36, chant: 0, aim: { x: s.W * 0.6, y: 300 }, bolts: [], hurtAt: -9, wait: 0 }); },
    spell: (c) => (c < 0.36 ? 0 : c < 0.75 ? 1 : 2), radius: (s, c = s.chant) => (34 + 70 * c) * Math.sqrt(s.lv.room), free: (s, f) => !f.gone && s.t > f.bound,
    /** Where a blast of this size would hit the most. */
    best(s, r = 100) { return s.foes.filter(f => !f.gone && f.x < s.W - 10).map(f => { const L = s.foes.filter(q => !q.gone && gapOf(q, f) < r); return { x: L.reduce((a, q) => a + q.x, 0) / L.length, y: L.reduce((a, q) => a + q.y, 0) / L.length, n: L.length - f.x / s.W * 0.9 }; }).sort((a, b) => b.n - a.n)[0]; },
    bind(s, at) {
        const f = s.foes.filter(q => kido.free(s, q) && q.x < s.W + 10).map(q => [at ? gapOf(q, at) : q.x, q]).filter(q => !at || q[0] < 95).sort((a, b) => a[0] - b[0])[0]?.[1]; if (!f || s.wait > 0) { tell(s, 'miss'); return; } s.wait = 0.25;
        const held = s.foes.filter(q => !q.gone && s.t < q.bound).sort((a, b) => a.bound - b.bound); if (held.length > 1) held[0].bound = s.t; f.bound = s.t + 3.8 * Math.sqrt(s.lv.room); f.boundAt = s.t; s.score += 5; tell(s, 'guard', { x: f.x, y: f.y - 30 }); if (!s.saidBind) { s.saidBind = true; speak(s, 'It is held! The others will crowd up behind it. Now chant.'); }
    },
    step(s, dt, i) {
        const on = i.down || i.hold; flow(s, dt, { 0: 'Hold to chant, let go to fire. The longer the chant, the bigger the blast.', 1: 'A tap is Bakudō: six rods of light that hold a Hollow still.', 4: 'A Gillian! Give it the whole chant.' }, true); s.wait = Math.max(0, s.wait - dt); if (i.hold || i.press || i.letGo) s.keys = true; else if (i.moved || i.hit) s.keys = false;
        const L = s.foes.filter(f => !f.gone).sort((a, b) => a.x - b.x); for (const f of L) { if (s.t < f.bound) continue; if (L.some(q => q !== f && q.x < f.x && f.x - q.x < 62 && Math.abs(q.y - f.y) < 52 && (s.t < q.bound || q.jam === s.t))) { f.jam = s.t; continue; } f.x -= f.v * dt; if (f.x < s.x + 46) reached(s, f, 'It got to you. Bind the one in front first!'); }
        if (s.keys && !(s.on && s.t - s.from > 0.2)) { const b = kido.best(s, kido.radius(s)); if (b) { s.aim.x += (b.x - s.aim.x) * Math.min(1, dt * 9); s.aim.y += (b.y - s.aim.y) * Math.min(1, dt * 9); } } else if (i.over) s.aim = { x: i.x, y: i.y };
        if (on) { if (!s.on) { s.on = true; s.from = s.t; s.chant = 0; } if (s.t - s.from > 0.2) { const was = kido.spell(s.chant); s.chant = Math.min(1, s.chant + dt / 1.5 * s.lv.pace); if (kido.spell(s.chant) !== was) tell(s, 'knot'); } }
        else if (s.on) { s.on = false; if (s.t - s.from <= 0.2) kido.bind(s, s.keys ? null : s.aim); else { s.bolts.push({ at: s.t, x: s.aim.x, y: s.aim.y, c: s.chant, k: kido.spell(s.chant), r: kido.radius(s) }); tell(s, 'jump'); } s.chant = 0; }
        for (const b of s.bolts) if (!b.hit && s.t - b.at > 0.16) { b.hit = s.t; const dmg = b.k + 1; let n = 0; for (const f of s.foes) if (!f.gone && gapOf(f, b) < b.r + 14) { f.hp -= dmg; f.hurt = s.t; if (f.hp <= 0) { f.gone = s.t; n++; } } s.combo = n ? s.combo : 0; for (let q = 0; q < n; q++) tell(s, n > 2 ? 'perfect' : 'strike', { x: b.x, y: b.y - 20 - q * 22, n: gain(s, 10 * n) }); if (b.k === 2) tell(s, 'smash'); if (n > 2) speak(s, `${n} with one spell! ${SPELLS[b.k][0].split(': ')[1]}!`); }
        s.bolts = s.bolts.filter(b => s.t - b.at < 0.7);
    },
    progress: share,
};

/* ---- Cero: sweep the beam, spare the souls ------------------------------------------------------- */
const cero = {
    make(o) { const s = base('cero', o); const packs = ['hhh', 'hhhh', 'hphh', 'qhhq', 'ghph', 'hqhpqh', 'hghhp', 'qhpqhqh', 'ghqpqhg']; return Object.assign(s, { x: Math.max(56, s.W * 0.09), y: 320, a: 0, dir: 1, foes: [], wave: -1, rest: 1, packs, total: packs.join('').replace(/p/g, '').length, fuel: 1, firing: false, hot: 0, chain: 0, hurtAt: -9 }); },
    hand: (s) => ({ x: s.x + 64, y: s.y - 34 }), body: { h: 30, q: 26, g: 44, p: 24 },
    on(s, f) { const o = cero.hand(s), dx = f.x - o.x, dy = f.y - 34 - o.y, u = dx * Math.cos(s.a) + dy * Math.sin(s.a), v = Math.abs(dy * Math.cos(s.a) - dx * Math.sin(s.a)); return u > 0 && v < cero.body[f.k] * (f.k === 'p' ? 0.75 : Math.sqrt(s.lv.room)); },
    step(s, dt, i) {
        flow(s, dt, { 0: 'Hold and the Cero burns. Sweep it across all of them, it runs dry quickly!', 2: 'A lost soul among them. Let go before the beam touches it!', 4: 'A Gillian burns slowly. Stay on it.' }, false); if (i.hold || i.press || i.letGo) s.keys = true; else if (i.moved || i.hit) s.keys = false;
        const o = cero.hand(s), want = i.hold || i.down, span = Math.min(1.15, Math.atan2(200, s.W * 0.42)); if (s.keys) { s.a += s.dir * dt * (s.firing ? 0.34 : 0.95) * (!s.firing && s.foes.some(f => !f.gone && f.k !== 'p' && f.x < s.W && cero.on(s, f)) ? 0.4 : 1) * Math.sqrt(s.lv.pace) * (span / 0.45); if (Math.abs(s.a) > span) { s.a = span * Math.sign(s.a); s.dir = -Math.sign(s.a); } } else if (i.over) { const to = clamp(Math.atan2(i.y - o.y, Math.max(20, i.x - o.x)), -1.2, 1.2); s.a += clamp(to - s.a, -5 * dt, 5 * dt); }
        s.hot = Math.max(0, s.hot - dt); const was = s.firing; s.firing = Boolean(want && !s.hot && (was || s.fuel > 0.12)); if (s.firing && !was) { tell(s, 'jump'); s.chain = 0; } if (was && !s.firing && s.chain > 2) speak(s, `${s.chain} in one Cero!`);
        if (s.firing) { s.fuel -= dt / (s.keys ? 2.7 : 2.2); if (s.fuel <= 0) { s.fuel = 0; s.hot = 1.1; s.firing = false; tell(s, 'miss'); if (!s.saidDry) { s.saidDry = true; speak(s, 'Empty. Let go in between, and it gathers again.'); } } } else if (!s.hot) s.fuel = Math.min(1, s.fuel + dt / 1.7);
        for (const f of s.foes) { if (f.gone) continue; const near = f.x < s.W - 4 && s.firing && cero.on(s, f); f.lit = near; f.heat = near ? f.heat + dt : Math.max(0, f.heat - dt * (f.k === 'g' ? 0.15 : 0.6)); const need = { h: 0.2, q: 0.16, g: 0.75, p: 0.13 * s.lv.room }[f.k]; f.done = clamp(f.heat / need, 0, 1); if (f.heat >= need) { f.gone = s.t; if (f.k === 'p') { f.how = 'burnt'; tell(s, 'oops', { x: f.x, y: f.y - 30 }); slip(s, 'That was a lost soul! Let go when the beam comes near one.'); s.chain = 0; } else { s.chain++; tell(s, s.chain > 2 ? 'perfect' : 'strike', { x: f.x, y: f.y - 30, n: gain(s, 8 + s.chain * 4) }); } continue; }
            f.x -= f.v * dt * (near ? 0.5 : 1); { const left = Math.max(60, f.x - s.x - 46) / f.v; f.y += clamp((s.y + 20 - f.y) / left * 0.8, -f.v, f.v) * dt; } if (f.x < s.x + 46) { if (f.k === 'p') { f.gone = s.t; f.how = 'safe'; s.score += 20; tell(s, 'friend', { x: f.x, y: f.y - 30, n: 20 }); } else reached(s, f, 'It got through. Burn the nearest ones first!'); } }
    },
    progress: share,
};

/* ---- Fullbring: wake the soul in a thing, and swing it ------------------------------------------- */
export const THINGS = ['sign', 'bin', 'bench', 'bike', 'cone'];
const LIFE = { sign: 7, bin: 6, bench: 8, bike: 7, cone: 5 };
const fullbring = {
    make(o) { const s = field('fullbring', o, ['bb', 'bbb', 'bbs', 'bbbb', 'bsbs', 'bbbbb', 'sbsbb', 'bbsbbs', 'bsbsbsb', 'sbbsbbsb'], 0); Object.assign(s, { total: s.sizes.join('').length, things: [], held: null, grip: 0, swingTime: 1.1, turn: 0 }); for (let n = 0; n < 4; n++) fullbring.drop(s, n); return s; },
    drop(s, n) { const a = n * Math.PI / 2 + 0.6 + s.rng() * 0.5, k = THINGS[Math.floor(s.rng() * THINGS.length)]; s.things[n] = { n, k, x: clamp(s.W / 2 + Math.cos(a) * Math.min(250, s.W * 0.36), 46, s.W - 46), y: clamp(320 + Math.sin(a) * 150, 130, 490), vx: 0, vy: 0, life: LIFE[k], at: s.t, r: 0, hits: new Map() }; },
    top: (s) => (s.keys ? 3.4 : 5) * Math.sqrt(s.lv.room),
    grab(s, p) { const T = s.things.filter(q => !q.broken).sort((a, b) => gapOf(a, p) - gapOf(b, p))[0]; if (!T) return; s.held = T; s.grip = 1; s.fresh = s.t; T.hits.clear(); T.a = Math.atan2(T.y - s.y, T.x - s.x); T.d = gapOf(T, s); T.w = 2.4; tell(s, 'knot'); if (!s.saidGrab) { s.saidGrab = true; speak(s, 'It answers you. Swing it, and let go to throw!'); } },
    let(s, how) { const T = s.held; if (!T) return; s.held = null; T.free = s.t; if (how === 'tired') { T.vx *= 0.1; T.vy *= 0.1; s.combo = 0; tell(s, 'miss'); speak(s, 'Its soul is tired. Let go, and wake another.'); return; }
        if (s.keys) { const f = s.foes.filter(q => !q.gone).sort((a, b) => gapOf(a, s) - gapOf(b, s))[0], v = 760; const a = f ? Math.atan2(f.y - T.y, f.x - T.x) : T.a; T.vx = Math.cos(a) * v; T.vy = Math.sin(a) * v; } else { const v = Math.hypot(T.vx, T.vy), k = v > 60 ? clamp(v * 1.15, 380, 980) / v : 0; T.vx *= k; T.vy *= k; } T.hits.clear(); tell(s, 'jump'); },
    step(s, dt, i) {
        waves(s, dt, { 0: 'Hold to wake the soul in a thing. Swing it into the Hollows!', 1: 'Let go, and it flies.', 2: 'A hard mask takes two good hits.' }); march(s, dt, 62, 46, false, 'Do not let them near. Keep something moving around you!');
        if (i.hold || i.press) s.keys = true; else if (i.hit || i.moved) s.keys = false; if (i.press) fullbring.grab(s, s); else if (i.hit) fullbring.grab(s, i); const on = i.hold || i.down; if (s.held && !on) fullbring.let(s);
        if (s.held) { const T = s.held, ox = T.x, oy = T.y; s.grip -= dt / fullbring.top(s); if (s.keys) { T.w = Math.min(5.6, T.w + dt * 5) ; T.a += T.w * Math.sqrt(s.lv.pace) * dt; T.d += (Math.min(118, s.W * 0.2) - T.d) * Math.min(1, dt * 5); T.x = clamp(s.x + Math.cos(T.a) * T.d, 26, s.W - 26); T.y = clamp(s.y - 10 + Math.sin(T.a) * T.d * 0.9, 96, H - 20); T.vx = (T.x - ox) / dt; T.vy = (T.y - oy) / dt; } else { T.vx += ((i.x - T.x) * 95 - T.vx * 9) * dt; T.vy += ((i.y - T.y) * 95 - T.vy * 9) * dt; } if (s.grip <= 0) fullbring.let(s, 'tired'); }
        for (const T of s.things) {
            if (T.broken) { if (s.t - T.broken > 1.1) fullbring.drop(s, T.n); continue; } const mine = s.held === T; if (!mine || !s.keys) { T.x += T.vx * dt; T.y += T.vy * dt; if (!mine) { const k = Math.exp(-1.7 * dt); T.vx *= k; T.vy *= k; if (Math.hypot(T.vx, T.vy) < 40) T.vx = T.vy = 0; } for (const [q, v, lo, hi] of [['x', 'vx', 26, s.W - 26], ['y', 'vy', 96, H - 20]]) if (T[q] < lo || T[q] > hi) { T[q] = clamp(T[q], lo, hi); T[v] *= -0.6; } } const v = Math.hypot(T.vx, T.vy); T.r += v * dt * 0.012;
            if (v > 230) for (const f of s.foes) { if (f.gone || s.t < f.at + 0.2 || gapOf(T, { x: f.x, y: f.y - 22 }) > 48 * Math.sqrt(s.lv.room) || s.t - (T.hits.get(f) ?? -9) < 0.45) continue; T.hits.set(f, s.t); f.hp -= f.kind === 's' ? 1 : 2; f.hitAt = s.t; const at = { x: f.x, y: f.y - 30 }; if (f.hp <= 0) { f.gone = s.t; f.dir = Math.atan2(T.vy, T.vx); s.felled++; const flew = !mine, n = [...T.hits.keys()].filter(q => q.gone).length; tell(s, n > 1 || flew ? 'perfect' : 'strike', { ...at, n: gain(s, 12 + n * 5 + (flew ? 6 : 0)) }); } else { shove(f, s, 300); tell(s, 'clash', at); } if (--T.life <= 0) { T.broken = s.t; tell(s, 'smash', { x: T.x, y: T.y }); if (mine) s.held = null; break; } }
        }
    },
    progress: (s) => clamp(s.felled / s.total, 0, 1),
};

/** The names of the guard: everybody hardens their body in the way of their own people. */
export const GUARDS = { reiatsu: ['Reiatsu Guard', '#6fd8ff'], hierro: ['Hierro', '#f3e3b0'], blut: ['Blut Vene', '#58f0ff'] };
export const zanjutsu = makeSword('zanjutsu', { shield: 'A hard bone mask only breaks on blue, or after a parry.', hard: 'That mask only breaks on the blue part.', many: 'in one stroke! Is that what a captain moves like?' });
export const hakuda = makeBoxing('hakuda');
export const healing = makeMatch('healing', ['Wound', 'Poison', 'Broken bone', 'Burn', 'Hollow taint', 'Exhaustion'], { all: 'Full Kaidō! Every one of them, gone.', row: 'A Kaidō wave! A whole row and column.', next: 'Carry this one to the Fourth Division. Clear the list first.', four: 'Four in a row makes a Kaidō wave, five a Full Kaidō.' });
export const sensing = makeSense('sensing', { friend: 'That was a friend! Red is a foe, blue is a friend.' });
const body = makeGuard('guard', { counter: 'All that spirit energy at once: hit back!' });
export const guard = { ...body, make: (o) => Object.assign(body.make(o), { kin: GUARDS[o.kin] ? o.kin : 'reiatsu' }) };
export { kido, cero, fullbring };
