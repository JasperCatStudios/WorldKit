import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLibrary, hasAbility, carriedWeapon, carriersOf } from '../src/library-core.js';

const things = [
    { kind: 'items', id: 'tea', name: 'Salt Tea', words: 'Drink. Warm.' },
    { kind: 'weapons', id: 'fang', name: 'Old Salt Fang', words: 'Sword' },
    { kind: 'enemies', id: 'crab', name: 'Crab', words: 'Lives in salt water' },
    { kind: 'techniques', id: 'cafe', name: 'Café Step', words: 'Support' },
];
const names = (q) => searchLibrary(things, q).map(x => x.name);

test('one search over every list: names that start with it, names that hold it, then the words', () => {
    assert.deepEqual(names('salt'), ['Salt Tea', 'Old Salt Fang', 'Crab']);
    assert.deepEqual(names('water crab'), ['Crab'], 'every word, anywhere');
    assert.deepEqual(names('CAFE'), ['Café Step'], 'accents and capitals do not matter');
    assert.deepEqual(names('  '), []);
    assert.deepEqual(names('zzz'), []);
});

test('who has a thing', () => {
    const sheet = { abilities: ['luna'], gear: { items: [{ id: 'i1', name: 'salt fang' }, { id: 'i2', name: 'Bomb', tool: true }] } };
    assert.equal(hasAbility(sheet, 'luna'), true);
    assert.equal(hasAbility(null, 'luna'), false);
    assert.equal(carriedWeapon(sheet, 'Salt Fang').id, 'i1');
    assert.equal(carriedWeapon(sheet, 'Bomb'), null, 'a tool is not a weapon');
    assert.deepEqual(carriersOf([{ name: 'Ilsa', items: [{ name: 'salt tea', qty: 3 }] }, { name: 'Corvin' }], 'Salt Tea'), [{ name: 'Ilsa', qty: 3 }]);
});
