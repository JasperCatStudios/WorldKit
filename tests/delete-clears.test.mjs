import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, everything, answers, text, settle, holds, traces, store, calendarPromises, host, chat, wait } from './helpers/full-story.mjs';
import { reply, carryOn, swipeNew, swipeTo, deleteSwipe, bus } from './helpers/swipe-host.mjs';

/** What a deleted reply or swipe takes back, what stays on purpose, and Cognition's entries in the calendar. The swipes themselves are in swipe-clears.test.mjs. */
const check = (name, fn) => test(name, async () => { await begin(); await fn(); });
const LISTS = ['events', 'knowledge', 'memories', 'relationships', 'moments', 'kinChanges', 'loops', 'standing', 'reputation', 'deaths', 'feelings', 'pronouns', 'clock', 'standingBase', 'reputationBase'];
/** Kind by kind, so a failure names what was left. */
const same = (now, was, when) => { for (const k of LISTS) assert.deepEqual(now[k], was[k], `${k}, ${when}`); assert.deepEqual(now, was, when); };
/** Reads a reply that keeps one of everything, three weeks of story later. */
const second = async () => { answers.set(2, everything(2)); await reply(text(2, 22)); await settle(); };

/** What a reply left, whatever IDs and numbers it has this time. */
const plain = (h) => JSON.parse(JSON.stringify(h).replace(/"(id|event_id|created_at|updated_at|at|story_order|touched|closed_order|by|about)":("[^"]*"|\d+)/g, '"$1":0'));

check('several replies deleted at once leave how it was before the first of them', async () => {
    const was = holds(); const days = calendarPromises(); const from = chat.length;
    answers.set(2, everything(2)); await reply(text(2, 2)); await settle(); answers.set(4, everything(4)); await reply(text(4, 3)); await settle();
    chat.splice(from); await bus.emit('MESSAGE_DELETED', chat.length); await settle(500);
    same(holds(), was, 'after the delete'); assert.deepEqual(calendarPromises(), days);
});

check('one reply after the other goes the same way, whichever goes first', async () => {
    const was = holds();
    answers.set(2, everything(2)); await reply(text(2, 2)); await settle(); answers.set(4, everything(4)); await reply(text(4, 3)); await settle();
    chat.splice(3, 2); await bus.emit('MESSAGE_DELETED', chat.length); await settle(500);
    assert.deepEqual(traces(2), [], 'the middle one'); assert.equal(store().clock.day, '1180-05-03');
    await swipeNew(text(3, 1)); await settle();
    assert.deepEqual([traces(2), traces(4)], [[], []]);
    assert.deepEqual(store().relationships.map(r => r.status).sort(), was.relationships.map(r => r.status).sort());
    assert.equal(store().clock.day, '1180-05-01');
});

check('a deleted swipe takes its own away, and the reply that shows then has its own back', async () => {
    await second(); answers.set(5, everything(5)); await swipeNew(text(5, 2)); await settle(); const moved = JSON.parse(JSON.stringify(plain(holds())).replaceAll(`"key":"${chat.length - 1}:1"`, `"key":"${chat.length - 1}:0"`).replaceAll('"swipeId":1', '"swipeId":0').replaceAll(`"changed_by":"${chat.length - 1}:1"`, `"changed_by":"${chat.length - 1}:0"`));
    answers.set(6, everything(6)); await swipeNew(text(6, 3)); await settle(); await swipeTo(1); await settle(); host.asked.length = 0;
    await deleteSwipe(0); await settle();
    assert.equal(chat.at(-1).swipe_id, 0); same(plain(holds()), moved, 'the second reply is the first now');
    await swipeTo(1); await settle(); assert.deepEqual([traces(2), traces(5)], [[], []]); assert.ok(traces(6).length > 10);
    await deleteSwipe(1); await settle(); assert.deepEqual([traces(2), traces(6)], [[], []]); assert.ok(traces(5).length > 10);
    assert.deepEqual(host.asked, []);
});

check('unfinished business that had to make room comes back with a swipe', async () => {
    const { cognitionSettings } = await import('../src/cognition.js');
    const was = holds(); cognitionSettings().loopsClosedKeep = 0;
    try {
        await second(); assert.doesNotMatch(JSON.stringify(store().loops), /wheel 1/, 'the settled one had to go');
        const swiping = swipeNew(text(3, 1), { writing: 4000 }); await wait(1500);
        same(holds(), was, 'while it is written'); await swiping; await settle();
    } finally { cognitionSettings().loopsClosedKeep = 10; }
});

check('what stays: ties from the cards, and what was changed on the Cognition screen or by hand', async () => {
    const { editByHand } = await import('../src/cognition.js'); const { changeStandingByHand } = await import('../src/cognition-kin.js');
    await second();
    editByHand('memory', store().memories.find(m => /ring 2/.test(m.summary)).id, { summary: 'Osric hid a spoon' });
    changeStandingByHand('Millers', 'Rooks', { way: 1, size: 'small', why: 'a gift by hand' });
    await swipeNew(text(3, 1)); await settle();
    assert.ok(store().memories.some(m => m.summary === 'Osric hid a spoon')); assert.ok(store().standing.some(x => x.why === 'a gift by hand'));
});

/* ---- the calendar ---------------------------------------------------------------------- */

const { removeLoop } = await import('../src/cognition-fix.js');
const names = () => calendarPromises().map(x => x.name).join('; ');

check('an entry removed from the calendar is out of the story, and stays out when its reply is read again or swiped back to', async () => {
    await second(); assert.match(names(), /^Osric will mend wheel 2 for Tessa$/);
    removeLoop(calendarPromises()[0].id);
    assert.equal(names(), ''); assert.ok(!store().loops.some(l => /wheel 2/.test(l.text)));
    const { runLightPass } = await import('../src/cognition-extract.js');
    await runLightPass(chat.length - 1, { pulled: true, force: true }); await settle();
    assert.equal(names(), '', 'read again'); assert.ok(store().memories.some(m => /ring 2/.test(m.summary)), 'the rest is kept');
    await swipeNew(text(3, 1)); await settle(); assert.match(names(), /wheel 1/);
    await swipeTo(0); await settle(); assert.equal(names(), '', 'swiped back');
    await carryOn(` ${text(2, 22)}`); await settle(); assert.equal(names(), '', 'written on');
    await reply(text(7, 22)); await settle();
    assert.doesNotMatch(host.prompts.worldkit_cognition?.value || '', /Promise: Osric will mend wheel 2/);
});

check('only that promise stays out: another one by the same people is kept', async () => {
    await second(); removeLoop(calendarPromises()[0].id);
    const again = everything(2); again.loops = [{ ...again.loops[0], text: 'Osric will bring Tessa four sacks of flour' }]; answers.set(2, again);
    const { runLightPass } = await import('../src/cognition-extract.js');
    await runLightPass(chat.length - 1, { pulled: true, force: true }); await settle();
    assert.equal(names(), 'Osric will bring Tessa four sacks of flour');
});

check('an event made from a promise is the player\'s own: it stays when the promise goes', async () => {
    const { saveCalendarEvent, calendarEvents } = await import('../src/calendar-state.js');
    await second();
    saveCalendarEvent({ id: 'event-mine', name: names(), kind: 'own', repeat: 'once', year: 1180, month: 5, day: 25 }, { chat: true });
    await swipeNew(text(3, 1)); await settle();
    assert.doesNotMatch(names(), /wheel 2/); assert.deepEqual(calendarEvents().map(e => e.id), ['event-mine']);
});

test('how somebody feels goes back to the reply before when theirs is swiped away or deleted', async () => {
    const emotion = await import('../src/cognition-emotion.js'); const { cognitionSettings, cognitionStore } = await import('../src/cognition.js');
    emotion.initCognitionEmotion(); host.settings.expressions = { api: 0 }; host.feeling = async (t) => (/NO1/.test(t) ? 'anger' : /NO2/.test(t) ? 'joy' : 'fear');
    await begin(); cognitionSettings().emotions = true;
    const say = (n) => `\u27e6Osric\u27e7 "Mind the step." NO${n}`; const feels = () => cognitionStore().feelings['id-Osric']?.label;
    try {
        await reply(say(1)); await settle(); await reply(say(2)); await settle(); assert.equal(feels(), 'joy');
        const swiping = swipeNew('Nobody spoke. NO3', { writing: 4000 }); await wait(1500); assert.equal(feels(), 'anger'); await swiping; await settle(); assert.equal(feels(), 'anger');
        await swipeTo(0); await settle(); assert.equal(feels(), 'joy');
        chat.splice(chat.length - 2); await bus.emit('MESSAGE_DELETED', chat.length); await settle(500); assert.equal(feels(), 'anger');
    } finally { cognitionSettings().emotions = false; }
});
