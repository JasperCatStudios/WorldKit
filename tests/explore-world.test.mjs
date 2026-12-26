import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, normalizeWorlds, kitWorldFor, resolvePins, pinPlaces, pinTowards, allPins, worldLevel, pathToPin, pinHolds, withKitLevels, LEVELS } from '../src/explore-world.js';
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

const deep = { picture: '/user/images/a.webp', pins: [{ x: 1, y: 1, name: 'Town', map: { picture: '/user/images/b.webp', pins: [{ x: 5, y: 5, name: 'School', map: { pins: [{ x: 9, y: 9, place: 'lib' }] } }, { x: 6, y: 6, place: 'yard' }] } }, { x: 2, y: 2, place: 'yard' }] };

test('a pin can hold a map: it is kept on saving, its places count, and the way to each is known', () => {
    const w = normalizeWorld(JSON.parse(JSON.stringify(normalizeWorld(deep))));
    assert.equal(w.pins[0].map.pins[0].map.pins[0].place, 'lib'); assert.equal('map' in w.pins[1], false);
    assert.deepEqual(allPins(w, locations).map(p => p.id), ['pin:town', 'yard', 'pin:school', 'lib'], 'a place on two maps counts once');
    assert.deepEqual(pathToPin(w, locations, 'lib'), ['pin:town', 'pin:school']); assert.deepEqual(pathToPin(w, locations, 'yard'), [], 'the outer map first'); assert.equal(pathToPin(w, locations, 'nowhere'), null); assert.equal(pathToPin(null, locations, 'lib'), null);
    const l = worldLevel(w, locations, ['pin:town', 'pin:school', 'gone']); assert.deepEqual([l.path, l.names, l.map.pins.length], [['pin:town', 'pin:school'], ['Town', 'School'], 1]);
    assert.deepEqual(pinHolds(resolvePins(w, locations)[0], locations), ['pin:town', 'pin:school', 'yard', 'lib']);
});

test('maps inside maps end somewhere', () => {
    let m = { pins: [{ x: 1, y: 1, name: 'end' }] }; for (let i = 0; i < 12; i++) m = { pins: [{ x: 1, y: 1, name: `m${i}`, map: m }] };
    let n = 0; for (let w = normalizeWorld(m); w; w = w.pins[0].map) n++;
    assert.equal(n, LEVELS + 1);
});

test('the kit: a pin names the map inside it, and a circle of maps stops', () => {
    const list = { maps: [{ name: 'Land', picture: 'l.webp', pins: [{ x: 1, y: 1, name: 'T', map: 'Town' }, { x: 2, y: 2, name: 'U', map: 'Unknown' }] }, { name: 'Town', picture: 't.webp', pins: [{ x: 3, y: 3, name: 'Out', map: 'Land' }] }] };
    const got = withKitLevels(list, list.maps[0]);
    assert.equal(got.pins[0].map.picture, 't.webp'); assert.equal('map' in got.pins[0].map.pins[0], false); assert.equal('map' in got.pins[1], false); assert.equal(list.maps[0].pins[0].map, 'Town', 'the list stays as it was');
    assert.equal(withKitLevels(list, null), null);
});
