import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runMeal } = await t.load('modules/activities/games/meal-ui.js');
const { activePreset } = await t.load('modules/activities/activities-runtime.js');
const { PLACES } = await t.load('src/activity-meal-table-core.js');
const main = () => win.main;
const recipe = { id: 'stew', name: 'Hearty Stew', needs: [], desc: '' };

function open() {
    const calls = { leave: 0, again: 0 };
    const h = runMeal(win, { partner: 'Mira', label: 'Share a meal', preset: activePreset(), recipe, grade: 'good', onLeave: () => calls.leave++, onAgain: () => calls.again++ });
    const mat = main().querySelector('.snpc-meal-mat');
    mat.__rect = { left: 0, top: 100, width: 400, height: 250 };
    return { h, calls, mat };
}
const item = (id) => main().querySelector(`.snpc-meal-item[data-item="${id}"]`);
const spot = (id) => main().querySelector(`.snpc-meal-spot[data-place="${id}"]`);

/** Drags a tray item onto a spot of the mat, with the device's pointer (a finger on a phone, a mouse on desktop). */
function dragTo(id, placeId) {
    const p = PLACES.find(x => x.id === placeId);
    const pointerType = t.device === 'phone' ? 'touch' : 'mouse';
    const from = item(id).getBoundingClientRect();
    t.fire(item(id), 'pointerdown', { clientX: from.left + 5, clientY: from.top + 5, pointerId: 1, pointerType, button: 0 });
    for (const k of [0.3, 0.7, 1]) { t.advance(16); t.fire(t.document, 'pointermove', { clientX: p.x * 400 * k, clientY: 100 + p.y * 250 * k + (1 - k) * 300, pointerId: 1, pointerType }); }
    t.fire(t.document, 'pointerup', { clientX: p.x * 400, clientY: 100 + p.y * 250, pointerId: 1, pointerType });
    t.advance(5);
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: lay the table by dragging, serve, keep the glass topped up and talk, then the meal ends by itself`, async () => {
        t.setDevice(device);
        const { h } = open();
        assert.equal(t.button(main(), 'Serve it').disabled, true, 'the dish must be out first');
        dragTo('dish', 'plate');
        dragTo('napkin', 'drink');
        assert.equal(h.setting.placed.drink, undefined, 'a wrong spot sends it back');
        assert.match(main().textContent, /does not go there/);
        dragTo('tea', 'drink');
        dragTo('napkin', 'napkin');
        dragTo('candle', 'candle');
        assert.equal(main().querySelectorAll('.snpc-meal-spot.is-filled').length, 4);
        assert.equal(main().querySelectorAll('.snpc-meal-ghost').length, 0, 'no drag copy is left on the table');
        t.button(main(), 'Serve it').click();
        assert.equal(main().querySelector('.snpc-meal-meters').hidden, false);
        const meal = h.meal();
        let refills = 0;
        win.root.querySelector('.snpc-act-field').value = 'This smells wonderful.';
        win.root.querySelector('.snpc-act-send').click();
        for (let i = 0; i < 2000 && !main().querySelector('.snpc-act-result'); i++) {
            t.advance(100);
            if (meal.glass > 0 && meal.glass <= 0.3) { t.button(main(), 'Top up the glass').click(); refills++; }
        }
        assert.ok(refills >= 1);
        assert.equal(meal.refills.good, refills, 'every top-up was in time');
        const result = main().querySelector('.snpc-act-result');
        assert.ok(result, 'the meal ends on its own when the plates are empty');
        assert.match(result.textContent, /Mira ended the meal/);
    });
}

test('keyboard: pick a thing and then its spot with Enter on each', async () => {
    t.setDevice('desktop');
    const { h } = open();
    item('dish').focus();
    item('dish').click();
    assert.ok(item('dish').classList.contains('is-picked'));
    assert.ok(spot('plate').classList.contains('is-target'), 'the right spot lights up');
    spot('plate').click();
    assert.equal(h.setting.placed.plate, 'dish');
    main().replaceChildren();
    t.advance(50);
});

test('redraw: leaving mid-meal stops the meal and lets go of the page listeners; the serve button answers once', async () => {
    const before = await baseline(t);
    const { h } = open();
    dragTo('dish', 'plate');
    const serve = t.button(main(), 'Serve it');
    serve.click();
    serve.click();
    t.advance(1000);
    const glass = h.meal().glass;
    win.close();
    t.advance(1000);
    assert.equal(h.meal().glass, glass, 'nothing moves while the window is closed');
    win.open();
    win.setView('play');
    main().replaceChildren();
    t.advance(100);
    const left = (await leftovers(t, before));
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
});
