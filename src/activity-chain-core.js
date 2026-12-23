/**
 * Spell Chain (fork): the rules, with no screen. A chain of signs lights up one after another; repeat it, and it comes back one sign
 * longer. Three mistakes end it, and so does the twelfth chain. Pure: no DOM, no SillyTavern imports.
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LEVELS = { easy: { signs: 4, show: 620, time: 4200 }, normal: { signs: 5, show: 500, time: 3400 }, hard: { signs: 6, show: 390, time: 2700 } };
export const ROUNDS = 12; export const LIVES = 3; const FIRST = 3;
/** What a very good chain scores: the top of the leaderboard. */
export const topChain = (difficulty) => ({ easy: 9000, hard: 12000 }[difficulty] || 10500);

const sign = (mark, label, color) => Object.freeze({ mark, label, color });
/** Every world has its own signs; the shape is written on them and the colour is only a help. */
export const CHAINS = Object.freeze({
    fe: { title: 'Tome Recitation', one: 'rune', many: 'runes', cast: 'The spell is cast', profs: ['reason', 'faith'], signs: [sign('ᚠ', 'Fire', '#ff8a5c'), sign('ᚦ', 'Thunder', '#ffd84d'), sign('ᚹ', 'Wind', '#7fe08f'), sign('ᛁ', 'Blizzard', '#7fd0ff'), sign('ᚾ', 'Nosferatu', '#c79bff'), sign('ᛋ', 'Heal', '#ffc4de')] },
    bleach: { title: 'Kidō Incantation', one: 'seal', many: 'seals', cast: 'The kidō is spoken', profs: ['kido', 'bakudo', 'healing_kido'], signs: [sign('破', 'Break', '#ff7b6b'), sign('縛', 'Bind', '#ffd84d'), sign('雷', 'Thunder', '#c79bff'), sign('炎', 'Flame', '#ff9f4d'), sign('氷', 'Ice', '#7fd0ff'), sign('封', 'Seal', '#7fe08f')] },
    bc: { title: 'Grimoire Chain', one: 'page', many: 'pages', cast: 'The grimoire answers', profs: ['mana_control', 'mana_sensory'], signs: [sign('♨', 'Flame', '#ff8a5c'), sign('≈', 'Water', '#6fb7ff'), sign('❀', 'Plant', '#7fe08f'), sign('✧', 'Light', '#ffe680'), sign('☾', 'Dark', '#c79bff'), sign('◆', 'Steel', '#cfd8e0')] },
    aot: { title: 'Signal Flares', one: 'flare', many: 'flares', cast: 'The formation has read you', profs: ['tactics'], signs: [sign('●', 'Red: Titan', '#ff6b5c'), sign('■', 'Black: abnormal', '#9aa0a8'), sign('▲', 'Green: this way', '#7fe08f'), sign('◆', 'Yellow: done', '#ffd84d'), sign('✚', 'Blue: retreat', '#6fb7ff'), sign('★', 'Purple: help', '#c79bff')] },
});
const PLAIN = { title: 'Signs in a Row', one: 'sign', many: 'signs', cast: 'The chain holds', profs: [], signs: [sign('●', 'Sun', '#ffd84d'), sign('☾', 'Moon', '#c79bff'), sign('★', 'Star', '#7fd0ff'), sign('▲', 'Hill', '#7fe08f'), sign('≈', 'River', '#6fb7ff'), sign('◆', 'Stone', '#ff9f4d')] };
export const chainOf = (world) => CHAINS[world] || PLAIN;

/** me: runnerOf(); a trained mind has a little longer for each sign. */
export function newChain({ world = '', difficulty = 'normal', rng = Math.random, me = null, assist = false }) {
    const lv = LEVELS[difficulty] || LEVELS.normal; const skin = chainOf(world);
    const c = { skin, signs: skin.signs.slice(0, lv.signs), difficulty, rng, show: lv.show * (assist ? 1.25 : 1), time: lv.time * (assist ? 1.4 : 1) * (1 + 0.15 * clamp(Number(me?.skill) || 0, 0, 1)),
        order: [], round: 0, cleared: 0, lives: LIVES, points: 0, streak: 0, best: 0, phase: 'show', at: 0, clock: 0, lit: -1, over: false, won: false, get bestCombo() { return this.best; } };
    for (let i = 1; i < FIRST; i++) grow(c);
    next(c);
    return c;
}
function grow(c) {
    const n = c.signs.length; let v = Math.floor(c.rng() * n);
    // The same sign at most twice in a row.
    if (c.order.length > 1 && c.order.at(-1) === v && c.order.at(-2) === v) v = (v + 1) % n;
    c.order.push(v);
}
function next(c) { grow(c); c.round++; begin(c); }
function begin(c) { c.phase = 'show'; c.at = 0; c.clock = -700; c.lit = -1; }
/** How long one sign shows; long chains come a little quicker. */
export const paceOf = (c) => Math.max(c.show * 0.62, c.show * (1 - 0.035 * (c.round - 1)));
/** How long there is for the next sign, in milliseconds. */
export const limitOf = (c) => Math.max(c.time * 0.55, c.time * (1 - 0.04 * (c.round - 1)));

function wrong(c, type, out) {
    c.lives--; c.streak = 0; out.push({ type, sign: c.order[c.at] });
    if (c.lives <= 0) { c.over = true; out.push({ type: 'over' }); } else { c.phase = 'pause'; c.clock = 0; c.again = true; }
}
/** Time passes, in milliseconds. Returns [{ type: 'show'|'turn'|'slow'|'over', sign }]. */
export function passTime(c, ms) {
    const out = []; if (c.over) return out;
    c.clock += ms;
    if (c.phase === 'show') {
        if (c.clock < 0) return out;
        const pace = paceOf(c); const i = Math.floor(c.clock / pace);
        if (i >= c.order.length) { c.phase = 'say'; c.at = 0; c.clock = 0; c.lit = -1; out.push({ type: 'turn' }); return out; }
        c.lit = c.clock - i * pace < pace * 0.72 ? c.order[i] : -1;
        if (i !== c.at || !c.shown) { c.at = i; c.shown = true; out.push({ type: 'show', sign: c.order[i] }); }
    } else if (c.phase === 'say') { if (c.clock > limitOf(c)) wrong(c, 'slow', out); } else if (c.clock > 1000) { if (c.again) { c.again = false; begin(c); } else next(c); c.shown = false; }
    return out;
}
/** A sign is pressed. Returns [{ type: 'right'|'wrong'|'clear'|'won'|'over', sign }]; nothing while the chain is being shown. */
export function pressSign(c, i) {
    const out = []; if (c.over || c.phase !== 'say' || i < 0 || i >= c.signs.length) return out;
    if (i !== c.order[c.at]) { wrong(c, 'wrong', out); return out; }
    const quick = 1 - c.clock / limitOf(c);
    c.points += 10 * c.round + Math.round(5 * c.round * quick); c.streak++; c.best = Math.max(c.best, c.streak); c.at++; c.clock = 0;
    out.push({ type: 'right', sign: i });
    if (c.at < c.order.length) return out;
    c.cleared = c.round; c.points += 100 * c.round; out.push({ type: 'clear' });
    if (c.round >= ROUNDS) { c.points += c.lives * 500; c.over = true; c.won = true; out.push({ type: 'won' }); } else { c.phase = 'pause'; c.clock = 0; }
    return out;
}
const WORTH = { perfect: 1.5, good: 1, fair: 0.6, poor: 0.3 };
export function chainRewards(c) {
    const grade = c.cleared >= 8 ? 'perfect' : c.cleared >= 5 ? 'good' : c.cleared >= 3 ? 'fair' : 'poor';
    const profXp = Math.round(24 * WORTH[grade] * ({ easy: 0.85, hard: 1.2 }[c.difficulty] || 1));
    return { grade, profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round(10 * WORTH[grade]) };
}
export const chainTold = (c) => `${c.cleared} ${c.cleared === 1 ? 'chain' : 'chains'} repeated, the longest of ${c.cleared ? c.cleared + FIRST - 1 : 0} ${c.skin.many}${c.won ? '; not one was left to learn' : ''}.`;
