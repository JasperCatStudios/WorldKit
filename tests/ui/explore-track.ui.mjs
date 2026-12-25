import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * Where people are, for Explore: after a reply a short request (Internal States' own location rule, with the places of the maps)
 * reads where everybody is; the map puts them there, lists who is off its maps, and the story model is told the last known places.
 * Internal States leaves its own NPC LOCATIONS out meanwhile, and Cognition gets Explore's reading in their place.
 */
const t = await setup({ device: 'desktop' });
const wall = () => Array.from({ length: 24 }, () => '.'.repeat(24));
const saved = { maps: {}, away: {} };
globalThis.fetch = async (url) => {
    if (String(url).includes('worldkit-explore.json')) return { ok: true, status: 200, text: async () => JSON.stringify(saved) };
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
};
t.window.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: () => () => ({ addColorStop() {} }) }); };

const { getSettings } = await t.load('src/settings.js');
const scene = await t.load('src/scene-state.js');
const { initExplore, applyPlacesPrompt } = await t.load('modules/scene/explore.js');
const { trackPlaces } = await t.load('modules/scene/explore-track.js');
const dockMod = await t.load('modules/scene/explore-dock.js');
const states = await t.load('src/internal-states.js');
const { normalizePlace } = await t.load('src/explore-core.js');
const { PLACES_KEY } = await t.load('src/npc-locations-core.js');
const { eventSource } = await t.load('../../../events.js');

const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); for (let i = 0; i < 40; i++) await Promise.resolve(); };
const s = scene.sceneSettings();
getSettings().characters = [{ id: 'c1', name: 'Mira' }, { id: 'c2', name: 'Dedue' }, { id: 'c3', name: 'Annette' }];
s.locations.push({ id: 'courtyard', name: 'Courtyard', world: '', parentId: '', aliases: [], background: '' },
    { id: 'library', name: 'Library', world: '', parentId: '', aliases: [{ pattern: 'archives', isRegex: false }], background: '' });
Object.assign(saved, { maps: {
    courtyard: normalizePlace({ id: 'courtyard', name: 'Courtyard', rows: wall(), doors: [{ x: 20, y: 20, to: 'library' }], start: { x: 5, y: 20 } }),
    library: normalizePlace({ id: 'library', name: 'Library', rows: wall(), doors: [{ x: 12, y: 22, to: 'courtyard' }], start: { x: 12, y: 20 } }),
}, away: {} });
scene.setSceneEnabled(true);
s.explore.enabled = true;
initExplore();
await settle();

const asked = [];
const answer = '<details>\n<summary>👤 NPC LOCATIONS</summary>\n- <b>Mira</b> | Location: The archives, shelving old maps\n- <b>Dedue</b> | Location: Off this map, on the road to Duscur\n</details>';
globalThis.__ctx.generateRawData = async ({ prompt, systemPrompt }) => { asked.push({ prompt, systemPrompt }); return answer; };
globalThis.__ctx.chat = [{ name: 'You', is_user: true, mes: 'Where is everyone?' }, { name: 'Mira', is_user: false, mes: 'Mira heads for the archives. Dedue left for Duscur.', swipe_id: 0 }];

async function read(id, force = false) {
    const p = trackPlaces(id, { force });
    for (let i = 0; i < 20; i++) { t.advance(700); await settle(); }
    return p;
}

test("Internal States leaves its NPC LOCATIONS out while Explore tracks them, and keeps them otherwise", () => {
    assert.match(states.INTERNAL_STATES_SYSTEM, /👤 NPC LOCATIONS/, 'the built-in template still has them');
    assert.equal(states.statesHaveLocations(), false, 'Explore is on');
    s.explore.track = false;
    assert.equal(states.statesHaveLocations(), true, 'Explore without its tracking');
    s.explore.track = true;
    s.explore.enabled = false;
    assert.equal(states.statesHaveLocations(), true, 'Explore off');
    s.explore.enabled = true;
    getSettings().internalStatesLocations = false;
    s.explore.enabled = false;
    assert.equal(states.statesHaveLocations(), false, 'switched off by hand');
    s.explore.enabled = true;
    getSettings().internalStatesLocations = true;
});

test('a reply is read for where people are, on the Internal States rule, with the places of the maps', async () => {
    const text = await read(1);
    assert.equal(asked.length, 1);
    assert.match(String(asked[0].prompt), /PLACES:\n- Courtyard\n- Library \(also: archives\)\n- Off this map\n- Unknown/);
    assert.match(String(asked[0].prompt), /PEOPLE: (Mira|Dedue|Annette)(, (Mira|Dedue|Annette)){2}/);
    assert.equal(text, '- Mira | Location: The archives, shelving old maps\n- Dedue | Location: Off this map, on the road to Duscur');
    assert.equal(globalThis.__ctx.chat[1].extra[PLACES_KEY][0].text, text, 'kept on the reply, not in its text');
    assert.doesNotMatch(globalThis.__ctx.chat[1].mes, /Location/);
    await read(1);
    assert.equal(asked.length, 1, 'read once');
    s.explore.track = false;
    await read(1, true);
    assert.equal(asked.length, 1, 'nothing is read with the tracking off');
    s.explore.track = true;
});

test('Cognition gets Explore\'s reading in place of the NPC LOCATIONS', async () => {
    getSettings().internalStatesMode = 'manual';
    assert.match(states.statesTextOf(globalThis.__ctx.chat[1]), /NPC LOCATIONS \(Explore\)\n- Mira \| Location: The archives/);
    assert.match(await states.statesTextWhenReady(1), /NPC LOCATIONS \(Explore\)/);
    getSettings().internalStatesMode = 'after';
});

test('the map puts people where the story has them, and lists who is off its maps', async () => {
    await dockMod.openDock(); await settle(); t.advance(50); await settle();
    const dock = t.document.getElementById('worldkit-explore-dock');
    assert.ok(dock, 'the map is open');
    const placesBtn = [...dock.querySelectorAll('.wk-exp-bar button')].find(b => /Places/.test(b.textContent));
    placesBtn.click(); await settle();
    const cards = [...dock.querySelectorAll('.wk-exp-place')].map(b => b.textContent);
    assert.ok(cards.some(c => /^Library.*Mira/.test(c)), `Mira is in the Library: ${cards.join(' / ')}`);
    assert.ok(!cards.some(c => /^(Library|Courtyard).*Dedue/.test(c)), 'Dedue is in no place of the map');
    assert.ok(cards.some(c => /^Off these maps.*Dedue \(on the road to Duscur\)/.test(c)), `Dedue is off the maps: ${cards.join(' / ')}`);
    dockMod.closeDock();
});

test('the story model is told the last known places, and nothing while the tracking is off', () => {
    assert.match(applyPlacesPrompt(''), /^### WHERE PEOPLE ARE \(last known, tracked separately\)\n- Mira \| Location: The archives, shelving old maps\n- Dedue/);
    assert.equal(applyPlacesPrompt('swipe'), '', 'a swipe writes that reply again: what was read for it is not last known');
    s.explore.track = false;
    assert.equal(applyPlacesPrompt(''), '');
    s.explore.track = true;
});

test("the real Internal States template, without its locations, keeps every other section and stays well formed", async () => {
    const { promptWithoutLocations } = await t.load('src/npc-locations-core.js');
    const out = promptWithoutLocations(states.INTERNAL_STATES_SYSTEM);
    assert.doesNotMatch(out, /NPC LOCATIONS|- Locations:/);
    for (const part of ['NPC AGENDAS', "CHEKHOV'S GUN", 'BODY SCALE', 'INTERNAL THOUGHTS', "GM'S NOTEBOOK", 'WORLD SIM', 'PHYSICS, ENGINE & WORLD']) assert.ok(out.includes(part), part);
    assert.equal((out.match(/<details>/g) || []).length, (out.match(/<\/details>/g) || []).length);
    assert.doesNotMatch(out, /<\/details>\n\n\n/, 'no double blank line left behind');
});

test('with Internal States off, Explore still reads where people are, tells the story and gives Cognition the reading', async () => {
    getSettings().internalStatesMode = 'off';
    globalThis.__ctx.chat.push({ name: 'You', is_user: true, mes: 'And now?' }, { name: 'Mira', is_user: false, mes: 'Mira walks out to the courtyard.', swipe_id: 0 });
    const before = asked.length;
    const text = await read(3);
    assert.equal(asked.length, before + 1, 'read without Internal States');
    assert.ok(text);
    assert.match(await states.statesTextWhenReady(3), /^NPC LOCATIONS \(Explore\)\n- Mira/);
    assert.match(applyPlacesPrompt(''), /WHERE PEOPLE ARE/);
    getSettings().internalStatesMode = 'after';
});
