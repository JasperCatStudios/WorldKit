import { getRequestHeaders } from '../../../../../../script.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { getSettings, saveSettings } from '../../src/settings.js';
import { artFileStem, artSlug, savedFileName } from '../../src/combat-art-core.js';
import { readFile, pickFiles, deleteFile } from '../../src/ui-combat-art.js';
import { COLS, ROWS, TERRAIN, MAP_LOOKS, normalizeRows, normalizeDrawnMaps, mirrorRows, mapProblems } from '../../src/combat-map-core.js';
import { loadMapArt, allMaps, mapById, saveTerrain, forgetTerrain, drawnMaps, saveDrawnMaps, noteFigureChanged, MAP_FOLDER } from '../../src/combat-map-art.js';
import { paintGround, tileClass } from './combat-map.js';
import { ask } from './map-figures.js';

/**
 * Modules, Combat, Battle maps (fork): draw a battlefield of your own, or mark where the woods, water and walls are on a
 * picture. Every stroke is saved as it ends. The maps that come with the module are changed by copying them.
 */

const BRUSH_HINTS = Object.freeze({
    '.': 'Everybody walks here', f: 'Costs 2 steps, but not for flyers', m: 'Only flyers cross', w: 'Only flyers cross', '#': 'Nobody passes',
});
const FILE_KIND = 'worldkit-battle-maps';
const UNDO = 40;

let shownId = '';
let brush = 'f';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (label, onClick, title = '') => {
    const b = el('button', 'menu_button', label);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
};
const field = (label, control) => {
    const wrap = el('label', 'sillynpc-combat-field');
    wrap.append(el('span', '', label), control);
    return wrap;
};
const row = (...items) => { const r = el('div', 'wk-maped-row'); r.append(...items); return r; };

/** A name nobody else has: "Old Bridge", then "Old Bridge 2". */
function freeName(wanted, except = '') {
    const taken = new Set(allMaps().filter(m => m.id !== except).map(m => artSlug(m.name)));
    let name = wanted;
    for (let n = 2; taken.has(artSlug(name)); n++) name = `${wanted} ${n}`;
    return name;
}

function addDrawn(map) {
    const id = `own:${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    const list = drawnMaps();
    saveDrawnMaps([...list, { ...map, id, name: freeName(map.name) }]);
    if (!drawnMaps().some(m => m.id === id)) { toastr.warning('There is no room for more maps. Delete one first.', PRODUCT_NAME); return; }
    shownId = id;
}

/** Cuts a picture to the shape of the board (3 wide, 4 tall) from its middle, no larger than it needs to be. */
async function boardPicture(file) {
    const data = await readFile(file);
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error(`${file.name} is not a picture this browser can read.`)); img.src = data; });
    const w = Math.min(img.naturalWidth, img.naturalHeight * COLS / ROWS);
    const h = w * ROWS / COLS;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(Math.min(1080, w));
    canvas.height = Math.round(canvas.width * ROWS / COLS);
    canvas.getContext('2d').drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
    const [, format, base64] = /^data:image\/(\w+);base64,(.+)$/.exec(canvas.toDataURL('image/webp', 0.92)) || [];
    if (!base64) throw new Error(`${file.name} could not be read.`);
    return { base64, format: format === 'webp' ? 'webp' : 'png', cut: Math.abs(img.naturalWidth / img.naturalHeight - COLS / ROWS) > 0.02 };
}

async function addPicture(file) {
    const { base64, format, cut } = await boardPicture(file);
    // "Old Bridge.map.png" is Old Bridge.
    const name = freeName(file.name.replace(/\.[^.]*$/, '').replace(/\.map$/i, '').replace(/[._]+/g, ' ').trim() || 'My map');
    const response = await fetch('/api/images/upload', {
        method: 'POST', headers: getRequestHeaders(),
        body: JSON.stringify({ image: base64, ch_name: MAP_FOLDER, filename: `${artFileStem(name, 'map')}.${format}`, format }),
    });
    const answer = await response.json().catch(() => null);
    const saved = response.ok ? savedFileName(answer?.path) : '';
    if (!saved) throw new Error(answer?.error || `SillyTavern did not save ${file.name} (it answered ${response.status}).`);
    noteFigureChanged(`/user/images/${MAP_FOLDER}/${encodeURIComponent(saved)}`);
    await loadMapArt();
    shownId = `pic:${artSlug(name)}`;
    return cut;
}

function shareFile(maps) {
    const data = { kind: FILE_KIND, maps: maps.map(({ name, look, rows }) => ({ name, look, rows })) };
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = `${maps.length === 1 ? artSlug(maps[0].name) || 'map' : 'battle_maps'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function openShared(redraw) {
    const input = el('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
        let data = null;
        try { data = JSON.parse(await input.files[0].text()); } catch { /* said below */ }
        const maps = data?.kind === FILE_KIND ? normalizeDrawnMaps(data.maps) : [];
        if (!maps.length) { toastr.warning('There are no battle maps in that file.', PRODUCT_NAME); return; }
        for (const m of maps) addDrawn(m);
        toastr.success(`Added ${maps.length} map${maps.length === 1 ? '' : 's'}.`, PRODUCT_NAME);
        redraw();
    });
    input.click();
}

function draw(host) {
    const redraw = () => { if (host.isConnected) draw(host); };
    host.replaceChildren();
    const maps = allMaps();
    const map = mapById(shownId) || maps.find(m => m.drawn || m.image) || maps[0];
    shownId = map.id;

    const pick = el('select', 'text_pole');
    for (const [label, of] of [['Drawn by you', maps.filter(m => m.drawn)], ['Pictures', maps.filter(m => m.image)], ['Came with WorldKit', maps.filter(m => !m.drawn && !m.image)]]) {
        if (!of.length) continue;
        const group = el('optgroup');
        group.label = label;
        for (const m of of) group.append(new Option(m.name, m.id));
        pick.append(group);
    }
    pick.value = map.id;
    pick.addEventListener('change', () => { shownId = pick.value; redraw(); });
    host.append(field('Map', pick), row(
        button('New map', () => { addDrawn({ name: 'My map', look: 'grass', rows: [] }); redraw(); }, 'An empty map to draw on'),
        button('Add a picture...', async () => {
            const [file] = await pickFiles(false);
            if (!file) return;
            try {
                if (await addPicture(file)) toastr.info('The picture was cut to the shape of the board, 3 wide and 4 tall.', PRODUCT_NAME);
            } catch (err) { toastr.error(err.message || String(err), PRODUCT_NAME); }
            redraw();
        }, 'Any picture seen from above. Then mark its ground'),
        button('Open a shared map...', () => openShared(redraw), 'A .json file somebody saved with Share'),
    ));

    const fixed = !map.drawn && !map.image;
    let rows = normalizeRows(map.rows).map(r => [...r]);
    const undo = [];
    const board = el('div', 'wk-map-field');
    paintGround(board, map);
    const cells = Array.from({ length: COLS * ROWS }, (_, i) => {
        const c = el('button');
        c.type = 'button';
        c.disabled = fixed;
        c.dataset.i = i;
        board.append(c);
        return c;
    });
    const warn = el('div');
    const undoBtn = button('Undo', () => { const last = undo.pop(); if (last) { rows = last; save(); } }, 'Take back the last stroke');
    const show = () => {
        cells.forEach((c, i) => {
            const g = rows[Math.floor(i / COLS)][i % COLS];
            c.className = tileClass(g);
            c.setAttribute('aria-label', `Row ${Math.floor(i / COLS) + 1}, column ${i % COLS + 1}: ${TERRAIN[g]}`);
        });
        warn.replaceChildren(...mapProblems(rows.map(r => r.join(''))).map(t => el('p', 'wk-maped-warn', t)));
        undoBtn.disabled = !undo.length;
    };
    const save = () => {
        const lines = rows.map(r => r.join(''));
        if (map.drawn) saveDrawnMaps(drawnMaps().map(m => (m.id === map.id ? { ...m, rows: lines } : m)));
        else if (map.image) saveTerrain(map.id, lines);
        show();
    };
    const remember = () => { undo.push(rows.map(r => [...r])); if (undo.length > UNDO) undo.shift(); };
    const change = (lines) => { remember(); rows = normalizeRows(lines).map(r => [...r]); save(); };

    // One stroke: from pressing to letting go, over as many tiles as it crosses.
    let stroke = false;
    const paint = (cell) => {
        const i = Number(cell?.dataset?.i);
        if (!Number.isInteger(i) || cell.parentElement !== board) return;
        if (rows[Math.floor(i / COLS)][i % COLS] === brush) return;
        if (stroke !== 'changed') { remember(); stroke = 'changed'; }
        rows[Math.floor(i / COLS)][i % COLS] = brush;
        show();
    };
    if (!fixed) {
        board.addEventListener('pointerdown', (e) => {
            if (e.button) return;
            e.preventDefault();
            stroke = true;
            board.setPointerCapture(e.pointerId);
            paint(e.target);
        });
        board.addEventListener('pointermove', (e) => { if (stroke) paint(document.elementFromPoint(e.clientX, e.clientY)); });
        const end = () => { const changed = stroke === 'changed'; stroke = false; if (changed) save(); };
        board.addEventListener('pointerup', end);
        board.addEventListener('pointercancel', end);
        board.addEventListener('keydown', (e) => {
            const i = Number(e.target.dataset.i);
            const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
            if (step) { e.preventDefault(); cells[i + step]?.focus(); }
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stroke = true; paint(e.target); end(); }
        });
    }

    const side = el('div', 'wk-maped-side');
    if (fixed) {
        side.append(el('p', 'notes', 'This map came with WorldKit. Make a copy to change it.'));
    } else {
        const brushes = row();
        for (const [key, name] of Object.entries(TERRAIN)) {
            const b = button('', () => { brush = key; for (const x of brushes.children) { x.classList.toggle('is-active', x === b); x.setAttribute('aria-pressed', String(x === b)); } }, BRUSH_HINTS[key]);
            b.append(el('span', `wk-maped-dot is-${key === '#' ? 'wall' : key === '.' ? 'open' : key}`), name);
            b.classList.toggle('is-active', key === brush);
            b.setAttribute('aria-pressed', String(key === brush));
            brushes.append(b);
        }
        side.append(el('p', 'notes', map.image ? 'A picture does not say where its woods and walls are. Pick a ground, then tap or drag over the tiles it covers.' : 'Pick a ground, then tap or drag over the tiles.'), brushes, row(
            undoBtn,
            button('Copy left to right', () => change(mirrorRows(rows.map(r => r.join('')), 'sides')), 'Both halves the same'),
            button('Copy bottom to top', () => change(mirrorRows(rows.map(r => r.join('')), 'ends')), 'The same ground for both sides'),
            button('Clear', () => change([]), 'All open ground'),
        ), warn);
    }
    if (map.drawn) {
        const name = el('input', 'text_pole');
        name.value = map.name;
        name.maxLength = 60;
        name.addEventListener('change', () => {
            const wanted = name.value.trim();
            if (wanted) saveDrawnMaps(drawnMaps().map(m => (m.id === map.id ? { ...m, name: freeName(wanted, map.id) } : m)));
            redraw();
        });
        const look = el('select', 'text_pole');
        for (const [id, label] of Object.entries(MAP_LOOKS)) look.append(new Option(label, id));
        look.value = map.look;
        look.addEventListener('change', () => { saveDrawnMaps(drawnMaps().map(m => (m.id === map.id ? { ...m, look: look.value } : m))); map.look = look.value; paintGround(board, map); });
        side.append(field('Name', name), field('Look', look));
    }
    const more = row(button('Fight here', () => { const c = getSettings().combat; if (c) c.playMap = map.id; saveSettings(); toastr.success(`The next fight is on ${map.name}.`, PRODUCT_NAME); }, 'Picks it as the battlefield for the next fights'));
    if (!map.image) {
        more.append(button('Make a copy', () => { addDrawn({ name: map.name, look: map.look, rows: rows.map(r => r.join('')) }); redraw(); }));
        more.append(button('Share...', () => shareFile([{ ...map, rows: rows.map(r => r.join('')) }]), 'Saves the map as a small file to give to somebody'));
    }
    // One that all profiles share is a file in the Content Kit's folder, taken away there.
    if (!fixed && !map.shared) {
        more.append(button('Delete', async () => {
            if (!await ask(`Delete ${map.name}?`, [map.image ? `${map.files.map(f => f.file).join(', ')} is removed from user/images/${MAP_FOLDER}/. This cannot be undone.` : 'This cannot be undone.'], 'Delete')) return;
            if (map.drawn) saveDrawnMaps(drawnMaps().filter(m => m.id !== map.id));
            else {
                try {
                    for (const f of map.files) await deleteFile(f.url);
                    forgetTerrain(map.id);
                } catch (err) { toastr.error(`Could not delete it: ${err.message || err}`, PRODUCT_NAME); }
                await loadMapArt();
            }
            shownId = '';
            redraw();
        }));
    }
    side.append(more);
    const both = el('div', 'wk-maped');
    both.append(board, side);
    host.append(both, el('p', 'notes', 'The bottom is where your side starts, the top is where the foes do. A battlefield is 6 tiles wide and 8 tall.'));
    show();
}

/** @param {HTMLElement} host */
export function renderMapEditor(host) {
    const body = el('div');
    host.append(body);
    body.append(el('p', 'notes', 'Reading the maps...'));
    loadMapArt().then(() => draw(body)).catch((err) => { body.textContent = `Could not read the maps: ${err.message || err}`; });
}
