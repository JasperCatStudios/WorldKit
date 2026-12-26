import { GOLD, MINT, BAD, clamp, mean, near, mix } from './bench.js';

/**
 * The Gigai Workshop on the bench (fork): a body built for a soul. Four things to do, each its own little game:
 *   crane    each part swings on a crane: bring it over its joint, let it settle, let go
 *   nerves   watch which limb each nerve moves, then plug the nerves in from memory
 *   heart    press on every beat until the heart goes by itself
 *   steps    keep the new body on its feet for its first walk
 * Used by bench.js. Nothing here pays or says anything to a partner.
 */
const JOINT = { head: [50, 45], armL: [41.5, 48], armR: [58.5, 48], legs: [50, 66], legL: [45.6, 66], legR: [54.4, 66], hair: [50, 32] };
/** How far under the hook's rope a part's joint hangs. */
const HANG = { head: 17, hair: 5 };
const NAMES = { head: 'the head', armL: 'an arm', armR: 'the other arm', legs: 'the legs', legL: 'a leg', legR: 'the other leg', hair: 'the hair' };
const ROPE = 9;
const NERVE = [['#ff7a6b', '●'], ['#6cc3ff', '▲'], ['#ffd65a', '■'], ['#7ddc9c', '◆'], ['#d6a0ff', '★']];
const PORT = { head: [50, 17], armL: [17, 40], armR: [83, 40], legL: [28, 86], legR: [72, 86] };

/** What a recipe's body looks like. */
function lookOf(made) {
    const of = (tag) => made.materials.find(m => (m.tags || []).includes(tag));
    const level = clamp(made.level || 1, 1, 3); const puppet = /puppet|doll|toy/.test(made.id);
    const frame = of('frame')?.color || '#b9b2a4';
    return {
        level, puppet, soul: of('reishi')?.color || '#9fc5e8', skin: level === 1 ? (puppet ? '#cfa27a' : mix(frame, '#ffffff', 0.25)) : '#e9c3a0', dark: level === 1 ? '#7b6a55' : '#b98a6a',
        suit: level === 1 ? '' : level === 2 ? '#3f4a63' : '#23242e', hair: level === 3 ? '#4a2f27' : '',
        parts: level === 1 ? ['head', 'armL', 'armR', 'legs'] : level === 2 ? ['legL', 'legR', 'armL', 'armR', 'head'] : ['legL', 'legR', 'armL', 'armR', 'head', 'hair'],
    };
}

/** One part, drawn with its joint at 0, 0. bend turns the lower half of a limb. */
function part(p, cx, look, id, bend = 0, face = '') {
    const { skin, dark, suit } = look; const seam = mix(skin, '#3a2a20', 0.35);
    const limb = (len, w, cloth, foot) => {
        p.line([[0, 0], [0, len / 2]], w, cloth || skin);
        cx.save(); cx.translate(0, len / 2); cx.rotate(bend); p.line([[0, 0], [0, len / 2 - 2]], w * 0.86, cloth ? mix(cloth, '#000000', 0.12) : skin);
        if (foot) p.box(-w * 0.55, len / 2 - 3, w * 1.5, w * 0.7, 1.4, look.level > 1 ? '#efe9dc' : dark); else p.oval(0, len / 2 - 0.6, w * 0.5, w * 0.55, skin);
        cx.restore(); p.oval(0, len / 2, w * 0.28, w * 0.28, look.level === 1 ? dark : `${mix(cloth || skin, '#000000', 0.2)}`); p.oval(0, 0, w * 0.55, w * 0.55, look.level === 1 ? dark : cloth || skin); p.oval(-w * 0.12, -w * 0.12, w * 0.16, w * 0.16, '#ffffff50');
    };
    if (id === 'armL' || id === 'armR') limb(20, 4.6, suit, false);
    else if (id === 'legL' || id === 'legR') limb(23, 5.8, suit ? mix(suit, '#000000', 0.25) : '', true);
    else if (id === 'legs') for (const s of [-1, 1]) { cx.save(); cx.translate(4.4 * s, 0); limb(23, 5.6, '', true); cx.restore(); }
    else if (id === 'hair') { p.shape([[-9.4, 6], [-9.2, -1], [-5, -5.4], [1, -6.4], [6.4, -4.4], [9.4, 0], [9.4, 6.4], [7.4, 2.6], [5.6, 4.6], [3.4, 1], [0.6, 4], [-2, 0.8], [-4.6, 4.4], [-7.2, 1.4]], look.hair); p.line([[-4, -3], [1, -4.4], [5, -2.6]], 0.8, '#ffffff30'); }
    else {
        p.box(-2.2, -3.6, 4.4, 4.6, 1, dark); p.oval(0, -10, 8.2, 8.8, seam); p.oval(0, -10.3, 7.8, 8.4, skin); p.oval(-2.6, -14, 2.4, 1.6, '#ffffff38', -0.4);
        if (face === 'off') { for (const s of [-1, 1]) p.line([[s * 3 - 1.3, -10], [s * 3 + 1.3, -10]], 0.7, '#3a2a20'); p.line([[-1.4, -5.8], [1.4, -5.8]], 0.6, '#3a2a20'); }
        else {
            const wide = face === 'eek' ? 1.7 : 1.15; for (const s of [-1, 1]) { p.oval(s * 3, -10, wide + 0.5, wide * 1.25 + 0.5, '#fff'); p.oval(s * 3, -9.8, wide * 0.62, wide * 0.8, '#2a2230'); p.oval(s * 5, -7, 1.3, 0.7, '#f08a7a70'); }
            if (face === 'eek') p.oval(0, -5, 1.3, 1.6, '#5a2a28'); else { cx.strokeStyle = '#5a2a28'; cx.lineWidth = 0.7; cx.beginPath(); cx.arc(0, -7.2, 2, 0.35, Math.PI - 0.35); cx.stroke(); }
        }
        if (look.level === 1) for (const y of [-13, -10.6, -8]) p.line([[-7.7 + Math.abs(y + 10.6) * 0.18, y], [-6.4, y]], 0.4, seam);
    }
}
function torso(p, look, glow = 0) {
    const { skin, dark, suit, soul } = look;
    p.box(41, 45, 18, 22, 5, mix(suit || skin, '#000000', 0.28)); p.box(41.5, 44.6, 17, 21.4, 5, suit || skin); p.box(47.8, 42.4, 4.4, 4, 1, dark);
    if (look.level > 1) { p.shape([[47, 45], [53, 45], [50, 52]], '#efe9dc'); p.line([[50, 52], [50, 65]], 0.5, '#0005'); if (look.level === 2) p.shape([[49, 48], [51, 48], [51.4, 55], [50, 57], [48.6, 55]], '#a3413a'); }
    else { p.line([[50, 47], [50, 64]], 0.5, dark, { dash: [1.4, 1.2] }); if (look.puppet) p.box(51.5, 57, 5, 5, 0.6, '#8f5b4b'); }
    p.box(42.5, 64, 15, 4, 1.6, mix(suit || dark, '#000000', 0.2));
    if (glow > 0) { p.glow(soul, 14 * glow); p.oval(46.4, 53, 2.6 * glow, 2.6 * glow, soul); p.plain(); }
}
/** The whole body where it stands: seats are how each part ended up; pose bends it. */
function body(p, cx, look, seats, { glow = 0, face = '', pose = {} } = {}) {
    const put = (id) => { const s = seats[id]; if (!s) return; const [x, y] = JOINT[id]; cx.save(); cx.translate(x + s.x, y + s.y); cx.rotate(s.r + (pose[id] || 0)); part(p, cx, look, id, pose[`${id}2`] || 0, face); cx.restore(); };
    for (const id of ['legs', 'legL', 'legR', 'armL', 'armR']) put(id);
    torso(p, look, glow); put('head'); put('hair');
}
const perfectSeats = (look) => Object.fromEntries(look.parts.map(id => [id, { x: 0, y: 0, r: 0 }]));

/** The back room of the shop: planks, a lamp, shelves with odds and ends. */
function room(b, floor = 84) {
    const { p, cx, view: v } = b; const wall = cx.createLinearGradient(0, v.t, 0, floor); wall.addColorStop(0, '#221c22'); wall.addColorStop(1, '#5b4233'); cx.fillStyle = wall; cx.fillRect(v.l, v.t, v.r - v.l, floor - v.t);
    for (let x = Math.floor(v.l / 13) * 13; x < v.r; x += 13) p.box(x, v.t, 0.6, floor - v.t, 0, '#0003');
    const lamp = cx.createRadialGradient(50, 14, 2, 50, 34, 66); lamp.addColorStop(0, '#ffdf9a66'); lamp.addColorStop(1, '#ffdf9a00'); cx.fillStyle = lamp; cx.fillRect(v.l, v.t, v.r - v.l, floor - v.t);
    for (const side of [-1, 1]) for (const y of [30, 52]) {
        const x = side < 0 ? 4 - 30 : 96; p.box(x, y, 30, 1.6, 0.4, '#8a5f3c'); p.box(x, y + 1.6, 30, 0.7, 0, '#0004');
        [['#7fb3a0', 6, 9], ['#c0705a', 5, 6], ['#d9b45a', 4, 11], ['#8f86c0', 7, 7], ['#c9bfae', 5, 10]].forEach(([c, w, h], i) => { const at = x + 1.5 + i * 6; p.box(at, y - h * 0.8, w * 0.7, h * 0.8, 1, mix(c, '#2a2026', 0.45)); p.box(at + 0.6, y - h * 0.8 + 1.4, 0.7, h * 0.4, 0.3, '#ffffff30'); });
    }
    const top = cx.createLinearGradient(0, floor, 0, v.b); top.addColorStop(0, '#a9774a'); top.addColorStop(1, '#4b3021'); cx.fillStyle = top; cx.fillRect(v.l, floor, v.r - v.l, v.b - floor + 1); p.box(v.l, floor - 0.6, v.r - v.l, 1.2, 0, '#e0b07a55');
}
const stand = (p) => { p.box(48.6, 62, 2.8, 30, 1, '#4a4f5a'); p.box(36, 90.6, 28, 3, 1.5, '#5c626f'); p.oval(50, 94, 20, 1.6, '#0004'); };

/* ------------------------------------------------------------------ 1. the crane */
function crane(b, G) {
    const look = G.look; const speed = 23 * b.pace;
    const S = { i: 0, hx: 84, hy: 20, tx: 84, ty: 20, vx: 0, a: 0, va: 0, t: 0, fall: null, miss: 0, got: [], x: 84, y: 20 };
    const id = () => look.parts[S.i]; const long = () => ROPE + (HANG[id()] || 0);
    const joint = () => [S.hx + Math.sin(S.a) * long(), S.hy + Math.cos(S.a) * long()];
    const say = () => b.say(`Fit ${NAMES[id()]}. Part ${S.i + 1} of ${look.parts.length}.`, b.keys ? 'Press as it passes over the glowing outline.' : b.touch ? 'Drag it over the glowing outline, wait until it hangs still, and lift your finger.' : 'Hold the mouse button and move it over the glowing outline, wait until it hangs still, and let go. Or press Space as it passes by itself.');
    function drop() {
        if (S.fall || !id()) return;
        const [jx, jy] = joint(); const [sx, sy] = JOINT[id()]; const off = b.keys ? Math.abs(jx - sx) : Math.hypot(jx - sx, jy - sy); const reach = 8.5 * b.tol;
        if (off < reach && Math.abs(S.a) < 0.7) {
            const v = near(off, 2 * b.tol, reach + 2) * near(S.a, 0.12, 1.1); G.seats[id()] = { x: (jx - sx) * 0.3, y: b.keys ? 0 : (jy - sy) * 0.2, r: S.a * 0.3 }; S.got.push(v);
            b.pop(sx, sy - 6, v > 0.85 ? 'Click!' : v > 0.5 ? 'It fits' : 'A bit crooked', v > 0.85 ? GOLD : '#fff'); b.sound(v > 0.5 ? 'place' : 'thud'); b.buzz(20); b.bits(sx, sy, GOLD, 9);
            S.i += 1; S.hx = 84; S.hy = 20; S.tx = 84; S.ty = 20; S.a = S.va = S.vx = 0; S.t = 0;
            if (S.i >= look.parts.length) { b.done(mean(S.got) - S.miss * 0.09); return; }
            say();
        } else { S.fall = { x: jx, y: jy, vy: 0, vx: S.vx * 0.3, r: S.a, vr: b.rnd(-4, 4), n: 0, t: 0 }; S.miss += 1; b.sound('bad'); }
    }
    return {
        S, joint, start: say, so: () => (S.got.reduce((q, v) => q + v, 0) / look.parts.length) - S.miss * 0.09,
        tick(dt) {
            S.t += dt;
            if (S.fall) { const f = S.fall; f.t += dt; f.vy += 190 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.r += f.vr * dt; if (f.y > 84 && f.vy > 0) { f.y = 84; f.vy *= -0.42; f.vr *= 0.6; if (f.n++ < 2) { b.sound('thud'); b.bits(f.x, 88, '#d8c3a5', 5); } } if (f.t > 1.1) { S.fall = null; S.hx = S.tx = 84; S.hy = S.ty = 20; S.a = S.va = S.vx = 0; S.t = 0; } return; }
            const was = S.vx;
            if (b.keys) { const [, sy] = JOINT[id()]; S.hy += (sy - 2 - long() - S.hy) * Math.min(1, dt * 6); const span = 34; const w = (S.t * speed + 0) % (span * 4); const at = w < span * 2 ? span - w : w - span * 3; S.hx = 50 + at; S.vx = 0; S.a *= 0.94; S.va = 0; return; }
            if (!b.down) { S.tx = clamp(S.tx, 10, 90); }
            const gx = clamp((S.tx - S.hx) * 7, -70, 70); S.vx += (gx - S.vx) * Math.min(1, dt * 9); S.hx += S.vx * dt; S.hy += clamp((S.ty - S.hy) * 7, -70, 70) * dt;
            const acc = (S.vx - was) / Math.max(dt, 1e-3); const L = 13 + long() * 0.4;
            S.va += (-(190 / L) * Math.sin(S.a) - (acc / L) * Math.cos(S.a) * 0.8 - (b.assist ? 3 : 2) * S.va) * dt; S.a = clamp(S.a + S.va * dt, -1.2, 1.2);
        },
        down(x, y) { S.x = x; S.y = y; S.tx = x; S.ty = clamp(y, 9, 70); }, move(x, y, down) { if (!down) return; S.x = x; S.y = y; S.tx = x; S.ty = clamp(y, 9, 70); },
        up() { const [jx, jy] = joint(); const [sx, sy] = JOINT[id()] || [0, 0]; if (Math.hypot(jx - sx, jy - sy) < 26 || S.hy > 30) drop(); },
        press: () => drop(),
        rest() {},
        paint(cx) {
            const { p, view: v } = b; room(b); stand(p);
            p.box(v.l, 5.4, v.r - v.l, 3.2, 0.4, '#707887'); p.box(v.l, 5.4, v.r - v.l, 1, 0.4, '#aab2c0');
            body(p, cx, look, G.seats, { face: 'off' });
            if (!id()) return;
            const [sx, sy] = JOINT[id()]; const beat = 0.55 + 0.35 * Math.sin(b.time * 5);
            cx.save(); cx.globalAlpha = 0.3 + 0.18 * beat; cx.translate(sx, sy); part(p, cx, { ...look, skin: '#8fe6b6', dark: '#5fc090', suit: look.suit ? '#6fd6a4' : '', hair: '#8fe6b6' }, id(), 0, 'off'); cx.restore();
            p.ring(sx, sy, 3 + beat, 0.8, MINT);
            const f = S.fall; const [jx, jy] = joint();
            p.box(S.hx - 5, 4.4, 10, 5.4, 1, '#d9a441'); p.box(S.hx - 5, 4.4, 10, 1.6, 0.8, '#f5cd7a'); p.oval(S.hx - 3, 9.8, 1.1, 1.1, '#33363f'); p.oval(S.hx + 3, 9.8, 1.1, 1.1, '#33363f');
            p.line([[S.hx, 9.6], [S.hx, S.hy]], 0.7, '#cfd5df');
            const ex = S.hx + Math.sin(S.a) * ROPE; const ey = S.hy + Math.cos(S.a) * ROPE; if (!f) p.line([[S.hx, S.hy], [ex, ey]], 0.6, '#cfd5df'); p.oval(S.hx, S.hy, 1.8, 1.8, '#8b93a3'); p.oval(S.hx, S.hy, 0.8, 0.8, '#33363f');
            cx.save(); cx.translate(f ? f.x : jx, f ? f.y : jy); cx.rotate(f ? f.r : -S.a); part(p, cx, look, id(), f ? 0.5 : -S.a * 0.7, f ? 'eek' : 'off'); cx.restore();
            if (!f && Math.hypot(jx - sx, b.keys ? 0 : jy - sy) < 2.4 * b.tol) { p.ring(sx, sy, 5.4, 1.1, GOLD); }
        },
    };
}

/* ------------------------------------------------------------------ 2. the nerves */
function nerves(b, G) {
    const look = G.look; const limbs = ['armL', 'armR', 'head', 'legL', 'legR'].slice(0, look.level + 2);
    const order = [...limbs]; for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(b.rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const beat = 1.05 / b.pace * (b.assist ? 1.15 : 1); const gapY = 34 / Math.max(1, limbs.length - 1);
    const S = { order, limbs, phase: 'watch', t: 0, plugged: {}, drag: -1, x: 50, y: 50, wrong: 0, shows: 0, kick: {}, hop: 0, spark: null, button: '' };
    const plug = (i) => [50, 35 + i * gapY]; const left = () => order.map((_, i) => i).filter(i => S.plugged[i] === undefined); const free = () => limbs.filter(l => !Object.values(S.plugged).includes(l));
    const shown = () => (S.phase === 'watch' ? Math.floor(S.t / beat) : -1);
    const tell = () => (S.phase === 'watch' ? b.say('Watch: each nerve moves one limb.', 'Remember which colour and shape goes where.') : b.say('Plug each nerve into the limb it moved.', b.keys ? 'The nerve is picked for you. Press when the frame is on its limb.' : `Drag from a nerve in the middle to its limb. "Show me again" helps, for a few points.`));
    function connect(i, limb) {
        S.kick[limb] = 1; b.buzz(15);
        if (order[i] === limb) {
            S.plugged[i] = limb; S.spark = { i, t: 0 }; b.sound('place'); b.pop(...PORT[limb], 'Twitch!', GOLD); b.bits(...PORT[limb], NERVE[i][0], 8);
            if (!left().length) b.done(1 - S.wrong * 0.15 - S.shows * 0.1);
        } else { S.wrong += 1; b.sound('bad'); b.pop(...PORT[limb], ['Wrong one!', 'It kicked!', 'Ouch!'][S.wrong % 3], BAD); }
    }
    return {
        S, plug, PORT, start: tell, so: () => Object.keys(S.plugged).length / limbs.length - S.wrong * 0.15 - S.shows * 0.1, get button() { return S.phase === 'plug' ? 'Show me again' : ''; }, next() { S.phase = 'watch'; S.t = 0; S.shows += 1; S.drag = -1; tell(); },
        tick(dt) {
            S.t += dt; for (const l of limbs) S.kick[l] = Math.max(0, (S.kick[l] || 0) - dt * 1.6); if (S.spark && (S.spark.t += dt * 1.6) > 1) S.spark = null;
            if (S.phase === 'watch') { const now = shown(); if (now !== S.was && now < order.length) { S.was = now; S.kick[order[now]] = 1; b.sound('tap'); } if (S.t > beat * order.length + 0.2) { S.phase = 'plug'; S.t = 0; S.was = -1; tell(); } }
            else S.hop = Math.floor(S.t / (0.85 / b.pace));
        },
        rest(dt) { if (S.spark && (S.spark.t += dt * 1.6) > 1) S.spark = null; },
        down(x, y) { if (S.phase !== 'plug') return; let best = -1; let d = 11; for (const i of left()) { const [px, py] = plug(i); const e = Math.hypot(px - x, (py - y) * 1.4); if (e < d) { d = e; best = i; } } S.drag = best; S.x = x; S.y = y; if (best >= 0) b.sound('pick'); },
        move(x, y) { S.x = x; S.y = y; },
        up(x, y) { if (S.drag < 0) return; const i = S.drag; S.drag = -1; const hit = free().map(l => [l, Math.hypot(PORT[l][0] - x, PORT[l][1] - y)]).sort((m, n) => m[1] - n[1])[0]; if (hit && hit[1] < 15) connect(i, hit[0]); },
        press() { if (S.phase !== 'plug') return; const f = free(); connect(left()[0], f[S.hop % f.length]); S.t = 0; S.hop = 0; },
        paint(cx) {
            const { p } = b; room(b, 120); p.box(b.view.l, b.view.t, b.view.r - b.view.l, b.view.b - b.view.t, 0, '#0d1a2aa8');
            // The body seen through: soft shapes, and a limb that jumps when its nerve is touched.
            const wob = (l) => Math.sin(b.time * 38) * (S.kick[l] || 0) * 2.2;
            const c = '#5f8fb866'; p.box(39, 29, 22, 46, 9, c); p.line([[40, 34], [27, 38 + wob('armL')], [17, 40 + wob('armL')]], 7, c); p.line([[60, 34], [73, 38 + wob('armR')], [83, 40 + wob('armR')]], 7, c); p.oval(50 + wob('head'), 17, 9.5, 11, c); p.line([[45, 72], [36, 80], [28 + wob('legL'), 86]], 8.4, c); p.line([[55, 72], [64, 80], [72 + wob('legR'), 86]], 8.4, c);
            p.line([[50, 30], [50, 74]], 1.2, '#cfe4ff50', { dash: [2, 1.4] });
            const now = shown(); const f = free();
            const wire = (i, x, y, on = 1) => { const [px, py] = plug(i); cx.globalAlpha = on; cx.strokeStyle = '#0008'; cx.lineCap = 'round'; for (const [w, col] of [[2.6, '#0009'], [1.5, NERVE[i][0]]]) { cx.lineWidth = w; cx.strokeStyle = col; cx.beginPath(); cx.moveTo(px, py); cx.bezierCurveTo((px + x) / 2, py - 3, (px + x) / 2, y + 7, x, y); cx.stroke(); } cx.globalAlpha = 1; };
            for (const [i, l] of Object.entries(S.plugged)) wire(Number(i), PORT[l][0], PORT[l][1]);
            if (now >= 0 && now < order.length) wire(now, ...PORT[order[now]], 0.75);
            if (S.drag >= 0) wire(S.drag, S.x, S.y);
            limbs.forEach((l) => {
                const [x, y] = PORT[l]; const i = order.indexOf(l); const lit = now >= 0 && order[now] === l; const done = S.plugged[i] !== undefined; const aim = b.keys && S.phase === 'plug' && f[S.hop % Math.max(1, f.length)] === l && !done;
                if (lit || done) p.glow(NERVE[i][0], 12); p.oval(x, y, 6.4, 6.4, lit || done ? NERVE[i][0] : '#23364c'); p.plain(); p.ring(x, y, 6.4, 0.9, '#cfe4ff'); p.words(lit || done ? NERVE[i][1] : '?', x, y + 0.3, 6, lit || done ? '#1a1420' : '#cfe4ff', { halo: '' });
                if (aim) p.ring(x, y, 9.4, 1.6, GOLD); if (S.drag >= 0 && !done && Math.hypot(S.x - x, S.y - y) < 15) p.ring(x, y, 9, 1.2, '#fff');
                if (l !== 'head') p.words({ armL: 'arm', armR: 'arm', legL: 'leg', legR: 'leg' }[l], x, y + 10, 3.6, '#cfe4ff'); else p.words('head', x + 14, y, 3.6, '#cfe4ff');
            });
            order.forEach((_, i) => {
                const [x, y] = plug(i); const on = S.plugged[i] !== undefined; const next = b.keys && S.phase === 'plug' && left()[0] === i;
                if (now === i || next) p.glow(NERVE[i][0], 12); p.box(x - 5, y - 3.6, 10, 7.2, 3, now >= 0 && now !== i ? mix(NERVE[i][0], '#223044', 0.7) : NERVE[i][0]); p.plain(); p.words(NERVE[i][1], x, y + 0.3, 5, '#1a1420', { halo: '' }); if (on) p.box(x - 5, y - 3.6, 10, 7.2, 3, '#0d1a2a90'); if (next) p.box(x - 7.6, y - 0.7, 1.6, 1.4, 0.4, GOLD);
            });
            if (S.spark) { const [ax, ay] = plug(S.spark.i); const [zx, zy] = PORT[order[S.spark.i]]; const t = S.spark.t; p.glow('#fff', 10); p.oval(ax + (zx - ax) * t, ay + (zy - ay) * t, 1.8, 1.8, '#fff'); p.plain(); }
        },
    };
}

/* ------------------------------------------------------------------ 3. the heart */
function heart(b, G) {
    const look = G.look; const count = 7 + look.level; const gap = 0.86 / b.pace;
    const S = { t: 0, beats: [], hits: [], extra: 0, push: 0, said: 0 };
    let at = 1; for (let i = 0; i < count + 3; i++) { S.beats.push({ at, lead: i < 3, v: null }); at += gap * (look.level > 2 ? 0.965 ** i : 1) * (1 + (look.level > 1 && i > 3 ? b.rnd(-0.05, 0.05) * b.drift : 0)); }
    const win = 0.27 * Math.min(1.2, b.tol);
    function beat() {
        const next = S.beats.filter(q => !q.lead && q.v === null && Math.abs(q.at - S.t) < win).sort((m, n) => Math.abs(m.at - S.t) - Math.abs(n.at - S.t))[0]; S.push = 1; b.buzz(12);
        if (!next) { if (S.t > S.beats[2].at + 0.2) { S.extra += 1; b.pop(50, 30, 'Not yet', BAD); } b.sound('thud'); return; }
        next.v = near(next.at - S.t, 0.06 * b.tol, win + 0.02); b.sound('heart'); b.pop(50, 26, next.v > 0.85 ? 'Ba-dum!' : next.at > S.t ? 'A little early' : 'A little late', next.v > 0.85 ? GOLD : '#fff'); if (next.v > 0.85) b.bits(50, 40, look.soul, 8);
    }
    const mine = () => S.beats.filter(q => !q.lead); const worth = () => mean(mine().map(q => q.v || 0)) - S.extra * 0.05;
    return {
        S, start: () => b.say('Listen to three beats, then press on every one.', b.keys ? 'Press as each mark reaches the line.' : 'Press the heart as each mark reaches the line.'), so: worth, down: beat, press: beat,
        tick(dt) {
            const was = S.t; S.t += dt; S.push = Math.max(0, S.push - dt * 5);
            for (const q of S.beats) if (q.lead && was < q.at && S.t >= q.at) { S.push = 1; b.sound('heart'); }
            for (const q of mine()) if (q.v === null && S.t > q.at + win) { q.v = 0; b.pop(50, 26, 'Skipped a beat', BAD); }
            if (mine().every(q => q.v !== null) && S.t > S.beats[S.beats.length - 1].at + 0.25) b.done(worth());
        },
        rest(dt) { S.push = Math.max(0, S.push - dt * 3); S.t += dt; },
        paint(cx) {
            const { p, view: v } = b; const live = mine().filter(q => q.v > 0.3).length / count; room(b, 120); p.box(v.l, v.t, v.r - v.l, v.b - v.t, 0, '#140d14b0');
            // The open chest, with the core beating in it.
            const suit = look.suit || look.skin; p.box(22, 8, 56, 60, 16, mix(suit, '#000000', 0.25)); p.box(23, 7, 54, 59, 16, suit); p.box(32, 15, 36, 45, 10, '#1b1220'); for (const y of [22, 31, 40, 49]) for (const s of [-1, 1]) { cx.strokeStyle = '#d8cbb8a0'; cx.lineWidth = 1.7; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(50 + s * 17, y); cx.quadraticCurveTo(50 + s * 15, y + 6, 50 + s * 9, y + 5); cx.stroke(); }
            const size = 9 + S.push * 2.6; const c = mix('#5a5f70', look.soul, 0.25 + live * 0.75); p.glow(look.soul, 6 + 26 * live * (0.5 + S.push * 0.5));
            cx.save(); cx.translate(50, 38); cx.scale(size / 9, size / 9); cx.fillStyle = c; cx.beginPath(); cx.moveTo(0, 9); cx.bezierCurveTo(-14, 0, -10, -11, 0, -5); cx.bezierCurveTo(10, -11, 14, 0, 0, 9); cx.fill(); p.plain(); p.oval(-4.4, -3.4, 2, 1.3, '#ffffff80', -0.6); cx.restore();
            // The strip: marks come to the line.
            p.box(v.l, 72, v.r - v.l, 20, 0, '#0b1512'); for (let x = Math.ceil(v.l / 5) * 5; x < v.r; x += 5) p.box(x, 72, 0.15, 20, 0, '#2d5a48'); const X = (q) => 50 + (q - S.t) * 24; const line = [];
            for (let x = v.l; x <= 50; x += 0.7) { const q = S.t + (x - 50) / 24; let y = 84; for (const s of S.beats) if (s.lead || s.v > 0.05) { const d = (q - s.at) * 24; if (Math.abs(d) < 2.6) y -= (Math.abs(d) < 0.9 ? 9 : -2.4) * (1 - Math.abs(d) / 2.6); } line.push([x, y]); } p.glow(MINT, 6); p.line(line, 0.8, MINT); p.plain();
            for (const s of S.beats) { const x = X(s.at); if (x < 50.5 && s.v !== null || x > v.r + 4 || x < v.l) continue; p.oval(x, 82, 2.7, 2.7, s.lead ? '#8aa79b' : GOLD); if (s.lead) p.words('listen', x, 89, 3, '#cfe0d8'); }
            const close = S.beats.some(q => !q.lead && q.v === null && Math.abs(q.at - S.t) < 0.1); p.box(49.5, 72, 1, 20, 0, '#fff'); p.ring(50, 82, 4.6, 1, close ? GOLD : '#fff');
        },
    };
}

/* ------------------------------------------------------------------ 4. the first steps */
function walk(b, G) {
    const look = G.look; const goal = 9 + look.level;
    const S = { a: 0.05, va: 0, push: 0, gust: 0, to: 0, gt: 0, far: 0, down: 0, falls: 0, up: [], t: 0, x: 50, hint: 1 };
    const tell = () => b.say('Keep it on its feet until the flag!', b.keys ? 'Hold to push it to the right; let go and it leans back to the left.' : 'Press and hold on the side you want it to lean to. The further out, the harder the push.');
    const worth = () => mean(S.up) * 1.04 - S.falls * 0.2;
    return {
        S, start: tell, so: () => worth() * (S.far / goal), down(x) { S.x = x; }, move(x, y, down) { if (down) S.x = x; }, up() {}, press() {},
        tick(dt) {
            if (S.down > 0) { S.down -= dt; if (S.down <= 0) { S.a = 0; S.va = 0; S.gust = S.to = 0; b.sound('pick'); } return; }
            S.t += dt; S.gt -= dt; if (S.gt <= 0) { S.gt = b.rnd(0.6, 1.3); S.to = (b.rnd() < 0.5 ? -1 : 1) * b.rnd(0.9, 1.5 + look.level * 0.35) * (0.8 + 0.6 * S.far / goal) * b.drift * b.pace; }
            S.gust += (S.to - S.gust) * Math.min(1, dt * 3);
            S.push = b.keys ? (b.held ? 0.62 : -0.62) : b.down ? clamp((S.x - 50) / 26, -1, 1) : 0;
            const pull = (b.keys ? 2 : 3.2) * b.pace; S.va += (pull * Math.sin(S.a) + S.push * (b.keys ? 2.7 : 4.6) + S.gust * (b.keys ? 0.4 : 1) - (b.assist ? 2.1 : 1.5) * S.va) * dt; S.a += S.va * dt;
            S.up.push(near(S.a, 0.15 * b.tol, 0.8)); S.far += dt * (0.55 + 0.45 * near(S.a, 0.2, 0.9));
            const foot = Math.floor(S.far * 2.6); if (foot !== S.foot) { S.foot = foot; b.sound('step'); }
            if (Math.abs(S.a) > 0.95) { S.falls += 1; S.down = 1.5; b.sound('fall'); b.buzz(60); b.pop(50, 34, ['Flat on its face!', 'Timber!', 'It is fine. It is fine.'][(S.falls - 1) % 3], BAD); b.bits(50 + Math.sign(S.a) * 24, 86, '#d8c3a5', 12); }
            else if (S.far >= goal) b.done(worth());
        },
        rest(dt) { S.a *= 1 - dt * 3; },
        paint(cx) {
            const { p, view: v } = b; const x0 = S.far * 13;
            const sky = cx.createLinearGradient(0, v.t, 0, 60); sky.addColorStop(0, '#f2a65a'); sky.addColorStop(1, '#ffe0a8'); cx.fillStyle = sky; cx.fillRect(v.l, v.t, v.r - v.l, 100); p.oval(78, 24, 9, 9, '#fff1cf');
            const each = (gap, k, fn) => { const s = x0 * k; for (let i = Math.floor((v.l + s) / gap) - 1; i * gap - s < v.r + gap; i++) fn(i * gap - s, i); };
            each(46, 0.25, (x, i) => { const h = 18 + (i * 37 % 13 + 13) % 13; p.box(x, 70 - h, 34, h + 10, 0, '#b5764f'); p.shape([[x - 4, 70 - h], [x + 38, 70 - h], [x + 31, 63 - h], [x + 3, 63 - h]], '#6d4a4a'); p.box(x + 6, 75 - h, 6, 6, 0, '#ffd98a'); p.box(x + 20, 75 - h, 6, 6, 0, '#ffd98a80'); });
            p.box(v.l, 66, v.r - v.l, v.b - 66, 0, '#d8b384'); each(17, 1, (x) => { p.box(x, 58, 1.8, 13, 0.4, '#8a5f3c'); }); p.box(v.l, 60, v.r - v.l, 1.8, 0, '#a5744a'); p.box(v.l, 66, v.r - v.l, 1.6, 0, '#a5744a'); each(23, 1, (x, i) => { p.oval(x, 92 + (i & 1) * 4, 3, 0.8, '#b8915f'); });
            const flag = 50 + (goal - S.far) * 13; if (flag < v.r + 10) { p.box(flag, 48, 1.2, 42, 0.4, '#5b4233'); p.shape([[flag + 1, 48], [flag + 15, 52], [flag + 1, 57]], '#d6483c'); }
            const fell = S.down > 0; const a = fell ? Math.sign(S.a) * Math.min(1.5, 0.95 + (1.5 - S.down) * 3) : S.a; const s = Math.sin(S.far * 8); const lost = Math.abs(S.a) > 0.45;
            p.oval(50 + a * 9, 90, 15, 2, '#0003');
            cx.save(); cx.translate(50, 89); cx.rotate(a); cx.translate(-50, -89);
            const arms = lost ? Math.sin(b.time * 22) * 0.5 + 1.9 : 0.35 * s; const swing = fell ? 0 : s * 0.42;
            const pose = look.level === 1 ? { armL: lost ? arms : 0.35 * s, armR: lost ? -arms : -0.35 * s } : { legL: swing, legL2: Math.max(0, -s) * 0.6, legR: -swing, legR2: Math.max(0, s) * 0.6, armL: lost ? arms : -swing, armR: lost ? -arms : swing };
            cx.translate(0, look.level === 1 ? -Math.abs(s) * 2 : -Math.abs(Math.cos(S.far * 8)) * 0.8); body(p, cx, look, { ...perfectSeats(look), ...G.seats }, { glow: 1, face: lost || fell ? 'eek' : 'on', pose }); cx.restore();
            // How far it leans, and the push.
            cx.strokeStyle = '#0007'; cx.lineWidth = 3; cx.lineCap = 'butt'; cx.beginPath(); cx.arc(50, 89, 66, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); cx.stroke(); cx.strokeStyle = '#4fc27e'; cx.beginPath(); cx.arc(50, 89, 66, -Math.PI / 2 - 0.15 * b.tol, -Math.PI / 2 + 0.15 * b.tol); cx.stroke(); const q = -Math.PI / 2 + clamp(S.a, -0.6, 0.6); p.oval(50 + Math.cos(q) * 66, 89 + Math.sin(q) * 66, 2.4, 2.4, '#fff');
            for (const d of [-1, 1]) { const on = !fell && Math.sign(S.push) === d ? Math.abs(S.push) : 0; const x = 50 + d * 38; cx.globalAlpha = 0.35 + 0.65 * on; p.oval(x, 70, 7, 7, '#1f5a42'); p.shape([[x + d * 3.6, 70], [x - d * 2, 66], [x - d * 2, 74]], '#fff'); cx.globalAlpha = 1; }
            p.box(20, 95.5, 60, 1.8, 0.9, '#0006'); p.box(20, 95.5, 60 * clamp(S.far / goal), 1.8, 0.9, GOLD);
        },
    };
}

export const GIGAI = {
    name: 'Gigai Workshop',
    steps(made) {
        const G = { look: lookOf(made), seats: {} }; made.G = G;
        return [
            { id: 'crane', title: 'Fit the parts', weight: 2, how: { point: 'Drag the hanging part over its glowing outline, let it stop swinging, and let go.', key: 'press as the part passes over its outline.' }, make: b => crane(b, G) },
            { id: 'nerves', title: 'Connect the nerves', weight: 1.5, how: { point: 'First watch which limb each nerve moves. Then drag each nerve to its limb.', key: 'press when the frame is on the right limb.' }, make: b => nerves(b, G) },
            { id: 'heart', title: 'Start the heart', weight: 1.5, how: { point: 'Listen to three beats, then click on every beat.', key: 'press on every beat.' }, make: b => heart(b, G) },
            { id: 'walk', title: 'The first steps', weight: 2, how: { point: 'Hold on the left or the right to push the body upright while it walks.', key: 'hold to push right, let go to lean left.' }, make: b => walk(b, G) },
        ];
    },
    finale(b, t) {
        const { p, cx, made } = b; const { look, seats } = made.G; room(b, 84); const g = cx.createRadialGradient(50, 50, 4, 50, 50, 52); g.addColorStop(0, `${mix(look.soul, '#ffffff', 0.3)}90`); g.addColorStop(1, '#ffffff00'); cx.fillStyle = g; cx.fillRect(b.view.l, b.view.t, b.view.r - b.view.l, 110);
        p.oval(50, 91, 18, 2.2, '#0005'); const full = { ...perfectSeats(look), ...seats }; const wave = 2.5 + Math.sin(t * 9) * 0.35; cx.save(); cx.translate(0, -Math.abs(Math.sin(t * 5)) * 1.4); body(p, cx, look, full, { glow: 1, face: 'on', pose: { armR: -wave, armL: 0.15 } }); cx.restore();
        p.words(made.name, 50, 14, 7, GOLD, { weight: 800 }); if (t < 1.6 && b.rnd() < 0.3) b.bits(b.rnd(25, 75), b.rnd(25, 60), b.rnd() < 0.5 ? GOLD : look.soul, 1, 10);
    },
};
