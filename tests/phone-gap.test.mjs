import test from 'node:test';
import assert from 'node:assert/strict';
import { initiativeReason } from '../src/phone-gap-core.js';

const base = { name: 'Mira', first: false, known: true, userLast: false, minutes: 100, storyIdle: 0, idleMin: 0 };

test('a first message says it is one and claims no days of silence', () => {
    const said = initiativeReason({ ...base, first: true, minutes: 9999, storyIdle: 99, idleMin: 999 });
    assert.match(said, /very first message/);
    assert.doesNotMatch(said, /\d/);
});
test('a gap nobody knows names no number', () => {
    for (const userLast of [true, false]) assert.doesNotMatch(initiativeReason({ ...base, known: false, userLast, minutes: 9000 }), /\d/);
});
test('a gap that is known reads as it did before', () => {
    assert.equal(initiativeReason({ ...base, userLast: true }), 'Mira wrote to you last and you never answered; 100 minutes have passed.');
    assert.equal(initiativeReason({ ...base, minutes: 7 * 1440 }), 'You have not talked for 7 days. You noticed the silence.');
    assert.match(initiativeReason({ ...base, storyIdle: 50 }), /paused for 50 minutes/);
    assert.match(initiativeReason({ ...base, idleMin: 180 }), /away for 3 hours/);
    assert.match(initiativeReason(base), /quiet for 100 minutes/);
});
