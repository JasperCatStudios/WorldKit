import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/activity-registry.js';
import { scriptOutcome } from '../src/activity-scripts-core.js';

test('a run is alive until it ends or the window closes, and tidies up once', () => {
    let open = true;
    const did = [];
    const errors = [];
    const run = createRun({ isOpen: () => open, onError: (e) => errors.push(e.message) });
    run.onEnd(() => did.push('a'));
    run.onEnd(() => { throw new Error('oops'); });
    run.onEnd(() => did.push('b'));
    run.onEnd('not a function');
    assert.equal(run.alive(), true);
    open = false;
    assert.equal(run.alive(), false);
    open = true;
    run.end();
    run.end();
    assert.equal(run.alive(), false, 'a window opened again does not bring the old run back');
    assert.deepEqual(did, ['a', 'b'], 'one that fails does not stop the others');
    assert.deepEqual(errors, ['oops']);
    run.onEnd(() => did.push('late'));
    assert.deepEqual(did, ['a', 'b', 'late'], 'asked for after the end: at once');
});

test('what is said about an activity file after it ran', () => {
    assert.deepEqual(scriptOutcome({ registered: 1 }), { ok: true, message: 'Loaded.' });
    assert.match(scriptOutcome({ registered: 0 }).message, /added no activity/);
    const broken = scriptOutcome({ error: "Uncaught SyntaxError: Unexpected token '}' (line 4)" });
    assert.equal(broken.ok, false);
    assert.match(broken.message, /did not run: SyntaxError: Unexpected token '}' \(line 4\)/);
    assert.match(scriptOutcome({ error: 'x is not defined', registered: 1 }).message, /added its activity, but/);
});
