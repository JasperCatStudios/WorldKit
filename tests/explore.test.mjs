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
        assert.ok(!acts.some(a => a.kind === 'explore' || a.id === 'explore'), `${w.id}: Explore is no activity`);
        assert.ok(!normalizePreset({ ...w, activities: [...w.activities, { id: 'explore', label: 'Explore', kind: 'explore' }] }).activities.some(a => a.id === 'explore'), 'a tile kept from before is let go');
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

test('sets for a kind of world show in it, after the ones made for the world', () => {
    const s = (id, more) => E.normalizeSet({ id, name: id, places: [{ name: 'A' }], ...more });
    const all = [s('any'), s('fe', { type: 'fe' }), s('bl', { type: 'bleach' }), s('mine', { worlds: ['W'], type: 'bleach' })];
    assert.deepEqual(E.setsFor(all, 'W', 'fe').map(x => x.id), ['mine', 'fe', 'any']); assert.deepEqual(E.setsFor(all, 'Z', '').map(x => x.id), ['any']);
});

test('the place the story means is found by name, by another name, and the most exact one wins', () => {
    const places = E.normalizeSet({ name: 'x', places: [{ name: 'Library' }, { name: 'Dining Hall', aliases: ['mess hall'] }, { name: 'Hall' }, { name: "Knights' Hall" }] }).places;
    const at = (w) => E.placeInWords(places, w)?.name || '';
    assert.equal(at('Garreg Mach Monastery - Dining Hall'), 'Dining Hall'); assert.equal(at('The Library, upper floor'), 'Library'); assert.equal(at('Library - Knights Hall'), "Knights' Hall");
    assert.equal(at('They met in the crowded mess hall at noon.'), 'Dining Hall'); assert.equal(at('A shallow river'), ''); assert.equal(at(''), ''); assert.equal(at(null), '');
});

test('whoever is in the scene is where the story is, once', () => {
    const set = E.normalizeSet({ name: 'x', places: [{ name: 'Yard', seats: [{ x: 5, y: 5 }, { x: 9, y: 5 }, { x: 14, y: 5 }] }, { name: 'Pond' }] });
    const people = Array.from({ length: 9 }, (_, i) => `P${i}`);
    for (let d = 0; d < 20; d++) {
        const w = E.whoIsWhere(set, people, `d${d}`, { place: 'yard', names: ['P1', 'p7'] });
        assert.ok(w.yard.includes('P1') && w.yard.includes('P7')); assert.equal(new Set(Object.values(w).flat()).size, Object.values(w).flat().length);
    }
});

/* ---- Explore inside Scene: maps of Scene places, seats, parts in front, what people do ---- */
import { normalizeMaps, migrateSets, mapsFor, seatPeople, nearestSeat, freeSeats, busyPeople } from '../src/explore-core.js';

test('a place keeps its seats, its parts in front of people and whether it is under a roof', () => {
    const p = normalizePlace({ name: 'Classroom', seats: [{ x: 3, y: 4 }, { x: 3, y: 4 }, { x: 99, y: 1 }], fronts: [{ x: 22, y: 1, w: 9, h: 2 }, { x: 'a', y: 1 }], indoors: true });
    assert.deepEqual(p.seats, [{ x: 3, y: 4 }]);
    assert.deepEqual(p.fronts, [{ x: 22, y: 1, w: 2, h: 2 }]);
    assert.equal(p.indoors, true);
    assert.equal(normalizePlace({ name: 'Yard' }).indoors, false);
});

test('the old sets move onto Scene places: by name, or onto new ones, with their doors', () => {
    const sets = normalizeSets({ sets: [{ name: 'FE', worlds: ['FE'], away: ['Thales'], places: [{ name: 'Courtyard', doors: [{ x: 1, y: 1, to: 'library' }] }, { name: 'Library', doors: [{ x: 2, y: 2, to: 'courtyard' }] }] }] });
    const known = { courtyard: 'garreg-courtyard' }; const made = [];
    const out = migrateSets(sets, { find: (n) => known[n.toLowerCase()] || null, add: (n, w) => { made.push([n, w]); return `new-${n.toLowerCase()}`; } });
    assert.deepEqual(made, [['Library', 'FE']]);
    assert.deepEqual(Object.keys(out.maps).sort(), ['garreg-courtyard', 'new-library']);
    assert.equal(out.maps['garreg-courtyard'].doors[0].to, 'new-library');
    assert.equal(out.maps['new-library'].doors[0].to, 'garreg-courtyard');
    assert.deepEqual(out.away, { FE: ['Thales'] });
    const back = normalizeMaps(out);
    assert.equal(back.maps['new-library'].id, 'new-library');
});

test('the maps of a world are its Scene places that have one, named as the Scene names them', () => {
    const store = normalizeMaps({ maps: { a: { name: 'old name', doors: [{ x: 1, y: 1, to: 'b' }, { x: 2, y: 2, to: 'gone' }] }, b: { name: 'B' }, c: { name: 'C' } }, away: { FE: ['Thales'], '': ['Nobody'] } });
    const locations = [{ id: 'a', name: 'Courtyard', world: 'FE' }, { id: 'b', name: 'Library', world: '' }, { id: 'c', name: 'Seireitei', world: 'Bleach' }];
    const set = mapsFor(store, locations, 'FE');
    assert.deepEqual(set.places.map(p => p.name), ['Courtyard', 'Library']);
    assert.deepEqual(set.places[0].doors.map(d => d.to), ['b']);
    assert.deepEqual(set.away, ['Thales', 'Nobody']);
});

test('about half sit, one to a seat; the nearest free seat is found', () => {
    const place = normalizePlace({ name: 'Hall', seats: [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 10, y: 15 }] });
    const people = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, i) => ({ name, x: i + 2, y: 20 }));
    const out = seatPeople(place, people, 'seed');
    const sat = out.filter(p => p.sitting);
    assert.ok(sat.length <= 3);
    assert.equal(new Set(sat.map(p => `${p.x},${p.y}`)).size, sat.length);
    assert.deepEqual(seatPeople(place, people, 'seed'), out, 'the same draw gives the same answer');
    assert.deepEqual(nearestSeat(place, { x: 14, y: 6 }), { x: 15, y: 5 });
    assert.equal(freeSeats(place, [{ x: 5, y: 5 }]).length, 2);
    assert.equal(nearestSeat(normalizePlace({ name: 'Empty' }), { x: 1, y: 1 }), null);
});

test('people are busy at the things to do, or together, and nobody lands on another', () => {
    const place = normalizePlace({ name: 'Armory', spots: [{ x: 20, y: 4, activity: 'smithing' }, { x: 4, y: 4, activity: 'archery' }] });
    const people = ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ name, x: 6 + i * 3, y: 15 }));
    for (const seed of ['one', 'two', 'three', 'four']) {
        const out = busyPeople(place, people, place.spots, seed);
        assert.equal(out.length, 5);
        assert.equal(new Set(out.map(p => `${p.x},${p.y}`)).size, 5, `${seed}: one tile each`);
        for (const p of out.filter(q => q.with)) assert.equal(out.find(q => q.name === p.with).with, p.name);
        for (const p of out.filter(q => q.doing)) assert.ok(Math.hypot(p.x - place.spots.find(s => s.activity === p.doing).x, p.y - place.spots.find(s => s.activity === p.doing).y) < 3);
    }
    const sitter = busyPeople(place, [{ name: 'S', x: 2, y: 2, sitting: true }], place.spots, 'x');
    assert.deepEqual(sitter[0], { name: 'S', x: 2, y: 2, sitting: true, doing: '', with: '' });
});

test('the maps of the Content Kit join the Scene places of their name, and stand on their own where the Scene has none', () => {
    const pack = E.normalizeSet({ id: 'gm', name: 'GM', type: 'fe', away: ['Thales'], places: [
        { name: 'Dining Hall', about: 'Long tables.', aliases: ['mess hall'], doors: [{ x: 1, y: 1, to: 'courtyard' }, { x: 3, y: 1, to: 'pond' }] },
        { name: 'Courtyard', about: 'A fountain.', aliases: ['cloister'] }, { name: 'Pond', doors: [{ x: 2, y: 2, to: 'dining-hall' }] }] });
    const locations = [{ id: 'mess', name: 'Mess Hall', world: 'W', aliases: [] }, { id: 'yard', name: 'The Courtyard', world: '', aliases: [] }, { id: 'far', name: 'Pond', world: 'Other', aliases: [] }];
    const own = normalizeMaps({ maps: { yard: { name: 'Courtyard', picture: '/user/images/mine.jpg', doors: [{ x: 5, y: 5, to: 'kit-gm-pond' }] } }, away: { W: ['Nemesis'] } });
    const before = JSON.stringify([own, locations]);
    const all = E.withKitMaps(own, locations, [pack, pack], 'W');
    assert.equal(JSON.stringify([own, locations]), before, 'nothing of yours is changed');
    assert.deepEqual([...all.kit].sort(), ['kit-gm-pond', 'mess']);
    assert.deepEqual(all.locations.map(l => l.id), ['mess', 'yard', 'far', 'kit-gm-pond'], 'only the unknown place is new, and once');
    assert.deepEqual(all.store.maps.mess.doors.map(d => d.to), ['yard', 'kit-gm-pond'], 'doors lead to the Scene places');
    assert.deepEqual([all.store.maps.yard.picture, all.store.maps.yard.about, all.store.maps.yard.aliases], ['/user/images/mine.jpg', 'A fountain.', ['cloister']], 'your map wins and borrows the words');
    assert.deepEqual(all.store.away.W, ['Nemesis', 'Thales']);
    const set = mapsFor(all.store, all.locations, 'W');
    assert.equal(E.placeInWords(set.places, 'Garreg Mach - Pond').id, 'kit-gm-pond');
    // Made yours, the place has an id of its own; doors that spoke of the kit's place lead there.
    const later = E.withKitMaps(normalizeMaps({ maps: { ...own.maps, pond: { name: 'Pond' } } }), [...locations, { id: 'pond', name: 'Pond', world: 'W', aliases: [] }], [pack], 'W');
    assert.equal(later.store.maps.yard.doors[0].to, 'pond'); assert.equal(later.kit.has('pond'), false);
    // The seats of the kit fit the same picture only, and never replace your own.
    const seated = E.normalizeSet({ id: 'gm', name: 'Garreg Mach', places: [{ name: 'Library', picture: '/user/files/worldkit-kit/explore__gm__library.webp', seats: [{ x: 4, y: 4 }] }] });
    const seatsWith = (picture, seats = []) => E.withKitMaps(normalizeMaps({ maps: { lib: { name: 'Library', picture, seats } } }), [{ id: 'lib', name: 'Library', world: '', aliases: [] }], [seated], '').store.maps.lib.seats.map(q => q.x);
    assert.deepEqual([seatsWith('/user/images/x/garreg-mach-library.jpg'), seatsWith('/user/images/x/library-mf3k2.jpg'), seatsWith('/user/images/x/garreg-mach-library.jpg', [{ x: 9, y: 9 }]), seatsWith('')], [[4], [], [9], []]);
    assert.deepEqual(E.withKitMaps(own, locations, [], 'W').store, { maps: own.maps, away: own.away });
});
