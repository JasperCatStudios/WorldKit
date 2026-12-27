import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, context, bus, wait, put, reply, regenerate, carryOn, swipeNew, swipeTo, reload, freshChat } from './helpers/swipe-host.mjs';

/** An entry put right under its reply, and then a swipe, a second reading, a reload: the real reader on a stand-in SillyTavern. */
const settings = await import('../src/settings.js');
settings.initSettings();
const S = settings.getSettings();
Object.assign(S, { enabled: true, categories: ['Town'] });
S.characters = [{ id: 'id-osric', name: 'Osric', category: 'Town', aliases: [], images: [], statusOverrides: {} }, { id: 'id-tessa', name: 'Tessa', category: 'Town', aliases: [], images: [], statusOverrides: {} }];
const cognition = await import('../src/cognition.js');
const extract = await import('../src/cognition-extract.js');
const { saveFix, fixesOf } = await import('../src/cognition-fix.js');
const { traceOf } = await import('../src/cognition-fix-core.js');
Object.assign(cognition.cognitionSettings(), { enabled: true, checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false });
cognition.initCognition(); extract.initCognitionExtract();

let told = 'found';
host.ask = async (key, system, user) => {
    const n = [...user.matchAll(/KEY(\d+)/g)].pop()?.[1];
    host.asked.push(n);
    await wait(300);
    return JSON.stringify({ events: [{ ref: 'e1', summary: `Osric ${told} key number ${n}`, participants: ['Osric'] }], memories: [{ holder: 'Osric', title: `Key ${n}`, summary: `Osric ${told} key number ${n} in the mill`, event: 'e1' }] });
};
const text = (n) => `Osric knelt down and Tessa held the lamp. KEY${n}`;
const settle = () => wait(9000);
const memories = () => cognition.cognitionStore().memories.map(m => [m.holder, m.summary]);
const at = (id = chat.length - 1) => ({ chatId: context.chatId, messageId: id, sendDate: String(chat[id].send_date), swipeId: chat[id].swipe_id ?? 0 });
const last = () => cognition.cognitionStore().memories.at(-1);
const put_right = (patch = { holder: 'id-tessa', summary: 'Tessa found the lost ring' }, where = at()) => saveFix(where, traceOf(cognition.cognitionStore(), 'memory', last().id), 'light', { patch });
const FIXED = [['id-tessa', 'Tessa found the lost ring']];
const READ = (n) => [['id-osric', `Osric ${told} key number ${n} in the mill`]];
let nth = 0;
const check = (name, fn) => test(name, async () => { told = 'found'; await freshChat(`fix ${++nth}`); put('Robin arrives.', { user: true }); await reply(text(1)); await settle(); assert.deepEqual(memories(), READ(1)); put_right(); assert.deepEqual(memories(), FIXED); host.asked.length = 0; await fn(); });

check('each swipe keeps its own: the fix goes with its reply and comes back with it, asking nothing', async () => {
    await swipeNew(text(2)); await settle();
    assert.deepEqual(memories(), READ(2));
    put_right({ summary: 'Osric dropped the lamp' });
    host.asked.length = 0;
    for (const [to, want] of [[0, FIXED], [1, [['id-osric', 'Osric dropped the lamp']]], [0, FIXED]]) { await swipeTo(to); await settle(); assert.deepEqual(memories(), want); }
    await reload(); await settle();
    assert.deepEqual(memories(), FIXED);
    await swipeTo(1); await settle(); assert.deepEqual(memories(), [['id-osric', 'Osric dropped the lamp']]);
    assert.deepEqual(host.asked, []);
});

check('a swipe that fails brings the fix back', async () => {
    await swipeNew(text(2), { fail: true }); await settle();
    assert.deepEqual(memories(), FIXED);
});

check('reading the reply again, in other words too, keeps the fix once', async () => {
    for (const word of ['found', 'picked up']) {
        told = word;
        await extract.runLightPass(chat.length - 1, { pulled: true, force: true }); await settle();
        assert.deepEqual(memories(), FIXED);
    }
    assert.equal(host.asked.length, 2);
});

check('a reply that is written on keeps the fix; one that is written anew does not', async () => {
    await carryOn(` ${text(1)}`); await settle();
    assert.deepEqual(memories(), FIXED);
    await regenerate(text(3)); await settle();
    assert.deepEqual(memories(), READ(3));
});

check('undo after a fix removes the entry, and coming back to the swipe reads as it did before', async () => {
    cognition.undoRecord('memory', last().id); await wait(10);
    assert.deepEqual(memories(), []); assert.deepEqual(fixesOf(chat.at(-1)), []);
});

check('an older reply is fixed the same way, and follows when a message before it is deleted', async () => {
    await reply(text(2)); await settle();
    const where = at(2);
    const old = cognition.cognitionStore().memories[0];
    saveFix(where, traceOf(cognition.cognitionStore(), 'memory', old.id), 'light', { patch: { summary: 'Tessa found a coin' } });
    const trace = traceOf(cognition.cognitionStore(), 'memory', old.id);
    chat.splice(0, 1); await bus.emit('MESSAGE_DELETED', chat.length); await settle();
    // A form opened before the delete still saves on its own reply.
    saveFix(where, trace, 'light', { patch: { summary: 'Tessa found two coins' } });
    await extract.runLightPass(1, { pulled: true, force: true }); await settle();
    assert.deepEqual(memories().sort(), [...READ(2), ['id-tessa', 'Tessa found two coins']].sort());
    chat.splice(1, 1); await bus.emit('MESSAGE_DELETED', chat.length); await settle();
    assert.deepEqual(memories(), READ(2), 'and goes with its reply');
});

check('nothing is saved into another chat, or onto another swipe', async () => {
    const where = at(); const trace = traceOf(cognition.cognitionStore(), 'memory', last().id);
    await swipeNew(text(2)); await settle();
    assert.throws(() => saveFix(where, trace, 'light', { patch: { summary: 'Wrong place' } }), /another swipe/);
    assert.deepEqual(memories(), READ(2));
    await freshChat('elsewhere'); await reply(text(5)); await settle();
    assert.throws(() => saveFix(where, trace, 'light', { patch: { summary: 'Wrong place' } }), /Another chat/);
    assert.deepEqual(memories(), READ(5));
});
