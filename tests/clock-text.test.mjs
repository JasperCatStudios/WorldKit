import test from 'node:test';
import assert from 'node:assert/strict';
import { clockText } from '../src/calendar-core.js';
import { stampParts } from '../src/phone-bridge.js';

test('the phone tells the time the way the scenes do', () => {
    assert.deepEqual([[0, 5], [9, 0], [12, 30], [13, 7], [23, 59]].map(x => clockText(...x)), ['12:05 AM', '9:00 AM', '12:30 PM', '1:07 PM', '11:59 PM']);
    assert.match(stampParts({ ts: new Date(2026, 11, 13, 21, 5).getTime() }).when, /^2026-12-13 9:05 PM$/);
});
