import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hostPortraitFocus, hostPortraitOf, HOST_PORTRAIT_SIZE } from '../src/host-portrait-core.js';
import { portraitUsedElsewhere, referencedPortraitPaths } from '../src/portraits-core.js';

test('the picture for the table is the one chosen for it, else the ordinary portrait', () => {
    assert.equal(hostPortraitOf({ teaPortrait: '/a.png', imageUrl: '/b.png' }), '/a.png');
    assert.equal(hostPortraitOf({ imageUrl: '/b.png' }), '/b.png');
    assert.equal(hostPortraitOf(null), '');
});

test('every shape of picture gets a place to look at, and a broken one the usual', () => {
    for (const [w, h] of [[300, 900], [800, 1200], [500, 500], [900, 600], [0, 0], [undefined, 5]]) {
        const f = hostPortraitFocus(w, h);
        assert.match(f.computer, /^50% \d+%$/);
        assert.match(f.phone, /^50% \d+%$/);
    }
});

test('a picture chosen for the table is in use, so removing a portrait never erases its file', () => {
    const card = { id: 'a', imageUrl: '/user/images/world-kit/x.png', images: ['/user/images/world-kit/x.png'], teaPortrait: '/user/images/world-kit/x.png' };
    assert.ok(portraitUsedElsewhere('/user/images/world-kit/x.png', card, { characters: [card] }));
    assert.ok(referencedPortraitPaths({ characters: [{ teaPortrait: '/user/images/world-kit-tea/y.png' }] }).has('/user/images/world-kit-tea/y.png'));
    delete card.teaPortrait;
    assert.ok(!portraitUsedElsewhere('/user/images/world-kit/x.png', card, { characters: [card] }));
});

test('the guide gives the size the program recommends', () => {
    const guide = fs.readFileSync(new URL('../docs/ACTIVITIES.md', import.meta.url), 'utf8');
    assert.ok(guide.includes(`${HOST_PORTRAIT_SIZE.width} x ${HOST_PORTRAIT_SIZE.height}`));
});
