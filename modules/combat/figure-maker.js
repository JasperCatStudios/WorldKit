import { Popup, POPUP_TYPE, POPUP_RESULT } from '../../../../../popup.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { readSsbp, piecesOf, poseFrames, POSE_SOURCES, isEffect, listRigs, findPicture, weaponKind, weaponPictures, weaponFor, mainWeapon } from '../../src/ssbp-core.js';

/**
 * Makes map figures out of game files somebody has themselves: an .ssbp (the skeleton and its movements) and the pictures of the
 * body parts beside it. Everything happens in this browser. WorldKit brings no such files and fetches none.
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

/** Reads a figure's file and its pictures. `weapon` is the path of the weapon picture, or '' for empty hands. */
export async function openRig(chosen, rig, weapon = null) {
    const ss = readSsbp(await chosen.get(rig).arrayBuffer());
    const paths = [...chosen.keys()];
    const missing = new Set();
    const pictures = await Promise.all(ss.cells.map((c) => {
        if (isEffect(c)) return null;
        const kind = weaponKind(c.image);
        const path = kind ? weaponFor(paths, kind, weapon) : findPicture(paths, rig, c.image);
        return path ? imageOf(chosen.get(path)) : null;
    }));
    const picture = (i) => {
        const c = ss.cells[i];
        // Only what a pose really draws is worth a word: some files name pictures they never show.
        if (!pictures[i] && !isEffect(c) && !weaponKind(c.image)) missing.add(c.image.split(/[\\/]/).pop());
        return pictures[i];
    };
    return { ss, kind: mainWeapon(ss.cells.filter(c => !isEffect(c)).map(c => c.image)), missing, picture };
}

function choose(folder) {
    return new Promise((resolve) => {
        const input = el('input');
        input.type = 'file';
        input.multiple = true;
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
    wrap.append(el('h3', '', `Figures for ${who}, from game files`),
        el('p', 'notes', 'For files you got yourself: an .ssbp animation with its pictures beside it, as they come when you unzip the download. '
            + 'Weapons are often a separate download. The files stay on this computer, even if your browser calls this an upload.'),
        pick, more, note, tiles);

    let rig = '';
    let weapon = null;
    let filter = '';
    let ticket = 0;
    let made = {};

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
        if (mine.length) { rig = mine[0].path; weapon = null; filter = ''; }
        draw();
    };
    pick.append(button('Choose a folder', 'fa-folder-open', () => take(true)), button('Choose files', 'fa-file', () => take(false)));

    async function draw() {
        const mine = ++ticket;
        const rigs = listRigs([...files.keys()]);
        more.replaceChildren();
        tiles.replaceChildren();
        made = {};
        if (!rigs.length) { note.textContent = files.size ? 'There is no .ssbp among those files. Choose the folder it is in.' : ''; return; }
        const field = (label, control) => { const f = el('label', 'sillynpc-combat-field'); f.append(el('span', '', label), control); more.append(f); return control; };
        if (rigs.length > 20) {
            const find = field('Find', el('input', 'text_pole'));
            find.value = filter;
            find.addEventListener('change', () => { filter = find.value.trim(); draw(); });
        }
        const shown = rigs.filter(r => r.label.toLowerCase().includes(filter.toLowerCase()));
        if (!shown.length) { note.textContent = `Nobody here is called "${filter}".`; return; }
        if (!shown.some(r => r.path === rig)) { rig = shown[0].path; weapon = null; }
        const people = field(`Figure (${shown.length})`, el('select', 'text_pole'));
        for (const r of shown) people.append(new Option(r.label, r.path));
        people.value = rig;
        people.addEventListener('change', () => { rig = people.value; weapon = null; draw(); });
        note.textContent = 'Drawing...';
        try {
            const open = await openRig(files, rig, weapon);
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
                if (p) { pictures[pose] = { ...p, blob: await toBlob(p.strip) }; tiles.append(tile(pose, pictures[pose])); }
            }
            if (mine !== ticket) return;
            made = pictures;
            const said = [];
            const lost = [...open.missing];
            if (lost.length) said.push(`Pictures not found: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? '...' : ''}. Choose the whole folder, with the pictures where they were.`);
            if (open.kind && !blades.length) said.push(`This figure holds a weapon that is not among the files. Choose the folder with wep_${open.kind}001.png as well, or save with empty hands.`);
            const none = Object.keys(POSE_SOURCES).filter(p => !pictures[p]).map(p => LABELS[p]);
            if (none.length) said.push(`This file has no movement for ${none.join(', ')}, so the map uses another pose there.`);
            note.textContent = said.join(' ');
        } catch (err) {
            if (mine === ticket) note.textContent = err.message || String(err);
        }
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
