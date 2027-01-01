import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { buildStoryRecord } from '../src/cognition-story-core.js';
import { normalizeInject, COGNITION_DEFAULTS } from '../src/cognition-settings-core.js';
import { addFirstMeeting, firstMeetings, importantRecords, isImportant, isMeeting, layOut, markImportant, markMeeting } from '../src/cognition-scenes-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);

/** A store with a scene at the monastery and one in the forest, each with a memory of Jeralt's. */
function story() {
    const s = S.emptyStore();
    const road = S.addRecord(s, 'event', { summary: 'Jeralt and Byleth ride the road north.', place: 'North Road', date: 'Day 1', participants: ['c_jeralt', P], source: { type: 'chat', messageId: 2 } });
    const hall = S.addRecord(s, 'event', { summary: 'Jeralt meets Rhea in the hall for the first time.', place: 'Garreg Mach, Hall', date: 'Day 2', participants: ['c_jeralt', 'c_rhea'], source: { type: 'chat', messageId: 5 } });
    const mRoad = S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: road.id, title: 'The north road', summary: 'Rode north with Byleth, talking of nothing.', importance: 10, place: 'North Road', date: 'Day 1', source: { type: 'chat', messageId: 2 } });
    const mHall = S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: hall.id, title: 'Rhea in the hall', summary: 'Met Rhea for the first time.', importance: 10, place: 'Garreg Mach, Hall', date: 'Day 2', source: { type: 'chat', messageId: 5 } });
    return { s, road, hall, mRoad, mHall };
}
const keyOf = (s, evId) => [...layOut(s).scenes.values()].find(x => x.events.some(e => e.id === evId)).key;

test('a scene is marked important and the mark taken off; the mark is kept through a save', () => {
    const { s, road } = story();
    const key = keyOf(s, road.id);
    assert.equal(isImportant(s, key), false);
    assert.equal(markImportant(s, key, true), true);
    assert.equal(markImportant(s, key, true), false, 'marking twice changes nothing');
    assert.equal(isImportant(S.normalizeStore(JSON.parse(JSON.stringify(s))), key), true);
    assert.equal(markImportant(s, key, false), true);
    assert.equal(isImportant(s, key), false);
    assert.equal(markImportant(s, '', true), false, 'what has no scene cannot be marked');
});

test('the events and memories of an important scene, and no others', () => {
    const { s, road, mRoad, hall, mHall } = story();
    assert.equal(importantRecords(s).size, 0);
    markImportant(s, keyOf(s, road.id));
    const ids = importantRecords(s);
    assert.ok(ids.has(road.id) && ids.has(mRoad.id));
    assert.ok(!ids.has(hall.id) && !ids.has(mHall.id));
});

test('the setting: off unless chosen, and only its three values', () => {
    assert.equal(COGNITION_DEFAULTS.inject.important, 'off');
    assert.equal(normalizeInject({}).important, 'off');
    assert.equal(normalizeInject({ important: 'always' }).important, 'always');
    assert.equal(normalizeInject({ important: 'loud' }).important, 'off');
});

test('an important scene: only the look when off, first when "Sent before others", and sent past the cap when "Always sent"', () => {
    const { s, road, mRoad, mHall } = story();
    markImportant(s, keyOf(s, road.id));
    const important = importantRecords(s);
    const scene = ['c_jeralt', P];
    // A search that finds the hall and not the road: the road's memory is too far in meaning to be sent.
    const similarity = new Map([[mHall.id, 0.9], [mRoad.id, 0.01]]);
    const sent = (mode, extra = {}) => buildCognitionBlock(s, roster, { scene, similarity, important, inject: { ...normalizeInject({}), important: mode, ...extra } }).people.find(p => p.id === 'c_jeralt').kept;
    assert.deepEqual(sent('off'), [mHall.id]);
    assert.deepEqual(sent('first'), [mRoad.id, mHall.id]);
    assert.deepEqual(sent('first', { mostMemories: 1 }), [mRoad.id], 'with room for one, the important one wins');
    assert.equal(sent('always', { mostMemories: 1 })[0], mRoad.id, 'always: sent first, whatever the cap');
});

test('the story record puts what happened in an important scene first', () => {
    const { s, road, hall } = story();
    markImportant(s, keyOf(s, road.id));
    const important = importantRecords(s);
    const args = { scene: ['c_jeralt', 'c_rhea', P], newest: 'Rhea in the hall', recentText: 'Rhea hall', budget: 60, latest: false };
    const roadKept = (mode, b = 150) => buildStoryRecord(s, roster, { ...args, budget: b, important, mode }).kept.some(id => important.has(id));
    assert.ok(!roadKept('off'));
    assert.ok(roadKept('always'));
    assert.ok(roadKept('first'));
    assert.ok(buildStoryRecord(s, roster, { ...args, important, mode: 'first', budget: 400 }).kept.includes(hall.id));
});

/** Rhea's page: the scenes with the entries about her. */
const rheasScenes = (s) => {
    const laid = layOut(s);
    const map = new Map();
    for (const e of laid.entries.filter(x => x.about.includes('c_rhea') || x.to === 'c_rhea')) { if (!map.has(e.scene)) map.set(e.scene, []); map.get(e.scene).push(e); }
    return [...map];
};

test('a first meeting: from words that say they met, never from the earliest scene alone', () => {
    const { s, hall } = story();
    const met = firstMeetings(s, rheasScenes(s), 'c_rhea');
    assert.deepEqual([...met], [[keyOf(s, hall.id), ['c_jeralt']]]);
    // Without words that say they met, nothing is called a first meeting.
    s.memories.find(m => m.event_id === hall.id).summary = 'Spoke with Rhea about the knights.';
    s.memories.find(m => m.event_id === hall.id).title = 'Rhea in the hall';
    s.events.find(e => e.id === hall.id).summary = 'Jeralt speaks with Rhea in the hall.';
    assert.equal(firstMeetings(s, rheasScenes(s), 'c_rhea').size, 0);
});

test('a first meeting marked by hand counts first, and a pair has one', () => {
    const { s, hall } = story();
    const key = keyOf(s, hall.id);
    assert.equal(markMeeting(s, key, 'c_rhea', 'c_jeralt', true), true);
    assert.ok(isMeeting(s, key, 'c_jeralt', 'c_rhea'), 'either way round');
    assert.equal(markMeeting(s, 'elsewhere|day 9', 'c_jeralt', 'c_rhea', true), true);
    assert.deepEqual(s.meetings, ['elsewhere|day 9|c_jeralt+c_rhea'], 'marking another scene moves it');
    assert.equal(markMeeting(s, 'elsewhere|day 9', 'c_jeralt', 'c_rhea', false), true);
    assert.deepEqual(s.meetings, []);
    assert.deepEqual(S.normalizeStore({ ...JSON.parse(JSON.stringify(s)), meetings: ['a|x+y', 'bad', 42] }).meetings, ['a|x+y']);
});

test('"Add how they first met": a scene of their own, first in the story, marked as their meeting', () => {
    const { s } = story();
    assert.throws(() => addFirstMeeting(s, { a: 'c_seteth', b: 'c_flayn', place: 'Zanado', text: '' }), /what happened/);
    assert.throws(() => addFirstMeeting(s, { a: 'c_seteth', b: 'c_flayn', place: '', text: 'They met.' }), /where/);
    const ev = addFirstMeeting(s, { a: 'c_seteth', b: P, place: 'Garreg Mach, Gate', date: 'Day 0', text: 'Seteth stops Byleth at the gate.' });
    assert.deepEqual(ev.participants, ['c_seteth', P]);
    const mine = s.memories.filter(m => m.event_id === ev.id);
    assert.deepEqual(mine.map(m => m.holder), ['c_seteth'], 'the player keeps no memories');
    const laid = layOut(s);
    const key = keyOf(s, ev.id);
    assert.ok(isMeeting(s, key, 'c_seteth', P));
    const at = laid.entries.find(e => e.r.id === mine[0].id).at;
    assert.ok(laid.entries.filter(e => e.r.source?.type === 'chat').every(e => e.at >= at), 'it comes before everything read from the chat');
});
