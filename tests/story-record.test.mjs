import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyStore, addRecord, normalizeStore, makeRoster } from '../src/cognition-store-core.js';
import { buildStoryRecord, repairDates, relinkPeople, noteNames } from '../src/cognition-story-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { normalizeInject } from '../src/cognition-settings-core.js';
import { dateOfMessage } from '../src/scene-header.js';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const P = 'player:me';
const roster = makeRoster([{ id: A, name: 'Renji' }, { id: B, name: 'Rukia' }], { id: P, name: 'Reina' });
const src = (messageId) => ({ type: 'chat', messageId, swipeId: 0, key: `${messageId}:0`, sendDate: `d${messageId}` });
const event = (s, summary, messageId, extra = {}) => addRecord(s, 'event', { kind: 'event', summary, participants: [A, P], date: 'Thursday, September 28, 2012', source: src(messageId), ...extra }, { now: 5 });

function story() {
    const s = emptyStore();
    event(s, 'Renji is paid with a strawberry candy at breakfast', 3);
    for (let i = 0; i < 30; i++) event(s, `Patrol number ${i} walks past warehouse ${i * 7} without incident ${i * 13}`, 10 + i);
    event(s, 'Rukia hides a stolen letter', 60, { participants: [B], secret: { owners: [B], reason: 'x' } });
    return s;
}

test('an old event that fits the newest message is in the record, though the room is small', () => {
    const r = buildStoryRecord(story(), roster, { scene: [A, B, P], newest: 'What did I pay you with at breakfast?', budget: 200 });
    assert.match(r.text, /strawberry candy/);
    assert.match(r.text, /Patrol number 29/, 'the latest events fill the rest');
    assert.ok(r.tokens <= 215);
});

test('each line says who here knows it, and secrets are never in it', () => {
    const r = buildStoryRecord(story(), roster, { scene: [A, B, P], newest: 'stolen letter breakfast candy', budget: 4000 });
    assert.match(r.text, /strawberry candy at breakfast\. \(known here to Renji, Reina\)/);
    assert.doesNotMatch(r.text, /stolen letter/);
    const alone = buildStoryRecord(story(), roster, { scene: [B], newest: 'breakfast candy', budget: 300 });
    assert.match(alone.text, /nobody here knows; Renji, Reina do/);
});

test('no room, and events still on screen or already written out, send nothing', () => {
    const s = story();
    assert.equal(buildStoryRecord(s, roster, { scene: [A], newest: 'breakfast', budget: 0 }).text, '');
    assert.doesNotMatch(buildStoryRecord(s, roster, { scene: [A], newest: 'breakfast candy', budget: 900, recentIds: new Set([3]) }).text, /candy/);
    assert.doesNotMatch(buildStoryRecord(s, roster, { scene: [A], newest: 'breakfast candy', budget: 900, skip: new Set([s.events[0].id]) }).text, /candy/);
});

test('records get the date of their own message, and one changed by hand keeps its own', () => {
    const s = story();
    s.events[1].updated_at = 99;
    const n = repairDates(s, id => (id === 3 || id === 10 ? 'Wednesday, September 20, 2012' : ''));
    assert.equal(n, 1);
    assert.equal(s.events[0].date, 'Wednesday, September 20, 2012');
    assert.equal(s.events[1].date, 'Thursday, September 28, 2012');
});

test('a message with no header has the date of the one before it', () => {
    const chat = [{ mes: '[ 🕰️ Time 09:03 PM | 🗓️ Wednesday, September 20, 2012 | 📍 Street | Mist ]\nHi' }, { mes: 'No header' }];
    assert.equal(dateOfMessage(chat, 1), 'Wednesday, September 20, 2012');
    assert.equal(dateOfMessage(chat, 1, { own: true }), '');
});

test('people are found again by name when their cards have new IDs, and a shared name is left alone', () => {
    const s = normalizeStore(story());
    addRecord(s, 'memory', { holder: A, title: 'Candy', summary: 'Candy', source: src(3) });
    addRecord(s, 'memory', { holder: B, title: 'Letter', summary: 'Letter', source: src(3) });
    noteNames(s, roster);
    const kept = normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.equal(kept.names[A], 'Renji');
    const now = makeRoster([{ id: 'new-renji', name: 'Renji' }, { id: 'r1', name: 'Rukia' }, { id: 'r2', name: 'Rukia' }], { id: P, name: 'Reina' });
    const r = relinkPeople(kept, now);
    assert.deepEqual([...r.moved], [[A, 'new-renji']]);
    assert.deepEqual(r.lost, [B]);
    assert.equal(kept.memories[0].holder, 'new-renji');
    assert.deepEqual(kept.events[0].participants, ['new-renji', P]);
    assert.equal(relinkPeople(kept, now).moved.size, 0);
});

test('someone only named gets a section without their secrets', () => {
    const s = story();
    const secret = s.events.find(e => e.secret);
    addRecord(s, 'memory', { holder: B, title: 'The letter', summary: 'Rukia hid the letter', event_id: secret.id, importance: 99, source: src(60) });
    addRecord(s, 'memory', { holder: B, title: 'The closet', summary: 'Rukia sleeps in the closet', importance: 60, source: src(4) });
    const opts = { scene: [A, B, P], inject: normalizeInject({}), recentText: '' };
    const named = buildCognitionBlock(s, roster, { ...opts, named: [B] }).text;
    assert.match(named, /## RUKIA \(named just now; may not be here\)/);
    assert.match(named, /closet/);
    assert.doesNotMatch(named, /letter/i);
    assert.match(buildCognitionBlock(s, roster, opts).text, /letter/i);
});

test('a message hidden by a summary extension is still story; an app note is not', async () => {
    const { isAppNote } = await import('../src/message-content.js');
    assert.equal(isAppNote({ is_system: true, name: 'Narrator', mes: 'x', extra: {} }), false);
    assert.equal(isAppNote({ is_system: true, name: 'Note', mes: 'x', extra: { type: 'comment' } }), true);
    assert.equal(isAppNote({ is_system: true, name: 'SillyTavern System', mes: 'x' }), true);
});

test('an event read late is not taken for a recent one', () => {
    const s = story();
    event(s, 'Yumichika asks for the wardrobe as his price', 2);
    const r = buildStoryRecord(s, roster, { scene: [A], newest: '', budget: 150 });
    assert.doesNotMatch(r.text, /wardrobe/);
    assert.match(r.text, /Patrol number 29/);
});

test('an event keeps its facts, whole sentences only, and the record finds and shows them', async () => {
    const X = await import('../src/cognition-extract-core.js');
    const { startRead } = await import('../src/cognition-store-core.js');
    const s = emptyStore();
    const table = X.castTable(roster, [P, A, B]);
    const c = table.toJSON();
    const short = Object.keys(c).find(k => c[k] === A);
    const read = startRead ? startRead(s, { key: '1:0', messageId: 1 }) : { added: [], changed: [], superseded: [], closed: [] };
    const details = `Renji was paid with a strawberry candy and one coupon. ${'Renji looked at the wall for a while. '.repeat(12)}`;
    X.applyLightPass(s, { events: [{ ref: 'e1', summary: 'Reina pays Renji', details, participants: [short, 'P'] }] }, { table, roster, read, source: src(1), text: '' });
    assert.match(s.events[0].narrative, /^Renji was paid with a strawberry candy and one coupon\./);
    assert.ok(s.events[0].narrative.length <= 280 && s.events[0].narrative.endsWith('.'));
    assert.match(buildStoryRecord(s, roster, { scene: [A], newest: 'Do you still have the coupon?', budget: 300 }).text, /strawberry candy and one coupon/);
});
