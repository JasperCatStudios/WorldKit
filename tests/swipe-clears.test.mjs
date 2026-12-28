import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, everything, answers, model, text, settle, holds, traces, store, calendarPromises, host, chat, wait } from './helpers/full-story.mjs';
import { reply, regenerate, swipeNew, swipeTo, bus } from './helpers/swipe-host.mjs';

/** What a swipe, a regenerate and a delete take back, kind by kind: the real reader, the real block and the real calendar on a stand-in SillyTavern. */
const check = (name, fn) => test(name, async () => { await begin(); await fn(); });
const LISTS = ['events', 'knowledge', 'memories', 'relationships', 'moments', 'kinChanges', 'loops', 'standing', 'reputation', 'deaths', 'feelings', 'pronouns', 'clock', 'standingBase', 'reputationBase'];
/** Kind by kind, so a failure names what was left. */
const same = (now, was, when) => { for (const k of LISTS) assert.deepEqual(now[k], was[k], `${k}, ${when}`); assert.deepEqual(now, was, when); };
/** Reads a reply that keeps one of everything, three weeks of story later. */
const second = async () => { answers.set(2, everything(2)); await reply(text(2, 22)); await settle(); };

/** Waits until the model is being asked this, however slow the computer is, and then a little into its answer. */
const asking = async (what) => {
    for (let i = 0; i < 400 && host.asked.at(-1) !== what; i++) await wait(200);
    assert.equal(host.asked.at(-1), what, 'it is being asked about');
    await wait(500);
};

check('a new swipe takes back every kind of entry, before the new reply is written', async () => {
    const was = holds(); const days = calendarPromises();
    await second();
    const s = store();
    for (const k of ['events', 'knowledge', 'memories', 'moments', 'kinChanges', 'loops', 'standing', 'reputation', 'deaths']) assert.ok(JSON.stringify(s[k]).length > JSON.stringify(was[k]).length, `the reply kept something under ${k}`);
    assert.ok(s.relationships.some(r => r.status === 'Friend 2'), 'and its check changed a view');
    assert.equal(s.loops.find(l => /wheel 1/.test(l.text)).status, 'kept', 'and it settled the older promise');
    assert.equal(calendarPromises().length, 1);
    const swiping = swipeNew(text(3, 1), { writing: 4000 });
    await wait(1500);
    same(holds(), was, 'while the new reply is written');
    assert.deepEqual(calendarPromises(), days);
    assert.doesNotMatch(JSON.stringify(host.prompts), /(ring|loaf|Bridge|wheel|roof|quarrel|bird|Friend|Loaf) 2\b/, 'nor is the story told of it');
    await swiping; await settle();
    assert.deepEqual(traces(2), [], 'after a reply that holds nothing');
    assert.equal(store().loops[0].status, 'open', 'the older promise is still open: three weeks never passed');
    assert.equal(store().clock.day, '1180-05-01');
    assert.deepEqual(calendarPromises(), days);
});

/** What a reply left, whatever IDs and numbers it has this time. */
const plain = (h) => JSON.parse(JSON.stringify(h).replace(/"(id|event_id|created_at|updated_at|at|story_order|touched|closed_order|by|about)":("[^"]*"|\d+)/g, '"$1":0'));

check('swiping back brings every kind back, once, and asks nothing', async () => {
    const was = plain(holds()); const days = calendarPromises();
    await second();
    const two = plain(holds()); const later = calendarPromises().map(x => [x.name, x.at]);
    await swipeNew(text(3, 1)); await settle(); host.asked.length = 0;
    for (let i = 0; i < 2; i++) {
        await swipeTo(0); await settle();
        same(plain(holds()), two, 'back'); assert.deepEqual(calendarPromises().map(x => [x.name, x.at]), later);
        await swipeTo(1); await settle();
        assert.deepEqual(traces(2), []); assert.deepEqual(plain(holds()).loops.map(l => l.status), was.loops.map(l => l.status)); assert.deepEqual(calendarPromises(), days);
    }
    assert.deepEqual(host.asked, []);
});

check('a regenerate takes it all back before anything goes to the story', async () => {
    const was = holds(); const days = calendarPromises();
    await second();
    const writing = regenerate(text(3, 1), { writing: 4000 });
    await wait(1500);
    assert.doesNotMatch(JSON.stringify(host.prompts), /(ring|loaf|Bridge|wheel|roof|quarrel|bird|Friend|Loaf) 2\b/, 'the story is not told of the reply that is written anew');
    same(holds(), was, 'while it is written'); assert.deepEqual(calendarPromises(), days);
    await writing; await settle();
    assert.deepEqual(traces(2), []); assert.equal(store().loops[0].status, 'open');
});

check('a swipe made while the old reply is still read, or checked, keeps nothing of it', async () => {
    const was = holds();
    for (const at of ['read 2', 'check 2']) {
        model.slow = 5000; answers.set(2, everything(2));
        await reply(text(2, 22)); await asking(at);
        const swiping = swipeNew(text(3, 1), { writing: 8000 }); await wait(6500);
        same(holds(), was, `swiped during ${at}`);
        await swiping; model.slow = 300; await settle(14000);
        assert.deepEqual(traces(2), []);
        chat.splice(chat.length - 2); await bus.emit('MESSAGE_DELETED', chat.length); await settle(500);
        same(holds(), was, 'and with the reply deleted'); host.asked.length = 0;
    }
});

check('a reply written anew while its check was asked does not get the old answer', async () => {
    model.slow = 5000; answers.set(2, everything(2));
    await reply(text(2, 2)); await asking('check 2');
    await regenerate(text(3, 2), { writing: 500 }); await wait(6000); model.slow = 300; await settle();
    assert.deepEqual(traces(2), []);
});

check('two quick swipes keep only the last, and each comes back as its own', async () => {
    await second(); answers.set(5, everything(5)); answers.set(6, everything(6));
    await swipeNew(text(5, 2)); await wait(200);
    await swipeNew(text(6, 3)); await settle();
    assert.deepEqual([traces(2), traces(5)], [[], []]); assert.ok(traces(6).length > 10);
    assert.match(calendarPromises().map(x => x.name).join(), /^[^,]*wheel 6[^,]*$/);
    await swipeTo(1); await settle();
    assert.deepEqual([traces(2), traces(6)], [[], []]); assert.ok(traces(5).length > 10);
});

check('a swipe that fails brings all of it back', async () => {
    await second(); const two = plain(holds());
    await swipeNew(text(3, 1), { fail: true }); await settle();
    same(plain(holds()), two, 'after the failure');
});

check('entries put right under the reply go and come back with it', async () => {
    const { saveFix, replyOf } = await import('../src/cognition-fix.js');
    const { traceOf } = await import('../src/cognition-fix-core.js');
    const was = holds(); await second();
    const fix = (kind, rec, patch) => saveFix(replyOf(kind, rec.id), traceOf(store(), kind, rec.id), kind === 'view' ? 'check' : 'light', { patch });
    const own = (list) => store()[list].find(r => r.source?.key?.startsWith(`${chat.length - 1}:`));
    fix('memory', own('memories'), { summary: 'Tessa mislaid the kettle' }); fix('loop', own('loops'), { text: 'Osric will fetch the kettle', due_days: 6 });
    fix('death', own('deaths'), { how: 'kettle fever' }); fix('standing', own('standing'), { why: 'the kettle' }); fix('reputation', own('reputation'), { why: 'kettle found' });
    fix('view', own('relationships'), { status: 'Kettle friend' });
    const days = calendarPromises().map(x => [x.name, x.at]);
    assert.match(days[0][0], /kettle/);
    await swipeNew(text(3, 1)); await settle();
    assert.doesNotMatch(JSON.stringify(holds()), /kettle/i); assert.equal(calendarPromises().length, 1); assert.equal(store().relationships.length, was.relationships.length);
    await swipeTo(0); await settle();
    assert.equal(JSON.stringify(holds()).match(/kettle/ig).length >= 6, true); assert.deepEqual(calendarPromises().map(x => [x.name, x.at]), days);
});

check('with older messages summarised, the summary stays and the reply still clears', async () => {
    const { addPart, messageKey, messagePrint } = await import('../src/cognition-sofar-core.js');
    const s = store();
    addPart(s.soFar, { ids: [0, 1, 2], keys: [0, 1, 2].map(i => messageKey(chat[i])), prints: [0, 1, 2].map(i => messagePrint(chat[i])), date: 'May 1', until: 'May 1', text: 'Robin came to the mill.' });
    const was = holds(); assert.equal(was.soFar.parts.length, 1);
    await second();
    const swiping = swipeNew(text(3, 1), { writing: 4000 }); await wait(1500);
    same(holds(), was, 'while it is written'); await swiping; await settle(); assert.deepEqual(traces(2), []); assert.deepEqual(holds().soFar, was.soFar);
});
