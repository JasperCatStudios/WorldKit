import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrackerTitle } from '../src/tracker-text-copy.js';

test('a tracker title is told from a sentence that has the word in it', () => {
    assert.ok(isTrackerTitle('\u{1F3AC} INTERNAL STATES (Turn: 12) ', 'INTERNAL STATES'));
    assert.ok(isTrackerTitle('Internal States', 'INTERNAL STATES'));
    assert.ok(isTrackerTitle('\u2764\uFE0F VITALS', 'VITALS'));
    assert.ok(!isTrackerTitle('Her vitals were fading', 'VITALS'));
    assert.ok(!isTrackerTitle('Inventory of the old castle, written by the steward in the winter', 'INVENTORY'));
    assert.ok(!isTrackerTitle('INVENTORYLIST', 'INVENTORY'));
    assert.ok(!isTrackerTitle('', 'VITALS'));
});
