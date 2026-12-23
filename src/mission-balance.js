import { project } from './combat-roles.js';

/**
 * Enemies made for the party that comes (fork).
 *
 * The same world can have students with stats about 10 and the same people years later with stats about 70, or captains
 * beside people without powers. So the enemies of a mission are not taken at their own numbers: an ordinary one of that
 * mission gets the usual stats of the party, times what the difficulty asks. How an enemy differs from the others stays:
 * the boss is stronger by as much as it was, a quick one is still quick. Fights outside missions are not touched.
 */

/** What an ordinary enemy has, against the party's own usual stats. */
export const STRENGTH = Object.freeze({ easy: 0.8, normal: 0.92, hard: 1.04 });

const LEFT_OUT = /^(hp|mov|lck|cha)$/;
const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

/** Level, usual stat and health of a sheet. */
export function sizeOf(type, data) {
    const v = project({ ...data, pools: {} }, type);
    const stats = Object.entries(data.stats || {}).filter(([k, n]) => !LEFT_OUT.test(k) && Number(n) > 0).map(([, n]) => Number(n));
    return { level: Number(v.metaRole('level')) || 0, stat: stats.reduce((a, b) => a + b, 0) / Math.max(1, stats.length), health: Number(v.pools.health?.max) || 0 };
}

/**
 * @param {object} type the world's rules
 * @param {object[]} party the sheets of whoever comes
 * @param {object[]} enemies the sheets of the mission's ordinary enemies
 * @param {string} difficulty
 * @returns {{ stat: number, health: number }} what every enemy of the mission is multiplied by
 */
export function partyScale(type, party, enemies, difficulty = 'normal') {
    const ours = party.map(d => sizeOf(type, d)).filter(s => s.stat > 0);
    const theirs = enemies.map(d => sizeOf(type, d)).filter(s => s.stat > 0);
    if (!ours.length || !theirs.length) return { stat: 1, health: 1 };
    const by = STRENGTH[difficulty] || STRENGTH.normal;
    const of = (key) => { const t = mean(theirs.map(s => s[key])); return t > 0 ? mean(ours.map(s => s[key])) / t * by : 1; };
    return { stat: of('stat'), health: of('health') };
}

/**
 * The weak spot only some weapons open, on any of these enemies: { weak, cutBy: names of the skills that do }, or null.
 * Somebody without one of them cannot win, however easy the mission is.
 */
export function onlyOpenedBy(type, enemies) {
    const library = new Map((type.abilities || []).map(a => [a.id, a]));
    const body = enemies.flatMap(d => d.abilities || []).map(id => library.get(id)?.body).find(b => b?.cutBy?.length);
    return body ? { weak: body.weak || 'weak spot', cutBy: body.cutBy.map(id => (type.proficiencies || []).find(p => p.id === id)?.label || id) } : null;
}

/** An enemy's sheet at that size, inside what the world's stats allow. A war's weapon in a student's fight is brought down with it. */
export function fitFoe(type, data, { stat, health }) {
    const by = (k) => (k === 'mov' ? 1 : k === 'hp' ? health : stat);
    const most = (k) => (k === 'hp' ? Infinity : Number((type.stats || []).find(s => s.id === k)?.scale?.max ?? Infinity));
    const weapon = stat < 1 && Number(data.weapon?.power) > 0 ? { weapon: { ...data.weapon, power: Math.max(1, Math.round(data.weapon.power * stat)) } } : {};
    return { ...data, ...weapon, stats: Object.fromEntries(Object.entries(data.stats || {}).map(([k, n]) => [k, Number(n) > 0 ? Math.max(1, Math.min(Math.max(most(k), Number(n)), Math.round(Number(n) * by(k)))) : n])) };
}
