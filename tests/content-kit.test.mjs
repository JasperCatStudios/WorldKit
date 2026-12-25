import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mergeKitPacks, packsFromTree, packOf, flatName, packFileUrl, trimSoundMap, normalizeCatalog, KIT_AREAS, KIT_TYPES, kitPageUrl, exploreBySeries, KIT_LINES, countSection, countWords, groupCatalog } from '../src/content-kit.js';
import { standIn, standInFace, creatureOf } from '../src/combat-standin.js';
import { WEAPON_STYLES } from '../src/combat-map-core.js';

const dir = (path) => ({ path, type: 'tree', sha: `sha-${path}` });
const file = (path, size = 10) => ({ path, type: 'blob', size, sha: 'x' });
const tree = [
    dir('art'), dir('art/fe'), dir('art/fe/banners'), file('art/fe/banners/a.png', 100), file('art/fe/banners/b.png', 50), dir('art/fe/crests'), file('art/fe/crests/c.png'),
    dir('art/garden'), file('art/garden/hub.webp'), dir('art/garden/tea'), file('art/garden/tea/pot.webp'),
    dir('sounds'), dir('sounds/lib'), file('sounds/lib/map.json'), file('sounds/lib/README.md', 999), dir('sounds/lib/audio'), file('sounds/lib/audio/dog.mp3', 7), dir('sounds/none'), file('sounds/none/x.mp3'),
    dir('sprites'), dir('sprites/heroes'), file('sprites/heroes/sword.idle.webp'), dir('worlds'), dir('worlds/x'), file('worlds/x/a.png'), file('art/../evil.png'),
];

test('packs: each folder that can be chosen by itself, with only the files it needs', () => {
    const packs = packsFromTree(tree);
    assert.deepEqual(packs.map(p => [p.type, p.path, p.files.length, p.size]), [
        ['art', 'art/fe/banners', 2, 150], ['art', 'art/fe/crests', 1, 10], ['art', 'art/garden', 2, 20], ['sounds', 'sounds/lib', 1, 7], ['sprites', 'sprites/heroes', 1, 10],
    ]);
    assert.equal(packs[0].name, 'Fe: banners');
    assert.deepEqual(packsFromTree(null), []);
});

test('a whole world is a kind of its own in the catalog, listed first', () => {
    const { items } = normalizeCatalog({ items: [{ type: 'system', name: 'Bleach', file: 'worlds/bleach_system.json' }, { type: 'system', name: 'Bad', file: '../x.json' }] });
    assert.deepEqual(items.map(i => i.type), ['system']);
    assert.equal(KIT_AREAS[0].types[0], 'system');
});

test('a file of a chosen pack is read from this computer', () => {
    assert.equal(packOf('art/fe/banners/a.png', ['art/fe/banners']), 'art/fe/banners');
    assert.equal(packOf('art/fe/banners-old/a.png', ['art/fe/banners']), '');
    assert.equal(packFileUrl('art/fe/banners/a.png', 'kit'), '/user/images/kit/wkkit--art--fe--banners--a.png');
    assert.equal(packFileUrl('sounds/lib/map.json', 'kit'), '/user/files/wkkit--sounds--lib--map.json');
    assert.match(flatName('sounds/a b/ü.mp3'), /^[a-zA-Z0-9_\-.]+$/, 'a name SillyTavern takes');
});

test('a sound library: only the ticked categories are fetched', () => {
    const raw = { name: 'Lib', selectable: true, sounds: { dog: { files: ['audio/dog.mp3', 'audio/dog2.mp3'], group: 'Animals' }, bang: { file: 'audio/bang.mp3', group: 'Guns' }, bad: { files: ['../x.mp3'], group: 'Animals' } } };
    const some = trimSoundMap(raw, 'sounds/lib', ['Animals']);
    assert.deepEqual(some.files, ['sounds/lib/audio/dog.mp3', 'sounds/lib/audio/dog2.mp3']);
    assert.deepEqual(some.map.sounds, { dog: { group: 'Animals', files: ['wkkit--sounds--lib--audio--dog.mp3', 'wkkit--sounds--lib--audio--dog2.mp3'] } });
    assert.equal(trimSoundMap(raw, 'sounds/lib').files.length, 3);
});

test('every kind of content has a place on the screen; a big file may be a link', () => {
    assert.deepEqual(KIT_AREAS.flatMap(a => a.types).sort(), Object.keys(KIT_TYPES).sort());
    assert.deepEqual(Object.keys(KIT_LINES).sort(), Object.keys(KIT_TYPES).sort(), 'and a line that says what it is');
    const [a, b] = normalizeCatalog({ items: [{ type: 'lora', name: 'L', file: 'loras/l.md', link: 'https://example.com/l' }, { type: 'lora', name: 'M', file: 'loras/m.md', link: 'javascript:alert(1)' }] }).items;
    assert.deepEqual([a.link, b.link], ['https://example.com/l', undefined]);
});

test('a card says how many things it has and how many you have; the scripts of a look are one thing', () => {
    const { items } = normalizeCatalog({ items: [...['a', 'b', 'c'].map(n => ({ type: 'regex', name: n, file: `regex/${n}.json`, group: n === 'c' ? 'Other look' : 'Look' })), { type: 'regex', name: 'lone', file: 'regex/lone.json' }, { type: 'families', name: 'F', file: 'families/f.json', group: 'Set' }] });
    const [families, regex] = groupCatalog({ items });
    const have = (...names) => countSection(regex, i => names.includes(i.name));
    assert.deepEqual(have(), { all: 3, have: 0 });
    assert.deepEqual(have('a'), { all: 3, have: 0 }, 'half a look is not a look');
    assert.deepEqual(have('a', 'b', 'lone'), { all: 3, have: 2 });
    assert.deepEqual(countSection(families, () => true), { all: 1, have: 1 });
    assert.equal(countWords({ all: 10, have: 0 }), '10');
    assert.equal(countWords({ all: 10, have: 2 }), '2 of 10 added');
    assert.equal(countWords({ all: 3, have: 0 }, { bytes: 25 * 1024 * 1024 }), '3 · 25 MB');
    assert.equal(countWords({ all: 3, have: 1 }, { bytes: 5, done: 'downloaded' }), '1 of 3 downloaded');
});

test('a tool has a card of its own, a guide and nothing to import', () => {
    const [good, bad] = normalizeCatalog({ items: [{ type: 'tool', name: 'T', file: 'tools/t.zip', guide: 'tools/t/README.md' }, { type: 'tool', name: 'U', file: 'tools/u.zip', guide: '../x' }] }).items;
    assert.equal(good.guide, 'tools/t/README.md');
    assert.equal(bad.guide, undefined);
    assert.equal(KIT_AREAS.filter(a => a.types.includes('tool')).length, 1);
    assert.equal(kitPageUrl('https://github.com/me/kit.git', good.guide), 'https://github.com/me/kit/blob/HEAD/tools/t/README.md');
    assert.equal(kitPageUrl('https://example.com/me/kit.git', good.guide), '');
});

test('WorldKit carries no game art, and draws a stand-in for every kind of weapon', () => {
    const seen = new Set();
    for (const style of Object.keys(WEAPON_STYLES)) {
        const url = standIn(style, 'foe');
        assert.ok(url.startsWith('data:image/svg+xml,') && !/undefined|"/.test(url) && url.length < 6000, style);
        seen.add(url);
    }
    assert.ok(seen.size >= Object.keys(WEAPON_STYLES).length - 1);
    // A monster is drawn as what it is, and a person stays a person whatever they are called.
    const kinds = { 'Giant Wolf': 'beast', 'Giant Bat': 'flier', Golem: 'golem', 'Stalker Hollow': 'hollow', Gillian: 'hollow', 'Fire Drake': 'dragon', 'Carnivorous Vine': 'plant', 'Lesser Devil': 'devil', 'Roaming Titan': 'titan', 'Wyvern Rider': '', 'Soul Reaper Recruit': '', 'Purple Orcas Senior': '', 'Interior Squad Gunner': '' };
    for (const [name, kind] of Object.entries(kinds)) assert.equal(creatureOf(name), kind, name);
    assert.notEqual(standIn('fists', 'foe', 'Giant Wolf'), standIn('fists', 'foe', 'Bandit'));
    assert.ok(standInFace('', 'foe').startsWith('data:image/svg+xml,') && standInFace('Giant Wolf', 'foe') !== standInFace('', 'foe'));
    const root = new URL('../', import.meta.url);
    const pictures = fs.readdirSync(root, { recursive: true }).map(String).filter(f => /\.(png|webp|jpe?g|gif|mp3|ogg|wav)$/i.test(f) && !/^(\.git|docs|tests|node_modules)[\\/]/.test(f));
    assert.deepEqual(pictures.map(f => f.replace(/\\/g, '/')), ['img/worldkit-logo.png'], 'optional art belongs in Worldkit-Content');
});

test('kit packs: your private ones first, and only plain picture paths', () => {
    const mine = { maps: [{ path: 'local/maps', files: ['A.map.webp'], ground: { a: ['......'] } }] };
    const kit = { maps: [{ path: 'maps/town', files: ['B.map.webp', '../x.map.webp', 'readme.md'] }, { path: '../out', files: ['C.map.webp'] }], 'combat-art': [{ path: 'combat-art/x', files: [] }], sounds: ['sounds/common', 'sounds/common', '/etc'] };
    const out = mergeKitPacks(mine, kit);
    assert.deepEqual(out.maps.map(p => [p.path, p.files]), [['local/maps', ['A.map.webp']], ['maps/town', ['B.map.webp']]]);
    assert.deepEqual([out['combat-art'], out.sounds, out.sprites], [[], ['sounds/common'], []]);
    assert.deepEqual(mergeKitPacks(null, 'x').maps, []);
    assert.deepEqual(mergeKitPacks({ names: { Jab: 'Thrust' } }, { names: { Jab: 'Other', Cut: 'Slash', Bad: 3 } }).names, { Jab: 'Thrust', Cut: 'Slash' });
});

test('a pack stops downloading as soon as one of its files fails', async () => {
    const { runJobs } = await import('../src/content-kit.js');
    const begun = [];
    const run = async (n) => { begun.push(n); await new Promise(r => setTimeout(r, 1)); if (n === 3) throw new Error('no'); };
    const failed = await runJobs(Array.from({ length: 100 }, (_, i) => i), run, 6);
    assert.equal(failed.error.message, 'no');
    assert.ok(begun.length <= 12, `${begun.length} begun`);
    assert.equal(await runJobs([1, 2], async () => {}, 6), null);
});

test('Explore maps are arranged by series: the world map with its room maps, places by area', () => {
    const items = [{ type: 'explore', name: 'Fire Emblem: Garreg Mach', file: 'explore/fire-emblem', pack: { path: 'explore/fire-emblem' } }, { type: 'explore', name: 'My town', file: 'explore/my-town/explore.json' }];
    const worlds = { maps: [{ name: 'Paradis', type: 'aot', picture: 'a.webp', pins: [] }, { name: 'Garreg Mach', type: 'fe', picture: 'g.webp' }, { name: 'Bad', type: 'fe', picture: '../x.webp' }] };
    const sets = { 'explore/fire-emblem': { type: 'fe', places: [{ name: 'Library', area: 'Monastery', picture: 'library.webp' }, { name: 'Abyss', area: 'Abyss', picture: '../a.webp' }, { name: 'Courtyard', area: 'Monastery', picture: 'c.webp' }, {}] } };
    const out = exploreBySeries(items, worlds, sets);
    assert.deepEqual(out.map(s => [s.label, s.worlds.map(w => w.name), s.rooms.length]), [['Fire Emblem', ['Garreg Mach'], 1], ['Attack on Titan', ['Paradis'], 0], ['My town', [], 1]]);
    assert.deepEqual(out[0].rooms[0].areas.map(a => [a.name, a.places.map(p => p.picture)]), [['Monastery', ['explore/fire-emblem/library.webp', 'explore/fire-emblem/c.webp']], ['Abyss', ['']]]);
    // Nothing could be read: the sets are still there to download.
    assert.deepEqual(exploreBySeries(items, null).map(s => s.rooms.length), [1, 1]);
});

test('a families row says how many of its people are in the open world', async () => {
    const { fitWords } = await import('../src/content-kit.js');
    assert.match(fitWords({ people: 5, here: 0 }), /^None of its characters are in this world yet\. Import them first/);
    assert.equal(fitWords({ people: 5, here: 5 }), 'All 5 of its characters are in this world.');
    assert.equal(fitWords({ people: 1, here: 1 }), 'Its one character is in this world.');
    assert.equal(fitWords({ people: 5, here: 2 }), '2 of its 5 characters are in this world. The others show by name only.');
    assert.doesNotMatch(fitWords({ people: 5, here: 2 }), /Import/);
});
