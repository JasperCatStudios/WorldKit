import { SIDE, EXPLORE_FORMAT, normalizeSet, normalizeSets, placeName, readShared, guessSpots, setsFor } from '../../src/explore-core.js';
import { loadSets, saveSets, savePicture, isKitSet } from '../../src/explore-store.js';
import { getActiveSystem } from '../../src/status-logic.js';
import { combatPrefs, activeCombatType } from '../../src/combat-access.js';
import { getSettings } from '../../src/settings.js';
import { offerDownload } from '../../src/utils.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { Popup } from '../../../../../popup.js';
import { activePreset, partnerList } from './activities-runtime.js';

/**
 * The maker of Explore maps (fork): sets of places, each a picture seen from above. Adding the pictures is enough; marking walls,
 * doors, things to do and who is often there is done by drawing on the picture. Everything is saved as it changes.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const button = (text, on, title = '') => { const b = el('button', 'menu_button', text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', on); return b; };
const line = (label, control) => { const l = el('label', 'wk-exped-line'); l.append(el('span', '', label), control); return l; };
const fail = (err) => { console.error('[Worldkit] Explore maps', err); toastr.error(err?.message || String(err), PRODUCT_NAME); };
const pick = (accept, multiple) => new Promise((done) => {
    const input = el('input'); input.type = 'file'; input.accept = accept; input.multiple = multiple;
    input.addEventListener('change', () => done([...input.files])); input.addEventListener('cancel', () => done([]));
    input.click();
});
const TOOLS = [['wall', 'Wall', 'Drag over what cannot be walked on.'], ['floor', 'Floor', 'Drag to clear walls.'], ['door', 'Door', 'Tap where the way out is. Choose above where it leads.'], ['spot', 'To do', 'Tap where the activity chosen above is done.'], ['seat', 'Seat', 'Tap a chair or a bench. It may be on a wall tile.'], ['start', 'Start', 'Tap where the player comes in.'], ['rub', 'Remove mark', 'Tap a door, a seat or a thing to do to take it away.']];

/** The kind of world being played: the id of its combat rules. */
const kind = () => { try { return combatPrefs().activeType || ''; } catch { return ''; } };

export async function renderExploreEditor(host, { onDone = null } = {}) {
    host.replaceChildren(el('p', 'notes', 'Opening the maps...'));
    let sets;
    try { sets = await loadSets(); } catch (err) { host.replaceChildren(el('p', 'notes', err.message)); return; }
    let setId = (setsFor(sets, getActiveSystem(), kind())[0] || sets[0])?.id || ''; let placeId = ''; let tool = 'wall'; let target = ''; let doing = ''; let timer = 0;
    const theSet = () => sets.find(s => s.id === setId) || null;
    const thePlace = () => theSet()?.places.find(p => p.id === placeId) || null;
    const write = () => { clearTimeout(timer); timer = 0; return saveSets(sets).catch(fail); };
    const save = () => { clearTimeout(timer); timer = setTimeout(write, 500); };
    const addSet = (raw) => { sets = normalizeSets({ sets: [...sets, raw] }); setId = sets.at(-1).id; placeId = ''; };

    async function addPlaces() {
        const files = await pick('image/*', true);
        if (!files.length) return;
        if (!theSet()) addSet({ name: getActiveSystem() || 'My maps', worlds: [getActiveSystem()].filter(Boolean) });
        const into = setId; let cut = 0; let added = 0;
        const note = el('p', 'notes'); note.setAttribute('aria-live', 'polite'); host.prepend(note);
        for (const [i, file] of files.entries()) {
            note.textContent = `Adding ${i + 1} of ${files.length}: ${file.name}`;
            try {
                const name = placeName(file.name);
                const made = await savePicture(file, name);
                const set = sets.find(s => s.id === into);
                if (!set) break;
                Object.assign(set, normalizeSet({ ...set, places: [...set.places, { name, picture: made.picture, spots: guessSpots(name) }] }));
                added++; if (made.cut) cut++;
            } catch (err) { fail(err); }
        }
        await write();
        if (added) toastr.success(`Added ${added} place${added === 1 ? '' : 's'}.${cut ? ` ${cut} ${cut === 1 ? 'was' : 'were'} not square, so only the middle is used.` : ''}`, PRODUCT_NAME);
        if (host.isConnected) draw();
    }
    async function open() {
        const [file] = await pick('.json,application/json', false);
        if (!file) return;
        const read = readShared(await file.text());
        if (!read.ok) { toastr.warning(read.reason, PRODUCT_NAME); return; }
        addSet({ ...read.set, id: '' }); save(); draw();
    }

    function draw() {
        const set = theSet();
        const top = el('div', 'wk-exped-row');
        if (sets.length) {
            const choose = el('select', 'text_pole'); choose.setAttribute('aria-label', 'Set of maps');
            for (const s of sets) choose.append(new Option(`${s.name} (${s.places.length})`, s.id));
            choose.value = setId; choose.addEventListener('change', () => { setId = choose.value; placeId = ''; draw(); });
            top.append(choose);
        }
        top.append(button('New set', () => { addSet({ name: 'New maps', worlds: [getActiveSystem()].filter(Boolean) }); save(); draw(); }, 'One set for each series or world'), button('Open a shared set', () => open().catch(fail), 'A .json file saved with Share'));
        if (onDone) top.append(button('Done', () => { if (timer) void write().then(onDone); else onDone(); }));
        const parts = [top];
        if (!sets.length) parts.push(el('p', 'notes', 'Add square pictures of places seen from above. Each becomes a place named after its file, and that is all it needs.'), button('Add pictures', () => addPlaces().catch(fail)));
        if (set) {
            const name = el('input', 'text_pole'); name.type = 'text'; name.value = set.name; name.maxLength = 60;
            name.addEventListener('change', () => { set.name = name.value.trim() || set.name; name.value = set.name; save(); });
            const world = el('select', 'text_pole'); world.append(new Option('Every world', ''));
            for (const w of [...new Set([...Object.keys(getSettings().statusTracker?.presets || {}), getActiveSystem(), ...set.worlds].filter(Boolean))]) world.append(new Option(w, w));
            const mine = kind(); if (mine) world.append(new Option(`Every world with the rules of ${activeCombatType()?.name || mine}`, `kind:${mine}`));
            if (set.type && set.type !== mine) world.append(new Option(`Every world of one kind (${set.type})`, `kind:${set.type}`));
            world.multiple = false; world.value = set.worlds[0] || (set.type ? `kind:${set.type}` : '');
            world.addEventListener('change', () => { const k = world.value.startsWith('kind:') ? world.value.slice(5) : ''; set.type = k; set.worlds = world.value && !k ? [world.value] : []; save(); });
            const acts = el('div', 'wk-exped-row');
            acts.append(button('Add pictures', () => addPlaces().catch(fail), 'One or many'), button('Share', () => offerDownload({ format: EXPLORE_FORMAT, version: 1, set }, `${set.id}.explore.json`), 'Saves this set as a file. The pictures themselves are not in it.'),
                button(isKitSet(set) ? 'Undo my changes' : 'Delete this set', async () => { if (!await Popup.show.confirm(isKitSet(set) ? 'Undo your changes to these maps?' : 'Delete these maps?', isKitSet(set) ? 'They go back to how the Content Kit has them. To take them off this computer, use Remove in the Content Kit.' : 'The places and everything marked in them go. The picture files stay.')) return; const kit = isKitSet(set); sets = sets.filter(s => s !== set); setId = sets[0]?.id || ''; placeId = ''; await write(); if (kit) sets = await loadSets().catch((err) => { fail(err); return sets; }); if (kit) setId = set.id; if (host.isConnected) draw(); }));
            const grid = el('div', 'wk-exp-places');
            for (const p of set.places) {
                const b = el('button', `wk-exp-place${p.id === placeId ? ' is-here' : ''}`); b.type = 'button';
                const pic = el('span', 'wk-exp-thumb'); if (p.picture) pic.style.backgroundImage = `url("${p.picture}")`;
                b.append(pic, el('strong', '', p.name), el('small', '', (p.rows.some(r => r.includes('#')) || p.doors.length) ? 'Marked' : 'Nothing marked'));
                b.addEventListener('click', () => { placeId = p.id === placeId ? '' : p.id; draw(); host.querySelector('.wk-exped-place')?.scrollIntoView?.({ block: 'start' }); });
                grid.append(b);
            }
            parts.push(line('Name', name), line('For', world), acts, ...(thePlace() ? [placeEditor(set, thePlace())] : []), grid, el('strong', '', 'Never on these maps'), el('p', 'notes', 'Enemies, or people from somewhere else. Everybody else may be met here.'), peopleList(set, 'away', 'Somebody who is never here'));
        }
        host.replaceChildren(...parts);
    }

    /** Names to add and take away: the list `key` of a set or a place. */
    function peopleList(owner, key, what) {
        const box = el('div', 'wk-exped-people');
        const show = () => {
            const add = el('select', 'text_pole'); add.setAttribute('aria-label', what); add.append(new Option('Add somebody...', ''));
            for (const p of partnerList()) if (!owner[key].includes(p.name)) add.append(new Option(p.name, p.name));
            add.addEventListener('change', () => { if (!add.value) return; owner[key].push(add.value); save(); show(); });
            box.replaceChildren(...owner[key].map(n => { const b = button(`${n} ✕`, () => { owner[key] = owner[key].filter(q => q !== n); save(); show(); }); b.setAttribute('aria-label', `Take ${n} off this list`); return b; }), add);
        };
        show();
        return box;
    }

    function placeEditor(set, place) {
        const box = el('div', 'wk-exped-place');
        const name = el('input', 'text_pole'); name.type = 'text'; name.value = place.name; name.maxLength = 60;
        name.addEventListener('change', () => { place.name = name.value.trim() || place.name; name.value = place.name; save(); });
        const size = el('input'); size.type = 'range'; size.min = '0.4'; size.max = '2'; size.step = '0.1'; size.value = String(place.size);
        size.addEventListener('input', () => { place.size = Number(size.value); save(); });
        const about = el('textarea', 'text_pole'); about.rows = 2; about.maxLength = 300; about.value = place.about; about.placeholder = 'A quiet stone yard with a fountain and four benches';
        about.addEventListener('change', () => { place.about = about.value.replace(/\s+/g, ' ').trim(); save(); });
        const also = el('input', 'text_pole'); also.type = 'text'; also.value = place.aliases.join(', '); also.placeholder = 'mess hall, cafeteria';
        also.addEventListener('change', () => { place.aliases = [...new Set(also.value.split(',').map(s => s.trim().slice(0, 80)).filter(Boolean))].slice(0, 12); save(); });
        const others = set.places.filter(p => p !== place);
        if (!others.some(p => p.id === target)) target = others[0]?.id || '';
        const leads = el('select', 'text_pole'); for (const p of others) leads.append(new Option(p.name, p.id)); leads.value = target;
        leads.addEventListener('change', () => { target = leads.value; });
        const known = activePreset().activities.filter(a => !a.off && !a.soon && !a.unsupported && a.kind !== 'explore');
        if (!known.some(a => a.id === doing)) doing = known[0]?.id || '';
        const what = el('select', 'text_pole'); for (const a of known) what.append(new Option(a.label, a.id)); what.value = doing;
        what.addEventListener('change', () => { doing = what.value; });
        const leadsLine = line('The door leads to', leads); const whatLine = line('What is done there', what);
        const hint = el('p', 'notes'); hint.setAttribute('aria-live', 'polite');
        const tools = el('div', 'wk-exped-row'); tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', 'What to draw');
        const showTool = () => { for (const b of tools.children) { b.classList.toggle('is-on', b.dataset.tool === tool); b.setAttribute('aria-pressed', String(b.dataset.tool === tool)); } leadsLine.hidden = tool !== 'door'; whatLine.hidden = tool !== 'spot'; hint.textContent = tool === 'door' && !others.length ? 'Add another place first.' : TOOLS.find(t => t[0] === tool)[2]; canvas.style.touchAction = ['wall', 'floor'].includes(tool) ? 'none' : 'manipulation'; };
        for (const [id, label] of TOOLS) { const b = button(label, () => { tool = id; showTool(); }); b.dataset.tool = id; tools.append(b); }

        const field = el('div', 'wk-exped-field'); if (place.picture) field.style.backgroundImage = `url("${place.picture}")`;
        const canvas = el('canvas'); canvas.width = canvas.height = SIDE * 32; canvas.tabIndex = 0;
        canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', 'The place. The arrow keys move, Space draws.');
        const c = canvas.getContext('2d'); let cursor = null; let drawing = false; let old = null;
        const paint = () => {
            if (!c) return;
            c.clearRect(0, 0, canvas.width, canvas.height);
            c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1; c.beginPath();
            for (let i = 1; i < SIDE; i++) { c.moveTo(i * 32, 0); c.lineTo(i * 32, SIDE * 32); c.moveTo(0, i * 32); c.lineTo(SIDE * 32, i * 32); }
            c.stroke();
            c.fillStyle = 'rgba(226,60,50,0.5)';
            place.rows.forEach((r, y) => [...r].forEach((g, x) => { if (g === '#') c.fillRect(x * 32, y * 32, 32, 32); }));
            c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            const dot = (o, color, t) => { if (o.x === null) return; c.fillStyle = color; c.beginPath(); c.arc(o.x * 32 + 16, o.y * 32 + 16, 17, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText(t, o.x * 32 + 16, o.y * 32 + 17); };
            place.doors.forEach((d, i) => dot(d, '#2f6fd0', String(i + 1))); place.spots.forEach((s, i) => dot(s, '#a8740f', String(i + 1))); place.seats.forEach(s => dot(s, '#7a4aa8', '·')); dot(place.start, '#2c8a4a', 'S');
            if (cursor) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(cursor.x * 32 + 2, cursor.y * 32 + 2, 28, 28); }
        };
        const set1 = (x, y, g) => { place.rows[y] = place.rows[y].slice(0, x) + g + place.rows[y].slice(x + 1); };
        const use = (t) => {
            if (tool === 'wall' || tool === 'floor') set1(t.x, t.y, tool === 'wall' ? '#' : '.');
            else {
                if (tool === 'door' && target) { place.doors = [...place.doors.filter(d => d.x !== t.x || d.y !== t.y), { ...t, to: target }]; set1(t.x, t.y, '.'); }
                if (tool === 'spot' && doing) { place.spots = [...place.spots.filter(s => !(s.x === null && s.activity === doing) && (s.x !== t.x || s.y !== t.y)), { ...t, activity: doing, label: '' }]; set1(t.x, t.y, '.'); }
                if (tool === 'seat' && !place.seats.some(s => s.x === t.x && s.y === t.y)) place.seats = [...place.seats, { ...t }].slice(-60);
                if (tool === 'start') { place.start = { ...t }; set1(t.x, t.y, '.'); }
                if (tool === 'rub') { const far = (o) => o.x === null || Math.hypot(o.x - t.x, o.y - t.y) > 1.2; place.doors = place.doors.filter(far); place.seats = place.seats.filter(far); place.spots = place.spots.filter(s => s.x === null || far(s)); }
                marksList();
            }
            paint(); save();
        };
        const tileOf = (e) => { const r = canvas.getBoundingClientRect(); const v = (a) => Math.max(0, Math.min(SIDE - 1, Math.floor(a * SIDE))); return { x: v((e.clientX - r.left) / r.width), y: v((e.clientY - r.top) / r.height) }; };
        const brush = (from, to) => { const n = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1); for (let i = 0; i <= n; i++) set1(Math.round(from.x + (to.x - from.x) * i / n), Math.round(from.y + (to.y - from.y) * i / n), tool === 'wall' ? '#' : '.'); paint(); save(); };
        canvas.addEventListener('pointerdown', (e) => { if (e.button) return; cursor = null; old = tileOf(e); if (['wall', 'floor'].includes(tool)) { drawing = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ } brush(old, old); } });
        canvas.addEventListener('pointermove', (e) => { if (!drawing) return; const t = tileOf(e); if (t.x !== old.x || t.y !== old.y) { brush(old, t); old = t; } });
        for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { drawing = false; });
        canvas.addEventListener('click', (e) => { if (!['wall', 'floor'].includes(tool)) use(tileOf(e)); });
        canvas.addEventListener('keydown', (e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
            if (!d && e.code !== 'Space') return;
            e.preventDefault(); cursor ||= { x: 12, y: 12 };
            if (d) cursor = { x: Math.max(0, Math.min(SIDE - 1, cursor.x + d[0])), y: Math.max(0, Math.min(SIDE - 1, cursor.y + d[1])) }; else { use({ ...cursor }); return; }
            paint();
        });
        field.append(canvas);

        const marks = el('ul', 'wk-exped-marks');
        function marksList() {
            const row = (t, off) => { const li = el('li'); const b = button('Remove', () => { off(); marksList(); paint(); save(); }); b.setAttribute('aria-label', `Remove ${t}`); li.append(el('span', '', t), b); return li; };
            marks.replaceChildren(
                ...place.doors.map((d, i) => row(`Door ${i + 1}: to ${set.places.find(p => p.id === d.to)?.name || 'a place that is gone'}`, () => { place.doors = place.doors.filter(q => q !== d); })),
                ...place.spots.map((s, i) => row(`To do ${i + 1}: ${known.find(a => a.id === s.activity)?.label || s.activity}${s.x === null ? ' (a button under the map)' : ''}`, () => { place.spots = place.spots.filter(q => q !== s); })),
            );
        }
        const rest = el('div', 'wk-exped-row');
        rest.append(button('Clear the walls', () => { place.rows = place.rows.map(() => '.'.repeat(SIDE)); paint(); save(); }),
            button('Delete this place', async () => {
                if (!await Popup.show.confirm('Delete this place?', 'What is marked in it goes too. The picture file stays.')) return;
                set.places = set.places.filter(p => p !== place); for (const p of set.places) p.doors = p.doors.filter(d => d.to !== place.id);
                placeId = ''; save(); draw();
            }));
        box.append(line('Place', name), line('What it is like', about), line('Also called', also), line('Size of people', size), tools, leadsLine, whatLine, hint, field, marks, el('strong', '', 'Often here'), peopleList(place, 'people', 'Somebody who is often here'), rest);
        showTool(); paint(); marksList();
        return box;
    }
    draw();
}
