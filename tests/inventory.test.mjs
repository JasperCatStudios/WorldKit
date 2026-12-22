import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStore, applyTurn, revertTurn, parseInventoryText, applyInventoryEdit, giveItem } from '../src/inventory-core.js';
import { freePresetId, allPresets } from '../src/item-database.js';

const settings = { includeNpcs: true, trackGold: true };
const names = (p) => p.items.map(i => `${i.name}x${i.qty}`);

test('a garbled count takes one, not the whole stack', () => {
    const store = normalizeStore({});
    applyTurn(store, { people: [{ name: 'Me', add: [{ name: 'Arrow', qty: 50 }] }] }, settings, { player: 'Me', key: '1' });
    applyTurn(store, { people: [{ name: 'Me', remove: [{ name: 'Arrow', qty: 'two' }] }] }, settings, { player: 'Me', key: '2' });
    assert.deepEqual(names(store.people[0]), ['Arrowx49']);
    applyTurn(store, { people: [{ name: 'Me', remove: [{ name: 'Arrow', qty: 'all' }] }] }, settings, { player: 'Me', key: '3' });
    assert.deepEqual(names(store.people[0]), []);
});

test('a mistyped money line keeps that person and their items where they were', () => {
    const store = normalizeStore({});
    applyTurn(store, { people: [{ name: 'Me', add: [{ name: 'Sword' }] }, { name: 'Bob', gold: 50, add: [{ name: 'Axe', qty: 3 }] }] },
        settings, { player: 'Me', known: ['Bob'], key: '1' });
    const parsed = parseInventoryText('Me | MONEY: 0\nITEM: Sword\nBob | MONEY: 1,000\nITEM: Axe | QTY: 3\n');
    applyInventoryEdit(store, parsed, settings, { removeMissing: true, keep: ['Me'] });
    const me = store.people.find(p => p.name === 'Me');
    const bob = store.people.find(p => p.name === 'Bob');
    assert.ok(bob, 'Bob was removed');
    assert.deepEqual(names(me), ['Swordx1']);
    assert.deepEqual(names(bob), ['Axex3']);
    assert.equal(bob.gold, 1000);
    assert.equal(parseInventoryText('Bob | MONEY: -5')[0].gold, null);
});

test('reverting several turns newest first gets back to before the oldest', () => {
    const store = normalizeStore({});
    store.people.push({ ...normalizeStore({ people: [{ name: 'Me', player: true, tracked: true }] }).people[0] });
    applyTurn(store, { people: [{ name: 'Me', add: [{ name: 'Sword' }] }] }, settings, { player: 'Me', key: '5', messageId: 5 });
    applyTurn(store, { people: [{ name: 'Me', add: [{ name: 'Shield' }] }] }, settings, { player: 'Me', key: '7', messageId: 7 });
    for (const t of store.turns.slice().sort((a, b) => b.messageId - a.messageId)) revertTurn(store, t.key);
    assert.deepEqual(names(store.people.find(p => p.name === 'Me')), []);
});

test('a new preset named like another gets its own id', () => {
    const presets = allPresets({ presets: [{ id: 'preset_starter_kit', name: 'Starter Kit', items: [] }] });
    assert.equal(freePresetId(presets, 'Starter Kit'), 'preset_starter_kit_2');
    assert.ok(!presets.some(p => p.id === freePresetId(presets, "Thief's Tools")));
});

test('taking back a reply keeps what was given by hand after it', async () => {
    const { giveItem: give } = await import('../src/inventory-core.js');
    const store = normalizeStore({});
    applyTurn(store, { people: [{ name: 'Me', add: [{ name: 'Sword' }] }] }, settings, { player: 'Me', key: '5', messageId: 5 });
    give(store.people[0], { name: 'Key' });
    revertTurn(store, '5');
    assert.deepEqual(names(store.people[0]), ['Keyx1']);
});

test('after a failed write, the newer characters kept in settings win at the next start', async () => {
    const { chooseCharacters } = await import('../src/character-store-core.js');
    const file = [{ id: 'a', name: 'Old' }];
    const inline = [{ id: 'a', name: 'New' }];
    assert.equal(chooseCharacters(file, inline).use, file);
    const pick = chooseCharacters(file, inline, { pending: true });
    assert.equal(pick.use, inline);
    assert.equal(pick.migrate, true);
});
