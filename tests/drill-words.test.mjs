import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_DRILLS, isSpar } from '../src/drill-presets.js';
import { describeMoveRun } from '../src/activity-drill-moves-core.js';

test('only fighting drills end in a spar: tending the wounded, riding and cooking do not', () => {
    const all = Object.values(WORLD_DRILLS).flatMap(w => Object.values(w));
    for (const d of all) if (/Triage|Relief|Kitchen|Riding|Orders|Bow|Rifle|Signals/.test(d.label)) assert.equal(isSpar(d), false, d.label);
    assert.ok(all.some(d => d.id === 'close') && isSpar({ id: 'close' }));
    // A drill with a game of its own has no last rounds.
    for (const d of all) if (d.game || d.range) assert.equal(isSpar(d), false, d.label);
    assert.equal(isSpar(null), false);
    const s = { results: ['good'], points: 9, bestCombo: 1, spar: { rolls: ['good'], mine: 5, theirs: 3 } };
    assert.match(describeMoveRun(s, 'patient', false), /side by side/); assert.doesNotMatch(describeMoveRun(s, 'patient', false), /spar/); assert.match(describeMoveRun(s), /winning the spar/);
});
