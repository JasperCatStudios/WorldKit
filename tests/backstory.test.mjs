import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/cognition-store-core.js';
import * as B from '../src/cognition-backstory-core.js';
import { groupIndex } from '../src/cognition-group-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { buildVoiceBlock } from '../src/cognition-voice-core.js';
import { relinkPeople, noteNames } from '../src/cognition-story-core.js';

const player = { id: 'player:me.png', name: 'Wren' };
const cards = () => [
    { id: 'c1', name: 'Oswin', category: 'Mill', backstory: [
        { id: 'p1', text: 'Oswin once crossed the marsh by lantern light.', when: 'Ten winters ago', about: { to: 'c2', name: 'Maribel' } },
        { id: 'p2', text: 'Oswin swore never to sell the mill.', big: true },
    ] },
    { id: 'c2', name: 'Maribel', category: 'Inn' },
    { id: 'c3', name: 'Oswin', category: 'Harbor', backstory: [{ id: 'p1', text: 'Oswin of the harbor lost a boat.' }] },
    { id: 'me', name: 'Wren', isPersona: true, backstory: [{ id: 'p9', text: 'Wren has a past.' }] },
];
const rosterOf = (list) => S.makeRoster(list, player);
const inject = { budgetTokens: 1200, reserveTokens: 200, perCharacter: 6 };

test('backstory is repaired: no empty pieces, no doubled IDs, an old save without any still loads', () => {
    assert.deepEqual(B.normalizeBackstory(undefined), []);
    assert.deepEqual(B.normalizeBackstory([null, 4, { text: '  ' }, { when: 'x' }]), []);
    const two = B.normalizeBackstory([{ id: 'a', text: 'One' }, { id: 'a', text: 'Two', about: 'Maribel' }]);
    assert.equal(new Set(two.map(p => p.id)).size, 2);
    assert.deepEqual(two[1].about, { to: '', name: 'Maribel' });
    assert.deepEqual(B.normalizeBackstory(two), two, 'repairing twice changes nothing');
    assert.deepEqual(S.normalizeStore({ version: 1 }).backstoryOff, []);
    assert.equal(B.normalizeBackstory(Array.from({ length: 500 }, () => ({ text: 'x' }))).length, B.BACKSTORY_MOST);
});

test('a character file carries it by name, and brings it back', () => {
    const file = JSON.parse(JSON.stringify(B.backstoryForExport(cards()[0].backstory)));
    assert.equal(JSON.stringify(file).includes('c2'), false, 'no ID of another card');
    const back = B.normalizeBackstory(file.backstory);
    assert.deepEqual(back.map(p => [p.id, p.text, p.when, p.about.name, p.big]), [
        ['p1', 'Oswin once crossed the marsh by lantern light.', 'Ten winters ago', 'Maribel', false], ['p2', 'Oswin swore never to sell the mill.', '', '', true]]);
    assert.deepEqual(B.backstoryForExport([]), {});
});

test('it is laid over the chat as memories, apart for two of one name, never for the player, and nothing is saved', () => {
    const store = S.emptyStore();
    const roster = rosterOf(cards());
    const over = B.withBackstory(store, cards(), roster);
    assert.deepEqual(over.memories.map(m => [m.id, m.holder]), [['back:c1:p1', 'c1'], ['back:c1:p2', 'c1'], ['back:c3:p1', 'c3']]);
    assert.deepEqual(over.memories[0].triggers, ['maribel']);
    assert.equal(store.memories.length, 0);
    assert.equal(B.withBackstory(null, cards(), roster), null);
    // Renamed since: the name of now, by the card's ID.
    const renamed = cards(); renamed[1].name = 'Marigold';
    assert.deepEqual(B.withBackstory(store, renamed, rosterOf(renamed)).memories[0].triggers, ['marigold']);
});

test('a long card ID does not run two pieces into one', () => {
    const list = [{ id: 'x'.repeat(80), name: 'Tamsin', backstory: [{ id: 'one', text: 'First' }, { id: 'two', text: 'Second' }] }];
    assert.equal(new Set(B.withBackstory(S.emptyStore(), list, rosterOf(list)).memories.map(m => m.id)).size, 2);
});

test('the story and a voiced request get it under its own person only', () => {
    const roster = rosterOf(cards());
    const store = B.withBackstory(S.emptyStore(), cards(), roster);
    const { text } = buildCognitionBlock(store, roster, { scene: ['c1', 'c2', player.id], recentText: 'Maribel waves.', inject });
    assert.match(text, /## OSWIN\n[\s\S]*Before the story \(Ten winters ago\): Oswin once crossed the marsh by lantern light\./);
    assert.doesNotMatch(text, /## MARIBEL/);
    assert.doesNotMatch(text, /harbor lost a boat|has a past/);
    assert.match(buildVoiceBlock(store, roster, { voices: ['c1'], present: [player.id], budget: 400 }).text, /never to sell the mill/);
});

test('with a meaning search only what fits goes, and what matters a lot', () => {
    const roster = rosterOf(cards());
    const store = B.withBackstory(S.emptyStore(), cards(), roster);
    const { text } = buildCognitionBlock(store, roster, { scene: ['c1'], recentText: '', similarity: new Map(), threshold: 0.3, inject });
    assert.match(text, /never to sell the mill/);
    assert.doesNotMatch(text, /lantern light/);
});

test('one chat can leave a piece out, which is kept through a save and a move to other card IDs', () => {
    const roster = rosterOf(cards());
    let store = S.emptyStore();
    B.setBackstoryOff(store, B.backstoryId('c1', 'p1'), true);
    store = S.normalizeStore(JSON.parse(JSON.stringify(store)));
    assert.deepEqual(B.withBackstory(store, cards(), roster).memories.map(m => m.id), ['back:c1:p2', 'back:c3:p1']);
    S.addRecord(store, 'memory', { holder: 'c2', summary: 'x' });
    S.addRecord(store, 'memory', { holder: 'c1', summary: 'x' });
    store.names = { c1: 'Tamsin', c2: 'Maribel' };
    const moved = [{ id: 'n1', name: 'Tamsin', backstory: cards()[0].backstory }, { id: 'n2', name: 'Maribel' }];
    relinkPeople(store, rosterOf(moved));
    noteNames(store, rosterOf(moved));
    assert.deepEqual(store.backstoryOff, ['back:n1:p1']);
    B.setBackstoryOff(store, 'back:n1:p1', false);
    assert.deepEqual(store.backstoryOff, []);
});

const chat = (n) => ({ type: 'chat', messageId: n, swipeId: 0 });
test('one person\'s memories by day and scene, newest first, with older ones from the memory file', () => {
    const s = S.emptyStore();
    s.archive.index.push(S.normalizeIndexEntry({ id: 'old', holder: 'c1', title: 'The first frost', summary: 'Oswin slipped', date: 'Friday, May 1, 2026', place: 'The Old Mill', story_order: 1 }));
    s.order = 1;
    const ev = S.addRecord(s, 'event', { summary: 'Supper', participants: ['c1', 'c2'], place: 'The Inn', date: 'Saturday, May 2, 2026', source: chat(2) });
    S.addRecord(s, 'memory', { holder: 'c1', summary: 'Oswin liked the soup', event_id: ev.id, source: chat(2) });
    S.addRecord(s, 'memory', { holder: 'c2', summary: 'Maribel cooked', event_id: ev.id, source: chat(2) });
    S.addRecord(s, 'memory', { holder: 'c1', summary: 'Oswin walked home', place: 'The Mill Road', date: 'May 2, 2026', source: chat(3) });
    S.addRecord(s, 'memory', { holder: 'c1', summary: 'Oswin wonders' });
    S.addRecord(s, 'memory', { holder: 'c3', summary: 'The other Oswin' });
    S.setRelationshipState(s, 'c1', 'c2', { status: 'Neighbor' }, { source: chat(2) });
    S.setRelationshipState(s, 'c1', 'c2', { status: 'Neighbor', summary: 'Same words' }, { source: chat(3) });
    const { days, total } = B.memoryDays(s, 'c1', groupIndex(s));
    assert.equal(total, 4);
    assert.deepEqual(days.map(d => [d.label, d.count]), [['May 2', 2], ['May 1', 1], ['', 1]], 'one year is not said');
    assert.deepEqual(days[0].scenes.map(x => x.place), ['The Mill Road', 'The Inn']);
    assert.deepEqual(days[0].scenes[1].memories[0].with, ['c2']);
    assert.deepEqual(days[0].scenes.flatMap(x => x.views), [{ to: 'c2', status: 'Neighbor' }], 'the same words again are no change');
});

test('a full day shows its weightiest, and counts the rest', () => {
    const s = S.emptyStore();
    for (let i = 0; i < 30; i++) S.addRecord(s, 'memory', { holder: 'c1', summary: `Memory ${i}`, importance: i, date: 'May 2', place: i % 2 ? 'Inn' : 'Mill' });
    const { days } = B.memoryDays(s, 'c1', groupIndex(s));
    const { scenes, left } = B.strongestOf(days[0], 8);
    assert.equal(left, 22);
    assert.ok(scenes.flatMap(x => x.memories).every(x => x.m.importance >= 22));
    assert.equal(B.strongestOf(days[0], Infinity).left, 0);
});

test('days go by their dates even when an early message was read last, and by the order kept when a date says nothing', () => {
    const labels = (dates) => { const s = S.emptyStore(); for (const date of dates) S.addRecord(s, 'memory', { holder: 'c1', summary: date, date }); return B.memoryDays(s, 'c1', groupIndex(s)).days.map(d => d.label); };
    assert.deepEqual(labels(['May 2, 2026', 'December 30, 2025', 'Monday, May 1, 2026']), ['May 2, 2026', 'May 1, 2026', 'December 30, 2025']);
    assert.deepEqual(labels(['Sept. 9', 'October 1', 'March 4']), ['October 1', 'Sept. 9', 'March 4']);
    assert.deepEqual(labels(['The first frost', 'May 2, 2026', 'The thaw']), ['The thaw', 'May 2, 2026', 'The first frost']);
});
