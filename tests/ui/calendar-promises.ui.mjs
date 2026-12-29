import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * What Cognition puts in the calendar, in a calendar window that is open: it comes and goes with its reply, and can be removed or put
 * right there, on a computer and a phone, while replies are read and swiped. The tracker under the reply is followed beside it.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const errors = [];
const [warn, fail] = [console.warn, console.error];
console.warn = console.error = (...a) => { errors.push(a.map(String).join(' ')); };
t.window.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
t.window.HTMLDialogElement.prototype.close ||= function () { this.open = false; this.dispatchEvent(new t.window.Event('close')); };
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const X = await t.load('src/cognition-extract.js');
const scene = await t.load('src/scene-state.js');
const cal = await t.load('src/calendar-state.js');
const { openCalendar, closeCalendar } = await t.load('modules/scene/calendar-window.js');
const { STAMP_KEY, storyMs } = await t.load('src/calendar-core.js');
const bus = globalThis.__eventSource;
C.initCognition(); X.initCognitionExtract();
const S = getSettings();
Object.assign(S, { enabled: true, cognitionProfileId: 'p1' });
S.characters = ['Oswin', 'Maribel'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));
Object.assign(C.cognitionSettings(), { enabled: true, checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false, showSection: true });
scene.setSceneEnabled(true);

Object.assign(cal.calendarSettings(), { enabled: true }).links.cognition = true; cal.syncCalendar();

/** What the stand-in model reads: the promise of the reply's own number. */
let words = (n) => `Oswin will mend cart ${n} for Maribel`;
const profile = { id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' };
globalThis.__ctx.extensionSettings.connectionManager = { profiles: [profile] };
globalThis.__ctx.ConnectionManagerRequestService = {
    getProfile: () => profile,
    async sendRequest(id, messages) {
        const n = [...JSON.stringify(messages).matchAll(/cart (\d) by Thursday/g)].pop()?.[1];
        return { content: JSON.stringify({ loops: n ? [{ kind: 'promise', text: words(n), quote: `I will mend cart ${n} by Thursday`, owes: 'Oswin', to: 'Maribel', due: 'Thursday', due_days: 3 }] : [], events: [] }) };
    },
};
globalThis.__ctx.saveChat = async () => {};

const settle = async (ms = 2400) => { for (let i = 0; i < 24; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 24 + 2); } };
const said = (n) => `[ 🕰️ Time 09:00 AM | 🗓️ Monday, May 01, 1180 | 📍 Mill | ☀️ Clear ]\nOswin bowed to Maribel. "I will mend cart ${n} by Thursday."`;
const last = () => globalThis.__ctx.chat.at(-1);
function draw() {
    const box = d.getElementById('chat') || d.body.appendChild(Object.assign(d.createElement('div'), { id: 'chat' }));
    box.innerHTML = '<div class="mes" mesid="0"><div class="mes_text"></div></div><div class="mes" mesid="1"><div class="mes_text"></div></div>';
    for (const m of box.children) X.drawSection(m);
}
const tracker = () => d.querySelector('#chat .mes[mesid="1"]').textContent;
let nth = 0;
/** A chat whose second message is a reply with a promise that runs out on May 4, and the calendar open on that day. */
async function start(device) {
    closeCalendar(); words = (n) => `Oswin will mend cart ${n} for Maribel`; errors.length = 0;
    t.setDevice(device);
    const T0 = storyMs(1180, 5, 1, 9, 0);
    Object.assign(globalThis.__ctx, { chatId: `cart ${++nth}`, chatMetadata: {}, chat: [
        { name: 'You', is_user: true, is_system: false, mes: 'Morning.', send_date: '2026-12-01', extra: { [STAMP_KEY]: { t: T0, d: 0, why: 'play' } } },
        { name: 'Oswin', is_user: false, is_system: false, mes: said(1), send_date: '2026-12-02', extra: { [STAMP_KEY]: { t: T0, d: 0, why: 'play' } }, swipe_id: 0, swipes: [said(1)], swipe_info: [{ send_date: '2026-12-02', extra: {} }] },
    ] });
    await bus.emit('CHAT_CHANGED', globalThis.__ctx.chatId); draw(); await settle();
    openCalendar(); await settle(100); await pick(4);
    await bus.emit('CHARACTER_MESSAGE_RENDERED', 1, 'normal'); await settle();
}
const win = () => d.querySelector('dialog.wkc-dialog');
const pick = async (day) => { t.tap([...win().querySelectorAll('.wkc-day:not(.is-out)')].find(c => c.querySelector('.wkc-num').textContent === String(day))); await settle(100); };
const rows = () => [...win().querySelectorAll('.wkc-item.is-promise')].map(r => r.querySelector('b').textContent);
const marks = () => win().querySelectorAll('.wkc-bar.is-promise').length;
const act = (title) => [...win().querySelectorAll('.wkc-item.is-promise button')].find(b => (b.title || b.textContent).startsWith(title));
/** A swipe that writes a new reply: SillyTavern says so while the old words still stand. */
async function swipeAway() { const m = last(); m.swipe_id = m.swipes.length; await bus.emit('MESSAGE_SWIPED', 1); }
async function written(n) { const m = last(); m.mes = said(n); m.send_date = `2026-12-0${2 + m.swipe_id}`; m.swipes[m.swipe_id] = m.mes; await bus.emit('CHARACTER_MESSAGE_RENDERED', 1, 'swipe'); await settle(); }
async function swipeTo(i, n) { const m = last(); m.swipe_id = i; m.mes = said(n); m.send_date = `2026-12-0${2 + i}`; await bus.emit('MESSAGE_SWIPED', 1); await settle(); }

for (const device of ['desktop', 'phone']) {
    test(`${device}: an entry comes and goes with its reply in a calendar that is open`, async () => {
        await start(device);
        assert.deepEqual(rows(), ['Oswin will mend cart 1 for Maribel'], 'it is drawn once the reply is read'); assert.equal(marks(), 1);
        assert.match(tracker(), /mend cart 1/);
        await swipeAway();
        assert.deepEqual(rows(), [], 'gone at the swipe, before the new reply is there'); assert.equal(marks(), 0);
        assert.doesNotMatch(tracker(), /mend cart 1/, 'and from the tracker');
        await written(2);
        assert.deepEqual(rows(), ['Oswin will mend cart 2 for Maribel']);
        await swipeTo(0, 1);
        assert.deepEqual(rows(), ['Oswin will mend cart 1 for Maribel'], 'back with its own reply');
        globalThis.__ctx.chat.pop(); await bus.emit('MESSAGE_DELETED', 1); await settle();
        assert.deepEqual(rows(), [], 'deleted');
        assert.deepEqual(errors, []);
    });

    test(`${device}: an entry is removed in the calendar with two taps, and stays out`, async () => {
        await start(device);
        t.tap(act('Remove')); await settle(200);
        assert.equal(rows().length, 1, 'one tap only asks'); assert.match(act('Remove').textContent, /Tap again to remove/);
        await settle(4000);
        assert.equal(act('Remove').textContent, '', 'and it lets go again');
        t.tap(act('Remove')); t.tap(act('Remove')); await settle(200);
        assert.deepEqual(rows(), []); assert.equal(marks(), 0); assert.doesNotMatch(tracker(), /mend cart 1/);
        assert.equal(C.cognitionStore().loops.length, 0);
        await X.runLightPass(1, { pulled: true, force: true, quiet: true }); await settle();
        assert.deepEqual(rows(), [], 'read again');
        await swipeAway(); await written(2); await swipeTo(0, 1);
        assert.deepEqual(rows(), [], 'swiped back to');
        assert.deepEqual(errors, []);
    });

    test(`${device}: an entry is put right in the calendar, its day too, and the fix follows its reply`, async () => {
        await start(device);
        t.tap(act('Change')); await settle(100);
        const form = () => win().querySelector('.wkc-sheet .snpc-cog-fix');
        const box = (label) => [...form().querySelectorAll('.snpc-cog-field')].find(f => f.querySelector('.snpc-cog-field-label').textContent === label).querySelector('.wkc-date, textarea, input');
        assert.equal(box('The day it runs out').value, '1180-05-04');
        box('What is left open').value = 'Oswin will paint the barn'; box('The day it runs out').value = '1180-04-20';
        // A reply that is read meanwhile leaves the form and what was typed.
        C.addByHand('loop', { kind: 'plan', text: 'Maribel will sweep', start_day: '1180-05-01', due_days: 3 }); await settle(100);
        assert.equal(box('What is left open').value, 'Oswin will paint the barn'); assert.equal(rows().length, 2);
        t.tap(t.button(form(), 'Save')); await settle(100);
        assert.match(form().textContent, /on or after 1180-05-01/, 'a day before it was made is not taken');
        box('The day it runs out').value = '1180-05-06';
        t.tap(t.button(form(), 'Save')); await settle(200);
        assert.equal(form(), null, 'saved'); assert.deepEqual(rows(), ['Maribel will sweep']);
        await pick(6); assert.deepEqual(rows(), ['Oswin will paint the barn']); assert.match(tracker(), /paint the barn/);
        await swipeAway(); assert.deepEqual(rows(), []); await written(2); await swipeTo(0, 1);
        assert.deepEqual(rows(), ['Oswin will paint the barn'], 'the fix came back with its reply');
        assert.deepEqual(errors, []);
    });
}

test('one written by hand can be put right and removed the same way', async () => {
    await start('desktop'); await swipeAway();
    C.addByHand('loop', { kind: 'plan', text: 'Maribel will sweep', start_day: '1180-05-01', due_days: 3 }); await settle(100);
    t.tap(act('Change')); await settle(100);
    win().querySelector('.wkc-sheet textarea').value = 'Maribel will sew'; t.tap(t.button(win().querySelector('.wkc-sheet'), 'Save')); await settle(100);
    assert.deepEqual(rows(), ['Maribel will sew']);
    t.tap(act('Remove')); t.tap(act('Remove')); await settle(100); assert.deepEqual(rows(), []);
    assert.deepEqual(errors, []);
});

test('a form whose reply is swiped away keeps what was typed and says why it cannot be saved; one that was removed closes', async () => {
    await start('desktop');
    t.tap(act('Change')); await settle(100);
    const area = () => win().querySelector('.wkc-sheet textarea');
    area().value = 'Oswin will paint the barn'; await swipeAway(); await settle(100);
    t.tap(t.button(win().querySelector('.wkc-sheet'), 'Save')); await settle(100);
    assert.equal(area().value, 'Oswin will paint the barn'); assert.match(win().querySelector('.snpc-cog-warn').textContent, /another swipe/);
    assert.equal(C.cognitionStore().loops.length, 0, 'and nothing came back by it');
    t.tap(t.button(win().querySelector('.wkc-sheet'), 'Cancel')); await written(2);
    t.tap(act('Change')); await settle(100); assert.ok(area());
    t.tap(act('Remove')); t.tap(act('Remove')); await settle(100);
    assert.equal(area(), null); assert.deepEqual(rows(), []);
    assert.deepEqual(errors, []);
});

test('an event made from an entry is your own and stays when its reply goes', async () => {
    await start('desktop');
    t.tap(act('Make it an event')); await settle(100);
    t.fire(win().querySelector('.wkc-sheet form'), 'submit'); await settle(100);
    await swipeAway(); await settle(100);
    assert.deepEqual(rows(), []); assert.match(win().querySelector('.wkc-list').textContent, /mend cart 1/); assert.equal(win().querySelectorAll('.wkc-item').length, 1);
    assert.deepEqual(errors, []);
});

test('the window leaves nothing behind when it closes, and is not drawn again for a change that is not about it', async () => {
    await start('desktop'); closeCalendar(); await settle();
    const before = await baseline(t); const heard = bus._L['worldkit-cognition-changed']?.length ?? Object.values(bus._L).flat().length;
    for (let i = 0; i < 3; i++) { openCalendar(); await settle(100); closeCalendar(); await settle(100); }
    assert.equal(bus._L['worldkit-cognition-changed']?.length ?? Object.values(bus._L).flat().length, heard, 'no listener left');
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
    openCalendar(); await settle(100); const grid = win().querySelector('.wkc-grid');
    C.addByHand('memory', { holder: 'c-Oswin', title: 'A bell', summary: 'Oswin heard a bell' }); await settle(100);
    assert.equal(win().querySelector('.wkc-grid'), grid); closeCalendar();
    assert.deepEqual(errors, []);
});

test.after(() => { closeCalendar(); console.warn = warn; console.error = fail; });
