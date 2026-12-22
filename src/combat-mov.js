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
const QUICK = new RegExp([
    'cavalier|paladin|great knight|bow knight|dark knight|holy knight|death knight|valkyrie|cavalry|horse|rider|mounted',
    'assassin|grappler|war master|mortal savant|dancer|enlightened one|great lord|war monk|war cleric',
].join('|'), 'i');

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

/** The MOV of somebody whose sheet does not say. */
export function classMov(cls, tags) {
    const name = String(cls || '').trim();
    if (name) return FLYING.test(name) ? 2 : ARMOURED.test(name) ? 1 : QUICK.test(name) ? 3 : MOV_DEFAULT;
    return tags?.has?.('flying') ? 2 : tags?.has?.('armored') ? 1 : tags?.has?.('mounted') ? 3 : MOV_DEFAULT;
}
