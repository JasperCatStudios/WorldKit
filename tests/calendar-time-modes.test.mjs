import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calendar-core.js';
import { readSceneHeader } from '../src/scene-header.js';

/**
 * Every way the calendar lets time pass while you play, message after message: what each message's clock is, and what the story model is
 * told for its reply. A reply always takes place at the time it is told, and with a set time per message that is later than your message
 * (the replies used to be told your message's own time, so the story never moved on in them).
 */

const { MINUTE, HOUR, DAY, STAMP_KEY, storyMs } = C;
const REAL = Date.UTC(2026, 11, 30, 12);
const cfg = (play, more = {}) => C.normalizeCalendar({ enabled: true, tell: true, away: { on: false }, play, ...more });
const msg = (user, real, mes = '') => ({ is_user: user, send_date: new Date(real).toISOString(), mes, extra: {} });
const header = (t) => { const c = C.clockOf(t); return `[ 🕰️ Time ${c.timeText} | 🗓️ ${c.dateText} | 📍 Hall - Hearth | ☀️ Clear, 60 °F ]\n\nText.`; };
const time = (t) => C.clockOf(t).timeText;

/** A chat whose last reply stands at `start`. */
function chatAt(start) {
    const reply = msg(false, REAL, header(start)); reply.extra[STAMP_KEY] = { t: start, d: 0, why: 'start' };
    const mine = msg(true, REAL - MINUTE, 'Hello.'); mine.extra[STAMP_KEY] = { t: start, d: 0, why: 'play' };
    return [mine, reply];
}
/** You write at real time `now`; then what the reply would be told, as calendar-inject.js works it out. */
function send(chat, meta, c, now, mes = 'I go on.') {
    const mark = C.noteBreak(chat, meta, c, now); if (mark) meta.mark = mark;
    const m = msg(true, now, mes); chat.push(m);
    m.extra[STAMP_KEY] = C.stampMine(chat, meta, c, chat.length - 1, now);
    const i = chat.length - 1;
    const t = C.clockFor(chat, meta, c, i); const at = C.clockAt(chat, meta, i);
    const s = m.extra[STAMP_KEY];
    const gone = s.away && s.away.choice !== 'ask' && t > s.away.from ? s.away : null;
    return { mine: s.t, t, told: C.calendarBlock(c, { t, mine: t > at ? at : null, away: gone, header: true, since: gone ? 0 : s.d || t - at, hold: meta.hold === true }) };
}
/** The story model answers with a header at `said` (or none). */
function reply(chat, meta, c, now, said = null) {
    const m = msg(false, now, said === null ? 'No header.' : header(said)); chat.push(m);
    m.extra[STAMP_KEY] = C.stampReply(chat, meta, chat.length - 1, readSceneHeader(m.mes), c);
    return m.extra[STAMP_KEY].t;
}

for (const [world, start] of [['modern', storyMs(2012, 9, 30, 10, 6)], ['Attack on Titan, year 850', storyMs(850, 3, 30, 10, 6)], ['Fodlan, year 1180', storyMs(1180, 4, 1, 23, 56)], ['year 3', storyMs(3, 6, 1, 9)]]) {
    test(`set time per message (${world}): every message, yours and the reply, is ten minutes after the one before`, () => {
        const c = cfg({ mode: 'message', each: 10 }); const chat = chatAt(start); const meta = {};
        let now = REAL; let clock = start;
        for (let turn = 0; turn < 4; turn++) {
            now += (turn % 2 ? 30 : 2) * MINUTE;
            const r = send(chat, meta, c, now);
            assert.equal(r.mine, clock + 10 * MINUTE, `your message ${turn + 1}`);
            assert.equal(r.t, clock + 20 * MINUTE, `the reply ${turn + 1} is told ten minutes after your message`);
            assert.match(r.told, new RegExp(`this reply takes place at ${C.fullText(r.t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
            assert.match(r.told, new RegExp(`message took place at ${time(r.mine).replace(/^0/, '')}|message took place at ${C.fullText(r.mine)}`));
            assert.match(r.told, /comes 10 minutes after it/);
            assert.match(r.told, new RegExp(String(C.partsOf(r.t).year)), 'the year as it is, however small');
            // The model may write a header a few minutes off, or even the time of your message: the clock stays where it was told.
            const said = [r.mine, r.t + 3 * MINUTE, r.t - 2 * MINUTE, null][turn];
            assert.equal(reply(chat, meta, c, now + MINUTE, said), r.t);
            chat.pop(); assert.equal(reply(chat, meta, c, now + 2 * MINUTE, r.t), r.t, 'a swipe tells and counts the same');
            clock = r.t;
        }
        assert.equal(clock, start + 80 * MINUTE, 'eight messages are eighty minutes');
        const skip = send(chat, meta, c, now + 5 * MINUTE);
        assert.equal(reply(chat, meta, c, now + 6 * MINUTE, skip.t + 8 * HOUR), skip.t + 8 * HOUR, 'a real skip ahead (sleep) is followed');
    });
}

test('set time per message: held time stands still, and its words say so', () => {
    const c = cfg({ mode: 'message', each: 10 }); const start = storyMs(850, 3, 30, 10); const chat = chatAt(start); const meta = { hold: true };
    const r = send(chat, meta, c, REAL + MINUTE);
    assert.equal(r.mine, start); assert.equal(r.t, start); assert.match(r.told, /stands still/);
    assert.equal(reply(chat, meta, c, REAL + 2 * MINUTE, start + HOUR), start, 'a header does not move it either');
});

test('set time per message: after a break the reply is in the new time, with no ten minutes on top', () => {
    const c = cfg({ mode: 'message', each: 10 }, { away: { on: true, flow: { n: 1, unit: 'weeks' } } });
    const start = storyMs(850, 3, 30, 10); const chat = chatAt(start); const meta = {};
    const r = send(chat, meta, c, REAL + 3 * DAY);
    assert.equal(r.t, r.mine); assert.equal(r.t, start + 3 * DAY);
    assert.match(r.told, /TIME HAS PASSED/); assert.match(r.told, /3 days later/);
    assert.equal(reply(chat, meta, c, REAL + 3 * DAY + MINUTE, r.t), r.t);
    // The next message goes on ten minutes at a time again.
    const next = send(chat, meta, c, REAL + 3 * DAY + 2 * MINUTE);
    assert.equal(next.mine, r.t + 10 * MINUTE); assert.equal(next.t, r.t + 20 * MINUTE); assert.doesNotMatch(next.told, /TIME HAS PASSED/);
});

test('set time per message: a set time of an hour or of one minute', () => {
    for (const each of [1, 60, 90]) {
        const c = cfg({ mode: 'message', each }); const start = storyMs(1180, 4, 1, 8); const chat = chatAt(start); const meta = {};
        const r = send(chat, meta, c, REAL + MINUTE);
        assert.equal(r.mine - start, each * MINUTE); assert.equal(r.t - r.mine, each * MINUTE);
        assert.match(r.told, new RegExp(`comes ${C.spanText(each * MINUTE)} after it`));
    }
});

test('the story model decides: it is told to move time on itself, and its headers are followed', () => {
    const c = cfg({ mode: 'off' }); const start = storyMs(850, 3, 30, 10); const chat = chatAt(start); const meta = {};
    const r = send(chat, meta, c, REAL + 5 * MINUTE);
    assert.equal(r.mine, start, 'your real time adds nothing'); assert.equal(r.t, start);
    assert.match(r.told, /That is when the last message ended/); assert.match(r.told, /Let time go on in this reply/);
    assert.match(r.told, /do not stay at/); assert.match(r.told, /Write the time this reply reaches in the scene header/);
    assert.doesNotMatch(r.told, /Move further only if/, 'it is not told to keep the time');
    assert.equal(reply(chat, meta, c, REAL + 7 * MINUTE, start - HOUR), start, 'it never goes back');
    chat.pop(); assert.equal(reply(chat, meta, c, REAL + 6 * MINUTE, start + 4 * MINUTE), start + 4 * MINUTE, 'every minute it adds counts');
    const next = send(chat, meta, c, REAL + 8 * MINUTE);
    assert.equal(next.t, start + 4 * MINUTE); assert.match(next.told, new RegExp(C.fullText(start + 4 * MINUTE)));
});

for (const [mode, rate] of [['short', 1], ['medium', 2], ['long', 4], ['custom', 15]]) {
    test(`a speed (${mode}): your real minutes are story minutes ${rate} to 1, and the reply is told that time`, () => {
        const c = cfg({ mode, rate }); const start = storyMs(850, 3, 30, 10); const chat = chatAt(start); const meta = {};
        // Three real minutes after the last reply, which came a minute after your message.
        const r = send(chat, meta, c, REAL + 3 * MINUTE);
        const real = 3 + 1;
        assert.equal(r.mine, start + Math.min(HOUR, real * rate * MINUTE));
        assert.equal(r.t, r.mine, 'the reply is written at the time your message brought');
        assert.match(r.told, new RegExp(`Story time: ${C.fullText(r.t)}, ${C.spanText(r.t - start)} since the last message`));
        assert.match(r.told, /Move further only if the scene does/);
        assert.equal(reply(chat, meta, c, REAL + 4 * MINUTE, start), r.t, 'a header with the old time does not take it back');
        const next = send(chat, meta, c, REAL + 6 * MINUTE);
        assert.ok(next.mine > r.t, 'the next message moves on again');
    });
}

test('the words the story model gets: an old saved "each" text of ours is replaced, your own words are kept', () => {
    const oldEach = 'Story time: {{now}}{{since}}. That time is counted already, so this reply takes place at {{now}}, whatever time the messages before it show. Add no minutes of your own. Go further only if the scene itself skips ahead (travel, sleep).{{header}}';
    assert.deepEqual(C.normalizeCalendar({ texts: { each: oldEach } }).texts, {});
    assert.deepEqual(C.normalizeCalendar({ texts: { each: 'At {{now}}.' } }).texts, { each: 'At {{now}}.' });
    const c = cfg({ mode: 'message', each: 10 }, { texts: { each: 'Mine {{mine}} step {{step}} at {{now}}.' } });
    const t = storyMs(850, 3, 30, 10, 20);
    assert.equal(C.calendarBlock(c, { t, mine: t - 10 * MINUTE }), `[Mine  Every message takes 10 minutes of story time: {{user}}'s message took place at 10:10 AM, so this reply comes 10 minutes after it. step 10 minutes at ${C.fullText(t)}.]`);
    for (const key of Object.keys(C.DEFAULT_TEXTS)) assert.doesNotMatch(C.calendarBlock({ ...c, texts: { [key]: C.DEFAULT_TEXTS[key] } }, { t, mine: t - 10 * MINUTE }), /\{\{(now|then|span|since|place|stay|header|mine|step)\}\}/, key);
    // Your message on the day before (just before midnight): its date is said too.
    const late = storyMs(850, 3, 31, 0, 5);
    assert.match(C.calendarBlock(c, { t: late, mine: late - 10 * MINUTE }), /took place at Sunday, March 30, 850, 11:55 PM|took place at \w+, March 30, 850, 11:55 PM/);
});
