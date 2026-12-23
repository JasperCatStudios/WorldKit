import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

/**
 * The "what to do" box: every activity keeps one highlighted line that says the next thing to do, and a second line that says how,
 * in the words of the device in hand (a finger on a phone, a mouse and keys on a computer). Screens are drawn and the box is read.
 */
const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runDrill } = await t.load('modules/activities/games/drill-ui.js');
const { normalizeDrill } = await t.load('src/activity-drill-core.js');
const { runCraft } = await t.load('modules/activities/games/craft-ui.js');
const { normalizeCraft } = await t.load('src/craft/craft-core.js');
const { GENERIC_CRAFTS } = await t.load('src/activity-craft-data.js');
const { runStudy } = await t.load('modules/activities/games/memory-ui.js');
const { runMeal } = await t.load('modules/activities/games/meal-ui.js');
const { runTea } = await t.load('modules/activities/games/tea-ui.js');
const { activePreset } = await t.load('modules/activities/activities-runtime.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const line = () => main().querySelector('.snpc-act-guide-text')?.textContent || '';
const how = () => main().querySelector('.snpc-act-guide-how')?.textContent || '';
const leave = () => { main().replaceChildren(); t.advance(50); };

for (const device of ['desktop', 'phone']) {
    test(`${device}: every drill move says what to do and how, and keeps saying it after a hit or a miss`, async () => {
        t.setDevice(device);
        const before = await baseline(t);
        for (const mech of ['target', 'popup', 'swipe', 'sigil', 'beat', 'track']) {
            runDrill(win, { partner: '', label: mech, drill: normalizeDrill({ id: `g-${mech}`, mechanic: mech, rounds: 4 }), difficulty: 'normal', rng: seeded(2), onLeave() {}, onAgain() {} });
            assert.ok(line().length > 10, `${mech} has a line`);
            if (device === 'phone') assert.match(how(), /tap|finger|swipe/i, `${mech} speaks of touch`);
            else assert.match(how(), /key|click|Space|mouse/i, `${mech} speaks of keys or the mouse`);
            const was = line();
            t.advance(4000);
            assert.equal(line(), was, `${mech}: the instruction stays while the drill runs`);
            leave();
        }
        const left = await leftovers(t, before);
        assert.equal(left.listeners, 0, JSON.stringify(left.by));
    });
}

test('crafts: the box walks through pick a recipe, fill the slots, then start', async () => {
    t.setDevice('phone');
    const craft = normalizeCraft(Object.values(GENERIC_CRAFTS)[0]);
    delete globalThis.__ctx?.chatMetadata?.sillynpc_activities;
    runCraft(win, { partner: '', label: craft.label, craft, difficulty: 'normal', assist: false, tier: 0, pack: null, onLeave() {}, onAgain() {} });
    assert.match(line(), /Pick a recipe/);
    assert.ok(!/^the /.test(main().querySelector('.snpc-act-setup, .snpc-act-note')?.textContent || ''), 'the place name starts with a capital');
    main().querySelector('.snpc-act-recipe').click();
    assert.match(line(), /Fill the .* slot|Press .* to begin/);
    for (let i = 0; i < 6 && /Fill the/.test(line()); i++) {
        const chip = [...main().querySelectorAll('.snpc-act-shelf .snpc-act-chip')].find(c => !c.disabled);
        if (!chip) break;
        chip.click();
    }
    assert.match(line(), /Press .* to begin|will not|cannot|too/i);
    assert.equal(main().querySelector('.snpc-act-guide-steps li.is-now') !== null, true);
    leave();
});

test('study against a partner: the box says whose turn it is', async () => {
    t.setDevice('desktop');
    runStudy(win, { partner: 'Mira', label: 'Study', pairs: 4, difficulty: 'normal', versus: true, partnerTier: 2, rng: seeded(5), onLeave() {}, onAgain() {} });
    assert.match(line(), /Your turn: find two/);
    assert.match(how(), /miss passes the turn to Mira/);
    leave();
    runStudy(win, { partner: '', label: 'Study', pairs: 4, difficulty: 'normal', rng: seeded(5), onLeave() {}, onAgain() {} });
    assert.match(line(), /Find two .* that match/);
    leave();
});

test('share a meal and tea time: the table says what to do in the same box, with how', async () => {
    t.setDevice('phone');
    runMeal(win, { partner: 'Mira', label: 'Share a meal', preset: activePreset(), recipe: { id: 'stew', name: 'Hearty Stew', needs: [], desc: '' }, grade: 'good', onLeave() {}, onAgain() {} });
    assert.match(line(), /Hearty Stew/);
    assert.match(how(), /tap it and then tap the spot/);
    leave();
    runTea(win, { partner: '', label: 'Tea Time', preset: activePreset(), teas: [{ name: 'Green Tea', mark: null }], snacks: [], bringItems: [], deal: null, onLeave() {}, onAgain() {} });
    assert.doesNotMatch(line(), /Welcome \./, 'no empty welcome when alone');
    assert.match(line(), /Choose a .* tin/);
    leave();
});
