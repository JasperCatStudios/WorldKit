import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * The Apps tab of a character's page, on a phone: it is in the tab row, its Spark and Buzz switches are saved on the card,
 * Spark reads the switch (and an older card's adult tick), Buzz leaves out whoever it is off for, and your own page has
 * only the Spark switch.
 */
const t = await setup({ device: 'phone' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const { buildProfileTabs } = await t.load('src/ui-profile-tabs.js');
const { isSparkAdult } = await t.load('src/phone-spark.js');
const { appOn } = await t.load('src/character-apps-core.js');
Object.assign(getSettings(), { enabled: true });
Object.assign(globalThis.__ctx, { chatId: 'Lantern Nights', chat: [], chatMetadata: {} });

const cast = () => [{ id: 'c1', name: 'Oswin', category: 'Mill', aliases: [], images: [] }, { id: 'c2', name: 'Maribel', category: 'Inn', aliases: [], images: [], adult: true }];
let view;
const show = (card) => { view = d.createElement('div'); d.body.replaceChildren(view); view.append(buildProfileTabs(card)); };
const appsTab = () => [...view.querySelectorAll('.sillynpc-cv-tabrow .sillynpc-cv-tab')].find(b => b.dataset.tab === 'apps');
const row = (id) => view.querySelector(`.wk-apps-row[data-app="${id}"] input`);
const flip = (box) => { box.checked = !box.checked; t.fire(box, 'change'); };

test('on a phone the tab row has Apps, and it opens with a switch for Spark and for Buzz', () => {
    getSettings().characters = cast();
    const oswin = getSettings().characters[0];
    show(oswin);
    const tab = appsTab();
    assert.ok(tab, 'the Apps tab is there at phone width');
    assert.equal(tab.hidden, false);
    assert.equal(tab.disabled, false);
    assert.match(tab.textContent, /Apps/);
    t.tap(tab);
    assert.ok(appsTab().classList.contains('active'));
    assert.equal(row('spark').checked, false, 'Spark is off until switched on');
    assert.equal(row('buzz').checked, true, 'Buzz is on until switched off');
    assert.match(view.querySelector('.wk-apps-row[data-app="spark"]').textContent, /18 or over/);
});

test('the switches are kept on the card, and Spark goes by them', () => {
    getSettings().characters = cast();
    const [oswin, maribel] = getSettings().characters;
    show(oswin); t.tap(appsTab());
    assert.equal(isSparkAdult('Oswin'), false);
    flip(row('spark'));
    assert.equal(isSparkAdult('Oswin'), true);
    flip(row('buzz'));
    assert.deepEqual(oswin.apps, { spark: true, buzz: false });
    show(oswin);
    assert.ok(appsTab().classList.contains('active'), 'coming back finds the same tab');
    assert.equal(row('spark').checked, true);
    assert.equal(row('buzz').checked, false);
    show(maribel); t.tap(appsTab());
    assert.equal(row('spark').checked, true, 'an older card ticked as an adult is on Spark');
    flip(row('spark'));
    assert.equal(isSparkAdult('Maribel'), false);
    assert.equal(appOn(maribel, 'spark'), false);
    assert.equal('adult' in maribel, false);
});

test('your own page has only the Spark switch', () => {
    getSettings().characters = cast();
    show({ id: 'player', name: 'You', isPlayer: true, aliases: [], images: [] });
    t.tap(appsTab());
    assert.ok(row('spark'));
    assert.equal(row('buzz'), null);
});

test('it stays when the phone turns sideways', () => {
    getSettings().characters = cast();
    show(getSettings().characters[0]);
    t.setDevice('phone', { width: 844, height: 390 });
    assert.ok(appsTab());
    t.setDevice('phone', { width: 360, height: 740 });
    assert.ok(appsTab());
});
