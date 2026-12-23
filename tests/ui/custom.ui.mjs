import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { buildCustomApi } = await t.load('modules/activities/activities-custom.js');
const { createRun } = await t.load('src/activity-registry.js');
const { activePreset } = await t.load('modules/activities/activities-runtime.js');

function start() {
    const calls = { leave: 0, restart: 0 };
    const run = createRun({ isOpen: () => win.isOpen() });
    const api = buildCustomApi({
        activity: { id: 'my-game', label: 'My Game' }, win, partner: { name: 'Mira', alone: false }, preset: activePreset(),
        leave: () => calls.leave++, restart: () => calls.restart++, run,
    });
    return { api, run, calls };
}

test('a run that is over cannot pay out, draw a result or move the player', () => {
    const { api, run, calls } = start();
    let stopped = 0;
    api.onEnd(() => stopped++);
    assert.equal(api.alive(), true);
    run.end();
    assert.equal(stopped, 1);
    assert.equal(api.alive(), false);
    win.main.replaceChildren(t.document.createElement('hr'));
    assert.deepEqual(api.settle({ grade: 'good' }), []);
    api.result({ title: 'Too late' });
    api.leave();
    api.restart();
    assert.deepEqual(calls, { leave: 0, restart: 0 });
    assert.equal(win.main.querySelector('.snpc-act-result'), null, 'the next screen is left alone');
});

test('a run on the screen settles once and shows its result', () => {
    const { api, calls } = start();
    assert.ok(Array.isArray(api.settle({ grade: 'good', summary: 'A fine game.' })));
    assert.deepEqual(api.settle({ grade: 'good' }), [], 'only once');
    api.result({ title: 'Done', grade: 'good', lines: ['A line'] });
    t.button(win.main, 'Play again').click();
    t.button(win.main, 'Back to the hub').click();
    assert.deepEqual(calls, { leave: 1, restart: 1 });
});
