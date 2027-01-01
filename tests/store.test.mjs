import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const chat = JSON.parse(readFileSync(new URL('./fixtures/chat-monastery.json', import.meta.url)));
const P = cast.player.id;

test('normalizeStore survives garbage and keeps the schema version', () => {
    for (const raw of [undefined, null, 5, 'x', [], { events: 'no', reads: [null, 3] }]) {
        const s = S.normalizeStore(raw);
        assert.equal(s.version, S.SCHEMA_VERSION);
        assert.deepEqual(S.counts(s), { events: 0, memories: 0, knowledge: 0, relationships: 0, moments: 0, loops: 0 });
    }
});

test('normalizeStore drops duplicate IDs, duplicate directions and player memories', () => {
    const s = S.normalizeStore({
        memories: [{ id: 'm1', holder: 'c_jeralt' }, { id: 'm1', holder: 'c_rhea' }, { id: 'm2', holder: P }],
        knowledge: [{ id: 'k1', holder: P, event_id: 'e' }],
        relationships: [{ id: 'r1', from: 'a', to: 'b' }, { id: 'r2', from: 'a', to: 'b' }, { id: 'r3', from: 'a', to: 'a' }],
    });
    assert.equal(s.memories.length, 1);
    assert.equal(s.knowledge.length, 0);
    assert.equal(s.relationships.length, 1);
});

test('addRecord hands out increasing story order and refuses player memories', () => {
    const s = S.emptyStore();
    const a = S.addRecord(s, 'event', { summary: 'Jeralt warned Byleth.' });
    const b = S.addRecord(s, 'memory', { holder: 'c_jeralt', summary: 'Jeralt warned Byleth.' });
    assert.ok(b.story_order > a.story_order);
    assert.throws(() => S.addRecord(s, 'memory', { holder: P, summary: 'x' }));
    assert.throws(() => S.addRecord(s, 'relationship', { from: 'c_jeralt', to: 'c_jeralt' }));
});

test('a normalized store round-trips through JSON unchanged', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Hubert poisoned the king.', participants: ['c_hubert'], witnesses: [{ id: 'c_claude', part: 'saw the hand' }], secret: { owners: ['c_hubert', 'c_edelgard'] } });
    S.addRecord(s, 'knowledge', { holder: 'c_claude', event_id: ev.id, awareness: 'suspicion', method: 'witness' });
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father', stance_tags: ['fond', 'guarded'], summary: 'Jeralt hides something about Byleth\'s mother.' });
    const again = S.normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(again, s);
});

test('setRelationshipState keeps history and restore puts it back', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_rhea', P, { status: 'Stranger' });
    const { rel, before } = S.setRelationshipState(s, 'c_rhea', P, { status: 'Watchful patron' }, { source: { type: 'chat', messageId: 4, swipeId: 0 } });
    assert.equal(rel.history.length, 1);
    assert.equal(rel.changed_by, '4:0');
    S.restoreRelationshipState(s, rel.id, before);
    assert.equal(rel.status, 'Stranger');
    assert.equal(rel.history.length, 0);
});

test('a lock switches romance off', () => {
    const s = S.emptyStore();
    const { rel } = S.setRelationshipState(s, 'c_jeralt', P, { status: 'Father' });
    S.setRules(s, rel.id, { romance: { on: true } });
    assert.equal(S.romanceAllowed(rel.rules), true);
    S.setRules(s, rel.id, { family: true });
    assert.equal(rel.rules.romance.on, false);
    assert.equal(S.romanceAllowed(rel.rules), false);
});

test('a read is undone exactly: added records go, changed relationships come back', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_rhea', P, { status: 'Stranger' });
    const read = S.beginRead(s, { key: '2:1', messageId: 2, swipeId: 1, sendDate: chat[2].send_date });
    const ev = S.addRecord(s, 'event', { summary: 'Jeralt warned Byleth not to mention Byleth\'s mother.', source: { type: 'chat', messageId: 2, swipeId: 1 } });
    S.noteAdded(read, 'event', ev.id);
    const { rel, before } = S.setRelationshipState(s, 'c_rhea', P, { status: 'Curious host' }, { source: { type: 'chat', messageId: 2, swipeId: 1 } });
    S.noteChanged(read, rel.id, before);
    assert.equal(S.addedByMessage(s, 2, 1).length, 2);
    S.revertRead(s, '2:1');
    assert.equal(s.events.length, 0);
    assert.equal(rel.status, 'Stranger');
    assert.equal(s.reads.length, 0);
});

test('a re-read of the same key replaces what the first read added', () => {
    const s = S.emptyStore();
    let read = S.beginRead(s, { key: '4:0', messageId: 4 });
    S.noteAdded(read, 'memory', S.addRecord(s, 'memory', { holder: 'c_seteth', summary: 'Seteth frowned at Byleth.', source: { type: 'chat', messageId: 4 } }).id);
    read = S.beginRead(s, { key: '4:0', messageId: 4 });
    S.noteAdded(read, 'memory', S.addRecord(s, 'memory', { holder: 'c_seteth', summary: 'Seteth distrusted Byleth.', source: { type: 'chat', messageId: 4 } }).id);
    assert.equal(s.memories.length, 1);
    assert.equal(s.memories[0].summary, 'Seteth distrusted Byleth.');
});

test('a record fixed by hand survives its read being undone', () => {
    const s = S.emptyStore();
    const read = S.beginRead(s, { key: '5:0', messageId: 5 });
    const m = S.addRecord(s, 'memory', { holder: 'c_claude', summary: 'Claude saw Hubert\'s hand move.', source: { type: 'chat', messageId: 5 } });
    S.noteAdded(read, 'memory', m.id);
    S.editRecord(s, 'memory', m.id, { summary: 'Claude saw Hubert slip something into the cup.', source: { type: 'hand' } });
    S.revertRead(s, '5:0');
    assert.equal(s.memories.length, 1);
});

test('undoChange puts one relationship back', () => {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_seteth', P, { status: 'Wary acquaintance' });
    const read = S.beginRead(s, { key: '9:0', messageId: 9, pass: 'check' });
    const { rel, before } = S.setRelationshipState(s, 'c_seteth', P, { status: 'Reluctant ally' }, { source: { type: 'chat', messageId: 9, key: '9:0' } });
    S.noteChanged(read, rel.id, before);
    assert.ok(S.undoChange(s, '9:0', rel.id));
    assert.equal(rel.status, 'Wary acquaintance');
});

test('reconcileWithChat follows a moved message and reverts a missing one (delete and branch)', () => {
    const s = S.emptyStore();
    const r5 = S.beginRead(s, { key: '5:0', messageId: 5, sendDate: chat[5].send_date });
    S.noteAdded(r5, 'event', S.addRecord(s, 'event', { summary: 'Hubert poisoned the king.', source: { type: 'chat', messageId: 5, key: '5:0' } }).id);
    const r2 = S.beginRead(s, { key: '2:1', messageId: 2, swipeId: 1, sendDate: chat[2].send_date });
    S.noteAdded(r2, 'event', S.addRecord(s, 'event', { summary: 'Jeralt warned Byleth.', source: { type: 'chat', messageId: 2, swipeId: 1, key: '2:1' } }).id);
    // Message 1 deleted: everything after it moves up by one.
    const afterDelete = chat.filter((_, i) => i !== 1);
    assert.deepEqual(S.reconcileWithChat(s, afterDelete), { moved: 2, reverted: 0 });
    assert.equal(S.findRead(s, '4:0').messageId, 4);
    assert.equal(s.events.find(e => e.summary.startsWith('Hubert')).source.key, '4:0');
    // A branch at message 3: the poisoning is past the branch point.
    assert.deepEqual(S.trimToBranch(s, afterDelete.slice(0, 3)), { moved: 0, reverted: 1 });
    assert.deepEqual(s.events.map(e => e.summary), ['Jeralt warned Byleth.']);
});

test('caps drop the least important model-made memories, never hand-made ones', () => {
    const s = S.emptyStore();
    for (let i = 0; i < S.CAPS.memoriesPerHolder + 5; i++) {
        S.addRecord(s, 'memory', { holder: 'c_alois', summary: `Alois laughed ${i}.`, importance: i < 5 ? 1 : 60, source: { type: i === 0 ? 'hand' : 'chat' } });
    }
    const dropped = S.applyCaps(s);
    assert.equal(dropped.memory.length, 5);
    assert.ok(s.memories.some(m => m.summary === 'Alois laughed 0.'));
    assert.equal(s.memories.filter(m => m.importance === 1).length, 1);
});

test('removing an event removes its knowledge rows and unlinks memories', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'x' });
    S.addRecord(s, 'knowledge', { holder: 'c_claude', event_id: ev.id });
    const m = S.addRecord(s, 'memory', { holder: 'c_claude', event_id: ev.id, summary: 'Claude saw it.' });
    S.removeRecord(s, 'event', ev.id);
    assert.equal(s.knowledge.length, 0);
    assert.equal(m.event_id, '');
});

test('the roster matches names and aliases ignoring case, and ignores unknown names', () => {
    const roster = S.makeRoster(cast.characters, cast.player);
    assert.equal(roster.idOf('jeralt'), 'c_jeralt');
    assert.equal(roster.idOf('Blade Breaker'), 'c_jeralt');
    assert.equal(roster.idOf('lady rhea'), 'c_rhea');
    assert.equal(roster.idOf('Byleth'), P);
    assert.equal(roster.idOf('A guard'), '');
    assert.equal(roster.nameOf('c_claude'), 'Claude');
});

test('forgetCharacter removes every row about one person', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'memory', { holder: 'c_alois', summary: 'Alois joked.' });
    S.setRelationshipState(s, 'c_jeralt', 'c_alois', { status: 'Old comrade' });
    S.addRecord(s, 'moment', { from: 'c_jeralt', to: 'c_alois', text: 'Jeralt laughed at Alois.' });
    assert.equal(S.forgetCharacter(s, 'c_alois'), 3);
});

test('memories keep verbatim quotes with their speaker, and read the original plan\'s field names', () => {
    const m = S.normalizeMemory({
        holder: 'c_jeralt', name: 'The warning at the gate', important_quotes: ['Not a word.', { speaker: 'c_jeralt', text: 'Don\'t mention your mother to Lady Rhea.' }, 'Not a word.'],
        persistent_impact: 'Jeralt watches Rhea whenever Byleth is near her.',
    });
    assert.equal(m.title, 'The warning at the gate');
    assert.deepEqual(m.quotes, [{ speaker: '', text: 'Not a word.' }, { speaker: 'c_jeralt', text: 'Don\'t mention your mother to Lady Rhea.' }]);
    assert.equal(m.impact, 'Jeralt watches Rhea whenever Byleth is near her.');
    assert.equal(m.type, 'experience');
});

test('an event can cover a stretch of messages and keep quotes, for scene recall later', () => {
    const e = S.normalizeEvent({ summary: 'The arrival at Garreg Mach.', span: { from: 4, to: 0 }, quotes: [{ speaker: 'c_rhea', text: 'Welcome home, child.' }] });
    assert.deepEqual(e.span, { from: 0, to: 4 });
    assert.equal(e.quotes[0].text, 'Welcome home, child.');
});

test('reconcileWithChat keeps later reads when the chat was read out of order and one message goes', () => {
    const s = S.emptyStore();
    const chat = [0, 1, 2, 3].map(i => ({ send_date: `d${i}`, mes: `m${i}` }));
    const read = (i) => {
        const source = { type: 'chat', messageId: i, swipeId: 0, key: S.readKey(i, 0), sendDate: `d${i}` };
        const r = S.beginRead(s, { key: S.readKey(i, 0), pass: 'light', messageId: i, swipeId: 0, sendDate: `d${i}` });
        const m = S.addRecord(s, 'memory', { holder: 'c1', summary: `mem of ${i}`, source });
        S.noteAdded(r, 'memory', m.id);
    };
    read(3); read(2); read(1);   // newest first, then an older one re-read
    chat.splice(1, 1);
    assert.deepEqual(S.reconcileWithChat(s, chat), { moved: 2, reverted: 1 });
    assert.deepEqual(s.memories.map(m => [m.summary, m.source.key]).sort(), [['mem of 2', '1:0'], ['mem of 3', '2:0']]);
});

test('a story change keeps pointing at its message when an earlier one is deleted', () => {
    const s = S.emptyStore();
    const chat = ['d0', 'd1', 'd2', 'd3'].map(d => ({ send_date: d }));
    const read = S.beginRead(s, { key: S.readKey(3, 0), messageId: 3, swipeId: 0, sendDate: 'd3' });
    const change = S.addRecord(s, 'kinChange', { world: 'FE', op: 'conflict', circle: 'Blue Lions', with: 'Black Eagles', source: { type: 'chat', key: read.key, messageId: 3 } });
    S.noteAdded(read, 'kinChange', change.id);
    chat.splice(1, 1);
    assert.deepEqual(S.reconcileWithChat(s, chat), { moved: 1, reverted: 0 });
    assert.equal(s.kinChanges[0].source.key, S.readKey(2, 0));
    assert.equal(s.kinChanges[0].source.messageId, 2);
    chat.pop();
    S.reconcileWithChat(s, chat);
    assert.equal(s.kinChanges.length, 0, 'its own message deleted takes it away');
});

const msg = (id) => ({ type: 'chat', messageId: id, swipeId: 0, key: `${id}:0` });
const sees = (s, id, state) => {
    const read = S.beginRead(s, { key: `${id}:0`, messageId: id, pass: 'check' });
    const { rel, before, created } = S.setRelationshipState(s, 'c_renji', P, state, { source: msg(id), now: id });
    if (created) S.noteAdded(read, 'relationship', rel.id); else S.noteChanged(read, rel.id, before);
    return rel;
};

test('redoing the reply that started a view keeps the view later replies changed', () => {
    const s = S.emptyStore();
    sees(s, 3, { status: 'Stranger' });
    sees(s, 7, { status: 'Secretly longing', warmth: 60 });
    sees(s, 9, { status: 'In love', warmth: 90 });
    S.revertRead(s, '3:0');
    const rel = S.findRelationship(s, 'c_renji', P);
    assert.equal(rel?.status, 'In love');
    assert.deepEqual(rel.history.map(h => h.status), ['Secretly longing']);
    S.revertRead(s, '9:0');
    assert.deepEqual([rel.status, rel.warmth], ['Secretly longing', 60], 'the warmth comes back too');
    S.revertRead(s, '7:0');
    assert.equal(S.findRelationship(s, 'c_renji', P), null, 'the last reply that made it takes it away');
});

test('a pair kept twice: redoing the reply that made the second row brings the first view back', () => {
    for (const old of [false, true]) {
        const s = S.emptyStore();
        const first = sees(s, 3, { status: 'In love', warmth: 90 });
        first.to = 'card_reina';
        const second = sees(s, 9, { status: 'Wary ally', warmth: 40 });
        S.setRules(s, second.id, { romance: { on: true } });
        const reads = structuredClone(s.reads);
        S.mergeDuplicateRelationships(s, id => (id === 'card_reina' ? P : id));
        // A chat folded before the readings were told of it.
        if (old) s.reads = reads;
        assert.equal(s.relationships.length, 1);
        S.revertRead(s, '9:0');
        const rel = S.findRelationship(s, 'c_renji', P);
        assert.deepEqual([rel?.status, rel?.warmth, rel?.history.length], ['In love', 90, 0], old ? 'folded before' : 'folded now');
        assert.equal(rel.rules.romance.on, true, 'what was set by hand stays');
    }
});
