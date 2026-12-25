import test from 'node:test';
import assert from 'node:assert/strict';
import { keyIsOurs, initChatKeys } from '../src/chat-keys.js';

const doc = (open, rects = 1) => ({ querySelectorAll: () => (open ? [{ getClientRects: () => Array(rects) }] : []) });
const key = (k, more) => ({ key: k, target: { id: '' }, ...more });

test('the arrow keys belong to an open window, and to the chat when none is open or shown', () => {
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        assert.equal(keyIsOurs(key(k), doc(true)), true); assert.equal(keyIsOurs(key(k), doc(false)), false); assert.equal(keyIsOurs(key(k), doc(true, 0)), false);
        assert.equal(keyIsOurs(key(k, { defaultPrevented: true }), doc(false)), true);
    }
    // The map beside the chat: only while the focus is inside it.
    const inMap = { closest: (q) => (q === '#worldkit-explore-dock' ? {} : null) };
    assert.equal(keyIsOurs(key('ArrowRight', { target: inMap }), doc(false)), true); assert.equal(keyIsOurs(key('ArrowRight', { target: { closest: () => null } }), doc(false)), false);
    assert.equal(keyIsOurs(key('Enter'), doc(true)), false);
    const box = { target: { id: 'send_textarea' } };
    assert.equal(keyIsOurs(key('ArrowUp', box), doc(true)), false); assert.equal(keyIsOurs(key('ArrowRight', box), doc(true)), true);
});

test('only the document\'s own listeners are skipped, and what was there before still runs', () => {
    const d = doc(true); let ran = 0; const $ = { event: { special: { keydown: { delegateType: 'x', preDispatch() { ran++; } } } } };
    initChatKeys($, d); const sp = $.event.special.keydown;
    assert.equal(sp.delegateType, 'x'); assert.equal(sp.preDispatch.call(d, { originalEvent: key('ArrowLeft') }), false); assert.equal(ran, 0);
    assert.equal(sp.preDispatch.call({}, { originalEvent: key('ArrowLeft') }), undefined); assert.equal(sp.preDispatch.call(d, { originalEvent: undefined }), undefined); assert.equal(ran, 2);
    assert.doesNotThrow(() => initChatKeys(undefined, d));
});
