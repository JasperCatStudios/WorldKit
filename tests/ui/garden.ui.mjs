import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runGarden } = await t.load('modules/activities/games/garden-ui.js');
const { activePreset, saveGarden, gardenState } = await t.load('modules/activities/activities-runtime.js');
const { isTidy } = await t.load('src/activity-garden-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const press = (text, root = main()) => { const b = t.button(root, text); assert.ok(b && !b.hidden, `a "${text}" button (have: ${t.buttons(root).join(' | ')})`); b.click(); };
const hidden = (text) => { const b = t.button(main(), text); return !b || b.hidden; };
const status = () => main().querySelector('.snpc-act-status').textContent;
let now = 1e12;
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });
const open = (partner = '') => { const calls = { leave: 0 }; const g = runGarden(win, { partner, label: 'Gardening', preset: activePreset(), rng: seeded(6), nowMs: () => now, onLeave: () => calls.leave++ }); t.advance(50); return { g, calls }; };
const key = (code) => t.key(code, { target: t.document.body });
const plot = (bed, more = {}) => ({ id: `p${bed + 1}`, seed: 'Daikon Seeds', produce: 'Daikon', kind: 'food', needs: 2, yield: 2, planted: 'old', bed, streak: 0, best: 0, breaks: 0, last: null, ...more });

/** Cares for every plant with the keyboard. */
function careFor(g) {
    let sel = Math.min(...g.visit().pots.map(p => p.bed));
    const c = g.spot(2).y === g.spot(0).y ? 3 : 2;
    for (let guard = 0; guard < 400 && g.visit().started; guard++) {
        const p = g.visit().pots.find(q => !isTidy(q));
        if (!p) { t.advance(30); continue; }
        while (sel % c < p.bed % c) { key('ArrowRight'); sel++; } while (sel % c > p.bed % c) { key('ArrowLeft'); sel--; }
        while (sel < p.bed) { key('ArrowDown'); sel += c; } while (sel > p.bed) { key('ArrowUp'); sel -= c; }
        if (g.jobs(p)) { key('Space'); t.advance(20); } else t.hold('Space', 200, { target: t.document.body });
    }
}

/** The story on day n: the header of the newest message says so. */
const storyDay = (n) => { globalThis.__ctx.chat.splice(0, Infinity, { is_user: false, mes: `[ 🕰️ Time 08:00 AM | 🗓️ Sunday, February ${String(n).padStart(2, '0')}, 1182 | 📍 Garden ]` }); };

test('plant, care, come back tomorrow, three days in a row, harvest', async () => {
    t.setDevice('desktop'); saveGarden({ plots: [], next: 1 }); storyDay(1);
    let { g } = open();
    assert.ok(main().querySelectorAll('.snpc-garden-seeds button').length >= 2, 'an empty garden offers the seeds at once');
    main().querySelector('.snpc-garden-seeds button').click();
    main().querySelector('.snpc-garden-seeds button').click();
    assert.equal(gardenState().plots.length, 2);
    for (let n = 1; n <= 3; n++) {
        press('Care for 2 plants'); assert.ok(hidden('Finish'), 'no way out of the row while the clock runs'); careFor(g);
        assert.match(status(), /2 of 2 are happy/); t.advance(3000);
        assert.deepEqual(gardenState().plots.map(p => p.streak), [n, n]);
        if (n === 3) break;
        assert.ok(hidden('Care'), 'they rest'); assert.match(main().querySelector('.snpc-act-guide-text').textContent, /Come back tomorrow/); assert.match(main().querySelector('.snpc-garden-list').textContent, /come back tomorrow/);
        press('Finish'); assert.match(main().querySelector('.snpc-act-result').textContent, /want care again tomorrow/);
        now += 30 * 3600e3; ({ g } = open()); assert.ok(hidden('Care'), 'many hours later on the same day, still resting'); press('Back');
        storyDay(n + 1); ({ g } = open());
    }
    press('Harvest the'); press('Harvest the'); assert.equal(gardenState().plots.length, 0);
    press('Finish'); assert.match(main().querySelector('.snpc-act-result').textContent, /You harvested 4 x/);
    globalThis.__ctx.chat.length = 0;
});

test('phone: weeds are pulled with a finger, and an unfinished plant loses its streak', async () => {
    t.setDevice('phone'); saveGarden({ plots: [plot(0, { streak: 2, best: 2 })], next: 5 });
    const { g } = open(); press('Care for 1 plant');
    const root = main().querySelector('.snpc-garden'); const pot = g.visit().pots[0]; pot.weeds = [{ x: 0.6, s: 1, taps: 0 }]; pot.bugs = []; pot.dead = []; pot.wet = 0.1;
    const r = root.getBoundingClientRect(); const a = g.spot(0); const at = { x: (a.x + 0.6 * a.s) / r.width, y: a.y / r.height, hold: 20 };
    t.tap(root, at); assert.equal(pot.weeds.length, 1); t.tap(root, at); assert.equal(pot.weeds.length, 0, 'two taps pull it');
    press('Done'); assert.match(status(), /Streak lost: Daikon/); assert.equal(gardenState().plots[0].streak, 0);
    main().replaceChildren(); t.advance(50); t.setDevice('desktop');
});

test('redraw: leaving or closing in the middle lets go of everything, and nothing is drawn twice', async () => {
    const before = await baseline(t); const mess = () => saveGarden({ plots: [plot(0), plot(1)], next: 5 });
    mess(); open(); press('Care for 2'); t.advance(300); t.setDevice('phone', { width: 844, height: 390 }); t.advance(50); assert.equal(main().querySelectorAll('.snpc-garden').length, 1);
    main().replaceChildren(); t.advance(100); let left = await leftovers(t, before); assert.equal(left.frames, 0); assert.equal(left.listeners, 0, JSON.stringify(left.by));
    assert.equal(gardenState().plots[0].last, null, 'an unfinished visit costs nothing');
    const { calls } = open(); press('Back'); assert.equal(calls.leave, 1); main().replaceChildren(); t.advance(50); left = await leftovers(t, before); assert.equal(left.listeners, 0); assert.equal(left.frames, 0);
    open(); press('Care for 2'); win.close(); t.advance(200); win.open(); win.setView('play'); main().replaceChildren(); t.advance(50); left = await leftovers(t, before); assert.equal(left.frames, 0); assert.equal(left.listeners, 0, JSON.stringify(left.by)); t.setDevice('desktop');
});
