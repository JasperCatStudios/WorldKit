import test from 'node:test';
import assert from 'node:assert/strict';
import { planSync, normalizeManifest, markInserted, setEntryFlags } from '../src/vector-core.js';

test('an entry missing from one listing keeps the choice made about it', () => {
    let m = normalizeManifest({ key: 'k', entries: {} });
    const plan = planSync('cognition', m, [{ id: 'kinfact:1', text: 'Ann is Bob\'s mother.' }], { mode: 'auto' });
    m = plan.manifest;
    for (const item of plan.toInsert) markInserted(m, item);
    setEntryFlags(m, 'kinfact:1', { deleted: true });
    m = planSync('cognition', m, [], { mode: 'auto' }).manifest;      // family trees switched off
    assert.equal(m.entries['kinfact:1']?.deleted, true);
    const back = planSync('cognition', m, [{ id: 'kinfact:1', text: 'Ann is Bob\'s mother.' }], { mode: 'auto' });
    assert.equal(back.toInsert.length, 0);
});

test('an entry nobody touched is forgotten when it is gone', () => {
    const m = normalizeManifest({ key: 'k', entries: { a: { vectorized: true, chunks: [5], hash: 1 } } });
    const plan = planSync('phone', m, [], { mode: 'auto' });
    assert.equal(plan.manifest.entries.a, undefined);
    assert.deepEqual(plan.toDelete, [5]);
});

test('vectors whose delete failed are asked for again', () => {
    const m = normalizeManifest({ key: 'k', pendingDelete: [7, 8], entries: {} });
    assert.deepEqual(planSync('phone', m, [], { mode: 'auto' }).toDelete.sort(), [7, 8]);
});
