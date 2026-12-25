import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/face-pool-core.js';
import { mergePortraits } from '../src/portraits-core.js';

const P = (file) => `/user/images/world-kit/${file}`;
const face = (file, over = {}) => ({ src: P(file), tags: [], gender: '', ...over });

test('the same picture is one face, whatever spelling it comes in', () => {
    const { pool } = F.normalizeFacePool([face('a.png'), { src: 'user/images/world-kit/a.png', tags: ['guard'] }, face('b.png')]);
    assert.deepEqual(pool.map(e => e.src), [P('a.png'), P('b.png')]);
    const state = { pool: [face('a.png')], removed: [] };
    assert.equal(F.addFace(state, 'user/images/world-kit/a.png').added, false);
    assert.equal(state.pool.length, 1);
    assert.equal(F.addFace(state, P('c.png'), 5).added, true);
    assert.equal(state.pool.length, 2);
});

test('gender and tags survive normalizing', () => {
    const { pool } = F.normalizeFacePool([face('a.png', { tags: [' guard ', ''], gender: 'female' })]);
    assert.deepEqual(pool[0], { src: P('a.png'), tags: ['guard'], gender: 'female' });
});

test('a second tab saving its older pool no longer loses a face', () => {
    const file = { pool: [face('a.png'), face('new.png', { at: 20 })], removed: [] };
    const staleTab = { pool: [face('a.png')], removed: [] };
    assert.deepEqual(F.mergeFacePools(staleTab, file).pool.map(e => e.src), [P('a.png'), P('new.png')]);
});

test('a face taken out of the pool stays out after a merge with an older copy', () => {
    const file = { pool: [face('a.png')], removed: [{ src: P('b.png'), at: 30 }] };
    const staleTab = { pool: [face('a.png'), face('b.png')], removed: [] };
    const merged = F.mergeFacePools(staleTab, file);
    assert.deepEqual(merged.pool.map(e => e.src), [P('a.png')]);
    assert.deepEqual(merged.removed, [{ src: P('b.png'), at: 30 }]);
});

test('a face added again after it was taken out is back', () => {
    const merged = F.mergeFacePools({ pool: [face('b.png', { at: 50 })], removed: [] }, { pool: [], removed: [{ src: P('b.png'), at: 30 }] });
    assert.deepEqual(merged.pool.map(e => e.src), [P('b.png')]);
    assert.deepEqual(merged.removed, []);
});

test('the newest edit of a face wins', () => {
    const merged = F.mergeFacePools(
        { pool: [face('a.png', { tags: ['old'], at: 10 })] },
        { pool: [face('a.png', { tags: ['guard'], gender: 'male', at: 20 })] },
    );
    assert.deepEqual(merged.pool, [face('a.png', { tags: ['guard'], gender: 'male', at: 20 })]);
});

test('removeFace takes it out and remembers it; the file is never touched', () => {
    const state = { pool: [face('a.png'), face('b.png')], removed: [] };
    assert.equal(F.removeFace(state, 'user/images/world-kit/a.png', 7), true);
    assert.deepEqual(state.pool.map(e => e.src), [P('b.png')]);
    assert.deepEqual(state.removed, [{ src: P('a.png'), at: 7 }]);
});

test('the faces file keeps one pool per system and refuses anything else', () => {
    const a = F.normalizeFacePool([face('a.png', { gender: 'female', at: 3 })], [{ src: P('x.png'), at: 2 }]);
    const b = F.normalizeFacePool([face('b.png')]);
    assert.deepEqual(F.parseFaces(F.packFaces({ Bleach: a, '': b })), { Bleach: a, '': b });
    for (const bad of ['', 'nope', '{"format":"other","systems":{}}', '{"format":"worldkit-faces","version":99,"systems":{}}', '{"format":"worldkit-faces","pool":[]}']) assert.equal(F.parseFaces(bad), null);
});

test('removals are capped', () => {
    const removed = Array.from({ length: F.REMOVED_KEEP + 3 }, (_, i) => ({ src: P(`${i}.png`), at: i }));
    assert.equal(F.normalizeFacePool([], removed).removed.length, F.REMOVED_KEEP);
});

test('a card\'s stranger face is not wiped by a copy that never drew one', () => {
    const mine = { id: 'c1', images: [], imageUrl: '' };
    mergePortraits(mine, { id: 'c1', images: [], imageUrl: '', defaultPortrait: P('pool1.png') });
    assert.equal(mine.defaultPortrait, P('pool1.png'));
    const other = { id: 'c1', images: [], imageUrl: '', defaultPortrait: P('pool2.png') };
    mergePortraits(other, { id: 'c1', defaultPortrait: P('pool1.png') });
    assert.equal(other.defaultPortrait, P('pool2.png'), 'a face already drawn stays');
});
