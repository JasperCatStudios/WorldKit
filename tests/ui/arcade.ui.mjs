import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });
const win = await openWindow(t);
const { runArcade } = await t.load('modules/activities/games/arcade-ui.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const settle = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(150); } };
async function open(kind, more = {}) { const p = runArcade(win, { kind, partner: '', activityId: kind, label: kind, difficulty: 'easy', world: '', bestKey: `${kind}-plain-easy`, rng: seeded(3), onLeave() {}, onAgain() {}, ...more }); await settle(); return p; }
const result = () => main().querySelector('.snpc-act-result');

for (const device of ['desktop', 'phone']) {
    test(`${device}: a chain repeated by hand to the end`, async () => {
        t.setDevice(device); const h = await open('chain'); const signs = main().querySelectorAll('.snpc-chain-sign'); assert.equal(signs.length, 4);
        for (let i = 0; i < 20000 && !result(); i++) { const c = h.run; if (c.phase === 'say' && !c.over) { const n = c.order[c.at]; if (device === 'phone') t.fire(signs[n], 'pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 }); else t.key(`Digit${n + 1}`, { target: t.document.body }); } t.advance(33); }
        assert.ok(h.run.won, `${h.run.cleared} chains, ${h.run.lives} lives`); assert.match(result().textContent, /Word perfect/);
    });
    test(`${device}: dodging ends with a result`, async () => {
        t.setDevice(device); const h = await open('dodge');
        for (let i = 0; i < 6000 && !result(); i++) t.advance(33);
        assert.ok(h.run.over); assert.match(result().textContent, /seconds/);
    });
}
test('a quest: phone buttons are there, and holding one runs', async () => {
    t.setDevice('phone'); const h = await open('quest', { world: 'bleach' }); const pads = main().querySelectorAll('.snpc-pad'); assert.equal(pads.length, 4); assert.equal(pads[2].textContent, 'Flash step');
    const x = h.run.p.x; t.fire(pads[1], 'pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 }); t.advance(400); assert.ok(h.run.p.x > x + 1); t.fire(pads[1], 'pointerup', { pointerId: 1, pointerType: 'touch', button: 0 }); t.advance(600); const y = h.run.p.x; t.advance(300); assert.ok(Math.abs(h.run.p.x - y) < 0.2);
});
test('redraw: each game opened again and again, nothing doubles or stays behind', async () => {
    t.setDevice('desktop'); main().replaceChildren(); const before = await baseline(t);
    for (const kind of ['chain', 'dodge', 'quest']) for (let i = 0; i < 5; i++) { await open(kind); assert.equal(main().querySelectorAll('.snpc-fly').length, 1); t.advance(400); }
    main().replaceChildren(); const left = await leftovers(t, before); assert.equal(left.frames, 0); assert.equal(left.listeners, 0, JSON.stringify(left.by));
});
test('a tap that starts and ends between two frames still counts once', async () => {
    t.setDevice('phone'); const h = await open('quest', { world: 'bleach' }); const pads = main().querySelectorAll('.snpc-pad'); t.advance(300);
    t.fire(pads[2], 'pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 }); t.fire(pads[2], 'pointerup', { pointerId: 1, pointerType: 'touch', button: 0 }); const x = h.run.p.x; t.advance(120);
    assert.ok(h.run.p.x > x + 1, 'the flash step happened'); const y = h.run.p.x; t.advance(1500); assert.ok(h.run.p.x - y < 5, 'and only one');
});
test('the folded talk says Open chat, and Close chat when it is open', async () => {
    t.setDevice('phone'); const row = win.main.parentElement.querySelector('.snpc-act-partner'); const b = row.querySelector('.snpc-act-opentalk'); win.setPartner('Player', '', 'Playing alone'); win.setView('play');
    assert.equal(b.textContent, 'Open chat'); assert.ok(row.classList.contains('is-alone')); b.click(); assert.equal(b.textContent, 'Close chat'); assert.equal(b.getAttribute('aria-expanded'), 'true'); row.click(); assert.equal(b.textContent, 'Open chat');
    b.click(); win.setView('play'); assert.equal(b.textContent, 'Open chat', 'a new screen starts folded'); win.setPartner('Rukia', '', 'Easy'); assert.ok(!row.classList.contains('is-alone'));
});
