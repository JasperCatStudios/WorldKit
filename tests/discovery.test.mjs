import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCraft } from '../src/craft/craft-core.js';
import { GENERIC_CRAFTS } from '../src/activity-craft-data.js';
import { BUILT_IN_PRESETS } from '../src/activity-presets.js';
import { knownRecipes, undiscovered, experiment, fitMaterials, clueOf, noteFound } from '../src/craft/discovery-core.js';
import { normalizeScript } from '../src/mech/script-core.js';

const alchemy = normalizeCraft(GENERIC_CRAFTS.alchemy);
const mat = (craft, id) => craft.materials.find(m => m.id === id);

test('hidden recipes are off the list until found', () => {
    assert.equal(knownRecipes(alchemy, []).some(r => r.hidden), false);
    assert.equal(undiscovered(alchemy, []).length, 2);
    assert.equal(knownRecipes(alchemy, ['fire-breath-tonic']).some(r => r.id === 'fire-breath-tonic'), true);
    assert.deepEqual(noteFound(['a'], 'a'), ['a']);
});

test('an experiment that fills a hidden recipe finds it; a near miss gives a hint', () => {
    const hit = experiment(alchemy, [mat(alchemy, 'fire-pepper'), mat(alchemy, 'honey')], []);
    assert.equal(hit.found, true);
    assert.equal(hit.recipe.id, 'fire-breath-tonic');
    assert.equal(hit.isNew, true);
    assert.equal(Object.keys(hit.filled).length, 2);
    const again = experiment(alchemy, [mat(alchemy, 'fire-pepper'), mat(alchemy, 'honey')], ['fire-breath-tonic']);
    assert.equal(again.isNew, false, 'already found');
    const known = experiment(alchemy, [mat(alchemy, 'meadow-herb'), mat(alchemy, 'spring-water')], []);
    assert.equal(known.found, true);
    assert.equal(known.recipe.hidden, undefined, 'a known recipe is named');
    const none = experiment(alchemy, [mat(alchemy, 'spring-water')], []);
    assert.equal(none.found, false);
    assert.ok(none.hint.length > 5);
    const moon = experiment(alchemy, [mat(alchemy, 'moon-blossom')], []);
    assert.match(moon.hint, /Moon Blossom belongs in a recipe/);
});

test('materials go one to a slot, every required slot filled', () => {
    const tonic = alchemy.recipes.find(r => r.id === 'fire-breath-tonic');
    assert.ok(fitMaterials(tonic, [mat(alchemy, 'honey'), mat(alchemy, 'fire-pepper')]), 'in any order');
    assert.equal(fitMaterials(tonic, [mat(alchemy, 'honey')]), null, 'a slot left empty');
    assert.equal(fitMaterials(tonic, [mat(alchemy, 'honey'), mat(alchemy, 'fire-pepper'), mat(alchemy, 'spring-water')]), null, 'a material left over');
    assert.match(clueOf(tonic), /Level 2: something fiery and something sweet/);
});

test('every built-in hidden recipe can be found with its own materials, and every craft recipe has hands-on steps', () => {
    const crafts = [...Object.values(GENERIC_CRAFTS), ...Object.values(BUILT_IN_PRESETS.bleach.crafts || {})].map(c => normalizeCraft(c));
    for (const craft of crafts) {
        for (const r of craft.recipes) {
            assert.ok(r.script && r.script.steps.length >= 2, `${craft.id}/${r.id} has steps`);
            assert.ok(craft.stages.some(st => st.stage === 'mech'), `${craft.id} plays its steps`);
            assert.equal(normalizeScript({ steps: r.script.steps }).warnings.length, 0, `${craft.id}/${r.id} steps are clean`);
        }
        for (const r of craft.recipes.filter(x => x.hidden)) {
            const picks = r.slots.filter(sl => !sl.optional).map(sl => craft.materials.find(m => (sl.materials.length ? sl.materials.includes(m.id) : sl.tags.some(t => m.tags.includes(t)))));
            const out = experiment(craft, picks, []);
            assert.equal(out.found, true, `${craft.id}/${r.id}: ${out.hint}`);
            assert.equal(out.recipe.id, r.id);
        }
    }
});
