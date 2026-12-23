import { checkStart, slotAccepts } from './craft-core.js';

/**
 * Discovery (fork): a craft can hide some of its recipes (`hidden: true`). They are not on the list until the player finds one by
 * experimenting: putting materials together with no recipe chosen. When the materials fill every slot a hidden recipe asks for,
 * and the mix stays inside its limits, the recipe is found, kept in the chat's recipe book, and made at once.
 *
 * A failed experiment gives a hint (how close the mix came), and the recipe book lists what is still to find with a clue: what its
 * slots ask for, never the materials by name.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const EXPERIMENT_SLOTS = 3;

/** The recipes the player can see: every one that is not hidden, and the hidden ones they found (in the craft's order). */
export function knownRecipes(craft, found = []) {
    const have = new Set(found || []);
    return (craft?.recipes || []).filter(r => !r.hidden || have.has(r.id));
}

/** The hidden recipes not found yet. */
export function undiscovered(craft, found = []) {
    const have = new Set(found || []);
    return (craft?.recipes || []).filter(r => r.hidden && !have.has(r.id));
}

/**
 * Tries to put every picked material in a slot of the recipe, each slot taking one, every required slot filled. Returns the
 * filled slots ({ slotId: material }) or null.
 */
export function fitMaterials(recipe, picks) {
    const mats = (picks || []).filter(Boolean);
    const slots = recipe?.slots || [];
    if (!mats.length || mats.length > slots.length) return null;
    const filled = {};
    const used = new Set();
    const place = (i) => {
        if (i >= mats.length) return slots.every(sl => sl.optional || filled[sl.id]);
        for (const sl of slots) {
            if (used.has(sl.id) || !slotAccepts(sl, mats[i])) continue;
            used.add(sl.id); filled[sl.id] = mats[i];
            if (place(i + 1)) return true;
            used.delete(sl.id); delete filled[sl.id];
        }
        return false;
    };
    return place(0) ? { ...filled } : null;
}

/**
 * An experiment: the picked materials (up to three) tried against every recipe. A hidden recipe not found yet comes first, then a
 * known one (so an experiment that makes a known recipe says so). Returns
 *   { found: true, recipe, filled, isNew }      the mix makes this recipe (isNew: a hidden one found just now),
 *   { found: false, hint }                       nothing comes of it, with a hint.
 */
export function experiment(craft, picks, found = []) {
    const mats = (picks || []).filter(Boolean);
    if (!mats.length) return { found: false, hint: 'Put something in to try.' };
    const order = [...undiscovered(craft, found), ...knownRecipes(craft, found)];
    let near = null;
    for (const recipe of order) {
        const filled = fitMaterials(recipe, mats);
        if (!filled) continue;
        const check = checkStart(craft, recipe, filled, 'good');
        if (check.ok) return { found: true, recipe, filled, isNew: Boolean(recipe.hidden) && !(found || []).includes(recipe.id) };
        if (!near) near = { recipe, reasons: check.reasons };
    }
    if (near) return { found: false, hint: `The mix almost takes, but it is off: ${near.reasons[0] || 'not quite right.'}` };
    // How many of the picks belong in some hidden recipe still to find.
    const promising = mats.filter(m => undiscovered(craft, found).some(r => r.slots.some(sl => slotAccepts(sl, m) && (sl.materials?.length || 0) > 0 && sl.materials.includes(m.id))));
    if (promising.length) return { found: false, hint: `Something stirs: ${promising[0].name} belongs in a recipe you have not found yet.` };
    return { found: false, hint: 'Nothing comes of it. Try another mix.' };
}

/** The clue for a recipe still to find, from what its slots ask for: "Level 2: something fiery and something sweet". */
export function clueOf(recipe) {
    const asks = (recipe?.slots || []).filter(sl => !sl.optional).map(sl => sl.label);
    const list = asks.length > 1 ? `${asks.slice(0, -1).join(', ')} and ${asks[asks.length - 1]}` : asks[0] || 'something';
    return `Level ${recipe?.level || 1}: ${list}`;
}

/** Adds a found recipe to the list for this craft. Returns the new list (or the same one when it was already there). */
export function noteFound(found, recipeId) {
    const list = Array.isArray(found) ? found : [];
    return list.includes(recipeId) ? list : [...list, recipeId];
}
