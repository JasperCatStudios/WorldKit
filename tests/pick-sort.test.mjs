import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/cognition-store-core.js';
import * as K from '../src/cognition-pick-core.js';
import * as Q from '../src/cognition-sort-core.js';
import { undoTidy } from '../src/cognition-consolidate-core.js';

const people = [
    { id: 'c_wren', name: 'Wren Halloway' },
    { id: 'c_aldous', name: 'Aldous Halloway', aliases: [{ pattern: 'the Warden' }] },
    { id: 'c_tamsin', name: 'Tamsin Vey' },
    { id: 'c_corin', name: 'Corin Ashdown' },
    { id: 'p_jessie', name: 'Jessie', player: true },
];

test('the people picker finds by name, word and alias, cast first, and keeps unlisted names apart', () => {
    assert.deepEqual(K.matchPeople(people, 'hal').map(p => p.id), ['c_aldous', 'c_wren']);
    assert.deepEqual(K.matchPeople(people, 'hal', { first: ['c_wren'] }).map(p => p.id), ['c_wren', 'c_aldous']);
    const warden = K.matchPeople(people, 'warden');
    assert.equal(warden[0].id, 'c_aldous');
    assert.equal(warden[0].via, 'the Warden');
    assert.deepEqual(K.matchPeople(people, '', { first: ['c_tamsin'] }).map(p => p.id), ['c_tamsin']);
    assert.deepEqual(K.matchPeople(people, 'vey', { exclude: ['c_tamsin'] }), []);
    assert.equal(K.exactPerson(people, 'the warden')?.id, 'c_aldous');
    assert.equal(K.exactPerson(people, 'Old Pell'), null);
    const v = K.unlistedValue('  Old   Pell ');
    assert.equal(v, 'npc:Old Pell');
    assert.ok(K.isUnlisted(v));
    assert.equal(K.unlistedValue('  '), '');
    const roster = S.makeRoster([{ id: 'c_wren', name: 'Wren Halloway' }], null);
    assert.equal(roster.nameOf(v), 'Old Pell');
});

test('old memories are marked unsorted, sorted in a batch, and the batch can be undone', () => {
    const s = S.emptyStore();
    const a = S.addRecord(s, 'memory', { holder: 'c_wren', summary: 'Wren and Tamsin swore to keep the lantern lit.', type: 'episodic' });
    const b = S.addRecord(s, 'memory', { holder: 'c_wren', summary: 'Wren fears the deep cellars.', type: 'episodic' });
    S.addRecord(s, 'memory', { holder: 'c_wren', summary: 'A new one.', type: 'bond' });
    assert.ok(a.unsorted && b.unsorted);
    assert.equal(Q.unsortedMemories(s).length, 2);
    const { user, refs } = Q.buildSortPrompt(Q.unsortedMemories(s), id => people.find(p => p.id === id)?.name);
    assert.match(user, /M1\. Wren Halloway remembers:/);
    const r = Q.applySort(s, { kinds: [{ ref: 'M1', kind: 'bond' }, { ref: 'M2', kind: 'fear' }, { ref: 'M9', kind: 'goal' }] }, refs);
    assert.equal(r.sorted, 2);
    assert.equal(S.getRecord(s, 'memory', a.id).type, 'bond');
    assert.equal(S.getRecord(s, 'memory', b.id).type, 'fear');
    assert.equal(Q.unsortedMemories(s).length, 0);
    assert.equal(undoTidy(s), 'Sorted 2 memories into kinds');
    assert.equal(Q.unsortedMemories(s).length, 2);
});
