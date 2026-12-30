import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calendar-core.js';
import { parseSceneHeader, readSceneHeader } from '../src/scene-header.js';
import { CALENDAR_LISTS, listEvents, cardsForBirthday } from '../src/calendar-lists.js';
import { gapWords, dayWords, occasionFor, lastContact } from '../src/phone-calendar-core.js';

const { MINUTE, HOUR, DAY, WEEK, STAMP_KEY, storyMs } = C;
const REAL = Date.UTC(2026, 5, 1, 12);
const T0 = storyMs(1182, 5, 1, 21, 40);
const cfg = (more = {}) => C.normalizeCalendar({ enabled: true, tell: true, away: { on: true, flow: { n: 2, unit: 'weeks' } }, play: { mode: 'medium' }, ...more });
const msg = (user, real, t, mes = '') => ({ is_user: user, send_date: new Date(real).toISOString(), mes, extra: t === null ? {} : { [STAMP_KEY]: { t, d: 0, why: 'play' } } });
const chatOf = () => [msg(true, REAL - 2 * MINUTE, T0 - 2 * MINUTE), msg(false, REAL, T0)];
/** You write: the break is noted, your message gets its time. */
function write(chat, meta, c, now, mes = 'hello') {
    const mark = C.noteBreak(chat, meta, c, now); if (mark) meta.mark = mark;
    const m = msg(true, now, null, mes); chat.push(m);
    m.extra[STAMP_KEY] = C.stampMine(chat, meta, c, chat.length - 1, now);
    return m.extra[STAMP_KEY];
}
function answer(chat, meta, now, header, c = null) {
    const m = msg(false, now, null, header || 'no header'); chat.push(m);
    m.extra[STAMP_KEY] = C.stampReply(chat, meta, chat.length - 1, readSceneHeader(m.mes), c);
    return m.extra[STAMP_KEY];
}
const header = (t) => { const c = C.clockOf(t); return `[ 🕰️ Time ${c.timeText} | 🗓️ ${c.dateText} | 📍 Hall - Hearth | ☀️ Clear, 60 °F ]\n\nText.`; };

test('settings: everything is off at first, and nonsense is put right', () => {
    const d = C.normalizeCalendar(undefined);
    assert.equal(d.enabled || d.away.on || d.tell || Object.values(d.links).some(Boolean), false);
    assert.equal(d.play.mode, 'off'); assert.equal(d.away.ask, false);
    const n = C.normalizeCalendar({ away: { flow: { n: 'x', unit: 'eons' }, after: -4, maxDays: 1e9 }, play: { mode: '?' }, events: [null, { name: '' }, { name: 'A', month: 2, day: 31 }], presets: [{ name: '' }, 5], months: { a: ['x'], b: 3 } });
    assert.deepEqual([n.away.flow, n.away.after, n.away.maxDays, n.play.mode, n.events.length, n.events[0].day, n.presets.length], [{ n: 1, unit: 'weeks' }, 5, 3660, 'off', 1, 29, 0]);
    assert.deepEqual(Object.keys(n.months), ['a']);
    assert.deepEqual(C.normalizeCalendar(JSON.parse(JSON.stringify(n))), n);
});

test('the clock reads back as the scene header readers have it, in any year', () => {
    for (const t of [T0, storyMs(2012, 2, 29, 0, 5), storyMs(845, 12, 31, 23, 59), storyMs(1180, 4, 20, 12, 0)]) {
        const c = C.clockOf(t); const back = parseSceneHeader(header(t));
        assert.equal(back.ms, c.ms); assert.equal(back.dateText, c.dateText); assert.equal(back.timeText, c.timeText);
        const h = C.headerParts(readSceneHeader(header(t)));
        assert.equal(h.day + h.minutes * MINUTE, t);
    }
});

test('send dates of every SillyTavern age are read', () => {
    const want = new Date(2023, 5, 19, 14, 20).getTime();
    for (const s of ['June 19, 2023 2:20pm', '2023-06-19 @14h 20m 00s 123ms', '2023-6-19@14h20m00s', want, String(want)]) assert.equal(C.realMs(s), want, String(s));
    assert.equal(C.realMs('2026-06-01T12:00:00.000Z'), REAL); assert.equal(C.realMs(''), null); assert.equal(C.realMs('soon'), null);
});

test('1 real week: the examples of the plan', () => {
    for (const [id, night, weekend, two] of [['short', '8 hours', '2 days', '2 weeks'], ['medium', '16 hours', '4 days', '4 weeks'], ['long', '1 day and 8 hours', '8 days', '8 weeks']]) {
        const c = cfg(); C.usePreset(c, id);
        assert.deepEqual([8 * HOUR, 2 * DAY, 14 * DAY].map(r => C.spanText(C.jumpFor(c, r))), [night, weekend, two]);
    }
});

test('presets: a saved one keeps both choices, the same name replaces, and it can go', () => {
    const c = cfg(); c.away.flow = { n: 3, unit: 'days' }; c.play = { mode: 'custom', rate: 7, each: 15 };
    const id = C.savePreset(c, ' My flow '); assert.equal(C.presetNow(c), id);
    C.usePreset(c, 'long'); assert.equal(C.presetNow(c), 'long'); assert.equal(c.play.mode, 'custom');
    c.play.mode = 'off'; C.usePreset(c, id); assert.deepEqual([c.away.flow, c.play], [{ n: 3, unit: 'days' }, { mode: 'custom', rate: 7, each: 15 }]);
    c.away.flow.n = 5; assert.equal(C.savePreset(c, 'my FLOW'), id); assert.equal(c.presets.length, 1); assert.equal(C.savePreset(c, ' '), '');
    assert.deepEqual(C.normalizeCalendar(JSON.parse(JSON.stringify(c))).presets, c.presets);
    C.removePreset(c, id); assert.equal(c.presets.length, 0);
});

test('writing on: real minutes times the playing choice, the wait for the reply counts too', () => {
    const chat = chatOf(); const s = write(chat, {}, cfg(), REAL + 5 * MINUTE);
    assert.equal(s.d, 14 * MINUTE); assert.equal(s.t, T0 + 14 * MINUTE);
    const off = chatOf(); assert.equal(write(off, {}, cfg({ play: { mode: 'off' } }), REAL + 5 * MINUTE).t, T0);
});

test('a set time per message: the same for every message, however long you took, and a swipe adds nothing', () => {
    const c = cfg({ away: { on: false }, play: { mode: 'message', each: 20 } });
    const chat = chatOf(); const meta = {}; let now = REAL;
    for (const wait of [1, 25, 35, 600]) {
        const before = C.clockAt(chat, meta); now += wait * MINUTE;
        assert.equal(write(chat, meta, c, now).t - before, 20 * MINUTE, `after ${wait} minutes`);
        now += MINUTE; assert.equal(answer(chat, meta, now, '', c).t - before, 40 * MINUTE, 'the reply takes its own 20 minutes, after your message');
        chat.pop(); assert.equal(answer(chat, meta, now + MINUTE, '', c).t - before, 40 * MINUTE, 'a swipe adds nothing more');
    }
    assert.equal(write(chatOf(), { hold: true }, c, REAL + MINUTE).t, T0, 'held time stands still');
    // A break that moved the clock is the time that passed; one you took back is not.
    const away = cfg({ play: { mode: 'message', each: 20 } });
    assert.equal(write(chatOf(), {}, away, REAL + 7 * DAY).t, T0 + 14 * DAY);
    const back = chatOf(); const m = { mark: C.chooseBreak(C.noteBreak(back, {}, away, REAL + 7 * DAY), away, 'none') };
    assert.equal(write(back, m, away, REAL + 7 * DAY + MINUTE).t, T0 + 20 * MINUTE);
    assert.deepEqual([C.normalizeCalendar({ play: { mode: 'message' } }).play.each, C.normalizeCalendar({ play: { mode: 'message', each: 0 } }).play.each], [15, 1]);
});

test('a set time per message: a header a few minutes later is not followed, a real skip is', () => {
    const c = cfg({ away: { on: false }, play: { mode: 'message', each: 10 } });
    const after = (min, conf = c) => { const chat = chatOf(); const mine = write(chat, {}, conf, REAL + MINUTE).t; const m = msg(false, REAL, null, header(mine + min * MINUTE)); chat.push(m); return (C.stampReply(chat, {}, 3, readSceneHeader(m.mes), conf).t - mine) / MINUTE; };
    // The reply is 10 minutes after your message; its header may be up to 15 minutes later than that before it counts as a skip.
    assert.deepEqual([-7, 0, 1, 3, 10, 15, 25, 26, 60, 480].map(m => after(m)), [10, 10, 10, 10, 10, 10, 10, 26, 60, 480]);
    const hour = cfg({ away: { on: false }, play: { mode: 'message', each: 60 } });
    assert.deepEqual([3, 60, 61, 120, 121].map(m => after(m, hour)), [60, 60, 60, 60, 121]);
    assert.equal(after(3, cfg({ away: { on: false }, play: { mode: 'off' } })), 3, 'the model decides: every minute counts, as before');
});

test('a set time per message: a short break at a slow flow never adds less than the set time', () => {
    const c = cfg({ away: { on: true, flow: { n: 1, unit: 'days' } }, play: { mode: 'message', each: 10 } });
    assert.equal(write(chatOf(), {}, c, REAL + 35 * MINUTE).t, T0 + 10 * MINUTE, 'five minutes of break are ten');
    assert.equal(write(chatOf(), {}, c, REAL + 7 * DAY).t, T0 + DAY, 'a long one is what it was');
    const own = { mark: C.chooseBreak(C.noteBreak(chatOf(), {}, c, REAL + 35 * MINUTE), c, T0 + 4 * MINUTE) };
    assert.equal(write(chatOf(), own, c, REAL + 36 * MINUTE).t, T0 + 4 * MINUTE, 'a time you picked yourself stands');
});

test('with a speed, one message adds an hour at most: half an hour at 15 to 1 is no day', () => {
    const c = cfg({ away: { on: false }, play: { mode: 'custom', rate: 15 } });
    assert.equal(write(chatOf(), {}, c, REAL + MINUTE).t, T0 + 45 * MINUTE, 'a minute, and two of waiting for the reply');
    assert.equal(write(chatOf(), {}, c, REAL + 29 * MINUTE).t, T0 + HOUR);
});

test('an evening of playing is what the table says', () => {
    const chat = chatOf(); const meta = {}; const c = cfg(); let now = REAL;
    while (now < REAL + 3 * HOUR) { now += 9 * MINUTE; write(chat, meta, c, now); now += MINUTE; answer(chat, meta, now); }
    const passed = C.clockAt(chat, meta) - T0;
    assert.ok(Math.abs(passed - 6 * HOUR) < 15 * MINUTE, C.spanText(passed));
});

test('a break passes by itself, once, and with away off adds nothing at all', () => {
    const chat = chatOf(); const meta = {}; const c = cfg(); const back = REAL + 14 * DAY;
    meta.mark = C.noteBreak(chat, meta, c, back);
    assert.equal(C.clockAt(chat, meta), T0 + 28 * DAY);
    assert.equal(C.noteBreak(chat, meta, c, back + 10 * MINUTE), null);
    const s = write(chat, meta, c, back + 10 * MINUTE);
    assert.equal(s.t, T0 + 28 * DAY + 20 * MINUTE); assert.equal(s.away.from, T0);
    const plain = chatOf(); assert.equal(write(plain, {}, cfg({ away: { on: false } }), back).t, T0);
});

test('looking in and leaving again is one break, and an answer given before stays', () => {
    const c = cfg(); const meta = {}; const chat = chatOf();
    meta.mark = C.noteBreak(chat, meta, c, REAL + 7 * DAY);
    meta.mark = C.noteBreak(chat, meta, c, REAL + 14 * DAY);
    assert.equal(meta.mark.t, T0 + 28 * DAY); assert.equal(meta.mark.away.from, T0);
    const own = {}; own.mark = C.chooseBreak(C.noteBreak(chat, own, c, REAL + 7 * DAY), c, 'none');
    assert.equal(own.mark.t, T0);
    own.mark = C.noteBreak(chat, own, c, REAL + 9 * DAY);
    assert.equal(own.mark.t, T0 + 4 * DAY);
});

test('asking first: nothing passes until it is answered; the longest jump holds', () => {
    const c = cfg({ away: { on: true, ask: true, flow: { n: 2, unit: 'weeks' } } }); const chat = chatOf();
    let mark = C.noteBreak(chat, {}, c, REAL + 14 * DAY);
    assert.equal(mark.t, T0); mark = C.chooseBreak(mark, c, 'pass'); assert.equal(mark.t, T0 + 28 * DAY);
    assert.equal(C.chooseBreak(mark, c, 'morning').t, storyMs(1182, 5, 2, 8));
    assert.equal(C.chooseBreak(mark, c, T0 + 3 * DAY).t, T0 + 3 * DAY);
    assert.equal(C.noteBreak(chatOf(), {}, cfg(), REAL + 400 * DAY).t, T0 + 92 * DAY);
});

test('asking first: an answer given before stays when you look in and leave again', () => {
    const c = cfg({ away: { on: true, ask: true, flow: { n: 2, unit: 'weeks' } } }); const chat = chatOf(); const meta = {};
    meta.mark = C.chooseBreak(C.noteBreak(chat, meta, c, REAL + 7 * DAY), c, 'pass');
    const answered = meta.mark.t; assert.ok(answered > T0);
    meta.mark = C.noteBreak(chat, meta, c, REAL + 7 * DAY + 40 * MINUTE);
    assert.equal(meta.mark.t, answered); assert.equal(meta.mark.away.from, answered); assert.equal(meta.mark.away.choice, 'ask');
    assert.equal(C.chooseBreak(meta.mark, c, 'none').t, answered);
});

test('held time: no break, no minutes, no header', () => {
    const chat = chatOf(); const meta = { hold: true };
    assert.equal(C.noteBreak(chat, meta, cfg(), REAL + DAY), null);
    assert.equal(write(chat, meta, cfg(), REAL + DAY).t, T0);
    assert.equal(answer(chat, meta, REAL + DAY, header(T0 + DAY)).t, T0);
});

test('a reply: later is followed, earlier is not, a year ahead waits for you', () => {
    const at = (t, opts) => { const r = C.followHeader(T0, readSceneHeader(header(t)), opts); return [r.how, r.t]; };
    assert.deepEqual(at(T0 + 10 * HOUR), ['later', T0 + 10 * HOUR]);
    assert.deepEqual(at(T0 - DAY), ['earlier', T0]);
    assert.deepEqual(at(T0 + 3 * 366 * DAY), ['far', T0]);
    assert.deepEqual(at(T0), ['same', T0]);
    // Only a time of day: the next morning, or a few minutes back.
    assert.equal(C.followHeader(T0, { hour: 7, minute: 0, dateText: '' }).t, storyMs(1182, 5, 2, 7));
    assert.equal(C.followHeader(T0, { hour: 21, minute: 30, dateText: '' }).t, T0);
});

test('the first reply after a break may stay in the old moment, and nothing is added later', () => {
    const chat = chatOf(); const meta = {}; const c = cfg(); const back = REAL + 14 * DAY;
    write(chat, meta, c, back, 'I take her hand.');
    const s = answer(chat, meta, back + MINUTE, header(T0 + 3 * MINUTE));
    assert.deepEqual([s.why, s.t], ['stayed', T0 + 3 * MINUTE]);
    const next = write(chat, meta, c, back + 4 * MINUTE);
    assert.ok(next.t < T0 + HOUR); assert.equal(next.away, undefined);
    // An older date in any later reply is ignored.
    assert.equal(answer(chat, meta, back + 5 * MINUTE, header(T0)).why, 'earlier');
});

test('a header written before you put its day right means the day you said; one written later, or on another day, means its own', () => {
    const [wrong, right] = ['Monday, December 28, 1192', 'Sunday, December 27, 1192'];
    const days = [{ was: storyMs(1192, 12, 28), now: right, at: 5000 }];
    // Written while the calendar stood on the wrong day: it carries the calendar's time of that day.
    const at = (send_date, t = storyMs(1192, 12, 28, 9)) => ({ send_date, extra: { [STAMP_KEY]: { t, d: 0, why: 'later' } } });
    assert.equal(C.rightDate(wrong, at(4000), days), right);
    assert.equal(C.rightDate(wrong, at(6000), days), wrong);
    assert.equal(C.rightDate(right, at(4000), days), right);
    assert.equal(C.rightDate(wrong, at(4000), undefined), wrong);
    assert.equal(C.rightDate(wrong, at(4000), [{ ...days[0], now: 'first', at: 4500 }, { ...days[0], now: 'second' }]), 'first', 'the first change after it was written');
    assert.equal(C.rightDate(wrong, { send_date: 4000 }, days), wrong, 'written before the calendar was on: it really was that day');
    assert.equal(C.rightDate(wrong, at(4000, storyMs(1192, 12, 20, 9)), days), wrong, 'the calendar dated it another day');
});

test('a swipe adds nothing twice, a deleted message takes its time with it, a branch goes on from where it was', () => {
    const chat = chatOf(); const meta = {}; const c = cfg();
    write(chat, meta, c, REAL + 5 * MINUTE); const first = answer(chat, meta, REAL + 6 * MINUTE).t;
    for (let i = 0; i < 3; i++) { chat.pop(); assert.equal(answer(chat, meta, REAL + (7 + i) * MINUTE).t, first); }
    const branch = structuredClone(chat.slice(0, 2));
    chat.pop(); chat.pop(); assert.equal(C.clockAt(chat, meta), T0);
    assert.equal(C.clockAt(branch, meta), T0);
    // A mark that belongs to a later message does not count in a branch from before it.
    assert.equal(C.clockAt(branch, { mark: { i: 5, t: T0 + WEEK, why: 'set' } }), T0);
});

const EV = C.normalizeEvents([
    { id: 'm', name: 'Market', repeat: 'week', weekday: 6 }, { id: 'f', name: 'Fair', kind: 'festival', month: 5, day: 9, days: 3, what: 'Three days of music.' },
    { id: 'n', name: 'New Year', kind: 'holiday', month: 12, day: 31, days: 3 }, { id: 'l', name: 'Leap', month: 2, day: 29 }, { id: 'o', name: 'Exam', repeat: 'once', year: 1182, month: 5, day: 3 },
]);
const PEOPLE = [{ id: 'a', name: 'Flayn', birthday: C.normalizeBirthday({ month: 5, day: 12, year: 1160 }) }, { id: 'b', name: 'Seteth', birthday: C.normalizeBirthday({ month: 5, day: 2, knows: 'some', who: ['a'] }) }, { id: 'c', name: 'Rhea', birthday: C.normalizeBirthday({ month: 5, day: 2, knows: 'none' }) }];

test('events on a day: spans, year ends, leap days, weekly and once', () => {
    const names = (y, m, d) => C.onDay(EV, PEOPLE, storyMs(y, m, d)).map(x => x.name);
    assert.deepEqual(names(1182, 5, 10), ['Fair']); assert.deepEqual(names(1182, 5, 12), ["Flayn's birthday"]);
    assert.deepEqual(names(1183, 1, 2), ['New Year']); assert.deepEqual(names(1183, 1, 3), []);
    assert.ok(names(1183, 2, 28).includes('Leap')); assert.ok(names(1184, 2, 29).includes('Leap')); assert.ok(!names(1184, 2, 28).includes('Leap'));
    assert.ok(names(1182, 5, 3).includes('Exam')); assert.ok(!names(1183, 5, 3).includes('Exam'));
    assert.equal(C.onDay(EV, PEOPLE, storyMs(1182, 5, 12))[0].age, 22);
    assert.equal(C.between(EV, [], storyMs(1182, 5, 1), storyMs(1182, 5, 31)).filter(x => x.name === 'Market').length, 5);
});

test('what the model hears: at most three things, birthdays only of those near, secrets never', () => {
    const t = storyMs(1182, 5, 29, 8); const near = (id) => id === 'a';
    const n = C.nearby(EV, PEOPLE, t, { from: T0, near, present: near });
    assert.deepEqual(n.missed.map(x => x.name), ['Exam', 'Fair', "Flayn's birthday"]);
    assert.equal(C.nearby(EV, PEOPLE, storyMs(1182, 5, 2, 9), { near: () => true, present: () => false }).today.length, 0);
    assert.equal(C.nearby(EV, PEOPLE, storyMs(1182, 5, 2, 9), { near: () => true, present: near }).today[0].name, "Seteth's birthday");
});

test('the block: one line while writing on, by length after a break, in the header only when there is one', () => {
    const c = cfg(); const from = T0; const away = { from, real: DAY, choice: 'auto' };
    const line = C.calendarBlock(c, { t: T0, since: 10 * MINUTE });
    assert.equal(line, '[Story time: Wednesday, May 1, 1182, 9:40 PM, 10 minutes since the last message. Move further only if the scene does (travel, sleep).]'.replace('Wednesday', C.WEEKDAYS[C.partsOf(T0).weekday]));
    assert.match(C.calendarBlock(c, { t: T0, header: true }), /Write this date and time in the scene header/);
    const at = (ms) => C.calendarBlock(c, { t: from + ms, away, header: true, place: 'Garreg Mach - Dining Hall' });
    assert.doesNotMatch(at(2 * HOUR), /TIME HAS PASSED/); assert.match(at(8 * HOUR), /Begin with one sentence/); assert.match(at(3 * DAY), /two or three sentences/);
    assert.match(at(28 * DAY), /natural end/); assert.match(at(28 * DAY), /4 weeks later/); assert.match(at(28 * DAY), /Garreg Mach - Dining Hall/); assert.match(at(28 * DAY), /keep the old date and time in the header/);
    assert.doesNotMatch(C.calendarBlock(c, { t: from + 28 * DAY, away }), /header/);
    for (const k of Object.keys(C.DEFAULT_TEXTS)) assert.doesNotMatch(C.calendarBlock({ ...c, texts: { line: C.DEFAULT_TEXTS[k] } }, { t: T0 }), /\{\{(now|then|span|since|place|stay|header|mine|step)/);
    assert.match(C.calendarBlock(c, { t: T0, away: { from: T0 - DAY, bond: 'apart', note: 'I was in Faerghus' } }), /apart from the others[\s\S]*I was in Faerghus/);
    assert.match(C.calendarBlock(c, { t: T0, hold: true }), /stands still/);
});

test('the grid of a month has whole weeks and every day', () => {
    for (let m = 1; m <= 12; m++) for (const w of [0, 1]) {
        const g = C.monthGrid(1182, m, w); assert.equal(g.length % 7, 0); assert.equal(C.partsOf(g[0].t).weekday, w);
        assert.equal(g.filter(x => x.inside).length, C.daysIn(1182, m));
    }
});

test('ready lists: every date is real, ids are their own, and Japan\'s moving days fall right', () => {
    for (const l of CALENDAR_LISTS) {
        const { events, birthdays } = listEvents(l);
        assert.ok(events.every(Boolean)); assert.equal(new Set(events.map(e => e.from)).size, events.length);
        for (const b of birthdays) assert.ok(C.normalizeBirthday(b), `${l.id} ${b.name}`);
        assert.equal(new Set(birthdays.map(b => b.name)).size, birthdays.length);
    }
    const jp = listEvents(CALENDAR_LISTS.find(l => l.id === 'bleach')).events;
    const on = (y, name) => { const x = C.between(jp, [], storyMs(y, 1, 5), storyMs(y, 12, 31)).find(e => e.name === name); return C.shortDate(x.at); };
    assert.deepEqual(['Coming of Age Day', 'Vernal Equinox Day', 'Marine Day', 'Respect for the Aged Day', 'Autumnal Equinox Day', 'Sports Day'].map(n => on(2025, n)), ['January 13', 'March 20', 'July 21', 'September 15', 'September 23', 'October 13']);
});

test('a list finds the right card, and no namesake\'s', () => {
    const list = CALENDAR_LISTS.find(l => l.id === 'bleach').birthdays; const b = (n) => list.find(x => x.name === n);
    const cards = [{ id: 1, name: 'Ichigo' }, { id: 2, name: 'Kyoraku' }, { id: 3, name: 'Charlotte' }, { id: 4, name: 'Tatsuki', aliases: [{ pattern: 'Arisawa' }] }, { id: 5, name: 'Yamamoto' }];
    assert.deepEqual(cardsForBirthday(b('Ichigo Kurosaki'), cards, list).map(c => c.id), [1]);
    assert.deepEqual(cardsForBirthday(b('Shunsui Kyoraku'), cards, list).map(c => c.id), [2]);
    assert.deepEqual(cardsForBirthday(b('Orihime Inoue'), cards, list), []);
});

test('phone: a first text says so, a gap is exact, an unknown one names no number', () => {
    const w = (o) => gapWords({ player: 'Jess', first: false, gapMs: null, metMs: null, span: C.spanText, ...o });
    assert.match(w({ first: true }), /very first text/); assert.doesNotMatch(w({ first: true }), /\d/);
    assert.doesNotMatch(w({}), /\d/); assert.match(w({ gapMs: 3 * HOUR }), /Exactly 3 hours/);
    assert.match(w({ first: true, metMs: 2 * DAY }), /last saw Jess in the story 2 days ago/);
});

test('phone: the text you just wrote is not the gap, the one before it is', () => {
    const at = (who, ago) => ({ who, sc: T0 - ago });
    assert.deepEqual(lastContact([at('user', 0)], T0), { last: null, justNow: true });
    const old = at('char', 3 * DAY);
    assert.deepEqual(lastContact([old, at('user', MINUTE), at('user', 0)], T0), { last: old, justNow: true });
    const waiting = at('user', 3 * DAY); assert.deepEqual(lastContact([waiting], T0), { last: waiting, justNow: false });
    assert.match(gapWords({ player: 'Jess', first: false, justNow: true, gapMs: 3 * DAY, metMs: null, span: C.spanText }), /just written to you\. Exactly 3 days passed/);
});

test('phone: whose day it is, and what is worth writing first for', () => {
    const bday = (personId, knows = 'all', who = []) => ({ name: 'X\'s birthday', kind: 'birthday', inDays: 0, personId, knows, who, what: '' });
    const fair = { name: 'Fair', kind: 'festival', inDays: 1, personId: '', knows: 'all', who: [], what: 'Music.' };
    assert.match(dayWords({ today: [bday('a')], soon: [fair] }, ['a'], 'Jess'), /your own birthday\. Coming up: Fair tomorrow/);
    assert.equal(dayWords({ today: [bday('b', 'none')], soon: [] }, ['a'], 'Jess'), '');
    assert.match(occasionFor({ today: [bday('player')], soon: [] }, ['a'], 'Jess').reason, /Jess's birthday/);
    assert.match(occasionFor({ today: [], soon: [fair] }, ['a'], 'Jess').reason, /Tomorrow is Fair \(Music\)/);
    assert.equal(occasionFor({ today: [bday('b', 'some', ['c'])], soon: [] }, ['a'], 'Jess'), null);
    assert.equal(occasionFor(null, [], ''), null);
});
