import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/portraits-core.js';

const card = (over = {}) => ({ id: 'c_vesper', name: 'Vesper', imageUrl: '', images: [], ...over });
const F = (file) => `/user/images/world-kit/${file}`;

test('new portraits are named after the id, never the name', () => {
    const a = card();
    const b = card({ name: 'Somebody else' });
    assert.equal(P.portraitFileName(a, 5), 'c_vesper_portrait_5');
    assert.equal(P.portraitFileName(b, 5), 'c_vesper_portrait_5');
    // A card with no id (the player's record) is named after its name, marked as such.
    assert.equal(P.portraitFileName({ name: 'Byleth Eisner' }, 5), 'player-Byleth_Eisner_portrait_5');
    // The face pool keeps its old naming.
    assert.equal(P.portraitFileName('default', 5), 'default_5');
    // An id made without crypto (a phone on http) is still a safe file name.
    assert.equal(P.ownerKey({ id: '1734-ab.c/d' }), '1734-ab_c_d');
});

test('one file is one portrait whatever spelling SillyTavern or the browser hands back', () => {
    assert.equal(P.canonicalPortraitPath('user/images/world-kit/a.png'), F('a.png'));
    assert.equal(P.canonicalPortraitPath('/user/images/The%20Dungeon%20Master/x.png'), '/user/images/The Dungeon Master/x.png');
    assert.equal(P.canonicalPortraitPath('\\user\\images\\world-kit\\a.png'.replace(/^\\/, '')), F('a.png'));
    assert.equal(P.canonicalPortraitPath('data:image/png;base64,AA'), 'data:image/png;base64,AA');
    const c = card({ imageUrl: 'user/images/world-kit/a.png', images: [F('a.png'), '/user/images/world-kit/a.png', 'user/images/world-kit/b.png', ''] });
    assert.equal(P.normalizePortraits(c), true);
    assert.deepEqual(c.images, [F('a.png'), F('b.png')]);
    assert.equal(c.imageUrl, F('a.png'));
    assert.equal(P.normalizePortraits(c), false, 'running it twice changes nothing');
});

test('the portrait in use is always listed, and wins over a removal', () => {
    const c = card({ imageUrl: F('a.png'), images: [], droppedImages: [F('a.png'), F('b.png')] });
    P.normalizePortraits(c);
    assert.deepEqual(c.images, [F('a.png')]);
    assert.deepEqual(c.droppedImages, [F('b.png')]);
});

test('add, choose and remove keep the list and the removals in step', () => {
    const c = card();
    P.addPortrait(c, F('a.png'), { now: 1 });
    P.addPortrait(c, F('b.png'), { now: 2 });
    P.addPortrait(c, F('a.png'), { now: 3 });
    assert.deepEqual(c.images, [F('a.png'), F('b.png')], 'adding the same file twice lists it once');
    assert.equal(c.imageUrl, F('a.png'));
    assert.equal(c.portraitsAt, 3);

    P.dropPortrait(c, F('a.png'), 4);
    assert.deepEqual(c.images, [F('b.png')]);
    assert.equal(c.imageUrl, F('b.png'), 'steps to the one that took its place');
    assert.deepEqual(c.droppedImages, [F('a.png')]);

    P.addPortrait(c, F('a.png'), { use: false, now: 5 });
    assert.deepEqual(c.droppedImages, undefined, 'adding it again brings it back');
    assert.equal(c.imageUrl, F('b.png'));

    P.setCurrentPortrait(c, '', 6);
    assert.equal(c.imageUrl, '');
    assert.deepEqual(c.images, [F('b.png'), F('a.png')], 'clearing keeps the portraits');
});

test('a second tab saving an older list no longer loses a portrait', () => {
    // Tab A added c.png; tab B still holds the list from before and is about to save.
    const inFile = card({ images: [F('a.png'), F('c.png')], imageUrl: F('c.png'), portraitsAt: 20 });
    const staleTab = card({ images: [F('a.png')], imageUrl: F('a.png'), portraitsAt: 10 });
    assert.equal(P.mergePortraits(staleTab, inFile), true);
    assert.deepEqual(staleTab.images, [F('a.png'), F('c.png')]);
    assert.equal(staleTab.imageUrl, F('c.png'), 'the newer choice of portrait wins');
});

test('a merge does not bring back a portrait that was removed in the newer copy', () => {
    const inFile = card({ images: [F('a.png')], imageUrl: F('a.png'), droppedImages: [F('b.png')], portraitsAt: 30 });
    const staleTab = card({ images: [F('a.png'), F('b.png')], imageUrl: F('b.png'), portraitsAt: 10 });
    P.mergePortraits(staleTab, inFile);
    assert.deepEqual(staleTab.images, [F('a.png')]);
    assert.equal(staleTab.imageUrl, F('a.png'));
    assert.deepEqual(staleTab.droppedImages, [F('b.png')]);
});

test('a portrait added again in the newer copy beats an old removal in the other', () => {
    const inFile = card({ images: [F('a.png')], imageUrl: F('a.png'), droppedImages: [F('b.png')], portraitsAt: 10 });
    const tab = card({ images: [F('a.png'), F('b.png')], imageUrl: F('a.png'), portraitsAt: 40 });
    P.mergePortraits(tab, inFile);
    assert.deepEqual(tab.images, [F('a.png'), F('b.png')]);
    assert.equal(tab.droppedImages, undefined);
});

test('a portrait only the older copy has is kept', () => {
    const inFile = card({ images: [F('a.png'), F('x.png')], imageUrl: F('a.png'), portraitsAt: 5 });
    const tab = card({ images: [F('a.png'), F('y.png')], imageUrl: F('y.png'), portraitsAt: 9 });
    P.mergePortraits(tab, inFile);
    assert.deepEqual(tab.images, [F('a.png'), F('y.png'), F('x.png')]);
    assert.equal(tab.imageUrl, F('y.png'));
});

test('mergeStoredPortraits goes by id and leaves other fields and other cards alone', () => {
    const live = [card({ color: '#fff', images: [F('a.png')], imageUrl: F('a.png') }), { id: 'c_new', name: 'New', images: [], imageUrl: '' }];
    const file = [card({ color: '#000', images: [F('a.png'), F('b.png')], imageUrl: F('a.png'), portraitsAt: 3 }), { id: 'c_gone', images: [F('z.png')] }];
    assert.equal(P.mergeStoredPortraits(live, file), 1);
    assert.equal(live[0].color, '#fff');
    assert.deepEqual(live[0].images, [F('a.png'), F('b.png')]);
    assert.deepEqual(live[1].images, []);
    assert.equal(live.length, 2, 'a card deleted here is not brought back');
});

test('lost id-named files come back; removed ones, gallery files and other cards\' files do not', () => {
    const c = card({ images: [F('c_vesper_portrait_1.png')], imageUrl: F('c_vesper_portrait_1.png'), droppedImages: [F('c_vesper_portrait_3.png')] });
    const other = card({ id: 'c_rhea', name: 'Rhea' });
    const files = [
        F('c_vesper_portrait_1.png'), F('c_vesper_portrait_2.png'), F('c_vesper_portrait_3.png'),
        F('c_vesper_portrait_4.png'), F('Vesper_99.png'), F('c_rhea_portrait_7.png'),
    ];
    const r = P.recoverOwnPortraits([c, other], files, { exclude: new Set([F('c_vesper_portrait_4.png')]), now: 9 });
    assert.deepEqual(r, { added: 2, characters: 2 });
    assert.deepEqual(c.images, [F('c_vesper_portrait_1.png'), F('c_vesper_portrait_2.png')]);
    assert.equal(c.imageUrl, F('c_vesper_portrait_1.png'), 'the portrait in use stays');
    assert.equal(other.imageUrl, F('c_rhea_portrait_7.png'), 'a card with none starts using what it got back');
    // A gallery picture is named "<id>_<time>", with no "portrait" in it, so it is never taken for a portrait.
    assert.deepEqual(P.lostOwnPortraits(c, [`/user/images/world-kit-gallery/c_vesper_123.png`, F('c_vesper_123.png')]), []);
});

test('deleting a portrait checks the face pool, fallback faces and galleries too', () => {
    const c = card({ images: [F('a.png'), F('b.png'), F('c.png'), F('d.png')] });
    const settings = {
        characters: [c, { id: 'x', images: [], defaultPortrait: F('b.png'), gallery: [{ file: F('c.png') }] }],
        personaData: { me: { images: [F('d.png')] } },
        defaultImages: [{ src: F('a.png') }],
    };
    assert.equal(P.portraitUsedElsewhere(F('a.png'), c, settings), true, 'the face pool');
    assert.equal(P.portraitUsedElsewhere(F('b.png'), c, settings), true, 'a fallback face');
    assert.equal(P.portraitUsedElsewhere(F('c.png'), c, settings), true, 'a gallery');
    assert.equal(P.portraitUsedElsewhere(F('d.png'), c, settings), true, 'the player');
    assert.equal(P.portraitUsedElsewhere(F('e.png'), c, settings), false);
    assert.equal(P.portraitUsedElsewhere('user/images/world-kit/d.png', c, settings), true, 'whatever the spelling');
});

test('lost portrait candidates: unused files only, this card\'s best guesses first', () => {
    const c = card({ images: [F('used.png')], droppedImages: [F('old.png')] });
    const settings = { characters: [c], defaultImages: [{ src: F('pool.png') }] };
    const files = [F('used.png'), F('pool.png'), F('old.png'), F('Vesper_1.png'), F('c_vesper_portrait_2.png'), F('Rhea_5.png'), F('Vesper_8.png')];
    assert.deepEqual(P.lostPortraitCandidates(c, files, settings), [
        { path: F('c_vesper_portrait_2.png'), reason: 'own' },
        { path: F('Vesper_8.png'), reason: 'name' },
        { path: F('Vesper_1.png'), reason: 'name' },
        { path: F('old.png'), reason: 'removed' },
        { path: F('Rhea_5.png'), reason: 'other' },
    ]);
});

test('the same picture on two cards is remembered once for each', () => {
    assert.notEqual(P.ownedHashKey(card(), 'k1'), P.ownedHashKey({ id: 'c_rhea' }, 'k1'));
    assert.equal(P.ownedHashKey(card(), 'k1'), P.ownedHashKey(card({ name: 'Renamed' }), 'k1'));
});

test('duplicatePortraits names the later copies only', () => {
    assert.deepEqual(P.duplicatePortraits([
        { path: F('a.png'), key: 'k1' }, { path: F('b.png'), key: 'k2' },
        { path: F('c.png'), key: 'k1' }, { path: F('d.png'), key: '' }, { path: F('e.png'), key: 'k1' },
    ]), [F('c.png'), F('e.png')]);
});

test('removals are capped so a card does not grow without end', () => {
    const c = card({ droppedImages: Array.from({ length: P.DROPPED_KEEP + 5 }, (_, i) => F(`${i}.png`)) });
    P.normalizePortraits(c);
    assert.equal(c.droppedImages.length, P.DROPPED_KEEP);
    assert.equal(c.droppedImages[0], F('5.png'), 'the oldest fall off');
});

test('a generic enemy class keeps its portraits under its world and class id, not its name', () => {
    assert.equal(P.enemyPortraitKey('bleach', 'hollow'), 'enemy-bleach-hollow');
    assert.notEqual(P.enemyPortraitKey('bleach', 'hollow'), P.enemyPortraitKey('fire-emblem', 'hollow'), 'two worlds, two keys');
    const holder = { id: P.enemyPortraitKey('bleach', 'hollow'), name: 'Hollow', images: [], imageUrl: '' };
    assert.equal(P.portraitFileName(holder, 7), 'enemy-bleach-hollow_portrait_7');
});

test('enemy portrait records normalize, drop empty ones, and merge like a character\'s', () => {
    const raw = {
        'enemy-bleach-hollow': { name: ' Hollow ', imageUrl: 'user/images/world-kit/h.png', images: [] },
        'enemy-bleach-empty': { name: 'Nobody', images: [] },
        junk: 5,
    };
    const clean = P.normalizeEnemyPortraits(raw);
    assert.deepEqual(Object.keys(clean), ['enemy-bleach-hollow']);
    assert.deepEqual(clean['enemy-bleach-hollow'], { id: 'enemy-bleach-hollow', name: 'Hollow', imageUrl: F('h.png'), images: [F('h.png')] });

    // A second tab added one portrait to the Hollow and made a new class's portrait: both survive this tab's save.
    const mine = clean;
    const holder = mine['enemy-bleach-hollow'];
    const theirs = {
        'enemy-bleach-hollow': { name: 'Hollow', imageUrl: F('h2.png'), images: [F('h.png'), F('h2.png')], portraitsAt: 50 },
        'enemy-bleach-adjuchas': { name: 'Adjuchas', imageUrl: F('a.png'), images: [F('a.png')] },
    };
    assert.equal(P.mergeEnemyPortraitMaps(mine, theirs), 2);
    assert.equal(mine['enemy-bleach-hollow'], holder, 'the record shown on screen stays the same object');
    assert.deepEqual(holder.images, [F('h.png'), F('h2.png')]);
    assert.equal(holder.imageUrl, F('h2.png'));
    assert.equal(mine['enemy-bleach-adjuchas'].imageUrl, F('a.png'));
});

test('enemy portraits are protected like everything else: in use, never a lost file, recovered by id', () => {
    const enemy = { id: 'enemy-bleach-hollow', name: 'Hollow', images: [F('enemy-bleach-hollow_portrait_1.png')], imageUrl: F('enemy-bleach-hollow_portrait_1.png') };
    const char = card({ images: [F('enemy-bleach-hollow_portrait_1.png')] });
    const settings = { characters: [char], enemyPortraits: { [enemy.id]: enemy } };
    assert.equal(P.portraitUsedElsewhere(F('enemy-bleach-hollow_portrait_1.png'), char, settings), true, 'deleting it from a character keeps the file');
    assert.ok(P.referencedPortraitPaths(settings).has(F('enemy-bleach-hollow_portrait_1.png')));
    assert.deepEqual(P.lostPortraitCandidates(char, [F('enemy-bleach-hollow_portrait_1.png')], settings), [], 'not offered as a lost file');
    const r = P.recoverOwnPortraits([enemy], [F('enemy-bleach-hollow_portrait_1.png'), F('enemy-bleach-hollow_portrait_2.png')]);
    assert.equal(r.added, 1);
    assert.deepEqual(P.portraitHolders(settings).length, 2);
});
