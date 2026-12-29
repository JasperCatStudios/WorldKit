import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/* Who trains you is picked on the training's own screen, in every drill and training activity, and it is the same choice as "With" in the hub. */
const t = await setup({ device: 'desktop' });
globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) });
const { getSettings } = await t.load('src/settings.js');
getSettings().enabled = true;
getSettings().characters = [{ id: 'c1', name: 'Mira' }, { id: 'c2', name: 'Dedue' }];
const { activitySettings, activePreset } = await t.load('modules/activities/activities-runtime.js');
const { renderActivitiesButton } = await t.load('modules/activities/activities.js');
Object.assign(activitySettings(), { enabled: true, buttonShown: true });
globalThis.__ctx.characterId = 0;

const doc = t.document;
const change = (select, value) => { select.value = value; select.dispatchEvent(new t.window.Event('change', { bubbles: true })); };
const screen = () => doc.querySelector('.snpc-act-setup');
const teacher = () => screen()?.querySelector('.snpc-act-who select[data-chars]');
const list = (label) => screen().querySelector(`select[aria-label="${label}"]`);
function openTraining(label) {
    if (screen()) [...screen().querySelectorAll('button')].find(b => b.textContent === 'Back').click();
    const tab = [...doc.querySelectorAll('.snpc-act-hubtabs button')].find(b => /train/i.test(b.textContent)); tab.click();
    [...doc.querySelectorAll('.snpc-act-tiles button')].find(b => b.textContent.startsWith(label)).click();
}

test('every training activity has a list of who trains you, and keeps the rest of the screen as it was', () => {
    renderActivitiesButton();
    doc.querySelector('#snpc-activities-btn').click();
    const all = activePreset().activities.filter(a => a.tab === 'training' && !a.unsupported);
    assert.ok(all.length > 5);
    for (const a of all) {
        openTraining(a.label);
        assert.ok(teacher(), `${a.label} has the list`);
        const nobody = [...teacher().options].find(o => o.dataset.fixed).value;
        if (teacher().value !== nobody) change(teacher(), nobody);
        if (list('Difficulty')) change(list('Difficulty'), 'hard');
        change(teacher(), 'Dedue');
        assert.equal(teacher().value, 'Dedue', a.label);
        if (list('Difficulty')) assert.equal(list('Difficulty').value, 'hard', `${a.label} keeps the difficulty`);
        change(teacher(), nobody);
        assert.equal(teacher().value, nobody, `${a.label} can be done alone again`);
    }
});

test('the pick is the hub\'s own', () => {
    openTraining(activePreset().activities.find(a => a.tab === 'training' && a.kind === 'drill').label);
    change(teacher(), 'Mira');
    assert.match(screen().textContent, /Mira/);
    [...screen().querySelectorAll('button')].find(b => b.textContent === 'Back').click();
    assert.equal(doc.querySelector('select[aria-label="Spend time with"]').value, 'Mira');
});
