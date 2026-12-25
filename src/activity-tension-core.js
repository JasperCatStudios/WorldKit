/**
 * Tension Fishing (fork): the rules, with no screen. Five casts; each is aim, cast, wait for the bite, strike, and a fight in which the
 * tension of the line decides everything. A world only brings names and fish.
 *
 *   gear     a rod (flex, power, reel speed, control) and a line (strength, stealth)
 *   pond     fish shadows swim about; cast near one, and it may notice the lure, nibble, then bite
 *   fight    too tight and the line snaps, too slack and the fish throws the hook. Reeling and the pull of the fish both add tension;
 *            pulling the rod against its run takes some off and tires it faster. A tired fish comes in quickly.
 *
 * Pure: no DOM, no SillyTavern imports; randomness comes in as a function.
 */
import { GENERIC_FISH } from './activity-harvest-data.js';

export const CASTS = 5;
/** How hard the fish pull and how long the strike window is. */
export const LEVELS = Object.freeze({ easy: { pull: 0.8, bite: 1.35 }, normal: { pull: 1, bite: 1 }, hard: { pull: 1.18, bite: 0.8 } });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---- gear ---- */
/**
 * flex     0..1  soaks up sudden spikes (lunges) and makes tension change more slowly
 * power    how much tension reeling adds (a stiff rod pulls harder)
 * reel     metres per second the reel brings the fish in
 * control  0..1  how much pulling against a run takes off
 * unlock   lifetime catch points needed (0 = from the start)
 */
export const RODS = [
    { id: 'light', flex: 0.8, power: 1.6, reel: 2.1, control: 0.85, unlock: 0 },
    { id: 'allround', flex: 0.55, power: 2.2, reel: 2.7, control: 0.8, unlock: 0 },
    { id: 'heavy', flex: 0.3, power: 3.0, reel: 3.5, control: 0.7, unlock: 0 },
    { id: 'master', flex: 0.7, power: 2.6, reel: 3.4, control: 1.0, unlock: 6000 },
];
/**
 * cap      the tension the line takes before it snaps (same units as a fish's pull)
 * stealth  0..1  how well fish ignore it; big fish are warier, so a thin line gets more big bites
 */
export const LINES = [
    { id: 'fine', cap: 6, stealth: 1.0, unlock: 0 },
    { id: 'standard', cap: 8.5, stealth: 0.8, unlock: 0 },
    { id: 'heavy', cap: 12, stealth: 0.55, unlock: 0 },
    { id: 'braid', cap: 13.5, stealth: 0.75, unlock: 3000 },
];

/**
 * Fish classes. A world's fish each name one and bring their own weights.
 * strength  pull during a run, staminaS  how long they fight, speed  metres per second on a run,
 * wary      how much a visible line puts them off, pts  points for an average-weight one, aggro  how often they run and lunge,
 * notice    how many metres away they can spot a lure (big fish see further)
 */
export const CLASSES = {
    small: { strength: 1.6, staminaS: 6, speed: 1.6, wary: 0.3, pts: 120, aggro: 0.3, size: 0.55, notice: 6 },
    medium: { strength: 3.2, staminaS: 11, speed: 2.2, wary: 1.0, pts: 360, aggro: 0.5, size: 0.8, notice: 8 },
    large: { strength: 5.8, staminaS: 18, speed: 2.8, wary: 1.8, pts: 950, aggro: 0.6, size: 1.1, notice: 10 },
    legend: { strength: 8.4, staminaS: 26, speed: 3.4, wary: 2.8, pts: 2600, aggro: 0.8, size: 1.45, notice: 11 },
};

export const MAX_LINE = 70;          // metres of line on the reel: a fish that takes more is gone
export const LAND_AT = 1.3;          // metres: close enough to land
export const SNAP_MS = 350;          // over the limit this long and the line snaps
export const SLACK_MS = 2200;        // this slack this long and the hook comes out
const FIGHT_MAX_MS = 95000;
export const BITE_MS = 950;          // the window to strike when the float goes under
export const ASSIST = { bite: 1.8, slack: 1.3 }; // on a touch screen

export const unlocked = (item, lifetime) => (lifetime || 0) >= (item.unlock || 0);
export const rod = id => RODS.find(r => r.id === id) || RODS[1];
export const line = id => LINES.find(l => l.id === id) || LINES[1];

/* ---- fish ---- */
function pickWeighted(list, rng) {
    const total = list.reduce((n, f) => n + f.rarity, 0);
    let roll = rng() * total;
    for (const f of list) { roll -= f.rarity; if (roll < 0) return f; }
    return list[list.length - 1];
}
/** The class numbers for a world's fish. */
export const classOf = fish => CLASSES[fish?.cls] || CLASSES.small;
export const avgKg = fish => (fish.kg[0] + fish.kg[1]) / 2;
/** A fish's weight: most are near the low end, a few are big. */
export const rollKg = (fish, rng) => Math.round((fish.kg[0] + (fish.kg[1] - fish.kg[0]) * Math.pow(rng(), 1.4)) * 10) / 10;
/** Points for a landed fish: its class value, scaled by weight and by how cleanly it was played (quality 0..1). */
export function points(fish, kg, quality) {
    return Math.round(classOf(fish).pts * (kg / avgKg(fish)) * (0.8 + 0.6 * clamp(quality, 0, 1)));
}
/** Which of a world's fish can live at a distance (deep water is further out). */
export const fishAt = (fishList, dist) => fishList.filter(f => (f.minDist || 0) <= dist);

/* ---- pond ---- */
/**
 * A pond: fish shadows in metres. x is across (-WIDE..WIDE), y is how far out from the jetty (5..45).
 * The lure is null until a cast lands.
 */
export const WIDE = 17;
export function newPond(fishList, rng = Math.random, count = 6) {
    const p = { fishList, shadows: [], lure: null, twitches: [], boostMs: 0, waitMs: 0, events: [] };
    for (let i = 0; i < count; i++) p.shadows.push(spawnShadow(p, rng));
    return p;
}
function spawnShadow(p, rng, avoid) {
    let y = 6 + rng() * 38;
    let options = fishAt(p.fishList, y);
    // only one legend at a time
    if (p.shadows.some(s => s.fish.cls === 'legend')) options = options.filter(f => f.cls !== 'legend');
    if (!options.length) options = p.fishList.filter(f => f.cls !== 'legend');
    const fish = pickWeighted(options, rng);
    y = Math.max(y, fish.minDist || 0);
    let x = (rng() * 2 - 1) * WIDE;
    if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < 8) x = -x;
    return { fish, kg: rollKg(fish, rng), x, y, tx: x, ty: y, state: 'wander', timer: 0, nibbles: 0, heading: rng() * Math.PI * 2 };
}
/** The lure lands. A splash right on top of a fish startles it. */
export function castInto(p, x, y, rng = Math.random) {
    p.lure = { x, y, dip: 0 };
    p.waitMs = 0; p.twitches = []; p.boostMs = 0;
    for (const s of p.shadows) if (Math.hypot(s.x - x, s.y - y) < 2.5) flee(s, x, y, rng);
}
function flee(s, fromX, fromY, rng) {
    const a = Math.atan2(s.y - fromY, s.x - fromX) + (rng() - 0.5) * 0.6;
    s.state = 'flee'; s.timer = 1800; s.tx = clamp(s.x + Math.cos(a) * 14, -WIDE, WIDE); s.ty = clamp(s.y + Math.sin(a) * 14, 5, 45);
}
/**
 * Time passes with the line in the water. Returns events: 'notice', 'nibble', 'bite', 'missed'.
 * @param {object} p pond  @param {number} dtMs  @param {object} ln the line  @param {boolean} assist
 */
export function stepPond(p, dtMs, ln, rng = Math.random, assist = false, level = LEVELS.normal) {
    const dt = dtMs / 1000;
    const ev = [];
    const busy = p.shadows.find(s => s.state === 'nibble' || s.state === 'bite');
    if (p.lure) { p.waitMs += dtMs; p.boostMs = Math.max(0, p.boostMs - dtMs); p.lure.dip = Math.max(0, p.lure.dip - dt * 3); }
    for (const s of p.shadows) {
        const c = classOf(s.fish);
        const move = (tx, ty, sp) => {
            const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy);
            if (d > 0.01) { const k = Math.min(1, sp * dt / d); s.x += dx * k; s.y += dy * k; s.heading = Math.atan2(dy, dx); }
            return d;
        };
        if (s.state === 'wander') {
            if (move(s.tx, s.ty, 0.9) < 0.5 || rng() < dt * 0.15) {
                s.tx = clamp(s.x + (rng() * 2 - 1) * 8, -WIDE, WIDE);
                s.ty = clamp(s.y + (rng() * 2 - 1) * 6, Math.max(5, s.fish.minDist || 0), 45);
            }
            if (p.lure && !busy) {
                const d = Math.hypot(s.x - p.lure.x, s.y - p.lure.y);
                if (d < c.notice) {
                    const like = Math.pow(ln.stealth, c.wary) * (p.boostMs > 0 ? 1.9 : 1) * (1 - d / c.notice) * 0.55;
                    if (rng() < like * dt) { s.state = 'approach'; ev.push('notice'); }
                }
            }
        } else if (s.state === 'approach') {
            if (!p.lure || (busy && busy !== s)) { s.state = 'wander'; continue; }
            if (move(p.lure.x, p.lure.y - 0.4, 1.8) < 0.6) { s.state = 'nibble'; s.nibbles = Math.floor(rng() * 3); s.timer = 600 + rng() * 700; }
        } else if (s.state === 'nibble') {
            s.timer -= dtMs;
            if (s.timer <= 0) {
                if (s.nibbles > 0) { s.nibbles--; s.timer = 600 + rng() * 800; if (p.lure) p.lure.dip = 0.45; ev.push('nibble'); }
                else { s.state = 'bite'; s.timer = BITE_MS * level.bite * (assist ? ASSIST.bite : 1); if (p.lure) p.lure.dip = 1.6; ev.push('bite'); }
            }
        } else if (s.state === 'bite') {
            s.timer -= dtMs;
            if (p.lure) p.lure.dip = Math.max(p.lure.dip, 1);
            if (s.timer <= 0) { flee(s, s.x, s.y + 1, rng); ev.push('missed'); }
        } else if (s.state === 'flee') {
            move(s.tx, s.ty, 4);
            s.timer -= dtMs;
            if (s.timer <= 0) { s.state = 'wander'; s.tx = s.x; s.ty = s.y; }
        }
    }
    return ev;
}
/**
 * A tap while the line is in the water. In the bite window it hooks the fish; during a nibble it spooks it;
 * otherwise it twitches the lure, which draws fish in, but more than three twitches in four seconds scares them.
 * @returns {{ what: 'hooked'|'spooked'|'twitch'|'scared'|'', shadow?: object }}
 */
export function tapPond(p, rng = Math.random) {
    if (!p.lure) return { what: '' };
    const biter = p.shadows.find(s => s.state === 'bite');
    if (biter) return { what: 'hooked', shadow: biter };
    const nib = p.shadows.find(s => s.state === 'nibble');
    if (nib) { flee(nib, p.lure.x, p.lure.y, rng); return { what: 'spooked', shadow: nib }; }
    const now = p.waitMs;
    p.twitches = p.twitches.filter(t => now - t < 4000).concat(now);
    p.lure.dip = 0.3;
    if (p.twitches.length > 3) {
        for (const s of p.shadows) if (Math.hypot(s.x - p.lure.x, s.y - p.lure.y) < 7) flee(s, p.lure.x, p.lure.y, rng);
        p.twitches = [];
        return { what: 'scared' };
    }
    p.boostMs = 2200;
    return { what: 'twitch' };
}
/** After a cast ends: the hooked shadow is gone and a new one swims in somewhere else. */
export function replaceShadow(p, shadow, rng = Math.random) {
    const i = p.shadows.indexOf(shadow);
    if (i >= 0) p.shadows[i] = spawnShadow(p, rng, shadow);
    p.lure = null;
    for (const s of p.shadows) if (s.state !== 'flee') s.state = 'wander';
}
export function reelIn(p) { p.lure = null; for (const s of p.shadows) if (s.state !== 'flee') s.state = 'wander'; }

/* ---- fight ---- */
const MODE_PULL = { rest: 0.12, swim: 0.4, warn: 0.4, run: 1, dive: 0.9, lunge: 2.4 };
const MODE_OUT = { rest: 0, swim: 0.15, warn: 0.1, run: 1, dive: 0.7, lunge: 1.6 };

/**
 * A hooked fish. x is across (-1..1), dist in metres.
 * @param {object} fish  @param {number} kg  @param {object} rd rod  @param {object} ln line
 */
export function newFight({ fish, kg, rod: rd, line: ln, dist = 20, x = 0, assist = false, level = LEVELS.normal, touch = 0, rng = Math.random }) {
    const c = classOf(fish);
    const sf = clamp(kg / avgKg(fish), 0.6, 1.5);
    const f = {
        fish, kg, rod: rd, line: ln, assist, c, sf,
        strength: c.strength * (fish.strength || 1) * (0.75 + 0.25 * sf) * level.pull,
        touch: clamp(touch, 0, 1),
        staminaS: c.staminaS * (0.8 + 0.2 * sf),
        speed: c.speed * (0.85 + 0.15 * sf),
        aggro: fish.aggro ?? c.aggro,
        dist, x: clamp(x, -1, 1), stamina: 1, tension: 0.3,
        mode: 'run', dir: rng() < 0.5 ? -1 : 1, modeMs: 1200,
        redMs: 0, slackMs: 0, timeMs: 0, sweetMs: 0, phase: 'fight', result: null,
        counter: false,
    };
    return f;
}
export const tired = f => f.stamina < 0.2;
function nextMode(f, rng) {
    if (tired(f)) {
        f.mode = rng() < 0.7 ? 'rest' : 'swim'; f.dir = rng() < 0.5 ? -1 : 1; f.modeMs = 800 + rng() * 900; return;
    }
    const a = f.aggro, roll = rng();
    const pRun = 0.28 + 0.3 * a, pDive = 0.12, pWarn = 0.06 + 0.14 * a, pSwim = 0.22;
    if (roll < pRun) { f.mode = 'run'; f.dir = f.x > 0.75 ? -1 : f.x < -0.75 ? 1 : (rng() < 0.5 ? -1 : 1); f.modeMs = 900 + rng() * 1500; }
    else if (roll < pRun + pDive) { f.mode = 'dive'; f.dir = 0; f.modeMs = 800 + rng() * 1100; }
    else if (roll < pRun + pDive + pWarn) { f.mode = 'warn'; f.modeMs = 600; }
    else if (roll < pRun + pDive + pWarn + pSwim) { f.mode = 'swim'; f.dir = rng() < 0.5 ? -1 : 1; f.modeMs = 900 + rng() * 1400; }
    else { f.mode = 'rest'; f.dir = 0; f.modeMs = 700 + rng() * 1100; }
}
/**
 * One step of the fight.
 * @param {object} f   @param {number} dtMs
 * @param {{ reel: boolean, steer: -1|0|1 }} input  steer is the rod pulled left (-1) or right (1)
 * @returns {''|'landed'|'snapped'|'thrown'|'ranout'}
 */
export function stepFight(f, dtMs, input, rng = Math.random) {
    if (f.phase !== 'fight') return '';
    const dt = Math.max(0, dtMs) / 1000;
    const reel = !!input.reel, steer = Math.sign(input.steer || 0);
    f.timeMs += dtMs;
    f.modeMs -= dtMs;
    if (f.modeMs <= 0) {
        if (f.mode === 'warn') { f.mode = 'lunge'; f.dir = rng() < 0.7 ? (rng() < 0.5 ? -1 : 1) : 0; f.modeMs = 600; }
        else nextMode(f, rng);
    }
    if (tired(f) && (f.mode === 'run' || f.mode === 'dive' || f.mode === 'warn' || f.mode === 'lunge')) nextMode(f, rng);

    // how hard the fish pulls, and whether the rod is working against it
    let pull = f.strength * MODE_PULL[f.mode] * (tired(f) ? 0.35 : 1) * (0.8 + 0.2 * f.stamina);
    if (f.mode === 'lunge') pull *= 1 - 0.45 * f.rod.flex;
    let steerMul = 1;
    f.counter = false;
    const side = f.mode === 'dive' || f.mode === 'rest' ? 0 : f.dir;
    if (side !== 0 && steer !== 0) {
        const weight = f.mode === 'swim' ? 0.5 : 1;
        if (steer === -side) { steerMul = 1 - 0.4 * Math.min(1.1, f.rod.control + 0.2 * f.touch) * weight; f.counter = true; }
        else steerMul = 1 + 0.3 * weight;
    } else if (f.mode === 'dive' && steer !== 0) steerMul = 1.1;
    const target = (pull * steerMul * (reel ? 1 : 0.7) + (reel ? f.rod.power : 0)) / f.line.cap;
    const rate = (2.5 + (1 - f.rod.flex) * 8) * (f.mode === 'lunge' ? 2.5 : 1);
    f.tension += (target - f.tension) * Math.min(1, rate * dt);
    f.tension = Math.max(0, f.tension);

    // line in and out
    const out = f.speed * MODE_OUT[f.mode] * (tired(f) ? 0.05 : 1) * (reel ? 0.45 : 1);
    const inn = reel ? f.rod.reel * (tired(f) ? 1.35 : 1) * (1 - 0.45 * Math.min(1, f.tension)) : 0;
    f.dist = Math.max(0, f.dist + (out - inn) * dt);
    if (f.mode === 'run' || f.mode === 'lunge' || f.mode === 'swim') {
        f.x += f.dir * f.speed * (f.mode === 'swim' ? 0.04 : 0.11) * dt * (f.counter ? 0.6 : 1);
        if (f.x > 1) { f.x = 1; f.dir = -1; } else if (f.x < -1) { f.x = -1; f.dir = 1; }
    } else if (f.mode === 'rest') f.x *= 1 - 0.15 * dt;

    // the fish tires: faster against a high tension and when the rod works against it
    if (f.tension > 0.15) f.stamina -= (0.3 + 0.9 * Math.min(1.1, f.tension) + (f.counter ? 0.6 : 0)) / f.staminaS * dt;
    else f.stamina += 0.03 * dt;
    f.stamina = clamp(f.stamina, 0, 1);

    if (f.tension >= 0.3 && f.tension <= 0.85) f.sweetMs += dtMs;
    if (f.tension >= 1) f.redMs += dtMs; else f.redMs = Math.max(0, f.redMs - 2 * dtMs);
    if (f.tension < 0.1) f.slackMs += dtMs; else if (f.tension > 0.16) f.slackMs = 0;

    const slackLimit = SLACK_MS * (1 + 0.3 * f.touch) * (f.assist ? ASSIST.slack : 1) * (tired(f) ? 1.6 : 1);
    let end = '';
    if (f.redMs >= SNAP_MS) end = 'snapped';
    else if (f.slackMs >= slackLimit) end = 'thrown';
    else if (f.dist >= MAX_LINE) end = 'ranout';
    else if (f.dist <= LAND_AT) end = 'landed';
    else if (f.timeMs >= FIGHT_MAX_MS) end = 'thrown';
    if (end) {
        f.phase = 'done';
        const quality = f.timeMs ? f.sweetMs / f.timeMs : 0;
        f.result = { end, caught: end === 'landed', fish: f.fish, kg: f.kg, quality, pts: end === 'landed' ? points(f.fish, f.kg, quality) : 0 };
    }
    return end;
}

/* ---- the worlds: names, and the fish that are only stories ---- */
export const GEAR_NAMES = Object.freeze({
    fe: { rods: ['Willow Rod', 'Ash Rod', 'Smithy Steel Rod', 'Relic-Wood Rod'], lines: ['Fine Silk', 'Twine', 'Heavy Cord', 'Wyvern-Sinew Line'], float: 'cork float' },
    bleach: { rods: ['Bamboo Rod', 'Lacquered Rod', 'Steel-Core Rod', 'Urahara Shop Special'], lines: ['Silk Thread', 'Hemp Line', 'Heavy Cord', 'Kidō-Woven Line'], float: 'paper float' },
    bc: { rods: ['Sapling Rod', 'Hideout Rod', 'Iron Rod', 'Grimoire-Bound Rod'], lines: ['Spider Silk', 'Twine', 'Chain Cord', 'Mana-Braided Line'], float: 'clover float' },
    aot: { rods: ['Hazel Rod', "Trainee's Rod", 'Supply Depot Rod', "Hunter's Rod"], lines: ['Horsehair Line', 'Linen Line', 'Heavy Twine', 'Wire Line'], float: 'float' },
    any: { rods: ['Light Rod', 'All-round Rod', 'Heavy Rod', 'Master Rod'], lines: ['Fine Line', 'Standard Line', 'Heavy Line', 'Braided Line'], float: 'float' },
});
export const gearNames = (world) => GEAR_NAMES[world] || GEAR_NAMES.any;
export const rodName = (world, id) => gearNames(world).rods[RODS.findIndex(g => g.id === id)] || id;
export const lineName = (world, id) => gearNames(world).lines[LINES.findIndex(g => g.id === id)] || id;

const f = (name, cls, lo, hi, rarity, minDist = 0, more = {}) => ({ name, cls, kg: [lo, hi], rarity, minDist, ...more });
/** One fish per world that people only tell stories about: far out, rarely seen, very strong. */
const LEGENDS = {
    fe: f('Herald of the Goddess', 'legend', 16, 30, 3, 28), bleach: f('Ancient Reishi Koi', 'legend', 18, 34, 3, 28), bc: f('Mana-Drinker Sturgeon', 'legend', 20, 38, 3, 28),
    aot: f('Sea-Run Sturgeon', 'legend', 22, 40, 3, 28), any: f('Old Man of the Lake', 'legend', 16, 32, 3, 28),
};
/** The waters of worlds that have no fish of their own in a preset; used while the list is still the plain one. */
const WATERS = {
    bc: [f('Hage Minnow', 'small', 0.1, 0.4, 30), f('Clover Perch', 'small', 0.3, 1.1, 26), f('Mana Trout', 'medium', 1, 3, 18, 10), f('Grimoire Carp', 'medium', 1.4, 3.6, 13, 12), f('Forsaken Pike', 'large', 4, 10, 9, 18, { aggro: 0.8 }), f('Thunder Eel', 'large', 3, 8, 7, 20)],
    aot: [f('Gudgeon', 'small', 0.1, 0.3, 30), f('Roach', 'small', 0.2, 0.9, 26), f('Brown Trout', 'medium', 1, 3, 18, 10), f('River Carp', 'medium', 1.5, 4, 13, 12), f('Northern Pike', 'large', 4, 10, 9, 18, { aggro: 0.8 }), f('Wels Catfish', 'large', 5, 12, 7, 20, { aggro: 0.4, strength: 1.1 })],
};
const KG = [[0.1, 0.4], [0.1, 0.4], [0.3, 1.1], [1, 3], [1.5, 4], [4, 9], [3, 7.5], [6, 13], [9, 18], [16, 32]];
const DEEP = { small: 0, medium: 10, large: 18, legend: 28 };

/** A fish of a preset or of the item database ({ name, weight, difficulty 1-3, size 1-9 }) as a fish of these rules. */
export function toFish(raw) {
    const size = clamp(Math.round(Number(raw?.size) || 1), 1, 9);
    const hard = clamp(Math.round(Number(raw?.difficulty) || 1), 1, 3);
    const cls = size >= 9 ? 'legend' : size >= 5 || hard === 3 ? 'large' : size >= 3 || hard === 2 ? 'medium' : 'small';
    return { name: String(raw?.name || 'Fish'), cls, kg: [...KG[size]], rarity: Math.max(3, Number(raw?.weight) || 3), minDist: DEEP[cls] };
}

/** The fish that swim here: the world's own list, and its legend when the list has none. */
export function watersOf(table, world) {
    const list = Array.isArray(table) ? table.filter(x => x?.name) : [];
    const plain = GENERIC_FISH.every(g => list.some(x => x.name === g.name));
    const own = plain && WATERS[world] ? [...WATERS[world].map(x => ({ ...x, kg: [...x.kg] })), ...list.filter(x => !GENERIC_FISH.some(g => g.name === x.name)).map(toFish)] : list.map(toFish);
    if (own.length && !own.some(x => x.cls === 'legend')) own.push({ ...(LEGENDS[world] || LEGENDS.any) });
    // Near the jetty there is always something small to catch.
    if (own.length && !own.some(x => !x.minDist)) own.reduce((a, b) => (avgKg(a) <= avgKg(b) ? a : b)).minDist = 0;
    return own;
}

/* ---- a day's fishing ---- */

/** The partner's casts by how able they are (0 to 1): the better they are, the further out they cast and the more they land. */
export function partnerCast(fishList, ability, rng = Math.random) {
    const a = clamp(Number(ability) || 0, 0, 1);
    const fish = pickWeighted(fishAt(fishList, 8 + 36 * rng() * (0.45 + 0.55 * a)), rng);
    const hold = { small: 0.92, medium: 0.8, large: 0.55, legend: 0.22 }[fish.cls] || 0.8;
    const kg = rollKg(fish, rng);
    if (rng() > clamp(hold - 0.25 + 0.45 * a, 0.1, 0.97)) return { caught: false, end: 'thrown', fish, kg, quality: 0, pts: 0 };
    const quality = clamp(0.3 + 0.5 * a + 0.2 * rng(), 0, 1);
    return { caught: true, end: 'landed', fish, kg, quality, pts: points(fish, kg, quality) };
}

const sum = (list, key) => (list || []).reduce((n, r) => n + (r?.caught ? r[key] : 0), 0);
export const scoreOf = (results) => sum(results, 'pts');
export const weightOf = (results) => Math.round(sum(results, 'kg') * 10) / 10;
/** What a masterful day scores: the top of the leaderboard. */
export const TOP = 4500;

const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.3 };
/** The grade of a day, and what it gives: the fish themselves, and some experience. */
export function tensionRewards(results) {
    const list = results || [];
    const caught = list.filter(r => r?.caught);
    const pts = scoreOf(list);
    const grade = !caught.length ? 'poor' : pts >= 2200 && caught.length >= 4 ? 'perfect' : pts >= 800 && caught.length >= 3 ? 'good' : 'fair';
    return { grade, levelXp: Math.round(10 * WORTH[grade]), items: caught.map(r => ({ name: String(r.fish.name).slice(0, 60), qty: 1, kind: 'food', note: `${r.kg} kg` })) };
}
/** One cast in a few words. */
export const castText = (r) => (r?.caught ? `${r.fish.name}, ${r.kg} kg` : { snapped: 'the line snapped', thrown: 'threw the hook', ranout: 'ran out of line', empty: 'reeled in empty' }[r?.end] || 'got away');
