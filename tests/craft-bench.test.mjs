/** The crafts always have something to play: their steps outlive being repaired twice and old copies, and no layout class is worn by a picture. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizePreset, presetFor, normalizeCrafts } from '../src/activity-config-core.js';
import { copyForEditing } from '../src/activity-customize-core.js';
import { BUILT_IN_PRESETS } from '../src/activity-presets.js';
import { BENCH_PLAYS, normalizeCraft } from '../src/craft/craft-core.js';

const bleach = BUILT_IN_PRESETS.bleach;
/** What the player would meet: the workbench, steps by hand, or timing. */
const playedAs = (c) => (BENCH_PLAYS.includes(c.play) ? 'bench' : c.stages.some(s => s.stage === 'mech') ? (c.recipes.every(r => r.script?.steps.length) ? 'steps' : 'EMPTY') : 'timing');
const all = (p) => Object.fromEntries(Object.entries(p.crafts).map(([id, c]) => [id, playedAs(c)]));
const WANT = { sewing: 'bench', gadgetry: 'bench', sealing: 'bench', gigai: 'bench', alchemy: 'steps', smithing: 'steps' };

test('every craft of the Bleach world is played by hand', () => { assert.deepEqual(all(presetFor({ typeId: 'bleach', builtIns: BUILT_IN_PRESETS })), WANT); });
test('and still is after being repaired twice, copied, saved and read again', () => {
    const once = normalizePreset(bleach);
    assert.deepEqual(all(normalizePreset(once)), WANT);
    const copy = JSON.parse(JSON.stringify(copyForEditing(once)));
    assert.deepEqual(all(presetFor({ presetId: copy.id, userPresets: { [copy.id]: copy } })), WANT);
});
test('a copy made before the workbench plays it, and keeps its own names, materials and recipes', () => {
    const old = JSON.parse(JSON.stringify(bleach.crafts.sewing)); delete old.play;
    old.label = 'Needlework'; old.stages = [{ stage: 'prep' }, { stage: 'tend' }, { stage: 'finish' }]; old.recipes = [{ ...old.recipes[0], name: 'Lunch Bag' }]; delete old.recipes[0].steps;
    const c = normalizeCrafts({ sewing: old }).sewing;
    assert.equal(c.play, 'sewing'); assert.equal(c.label, 'Needlework'); assert.deepEqual(c.recipes.map(r => r.name), ['Lunch Bag']); assert.equal(c.materials.length, old.materials.length);
});
test('a copy that lost its steps has them back; one with steps of its own keeps them', () => {
    const lost = { ...JSON.parse(JSON.stringify(bleach.crafts.gadgetry)), play: 'steps' }; for (const r of lost.recipes) delete r.steps;
    assert.equal(playedAs(normalizeCrafts({ gadgetry: lost }).gadgetry), 'steps');
    const mine = JSON.parse(JSON.stringify(bleach.crafts.sealing)); mine.recipes = [{ name: 'Mine', steps: [{ id: 'swirl', mech: 'stir' }] }];
    assert.equal(playedAs(normalizeCraft(mine)), 'steps');
    assert.equal(playedAs(normalizeCraft({ ...bleach.crafts.gigai, play: 'steps' })), 'steps');
});
test('a craft of somebody\'s own with hands-on stages and no steps is played with timing, not with nothing', () => {
    const c = normalizeCrafts({ knots: { id: 'knots', stages: ['mech'], materials: [{ name: 'Rope' }], recipes: [{ name: 'Knot' }] } }).knots;
    assert.equal(playedAs(c), 'timing');
});
test('no picture wears the class of the window\'s own column, whose styles squeeze it to nothing', () => {
    const dir = fileURLToPath(new URL('../modules/activities/', import.meta.url)); const css = fs.readFileSync(`${dir}activities.css`, 'utf8'); const files = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js') && f.name !== 'activity-window.js') files.push(p); } }; walk(`${dir}games`);
    const frame = [...fs.readFileSync(`${dir}activity-window.js`, 'utf8').matchAll(/el\('div', '(snpc-act-(?:stage|main|body|side))'\)/g)].map(m => m[1]);
    assert.ok(frame.includes('snpc-act-stage') && frame.length >= 4 && css.includes('.snpc-act-stage'));
    for (const f of files) for (const c of frame) assert.ok(!new RegExp(`['"\`][^'"\`]*\\b${c}(?![-\\w])[^'"\`]*['"\`]\\)`).test(fs.readFileSync(f, 'utf8').split('\n').filter(l => /el\(|className/.test(l)).join('\n')), `${path.basename(f)} makes something of class ${c}`);
});
