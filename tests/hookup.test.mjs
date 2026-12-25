import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as H from '../src/cognition-hookup-core.js';
import { sortEntries, FIND_SORT_IDS } from '../src/character-find-core.js';
import { findPronouns } from '../src/cognition-names-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const tea = (store, day = 'story:Garland Moon 3', grade = 'good') => H.activityRecords(store, {
    holderId: 'c_jeralt', holderName: 'Jeralt', playerId: P, playerName: 'Byleth', label: 'Tea Time', grade, date: 'Garland Moon 3', day,
    lines: [{ who: 'Byleth', text: 'Chamomile again?' }, { who: 'Jeralt', text: 'It reminds me of the road.' }, { who: 'Sothis', text: 'Not in the card list.' }],
});

test('an activity leaves the partner a memory and a moment toward the player, with names', () => {
    const s = S.emptyStore();
    const made = tea(s);
    assert.equal(made.memory.holder, 'c_jeralt');
    assert.equal(made.moment.from, 'c_jeralt');
    assert.equal(made.moment.to, P);
    assert.match(made.memory.summary, /Jeralt and Byleth spent time on Tea Time together, and it went well\./);
    assert.deepEqual(findPronouns(made.memory.summary), []);
    assert.deepEqual(findPronouns(made.moment.text), []);
    // The partner's words first, and only words of the two who were there.
    assert.equal(made.memory.quotes[0].speaker, 'Jeralt');
    assert.equal(made.memory.quotes.length, 2);
    assert.ok(!made.memory.quotes.some(q => q.speaker === 'Sothis'));
});

test('once per partner per in-story day', () => {
    const s = S.emptyStore();
    const made = tea(s);
    S.addRecord(s, 'memory', made.memory);
    S.addRecord(s, 'moment', made.moment);
    assert.equal(tea(s), null);
    assert.ok(tea(s, 'story:Garland Moon 4'));
    assert.equal(s.memories[0].source.type, 'activity');
});

test('nothing for a partner with no card or for the player', () => {
    const s = S.emptyStore();
    assert.equal(H.activityRecords(s, { holderId: '', holderName: 'Nobody', playerId: P, playerName: 'Byleth', label: 'Tea', day: 'x' }), null);
});

test('how a character sees the player, and who has shared the most', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father', stance_tags: ['fond'] });
    assert.match(H.viewLine(s, roster, 'c_jeralt', P), /JERALT'S VIEW OF BYLETH: Protective father \(fond\)/);
    assert.equal(H.viewLine(s, roster, 'c_rhea', P), '');
    S.addRecord(s, 'moment', { from: 'c_rhea', to: P, text: 'Rhea blessed Byleth.' });
    S.addRecord(s, 'moment', { from: 'c_jeralt', to: P, text: 'Jeralt laughed with Byleth.' });
    S.addRecord(s, 'moment', { from: P, to: 'c_jeralt', text: 'Byleth thanked Jeralt.' });
    const counts = H.sharedCounts(s, roster, P);
    assert.equal(counts.get('jeralt'), 2);
    assert.equal(counts.get('rhea'), 1);
    assert.ok(FIND_SORT_IDS.includes('shared'));
    const sorted = sortEntries([{ name: 'Alois' }, { name: 'Rhea' }, { name: 'Jeralt' }], 'shared', { shared: counts });
    assert.deepEqual(sorted.map(e => e.name), ['Jeralt', 'Rhea', 'Alois']);
});
