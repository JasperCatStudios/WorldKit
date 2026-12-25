import test from 'node:test';
import assert from 'node:assert/strict';
import { MECHANICS, MECHANIC_IDS, readStep, readSteps, stepsToText, stepsFromText, kitchenPlan, kitchenGrade, kitchenPoints, dishKind, foodLook, isFishName, recipeRules, buildRecipeRequest } from '../src/activity-kitchen-core.js';
import { matchesNeed, takeIngredients } from '../src/activity-harvest-core.js';
import { GENERIC_RECIPES } from '../src/activity-harvest-data.js';
import { FIRE_EMBLEM_PRESET, BLEACH_PRESET } from '../src/activity-presets.js';
import { normalizePreset, normalizeRecipe } from '../src/activity-config-core.js';
import { recipeFromAnswer, normalizeMyRecipes } from '../src/activity-recipe-creator-core.js';
import { recipesToLines, recipesFromLines } from '../src/activity-customize-core.js';
import { watersOf } from '../src/activity-tension-core.js';

const presets = [FIRE_EMBLEM_PRESET, BLEACH_PRESET].map(p => normalizePreset(p));

test('every dish of every world is four to seven different things to do', () => {
    for (const r of [...GENERIC_RECIPES.map(normalizeRecipe), ...presets.flatMap(p => p.harvest.recipes)]) {
        const plan = kitchenPlan(r);
        const ids = plan.steps.map(s => s.do);
        assert.ok(ids.length >= 4 && ids.length <= 7, `${r.name}: ${ids}`);
        assert.equal(new Set(ids).size, ids.length, `${r.name} repeats: ${ids}`);
    }
});
test('any name a player thinks of becomes a dish, and always the same one', () => {
    for (const name of ['Dragon Surprise', 'Mum\'s Best', '寿司', 'Pan-Fried Pike', 'Cheeseburger', 'Gyoza', 'Udon', 'Honey Cake']) {
        const a = kitchenPlan({ name, needs: [] });
        assert.ok(a.steps.length >= 4 && a.foods.length >= 2, name);
        assert.deepEqual(a, kitchenPlan({ name, needs: [] }));
    }
    assert.deepEqual(['Cheeseburger', 'Gyoza', 'Udon', 'Honey Cake', 'Fish Stew', 'Grilled Fish'].map(name => dishKind({ name })), ['stack', 'dumplings', 'noodles', 'cake', 'stew', 'plate']);
});
test('a recipe names its own steps; other words for them are understood, nonsense is left out', () => {
    assert.deepEqual(readStep({ do: 'Stir-fry', what: 'Leek, Beef' }), { do: 'toss', what: ['Leek', 'Beef'] });
    assert.equal(readStep({ do: 'constructor' }), null);
    assert.equal(readStep(null), null);
    assert.deepEqual(readSteps(['mince', 'chop', 'teleport', 'Deep fry', { do: 'season', taste: 'Spicy' }]).map(s => s.do), ['chop', 'fry', 'season']);
    const line = 'peel potato > chop potato, carrot > stir > season herby';
    assert.equal(stepsToText(stepsFromText(line)), line);
    const plan = kitchenPlan({ name: 'X', steps: readSteps([{ do: 'crack' }, { do: 'fry', what: ['Prawn'] }]) });
    assert.deepEqual(plan.steps.map(s => s.do), ['crack', 'fry']);
});
test('every mechanic gets what its screen needs', () => {
    for (const id of MECHANIC_IDS) {
        const [step] = kitchenPlan({ name: 'Fish Stew', steps: [{ do: id }, { do: id === 'stir' ? 'chop' : 'stir' }] }).steps;
        const want = { chop: 'parts', peel: 'food', grate: 'food', scale: 'food', squeeze: 'food', pour: 'pours', spread: 'color', draw: 'color', season: 'want', crack: 'eggs', flip: 'bits', gather: 'foods', thread: 'foods', grill: 'foods', fold: 'foods', fry: 'foods', stack: 'foods' }[id];
        if (want) assert.ok(step[want] && (!Array.isArray(step[want]) || step[want].length), `${id} has no ${want}`);
        assert.ok(MECHANICS[id].does && MECHANICS[id].title);
    }
});
test('a fish you caught is a fish for every recipe, is used up, and is the one on the board', () => {
    for (const [i, world] of ['fe', 'bleach', 'bc', 'aot'].entries()) {
        const preset = presets[i] || normalizePreset({ id: 'x', label: 'X' });
        const catches = watersOf(preset.harvest.fish, world).map(f => f.name);
        assert.ok(catches.length >= 6);
        const asks = preset.harvest.recipes.filter(r => r.needs.some(n => n.any.includes('fish')));
        assert.ok(asks.length);
        for (const name of catches.filter(n => !/Herald|Old Man/.test(n))) for (const r of asks) assert.ok(matchesNeed(r.needs.find(n => n.any.includes('fish')), name), `${r.name} does not take ${name}`);
    }
    const recipe = normalizeRecipe({ name: 'Riverside Stew', needs: [{ label: 'a fish', any: ['fish'], qty: 1 }], steps: [{ do: 'scale', what: ['Fish'] }, { do: 'chop', what: ['Fish', 'Leek'] }, { do: 'stir' }] });
    const used = takeIngredients(recipe, [{ name: 'Sugar', qty: 3 }, { name: 'Unagi', qty: 1, note: '1.2 kg' }]);
    assert.deepEqual(used, [{ name: 'Unagi', qty: 1 }]);
    const plan = kitchenPlan(recipe, { used });
    assert.equal(plan.steps[0].food.name, 'Unagi');
    assert.equal(plan.steps[1].parts[0].name, 'Unagi');
    assert.equal(foodLook('Unagi').shape, 'fish');
    for (const no of ['Steel', 'Sugar', 'Garlic', 'Peel', 'Codex']) assert.ok(!isFishName(no) && !matchesNeed({ any: ['fish', 'eel', 'gar', 'cod'] }, no), no);
});
test('a recipe from a model is read, mended and refused with a reason', () => {
    const answer = { name: 'Lantern Eel Bowl', desc: 'Smoky.', dish: 'Rice', restore: 34, needs: [{ label: 'a fish', any: ['fish'], qty: 1 }, 'Salt'], steps: [{ do: 'scale', what: ['Fish'] }, { do: 'grill' }, { do: 'dance' }, { do: 'season', taste: 'salty' }] };
    const made = recipeFromAnswer({ recipe: answer }, { taken: [], normalizeRecipe });
    assert.ok(made.ok);
    assert.deepEqual([made.recipe.dish, made.recipe.needs.length, made.recipe.steps.map(s => s.do).join()], ['rice', 1, 'scale,grill,season']);
    const kept = normalizeMyRecipes([made.recipe, { name: 'Plain Dough', needs: [], steps: ['knead', 'bake'] }], normalizeRecipe);
    assert.deepEqual(kept.map(r => r.steps.length), [3, 2]);
    assert.match(recipeFromAnswer(answer, { taken: [{ name: 'lantern eel bowl' }], normalizeRecipe }).reason, /already exists/);
    for (const bad of [null, [], {}, { name: 'Air' }]) assert.equal(recipeFromAnswer(bad, { normalizeRecipe }).ok, false);
});
test('the words for the model name every mechanic, and dishes survive being edited as lines', () => {
    for (const id of MECHANIC_IDS) assert.ok(recipeRules().includes(`- ${id}: `), id);
    assert.match(buildRecipeRequest({ wish: 'soup', items: ['Trout'] }).user, /Trout/);
    const [back] = recipesFromLines(recipesToLines([{ name: 'A', desc: 'b', needs: [], steps: [{ do: 'knead' }, { do: 'bake' }] }]));
    assert.deepEqual(back.steps.map(s => s.do), ['knead', 'bake']);
});
test('the grade follows the steps', () => {
    assert.deepEqual([[1, 0.9], [0.8, 0.7], [0.5, 0.5], [0.3, 0.2], [0, 0], []].map(kitchenGrade), ['perfect', 'good', 'fair', 'poor', 'failed', 'failed']);
    assert.ok(kitchenPoints([1, 1], 'hard') > kitchenPoints([1, 1], 'easy'));
});
test('a written recipe keeps one of each step, in the order they came', () => {
    const cream = { do: 'spread', what: ['Cream'] }; const sponge = { do: 'stack', what: ['Sponge'] };
    const made = recipeFromAnswer({ name: 'Layer Cake', dish: 'cake', needs: [], steps: [{ do: 'whisk', what: ['Cream'] }, cream, sponge, cream, sponge, cream, { do: 'spread', what: ['Jam'] }, { do: 'season', taste: 'sweet' }] }, { normalizeRecipe });
    assert.deepEqual(made.recipe.steps.map(x => x.do), ['whisk', 'spread', 'stack', 'spread', 'season']);
});
