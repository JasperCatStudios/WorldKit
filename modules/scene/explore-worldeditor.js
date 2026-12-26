import { normalizeWorld, resolvePins, allPins, pathToPin, LEVELS } from '../../src/explore-world.js';
import { placesFromText, guideMaps } from '../../src/explore-guide.js';
import { foldPlace } from '../../src/scene-locations.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { Popup } from '../../../../../popup.js';

/**
 * The world map's part of the map maker (fork, Scene module): a picture of the whole world, or none, and a pin for each place. A pin is
 * dropped by choosing a place and tapping where it is; the next place without a pin is chosen by itself. A pin can have a map inside it,
 * made in the same way. The guide does all of it in order: the names, a picture, then a tap for each place.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const button = (text, on, title = '') => { const b = el('button', 'menu_button', text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', on); return b; };
const OTHER = '+other';

/**
 * @param {{ store: object, world: string, places: object[], locations: object[], kitWorld: object|null, pick: () => Promise<File|null>, savePicture: Function,
 *           fetchKit: () => Promise<object|null>, save: () => void, write: () => Promise<void>, fail: (err: Error) => void, open?: boolean, inside?: string, guide?: boolean }} o
 *           inside: the id of a pin whose own map is opened first; guide: starts with the guide
 */
export function worldEditor({ store, world, places, locations, kitWorld, pick, savePicture, fetchKit, save, write, fail, open = false, inside: startIn = '', guide: startGuide = false }) {
    const box = el('details', 'wk-exped-world'); box.open = open; const head = el('summary', '', 'World map'); const body = el('div'); box.append(head, body);
    let chosen = ''; let named = '';
    /** The pins whose maps are open, from the outside in: none for the world map itself. */
    let inside = [];
    /** The guide while it runs: `maps` still to fill (the first is the one being filled), `names` to tap on it, `made` how many were put down. */
    let guide = null;
    const nameOf = (pin) => resolvePins({ pins: [pin] }, locations)[0]?.name || pin.name || 'a place that is gone';
    const mine = () => (inside.length ? inside.at(-1).map : store.worlds[world]) || null;
    const set = async (map) => { const made = normalizeWorld(map, inside.length); if (inside.length) inside.at(-1).map = made; else store.worlds[world] = made; await write(); box.open = true; draw(); };
    const picture = async () => {
        const file = await pick(); if (!file || !box.isConnected) return;
        const pic = await savePicture(file, 'world map', { whole: true });
        await set({ pins: [], ...(mine() || {}), picture: pic.picture });
    };
    const idOf = (name) => resolvePins({ pins: [{ x: 0, y: 0, name }] }, locations)[0]?.id || '';
    /** The pins to go through to be on the map inside this place, or null when it is on no map (or too deep). */
    const wayInto = (id) => {
        const path = pathToPin(store.worlds[world], locations, id); if (!path || path.length >= LEVELS) return null;
        const way = []; let map = store.worlds[world];
        for (const step of [...path, id]) { const pin = map?.pins.find(p => resolvePins({ pins: [p] }, locations)[0]?.id === step); if (!pin) return null; way.push(pin); map = pin.map; }
        return way;
    };
    const pinned = (id) => allPins(store.worlds[world], locations).some(p => p.id === id);
    const back = () => { const from = inside.at(-1); inside = inside.slice(0, -1); draw(); return from; };
    const nextFree = () => places.find(p => !pinned(p.id))?.id || '';

    /** The map to tap on: a tap, or Space where the cross is, gives a place on it in per cent. */
    function pinField(map, onDrop) {
        const field = el('div', `wk-exped-wfield${map.picture ? '' : ' is-bare'}`); field.tabIndex = 0; field.setAttribute('role', 'application'); field.setAttribute('aria-label', 'The world map. The arrow keys move the cross, Space puts the pin there.');
        if (map.picture) { const img = el('img'); img.alt = ''; img.draggable = false; img.src = map.picture; field.append(img); }
        const dots = el('div', 'wk-exped-wdots'); const cross = el('i', 'fa-solid fa-crosshairs wk-exped-wcross'); cross.hidden = true; field.append(dots, cross); const at = { x: 50, y: 50 };
        field.addEventListener('click', (e) => { const r = field.getBoundingClientRect(); if (!r.width || !r.height) return; cross.hidden = true; onDrop(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100); });
        field.addEventListener('keydown', (e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]; if (!d && e.code !== 'Space') return; e.preventDefault();
            if (d) { const by = e.shiftKey ? 5 : 1; at.x = Math.max(0, Math.min(100, at.x + d[0] * by)); at.y = Math.max(0, Math.min(100, at.y + d[1] * by)); cross.hidden = false; cross.style.left = `${at.x}%`; cross.style.top = `${at.y}%`; } else onDrop(at.x, at.y);
        });
        return { field, dots };
    }
    const drawDots = (dots, map) => dots.replaceChildren(...map.pins.map((p, i) => { const n = el('span', 'wk-exped-wdot', String(i + 1)); n.style.left = `${p.x}%`; n.style.top = `${p.y}%`; n.title = p.name; return n; }));

    /* ---- the guide */
    function beginGuide() { guide = { text: '', maps: null, names: [], made: 0, filled: 0, start: inside.length ? nameOf(inside.at(-1)) : '' }; box.open = true; draw(); }
    function endGuide() {
        const { made, filled } = guide; guide = null; inside = []; draw();
        if (made) toastr.success(`${made} place${made === 1 ? '' : 's'} on ${filled} map${filled === 1 ? '' : 's'}. World in Explore shows them.`, PRODUCT_NAME);
    }
    /** On to the next map that has places left. What is on a map already is not asked again. */
    function nextMap() {
        while (guide.maps.length) {
            const { inside: owner, names } = guide.maps[0];
            const way = owner ? wayInto(idOf(owner)) : [];
            // The place it would be in was skipped: so are the places in it.
            if (way) { inside = way; guide.names = names.filter(n => !pinned(idOf(n))); guide.of = guide.names.length; guide.counted = false; if (guide.names.length) { draw(); return; } }
            guide.maps.shift();
        }
        endGuide();
    }
    function drawGuide(map) {
        const on = inside.length ? nameOf(inside.at(-1)) : ''; const row = el('div', 'wk-exped-row'); const stop = button('Stop here', endGuide, 'What is on the maps already stays');
        const says = (title, ...notes) => { const t = el('strong', 'wk-exped-step', title); t.setAttribute('aria-live', 'polite'); return [t, ...notes.map(n => el('p', 'notes', n))]; };
        if (!guide.maps) {
            const area = el('textarea', 'text_pole'); area.rows = 8; area.value = guide.text; area.setAttribute('aria-label', 'The places, one on each line'); area.placeholder = 'Harbour City\n- Fish Market\n- Lighthouse\nOld Forest\nRoyal Castle\n- Throne Room';
            area.addEventListener('input', () => { guide.text = area.value; });
            row.append(button('Next', () => {
                const maps = guideMaps(placesFromText(guide.text), guide.start);
                if (!maps.length) { toastr.info('Write at least one place first.', PRODUCT_NAME); area.focus(); return; }
                guide.maps = maps; nextMap();
            }), button('Cancel', () => { guide = null; draw(); }));
            body.replaceChildren(...says(guide.start ? `Which places are in ${guide.start}?` : 'Which places are in your world?', 'One on each line. A dash in front puts a place inside the one above it, on a map of its own.', guide.start ? '' : world ? `These are for ${world}.` : 'No world is chosen in the Scene settings (Match places of), so every chat without one gets this map.'), area, row);
            area.focus({ preventScroll: true }); return;
        }
        if (!map) {
            row.append(button('Add a picture', () => { picture().catch(fail); }), button('Go on without a picture', () => { void set({ picture: '', pins: [] }).catch(fail); }), ...(on ? [button(`No map for ${on}`, () => { guide.maps.shift(); nextMap(); }, 'Its places are left out')] : []), stop);
            body.replaceChildren(...says(on ? `A picture of ${on}` : 'A picture of your world', `${on ? 'It' : 'The whole world'} seen from above or from far away, drawn, painted or made with an image generator. Without one you get a plain green map, and a picture can be added later.`), row);
            row.querySelector('button').focus({ preventScroll: true }); return;
        }
        const name = guide.names[0]; const { field, dots } = pinField(map, (x, y) => {
            const known = places.find(p => p.id === idOf(name)); map.pins.push(normalizeWorld({ pins: [{ x, y, place: known?.id || '', name: known?.name || name }] }).pins[0]);
            if (!guide.counted) { guide.counted = true; guide.filled++; }
            guide.made++; guide.last = { map, name }; save(); on1();
        });
        const on1 = () => { guide.names.shift(); if (guide.names.length) { draw(); body.querySelector('.wk-exped-wfield')?.focus({ preventScroll: true }); } else { guide.last = null; guide.maps.shift(); nextMap(); } };
        if (guide.last?.map === map) row.append(button('Undo', () => { map.pins.pop(); guide.made--; guide.names.unshift(guide.last.name); guide.last = null; save(); draw(); }, `Puts ${guide.last.name} down again`));
        row.append(button('Skip', () => { guide.last = null; on1(); }, `Leaves ${name} out`), stop);
        body.replaceChildren(...says(`Tap where ${name} is`, `${on ? `On the map of ${on}. ` : ''}Place ${guide.of - guide.names.length + 1} of ${guide.of}.`), row, field); drawDots(dots, map);
    }

    function draw() {
        const map = mine(); if (guide) { drawGuide(map); return; }
        const outer = inside.length ? (inside.length > 1 ? nameOf(inside.at(-2)) : 'the world map') : '';
        const backRow = el('div', 'wk-exped-row'); if (outer) backRow.append(button(`Back to ${outer}`, back)); const where = outer ? [backRow, el('p', 'notes', `The map inside ${nameOf(inside.at(-1))}: tapping its pin opens this one.`)] : [];
        if (outer && !map) {
            backRow.append(button('Add a picture', () => { picture().catch(fail); }), button('Start without a picture', () => { void set({ picture: '', pins: [] }).catch(fail); }));
            body.replaceChildren(...where); return;
        }
        head.textContent = `World map${map ? ` (${map.pins.length} pin${map.pins.length === 1 ? '' : 's'})` : kitWorld ? ' (Content Kit)' : ''}`;
        if (!map) {
            const row = el('div', 'wk-exped-row');
            row.append(button('Guide me', beginGuide, 'Type the names of your places, then tap where each one is'));
            if (kitWorld) row.append(button('Change this world map', () => { void set(kitWorld).catch(fail); }, 'Makes the Content Kit\'s your own'));
            row.append(button(kitWorld ? 'Use my own picture' : 'Add a picture', () => { picture().catch(fail); }), button('Start without a picture', () => { void set({ picture: '', pins: [] }).catch(fail); }));
            if (!kitWorld) row.append(button('Get one from the Content Kit', async (e) => {
                const b = e.currentTarget; b.disabled = true;
                try { const got = await fetchKit(); if (got) await set(got); else toastr.info('The Content Kit has no world map for this world yet.', PRODUCT_NAME); } catch (err) { fail(new Error(`The world map could not be fetched. ${err?.message || err}`)); }
                b.disabled = false;
            }, 'Fetches the picture and its pins from GitHub'));
            body.replaceChildren(el('p', 'notes', kitWorld ? 'The Content Kit has a world map for this world. It is used as it is; make it yours to change it.' : 'One picture of the whole world, with a pin for each place. Tapping a pin on the map takes you there, also to a place without a map of its own.'), row);
            return;
        }
        if (chosen !== OTHER && !places.some(p => p.id === chosen)) chosen = nextFree() || OTHER;
        const what = el('select', 'text_pole'); what.setAttribute('aria-label', 'The place to pin');
        const fill = () => { what.replaceChildren(...places.map(p => new Option(`${pinned(p.id) ? '✓ ' : ''}${p.name}`, p.id)), new Option('Another place...', OTHER)); what.value = chosen; other.hidden = chosen !== OTHER; };
        const other = el('input', 'text_pole'); other.type = 'text'; other.maxLength = 60; other.placeholder = 'Its name, such as Urahara Shop'; other.setAttribute('aria-label', 'Name of the other place'); other.value = named; other.addEventListener('input', () => { named = other.value; });
        what.addEventListener('change', () => { chosen = what.value; fill(); if (chosen === OTHER) other.focus(); });
        const line = el('div', 'wk-exped-line'); line.append(el('span', '', 'Pin for'), what);

        const { field, dots } = pinField(map, (x, y) => drop(x, y));
        const list = el('ul', 'wk-exped-marks');
        const show = () => {
            fill();
            drawDots(dots, map);
            list.replaceChildren(...map.pins.map((p, i) => { const li = el('li'); const nm = nameOf(p); const b = button('Remove', async () => { if (p.map && !await Popup.show.confirm(`Remove the pin of ${nm}?`, 'The map inside it goes too.')) return; map.pins = map.pins.filter(q => q !== p); save(); show(); }); b.setAttribute('aria-label', `Remove the pin of ${nm}`); li.append(el('span', '', `${i + 1}. ${nm}`), b); if (inside.length < LEVELS) li.append(button(p.map ? 'Its map' : 'Add its map', () => { inside = [...inside, p]; draw(); }, `A map inside ${nm}: tapping its pin opens it`)); return li; }));
            head.textContent = `World map (${map.pins.length} pin${map.pins.length === 1 ? '' : 's'})`;
        };
        const drop = (x, y) => {
            let pin; const key = foldPlace(named);
            if (chosen === OTHER) {
                if (!key) { toastr.info('Write the name of the place first.', PRODUCT_NAME); other.focus(); return; }
                const known = places.find(p => foldPlace(p.name) === key); pin = { x, y, place: known?.id || '', name: known?.name || named.trim() };
            } else { const p = places.find(q => q.id === chosen); if (!p) return; pin = { x, y, place: p.id, name: p.name }; }
            // A place has one pin: a second tap moves it.
            const id = resolvePins({ pins: [pin] }, locations)[0]?.id; const made = normalizeWorld({ pins: [pin] }).pins[0]; const moves = map.pins.findIndex(p => resolvePins({ pins: [p] }, locations)[0]?.id === id);
            if (moves >= 0) map.pins[moves] = map.pins[moves].map ? { ...made, map: map.pins[moves].map } : made; else { map.pins.push(made); if (chosen !== OTHER) chosen = nextFree() || chosen; }
            save(); show();
        };
        const row = el('div', 'wk-exped-row');
        row.append(button('Add several places', beginGuide, 'Type their names, then tap where each one is'), button(map.picture ? 'New picture' : 'Add a picture', () => { picture().catch(fail); }, 'The pins stay where they are'), button(outer ? 'Delete this inner map' : 'Delete this world map', async () => {
            if (!await Popup.show.confirm(outer ? `Delete the map inside ${nameOf(inside.at(-1))}?` : 'Delete this world map?', 'Its pins go too. The places, their maps and the picture file stay.')) return;
            if (outer) { delete inside.at(-1).map; inside = inside.slice(0, -1); } else delete store.worlds[world];
            await write(); if (box.isConnected) draw();
        }));
        body.replaceChildren(...where, el('p', 'notes', 'Choose a place, then tap where it is. Tap again to move it.'), line, other, field, list, row); show();
    }
    // Straight to the map inside a pin. The Content Kit's map becomes yours with the first change to it.
    if (startIn) { if (!store.worlds[world] && kitWorld) store.worlds[world] = normalizeWorld(kitWorld); inside = wayInto(startIn) || []; }
    if (startGuide) beginGuide(); else draw();
    return box;
}
