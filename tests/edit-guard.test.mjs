import test from 'node:test';
import assert from 'node:assert/strict';

// A tiny stand-in for the page: only what ui-edit-guard.js touches.
const listeners = {};
const fire = (name) => (listeners[name] || []).forEach(f => f({}));
const node = (tag, type = '') => ({
    tag, type,
    matches: (sel) => tag !== 'button' && /input|select|textarea/.test(tag) && sel.includes(tag),
    getAttribute: (k) => (k === 'type' ? type : null),
});
const root = { contains: () => true, isConnected: true, addEventListener() {}, removeEventListener() {} };
globalThis.document = {
    body: {}, activeElement: null,
    addEventListener: (name, f) => { (listeners[name] ||= []).push(f); },
};
const { isEditingIn, whenNotPressed, redrawWhenIdle, waitsForPress, resetPresses } = await import('../src/ui-edit-guard.js');
const tick = () => new Promise(r => setTimeout(r, 5));

test('typing counts as editing; a tick box, a radio or a button does not', () => {
    for (const [tag, type, editing] of [['input', 'text', true], ['textarea', '', true], ['select', '', true], ['input', 'checkbox', false], ['input', 'radio', false], ['input', 'button', false], ['button', '', false]]) {
        document.activeElement = node(tag, type);
        assert.equal(isEditingIn(root), editing, `${tag} ${type}`);
    }
    document.activeElement = null;
});

test('a redraw asked for during a press waits until the press has ended', async () => {
    resetPresses();
    const done = [];
    assert.equal(whenNotPressed(() => done.push('now')), true);
    fire('pointerdown');
    assert.equal(whenNotPressed(() => done.push('later')), false);
    await tick();
    assert.deepEqual(done, ['now'], 'still held');
    fire('pointerup');
    assert.deepEqual(done, ['now'], 'waits for the click that ends the press');
    await tick();
    assert.deepEqual(done, ['now', 'later']);
});

test('redrawWhenIdle: a ticked box no longer holds a redraw back', async () => {
    resetPresses();
    document.activeElement = node('input', 'checkbox');
    let n = 0;
    assert.equal(redrawWhenIdle(root, () => n++), true);
    assert.equal(n, 1);
    fire('pointerdown');
    redrawWhenIdle(root, () => n++);
    assert.equal(n, 1);
    fire('pointerup');
    await tick();
    assert.equal(n, 2);
    document.activeElement = null;
});

test('redrawWhenIdle: a press that moves the focus into another box of the same screen keeps the redraw waiting', async () => {
    // Combat roster: leaving a cell by pressing the next one. The redraw must not throw the next
    // cell's new box away the moment its click has opened it.
    resetPresses();
    document.activeElement = null;
    let n = 0;
    fire('pointerdown');
    assert.equal(redrawWhenIdle(root, () => n++), false);
    // the press's click opens the next cell, whose box takes the focus
    document.activeElement = node('input', 'number');
    fire('pointerup');
    await tick();
    assert.equal(n, 0, 'still waiting while that box is being typed in');
    document.activeElement = null;
});

test('waitsForPress: only a press inside holds the redraw, and several become one', async () => {
    resetPresses();
    const button = {}; const box = { contains: (x) => x === button || x === box };
    const press = (target) => listeners.pointerdown.forEach(f => f({ target }));
    let n = 0; const draw = () => n++;
    assert.equal(waitsForPress(box, draw), false, 'nothing is pressed');
    press({}); assert.equal(waitsForPress(box, draw), false, 'pressed elsewhere'); fire('pointerup');
    press(box); assert.equal(waitsForPress(box, draw), false, 'its own ground or scroll bar'); fire('pointerup');
    press(button); assert.equal(waitsForPress(box, draw), true); assert.equal(waitsForPress(box, draw), true); assert.equal(n, 0);
    fire('pointerup'); await tick(); assert.equal(n, 1);
    press(button); assert.equal(waitsForPress(box, draw), true, 'the next press holds again'); fire('pointerup'); await tick(); assert.equal(n, 2);
});
