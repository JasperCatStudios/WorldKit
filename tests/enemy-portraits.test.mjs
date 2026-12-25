import test from 'node:test';
import assert from 'node:assert/strict';
import { expandGenericPicks } from '../src/combat-generic.js';

test('every enemy of a class fights with the class portrait', () => {
    const classes = [{ id: 'hollow', name: 'Hollow' }, { id: 'adjuchas', name: 'Adjuchas' }];
    const images = { hollow: '/user/images/world-kit/enemy-bleach-hollow_portrait_1.png' };
    const out = expandGenericPicks([{ classId: 'hollow', count: 2 }, { classId: 'adjuchas', count: 1 }], classes, { id: 'bleach' }, { imageOf: (id) => images[id] });
    assert.deepEqual(out.map(r => [r.name, r.imageUrl]), [
        ['Hollow 1', images.hollow],
        ['Hollow 2', images.hollow],
        ['Adjuchas', ''],
    ]);
    // Without imageOf nothing changes.
    assert.equal(expandGenericPicks([{ classId: 'hollow', count: 1 }], classes, { id: 'bleach' })[0].imageUrl, '');
});
