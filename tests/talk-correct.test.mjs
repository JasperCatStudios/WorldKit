import test from 'node:test';
import assert from 'node:assert/strict';
import { addTalkEntry, normalizeTalkStore, updateTalkEntry, talkEmbedText, talkRecallItem, talkTextFix, followTalkText } from '../src/talk-log.js';

/* Putting a game's or fight's own record right: the search text and what the story is told follow, and what was said stays. */

const [WRONG, RIGHT] = ['Monday, December 28, 1192', 'Sunday, December 27, 1192'];
const spar = (more = {}) => ({ id: 't1', at: 5, title: 'Spar vs Dimitri', with: ['Dimitri'], sideA: ['Felix'], sideB: ['Dimitri'], date: WRONG, lines: [{ who: 'Felix', text: 'Again (tomorrow).' }], result: 'Dimitri won after 3 rounds', ...more });
const storeWith = (...list) => normalizeTalkStore({ combat: list });

test('a corrected date is in the record, the search text and the recalled text, with every line kept', () => {
    const store = storeWith(spar());
    const after = updateTalkEntry(store, 'combat', 't1', { date: RIGHT });
    assert.equal(store.combat[0].date, RIGHT);
    assert.deepEqual(after.lines, [{ who: 'Felix', text: 'Again (tomorrow).' }]);
    for (const text of [talkEmbedText(after, 'combat'), talkRecallItem(after)]) {
        assert.ok(text.includes(RIGHT)); assert.ok(!text.includes(WRONG)); assert.ok(text.includes('Again (tomorrow).'));
    }
    assert.deepEqual(normalizeTalkStore(JSON.parse(JSON.stringify(store))), store, 'and it is still so when the chat is opened again');
});

test('recording the fight again, for a line said after it, keeps the correction and the day it was on', () => {
    const store = storeWith(spar());
    updateTalkEntry(store, 'combat', 't1', { date: RIGHT, title: 'Rematch' });
    addTalkEntry(store, 'combat', spar({ date: 'Friday, January 01, 1193', lines: [{ who: 'Felix', text: 'Again (tomorrow).' }, { who: 'Dimitri', text: 'Gladly.' }] }));
    assert.equal(store.combat[0].date, RIGHT); assert.equal(store.combat[0].title, 'Rematch'); assert.equal(store.combat[0].lines.length, 2);
    const other = storeWith(spar());
    addTalkEntry(other, 'combat', spar({ date: 'Friday, January 01, 1193' }));
    assert.equal(other.combat[0].date, WRONG, 'uncorrected too: it happened when it happened');
    const game = normalizeTalkStore({ games: [spar({ result: '' })] });
    addTalkEntry(game, 'games', spar({ result: 'Felix won' }));
    assert.equal(game.games[0].result, 'Felix won', 'an ending that comes later is still taken');
});

test('an entry is never emptied or invented', () => {
    const store = storeWith(spar({ lines: [] }));
    assert.equal(updateTalkEntry(store, 'combat', 't1', { result: '' }), null);
    assert.equal(store.combat[0].result, 'Dimitri won after 3 rounds');
    assert.equal(updateTalkEntry(store, 'combat', 'gone', { date: RIGHT }), null);
    assert.equal(updateTalkEntry(store, 'combat', 't1', { title: ' ' }).title, 'Spar vs Dimitri');
    assert.equal(updateTalkEntry(store, 'combat', 't1', { date: '' }).date, '', 'a date can be taken out');
});

test('a date that was only corrected in the search text is found, and making it leaves no own words behind', () => {
    const before = spar({ lines: [] });
    const text = `Fight: Spar vs Dimitri, Felix against Dimitri (${RIGHT}).\nResult: Dimitri won after 3 rounds`;
    const fix = talkTextFix(before, text, 'combat');
    assert.deepEqual(fix, { date: RIGHT });
    const after = updateTalkEntry(storeWith(before), 'combat', 't1', fix);
    assert.equal(followTalkText(before, after, text, 'combat'), '');
    assert.deepEqual(talkTextFix(before, talkEmbedText(before, 'combat'), 'combat'), {});
    assert.deepEqual(talkTextFix(before, 'the time Felix lost his temper', 'combat'), {}, 'words of another kind say nothing about it');
});

test('own search words stay when the entry is put right, with the corrected parts in them', () => {
    const before = spar();
    const text = `${talkEmbedText(before, 'combat')}\nthe training ground at dawn`;
    const after = updateTalkEntry(storeWith(before), 'combat', 't1', { date: RIGHT, title: 'Rematch', result: 'Felix won' });
    assert.equal(followTalkText(before, after, text, 'combat'), `${talkEmbedText(after, 'combat')}\nthe training ground at dawn`);
    assert.equal(followTalkText(before, after, 'training ground', 'combat'), 'training ground');
});
