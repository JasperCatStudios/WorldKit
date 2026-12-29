import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calendar-core.js';
import { parseSceneHeader, readSceneHeader } from '../src/scene-header.js';
import { storyDay, addDays, daysBetween, advanceClock } from '../src/cognition-loops-core.js';
import { dayIndex } from '../src/activity-streak-core.js';
import { dayOrder } from '../src/activity-garden-core.js';

/*
 * A story year as the story has it: Attack on Titan's 850, a year below 100, one past 9999 and one before year 1. The calendar keeps
 * story time in UTC ms, so the dates work; what is checked here is every way in (the date boxes, a scene header) and the readers
 * that hold the in-world day (Cognition's story days, streaks, the garden, the phone's gap words).
 */
const { MINUTE, HOUR, DAY, STAMP_KEY, storyMs } = C;

test('the date boxes take any story year and give it back as written', () => {
    assert.equal(C.dateValue(850, 3, 30), '0850-03-30');
    assert.equal(C.dateValue('850', '3', '30'), '0850-03-30');
    assert.equal(C.dateValue(50, 1, 1), '0050-01-01');
    assert.equal(C.dateValue(12000, 12, 31), '12000-12-31');
    assert.equal(C.dateValue(-49, 6, 1), '-0049-06-01');
    assert.equal(C.dateValue(850, 2, 29), '', 'no February 29 in 850');
    assert.equal(C.dateValue(852, 2, 29), '0852-02-29');
    for (const bad of [['', 3, 30], [850, 13, 1], [850, 3, 0], [850.5, 3, 1], ['abc', 3, 1], [C.MAX_YEAR + 1, 1, 1]]) assert.equal(C.dateValue(...bad), '', JSON.stringify(bad));
    assert.deepEqual(C.dateParts('0850-03-30'), { year: 850, month: 3, day: 30 });
    assert.deepEqual(C.dateParts('850-3-30'), { year: 850, month: 3, day: 30 });
    assert.deepEqual(C.dateParts('-0049-06-01'), { year: -49, month: 6, day: 1 });
    assert.equal(C.dateParts('0850-02-30'), null);
});

test('setting the date by hand to 850, 50, 12000 or before year 1 lands on that very day and time', () => {
    for (const [y, m, d] of [[850, 3, 30], [50, 7, 4], [1, 1, 1], [12000, 12, 31], [-49, 6, 1], [99, 12, 31]]) {
        const t = C.fromInputs(C.dateValue(y, m, d), '21:40');
        const p = C.partsOf(t);
        assert.deepEqual([p.year, p.month, p.day, p.hour, p.minute], [y, m, d, 21, 40], `${y}-${m}-${d}`);
        assert.equal(t, storyMs(y, m, d, 21, 40));
        assert.deepEqual(C.toInputs(t), { date: C.dateValue(y, m, d), time: '21:40' });
    }
    assert.equal(C.fromInputs('0850-02-29', '08:00'), null);
    assert.equal(C.fromInputs('0850-03-30', '25:00'), null);
    assert.match(C.fullText(storyMs(850, 3, 30, 9, 5)), /^Wednesday, March 30, 850, 9:05 AM$/);
    assert.equal(C.dateText(storyMs(50, 1, 1)), 'Saturday, January 1, 50', 'not 1950');
});

test('dates saved before this change read exactly as they did', () => {
    // What an <input type="date"> held, and what the window's form hands over now, mean the same day.
    assert.equal(C.fromInputs('1182-09-01', '08:00'), storyMs(1182, 9, 1, 8, 0));
    assert.equal(C.fromInputs('2026-12-29', '23:30'), Date.UTC(2026, 11, 29, 23, 30));
    assert.deepEqual(C.toInputs(storyMs(1182, 9, 1, 8, 0)), { date: '1182-09-01', time: '08:00' });
    assert.equal(C.fromInputs('0850-03-30'), C.fromInputs('850-03-30'), 'with or without the leading zero');
});

test('a day after the last day of 99 is in 100, and the month of March 850 has its weekdays', () => {
    assert.deepEqual(C.partsOf(storyMs(99, 12, 31) + DAY), { year: 100, month: 1, day: 1, hour: 0, minute: 0, weekday: C.partsOf(storyMs(100, 1, 1)).weekday });
    const grid = C.monthGrid(850, 3);
    const inside = grid.filter(g => g.inside);
    assert.equal(inside.length, 31);
    assert.equal(C.partsOf(inside[0].t).weekday, C.partsOf(storyMs(850, 3, 1)).weekday);
    assert.equal(grid.length % 7, 0);
    assert.equal(C.daysIn(850, 2), 28); assert.equal(C.daysIn(852, 2), 29); assert.equal(C.daysIn(900, 2), 28);
});

const T0 = storyMs(850, 3, 30, 9, 0);
const headerAt = (t) => { const c = C.clockOf(t); return `[ 🕰️ Time ${c.timeText} | 🗓️ ${c.dateText} | 📍 Trost District - Wall Rose | ☀️ Clear, 60 °F ]\n\nText.`; };
const msg = (user, t, mes = '') => ({ is_user: user, send_date: new Date().toISOString(), mes, extra: t === null ? {} : { [STAMP_KEY]: { t, d: 0, why: 'play' } } });

test('a scene header in 850 is read, and the calendar follows it hours and days on', () => {
    const head = readSceneHeader(headerAt(T0));
    assert.equal(head.dateText, 'Wednesday, March 30, 850');
    assert.deepEqual(C.headerParts(head), { day: storyMs(850, 3, 30), minutes: 9 * 60 });
    assert.equal(parseSceneHeader(headerAt(T0)).dateText, 'Wednesday, March 30, 850');
    const later = C.followHeader(T0, readSceneHeader(headerAt(T0 + 3 * HOUR)));
    assert.deepEqual([later.how, later.t], ['later', T0 + 3 * HOUR]);
    const nextDay = C.followHeader(T0, readSceneHeader(headerAt(T0 + DAY + 2 * HOUR)));
    assert.deepEqual([nextDay.how, nextDay.t], ['later', T0 + DAY + 2 * HOUR]);
    assert.equal(C.followHeader(T0, readSceneHeader(headerAt(T0 - 2 * DAY))).how, 'earlier');
    // A whole chat: the reply's stamp is the header's time.
    const chat = [msg(true, T0 - MINUTE), msg(false, null, headerAt(T0 + 40 * MINUTE))];
    const s = C.stampReply(chat, {}, 1, readSceneHeader(chat[1].mes));
    assert.equal(s.t, T0 + 40 * MINUTE);
    assert.equal(C.partsOf(C.clockAt([...chat.slice(0, 1), { ...chat[1], extra: { [STAMP_KEY]: s } }], {})).year, 850);
});

test('the clock the older readers get (Phone, Games, Combat) says 850 and its weekday', () => {
    const c = C.clockOf(T0);
    assert.equal(c.dateText, 'Wednesday, March 30, 850');
    assert.equal(c.weekday, 'Wednesday');
    assert.equal(c.timeText, '09:00 AM');
    assert.equal(new Date(c.ms).getFullYear(), 850, 'local ms in the year itself');
});

test('events and birthdays fall on their days in 850', () => {
    const fair = C.normalizeEvent({ id: 'e1', kind: 'festival', name: 'Fair', repeat: 'once', year: 850, month: 4, day: 2, days: 1 });
    const yearly = C.normalizeEvent({ id: 'e2', kind: 'holiday', name: 'Founding', repeat: 'year', month: 3, day: 31, days: 1 });
    const people = [{ id: 'c1', name: 'Mikasa', birthday: C.normalizeBirthday({ month: 2, day: 10, year: 835 }) }];
    const list = C.between([fair, yearly], people, storyMs(849, 1, 1), storyMs(850, 12, 31));
    const on = (name) => list.filter(x => x.name === name).map(x => C.toInputs(x.at).date);
    assert.deepEqual(on('Fair'), ['0850-04-02']);
    assert.deepEqual(on('Founding'), ['0849-03-31', '0850-03-31']);
    const bday = list.filter(x => x.kind === 'birthday');
    assert.deepEqual(bday.map(x => [C.toInputs(x.at).date, x.age]), [['0849-02-10', 14], ['0850-02-10', 15]]);
});

test('Cognition counts story days in 850 from the header, not from when messages were sent', () => {
    assert.equal(storyDay('Wednesday, March 30, 850'), '0850-03-30');
    assert.equal(storyDay('March 30, 850'), '0850-03-30');
    assert.equal(storyDay('30 March 850'), '0850-03-30');
    assert.equal(storyDay('Saturday, January 1, 50'), '0050-01-01', 'a short year after a weekday, as a header has it');
    assert.equal(storyDay('May 5, 12 of them came back'), '', 'a count is not a year');
    assert.equal(storyDay('Monday, March 3, 10:30 AM'), '', 'nor is a time');
    assert.equal(storyDay('September 20, 2012'), '2012-09-20');
    assert.equal(storyDay('March 3, 2012: the gate fell'), '2012-03-03');
    assert.equal(addDays('0850-03-30', 2), '0850-04-01');
    assert.equal(daysBetween('0099-12-31', '0100-01-01'), 1, 'years below 100 are not 19xx');
    assert.equal(daysBetween('0850-03-30', '0851-03-30'), 365);
    const clock = advanceClock({ day: '', kind: '' }, { scene: 'Wednesday, March 30, 850', sent: 'December 29, 2026' });
    assert.deepEqual(clock, { day: '0850-03-30', kind: 'scene' });
    assert.deepEqual(advanceClock(clock, { scene: 'Thursday, March 31, 850' }), { day: '0850-03-31', kind: 'scene' });
});

test('streaks and the garden put days of 850 (and of 50) in order', () => {
    assert.equal(dayIndex('story:Thursday, March 31, 850') - dayIndex('story:Wednesday, March 30, 850'), 1);
    assert.equal(dayIndex('story:Wednesday, March 30, 850'), Math.floor(storyMs(850, 3, 30) / DAY));
    assert.equal(dayIndex('story:Saturday, January 1, 50'), Math.floor(storyMs(50, 1, 1) / DAY), 'not 1950');
    assert.equal(dayIndex('story:Wednesday, December 31, 1999'), Math.floor(Date.UTC(1999, 11, 31) / DAY), 'a usual year as before');
    assert.equal(dayIndex('story:Friday, February 30, 850'), null, 'no such day');
    assert.equal(dayOrder('story:Thursday, March 31, 850').n - dayOrder('story:Wednesday, March 30, 850').n, 1);
});

/** Just enough of a page for the date boxes: no browser here. */
function fakeDocument() {
    const make = (tag) => {
        const n = {
            tagName: tag.toUpperCase(), children: [], attrs: {}, style: {}, value: '', className: '', textContent: '', on: {}, focused: false,
            classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); } },
            setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; },
            append(...x) { this.children.push(...x); }, addEventListener(e, f) { this.on[e] = f; }, focus() { this.focused = true; },
        };
        return n;
    };
    return { createElement: make };
}

test('the date field: month, day and year boxes that read and set the date as written', async () => {
    const had = globalThis.document;
    globalThis.document = fakeDocument();
    try {
        const { dateField } = await import('../src/calendar-view.js');
        const f = dateField('0850-03-30');
        const [month, day, year] = f.children;
        assert.equal(month.tagName, 'SELECT'); assert.equal(month.children.length, 12);
        assert.deepEqual([month.value, day.value, year.value], ['3', '30', '850'], 'the year shows as 850, not 0850');
        assert.equal(f.value, '0850-03-30');
        assert.equal(f.getAttribute('aria-label'), 'Date in the story');
        year.value = '849'; assert.equal(f.value, '0849-03-30');
        year.value = ' 12000 '; assert.equal(f.value, '12000-03-30');
        year.value = ''; assert.equal(f.value, '', 'no year, no date');
        year.value = '850'; day.value = '31'; month.value = '2'; assert.equal(f.value, '', 'February has no 31st');
        f.value = '1182-09-01'; assert.deepEqual([month.value, day.value, year.value], ['9', '1', '1182']);
        assert.equal(C.fromInputs(f.value, '08:00'), storyMs(1182, 9, 1, 8));
        f.focus(); assert.equal(month.focused, true, 'focus goes to the month');
        f.classList.add('is-bad'); year.on.input(); assert.equal(f.classList.contains('is-bad'), false, 'typing clears the warning');
    } finally {
        if (had === undefined) delete globalThis.document; else globalThis.document = had;
    }
});
