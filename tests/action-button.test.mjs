import test from 'node:test';
import assert from 'node:assert/strict';
import { actionWords, initActionButton, withAction, WASD } from '../src/action-button.js';
import { newBout, judge } from '../src/activity-rhythm-core.js';
import { newDodge, stepDodge, STEP } from '../src/activity-dodge-core.js';

const using = (code) => initActionButton(() => code, null);

test('the controls name the button the player chose', () => {
    using('KeyF');
    assert.equal(actionWords(), 'F or Space');
    assert.equal(withAction('Aim, hold Space and let go.'), 'Aim, hold F or Space and let go.');
    assert.equal(withAction('Hold Space to draw. Space again shoots.'), 'Hold F or Space to draw. F again shoots.');
    assert.equal(withAction('Click (or Space) at the mark.'), 'Click (or F or Space) at the mark.');
    using('Mouse2');
    assert.equal(withAction('press Space'), 'press Right click or Space');
    using('Space');
    assert.equal(withAction('press Space'), 'press Space');
});

test('a letter that steers goes on steering, and the words say Space', () => {
    using('KeyA');
    assert.equal(actionWords(), 'A or Space');
    assert.equal(actionWords(WASD), 'Space');
    assert.equal(withAction('Steer with the arrow keys or W A S D. Jump with Space.'), 'Steer with the arrow keys or W A S D. Jump with Space.');
    assert.equal(withAction('Gallop (Space)', WASD), 'Gallop (Space)');
    using('KeyF');
    assert.equal(withAction('Gallop (Space)', WASD), 'Gallop (F or Space)');
    assert.equal(withAction('A and D run, Space jumps. Strike (J)'), 'A and D run, Space jumps. Strike (J)', 'a jump on Space is not the action');
    using('KeyA');
});

test('rhythm with one button: any side, Good at most', () => {
    const b = newBout({ chart: { cues: [{ at: 1000, dir: 'left' }, { at: 2000, dir: 'up', feint: true }], travel: 1000 } });
    assert.deepEqual([judge(b, 'any', 1000)].map(e => [e.type, e.dir]), [['good', 'left']]);
    assert.equal(judge(b, 'any', 2000).type, 'feint');
    assert.equal(judge(b, 'any', 5000).type, 'air');
});

test('dodge: a quick step goes faster for a moment, then has to rest', () => {
    const far = (dash) => { const s = newDodge({ rng: () => 0.5 }); const x = s.x; stepDodge(s, { x: 1, y: 0, dash }, 0.1); return [s.x - x, s]; };
    const [plain] = far(false); const [quick, s] = far(true);
    assert.ok(quick > plain * 2, `${quick} against ${plain}`);
    assert.equal(stepDodge(s, { x: 1, y: 0, dash: true }, 0.01).some(e => e.type === 'dash'), false, 'not again at once');
    for (let t = 0; t < STEP.wait; t += 0.05) stepDodge(s, {}, 0.05);
    assert.equal(stepDodge(s, { dash: true }, 0.01).some(e => e.type === 'dash'), false, 'standing still it is kept');
    assert.equal(stepDodge(s, { x: -1, dash: true }, 0.01).some(e => e.type === 'dash'), true);
});
