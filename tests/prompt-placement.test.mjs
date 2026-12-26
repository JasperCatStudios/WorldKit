import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACED_BLOCKS, PLACEMENT_LAYOUTS, OWN_LAYOUT, layoutById, layoutOf, depthWords } from '../src/prompt-placement-core.js';
import { COGNITION_DEFAULTS } from '../src/cognition-settings-core.js';
import { normalizeLikesSettings } from '../src/likes-core.js';
import { INJECT_DEFAULTS } from '../src/rivalry-inject-core.js';
import { normalizeVectorSettings } from '../src/vector-core.js';

test('every layout places every block, and is recognised again', () => {
    for (const l of PLACEMENT_LAYOUTS) {
        assert.deepEqual(Object.keys(l.depths).sort(), PLACED_BLOCKS.map(b => b.id).sort());
        assert.equal(layoutOf({ ...l.depths }), l.id);
    }
});

test('Close is what a new install has, so nobody is moved by the update', () => {
    const d = layoutById('close').depths;
    assert.equal(d.cognition, COGNITION_DEFAULTS.inject.depth);
    assert.equal(d.likes, normalizeLikesSettings({}).depth);
    assert.equal(d.history, INJECT_DEFAULTS.depth);
    assert.equal(d.talks, normalizeVectorSettings({}).injectDepth);
});

test('one block set by hand makes it My own', () => {
    assert.equal(layoutOf({ ...layoutById('balanced').depths, vitals: 7 }), OWN_LAYOUT);
    assert.equal(layoutOf(null), OWN_LAYOUT);
});

test('depths in words', () => {
    assert.equal(depthWords(0), 'after your newest message');
    assert.equal(depthWords(1), 'right before your newest message');
    assert.equal(depthWords(4), '4 messages back');
});
