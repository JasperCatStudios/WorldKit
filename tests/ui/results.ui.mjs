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
    assert.match(guide(), /Come back tomorrow/);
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

/* What goes on the table from the pack is used up: one of it, once, at the end, and only while the inventory is on. */
const Inv = await t.load('src/inventory.js');
const { runTea } = await t.load('modules/activities/games/tea-ui.js');
const { runMeal } = await t.load('modules/activities/games/meal-ui.js');
const { PLACES } = await t.load('src/activity-meal-table-core.js');
const pack = (qty = 2) => {
    getSettings().enabled = true; Inv.inventorySettings().enabled = true; R.activitySettings().itemsOn = true;
    for (const i of R.packItems()) Inv.takeItemFor('You', i.name, i.qty);
    Inv.giveItemFor('You', { name: 'Pocket Watch', qty }); Inv.giveItemFor('You', { name: 'Hearty Stew', qty });
};
const count = (name) => R.packItems().find(i => i.name === name)?.qty || 0;
const push = (text) => { const b = t.button(main(), text); assert.ok(b, `${text} in ${t.buttons(main()).join('|')}`); b.click(); return b; };
function teaTo(stage, item) {
    main().replaceChildren();
    runTea(win, { partner: 'Mira', label: 'Tea Time', preset: R.activePreset(), teas: [{ name: 'Sencha', mark: null }], snacks: [{ name: 'Mochi', mark: null }], bringItems: R.bringChoices(), deal: null, onLeave() {}, onAgain() {} });
    const sel = main().querySelector('select');
    if (item) { sel.value = item; t.fire(sel, 'change'); }
    main().querySelector('[data-spot="Sencha"]').click();
    main().querySelector('[data-spot="teaset"]').click();
    t.advance(1500);
    push('Pour now'); push('That is enough');
    if (stage === 'made') return null;
    push('Offer it');
    return stage === 'offered' ? null : push('Finish');
}

test('tea: what you brought is used up once at the end, and the screen says so before', () => {
    pack(2);
    teaTo('offered', 'Pocket Watch');
    assert.match(main().textContent, /1 Pocket Watch will be used up when you press Finish/);
    assert.equal(count('Pocket Watch'), 2, 'not before the end');
    const finish = push('Finish');
    finish.click();
    assert.equal(count('Pocket Watch'), 1);
    assert.match(main().querySelector('.snpc-act-result').textContent, /Used up: Pocket Watch \(1 left\)/);
    teaTo('done', 'Pocket Watch');
    assert.equal(count('Pocket Watch'), 0, 'the next tea takes the last one');
});

test('tea: nothing goes when you leave early, change your mind for a plate, or have the inventory off', () => {
    pack(1);
    teaTo('made', 'Pocket Watch'); main().replaceChildren(); t.advance(3000);
    teaTo('offered', 'Pocket Watch'); win.close(); t.advance(3000); win.open(); win.setView('play');
    assert.equal(count('Pocket Watch'), 1, 'left before the end');
    teaTo('made', 'Pocket Watch'); main().querySelector('[data-spot="Mochi"]').click();
    assert.ok(![...main().querySelectorAll('.snpc-act-note')].some(n => !n.hidden && /used up/.test(n.textContent)));
    push('Offer it'); push('Finish');
    assert.equal(count('Pocket Watch'), 1, 'the plate was offered in its place');
    Inv.inventorySettings().enabled = false;
    teaTo('offered', 'Pocket Watch');
    assert.doesNotMatch(main().querySelector('.snpc-act-hostslot').textContent, /used up/);
    push('Finish');
    assert.ok(main().querySelector('.snpc-act-result'));
    assert.doesNotMatch(main().textContent, /Used up/);
    assert.equal(count('Pocket Watch'), 1, 'the inventory is off');
    Inv.inventorySettings().enabled = true;
});

test('a dish you share is used up once, when the meal is over; a ready made one costs nothing', () => {
    const eat = (uses, early = false) => {
        main().replaceChildren();
        runMeal(win, { partner: 'Mira', label: 'Share a meal', preset: R.activePreset(), recipe: { id: 'stew', name: 'Hearty Stew', needs: [], desc: '' }, grade: 'good', uses, onLeave() {}, onAgain() {} });
        assert.ok(PLACES.length);
        main().querySelector('.snpc-meal-item[data-item="dish"]').click(); main().querySelector('.snpc-meal-spot[data-place="plate"]').click();
        push('Serve it'); t.advance(500);
        if (early) { main().replaceChildren(); t.advance(200000); return ''; }
        const done = push('Finish'); done.click(); t.advance(200000);
        return main().querySelector('.snpc-act-result').textContent;
    };
    pack(2);
    eat('Hearty Stew', true);
    assert.equal(count('Hearty Stew'), 2, 'left before the end');
    assert.match(eat('Hearty Stew'), /Used up: Hearty Stew \(1 left\)/);
    assert.equal(count('Hearty Stew'), 1);
    assert.doesNotMatch(eat(''), /Used up/);
    assert.equal(count('Hearty Stew'), 1);
    eat('Hearty Stew');
    assert.doesNotMatch(eat('Hearty Stew'), /Used up/, 'none left: nothing is said to be taken');
    pack(2); Inv.inventorySettings().enabled = false;
    assert.doesNotMatch(eat('Hearty Stew'), /Used up/);
    assert.equal(count('Hearty Stew'), 2);
    Inv.inventorySettings().enabled = true;
});
