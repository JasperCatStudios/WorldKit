import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as X from '../src/cognition-extract-core.js';
import { layOut } from '../src/cognition-scenes-core.js';
import { fillPlaces, lacksPlace, placeRuns, setPlaceAt } from '../src/cognition-place-core.js';
import { placeOfMessage } from '../src/scene-header.js';

/*
 * Where what was kept took place (Jessica, Dec 30): scenes showed "Place not noted" because a reading kept the scene header's date but
 * never its place. A reading now takes the 📍 place, what was kept before gets it once, and a chat with no place in its headers is named
 * by hand, a stretch of messages at a time.
 */

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const head = (place, day = 'Friday, February 07, 1182') => `[ 🕰️ Time 07:24 AM | 🗓️ ${day} | ${place ? `📍 ${place} | ` : ''}🌫️ Fog, 34 °F ]\n\nStory.`;
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, sendDate: `d${n}` });
const DAY = 'Friday, February 07, 1182';

test('a message\'s place is its own header\'s, else the nearest header\'s before it', () => {
    const chat = [{ mes: 'no header' }, { mes: head('Garreg Mach - Dining Hall') }, { mes: 'still there' }, { mes: head('') }];
    assert.equal(placeOfMessage(chat, 0), '');
    assert.equal(placeOfMessage(chat, 1), 'Garreg Mach - Dining Hall');
    assert.equal(placeOfMessage(chat, 2), 'Garreg Mach - Dining Hall');
    assert.equal(placeOfMessage(chat, 3), '', 'a header with no place names none, and the one before does not count');
    assert.equal(placeOfMessage(chat, 9), '', 'past the end is the last message');
});

test('a reading gives the header\'s place to what has none, and keeps the place the model wrote', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const read = S.beginRead(s, { key: '2:0', pass: 'light', messageId: 2, swipeId: 0, sendDate: 'd2' });
    const answer = {
        events: [
            { ref: 'e1', summary: 'Jeralt warned Byleth.', place: 'Monastery gate', participants: ['C1', 'P'] },
            { ref: 'e2', summary: 'Rhea blessed Byleth.', participants: ['C2', 'P'] },
        ],
        memories: [
            { holder: 'C1', event: 'e1', summary: 'Jeralt warned Byleth.' },
            { holder: 'C2', summary: 'Rhea was pleased with Byleth.' },
        ],
        moments: [{ from: 'C2', to: 'C1', text: 'Rhea watched Jeralt closely.' }],
    };
    X.applyLightPass(s, answer, { table, roster, read, source: src(2), text: 'Jeralt warned Byleth. Rhea blessed Byleth.', date: DAY, place: 'Garreg Mach - Gate' });
    assert.deepEqual(s.events.map(e => e.place), ['Monastery gate', 'Garreg Mach - Gate']);
    assert.equal(s.memories.find(m => m.holder === 'c_jeralt').place, 'Monastery gate', 'with its event');
    // With no event, they stand with the message's first event, so the message is one scene.
    assert.equal(s.memories.find(m => m.holder === 'c_rhea').place, 'Monastery gate');
    assert.equal(s.moments[0].place, 'Monastery gate');
    assert.ok(![...layOut(s).scenes.values()].some(lacksPlace));
});

test('the prompt is told where it is', () => {
    const table = X.castTable(roster, ['c_jeralt', P]);
    const { user } = X.buildLightPrompt({ table, message: 'Hello.', date: DAY, place: 'Garreg Mach - Gate' });
    assert.match(user, /### WHEN AND WHERE\nDate: Friday, February 07, 1182\nPlace: Garreg Mach - Gate/);
});

test('a moment keeps its place in the store, and the one-time fill is remembered', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'moment', { from: 'c_jeralt', to: 'c_rhea', text: 'Jeralt nodded at Rhea.', place: 'The Inn', source: src(1) });
    const again = S.normalizeStore(JSON.parse(JSON.stringify({ ...s, placesFilled: true })));
    assert.equal(again.moments[0].place, 'The Inn');
    assert.equal(again.placesFilled, true);
    assert.equal(S.normalizeStore({}).placesFilled, false);
});

test('what was kept before gets its place once: its event\'s, else where its message is shown, else its header\'s', () => {
    const s = S.emptyStore();
    const gate = S.addRecord(s, 'event', { summary: 'Jeralt warned Byleth.', participants: ['c_jeralt', P], place: 'Monastery gate', date: DAY, source: src(1) });
    S.addRecord(s, 'memory', { holder: 'c_jeralt', summary: 'Jeralt warned Byleth.', event_id: gate.id, date: DAY, source: src(1) });
    S.addRecord(s, 'moment', { from: 'c_rhea', to: 'c_jeralt', text: 'Rhea saw Jeralt.', date: DAY, source: src(1) });
    S.addRecord(s, 'memory', { holder: 'c_rhea', summary: 'Rhea prayed.', date: DAY, source: src(3) });
    S.addRecord(s, 'moment', { from: 'c_rhea', to: 'c_jeralt', text: 'Rhea smiled at Jeralt.', date: DAY, source: src(3) });
    S.addRecord(s, 'memory', { holder: 'c_rhea', summary: 'Rhea kept her own place.', place: 'Chapel', date: DAY, source: src(4) });
    S.addRecord(s, 'memory', { holder: 'c_rhea', summary: 'Rhea wrote this by hand.', date: DAY, source: { type: 'hand' } });
    S.addRecord(s, 'memory', { holder: 'c_rhea', summary: 'Rhea in a message with no header.', date: DAY, source: src(9) });
    const before = [...layOut(s).scenes.values()].filter(lacksPlace);
    assert.equal(before.length, 1, 'message 3 and message 9 are Place not noted');
    const headers = { 1: 'Garreg Mach - Gate', 3: 'Garreg Mach - Cathedral', 4: 'Garreg Mach - Cathedral', 9: '' };
    const n = fillPlaces(s, id => headers[id] ?? '');
    assert.equal(n, 4);
    assert.equal(s.memories[0].place, 'Monastery gate');
    assert.equal(s.moments[0].place, 'Monastery gate', 'where it was shown already, not the header\'s other wording');
    assert.equal(s.memories[1].place, 'Garreg Mach - Cathedral');
    assert.equal(s.moments[1].place, 'Garreg Mach - Cathedral');
    assert.equal(s.memories[2].place, 'Chapel', 'a place already there stays');
    assert.equal(s.memories[3].place, '', 'not read from the chat');
    assert.equal(s.memories[4].place, '', 'its header names none');
    const names = [...layOut(s).scenes.values()].map(x => x.name);
    assert.ok(names.includes('Garreg Mach, Cathedral'));
    assert.equal(fillPlaces(s, id => headers[id] ?? ''), 0, 'a second time changes nothing');
});

/** A chat whose headers name no place: messages 1 and 5 are placed, 2, 3, 6 and 8 are not. */
function unplaced() {
    const s = S.emptyStore();
    S.addRecord(s, 'event', { summary: 'Jeralt arrived.', participants: ['c_jeralt'], place: 'Garreg Mach - Gate', date: DAY, source: src(1) });
    S.addRecord(s, 'memory', { holder: 'c_jeralt', summary: 'Jeralt was tired.', date: DAY, source: src(2) });
    const talk = S.addRecord(s, 'event', { summary: 'Jeralt and Rhea talked.', participants: ['c_jeralt', 'c_rhea'], date: DAY, source: src(3) });
    S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: talk.id, method: 'participant', source: src(3) });
    S.addRecord(s, 'event', { summary: 'Rhea prayed.', participants: ['c_rhea'], place: 'Garreg Mach - Cathedral', date: DAY, source: src(5) });
    S.addRecord(s, 'moment', { from: 'c_rhea', to: 'c_jeralt', text: 'Rhea thought of Jeralt.', date: DAY, source: src(6) });
    S.addRecord(s, 'memory', { holder: 'c_rhea', summary: 'Rhea slept.', date: DAY, source: src(8) });
    return s;
}

test('a scene with no place comes in stretches of messages, each with the places just before and after it', () => {
    const s = unplaced();
    const laid = layOut(s);
    const scene = [...laid.scenes.values()].find(lacksPlace);
    const runs = placeRuns(laid, scene.key, id => (id === 8 ? 'Dormitory' : ''));
    assert.deepEqual(runs.map(r => [r.from, r.until, r.ids, r.count]), [[2, 3, [2, 3], 3], [6, 8, [6, 8], 2]]);
    assert.deepEqual(runs[0].suggest, ['Garreg Mach - Gate', 'Garreg Mach - Cathedral']);
    assert.deepEqual(runs[1].suggest, ['Dormitory', 'Garreg Mach - Cathedral'], 'a header\'s place first; nothing comes after');
    const placed = [...laid.scenes.values()].find(x => !lacksPlace(x) && x.key);
    assert.deepEqual(placeRuns(laid, placed.key), [], 'only a scene with no place');
});

test('a place picked by hand goes to everything of those messages that has none, and the scene is gone once all are named', () => {
    const s = unplaced();
    assert.equal(setPlaceAt(s, [2, 3], '  Garreg Mach -   Gate '), 2, 'the memory, and the event the knowledge row goes with');
    assert.equal(s.memories[0].place, 'Garreg Mach - Gate');
    assert.equal(s.events[1].place, 'Garreg Mach - Gate');
    assert.equal(s.events[0].place, 'Garreg Mach - Gate', 'unchanged');
    assert.equal(setPlaceAt(s, [6, 8], ''), 0, 'nothing for no place');
    let laid = layOut(s);
    assert.equal([...laid.scenes.values()].find(x => x.name === 'Garreg Mach, Gate').entries.length, 2);
    assert.equal(placeRuns(laid, [...laid.scenes.values()].find(lacksPlace).key).length, 1);
    setPlaceAt(s, [6, 8], 'Garreg Mach - Cathedral');
    laid = layOut(s);
    assert.ok(![...laid.scenes.values()].some(lacksPlace));
});
