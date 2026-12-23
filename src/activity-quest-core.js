/**
 * Quest Run (fork): the rules, with no screen. A side-scrolling run with a job to do, and every world has a job and a way to move of
 * its own:
 *
 *   rescue   (Fire Emblem, and worlds of one's own) villages are about to burn: reach each house in time, strike down who stands in the
 *            way, and lead the villagers to the gate. They walk behind you; a hit scatters the last one, who can be fetched again.
 *   souls    (Bleach) lost souls on the rooftops: send each one on before its chain runs out, or it turns into a Hollow. A flash step
 *            crosses the air and cuts down what it passes.
 *   relic    (Black Clover) three keystones open the treasure room of a dungeon. Take the relic, and the dungeon falls in behind you
 *            all the way back out. Hold the jump to ride the broom, and break crystal with a spell.
 *   relay    (Attack on Titan) carry the orders from post to post before they are out of date, swinging on the gear while the gas lasts.
 *
 * The level is made of pieces drawn by hand (PIECES), a different choice every time. Everything is measured in tiles, down is +y.
 * tests/quest.test.mjs plays every piece with a pilot, so all of them can be finished.
 *
 * Pure: no DOM, no SillyTavern imports.
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const ROWS = 12;
const G = 55; const JUMP = 19.5; const RUN = 7.5; const ACCEL = 60;
export const PW = 0.7;
export const PH = 0.92;
export const HEARTS = 3;
/** How long a mark needs you beside it, in seconds (a soul's rite); the others are done at a touch. */
export const RITE = 0.55;
export const MANA = 1.5;
const HOOK_REACH = 9.5;
const BLADE = 1.55;

const LEVELS = { easy: { pieces: 7, pace: 3.3, slack: 13, wave: 4.3 }, normal: { pieces: 9, pace: 4.2, slack: 9, wave: 5.2 }, hard: { pieces: 11, pace: 5, slack: 6, wave: 5.9 } };
const levelOf = (d) => LEVELS[d] || LEVELS.normal;
/** What a nearly faultless run scores: the top of the leaderboard. Each kind of quest has its own number of things to do. */
export const topQuest = (world, difficulty) => Math.round({ rescue: 7000, souls: 5900, relic: 4500, relay: 4700 }[questOf(world).kind] * ({ easy: 0.8, hard: 1.2 }[difficulty] || 1) / 50) * 50;

/** The words and the colours of each world. `act` is the second button; mark, foe, thing: [one, several]. */
export const QUESTS = Object.freeze({
    fe: {
        kind: 'rescue', title: 'Village Rescue', profs: ['authority', 'sword'], act: 'Strike', mark: ['villager', 'villagers'], foe: ['brigand', 'brigands'], thing: ['supply sack', 'supply sacks'], spike: 'thorns',
        goal: 'the monastery gate', job: 'Brigands are setting fire to the villages. Reach every house before it burns, and lead the people to the gate.', sky: ['#7fa3c4', '#e9d9b4'], ground: '#6d5a41', top: '#6f9a4a', plat: '#9a7a4e', wall: '#8a6a42', accent: '#d8b45a', foeColor: '#8c3b32', far: 'hills',
    },
    bleach: {
        kind: 'souls', title: 'Soul Burial', profs: ['hoho', 'zanjutsu'], act: 'Flash step', mark: ['soul', 'souls'], foe: ['Hollow', 'Hollows'], thing: ['reishi mote', 'reishi motes'], spike: 'broken glass',
        goal: 'the Senkaimon', job: 'Lost souls wait on the rooftops, and their chains are wearing away. Send each one on before it becomes a Hollow.', sky: ['#10162e', '#3b3f6b'], ground: '#3a4058', top: '#6b7599', plat: '#55607f', wall: '#4a5170', accent: '#8fd3ff', foeColor: '#e8e6df', far: 'town',
    },
    bc: {
        kind: 'relic', title: 'Dungeon Relic', profs: ['mana_control', 'broom'], act: 'Spell', mark: ['keystone', 'keystones'], foe: ['guardian', 'guardians'], thing: ['mana crystal', 'mana crystals'], spike: 'trap spikes',
        goal: 'the way out', job: 'Three keystones open the treasure room. Take the relic, then get out: the dungeon falls in behind you.', sky: ['#1c1430', '#4b2f63'], ground: '#4a3d5e', top: '#8a6bb3', plat: '#6f5a92', wall: '#7be0d0', accent: '#8ff0d8', foeColor: '#c46a4a', far: 'cave',
    },
    aot: {
        kind: 'relay', title: 'Relay Across the District', profs: ['odm', 'blades'], act: 'Hook', mark: ['post', 'posts'], foe: ['Titan', 'Titans'], thing: ['flare cartridge', 'flare cartridges'], spike: 'broken beams',
        goal: 'headquarters', job: 'The line is cut off and the orders cannot wait. Swing from roof to roof and reach each post in time.', sky: ['#8fa9b8', '#e2d3b5'], ground: '#7b5b48', top: '#a5583f', plat: '#8c7355', wall: '#8c7355', accent: '#5fae7a', foeColor: '#d8a583', far: 'wall',
    },
});
const PLAIN = { ...QUESTS.fe, title: 'Quest Run', profs: [], mark: ['traveller', 'travellers'], foe: ['bandit', 'bandits'], goal: 'the town gate', job: 'Travellers are lost on the road, and the night is coming. Reach each of them in time and lead them to the gate.' };
export const questOf = (world) => QUESTS[world] || PLAIN;

/* ---- the pieces ----
 * Bottom-aligned rows, all of one width; the way in and the way out are ground two tiles high.
 * # ground   = a ledge you can jump up through   ^ spikes   X a barricade or crystal (strike or spell)   o a thing to pick up
 * e a walking foe   f a flying one   H a mark (house, soul, keystone, post)   + something to hook onto   T a Titan   g gas */
const P = (...rows) => Object.freeze(rows);
export const PIECES = Object.freeze({
    rescue: [
        P('......o...o...............', '..........................', '............e......H......', '##########################', '##########################'),
        P('...........o....o.........', '..........................', '.......===....===......H..', '####................######', '####................######'),
        P('.................H........', '.........o....########....', '.........#############....', '......################....', '##########################', '##########################'),
        P('...........o..............', '...........X.......X......', '.....^^....X..e..H.X......', '##########################', '##########################'),
        P('...........H..............', '.........======...........', '..o.......................', '....====........===.......', '..........................', '.......e.....e......^^....', '##########################', '##########################'),
        P('......o.......o...........', '..........f...............', '..........................', '....................H.....', '#####...####...###########', '#####...####...###########'),
        P('..............f...........', '........o..........o......', '.......####....####...H...', '.......####....####...####', '####...####....####...####', '####...####....####...####'),
        P('.............oo...........', '..........................', '.....e.....^^^......e..H..', '##########################', '##########################'),
    ],
    souls: [
        P('..........o...............', '..........................', '..................H.......', '######.........###########', '######.........###########'),
        P('.............H............', '...........#####..........', '...........#####...f......', '......##...#####..........', '......##...#####....######', '####..##...#####....######', '####..##...#####....######'),
        P('.........o........o.......', '......e........e.......H..', '##########################', '##########################'),
        P('................H.........', '..............======......', '.........o................', '........====..............', '..........................', '.....^^.........^^........', '##########################', '##########################'),
        P('........f.......f.........', '..........................', '......................H...', '####......####......######', '####......####......######'),
        P('.....................H....', '..................######..', '......o......###..######..', '....####.....###..######..', '....####.....###..########', '######.......###..########', '######.......###..########'),
        P('.............o............', '..........................', '.......^^^..e....^^^...H..', '##########################', '##########################'),
        P('..........o...............', '.......f......f...........', '..........................', '.....................H....', '#####............#########', '#####............#########'),
    ],
    relic: [
        P('..........o....o..........', '..........................', '..........................', '.....................o....', '#####..............#######', '#####..............#######'),
        P('............X.............', '......o.....X.....o.......', '............X.............', '......e.....X.....e.......', '##########################', '##########################'),
        P('.............H............', '...........=====..........', '..........................', '..........................', '......====......====......', '..........................', '..........^^^^^^..........', '##########################', '##########################'),
        P('....................f.....', '.........####.............', '..H.X....####.......o.....', '######...####.............', '..........................', '..........................', '##########################', '##########################'),
        P('..........................', '........f.........f.......', '.............o............', '...........#####..........', '#####......#####......####', '#####......#####......####'),
        P('...........o.....o........', '..........................', '.....e....^^.....^^....e..', '##########################', '##########################'),
        P('...........................'.slice(1), '...........HX.............', '.........######...........', '..........................', '....===........===........', '..........................', '..........e....e..........', '##########################', '##########################'),
        P('..............H...........', '............#####.........', '............#####.........', '............#####.........', '......o.....#####.........', '#####.......#####....#####', '#####.......#####....#####'),
    ],
    relay: [
        P('.........+.......+........', '..........................', '..........................', '..........o....o..........', '..........................', '..........................', '......................H...', '#####................#####', '#####................#####'),
        P('.........+......+.........', '..........................', '..........................', '............T.............', '..........................', '..........................', '.......................o..', '#####...............######', '#####...............######'),
        P('........+.................', '.................+........', '..........................', '.............o............', '............###...........', '............###........H..', '#####.......###......#####', '#####.......###......#####', '#####.......###......#####'),
        P('.......+......+......+....'.replace('+....', '.....'), '..........................', '..........................', '.........o.....g..........', '..........................', '..........................', '..........................', '####...............#######', '####...............#######'),
        P('.............+............', '..........................', '..........................', '.......o...........o......', '.....####........####.....', '.....####........####...H.', '####.####........####.####', '####.####........####.####', '####.####........####.####'),
        P('........+........+........', '..........................', '..........................', '....................T.....', '.............g............', '...........====...........', '..........................', '#####.................####', '#####.................####'),
        P('..........o.....o.........', '..........................', '.....^^.....^^.......H....', '##########################', '##########################'),
        P('..........+.....+.........', '..........................', '.............o............', '.......................H..', '......................####', '....##................####', '######................####', '######................####', '######................####'),
    ],
});
/** How many marks a run has in each kind of quest. */
const MARKS = { rescue: 6, souls: 7, relic: 3, relay: 5 };
/** A dungeon is run twice, in and out again, so it is shorter. */
const SHARE = { relic: 0.7 };
/** Every piece can be laid the other way round as well: the numbers after the last piece are the same ones mirrored. */
export const pieceOf = (kind, i) => { const all = PIECES[kind]; return i < all.length ? all[i] : all[i - all.length].map(r => [...r].reverse().join('')); };

const START = 9; const END = 13;
export const EMPTY = 0;
export const SOLID = 1;
export const LEDGE = 2;
export const SPIKE = 3;
export const BLOCK = 4;

/** The pieces of a run, by number: enough of them with a mark, no piece twice while there are others. */
export function choosePieces(kind, count, rng = Math.random) {
    const n = PIECES[kind].length; const all = PIECES[kind].map((p, i) => ({ i, mark: p.some(r => r.includes('H')) }));
    const mix = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const marks = Math.min(MARKS[kind], count);
    const good = mix(all.filter(p => p.mark)); const rest = mix(all.filter(p => !p.mark));
    // Each one straight or mirrored; when a run is longer than there are pieces, the other way round comes too.
    const flip = (list) => { const first = list.map(p => ({ ...p, i: rng() < 0.5 ? p.i : p.i + n })); return [...first, ...mix(first.map(p => ({ ...p, i: (p.i + n) % (2 * n) })))]; };
    const both = flip(good); const from = both.slice(0, marks); const plain = flip(rest);
    const more = (kind === 'relic' ? plain : [...plain, ...both.slice(marks)]).slice(0, Math.max(0, count - from.length));
    return mix([...from, ...more]).map(p => p.i);
}

/** Lays the pieces side by side. @returns {{ grid: Uint8Array[], cols: number, marks: object[], foes: object[], things: object[], hooks: object[], gas: object[], flags: object[] }} grid[x][y] */
export function buildLevel(kind, order) {
    const pieces = order.map(i => pieceOf(kind, i));
    const cols = START + END + pieces.reduce((s, p) => s + p[0].length, 0);
    const grid = Array.from({ length: cols }, () => new Uint8Array(ROWS));
    const out = { grid, cols, marks: [], foes: [], things: [], hooks: [], gas: [], flags: [] };
    const flat = (a, b) => { for (let x = a; x < b; x++) { grid[x][ROWS - 1] = SOLID; grid[x][ROWS - 2] = SOLID; } };
    flat(0, START); flat(cols - END, cols);
    let at = START;
    pieces.forEach((rows, n) => {
        const top = ROWS - rows.length;
        rows.forEach((row, r) => [...row].forEach((ch, c) => {
            const x = at + c; const y = top + r;
            if (ch === '#') grid[x][y] = SOLID;
            else if (ch === '=') grid[x][y] = LEDGE;
            else if (ch === '^') grid[x][y] = SPIKE;
            else if (ch === 'X') grid[x][y] = BLOCK;
            else if (ch === 'o') out.things.push({ x: x + 0.5, y: y + 0.5, got: false });
            else if (ch === 'g') out.gas.push({ x: x + 0.5, y: y + 0.5, got: false });
            else if (ch === '+') out.hooks.push({ x: x + 0.5, y: y + 0.5 });
            else if (ch === 'H') out.marks.push({ x: x + 0.5, y: y + 1, state: 'wait', rite: 0, limit: 0 });
            else if (ch === 'e') out.foes.push({ type: 'walk', x: x + 0.1, y: y + 0.2, w: 0.8, h: 0.8, vx: n % 2 ? 1.7 : -1.7, alive: true });
            else if (ch === 'f') out.foes.push({ type: 'fly', x: x + 0.1, y: y + 0.1, home: y + 0.1, w: 0.8, h: 0.8, vx: 0, alive: true, turn: n });
            else if (ch === 'T') out.foes.push({ type: 'titan', x: x + 0.5, y: y - 1, w: 0, h: 0, vx: 0, alive: true, turn: n * 0.9 });
        }));
        // Half way along there is a flag to start again from.
        if (n) out.flags.push({ x: at + 1, y: ROWS - 2, up: false });
        at += rows[0].length;
    });
    return out;
}

/**
 * @param {{ world?: string, difficulty?: string, rng?: () => number, me?: object, assist?: boolean, pieces?: number[] }} o me: runnerOf(): speed makes the run quicker,
 *        power gives more gas or mana, and skill gives the marks more time
 */
export function newQuest({ world = '', difficulty = 'normal', rng = Math.random, me = null, assist = false, pieces = null }) {
    const skin = questOf(world); const lv = levelOf(difficulty); const kind = skin.kind;
    const order = pieces || choosePieces(kind, Math.round(lv.pieces * (SHARE[kind] || 1)), rng);
    const level = buildLevel(kind, order);
    const part = (n) => clamp(Number(me?.[n]) || 0, 0, 1);
    const calm = (assist ? 1.25 : 1) * (1 + 0.15 * part('skill'));
    for (const m of level.marks) m.limit = kind === 'relic' ? 0 : (m.x / lv.pace + lv.slack) * calm;
    const last = level.cols;
    return {
        kind, skin, difficulty, order, ...level, wave: null, waveSpeed: lv.wave / (assist ? 1.15 : 1),
        relic: kind === 'relic' ? { x: last - 5, y: ROWS - 2, taken: false } : null,
        goal: { x: kind === 'relic' ? 2 : last - 5, y: ROWS - 2, open: kind !== 'relic' },
        p: { x: 3, y: ROWS - 2 - PH, vx: 0, vy: 0, ground: true, face: 1, coyote: 0, wish: 0, cut: false, dash: 0, dashes: 1, rest: 0, swing: 0, hook: null, rope: 0, flying: false },
        run: RUN * (1 + 0.07 * part('speed')), tankMax: 1 + 0.25 * part('power'), tank: 1 + 0.25 * part('power'),
        hearts: HEARTS, inv: 0, clock: 0, back: { x: 3, y: ROWS - 2 - PH }, line: [], trail: [], shots: [],
        saved: 0, lost: 0, got: 0, felled: 0, score: 0, bonus: 0, was: { jump: false, act: false }, over: false, won: false, events: [],
    };
}

const cell = (q, x, y) => (x < 0 || x >= q.cols ? SOLID : y < 0 || y >= ROWS ? EMPTY : q.grid[x][y]);
const hard = (k) => k === SOLID || k === BLOCK;
const say = (q, type, more = {}) => q.events.push({ type, ...more });
const near = (q, x, y, rx, ry) => Math.abs(q.p.x + PW / 2 - x) < rx && Math.abs(q.p.y + PH / 2 - y) < ry;

function hurt(q, why, fell = false) {
    if (q.over || (q.inv > 0 && !fell)) return;
    const p = q.p;
    q.hearts--; q.inv = 1.4; p.hook = null; p.dash = 0;
    say(q, 'hurt', { why });
    // The last of the line is scattered: they wait where they were for you to come back.
    const gone = q.kind === 'rescue' && q.line.pop();
    if (gone) { const at = spotOf(q, q.line.length + 1); gone.state = 'wait'; gone.fled = true; gone.free = q.clock + 1.2; gone.x = fell ? q.back.x + 0.6 : at.x; gone.y = fell ? q.back.y + PH : at.y; gone.limit = q.clock + 20; say(q, 'scatter'); }
    if (q.hearts <= 0) { end(q, false); return; }
    if (fell) Object.assign(p, { x: q.back.x, y: q.back.y - 0.1, vx: 0, vy: 0 });
    else { p.vy = -9; p.vx = -p.face * 6; }
}
function end(q, won) {
    if (q.over) return;
    q.over = true; q.won = won;
    if (won) {
        q.bonus = q.hearts * 200;
        // An early arrival counts, but never as much as one more person brought home.
        const par = q.cols * (q.kind === 'relic' ? 2 : 1) / 4.6;
        q.bonus += Math.round(clamp(par - q.clock, 0, 40) * 12);
        if (q.kind === 'relic') q.bonus += 1500;
        if (q.kind === 'rescue') { q.saved = q.line.length; q.score += q.saved * 400; }
        q.score += q.bonus;
    }
    say(q, won ? 'won' : 'failed');
}
/** Where the n-th person of the line walks: a few steps behind on the way you came. */
export function spotOf(q, n) {
    const t = q.trail[Math.max(0, q.trail.length - 1 - (n + 1) * 7)];
    return t || { x: q.p.x + PW / 2, y: q.p.y + PH };
}

function slay(q, f) { f.alive = false; f.at = q.clock; q.felled++; q.score += f.type === 'titan' ? 300 : 100; say(q, 'slay', { x: f.x, y: f.y, big: f.type === 'titan' }); }
/** Breaks a barricade or crystal and what hangs together with it, straight up and down. */
function smash(q, x, y) {
    for (const d of [1, -1]) for (let j = d === 1 ? y : y - 1; cell(q, x, j) === BLOCK && x >= 0 && x < q.cols; j += d) q.grid[x][j] = EMPTY;
    say(q, 'smash', { x: x + 0.5, y: y + 0.5 });
}

/** A Titan reaches out every few seconds: 'rest', then 'warn' (the hand is seen coming), then 'grab'. */
export const TITAN = Object.freeze({ every: 3.8, warn: 1.1, grab: 0.45, reach: 2.5, tall: 3.4 });
export function titanPhase(f, clock) { const t = (clock + f.turn) % TITAN.every; return t > TITAN.every - TITAN.grab ? 'grab' : t > TITAN.every - TITAN.grab - TITAN.warn ? 'warn' : 'rest'; }
/** Where the hand goes for: in front of the Titan's face. */
export const titanHand = (f) => ({ x: f.x, y: f.y + 3.4 });

/** The hook that a press would take now: ahead and above, not too far. Null when there is none. */
export function hookFor(q) {
    const p = q.p; const px = p.x + PW / 2; const py = p.y + PH / 2; let best = null; let least = Infinity;
    for (const h of q.hooks) {
        const dx = (h.x - px) * p.face; const dy = py - h.y;
        if (dy < 0.6 || Math.hypot(dx, dy) > HOOK_REACH || dx < -1) continue;
        const off = Math.abs(dx - 5); if (off < least) { least = off; best = h; }
    }
    return best;
}

function act(q) {
    const p = q.p;
    if (q.kind === 'rescue') { if (p.rest > 0) return; p.swing = 0.17; p.rest = 0.34; say(q, 'strike'); }
    else if (q.kind === 'souls') { if (p.rest > 0 || (!p.ground && p.dashes < 1)) return; if (!p.ground) p.dashes--; p.dash = 0.17; p.rest = 0.42; p.vy = 0; say(q, 'dash', { x: p.x, y: p.y }); }
    else if (q.kind === 'relic') { if (p.rest > 0) return; p.rest = 0.34; q.shots.push({ x: p.x + PW / 2 + p.face * 0.5, y: p.y + PH * 0.45, vx: p.face * 17, left: 0.55 }); say(q, 'spell'); }
    else { const h = q.tank > 0.04 ? hookFor(q) : null; if (!h) { say(q, q.tank > 0.04 ? 'nohook' : 'nogas'); return; } p.hook = h; p.rope = Math.hypot(h.x - p.x - PW / 2, h.y - p.y - PH / 2); say(q, 'hook'); }
}

/**
 * One small step.
 * @param {{ x: number, jump: boolean, act: boolean }} input x: -1 left, 1 right
 */
function tick(q, input, dt) {
    const p = q.p;
    q.clock += dt; q.inv = Math.max(0, q.inv - dt);
    const pressed = input.jump && !q.was.jump; const acted = input.act && !q.was.act;
    q.was = { jump: Boolean(input.jump), act: Boolean(input.act) };
    p.wish = pressed ? 0.12 : Math.max(0, p.wish - dt);
    p.rest = Math.max(0, p.rest - dt); p.swing = Math.max(0, p.swing - dt);
    if (acted) act(q);
    const dir = Math.sign(input.x || 0);
    if (dir && !p.dash) p.face = dir;

    /* ---- speed ---- */
    p.coyote = p.ground ? 0.09 : Math.max(0, p.coyote - dt);
    if (p.ground) { p.dashes = 1; if (q.kind === 'relic') q.tank = Math.min(q.tankMax, q.tank + dt * 1.6); if (q.kind === 'relay') q.tank = Math.min(q.tankMax, q.tank + dt * 0.45); }
    if (p.dash > 0) { p.dash = Math.max(0, p.dash - dt); p.vx = p.face * 26; p.vy = 0; if (!p.dash) p.vx = p.face * q.run; }
    else {
        const fast = Math.abs(p.vx) > q.run + 0.01;
        if (dir && (!fast || Math.sign(p.vx) !== dir)) p.vx = fast ? p.vx + dir * ACCEL * 0.5 * dt : clamp(p.vx + dir * ACCEL * dt, -q.run, q.run);
        else if (p.ground) p.vx *= Math.pow(0.0008, dt);
        else if (fast) p.vx *= Math.pow(0.75, dt);
        else p.vx *= Math.pow(0.02, dt);
        if (p.wish > 0 && p.coyote > 0) { p.vy = -JUMP; p.wish = 0; p.coyote = 0; p.ground = false; p.cut = false; p.lifted = true; say(q, 'jump'); }
        if (!input.jump && p.vy < 0 && !p.cut && p.lifted) { p.vy *= 0.45; p.cut = true; }
        // The broom: held in the air it carries on, for as long as the mana lasts.
        p.flying = q.kind === 'relic' && input.jump && !p.ground && p.vy > -3 && q.tank > 0;
        if (p.flying) { q.tank = Math.max(0, q.tank - dt / MANA); p.vy += (-2.6 - p.vy) * Math.min(1, dt * 9); }
        else p.vy = Math.min(26, p.vy + G * dt);
    }
    if (p.hook) {
        const h = p.hook;
        q.tank = Math.max(0, q.tank - dt * 0.3);
        if (!input.act || q.tank <= 0) { p.hook = null; p.lifted = false; if (p.vy < 2) p.vy -= 5; p.vx += p.face * 1.5; }
        else {
            p.rope = Math.max(2.2, p.rope - dt * 4.5); p.vx += dir * 16 * dt;
            // The rope only pulls: past its length the way outward is lost.
            const nx = p.x + PW / 2 + p.vx * dt - h.x; const ny = p.y + PH / 2 + p.vy * dt - h.y; const d = Math.hypot(nx, ny);
            if (d > p.rope) { const ux = nx / d; const uy = ny / d; const out = p.vx * ux + p.vy * uy; if (out > 0) { p.vx -= out * ux; p.vy -= out * uy; } const pull = Math.min(12, (d - p.rope) / dt * 0.35); p.vx -= ux * pull; p.vy -= uy * pull; }
        }
        const v = Math.hypot(p.vx, p.vy); if (v > 18) { p.vx *= 18 / v; p.vy *= 18 / v; }
    }

    /* ---- moving, first sideways, then up or down ---- */
    p.x += p.vx * dt;
    const top = Math.floor(p.y + 0.02); const bot = Math.floor(p.y + PH - 0.02);
    const wall = (cx) => {
        for (let cy = top; cy <= bot; cy++) {
            if (!hard(cell(q, cx, cy))) continue;
            // Feet that only just miss an edge are lifted onto it, so a near miss is no fall.
            const lift = p.y + PH - cy;
            if (cy === bot && lift > 0 && lift <= 0.6 && !hard(cell(q, cx, cy - 1)) && !hard(cell(q, cx, cy - 2))) { p.y = cy - PH - 0.001; if (p.vy > 0) p.vy = 0; return false; }
            return true;
        }
        return false;
    };
    if (p.vx > 0) { const cx = Math.floor(p.x + PW); if (wall(cx)) { p.x = cx - PW - 0.001; p.vx = 0; p.dash = 0; } } else if (p.vx < 0) { const cx = Math.floor(p.x); if (wall(cx)) { p.x = cx + 1.001; p.vx = 0; p.dash = 0; } }
    const feet = p.y + PH;
    p.y += p.vy * dt; p.ground = false;
    const l = Math.floor(p.x + 0.02); const r = Math.floor(p.x + PW - 0.02);
    if (p.vy >= 0) {
        const cy = Math.floor(p.y + PH);
        for (let cx = l; cx <= r; cx++) { const k = cell(q, cx, cy); if (hard(k) || (k === LEDGE && feet <= cy + 0.05)) { p.y = cy - PH; p.vy = 0; p.ground = true; p.cut = false; p.lifted = false; break; } }
    } else { const cy = Math.floor(p.y); for (let cx = l; cx <= r; cx++) if (hard(cell(q, cx, cy))) { p.y = cy + 1; p.vy = 0; break; } }
    if (p.y > ROWS + 1) { hurt(q, 'the fall', true); return; }
    for (let cx = l; cx <= r; cx++) for (let cy = Math.floor(p.y); cy <= Math.floor(p.y + PH); cy++) if (cell(q, cx, cy) === SPIKE && p.y + PH > cy + 0.45 && !p.dash) { hurt(q, q.skin.spike); if (q.over) return; }

    /* ---- striking ---- */
    if (p.swing > 0) {
        const x = p.face > 0 ? p.x + PW : p.x - BLADE;
        for (const f of q.foes) if (f.alive && f.type !== 'titan' && f.x < x + BLADE && f.x + f.w > x && f.y < p.y + PH + 0.3 && f.y + f.h > p.y - 0.6) slay(q, f);
        for (let cx = Math.floor(x); cx <= Math.floor(x + BLADE); cx++) for (let cy = Math.floor(p.y); cy <= bot; cy++) if (cell(q, cx, cy) === BLOCK && cx > 0 && cx < q.cols) smash(q, cx, cy);
    }
    for (const s of q.shots) {
        s.x += s.vx * dt; s.left -= dt;
        const cx = Math.floor(s.x); const cy = Math.floor(s.y); const k = cell(q, cx, cy);
        if (k === BLOCK) { smash(q, cx, cy); s.left = 0; } else if (k === SOLID) s.left = 0;
        for (const f of q.foes) if (s.left > 0 && f.alive && s.x > f.x - 0.2 && s.x < f.x + f.w + 0.2 && s.y > f.y - 0.35 && s.y < f.y + f.h + 0.35) { slay(q, f); s.left = 0; }
    }
    q.shots = q.shots.filter(s => s.left > 0);

    /* ---- foes ---- */
    for (const f of q.foes) {
        if (!f.alive) continue;
        if (f.type === 'titan') {
            const phase = titanPhase(f, q.clock); const hand = titanHand(f);
            // The nape is behind the head: pass it on the wire and it is cut.
            if (p.hook && near(q, f.x, f.y, 1.7, 1.5)) { slay(q, f); continue; }
            if (phase === 'grab' && near(q, hand.x, hand.y, TITAN.reach / 2 + 0.3, 1)) { hurt(q, 'a Titan\'s hand'); if (q.over) return; }
            continue;
        }
        if (f.type === 'fly') f.y = f.home + Math.sin(q.clock * 2.1 + f.turn) * 0.9;
        else {
            const ahead = Math.floor(f.vx > 0 ? f.x + f.w : f.x); const row = Math.floor(f.y + f.h + 0.1); const under = cell(q, ahead, row); const front = cell(q, ahead, Math.floor(f.y + 0.4));
            if (hard(front) || front === SPIKE || (!hard(under) && under !== LEDGE)) f.vx = -f.vx;
            f.x += f.vx * dt;
        }
        if (p.x < f.x + f.w && p.x + PW > f.x && p.y < f.y + f.h && p.y + PH > f.y) {
            if (p.dash > 0) { slay(q, f); p.dashes = 1; continue; }
            if (p.vy > 0 && feet <= f.y + 0.45) { slay(q, f); p.vy = input.jump ? -JUMP * 0.85 : -12; p.dashes = 1; continue; }
            hurt(q, `a ${q.skin.foe[0]}`); if (q.over) return;
        }
    }

    /* ---- things, flags and marks ---- */
    for (const t of q.things) if (!t.got && near(q, t.x, t.y, 0.75, 0.85)) { t.got = true; q.got++; q.score += 50; say(q, 'thing', { x: t.x, y: t.y }); }
    for (const t of q.gas) if (!t.got && near(q, t.x, t.y, 0.9, 1)) { t.got = true; q.tank = q.tankMax; say(q, 'gas', { x: t.x, y: t.y }); }
    if (p.ground) for (const f of q.flags) if (!f.up && Math.abs(p.x - f.x) < 1.2) { f.up = true; q.back = { x: f.x, y: f.y - PH }; say(q, 'flag', { x: f.x, y: f.y }); }
    if (p.ground || p.hook) { const t = q.trail.at(-1); const x = p.x + PW / 2; const y = p.y + PH; if (!t || Math.hypot(t.x - x, t.y - y) > 0.16) { q.trail.push({ x, y }); if (q.trail.length > 90) q.trail.shift(); } }
    for (const m of q.marks) {
        if (m.state !== 'wait') continue;
        const beside = near(q, m.x, m.y - 0.5, 1.05, 1.1) && !(m.free > q.clock);
        if (beside && q.kind === 'souls') {
            m.rite += dt;
            if (m.rite >= RITE) { m.state = 'done'; m.at = q.clock; q.saved++; q.score += 500; say(q, 'mark', { x: m.x, y: m.y }); }
            continue;
        }
        m.rite = Math.max(0, m.rite - dt * 2);
        if (beside) {
            m.state = 'done'; m.at = q.clock;
            if (q.kind === 'rescue') { m.who ??= q.line.length; q.line.push(m); if (!m.fled) q.score += 200; }
            else { q.saved++; q.score += q.kind === 'relic' ? 500 : 600; if (q.kind === 'relay') q.tank = q.tankMax; }
            say(q, 'mark', { x: m.x, y: m.y, again: Boolean(m.fled) });
            if (q.kind === 'relic' && q.marks.every(o => o.state === 'done')) say(q, 'open');
        } else if (m.limit && q.clock > m.limit) {
            m.state = 'lost'; m.at = q.clock; q.lost++; say(q, 'lost', { x: m.x, y: m.y });
            if (q.kind === 'souls') q.foes.push({ type: 'walk', x: m.x - 0.4, y: m.y - 0.8, w: 0.8, h: 0.8, vx: 2.3, alive: true, born: true });
        }
    }

    /* ---- the relic, the falling dungeon and the way out ---- */
    if (q.relic && !q.relic.taken && q.marks.every(m => m.state === 'done') && near(q, q.relic.x, q.relic.y - 0.8, 1, 1.4)) { q.relic.taken = true; q.goal.open = true; q.wave = q.cols + 5; q.back = { x: q.relic.x - 1, y: ROWS - 2 - PH }; for (const f of q.flags) f.up = false; say(q, 'relic'); }
    if (q.wave !== null) {
        q.wave -= q.waveSpeed * dt;
        if (p.x + PW > q.wave) { const x = Math.max(1, q.wave - 5); hurt(q, 'the falling stones'); if (q.over) return; q.wave += 6; p.vx = -q.run; q.back.x = Math.min(q.back.x, x); }
    }
    if (q.goal.open && near(q, q.goal.x, q.goal.y - 0.8, 0.9, 2)) end(q, true);
}

/** Time passes: input as in tick(), dt in seconds. Returns what happened, for the sounds and the words. */
export function step(q, input, dt) {
    let left = Math.min(0.1, Math.max(0, dt));
    while (left > 1e-6 && !q.over) { const s = Math.min(left, 1 / 120); tick(q, input, s); left -= s; }
    return q.events.splice(0);
}

/** Where to go next: the nearest mark still waiting, then the relic, then the way out. */
export function nextGoal(q) {
    const waiting = q.marks.filter(m => m.state === 'wait');
    if (waiting.length) { const m = waiting.reduce((a, b) => (Math.abs(b.x - q.p.x) < Math.abs(a.x - q.p.x) ? b : a)); return { x: m.x, y: m.y, what: q.skin.mark[0], left: m.limit ? Math.max(0, m.limit - q.clock) : 0 }; }
    if (q.relic && !q.relic.taken) return { x: q.relic.x, y: q.relic.y, what: 'the treasure room', left: 0 };
    return { x: q.goal.x, y: q.goal.y, what: q.skin.goal, left: 0 };
}

const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.3 };
export function questRewards(q) {
    const all = q.marks.length || 1; const share = q.saved / all;
    const grade = !q.won ? (share >= 0.5 ? 'fair' : 'poor') : share >= 1 && q.hearts >= 2 ? 'perfect' : share >= 0.75 ? 'good' : 'fair';
    const profXp = Math.round(24 * WORTH[grade] * ({ easy: 0.85, hard: 1.2 }[q.difficulty] || 1));
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * WORTH[grade]) };
}
const count = (n, [one, more]) => `${n} ${n === 1 ? one : more}`;
/** What came of it, in one sentence for the result card and the story. */
export function questTold(q) {
    const all = q.marks.length; const w = q.skin;
    if (q.kind === 'rescue') return q.won ? `${q.saved} of ${count(all, w.mark)} brought safely to ${w.goal}${q.lost ? `; ${count(q.lost, ['house', 'houses'])} came too late` : ''}.` : `The run ended before ${w.goal}, with ${count(q.line.length, w.mark)} found.`;
    if (q.kind === 'souls') return `${q.saved} of ${count(all, w.mark)} sent on${q.lost ? `; ${count(q.lost, ['chain', 'chains'])} ran out and became Hollows` : ''}.`;
    if (q.kind === 'relic') return q.won ? 'The relic was carried out of the falling dungeon.' : q.relic.taken ? 'The dungeon fell in, and the relic with it.' : `${q.saved} of ${count(all, w.mark)} found; the treasure room stayed shut.`;
    return `${q.saved} of ${count(all, w.mark)} had their orders in time${q.won ? '' : `, and ${w.goal} was never reached`}.`;
}
