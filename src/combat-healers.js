import { project } from './combat-roles.js';
import { resolveAbilities, sharedAbilities, classAbilities, mendsOthers } from './combat-abilities.js';

/**
 * Who can heal (fork): read from what somebody knows, picked or through training, so it holds in every world: staves and
 * Faith, Healing Kido, Recovery Magic, a field medic's hands. Missions use it for camps and for the healer of a drawn squad.
 * Pure: no DOM, no SillyTavern imports.
 */

/** From this share of somebody's health on, a healing ability makes a strong healer. */
export const STRONG_HEAL = 0.25;

/** How well somebody heals others: { level: 0 not at all, 1 a healer, 2 a strong one, share, label: their best healing }. */
export function healerOf(type, data, name = '') {
    const none = { level: 0, share: 0, label: '' };
    if (!type || !data) return none;
    const view = project({ ...data, pools: {} }, type);
    const own = [...resolveAbilities(type, data.abilities), ...classAbilities(type, data.meta?.classCustom || view.meta?.class)];
    const best = [...own, ...sharedAbilities(type, view, name, own)].filter(mendsOthers).sort((a, b) => b.effect.heal - a.effect.heal)[0];
    return best ? { level: best.effect.heal >= STRONG_HEAL ? 2 : 1, share: best.effect.heal, label: best.label } : none;
}
