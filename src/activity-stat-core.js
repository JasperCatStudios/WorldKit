/**
 * Real stats in an activity (fork): what somebody's combat sheet does for a run of Ring Flight, and how a good run trains a stat.
 * Pure: no DOM, no SillyTavern imports.
 *
 * Three things count, each from 0 (the lowest the stat goes) to 1 (the highest): speed, handling (how sharply they turn) and power
 * (how long they can hurry). Which stat is which depends on the world; a world of one's own is matched by the names of its stats.
 */
const WORLD_STATS = {
    fe: { speed: 'spd', handling: 'dex', power: 'cha' },
    bc: { speed: 'spd', handling: 'dex', power: 'mag' },
    bleach: { speed: 'mobility', handling: 'initiative', power: 'reiatsu' },
    aot: { speed: 'dex', handling: 'wis', power: 'con' },
};
const NAMES = {
    speed: /speed|mobil|agil|swift|dex/i,
    handling: /dex|handl|reflex|initiative|agil|skill/i,
    power: /stamina|endur|constit|mana|magic|energy|vital/i,
};
const PARTS = ['speed', 'handling', 'power'];
/** What somebody without a sheet, or a world without such a stat, counts as. */
export const PLAIN = 0.3;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The stats a run looks at: { speed, handling, power }, each a stat of the combat type or null. */
export function runStatsOf(type) {
    const stats = (type?.stats || []).filter(s => s?.id && s.id !== 'mov');
    const known = WORLD_STATS[type?.id] || {};
    return Object.fromEntries(PARTS.map(p => [p, stats.find(s => s.id === known[p]) || stats.find(s => NAMES[p].test(`${s.label || ''} ${s.id}`)) || null]));
}

const boundsOf = (stat) => { const min = Number(stat?.scale?.min) || 0; const max = Number(stat?.scale?.max); return { min, max: Number.isFinite(max) && max > min ? max : min + 100 }; };
const shareOf = (stat, value) => { const { min, max } = boundsOf(stat); return clamp((value - min) / (max - min), 0, 1); };
const valueOf = (stat, data) => { const v = data?.stats?.[stat.id]; return v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? Number(stat.default) || 0 : Number(v); };

/**
 * What a sheet brings to a run.
 * @param {object|null} type the combat type
 * @param {object|null} data the character's sheet for it (null when there is none)
 * @param {number} tier their standing in the skill, 0 to 4
 * @returns {{ speed: number, handling: number, power: number, skill: number, shown: { part: string, label: string, value: number }[] }}
 */
export function runnerOf(type, data, tier = 0) {
    const stats = runStatsOf(type);
    const out = { speed: PLAIN, handling: PLAIN, power: PLAIN, skill: clamp(Number(tier) || 0, 0, 4) / 4, shown: [] };
    if (!data) return out;
    for (const p of PARTS) if (stats[p]) { const value = valueOf(stats[p], data); out[p] = shareOf(stats[p], value); out.shown.push({ part: p, label: stats[p].label || stats[p].id, value }); }
    return out;
}

/** The training points a run is worth. An easy run gives one less, a hard one one more; a poor run gives none. */
export function trainingPoints(grade, difficulty = 'normal') {
    const base = { perfect: 3, good: 2, fair: 1 }[grade] || 0;
    return base && Math.max(0, base + (difficulty === 'hard' ? 1 : difficulty === 'easy' ? -1 : 0));
}
/** The points for the next +1: more the higher the stat already is. */
export const pointsNeeded = (stat, value) => 4 + Math.round(shareOf(stat, value) * 12);

/**
 * Adds training to a stat. It goes up by one at a time, and at most once a day, so it grows by playing over time and not in one evening.
 * @param {{ points?: number, day?: string }} held what was kept from before
 * @returns {{ held: { points: number, day: string }, from: number, to: number, need: number, full: boolean }} full: the stat is at its top
 */
export function trainStat(held, stat, value, points, day = '') {
    const { max } = boundsOf(stat);
    const old = { points: Math.max(0, Math.floor(Number(held?.points)) || 0), day: String(held?.day || '') };
    const need = pointsNeeded(stat, value);
    if (value >= max) return { held: old, from: value, to: value, need, full: true };
    const sum = old.points + Math.max(0, Math.floor(Number(points)) || 0);
    if (sum >= need && points > 0 && (!day || old.day !== day)) return { held: { points: Math.min(sum - need, need - 1), day }, from: value, to: value + 1, need, full: false };
    return { held: { points: Math.min(sum, need), day: old.day }, from: value, to: value, need, full: false };
}
