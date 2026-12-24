import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const saved = { sets: [] };
const wall = (x, gap) => Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (_, i) => (i === x && y !== gap ? '#' : '.')).join(''));
globalThis.fetch = async (url, init) => {
    if (String(url).includes('worldkit-explore.json')) return { ok: true, status: 200, text: async () => JSON.stringify(saved) };
    if (String(url).includes('/api/files/upload')) { Object.assign(saved, JSON.parse(Buffer.from(JSON.parse(init.body).data, 'base64').toString())); return { ok: true, status: 200, json: async () => ({}) }; }
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
};
const { runExplore } = await t.load('modules/activities/games/explore-ui.js');
const { renderExploreEditor } = await t.load('modules/activities/explore-editor.js');
const { activePreset, partnerList } = await t.load('modules/activities/activities-runtime.js');
const { getSettings } = await t.load('src/settings.js');
const { isMarkedPersona, isPersonaChar, setPersonaChar } = await t.load('src/combat-access.js');
const main = () => win.main;
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); };
const activity = { id: 'explore', label: 'Explore', kind: 'explore', icon: 'fa-map', solo: true };
const oc = { id: 'c1', name: 'Mira', category: 'OC' };
getSettings().characters = [oc];
const two = { sets: [{ id: 'm', name: 'M', places: [
    { name: 'Yard', rows: wall(12, 3), doors: [{ x: 20, y: 20, to: 'pond' }], start: { x: 5, y: 20 } },
    { name: 'Pond', doors: [{ x: 2, y: 2, to: 'yard' }], spots: [{ x: 10, y: 10, activity: 'fish' }] }] }] };

async function open(from = null) {
    const calls = { opened: [], leave: 0, edit: 0, at: null };
    await runExplore(win, { activity, from, seat: (w, p, sub) => { w.setPartner(p.name, '', sub); w.setSolo(false); }, openActivity: (a, p, back) => calls.opened.push([a.id, p, back]), onPlace: (at) => { calls.at = at; }, onEdit: () => calls.edit++, onLeave: () => calls.leave++ });
    await settle();
    const stage = main().querySelector('.wk-exp-stage');
    if (stage) { stage.__rect = { left: 0, top: 0, width: 240, height: 240 }; main().querySelector(".wk-exp-world").__rect = stage.__rect; }
    const click = (x, y) => t.fire(stage, 'click', { clientX: x * 10 + 5, clientY: y * 10 + 5 });
    return { calls, stage, click };
}
const meAt = () => { const n = main().querySelector('.wk-exp-who.is-me'); return [n.style.left, n.style.top].map(v => Math.round(parseFloat(v) / 100 * 24 - 0.5)); };

for (const device of ['desktop', 'phone']) {
    test(`${device}: with no maps it offers to add some`, async () => {
        t.setDevice(device); saved.sets = [];
        const { calls } = await open();
        t.tap(t.button(main(), 'Add maps')); assert.equal(calls.edit, 1);
    });
    test(`${device}: walks round the wall, through the door, does what is there and comes back to the same tile`, async () => {
        t.setDevice(device); Object.assign(saved, structuredClone(two));
        const base = await baseline(t);
        const { click, calls } = await open();
        assert.deepEqual(meAt(), [5, 20]);
        click(20, 20); t.advance(9000);
        assert.equal(calls.at.place, 'pond');
        assert.equal(main().querySelectorAll('.wk-exp-who.is-me').length, 1);
        t.tap(main().querySelector('.wk-exp-mark.is-spot')); t.advance(4000);
        assert.deepEqual(meAt(), [10, 10]);
        t.tap(t.button(main().querySelector('.wk-exp-card'), 'Fishing'));
        assert.equal(calls.opened[0][0], 'fish'); const back = calls.opened[0][2];
        assert.deepEqual([back.place, back.x, back.y], ['pond', 10, 10]);
        await open(back); assert.deepEqual(meAt(), [10, 10]);
        main().replaceChildren(); await settle(); t.advance(500);
        const left = await leftovers(t, base); assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
    });
    test(`${device}: go up to somebody, have tea, or take them along`, async () => {
        t.setDevice(device); Object.assign(saved, structuredClone(two)); saved.sets[0].places = [saved.sets[0].places[1]];
        const { calls } = await open();
        const who = main().querySelector('.wk-exp-who:not(.is-me)'); assert.ok(who, 'Mira is about');
        t.tap(who); t.advance(6000);
        t.tap(t.button(main(), 'Tea')); assert.deepEqual(calls.opened[0].slice(0, 2), ['tea', 'Mira']);
        t.tap(t.button(main(), 'Come along'));
        assert.equal(main().querySelectorAll('.wk-exp-who.is-friend').length, 1); assert.equal(main().querySelectorAll('.wk-exp-who').length, 2);
        t.tap(t.button(main(), 'Part ways')); assert.equal(main().querySelectorAll('.wk-exp-who.is-friend').length, 0); assert.equal(main().querySelectorAll('.wk-exp-who').length, 2);
    });
}

test('arrow keys walk one tile and stop at a wall', async () => {
    Object.assign(saved, structuredClone(two)); const { stage } = await open({ set: 'm', place: 'yard', x: 10, y: 20 });
    const press = () => { t.fire(stage, 'keydown', { code: 'ArrowRight', key: 'ArrowRight' }); t.fire(stage, 'keyup', { code: 'ArrowRight', key: 'ArrowRight' }); t.advance(500); };
    press(); assert.deepEqual(meAt(), [11, 20]); press(); assert.deepEqual(meAt(), [11, 20]);
});

test('the editor draws walls, doors and things to do, and saves them', async () => {
    Object.assign(saved, structuredClone(two));
    const host = t.document.createElement('div'); main().replaceChildren(host);
    await renderExploreEditor(host, {}); await settle();
    t.tap(host.querySelectorAll('.wk-exp-place')[1]);
    const canvas = host.querySelector('canvas'); canvas.__rect = { left: 0, top: 0, width: 240, height: 240 };
    t.fire(canvas, 'pointerdown', { clientX: 5, clientY: 5, button: 0 }); t.fire(canvas, 'pointermove', { clientX: 55, clientY: 5 }); t.fire(canvas, 'pointerup', {});
    t.tap(t.button(host, 'Door')); t.fire(canvas, 'click', { clientX: 35, clientY: 5 });
    t.advance(1000); await settle();
    const p = saved.sets[0].places[1];
    assert.equal(p.rows[0].slice(0, 8), '###.##..'); assert.ok(p.doors.some(d => d.x === 3 && d.y === 0 && d.to === 'yard'));
    main().replaceChildren();
});

test('an OC can be a partner until the persona box is ticked', () => {
    const oc = { id: 'c2', name: 'Lena', category: 'OC' }; getSettings().characters.push(oc);
    assert.equal(isPersonaChar(oc), true); assert.equal(isMarkedPersona(oc), false);
    assert.ok(partnerList().some(p => p.name === 'Lena'));
    setPersonaChar(oc, true); assert.ok(!partnerList().some(p => p.name === 'Lena'));
    setPersonaChar(oc, false); assert.ok(partnerList().some(p => p.name === 'Lena'));
});
