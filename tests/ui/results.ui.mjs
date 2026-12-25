/** What a result or a guide says has to match what happened: nothing "found", "happy", "learned" or paid that was not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow } from './harness.mjs';

const t = await setup({ device: 'desktop' });
Object.defineProperty(t.document, 'hidden', { value: false, configurable: true });
const win = await openWindow(t);
const R = await t.load('modules/activities/activities-runtime.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const access = await t.load('src/combat-access.js');
const { getSettings } = await t.load('src/settings.js');
const { giveSheet, starterSheet } = await t.load('src/combat-starter.js');
const { playerRecord } = await t.load('src/ui-starter-sheet.js');
const main = () => win.main;
const guide = () => main().querySelector('.snpc-act-guide-text').textContent;
const tick = async () => { for (let i = 0; i < 20; i++) await new Promise(r => queueMicrotask(r)); };

test('study: out of concentration, the guide does not say that every pair was found', async () => {
    const { runStudy } = await t.load('modules/activities/games/memory-ui.js');
    const { game: g } = runStudy(win, { partner: '', label: 'Study', pairs: 4, difficulty: 'normal', rng: seeded(5), onLeave() {}, onAgain() {} });
    const tiles = () => [...main().querySelectorAll('.snpc-act-tile')];
    for (let i = 0; i < 60 && !g.over; i++) {
        const wrong = g.tiles.findIndex((x, n) => n && x.symbol !== g.tiles[0].symbol);
        tiles()[0]?.click(); tiles()[wrong]?.click();
        if (g.over) break;
        t.advance(900);
    }
    assert.equal(g.over, true);
    assert.match(guide(), /concentration is gone/);
    assert.doesNotMatch(guide(), /All pairs/);
    t.advance(2000);
    main().replaceChildren();
});

test('garden: a visit that left a plant unhappy does not say that everyone is happy', async () => {
    const { runGarden } = await t.load('modules/activities/games/garden-ui.js');
    R.saveGarden({ plots: [{ id: 'p1', seed: 'Daikon Seeds', produce: 'Daikon', kind: 'food', needs: 2, yield: 2, planted: 'old', bed: 0, streak: 0, best: 0, breaks: 0, last: null }], next: 5 });
    const g = runGarden(win, { partner: '', label: 'Gardening', preset: R.activePreset(), rng: seeded(6), nowMs: () => 1e12, onLeave() {} });
    t.advance(50);
    t.button(main(), 'Care for 1 plant').click();
    g.visit().pots[0].wet = 0.05;
    t.button(main(), 'Done').click();
    t.advance(4000);
    assert.doesNotMatch(main().textContent, /Everyone is happy/);
    assert.match(guide(), /Come back later/);
    main().replaceChildren();
    t.advance(50);
});

test('an answer asked for in the last round does not land in the talk of the next one', async () => {
    const { runStudy } = await t.load('modules/activities/games/memory-ui.js');
    Object.assign(R.activitySettings(), { talkOn: true, talkLevel: 'lively', cannedLines: false });
    const waiting = [];
    globalThis.__ctx.generateRaw = globalThis.__ctx.generateRawData = () => new Promise(r => waiting.push(r));
    const open = () => runStudy(win, { partner: 'Mira', label: 'Study', pairs: 4, difficulty: 'normal', rng: seeded(5), onLeave() {}, onAgain() {} });
    open();
    win.root.querySelector('.snpc-act-field').value = 'Hello there.';
    win.root.querySelector('.snpc-act-send').click();
    await tick();
    const first = waiting.length;
    open();
    for (const r of waiting.splice(0, first)) r('A word about the last round.');
    await tick();
    assert.ok(first >= 1, 'the partner was asked');
    assert.doesNotMatch(JSON.stringify(win.talk()), /last round/);
    main().replaceChildren();
    Object.assign(R.activitySettings(), { talkOn: false, cannedLines: true });
});

test('the result lists the XP that was kept, both kinds, and who went up', async () => {
    access.setActiveCombatType('fe'); access.setCombatEnabled(true);
    Object.assign(R.activitySettings(), { xpOn: true, itemsOn: true });
    const type = access.activeCombatType();
    const subject = type.proficiencies[0];
    const settle = (rewards) => R.settleActivity({ activityId: 'study', label: 'Study', partner: '', subject: subject.id, summary: 'They studied.', rewards: { grade: 'good', ...rewards }, lines: [] });
    const bare = settle({ profXp: 10, levelXp: 5 });
    assert.ok(bare.some(l => /no combat sheet/.test(l)), JSON.stringify(bare));
    assert.ok(!bare.some(l => /Streak bonus|\+\d+ XP/.test(l)), 'nothing was kept, so nothing is promised');

    getSettings().characters = [{ id: 'me', name: 'You', isPersona: true }];
    giveSheet(playerRecord(), type, starterSheet(type, { level: 3 }));
    const some = settle({ profXp: 10, levelXp: 5 }).join(' ');
    assert.match(some, /\+\d+ XP in /);
    assert.match(some, /\+\d+ level XP/);
    const lots = settle({ profXp: 0, levelXp: 5000 }).join(' ');
    assert.match(lots, /You reached level \d+!/);
});

test('a taste you already knew is not learned again', async () => {
    const known = [{ cat: 'tea', value: 'Jasmine', side: 'likes' }];
    assert.equal(R.rememberTaste('Mira', known).length, 1);
    assert.equal(R.rememberTaste('Mira', known).length, 0);
});
