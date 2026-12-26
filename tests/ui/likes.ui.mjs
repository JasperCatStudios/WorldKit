import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * The Likes tab: picking from the item database and the world's activities by mouse, finger and keyboard, the offer to add what the
 * database lacks, what was saved before, and that nothing being typed is lost when something else changes.
 */
const t = await setup({ device: 'desktop' });
const { getSettings } = await t.load('src/settings.js');
const { buildLikesCard } = await t.load('src/ui-profile-likes.js');
const { databaseItems, itemDatabase, saveItemDatabase } = await t.load('src/inventory.js');
const { likesLineFor } = await t.load('src/likes-inject.js');
const d = t.document;

const reset = () => {
    d.body.replaceChildren();
    getSettings().enabled = true;
    getSettings().likes = {};
    getSettings().itemDatabase = { items: [
        { id: 'a', name: 'Sencha', category: 'Tea' }, { id: 'b', name: 'Matcha', category: 'Tea' }, { id: 'c', name: 'Miso Soup', category: 'Dish' }, { id: 'd', name: 'Hand Mirror', category: 'Gift' },
    ], presets: [] };
    t.window.WorldkitActivities = { tastes: () => ({ activities: ['Fishing', 'Sparring Kata'], dishes: [{ name: 'Miso Soup' }, { name: 'Fish Hotpot', desc: 'A pot.' }], teaCategory: 'Tea' }) };
};
const show = (char) => { const card = buildLikesCard(char); d.body.append(card); return card; };
const half = (card, kind, side) => card.querySelector(`[data-kind=${kind}]${side ? ` [data-side=${side}]` : ''}`);
const box = (el) => el.querySelector('input[role=combobox]');
const rows = (el) => [...el.querySelectorAll('.snpc-likes-pick-list:not([hidden]) [role=option]')];
const names = (el) => rows(el).map(r => r.querySelector('.snpc-likes-pick-name').textContent);
const type = (input, words) => { input.focus(); input.value = words; t.fire(input, 'input'); };
const chips = (el) => [...el.querySelectorAll('.snpc-pref-chip > span')].map(c => c.textContent);
const mine = () => itemDatabase().items.map(i => i.name);

test('there are no topics, and an old card that holds some shows the rest of its likes', () => {
    reset();
    const card = show({ id: 'x', name: 'Mira', prefs: { likes: { tea: ['Sencha'], topic: ['Music'] }, dislikes: {} } });
    assert.ok(!/topic|Music/i.test(card.textContent));
    assert.deepEqual(chips(half(card, 'tea', 'likes')), ['Sencha']);
});

test('pressing the box lists the teas; a press on one picks it, for likes and for dislikes', () => {
    reset();
    const char = { id: 'x', name: 'Mira' };
    const card = show(char);
    const likes = half(card, 'tea', 'likes');
    t.tap(box(likes));
    assert.deepEqual(names(likes), ['Matcha', 'Sencha']);
    t.tap(rows(likes)[1]);
    assert.deepEqual(char.prefs.likes.tea, ['Sencha']);
    assert.equal(rows(likes).length, 0, 'the list closes');
    const no = half(card, 'tea', 'dislikes');
    t.tap(box(no));
    t.tap(rows(no)[1]);
    assert.deepEqual([char.prefs.likes.tea, char.prefs.dislikes.tea], [[], ['Sencha']], 'a change of mind moves it over');
    t.tap(likes.querySelector('.snpc-likes-pick-arrow'));
    assert.equal(rows(likes).length, 2, 'the arrow opens it too');
    t.tap(d.body);
    assert.equal(rows(likes).length, 0, 'a press elsewhere closes it');
    t.tap(no.querySelector('[aria-label="Remove Sencha"]'));
    assert.equal('prefs' in char, false, 'emptied: the card carries nothing');
});

test('with the keyboard: type, move, Enter, Escape', () => {
    reset();
    const char = { id: 'x', name: 'Mira' };
    const el = half(show(char), 'activity', 'likes');
    type(box(el), 'kata');
    assert.deepEqual(names(el), ['Sparring Kata']);
    t.key('Enter');
    assert.deepEqual(char.prefs.likes.activity, ['Sparring Kata']);
    t.key('ArrowDown');
    assert.equal(rows(el).length, 2);
    let reached = false;
    const parent = () => { reached = true; };
    d.addEventListener('keydown', parent);
    t.key('Escape');
    d.removeEventListener('keydown', parent);
    assert.equal(rows(el).length, 0);
    assert.equal(reached, false, 'Escape closes the list, not the window around it');
    type(box(el), 'knitting');
    assert.equal(rows(el).length, 0, 'an activity is no item: nothing to add');
    assert.match(el.textContent, /No activity of this world matches/);
    t.key('Enter');
    assert.deepEqual(char.prefs.likes.activity, ['Sparring Kata']);
});

test('an unknown item is offered to the database: no adds nothing, yes adds it in the right category and picks it', () => {
    reset();
    const char = { id: 'x', name: 'Mira' };
    const el = half(show(char), 'tea', 'likes');
    type(box(el), 'Moon Tea');
    assert.deepEqual(names(el), ['Add “Moon Tea” to the item database...']);
    t.key('Enter');
    assert.equal('prefs' in char, false, 'not picked yet');
    assert.equal(el.querySelector('.snpc-likes-add select').value, 'Tea');
    t.tap(t.button(el, 'Don\'t add it'));
    assert.deepEqual([mine().includes('Moon Tea'), 'prefs' in char, !!el.querySelector('.snpc-likes-add')], [false, false, false]);
    type(box(el), 'Moon Tea');
    t.key('Enter');
    t.tap(t.button(el, 'Add and pick it'));
    assert.equal(databaseItems().find(i => i.name === 'Moon Tea').category, 'Tea');
    assert.deepEqual(char.prefs.likes.tea, ['Moon Tea']);
    assert.equal(el.querySelector('.is-missing'), null);
    type(box(el), 'moon tea');
    assert.deepEqual(names(el), ['Moon Tea'], 'it is there now, and is not offered again');
});

test('the favourite meal: a dish to cook that the database lacks makes the same offer', () => {
    reset();
    const char = { id: 'x', name: 'Mira' };
    const el = half(show(char), 'meal');
    t.tap(box(el));
    assert.deepEqual(names(el).slice(0, 2).sort(), ['Fish Hotpot', 'Miso Soup']);
    t.tap(rows(el).find(r => /Hotpot/.test(r.textContent)));
    assert.equal('prefs' in char, false);
    t.tap(t.button(el, 'Add and pick it'));
    assert.equal(char.prefs.favoriteMeal, 'Fish Hotpot');
    assert.equal(databaseItems().find(i => i.name === 'Fish Hotpot').desc, 'A pot.');
});

test('a saved value the database lacks stays, and its + makes the offer', () => {
    reset();
    const char = { id: 'x', name: 'Mira', prefs: { likes: { gift: ['Old Letter'] }, dislikes: {} } };
    const card = show(char);
    const el = half(card, 'gift', 'likes');
    assert.ok(el.querySelector('.is-missing'));
    t.tap(el.querySelector('[aria-label="Add Old Letter to the item database"]'));
    t.tap(t.button(el, 'Add and pick it'));
    assert.deepEqual([char.prefs.likes.gift, mine().includes('Old Letter'), !!card.querySelector('.is-missing')], [['Old Letter'], true, false]);
});

test('an item changed elsewhere redraws the chips and nothing else: what is typed stays, and the list reads the database afresh', async () => {
    reset();
    const char = { id: 'x', name: 'Mira', prefs: { likes: { tea: ['Sencha'] }, dislikes: {} } };
    const el = half(show(char), 'tea', 'likes');
    const input = box(el);
    type(input, 'mat');
    getSettings().itemDatabase = { items: [{ id: 'z', name: 'Black Tea', category: 'Tea' }], presets: [] };
    saveItemDatabase();
    for (let i = 0; i < 50; i++) await Promise.resolve();
    t.advance(50);
    assert.equal(box(el), input);
    assert.equal(input.value, 'mat');
    t.tap(d.body);
    input.value = ''; input.blur(); t.advance(50);
    assert.ok(el.querySelector('.is-missing'), 'Sencha is not in this database');
    t.tap(input);
    assert.deepEqual(names(el), ['Black Tea']);
});

test('nothing to pick from is said in plain words', () => {
    reset();
    getSettings().itemDatabase = {};
    delete t.window.WorldkitActivities;
    const card = show({ id: 'x', name: 'Mira' });
    t.tap(box(half(card, 'tea', 'likes')));
    assert.match(half(card, 'tea', 'likes').textContent, /There are no teas in the item database yet/);
    t.tap(box(half(card, 'activity', 'likes')));
    assert.match(half(card, 'activity', 'likes').textContent, /no activities to pick/);
});

test('on a phone the same, by touch', () => {
    reset();
    t.setDevice('phone');
    const char = { id: 'x', name: 'Mira' };
    const el = half(show(char), 'gift', 'likes');
    t.tap(box(el));
    t.tap(rows(el)[0]);
    assert.deepEqual(char.prefs.likes.gift, ['Hand Mirror']);
    t.setDevice('desktop');
});

test('the ticks decide what texts and Buzz are told, and a character with nothing set adds nothing', () => {
    reset();
    getSettings().characters = [{ id: 'm', name: 'Mira', prefs: { likes: { tea: ['Sencha'] }, dislikes: {} } }, { id: 'n', name: 'Dedue' }];
    const card = show(getSettings().characters[0]);
    const tick = (key) => card.querySelector(`input[data-likes=${key}]`);
    assert.match(likesLineFor('Mira', 'phone'), /Mira's tastes .*Likes: Sencha\./);
    assert.equal(likesLineFor('Dedue', 'phone'), '');
    assert.equal(likesLineFor('Nobody', 'phone'), '');
    tick('phone').checked = false; t.fire(tick('phone'), 'change');
    assert.equal(likesLineFor('Mira', 'phone'), '');
    assert.notEqual(likesLineFor('Mira', 'buzz'), '');
    tick('enabled').checked = false; t.fire(tick('enabled'), 'change');
    assert.equal(likesLineFor('Mira', 'buzz'), '');
    assert.equal(tick('buzz').disabled, true);
});

test('ten tabs opened and closed leave no listener on the page', () => {
    reset();
    const before = t.listeners().total;
    for (let i = 0; i < 10; i++) { const c = show({ id: 'x', name: 'Mira' }); t.tap(box(half(c, 'tea', 'likes'))); c.remove(); }
    t.tap(d.body);
    assert.equal(t.listeners().total, before);
});
