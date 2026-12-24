import { exploreBySeries } from './content-kit.js';
import { PRODUCT_NAME, LOG_PREFIX } from './constants.js';
import { Popup } from '../../../../popup.js';

/**
 * The Explore maps in the Content Kit screen (fork): a fold for each series with its world map and its room maps, and the places of a set
 * by area with small pictures. The pictures are only fetched when their fold is opened, and a missing one leaves its name.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What was read, for the address and copy it was read from. */
let known = { key: '', data: null, busy: null };
let using = '';

async function readAll(items, readText) {
    const json = async (file) => { try { return JSON.parse(await readText(file)); } catch (err) { console.warn(LOG_PREFIX, `Content Kit: ${file} could not be read`, err); return null; } };
    const paths = items.map(i => i.pack?.path || i.file.replace(/\/[^/]*\.json$/, ''));
    const [worlds, ...sets] = await Promise.all([json('world-maps/world-maps.json'), ...paths.map(p => json(`${p}/explore.json`))]);
    return { worlds, sets: Object.fromEntries(paths.map((p, i) => [p, sets[i]]).filter(([, s]) => s)) };
}

/** A fold that stays as it was across redraws, and fills itself the first time it is open. */
function fold(id, open, title, small, fill) {
    const d = el('details', 'snpc-kit-fold'); const head = el('summary'); head.append(el('b', '', title), el('small', 'notes', ` ${small}`)); d.append(head);
    let full = false; const make = () => { if (!full && d.open) { full = true; d.append(...fill()); } };
    d.open = open.has(id); make();
    d.addEventListener('toggle', () => { if (d.open) open.add(id); else open.delete(id); make(); });
    return d;
}
function picture(url, className) {
    const img = el('img', className); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    img.addEventListener('error', () => img.remove()); img.src = url; return img;
}

/**
 * @param {{ items: object[], key: string, open: Set<string>, row: (item: object) => HTMLElement, readText: (file: string) => Promise<string>,
 *           readFile: (file: string) => Promise<Response>, urlOf: (file: string) => string, rerender: () => void }} o
 * @returns {HTMLElement[]}
 */
export function exploreRows({ items, key, open, row, readText, readFile, urlOf, rerender }) {
    if (known.key !== key) known = { key, data: null, busy: null };
    const mine = known;
    if (!mine.data) {
        mine.busy ||= readAll(items, readText).then((data) => { mine.data = data; if (known === mine) rerender(); });
        return [el('p', 'notes', 'Looking what there is...')];
    }
    const worldRow = (map) => {
        const r = el('div', 'snpc-kit-row'); const text = el('div', 'snpc-kit-text'); const pins = Array.isArray(map.pins) ? map.pins.length : 0;
        text.append(el('b', '', `${map.name} world map`), el('small', 'notes snpc-kit-about', `One picture of the whole world${pins ? ` with ${some(pins, 'place')} pinned` : ''}.`));
        const buttons = el('div', 'snpc-kit-buttons'); const b = el('button', 'menu_button menu_button_icon'); b.type = 'button'; b.disabled = Boolean(using);
        b.append(el('i', 'fa-solid fa-earth-europe'), document.createTextNode(using === map.picture ? ' Working...' : ' Use here')); b.title = 'Makes it the world map of the world you have open'; b.setAttribute('aria-label', `Use the ${map.name} world map in the world you have open`);
        b.addEventListener('click', async () => {
            if (using) return; using = map.picture;
            try {
                const { hasOwnWorld, useKitWorld } = await import('./explore-store.js');
                if (await hasOwnWorld() && !await Popup.show.confirm(`Use the ${map.name} world map?`, 'The world you have open has a world map already. It and its pins are replaced.')) return;
                rerender();
                const world = await useKitWorld(map, readFile);
                toastr.success(`It is the world map ${world ? `of ${world}` : 'here'} now: Explore, World. Edit map moves its pins.`, `${PRODUCT_NAME}: ${map.name}`);
            } catch (err) { console.error(LOG_PREFIX, 'Content Kit world map failed', err); toastr.error(String(err?.message || err), `${PRODUCT_NAME}: ${map.name}`); } finally { using = ''; rerender(); }
        });
        buttons.append(b); r.append(picture(urlOf(`world-maps/${map.picture}`), 'snpc-kit-wide'), text, buttons); return r;
    };
    const placeGrid = (places) => { const g = el('ul', 'snpc-kit-places'); for (const p of places) { const li = el('li'); if (p.picture) li.append(picture(urlOf(p.picture), '')); li.append(el('span', '', p.name)); g.append(li); } return g; };
    return exploreBySeries(items, mine.data.worlds, mine.data.sets).map((s) => {
        const places = s.rooms.reduce((n, r) => n + r.areas.reduce((m, a) => m + a.places.length, 0), 0);
        const small = [s.worlds.length ? some(s.worlds.length, 'world map') : '', places ? some(places, 'room map') : s.rooms.length ? 'room maps' : 'no room maps yet'].filter(Boolean).join(', ');
        const id = `explore:${s.type || s.label}`;
        return fold(id, open, s.label, small, () => [
            ...s.worlds.map(worldRow),
            ...s.rooms.flatMap(({ item, areas }) => [row(item), ...areas.map(a => fold(`${id}:${item.file}:${a.name}`, open, a.name || 'Places', String(a.places.length), () => [placeGrid(a.places)]))]),
        ]);
    });
}
