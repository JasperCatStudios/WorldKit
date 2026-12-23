import test from 'node:test';
import assert from 'node:assert/strict';
import { createPace, LEVELS } from '../src/sharpness.js';

/** Runs a device for some seconds: cost(level) is how long one of its frames takes. */
function run(cost, seconds = 60, pace = createPace(), from = 1000) {
    let t = from; const end = t + seconds * 1000; const seen = new Set();
    while (t < end) { t += cost(pace.level()); pace.frame(t); seen.add(pace.level()); }
    return { level: pace.level(), seen: Math.max(...seen), pace, t };
}

test('a device that keeps up is left as sharp as it began, at 60 and at 120 frames', () => {
    assert.equal(run(() => 16.7).seen, 0);
    assert.equal(run(() => 8.3).seen, 0);
});

test('a slow one gives up the glows first, and no more than it needs', () => {
    assert.equal(run(l => (LEVELS[l].glow ? 30 : 16.7)).level, 1);
    assert.equal(run(l => (LEVELS[l].glow ? 4 : 0) + 9 * LEVELS[l].dots ** 2).level, 3, '36 ms at two dots, 23 at 1.6, 15 at 1.3');
});

test('where fewer dots do not help, the picture is not left blurred', () => {
    assert.equal(run(() => 33.3).level, 0, 'a screen that shows thirty a second');
    assert.equal(run(l => (LEVELS[l].glow ? 45 : 33)).level, 1, 'only the glows helped');
});

test('a pause or being asked twice in a frame is not a slow frame', () => {
    const pace = createPace(); let t = 1000;
    for (let i = 0; i < 2000; i++) { t += i % 50 ? 16.7 : 900; pace.frame(t); pace.frame(t + 0.4); }
    assert.equal(pace.level(), 0);
});
