import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
/** The six Black Clover drills: the rules. */
/* ---- Mana Control: a thread of mana through a winding channel ------------------------ */
const control = {
    make(o) {
        const s = base('control', o); const r = s.rng; Object.assign(s, { d: 0, y: H / 2, vy: 0, speed: 185 * s.lv.pace, a: r() * 6, b: r() * 6, glow: 1, trail: [], motes: [], touching: false, calm: 0 }); s.length = s.speed * 45;
        for (let d = 520; d < s.length - 120; d += 150 + r() * 60) { const rare = r() < 0.16; s.motes.push({ d, y: control.middle(s, d) + (rare ? (r() < 0.5 ? -1 : 1) * control.half(s, d) * 0.62 : (r() - 0.5) * control.half(s, d) * 0.8), rare }); } s.total = s.motes.length; return s;
    },
    middle: (s, d) => { const k = clamp((d - 200) / 500, 0, 1); return H / 2 + k * (104 * Math.sin(d / 270 + s.a) + 44 * Math.sin(d / 121 + s.b)); },
    half: (s, d) => Math.max(40, 92 * s.lv.room * (1 - 0.16 * d / s.length)) + clamp((420 - d) / 420, 0, 1) * 90,
    step(s, dt, i) {
        const up = i.down || i.hold; s.vy = clamp(s.vy + (up ? -680 : 680) * dt, -245, 245); s.y += s.vy * dt; s.d += s.speed * dt; s.calm = Math.max(0, s.calm - dt);
        const m = control.middle(s, s.d), h = control.half(s, s.d) - 11, off = s.y - m; const was = s.touching; s.touching = Math.abs(off) > h;
        if (s.touching) { s.y = m + Math.sign(off) * h; s.vy = clamp(s.vy, -40, 40) + (control.middle(s, s.d + 6) - m) / 6 * s.speed * 0.5; if (!s.calm) s.glow -= dt * (s.level === 'relaxed' ? 0.45 : 0.75); if (!was) { tell(s, 'scrape'); s.combo = 0; } } else s.glow = Math.min(1, s.glow + dt * 0.07);
        if (s.glow <= 0) { if (s.level === 'relaxed') s.glow = 0.12; else { s.glow = 1; s.calm = 1.2; s.y = m; s.vy = 0; tell(s, 'snap'); slip(s, 'The flow broke. Breathe, and build it up again.'); } }
        for (const q of s.motes) if (!q.done && q.d < s.d + 4) { q.done = true; if (Math.abs(q.y - s.y) < (30 * Math.sqrt(s.lv.room)) + 6) { q.got = true; s.glow = Math.min(1, s.glow + 0.1); tell(s, 'mote', { n: gain(s, q.rare ? 30 : 10), rare: q.rare, y: q.y }); } else s.combo = 0; }
        s.trail.push([s.d, s.y]); if (s.trail.length > 170) s.trail.shift(); if (s.d >= s.length) s.over = 'done';
    },
    progress: (s) => s.d / s.length,
};

/* ---- Mana Sensing: blindfolded in the mist -------------------------------------------- */
/** words: { friend }, said when a friend was struck. */
export const makeSense = (id, words) => {
const sense = {
    make(o) {
        const s = base(id, o); const r = s.rng; Object.assign(s, { x: s.W / 2, y: 318, reach: 128 * Math.sqrt(s.lv.room), beat: 1.75 / Math.sqrt(s.lv.pace), next: 0.5, waves: [], all: [], swing: null, wait: 0, focus: 1 }); let at = 1.2; const friends = new Set(); while (friends.size < 5) friends.add(3 + Math.floor(r() * 14));
        for (let n = 0; n < 19; n++) { const side = r() < 0.5 ? -1 : 1, tilt = (r() - 0.5) * 1.5, far = Math.min(s.W / 2 - 24, 430); s.all.push({ n, at, x: s.x + side * far, y: clamp(s.y + tilt * 150, 150, 480), friend: friends.has(n), v: (62 + r() * 26 + n * 1.2) * s.lv.pace * (far / 430), kind: Math.floor(r() * 3), seen: -9 }); at += lerp(2.6, 1.7, n / 18) / s.lv.pace; }
        s.total = s.all.length; return s;
    },
    live: (s) => s.all.filter(q => q.at <= s.t && !q.gone),
    step(s, dt, i) {
        s.wait = Math.max(0, s.wait - dt); if (s.t >= s.next) { s.next = s.t + s.beat; s.waves.push({ at: s.t }); tell(s, 'pulse'); } s.waves = s.waves.filter(q => s.t - q.at < 1.1);
        for (const q of sense.live(s)) {
            const dx = s.x - q.x, dy = s.y - q.y, d = Math.hypot(dx, dy); q.x += dx / d * q.v * dt; q.y += dy / d * q.v * dt; for (const w of s.waves) { const r = (s.t - w.at) * 620; if (r >= d && r - 620 * dt * 1.5 < d) { q.seen = s.t; q.near = d < s.reach; } }
            if (d < 40) { q.gone = s.t; if (q.friend) { tell(s, 'friend', { x: q.x, y: q.y, n: gain(s, 15) }); speak(s, 'A friend. You knew.'); } else { tell(s, 'hurt', { x: q.x, y: q.y }); slip(s, 'It got through. Listen for the next one.'); } }
        }
        let at = null; if (i.hit) at = { x: i.x, y: i.y, r: 62 * s.lv.room }; else if (i.press) { const q = sense.live(s).map(q => [Math.hypot(q.x - s.x, q.y - s.y), q]).filter(q => q[0] < s.reach + 14).sort((a, b) => a[0] - b[0])[0]; at = q ? { x: q[1].x, y: q[1].y, r: 40 } : { x: s.x + 70, y: s.y, r: 0 }; }
        if (at && !s.wait) {
            s.wait = 0.32; s.swing = { ...at, at: s.t }; const q = sense.live(s).map(q => [Math.hypot(q.x - at.x, q.y - at.y), q]).filter(q => q[0] < at.r).sort((a, b) => a[0] - b[0])[0]?.[1];
            if (!q) { s.combo = 0; tell(s, 'miss', at); } else { q.gone = s.t; q.struck = true; q.seen = s.t; if (q.friend) { tell(s, 'oops', { x: q.x, y: q.y }); slip(s, words.friend); } else tell(s, 'strike', { x: q.x, y: q.y, n: gain(s, 20) }); }
        }
        if (s.all.every(q => q.gone)) s.over ||= 'done';
    },
    progress: (s) => s.all.filter(q => q.gone).length / s.all.length,
};
    return sense;
};
/* ---- Mana Skin: mana to the place where the blow lands --------------------------------- */
export const SPOTS = [262, 346, 424];
/** words: { counter }, said with the blow that comes of nine good guards. */
export const makeGuard = (id, words) => {
const skin = {
    make(o) {
        const s = base(id, o); const r = s.rng; Object.assign(s, { x: s.W * 0.27, foe: s.W - Math.max(80, s.W * 0.12), at: 1, since: -9, blows: [], meter: 0, blast: null }); let t = 1.6, last = 1;
        for (let n = 0; n < 28; n++) { let spot = Math.floor(r() * 3); if (spot === last && r() < 0.75) spot = (spot + 1 + Math.floor(r() * 2)) % 3; last = spot; const fly = lerp(1.5, 0.95, n / 27) / s.lv.pace; s.blows.push({ n, from: t, lands: t + fly, spot, kind: Math.floor(r() * 3) }); t += lerp(1.35, 0.78, n / 27) / s.lv.pace; } s.total = s.blows.length; return s;
    },
    step(s, dt, i) {
        const to = (n) => { if (n !== s.at) tell(s, 'move'); s.at = n; s.since = s.t; }; if (i.press) to((s.at + 1) % 3); if (i.dy) to(clamp(s.at + i.dy, 0, 2)); if (i.hit) to([0, 1, 2].reduce((a, b) => (Math.abs(SPOTS[b] - i.y) < Math.abs(SPOTS[a] - i.y) ? b : a)));
        else if (i.down) { const n = [0, 1, 2].reduce((a, b) => (Math.abs(SPOTS[b] - i.y) < Math.abs(SPOTS[a] - i.y) ? b : a)); if (n !== s.at) to(n); }
        if (s.blast && s.t - s.blast.at > 0.9) s.blast = null;
        for (const b of s.blows) if (!b.done && s.t >= b.lands) {
            b.done = true; const y = SPOTS[b.spot]; if (b.spot === s.at) { const late = b.lands - s.since < 0.5 * s.lv.room; b.how = late ? 'perfect' : 'guard'; tell(s, b.how, { x: s.x + 40, y, n: gain(s, late ? 25 : 12) }); s.meter += late ? 2 : 1; if (s.meter >= 9) { s.meter = 0; s.blast = { at: s.t }; s.score += 60; tell(s, 'counter', { x: s.foe, y: 300, n: 60 }); speak(s, words.counter); } } else { b.how = 'hurt'; s.meter = Math.max(0, s.meter - 3); tell(s, 'hurt', { x: s.x, y }); slip(s, ['Head!', 'Body!', 'Legs!'][b.spot]); }
        }
        if (s.blows.every(b => b.done) && !s.blast) s.over ||= 'done';
    },
    progress: (s) => s.blows.filter(b => b.done).length / s.blows.length,
};
    return skin;
};
/* ---- Spell Shaping: draw the shape, and the thing you made settles the scene ------------ */
const arc = (cx, cy, r, a, b, n = 18, ry = r) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(lerp(a, b, i / n)), cy + ry * Math.sin(lerp(a, b, i / n))]);
export const SHAPES = {
    bridge: { need: 'The bridge is gone, and somebody has to cross.', made: 'A bridge', path: [[0, 0.8], ...arc(0.5, 0.8, 0.5, Math.PI, 2 * Math.PI, 20, 0.62)], knots: [0.5] },
    shield: { need: 'Rocks are coming down on the village.', made: 'A shield', path: [[0.5, 0], [0.96, 0.14], [0.9, 0.58], [0.5, 1], [0.1, 0.58], [0.04, 0.14], [0.5, 0]], knots: [0.25, 0.5, 0.75] },
    key: { need: 'The treasure room is locked.', made: 'A key', path: [...arc(0.22, 0.5, 0.2, 0, -2 * Math.PI, 22, 0.28), [0.98, 0.5], [0.98, 0.8], [0.8, 0.8], [0.8, 0.52]], knots: [0.46, 0.76] },
    lance: { need: 'A golem blocks the way, and only its heart is soft.', made: 'A lance', path: [[0, 1], [0.72, 0.28], [0.6, 0.06], [1, 0], [0.94, 0.4], [0.72, 0.28]], knots: [0.44, 0.58, 0.78] },
    star: { need: 'It is pitch dark in the cave.', made: 'A star', path: Array.from({ length: 6 }, (_, i) => [0.5 + 0.5 * Math.sin(i * 0.8 * Math.PI), 0.5 - 0.5 * Math.cos(i * 0.8 * Math.PI)]), knots: [0.2, 0.4, 0.6, 0.8] },
};
const shaping = {
    make(o) { const s = base('shaping', o); const names = Object.keys(SHAPES); for (let i = names.length - 1; i; i--) { const j = Math.floor(s.rng() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; } Object.assign(s, { names, n: -1, stage: 'draw', total: names.length, size: Math.min(320, s.W * 0.6), results: [] }); shaping.next(s); return s; },
    next(s) {
        s.n++; s.shape = s.names[s.n]; const k = SHAPES[s.shape], w = s.size, h = w * 0.72, x = s.W / 2 - w / 2, y = 232 - h / 2; const p = k.path.map(([a, b]) => [x + a * w, y + b * h]); const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
        Object.assign(s, { pts: p, len, long: len.at(-1), u: 0, off: 0, offs: 0, ink: [], stage: 'draw', from: s.t, knot: 0, stuck: 0, waiting: false, limit: s.level === 'relaxed' ? Infinity : s.level === 'hard' ? 9 : 14 }); speak(s, k.need);
    },
    at(s, u) { const d = clamp(u, 0, 1) * s.long; let i = 1; while (i < s.len.length - 1 && s.len[i] < d) i++; const k = (d - s.len[i - 1]) / Math.max(0.001, s.len[i] - s.len[i - 1]); return [lerp(s.pts[i - 1][0], s.pts[i][0], k), lerp(s.pts[i - 1][1], s.pts[i][1], k)]; },
    step(s, dt, i) {
        if (s.stage === 'made') { if (s.t - s.from > 2.3) { if (s.n + 1 >= s.names.length) s.over ||= 'done'; else shaping.next(s); } return; }
        const tol = 30 * s.lv.room;
        if (i.down) { let best = null; for (let k = 0; k <= 24; k++) { const u = s.u + k / 24 * Math.max(0.05, 70 / s.long); if (u > 1) break; const [x, y] = shaping.at(s, u); const d = Math.hypot(x - i.x, y - i.y); if (!best || d < best.d) best = { u, d }; }
            if (best && best.d < tol * 1.7) { if (best.u > s.u) { s.offs += best.d * (best.u - s.u); s.u = best.u; } s.ink.push([i.x, i.y]); s.lost = false; } else if (s.u > 0 && !s.lost) { s.lost = true; s.off += 0.05; tell(s, 'smear'); } }
        else if (i.hold) {
            const stop = SHAPES[s.shape].knots[s.knot]; if (i.press) s.waiting = false; if (!s.waiting) s.u = Math.min(1, s.u + dt / (3 / s.lv.pace)); if (stop && s.u >= stop) { s.u = stop; if (!s.waiting) { s.waiting = true; s.stuck = 0; s.knot++; tell(s, 'knot'); } } if (s.waiting) { s.stuck += dt; if (s.stuck > 0.45 * s.lv.room) { s.off += dt * 0.12; } } s.ink.push(shaping.at(s, s.u));
        }
        if (s.u > 0.985) shaping.finish(s); else if (s.t - s.from > s.limit) { tell(s, 'hurt', { x: s.W / 2, y: 240 }); slip(s, 'It fell apart before it was whole.'); s.results.push(0); s.stage = 'made'; s.quality = 0; s.from = s.t; }
    },
    finish(s) { s.quality = clamp(1 - s.off - s.offs / (30 * s.lv.room) * 0.55, 0.15, 1); s.results.push(s.quality); s.stage = 'made'; s.from = s.t; const good = s.quality >= 0.55; if (good) gain(s, Math.round(60 * s.quality)); else { s.combo = 0; s.score += 15; } const what = SHAPES[s.shape].made; speak(s, s.quality > 0.85 ? `${what}, solid as stone.` : good ? `${what}. It holds.` : `${what}, only just.`); tell(s, 'made', { q: s.quality, n: Math.round(60 * s.quality) }); },
    progress: (s) => (s.n + (s.stage === 'made' ? 1 : s.u)) / s.names.length,
};

/* ---- Squad Tactics: the right squad mate in the right lane -------------------------------- */
export const LANES = [200, 312, 424];
/** Three squad mates by their magic. Who they are comes with the options: mates, three names. */
export const MATES = [{ magic: 'Fire', beats: 'vine' }, { magic: 'Water', beats: 'drake' }, { magic: 'Lightning', beats: 'crystal' }];
const squad = {
    make(o) {
        const s = base('squad', o); const r = s.rng; Object.assign(s, { lanes: [0, 1, 2], x: s.W * 0.2, picked: -1, foes: [], shown: [0, 1, 2], together: null, turned: -9, mates: MATES.map((m, n) => o.mates?.[n] || `Your ${m.magic.toLowerCase()} mage`) }); let t = 1, turn = 0; const run = s.W - s.x; s.v = run / 3.7 * s.lv.pace;
        for (let n = 0; n < 11; n++) { turn = (turn + 1 + Math.floor(r() * 2)) % 3; const full = n > 2 && r() < 0.55; const skip = full ? -1 : Math.floor(r() * 3), only = n < 2 ? Math.floor(r() * 3) : -1; for (let l = 0; l < 3; l++) if (only >= 0 ? l === only : l !== skip) s.foes.push({ wave: n, at: t, lane: l, weak: (l + turn) % 3, x: s.W + 60 }); t += lerp(3.3, 2.35, n / 10) / s.lv.pace; } s.total = s.foes.length; return s;
    },
    step(s, dt, i) {
        const swap = (a, b) => { [s.lanes[a], s.lanes[b]] = [s.lanes[b], s.lanes[a]]; s.turned = s.t; tell(s, 'move'); }; const laneAt = (y) => [0, 1, 2].reduce((a, b) => (Math.abs(LANES[b] - y) < Math.abs(LANES[a] - y) ? b : a));
        if (i.press) { s.lanes = [s.lanes[2], s.lanes[0], s.lanes[1]]; s.picked = -1; s.turned = s.t; tell(s, 'move'); }
        if (i.hit) { const l = laneAt(i.y); if (s.picked >= 0 && s.picked !== l) { swap(s.picked, l); s.picked = -1; s.drag = -1; } else { s.fresh = s.picked !== l; s.picked = l; s.drag = l; } } if (i.up && s.drag >= 0) { const l = laneAt(i.y); if (l !== s.drag) { swap(s.drag, l); s.picked = -1; } else if (!s.fresh) s.picked = -1; s.drag = -1; }
        for (let l = 0; l < 3; l++) { const m = s.lanes.indexOf(l); s.shown[l] += (m - s.shown[l]) * Math.min(1, dt * 16); }
        for (const f of s.foes) { if (f.done || f.at > s.t) continue; if (f.x > s.x + 92) { f.x -= s.v * dt; continue; } f.done = s.t; const m = s.lanes[f.lane]; const y = LANES[f.lane]; if (m === f.weak) { f.how = 'beaten'; tell(s, 'strike', { x: f.x, y, who: m, n: gain(s, 20) }); const w = s.foes.filter(q => q.wave === f.wave); if (w.length === 3 && w.every(q => q.how === 'beaten')) { s.score += 50; s.together = { at: s.t }; speak(s, 'All three at once. That is a squad!'); tell(s, 'counter', { x: s.W * 0.6, y: 300, n: 50 }); } } else { f.how = 'through'; tell(s, 'hurt', { x: s.x, y, who: m }); slip(s, `${s.mates[m]}'s ${MATES[m].magic.toLowerCase()} does nothing to it. ${MATES[f.weak].magic} would.`); } }
        if (s.foes.every(f => f.done && s.t - f.done > 0.8)) s.over ||= 'done';
    },
    progress: (s) => s.foes.filter(f => f.done).length / s.foes.length,
};

/* ---- Riding: a gallop over fences, logs and streams ----------------------------------------- */
export const GROUND = 432;
const riding = {
    make(o) {
        const s = base('riding', o); const r = s.rng; Object.assign(s, { d: 0, x: Math.max(120, s.W * 0.22), y: 0, vy: 0, top: 285 * s.lv.pace, speed: 180, things: [], ribbons: [], stumble: 0, buffer: 0, rush: 0 }); s.length = s.top * 46; let d = 900;
        while (d < s.length - 500) { const k = r(); const type = k < 0.42 ? 'fence' : k < 0.7 ? 'log' : k < 0.9 ? 'stream' : 'wall'; const w = { fence: 20, log: 44, stream: 118, wall: 34 }[type], h = { fence: 50, log: 34, stream: 0, wall: 66 }[type]; s.things.push({ d, w, h, type }); if (r() < 0.45) for (let n = -1; n <= 1; n++) s.ribbons.push({ d: d + w / 2 + n * 56, y: 116 - Math.abs(n) * 26 }); else for (let n = 0; n < 3; n++) s.ribbons.push({ d: d + 250 + n * 46, y: 40 }); d += (440 + r() * 260) * Math.sqrt(s.lv.pace) + w; } s.total = s.things.length; return s;
    },
    step(s, dt, i) {
        s.buffer = i.press || i.hit ? 0.14 : Math.max(0, s.buffer - dt); s.rush = Math.max(0, s.rush - dt); s.stumble = Math.max(0, s.stumble - dt); const want = s.stumble ? s.top * 0.55 : s.top * (s.rush ? 1.16 : 1); s.speed += (want - s.speed) * Math.min(1, dt * 3); s.d += s.speed * dt;
        if (s.buffer && s.y <= 0) { s.vy = 610; s.y = 0.01; s.buffer = 0; const n = s.things.find(q => q.d + q.w > s.d); s.took = n ? n.d - s.d : 999; tell(s, 'jump'); }
        if (s.y > 0) { s.vy -= ((i.down || i.hold) && s.vy > 0 ? 1080 : 1650) * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; s.vy = 0; tell(s, 'land'); } }
        for (const q of s.things) if (!q.done) { const nose = s.d + 26, tail = s.d - 26; if (nose > q.d && tail < q.d + q.w && s.y < q.h * 0.86 / Math.sqrt(s.lv.room) + (q.type === 'stream' ? 1 : 0) && (q.type !== 'stream' || (s.d > q.d + 14 && s.d < q.d + q.w - 14))) { q.done = q.hit = true; s.stumble = 0.9; tell(s, 'hurt', { x: s.x, y: GROUND - 40 }); slip(s, q.type === 'stream' ? 'Splash! Leap later, and hold for a longer jump.' : 'Clipped it. Jump a little earlier.'); } else if (tail > q.d + q.w) { q.done = true; const fine = s.took > 40 && s.took < 40 + 74 * s.lv.room; tell(s, fine ? 'perfect' : 'guard', { x: s.x, y: GROUND - s.y - 110, n: gain(s, fine ? 30 : 15) }); if (fine) s.rush = 1.4; } }
        for (const q of s.ribbons) if (!q.got && Math.abs(q.d - s.d) < 34 && Math.abs(q.y - (s.y + 50)) < 48) { q.got = true; s.score += 5; tell(s, 'mote', { x: s.x, y: GROUND - q.y, n: 5 }); }
        if (s.d >= s.length) s.over = 'done';
    },
    progress: (s) => s.d / s.length,
};
export const sense = makeSense('sense', { friend: 'That was a friend! Red is a foe, blue is a friend.' });
export const skin = makeGuard('skin', { counter: 'All that mana in one fist: a counter punch!' });
export { control, shaping, squad, riding };
