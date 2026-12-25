import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    allDbItems, allPresets, saveDbItem, removeDbItem, savePreset, removePreset, editsBuiltIn, freeItemId, filterDbItems, itemCategories,
} from '../src/item-database.js';

test('saving a new item adds it, saving it again with the same id replaces it', () => {
    let db = saveDbItem({}, { id: 'my_sword', name: 'Sword', category: 'Weapon', price: 100 });
    db = saveDbItem(db, { id: 'my_sword', name: 'Long Sword', category: 'Weapon', price: 120 });
    assert.equal(db.items.length, 1);
    assert.equal(db.items[0].name, 'Long Sword');
    assert.equal(db.items[0].price, 120);
});

test('editing a built-in keeps your version in its place, and deleting it brings the built-in back', () => {
    let db = saveDbItem({}, { id: 'ex_torch', name: 'Torch', category: 'Tool', price: 5, desc: 'Burns all night.' });
    const torch = allDbItems(db).filter(i => i.id === 'ex_torch');
    assert.equal(torch.length, 1);
    assert.equal(torch[0].builtIn, false);
    assert.equal(torch[0].price, 5);
    assert.ok(editsBuiltIn('ex_torch'));
    db = removeDbItem(db, 'ex_torch');
    const back = allDbItems(db).find(i => i.id === 'ex_torch');
    assert.equal(back.builtIn, true);
    assert.equal(back.price, 2);
});

test('an item with no name is not saved, and the database given is never changed', () => {
    const db = { items: [{ id: 'my_a', name: 'A', category: 'Item' }], presets: [] };
    const out = saveDbItem(db, { name: '   ' });
    assert.equal(out.items.length, 1);
    saveDbItem(db, { id: 'my_b', name: 'B' });
    assert.equal(db.items.length, 1);
});

test('presets save, replace and reset the same way', () => {
    let db = savePreset({}, { id: 'preset_travellers_pack', name: 'Traveller\'s Pack', gold: 50, items: [{ ref: 'Rope', qty: 2 }] });
    assert.equal(allPresets(db).find(p => p.id === 'preset_travellers_pack').gold, 50);
    db = removePreset(db, 'preset_travellers_pack');
    assert.equal(allPresets(db).find(p => p.id === 'preset_travellers_pack').gold, 20);
});

test('a new id is never one already taken', () => {
    const items = [{ id: 'my_rope' }, { id: 'my_rope_2' }];
    assert.equal(freeItemId(items, 'Rope'), 'my_rope_3');
    assert.equal(freeItemId(items, 'Silk'), 'my_silk');
});

test('search and category filter, and the category list', () => {
    const items = allDbItems({});
    assert.deepEqual(filterDbItems(items, { category: 'Potion' }).map(i => i.name), ['Antidote', 'Healing Potion']);
    assert.deepEqual(filterDbItems(items, { search: 'hemp' }).map(i => i.name), ['Rope']);
    const cats = itemCategories(items);
    assert.equal(cats.find(c => c.name === 'Tool').count, 3);
});
