import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup } from './harness.mjs';

/*
 * The Library and the pages Modules and World Management were split into: one search over every list, who has a thing and giving it, what is
 * typed surviving, a page for every button of the menu, and the wiki one step at a time.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const access = await t.load('src/combat-access.js');
const { renderLibraryView, openLibrary } = await t.load('src/ui-library.js');
const { MODULES, renderModulePage, renderVoicesView, buildSharedContext } = await t.load('src/ui-modules.js');
const { buildWikiReader } = await t.load('src/ui-wiki-read.js');
t.window.confirm = globalThis.confirm = () => true;
const settle = async () => { for (let i = 0; i < 6; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(60); } };
const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
const pick = async (s, v) => { assert.ok(s?.isConnected, 'the list is there'); s.value = v; t.fire(s, 'change'); await settle(); };
const typeIn = async (box, words) => { box.value = words; t.fire(box, 'input'); await settle(); };

const [ilsa, corvin] = [{ id: 'c-ilsa', name: 'Ilsa' }, { id: 'c-corvin', name: 'Corvin' }];
getSettings().characters = [ilsa, corvin];
access.setCombatEnabled(true);
access.setActiveCombatType('fe');
const type = () => access.activeCombatType();
const show = async () => { d.body.replaceChildren(); const v = d.createElement('div'); d.body.append(v); renderLibraryView(v); await settle(); return v; };
const stepId = () => type().abilities.find(a => a.label === 'Zephyr step').id;
const withWords = (root, sel, words) => [...root.querySelectorAll(sel)].find(x => x.textContent.includes(words));
const chips = (root) => [...root.querySelectorAll('.snpc-lib-chip-name')].map(x => x.textContent);

test('one search finds things of every kind, and a press opens the thing itself', async () => {
    access.saveArmouryItem(type().id, { name: 'Zephyrine', kind: access.gearFor(type()).kinds[0].id });
    access.addGenericClassFor(type().id, { name: 'Zephyr crab' });
    access.saveUserAbility(type().id, { id: 'zephyr-step', label: 'Zephyr step', kind: 'active', category: 'Wind' });
    const v = await show();
    const box = v.querySelector('.snpc-lib-find');
    await typeIn(box, 'zephyr');
    assert.ok(box.isConnected, 'the box was not drawn again');
    assert.deepEqual([...v.querySelectorAll('.snpc-lib-result .snpc-idb-tag')].map(x => x.textContent).sort(), ['Enemy', 'Technique', 'Weapon']);
    await press(withWords(v, '.snpc-lib-result', 'Zephyrine'));
    assert.equal(v.querySelector('.sillynpc-charview-tab.active').textContent, 'Weapons');
    assert.ok(withWords(v, '.snpc-lib-weapon[open]', 'Zephyrine'), 'its row is open');
});

test('a technique: who has it, giving it, taking it, and nothing typed is lost', async () => {
    openLibrary('techniques', stepId());
    const v = await show();
    const form = () => v.querySelector('.snpc-aed-form');
    const desc = form().querySelector('textarea');
    desc.value = 'Half written';
    await pick(v.querySelector('.snpc-lib-give'), ilsa.id);
    assert.deepEqual(chips(v), ['Ilsa']);
    assert.deepEqual(ilsa.combat.types[type().dataKey].abilities, [stepId()]);
    assert.equal(form().querySelector('textarea').value, 'Half written');
    await press(v.querySelector('.snpc-lib-chip-off'));
    assert.deepEqual(chips(v), []);
    assert.deepEqual(ilsa.combat.types[type().dataKey].abilities, []);
    assert.match(form().textContent, /More fields \(\d+\)/);
});

test('a technique beyond the limit is refused and nothing changes', async () => {
    const five = type().abilities.filter(a => a.id !== stepId()).slice(0, 5).map(a => a.id);
    ilsa.combat.types[type().dataKey].abilities = [...five];
    openLibrary('techniques', stepId());
    const v = await show();
    await pick(v.querySelector('.snpc-lib-give'), ilsa.id);
    assert.deepEqual(ilsa.combat.types[type().dataKey].abilities, five);
    assert.deepEqual(chips(v), []);
});

test('a weapon: given as a copy, changed and deleted without touching theirs', async () => {
    const mine = () => access.armoury(type().id).find(w => w.name === 'Zephyrine');
    openLibrary('weapons', mine().id);
    const v = await show();
    const open = () => withWords(v, '.snpc-lib-weapon[open]', 'Zephyrine');
globalThis.toastr.info = (m) => console.log('TOAST', m);
    await pick(open().querySelector('.snpc-lib-give'), corvin.id);
    assert.deepEqual(chips(open()), ['Corvin']);
    const items = () => corvin.combat.types[type().dataKey].gear.items.map(i => i.name);
    assert.deepEqual(items(), ['Zephyrine']);
    await press(withWords(open(), 'button', 'Delete'));
    assert.equal(mine(), undefined);
    assert.deepEqual(items(), ['Zephyrine']);
});

test('every button of the menu has its page, and each page of Play draws once', async () => {
    const html = readFileSync(new URL('../../manage.html', import.meta.url), 'utf8');
    const tabs = [...html.matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]).sort();
    const panels = [...html.matchAll(/data-panel="([^"]+)"/g)].map(m => m[1]).sort();
    assert.deepEqual(tabs, panels);
    for (const id of ['phone', 'games', 'combat', 'activities', 'scene', 'voices', 'rules', 'library', 'wiki']) assert.ok(tabs.includes(id), id);
    for (const mod of MODULES) {
        const v = d.createElement('div'); d.body.append(v);
        for (let i = 0; i < 2; i++) { renderModulePage(v, mod.id); await settle(); }
        assert.deepEqual([...v.querySelectorAll('.sillynpc-section-title')].map(x => x.textContent), [mod.name]);
        v.remove();
    }
    const v = d.createElement('div'); d.body.append(v);
    renderVoicesView(v); renderVoicesView(v);
    assert.equal(v.querySelectorAll('.sillynpc-section-title').length, 1);
    assert.equal(buildSharedContext().querySelectorAll('input').length, 3);
});

test('a borrowed panel stays on its own page when another page is drawn', async () => {
    d.body.replaceChildren();
    const phone = d.createElement('div'); phone.className = 'rph-settings'; d.body.append(phone);
    const a = d.createElement('div'); const b = d.createElement('div'); d.body.append(a, b);
    renderModulePage(a, 'phone'); renderModulePage(b, 'combat'); await settle();
    assert.ok(a.contains(phone));
    renderModulePage(a, 'phone'); await settle();
    assert.ok(a.contains(phone), 'and through a redraw');
    a.remove(); await settle();
    assert.ok(phone.isConnected, 'given back when the page goes');
});

test('the wiki goes one step at a time, and needs a wiki before the second', async () => {
    d.body.replaceChildren();
    const v = buildWikiReader(); d.body.append(v); await settle();
    const steps = [...v.querySelectorAll('.wk-wiki-steps button')];
    assert.deepEqual(steps.map(b => b.textContent), ['1. Wiki', '2. Rules', '3. Items', '4. Characters', '5. Add']);
    assert.deepEqual(steps.map(b => b.disabled), [false, true, true, true, true]);
    assert.equal(steps.filter(b => b.getAttribute('aria-current')).length, 1);
    assert.ok(withWords(v, '.wk-wiki-nav button', 'Next').disabled);
});
