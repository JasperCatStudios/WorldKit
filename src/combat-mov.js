/**
 * MOV, the movement stat (fork): how many steps a fighter may take in one turn on the battle map.
 *
 * In Fire Emblem, Mov is a small whole number that belongs to the class. It does not grow with levels; only a change of
 * class or a rare item moves it. Three Houses runs from 4 (soldiers, mages, heavy armour) to 8 (paladins, wyvern lords) on
 * large maps. This board is 6 by 8, the size Heroes uses, so the numbers here are small:
 *
 *   1  heavy armour
 *   2  everybody else, flyers too: they already cross everything
 *   3  the quick: riders by training, and the classes on foot with 6 or more in Three Houses (assassins, dancers...)
 *   4, 5  nobody by class; for those who write it on the sheet
 *
 * What is written on the sheet always counts. The class only fills in a blank. A mount changes nothing else: ground costs
 * everybody the same, and flying is the one exception.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const MOV_MIN = 1;
export const MOV_MAX = 5;
const MOV_DEFAULT = 2;

/** The stat as a world type lists it. */
export const MOV_STAT = Object.freeze({
    id: 'mov', label: 'Movement', abbr: 'MOV', scale: Object.freeze({ min: MOV_MIN, max: MOV_MAX }), default: MOV_DEFAULT, aliases: Object.freeze(['Mov', 'Move']),
});

const FLYING = /pegasus|falcon|wyvern|flier|flyer|dragon rider|dragon knight|barbarossa|verrat/i;
const ARMOURED = /armou?red|fortress|emperor|general/i;
const MOUNTED = /cavalier|paladin|great knight|bow knight|dark knight|holy knight|death knight|valkyrie|cavalry|horse|rider|mounted/i;
const QUICK_ON_FOOT = /assassin|grappler|war master|mortal savant|dancer|enlightened one|great lord|war monk|war cleric/i;
const DRAGON = /manakete|\b(fell|earth|divine|fire|ice) dragon\b|\bwyrm\b/i;
const MONSTER = /demonic beast|monster|golem|risen|terror/i;

/** Whether a stat of a world type is this one. A world may have its own "mov" on another scale: that is not steps. */
export const isMov = (stat) => stat?.id === 'mov' && !(Number(stat.scale?.max) > 10);

/** Any number as steps, or null when there is none. */
export function clampMov(value) {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(MOV_MIN, Math.min(MOV_MAX, Math.round(n))) : null;
}

/** Whether they fly: by their class where they have one, else by what they are trained in. */
export function classFlies(cls, tags) {
    const name = String(cls || '').trim();
    return name ? FLYING.test(name) : Boolean(tags?.has?.('flying'));
}

/**
 * What a class counts as, for weapons made against it: 'flying', 'mounted', 'armored', 'dragon', 'monster', or nothing for
 * somebody on foot. A Great Knight is both mounted and armoured. The class decides; without one, training does.
 */
export function classTags(cls, tags) {
    const name = String(cls || '').trim();
    if (!name) return ['flying', 'mounted', 'armored'].filter(t => tags?.has?.(t));
    const flying = FLYING.test(name);
    return [
        flying && 'flying', !flying && MOUNTED.test(name) && 'mounted', !flying && (ARMOURED.test(name) || /great knight/i.test(name)) && 'armored',
        DRAGON.test(name) && 'dragon', MONSTER.test(name) && 'monster',
    ].filter(Boolean);
}

/** The one word shown beside somebody: 'flier', 'cavalry', 'armor' or 'infantry'. */
export function unitType(tags) {
    return tags?.has?.('flying') ? 'flier' : tags?.has?.('mounted') ? 'cavalry' : tags?.has?.('armored') ? 'armor' : 'infantry';
}

export const UNIT_LABELS = Object.freeze({ infantry: 'Infantry', armor: 'Armoured', cavalry: 'Cavalry', flier: 'Flier' });

/** Whether a world tells riders, fliers and heavy armour apart at all. */
export const hasUnitTypes = (type) => (type?.proficiencies || []).some(p => ['flying', 'mounted', 'armored'].includes(p?.grantsTag?.tag));

/** The MOV of somebody whose sheet does not say. */
export function classMov(cls, tags) {
    const name = String(cls || '').trim();
    if (name) return FLYING.test(name) ? 2 : ARMOURED.test(name) ? 1 : MOUNTED.test(name) || QUICK_ON_FOOT.test(name) ? 3 : MOV_DEFAULT;
    return tags?.has?.('flying') ? 2 : tags?.has?.('armored') ? 1 : tags?.has?.('mounted') ? 3 : MOV_DEFAULT;
}

/**
 * Worlds where a class says nothing about movement have a rule of their own (type.movement). What is written on the sheet
 * still counts first.
 *
 *   base            steps for everybody else
 *   ranks           { profs: [ids], steps: { A: 3 }, air: 'B', pass: 'S' }  by the best of these skills. From rank `air` they
 *                   walk over water and mountains as if on air (not by a skill listed in `ground`); from rank `pass` enemies cannot block their way
 *   stat            { id, steps: [[from, steps], ...] }  by a stat, the highest row reached
 *   kinds           { meta, add: { word: 1 }, fly: ['word'] }  by words in a detail of the sheet, such as a magic affinity
 *
 * @returns {{ steps: number, flies: boolean, passes: boolean } | null} null for a world that goes by class
 */
export function worldMovement(type, { profs = [], stats = {}, meta = {} } = {}) {
    const m = type?.movement;
    if (!m) return null;
    let steps = Number(m.base) || MOV_DEFAULT;
    let flying = false;
    let passes = false;
    if (m.ranks) {
        const best = profs.filter(p => (m.ranks.profs || []).includes(p.id) && p.rankIndex >= 0).sort((a, b) => b.rankIndex - a.rankIndex)[0];
        if (best) {
            const rungs = type.ladders?.[best.ladderId]?.rungs || [];
            const from = (rank) => rungs.includes(rank) && best.rankIndex >= rungs.indexOf(rank);
            for (const [rank, n] of Object.entries(m.ranks.steps || {})) if (from(rank)) steps = Math.max(steps, Number(n) || 0);
            flying = from(m.ranks.air) && !(m.ranks.ground || []).includes(best.id);
            passes = from(m.ranks.pass);
        }
    }
    if (m.stat) for (const [at, n] of m.stat.steps || []) if ((Number(stats[m.stat.id]) || 0) >= at) steps = Math.max(steps, n);
    if (m.kinds) {
        const words = String(meta[m.kinds.meta] || '').toLowerCase();
        const has = (w) => words.includes(w);
        steps += Math.max(0, ...Object.entries(m.kinds.add || {}).filter(([w]) => has(w)).map(([, n]) => n));
        flying = flying || (m.kinds.fly || []).some(has);
    }
    return { steps: clampMov(Math.min(steps, Number(m.max) || MOV_MAX)), flies: flying, passes };
}
