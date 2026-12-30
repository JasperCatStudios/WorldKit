import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, baseline, leftovers } from './harness.mjs';

/*
 * The calendar, as SillyTavern shows it: the Calendar part of the Scene pane (its switches, the flow of time, the ready
 * lists), the Calendar window (month, days, the side list, Add, Set the date) on a computer and a phone, the entry in the
 * wand menu, and switching the calendar and the Scene module off and on again. Redraw checks: nothing left running when the
 * window closes, one window and one wand entry however often it opens.
 */
const t = await setup({ device: 'desktop' });
const errors = [];
const warn = console.warn; console.warn = (...a) => { errors.push(a.map(String).join(' ')); };
const fail = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };
t.window.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
t.window.HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new t.window.Event('close')); };
const menu = t.document.createElement('div'); menu.id = 'extensionsMenu'; t.document.body.append(menu);
const chatBox = t.document.createElement('form'); chatBox.id = 'send_form'; t.document.body.append(chatBox);

const { getSettings } = await t.load('src/settings.js');
const scene = await t.load('src/scene-state.js');
await t.load('modules/scene/scene.js');
const { getModulePane } = await t.load('src/module-panes.js');
const { makeSwitch } = await t.load('src/ui-scene-fold.js');
const cal = await t.load('src/calendar-state.js');
const { closeCalendar } = await t.load('modules/scene/calendar-window.js');
const { STAMP_KEY, storyMs, fullText } = await t.load('src/calendar-core.js');

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(50); for (let i = 0; i < 30; i++) await Promise.resolve(); };
const T0 = storyMs(1180, 5, 1, 9, 0);
const header = `[ 🕰️ Time 09:00 AM | 🗓️ Monday, May 01, 1180 | 📍 Courtyard | ☀️ Clear ]\nThe bell rings.`;
getSettings().characters = [
    { id: 'c1', name: 'Mira', category: 'Blue Lions', birthday: { month: 5, day: 3 } },
    { id: 'c2', name: 'Dedue', category: 'Blue Lions', birthday: { month: 5, day: 30 } },
];
globalThis.__ctx.chat = [
    { name: 'You', is_user: true, mes: 'Morning.', send_date: new Date(Date.now() - 60000).toISOString(), extra: {} },
    { name: 'Mira', is_user: false, mes: header, send_date: new Date().toISOString(), extra: { [STAMP_KEY]: { t: T0, d: 0, why: 'play' } } },
];
const s = scene.sceneSettings();
const dialog = () => t.document.querySelector('dialog.wkc-dialog');
const wand = () => t.document.getElementById('worldkit_calendar_wand');
const pane = () => { const host = t.document.createElement('div'); t.document.body.append(host); getModulePane('scene')(host, { live: true, makeSwitch, head: null }); return host; };
const calendarPart = (host) => [...host.querySelectorAll('details')].find(d => /Calendar/.test(d.querySelector('summary')?.textContent || ''));
const mainSwitch = (part) => part.querySelector('summary input[type="checkbox"]');
const toggle = async (input, on) => { input.checked = on; t.fire(input, 'change'); await settle(); };

test('the Scene pane draws its Calendar part, and its switch turns the calendar on and off', async () => {
    scene.setSceneEnabled(true);
    const host = pane();
    const part = calendarPart(host);
    assert.ok(part, 'a Calendar part');
    assert.ok(mainSwitch(part), 'with its own switch in the header');
    assert.equal(cal.calendarOn(), false, 'off at first');
    assert.equal(wand(), null, 'no wand entry while off');
    await toggle(mainSwitch(part), true);
    assert.equal(cal.calendarOn(), true);
    assert.ok(wand(), 'the wand menu has a Calendar entry');
    // Every switch inside can be pressed both ways without an error.
    for (const box of part.querySelectorAll('.wkc-form input[type="checkbox"]')) { await toggle(box, !box.checked); await toggle(box, !box.checked); }
    const open = [...part.querySelectorAll('button')].find(b => /Open the calendar/.test(b.textContent));
    assert.ok(open && !open.disabled, 'Open the calendar is ready');
    host.remove();
    assert.deepEqual(errors, []);
});

test('a set time per message: the number typed is kept, the box is not redrawn under it, and its words can be changed', async () => {
    const was = { ...cal.calendarSettings().play };
    cal.calendarSettings().play = { mode: 'message', rate: 1, each: 15 };
    const host = pane(); await settle();
    const box = host.querySelector('[aria-label="Story minutes for each message you send"]');
    for (const v of ['', '1', '10']) { box.value = v; t.fire(box, 'input'); await settle(); }
    assert.equal(cal.calendarSettings().play.each, 10);
    assert.ok(box.isConnected && box.value === '10', 'the same box');
    // Half typed while a reply lands: the box, its number and the cursor stay.
    box.focus(); box.value = '2'; t.fire(box, 'input');
    const { eventSource } = await t.load('../../../events.js'); await eventSource.emit('CHARACTER_MESSAGE_RENDERED', 1); await settle(); await settle();
    assert.ok(box.isConnected && box.value === '2' && t.document.activeElement === box, 'the box being typed in is left alone');
    box.value = '10'; t.fire(box, 'input'); box.blur(); await settle();
    assert.match(host.textContent, /Every message adds 10 minutes[^]*a reply always takes place 10 minutes after your message[^]*skips more than 15 minutes ahead/);
    const words = [...host.querySelectorAll('details')].find(d => /The words it gets/.test(d.querySelector('summary')?.textContent || '') && !/Calendar/.test(d.querySelector('summary').textContent));
    words.open = true; t.fire(words, 'toggle'); await settle();
    assert.ok(host.querySelector('[aria-label="While you write on, with a set time per message"]'));
    host.remove(); cal.calendarSettings().play = was;
    assert.deepEqual(errors, []);
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: the window opens once, draws the month, pages through months, and closes with nothing left`, async () => {
        t.setDevice(device);
        s.calendar.enabled = true; cal.syncCalendar(); await settle();
        const before = await baseline(t);
        for (let round = 0; round < 3; round++) {
            wand().click(); await settle();
            wand().click(); await settle();
            assert.equal(t.document.querySelectorAll('dialog.wkc-dialog').length, 1, 'one window');
            const d = dialog();
            assert.ok(d.querySelector('.wkc-grid'), 'a month');
            const days = d.querySelectorAll('.wkc-day');
            assert.ok(days.length >= 28 && days.length <= 42, `${days.length} days`);
            assert.equal(d.querySelectorAll('.wkc-day.is-today').length, 1, 'today is marked once');
            assert.match(d.querySelector('.wkc-day.is-today .wkc-num').textContent, /^1$/);
            assert.ok(d.querySelector('.wkc-day.is-out'), 'days of the next or last month are there');
            assert.match(d.textContent, /May 1180/);
            assert.match(d.textContent, /Mira/, 'a birthday this month is shown');
            t.tap(d.querySelector('[title="The next month"]')); await settle();
            assert.match(dialog().textContent, /June 1180/);
            t.tap(dialog().querySelector('[title="The month before"]')); t.tap(dialog().querySelector('[title="The month before"]')); await settle();
            assert.match(dialog().textContent, /April 1180/);
            const today = [...dialog().querySelectorAll('button')].find(b => b.textContent.trim() === 'Today');
            t.tap(today); await settle();
            assert.match(dialog().textContent, /May 1180/);
            // A day can be chosen, and every button of the window can be found and has a label.
            const third = [...dialog().querySelectorAll('.wkc-day')].find(c => c.querySelector('.wkc-num').textContent === '3' && !c.classList.contains('is-out'));
            t.tap(third); await settle();
            assert.equal(dialog().querySelector('.wkc-day.is-chosen .wkc-num').textContent, '3');
            for (const b of dialog().querySelectorAll('button')) assert.ok(b.textContent.trim() || b.title || b.getAttribute('aria-label'), 'every button says what it does');
            closeCalendar(); await settle();
            assert.equal(dialog(), null, 'the window is gone');
        }
        const left = await leftovers(t, before);
        assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
        assert.deepEqual(errors, []);
    });
}

test('the window\'s own buttons: Add an event opens a form that can be left, Set the date opens and closes', async () => {
    t.setDevice('desktop');
    wand().click(); await settle();
    const labels = [...dialog().querySelectorAll('button')].map(b => (b.textContent.trim() || b.title)).filter(Boolean);
    for (const label of labels) {
        const b = [...dialog()?.querySelectorAll('button') || []].find(x => (x.textContent.trim() || x.title) === label);
        if (!b || /Close/.test(label)) continue;
        t.tap(b); await settle();
        if (!dialog()) { wand().click(); await settle(); continue; }
        // A form that opened can be left with its own Cancel or Back.
        const leave = [...dialog().querySelectorAll('button')].find(x => /^(Cancel|Back|Not now)$/.test(x.textContent.trim()));
        if (leave) { t.tap(leave); await settle(); }
        assert.ok(dialog(), `the window is still open after ${label}`);
        assert.equal(t.document.querySelectorAll('dialog.wkc-dialog').length, 1, `one window after ${label}`);
    }
    closeCalendar(); await settle();
    assert.deepEqual(errors, []);
});

test('phone size: event dots keep their name, so a dot can be told apart without its colour', async () => {
    t.setDevice('phone');
    s.calendar.events = [{ id: 'e1', name: 'Founding festival', kind: 'holiday', repeat: 'year', month: 5, day: 12, days: 1 }, { id: 'e2', name: 'Exam', kind: 'own', repeat: 'none', year: 1180, month: 5, day: 12, days: 1 }];
    cal.saveCalendarEvent?.(s.calendar.events[0]);
    wand().click(); await settle();
    const bars = [...dialog().querySelectorAll('.wkc-bar')];
    assert.ok(bars.length >= 1, 'the events are drawn');
    for (const b of bars) assert.ok(b.title, 'each event mark has its name as a title');
    assert.ok(bars.some(b => b.classList.contains('is-holiday')), 'a holiday has its own kind');
    closeCalendar(); await settle();
    assert.deepEqual(errors, []);
});

test('turning the calendar off closes the window and takes the wand entry and the bar away; the Scene switch does too', async () => {
    t.setDevice('desktop');
    wand().click(); await settle();
    assert.ok(dialog());
    cal.setCalendarEnabled(false); await settle();
    assert.equal(dialog(), null, 'the window closed');
    assert.equal(wand(), null, 'the wand entry is gone');
    assert.equal(t.document.getElementById('worldkit-calendar-bar'), null);
    cal.setCalendarEnabled(true); await settle();
    assert.ok(wand(), 'back on');
    scene.setSceneEnabled(false); cal.syncCalendar(); await settle();
    assert.equal(cal.calendarOn(), false, 'the Scene module off turns the calendar off');
    assert.equal(wand(), null);
    scene.setSceneEnabled(true); cal.syncCalendar(); await settle();
    assert.ok(wand());
    assert.equal(t.document.querySelectorAll('#worldkit_calendar_wand').length, 1, 'one entry after going off and on');
    assert.deepEqual(errors, []);
});

/** Sets the date in the window's own form, typed box by box as a person would. */
async function typeDate(month, day, year, time = '09:00') {
    if (!dialog()) { wand().click(); await settle(); }
    t.tap(t.button(dialog(), 'Set the date')); await settle();
    const box = dialog().querySelector('.wkc-sheet .wkc-date');
    assert.ok(box, 'month, day and year boxes');
    assert.equal(dialog().querySelector('.wkc-sheet input[type="date"]'), null, 'not the browser\'s date box');
    const [m, dd, y] = [box.querySelector('select'), box.querySelector('input[aria-label="Day"]'), box.querySelector('input[aria-label="Year"]')];
    m.value = String(month); t.fire(m, 'change');
    dd.value = String(day); t.fire(dd, 'input');
    y.value = String(year); t.fire(y, 'input');
    const tm = dialog().querySelector('.wkc-sheet input[type="time"]'); tm.value = time;
    t.tap(t.button(dialog().querySelector('.wkc-sheet'), 'Set')); await settle();
}
/** The month drawn in the window: its name, its days and whether each sits under its own weekday. */
function drawnMonth() {
    const grid = dialog().querySelector('.wkc-grid');
    const dows = [...grid.querySelectorAll('.wkc-dow')].map(x => x.textContent);
    const cells = [...grid.querySelectorAll('.wkc-day')];
    const misplaced = cells.filter((c, i) => !c.getAttribute('aria-label').startsWith(WEEKDAY_NAMES.find(w => w.startsWith(dows[i % 7])))).length;
    return { name: dialog().querySelector('.wkc-month-name strong').textContent, dows, days: cells.filter(c => !c.classList.contains('is-out')).length, cells: cells.length, misplaced, today: dialog().querySelector('.wkc-day.is-today')?.getAttribute('aria-label') || '' };
}
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

for (const device of ['desktop', 'phone']) {
    test(`${device}: a story in 850 (and in year 12) gets its whole month, each day under its weekday, and pages on`, async () => {
        t.setDevice(device);
        s.calendar.enabled = true; cal.syncCalendar(); await settle();
        await typeDate(3, 30, 850);
        assert.equal(fullText(cal.calendarNow()), 'Wednesday, March 30, 850, 9:00 AM');
        let m = drawnMonth();
        assert.equal(m.name, 'March 850');
        assert.equal(m.dows.length, 7);
        assert.equal(m.days, 31, 'every day of March');
        assert.equal(m.cells % 7, 0, 'whole weeks');
        assert.equal(m.misplaced, 0, 'each day under its own weekday');
        assert.equal(m.today, 'Wednesday, March 30, 850', 'today is marked');
        assert.match(dialog().querySelector('.wkc-now-text').textContent, /Wednesday, March 30, 850/);
        t.tap(dialog().querySelector('[title="The next month"]')); await settle();
        m = drawnMonth(); assert.deepEqual([m.name, m.days, m.misplaced], ['April 850', 30, 0]);
        for (let i = 0; i < 2; i++) t.tap(dialog().querySelector('[title="The month before"]'));
        await settle();
        m = drawnMonth(); assert.deepEqual([m.name, m.days, m.misplaced], ['February 850', 28, 0]);
        for (let i = 0; i < 11; i++) t.tap(dialog().querySelector('[title="The month before"]'));
        await settle();
        m = drawnMonth(); assert.deepEqual([m.name, m.days, m.misplaced], ['March 849', 31, 0], 'back across the year');
        t.tap(t.button(dialog(), 'Today')); await settle();
        assert.equal(drawnMonth().name, 'March 850');
        // A year below 100 is the year written, not 1912: and 12 is a leap year.
        await typeDate(2, 1, 12);
        m = drawnMonth();
        assert.deepEqual([m.name, m.days, m.misplaced], ['February 12', 29, 0]);
        assert.match(m.today, /, February 1, 12$/);
        // Back to the story's own day for the tests after this one.
        cal.setCalendarDate(storyMs(1180, 5, 1, 9, 0)); closeCalendar(); await settle();
        assert.deepEqual(errors, []);
    });
}

test.after(() => { console.warn = warn; console.error = fail; });
