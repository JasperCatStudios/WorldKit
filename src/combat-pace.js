import { project } from './combat-roles.js';
import { RELEASE, wantsRelease, startFight, takeTurn, skipTurn, currentActor, living, chooseAction } from './combat-fight.js';

/**
 * How long a fight should last (fork).
 *
 * Stats are on a 0 to 100 scale in every world type. How long a real fight takes is not left to
 * the damage numbers: it is set by how the two fighters compare, and the pools are then sized
 * so the fight comes out about that long. A turn here is one action by either side.
 *
 *   foe much weaker      Easy     about 5
 *   evenly matched       Medium   about 10
 *   foe stronger         Hard     about 20
 *   far stronger         Boss     about 30
 *
 * "Stronger" is the foe's power over yours, where power is the mean of the best attack,
 * best defence, speed and health, raised by level when the type has one. A spar (guard pool,
 * yield at 0) is aimed at half as long.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** Power ratio (foe over player) and the turns a real fight should take at it. */
export const PACE_KNOTS = Object.freeze([[0.7, 5], [1.0, 10], [1.4, 20], [1.9, 30]]);
export const SPAR_SHARE = 0.5;
const CAP = 300;

function safe(fn, fallback) {
    try {
        const v = fn();
        return Number.isFinite(v) ? v : fallback;
    } catch {
        return fallback;
    }
}

/** One fighter's overall power on the 0 to 100 scale, level included when the type has one. */
export function powerOf(type, view) {
    const channels = (type.channels || []).map(c => c.id);
    const best = (role) => Math.max(...(channels.length ? channels : [null]).map(ch => safe(() => view.role(role, ch), 0)));
    const parts = [best('attack'), best('defense'), safe(() => view.role('speed'), 0), view.pools?.health?.max ?? 0];
    const mean = parts.reduce((a, b) => a + b, 0) / parts.length;
    const level = safe(() => Number(view.role('level')), 0);
    return Math.max(1, mean) * (1 + Math.max(0, level) / 40);
}

export function turnsForRatio(ratio) {
    const k = PACE_KNOTS;
    if (!(ratio > k[0][0])) return k[0][1];
    for (let i = 1; i < k.length; i++) {
        if (ratio <= k[i][0]) {
            const [x0, y0] = k[i - 1];
            const [x1, y1] = k[i];
            return y0 + ((ratio - x0) / (x1 - x0)) * (y1 - y0);
        }
    }
    return k[k.length - 1][1];
}

export function labelForTurns(turns) {
    if (turns < 7) return 'Easy';
    if (turns < 15) return 'Medium';
    if (turns < 25) return 'Hard';
    return 'Boss';
}

/**
 * How the foe measures up to the player, and so how long the fight should be.
 *
 * Teams (fork): each side's power is the sum of its fighters', and with more than two fighters the
 * fight is aimed longer in proportion (four fighters, about twice the actions of two), since every
 * fighter's action counts as one. The label still reads the matchup, not the length. With one a
 * side this is the same as it always was.
 * @param {object[]} people As for startFight: [{ id, side, data }, ...].
 * @returns {{ ratio: number, turns: number, label: string }}
 */
export function rate(type, people) {
    const mine = people.filter(p => p.side === 'player');
    const theirs = people.filter(p => p.side === 'foe');
    if (!mine.length || !theirs.length) return { ratio: 1, turns: 10, label: 'Medium' };
    const sum = (list) => list.reduce((s, p) => s + powerOf(type, project(p.data, type)), 0);
    const ratio = sum(theirs) / sum(mine);
    const base = turnsForRatio(ratio);
    const turns = people.length > 2 ? base * (people.length / 2) : base;
    return { ratio, turns, label: labelForTurns(base) };
}

/**
 * Whether somebody here has a body only a weak spot ends (combat-body.js), or turns into something with one. Health says
 * nothing about how long such a fight lasts, so it is fought at the numbers on the sheets.
 */
export function hasBody(type, people) {
    const library = new Map((type.abilities || []).map(a => [a.id, a]));
    return people.some(p => (p.data?.abilities || []).some(id => library.get(id)?.body || library.get(id)?.turns?.health));
}

/** How hard a fight is by how often it is won: the computer plays both sides, without a map. */
export function labelForWins(share) {
    return share >= 0.65 ? 'Easy' : share >= 0.35 ? 'Medium' : share >= 0.1 ? 'Hard' : 'Boss';
}

/** Median actions in `runs` seeded fights, both sides playing the computer's choice. */
export function simulate(type, people, opts, poolScale, runs = 41, tally = null) {
    const lengths = [];
    for (let i = 0; i < runs; i++) {
        const state = startFight(type, people, { ...opts, seed: 9000 + i, poolScale });
        let n = 0;
        let guard = 0;
        while (!state.over && guard++ < CAP * 3 && n < CAP) {
            const actor = currentActor(state);
            if (!actor) break;
            if (wantsRelease(state, actor)) takeTurn(type, state, RELEASE, actor.id);
            const target = living(state, actor.side === 'player' ? 'foe' : 'player')[0];
            const action = target ? chooseAction(type, actor.view, actor.weapon, { me: actor, foe: target, mode: state.mode, diff: actor.side === 'player' ? state.diff : -state.diff, rng: state.rng }) : null;
            if (!target || !action) {
                actor.down = true;
                skipTurn(state, 'nothing to do');
            } else {
                takeTurn(type, state, action.key, target.id);
                n++;
            }
        }
        lengths.push(n);
        if (tally && state.over?.loser === 'foe') tally.wins = (tally.wins || 0) + 1;
    }
    lengths.sort((a, b) => a - b);
    return lengths[Math.floor(lengths.length / 2)];
}

/** Enemies made weaker: step 0 as they are, every step 6% off their stats and 6% off their health. Below 0, stronger. */
export function easedFoe(type, data, step) {
    if (!step) return data;
    const stats = Object.fromEntries(Object.entries(data.stats || {}).map(([k, v]) => [k, Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(1, Math.round(Number(v) * (1 - step * 0.06))) : v]));
    const out = { ...data, stats, pools: {} };
    const full = project(out, type).pools.health;
    const share = project({ ...data, pools: {} }, type).pools.health?.max > 0 && data.pools?.health > 0 ? Math.min(1, data.pools.health / project({ ...data, pools: {} }, type).pools.health.max) : 1;
    if (full?.max > 0) out.pools = { health: Math.max(1, Math.round(full.max * share * (1 - step * 0.06))) };
    return out;
}

/**
 * How far enemies are eased: only until the party wins as often as wanted, and never past `most`, so whoever is far too
 * weak still loses. With `tough`, a fight won more often than `atMost` is made harder, by that many steps at the most. Measured with the party unhurt: a wound carried in still counts.
 * @returns {number} the step for easedFoe
 */
export function easeFor(type, people, { diff = 0, want = 0.7, most = 0, tough = 0, atMost = 1, woundsStay = false } = {}) {
    // Big fights take longer to work out, and vary less.
    const runs = people.length > 4 ? 17 : 31;
    const odds = (step) => {
        const at = people.map(p => ({ ...p, data: p.side === 'foe' ? easedFoe(type, p.data, step) : { ...p.data, pools: {} } }));
        const pace = calibrate(type, at, { mode: 'fight', diff, woundsStay });
        const tally = {};
        simulate(type, at, { mode: 'fight', diff, woundsStay }, pace.scale, runs, tally);
        return (tally.wins || 0) / runs;
    };
    const enough = (step) => odds(step) >= want;
    const plain = odds(0);
    if (plain > atMost) {
        // The first step that is hard enough, found by halving; one less if that one would be too hard.
        if (!(tough > 0)) return 0;
        const last = odds(-tough);
        if (last > atMost) return -tough;
        let easy = 0;
        let hard = tough;
        let at = last;
        while (hard - easy > 1) { const mid = (easy + hard) >> 1; const won = odds(-mid); if (won <= atMost) { hard = mid; at = won; } else easy = mid; }
        return -(at >= want ? hard : hard - 1) || 0;
    }
    if (!(most > 0) || plain >= want) return 0;
    // Making a Titan weaker does not make its nape easier to open, so it takes more of it.
    if (hasBody(type, people)) most = Math.min(14, most + 6);
    // Every step is easier than the one before, so the first that will do is found by halving.
    let lo = 0;
    let hi = most;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (enough(mid)) hi = mid; else lo = mid; }
    return hi;
}

/**
 * Sizes the pools so the fight comes out near its target length.
 * @returns {{ scale: number, expected: number, target: number, ratio: number, label: string }}
 */
export function calibrate(type, people, opts = {}) {
    const mode = opts.mode === 'fight' ? 'fight' : 'spar';
    const rated = rate(type, people);
    if (hasBody(type, people)) {
        const tally = {};
        const n = simulate(type, people, { ...opts, mode }, 1, 41, tally);
        return { scale: 1, expected: n, target: n, ratio: rated.ratio, label: labelForWins((tally.wins || 0) / 41), turns: n };
    }
    // Measured with everybody unhurt. A fighter who starts wounded is then beaten sooner; sized from the wound instead,
    // two health left on one of them made everybody's health many times larger.
    const fresh = people.map(p => ({ ...p, data: { ...p.data, pools: {} } }));
    const target = Math.max(2, mode === 'spar' ? rated.turns * SPAR_SHARE : rated.turns);
    let lo = Math.log(0.05);
    let hi = Math.log(80);
    let scale = 1;
    let got = 0;
    for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        scale = Math.exp(mid);
        // With many fighters the search starts rough and ends fine, so the fight does not keep anybody waiting.
        got = simulate(type, fresh, { ...opts, mode }, scale, people.length > 2 && i < 8 ? 11 : 41);
        if (got < target) lo = mid; else hi = mid;
    }
    return { scale, expected: got, target, ratio: rated.ratio, label: rated.label, turns: rated.turns };
}
