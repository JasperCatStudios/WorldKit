import test from 'node:test';
import assert from 'node:assert/strict';
import { nameSet, onlineShare, ONLINE_DEFAULT, firstSaved, onlineSeed, isOnline, seenHoursAgo, unknownNumber, statusLine, mayTextFirst, sortContacts, CONTACT_SORTS } from '../src/phone-contacts-core.js';

const people = Array.from({ length: 200 }, (_, i) => `Person ${i}`);

test('nameSet keeps only name -> true', () => {
    assert.deepEqual(nameSet({ Byleth: true, Dimitri: false, '': true, Edelgard: 'yes' }), { Byleth: true });
    assert.deepEqual(nameSet(null), {});
    assert.deepEqual(nameSet(['Byleth']), {});
});

test('onlineShare is a whole percent from 5 to 100', () => {
    assert.equal(onlineShare(30), 30);
    assert.equal(onlineShare(0), 5);
    assert.equal(onlineShare(250), 100);
    assert.equal(onlineShare(42.6), 43);
    assert.equal(onlineShare('nope'), ONLINE_DEFAULT);
});

test('firstSaved saves who was switched on or has a conversation, never a group', () => {
    const isPerson = (id) => !id.startsWith('#');
    const saved = firstSaved({ active: { Byleth: true, Dimitri: false, '#group1': true }, threads: { Claude: [{ who: 'char' }], Hilda: [], '#group1': [{}] }, saved: { Sothis: true } }, isPerson);
    assert.deepEqual(saved, { Sothis: true, Byleth: true, Claude: true });
});

test('onlineSeed changes four times a story day', () => {
    const d = 'Garland Moon 3';
    const seeds = new Set(Array.from({ length: 24 }, (_, h) => onlineSeed({ dateText: d, hour: h })));
    assert.equal(seeds.size, 4);
    assert.notEqual(onlineSeed({ dateText: d, hour: 9 }), onlineSeed({ dateText: 'Garland Moon 4', hour: 9 }));
});

test('about the chosen share of 200 people is online, a different set each part of the day', () => {
    const a = onlineSeed({ dateText: 'Day 1', hour: 8 });
    const b = onlineSeed({ dateText: 'Day 1', hour: 14 });
    const onA = people.filter(n => isOnline(n, a, 30));
    const onB = people.filter(n => isOnline(n, b, 30));
    assert.ok(onA.length > 35 && onA.length < 85, `30% of 200 came out as ${onA.length}`);
    assert.notDeepEqual(onA, onB);
    // the same name, the same part of the day: the same answer
    assert.deepEqual(people.filter(n => isOnline(n, a, 30)), onA);
    assert.equal(people.filter(n => isOnline(n, a, 100)).length, 200);
    assert.ok(people.filter(n => isOnline(n, a, 5)).length < 25);
});

test('seenHoursAgo is 1 to 9 hours and steady within a part of the day', () => {
    const s = onlineSeed({ dateText: 'Day 1', hour: 20 });
    for (const n of people) { const h = seenHoursAgo(n, s); assert.ok(h >= 1 && h <= 9); assert.equal(seenHoursAgo(n, s), h); }
});

test('unknownNumber is the same for one name and looks like a phone number', () => {
    assert.match(unknownNumber('Felix'), /^\(555\) \d{3}-\d{4}$/);
    assert.equal(unknownNumber('Felix'), unknownNumber('Felix'));
    assert.notEqual(unknownNumber('Felix'), unknownNumber('Sylvain'));
});

test('statusLine', () => {
    assert.equal(statusLine({ muted: true, online: true }), 'Muted');
    assert.equal(statusLine({ inScene: true, online: true }), 'With you in the scene');
    assert.equal(statusLine({ online: true }), 'Online');
    assert.equal(statusLine({ online: false, seen: 4 }), 'Offline, seen 4 h ago');
    assert.equal(statusLine({ online: true, saved: false }), 'Online · not saved');
});

test('mayTextFirst: online, unmuted, away, and somebody known', () => {
    assert.equal(mayTextFirst({ online: true, hasThread: true }), true);
    assert.equal(mayTextFirst({ online: true, saved: true }), true);
    assert.equal(mayTextFirst({ online: true, known: true }), true);
    assert.equal(mayTextFirst({ online: true }), false, 'a stranger never texts first');
    assert.equal(mayTextFirst({ online: false, saved: true }), false);
    assert.equal(mayTextFirst({ online: true, saved: true, muted: true }), false);
    assert.equal(mayTextFirst({ online: true, saved: true, inScene: true }), false);
});

test('sortContacts: online first, favourites first in each part, with headings', () => {
    const on = new Set(['Claude', 'Hilda']);
    const fav = new Set(['Lorenz', 'Hilda']);
    const how = { online: n => on.has(n), fav: n => fav.has(n), factionOf: () => '', factionRank: () => 0 };
    const out = sortContacts(['Lorenz', 'Claude', 'Ignatz', 'Hilda', 'Annette'], { ...how, sort: 'online' });
    assert.deepEqual(out.map(r => r.name), ['Hilda', 'Claude', 'Lorenz', 'Annette', 'Ignatz']);
    assert.deepEqual(out.map(r => r.head), ['Online now', null, 'Offline', null, null]);
});

test('sortContacts: by faction in the Characters menu order', () => {
    const fac = { Dimitri: 'Blue Lions', Edelgard: 'Black Eagles', Claude: 'Golden Deer', Felix: 'Blue Lions', Jeralt: '' };
    const order = ['', 'Black Eagles', 'Blue Lions', 'Golden Deer'];
    const how = { online: () => false, fav: n => n === 'Felix', factionOf: n => fac[n], factionRank: n => order.indexOf(fac[n]) };
    const out = sortContacts(Object.keys(fac), { ...how, sort: 'faction' });
    assert.deepEqual(out.map(r => r.name), ['Jeralt', 'Edelgard', 'Felix', 'Dimitri', 'Claude']);
    assert.deepEqual(out.map(r => r.head), ['No faction', 'Black Eagles', 'Blue Lions', null, 'Golden Deer']);
});

test('sortContacts: A to Z with favourites on top, and an unknown sort falls back to online', () => {
    const how = { online: n => n === 'Zelda', fav: n => n === 'Mia', factionOf: () => '', factionRank: () => 0 };
    const out = sortContacts(['bob', 'Zelda', 'Mia', 'Amy'], { ...how, sort: 'az' });
    assert.deepEqual(out.map(r => r.name), ['Mia', 'Amy', 'bob', 'Zelda']);
    assert.deepEqual(out.map(r => r.head), ['Favourites', 'A', 'B', 'Z']);
    assert.equal(sortContacts(['bob', 'Zelda'], { ...how, sort: 'weird' })[0].name, 'Zelda');
    assert.deepEqual([...CONTACT_SORTS], ['online', 'faction', 'az']);
});
