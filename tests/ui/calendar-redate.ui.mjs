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
const C = await t.load('src/cognition.js');
const X = await t.load('src/cognition-extract.js');
const { sceneClock } = await t.load('modules/shim.js');
const { mountVectorPanel } = await t.load('src/ui-vectors.js');
const { vectorSettings } = await t.load('src/vector-service.js');
const { openCalendar, closeCalendar } = await t.load('modules/scene/calendar-window.js');
const { STAMP_KEY, storyMs } = await t.load('src/calendar-core.js');
const bus = globalThis.__eventSource;
V.initVectors(); C.initCognition(); X.initCognitionExtract();
getSettings().characters = ['Felix', 'Dimitri'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Lions' }));
getSettings().cognitionProfileId = 'p1';
Object.assign(C.cognitionSettings(), { enabled: true, checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false });
const profile = { id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' };
globalThis.__ctx.extensionSettings.connectionManager = { profiles: [profile] };
globalThis.__ctx.ConnectionManagerRequestService = { getProfile: () => profile, sendRequest: async () => ({ content: JSON.stringify({ events: [{ summary: 'Felix waited for Dimitri in the yard', participants: ['Felix'], witnesses: [] }], loops: [] }) }) };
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
        { name: 'Felix', is_user: false, mes: `[ 🕰️ Time 09:00 AM | 🗓️ ${D28} | 📍 Yard | ☀️ Clear ]\nFelix waited for Dimitri in the yard.`, send_date: new Date().toISOString(), extra: { [STAMP_KEY]: { t: storyMs(1192, 12, 28, 9), d: 0, why: 'later' } } },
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
            assert.match(win().querySelector('.wkc-sheet').textContent, /Chess, Spar vs Dimitri and Tea moved to December 27 too/);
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

const read = async () => { const done = X.runLightPass(0, { force: true, quiet: true }); await settle(6000); await done; await settle(); };
const kept = () => { const s = C.cognitionStore(); return Object.fromEntries(['memories', 'events', 'moments'].map(k => [k, s[k].map(x => x.date)])); };
for (const device of ['desktop', 'phone']) {
    test(`${device}: Cognition's entries of the wrong day go along, and come back`, async () => {
        await start(device);
        C.addByHand('memory', { holder: 'c-Felix', summary: 'Felix lost to Dimitri.', date: D28 });
        C.addByHand('memory', { holder: 'c-Felix', summary: 'Felix beat Notos.', date: D26 });
        C.addByHand('event', { summary: 'Felix sparred with Dimitri.', participants: ['c-Felix'], date: D28 });
        C.addByHand('moment', { from: 'c-Felix', to: 'c-Dimitri', text: 'Felix was impressed.', date: D28 });
        await setTo('1192-12-27');
        assert.deepEqual(kept(), { memories: [D27, D26], events: [D27], moments: [D27] });
        assert.match(win().querySelector('.wkc-sheet').textContent, /Tea and 3 Cognition entries moved to December 27 too/);
        await settle(); t.tap(t.button(win(), 'Put back')); await settle();
        assert.deepEqual(kept(), { memories: [D28, D26], events: [D28], moments: [D28] });
        assert.equal(globalThis.__ctx.chatMetadata.worldkit_calendar.days, undefined);
        assert.deepEqual(errors, []);
    });

    test(`${device}: the reply with the wrong date is read, or read again, with the right one`, async () => {
        await start(device);
        await read();
        assert.deepEqual(kept().events, [D28], 'as its header says');
        await setTo('1192-12-27'); await settle();
        assert.deepEqual(kept().events, [D27]);
        await read();
        assert.deepEqual(kept().events, [D27], 'read again');
        await bus.emit('CHAT_CHANGED', globalThis.__ctx.chatId); await settle(1000);
        assert.deepEqual(kept().events, [D27], 'and when the chat is opened again');
        await start(device); await setTo('1192-12-27'); await settle();
        await read();
        assert.deepEqual(kept().events, [D27], 'read for the first time after it was put right');
        assert.deepEqual(errors, []);
    });
}
