import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/image-folders-core.js';
import { artworkUrls, artworkUrl, normalizeFactionSettings } from '../src/faction-theme.js';
import { kitFileUrl, kitFolderName, DEFAULT_KIT_URL } from '../src/content-kit.js';

const wanted = F.imageFolders('world-kit');

test('the portrait folders: the current one first, then the old names', () => {
    assert.deepEqual(wanted, ['world-kit', 'sillynpc', 'worldkit']);
    assert.equal(F.resolveImageFolder('images/sillynpc'), 'sillynpc');
    assert.equal(F.resolveImageFolder(''), F.DEFAULT_IMAGE_FOLDER);
});

test('a fresh install lists no folder at all, so none is made', () => {
    assert.deepEqual(F.foldersToRead(wanted, []), []);
    // Other extensions' folders do not count.
    assert.deepEqual(F.foldersToRead(wanted, ['Seraphina', 'world-kit-gallery']), []);
});

test('only the folders that are there are listed, old ones included, so old pictures still work', () => {
    assert.deepEqual(F.foldersToRead(wanted, ['world-kit']), ['world-kit']);
    assert.deepEqual(F.foldersToRead(wanted, ['sillynpc']), ['sillynpc']);
    assert.deepEqual(F.foldersToRead(wanted, ['worldkit', 'sillynpc', 'world-kit']), ['world-kit', 'sillynpc', 'worldkit']);
});

test('a folder spelled in other case on disk (Windows) is listed as spelled there, once', () => {
    assert.deepEqual(F.foldersToRead(wanted, ['World-Kit']), ['World-Kit']);
    assert.deepEqual(F.foldersToRead(['a', 'A'], ['a']), ['a']);
});

test('when the folders cannot be read (old SillyTavern), only the save folder is listed, never an old name', () => {
    assert.deepEqual(F.foldersToRead(wanted, null), ['world-kit']);
    assert.deepEqual(F.foldersToRead(wanted, undefined), ['world-kit']);
});

test('one folder: there, not there, or unknown (counted as there)', () => {
    assert.equal(F.folderExists('worldkit-combat-art', ['worldkit-combat-art']), true);
    assert.equal(F.folderExists('worldkit-combat-art', []), false);
    assert.equal(F.folderExists('worldkit-combat-art', null), true);
});

test('artwork: your own folder first, then the installed Content Kit, so no copying is needed', () => {
    const settings = normalizeFactionSettings({});
    const kit = kitFileUrl(kitFolderName(DEFAULT_KIT_URL), 'art/');
    assert.equal(kit, '/scripts/extensions/third-party/Worldkit-Content/art/');
    assert.deepEqual(artworkUrls('fire-emblem/banners/blue-lions.png', settings, kit), [
        '/user/images/worldkit-art/fire-emblem/banners/blue-lions.png',
        '/scripts/extensions/third-party/Worldkit-Content/art/fire-emblem/banners/blue-lions.png',
    ]);
    // No kit known: just your folder, as before.
    assert.deepEqual(artworkUrls('fire-emblem/crests/seiros.png', settings), [artworkUrl('fire-emblem/crests/seiros.png', settings)]);
    // A custom folder is still tried first.
    assert.equal(artworkUrls('x.png', normalizeFactionSettings({ artworkBase: '/user/images/mine' }), kit)[0], '/user/images/mine/x.png');
});

test('artwork off, an empty path or a path that climbs out asks for nothing', () => {
    const kit = '/scripts/extensions/third-party/Worldkit-Content/art/';
    assert.deepEqual(artworkUrls('a.png', normalizeFactionSettings({ useArtwork: false }), kit), []);
    assert.deepEqual(artworkUrls('', normalizeFactionSettings({}), kit), []);
    assert.deepEqual(artworkUrls('../secret.png', normalizeFactionSettings({}), kit), []);
});

test('the Content Kit: found for this user, shared by all, or not there', async () => {
    const { kitPlace } = await import('../src/content-kit.js');
    const list = [
        { type: 'system', name: 'vectors' },
        { type: 'local', name: 'third-party/WorldKit' },
        { type: 'global', name: 'third-party/Worldkit-Content' },
    ];
    assert.equal(kitPlace(list, 'Worldkit-Content'), 'global');
    assert.equal(kitPlace([{ type: 'local', name: 'third-party/worldkit-content' }], 'Worldkit-Content'), 'local');
    assert.equal(kitPlace(list, 'Other-Kit'), '');
    assert.equal(kitPlace(null, 'Worldkit-Content'), '');
    assert.equal(kitPlace(list, ''), '');
});
