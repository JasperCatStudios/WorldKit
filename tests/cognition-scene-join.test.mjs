import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecord, emptyStore, normalizeStore } from '../src/cognition-store-core.js';
import { awarenessOf, currentKnowledge } from '../src/cognition-knowledge-core.js';
import { layOut } from '../src/cognition-scenes-core.js';
import { JOIN_MEMORIES, JOIN_STORY, applyJoinAnswer, buildJoinPrompt, joinScene, sidesFor } from '../src/cognition-scene-join-core.js';

/* Adding someone to a scene by hand (Jessica, Dec 30), and their side of it: kept as they were there, never more. */
const src = (n) => ({ type: 'chat', messageId: n });
function story() {
    const s = emptyStore();
    addRecord(s, 'event', { id: 'bug', summary: 'Reina finds Kisuke bugged her phone', participants: ['kis', 'player:you'], place: 'Garganta Interior', date: 'September 30', source: src(332) });
    addRecord(s, 'event', { id: 'see', summary: 'Reina sees a white desert', participants: ['player:you'], place: 'Garganta Interior', date: 'September 30', source: src(334) });
    addRecord(s, 'knowledge', { holder: 'kis', event_id: 'bug', method: 'participant', source: src(332) });
    return normalizeStore(s);
}
const scene = (s) => [...layOut(s).scenes.values()].find(x => x.name === 'Garganta Interior');

test('someone added is in every event of the scene, as the form says, and stands with the others there', () => {
    const s = story();
    const out = joinScene(s, ['bug', 'see'], 'chad', { state: 'took_part' });
    assert.equal(out.events, 2);
    for (const id of ['bug', 'see']) assert.equal(awarenessOf(s, s.events.find(e => e.id === id), 'chad').state, 'took_part');
    assert.equal(currentKnowledge(s, 'chad').length, 2);
    const sc = scene(s);
    assert.ok(sc.entries.some(e => e.who === 'chad'), 'Chad is in the scene now');
    // Set again, it is changed and not doubled.
    joinScene(s, ['bug', 'see'], 'chad', { state: 'told', from: 'kis' });
    assert.equal(currentKnowledge(s, 'chad').length, 2);
    assert.equal(currentKnowledge(s, 'chad')[0].method, 'told');
    assert.ok(!s.events[0].participants.includes('chad'));
    joinScene(s, ['bug'], 'ori', { state: 'unaware' });
    assert.ok(s.events[0].unaware.includes('ori'));
    assert.equal(joinScene(s, ['gone'], 'ori').events, 0, 'an event that is gone is left out');
});

test('their side can be read only where the scene has messages, and the player keeps none', () => {
    const s = story();
    assert.deepEqual(sidesFor('chad', scene(s)).map(x => x.id), ['read', 'write', 'both', 'none']);
    assert.deepEqual(sidesFor('chad', { activity: true, from: null, until: null }).map(x => x.id), ['write', 'none']);
    assert.deepEqual(sidesFor('player:you', scene(s)), []);
});

test('the request is about one person, as they were there, with the scene\'s events and the end of a long scene', () => {
    const { system, user } = buildJoinPrompt({
        name: 'Chad', how: 'told', from: 'Kisuke', scene: { name: 'Garganta Interior', day: 'Sunday, September 30, 2012', place: 'Garganta Interior' },
        events: [{ ref: 'E1', summary: 'Reina finds Kisuke bugged her phone' }], story: `${'x'.repeat(JOIN_STORY)}THE END`,
    });
    assert.match(system, /ONE person/);
    assert.match(user, /Person: Chad/);
    assert.match(user, /Chad was not there, and was told about it or found out later, by Kisuke\./);
    assert.match(user, /E1: Reina finds Kisuke bugged her phone/);
    assert.doesNotMatch(user, /at Garganta Interior/, 'the place is not said twice');
    assert.ok(user.endsWith('THE END'));
    assert.ok(user.length < JOIN_STORY + 800);
});

test('what comes back is kept as their memories and beliefs, and nothing they could not know', () => {
    const s = story();
    joinScene(s, ['bug', 'see'], 'chad', { state: 'saw_part', part: 'heard the phone ring' });
    const refs = new Map([['E1', 'bug'], ['E2', 'see']]);
    const answer = {
        memories: [
            { event: 'E1', title: 'The phone', summary: 'Chad heard Reina shout about her phone.', kind: 'revelation', importance: 140, emotions: ['surprise'] },
            { event: 'E1', summary: 'Chad heard Reina shout about her phone.' },
            { event: 'E9', summary: 'Chad felt the Garganta shake.' },
            ...Array.from({ length: 6 }, (_, i) => ({ event: '', summary: `Chad thought of home ${i}.` })),
        ],
        beliefs: [{ event: 'E1', believes: 'Reina dropped her phone', note: 'heard it from the next room' }, { event: 'E7', believes: 'nothing' }],
    };
    const out = applyJoinAnswer(s, answer, { holder: 'chad', refs, how: 'saw_part', place: 'Garganta Interior', date: 'September 30' });
    assert.equal(out.memories.length, JOIN_MEMORIES);
    const mine = s.memories.filter(m => m.holder === 'chad');
    assert.equal(mine.length, JOIN_MEMORIES, 'the same memory is kept once');
    const phone = mine.find(m => m.title === 'The phone');
    assert.deepEqual([phone.event_id, phone.type, phone.importance, phone.place], ['bug', 'revelation', 100, 'Garganta Interior']);
    assert.equal(mine.find(m => m.summary.includes('shake')).event_id, '', 'an unknown event is no event');
    assert.equal(out.beliefs, 1);
    const k = currentKnowledge(s, 'chad').find(r => r.event_id === 'bug');
    assert.equal(k.believed_version, 'Reina dropped her phone');
    // In the scene, as Chad's.
    assert.ok(scene(s).entries.filter(e => e.who === 'chad' && e.kind === 'memory').length >= 1);
});

test('someone there who knew nothing keeps no memory of what happened, and the player keeps nothing', () => {
    const s = story();
    joinScene(s, ['bug'], 'ori', { state: 'unaware' });
    const out = applyJoinAnswer(s, { memories: [{ event: 'E1', summary: 'Orihime saw the phone.' }, { event: '', summary: 'Orihime dozed off.' }] }, { holder: 'ori', refs: new Map([['E1', 'bug']]), how: 'unaware' });
    assert.deepEqual(s.memories.filter(m => m.holder === 'ori').map(m => m.summary), ['Orihime dozed off.']);
    assert.equal(out.memories.length, 1);
    assert.deepEqual(applyJoinAnswer(s, { memories: [{ summary: 'I was there.' }] }, { holder: 'player:you' }), { memories: [], beliefs: 0 });
    assert.deepEqual(applyJoinAnswer(s, null, { holder: 'ori' }), { memories: [], beliefs: 0 });
});
