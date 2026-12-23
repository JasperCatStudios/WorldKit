import { flip, hideMiss, GRADE_XP } from './activity-memory-core.js';

/**
 * Study against your partner (fork): the same board as Study (activity-memory-core.js), played in turns. The player and the partner
 * take turns flipping two tiles; a match scores a pair and goes again, a miss passes the turn. There is no concentration to run out:
 * the game ends when the board is cleared, and whoever found more pairs wins. A cursed tile still shuffles the board on a miss,
 * which wipes what both of them remember.
 *
 * The partner plays from memory: every tile turned up (by either of them) may be remembered, a sharper partner (a higher skill tier)
 * remembers more and forgets less, and on their turn they flip a pair they remember, or a tile they have not seen.
 *
 * Chance is injected as `rng`. Pure: no DOM, no SillyTavern imports.
 */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Puts a board into versus play. `tier` is the partner's skill (0 to 4). Returns the same state. */
export function startVersus(state, { tier = 0, first = 'player' } = {}) {
    state.versus = { turn: first === 'partner' ? 'partner' : 'player', scores: { player: 0, partner: 0 }, memory: {}, tier: clamp(Math.round(Number(tier) || 0), 0, 4), turns: 0 };
    // Concentration is not used in versus play: only the board decides when it ends.
    state.concentration = state.startConcentration = 99;
    return state;
}

/** How likely the partner is to remember a tile they saw, and to forget one between turns. */
export const recallOf = (tier) => 0.55 + 0.1 * clamp(tier, 0, 4);
export const forgetOf = (tier) => Math.max(0.04, 0.22 - 0.045 * clamp(tier, 0, 4));

/** What the partner takes in from a flip: they may remember each tile turned up; a shuffle wipes their memory; a match is gone. */
function notice(state, events, rng) {
    const v = state.versus;
    for (const e of events) {
        if (e.type === 'flip' && rng() < recallOf(v.tier)) v.memory[e.index] = e.symbol;
        if (e.type === 'match') for (const i of e.indexes) delete v.memory[i];
        if (e.type === 'shuffle') v.memory = {};
    }
}

/**
 * Flips one tile for whoever's turn it is (`who` must match the turn). Scores a match, passes the turn on a miss. Returns the flip's
 * result with { turnOver: boolean }.
 */
export function versusFlip(state, index, who, rng = Math.random) {
    const v = state.versus;
    if (!v || state.over || who !== v.turn) return { ok: false, events: [], turnOver: false };
    const out = flip(state, index, rng);
    if (!out.ok) return { ...out, turnOver: false };
    notice(state, out.events, rng);
    let turnOver = false;
    if (out.events.some(e => e.type === 'match')) v.scores[who] += 1;
    if (out.events.some(e => e.type === 'miss')) { turnOver = true; v.turn = who === 'player' ? 'partner' : 'player'; v.turns += 1; forget(state, rng); }
    // Concentration never ends a versus game.
    if (out.events.some(e => e.type === 'exhausted') && !state.cleared) state.over = false;
    state.concentration = 99;
    return { ...out, turnOver };
}

function forget(state, rng) {
    const v = state.versus;
    for (const k of Object.keys(v.memory)) if (rng() < forgetOf(v.tier)) delete v.memory[k];
}

/** The partner's choice of tile: a pair they remember, the match of the tile they just turned, or one they have not seen. */
export function partnerPick(state, rng = Math.random) {
    const v = state.versus;
    if (state.pending.length) hideMiss(state);
    const down = state.tiles.map((t, i) => (t.state === 'down' ? i : -1)).filter(i => i >= 0);
    if (!down.length) return -1;
    const up = state.tiles.findIndex(t => t.state === 'up');
    const mem = Object.entries(v.memory).map(([i, s]) => [Number(i), s]).filter(([i]) => state.tiles[i]?.state === 'down');
    const unseen = down.filter(i => !(i in v.memory));
    const any = (list) => list[Math.floor(rng() * list.length)];
    if (up >= 0) {
        const sym = state.tiles[up].symbol;
        const match = mem.find(([i, s]) => s === sym && i !== up);
        if (match) return match[0];
        return unseen.length ? any(unseen) : any(down.filter(i => i !== up));
    }
    const bySym = new Map();
    for (const [i, s] of mem) { if (!bySym.has(s)) bySym.set(s, []); bySym.get(s).push(i); }
    const pair = [...bySym.values()].find(list => list.length >= 2);
    if (pair) return pair[0];
    return unseen.length ? any(unseen) : any(down);
}

/** The result of a versus game: who won, and the grade (a clear win is perfect, a win good, a draw fair, a loss poor). */
export function versusOutcome(state) {
    const { player, partner } = state.versus.scores;
    const winner = player > partner ? 'player' : partner > player ? 'partner' : 'draw';
    const grade = winner === 'player' ? (player - partner >= 2 ? 'perfect' : 'good') : winner === 'draw' ? 'fair' : 'poor';
    return { winner, grade, player, partner };
}

/** What a versus game is worth: like Study, from the player's own pairs, with a little extra for winning. */
export function versusRewards(state) {
    const out = versusOutcome(state);
    const mult = GRADE_XP[out.grade];
    const profXp = Math.round(state.pairs * 2 * mult);
    return { grade: out.grade, knowledge: out.player * 5 + (out.winner === 'player' ? 10 : 0), profXp, partnerProfXp: Math.floor(profXp / 2), levelXp: Math.round((5 + state.pairs) * mult) };
}

/** The game in plain words, for the partner's talk. */
export function describeVersus(state) {
    const { player, partner } = state.versus.scores;
    return `${player} pairs to the player, ${partner} to the partner, ${state.pairs - state.found} pairs left, ${state.versus.turn === 'player' ? "the player's" : "the partner's"} turn`;
}
