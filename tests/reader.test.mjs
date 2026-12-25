import test from 'node:test';
import assert from 'node:assert/strict';
import { keptName, withKeptNames, readerBudget, statesBudget } from '../src/reader-core.js';
import * as V from '../src/vitals-core.js';
import * as I from '../src/inventory-core.js';

const names = ['Reina', 'Renji', 'Rukia Kuchiki', 'Byakuya', 'Ichigo'];

test('a full name finds the short profile name, and the other way round', () => {
    assert.equal(keptName('Renji Abarai', { names }), 'Renji');
    assert.equal(keptName('reina valdez', { names }), 'Reina');
    assert.equal(keptName('Rukia', { names }), 'Rukia Kuchiki');
    assert.equal(keptName('Renjiro', { names }), 'Renjiro', 'whole words only');
    assert.equal(keptName('Ichigo Kurosaki', { names: [...names, 'Ichigo Kurosaki'] }), 'Ichigo Kurosaki', 'the exact name wins');
    assert.equal(keptName('Hans', { names: ['Hans Gruber', 'Hans Zimmer'] }), 'Hans', 'two could be meant: nobody is guessed');
    const roster = { idOf: (n) => (n === 'Captain Kuchiki' ? 'b' : ''), nameOf: () => 'Byakuya' };
    assert.equal(keptName('Captain Kuchiki', { names, roster }), 'Byakuya');
});

test('vitals and inventory keep what a full-name, cut-off answer says', () => {
    const cut = '{"people":[{"name":"Reina Valdez","health":70,"reason":"a wound"},{"name":"Renji Abarai","energy":40},{"name":"Orihime","mood":{"wor';
    const update = V.parseUpdate(cut);
    assert.deepEqual(update.people.map(p => p.name), ['Reina Valdez', 'Renji Abarai']);
    const store = V.normalizeStore({});
    const settings = V.normalizeVitalsSettings({ enabled: true });
    V.applyTurn(store, withKeptNames(update, { names }), settings, { key: '1', known: names, player: 'Reina' });
    assert.deepEqual(store.people.map(p => p.name), ['Reina', 'Renji']);
    assert.ok(store.people[0].history.length);
    V.revertTurn(store, '1');
    assert.equal(store.people[0].health, 100);
    assert.equal(store.people[0].history.length, 0, 'a deleted reply leaves no lines behind');
    assert.deepEqual(I.parseUpdate('{"people":[{"name":"Reina","add":[{"name":"Rope","qty":1}]},{"name":"Ren').people.length, 1);
    assert.deepEqual(I.parseUpdate('nothing').people, []);
});

test('answers get the room they need', () => {
    assert.equal(readerBudget(600, 4), 600);
    assert.equal(readerBudget(600, 12), 960);
    assert.equal(statesBudget(3000, ''), 3000);
    assert.equal(statesBudget(3000, 'x'.repeat(19000)), 7917);
    assert.equal(statesBudget(3000, 'x'.repeat(900000)), 16000);
    assert.equal(statesBudget(20000, 'x'.repeat(9000)), 20000);
});
