import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_DRILLS } from '../src/drill-presets.js';
import { normalizeDrill, drillSkills, drillsForSkill, DRILL_MECHANICS } from '../src/activity-drill-core.js';
import { examPlan } from '../src/activity-exam-core.js';
import { presetFor, normalizePreset } from '../src/activity-config-core.js';
import { BUILT_IN_PRESETS } from '../src/activity-presets.js';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';

const presetOf = (typeId, more = {}) => presetFor({ typeId, builtIns: BUILT_IN_PRESETS, ...more });

test('every skill of every built-in world has a drill of its own, and nothing is lost in reading it', () => {
    for (const [id, type] of Object.entries(BUILTIN_TYPES)) {
        const drills = presetOf(id).drills;
        for (const p of type.proficiencies) assert.ok(drillsForSkill(drills, p.id).every(d => drillSkills(drills[d]).includes(p.id)), `${id}: ${p.id}`);
        for (const d of Object.values(WORLD_DRILLS[id])) {
            for (const p of drillSkills(d)) assert.ok(type.proficiencies.some(q => q.id === p), `${id}: ${d.id} trains ${p}, which is no skill`);
            assert.equal(new Set(d.moves).size, d.moves.length); assert.ok(d.moves.every(m => DRILL_MECHANICS.includes(m)), d.id);
            const n = normalizeDrill(d); for (const k of ['id', 'label', 'blurb', 'prof', 'mechanic', 'rounds']) assert.equal(n[k], d[k], `${d.id} ${k}`);
            assert.deepEqual(n.terms, d.terms, d.id); assert.deepEqual(n.moves, d.moves);
        }
        assert.ok(presetOf(id).activities.some(a => a.kind === 'drill' && a.drill === 'skills'), id);
    }
});

test('an exam only sets drills of its skill, with moves that fit, at every tier', () => {
    for (const [id, type] of Object.entries(BUILTIN_TYPES)) {
        const preset = presetOf(id);
        for (const p of type.proficiencies) for (let tier = 0; tier < 4; tier++) {
            const plan = examPlan(preset, { tier }, drillsForSkill(preset.drills, p.id), preset.drills);
            assert.ok(plan.length >= 2, `${id} ${p.id}`);
            for (const [i, test] of plan.entries()) {
                assert.ok(drillSkills(preset.drills[test.drill]).includes(p.id));
                assert.ok(preset.drills[test.drill].moves.includes(test.mechanic), `${id} ${p.id} ${test.mechanic}`);
                if (i) assert.notDeepEqual([test.mechanic, test.twist], [plan[i - 1].mechanic, plan[i - 1].twist]);
            }
        }
    }
    const sword = presetOf('fe'); assert.equal(examPlan(sword, { tier: 0 }, drillsForSkill(sword.drills, 'sword'), sword.drills)[0].mechanic, 'swipe');
});

test('a skill nobody made a drill for gets the neutral ones; a drill of your own goes before the built-in one', () => {
    assert.deepEqual(drillsForSkill(presetOf('').drills, 'dancing'), ['target', 'moving']);
    const own = presetOf('fe', { presetId: 'mine', userPresets: { mine: { id: 'mine', name: 'Mine', world: 'fe', drills: { sword: { label: 'My sword', mechanic: 'beat', prof: 'sword' } } } } });
    assert.equal(own.drills.sword.label, 'My sword'); assert.equal(own.drills.faith.label, 'Triage');
});

test('nothing is "coming soon": an old mark on a tile that works is dropped, an unknown kind stays unavailable', () => {
    const p = normalizePreset({ id: 'x', name: 'X', activities: [{ id: 'fish', kind: 'harvest', soon: true }, { id: 'z', kind: 'zorp' }] });
    assert.equal(p.activities[0].soon, undefined); assert.equal(p.activities[1].unsupported, true);
});
