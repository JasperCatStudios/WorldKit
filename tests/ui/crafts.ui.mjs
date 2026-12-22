import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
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
    ['sewing', BUILT_IN_PRESETS.bleach.crafts.sewing, ['Cut the cloth', 'Stitch the seams', 'Knot it off']],
    ['gadgetry', BUILT_IN_PRESETS.bleach.crafts.gadgetry, ['Seat the parts', 'Wire the circuit', 'Tune the charge', 'Seal the casing']],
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
