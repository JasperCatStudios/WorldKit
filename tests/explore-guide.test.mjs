import test from 'node:test';
import assert from 'node:assert/strict';
import { placesFromText, guideMaps } from '../src/explore-guide.js';
import { LEVELS } from '../src/explore-world.js';

const maps = (text) => guideMaps(placesFromText(text)).map(m => [m.inside, ...m.names].join('>'));

test('places from text: a dash, spaces or a tab put a place inside the one above', () => {
    assert.deepEqual(maps('City\n- Market\n-- Fish Stall\nForest'), ['>City>Forest', 'City>Market', 'Market>Fish Stall']);
    assert.deepEqual(maps('City\r\n  Market\r\n    Fish Stall\r\nForest'), ['>City>Forest', 'City>Market', 'Market>Fish Stall']);
    assert.deepEqual(maps('City\n\tMarket'), ['>City', 'City>Market']);
    assert.deepEqual(maps('- City\n  - Market\n- Forest'), ['>City>Forest', 'City>Market']);
});

test('a plain list with dashes is not inside anything; names with a dash, doubles and empty lines are fine', () => {
    assert.deepEqual(maps('- City\n- Forest'), ['>City>Forest']);
    assert.deepEqual(maps('Saint-Denis\n\n  \nsaint-denis\n* Forest'), ['>Saint-Denis>Forest'].map(x => x.replace('>Forest', '')).concat('Saint-Denis>Forest'));
    assert.deepEqual(maps(''), []); assert.deepEqual(maps(null), []); assert.deepEqual(maps('--'), []);
});

test('no deeper than maps can go', () => {
    const deep = guideMaps(placesFromText(Array.from({ length: 9 }, (_, i) => `${'-'.repeat(i)}p${i}`).join('\n')));
    assert.equal(deep.length, LEVELS + 1); assert.equal(deep.flatMap(m => m.names).length, 9, 'none is lost');
});
