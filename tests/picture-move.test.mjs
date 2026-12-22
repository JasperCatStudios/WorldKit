import test from 'node:test';
import assert from 'node:assert/strict';
import { movePictures } from '../src/phone-picture-move-core.js';

test('a moved copy that does not check out is taken back, so a retry adds no second copy', async () => {
    const kept = [];
    const msg = { gen: 'k1' };
    const steps = {
        read: async () => 'data',
        save: async () => { const f = `/f${kept.length}.png`; kept.push(f); return f; },
        verify: async () => false,
        point: () => { },
        drop: () => { },
        discard: async (p, file) => { kept.splice(kept.indexOf(file), 1); },
    };
    const list = [{ key: 'k1', msg }];
    assert.deepEqual(await movePictures(list, steps), { moved: 0, failed: 1, elsewhere: 0 });
    await movePictures(list, steps);
    assert.deepEqual(kept, []);
});

test('a text from another chat, or from a later story time, goes by the real clock', async () => {
    const { agoText } = await import('../src/phone-bridge.js');
    const now = Date.UTC(2026, 0, 2);
    const msg = { ts: now - 5 * 60000, sc: 1000 * 60000, scChat: 'a' };
    assert.equal(agoText(msg, { clock: { ms: 1060 * 60000, chat: 'a' }, nowMs: now }), '1 hour ago');
    assert.equal(agoText(msg, { clock: { ms: 1060 * 60000, chat: 'b' }, nowMs: now }), '5 minutes ago');
    assert.equal(agoText(msg, { clock: { ms: 10 * 60000, chat: 'a' }, nowMs: now }), '5 minutes ago');
});
