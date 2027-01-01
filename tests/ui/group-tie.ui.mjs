import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/* How two groups get on, set by hand: in the open chat over whatever the world or the story says, in the world with no chat open. */
const t = await setup({ device: 'desktop' });
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const K = await t.load('src/cognition-kin.js');
const { addRecord } = await t.load('src/cognition-store-core.js');
C.initCognition();
Object.assign(getSettings(), { enabled: true, characters: [{ id: 'c-Ilsa', name: 'Ilsa', aliases: [], images: [] }] });
Object.assign(C.cognitionSettings(), { enabled: true, circles: true, familyTrees: true });
const bus = globalThis.__eventSource;
let nth = 0;
const open = async (id = `tie ${++nth}`) => { Object.assign(globalThis.__ctx, { chatId: id, chat: id ? [{ mes: 'x', name: 'Ilsa' }] : [], chatMetadata: {} }); await bus.emit('CHAT_CHANGED', id); };
const fill = (war = true) => K.saveDefaultWorld({
    circles: [{ id: 'a', name: 'Night Boats', members: [{ key: 'c:c-Ilsa', role: 'captain' }] }, { id: 'b', name: 'Harbour Watch', members: [] }],
    conflicts: war ? [{ id: 'x', a: 'a', b: 'b', kind: 'war', about: 'the quay' }] : [], standing: war ? [{ a: 'a', b: 'b', score: -80 }] : [],
});
const is = () => K.groupTie('a', 'b').choice;

test('peace in a chat leaves nothing behind there, and the world as it was', async () => {
    fill(); await open();
    assert.equal(is(), 'war');
    assert.equal(K.setGroupTieByHand('a', 'b', 'neutral'), true);
    assert.equal(is(), 'neutral');
    assert.equal(K.groupTie('a', 'b').entry.score, 0);
    assert.equal(K.defaultWorld().conflicts.length, 1);
    await open();
    assert.equal(is(), 'war', 'another chat');
});

test('a pick wins over what the story did, and every pick after it does too, without a trail', async () => {
    fill(); await open();
    C.changeCognition(s => addRecord(s, 'kinChange', { op: 'truce', circle: 'Harbour Watch', with: 'Night Boats', world: '', source: { type: 'chat', messageId: 0 } }));
    assert.notEqual(is(), 'war');
    for (const x of ['war', 'allied', 'neutral', 'hostile', 'close', 'rivals', 'war', 'neutral', 'war']) assert.equal(K.setGroupTieByHand('b', 'a', x), true, x);
    assert.ok(C.cognitionStore().kinChanges.length <= 2);
    assert.ok(C.cognitionStore().standing.length <= 1);
});

test('saved to the world, every story starts there and the chat keeps no change of its own', async () => {
    fill(); await open();
    K.setGroupTieByHand('a', 'b', 'allied');
    assert.equal(K.saveGroupTieToWorld('a', 'b'), true);
    assert.equal(C.cognitionStore().kinChanges.length + C.cognitionStore().standing.length, 0);
    assert.equal(is(), 'allied');
    await open();
    assert.equal(is(), 'allied');
});

test('what it is about is changed where it shows', async () => {
    fill(); await open();
    K.setConflictDetails('a', 'b', { about: 'the lighthouse', heat: 'high' });
    assert.deepEqual([K.groupTie('a', 'b').conflict.about, K.groupTie('a', 'b').conflict.heat], ['the lighthouse', 'high']);
    assert.equal(K.defaultWorld().conflicts[0].about, 'the quay');
});

test('with no chat open it is set in the world', async () => {
    fill(false); await open('');
    if (C.cognitionStore()) return;
    assert.equal(K.setGroupTieByHand('a', 'b', 'feud'), true);
    assert.equal(K.defaultWorld().conflicts[0].kind, 'feud');
    K.setReputationBandByHand('Ilsa', 'b', 'hostile');
    assert.equal(K.defaultWorld().reputation[0].score, -80);
});

test('what a group thinks of someone goes straight to the word picked', async () => {
    fill(); await open();
    const now = () => [...K.chatReputations().values()].find(e => e.circle === 'b');
    for (const band of ['hostile', 'close', 'cold', 'warm']) { K.setReputationBandByHand('Ilsa', 'b', band); assert.equal(now().band.id, band); }
    assert.equal(C.cognitionStore().reputation.length, 1);
    K.setReputationBandByHand('Ilsa', 'b', 'neutral');
    assert.equal(now()?.score || 0, 0);
});
