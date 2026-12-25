import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/**
 * The garden against the story's clock, end to end: the real calendar (calendar-state.js), the real clock the activities read
 * (shim.js#sceneClock through activities-runtime.js#currentDay) and the real garden rules, in a fake chat. SillyTavern itself is
 * replaced by stand-ins, as in scene-header-new-install.test.mjs; a stand-in is globalThis.__st[name] when it is set.
 * The garden screen (garden-ui.js) is not run here: these steps do what it does (currentDay when it opens, newVisit, settleVisit).
 */
const root = new URL('../', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = ${JSON.stringify(root)}, wanted = {};
export async function resolve(s, c, next) {
    if (!s.startsWith('.') || !c.parentURL?.startsWith(root)) return next(s, c);
    const url = new URL(s, c.parentURL).href;
    if (url.startsWith(root)) return next(s, c);
    const names = wanted[url] ??= new Set();
    const src = readFileSync(fileURLToPath(c.parentURL), 'utf8');
    for (const m of src.matchAll(/import\\s*\\{([^}]*)\\}\\s*from\\s*['"]([^'"]+)['"]/g)) if (m[2] === s) m[1].split(',').map(n => n.trim().split(/\\s+as\\s+/)[0]).filter(Boolean).forEach(n => names.add(n));
    return { url: 'stand-in:' + [...names].join(',') + '#' + url, shortCircuit: true, format: 'module' };
}
export async function load(url, c, next) {
    if (!url.startsWith('stand-in:')) return next(url, c);
    const names = url.slice(9).split('#')[0].split(',').filter(Boolean);
    return { format: 'module', shortCircuit: true, source: names.map(n => 'export const ' + n + ' = globalThis.__st?.[' + JSON.stringify(n) + '] ?? (() => {});').join('\\n') + '\\nexport default {};' };
}`), import.meta.url);

const on = {};
let ctx = null;
let realNow = Date.UTC(2026, 11, 1, 12);
const realDateNow = Date.now;
Date.now = () => realNow;
globalThis.document ??= { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
globalThis.__st = {
    extension_settings: {},
    event_types: { MESSAGE_SENT: 'sent', MESSAGE_RECEIVED: 'received', MESSAGE_SWIPED: 'swiped', MESSAGE_EDITED: 'edited', MESSAGE_UPDATED: 'updated', MESSAGE_DELETED: 'deleted', CHAT_CHANGED: 'chat' },
    eventSource: { on: (n, f) => { (on[n] ??= []).push(f); }, removeListener: (n, f) => { on[n] = (on[n] || []).filter(x => x !== f); }, emit() {} },
    getContext: () => ctx,
};
const { getSettings } = await import('../src/settings.js');
const cal = await import('../src/calendar-state.js');
const { currentDay, gardenState, saveGarden } = await import('../modules/activities/activities-runtime.js');
const { normalizeGarden, plantSeed, harvestPlot, isDue, isReady, newVisit, startVisit, stepVisit, settleVisit, clearJob, waterPot, jobsOf, isTidy } = await import('../src/activity-garden-core.js');
const { seeded } = await import('../src/activity-harvest-core.js');
const { calendarAdd } = await import('../src/calendar-link.js');
const { DAY, HOUR, MINUTE, storyMs } = await import('../src/calendar-core.js');
test.after(() => { Date.now = realDateNow; });

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A scene header for a story time, as the story model writes it. */
function header(t, { weekday = true } = {}) {
    const d = new Date(t); const h = d.getUTCHours();
    const time = `${String(h % 12 || 12).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    const date = `${weekday ? `${WEEK[d.getUTCDay()]}, ` : ''}${MONTH[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, '0')}, ${d.getUTCFullYear()}`;
    return `[ 🕰️ Time ${time} | 🗓️ ${date} | 📍 Monastery - Garden ]\nThe scene goes on.`;
}
const fire = (name, ...args) => { for (const f of on[name] || []) f(...args); };

/** A fresh chat, the calendar switched on or off, and (on) linked to the activities or not. */
function newChat({ calendar = false, link = true, away = false, ask = false, flow = { n: 1, unit: 'weeks' }, start = storyMs(1182, 2, 7, 8) } = {}) {
    cal.setCalendarEnabled(false);
    ctx = { chatId: `chat-${Math.random()}`, chat: [], chatMetadata: {}, name1: 'You', saveMetadataDebounced() {}, saveChat() {} };
    const s = getSettings();
    s.enabled = true;
    s.scene = { ...(s.scene || {}), enabled: calendar, calendar: { enabled: calendar, away: { on: away, ask, after: 30, flow, maxDays: 3660 }, links: { activities: link } } };
    ctx.chat.push({ is_user: false, mes: header(start), send_date: realNow, extra: {} });
    // Switched on with this chat open, as the calendar is when it starts.
    if (calendar) cal.setCalendarEnabled(true);
}
/** You write, then the story answers with a header at story time t (or none). */
function turn(t, { mine = 'I wait.', realStep = 5 * MINUTE, weekday = true, ownHeader = null } = {}) {
    realNow += realStep;
    ctx.chat.push({ is_user: true, mes: ownHeader === null ? mine : `${header(ownHeader)}\n${mine}`, send_date: realNow, extra: {} });
    fire('sent', ctx.chat.length - 1);
    realNow += MINUTE;
    ctx.chat.push({ is_user: false, mes: t === null ? 'The story goes on, with no header.' : header(t, { weekday }), send_date: realNow, extra: {} });
    fire('received', ctx.chat.length - 1, 'normal');
}
/** The garden screen opened now, every plant that wants care cared for properly, and closed. Returns how many were cared for. */
function visitGarden({ fail = false } = {}) {
    const day = currentDay();
    const g = normalizeGarden(gardenState());
    const v = newVisit(g, { day, nowMs: realNow, rng: seeded(7) });
    if (!v.pots.length) return 0;
    startVisit(v);
    for (let i = 0; i < 6000 && !v.over && !fail; i++) {
        const p = v.pots.find(q => !isTidy(q));
        if (p) { if (i % 20 === 0) { const kind = ['weeds', 'bugs', 'dead'].find(k => p[k].length); if (kind) clearJob(v, p, kind); } if (!jobsOf(p)) waterPot(v, p, 1 / 60); }
        stepVisit(v, 1 / 60);
    }
    // Through JSON: what is saved in the chat is what is read back.
    saveGarden(JSON.parse(JSON.stringify(settleVisit(g, v, { day, nowMs: realNow }).garden)));
    return v.pots.length;
}
function plant(name = 'Carrot') {
    const r = plantSeed(gardenState(), { name: `${name} Seeds`, produce: name, needs: 2, yield: 2, kind: 'food' }, currentDay());
    assert.ok(r.ok);
    saveGarden(r.garden);
}
const plot = () => normalizeGarden(gardenState()).plots[0];
const streak = () => plot().streak;
const t0 = storyMs(1182, 2, 7, 8);

test('calendar off, story headers: plant, a visit on each of three story days, harvest', () => {
    newChat();
    assert.equal(currentDay(), 'story:Sunday, February 07, 1182');
    plant(); assert.equal(visitGarden(), 1); assert.equal(streak(), 1);
    turn(t0 + 6 * HOUR); assert.equal(visitGarden(), 0, 'later the same story day, it rests');
    turn(t0 + DAY); assert.equal(visitGarden(), 1); assert.equal(streak(), 2);
    turn(t0 + 2 * DAY); assert.equal(visitGarden(), 1);
    assert.ok(isReady(plot()));
    const h = harvestPlot(gardenState(), plot().id);
    assert.ok(h.ok); assert.equal(h.quality, 'golden'); assert.equal(h.qty, 4);
});

test('waiting alone never makes a plant ready: it needs a good visit on each of three days', () => {
    newChat();
    plant(); visitGarden();
    for (let n = 1; n <= 10; n++) turn(t0 + n * DAY);
    assert.equal(streak(), 1, 'ten story days later it is where it was');
    assert.equal(isDue(plot(), currentDay(), realNow), true);
    assert.equal(harvestPlot(gardenState(), plot().id).ok, false);
});

test('a big skip counts as one day: a week or a year later is one more visit, not a full streak', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + 7 * DAY); visitGarden(); assert.equal(streak(), 2);
    turn(t0 + 300 * DAY); visitGarden(); assert.equal(streak(), 3);
});

test('across midnight, the end of a month and the end of a year', () => {
    for (const [from, label] of [[storyMs(1182, 2, 7, 23, 30), 'midnight'], [storyMs(1182, 1, 31, 22), 'January 31'], [storyMs(1183, 2, 28, 22), 'February 28, not a leap year'], [storyMs(1182, 12, 31, 23), 'New Year']]) {
        newChat({ start: from });
        plant(); visitGarden();
        turn(from + 20 * MINUTE); assert.equal(visitGarden(), 0, `${label}: same day still`);
        turn(from + 3 * HOUR); assert.equal(visitGarden(), 1, `${label}: the next day`);
    }
});

test('one visit a day: story hours and real hours on the same date give no second visit', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + 12 * HOUR, { realStep: 10 * MINUTE });
    assert.equal(visitGarden(), 0, 'twelve story hours on the same date');
    realNow += 30 * HOUR;
    assert.equal(visitGarden(), 0, 'thirty real hours on the same date');
    turn(t0 + DAY);
    assert.equal(visitGarden(), 1, 'the next day');
});

test('calendar on and linked: Skip to a day later, next morning, a week later; an hour later does not', () => {
    newChat({ calendar: true });
    assert.equal(cal.calendarNow(), t0);
    plant(); visitGarden();
    cal.setCalendarDate(cal.calendarNow() + HOUR); assert.equal(visitGarden(), 0, 'an hour later');
    cal.setCalendarDate(cal.calendarNow() + DAY); assert.equal(visitGarden(), 1, 'a day later');
    cal.setCalendarDate(storyMs(1182, 2, 8, 23)); assert.equal(visitGarden(), 0, 'late the same day');
    cal.setCalendarDate(storyMs(1182, 2, 9, 8)); assert.equal(visitGarden(), 1, 'the next morning');
    assert.ok(isReady(plot()));
    plant('Rose'); visitGarden();
    cal.setCalendarDate(cal.calendarNow() + 7 * DAY); assert.equal(visitGarden(), 1, 'a week later');
});

test('calendar on and linked: an activity or a mission that runs past midnight', () => {
    newChat({ calendar: true, start: storyMs(1182, 2, 7, 20) });
    plant(); visitGarden();
    assert.equal(cal.calendarNow(), storyMs(1182, 2, 7, 20));
    // What settleActivity does with the minutes an activity took.
    calendarAdd('activities', 90); assert.equal(visitGarden(), 0, '21:30');
    calendarAdd('activities', 180); assert.equal(visitGarden(), 1, '00:30 the next day');
});

test('calendar on and linked: a break while you were away moves the day; asking first waits for your answer', () => {
    newChat({ calendar: true, away: true, flow: { n: 1, unit: 'weeks' } });
    plant(); visitGarden();
    realNow += 2 * DAY;
    turn(null);
    assert.ok(cal.calendarNow() >= t0 + 2 * DAY - HOUR, 'two real days are two story days');
    assert.equal(visitGarden(), 1);

    newChat({ calendar: true, away: true, ask: true });
    plant(); realNow += 10 * MINUTE; visitGarden();
    realNow += 2 * HOUR;
    turn(null);
    assert.equal(visitGarden(), 0, 'not answered yet: the story has not moved');
    cal.chooseCalendarBreak('morning');
    assert.equal(visitGarden(), 1, 'answered: the next morning');
});

test('calendar on and linked: the story writing a later date moves the day; an earlier one does not', () => {
    newChat({ calendar: true });
    plant(); visitGarden();
    turn(t0 + DAY); assert.equal(visitGarden(), 1);
    turn(t0); assert.equal(visitGarden(), 0, 'the calendar keeps its time when a reply says earlier');
    assert.equal(cal.calendarNow(), t0 + DAY);
});

test('calendar on but not linked to the activities: the garden reads the headers, and Skip to does nothing for it', () => {
    newChat({ calendar: true, link: false });
    plant(); visitGarden();
    cal.setCalendarDate(cal.calendarNow() + DAY);
    assert.equal(visitGarden(), 0, 'the calendar moved a day, the garden did not hear of it');
    turn(t0 + DAY + HOUR); assert.equal(visitGarden(), 1, 'a header with the next date does count');
});

test('calendar held: time stands still, and so does the garden', () => {
    newChat({ calendar: true });
    plant(); visitGarden();
    cal.holdTime(true);
    turn(t0 + DAY);
    realNow += 30 * HOUR;
    assert.equal(visitGarden(), 0);
    cal.holdTime(false);
    cal.setCalendarDate(t0 + DAY);
    assert.equal(visitGarden(), 1);
});

test('saved and read back: the garden is kept in the chat and survives a reload', () => {
    newChat();
    plant(); visitGarden();
    const saved = JSON.parse(JSON.stringify(ctx.chatMetadata));
    ctx = { ...ctx, chatMetadata: saved };
    assert.equal(streak(), 1);
    turn(t0 + DAY); assert.equal(visitGarden(), 1); assert.equal(streak(), 2);
});

/* ---- found while testing: these are the edges -------------------------------------------------------------------- */

test('calendar off: a header without the weekday is not read, so a new date written that way does not count', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + DAY, { weekday: false });
    assert.equal(currentDay(), 'story:Sunday, February 07, 1182', 'the older header with the weekday is still the one read');
    assert.equal(visitGarden(), 0);
});

test('calendar off: a header in one of your own messages wins over the story\'s newer ones', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + HOUR, { ownHeader: t0 + HOUR });
    turn(t0 + DAY);
    turn(t0 + 2 * DAY);
    assert.equal(currentDay(), 'story:Sunday, February 07, 1182', 'still the day of your own header');
});

test('calendar off: going back a day and forward again gives no extra visit', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + DAY); visitGarden();
    turn(t0); assert.equal(visitGarden(), 0, 'back to the day before');
    turn(t0 + DAY + HOUR); assert.equal(visitGarden(), 0, 'forward again to the day it was cared for');
    assert.equal(streak(), 2);
    turn(t0 + 2 * DAY); assert.equal(visitGarden(), 1);
    assert.ok(isReady(plot()));
});

test('calendar off: the same date with the wrong weekday is the same day', () => {
    newChat();
    plant(); visitGarden();
    ctx.chat.push({ is_user: false, mes: '[ 🕰️ Time 09:00 AM | 🗓️ Monday, february 07, 1182 | 📍 Garden ]', send_date: realNow, extra: {} });
    assert.equal(currentDay(), 'story:Monday, february 07, 1182');
    assert.equal(visitGarden(), 0);
});

test('calendar off: a year typed wrong, then put right, does not lock the garden for a year', () => {
    newChat();
    plant(); visitGarden();
    turn(t0 + DAY + 365 * DAY); assert.equal(visitGarden(), 1, 'the slip: a year ahead');
    turn(t0 + DAY); assert.equal(visitGarden(), 1, 'put right: taken as the story going back for good');
    turn(t0 + DAY + HOUR); assert.equal(visitGarden(), 0, 'and from there one visit a day again');
});
