import { Popup, POPUP_TYPE, POPUP_RESULT } from '../../../../../popup.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import {
    readSsbp, piecesOf, poseFrames, POSE_SOURCES, isEffect, listRigs, findPicture, weaponKind, weaponPictures, weaponFor, mainWeapon,
    wearFigure, wearPicture, rebox, nudge, misfit, bodyImage, isPlainRig, WEAPON_WORDS,
} from '../../src/ssbp-core.js';

/**
 * Makes map figures out of game files somebody has themselves: an .ssbp (the skeleton and its movements) and the pictures of the
 * body parts beside it. Somebody without an .ssbp of their own can wear their picture on another figure's skeleton. Everything happens in this browser. WorldKit brings no such files and fetches none.
 */

const SIZE = 400;               // one square of the finished picture
const ROOM = 600;               // drawn on this, then cut to size
const FEET = [0.5, 0.78];       // where the ground is in a square, as the battle map expects it
const SIZES = [1, 1.5, 2, 2.5, 3, 4];
const LABELS = { idle: 'Standing', ready: 'Ready', attack: 'Attack', hurt: 'Hurt' };

let files = new Map();          // path -> File, kept while the page is open so the next person needs no new choosing
let picks = 0;

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const canvas = (w, h = w) => {
    const c = el('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d', { willReadFrequently: true })];
};

/* ---- drawing ------------------------------------------------------------------------------ */

/** Draws one frame on a ROOM x ROOM canvas. `picture(cell index)` answers the image, or null to leave the piece out. */
function drawFrame(ctx, ss, name, n, picture, scale) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ROOM, ROOM);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const p of piecesOf(ss, name, n)) {
        const img = picture(p.cell);
        if (!img) continue;
        const c = ss.cells[p.cell];
        const [a, b, cc, d, e, f] = p.m;
        ctx.globalAlpha = p.alpha;
        ctx.setTransform(a * scale, b * scale, cc * scale, d * scale, e * scale + ROOM * FEET[0], f * scale + ROOM * FEET[1]);
        ctx.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
    }
    ctx.globalAlpha = 1;
}

/** The box around everything that shows: [left, top, right, bottom], or null. */
function boxOf(ctx) {
    const { data } = ctx.getImageData(0, 0, ROOM, ROOM);
    let [l, t, r, b] = [ROOM, ROOM, -1, -1];
    for (let y = 0, i = 3; y < ROOM; y++) {
        for (let x = 0; x < ROOM; x++, i += 4) {
            if (data[i] <= 12) continue;
            if (x < l) l = x;
            if (x > r) r = x;
            if (y < t) t = y;
            b = y;
        }
    }
    return r < 0 ? null : [l, t, r + 1, b + 1];
}

/**
 * One pose as a row of squares. Somebody too big for a square is drawn smaller in it, and `size` says how much larger the map
 * has to show it. A leap out of the square is lowered until it fits.
 */
export function drawPose(ss, pose, picture) {
    const plan = poseFrames(ss, pose);
    if (!plan) return null;
    const [room, ctx] = canvas(ROOM);
    let need = 0;
    for (const n of plan.at) {   // a look from three times as far away, to see how much room it takes
        drawFrame(ctx, ss, plan.name, n, picture, 1 / 3);
        const box = boxOf(ctx);
        if (box) need = Math.max(need, (box[2] - box[0]) * 3, (box[3] - box[1]) * 3);
    }
    if (!need) return null;
    const size = SIZES.find(s => need <= SIZE * s + 3) || SIZES[SIZES.length - 1];
    const [strip, out] = canvas(SIZE * plan.at.length, SIZE);
    plan.at.forEach((n, i) => {
        drawFrame(ctx, ss, plan.name, n, picture, 1 / size);
        const box = boxOf(ctx);
        let left = Math.round((ROOM - SIZE) * FEET[0]);
        let top = Math.round((ROOM - SIZE) * FEET[1]);
        if (box) {
            if (box[3] - box[1] <= SIZE) top = Math.min(top, box[1]);
            if (box[2] - box[0] <= SIZE) left = Math.max(Math.min(left, box[0]), box[2] - SIZE);
        }
        out.drawImage(room, left, top, SIZE, SIZE, i * SIZE, 0, SIZE, SIZE);
    });
    return { strip, frames: plan.at.length, size };
}

/* ---- the chosen files ----------------------------------------------------------------------- */

const images = new Map();   // File -> Promise of a picture
function imageOf(file) {
    if (!images.has(file)) images.set(file, createImageBitmap(file).catch(() => null));
    return images.get(file);
}

/** The middle of what shows in a cell of a picture, or null when nothing does. */
function middleOf(img, c) {
    if (!img || c.w <= 0 || c.h <= 0) return null;
    const box = shownIn(img, c);
    return box && { x: box.x - c.x + box.w / 2, y: box.y - c.y + box.h / 2 };
}

/** The part of a box of the picture that has something in it. */
function shownIn(img, box) {
    const [w, h] = [Math.max(1, Math.round(box.w)), Math.max(1, Math.round(box.h))];
    const [, ctx] = canvas(w, h);
    ctx.drawImage(img, -box.x, -box.y);
    const { data } = ctx.getImageData(0, 0, w, h);
    let [l, t, r, b] = [w, h, -1, -1];
    for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (data[i] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = y; }
    return r < 0 ? null : { x: box.x + l, y: box.y + t, w: r - l + 1, h: b - t + 1 };
}

const read = async (chosen, path) => readSsbp(await chosen.get(path).arrayBuffer());

/**
 * Reads a figure's file and its pictures.
 * @param {Map<string, File>} chosen
 * @param {string} rig the .ssbp: the skeleton and the movements
 * @param {string|null} weapon the weapon picture, '' for empty hands, null for the plainest one
 * @param {{ body?: string, fixes?: Record<string, object> }} [other] body: another .ssbp or a loose picture to wear. fixes: by part
 *        name { box, dx, dy, out }
 */
export async function openRig(chosen, rig, weapon = null, { body = '', fixes = {} } = {}) {
    const ss = await read(chosen, rig);
    const paths = [...chosen.keys()];
    const loose = body && !/\.ssbp$/i.test(body) ? await imageOf(chosen.get(body)) : null;
    if (body && !loose && !/\.ssbp$/i.test(body)) throw new Error('That picture cannot be read.');
    const ownPicture = (c, from = rig) => { const path = findPicture(paths, from, c.image); return path ? imageOf(chosen.get(path)) : null; };
    const originals = ss.cells;
    let cells = originals.map(c => ({ ...c, from: 'rig' }));
    if (loose) cells = wearPicture(originals, loose.width, loose.height);
    else if (body) cells = wearFigure(originals, (await read(chosen, body)).cells);
    if (Object.keys(fixes).length) {
        cells = await Promise.all(cells.map(async (c, i) => {
            const fix = fixes[c.name];
            if (!fix || weaponKind(originals[i].image)) return c;
            if (fix.out) return { ...c, from: null };
            const box = fix.box && loose && shownIn(loose, fix.box);
            if (box) return rebox(originals[i], box, middleOf(await ownPicture(originals[i]), originals[i]), fix.dx || 0, fix.dy || 0);
            return nudge(c, fix.dx || 0, fix.dy || 0);
        }));
    }
    const missing = new Set();
    const pictures = await Promise.all(cells.map((c, i) => {
        if (isEffect(originals[i]) || !c.from) return null;
        const kind = weaponKind(c.image);
        if (kind) { const path = weaponFor(paths, kind, weapon); return path ? imageOf(chosen.get(path)) : null; }
        if (c.from === 'body') return loose || ownPicture(c, body);
        return ownPicture(c);
    }));
    const picture = (i) => {
        const c = cells[i];
        // Only what a pose really draws is worth a word: some files name pictures they never show.
        if (!pictures[i] && c.from && !isEffect(c) && !weaponKind(c.image)) missing.add(c.image.split(/[\\/]/).pop());
        return pictures[i];
    };
    return { ss: { ...ss, cells }, kind: mainWeapon(originals.filter(c => !isEffect(c)).map(c => c.image)), missing, picture, loose };
}

/** The skeletons whose boxes fit a loose picture best: [{ path, label, kind, score }]. */
export async function bestRigs(chosen, picturePath, onProgress = () => {}) {
    const img = await imageOf(chosen.get(picturePath));
    if (!img) throw new Error('That picture cannot be read.');
    const [, ctx] = canvas(img.width, img.height);
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, img.width, img.height);
    const solid = new Uint8Array(img.width * img.height);
    for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] > 40 ? 1 : 0;
    const rigs = listRigs([...chosen.keys()]);
    const out = [];
    for (let i = 0; i < rigs.length; i++) {
        try {
            const ss = await read(chosen, rigs[i].path);
            // One whose movements are not all there is no help, however well it fits.
            if (!isPlainRig(rigs[i].path, ss.cells) || !['Idle', 'Attack1', 'Damage'].every(n => ss.anims.has(n))) continue;
            const score = misfit(ss.cells, solid, img.width, img.height);
            if (Number.isFinite(score)) out.push({ ...rigs[i], score, kind: mainWeapon(ss.cells.map(c => c.image)) });
        } catch { /* a file that cannot be read is not a match */ }
        if (i % 20 === 0) { onProgress(i, rigs.length); await new Promise(r => setTimeout(r)); }
    }
    return out.sort((a, b) => a.score - b.score);
}

function choose(folder, one = false) {
    return new Promise((resolve) => {
        const input = el('input');
        input.type = 'file';
        input.multiple = !one;
        if (one) input.accept = 'image/*';
        input.webkitdirectory = folder;
        input.style.display = 'none';
        const done = (list) => { resolve(list); input.remove(); };
        input.addEventListener('change', () => done([...(input.files || [])]), { once: true });
        input.addEventListener('cancel', () => done([]), { once: true });
        document.body.append(input);
        input.click();
    });
}

/* ---- the window ------------------------------------------------------------------------------- */

const toBlob = (c) => new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('The browser could not save the picture.'))), 'image/webp', 0.88));

/**
 * @param {string} who the name the figures are for, as the figures screen has it
 * @returns {Promise<{ file: File, who: string, pose: string, size: number }[]>} what to save; empty when cancelled
 */
export async function makeFigures(who) {
    const wrap = el('div', 'wk-maker');
    const pick = el('div', 'wk-fig-bar');
    const more = el('div', 'wk-fig-bar');
    const note = el('p', 'notes');
    note.setAttribute('role', 'status');
    const tiles = el('div', 'wk-figs');
    const tune = el('div');
    wrap.append(el('h3', '', `Figures for ${who}, from game files`),
        el('p', 'notes', 'For files you got yourself: an .ssbp animation with its pictures beside it, as they come when you unzip the download. '
            + 'Weapons are often a separate download. The files stay on this computer, even if your browser calls this an upload.'),
        pick, more, note, tiles, tune);

    let rig = '';
    let weapon = null;
    let filter = '';
    let ticket = 0;
    let made = {};
    let body = '';          // '' is the figure's own; else another .ssbp or a loose picture
    let best = [];          // the skeletons that fit the loose picture
    let fixes = {};
    let part = '';
    let tuning = false;
    let matched = false;
    const looseNow = () => Boolean(body) && !/\.ssbp$/i.test(body);

    const button = (label, icon, onClick) => {
        const b = el('button', 'menu_button menu_button_icon');
        b.type = 'button';
        b.append(el('i', `fa-solid ${icon}`), el('span', '', label));
        b.addEventListener('click', onClick);
        return b;
    };
    const take = async (folder) => {
        const list = await choose(folder);
        if (!list.length) return;
        const at = `chosen ${++picks}`;
        for (const f of list) if (/\.(ssbp|png)$/i.test(f.name)) files.set(f.webkitRelativePath || `${at}/${f.name}`, f);
        const mine = listRigs(list.map(f => f.webkitRelativePath || `${at}/${f.name}`));
        if (mine.length) { if (!looseNow()) { rig = mine[0].path; fixes = {}; } weapon = null; filter = ''; best = []; matched = false; }
        draw();
    };
    pick.append(button('Choose a folder', 'fa-folder-open', () => take(true)), button('Choose files', 'fa-file', () => take(false)), button('Use a loose body picture', 'fa-person', async () => {
        const [file] = await choose(false, true);
        if (!file) return;
        body = `picture ${++picks}/${file.name}`;
        files.set(body, file);
        [best, fixes, part, matched] = [[], {}, '', true];
        if (!listRigs([...files.keys()]).length) matched = false;
        await match();
    }));

    /** Looks for the skeletons that fit the loose picture, and takes the best one. */
    async function match() {
        const mine = ++ticket;
        if (listRigs([...files.keys()]).length) {
            try {
                const found = await bestRigs(files, body, (n, of) => { if (mine === ticket) note.textContent = `Looking for skeletons that fit: ${n} of ${of}`; });
                if (mine !== ticket) return;
                // The best few, and the best for each kind of weapon, so an archer can be found for an archer.
                best = found.filter((r, i) => i < 6 || (WEAPON_WORDS[r.kind] && found.findIndex(x => x.kind === r.kind) === i));
                if (best.length) { rig = best[0].path; weapon = null; filter = ''; }
            } catch (err) { body = ''; draw(); note.textContent = err.message || String(err); return; }
        }
        draw();
    }

    async function draw() {
        const mine = ++ticket;
        const rigs = listRigs([...files.keys()]);
        more.replaceChildren();
        made = {};
        // The old pictures stay until the new ones are drawn: an emptied window would jump back to its top.
        const clear = () => { tiles.replaceChildren(); tune.replaceChildren(); };
        if (!rigs.length) {
            clear();
            note.textContent = looseNow() ? 'A picture alone cannot move. Choose a folder with .ssbp files of other figures: the one that fits best is found for you.'
                : files.size ? 'There is no .ssbp among those files. Choose the folder it is in.' : '';
            return;
        }
        if (looseNow() && !best.length && !matched) { matched = true; await match(); return; }
        const field = (label, control) => { const f = el('label', 'sillynpc-combat-field'); f.append(el('span', '', label), control); more.append(f); return control; };
        if (rigs.length > 20) {
            const find = field('Find', el('input', 'text_pole'));
            find.value = filter;
            find.addEventListener('change', () => { filter = find.value.trim(); draw(); });
        }
        const shown = rigs.filter(r => r.label.toLowerCase().includes(filter.toLowerCase()));
        if (!shown.length) { clear(); note.textContent = `Nobody here is called "${filter}".`; return; }
        if (!shown.some(r => r.path === rig)) { rig = shown[0].path; weapon = null; }
        const people = field(looseNow() ? 'Moves like' : `Figure (${shown.length})`, el('select', 'text_pole'));
        if (looseNow() && best.length && !filter) {
            const fit = el('optgroup');
            fit.label = 'Fit the picture best';
            for (const r of best) fit.append(new Option(`${r.label}${WEAPON_WORDS[r.kind] ? ` (${WEAPON_WORDS[r.kind]})` : ''}`, r.path));
            const rest = el('optgroup');
            rest.label = 'Everybody';
            for (const r of shown) if (!best.some(b => b.path === r.path)) rest.append(new Option(r.label, r.path));
            people.append(fit, rest);
        } else for (const r of shown) people.append(new Option(r.label, r.path));
        people.value = rig;
        people.addEventListener('change', () => { rig = people.value; weapon = null; fixes = {}; draw(); });
        const wears = field('Body', el('select', 'text_pole'));
        wears.title = 'Whose body moves: their own, another figure from the files, or a loose picture';
        wears.append(new Option('Their own', ''));
        for (const f of files.keys()) if (/^picture \d+\//.test(f)) wears.append(new Option(`Picture: ${f.split('/').pop()}`, f));
        for (const r of rigs) if (r.path !== rig) wears.append(new Option(r.label, r.path));
        if (![...wears.options].some(o => o.value === body)) body = '';
        wears.value = body;
        wears.addEventListener('change', () => { body = wears.value; [best, fixes, part] = [[], {}, '']; if (looseNow()) match(); else draw(); });
        note.textContent = 'Drawing...';
        try {
            const open = await openRig(files, rig, weapon, { body, fixes });
            if (mine !== ticket) return;
            const blades = weaponPictures([...files.keys()], open.kind);
            if (open.kind && blades.length) {
                const held = field('Weapon picture', el('select', 'text_pole'));
                for (const b of blades) held.append(new Option(b.split('/').pop().replace(/\.png$/i, ''), b));
                held.append(new Option('Empty hands', ''));
                held.value = weapon ?? blades[0];
                held.addEventListener('change', () => { weapon = held.value; draw(); });
            }
            const pictures = {};
            for (const pose of Object.keys(POSE_SOURCES)) {
                await new Promise(r => setTimeout(r));
                if (mine !== ticket) return;
                const p = drawPose(open.ss, pose, open.picture);
                if (p) { pictures[pose] = { ...p, blob: await toBlob(p.strip) }; }
            }
            if (mine !== ticket) return;
            made = pictures;
            const old = tune.querySelector('details');
            if (old) tuning = old.open;
            tiles.replaceChildren(...Object.entries(pictures).map(([pose, p]) => tile(pose, p)));
            tune.replaceChildren(...(open.loose ? [tuner(open)] : []));
            const said = [];
            const lost = [...open.missing];
            if (lost.length) said.push(`Pictures not found: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? '...' : ''}. Choose the whole folder, with the pictures where they were.`);
            if (open.kind && !blades.length) said.push(`This figure holds a weapon that is not among the files. Choose the folder with wep_${open.kind}001.png as well, or save with empty hands.`);
            const none = Object.keys(POSE_SOURCES).filter(p => !pictures[p]).map(p => LABELS[p]);
            if (none.length) said.push(`This file has no movement for ${none.join(', ')}, so the map uses another pose there.`);
            note.textContent = said.join(' ');
        } catch (err) {
            if (mine === ticket) { clear(); note.textContent = err.message || String(err); }
        }
    }

    /** The loose picture with the box each part is cut from. Drawing a new box, or leaving a part out, mends what does not fit. */
    function tuner(open) {
        const fold = el('details', 'wk-tuner');
        fold.open = tuning;
        fold.addEventListener('toggle', () => { tuning = fold.open; });
        const cells = open.ss.cells.filter((c, i, all) => !weaponKind(c.image) && !isEffect(c) && all.findIndex(x => x.name === c.name) === i);
        if (!cells.some(c => c.name === part)) part = cells.find(c => c.from)?.name || cells[0]?.name || '';
        const main = bodyImage(open.ss.cells);
        const pickPart = el('select', 'text_pole');
        for (const c of cells) pickPart.append(new Option(`${c.name}${c.from ? '' : ' (left out)'}${fixes[c.name] ? ' *' : ''}`, c.name));
        pickPart.value = part;
        const [sheet, ctx] = canvas(open.loose.width, open.loose.height);
        sheet.className = 'wk-tuner-sheet';
        sheet.setAttribute('aria-label', 'The body picture. Drag to draw a new box around the chosen part.');
        const line = Math.max(1.5, open.loose.width / 340);
        const paint = (box = null) => {
            ctx.clearRect(0, 0, sheet.width, sheet.height);
            ctx.drawImage(open.loose, 0, 0);
            ctx.lineWidth = line;
            for (const c of cells) if (c.from === 'body' && c.name !== part) { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.strokeRect(c.x, c.y, c.w, c.h); }
            const mine = box || cells.find(c => c.name === part && c.from === 'body');
            if (mine) { ctx.lineWidth = line * 2; ctx.strokeStyle = '#ffcf3f'; ctx.strokeRect(mine.x, mine.y, mine.w, mine.h); }
        };
        paint();
        const fix = (change) => { fixes = { ...fixes, [part]: { ...fixes[part], ...change } }; draw(); };
        pickPart.addEventListener('change', () => { part = pickPart.value; paint(); });
        let from = null;
        const spot = (e) => { const r = sheet.getBoundingClientRect(); return { x: Math.max(0, Math.min(sheet.width, (e.clientX - r.left) / r.width * sheet.width)), y: Math.max(0, Math.min(sheet.height, (e.clientY - r.top) / r.height * sheet.height)) }; };
        const box = (a, b) => ({ x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(a.x - b.x)), h: Math.round(Math.abs(a.y - b.y)) });
        sheet.addEventListener('pointerdown', (e) => { from = spot(e); sheet.setPointerCapture(e.pointerId); e.preventDefault(); });
        sheet.addEventListener('pointermove', (e) => { if (from) paint(box(from, spot(e))); });
        sheet.addEventListener('pointercancel', () => { from = null; paint(); });
        sheet.addEventListener('pointerup', (e) => {
            const b = from && box(from, spot(e));
            const at = spot(e);
            from = null;
            if (b && b.w > 5 && b.h > 5) { fix({ box: b, out: false }); return; }
            // A tap picks the part under it, the smallest first.
            const hit = cells.filter(c => c.from === 'body' && at.x >= c.x && at.x <= c.x + c.w && at.y >= c.y && at.y <= c.y + c.h).sort((x, y) => x.w * x.h - y.w * y.h)[0];
            if (hit) part = pickPart.value = hit.name;
            paint();
        });
        const bar = el('div', 'wk-fig-bar');
        const label = el('label', 'sillynpc-combat-field');
        label.append(el('span', '', 'Part'), pickPart);
        const move = (icon, dx, dy, say) => { const b = button('', icon, () => fix({ dx: (fixes[part]?.dx || 0) + dx, dy: (fixes[part]?.dy || 0) + dy })); b.title = say; b.setAttribute('aria-label', say); return b; };
        bar.append(label, move('fa-arrow-left', -3, 0, 'Move it left'), move('fa-arrow-right', 3, 0, 'Move it right'), move('fa-arrow-up', 0, -3, 'Move it up'), move('fa-arrow-down', 0, 3, 'Move it down'),
            button('Leave out', 'fa-eye-slash', () => fix({ out: true })),
            button('As it was', 'fa-rotate-left', () => { const { [part]: _, ...rest } = fixes; fixes = rest; draw(); }));
        fold.append(el('summary', '', 'Something looks wrong? Adjust the parts'),
            el('p', 'notes', `Choose a part, then drag a box around it on the picture. Tap the picture to choose the part under your finger.${main ? '' : ' This skeleton has no body parts.'}`), bar, sheet);
        return fold;
    }

    function tile(pose, p) {
        const card = el('div', 'wk-fig');
        const face = el('div', 'wk-fig-face');
        const show = el('div', 'wk-fig-show');
        const url = URL.createObjectURL(p.blob);
        const probe = new Image();
        probe.onload = () => setTimeout(() => URL.revokeObjectURL(url), 60000);
        probe.src = url;
        show.style.backgroundImage = `url("${url}")`;
        show.style.backgroundSize = `${p.frames * 100}% 100%`;
        if (p.frames > 1) show.animate([{ backgroundPosition: '0% 0' }, { backgroundPosition: '100% 0' }], { duration: p.frames * 110, iterations: Infinity, easing: `steps(${p.frames}, jump-none)` });
        face.style.cursor = 'default';
        face.append(show);
        card.append(face, el('div', 'sillynpc-combat-art-what', LABELS[pose]), el('div', 'wk-fig-note', p.size === 1 ? '' : `Shown ${p.size} times as large on the map`));
        return card;
    }

    draw();
    const popup = new Popup(wrap, POPUP_TYPE.CONFIRM, '', { okButton: 'Save these figures', cancelButton: 'Cancel', wide: true, allowVerticalScrolling: true, onClosing: (p) => {
        if (p.result !== POPUP_RESULT.AFFIRMATIVE || Object.keys(made).length) return true;
        toastr.info('There is nothing to save yet.', PRODUCT_NAME);
        return false;
    } });
    const result = await popup.show();
    ticket++;
    if (result !== POPUP_RESULT.AFFIRMATIVE) return [];
    return Object.entries(made).map(([pose, p]) => ({ file: new File([p.blob], `${pose}.${p.blob.type.split('/')[1]}`, { type: p.blob.type }), who, pose, size: p.size }));
}
