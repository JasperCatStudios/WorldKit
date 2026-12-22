import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runFish } = await t.load('modules/activities/games/harvest-ui.js');
const { runTea } = await t.load('modules/activities/games/tea-ui.js');
const { activePreset, fishJournal } = await t.load('modules/activities/activities-runtime.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const TABLE = [{ name: 'Minnow', weight: 30, difficulty: 1, size: 1 }, { name: 'Perch', weight: 20, difficulty: 2, size: 2 }, { name: 'Pike', weight: 8, difficulty: 3, size: 5 }];
const down = (el) => t.fire(el, 'pointerdown', { pointerId: 1, pointerType: t.device === 'phone' ? 'touch' : 'mouse', button: 0, clientX: 10, clientY: 10 });
const up = (el) => t.fire(el, 'pointerup', { pointerId: 1, pointerType: t.device === 'phone' ? 'touch' : 'mouse', button: 0, clientX: 10, clientY: 10 });

/** One cast, hooked and reeled in, with the device's controls: the keyboard on desktop, the pond and the big button on a phone. */
function fishOnce(h, power) {
    const big = main().querySelector('.snpc-act-bigtap');
    const pond = main().querySelector('.snpc-act-pond');
    if (t.device === 'phone') {
        pond.__rect = { left: 0, top: 0, width: 360, height: 200 };
        t.fire(pond, 'pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 20 });
        t.fire(pond, 'pointermove', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 20 + power * 140 });
        t.fire(pond, 'pointerup', { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 20 + power * 140 });
    } else {
        t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' });
        t.advance(Math.round(power * 1400));
        t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' });
    }
    const cast = h.cast();
    assert.ok(cast, 'the line is out');
    for (let i = 0; i < 1000 && cast.phase === 'wait'; i++) t.advance(20);
    if (t.device === 'phone') { down(big); up(big); } else { t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' }); t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' }); }
    // Reel: hold while the cursor is under the fish, let go while it is above.
    let holding = false;
    for (let i = 0; i < 2000 && cast.phase === 'reel'; i++) {
        const want = cast.reel.cursor < cast.reel.fish;
        if (want !== holding) {
            holding = want;
            if (t.device === 'phone') (want ? down : up)(big);
            else t.fire(t.document.body, want ? 'keydown' : 'keyup', { code: 'Space', key: ' ' });
        }
        t.advance(16);
    }
    if (holding) { if (t.device === 'phone') up(big); else t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' }); }
    t.advance(50);
    return cast;
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: pick a lure, aim the cast, land fish, and they go in the journal`, async () => {
        t.setDevice(device);
        delete globalThis.__ctx.chatMetadata.sillynpc_activities;
        const h = runFish(win, { partner: '', label: 'Fishing', difficulty: 'easy', contest: false, table: TABLE, rng: seeded(3), onLeave() {}, onAgain() {} });
        assert.equal(main().querySelectorAll('.snpc-fish-lure').length, 3);
        [...main().querySelectorAll('.snpc-fish-lure')][2].click();
        assert.ok([...main().querySelectorAll('.snpc-fish-lure')][2].classList.contains('is-chosen'));
        const first = fishOnce(h, 0.9);
        assert.equal(first.spot, 'deep', 'a strong cast lands in the deep water');
        assert.equal(first.lure, 'fly');
        const second = fishOnce(h, 0.2);
        assert.equal(second.spot, 'shallows');
        fishOnce(h, 0.55);
        const landed = [first, second].filter(c => c.result?.caught).length;
        assert.ok(landed >= 1, 'at least one fish landed');
        t.key('Space', { target: t.document.body });
        t.advance(800);
        const card = main().querySelector('.snpc-act-result');
        assert.ok(card);
        assert.match(card.textContent, /New in your fish journal/);
        assert.ok(Object.keys(fishJournal()).length >= 1);
    });
}

const TEAS = [{ name: 'Matcha', mark: null }, { name: 'Sencha', mark: null }];
function openTea() {
    return runTea(win, { partner: 'Mira', label: 'Tea Time', preset: activePreset(), teas: TEAS, snacks: [{ name: 'Mochi', mark: null }], bringItems: [], deal: null, onLeave() {}, onAgain() {} });
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: matcha is steeped, poured to the line by tilting, and whisked`, async () => {
        t.setDevice(device);
        openTea();
        main().querySelector('[data-spot="Matcha"]').click();
        main().querySelector('[data-spot="teaset"]').click();
        // Stop the steeping in the green.
        for (let i = 0; i < 400 && !main().querySelector('.snpc-tea-pour:not([hidden])'); i++) {
            t.advance(50);
            const lvl = parseFloat(main().querySelector('.snpc-act-steeplevel').style.width) / 100;
            const band = main().querySelector('.snpc-act-steepband');
            const lo = parseFloat(band.style.left) / 100;
            const hi = lo + parseFloat(band.style.width) / 100;
            if (lvl > (lo + hi) / 2) t.button(main(), 'Pour now').click();
        }
        assert.equal(main().querySelector('.snpc-tea-pour').hidden, false, 'the pour starts');
        const cup = main().querySelector('.snpc-tea-cup');
        const fill = () => parseFloat(main().querySelector('.snpc-tea-cupfill').style.height || '0') / 100;
        if (device === 'phone') {
            cup.__rect = { left: 0, top: 0, width: 120, height: 110 };
            t.fire(cup, 'pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 10 });
            t.fire(cup, 'pointermove', { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 80 });
            for (let i = 0; i < 400 && fill() < 0.76; i++) t.advance(16);
            t.fire(cup, 'pointerup', { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 80 });
        } else {
            t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' });
            for (let i = 0; i < 400 && fill() < 0.76; i++) t.advance(16);
            t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' });
        }
        t.advance(300);
        t.button(main(), 'That is enough').click();
        assert.ok(fill() > 0.7 && fill() < 0.9, `filled to the line (${fill()})`);
        assert.equal(main().querySelector('.snpc-tea-whisk').hidden, false, 'matcha is whisked next');
        const bowl = main().querySelector('.snpc-tea-bowl');
        bowl.__rect = { left: 0, top: 0, width: 160, height: 90 };
        if (device === 'phone') t.fire(bowl, 'pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 40, clientY: 40 });
        for (let i = 0; i < 40 && !main().querySelector('.snpc-tea-whisk').hidden; i++) {
            if (device === 'phone') t.fire(bowl, 'pointermove', { pointerId: 1, pointerType: 'touch', clientX: i % 2 ? 40 : 120, clientY: 40 });
            else t.key(i % 2 ? 'ArrowLeft' : 'ArrowRight', { target: t.document.body });
            t.advance(200);
        }
        assert.equal(main().querySelector('.snpc-tea-whisk').hidden, true, 'the whisking ends');
        assert.match(main().querySelector('.snpc-act-hosthint').textContent, /frothy|frothed/);
        t.button(main(), 'Offer it').click();
        t.button(main(), 'Finish').click();
        assert.ok(main().querySelector('.snpc-act-result'));
    });
}

test('a tea that is not matcha is poured but not whisked', async () => {
    t.setDevice('desktop');
    openTea();
    main().querySelector('[data-spot="Sencha"]').click();
    main().querySelector('[data-spot="teaset"]').click();
    t.advance(1500);
    t.button(main(), 'Pour now').click();
    t.button(main(), 'That is enough').click();
    assert.equal(main().querySelector('.snpc-tea-whisk').hidden, true);
    assert.equal(t.button(main(), 'Offer it').disabled, false);
    main().replaceChildren();
});

test('redraw: leaving mid-pour or mid-cast stops the screen and lets go of its keys', async () => {
    t.setDevice('desktop');
    const before = await baseline(t);
    openTea();
    main().querySelector('[data-spot="Sencha"]').click();
    main().querySelector('[data-spot="teaset"]').click();
    t.advance(800);
    t.button(main(), 'Pour now').click();
    t.advance(200);
    main().replaceChildren();
    let left = await leftovers(t, before);
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
    const h = runFish(win, { partner: '', label: 'Fishing', difficulty: 'easy', contest: false, table: TABLE, rng: seeded(1), onLeave() {}, onAgain() {} });
    t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' });
    t.advance(500);
    t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' });
    assert.ok(h.cast());
    win.close();
    t.advance(500);
    win.open();
    win.setView('play');
    main().replaceChildren();
    left = await leftovers(t, before);
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
});

test('desktop: a quick tap of the action key casts at once, as before, and the "what to do" box follows the cast', async () => {
    t.setDevice('desktop');
    const { activitySettings } = await t.load('modules/activities/activities-runtime.js');
    activitySettings().actionKey = 'KeyA';
    const h = runFish(win, { partner: '', label: 'Fishing', difficulty: 'easy', contest: false, table: TABLE, rng: seeded(3), onLeave() {}, onAgain() {} });
    const guide = () => main().querySelector('.snpc-act-guide-text').textContent;
    assert.match(guide(), /Tap the big button \(or A or Space\) to cast/);
    t.fire(t.document.body, 'keydown', { code: 'KeyA', key: 'a' });
    t.advance(60);
    t.fire(t.document.body, 'keyup', { code: 'KeyA', key: 'a' });
    const cast = h.cast();
    assert.ok(cast, 'a tap of A casts straight away');
    assert.equal(cast.spot, 'reeds', 'the first quick cast goes to the reeds');
    assert.match(guide(), /Wait/);
    for (let i = 0; i < 1000 && cast.phase === 'wait'; i++) t.advance(20);
    assert.match(guide(), /A bite! Press/);
    t.fire(t.document.body, 'keydown', { code: 'KeyA', key: 'a' });
    assert.equal(cast.phase, 'reel', 'A hooks the fish');
    assert.match(guide(), /Keep the white cursor on the fish/);
    const before = cast.reel.cursor;
    t.advance(300);
    assert.ok(cast.reel.cursor > before, 'holding A reels the cursor up');
    t.fire(t.document.body, 'keyup', { code: 'KeyA', key: 'a' });
    main().replaceChildren();
    t.advance(50);
});

test('desktop: a mouse button set as the action key still works over the pond', async () => {
    t.setDevice('desktop');
    const { activitySettings } = await t.load('modules/activities/activities-runtime.js');
    activitySettings().actionKey = 'Mouse2';
    const h = runFish(win, { partner: '', label: 'Fishing', difficulty: 'easy', contest: false, table: TABLE, rng: seeded(3), onLeave() {}, onAgain() {} });
    const pond = main().querySelector('.snpc-act-pond');
    const ev = t.fire(pond, 'pointerdown', { pointerId: 3, pointerType: 'mouse', button: 2, clientX: 50, clientY: 50 });
    assert.equal(ev.defaultPrevented, false, 'the pond leaves the right button alone');
    t.fire(pond, 'mousedown', { button: 2, clientX: 50, clientY: 50 });
    t.advance(60);
    t.fire(pond, 'mouseup', { button: 2, clientX: 50, clientY: 50 });
    assert.ok(h.cast(), 'the right click over the pond cast the line');
    activitySettings().actionKey = 'KeyA';
    main().replaceChildren();
    t.advance(50);
});
