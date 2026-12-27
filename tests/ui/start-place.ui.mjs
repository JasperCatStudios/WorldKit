import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * Starting places: the tab on a character's profile (desktop and phone, nothing typed lost, the list never out of date), and what
 * Explore does with them: the map, the request that reads where people are, and what the story model is told all say the same.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const wall = () => Array.from({ length: 24 }, () => '.'.repeat(24));
const saved = { maps: {}, away: {}, worlds: {} };
let broken = false; let hold = null;
globalThis.fetch = async (url) => {
    if (String(url).includes('worldkit-explore.json')) {
        if (hold) await hold;
        return broken ? { ok: false, status: 500, text: async () => '' } : { ok: true, status: 200, text: async () => JSON.stringify(saved) };
    }
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
};
t.window.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: () => () => ({ addColorStop() {} }) }); };

const { getSettings } = await t.load('src/settings.js');
const scene = await t.load('src/scene-state.js');
const { initExplore, applyPlacesPrompt, applyStartPlaces } = await t.load('modules/scene/explore.js');
const track = await t.load('modules/scene/explore-track.js');
const dockMod = await t.load('modules/scene/explore-dock.js');
const { normalizePlace } = await t.load('src/explore-core.js');
const { PLACES_KEY } = await t.load('src/npc-locations-core.js');
const { buildProfileTabs, PROFILE_TABS } = await t.load('src/ui-profile-tabs.js');
const { buildStartPlaceCard } = await t.load('src/ui-start-place.js');
const transfer = await t.load('src/character-transfer.js');
const { eventSource } = await t.load('../../../events.js');

const settle = async () => { for (let k = 0; k < 3; k++) { for (let i = 0; i < 60; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); } };
const s = scene.sceneSettings();
const loc = (id, name, more = {}) => ({ id, name, world: '', parentId: '', aliases: [], background: '', ...more });
const room = (id, name) => normalizePlace({ id, name, rows: wall(), start: { x: 5, y: 20 } });

function reset() {
    d.body.replaceChildren(); dockMod.closeDock(); broken = false; hold = null;
    getSettings().enabled = true;
    getSettings().characters = [{ id: 'c1', name: 'Mira', category: 'Guild' }, { id: 'c2', name: 'Tobin', category: 'Guild' }, { id: 'c3', name: 'Ansel', category: 'Guild' }, { id: 'c4', name: 'Ansel', category: 'Watch' }];
    s.locations.splice(0, s.locations.length, loc('port', 'Port Alder'), loc('library', 'Library', { parentId: 'port', aliases: [{ pattern: 'archives', isRegex: false }] }), loc('yard', 'Courtyard'), loc('inn', 'Harbour Inn', { parentId: 'port' }));
    Object.assign(saved, { maps: { library: room('library', 'Library'), yard: room('yard', 'Courtyard') }, away: {}, worlds: { '': { picture: '', pins: [{ x: 10, y: 10, place: '', name: 'Northreach', map: { picture: '', pins: [{ x: 5, y: 5, place: '', name: 'Old Mill' }] } }] } } });
    s.explore.enabled = true; s.explore.track = true;
    globalThis.__ctx.chat = []; globalThis.__ctx.name2 = 'Mira';
    for (const k of Object.keys(globalThis.__ctx.chatMetadata)) delete globalThis.__ctx.chatMetadata[k];
}
reset();
scene.setSceneEnabled(true);
initExplore();
await settle();

const card = (i) => getSettings().characters[i];
const start = (i, name, id = '') => { card(i).startPlace = { id, name, inside: '' }; };
const show = async (char) => { const c = buildStartPlaceCard(char); d.body.append(c); await settle(); return c; };
const rows = (c) => [...c.querySelectorAll('.snpc-start-row')];
const names = (c) => rows(c).map(r => r.querySelector('.snpc-start-name').textContent);
const box = (c) => c.querySelector('input');
const type = (c, words) => { box(c).focus(); box(c).value = words; t.fire(box(c), 'input'); };
const hint = (c) => c.querySelector('[role=status]').textContent;

for (const device of ['desktop', 'phone']) test(`the profile has the tab; a place on a map inside a map is found and picked (${device})`, async () => {
    reset(); t.setDevice(device);
    assert.ok(PROFILE_TABS.some(([id, label]) => id === 'start' && label === 'Starting place'));
    const tabs = buildProfileTabs(card(0)); d.body.append(tabs);
    t.tap(tabs.querySelector('[data-tab=start]')); await settle();
    const c = tabs.querySelector('.snpc-start');
    assert.deepEqual(names(c).sort(), ['Courtyard', 'Harbour Inn', 'Library', 'Northreach', 'Old Mill', 'Port Alder']);
    assert.equal('startPlace' in card(0), false, 'looking writes nothing');
    assert.match(hint(c), /None picked/);
    type(c, 'northreach mill'); await settle();
    assert.deepEqual(names(c), ['Old Mill']);
    assert.match(rows(c)[0].textContent, /in Northreach/);
    t.tap(rows(c)[0]);
    assert.deepEqual(card(0).startPlace, { id: 'pin:old mill', name: 'Old Mill', inside: 'Northreach' });
    assert.match(c.querySelector('.snpc-start-now').textContent, /Old Mill.*in Northreach/);
    assert.equal(rows(c)[0].getAttribute('aria-pressed'), 'true');
    assert.equal(box(c).value, 'northreach mill', 'what was typed stays');
    t.tap(t.button(c, 'Clear'));
    assert.equal('startPlace' in card(0), false);
    t.setDevice('desktop');
});

test('with the keyboard: down into the list, up again, Enter picks the only match', async () => {
    reset(); const c = await show(card(0));
    type(c, 'arch'); await settle();
    t.key('Enter');
    assert.equal(card(0).startPlace.name, 'Library', 'found by another name');
    type(c, ''); await settle();
    t.key('Enter'); assert.equal(card(0).startPlace.name, 'Library', 'with more than one, Enter picks none');
    t.key('ArrowDown'); assert.equal(d.activeElement, rows(c)[0]);
    t.key('ArrowDown'); assert.equal(d.activeElement, rows(c)[1]);
    t.key('ArrowUp'); t.key('ArrowUp'); assert.equal(d.activeElement, box(c));
});

test('places that change while the tab is open: the list follows, and nothing typed is lost', async () => {
    reset(); start(0, 'Library', 'library'); const c = await show(card(0));
    const input = box(c); type(c, 'li'); await settle();
    s.locations.find(l => l.id === 'library').name = 'Lion Archive'; s.locations.push(loc('lift', 'Lift Shaft'));
    scene.notifyLocationsChanged(); await settle();
    assert.equal(box(c), input); assert.equal(input.value, 'li'); assert.equal(d.activeElement, input);
    assert.deepEqual(names(c).sort(), ['Lift Shaft', 'Lion Archive']);
    assert.equal(card(0).startPlace.name, 'Lion Archive', 'a renamed place keeps its people, and the card keeps up');
    s.locations.splice(s.locations.findIndex(l => l.id === 'library'), 1);
    scene.notifyLocationsChanged(); await settle();
    assert.match(hint(c), /Lion Archive is not a place of this world now/);
    assert.equal(card(0).startPlace.name, 'Lion Archive', 'the choice is not thrown away');
    s.locations.push(loc('lion', 'Lion Archive'));
    scene.notifyLocationsChanged(); await settle();
    assert.equal(card(0).startPlace.id, 'lion', 'made again under its name: it counts again');
});

test('a slow or failed reading spoils nothing', async () => {
    reset(); start(0, 'Library', 'library');
    let go; hold = new Promise(r => { go = r; });
    const c = buildStartPlaceCard(card(0)); d.body.append(c); await settle();
    assert.match(hint(c), /Reading your places/);
    type(c, 'court'); go(); hold = null; await settle();
    assert.deepEqual(names(c), ['Courtyard']); assert.equal(box(c).value, 'court');
    broken = true; scene.notifyLocationsChanged(); await settle();
    assert.deepEqual(names(c), ['Courtyard'], 'the list that was read stays');
    const c2 = await show(card(1));
    assert.match(hint(c2), /could not be read/); assert.equal(rows(c2).length, 0);
    assert.deepEqual(card(0).startPlace, { id: 'library', name: 'Library', inside: 'Port Alder' });
});

test('the tab says when a starting place is not used', async () => {
    reset(); start(0, 'Library', 'library');
    s.explore.enabled = false; assert.match(hint(await show(card(0))), /used while Explore is on/);
    s.explore.enabled = true; s.explore.track = false; assert.match(hint(await show(card(0))), /only the map uses this/);
    s.explore.track = true; saved.away = { '': ['Mira'] }; assert.match(hint(await show(card(0))), /Never on these maps/);
    saved.away = {}; start(1, 'Harbour Inn', 'inn'); assert.match(hint(await show(card(1))), /No map shows this place yet/);
    assert.match(hint(await show({ id: 'me', name: 'You', isPersona: true })), /This card is you/);
    assert.equal(hint(await show(card(0))), '');
});

const placesOnMap = async () => {
    if (!dockMod.isDockOpen()) { dockMod.openDock(); await settle(); t.advance(50); await settle(); }
    const dock = d.getElementById('worldkit-explore-dock'); const list = dock.querySelector('.wk-exp-places');
    const b = [...dock.querySelectorAll('.wk-exp-bar button')].find(x => /Places/.test(x.textContent));
    if (!list.hidden) b.click(); b.click(); await settle();
    return Object.fromEntries([...dock.querySelectorAll('.wk-exp-place')].map(p => [p.querySelector('strong').textContent, p.querySelector('small').textContent]));
};
const say = (text, places) => globalThis.__ctx.chat.push({ name: 'Mira', is_user: false, mes: text, swipe_id: 0, ...(places === undefined ? {} : { extra: { [PLACES_KEY]: { 0: { text: places, at: 1 } } } }) });

test('the map has them at their starting place, two of one name each at their own, and follows a change while it is open', async () => {
    reset(); start(0, 'Old Mill'); start(1, 'Harbour Inn', 'inn'); start(2, 'Library', 'library'); start(3, 'Courtyard', 'yard');
    let at = await placesOnMap();
    assert.match(at['Old Mill'], /Mira/); assert.match(at.Library, /Ansel \(Guild\)|Ansel.*Guild/); assert.match(at.Courtyard, /Watch/);
    assert.match(at['Off these maps'], /Tobin \(Harbour Inn\)/);
    const c = await show(card(0)); type(c, 'library'); await settle(); t.tap(rows(c)[0]); await settle();
    at = await placesOnMap();
    assert.match(at.Library, /Mira/); assert.doesNotMatch(at['Old Mill'], /Mira/);
    say('x', '- Mira | Location: Courtyard, sweeping'); at = await placesOnMap();
    assert.match(at.Courtyard, /Mira/); assert.doesNotMatch(at.Library, /Mira/, 'the story wins');
    say('y', '- Mira | Location: Unknown'); at = await placesOnMap();
    assert.match(at.Courtyard, /Mira/, 'her last known place, not the start and not anywhere');
    dockMod.closeDock();
});

test('the story is told who is still where they start, of this chat only, and nothing without starting places', async () => {
    reset();
    const text = (end = globalThis.__ctx.chat.length) => track.storyPlaces(end);
    assert.equal(await text(), '');
    say('x', '- Tobin | Location: Courtyard, sweeping');
    assert.equal(await text(), applyPlacesPrompt(''), 'nobody has one: as before');
    start(0, 'Library', 'library'); start(1, 'Library', 'library'); start(2, 'Harbour Inn', 'inn'); start(3, 'Gone', 'gone');
    const out = await text();
    assert.match(out, /^### WHERE PEOPLE ARE[\s\S]*- Tobin \| Location: Courtyard, sweeping[\s\S]*\n\n### STARTING PLACES[^\n]*\n- Library: Mira\n- Harbour Inn: Ansel \(Guild\)\n/);
    assert.doesNotMatch(out, /Gone|Watch/);
    globalThis.__ctx.chatMetadata.sillynpc_cast = { categories: null, include: [], exclude: ['c3'] };
    assert.doesNotMatch(await text(), /Ansel/, 'left out of this chat');
    globalThis.__ctx.chatMetadata.worldkit_explore = { place: 'yard', with: 'Mira' };
    assert.doesNotMatch(await text(), /STARTING/, 'Mira walks with you');
});

test('a reply waits for the starting places, and Explore or its tracking off sends nothing', async () => {
    reset(); start(0, 'Library', 'library');
    let reads = 0; const fetchNow = globalThis.fetch; globalThis.fetch = async (u) => { if (String(u).includes('worldkit-explore.json')) reads++; return fetchNow(u); };
    await applyStartPlaces(''); assert.ok(reads > 0);
    for (const off of ['enabled', 'track']) { reads = 0; s.explore[off] = false; await applyStartPlaces(''); assert.equal(applyPlacesPrompt(''), ''); assert.equal(reads, 0, off); s.explore[off] = true; }
    delete card(0).startPlace; await applyStartPlaces(''); assert.equal(reads, 0, 'nobody has one');
    start(0, 'Library', 'library'); broken = true; const warn = console.warn; console.warn = () => {};
    await applyStartPlaces(''); console.warn = warn;
    globalThis.fetch = fetchNow;
});

const asked = []; let answer = '';
globalThis.__ctx.generateRawData = async ({ prompt, systemPrompt }) => { asked.push({ prompt: String(prompt), system: String(systemPrompt) }); return answer; };
async function read(id) {
    const p = track.trackPlaces(id, { force: true });
    for (let i = 0; i < 20; i++) { t.advance(700); await settle(); }
    return p;
}

test('the first request goes by the starting places; an echo of one is not kept, what the reply says is', async () => {
    reset(); start(0, 'Library', 'library'); start(1, 'Courtyard', 'yard'); globalThis.__ctx.name2 = 'Narrator';
    globalThis.__ctx.chat = [{ name: 'Narrator', is_user: false, mes: 'Rain falls on the port. Mira slips into the courtyard.', swipe_id: 0 }];
    answer = '<details><summary>NPC LOCATIONS</summary>\n- <b>Mira</b> | Location: Courtyard, hiding\n- <b>Tobin</b> | Location: Courtyard, idle\n</details>';
    asked.length = 0;
    assert.equal(await read(0), '- Mira | Location: Courtyard, hiding');
    assert.match(asked[0].prompt, /this is the first turn\)\n\nSTARTING PLACES[^\n]*\n- (Library: Mira\n- Courtyard: Tobin|Courtyard: Tobin\n- Library: Mira)/);
    const next = await track.storyPlaces(1);
    assert.match(next, /Mira \| Location: Courtyard, hiding[\s\S]*- Courtyard: Tobin\n/);
    // Nobody placed yet is an answer, not an error.
    globalThis.__ctx.chat = [{ name: 'Narrator', is_user: false, mes: 'Rain falls.', swipe_id: 0 }];
    const warned = []; globalThis.toastr.warning = (m) => warned.push(m);
    answer = '<details><summary>NPC LOCATIONS</summary>\n</details>';
    assert.equal(await read(0), ''); assert.deepEqual(warned, []);
    delete card(0).startPlace; delete card(1).startPlace; asked.length = 0;
    answer = '- Mira | Location: Library, reading';
    assert.equal(await read(0), '- Mira | Location: Library, reading');
    assert.doesNotMatch(asked[0].prompt, /STARTING/);
});

test('a character file carries it by name, the name the place has now; a file without it changes nothing', async () => {
    reset(); start(0, 'Old Name', 'library'); card(0).startPlace.inside = 'Port Alder';
    const out = await transfer.exportCharacters([card(0), card(1)]);
    assert.deepEqual(out.characters[0].startPlace, { name: 'Library', inside: 'Port Alder' });
    assert.equal('startPlace' in out.characters[1], false);
    await transfer.importCharacters(JSON.parse(JSON.stringify({ ...out, families: undefined, characters: [{ ...out.characters[0], name: 'Wren' }, { ...out.characters[1], name: 'Old Card' }] })));
    const wren = getSettings().characters.find(c => c.name === 'Wren');
    assert.deepEqual(wren.startPlace, { id: '', name: 'Library', inside: 'Port Alder' });
    assert.equal('startPlace' in getSettings().characters.find(c => c.name === 'Old Card'), false);
    await transfer.importCharacters({ format: 'worldkit-characters', version: 1, characters: [{ name: 'Mira', category: 'Guild' }] }, { onCollision: async () => 'overwrite' });
    assert.equal(card(0).startPlace.id, 'library');
    const at = await placesOnMap(); assert.match(at.Library, /Wren/); dockMod.closeDock();
});

test('a closed map listens to nothing', async () => {
    reset(); start(0, 'Library', 'library');
    const before = t.listeners().total; await placesOnMap(); dockMod.closeDock();
    assert.equal(t.listeners().total, before);
    await eventSource.emit('worldkit_explore_start_place', 'c1');
});
