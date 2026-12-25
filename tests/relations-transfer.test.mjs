import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as R from '../src/cognition-relations-core.js';
import * as T from '../src/cognition-transfer-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);

test('family words set the family lock', () => {
    assert.equal(R.isFamilyLabel('son'), true);
    assert.equal(R.isFamilyLabel('older brother'), true);
    assert.equal(R.isFamilyLabel('rival'), false);
});

test('ties resolve by ID, by name and to the player', () => {
    const ties = R.resolveTies([
        { id: 'c_jeralt', ties: [{ name: 'Byleth', label: 'son' }] },
        { id: 'c_flayn', ties: [{ to: 'c_seteth', label: 'brother' }, { name: 'Nobody Here', label: 'friend' }] },
    ], roster);
    assert.deepEqual(ties.map(t => [t.from, t.to, t.family]), [['c_jeralt', P, true], ['c_flayn', 'c_seteth', true]]);
});

test('known ties start a pair from what is known, never as strangers, and never set the player side', () => {
    const s = S.emptyStore();
    const done = R.applyKnownTies(s, cast.characters, roster);
    const jb = S.findRelationship(s, 'c_jeralt', P);
    assert.equal(jb.status, "Jeralt's son");
    assert.equal(jb.known_from, 'background');
    assert.equal(jb.rules.family, true);
    assert.equal(S.findRelationship(s, P, 'c_jeralt'), null, 'the player side is left to the player');
    // Flayn's tie: Flayn's view of Seteth, and Seteth knows the tie.
    assert.equal(S.findRelationship(s, 'c_flayn', 'c_seteth').status, "Flayn's brother");
    assert.equal(S.findRelationship(s, 'c_seteth', 'c_flayn').status, 'Known tie');
    assert.equal(done.length, 3);
    // Running it again changes nothing, and never overrides a relationship from the story.
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father' });
    assert.equal(R.applyKnownTies(s, cast.characters, roster).length, 0);
    assert.equal(S.findRelationship(s, 'c_jeralt', P).status, 'Protective father');
});

test('a relationship line uses names and words, never numbers', () => {
    const s = S.emptyStore();
    R.applyKnownTies(s, cast.characters, roster);
    const rel = S.findRelationship(s, 'c_jeralt', P);
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father', stance_tags: ['fond', 'guarded'], summary: "Jeralt hides something about Byleth's mother." });
    const line = R.relationshipLine(rel, roster);
    assert.match(line, /^JERALT'S VIEW OF BYLETH: Protective father \(fond, guarded\)\./);
    assert.match(line, /Jeralt and Byleth are family/);
    assert.doesNotMatch(line, /\d/);
});

function sampleStore() {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: "Jeralt warned Byleth not to mention Byleth's mother to Rhea.", participants: ['c_jeralt', P], witnesses: [{ id: 'c_rhea', part: 'saw the introduction only' }] });
    S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: ev.id, title: 'The warning at the gate', summary: "Jeralt warned Byleth about Byleth's mother.", quotes: [{ speaker: 'c_jeralt', text: 'Not a word.' }], source: { type: 'chat', messageId: 2, swipeId: 1 } });
    S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: ev.id, awareness: 'partial', method: 'witness', explanation: 'Rhea saw Jeralt introduce Byleth but did not hear the warning.' });
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father' });
    S.setRelationshipState(s, P, 'c_jeralt', { status: 'Trusting son' });
    S.addRecord(s, 'moment', { from: 'c_jeralt', to: P, text: 'Jeralt pulled Byleth aside at the gate.' });
    return s;
}

test('export then import into an empty chat gives the same records, matched by name on another install', () => {
    const file = T.exportCognition(sampleStore(), roster);
    assert.equal(file.format, T.FILE_FORMAT);
    assert.equal(file.people.c_jeralt.name, 'Jeralt');
    // Another install: same names, other IDs, another persona file.
    const other = S.makeRoster(cast.characters.map(c => ({ ...c, id: `x_${c.id}` })), { id: 'player:other.png', name: 'Byleth' });
    const target = S.emptyStore();
    const res = T.importCognition(target, JSON.parse(JSON.stringify(file)), other);
    assert.equal(res.ok, true);
    assert.deepEqual(res.added, { event: 1, knowledge: 1, memory: 1, relationship: 2, moment: 1 });
    assert.equal(target.memories[0].holder, 'x_c_jeralt');
    assert.equal(target.memories[0].quotes[0].speaker, 'Jeralt');
    assert.equal(target.knowledge[0].event_id, target.events[0].id);
    assert.ok(S.findRelationship(target, 'player:other.png', 'x_c_jeralt'));
    assert.equal(target.memories[0].source.type, 'import');
    // Importing again adds nothing.
    const again = T.importCognition(target, file, other);
    assert.deepEqual(Object.values(again.added).reduce((a, b) => a + b, 0), 0);
});

test('one character export holds only that character and the events it points at', () => {
    const file = T.exportCognition(sampleStore(), roster, { character: 'c_rhea' });
    assert.equal(file.knowledge.length, 1);
    assert.equal(file.memories.length, 0);
    assert.equal(file.events.length, 1);
    assert.equal(file.relationships.length, 0);
});

test('people who are not in the new chat are left out and named', () => {
    const small = S.makeRoster(cast.characters.filter(c => c.id !== 'c_rhea'), cast.player);
    const target = S.emptyStore();
    const res = T.importCognition(target, T.exportCognition(sampleStore(), roster), small);
    assert.deepEqual(res.unknown, ['Rhea']);
    assert.equal(target.knowledge.length, 0);
    assert.match(T.describeImport(res), /Not in this chat: Rhea/);
});

test('a file that is not Cognition is refused', () => {
    const res = T.importCognition(S.emptyStore(), { format: 'worldkit-memory', people: [] }, roster);
    assert.equal(res.ok, false);
});

test('replace empties the chat first', () => {
    const target = sampleStore();
    S.addRecord(target, 'memory', { holder: 'c_alois', summary: 'Alois told a bad joke.' });
    T.importCognition(target, T.exportCognition(sampleStore(), roster, { character: 'c_rhea' }), roster, { mode: 'replace' });
    assert.equal(target.memories.length, 0);
    assert.equal(target.knowledge.length, 1);
});

test('an import keeps quote speakers, which are names', () => {
    const roster = S.makeRoster(cast.characters, cast.player);
    const from = S.emptyStore();
    S.addRecord(from, 'memory', { holder: 'c_jeralt', summary: 'Jeralt found Byleth by the river.', quotes: [{ speaker: 'Byleth', text: 'I was only resting.' }], source: { type: 'chat', messageId: 1 } });
    const data = T.exportCognition(from, roster, {});
    const to = S.emptyStore();
    const result = T.importCognition(to, JSON.parse(JSON.stringify(data)), roster, { mode: 'merge' });
    assert.equal(result.unknown.length, 0);
    assert.deepEqual(to.memories[0].quotes, [{ speaker: 'Byleth', text: 'I was only resting.' }]);
});

test('replace also clears what the old records left behind (tidy log, read marks)', () => {
    const target = sampleStore();
    target.tidy = [{ at: 1, removed: [{ kind: 'memory', record: { id: 'm_old' } }] }];
    target.readKeys = ['3:0'];
    T.importCognition(target, T.exportCognition(sampleStore(), roster), roster, { mode: 'replace' });
    assert.deepEqual(target.tidy, []);
    assert.deepEqual(target.readKeys, []);
});

test('a merge into a relationship with gates written keeps the gates and notMutual', () => {
    const target = S.emptyStore();
    S.setRelationshipState(target, 'c_jeralt', P, { status: 'Protective father' });
    const have = S.findRelationship(target, 'c_jeralt', P);
    have.rules.gates = { on: true, text: 'Only after the war.' };
    have.rules.notMutual = true;
    T.importCognition(target, T.exportCognition(sampleStore(), roster), roster, { mode: 'merge' });
    const after = S.findRelationship(target, 'c_jeralt', P);
    assert.deepEqual(after.rules.gates, { on: true, text: 'Only after the war.' });
    assert.equal(after.rules.notMutual, true);
});
