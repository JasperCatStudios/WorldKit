import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileTurns } from '../src/turn-reconcile-core.js';

const chat = (dates) => dates.map(d => ({ send_date: d }));

test('deleting an earlier message moves later turns and takes back only the deleted one', () => {
    const turns = [
        { key: '3', messageId: 3, sendDate: 'd3' },
        { key: '5', messageId: 5, sendDate: 'd5' },
        { key: '9', messageId: 9, sendDate: 'd9' },
    ];
    const after = chat(['d0', 'd1', 'd2', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9']);   // message 3 deleted
    const { gone, moved } = reconcileTurns(turns, after, after.length);
    assert.deepEqual(gone, ['3']);
    assert.deepEqual(moved.map(m => [m.turn.key, m.at]), [['5', 4], ['9', 8]]);
});

test('turns with no date keep the old rule', () => {
    const { gone } = reconcileTurns([{ key: '5', messageId: 5 }, { key: '7', messageId: 7 }], chat(['a', 'b', 'c', 'd', 'e', 'f']), 6);
    assert.deepEqual(gone, ['7']);
});
