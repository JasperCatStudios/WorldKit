import test from 'node:test';
import * as E from '../src/explore-core.js';
import assert from 'node:assert/strict';
import { SIDE, MAX_HERE, normalizePlace, normalizeSet, normalizeSets, setsFor, readShared, placeName, guessSpots, safePicture, walkWay, entryOf, nearestFree, isFree, whoIsWhere, welcome, standing, spotActivity } from '../src/explore-core.js';
import { GENERIC_PRESET, GENERIC_ACTIVITIES, normalizePreset } from '../src/activity-config-core.js';
import { FIRE_EMBLEM_PRESET, BLEACH_PRESET } from '../src/activity-presets.js';

const wallAt = (x, gap) => Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (_, i) => (i === x && y !== gap ? '#' : '.')).join(''));

test('a file name makes a readable place name and says what to do there', () => {
    assert.equal(placeName('CopperKettleTavern.jpg'), 'Copper Kettle Tavern');
    assert.equal(placeName('courtyard2.png'), 'Courtyard 2');
    assert.equal(placeName('.jpg'), 'New place');
    for (const n of ['Fishingpond', 'Fishing pond', 'Lake']) assert.deepEqual(guessSpots(n).map(s => s.activity), ['fish'], n);
    for (const n of ['Inner hall', 'Barn', 'Knights hall']) assert.deepEqual(guessSpots(n), [], n);
    assert.deepEqual(guessSpots('Monasterygates').map(s => s.activity), ['missions']);
    assert.deepEqual(guessSpots('Dining hall').map(s => s.activity), ['meal', 'cook']);
});

test('a place needs only a name; what is damaged is left out', () => {
    const p = normalizePlace({ name: 'Yard', rows: ['##x', 5], doors: [{ x: 99, y: 1, to: 'a' }, { x: 1, y: 1 }, { x: 2, y: 3, to: 'Hall A' }], spots: [{ activity: 'fish' }, {}], size: 'big', picture: 'javascript:alert(1)' });
    assert.equal(p.rows.length, SIDE); assert.ok(p.rows.every(r => r.length === SIDE)); assert.equal(p.rows[0].slice(0, 4), '##..');
    assert.deepEqual(p.doors, [{ x: 2, y: 3, to: 'hall-a' }]);
    assert.deepEqual(p.spots, [{ x: null, y: null, activity: 'fish', label: '' }]);
    assert.equal(p.size, 1); assert.equal(p.picture, '');
    assert.equal(normalizePlace({}), null);
    assert.deepEqual(normalizeSet(normalizeSet({ name: 'A', places: [{ name: 'Hall' }, { name: 'Hall' }] })).places.map(q => q.id), ['hall', 'hall-2']);
});

test('pictures come from SillyTavern or the web and cannot break out of a style', () => {
    assert.ok(safePicture('/user/images/worldkit-explore/a%20b.jpg')); assert.ok(safePicture('https://x.test/a.png'));
    for (const bad of ['data:text/html,x', '/user/images/a");x', '/user/images/../../a', '/api/x']) assert.equal(safePicture(bad), '', bad);
});

test('a world has its own maps first, then those for every world', () => {
    const sets = normalizeSets({ sets: [{ name: 'All', places: [{ name: 'A' }] }, { name: 'FE', worlds: ['fe3h'], places: [{ name: 'A' }] }, { name: 'Bleach', worlds: ['bleach'], places: [{ name: 'A' }] }, { name: 'Empty', worlds: ['fe3h'] }] });
    assert.deepEqual(setsFor(sets, 'fe3h').map(s => s.name), ['FE', 'All']);
    assert.deepEqual(welcome(normalizeSet({ away: ['thales'], places: [] }), ['Thales', 'Petra']), ['Petra']);
    assert.deepEqual(setsFor(sets, '').map(s => s.name), ['All']);
    assert.equal(readShared('{').ok, false); assert.equal(readShared({ format: 'x' }).ok, false);
    assert.equal(readShared(JSON.stringify({ format: 'worldkit-explore', set: sets[1] })).set.name, 'FE');
});

test('walking goes round walls, never cuts a corner, and stops at what can be reached', () => {
    const p = normalizePlace({ name: 'x', rows: wallAt(10, 3) });
    const way = walkWay(p, { x: 5, y: 20 }, { x: 15, y: 20 });
    assert.deepEqual(way.at(-1), { x: 15, y: 20 });
    assert.ok(way.some(t => t.x === 10 && t.y === 3));
    let last = { x: 5, y: 20 };
    for (const t of way) { assert.ok(isFree(p, t.x, t.y)); assert.ok(isFree(p, t.x, last.y) && isFree(p, last.x, t.y)); assert.ok(Math.max(Math.abs(t.x - last.x), Math.abs(t.y - last.y)) === 1); last = t; }
    const shut = normalizePlace({ name: 'x', rows: wallAt(10, -1) });
    assert.equal(walkWay(shut, { x: 5, y: 5 }, { x: 15, y: 5 }).at(-1).x, 9);
    assert.deepEqual(walkWay(shut, { x: 5, y: 5 }, { x: 5, y: 5 }), []);
});

test('somebody comes in beside the door they came through, or at the start', () => {
    const p = normalizePlace({ name: 'x', doors: [{ x: 3, y: 3, to: 'hall' }], start: { x: 8, y: 9 } });
    const e = entryOf(p, 'hall'); assert.notDeepEqual(e, { x: 3, y: 3 }); assert.ok(Math.hypot(e.x - 3, e.y - 3) <= 1.5);
    assert.deepEqual(entryOf(p, 'elsewhere'), { x: 8, y: 9 });
    assert.ok(nearestFree(normalizePlace({ name: 'x', rows: Array(SIDE).fill('#'.repeat(SIDE)) }), 4, 4));
});

test('everybody is in one place at a time, the same until the time changes', () => {
    const set = normalizeSet({ name: 's', places: Array.from({ length: 12 }, (_, i) => ({ name: `P${i}`, people: i === 4 ? ['Petra'] : [] })) });
    const people = ['Petra', ...Array.from({ length: 29 }, (_, i) => `N${i}`)];
    const a = whoIsWhere(set, people, 'd1'); const all = Object.values(a).flat();
    assert.equal(all.length, 30); assert.equal(new Set(all).size, 30);
    assert.ok(Object.values(a).every(l => l.length <= MAX_HERE));
    assert.deepEqual(whoIsWhere(set, [...people].reverse(), 'd1'), a);
    assert.notDeepEqual(whoIsWhere(set, people, 'd2'), a);
    let home = 0; for (let d = 0; d < 300; d++) if (whoIsWhere(set, people, `x${d}`).p4.includes('Petra')) home++;
    assert.ok(home > 150 && home < 260, String(home));
});

test('people stand apart, where the player can get to', () => {
    const p = normalizePlace({ name: 'x', rows: wallAt(12, -1), doors: [{ x: 2, y: 2, to: 'b' }] });
    const entry = { x: 5, y: 20 };
    const out = standing(p, ['A', 'B', 'C', 'D', 'E'], 's', entry);
    assert.equal(out.length, 5);
    for (const o of out) { assert.ok(o.x < 12); assert.ok(Math.hypot(o.x - 5, o.y - 20) > 2.5); for (const q of out) if (q !== o) assert.ok(Math.hypot(o.x - q.x, o.y - q.y) >= 1); }
});

test('what is done in a place is found in every world', () => {
    const kind = (id) => GENERIC_ACTIVITIES.find(a => a.id === id)?.kind || '';
    for (const w of [GENERIC_PRESET, FIRE_EMBLEM_PRESET, BLEACH_PRESET]) {
        const acts = normalizePreset(w).activities;
        const map = acts.find(a => a.kind === 'explore');
        assert.ok(map?.solo && map.tab === 'leisure' && map.energy === 0, w.id);
        for (const id of ['fish', 'garden', 'tea', 'meal', 'cook', 'study', 'archery', 'missions']) assert.equal(spotActivity({ activity: id }, acts, kind)?.id, id, `${w.id} ${id}`);
        assert.equal(spotActivity({ activity: 'explore' }, acts, kind), null);
    }
    assert.equal(spotActivity({ activity: 'smithing' }, normalizePreset(BLEACH_PRESET).activities, kind), null, 'another craft is not smithing');
});

test('a folder of pictures is a set: its explore.json is optional, and its name says which world', () => {
    const url = (rel) => `/user/images/worldkit-kit/${rel.replace(/\//g, '--')}`;
    const bare = E.setFromPack('explore/black-clover', ['Black Bulls Base.webp', 'Fishing Pond.webp'], null, url);
    assert.deepEqual([bare.type, bare.id, bare.places.map(p => p.name)], ['bc', 'black-clover', ['Black Bulls Base', 'Fishing Pond']]);
    assert.equal(bare.places[1].spots[0].activity, 'fish');
    const raw = { id: 'gm', name: 'GM', type: 'fe', worlds: ['Mine'], places: [{ name: 'Hall', picture: 'hall.webp', about: 'Big.', seats: [{ x: 2, y: 3 }, { x: 99, y: 1 }] }, { name: 'Gone', picture: '../evil.webp' }] };
    const set = E.setFromPack('explore/fe', ['hall.webp', 'yard.webp'], raw, url);
    assert.deepEqual([set.places.map(p => p.name), set.worlds, set.places[1].picture], [['Hall', 'Gone', 'Yard'], [], '']);
    assert.deepEqual(set.places[0].seats, [{ x: 2, y: 3 }]);
    assert.deepEqual(E.normalizeSet(JSON.parse(JSON.stringify(set))), set, 'reading it again changes nothing');
    assert.equal(E.safePicture('/scripts/extensions/third-party/Worldkit-Content/explore/a%20b.webp').length > 0, true); assert.equal(E.safePicture('/scripts/extensions/third-party/../x.webp'), '');
});

test('sets for a kind of world show in it, after the ones made for the world; your own version of a kit set wins', () => {
    const s = (id, more) => E.normalizeSet({ id, name: id, places: [{ name: 'A' }], ...more });
    const all = [s('any'), s('fe', { type: 'fe' }), s('bl', { type: 'bleach' }), s('mine', { worlds: ['W'], type: 'bleach' })];
    assert.deepEqual(E.setsFor(all, 'W', 'fe').map(x => x.id), ['mine', 'fe', 'any']); assert.deepEqual(E.setsFor(all, 'Z', '').map(x => x.id), ['any']);
    const own = s('fe', { name: 'Changed' }); assert.deepEqual(E.withKit([own], [all[1], all[2], all[2]]).map(x => x.name), ['Changed', 'bl']);
});

test('the place the story means is found by name, by another name, and the most exact one wins', () => {
    const places = E.normalizeSet({ name: 'x', places: [{ name: 'Library' }, { name: 'Dining Hall', aliases: ['mess hall'] }, { name: 'Hall' }, { name: "Knights' Hall" }] }).places;
    const at = (w) => E.placeInWords(places, w)?.name || '';
    assert.equal(at('Garreg Mach Monastery - Dining Hall'), 'Dining Hall'); assert.equal(at('The Library, upper floor'), 'Library'); assert.equal(at('Library - Knights Hall'), "Knights' Hall");
    assert.equal(at('They met in the crowded mess hall at noon.'), 'Dining Hall'); assert.equal(at('A shallow river'), ''); assert.equal(at(''), ''); assert.equal(at(null), '');
});

test('whoever is in the scene is where the story is, once, and seats are used', () => {
    const set = E.normalizeSet({ name: 'x', places: [{ name: 'Yard', seats: [{ x: 5, y: 5 }, { x: 9, y: 5 }, { x: 14, y: 5 }] }, { name: 'Pond' }] });
    const people = Array.from({ length: 9 }, (_, i) => `P${i}`);
    for (let d = 0; d < 20; d++) {
        const w = E.whoIsWhere(set, people, `d${d}`, { place: 'yard', names: ['P1', 'p7'] });
        assert.ok(w.yard.includes('P1') && w.yard.includes('P7')); assert.equal(new Set(Object.values(w).flat()).size, Object.values(w).flat().length);
        const st = E.standing(set.places[0], w.yard, `d${d}`, { x: 12, y: 20 }); const sit = st.filter(p => p.sits);
        assert.equal(new Set(sit.map(p => p.x)).size, sit.length); assert.ok(sit.every(p => [5, 9, 14].includes(p.x)));
    }
    const line = E.storyLine({ user: 'Mira', place: E.normalizePlace({ name: 'Yard', about: 'A quiet yard' }), company: 'Lena', others: ['Lena', 'Tom'] });
    assert.equal(line, 'Mira and Lena have gone to: Yard. A quiet yard. Also there: Tom. The scene goes on there.');
});
