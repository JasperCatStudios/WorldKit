import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, context, bus, box, put, startGeneration, swipeNew, regenerate, reload, wait } from './helpers/swipe-host.mjs';

/**
 * A set time per message, with the real calendar on a stand-in SillyTavern: every message adds it, yours and the reply after it, the story
 * model is told, and neither side's header moves the clock by minutes of its own. (It was set to 10, and the headers went on by 2 or 3.
 * Later the replies took place at the very time of your message, because the reply was told your message's time: it never moved on.)
 */
globalThis.window ||= { addEventListener() {}, removeEventListener() {} };
document.removeEventListener ||= () => {};
const scene = await import('../src/scene-state.js');
const cal = await import('../src/calendar-state.js');
const { initCalendarPrompt } = await import('../src/calendar-inject.js');
const { clockOf } = await import('../src/calendar-core.js');
initCalendarPrompt();
(await import('../src/scene-header-inject.js')).sceneHeaderSettings().enabled = false;   // a preset asks for the header

const H = (time) => `[ 🕰️ Time ${time} | 🗓️ Sunday, September 30, 2012 | 📍 Tea Shop - Main Room | ☀️ Sun, 52 °F ]\n\nThe tea steams.`;
const now = () => clockOf(cal.calendarNow()).timeText;
const told = () => host.prompts.sillynpc_calendar?.value || '';

/** A chat that stands at 10:06, with ten minutes for each message. */
async function begin({ headers = true, ...more } = {}) {
    if (cal.calendarOn()) cal.setCalendarEnabled(false);
    chat.length = 0; context.chatMetadata = {}; host.prompts = {};
    scene.sceneSettings().enabled = true;
    cal.calendarSettings().enabled = false;
    Object.assign(cal.calendarSettings(), { tell: false, play: { mode: 'message', rate: 1, each: 10 }, away: { on: false } }, more);
    put('We sit down.', { user: true }); put(H('10:06 AM'));
    cal.setCalendarEnabled(true);
    if (!headers) chat[1].mes = 'The tea steams.';
    assert.equal(now(), '10:06 AM');
}
const send = async (text) => { box.value = text; await startGeneration('normal'); };
const answer = async (text) => { const i = put(text); await bus.emit('MESSAGE_RECEIVED', i, 'normal'); };

for (const tell of [false, true]) test(`ten minutes each, though the headers go on by two or three (Tell the story model ${tell ? 'on' : 'off'})`, async () => {
    await begin({ tell });
    await send(H('10:09 AM'));
    assert.equal(now(), '10:16 AM', 'your own header does not count');
    assert.match(told(), /this reply takes place at [^.]*10:26 AM/); assert.match(told(), /message took place at 10:16 AM, so this reply comes 10 minutes after it/);
    assert.doesNotMatch(told(), /takes place at [^.]*10:16 AM/, 'the reply is never told the time of your message');
    assert.match(told(), /Write this date and time in the scene header/);
    await answer(H('10:16 AM')); assert.equal(now(), '10:26 AM', 'a reply that keeps the time of your message still moves the clock on');
    await send('I drink.'); assert.equal(now(), '10:36 AM'); assert.match(told(), /takes place at [^.]*10:46 AM/);
    await answer(H('10:49 AM')); assert.equal(now(), '10:46 AM', 'a header three minutes ahead');
    await send('And again.'); assert.equal(now(), '10:56 AM');
    await answer(H('01:30 PM')); assert.equal(now(), '01:30 PM', 'the scene skipped ahead');
    await send('Later.'); assert.equal(now(), '01:40 PM'); assert.match(told(), /01:50 PM|1:50 PM/);
});

test('swipes, regenerates and a reload count nothing twice, and tell the same time', async () => {
    await begin();
    await send('I drink.'); await answer(H('10:29 AM'));
    assert.equal(now(), '10:26 AM');
    await swipeNew(H('10:28 AM')); assert.equal(now(), '10:26 AM'); assert.match(told(), /takes place at [^.]*10:26 AM/);
    await swipeNew(H('12:00 PM')); assert.equal(now(), '12:00 PM');
    await regenerate(H('10:27 AM')); assert.equal(now(), '10:26 AM');
    await regenerate(H('10:16 AM')); assert.equal(now(), '10:26 AM', 'nor does a swipe that keeps your time');
    await reload(); await wait(400); assert.equal(now(), '10:26 AM');
    cal.setCalendarDate(cal.calendarNow() - 60 * 60000); assert.equal(now(), '09:26 AM');
    await send('On we go.'); assert.equal(now(), '09:36 AM', 'ten minutes from the time you set');
    assert.match(told(), /takes place at [^.]*09:46 AM|takes place at [^.]*9:46 AM/);
});

test('Impersonate gets the time your message will have, only when your messages carry a header', async () => {
    await begin();
    await startGeneration('impersonate'); assert.equal(told(), '');
    await send(H('10:16 AM')); await answer(H('10:26 AM'));
    await startGeneration('impersonate'); assert.match(told(), /10:36 AM/); assert.equal(now(), '10:26 AM', 'nothing is counted yet');
    await startGeneration('quiet'); assert.equal(told(), '', 'a background request hears nothing');
});

test('nothing is sent with telling off when no reply has a header, or when the model decides', async () => {
    await begin({ headers: false }); await send('I drink.'); assert.equal(now(), '10:16 AM'); assert.equal(told(), '');
    await begin({ play: { mode: 'off', rate: 1, each: 10 } }); await send('I drink.'); assert.equal(told(), '');
    await answer(H('10:09 AM')); assert.equal(now(), '10:09 AM');
});

test('a message sent before the calendar had a date still adds its minutes once, on the date you set; one that was counted does not again', async () => {
    if (cal.calendarOn()) cal.setCalendarEnabled(false);
    chat.length = 0; context.chatMetadata = {};
    put(H('10:08 AM')); put(H('10:09 AM'), { user: true });
    cal.setCalendarEnabled(true);
    Object.assign(cal.calendarSettings(), { tell: false, play: { mode: 'message', rate: 1, each: 10 } });
    cal.setCalendarDate(cal.calendarNow()); assert.equal(now(), '10:09 AM');
    await startGeneration('normal', { automatic_trigger: true }); assert.match(told(), /takes place at [^.]*10:19 AM/); assert.match(told(), /took place at 10:09 AM/);
    await answer(H('10:11 AM')); assert.equal(now(), '10:19 AM');
    await swipeNew(H('10:12 AM')); assert.equal(now(), '10:19 AM'); assert.match(told(), /10:19 AM/);
    await regenerate(H('10:13 AM')); assert.equal(now(), '10:19 AM');
    // Your header runs on by twelve minutes, the reply's by two more.
    await send(H('10:31 AM')); assert.equal(now(), '10:29 AM');
    cal.setCalendarDate(cal.calendarNow() - 9 * 60000); await answer(H('10:22 AM')); assert.equal(now(), '10:20 AM', 'set by hand after it was counted: exactly that time');
});

test('a fictional year (850): the same ten minutes each, and the reply is told the year as it is', async () => {
    const H850 = (time) => `[ 🕰️ Time ${time} | 🗓️ Sunday, March 30, 850 | 📍 Trost - Wall Rose Gate | ☀️ Sun, 52 °F ]\n\nThe bell rings.`;
    if (cal.calendarOn()) cal.setCalendarEnabled(false);
    chat.length = 0; context.chatMetadata = {}; host.prompts = {};
    Object.assign(cal.calendarSettings(), { tell: true, play: { mode: 'message', rate: 1, each: 10 }, away: { on: false } });
    put('We wait.', { user: true }); put(H850('07:00 AM'));
    cal.setCalendarEnabled(true);
    assert.equal(now(), '07:00 AM');
    await send('I climb the wall.'); assert.equal(now(), '07:10 AM');
    assert.match(told(), /this reply takes place at [^.]*March 30, 850, 7:20 AM/); assert.match(told(), /took place at 7:10 AM/);
    await answer(H850('07:10 AM')); assert.equal(now(), '07:20 AM');
    await send('I look out.'); assert.equal(now(), '07:30 AM'); assert.match(told(), /850, 7:40 AM/);
    await answer(H850('07:41 AM')); assert.equal(now(), '07:40 AM');
});

test('the model decides, with Tell the story model on: it is told to move time on, and its headers are followed', async () => {
    await begin({ tell: true, play: { mode: 'off', rate: 1, each: 10 } });
    await send('I drink.'); assert.equal(now(), '10:06 AM');
    assert.match(told(), /Story time: [^.]*10:06 AM\. That is when the last message ended/); assert.match(told(), /Write the time this reply reaches/);
    assert.doesNotMatch(told(), /Move further only/);
    await answer(H('10:14 AM')); assert.equal(now(), '10:14 AM');
    await send('Again.'); assert.match(told(), /10:14 AM/);
    await answer(H('10:14 AM')); assert.equal(now(), '10:14 AM', 'a model that keeps the time is followed too: it decides');
});
