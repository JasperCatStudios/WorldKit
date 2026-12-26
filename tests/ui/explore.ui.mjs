import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, baseline, leftovers } from './harness.mjs';

/*
 * Explore inside the Scene module: the map beside the chat (a sheet on a phone). Desktop and phone, the redraw checks
 * (nothing left running after it closes, one panel however often it opens), the weather drawn in one place only, and
 * Visual Novel mode coming and going while the map is open.
 */
const t = await setup({ device: 'desktop' });
const saved = { maps: {}, away: {} };
const packs = {};   // what a Content Kit download holds, by address
const wall = (x, gap) => Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (_, i) => (i === x && y !== gap ? '#' : '.')).join(''));
globalThis.fetch = async (url, init) => {
    if (String(url).includes('worldkit-explore.json')) return { ok: true, status: 200, text: async () => JSON.stringify(saved) };
    if (String(url).includes('/api/files/upload')) { const got = JSON.parse(Buffer.from(JSON.parse(init.body).data, 'base64').toString()); for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, got); return { ok: true, status: 200, json: async () => ({}) }; }
    if (packs[String(url)]) return { ok: true, status: 200, text: async () => JSON.stringify(packs[String(url)]), json: async () => packs[String(url)] };
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
};
// A drawing surface that draws nothing, so the weather engine can run in the fake page.
const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
t.window.HTMLCanvasElement.prototype.getContext = function () { return ctx2d; };

const { getSettings } = await t.load('src/settings.js');
const scene = await t.load('src/scene-state.js');
const { weatherPlace, syncSceneWeather } = await t.load('src/scene-weather.js');
const { initExplore, syncExplore, toggleExplore, pendingNote, tellStory } = await t.load('modules/scene/explore.js');
const dockMod = await t.load('modules/scene/explore-dock.js');
const { normalizePlace } = await t.load('src/explore-core.js');
const { eventSource } = await t.load('../../../events.js');

const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); for (let i = 0; i < 40; i++) await Promise.resolve(); };
const s = scene.sceneSettings();
getSettings().characters = [{ id: 'c1', name: 'Mira' }, { id: 'c2', name: 'Dedue' }, { id: 'c3', name: 'Annette' }, { id: 'c4', name: 'Mercedes' }];
s.locations.push({ id: 'courtyard', name: 'Courtyard', world: '', parentId: '', aliases: [], background: 'yard.jpg' },
    { id: 'classroom', name: 'Blue Lions classroom', world: '', parentId: '', aliases: [{ pattern: 'classroom', isRegex: false }], background: 'class.jpg' },
    { id: 'library', name: 'Library', world: '', parentId: '', aliases: [], background: '' });
const header = (place, weather = 'Light rain') => `[ Time 09:00 AM | Monday, May 01, 1180 | 📍 ${place} | ${weather} ]\nThe bell rings.`;
globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard') }];
const maps = (art) => ({
    courtyard: normalizePlace({ id: 'courtyard', name: 'Courtyard', picture: art ? '/user/images/worldkit-explore/courtyard.jpg' : '', rows: wall(12, 3), doors: [{ x: 20, y: 20, to: 'classroom' }, { x: 2, y: 22, to: 'library' }], start: { x: 5, y: 20 } }),
    classroom: normalizePlace({ id: 'classroom', name: 'Classroom', picture: art ? '/user/images/worldkit-explore/classroom.jpg' : '', doors: [{ x: 12, y: 22, to: 'courtyard' }], start: { x: 12, y: 20 },
        seats: [{ x: 6, y: 8 }, { x: 9, y: 8 }, { x: 6, y: 12 }, { x: 9, y: 12 }, { x: 15, y: 8 }, { x: 18, y: 8 }], fronts: art ? [{ x: 5, y: 6, w: 5, h: 2 }] : [], people: ['Mira', 'Dedue', 'Annette', 'Mercedes'], indoors: true,
        spots: [{ x: 18, y: 4, activity: 'study' }] }),
});
const dock = () => t.document.getElementById('worldkit-explore-dock');
const stage = () => { const n = dock()?.querySelector('.wk-exp-stage'); if (n) n.__rect = { left: 0, top: 0, width: 240, height: 240 }; return n; };
const click = (x, y) => t.fire(stage(), 'click', { clientX: x * 10 + 5, clientY: y * 10 + 5 });
const title = () => dock().querySelector('.wk-exp-title').textContent;
const canvases = () => [...t.document.querySelectorAll('canvas.worldkit-weather-fx')];

async function open() { if (!dock()) await toggleExplore(); await settle(); t.advance(50); await settle(); }
async function toggle() { await toggleExplore(); await settle(); t.advance(50); await settle(); }
async function close() { dockMod.closeDock(); await settle(); }

scene.setSceneEnabled(true);
s.explore.enabled = true;
s.weather.enabled = true;
s.backgrounds = true;
initExplore();
syncSceneWeather();
await settle();

for (const art of [true, false]) {
    for (const device of ['desktop', 'phone']) {
        const label = `${device}, ${art ? 'with' : 'without'} pictures`;

        test(`${label}: opens on the story's place, beside the chat or as a sheet, and walks through a door`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            const base = await baseline(t);
            assert.ok(t.document.getElementById('worldkit-explore-btn'), 'the Explore button is shown');
            await open();
            assert.equal(t.document.querySelectorAll('#worldkit-explore-dock').length, 1);
            assert.equal(title(), 'Courtyard');
            assert.equal(dock().classList.contains('is-sheet'), device === 'phone');
            assert.equal(t.document.body.classList.contains('wk-exp-docked'), device === 'desktop');
            assert.equal(dock().querySelector('.wk-exp-ground').classList.contains('is-bare'), !art);
            click(20, 20); t.advance(9000); await settle();
            assert.equal(title(), 'Blue Lions classroom');
            assert.match(pendingNote(), /walked from Courtyard to Blue Lions classroom/);
            assert.equal(dock().querySelectorAll('.wk-exp-who.is-me').length, 1);
            await close();
            assert.equal(dock(), null);
            assert.equal(t.document.body.classList.contains('wk-exp-docked'), false);
            const left = await leftovers(t, base);
            assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
        });

        test(`${label}: people show what they are doing; no talking on the map, an invite instead; sitting is a portrait`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            globalThis.__ctx.chatMetadata.worldkit_explore = { place: 'classroom', x: 12, y: 20 };
            globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Classroom') }];
            scene.refreshScene({ force: true }); await settle();
            await open();
            assert.equal(title(), 'Blue Lions classroom');
            const folk = [...dock().querySelectorAll('.wk-exp-who:not(.is-me)')];
            assert.ok(folk.length >= 2, 'people are about');
            for (const sit of dock().querySelectorAll('.wk-exp-who.is-sitting')) assert.ok(sit.querySelector('.wk-exp-body.is-portrait'), 'a sitter is their portrait');
            assert.equal(dock().querySelectorAll('.wk-exp-front').length, art ? 1 : 0);
            const who = folk.find(n => !n.classList.contains('is-sitting')) || folk[0];
            const name = who.getAttribute('aria-label').replace(/^Go to /, '');
            t.tap(who); t.advance(6000); await settle();
            const card = dock().querySelector('.wk-exp-card');
            assert.ok(card.textContent.includes(name));
            assert.equal(t.button(card, 'Talk'), undefined, 'no talking on the map');
            t.tap(t.button(card, 'Invite along')); await settle();
            assert.match(pendingNote(), new RegExp(`invited ${name} to come along`));
            assert.equal(dock().querySelectorAll('.wk-exp-who.is-friend').length, 1);
            const sit = t.button(dock().querySelector('.wk-exp-card'), 'Sit down');
            if (sit) {
                t.tap(sit); t.advance(9000); await settle();
                assert.ok(dock().querySelector('.wk-exp-who.is-me.is-sitting .wk-exp-body.is-portrait'), 'you sit as your portrait');
                assert.ok(t.button(dock().querySelector('.wk-exp-card'), 'Stand up'));
            }
            await close();
        });

        test(`${label}: a meeting pin from a text opens the map on that place, and walking up to people still works after it`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            globalThis.__ctx.chatMetadata.worldkit_explore = { place: 'classroom', x: 12, y: 20 };
            globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Classroom') }];
            scene.refreshScene({ force: true }); await settle();
            dockMod.openDockAt('classroom', 'Dedue'); await settle(); t.advance(50); await settle();
            assert.match(dock().querySelector('.wk-exp-card').textContent, /Dedue wants to meet you here/);
            t.tap(t.button(dock().querySelector('.wk-exp-card'), 'OK')); await settle();
            const who = [...dock().querySelectorAll('.wk-exp-who:not(.is-me)')].find(n => !n.classList.contains('is-sitting'));
            const name = who.getAttribute('aria-label').replace(/^Go to /, '');
            t.tap(who); t.advance(6000); await settle();
            assert.ok(dock().querySelector('.wk-exp-card').textContent.includes(name), 'the person you walked up to has a card');
            await close();
            // A pin to another mapped place, while the map is already open, offers the way there.
            await open();
            dockMod.openDockAt('courtyard', 'Annette'); await settle(); t.advance(50); await settle();
            const card = dock().querySelector('.wk-exp-card');
            assert.match(card.textContent, /Annette wants to meet you here/);
            assert.ok(t.button(card, 'Go there'), 'a way there'); assert.ok(t.button(card, 'Not now'));
            await close();
        });

        test(`${label}: the weather is drawn in one place only, on the chat or on the map`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            globalThis.__ctx.chatMetadata.worldkit_explore = null;
            globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard', 'Heavy rain') }];
            scene.refreshScene({ force: true }); await settle();
            s.explore.look = 'scene';
            await open();
            assert.equal(canvases().length, 1); assert.equal(weatherPlace(), 'chat');
            assert.equal(canvases()[0].parentElement, t.document.body);
            s.explore.look = 'map'; syncExplore(); await settle(); t.advance(50); await settle();
            assert.equal(canvases().length, 1, 'never two weathers');
            assert.equal(weatherPlace(), 'map');
            assert.ok(dock().contains(canvases()[0]), 'the weather falls on the map');
            assert.match(scene.backgroundStatus(), /Explore is showing the place/);
            // Through the door to an indoor place: the engine stays one, and nothing falls there.
            click(20, 20); t.advance(9000); await settle();
            assert.equal(canvases().length, 1);
            await close();
            assert.equal(canvases().length, 1); assert.equal(weatherPlace(), 'chat');
            assert.equal(canvases()[0].parentElement, t.document.body, 'back over the chat once the map closes');
            assert.doesNotMatch(scene.backgroundStatus(), /Explore is showing the place/);
            s.explore.look = 'scene';
        });

        test(`${label}: Visual Novel mode on and off while the map is open breaks nothing`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            s.explore.look = 'map';
            await open();
            assert.ok(stage());
            t.document.body.classList.add('waifuMode'); await settle(); t.advance(50); await settle();
            assert.equal(stage(), null, 'no map in Visual Novel mode');
            assert.match(dock().textContent, /Visual Novel mode/);
            assert.equal(t.document.body.classList.contains('wk-exp-docked'), false);
            assert.equal(weatherPlace(), 'chat'); assert.equal(canvases().length, 1);
            t.document.body.classList.remove('waifuMode'); await settle(); t.advance(50); await settle();
            assert.ok(stage(), 'the map is back');
            assert.equal(weatherPlace(), 'map'); assert.equal(canvases().length, 1);
            // Opened while Visual Novel mode is already on.
            await close();
            t.document.body.classList.add('waifuMode');
            await open();
            assert.equal(stage(), null); assert.match(dock().textContent, /Visual Novel mode/);
            await close();
            t.document.body.classList.remove('waifuMode');
            s.explore.look = 'scene';
        });

        test(`${label}: opening and closing again and again leaves one panel and nothing running`, async () => {
            t.setDevice(device); Object.assign(saved, { maps: maps(art), away: {} });
            const base = await baseline(t);
            for (let i = 0; i < 4; i++) { await open(); assert.equal(t.document.querySelectorAll('#worldkit-explore-dock').length, 1); assert.equal(t.document.querySelectorAll('.wk-exp-stage').length, 1); }
            // Toggling: the open map closes.
            await toggle();
            assert.equal(dock(), null);
            await open();
            // A redraw while open (a chat change, a switch): still one of everything.
            dockMod.refreshDock(); await settle(); dockMod.refreshDock(); await settle();
            assert.equal(t.document.querySelectorAll('.wk-exp-stage').length, 1);
            assert.equal(dock().querySelectorAll('.wk-exp-who.is-me').length, 1);
            t.setDevice(device === 'phone' ? 'desktop' : 'phone'); await settle();
            assert.equal(dock().classList.contains('is-sheet'), device !== 'phone');
            t.setDevice(device);
            await close();
            const left = await leftovers(t, base);
            assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
        });
    }
}

test('the story follows: a reply in another place moves the map there, and a place with no map says so', async () => {
    t.setDevice('desktop'); Object.assign(saved, { maps: maps(true), away: {} });
    globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard') }];
    scene.refreshScene({ force: true }); await settle();
    await open();
    assert.equal(title(), 'Courtyard');
    globalThis.__ctx.chat.push({ name: 'Mira', is_user: false, mes: header('Blue Lions classroom') });
    scene.refreshScene(); await settle(); t.advance(50); await settle();
    assert.equal(title(), 'Blue Lions classroom');
    globalThis.__ctx.chat.push({ name: 'Mira', is_user: false, mes: header('Library') });
    scene.refreshScene(); await settle(); t.advance(50); await settle();
    assert.match(dock().querySelector('.wk-exp-card').textContent, /Library.*no map yet/);
    await close();
});

test('a note for the story waits for the next reply, and goes with a chat change', async () => {
    tellStory('Somebody walked somewhere.');
    assert.match(pendingNote(), /Somebody walked/);
    await eventSource?.emit?.('CHAT_CHANGED');
    globalThis.__ctx.chatId = 'chat-2';
    tellStory('Again.');
    assert.equal(pendingNote(), 'Again.');
    globalThis.__ctx.chatId = 'chat-1';
});

test('the old Explore sets move onto Scene places the first time the maps are read', async () => {
    const { loadMaps } = await t.load('src/explore-store.js');
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { sets: [{ name: 'FE', places: [{ name: 'Courtyard', doors: [{ x: 1, y: 1, to: 'pond' }] }, { name: 'Pond', doors: [{ x: 2, y: 2, to: 'courtyard' }] }] }] });
    const before = s.locations.length;
    const store = await loadMaps(); await settle(); t.advance(1000); await settle();
    assert.ok(store.maps.courtyard, 'onto the Scene place of the same name');
    const pond = s.locations.find(l => l.name === 'Pond');
    assert.ok(pond, 'a new Scene place for one that had none');
    assert.equal(s.locations.length, before + 1);
    assert.equal(store.maps.courtyard.doors[0].to, pond.id);
    assert.equal(saved.version, 3); assert.ok(saved.systems[''].maps.courtyard); assert.ok(Array.isArray(saved.oldSets), 'the old sets are kept');
});

test('the map maker in Scene draws walls, a door to another place, a seat and a part in front, and saves them', async () => {
    const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js');
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { maps: maps(true), away: {} });
    const host = t.document.createElement('div'); t.document.body.append(host);
    const flush = await renderExploreMaps(host, { placeId: 'courtyard' }); await settle();
    const canvas = host.querySelector('canvas'); canvas.__rect = { left: 0, top: 0, width: 240, height: 240 };
    t.tap(t.button(host, 'Wall'));
    t.fire(canvas, 'pointerdown', { clientX: 5, clientY: 5, button: 0 }); t.fire(canvas, 'pointermove', { clientX: 55, clientY: 5 }); t.fire(canvas, 'pointerup', { clientX: 55, clientY: 5 });
    t.tap(t.button(host, 'Door'));
    const leads = [...host.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'library'));
    leads.value = 'library'; t.fire(leads, 'change');
    t.fire(canvas, 'click', { clientX: 105, clientY: 105 });
    t.tap(t.button(host, 'Seat')); t.fire(canvas, 'click', { clientX: 155, clientY: 55 });
    t.tap(t.button(host, 'In front'));
    t.fire(canvas, 'pointerdown', { clientX: 25, clientY: 205, button: 0 }); t.fire(canvas, 'pointermove', { clientX: 65, clientY: 225 }); t.fire(canvas, 'pointerup', { clientX: 65, clientY: 225 });
    const roof = [...host.querySelectorAll('input[type="checkbox"]')][0]; roof.checked = true; t.fire(roof, 'change');
    await flush(); t.advance(1000); await settle();
    const p = saved.systems[''].maps.courtyard;
    assert.equal(p.rows[0].slice(0, 6), '######');
    assert.ok(p.doors.some(d => d.x === 10 && d.y === 10 && d.to === 'library'));
    assert.ok(p.seats.some(q => q.x === 15 && q.y === 5));
    assert.deepEqual(p.fronts.at(-1), { x: 2, y: 20, w: 5, h: 3 });
    assert.equal(p.indoors, true);
    host.remove();
});

test('every world profile has its own maps: the old sets move into each they were made for, and one never writes over another', async () => {
    const { loadMaps, saveMaps } = await t.load('src/explore-store.js');
    const settings = getSettings(); const kept = s.locations.splice(0);
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { sets: [{ name: 'GM', worlds: ['Academy', 'War'], places: [{ name: 'Library', picture: '/user/images/gm.jpg' }] }] });
    settings.activeSystem = 'Academy'; const academy = await loadMaps(); await settle();
    assert.equal(Object.keys(academy.maps).length, 1); const own = s.locations.splice(0);
    settings.activeSystem = 'War'; assert.equal((await loadMaps()).maps.library?.picture, '/user/images/gm.jpg', 'also in the second world'); await settle();
    s.locations.splice(0); settings.activeSystem = 'Bleach'; const bleach = await loadMaps();
    assert.deepEqual(bleach.maps, {}, 'a world the maps were not made for has none');
    bleach.maps.library = normalizePlace({ id: 'library', name: 'Library', picture: '/user/images/soul.jpg' }); await saveMaps(bleach);
    assert.deepEqual([saved.systems.Academy, saved.systems.War, saved.systems.Bleach].map(v => v.maps.library.picture), ['/user/images/gm.jpg', '/user/images/gm.jpg', '/user/images/soul.jpg']);
    // Saved to the world it was read in, although another is open by now.
    settings.activeSystem = 'War'; academy.maps.library.about = 'Quiet.'; await saveMaps(academy);
    assert.deepEqual([saved.systems.Academy.maps.library.about, saved.systems.War.maps.library.about], ['Quiet.', '']);
    // A renamed profile has the same places under a new name.
    s.locations.push(...own); settings.activeSystem = 'Academy, year two'; assert.ok((await loadMaps()).maps.library);
    settings.activeSystem = ''; s.locations.splice(0); s.locations.push(...kept);
});

for (const device of ['desktop', 'phone']) test(`${device}: a Content Kit pack is walked without being added; the story finds its places; changing one makes it yours`, async () => {
    t.setDevice(device); const kit = await t.load('src/kit-store.js');
    for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, { systems: {} });
    getSettings().kitPacks = { 'explore/test': { files: 2 } };
    packs[kit.kitAssetUrl('explore/test/explore.json')] = { name: 'Test', places: [{ name: 'Dining Hall', about: 'Long tables', aliases: ['mess hall'], start: { x: 12, y: 20 }, doors: [{ x: 3, y: 20, to: 'courtyard' }] }, { name: 'Courtyard', about: 'A fountain', doors: [{ x: 20, y: 20, to: 'dining-hall' }] }] };
    const before = s.locations.length; const at = (place) => { globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header(place) }]; globalThis.__ctx.chatMetadata.worldkit_explore = null; };
    at('Garreg Mach - Mess Hall'); scene.refreshScene({ force: true }); await settle(); await open();
    assert.equal(title(), 'Dining Hall'); assert.match(dock().querySelector('.wk-exp-card').textContent, /Long tables\..*The story is here/); assert.equal(s.locations.length, before, 'the Scene list is left alone');
    click(3, 20); t.advance(9000); await settle(); assert.equal(title(), 'Courtyard', 'a door from the kit leads to the Scene place');
    assert.match(dock().querySelector('.wk-exp-told').textContent, /walked from Dining Hall to Courtyard/);
    t.tap(t.button(dock(), 'Do not tell it')); assert.equal(pendingNote(), ''); assert.equal(dock().querySelector('.wk-exp-told'), null);
    // Closer and further away; the ends say so.
    const [closer, further] = dock().querySelectorAll('.wk-exp-lens'); assert.equal(further.disabled, true);
    t.tap(closer); assert.match(dock().querySelector('.wk-exp-world').style.transform, /scale\(1\.5\)/); t.tap(further); assert.equal(dock().querySelector('.wk-exp-world').style.transform, '');
    await close();
    const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js'); const host = t.document.createElement('div'); t.document.body.append(host);
    const hall = 'kit-test-dining-hall'; await renderExploreMaps(host, { placeId: hall }); await settle(); assert.match(host.textContent, /came with the Content Kit/); assert.equal(host.querySelector('canvas'), null);
    t.tap(t.button(host, 'Change this map')); await settle(); await settle();
    assert.equal(s.locations.length, before + 1); assert.ok(host.querySelector('canvas'), 'now it can be drawn on'); const mine = s.locations.at(-1); assert.deepEqual([mine.name, mine.aliases[0].pattern, Boolean(saved.systems[''].maps[mine.id])], ['Dining Hall', 'mess hall', true]);
    host.remove(); s.locations.pop(); delete getSettings().kitPacks; for (const k of Object.keys(packs)) delete packs[k]; for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, { maps: {}, away: {} });
});

test('the maps are never read half written, and two reads at once move the old sets over only once', async () => {
    const { loadMaps, saveMaps } = await t.load('src/explore-store.js'); const kept = s.locations.splice(0); const real = globalThis.fetch;
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { sets: [{ name: 'GM', places: [{ name: 'Attic' }, { name: 'Cellar' }] }] });
    let writing = false; let release; const held = new Promise(r => { release = r; });
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('/api/files/upload')) { writing = true; await held; const r = await real(url, init); writing = false; return r; }
        if (String(url).includes('worldkit-explore.json')) assert.equal(writing, false, 'read while it is written');
        return real(url, init);
    };
    try {
        const both = Promise.all([loadMaps(), loadMaps()]); await settle(); release(); const [a, b] = await both;
        assert.deepEqual([Object.keys(a.maps).length, Object.keys(b.maps).length, s.locations.length], [2, 2, 2]);
        const save = saveMaps(b); await Promise.all([save, loadMaps()]);
    } finally { globalThis.fetch = real; s.locations.splice(0); s.locations.push(...kept); }
});

for (const device of ['desktop', 'phone']) for (const art of [true, false]) test(`${device}, ${art ? 'with' : 'without'} pictures: the world map shows its pins, takes you to a room and to a place without one, and leaves nothing running`, async () => {
    t.setDevice(device); await close(); const base = await baseline(t);
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { maps: maps(art), away: {}, worlds: { [s.matchWorld]: { picture: art ? '/user/images/worldkit-explore/world.jpg' : '', pins: [{ x: 20, y: 30, place: 'courtyard' }, { x: 60, y: 30, name: 'classroom' }, { x: 40, y: 80, name: 'Old Pier' }] } } });
    globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard') }]; await eventSource.emit('chat_id_changed'); await open();
    const btn = (words) => [...dock().querySelectorAll('button')].find(b => b.textContent.includes(words) && !b.hidden);
    const pin = (id) => dock().querySelector(`.wk-exp-pin[data-id="${id}"]`); const press = async (n) => { t.fire(n, 'click', { detail: 0 }); await settle(); };
    if (title() !== 'Courtyard') { await press(btn('Places')); await press([...dock().querySelectorAll('.wk-exp-place')].find(b => b.textContent.includes('Courtyard'))); }
    await press(btn('World'));
    assert.equal(dock().querySelectorAll('.wk-exp-pin').length, 3); assert.ok(dock().querySelector('.wk-exp-stage').hidden); assert.ok(pin('courtyard').classList.contains('is-you'));
    await press(pin('classroom')); assert.equal(title(), 'Courtyard', 'a pin tells first, it does not take you'); await press(btn('Go there'));
    assert.equal(title(), 'Blue Lions classroom'); assert.ok(!dock().querySelector('.wk-exp-stage').hidden, 'a place with a map opens its room'); assert.match(pendingNote(), /to Blue Lions classroom/);
    await press(btn('World')); await press(pin('pin:old pier')); await press(btn('Go there'));
    assert.equal(title(), 'Old Pier'); assert.match(pendingNote(), /from Blue Lions classroom to Old Pier/); assert.ok(dock().querySelector('.wk-exp-stage').hidden); assert.ok(!btn('Back to the room'), 'there is no room to go back to');
    globalThis.__ctx.chat.push({ name: 'Mira', is_user: false, mes: header('Courtyard') });
    for (let i = 0; i < 6; i++) { dockMod.refreshDock(); await settle(); }
    assert.equal(dock().querySelectorAll('.wk-exp-wmap').length, 1);
    await close(); const left = await leftovers(t, base); assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0], JSON.stringify(left));
});

test('the map maker drops, moves and removes pins of the world map, with and without a picture', async () => {
    const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js');
    for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, { maps: maps(false), away: {} });
    const host = t.document.createElement('div'); t.document.body.append(host); const flush = await renderExploreMaps(host, { world: true }); await settle();
    const b = (words) => [...host.querySelectorAll('.wk-exped-world button')].find(n => n.textContent.includes(words));
    t.fire(b('Start without a picture'), 'click'); await settle();
    const field = () => { const n = host.querySelector('.wk-exped-wfield'); n.__rect = { left: 0, top: 0, width: 200, height: 100 }; return n; };
    const what = host.querySelector('.wk-exped-world select'); what.value = 'library'; t.fire(what, 'change');
    t.fire(field(), 'click', { clientX: 100, clientY: 50 }); what.value = 'library'; t.fire(what, 'change'); t.fire(field(), 'click', { clientX: 20, clientY: 10 });
    what.value = '+other'; t.fire(what, 'change'); const name = host.querySelector('.wk-exped-world input'); name.value = 'Old Pier'; t.fire(name, 'input'); t.fire(field(), 'click', { clientX: 200, clientY: 100 });
    await flush(); await settle(); const map = () => Object.values(Object.values(saved.systems)[0].worlds)[0];
    assert.deepEqual(map().pins, [{ x: 10, y: 10, place: 'library', name: 'Library' }, { x: 100, y: 100, place: '', name: 'Old Pier' }]);
    t.fire(host.querySelector('.wk-exped-world li button'), 'click'); await flush(); await settle(); assert.equal(map().pins.length, 1); host.remove();
});

for (const device of ['desktop', 'phone']) test(`${device}: a pin with a map inside opens it, shows you and the people of it outside, and there is a way back`, async () => {
    t.setDevice(device); await close();
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { maps: maps(false), away: {}, worlds: { [s.matchWorld]: { picture: '', pins: [{ x: 60, y: 60, name: 'Far Town' }, { x: 20, y: 30, name: 'Monastery', map: { picture: '', pins: [{ x: 20, y: 30, place: 'courtyard' }, { x: 40, y: 80, name: 'Old Pier' }] } }] } } });
    globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard') }]; globalThis.__ctx.chatMetadata.worldkit_explore = null; await eventSource.emit('chat_id_changed'); await open();
    const btn = (words) => [...dock().querySelectorAll('button')].find(b => b.textContent.includes(words) && !b.hidden);
    const ids = () => [...dock().querySelectorAll('.wk-exp-pin')].map(p => p.dataset.id).sort(); const pin = (id) => dock().querySelector(`.wk-exp-pin[data-id="${id}"]`); const press = async (n) => { t.fire(n, 'click', { detail: 0 }); await settle(); };
    const up = () => dock().querySelector('.wk-exp-up');
    if (title() !== 'Courtyard') { await press(btn('Places')); await press([...dock().querySelectorAll('.wk-exp-place')].find(b => b.textContent.includes('Courtyard'))); }
    if (!dock().querySelector('.wk-exp-stage').hidden) await press(btn('World'));
    assert.deepEqual(ids(), ['courtyard', 'pin:old pier'], 'it opens on the map you are in'); assert.equal(up().hidden, false);
    await press(up()); assert.deepEqual(ids(), ['pin:far town', 'pin:monastery']); assert.equal(up().hidden, true); assert.ok(pin('pin:monastery').classList.contains('is-you'), 'you are in there');
    await press(pin('pin:monastery')); assert.deepEqual(ids(), ['courtyard', 'pin:old pier'], 'one tap opens it'); assert.equal(title(), 'Courtyard', 'and moves nobody');
    await press(pin('pin:old pier')); await press(btn('Go there')); assert.equal(title(), 'Old Pier'); assert.deepEqual(ids(), ['courtyard', 'pin:old pier'], 'the inner map stays open');
    await press(up()); await press(pin('pin:far town')); await press(btn('Go there')); assert.equal(title(), 'Far Town'); assert.deepEqual(ids(), ['pin:far town', 'pin:monastery']);
    await press(pin('pin:monastery')); assert.ok(btn('Go there'), 'the place itself can be gone to as well'); await press(btn('Go there')); assert.equal(title(), 'Monastery');
    await close();
});

test('the map maker makes a map inside a pin, and moving the pin keeps it', async () => {
    const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js');
    for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, { maps: maps(false), away: {}, worlds: { [s.matchWorld]: { picture: '', pins: [{ x: 10, y: 10, place: 'library', name: 'Library' }] } } });
    const host = t.document.createElement('div'); t.document.body.append(host); const flush = await renderExploreMaps(host, { world: true }); await settle();
    const b = (words) => [...host.querySelectorAll('.wk-exped-world button')].find(n => n.textContent.includes(words)); const map = () => Object.values(Object.values(saved.systems)[0].worlds)[0];
    const put = (id, x) => { const n = host.querySelector('.wk-exped-wfield'); n.__rect = { left: 0, top: 0, width: 200, height: 100 }; const what = host.querySelector('.wk-exped-world select'); what.value = id; t.fire(what, 'change'); t.fire(n, 'click', { clientX: x, clientY: 50 }); };
    t.fire(b('Add its map'), 'click'); t.fire(b('Start without a picture'), 'click'); await settle(); put('courtyard', 100); await flush(); await settle();
    assert.deepEqual(map().pins[0].map.pins, [{ x: 50, y: 50, place: 'courtyard', name: 'Courtyard' }]);
    t.fire(b('Back to the world map'), 'click'); put('library', 40); await flush(); await settle(); assert.equal(map().pins[0].x, 20); assert.equal(map().pins[0].map.pins.length, 1, 'the map inside moved along'); assert.ok(b('Its map')); host.remove();
});

for (const device of ['desktop', 'phone']) test(`${device}: the guide makes a world with a map inside it, from names and taps`, async () => {
    t.setDevice(device); const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js');
    for (const k of Object.keys(saved)) delete saved[k]; Object.assign(saved, { maps: maps(false), away: {} });
    const host = t.document.createElement('div'); t.document.body.append(host); const flush = await renderExploreMaps(host, { world: true, guide: true }); await settle();
    const q = (s) => host.querySelector(`.wk-exped-world ${s}`); const b = (words) => [...host.querySelectorAll('.wk-exped-world button')].find(n => n.textContent.includes(words));
    const press = async (words) => { assert.ok(b(words), words); t.fire(b(words), 'click'); await settle(); }; const says = () => q('.wk-exped-step').textContent;
    const tap = (x, y) => { const n = q('.wk-exped-wfield'); n.__rect = { left: 0, top: 0, width: 100, height: 100 }; t.fire(n, 'click', { clientX: x, clientY: y }); };
    await press('Next'); assert.ok(q('textarea'), 'no names: it stays');
    const area = q('textarea'); area.value = 'Harbour\n- Library\n- Pier\nLost Isle\n- Cave\nForest'; t.fire(area, 'input'); await press('Next');
    assert.match(says(), /picture of your world/); await press('Go on without a picture');
    assert.match(says(), /where Harbour is/); tap(10, 10); assert.match(says(), /where Lost Isle is/); await press('Undo'); assert.match(says(), /where Harbour is/); tap(20, 20);
    await press('Skip'); assert.match(says(), /where Forest is/); tap(70, 70);
    assert.match(says(), /picture of Harbour/, 'the map inside comes next'); await press('Go on without a picture'); tap(30, 30); tap(40, 40);
    assert.ok(!q('.wk-exped-step'), 'done; the skipped island\'s cave is not asked');
    await flush(); await settle(); const map = Object.values(Object.values(saved.systems)[0].worlds)[0];
    assert.deepEqual(map.pins.map(p => [p.name, p.x]), [['Harbour', 20], ['Forest', 70]]); assert.deepEqual(map.pins[0].map.pins, [{ x: 30, y: 30, place: 'library', name: 'Library' }, { x: 40, y: 40, place: '', name: 'Pier' }]);
    await press('Add several places'); const more = q('textarea'); more.value = 'Forest\n- Old Oak\nHill'; t.fire(more, 'input'); await press('Next'); assert.match(says(), /where Hill is/, 'what is there already is not asked again');
    await press('Stop here'); assert.ok(b('Add several places')); host.remove();
});

test('the card of a pin adds a map inside it, and the editor opens there', async () => {
    t.setDevice('desktop'); await close();
    for (const k of Object.keys(saved)) delete saved[k];
    Object.assign(saved, { maps: maps(false), away: {}, worlds: { [s.matchWorld]: { picture: '', pins: [{ x: 20, y: 30, place: 'courtyard' }, { x: 60, y: 60, name: 'Far Town' }] } } });
    globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: header('Courtyard') }]; await eventSource.emit('chat_id_changed'); await open();
    const btn = (words) => [...dock().querySelectorAll('button')].find(b => b.textContent.includes(words) && !b.hidden); const press = async (n) => { t.fire(n, 'click', { detail: 0 }); await settle(); };
    if (!dock().querySelector('.wk-exp-stage').hidden) await press(btn('World'));
    await press(dock().querySelector('.wk-exp-pin[data-id="pin:far town"]')); assert.ok(btn('Add a map inside')); assert.ok(btn('Go there')); await close();
    const { renderExploreMaps } = await t.load('modules/scene/explore-editor.js'); const host = t.document.createElement('div'); t.document.body.append(host); await renderExploreMaps(host, { world: true, inside: 'pin:far town' }); await settle();
    assert.match(host.querySelector('.wk-exped-world').textContent, /The map inside Far Town/); assert.ok(host.querySelector('.wk-exped-world').open); host.remove();
});
