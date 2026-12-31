import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecord, emptyStore, normalizeStore } from '../src/cognition-store-core.js';
import { layOut } from '../src/cognition-scenes-core.js';
import { canDeleteScene, deleteSceneParts, partsInWords, sceneDeleteParts } from '../src/cognition-scene-delete-core.js';

/* Deleting a whole scene (Jessica, Dec 31): its events, memories, knowledge, moments and loops go for everyone; relationships, other scenes and the chat stay. */
const src = (n) => ({ type: 'chat', messageId: n });
function story() {
    const s = emptyStore();
    addRecord(s, 'event', { id: 'bug', summary: 'Reina finds Kisuke bugged her phone', participants: ['kis', 'player:you'], place: 'Garganta Interior', date: 'September 30', source: src(332) });
    addRecord(s, 'event', { id: 'see', summary: 'Reina sees a white desert', participants: ['player:you'], place: 'Garganta Interior', date: 'September 30', source: src(334) });
    addRecord(s, 'knowledge', { holder: 'kis', event_id: 'bug', method: 'participant', source: src(332) });
    addRecord(s, 'knowledge', { holder: 'ury', event_id: 'see', method: 'told', source: src(334) });
    addRecord(s, 'memory', { id: 'phone', holder: 'kis', title: 'The bugged phone', summary: 'Kisuke heard the reading', event_id: 'bug', source: src(332) });
    addRecord(s, 'moment', { from: 'kis', to: 'player:you', text: 'Kisuke grinned at Reina', place: 'Garganta Interior', date: 'September 30', source: src(333) });
    addRecord(s, 'loop', { kind: 'promise', text: 'Kisuke promised Reina an answer', owes: 'kis', to: 'player:you', source: src(332) });
    // Another scene, and a relationship, both to keep.
    addRecord(s, 'event', { id: 'shop', summary: 'Reina reaches the shop', participants: ['player:you'], place: 'Urahara Shop', date: 'September 30', source: src(300) });
    addRecord(s, 'memory', { id: 'tea', holder: 'kis', title: 'Tea', summary: 'Kisuke poured tea', event_id: 'shop', source: src(300) });
    addRecord(s, 'relationship', { from: 'kis', to: 'player:you', status: 'Curious', source: src(300) });
    return normalizeStore(s);
}
const scene = (s, name) => [...layOut(s).scenes.values()].find(x => x.name === name);

test('the parts of a scene are counted in words before anything goes', () => {
    const s = story();
    const p = sceneDeleteParts(scene(s, 'Garganta Interior'));
    assert.deepEqual([p.events, p.memories, p.knowledge, p.moments, p.loops, p.total], [2, 1, 2, 1, 1, 7]);
    assert.deepEqual([p.from, p.until], [332, 334]);
    assert.equal(partsInWords(p), '2 events, 1 memory, 2 things known, 1 moment, 1 piece of unfinished business');
    assert.ok(canDeleteScene(scene(s, 'Garganta Interior')));
});

test('deleting a scene takes what is in it for everyone and leaves other scenes and relationships', () => {
    const s = story();
    const p = sceneDeleteParts(scene(s, 'Garganta Interior'));
    assert.equal(deleteSceneParts(s, p.ids), 7);
    assert.equal(scene(s, 'Garganta Interior'), undefined, 'the scene is gone from the list');
    assert.deepEqual(s.events.map(e => e.id), ['shop']);
    assert.deepEqual(s.memories.map(m => m.id), ['tea']);
    assert.equal(s.knowledge.length, 0);
    assert.equal(s.moments.length, 0);
    assert.equal(s.loops.length, 0);
    assert.equal(s.relationships.length, 1);
    assert.ok(scene(s, 'Urahara Shop'));
});

test('a secret of the scene goes with it, and "Place and day not noted" is never deleted whole', () => {
    const s = story();
    addRecord(s, 'event', { id: 'sec', summary: 'Kisuke hid the recorder', participants: ['kis'], place: 'Garganta Interior', date: 'September 30', secret: { owners: ['kis'] }, source: src(333) });
    addRecord(s, 'memory', { holder: 'kis', title: 'An old song', summary: 'Kisuke always knew it', source: { type: 'hand' } });
    const p = sceneDeleteParts(scene(s, 'Garganta Interior'));
    assert.equal(p.secrets, 1);
    deleteSceneParts(s, p.ids);
    assert.ok(!s.events.some(e => e.id === 'sec'));
    const none = [...layOut(s).scenes.values()].find(x => !x.key);
    assert.ok(none, 'the entries with no scene are still listed');
    assert.equal(canDeleteScene(none), false);
});
