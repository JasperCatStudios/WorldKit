import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runFishing } = await t.load('modules/activities/games/fishing-ui.js');
const { runTea } = await t.load('modules/activities/games/tea-ui.js');
const { activePreset, fishJournal, activitySettings } = await t.load('modules/activities/activities-runtime.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
Object.defineProperty(t.document, 'hidden', { value: false, configurable: true });
const main = () => win.main;
const TABLE = [{ name: 'Minnow', weight: 30, difficulty: 1, size: 1 }, { name: 'Perch', weight: 20, difficulty: 2, size: 2 }, { name: 'Pike', weight: 8, difficulty: 3, size: 5 }];
const fishing = (more = {}) => runFishing(win, { partner: '', label: 'Fishing', difficulty: 'easy', contest: false, table: TABLE, world: '', rodId: 'light', lineId: 'standard', bestKey: 'fish-easy', rng: seeded(3), onLeave() {}, onAgain() {}, ...more });

/** Five casts with the device's controls: the keys on desktop, the buttons on a phone. A steady hand: strike the bite, mind the line. */
function fishDay(h) {
    const pads = [...main().querySelectorAll('.snpc-pad')];
    const now = {};
    const put = (name, on) => {
        if (Boolean(now[name]) === on) return; now[name] = on;
        if (t.device === 'phone') t.fire(pads[{ left: 0, reel: 1, right: 2 }[name]], on ? 'pointerdown' : 'pointerup', { pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10 });
        else { const code = { left: 'ArrowLeft', reel: 'Space', right: 'ArrowRight' }[name]; t.fire(t.document.body, on ? 'keydown' : 'keyup', { code, key: code }); }
    };
    const r = h.run;
    for (let i = 0; i < 60000 && !main().querySelector('.snpc-act-result'); i++) {
        if (r.phase === 'aim') { put('left', false); put('right', false); put('reel', !(r.charging && r.power > 0.35 && r.chargeMs < 1300)); }
        else if (r.phase === 'wait') { const bite = r.pond.shadows.some(s => s.state === 'bite'); put('reel', bite); }
        else if (r.phase === 'fight') { const f = r.fight; put('reel', f.tension < 0.75 && f.mode !== 'warn' && f.mode !== 'lunge'); put('left', f.dir > 0); put('right', f.dir < 0); }
        else { put('reel', false); put('left', false); put('right', false); }
        t.advance(16);
    }
    for (const n of ['reel', 'left', 'right']) put(n, false);
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: five casts, the fish go in the journal, the score is kept and gear points add up`, async () => {
        t.setDevice(device);
        delete globalThis.__ctx.chatMetadata.sillynpc_activities;
        activitySettings().fishPoints = 0;
        const h = fishing();
        assert.match(main().querySelector('.snpc-act-guide-text').textContent, /Cast near a shadow/);
        assert.equal(main().querySelectorAll('.snpc-pad').length, 3);
        fishDay(h);
        assert.equal(h.run.results.length, 5);
        const card = main().querySelector('.snpc-act-result');
        assert.ok(card);
        assert.match(card.textContent, /New in your fish journal/);
        assert.ok(Object.keys(fishJournal()).length >= 1);
        assert.equal(activitySettings().fishPoints, h.run.score);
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
    const h = fishing();
    t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' });
    t.advance(500);
    t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' });
    t.advance(700);
    assert.equal(h.run.phase, 'wait');
    win.close();
    t.advance(500);
    win.open();
    win.setView('play');
    main().replaceChildren();
    left = await leftovers(t, before);
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
});
