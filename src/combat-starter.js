import { project, ladderOf, rungIndex } from './combat-roles.js';
import { getTypeData, hasTypeData } from './combat-store.js';
import { setStat, setMeta, setRank, setLevel, visibleProfs } from './combat-edit.js';
import { hasLevelMeta } from './combat-level.js';
import { unlocksFor, applyUnlocks } from './activity-progress-core.js';

/**
 * A combat sheet for somebody who has none (fork): nobody fights without one.
 *
 * Automatic gives balanced stats, a preset leans one way. The numbers are sized from the characters of the world who have
 * a sheet and are nearest in level, so a new one is their equal; without any, from its generic enemies. Which stat does what
 * comes from the world's own rules (its roles), so every world has the same presets.
 *
 * Pure: no DOM, no SillyTavern imports. The caller saves settings.
 */

export const BUILDS = Object.freeze([
    { id: 'auto', label: 'Automatic', up: [] },
    { id: 'strong', label: 'Strong', up: ['attack0'] },
    { id: 'swift', label: 'Swift', up: ['speed', 'accuracy'] },
    { id: 'guard', label: 'Guardian', up: ['defense', 'endurance', 'health'] },
    { id: 'magic', label: 'Magic', up: ['attack1'] },
]);
/** A preset gives this much more where it leans, and this much less elsewhere. */
const LEAN = 1.3;
const REST = 0.9;
/** Everything the same means nothing stands out, so balanced stats sit a little above the usual one. */
export const EVEN = 1.12;
const NEAR = 7;

const middle = (list) => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const weaponProf = (p) => (p.roles || []).some(r => r === 'weapon' || r === 'magic');

/** The presets this world can use: no Magic where everything is struck by hand. */
export const buildsFor = (type) => BUILDS.filter(b => b.id !== 'magic' || (type.channels || []).length > 1);

/** What each stat is for: { statId: Set of 'attack0' | 'attack1' | 'defense' | 'speed' | ... | 'health' }. */
function usesOf(type) {
    const uses = Object.fromEntries((type.stats || []).map(s => [s.id, new Set()]));
    const read = (expr, use) => { for (const m of String(expr ?? '').matchAll(/stat\.([A-Za-z0-9_]+)/g)) uses[m[1]]?.add(use); };
    const channels = (type.channels || []).map(c => c.id);
    for (const [role, bound] of Object.entries(type.roles || {})) {
        if (bound && typeof bound === 'object') for (const [ch, expr] of Object.entries(bound)) read(expr, role === 'attack' ? `attack${channels.indexOf(ch) > 0 ? 1 : 0}` : role);
        else read(bound, role);
    }
    for (const p of type.pools || []) if (p.role === 'health') read(p.max, 'health');
    return uses;
}

/** The skills somebody of this faction can fight with. */
export const weaponsFor = (type, faction = '') => visibleProfs(type, { meta: { faction } }).filter(weaponProf);

const levelOf = (type, data) => Number(project({ ...data, pools: {} }, type).metaRole('level')) || Number(data.level) || 0;

/**
 * @param {object} type the world's rules
 * @param {{ cards?: object[], enemies?: object[], level?: number, build?: string, prof?: string, faction?: string }} want
 *   cards and enemies are sheets of this type
 * @returns {{ level: number, stats: object, meta: object, profs: Record<string, string>, prof: string }}
 */
export function starterSheet(type, { cards = [], enemies = [], level = 1, build = 'auto', prof = '', faction = '' } = {}) {
    const at = Math.max(1, Math.round(Number(level)) || 1);
    const pick = BUILDS.find(b => b.id === build) || BUILDS[0];
    const known = cards.length >= 3 ? cards : enemies.length ? enemies : cards;
    const near = known.map(d => ({ d, gap: Math.abs(levelOf(type, d) - at) })).sort((a, b) => a.gap - b.gap).slice(0, NEAR).map(x => x.d);
    const uses = usesOf(type);
    const usual = (id) => middle(near.map(d => (d.stats?.[id] === undefined || d.stats[id] === '' ? NaN : Number(d.stats[id]))));
    const inFight = (s) => { const u = [...uses[s.id]]; return u.some(x => !['health', 'luck', 'presence', 'level'].includes(x)); };
    const own = (type.stats || []).filter(s => !s.defaultFrom && s.id !== 'mov');
    // The body's own number (hp) is on a scale of its own; the rest share one.
    const isBody = (s) => uses[s.id].has('health') && s.id === 'hp';
    const core = own.filter(s => inFight(s) && !isBody(s));
    const vals = core.map(s => usual(s.id) ?? Number(s.default ?? 0));
    const even = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    const leans = (s) => pick.up.some(u => uses[s.id].has(u));
    const fit = (s, n) => Math.min(Number(s.scale?.max ?? Infinity), Math.max(Number(s.scale?.min ?? 1), Math.round(n)));
    const stats = {};
    for (const s of own) {
        const by = pick.id === 'auto' ? 1 : leans(s) ? LEAN : REST;
        const base = core.includes(s) ? even * EVEN : usual(s.id) ?? Number(s.default ?? 0);
        stats[s.id] = fit(s, core.includes(s) || isBody(s) ? base * by : base);
    }

    const meta = {};
    const has = (id) => (type.meta || []).some(m => m.id === id);
    if (faction && has('faction')) meta.faction = faction;
    for (const id of ['tier', 'grade']) if (has(id)) { const all = near.map(d => d.meta?.[id]).filter(Boolean); const most = all.sort((a, b) => all.filter(x => x === b).length - all.filter(x => x === a).length)[0]; if (most) meta[id] = most; }

    // What most people of that level can do, they can do. What they fight with, they do as well as others do theirs.
    const kin = faction ? near.filter(d => d.meta?.faction === faction) : near;
    const like = kin.length >= 3 ? kin : near;
    const rungs = (p) => ladderOf(type, p.ladder);
    const rankOf = (d, p) => (d.profs?.[p.id]?.rank ? rungIndex(rungs(p), d.profs[p.id].rank) : -1);
    const profs = {};
    for (const p of visibleProfs(type, { meta })) {
        const held = like.map(d => rankOf(d, p)).filter(i => i > 0);
        if (held.length * 2 > like.length) profs[p.id] = rungs(p).rungs[middle(held)];
    }
    const arms = weaponsFor(type, faction);
    const liked = (p) => like.filter(d => rankOf(d, p) > 0).length;
    const magic = (p) => (type.channels || []).findIndex(c => c.id === p.channel) > 0;
    const fits = arms.filter(p => (pick.id === 'magic' ? magic(p) && !(p.roles || []).includes('heal') : !magic(p)));
    const main = arms.find(p => p.id === prof) || [...(fits.length ? fits : arms)].sort((a, b) => liked(b) - liked(a))[0];
    if (main) {
        const best = middle(like.map(d => Math.max(-1, ...arms.map(p => rankOf(d, p)))).filter(i => i > 0)) ?? 1;
        const l = rungs(main);
        const now = profs[main.id] ? rungIndex(l, profs[main.id]) : -1;
        profs[main.id] = l.rungs[Math.min(l.rungs.length - 1, Math.max(best, now))];
    }
    return { level: at, stats, meta, profs, prof: main?.id || '' };
}

/** Writes a starting sheet on somebody who has none. What they already have (a weapon chosen earlier) stays. */
export function giveSheet(record, type, sheet, at = Date.now()) {
    if (!record || hasTypeData(record, type.dataKey)) return false;
    for (const [id, v] of Object.entries(sheet.stats)) setStat(record, type, id, v, at);
    for (const [id, v] of Object.entries(sheet.meta)) setMeta(record, type, id, v, at);
    if (hasLevelMeta(type)) setMeta(record, type, 'level', sheet.level, at); else setLevel(record, type, sheet.level, at);
    for (const [id, rank] of Object.entries(sheet.profs)) setRank(record, type, id, rank, at);
    applyUnlocks(record, type, unlocksFor(getTypeData(record, type.dataKey), type), at);
    return hasTypeData(record, type.dataKey);
}

/** The level to start somebody at: that of the others who are there, else the one asked for. */
export function starterLevel(type, others, or = 1) {
    return middle(others.filter(r => hasTypeData(r, type.dataKey)).map(r => levelOf(type, getTypeData(r, type.dataKey))).filter(n => n > 0)) || Math.max(1, Number(or) || 1);
}
