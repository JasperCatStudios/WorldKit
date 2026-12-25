import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, normalizeWorlds, kitWorldFor, resolvePins, pinPlaces, pinTowards } from '../src/explore-world.js';
import { normalizeMaps, normalizeSet, whoIsWhere } from '../src/explore-core.js';

const locations = [{ id: 'lib', name: 'Library', aliases: [{ pattern: 'reading room', isRegex: false }] }, { id: 'yard', name: 'Courtyard', aliases: [] }];

test('a world map keeps good pins and drops what is not one', () => {
    const w = normalizeWorld({ picture: '/user/images/worldkit-explore/w.jpg', pins: [{ x: 10.04, y: 200, name: 'Library' }, { x: 'a', y: 1, name: 'No' }, { x: 1, y: 1 }, null, { x: 5, y: 5, place: 'yard' }] });
    assert.deepEqual(w.pins, [{ x: 10, y: 100, place: '', name: 'Library' }, { x: 5, y: 5, place: 'yard', name: '' }]);
    assert.equal(normalizeWorld({ picture: 'javascript:alert(1)' }).picture, '', 'only pictures of this SillyTavern or the web');
    assert.equal(normalizeWorld(null), null);
    assert.deepEqual(Object.keys(normalizeWorlds({ A: { pins: [] }, B: 4 })), ['A']);
});

test('the saved maps and a shared set carry the world map', () => {
    assert.equal(normalizeMaps({ maps: {}, worlds: { X: { pins: [{ x: 1, y: 2, name: 'Pier' }] } } }).worlds.X.pins[0].name, 'Pier');
    assert.deepEqual(normalizeMaps({}).worlds, {});
    assert.equal(normalizeSet({ places: [], world: { pins: [{ x: 1, y: 2, name: 'Pier' }] } }).world.pins.length, 1);
    assert.equal('world' in normalizeSet({ places: [] }), false);
});

test('pins find their place by id, name or another name; the rest keep their own name', () => {
    const pins = resolvePins({ pins: [{ x: 1, y: 1, place: 'yard', name: 'Old name' }, { x: 2, y: 2, place: '', name: 'Reading Room' }, { x: 3, y: 3, place: 'lib', name: '' }, { x: 4, y: 4, place: 'gone', name: 'Pier' }, { x: 5, y: 5, place: 'gone', name: '' }] }, locations);
    assert.deepEqual(pins.map(p => [p.id, p.name]), [['yard', 'Courtyard'], ['lib', 'Library'], ['pin:pier', 'Pier']]);
    assert.deepEqual(pinPlaces(pins, [{ id: 'lib' }]).map(p => p.id), ['yard', 'pin:pier']);
});

test('people are at pinned places without a room map too, each in one place', () => {
    const places = pinPlaces(resolvePins({ pins: [{ x: 1, y: 1, name: 'Pier' }, { x: 9, y: 9, name: 'School' }] }, []), []);
    const at = whoIsWhere({ places }, ['A', 'B', 'C', 'D'], 'day');
    assert.deepEqual(Object.values(at).flat().sort(), ['A', 'B', 'C', 'D']);
});

test('the kit: a map that names the world comes before one for its rules', () => {
    const maps = [{ name: 'fe', type: 'fe', picture: 'a.webp' }, { name: 'mine', type: 'fe', worlds: ['War'], picture: 'b.webp' }, { name: 'bad', type: 'bleach', picture: '../x.webp' }];
    assert.equal(kitWorldFor({ maps }, 'War', 'fe').name, 'mine'); assert.equal(kitWorldFor({ maps }, 'Academy', 'fe').name, 'fe');
    assert.equal(kitWorldFor({ maps }, '', 'bleach'), null); assert.equal(kitWorldFor(null, '', ''), null);
});

test('the arrow keys go to the next pin that way', () => {
    const pins = [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 60, y: 52 }, { id: 'c', x: 90, y: 50 }, { id: 'd', x: 50, y: 10 }];
    assert.equal(pinTowards(pins, pins[0], 1, 0).id, 'b'); assert.equal(pinTowards(pins, pins[0], 0, -1).id, 'd'); assert.equal(pinTowards(pins, pins[0], -1, 0), null);
});
