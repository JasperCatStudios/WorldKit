import { getRequestHeaders } from '../../../../../../script.js';
import { POPUP_TYPE, POPUP_RESULT, Popup } from '../../../../../popup.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { getSettings, saveSettings } from '../../src/settings.js';
import { artSlug, artFileStem, savedFileName } from '../../src/combat-art-core.js';
import { people, readFile, pickFiles, deleteFile } from '../../src/ui-combat-art.js';
import { WEAPON_STYLES, planFigures, spriteFolderName, DEFAULT_SPRITE_FOLDER } from '../../src/combat-map-core.js';
import { loadMapArt, spriteFolder, spriteFiles, spriteIndex, noteFigureChanged } from '../../src/combat-map-art.js';
import { showPose } from './combat-map.js';
import { makeFigures } from './figure-maker.js';

/**
 * Modules, Combat, Map figures (fork): the little figures people are on the battle map. Pick who, tap a pose, choose its
 * picture. They are saved as WHO.POSE.webp in user/images/combat-sprites/, or in another folder named here.
 */

const POSE_LABELS = Object.freeze({ idle: 'Standing', ready: 'Ready', attack: 'Attack', hurt: 'Hurt' });
const FORMATS = ['webp', 'png', 'gif', 'jpg', 'avif'];
const TYPED = '__form';

let shownWho = '';
let shownWhen = '';
let typedForm = '';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, onClick, title = '', className = 'menu_button') => {
    const b = el('button', className, label);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
};

const field = (label, control, hint = '') => {
    const wrap = el('label', 'sillynpc-combat-field');
    wrap.title = hint;
    wrap.append(el('span', '', label), control);
    return wrap;
};

const filesOf = (who, pose) => spriteFiles().filter(f => f.who === artSlug(who) && f.what === pose);

export async function ask(title, lines, yes) {
    const wrap = el('div', 'sillynpc-combat-art-ask');
    wrap.append(el('h3', '', title), ...lines.map(l => el('p', '', l)));
    toastr.clear();   // the note about the last save would lie over the buttons
    let go = false;
    await new Popup(wrap, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            { text: yes, result: POPUP_RESULT.AFFIRMATIVE, action: () => { go = true; } },
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { go = false; } },
        ],
    }).show();
    return go;
}

/** How many squares wide a picture is, or 0 when it is not a row of whole squares. */
function squaresIn(dataUrl) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const n = img.naturalWidth / Math.max(1, img.naturalHeight);
            resolve(Math.round(n) >= 1 && Math.abs(n - Math.round(n)) < 0.02 ? Math.round(n) : 0);
        };
        img.onerror = () => resolve(0);
        img.src = dataUrl;
    });
}

/** Saves one figure over whatever that pose had. Older files of the pose go only once the new one is saved. */
async function saveFigure(file, who, pose, size = 1) {
    const data = await readFile(file);
    const m = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(data);
    const format = (m?.[1] || '').toLowerCase().replace('jpeg', 'jpg');
    if (!m || !FORMATS.includes(format)) throw new Error(`${file.name} cannot be used. Save it as webp or png.`);
    const old = filesOf(who, pose);
    const folder = spriteFolder();
    const response = await fetch('/api/images/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ image: m[2], ch_name: folder, filename: `${artFileStem(who, pose)}${size === 1 ? '' : `.x${size}`}.${format}`, format }),
    });
    let answer = null;
    try { answer = await response.json(); } catch { /* no body */ }
    const name = response.ok ? savedFileName(answer?.path) : '';
    if (!name) throw new Error(answer?.error || `SillyTavern did not save ${file.name} (it answered ${response.status}).`);
    for (const f of old) {
        if (f.file === name) { noteFigureChanged(f.url); continue; }
        try { await deleteFile(f.url); } catch (err) { toastr.warning(`The old ${f.file} could not be deleted: ${err.message || err}`, PRODUCT_NAME); }
    }
    return (await squaresIn(data)) > 0;
}

/** Saves a list of { file, who, pose }, after one question when something would be replaced. */
async function saveAll(list, redraw) {
    if (!list.length) return;
    const over = list.filter(x => filesOf(x.who, x.pose).length);
    if (over.length && !await ask(over.length === 1 ? 'Replace this figure?' : `Replace ${over.length} figures?`,
        [`${over.slice(0, 8).map(x => `${x.who}: ${POSE_LABELS[x.pose]}`).join(', ')}${over.length > 8 ? '...' : ''}. The old ${over.length === 1 ? 'picture is' : 'pictures are'} gone after this.`], 'Replace')) return;
    let saved = 0;
    const odd = [];
    for (const x of list) {
        try {
            if (!await saveFigure(x.file, x.who, x.pose, x.size)) odd.push(x.file.name);
            saved++;
        } catch (err) { toastr.error(err.message || String(err), PRODUCT_NAME); }
    }
    if (saved) toastr.success(`Saved ${saved} figure${saved === 1 ? '' : 's'} in user/images/${spriteFolder()}/.`, PRODUCT_NAME);
    if (odd.length) toastr.warning(`Not a square, or a row of squares, so it will look squeezed: ${odd.slice(0, 5).join(', ')}`, PRODUCT_NAME);
    await loadMapArt();
    redraw();
}

function poseTile(who, pose, redraw) {
    const have = filesOf(who, pose);
    const label = POSE_LABELS[pose];
    const card = el('div', `wk-fig${have.length ? '' : ' is-empty'}`);
    const face = el('div', 'wk-fig-face');
    face.setAttribute('role', 'button');
    face.tabIndex = 0;
    face.setAttribute('aria-label', `${have.length ? 'Replace' : 'Add'} ${who}, ${label}`);
    const pick = async () => {
        const [file] = await pickFiles(false);
        if (file) await saveAll([{ file, who, pose }], redraw);
    };
    face.addEventListener('click', pick);
    face.addEventListener('keydown', (e) => { if (e.target === face && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(); } });
    if (have.length) {
        const show = el('div', 'wk-fig-show');
        face.append(show, button('', async () => {
            if (!await ask(`Delete ${who}: ${label}?`, [`${have.map(f => f.file).join(', ')} is removed from user/images/${spriteFolder()}/. This cannot be undone.`], 'Delete')) return;
            for (const f of have) {
                try { await deleteFile(f.url); } catch (err) { toastr.error(`Could not delete ${f.file}: ${err.message || err}`, PRODUCT_NAME); }
            }
            await loadMapArt();
            redraw();
        }, `Delete ${who}, ${label}`, 'sillynpc-combat-art-trash fa-solid fa-trash-can'));
        // Exactly this picture, not what a fight would fall back on.
        showPose(show, { names: [who], name: who, portrait: '' }, pose, { loop: true });
    } else {
        face.append(el('i', 'fa-solid fa-plus'));
    }
    card.append(face, el('div', 'sillynpc-combat-art-what', label), el('div', 'wk-fig-note', have.length ? have[0].file : 'Tap to add'));
    return card;
}

function draw(host) {
    const redraw = () => { if (host.isConnected) draw(host); };
    host.replaceChildren();
    const files = spriteFiles();
    const everyone = people();
    const styles = Object.keys(WEAPON_STYLES);
    const slugs = new Set(files.map(f => f.who));
    // A name counts as having figures when they, or they with a weapon or in a form, have one.
    const has = (name) => { const s = artSlug(name); return [...slugs].some(w => w === s || w.startsWith(`${s}_`)); };
    if (!shownWho) shownWho = everyone.find(p => has(p.name))?.name || everyone[0]?.name || styles[0];

    const who = el('select', 'text_pole');
    const group = (label, names) => {
        if (!names.length) return;
        const og = el('optgroup');
        og.label = label;
        for (const n of names) og.append(new Option(has(n) ? `${n} (has figures)` : n, n));
        who.append(og);
    };
    const known = new Set([...everyone.map(p => artSlug(p.name)), ...styles.map(artSlug)]);
    group('People and enemies', everyone.map(p => p.name));
    group('Anyone else who fights with', styles);
    group('Other names in the folder', [...new Map(files.filter(f => f.what !== 'effect').map(f => [f.who, f.whoName])).entries()]
        .filter(([s]) => !known.has(s) && ![...known].some(k => s.startsWith(`${k}_`))).map(([, n]) => n));
    who.value = [...who.options].some(o => o.value === shownWho) ? shownWho : who.options[0]?.value || '';
    shownWho = who.value;
    who.addEventListener('change', () => { shownWho = who.value; shownWhen = ''; redraw(); });

    const when = el('select', 'text_pole');
    when.append(new Option('Always', ''));
    for (const s of styles) when.append(new Option(`Fighting with: ${s}`, s));
    when.append(new Option('In a form...', TYPED));
    when.value = shownWhen;
    when.disabled = styles.includes(shownWho);
    if (when.disabled) shownWhen = when.value = '';
    when.addEventListener('change', () => { shownWhen = when.value; redraw(); });

    const bar = el('div', 'wk-fig-bar');
    bar.append(field('Figures for', who), field('When', when, 'Another figure while they fight with this kind of weapon, or are in this form'));
    if (shownWhen === TYPED) {
        const form = el('input', 'text_pole');
        form.placeholder = 'e.g. Bankai';
        form.value = typedForm;
        form.addEventListener('change', () => { typedForm = form.value.trim(); redraw(); });
        bar.append(field('Form', form, 'The name of the form, as in the rules'));
    }
    const suffix = shownWhen === TYPED ? typedForm : shownWhen;
    const name = suffix ? `${shownWho} ${suffix}` : shownWho;
    bar.append(button('Add several...', async () => {
        const picked = await pickFiles(true);
        const plan = planFigures(picked.map(f => f.name), name).map((p, i) => ({ ...p, file: picked[i] }));
        const skipped = plan.filter(p => !p.pose);
        if (skipped.length) toastr.warning(`Left out, no pose in the name: ${skipped.slice(0, 6).map(p => p.name).join(', ')}${skipped.length > 6 ? '...' : ''}`, PRODUCT_NAME);
        await saveAll(plan.filter(p => p.pose), redraw);
    }, 'Pick many at once: Seraphina.idle.webp, Seraphina.attack.webp, or just idle.webp for the person shown'));
    bar.append(button('Make a figure...', async () => {
        if (shownWhen === TYPED && !typedForm) return;
        await saveAll(await makeFigures(name), redraw);
    }, 'From one picture of the body parts, or from game files you have yourself'));
    host.append(bar);

    if (shownWhen === TYPED && !typedForm) {
        host.append(el('p', 'notes', 'Type the name of the form first.'));
    } else {
        const tiles = el('div', 'wk-figs');
        for (const pose of Object.keys(POSE_LABELS)) tiles.append(poseTile(name, pose, redraw));
        host.append(tiles);
    }
    host.append(el('p', 'notes', 'See-through webp or png, square, facing right. Several squares side by side in one picture play as a movement. '
        + 'Standing alone is enough: a missing pose uses another one.'));

    // Riders on foot, unless wanted: it only changes how a soldier without a figure of their own looks, not how far they move.
    const ride = el('label', 'checkbox_label'); const tick = el('input'); tick.type = 'checkbox'; tick.checked = getSettings().combatMounts === true;
    tick.addEventListener('change', () => { getSettings().combatMounts = tick.checked; saveSettings(); });
    ride.append(tick, el('span', '', 'Show riders and fliers on their mounts'));
    host.append(ride, el('p', 'notes', 'Off: a Cavalier or a Wyvern Rider with no figure of their own stands on foot with the same weapon. How far they move stays the same. It shows from the next battle.'));

    const folder = el('input', 'text_pole');
    folder.value = spriteFolder();
    folder.placeholder = DEFAULT_SPRITE_FOLDER;
    folder.addEventListener('change', async () => {
        getSettings().combatSpriteFolder = spriteFolderName(folder.value);
        saveSettings();
        shownWho = '';
        await loadMapArt();
        redraw();
    });
    const where = el('div', 'wk-fig-bar');
    where.append(field('Folder', folder, 'A folder under user/images/ in your SillyTavern data'), button('Read the folder again', async () => { await loadMapArt(); redraw(); }));
    host.append(where, el('p', 'notes', `${spriteIndex().size} picture${spriteIndex().size === 1 ? '' : 's'} in data/<your user>/user/images/${spriteFolder()}/. Changing the folder moves no files.`));
}

/** @param {HTMLElement} host */
export function renderMapFigures(host) {
    const body = el('div');
    host.append(body);
    body.append(el('p', 'notes', 'Reading the figures...'));
    loadMapArt().then(() => draw(body)).catch((err) => { body.textContent = `Could not read the figures: ${err.message || err}`; });
}
