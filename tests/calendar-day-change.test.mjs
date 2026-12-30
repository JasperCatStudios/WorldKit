import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, context, bus, box, put, startGeneration } from './helpers/swipe-host.mjs';

/**
 * The day changing while the calendar is on: past midnight with a set time per message, and setting the date by hand.
 * (A chat that was on September 20 long before the calendar was on, and on September 30 when the date was set forward, had all of
 * its September 20 moved to the 30th: Cognition's entries and the dates read from those old headers.)
 */
globalThis.window ||= { addEventListener() {}, removeEventListener() {} };
document.removeEventListener ||= () => {};
const scene = await import('../src/scene-state.js');
const cal = await import('../src/calendar-state.js');
const { initCalendarPrompt } = await import('../src/calendar-inject.js');
const C = await import('../src/calendar-core.js');
const { dateOfMessage } = await import('../src/scene-header.js');
const { calendarDateOf } = await import('../src/calendar-link.js');
const { writtenUnderClock } = await import('../src/calendar-redate.js');
const { repairDates } = await import('../src/cognition-story-core.js');
const { storyDay } = await import('../src/cognition-loops-core.js');
initCalendarPrompt();
(await import('../src/scene-header-inject.js')).sceneHeaderSettings().enabled = false;

const { DAY, MINUTE, STAMP_KEY, storyMs } = C;
const H = (time, date = 'Sunday, September 30, 2012') => `[ 🕰️ Time ${time} | 🗓️ ${date} | 📍 Tea Shop - Main Room | ☀️ Sun, 52 °F ]\n\nThe tea steams.`;
const now = () => C.fullText(cal.calendarNow());
const told = () => host.prompts.sillynpc_calendar?.value || '';
const send = async (text) => { box.value = text; await startGeneration('normal'); };
const answer = async (text) => { const i = put(text); await bus.emit('MESSAGE_RECEIVED', i, 'normal'); return i; };

async function begin(more = {}) {
    if (cal.calendarOn()) cal.setCalendarEnabled(false);
    chat.length = 0; context.chatMetadata = {}; host.prompts = {};
    scene.sceneSettings().enabled = true;
    Object.assign(cal.calendarSettings(), { tell: true, play: { mode: 'message', rate: 1, each: 10 }, away: { on: false }, links: { phone: false, activities: false, cognition: false, explore: false } }, more);
    put('We sit.', { user: true }); put(H('11:42 PM'));
    cal.setCalendarEnabled(true);
}

test('past midnight with ten minutes each: the clock and the told date go to the next day, and the reply hears it is a new day', async () => {
    await begin();
    await send('Late.'); assert.equal(now(), 'Sunday, September 30, 2012, 11:52 PM');
    assert.match(told(), /takes place at Monday, October 1, 2012, 12:02 AM/);
    assert.match(told(), /took place at Sunday, September 30, 2012, 11:52 PM/, 'your message on the day before is told with its date');
    assert.match(told(), /A new day has begun since the last reply: the date is now Monday, October 1, 2012\. Write that date in the scene header/);
    // The model keeps yesterday's date in its header: the calendar stays on the new day.
    const i = await answer(H('12:02 AM')); assert.equal(now(), 'Monday, October 1, 2012, 12:02 AM');
    await send('Still here.'); assert.doesNotMatch(told(), /A new day has begun/, 'said once, for the first reply of the day');
    assert.match(told(), /Monday, October 1, 2012, 12:22 AM/);
    // Cognition reads the header unless it is linked to the calendar; then the day the calendar gave the reply.
    assert.equal(dateOfMessage(chat, i), 'Sunday, September 30, 2012');
    assert.equal(calendarDateOf('cognition', chat[i]), null, 'not linked: Cognition goes by the header, as before');
    cal.calendarSettings().links.cognition = true;
    assert.equal(calendarDateOf('cognition', chat[i]), 'Monday, October 1, 2012');
    cal.calendarSettings().links.cognition = false;
});

test('a new day after a speed or with telling off still says so in the header line; held time and the model deciding do not', async () => {
    await begin({ tell: false });
    await send('Late.'); assert.match(told(), /A new day has begun[^.]*Monday, October 1, 2012/);
    const block = (play, more = {}) => C.calendarBlock(C.normalizeCalendar({ play }), { t: storyMs(2012, 10, 1, 0, 5), last: storyMs(2012, 9, 30, 23, 55), header: true, ...more });
    assert.match(block({ mode: 'medium' }), /A new day has begun/);
    assert.doesNotMatch(block({ mode: 'off' }), /A new day has begun/);
    assert.doesNotMatch(block({ mode: 'message', each: 10 }, { hold: true }), /A new day has begun/);
    assert.doesNotMatch(block({ mode: 'message', each: 10 }, { header: false }), /A new day has begun/, 'no header, nothing to put right');
    assert.doesNotMatch(block({ mode: 'message', each: 10 }, { last: storyMs(2012, 10, 1, 0, 1) }), /A new day has begun/);
    assert.doesNotMatch(C.calendarBlock(C.normalizeCalendar({ play: { mode: 'message', each: 10 } }), { t: storyMs(2012, 10, 3, 9), last: storyMs(2012, 9, 30, 23), away: { from: storyMs(2012, 9, 30, 23), real: DAY, choice: 'auto' }, header: true }), /A new day has begun/, 'after a break the break words say it');
});

/** A chat shaped like the one this was found in: September 20 a month before the calendar was on, September 30 when it was. */
function oldChat() {
    const sent = (d) => new Date(Date.UTC(2026, 10, d, 13)).toISOString();
    const at = Date.UTC(2026, 11, 29, 1, 34);
    const was = storyMs(2012, 9, 20);
    const msgs = [
        { mes: H('09:03 PM', 'Wednesday, September 20, 2012'), send_date: sent(24), extra: {} },
        { mes: H('09:41 PM', 'Wednesday, September 20, 2012'), send_date: sent(24), extra: {} },
        { mes: H('10:09 AM'), send_date: sent(28), extra: {} },
        // Written while the calendar stood on the 20th by mistake: its header has the 20th because it was told so.
        { mes: H('10:11 AM', 'Wednesday, September 20, 2012'), send_date: new Date(at - MINUTE).toISOString(), extra: { [STAMP_KEY]: { t: was + 10 * 60 * MINUTE, d: 0, why: 'later' } } },
        { mes: H('10:21 AM'), send_date: new Date(at + 3 * MINUTE).toISOString(), extra: { [STAMP_KEY]: { t: storyMs(2012, 9, 30, 10, 21), d: 0, why: 'later' } } },
    ];
    return { msgs, days: [{ was, now: 'Sunday, September 30, 2012', at }] };
}

test('the date set forward: only what the calendar dated on the wrong day goes along, not old messages that were really on that day', () => {
    const { msgs, days } = oldChat();
    assert.equal(dateOfMessage(msgs, 0, { days }), 'Wednesday, September 20, 2012', 'a month before the calendar: keeps its day');
    assert.equal(dateOfMessage(msgs, 1, { days }), 'Wednesday, September 20, 2012');
    assert.equal(dateOfMessage(msgs, 3, { days }), 'Sunday, September 30, 2012', 'written under the wrong clock: the day you set');
    assert.equal(dateOfMessage(msgs, 4, { days }), 'Sunday, September 30, 2012');
    assert.equal(C.rightDate('Wednesday, September 20, 2012', { ...msgs[3], send_date: new Date(days[0].at + MINUTE).toISOString() }, days), 'Wednesday, September 20, 2012', 'written after you set it: means what it says');
    // What is offered to go along when you set the date.
    const rec = (id, date) => ({ id: `r${id}`, date, source: { type: 'chat', messageId: id } });
    assert.equal(writtenUnderClock(rec(0, 'x'), msgs, days[0].was), false);
    assert.equal(writtenUnderClock(rec(3, 'x'), msgs, days[0].was), true);
    assert.equal(writtenUnderClock(rec(4, 'x'), msgs, days[0].was), false, 'the calendar dated it another day');
    assert.equal(writtenUnderClock({ id: 'h', date: 'x', source: { type: 'manual' } }, msgs, days[0].was), true, 'an entry from no message goes by its date');
});

test('a chat whose old entries were moved already gets them back once: those from its old messages only', () => {
    const { msgs, days } = oldChat();
    const made = { created_at: 5, updated_at: 5 };
    const store = {
        events: [
            { id: 'a', date: 'Sunday, September 30, 2012', source: { type: 'chat', messageId: 0 }, ...made },
            { id: 'b', date: 'Sunday, September 30, 2012', source: { type: 'chat', messageId: 3 }, ...made },
            { id: 'c', date: 'Sunday, September 30, 2012', source: { type: 'chat', messageId: 4 }, ...made },
            { id: 'd', date: 'Sunday, September 30, 2012', source: { type: 'chat', messageId: 1 }, created_at: 5, updated_at: 9 },
        ],
        memories: [{ id: 'm', date: 'Sunday, September 30, 2012', source: { type: 'chat', messageId: 1 }, ...made }],
        moments: [{ id: 'o', date: 'Saturday, September 29, 2012', source: { type: 'chat', messageId: 0 }, ...made }],
        knowledge: [{ id: 'k', since: { date: 'Sunday, September 30, 2012' }, source: { type: 'chat', messageId: 0 }, ...made }],
    };
    const moved = new Set(days.map(d => storyDay(d.now)));
    const n = repairDates(store, id => dateOfMessage(msgs, id, { own: true, days }), date => moved.has(storyDay(date)));
    assert.equal(n, 3);
    assert.deepEqual(store.events.map(e => e.date), ['Wednesday, September 20, 2012', 'Sunday, September 30, 2012', 'Sunday, September 30, 2012', 'Sunday, September 30, 2012'],
        'its old message goes back; the wrong-clock one stays moved; one you changed yourself is left');
    assert.equal(store.memories[0].date, 'Wednesday, September 20, 2012');
    assert.equal(store.moments[0].date, 'Saturday, September 29, 2012', 'a day nobody moved anything to is not touched');
    assert.equal(store.knowledge[0].since.date, 'Wednesday, September 20, 2012');
});
