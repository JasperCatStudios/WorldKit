import { matchPref, normKey, isFavoriteMeal } from './likes-core.js';
import { GRADE_XP, seeded } from './activity-memory-core.js';
import { isFishName } from './activity-kitchen-core.js';

/**
 * Cooking (fork): ingredients, the recipe book and what a dish is worth; and the timing marker some crafts and drills use. What is done in
 * the kitchen is in activity-kitchen-core.js, fishing in activity-tension-core.js, the garden in activity-garden-core.js.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export { seeded };

export const DIFFICULTIES = Object.freeze(['easy', 'normal', 'hard']);
const diff = (d) => (DIFFICULTIES.includes(d) ? d : 'normal');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const whole = (v) => Math.max(0, Math.floor(Number(v)) || 0);

/* ------------------------------------------------------------------ the timing marker */

/** How wide the good zone is (0 to 1 of the bar), per difficulty. */
export const ZONE_WIDTH = Object.freeze({ easy: 0.34, normal: 0.24, hard: 0.15 });
/** How long the marker takes to cross the bar one way, in ms. */
export const SWEEP_MS = Object.freeze({ easy: 1900, normal: 1500, hard: 1100 });
/** The assist setting widens the zone by this much and slows the marker down. */
export const ASSIST_WIDER = 1.45;
export const ASSIST_SLOWER = 1.4;

/** The zone width for a difficulty, wider with assist. */
export function zoneWidth(difficulty, assist = false) {
    return Math.min(0.9, ZONE_WIDTH[diff(difficulty)] * (assist ? ASSIST_WIDER : 1));
}

/** How long one crossing takes, longer with assist. */
export function sweepMs(difficulty, assist = false) {
    return Math.round(SWEEP_MS[diff(difficulty)] * (assist ? ASSIST_SLOWER : 1));
}

/** The marker's place (0 to 1) `ms` after it started: it goes across and back. */
export function markerAt(ms, sweep) {
    const t = (Math.max(0, Number(ms) || 0) / Math.max(1, sweep)) % 2;
    return t <= 1 ? t : 2 - t;
}

/** A tap at `pos` against a zone centred at `center`: inside the middle third of the zone is perfect, inside the zone good, else a miss. */
export function hitQuality(pos, center, width) {
    const d = Math.abs(Number(pos) - Number(center));
    if (d <= width / 6) return 'perfect';
    if (d <= width / 2) return 'good';
    return 'miss';
}

/* ------------------------------------------------------------------ cooking */

export const FAILED_DISH = 'Burnt Mess';

/** Whether a word is in a name. Words of up to three letters must stand alone (an "eel" is not in "steel", nor a "gar" in "sugar"). */
const hasWord = (name, word) => (word.length > 3 ? name.includes(word) : new RegExp(`(^|[^\\p{L}])${word.replace(/[^\p{L}\p{N}]/gu, '.')}s?($|[^\\p{L}])`, 'u').test(name));
/** Whether an inventory item's name satisfies a need (any of its words appears in the name). Asking for "fish" takes any fish, whatever it is called. */
export function matchesNeed(need, itemName) {
    const n = String(itemName ?? '').toLowerCase();
    const words = (need?.any || []).map(w => String(w).toLowerCase().trim()).filter(Boolean);
    return words.some(w => hasWord(n, w)) || (words.includes('fish') && isFishName(n));
}

/**
 * What a recipe still lacks. `pack` is the inventory as [{ name, qty }]. One item can only be counted once, so two needs never
 * share the same carrot.
 * @returns {{ label: string, qty: number, have: number }[]} empty when everything is there
 */
export function missingIngredients(recipe, pack) {
    const left = (pack || []).map(i => ({ name: i.name, qty: whole(i.qty) || 1 }));
    const out = [];
    for (const need of recipe?.needs || []) {
        let want = whole(need.qty) || 1;
        let have = 0;
        for (const item of left) {
            if (want <= 0) break;
            if (item.qty > 0 && matchesNeed(need, item.name)) {
                const take = Math.min(item.qty, want);
                item.qty -= take;
                want -= take;
                have += take;
            }
        }
        if (want > 0) out.push({ label: need.label || 'an ingredient', qty: whole(need.qty) || 1, have });
    }
    return out;
}

export const canCook = (recipe, pack) => missingIngredients(recipe, pack).length === 0;

/** The items that would be used up: [{ name, qty }], taken in the order the pack holds them. Empty when something is missing. */
export function takeIngredients(recipe, pack) {
    if (!canCook(recipe, pack)) return [];
    const left = (pack || []).map(i => ({ name: i.name, qty: whole(i.qty) || 1 }));
    const used = new Map();
    for (const need of recipe?.needs || []) {
        let want = whole(need.qty) || 1;
        for (const item of left) {
            if (want <= 0) break;
            if (item.qty > 0 && matchesNeed(need, item.name)) {
                const take = Math.min(item.qty, want);
                item.qty -= take;
                want -= take;
                used.set(item.name, (used.get(item.name) || 0) + take);
            }
        }
    }
    return [...used].map(([name, qty]) => ({ name, qty }));
}

/** Every recipe with whether it can be cooked now and what it lacks, the cookable ones first. */
export function availableRecipes(recipes, pack) {
    const rows = (recipes || []).map(recipe => ({ recipe, missing: missingIngredients(recipe, pack) }));
    return rows.map(r => ({ ...r, ok: r.missing.length === 0 })).sort((a, b) => Number(b.ok) - Number(a.ok));
}

/**
 * The recipe book: every recipe of the preset with what it needs, how often it has been cooked, whether it can be cooked now
 * (only judged when `tracked`, the Inventory is on) and whose favourite meal it is. `cards` are character cards (their `prefs`).
 * @returns {{ id: string, name: string, desc: string, needs: string[], made: number, known: boolean, ok: boolean, missing: string[], favoriteOf: string[] }[]}
 */
export function recipeBook(recipes, { made = {}, pack = [], tracked = false, cards = [] } = {}) {
    return (recipes || []).map(recipe => {
        const missing = tracked ? missingIngredients(recipe, pack).map(m => m.label) : [];
        const count = whole(made?.[recipe.id], 0);
        return {
            id: recipe.id, name: recipe.name, desc: recipe.desc || '', restore: recipe.restore ?? null,
            needs: (recipe.needs || []).map(n => n.label),
            made: count, known: count > 0,
            ok: missing.length === 0, missing,
            favoriteOf: (cards || []).filter(c => c?.name && isFavoriteMeal(c.prefs, recipe.name)).map(c => c.name),
        };
    });
}

const DISH_NOTE = Object.freeze({ perfect: 'perfectly cooked', good: 'well cooked', fair: 'plain but fine', poor: 'a little overcooked', failed: 'burnt beyond saving' });

/**
 * What can be put on the table without cooking first: the food in the pack (one portion is used up; a dish cooked earlier is as good as
 * its note says), then every dish of the world, ready made, which is plain but fine.
 * @param {{ name: string }[]} dishes the recipes of the world
 * @param {{ name: string, qty?: number, note?: string, kind?: string }[]} [pack]
 * @returns {{ id: string, recipe: object, grade: string, own: boolean, qty: number, note: string }[]}
 */
export function mealChoices(dishes, pack = []) {
    const key = (v) => String(v ?? '').trim().toLowerCase();
    const cooked = Object.entries(DISH_NOTE);
    const own = [];
    for (const it of pack || []) {
        const grade = cooked.find(([, note]) => key(it?.note) === key(note))?.[0];
        const dish = (dishes || []).find(d => key(d.name) === key(it?.name));
        if (!key(it?.name) || grade === 'failed' || key(it.name) === key(FAILED_DISH) || !(dish || grade)) continue;
        if (own.some(o => key(o.recipe.name) === key(it.name))) continue;
        own.push({ id: `own:${key(it.name)}`, recipe: dish || { name: it.name }, grade: grade || 'good', own: true, qty: Math.max(1, Number(it.qty) || 1), note: String(it.note || '') });
    }
    return [...own, ...(dishes || []).map(d => ({ id: `made:${d.id || key(d.name)}`, recipe: d, grade: 'fair', own: false, qty: 0, note: '' }))];
}

/** Whether a dish came out well enough for the partner to enjoy it (good or perfect). */
export const goodDish = (grade) => grade === 'perfect' || grade === 'good';

/** XP by how hard it was played: easy a little less, hard a little more. */
export const DIFFICULTY_XP = Object.freeze({ easy: 0.8, normal: 1, hard: 1.3 });

/**
 * What a dish of a given grade (kitchenGrade in activity-kitchen-core.js) is worth: the dish and its quantity, whether the partner likes it, level XP, and cooking skill
 * XP (more for a harder recipe and a harder difficulty, half when the recipe is far below the cook's tier so it cannot be farmed).
 * @param {object} recipe
 * @param {string} grade perfect | good | fair | poor | failed
 * @param {{ prefs?: object, partner?: boolean, pack?: object[], difficulty?: string, tier?: number }} [opts]
 */
export function cookRewardsForGrade(recipe, grade, { prefs, partner = true, pack = [], difficulty = 'normal', tier = 0 } = {}) {
    const failed = grade === 'failed';
    const mult = failed ? GRADE_XP.poor : GRADE_XP[grade];
    const level = recipeLevel(recipe);
    const farm = level < (Number(tier) || 0) ? 0.5 : 1;
    const hard = DIFFICULTY_XP[difficulty] ?? 1;
    const favorite = Boolean(partner) && !failed && isFavoriteMeal(prefs, recipe?.name);
    const liked = Boolean(partner) && !failed && (favorite || matchPref(prefs, 'food', recipe?.name) === 'like');
    const profXp = Math.round(10 * (0.6 + 0.2 * level) * mult * hard * farm);
    return {
        grade, liked, favorite, subject: 'cooking', recipeId: recipe?.id || '',
        levelXp: Math.round(8 * mult * hard * farm),
        profXp, partnerProfXp: partner ? Math.floor(profXp / 2) : 0,
        item: failed
            ? { name: FAILED_DISH, qty: 1, kind: 'food', note: DISH_NOTE.failed }
            : { name: text(recipe?.name, 60) || 'Meal', qty: grade === 'perfect' ? 2 : 1, kind: 'food', note: DISH_NOTE[grade] },
        // The ingredients are used up whatever happens: a burnt dish still cost them.
        consume: takeIngredients(recipe, pack),
    };
}

/** A recipe's level, 1 to 5: its own `level`, else harder when it needs ingredients. */
export function recipeLevel(recipe) {
    const own = Number(recipe?.level);
    if (Number.isFinite(own) && own >= 1) return Math.min(5, Math.round(own));
    const needs = (recipe?.needs || []).length;
    return needs >= 2 ? 3 : needs === 1 ? 2 : 1;
}

/** Whether two names mean the same item (used to find a seed in the pack). */
export const sameItem = (a, b) => normKey(a) === normKey(b);
