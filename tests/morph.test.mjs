import test from 'node:test';
import assert from 'node:assert/strict';
import { planChildren } from '../src/morph-core.js';

const d = (sig, more = {}) => ({ sig, shape: more.shape || sig.split(':')[0], ...more });

test('unchanged nodes are kept, and only the changed row is new', () => {
    const olds = [d('h:Open'), d('row:a'), d('row:b'), d('row:c')];
    const news = [d('h:Open'), d('row:a'), d('row:b2'), d('row:c')];
    assert.deepEqual(planChildren(olds, news), [{ old: 0, at: 0 }, { old: 1, at: 1 }, { fresh: 2, at: 2 }, { old: 3, at: 3 }]);
});

test('a new row in the middle moves nothing else', () => {
    const olds = [d('row:a'), d('row:c')];
    const news = [d('row:a'), d('row:b'), d('row:c')];
    assert.deepEqual(planChildren(olds, news), [{ old: 0, at: 0 }, { fresh: 1, at: 1 }, { old: 1, at: 2 }]);
});

test('a form someone is using stays where the redraw puts its row', () => {
    const olds = [d('row:a'), d('form:edit', { busy: true }), d('row:c')];
    const news = [d('row:a'), d('row:b'), d('row:c')];
    assert.deepEqual(planChildren(olds, news), [{ old: 0, at: 0 }, { old: 1, at: 1 }, { old: 2, at: 2 }]);
});

test('a container of the same shape is gone into; anything else is swapped whole', () => {
    const olds = [d('body:1', { shape: 'div.body', container: true }), d('button:Pin', { shape: 'button' })];
    const news = [d('body:2', { shape: 'div.body', container: true }), d('button:Unpin', { shape: 'button' })];
    assert.deepEqual(planChildren(olds, news), [{ old: 0, at: 0, patch: true }, { fresh: 1, at: 1 }]);
});

test('a row taken out goes, and a busy one with nothing drawn for it stays', () => {
    assert.deepEqual(planChildren([d('row:a'), d('row:b'), d('row:c')], [d('row:a'), d('row:c')]), [{ old: 0, at: 0 }, { old: 2, at: 1 }]);
    assert.deepEqual(planChildren([d('row:a'), d('form:x', { busy: true })], [d('row:a')]), [{ old: 0, at: 0 }, { old: 1, at: null }]);
});

test('a busy container is gone into, never put in another node\'s place', () => {
    const olds = [d('ov:3', { shape: 'div.ov' }), d('body:1', { shape: 'div.body', container: true, busy: true })];
    const news = [d('ov:4', { shape: 'div.ov' }), d('body:2', { shape: 'div.body', container: true })];
    assert.deepEqual(planChildren(olds, news), [{ fresh: 0, at: 0 }, { old: 1, at: 1, patch: true }]);
});

test('a row with the focus in it is never moved into another row\'s place', () => {
    const d = (sig, shape, extra = {}) => ({ sig, shape, ...extra });
    // Old: the overview, Whose mind (focus in its name box), the tabs. New: all three redrawn, the overview changed.
    const olds = [d('A1', 'DIV.over'), d('P1', 'DIV.pick', { busy: true, form: false }), d('T', 'DIV.tabs')];
    const news = [d('A2', 'DIV.over'), d('P2', 'DIV.pick'), d('T', 'DIV.tabs')];
    assert.deepEqual(planChildren(olds, news), [{ fresh: 0, at: 0 }, { old: 1, at: 1 }, { old: 2, at: 2 }]);
    // A focused row with nothing drawn for it goes; an open form with nothing drawn for it stays.
    assert.deepEqual(planChildren([d('P1', 'DIV.pick', { busy: true, form: false }), d('T', 'DIV.tabs')], [d('T', 'DIV.tabs')]), [{ old: 1, at: 0 }]);
    assert.deepEqual(planChildren([d('F', 'DIV.edit', { busy: true, form: true }), d('T', 'DIV.tabs')], [d('T', 'DIV.tabs')]), [{ old: 0, at: null }, { old: 1, at: 0 }]);
});
