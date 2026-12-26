import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });
const win = await openWindow(t);
const { runCraft } = await t.load('modules/activities/games/craft-ui.js');
const { normalizeCraft } = await t.load('src/craft/craft-core.js');
const { GENERIC_CRAFTS } = await t.load('src/activity-craft-data.js');
const { BUILT_IN_PRESETS } = await t.load('src/activity-presets.js');
const main = () => win.main;
const press = (text, root = main()) => { const b = t.button(root, text); assert.ok(b, `a "${text}" button (have: ${t.buttons(root).join(' | ')})`); b.click(); };
const chipOf = (name) => [...main().querySelectorAll('.snpc-act-shelf .snpc-act-chip')].find(c => c.textContent.includes(name));

/** Fills the recipe's empty slots from the shelf, as a player taps chips, until Start can be pressed. */
function fillSlots() {
    const start = () => [...main().querySelectorAll('.snpc-act-stickyrow button')][0];
    // Each chip goes in the first empty slot that takes it, so trying the chips in turn fills every slot.
    for (let i = 0; i < 12 && start().disabled; i++) {
        const chips = [...main().querySelectorAll('.snpc-act-shelf .snpc-act-chip')].filter(c => !c.disabled);
        if (!chips[i % Math.max(1, chips.length)]) break;
        chips[i % chips.length].click();
    }
    return start();
}

function open(craftData) {
    const calls = { leave: 0, again: 0 };
    runCraft(win, { partner: '', label: craftData.label, craft: normalizeCraft(craftData), difficulty: 'normal', assist: false, tier: 0, pack: null, onLeave: () => calls.leave++, onAgain: () => calls.again++ });
    return calls;
}

/** Plays the prep taps (any quality) and then waits each hands-on step out, pressing Go! as each one is introduced. */
function playThrough(limit = 400) {
    const titles = [];
    for (let i = 0; i < limit && !main().querySelector('.snpc-act-result'); i++) {
        const big = main().querySelector('.snpc-act-bigtap');
        const go = t.button(main(), 'Go!');
        const h = main().querySelector('h3');
        if (go && !go.disabled) { titles.push(h?.textContent || ''); go.click(); t.advance(50); continue; }
        if (big) { t.advance(300); if (t.device === 'phone') t.tap(big, { hold: 5 }); else t.key('Space'); t.advance(500); continue; }
        t.advance(500);
    }
    return titles;
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: an experiment finds a hidden alchemy recipe, which is then made with hands-on steps`, async () => {
        t.setDevice(device);
        // A fresh chat each time: nothing found yet.
        delete globalThis.__ctx.chatMetadata.sillynpc_activities;
        open(GENERIC_CRAFTS.alchemy);
        press('Experiment');
        chipOf('Fire Pepper').click();
        chipOf('Honey').click();
        press('Try it');
        assert.match(main().textContent, /You found a new recipe: Fire Breath Tonic/);
        assert.ok([...main().querySelectorAll('.snpc-act-recipe.is-found')].some(b => b.textContent.includes('Fire Breath Tonic')));
        assert.match(main().querySelector('.snpc-craft-book').textContent, /Fire Breath Tonic/);
        press('Brew');
        const titles = playThrough();
        assert.deepEqual(titles, ['Stir the cauldron', 'Fill the vial', 'Keep it simmering', 'Seal the vial'], 'the four steps in order, each once');
        assert.ok(main().querySelector('.snpc-act-result'), 'it ends on a result card');
        assert.equal(main().querySelectorAll('.snpc-act-result').length, 1);
    });
}

test('the found recipe stays found the next time the craft opens', async () => {
    t.setDevice('desktop');
    open(GENERIC_CRAFTS.alchemy);
    assert.ok([...main().querySelectorAll('.snpc-act-recipe')].some(b => b.textContent.includes('Fire Breath Tonic')));
    assert.match(main().querySelector('.snpc-craft-book').textContent, /1 recipe|Not found yet/);
    main().replaceChildren();
});

test('an experiment that makes nothing gives a hint and uses nothing up', async () => {
    open(GENERIC_CRAFTS.alchemy);
    press('Experiment');
    chipOf('Spring Water').click();
    press('Try it');
    assert.match(main().querySelector('.snpc-craft-notice').textContent, /(Nothing comes of it|almost takes|belongs)/);
    main().replaceChildren();
});

for (const [id, data, steps] of [
    ['smithing', GENERIC_CRAFTS.smithing, ['Hammer the glowing spots', 'Grind the edge', 'Fill the quench tub']],
    ['gadgetry', { ...BUILT_IN_PRESETS.bleach.crafts.gadgetry, play: 'steps' }, ['Seat the parts', 'Wire the circuit', 'Tune the charge', 'Seal the casing']],
]) {
    test(`${id}: the first recipe is played with its hands-on steps on a phone`, async () => {
        t.setDevice('phone');
        open(data);
        main().querySelector('.snpc-act-recipe').click();
        const start = fillSlots();
        assert.equal(start.disabled, false, 'the starter materials fill the first recipe');
        start.click();
        const titles = playThrough(600);
        assert.deepEqual(titles, steps);
        assert.ok(main().querySelector('.snpc-act-result'));
    });
}

test('redraw: closing mid-step stops the craft; leaving mid-step lets go of every listener', async () => {
    t.setDevice('desktop');
    const before = await baseline(t);
    open(GENERIC_CRAFTS.alchemy);
    main().querySelector('.snpc-act-recipe').click();
    fillSlots().click();
    for (let i = 0; i < 30 && !t.button(main(), 'Go!'); i++) { t.advance(300); t.key('Space'); t.advance(500); }
    t.advance(700);
    press('Go!');
    t.advance(500);
    win.close();
    t.advance(1000);
    let left = (await leftovers(t, before));
    assert.equal(left.frames, 0, 'no frame after closing');
    win.open();
    win.setView('play');
    open(GENERIC_CRAFTS.alchemy);
    assert.equal(main().querySelectorAll('.snpc-act-craft').length, 1, 'one craft screen after reopening');
    main().replaceChildren();
    t.advance(200);
    left = (await leftovers(t, before));
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
});

/** The bench the screen made, and the end of every step: how each is played is in bench.ui.mjs. */
function openBench(id, partner = '', more = {}) {
    let bench = null; const calls = { leave: 0, again: 0 };
    runCraft(win, { partner, label: id, activityId: id, craft: normalizeCraft(BUILT_IN_PRESETS.bleach.crafts[id]), difficulty: 'normal', assist: false, tier: 0, partnerTier: 4, partnerFeedback: {}, pack: null, onBench: b => { bench = b; }, onLeave: () => calls.leave++, onAgain: () => { calls.again++; }, ...more });
    main().querySelector('.snpc-act-recipe').click();
    fillSlots().click();
    return { calls, get bench() { return bench; } };
}
function finishBench(bench, score = 0.95) { for (let i = 0; i < 400 && !main().querySelector('.snpc-act-result'); i++) { if (bench.state.play && bench.state.wait <= 0) bench.state.b.done(score); t.advance(400); } }
for (const id of ['gigai', 'sealing', 'sewing', 'gadgetry']) for (const device of ['desktop', 'phone']) {
    test(`${id} on a ${device}: opens on the workbench, never on a timing bar or an empty screen, and ends with the thing made`, () => {
        t.setDevice(device);
        const run = openBench(id);
        assert.equal(main().querySelectorAll('canvas.snpc-bench').length, 1);
        assert.equal(main().querySelector('.snpc-act-meter, .snpc-mech-stage'), null);
        assert.ok(main().querySelector('.snpc-act-guide-how').textContent.length > 20, 'says what to do');
        finishBench(run.bench);
        assert.match(main().querySelector('.snpc-act-result').textContent, /Perfect|Good/);
        assert.equal(main().querySelector('canvas'), null);
        assert.equal(main().querySelector('.is-bench'), null);
        press('Craft again'); assert.equal(run.calls.again, 1);
    });
}
test('with a partner they lend a hand first, then the workbench', () => {
    t.setDevice('desktop');
    const run = openBench('sealing', 'Mira');
    assert.match(main().textContent, /Mira lends a hand/);
    t.advance(1000); press('Praise'); t.advance(1000);
    assert.equal(main().querySelectorAll('canvas.snpc-bench').length, 1);
    finishBench(run.bench); assert.ok(main().querySelector('.snpc-act-result'));
});
test('the workbench: closing, reopening and starting again leave nothing running and nothing twice', async () => {
    t.setDevice('desktop'); main().replaceChildren();
    const before = await baseline(t);
    for (const id of ['gigai', 'sealing', 'sewing', 'gadgetry']) {
        const run = openBench(id); t.advance(600); t.key('Space'); t.advance(300);
        win.close(); const at = run.bench.state.b.time; t.advance(2000); assert.equal(run.bench.state.b.time, at, 'it waits while the window is closed');
        win.open(); win.setView('play'); t.advance(300); assert.ok(run.bench.state.b.time > at, 'and goes on');
        const next = openBench(id); await new Promise(r => queueMicrotask(r)); t.advance(100);
        assert.equal(main().querySelectorAll('canvas').length, 1); assert.ok(run.bench.state.stopped, 'the old one has stopped'); assert.ok(!next.bench.state.stopped);
        main().replaceChildren();
        const left = await leftovers(t, before); assert.equal(left.frames, 0); assert.equal(left.listeners, 0, JSON.stringify(left.by));
    }
});
test('the chosen recipe can be changed, also where only it is shown', () => {
    openBench('sewing'); main().replaceChildren();
    runCraft(win, { partner: '', label: 'Sewing', craft: normalizeCraft(BUILT_IN_PRESETS.bleach.crafts.sewing), difficulty: 'normal', assist: false, tier: 0, pack: null, onLeave() {}, onAgain() {} });
    main().querySelector('.snpc-act-recipe').click(); assert.ok(main().querySelector('.is-picked'));
    press('Choose another recipe'); assert.equal(main().querySelector('.is-picked, .is-chosen'), null); assert.ok(main().querySelectorAll('.snpc-act-recipe').length > 3);
    main().replaceChildren();
});

const R = await t.load('modules/activities/activities-runtime.js');
const INV = await t.load('src/inventory.js');
const { getSettings } = await t.load('src/settings.js');
/** The player's pack as "name xqty: note". */
const pack = () => (INV.getInventory(INV.playerName())?.items || []).map(i => `${i.name} x${i.qty || 1}: ${i.note || ''}`).sort();
const emptyPack = () => { for (const i of [...(INV.getInventory(INV.playerName())?.items || [])]) INV.takeItemFor(INV.playerName(), i.name, 999); };
for (const id of ['gigai', 'sealing', 'sewing', 'gadgetry']) test(`${id}: what is made goes into the Inventory, all of it, and a failed one leaves its own item`, () => {
    t.setDevice('desktop'); Object.assign(R.activitySettings(), { itemsOn: true }); INV.inventorySettings().enabled = true; getSettings().enabled = true; assert.ok(R.inventoryActive());
    const first = normalizeCraft(BUILT_IN_PRESETS.bleach.crafts[id]).recipes[0];
    for (const [score, grade] of [[1, 'perfect'], [0, 'failed']]) {
        emptyPack(); assert.deepEqual(pack(), []);
        finishBench(openBench(id, '', { tier: 5 }).bench, score);
        const out = first.outputs[grade]; assert.deepEqual(pack(), [`${out.name} x${out.qty}: ${out.note}`], `${grade}: ${main().querySelector('.snpc-act-grade').textContent}`);
        assert.match(main().textContent, new RegExp(`You received ${out.qty > 1 ? `${out.qty} x ` : ''}${out.name}`));
        assert.equal(out.qty, grade === 'perfect' && id !== 'gigai' ? 2 : 1);
    }
    emptyPack(); main().replaceChildren();
});
test('with the Inventory on, better materials come from the pack and are used up; a craft never eats what it made', () => {
    emptyPack(); INV.giveItemFor(INV.playerName(), { name: 'Wool Cloth', qty: 2 });
    let bench = null; runCraft(win, { partner: '', label: 'Sewing', activityId: 'sewing', craft: normalizeCraft(BUILT_IN_PRESETS.bleach.crafts.sewing), difficulty: 'normal', assist: false, tier: 0, pack: R.packItems(), onBench: b => { bench = b; }, onLeave() {}, onAgain() {} });
    main().querySelector('.snpc-act-recipe').click(); chipOf('Wool Cloth').click(); chipOf('Plain Thread').click(); fillSlots().click(); finishBench(bench, 0.8);
    assert.ok(pack().some(x => x.startsWith('Wool Cloth x1')), pack().join()); assert.ok(pack().some(x => x.startsWith('Cloth Pouch')), pack().join());
    emptyPack(); main().replaceChildren();
});
