import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPlay, noteCooked } from '../src/activity-progress-core.js';

test('the recipe book keeps counting dishes across plays', () => {
    let stats = {};
    for (const dish of ['soup', 'soup', 'bread']) {
        stats = recordPlay(stats, 'cook', 'good');
        stats = noteCooked(stats, 'cook', dish);
    }
    assert.equal(stats.cook.plays, 3);
    assert.deepEqual(stats.cook.made, { soup: 2, bread: 1 });
});
