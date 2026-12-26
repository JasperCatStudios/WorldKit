import { SIDE, EXPLORE_FORMAT, normalizePlace, placeName, readShared, guessSpots, migrateSets, normalizeMaps } from '../../src/explore-core.js';
import { loadAllMaps, saveMaps, savePicture, fetchKitWorld } from '../../src/explore-store.js';
import { sceneSettings, saveSceneSettings, notifyLocationsChanged, rematchScene } from '../../src/scene-state.js';
import { addLocation, foldPlace, treeOrder, pathLabel } from '../../src/scene-locations.js';
import { worldEditor } from './explore-worldeditor.js';
import { offerDownload } from '../../src/utils.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { Popup, POPUP_TYPE } from '../../../../../popup.js';
import { activePreset, partnerList } from '../activities/activities-runtime.js';

/**
 * The maker of Explore's maps (fork, Scene module). A map belongs to a place of the Scene: the picture of it seen from
 * above, and what is marked on it by drawing (walls, doors to other places, things to do, seats, parts of the picture in
 * front of people, where you come in, who is often there). Adding a picture is enough to walk on it. Everything is saved
 * as it changes, in user/files/worldkit-explore.json; the pictures go to user/images/worldkit-explore.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const button = (text, on, title = '') => { const b = el('button', 'menu_button', text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', on); return b; };
const line = (label, control) => { const l = el('label', 'wk-exped-line'); l.append(el('span', '', label), control); return l; };
const fail = (err) => { console.error('[Worldkit] Explore maps', err); try { toastr.error(err?.message || String(err), PRODUCT_NAME); } catch { /* no toastr */ } };
const pick = (accept, multiple) => new Promise((done) => {
    const input = el('input'); input.type = 'file'; input.accept = accept; input.multiple = multiple;
    input.addEventListener('change', () => done([...input.files])); input.addEventListener('cancel', () => done([]));
    input.click();
});
const TOOLS = [
    ['wall', 'Wall', 'Drag over what cannot be walked on.'], ['floor', 'Floor', 'Drag to clear walls.'],
    ['door', 'Door', 'Tap where the way out is. Choose above where it leads.'], ['spot', 'To do', 'Tap where the activity chosen above is done.'],
    ['seat', 'Seat', 'Tap a chair or a bench: somebody can sit there. Tap it again to take it away.'],
    ['front', 'In front', 'Drag a box over a part of the picture that is in front of people, such as a desk or an arch. It is drawn again over them. Tap inside a box to take it away.'],
    ['start', 'Start', 'Tap where the player comes in.'], ['rub', 'Remove mark', 'Tap a door, a thing to do or a seat to take it away.'],
];

/** The Scene place a name belongs to (its name or an exact other name), in this world or with none. */
function findPlace(list, name, world) {
    const key = foldPlace(name);
    const fits = (l) => (!world || !l.world || l.world === world) && (foldPlace(l.name) === key || l.aliases.some(a => !a.isRegex && foldPlace(a.pattern) === key));
    return list.find(l => fits(l) && l.world === world)?.id || list.find(fits)?.id || null;
}

/**
 * Draws the maps of the Scene's places into `host`: which places have one, adding pictures, and the place being edited.
 * @param {HTMLElement} host
 * @param {{ placeId?: string, world?: boolean, inside?: string, guide?: boolean }} [opts] the place to open first; world: the world map is open, on the map inside a pin or with the guide
 * @returns {Promise<() => Promise<void>>} flush: saves what is waiting
 */
export async function renderExploreMaps(host, { placeId = '', world: worldOpen = false, inside = '', guide = false } = {}) {
    host.classList.add('wk-exped');
    host.replaceChildren(el('p', 'notes', 'Opening the maps...'));
    let store; let all;
    const read = async () => { all = await loadAllMaps(); store = all.own; };
    try { await read(); } catch (err) { host.replaceChildren(el('p', 'notes', err.message)); return async () => {}; }
    const s = sceneSettings();
    let open = placeId; let tool = 'wall'; let target = ''; let doing = ''; let timer = 0;
    const world = () => s.matchWorld;
    const write = () => { clearTimeout(timer); timer = 0; return saveMaps(store).catch(fail); };
    const save = () => { clearTimeout(timer); timer = setTimeout(write, 500); };
    // The Scene's places, then those only a Content Kit pack knows.
    const places = () => [...treeOrder(s.locations, { world: world() }).map(r => r.entry).filter(l => !world() || !l.world || l.world === world()), ...all.locations.filter(l => l.kit)];
    const mapOf = (id) => store.maps[id] || null;
    const kitMap = (id) => (!store.maps[id] && all.kit.has(id) ? all.store.maps[id] : null);
    /** A map of the kit becomes yours: it can be changed, and a place only the kit knew joins the Scene's places. */
    async function makeMine(id) {
        const map = kitMap(id); if (!map) return id;
        let loc = s.locations.find(l => l.id === id);
        if (!loc) { loc = addLocation(s.locations, { name: map.name, world: world() }); loc.aliases = map.aliases.map(pattern => ({ pattern, isRegex: false })); }
        store.maps[loc.id] = normalizePlace({ ...map, id: loc.id }); store.maps[loc.id].id = loc.id;
        if (loc.id !== id) placesChanged();
        await write(); await read(); return loc.id;
    }
    const placesChanged = () => { saveSceneSettings(); notifyLocationsChanged(); rematchScene(); };

    async function addPictures(forId = '') {
        const files = await pick('image/*', !forId);
        if (!files.length) return;
        const note = el('p', 'notes'); note.setAttribute('aria-live', 'polite'); host.prepend(note);
        let cut = 0; let added = 0; let made = 0;
        for (const [i, file] of files.entries()) {
            note.textContent = `Adding ${i + 1} of ${files.length}: ${file.name}`;
            try {
                const name = placeName(file.name);
                const pic = await savePicture(file, name);
                let id = forId || findPlace(s.locations, name, world());
                if (!id) { id = addLocation(s.locations, { name, world: world() }).id; made++; }
                const loc = s.locations.find(l => l.id === id);
                store.maps[id] = normalizePlace({ ...(mapOf(id) || { spots: guessSpots(loc?.name || name) }), id, name: loc?.name || name, picture: pic.picture });
                added++; if (pic.cut) cut++;
                if (!open) open = id;
            } catch (err) { fail(err); }
        }
        if (made) placesChanged();
        await write();
        if (added) toastr.success(`Added ${added} map${added === 1 ? '' : 's'}${made ? `, ${made} of them new places` : ''}.${cut ? ` ${cut} ${cut === 1 ? 'was' : 'were'} not square, so only the middle is used.` : ''}`, PRODUCT_NAME);
        await read();
        if (host.isConnected) draw();
    }

    /** A shared file: the old Explore sets, or a file saved with Share. Its places go to Scene places of the same names. */
    async function openShared() {
        const [file] = await pick('.json,application/json', false);
        if (!file) return;
        const read = readShared(await file.text());
        if (!read.ok) { toastr.warning(read.reason, PRODUCT_NAME); return; }
        const set = { ...read.set, worlds: read.set.worlds.length ? read.set.worlds : [world()].filter(Boolean) };
        const moved = migrateSets([set], { find: (n, w) => findPlace(s.locations, n, w), add: (n, w) => addLocation(s.locations, { name: n, world: w }).id });
        const got = normalizeMaps(moved);
        Object.assign(store.maps, got.maps);
        for (const [w, names] of Object.entries(got.away)) store.away[w] = [...new Set([...(store.away[w] || []), ...names])];
        if (read.set.world && !store.worlds[world()]) store.worlds[world()] = read.set.world;
        if (moved.added.length) placesChanged();
        await write();
        toastr.success(`${moved.moved} map${moved.moved === 1 ? '' : 's'} added${moved.added.length ? `, ${moved.added.length} of them new places` : ''}.`, PRODUCT_NAME);
        await read(); draw();
    }
    function share() {
        const list = places().filter(l => mapOf(l.id));
        const set = { name: world() || 'My maps', worlds: [world()].filter(Boolean), away: store.away[world()] || [], places: list.map(l => ({ ...mapOf(l.id), id: l.id, name: l.name })), ...(store.worlds[world()] ? { world: store.worlds[world()] } : {}) };
        offerDownload({ format: EXPLORE_FORMAT, version: 1, set }, `${(world() || 'maps').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.explore.json`);
    }

    function draw() {
        const top = el('div', 'wk-exped-row');
        top.append(button('Add map pictures', () => addPictures().catch(fail), 'Each picture becomes the map of the place of its name, or of a new place'),
            button('Open a shared file', () => openShared().catch(fail), 'A .json file saved with Share'),
            button('Share', share, 'Saves these maps as a file. The pictures themselves are not in it.'));
        const parts = [top, el('p', 'notes', `Places of ${world() || 'every world'} (Scene, Places and backgrounds, Match places of). A place with a map can be walked on; its chat background is the place's own picture.`)];
        parts.push(worldEditor({ store, world: world(), places: places(), locations: all.locations, kitWorld: all.worldFromKit ? all.worldMap : null, pick: async () => (await pick('image/*', false))[0] || null, savePicture, fetchKit: fetchKitWorld, save, write, fail, open: worldOpen, inside, guide })); inside = ''; guide = false;
        parts.at(-1).addEventListener('toggle', (e) => { worldOpen = e.target.open; });
        const grid = el('div', 'wk-exp-places');
        for (const l of places()) {
            const m = mapOf(l.id) || kitMap(l.id);
            const b = el('button', `wk-exp-place${l.id === open ? ' is-here' : ''}${m ? '' : ' is-empty'}`); b.type = 'button';
            const pic = el('span', 'wk-exp-thumb'); if (m?.picture) pic.style.backgroundImage = `url("${m.picture}")`;
            b.append(pic, el('strong', '', l.name), el('small', '', kitMap(l.id) ? 'Content Kit' : m ? (m.rows.some(r => r.includes('#')) || m.doors.length ? 'Map, marked' : 'Map') : 'No map'));
            b.addEventListener('click', () => { open = l.id === open ? '' : l.id; draw(); host.querySelector('.wk-exped-place')?.scrollIntoView?.({ block: 'start' }); });
            grid.append(b);
        }
        if (!places().length) parts.push(el('p', 'notes', 'No places yet. Add map pictures: each becomes a place named after its file.'));
        const loc = all.locations.find(l => l.id === open) || s.locations.find(l => l.id === open);
        if (loc) parts.push(placeEditor(loc));
        store.away[world()] ||= [];
        parts.push(grid, el('strong', '', 'Never on these maps'), el('p', 'notes', 'Enemies, or people from somewhere else. Everybody else may be met here.'), peopleList({ get list() { return store.away[world()]; }, set list(v) { store.away[world()] = v; } }, 'Somebody who is never here'));
        host.replaceChildren(...parts);
    }

    /** Names to add and take away. */
    function peopleList(owner, what) {
        const box = el('div', 'wk-exped-people');
        const show = () => {
            const add = el('select', 'text_pole'); add.setAttribute('aria-label', what); add.append(new Option('Add somebody...', ''));
            for (const p of partnerList()) if (!owner.list.includes(p.name)) add.append(new Option(p.name, p.name));
            add.addEventListener('change', () => { if (!add.value) return; owner.list = [...owner.list, add.value]; save(); show(); });
            box.replaceChildren(...owner.list.map(n => { const b = button(`${n} ✕`, () => { owner.list = owner.list.filter(q => q !== n); save(); show(); }); b.setAttribute('aria-label', `Take ${n} off this list`); return b; }), add);
        };
        show();
        return box;
    }

    function placeEditor(loc) {
        const box = el('div', 'wk-exped-place');
        const place = mapOf(loc.id);
        const headline = el('strong', 'wk-exped-title', loc.kit ? loc.name : pathLabel(s.locations, loc));
        if (kitMap(loc.id)) {
            box.append(headline, el('p', 'notes', `This map came with the Content Kit${loc.kit ? ', and the place is not in your Scene list yet' : ''}. It can be walked on as it is. To change it, make it yours; deleting your copy brings the kit's back.`),
                button('Change this map', () => { makeMine(loc.id).then((id) => { open = id; if (host.isConnected) draw(); }).catch(fail); }));
            return box;
        }
        if (!place) {
            box.append(headline, el('p', 'notes', 'This place has no map yet. Add a picture of it seen from above.'), button('Add a picture', () => addPictures(loc.id).catch(fail)));
            return box;
        }
        const size = el('input'); size.type = 'range'; size.min = '0.4'; size.max = '2'; size.step = '0.1'; size.value = String(place.size);
        size.addEventListener('input', () => { place.size = Number(size.value); save(); });
        const indoors = el('input'); indoors.type = 'checkbox'; indoors.checked = place.indoors;
        indoors.addEventListener('change', () => { place.indoors = indoors.checked; save(); });
        const about = el('textarea', 'text_pole'); about.rows = 2; about.maxLength = 300; about.value = place.about; about.placeholder = 'A quiet stone yard with a fountain and four benches';
        about.addEventListener('change', () => { place.about = about.value.replace(/\s+/g, ' ').trim(); save(); });
        const others = places().filter(l => l.id !== loc.id);
        if (!others.some(p => p.id === target)) target = others.find(p => mapOf(p.id) || kitMap(p.id))?.id || others[0]?.id || '';
        const leads = el('select', 'text_pole'); for (const p of others) leads.append(new Option(`${p.name}${mapOf(p.id) || kitMap(p.id) ? '' : ' (no map yet)'}`, p.id)); leads.value = target;
        leads.addEventListener('change', () => { target = leads.value; });
        const known = activePreset().activities.filter(a => !a.off && !a.soon && !a.unsupported && a.kind !== 'explore');
        if (!known.some(a => a.id === doing)) doing = known[0]?.id || '';
        const what = el('select', 'text_pole'); for (const a of known) what.append(new Option(a.label, a.id)); what.value = doing;
        what.addEventListener('change', () => { doing = what.value; });
        const leadsLine = line('The door leads to', leads); const whatLine = line('What is done there', what);
        const hint = el('p', 'notes'); hint.setAttribute('aria-live', 'polite');
        const tools = el('div', 'wk-exped-row'); tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', 'What to draw');
        const drags = (t) => ['wall', 'floor', 'front'].includes(t);
        const showTool = () => {
            for (const b of tools.children) { b.classList.toggle('is-on', b.dataset.tool === tool); b.setAttribute('aria-pressed', String(b.dataset.tool === tool)); }
            leadsLine.hidden = tool !== 'door'; whatLine.hidden = tool !== 'spot';
            hint.textContent = tool === 'door' && !others.length ? 'Add another place first.' : TOOLS.find(t => t[0] === tool)[2];
            canvas.style.touchAction = drags(tool) ? 'none' : 'manipulation';
        };
        for (const [id, label] of TOOLS) { const b = button(label, () => { tool = id; showTool(); }); b.dataset.tool = id; tools.append(b); }

        const field = el('div', 'wk-exped-field'); if (place.picture) field.style.backgroundImage = `url("${place.picture}")`;
        const canvas = el('canvas'); canvas.width = canvas.height = SIDE * 32; canvas.tabIndex = 0;
        canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', 'The place. The arrow keys move, Space draws.');
        const c = canvas.getContext('2d'); let cursor = null; let drawing = false; let old = null; let boxFrom = null; let boxTo = null;
        const paint = () => {
            if (!c) return;
            c.clearRect(0, 0, canvas.width, canvas.height);
            c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1; c.beginPath();
            for (let i = 1; i < SIDE; i++) { c.moveTo(i * 32, 0); c.lineTo(i * 32, SIDE * 32); c.moveTo(0, i * 32); c.lineTo(SIDE * 32, i * 32); }
            c.stroke();
            c.fillStyle = 'rgba(226,60,50,0.5)';
            place.rows.forEach((r, y) => [...r].forEach((g, x) => { if (g === '#') c.fillRect(x * 32, y * 32, 32, 32); }));
            c.setLineDash([8, 6]); c.lineWidth = 3; c.strokeStyle = '#ffd77a';
            for (const f of place.fronts) c.strokeRect(f.x * 32 + 2, f.y * 32 + 2, f.w * 32 - 4, f.h * 32 - 4);
            if (boxFrom && boxTo) { const b = boxOf(boxFrom, boxTo); c.strokeStyle = '#fff'; c.strokeRect(b.x * 32 + 2, b.y * 32 + 2, b.w * 32 - 4, b.h * 32 - 4); }
            c.setLineDash([]);
            c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            const dot = (o, color, t) => { if (o.x === null) return; c.fillStyle = color; c.beginPath(); c.arc(o.x * 32 + 16, o.y * 32 + 16, 15, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText(t, o.x * 32 + 16, o.y * 32 + 17); };
            place.seats.forEach(t => dot(t, '#7a4fb8', 'C'));
            place.doors.forEach((d, i) => dot(d, '#2f6fd0', String(i + 1))); place.spots.forEach((sp, i) => dot(sp, '#a8740f', String(i + 1))); dot(place.start, '#2c8a4a', 'S');
            if (cursor) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(cursor.x * 32 + 2, cursor.y * 32 + 2, 28, 28); }
        };
        const boxOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 });
        const set1 = (x, y, g) => { place.rows[y] = place.rows[y].slice(0, x) + g + place.rows[y].slice(x + 1); };
        const inBox = (f, t) => t.x >= f.x && t.x < f.x + f.w && t.y >= f.y && t.y < f.y + f.h;
        const use = (t) => {
            if (tool === 'wall' || tool === 'floor') set1(t.x, t.y, tool === 'wall' ? '#' : '.');
            else {
                if (tool === 'door' && target) { place.doors = [...place.doors.filter(d => d.x !== t.x || d.y !== t.y), { ...t, to: target }]; set1(t.x, t.y, '.'); }
                if (tool === 'spot' && doing) { place.spots = [...place.spots.filter(sp => !(sp.x === null && sp.activity === doing) && (sp.x !== t.x || sp.y !== t.y)), { ...t, activity: doing, label: '' }]; set1(t.x, t.y, '.'); }
                if (tool === 'seat') { const had = place.seats.some(q => q.x === t.x && q.y === t.y); place.seats = had ? place.seats.filter(q => q.x !== t.x || q.y !== t.y) : [...place.seats, { ...t }].slice(0, 60); }
                if (tool === 'front') { const hit = place.fronts.findIndex(f => inBox(f, t)); if (hit >= 0) place.fronts.splice(hit, 1); }
                if (tool === 'start') { place.start = { ...t }; set1(t.x, t.y, '.'); }
                if (tool === 'rub') { const far = (o) => o.x === null || Math.hypot(o.x - t.x, o.y - t.y) > 1.2; place.doors = place.doors.filter(far); place.spots = place.spots.filter(sp => sp.x === null || far(sp)); place.seats = place.seats.filter(far); }
                marksList();
            }
            paint(); save();
        };
        const tileOf = (e) => { const r = canvas.getBoundingClientRect(); const v = (a) => Math.max(0, Math.min(SIDE - 1, Math.floor(a * SIDE))); return { x: v((e.clientX - r.left) / r.width), y: v((e.clientY - r.top) / r.height) }; };
        const brush = (from, to) => { const n = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1); for (let i = 0; i <= n; i++) set1(Math.round(from.x + (to.x - from.x) * i / n), Math.round(from.y + (to.y - from.y) * i / n), tool === 'wall' ? '#' : '.'); paint(); save(); };
        canvas.addEventListener('pointerdown', (e) => {
            if (e.button) return; cursor = null; old = tileOf(e);
            if (!drags(tool)) return;
            drawing = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ }
            if (tool === 'front') { boxFrom = old; boxTo = old; paint(); } else brush(old, old);
        });
        canvas.addEventListener('pointermove', (e) => {
            if (!drawing) return; const t = tileOf(e);
            if (tool === 'front') { boxTo = t; paint(); return; }
            if (t.x !== old.x || t.y !== old.y) { brush(old, t); old = t; }
        });
        const endDrag = (e) => {
            if (drawing && tool === 'front' && boxFrom) {
                const end = e?.clientX !== undefined ? tileOf(e) : boxTo;
                const b = boxOf(boxFrom, end || boxFrom);
                // A tap inside a box takes it away; a drag makes one.
                if (b.w === 1 && b.h === 1 && place.fronts.some(f => inBox(f, boxFrom))) use(boxFrom);
                else { place.fronts = [...place.fronts, b].slice(-24); marksList(); save(); }
                boxFrom = boxTo = null; paint();
            }
            drawing = false;
        };
        canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', () => { boxFrom = boxTo = null; drawing = false; paint(); });
        canvas.addEventListener('click', (e) => { if (!drags(tool)) use(tileOf(e)); });
        canvas.addEventListener('keydown', (e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
            if (!d && e.code !== 'Space') return;
            e.preventDefault(); cursor ||= { x: 12, y: 12 };
            if (d) cursor = { x: Math.max(0, Math.min(SIDE - 1, cursor.x + d[0])), y: Math.max(0, Math.min(SIDE - 1, cursor.y + d[1])) };
            else if (tool === 'front') { if (!boxFrom) boxFrom = { ...cursor }; else { const b = boxOf(boxFrom, cursor); place.fronts = [...place.fronts, b].slice(-24); boxFrom = null; marksList(); save(); } }
            else { use({ ...cursor }); return; }
            boxTo = boxFrom ? { ...cursor } : null;
            paint();
        });
        field.append(canvas);

        const marks = el('ul', 'wk-exped-marks');
        function marksList() {
            const row = (t, off) => { const li = el('li'); const b = button('Remove', () => { off(); marksList(); paint(); save(); }); b.setAttribute('aria-label', `Remove ${t}`); li.append(el('span', '', t), b); return li; };
            const nameOf = (id) => all.locations.find(l => l.id === (all.kitIds.get(id) || id))?.name || s.locations.find(l => l.id === id)?.name || 'a place that is gone';
            marks.replaceChildren(
                ...place.doors.map((d, i) => row(`Door ${i + 1}: to ${nameOf(d.to)}`, () => { place.doors = place.doors.filter(q => q !== d); })),
                ...place.spots.map((sp, i) => row(`To do ${i + 1}: ${known.find(a => a.id === sp.activity)?.label || sp.activity}${sp.x === null ? ' (a button under the map)' : ''}`, () => { place.spots = place.spots.filter(q => q !== sp); })),
                ...(place.seats.length ? [row(`${place.seats.length} seat${place.seats.length === 1 ? '' : 's'}`, () => { place.seats = []; })] : []),
                ...place.fronts.map((f, i) => row(`In front ${i + 1}`, () => { place.fronts = place.fronts.filter(q => q !== f); })),
            );
        }
        const rest = el('div', 'wk-exped-row');
        rest.append(button('New picture', () => addPictures(loc.id).catch(fail), 'Another picture for this map; what is marked stays.'),
            button('Clear the walls', () => { place.rows = place.rows.map(() => '.'.repeat(SIDE)); paint(); save(); }),
            button('Delete this map', async () => {
                if (!await Popup.show.confirm('Delete this map?', 'What is marked on it goes too. The place stays in the Scene, and the picture file stays.')) return;
                delete store.maps[loc.id]; for (const m of Object.values(store.maps)) m.doors = m.doors.filter(d => d.to !== loc.id);
                await write(); await read(); if (host.isConnected) draw();
            }));
        const often = { get list() { return place.people; }, set list(v) { place.people = v; } };
        const indoorsLine = el('label', 'wk-exped-line'); indoorsLine.append(el('span', '', 'Under a roof'), indoors);
        indoorsLine.title = 'When the weather is drawn on the map, nothing falls here.';
        box.append(headline, line('What it is like', about), line('Size of people', size), indoorsLine, tools, leadsLine, whatLine, hint, field, marks, el('strong', '', 'Often here'), peopleList(often, 'Somebody who is often here'), rest);
        showTool(); paint(); marksList();
        return box;
    }
    draw();
    return async () => { if (timer) await write(); };
}

/** The maps in a window of their own (from the map's Edit button), opened on one place. Resolves when it is closed. */
export async function openMapEditor(placeId = '', { world = false, inside = '', guide = false } = {}) {
    const host = el('div', 'wk-exped wk-exped-popup');
    const flush = renderExploreMaps(host, { placeId, world, inside, guide });
    await new Popup(host, POPUP_TYPE.TEXT, '', { wide: true, large: true, okButton: 'Done', allowVerticalScrolling: true }).show();
    await (await flush)();
}
