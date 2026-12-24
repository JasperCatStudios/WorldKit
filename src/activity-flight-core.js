/**
 * Ring Flight (fork): the rules of the flying, riding and racing game, without the screen.
 *
 * You are always moving forward over a small piece of country and steer: left and right, up and down. Two games use the same course,
 * a loop of rings through the scenery:
 *   rings  fly through as many as you can, in any order, before the time runs out. Gold ones lie off the way and give time back.
 *   race   go through the gates in order, twice round, against a rival. A gate left out costs two seconds at the end.
 *
 * How you move depends on what you ride (MOUNTS[..].move):
 *   fly   a pegasus, wyvern, broom or glider: hold the button to go faster for as long as the wind lasts.
 *   step  flash step: a press throws you forward at once; three steps, and they come back.
 *   odm   gear that pulls: hold the button to be drawn up and on by the wires, let go to fall and swing on. It uses gas; rings refill it.
 *   ride  a horse on the ground: jump with the button, hold the other one to gallop.
 *
 * Lengths are metres, times seconds; x is east, z north, y up, and a heading of 0 looks north. Pure: no DOM, no SillyTavern imports.
 */

const TAU = Math.PI * 2;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mix = (a, b, t) => a + (b - a) * t;
/** The short way round from one heading to another. */
export const turnTo = (from, to) => { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/** What can be ridden. `profs` are the skills it trains, best first (ids of the combat types). */
export const MOUNTS = Object.freeze({
    pegasus: Object.freeze({ id: 'pegasus', rival: 1.05, label: 'Pegasus', blurb: 'Light and quick to turn.', move: 'fly', speed: 25, turn: 1.75, climb: 15, scene: 'valley', profs: ['flying'], button: 'Hurry', sound: 'activity_wing_flap' }),
    wyvern: Object.freeze({ id: 'wyvern', rival: 1.05, label: 'Wyvern', blurb: 'Faster, and wide in the turns.', move: 'fly', speed: 29, turn: 1.4, climb: 13, scene: 'valley', profs: ['flying'], button: 'Hurry', sound: 'activity_wing_flap' }),
    broom: Object.freeze({ id: 'broom', rival: 1.05, label: 'Broom', blurb: 'Pour in mana to go faster.', move: 'fly', speed: 28, turn: 1.6, climb: 15, scene: 'kingdom', profs: ['broom'], button: 'Mana burst', sound: 'activity_wind_gust' }),
    flashstep: Object.freeze({ id: 'flashstep', rival: 1.2, label: 'Flash step', blurb: 'Run on the air, and vanish forward with a press.', move: 'step', speed: 23, turn: 1.9, climb: 15, scene: 'seireitei', profs: ['hoho', 'sonido', 'hirenkyaku', 'mod_speed'], button: 'Flash step', sound: 'flash_step' }),
    odm: Object.freeze({ id: 'odm', rival: 1.04, label: 'ODM gear', blurb: 'Hold to be pulled up, let go to swing on.', move: 'odm', speed: 23, turn: 1.7, climb: 0, scene: 'city', profs: ['odm'], button: 'Hooks', sound: 'activity_wind_gust' }),
    glider: Object.freeze({ id: 'glider', rival: 1.05, label: 'Glider', blurb: 'Ride the wind over the hills.', move: 'fly', speed: 26, turn: 1.6, climb: 14, scene: 'valley', profs: [], button: 'Dive on', sound: 'activity_wind_gust' }),
    horse: Object.freeze({ id: 'horse', rival: 0.93, label: 'Horse', blurb: 'Stay on the ground, jump the fences and gallop.', move: 'ride', speed: 17, turn: 1.6, climb: 0, scene: 'meadow', profs: ['riding', 'mounted'], button: 'Jump', button2: 'Gallop', sound: 'activity_drill_hooves' }),
});
/** What each world rides (ids of the combat types); any other world has the glider and the horse. */
const WORLD_MOUNTS = { fe: ['pegasus', 'wyvern', 'horse'], bc: ['broom', 'horse'], bleach: ['flashstep'], aot: ['odm', 'horse'] };
export const mountsOf = (world) => (WORLD_MOUNTS[world] || ['glider', 'horse']).map(id => MOUNTS[id]);
export const GAMES = Object.freeze(['rings', 'race']);

const DIFFS = ['easy', 'normal', 'hard'];
const by = (d, easy, normal, hard) => (d === 'easy' ? easy : d === 'hard' ? hard : normal);
export const RING_RADIUS = 4.4;
export const EDGE = 235;
export const CEILING = 62;
export const LAPS = 2;
const GATES = 14;
const GRAVITY = 20;

/* ------------------------------------------------------------------ the country */

/** The height of the ground at a place. Towns are flat; the rest is hills that grow toward the edge. */
export function groundOf(scene) {
    if (scene === 'city' || scene === 'seireitei') return () => 0;
    const [big, small] = { valley: [10, 2.6], kingdom: [8, 2], meadow: [3.4, 0.9] }[scene] || [8, 2];
    return (x, z) => {
        const far = Math.hypot(x, z) / EDGE;
        const hills = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.018 - 0.6) * big + Math.sin(x * 0.055 - z * 0.047) * small;
        return Math.max(-3, hills + 3 + Math.min(16, Math.max(0, far - 0.85) ** 2 * 120));
    };
}

/** The way round: a loop that never crosses itself. at(t) for t from 0 to 1 gives a place on it, dir(t) its heading. */
function makeWay(rng, mount, ground) {
    const low = mount.move === 'ride';
    const R = low ? 112 : 128;
    const p = [rng() * TAU, rng() * TAU, rng() * TAU, rng() * TAU];
    const a = 0.1 + rng() * 0.08;
    const b = 0.05 + rng() * 0.05;
    const flat = (t) => {
        const th = t * TAU;
        const r = R * (1 + a * Math.sin(2 * th + p[0]) + b * Math.sin(3 * th + p[1]) + (low ? 0.02 : 0.035) * Math.sin(5 * th + p[2]));
        return [Math.sin(th) * r, Math.cos(th) * r];
    };
    const [base, wave] = { fly: [16, 9], step: [14, 8], odm: [14, 4], ride: [0, 0] }[mount.move];
    const at = (t) => {
        const [x, z] = flat(t);
        const y = low ? ground(x, z) + 2.2 : Math.max(ground(x, z) + 6, base + wave * Math.sin(2 * t * TAU + p[3]) + wave * 0.45 * Math.sin(5 * t * TAU + p[1]));
        return { x, y, z };
    };
    const dir = (t) => { const [x0, z0] = flat(t - 0.002); const [x1, z1] = flat(t + 0.002); return Math.atan2(x1 - x0, z1 - z0); };
    let length = 0;
    let last = at(0);
    for (let i = 1; i <= 200; i++) { const q = at(i / 200); length += Math.hypot(q.x - last.x, q.y - last.y, q.z - last.z); last = q; }
    return { at, dir, length };
}

/** What stands about: { kind, x, z, y (foot), w, d, h, r (solid within, for round things), turn, tone }. Kept clear of the way. */
function makeThings(rng, scene, ground, way, mount) {
    const track = Array.from({ length: 240 }, (_, i) => way.at(i / 240));
    /** How near the way comes to a place, counting only where it is no higher than `top`. */
    const room = (x, z, top) => track.reduce((n, q) => (q.y > top + 5 ? n : Math.min(n, Math.hypot(q.x - x, q.z - z))), 999);
    const out = [];
    const put = (kind, x, z, o) => {
        const y = ground(x, z);
        const wide = o.r || Math.hypot(o.w, o.d) / 2;
        if (Math.hypot(x, z) > EDGE + 40 || room(x, z, y + o.h) < wide + (mount.move === 'ride' ? 4.5 : 6)) return;
        out.push({ kind, x, z, y, turn: 0, tone: rng(), ...o });
    };
    if (scene === 'city' || scene === 'seireitei') {
        const city = scene === 'city';
        const gap = city ? 21 : 26;
        for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
            const x = i * gap + (rng() - 0.5) * 3; const z = j * gap + (rng() - 0.5) * 3;
            if (Math.hypot(x, z) > EDGE - 8 || (!city && Math.hypot(x, z) < 46) || rng() < (city ? 0.06 : 0.16)) continue;
            const w = (city ? 11 : 15) + rng() * 4; const d = (city ? 11 : 13) + rng() * 4;
            put(city ? 'house' : 'hall', x, z, { w, d, h: city ? 11 + rng() * 9 : 5 + rng() * 5 });
        }
        if (city) for (const [x, z] of [[0, 0], [-60, 38], [58, -46]]) put('spire', x, z, { w: 13, d: 13, h: 34 });
        else {
            // The hill in the middle with the white tower, and the gates.
            put('mesa', 0, 0, { w: 60, d: 60, r: 34, h: 26 });
            for (let i = 0; i < 6; i++) put('tower', Math.sin((i / 6) * TAU) * 72, Math.cos((i / 6) * TAU) * 72, { w: 8, d: 8, h: 26 + rng() * 8 });
        }
        return out;
    }
    const trees = { valley: 230, kingdom: 210, meadow: 260 }[scene] || 200;
    for (let i = 0; i < trees; i++) {
        const a = rng() * TAU; const r = Math.sqrt(rng()) * (EDGE + 20);
        const h = 6 + rng() * 6;
        put(scene === 'kingdom' && rng() < 0.4 ? 'pine' : 'tree', Math.sin(a) * r, Math.cos(a) * r, { w: 1.6, d: 1.6, r: 1.1, h });
    }
    for (let i = 0; i < 26; i++) { const a = rng() * TAU; const r = 30 + rng() * 190; put('rock', Math.sin(a) * r, Math.cos(a) * r, { w: 3, d: 3, r: 1.8, h: 1.6 + rng() * 2 }); }
    if (scene === 'valley') { put('castle', 0, 0, { w: 44, d: 44, r: 30, h: 38 }); for (let i = 0; i < 5; i++) put('cottage', Math.sin(i * 1.1) * 60, Math.cos(i * 1.1) * 60, { w: 9, d: 8, h: 6 }); }
    if (scene === 'kingdom') {
        for (let i = 0; i < 9; i++) put('spire', Math.sin(i * 0.7) * (14 + i * 6), Math.cos(i * 0.7) * (14 + i * 6), { w: 10, d: 10, h: 22 + rng() * 16 });
        // Rocks that float, for the view: they are high above the way or well off it.
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + rng(); const r = 60 + rng() * 150; const x = Math.sin(a) * r; const z = Math.cos(a) * r; if (track.every(q => Math.hypot(q.x - x, q.z - z) > 20)) out.push({ kind: 'island', x, z, y: 26 + rng() * 22, w: 16, d: 16, r: 8, h: 9, turn: rng() * TAU, tone: rng(), floats: true }); }
    }
    if (scene === 'meadow') for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2; const r = 38 + rng() * 24; put(i % 3 ? 'cottage' : 'barn', Math.sin(a) * r, Math.cos(a) * r, { w: i % 3 ? 9 : 13, d: 8, h: i % 3 ? 6 : 8 }); }
    return out;
}

/**
 * A course: the country, what stands in it, the way round, its rings and (on horseback) the fences to jump.
 * @param {{ mount: string, game?: string, difficulty?: string, rng?: () => number }} o
 */
export function makeCourse({ mount, game = 'rings', difficulty = 'normal', rng = Math.random }) {
    const m = MOUNTS[mount] || MOUNTS.glider;
    const ground = groundOf(m.scene);
    const way = makeWay(rng, m, ground);
    const things = makeThings(rng, m.scene, ground, way, m);
    const n = game === 'race' ? GATES : by(difficulty, 14, 18, 22);
    const fences = [];
    const rings = Array.from({ length: n }, (_, i) => {
        const t = (i + 1) / (n + 1);
        const p = way.at(t);
        const heading = way.dir(t);
        // On horseback every third ring hangs over a fence, high enough to need the jump.
        const jump = m.move === 'ride' && i % 3 === 1;
        if (jump) fences.push({ x: p.x, z: p.z, y: ground(p.x, p.z), turn: heading, w: 9, h: 1.5 });
        // The odd ring lies a little to the side, so there is something to steer for.
        const side = game === 'race' || jump ? 0 : (rng() - 0.5) * by(difficulty, 4, 9, 14);
        const x = p.x + Math.cos(heading) * side; const z = p.z - Math.sin(heading) * side;
        return { x, z, y: m.move === 'ride' ? ground(x, z) + (jump ? 4.4 : 2.4) : Math.max(p.y, ground(x, z) + 5.5), turn: heading, gold: false, got: false, missed: false, jump };
    });
    if (game === 'rings') {
        for (let i = 0, tries = 0; i < 3 && tries < 60; tries++) {
            const t = (i + 0.2 + rng() * 0.6) / 3;
            const p = way.at(t); const heading = way.dir(t);
            const side = (rng() < 0.5 ? 1 : -1) * (16 + rng() * 12);
            const x = p.x + Math.cos(heading) * side; const z = p.z - Math.sin(heading) * side;
            const y = m.move === 'ride' ? ground(x, z) + 2.4 : p.y + 4 + rng() * 5;
            if (things.some(o => Math.hypot(o.x - x, o.z - z) < (o.r || Math.hypot(o.w, o.d) / 2) + 6 && y < o.y + o.h + 5)) continue;
            rings.push({ x, z, y, turn: heading, gold: true, got: false, missed: false, jump: false });
            i += 1;
        }
    }
    return { mount: m, scene: m.scene, game, ground, way, things, fences, rings };
}

/* ------------------------------------------------------------------ the run */

export const COUNTDOWN = 3;
const STEP = 1 / 60;

/**
 * A new run.
 * @param {{ mount: string, game?: string, difficulty?: string, assist?: boolean, tier?: number, rng?: () => number }} o
 *   alone: a race against the clock, with nobody else on the course
 *   tier: the rival's skill, 0 to 4 (race), when there is no `them`
 *   me, them: what the player's and the rival's own sheets bring, each part 0 to 1 (runnerOf in activity-stat-core.js). A sheet
 *   only ever helps: with nothing in it a mount flies as it is.
 */
export function newFlight({ mount, game = 'rings', difficulty = 'normal', assist = false, tier = 0, me = null, them = null, alone = false, rng = Math.random }) {
    const g = GAMES.includes(game) ? game : 'rings';
    const d = DIFFS.includes(difficulty) ? difficulty : 'normal';
    const course = makeCourse({ mount, game: g, difficulty: d, rng });
    const base = course.mount;
    const part = (who, k) => clamp(Number(who?.[k]) || 0, 0, 1);
    const m = { ...base, speed: base.speed * (1 + 0.1 * part(me, 'speed')), turn: base.turn * (1 + 0.14 * part(me, 'handling') + 0.06 * part(me, 'skill')) };
    const from = course.way.at(0);
    const pace = base.speed * (m.move === 'ride' ? 1.1 : 1);
    const limit = Math.round((course.way.length / pace) * by(d, 2.3, 1.8, 1.45) * (assist ? 1.15 : 1));
    const quick = pace * m.rival * by(d, 0.82, 0.93, 1.02) * (them ? 0.93 + 0.08 * part(them, 'speed') + 0.04 * part(them, 'handling') + 0.06 * part(them, 'skill') : 0.94 + 0.03 * clamp(Number(tier) || 0, 0, 4));
    return {
        // Alone there is nobody to race: a good time to be home in instead.
        par: g === 'race' && alone ? (course.way.length * LAPS) / quick : 0,
        course, mount: m, game: g, difficulty: d, assist: Boolean(assist), rng, thrift: 1 + 0.7 * part(me, 'power'), knack: 0.9 * part(me, 'skill'),
        t: -COUNTDOWN, carry: 0, over: false, timeLeft: limit, limit,
        x: from.x, y: m.move === 'ride' ? course.ground(from.x, from.z) : Math.max(from.y, m.move === 'odm' ? 14 : 0), z: from.z, yaw: course.way.dir(0),
        speed: m.speed * 0.6, vy: 0, bank: 0, pitch: 0, dashLeft: 0, grounded: m.move === 'ride', hooked: null, bumped: 0,
        power: m.move === 'step' ? 3 : 1, wasDown: false,
        got: 0, chain: 0, bestChain: 0, chainLeft: 0, points: 0,
        next: 0, lap: 1, gatesPassed: 0, penalty: 0, finishedAt: 0,
        rival: g === 'race' && !alone ? { t: 0, lap: 1, pace: quick, finishedAt: 0, x: from.x, y: from.y, z: from.z, yaw: 0, bank: 0 } : null,
    };
}

/** How many rings or gates there are to get in all. */
export const goalOf = (s) => (s.game === 'race' ? s.course.rings.length * LAPS : s.course.rings.length);

/** The ring to go for: the next gate of a race, else the nearest one ahead (a little behind counts as far away). */
export function targetOf(s) {
    const { rings } = s.course;
    if (s.game === 'race') return rings[s.next] || null;
    let best = null; let score = Infinity;
    for (const r of rings) {
        if (r.got) continue;
        const dx = r.x - s.x; const dz = r.z - s.z; const d = Math.hypot(dx, dz, r.y - s.y);
        const off = Math.abs(turnTo(s.yaw, Math.atan2(dx, dz)));
        const cost = d * (1 + off * 1.1) * (r.gold ? 1.5 : 1);
        if (cost < score) { score = cost; best = r; }
    }
    return best;
}

/**
 * Moves the run on by `dt` seconds.
 * @param {{ x?: number, y?: number, action?: boolean, boost?: boolean }} input x: -1 left to 1 right; y: -1 down to 1 up; action: the
 *   main button is held; boost: the second one (gallop) is held
 * @returns {{ type: string }[]} 'go', 'ring' (gold, chain, gained), 'gate', 'missed' (count), 'lap', 'bump', 'dash', 'hook', 'jump', 'land', 'over'
 */
export function stepFlight(s, dt, input = {}) {
    const events = [];
    s.carry += clamp(Number(dt) || 0, 0, 0.1);
    while (s.carry >= STEP && !s.over) { s.carry -= STEP; tick(s, input, events); }
    return events;
}

function tick(s, input, events) {
    const before = s.t;
    s.t += STEP;
    if (s.t < 0) return;
    if (before < 0) events.push({ type: 'go' });
    const m = s.mount;
    const { ground, rings } = s.course;
    const ix = clamp(Number(input.x) || 0, -1, 1);
    let iy = clamp(Number(input.y) || 0, -1, 1);
    const down = Boolean(input.action);
    const pressed = down && !s.wasDown;
    s.wasDown = down;

    /* ---- steering, with a light hand toward the next ring when it is close and nearly straight ahead ---- */
    let turn = ix;
    const goal = targetOf(s);
    if (goal && (s.assist || s.difficulty === 'easy')) {
        const dx = goal.x - s.x; const dz = goal.z - s.z; const far = Math.hypot(dx, dz);
        const off = turnTo(s.yaw, Math.atan2(dx, dz));
        if (far < 60 && Math.abs(off) < 0.5) {
            if (Math.abs(ix) < 0.35) turn = clamp(ix + off * 1.5, -0.5, 0.5);
            if (Math.abs(iy) < 0.35 && (m.move === 'fly' || m.move === 'step')) iy = clamp(iy + ((goal.y - s.y) / Math.max(8, far)) * 1.6, -0.5, 0.5);
        }
    }
    // The country ends in the haze: past the edge you are turned back.
    const out = Math.hypot(s.x, s.z);
    if (out > EDGE - 15) turn = clamp(turn + clamp(turnTo(s.yaw, Math.atan2(-s.x, -s.z)), -1, 1) * ((out - EDGE + 15) / 15) * 2, -1.6, 1.6);
    s.bank = mix(s.bank, turn, 1 - Math.exp(-STEP * 6));
    s.yaw += s.bank * m.turn * STEP;

    /* ---- moving ---- */
    let want = m.speed;
    const oldX = s.x; const oldY = s.y; const oldZ = s.z;
    if (m.move === 'fly') {
        const hurry = down && s.power > 0;
        s.power = clamp(s.power + (hurry ? -0.34 / s.thrift : 0.1) * STEP, 0, 1);
        if (hurry) want *= 1.55;
        if (pressed && hurry) events.push({ type: 'dash' });
        s.vy = mix(s.vy, iy * m.climb, 1 - Math.exp(-STEP * 4));
        want *= 1 - 0.12 * clamp(s.vy / m.climb, -1, 1);
    } else if (m.move === 'step') {
        s.power = Math.min(3, s.power + (STEP / 1.5) * s.thrift);
        if (pressed && s.power >= 1) { s.power -= 1; s.dashLeft = 0.22; events.push({ type: 'dash' }); }
        s.dashLeft = Math.max(0, s.dashLeft - STEP);
        s.vy = mix(s.vy, iy * m.climb, 1 - Math.exp(-STEP * 6));
        if (s.dashLeft) { want = 130; s.speed = 130; } else if (s.speed > 40) s.speed = 34;
    } else if (m.move === 'odm') {
        const pull = down && s.power > 0;
        if (pull) {
            if (!s.hooked) { s.hooked = anchorOf(s); events.push({ type: 'hook' }); }
            s.power = Math.max(0, s.power - (0.15 / s.thrift) * STEP);
            // The wires draw you up and on; steering up or down pulls harder or softer. High above the roofs they have nothing to hold.
            const lift = clamp((40 - s.y) / 14, 0, 1);
            s.vy += (GRAVITY + 15 + iy * 9) * lift * STEP;
            want = m.speed * 1.6;
        } else { s.hooked = null; want = s.grounded ? 12 : m.speed * 1.12; }
        s.vy = clamp(s.vy - GRAVITY * (s.vy < 0 ? 0.62 - iy * 0.25 : 1) * STEP, -22, 15);
        if (s.grounded) s.power = Math.min(1, s.power + 0.25 * STEP);
    } else {
        const gallop = Boolean(input.boost) && s.power > 0;
        s.power = clamp(s.power + (gallop ? -0.2 / s.thrift : 0.12) * STEP, 0, 1);
        if (gallop) want *= 1.45;
        if (pressed && s.grounded) { s.vy = 9.6; s.grounded = false; events.push({ type: 'jump' }); }
        if (!s.grounded) s.vy -= 22 * STEP;
    }
    // A hard turn costs speed, so a ring close by can be turned to instead of circled.
    if (!s.dashLeft) want *= 1 - 0.34 * Math.min(1, Math.abs(s.bank));
    s.bumped = Math.max(0, s.bumped - STEP);
    s.speed = mix(s.speed, want * (s.bumped ? 0.45 : 1), 1 - Math.exp(-STEP * (s.speed > want ? 1.8 : 2.6)));
    s.x += Math.sin(s.yaw) * s.speed * STEP;
    s.z += Math.cos(s.yaw) * s.speed * STEP;
    s.y += s.vy * STEP;
    const floor = ground(s.x, s.z);
    if (m.move === 'ride') {
        if (s.grounded) { s.y = floor; s.vy = 0; } else if (s.y <= floor) { s.y = floor; s.vy = 0; s.grounded = true; events.push({ type: 'land' }); }
    } else {
        const low = floor + (m.move === 'odm' ? 0 : 1.6);
        const was = s.grounded;
        s.grounded = s.y <= low;
        if (s.grounded) { s.y = low; s.vy = Math.max(0, s.vy); if (!was && m.move === 'odm') events.push({ type: 'land' }); }
        if (s.y > CEILING) { s.y = CEILING; s.vy = Math.min(0, s.vy); }
    }
    s.pitch = mix(s.pitch, clamp(s.vy / 18, -1, 1), 1 - Math.exp(-STEP * 8));
    bumpInto(s, events);

    /* ---- the clock and the rings ---- */
    s.chainLeft = Math.max(0, s.chainLeft - STEP);
    if (!s.chainLeft) s.chain = 0;
    const reach = RING_RADIUS + (s.assist ? 1.4 : 0.5) + by(s.difficulty, 0.8, 0.3, 0) + s.knack;
    /** Whether this moment's way went through a ring: near enough to its middle, whichever side it came from. */
    const through = (r) => {
        const vx = s.x - oldX; const vy = s.y - oldY; const vz = s.z - oldZ;
        // A rider's own middle is a little above the hooves or the boots.
        const up = m.move === 'ride' || m.move === 'odm' ? 1.6 : 0;
        const k = clamp(((r.x - oldX) * vx + (r.y - up - oldY) * vy + (r.z - oldZ) * vz) / (vx * vx + vy * vy + vz * vz || 1), 0, 1);
        const dy = r.y - up - oldY - vy * k;
        // On the ground a ring over a fence needs the jump.
        if (m.move === 'ride' && r.jump && s.y - ground(s.x, s.z) < 0.7) return false;
        return Math.hypot(r.x - oldX - vx * k, dy, r.z - oldZ - vz * k) < reach;
    };
    const refill = () => { s.power = m.move === 'step' ? Math.min(3, s.power + 1) : Math.min(1, s.power + (m.move === 'odm' ? 0.3 : 0.22)); };
    if (s.game === 'rings') {
        s.timeLeft -= STEP;
        for (const r of rings) {
            if (r.got || !through(r)) continue;
            r.got = true; s.got += 1; refill();
            score(s, events, r);
            if (r.gold) s.timeLeft += 5;
        }
        if (s.got === rings.length || s.timeLeft <= 0) {
            s.timeLeft = Math.max(0, s.timeLeft);
            s.points += Math.round(s.timeLeft * 20);
            s.over = true; events.push({ type: 'over' });
        }
        return;
    }
    // A race: the next gate, or one of the two after it when that one was left out.
    for (let k = 0; k < 3; k++) {
        const i = s.next + k;
        if (i >= rings.length) break;
        if (!through(rings[i])) continue;
        if (k) { for (let j = 0; j < k; j++) rings[s.next + j].missed = true; s.penalty += 2 * k; s.chain = 0; events.push({ type: 'missed', count: k }); }
        rings[i].got = true; s.gatesPassed += 1; s.next = i + 1; refill();
        score(s, events, rings[i], 'gate');
        break;
    }
    if (s.rival) moveRival(s);
    if (s.next >= rings.length) {
        if (s.lap < LAPS) { s.lap += 1; s.next = 0; for (const r of rings) { r.got = false; r.missed = false; } events.push({ type: 'lap', lap: s.lap }); }
        else {
            s.finishedAt = s.t;
            // A quick race scores more: up to about half as much again as its gates.
            const pace = (s.course.way.length * LAPS) / MOUNTS[s.mount.id].speed / (s.t + s.penalty);
            s.points += Math.round(clamp(pace / PAR[s.mount.move] - 0.6, 0, 0.6) * 6000);
        }
    }
    // A race is over when you are home, or ten seconds after the rival is, or when it has gone on far too long.
    if (s.finishedAt || (s.rival?.finishedAt && s.t > s.rival.finishedAt + 10) || s.t > s.limit * 3) { s.over = true; events.push({ type: 'over' }); }
}

function score(s, events, ring, type = 'ring') {
    s.chain += 1; s.chainLeft = 5; s.bestChain = Math.max(s.bestChain, s.chain);
    const gained = Math.round((ring.gold ? 300 : 100) * (1 + 0.1 * Math.min(10, s.chain - 1)));
    s.points += gained;
    events.push({ type, gold: ring.gold, chain: s.chain, gained, x: ring.x, y: ring.y, z: ring.z });
}

/** The rival keeps to the way, a little quicker when behind and slower when ahead, so a race stays a race. */
function moveRival(s) {
    const r = s.rival;
    if (r.finishedAt) return;
    const n = s.course.rings.length + 1;
    const mine = (s.lap - 1) + s.next / n;
    const theirs = (r.lap - 1) + r.t;
    const eager = clamp((mine - theirs) * 0.9, -0.1, 0.12);
    r.t += (r.pace * (1 + eager + 0.05 * Math.sin(s.t * 0.9)) * clamp(s.t / 1.5, 0.3, 1) * STEP) / s.course.way.length;
    // The last gate is the finish; from there a lap goes on to the first one.
    if (r.lap >= LAPS && r.t >= s.course.rings.length / n) r.finishedAt = s.t;
    else if (r.t >= 1) { r.t -= 1; r.lap += 1; }
    const p = s.course.way.at(r.t);
    const h = s.course.way.dir(r.t);
    const side = 3.2;
    r.bank = mix(r.bank, clamp(turnTo(r.yaw, h) * 20, -1, 1), 0.06);
    r.yaw = h;
    r.x = p.x + Math.cos(h) * side; r.z = p.z - Math.sin(h) * side;
    r.y = s.mount.move === 'ride' ? s.course.ground(r.x, r.z) + jumpOver(s, r) : p.y + Math.sin(s.t * 1.7) * 0.6;
}
/** The rival's horse jumps the fences too. */
function jumpOver(s, r) {
    const d = s.course.fences.reduce((n, f) => Math.min(n, Math.hypot(f.x - r.x, f.z - r.z)), 99);
    return d < 7 ? 2.6 * (1 - (d / 7) ** 2) : 0;
}

/** Where the wires hold: a roof edge or tower ahead, to one side; else the air above the way. */
function anchorOf(s) {
    const ax = s.x + Math.sin(s.yaw) * 24; const az = s.z + Math.cos(s.yaw) * 24;
    let best = null; let near = 34;
    for (const o of s.course.things) { const d = Math.hypot(o.x - ax, o.z - az); if (d < near && o.h > 6) { near = d; best = o; } }
    return best ? { x: best.x, y: best.y + best.h, z: best.z } : { x: ax, y: 26, z: az };
}

/** Walls, trunks, fences and rocks: they push you aside and slow you down. */
function bumpInto(s, events) {
    const me = 1.2;
    const hit = () => {
        if (!s.bumped) { s.chain = 0; events.push({ type: 'bump' }); }
        s.bumped = 0.5; s.speed = Math.min(s.speed, s.mount.speed * 0.7); s.dashLeft = 0;
    };
    for (const o of s.course.things) {
        if (s.y > o.y + o.h || (o.floats && s.y < o.y - o.h)) continue;
        const dx = s.x - o.x; const dz = s.z - o.z;
        if (o.r) {
            // A mountain narrows toward its top.
            const r = o.r * (o.kind === 'mesa' || o.kind === 'castle' ? 1 - 0.3 * clamp((s.y - o.y) / o.h, 0, 1) : 1) + me;
            const d = Math.hypot(dx, dz);
            if (d >= r) continue;
            s.x = o.x + (dx / (d || 1)) * r; s.z = o.z + (dz / (d || 1)) * r; hit();
        } else {
            const px = o.w / 2 + me - Math.abs(dx); const pz = o.d / 2 + me - Math.abs(dz);
            if (px <= 0 || pz <= 0) continue;
            // Over the roof edge: land on it rather than be thrown off the side.
            if (o.y + o.h - s.y < 2) { s.y = o.y + o.h; s.vy = Math.max(0, s.vy); continue; }
            if (px < pz) s.x += Math.sign(dx || 1) * px; else s.z += Math.sign(dz || 1) * pz;
            hit();
        }
    }
    if (s.mount.move === 'ride') for (const f of s.course.fences) {
        const dx = s.x - f.x; const dz = s.z - f.z;
        const along = dx * Math.cos(f.turn) - dz * Math.sin(f.turn);
        const across = dx * Math.sin(f.turn) + dz * Math.cos(f.turn);
        if (Math.abs(along) < f.w / 2 && Math.abs(across) < 0.5 && s.y < f.y + f.h * 0.6) hit();
    }
}

/* ------------------------------------------------------------------ how it went */

/** How much faster than its plain speed a faultless pilot goes round, by how it moves. */
const PAR = { fly: 1.28, step: 2.2, odm: 1.34, ride: 1.24 };
const TOP_RINGS = { fly: [4400, 4950, 5250], step: [4950, 5100, 5450], odm: [3900, 4650, 4900], ride: [3850, 4000, 4700] };
/** What a faultless run scores: the top of its leaderboard. */
export const topFlight = (mountId, game, difficulty) => (game === 'race' ? 7400 : by(difficulty, ...TOP_RINGS[MOUNTS[mountId]?.move || 'fly']));

const GRADE_WORTH = { perfect: 1.5, good: 1.2, fair: 1, poor: 0.6 };

/** The time over the line with what was left out, 0 for not home. */
export const timeOf = (s) => (s.finishedAt ? s.finishedAt + s.penalty : 0);
/** The race's result: { mine, theirs (seconds, 0 for not home), winner: 'player' | 'rival' | 'draw' }, or null. */
export function raceOutcome(s) {
    if (!s.rival) return null;
    const mine = timeOf(s);
    // A rival still on the way is given the time the rest would take.
    const left = LAPS - (s.rival.lap - 1 + s.rival.t);
    const theirs = s.rival.finishedAt || s.t + (left * s.course.way.length) / s.rival.pace;
    return { mine, theirs, winner: !mine ? 'rival' : Math.abs(mine - theirs) < 0.05 ? 'draw' : mine < theirs ? 'player' : 'rival' };
}

/** The grade and the pay, on the scale of the drills. */
export function flightRewards(s) {
    let grade;
    if (s.game === 'race') {
        const mine = timeOf(s);
        const out = raceOutcome(s) || { mine, theirs: s.par, winner: mine && mine < s.par ? 'player' : 'rival' };
        grade = out.winner === 'player' ? (s.penalty <= 2 ? 'perfect' : 'good') : out.mine && out.mine - out.theirs < 6 ? 'good' : out.mine ? 'fair' : 'poor';
    } else {
        const share = s.got / goalOf(s);
        grade = share >= 0.95 ? 'perfect' : share >= 0.7 ? 'good' : share >= 0.4 ? 'fair' : 'poor';
    }
    const worth = GRADE_WORTH[grade] * by(s.difficulty, 0.85, 1, 1.2);
    const profXp = Math.round(24 * worth);
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * GRADE_WORTH[grade]) };
}

/** The run in plain words, for the partner's talk and the record. */
export function describeFlight(s, rival = 'the rival') {
    const on = `${s.mount.label.toLowerCase()} ${s.game === 'race' ? 'race' : 'ring run'}`;
    if (s.game === 'rings') return `${on}: ${s.got} of ${goalOf(s)} rings, ${s.points} points${s.over ? s.got === goalOf(s) ? `, all of them with ${Math.round(s.timeLeft)} seconds to spare` : ', out of time' : `, ${Math.ceil(s.timeLeft)} seconds left`}`;
    if (!s.rival) return s.over ? `${on} against the clock over: ${s.finishedAt ? `home in ${Math.round(timeOf(s))} seconds` : 'not home in time'}${s.penalty ? `; ${s.penalty / 2} gates left out` : ''}` : `${on} against the clock, lap ${s.lap} of ${LAPS}, ${Math.max(0, Math.round(s.t))} seconds in`;
    if (!s.over) return `${on}, lap ${s.lap} of ${LAPS}: the player is ${ahead(s) ? 'ahead of' : 'behind'} ${rival}`;
    const out = raceOutcome(s);
    return `${on} over: ${out.winner === 'player' ? `the player beat ${rival}` : out.winner === 'draw' ? `a draw with ${rival}` : `${rival} won`}${s.penalty ? `; ${s.penalty / 2} gates left out` : ''}`;
}

/** Whether the player is in front in a race, now. */
export function ahead(s) {
    if (!s.rival) return true;
    const { rings, way } = s.course;
    const n = rings.length + 1;
    // How far round: the last gate passed, and the share of the way to the next one.
    const goal = rings[Math.min(s.next, rings.length - 1)];
    const part = clamp(1 - Math.hypot(goal.x - s.x, goal.z - s.z) / (way.length / n), 0, 0.99);
    return s.lap - 1 + (s.next + part) / n >= s.rival.lap - 1 + s.rival.t;
}

/** A pilot that steers for the next ring: for the tests, and to see that a course can be done. */
export function autopilot(s) {
    const g = targetOf(s);
    if (!g) return {};
    const dx = g.x - s.x; const dz = g.z - s.z; const far = Math.hypot(dx, dz);
    const off = turnTo(s.yaw, Math.atan2(dx, dz));
    const up = g.y - s.y;
    const m = s.mount.move;
    const straight = Math.abs(off) < 0.25;
    // Too close to turn to: fly on for a moment and come back to it.
    if (Math.abs(off) > 0.9 && far < 30) return { x: 0, y: clamp(up / 10, -1, 1), action: m === 'odm' && up > -2 };
    if (m === 'ride') return { x: clamp(off * 3, -1, 1), boost: straight && far > 25, action: g.jump && far < 8 && straight };
    if (m === 'odm') return { x: clamp(off * 3, -1, 1), y: clamp(up / 6, -1, 1), action: up + clamp(-s.vy, 0, 20) * 0.5 > 0.5 };
    return { x: clamp(off * 3, -1, 1), y: clamp((up / Math.max(6, far)) * 3.5, -1, 1), action: straight && far > (m === 'step' ? 45 : 30) && (m !== 'step' || !s.wasDown) };
}
