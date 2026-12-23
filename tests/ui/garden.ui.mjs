import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runGarden } = await t.load('modules/activities/games/garden-ui.js');
const { activePreset, saveGarden } = await t.load('modules/activities/activities-runtime.js');
const { bedView, BED_COLS, BAND } = await t.load('src/activity-garden-bed-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const press = (text, root = main()) => { const b = t.button(root, text); assert.ok(b, `a "${text}" button (have: ${t.buttons(root).join(' | ')})`); b.click(); };

function open() {
    const calls = { leave: 0 };
    const g = runGarden(win, { partner: '', label: 'Gardening', preset: activePreset(), rng: seeded(6), onLeave: () => calls.leave++ });
    return { g, calls };
}

/** Moves the bed's cursor to a cell with the arrow keys. */
function cursorTo(s, cell) {
    for (let guard = 0; guard < 20 && s.cursor !== cell; guard++) {
        const [r, c] = [Math.floor(s.cursor / BED_COLS), s.cursor % BED_COLS];
        const [tr, tc] = [Math.floor(cell / BED_COLS), cell % BED_COLS];
        t.key(tc > c ? 'ArrowRight' : tc < c ? 'ArrowLeft' : tr > r ? 'ArrowDown' : 'ArrowUp', { target: t.document.body });
    }
}

/** Tends the open bed with the device's controls: keys on desktop, a finger on the phone. */
function tendBed(g) {
    const s = g.session();
    const bedEl = () => main().querySelector('.snpc-garden-bed');
    const xy = (cell) => [((cell % BED_COLS) + 0.5) / BED_COLS, (Math.floor(cell / BED_COLS) + 0.5) / 3];
    for (let guard = 0; guard < 200 && g.session() === s; guard++) {
        const v = bedView(s.bed);
        const job = v.cells.findIndex(c => c.pest || c.weed || c.leaf === 'brown' || c.debris);
        if (job >= 0) {
            if (t.device === 'phone') { t.button(main(), 'Hands').click(); t.tap(bedEl(), { x: xy(job)[0], y: xy(job)[1], hold: 20 }); }
            else { t.key('Digit2', { target: t.document.body }); cursorTo(s, job); t.key('Space', { target: t.document.body }); }
            t.advance(20);
            continue;
        }
        const dry = v.cells.findIndex(c => c.moisture < BAND[0] + 0.1);
        if (dry < 0) { t.advance(50); continue; }
        if (t.device === 'phone') { t.button(main(), 'Watering can').click(); t.tap(bedEl(), { x: xy(dry)[0], y: xy(dry)[1], hold: 420 }); }
        else { t.key('Digit1', { target: t.document.body }); cursorTo(s, dry); t.hold('Space', 420, { target: t.document.body }); }
    }
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: plant in a chosen bed, tend it hands on, and the care counts`, async () => {
        t.setDevice(device);
        saveGarden({ plots: [], next: 1 });
        const { g } = open();
        assert.equal(main().querySelectorAll('.snpc-act-plot').length, 6, 'six beds');
        const third = main().querySelector('.snpc-act-plot[data-bed="2"]');
        press('Plant something', third);
        const seed = [...main().querySelectorAll('.snpc-act-plot[data-bed="2"] button')][0];
        seed.click();
        const card = main().querySelector('.snpc-act-plot[data-bed="2"]');
        assert.ok(!card.classList.contains('is-empty'), 'planted in the bed that was picked');
        assert.match(card.textContent, /Today:/, 'the plot shows its need for today');
        press('Tend', card);
        assert.equal(main().querySelector('.snpc-garden-panel').hidden, false, 'the bed opens');
        assert.equal(main().querySelectorAll('.snpc-garden-cell').length, 15);
        tendBed(g);
        t.advance(100);
        assert.equal(g.session(), null, 'the session ended');
        assert.equal(main().querySelector('.snpc-garden-panel').hidden, true);
        assert.match(main().querySelector('.snpc-act-status').textContent, /(Perfect care|Well tended)/);
        assert.match(main().querySelector('.snpc-act-plot[data-bed="2"]').textContent, /Tended today/);
        press('Finish');
        assert.ok(main().querySelector('.snpc-act-result'));
    });
}

test('neighbours show on the cards: a flower helps the vegetable next to it', async () => {
    t.setDevice('desktop');
    saveGarden({ plots: [{ id: 'p1', seed: 'Daikon Seeds', produce: 'Daikon', kind: 'food', needs: 2, yield: 2, planted: 'old', tended: [], bed: 0 }, { id: 'p2', seed: 'Chrysanthemum Seeds', produce: 'Chrysanthemum', kind: 'plant', needs: 2, yield: 1, planted: 'old', tended: [], bed: 1 }], next: 3 });
    open();
    assert.match(main().querySelector('.snpc-act-plot[data-bed="0"]').textContent, /helped by the Chrysanthemum/i);
    assert.match(main().querySelector('.snpc-act-plot[data-bed="1"]').textContent, /helped by the Daikon/i);
    main().replaceChildren();
});

test('redraw: leaving or closing mid-tending stops the bed and lets go of its keys; turning the phone keeps one bed', async () => {
    t.setDevice('phone');
    const before = await baseline(t);
    saveGarden({ plots: [{ id: 'p1', seed: 'Daikon Seeds', produce: 'Daikon', kind: 'food', needs: 2, yield: 2, planted: 'old', tended: [], bed: 0 }], next: 2 });
    let { g } = open();
    press('Tend');
    t.advance(300);
    t.setDevice('phone', { width: 844, height: 390 });
    t.advance(50);
    assert.equal(main().querySelectorAll('.snpc-garden-bed').length, 1);
    assert.equal(main().querySelectorAll('.snpc-garden-cell').length, 15, 'the cells are not drawn twice');
    main().replaceChildren();
    t.advance(100);
    let left = (await leftovers(t, before));
    assert.equal(left.frames, 0, 'no frame keeps running after the garden is left');
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
    ({ g } = open());
    press('Tend');
    t.advance(300);
    win.close();
    t.advance(200);
    left = (await leftovers(t, before));
    assert.equal(left.frames, 0);
    win.open();
    win.setView('play');
    // A stray key after the window is gone and back must not move a bed that is no longer there.
    t.key('ArrowRight', { target: t.document.body });
    assert.equal(left.listeners <= 0 || (await leftovers(t, before)).listeners === 0, true);
    main().replaceChildren();
    t.advance(50);
    assert.equal((await leftovers(t, before)).listeners, 0);
    t.setDevice('desktop');
});

test('one tap on a weed pulls one weed', async () => {
    t.setDevice('phone');
    saveGarden({ plots: [{ id: 'p1', seed: 'Daikon Seeds', produce: 'Daikon', kind: 'food', needs: 2, yield: 2, planted: 'old', tended: [], bed: 0 }], next: 2 });
    const { g } = open();
    press('Tend');
    const s = g.session();
    const weed = s.bed.cells.findIndex(c => c.weed);
    t.button(main(), 'Hands').click();
    const bedEl = main().querySelector('.snpc-garden-bed');
    t.tap(bedEl, { x: ((weed % BED_COLS) + 0.5) / BED_COLS, y: (Math.floor(weed / BED_COLS) + 0.5) / 3, hold: 20 });
    t.advance(40);
    assert.equal(s.bed.counts.weedsPulled, 1);
    main().replaceChildren();
    t.advance(50);
    t.setDevice('desktop');
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: the "what to do" box always says the next step, and the bed waits for Start with a key to what each thing is`, async () => {
        t.setDevice(device);
        saveGarden({ plots: [], next: 1 });
        const { g } = open();
        const guide = () => main().querySelector('.snpc-act-guide-text').textContent;
        const how = () => main().querySelector('.snpc-act-guide-how').textContent;
        assert.match(guide(), /Plant something/);
        assert.equal(main().querySelector('.snpc-act-guide-steps li.is-now').textContent, 'Plant a seed');
        assert.ok(main().querySelector('.snpc-act-plot.is-empty.is-next'), 'the bed to plant in is lit');
        press('Plant something', main().querySelector('.snpc-act-plot[data-bed="0"]'));
        assert.match(guide(), /Pick a seed/);
        main().querySelector('.snpc-act-plot[data-bed="0"] button').click();
        assert.match(guide(), /Press Tend on the/);
        assert.equal(main().querySelector('.snpc-act-guide-steps li.is-now').textContent, 'Tend it once a day');
        assert.ok(main().querySelector('.snpc-act-plot[data-bed="0"].is-next'));
        press('Tend');
        const s = g.session();
        assert.ok(t.button(main(), 'Start tending'), 'a Start button');
        assert.match(guide(), /press Start tending/);
        assert.ok(main().querySelectorAll('.snpc-garden-legend-row').length >= 2, 'a key row for each job in the bed, and bugs');
        assert.ok(main().querySelector('.snpc-garden-legend-row.is-pests'));
        t.advance(3000);
        assert.equal(s.bed.t, 0, 'the clock waits for Start');
        assert.match(main().querySelector('.snpc-garden-timeleft').textContent, /seconds once you start/);
        press('Start tending');
        t.advance(500);
        assert.ok(s.bed.t > 0, 'the clock runs after Start');
        assert.match(main().querySelector('.snpc-garden-timeleft').textContent, /seconds left/);
        assert.ok(t.button(main(), 'Done tending'));
        // The line tells what the chosen tool does now, in the device's own words.
        s.tool = 'hand';
        s.bed.pests = [];
        t.advance(20);
        const handJob = s.bed.cells.some(c => c.weed || c.leaf === 'brown' || c.debris);
        if (handJob) {
            assert.match(guide(), /Clear the/);
            assert.match(how(), device === 'phone' ? /finger/ : /arrow keys/);
            assert.ok(main().querySelector('.snpc-garden-cell.is-job'), 'the cells to work on glow');
        }
        press('Done tending');
        assert.match(guide(), /Everything is tended for today|Press Tend/);
    });
}
