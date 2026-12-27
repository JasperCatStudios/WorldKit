import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStartPlace, startPlaceForExport, startChoices, searchChoices, findStart, startsOf, currentPlaces, knownPlaces, startLines, startsNote, withoutEchoes, speaksOf } from '../src/start-place-core.js';
import { EXPLORE_PLACES_SYSTEM, explorePlacesSystem, explorePlacesPrompt, lastPlaces, PLACES_KEY } from '../src/npc-locations-core.js';
import { whoIsWhere, placeInWords, MAX_HERE } from '../src/explore-core.js';

const loc = (id, name, more = {}) => ({ id, name, world: '', parentId: '', aliases: [], background: '', ...more });
const place = (id, name, aliases = []) => ({ id, name, aliases, people: [] });
const reply = (text) => ({ is_user: false, mes: 'x', swipe_id: 0, extra: { [PLACES_KEY]: { 0: { text, at: 1 } } } });
const L = (name, said) => `- ${name} | Location: ${said}`;

const locations = [loc('port', 'Port Alder'), loc('inn', 'Harbour Inn', { parentId: 'port', aliases: [{ pattern: 'the Gull', isRegex: false }, { pattern: 'inn.*', isRegex: true }] }), loc('library', 'Library', { parentId: 'port' }), loc('elsewhere', 'Moon Gate', { world: 'Other' })];
const worldMap = { picture: '', pins: [{ x: 1, y: 1, place: '', name: 'Northreach', map: { picture: '', pins: [{ x: 5, y: 5, place: '', name: 'Kennels' }, { x: 9, y: 9, place: '', name: 'Old Mill', map: { picture: '', pins: [{ x: 2, y: 2, place: '', name: 'Cellar' }] } }] } }, { x: 50, y: 50, place: '', name: 'Southreach', map: { picture: '', pins: [{ x: 5, y: 5, place: 'south-dorm', name: 'Dormitory' }] } }] };
const all = [...locations, loc('south-dorm', 'Dormitory')];
const mapped = [place('library', 'Library'), place('pin:northreach', 'Northreach'), place('pin:cellar', 'Cellar'), place('pin:old mill', 'Old Mill'), place('south-dorm', 'Dormitory')];
const choices = startChoices({ places: mapped, locations: all, worldMap, world: 'Mine' });
const byId = (id) => choices.find(c => c.id === id);

test('every place of this world can be picked, with what it lies in, also on maps inside maps and on no map', () => {
    assert.equal(byId('library').inside, 'Port Alder');
    assert.equal(byId('pin:cellar').inside, 'Northreach / Old Mill');
    assert.equal(byId('south-dorm').inside, 'Southreach');
    assert.deepEqual([byId('inn').mapped, byId('library').mapped], [false, true]);
    assert.deepEqual(byId('inn').aliases, ['the Gull'], 'a pattern is no name');
    assert.equal(byId('elsewhere'), undefined, 'a place of another world is not offered');
    assert.deepEqual(startChoices({}), []);
});

test('the search finds a place by its name, another name or what it lies in, names first', () => {
    const names = (q) => searchChoices(choices, q).map(c => c.name);
    assert.deepEqual(names('gull'), ['Harbour Inn']);
    assert.deepEqual(names('northreach'), ['Northreach', 'Cellar', 'Old Mill']);
    assert.deepEqual(names('mill cellar'), ['Cellar']);
    assert.deepEqual(names('nothing'), []);
    assert.equal(names('  ').length, choices.length);
    assert.deepEqual(searchChoices([{ name: '図書館', aliases: [], inside: '' }], '図書').length, 1);
});

test('the field is repaired, old cards have none, and a file carries names only', () => {
    for (const bad of [undefined, null, {}, [], { id: 'x' }, 5, '  ']) assert.equal(normalizeStartPlace(bad), null);
    assert.deepEqual(normalizeStartPlace('Library'), { id: '', name: 'Library', inside: '' });
    assert.deepEqual(startPlaceForExport({ id: 'library', name: 'Library', inside: 'Port Alder' }), { startPlace: { name: 'Library', inside: 'Port Alder' } });
    assert.deepEqual(startPlaceForExport(null), {});
});

test('a place is found when renamed, made again, or named in a file; not when gone or when several have the name', () => {
    assert.equal(findStart({ id: 'library', name: 'Old Reading Room' }, choices).place.id, 'library', 'renamed: the id finds it');
    assert.equal(findStart({ id: 'library-9', name: 'the library' }, choices).place.id, 'library', 'made again: the name finds it');
    assert.equal(findStart('The Gull', choices).place.id, 'inn');
    assert.deepEqual(findStart('Sunken Temple', choices), { place: null, why: 'gone' });
    const two = [...choices, { id: 'north-dorm', name: 'Dormitory', aliases: [], inside: 'Northreach', mapped: true }];
    assert.deepEqual(findStart('Dormitory', two), { place: null, why: 'several' });
    assert.equal(findStart({ name: 'Dormitory', inside: 'Northreach' }, two).place.id, 'north-dorm');
    assert.deepEqual(findStart('図書館', [{ id: 'a', name: '図書館', aliases: [], inside: '' }, { id: 'b', name: '食堂', aliases: [], inside: '' }]).place?.id, 'a', 'a name with no Latin letters');
    assert.deepEqual(findStart(null, choices), { place: null, why: '' });
});

const people = ['Mira', 'Tobin', 'Ansel (Guild)', 'Ansel (Watch)', 'Sefa'];
const starts = startsOf([
    { name: 'Mira', card: { startPlace: { id: 'library', name: 'Library' } } },
    { name: 'Ansel (Guild)', card: { startPlace: { id: 'inn', name: 'Harbour Inn' } } },
    { name: 'Ansel (Watch)', card: { startPlace: { id: 'pin:cellar', name: 'Cellar' } } },
    { name: 'Sefa', card: { startPlace: { id: 'x', name: 'Gone Place' } } },
    { name: 'Tobin', card: {} }, { name: 'Nobody', card: null },
], choices);
const findPlace = (w) => placeInWords(mapped, w);

test('two people of one name start in their own places; a place that is gone counts for nobody', () => {
    assert.deepEqual(Object.keys(starts), ['Mira', 'Ansel (Guild)', 'Ansel (Watch)']);
    assert.deepEqual([starts['Ansel (Guild)'].id, starts['Ansel (Watch)'].id], ['inn', 'pin:cellar']);
});

test('the story wins once it has placed somebody, also when a later reading lost them or says Unknown', () => {
    assert.deepEqual(currentPlaces([], 0, people, starts), { text: '', starting: ['Mira', 'Ansel (Guild)', 'Ansel (Watch)'] });
    const chat = [reply(L('Mira', 'Unknown')), reply(`${L('Mira', 'Old Mill, resting')}\n${L('Tobin', 'Library, reading')}`), reply(`${L('Mira', 'Unknown')}\n${L('Tobin', 'Unknown')}`)];
    assert.deepEqual(currentPlaces(chat, 1, people, starts), { text: '', starting: ['Mira', 'Ansel (Guild)', 'Ansel (Watch)'] }, 'Unknown with nothing before it');
    const later = currentPlaces(chat, 3, people, starts);
    assert.equal(later.text, `${L('Tobin', 'Unknown')}\n${L('Mira', 'Old Mill, resting')}`, 'somebody without a starting place is left as read');
    assert.ok(!later.starting.includes('Mira'));
    const lost = [reply(L('Mira', 'Off this map, at sea')), reply(L('Tobin', 'Library'))];
    assert.match(currentPlaces(lost, 2, people, starts).text, /Mira \| Location: Off this map, at sea/);
    assert.deepEqual(currentPlaces(lost, 0, people, starts).starting.length, 3, 'going back in the chat goes back to the start');
    assert.equal(currentPlaces(chat, 3, people, {}).text, lastPlaces(chat, 3), 'nobody has one: as read, letter for letter');
});

test('the map: at the starting place, never drawn about, also when it is full; off the maps when none shows it', () => {
    const set = { places: mapped };
    for (let d = 0; d < 40; d++) {
        const at = whoIsWhere(set, people, `d${d}`, null, knownPlaces({ chat: [], people, starts, findPlace }));
        assert.ok(at.library.includes('Mira')); assert.ok(at['pin:cellar'].includes('Ansel (Watch)'));
        assert.ok(!Object.values(at).flat().includes('Ansel (Guild)'), 'the inn is on no map');
    }
    const many = Array.from({ length: 30 }, (_, i) => `P${i}`);
    const crowd = Object.fromEntries(many.map(n => [n, starts.Mira]));
    assert.equal(whoIsWhere(set, many, 's', null, knownPlaces({ chat: [], people: many, starts: crowd, findPlace })).library.length, 30);
    const scene = whoIsWhere(set, people, 's', { place: 'pin:northreach', names: ['Mira'] }, knownPlaces({ chat: [], people, starts, findPlace }));
    assert.ok(scene['pin:northreach'].includes('Mira') && !scene.library.includes('Mira'), 'the scene comes first');
    const k = knownPlaces({ chat: [], people, starts, findPlace });
    assert.equal(k['Ansel (Guild)'].said, 'Off this map, Harbour Inn');
    assert.equal(k.Tobin, undefined);
    assert.ok(MAX_HERE < 30);
});

test('the map: what the story said wins, and with the tracking off only the starting places count', () => {
    const chat = [reply(`${L('Mira', 'Old Mill, resting')}\n${L('Ansel (Watch)', 'Off this map, at sea')}`)];
    const k = knownPlaces({ chat, people, starts, findPlace });
    assert.deepEqual([k.Mira.where, k.Mira.doing, k['Ansel (Watch)'].off], ['pin:old mill', 'resting', true]);
    assert.equal(knownPlaces({ chat, people, starts, findPlace, tracking: false }).Mira.where, 'library');
    const plain = knownPlaces({ chat: [reply(L('Tobin', 'Library'))], people, starts: {}, findPlace });
    assert.deepEqual(plain, { Tobin: { where: 'library', off: false, unknown: false, doing: '', said: 'Library' } }, 'without starting places it is the reading itself');
});

test('of two places with one name, the one somebody starts in is the one meant', () => {
    const twins = [place('d1', 'Dormitory'), place('d2', 'Dormitory')];
    const list = [{ ...twins[0], inside: 'Northreach', mapped: true }, { ...twins[1], inside: 'Southreach', mapped: true }];
    const s = startsOf([{ name: 'Mira', card: { startPlace: { id: 'd2', name: 'Dormitory' } } }], list);
    assert.equal(s.Mira.words, 'Dormitory (in Southreach)');
    const k = knownPlaces({ chat: [reply(`${L('Mira', 'Dormitory, asleep')}\n${L('Tobin', 'Dormitory')}`)], people, starts: s, findPlace: (w) => placeInWords(twins, w) });
    assert.deepEqual([k.Mira.where, k.Tobin.where], ['d2', 'd1']);
});

test('the request and the story hear the same places, grouped; without any the words are as before', () => {
    const { starting } = currentPlaces([], 0, people, starts);
    const lines = startLines(starting, { ...starts, 'Ansel (Watch)': starts.Mira });
    assert.equal(lines, '- Library: Mira, Ansel (Watch)\n- Harbour Inn: Ansel (Guild)');
    const user = explorePlacesPrompt({ places: [], people, starting: lines, latest: 'Hello.' });
    assert.match(user, /PREVIOUS LOCATIONS:\n\(none yet[^\n]*\n\nSTARTING PLACES \(not placed by the story yet\):\n- Library: Mira/);
    assert.doesNotMatch(explorePlacesPrompt({ places: [], people, latest: 'Hello.' }), /STARTING/);
    const system = explorePlacesSystem(lines);
    assert.match(system, /never placed\.\n- STARTING PLACES says[\s\S]+\n\nTEMPLATE\n<details>/);
    assert.equal(explorePlacesSystem(''), EXPLORE_PLACES_SYSTEM);
    assert.match(startsNote(starting, starts), /^### STARTING PLACES[^\n]*\n- Library: Mira\n/);
    assert.equal(startsNote([], starts), '');
});

test('a reading that only says a starting place back is not kept, unless the person was spoken of', () => {
    const read = [L('Mira', 'Library, reading'), L('Tobin', 'Library, asleep'), L('Ansel (Guild)', 'Off this map, at the Harbour Inn'), L('Ansel (Watch)', 'Old Mill, on guard')].join('\n');
    const o = { people, starting: Object.keys(starts), starts, findPlace };
    assert.equal(withoutEchoes(read, { ...o, spokenOf: () => false }), `${L('Tobin', 'Library, asleep')}\n${L('Ansel (Watch)', 'Old Mill, on guard')}`);
    assert.equal(withoutEchoes(read, { ...o, spokenOf: () => true }), read);
    assert.equal(withoutEchoes(read, { ...o, starting: [], spokenOf: () => false }), read);
    assert.ok(speaksOf(['Mira Vale'], '"Mira!" he called.')); assert.ok(speaksOf(['Mira Vale', 'Red'], 'the red one'));
    assert.ok(!speaksOf(['Mira Vale'], 'a miracle')); assert.ok(speaksOf(['美咲'], 'それは美咲だった'));
});

test('a long chat with many people is read quickly', () => {
    const many = Array.from({ length: 200 }, (_, i) => `Person${i} Name`);
    const s = Object.fromEntries(many.map(n => [n, starts.Mira]));
    const chat = Array.from({ length: 2000 }, () => reply(many.slice(0, 20).map(n => L(n, 'Library, reading')).join('\n')));
    const from = performance.now();
    assert.equal(currentPlaces(chat, chat.length, many, s).starting.length, 180);
    assert.ok(performance.now() - from < 1500);
});
