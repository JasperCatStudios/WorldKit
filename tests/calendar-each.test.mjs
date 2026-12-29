import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, context, bus, box, put, startGeneration, swipeNew, regenerate, reload, wait } from './helpers/swipe-host.mjs';

/**
 * A set time per message, with the real calendar on a stand-in SillyTavern: each message of yours adds it, the story model is told, and
 * neither side's header moves the clock by minutes of its own. (It was set to 10, and the headers went on by 2 or 3.)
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
    assert.match(told(), /this reply takes place at [^.]*10:16 AM/); assert.match(told(), /Write this date and time in the scene header/);
    await answer(H('10:11 AM')); assert.equal(now(), '10:16 AM', 'a header that runs behind');
    await send('I drink.'); assert.equal(now(), '10:26 AM'); assert.match(told(), /10:26 AM/);
    await answer(H('10:29 AM')); assert.equal(now(), '10:26 AM', 'a header three minutes ahead');
    await send('And again.'); assert.equal(now(), '10:36 AM');
    await answer(H('01:30 PM')); assert.equal(now(), '01:30 PM', 'the scene skipped ahead');
});

test('swipes, regenerates and a reload count nothing twice, and tell the same time', async () => {
    await begin();
    await send('I drink.'); await answer(H('10:19 AM'));
    await swipeNew(H('10:18 AM')); assert.equal(now(), '10:16 AM'); assert.match(told(), /10:16 AM/);
    await swipeNew(H('12:00 PM')); assert.equal(now(), '12:00 PM');
    await regenerate(H('10:17 AM')); assert.equal(now(), '10:16 AM');
    await reload(); await wait(400); assert.equal(now(), '10:16 AM');
    cal.setCalendarDate(cal.calendarNow() - 60 * 60000); assert.equal(now(), '09:16 AM');
    await send('On we go.'); assert.equal(now(), '09:26 AM', 'ten minutes from the time you set');
});

test('Impersonate gets the time your message will have, only when your messages carry a header', async () => {
    await begin();
    await startGeneration('impersonate'); assert.equal(told(), '');
    await send(H('10:16 AM')); await answer(H('10:16 AM'));
    await startGeneration('impersonate'); assert.match(told(), /10:26 AM/); assert.equal(now(), '10:16 AM', 'nothing is counted yet');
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
    await startGeneration('normal', { automatic_trigger: true }); assert.match(told(), /10:19 AM, 10 minutes since/);
    await answer(H('10:11 AM')); assert.equal(now(), '10:19 AM');
    await swipeNew(H('10:12 AM')); assert.equal(now(), '10:19 AM'); assert.match(told(), /10:19 AM/);
    await regenerate(H('10:13 AM')); assert.equal(now(), '10:19 AM');
    // Your header runs on by twelve minutes, the reply's by two more.
    await send(H('10:31 AM')); assert.equal(now(), '10:29 AM');
    cal.setCalendarDate(cal.calendarNow() - 9 * 60000); await answer(H('10:22 AM')); assert.equal(now(), '10:20 AM', 'set by hand after it was counted: exactly that time');
});
