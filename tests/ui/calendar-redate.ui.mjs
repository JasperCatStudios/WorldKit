import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/* Setting the calendar's date by hand: the calendar shows it at once, and so do the fights, games and activities of the day that was wrong. */
const t = await setup({ device: 'desktop' });
const d = t.document;
const errors = [];
console.warn = console.error = (...a) => { errors.push(a.map(String).join(' ')); };
globalThis.fetch = t.window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ hashes: [], metadata: [] }), text: async () => '' });
t.window.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
t.window.HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new t.window.Event('close')); };
const { getSettings } = await t.load('src/settings.js');
const scene = await t.load('src/scene-state.js');
const cal = await t.load('src/calendar-state.js');
const talk = await t.load('src/talk-store.js');
const V = await t.load('src/vectors.js');
const { sceneClock } = await t.load('modules/shim.js');
const { mountVectorPanel } = await t.load('src/ui-vectors.js');
const { vectorSettings } = await t.load('src/vector-service.js');
const { openCalendar, closeCalendar } = await t.load('modules/scene/calendar-window.js');
const { STAMP_KEY, storyMs } = await t.load('src/calendar-core.js');
V.initVectors();
getSettings().enabled = true; scene.setSceneEnabled(true);
Object.assign(cal.calendarSettings(), { enabled: true }).links.activities = true; cal.syncCalendar();

const settle = async (ms = 100) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8); } };
const [D26, D27, D28] = ['Saturday, December 26, 1192', 'Sunday, December 27, 1192', 'Monday, December 28, 1192'];
const entry = (id, title, date) => ({ id, at: Number(id.slice(1)), title, with: ['Dimitri'], date, lines: [{ who: 'Felix', text: 'Again.' }], result: 'Dimitri won' });
let n = 0; let list;
async function start(device, vectors = true) {
    closeCalendar(); t.setDevice(device); errors.length = 0; d.body.replaceChildren();
    vectorSettings().enabled = vectors; vectorSettings().modules.combat.enabled = vectors;
    Object.assign(globalThis.__ctx, { chatId: `redate ${++n}`, chatMetadata: {}, saveChat: async () => {}, chat: [
        { name: 'Felix', is_user: false, mes: `[ 🕰️ Time 09:00 AM | 🗓️ ${D28} | 📍 Yard | ☀️ Clear ]\nHe waits.`, send_date: new Date().toISOString(), extra: { [STAMP_KEY]: { t: storyMs(1192, 12, 28, 9), d: 0, why: 'later' } } },
    ] });
    talk.recordTalk('combat', entry('t1', 'Fight vs Notos', D26));
    talk.recordTalk('combat', entry('t2', 'Spar vs Dimitri', D28));
    talk.recordTalk('games', entry('t3', 'Chess', D28));
    talk.recordTalk('activities', entry('t4', 'Tea', D28));
    list = d.body.appendChild(d.createElement('div'));
    mountVectorPanel(list, 'combat', { embedded: true });
    openCalendar(); await settle();
}
const win = () => d.querySelector('dialog.wkc-dialog');
async function setTo(date) { t.tap(t.button(win(), 'Set the date')); win().querySelector('input[type=date]').value = date; t.tap(t.button(win().querySelector('.wkc-sheet'), 'Set')); for (let k = 0; k < 200; k++) await Promise.resolve(); }
const dates = () => ['combat', 'games', 'activities'].flatMap(k => talk.listTalk(k).map(e => e.date));

for (const device of ['desktop', 'phone']) {
    for (const vectors of [true, false]) {
        test(`${device}, vectors ${vectors ? 'on' : 'off'}: setting the calendar back moves the wrong day's entries at once, and only those`, async () => {
            await start(device, vectors);
            await setTo('1192-12-27');   // no time passes after this
            assert.match(win().querySelector('.wkc-now').textContent, /Sunday, December 27, 1192/);
            assert.equal(win().querySelector('.wkc-day.is-today .wkc-num').textContent, '27');
            assert.equal(sceneClock(undefined, 'activities').dateText, D27, 'a new fight gets it too');
            assert.deepEqual(dates(), [D26, D27, D27, D27]);
            assert.match(list.textContent, /December 27, 1192/); assert.doesNotMatch(list.textContent, /December 28/);
            assert.match(win().querySelector('.wkc-sheet').textContent, /Chess, Spar vs Dimitri, Tea moved to December 27 too/);
            assert.equal(talk.listTalk('combat')[1].lines.length, 1);
            t.tap(t.button(win(), 'Put back')); await settle();
            assert.deepEqual(dates(), [D26, D28, D28, D28]);
            t.tap(t.button(win(), 'Move to December 27 too')); await settle();
            assert.deepEqual(dates(), [D26, D27, D27, D27]);
            assert.deepEqual(errors, []);
        });
    }

    test(`${device}: going on in time leaves what happened where it was`, async () => {
        await start(device);
        t.tap(t.button(win(), 'Set the date')); t.tap(t.button(win(), 'A day later')); await settle();
        assert.deepEqual(dates(), [D26, D28, D28, D28]); assert.equal(win().querySelector('.wkc-sheet').textContent, '', 'and says nothing');
        await start(device);
        await setTo('1192-12-30');
        assert.deepEqual(dates(), [D26, D28, D28, D28]); assert.ok(t.button(win(), 'Move to December 30 too'), 'a typed later day only offers it');
        await start(device);
        await setTo('1180-04-20');
        assert.deepEqual(dates(), [D26, D28, D28, D28], 'years back is an old memory being played');
        assert.deepEqual(errors, []);
    });

    test(`${device}: the note leaves nothing running when the window closes`, async () => {
        await start(device); closeCalendar(); await settle(3000);
        const before = await baseline(t);
        openCalendar(); await setTo('1192-12-27'); await settle(3000); closeCalendar();
        const left = await leftovers(t, before);
        assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
    });
}
