import { POPUP_TYPE, POPUP_RESULT, Popup } from '../../../../popup.js';
import { getSettings, saveSettings } from './settings.js';
import { LOG_PREFIX, PRODUCT_NAME, debugLog } from './constants.js';
import { persistGeneratedImage, listPortraitFiles } from './api.js';
import { triggerReprocess } from './reprocess.js';
import { contentKey } from './image-dedupe.js';
import { galleryPaths } from './gallery-core.js';
import {
    canonicalPortraitPath, normalizePortraits, recoverOwnPortraits, lostPortraitCandidates, addPortrait,
    setCurrentPortrait, dropPortrait, duplicatePortraits, baseName, portraitHolders,
} from './portraits-core.js';

/**
 * Portraits, the browser side (fork): the repair run at start-up, "Check portraits" in Advanced, and "Find lost" on
 * the portrait. The rules are in portraits-core.js. Nothing here deletes a file.
 */

/** Every portrait holder: the characters, the player's records and the generic enemy classes. */
function holders(settings = getSettings()) {
    return portraitHolders(settings);
}

async function filesOnDisk() {
    return (await listPortraitFiles()).map(f => canonicalPortraitPath(`/user/images/${f.folder}/${f.file}`));
}

/** Writes portraits still held inside the card as data onto disk, named after the card. */
async function movePictureDataToDisk(list) {
    let moved = 0;
    for (const h of list) {
        const inline = [...(h.images || []), h.imageUrl].filter(p => typeof p === 'string' && p.startsWith('data:image/'));
        for (const dataUri of [...new Set(inline)]) {
            try {
                const stored = await persistGeneratedImage(dataUri, h);
                if (!stored || stored.startsWith('data:')) continue;
                h.images = (h.images || []).map(p => (p === dataUri ? stored : p));
                if (h.imageUrl === dataUri) h.imageUrl = stored;
                normalizePortraits(h);
                moved++;
            } catch (err) {
                debugLog('Could not move a portrait out of the settings', err);
            }
        }
    }
    return moved;
}

/**
 * Start-up repair: portraits still held as data go to disk, and every character gets back the portrait files named
 * after its id that its list lost. Safe to run every time; nothing is deleted.
 *
 * @returns {Promise<{ moved: number, recovered: number, characters: number }>}
 */
export async function repairPortraits() {
    const settings = getSettings();
    const moved = await movePictureDataToDisk(holders(settings));
    let recovered = 0;
    let characters = 0;
    try {
        const files = await filesOnDisk();
        const exclude = galleryPaths(holders(settings));
        // The generic enemy classes' records are named by id the same way ("enemy-<world>-<class>_portrait_..."), so
        // they get back what they lost too.
        ({ added: recovered, characters } = recoverOwnPortraits([...(settings.characters || []), ...Object.values(settings.enemyPortraits || {})], files, { exclude }));
    } catch (err) {
        debugLog('No portrait folder to look through yet', err);
    }
    if (moved || recovered) {
        saveSettings();
        triggerReprocess();
    }
    if (recovered) console.info(LOG_PREFIX, `Put back ${recovered} portrait(s) on ${characters} character(s) that had lost them from their list.`);
    return { moved, recovered, characters };
}

/** A content key for the picture a path points at, or '' when it cannot be read. */
async function keyOfPicture(path) {
    try {
        if (path.startsWith('data:')) return contentKey(path.slice(path.indexOf(',') + 1));
        const response = await fetch(path, { cache: 'no-store' });
        if (!response.ok) return '';
        const bytes = new Uint8Array(await response.arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return contentKey(text);
    } catch {
        return '';
    }
}

/**
 * Takes byte-for-byte copies off each card's list, keeping the first copy (and keeping every file on disk).
 *
 * @returns {Promise<{ folded: number, characters: number }>}
 */
export async function foldIdenticalPortraits() {
    let folded = 0;
    let characters = 0;
    for (const h of holders()) {
        normalizePortraits(h);
        if ((h.images || []).length < 2) continue;
        const entries = [];
        for (const path of h.images) entries.push({ path, key: await keyOfPicture(path) });
        const copies = duplicatePortraits(entries);
        if (!copies.length) continue;
        const firstOf = new Map();
        for (const e of entries) if (e.key && !firstOf.has(e.key)) firstOf.set(e.key, e.path);
        for (const copy of copies) {
            // A copy in use hands its place to the first one, so the face shown stays the same.
            if (h.imageUrl === copy) setCurrentPortrait(h, firstOf.get(entries.find(e => e.path === copy).key));
            dropPortrait(h, copy);
        }
        folded += copies.length;
        characters++;
    }
    if (folded) {
        saveSettings();
        triggerReprocess();
    }
    return { folded, characters };
}

/** "Check portraits" in Advanced: the start-up repair, then copies folded. */
export async function checkAllPortraits() {
    const repaired = await repairPortraits();
    const folded = await foldIdenticalPortraits();
    return { ...repaired, ...folded };
}

const REASON_LABEL = {
    own: 'Was this character’s',
    name: 'Has this name',
    removed: 'You removed it',
    other: '',
};

/**
 * Shows the portrait files nothing uses (this character's best guesses first, ticked), and adds the ticked ones back
 * to the card. Nothing is deleted.
 *
 * @returns {Promise<boolean>} whether any were put back
 */
export async function pickLostPortraits(char) {
    let files;
    try {
        files = await filesOnDisk();
    } catch (err) {
        toastr.info('There is no portrait folder to look in yet.', PRODUCT_NAME);
        return false;
    }
    const candidates = lostPortraitCandidates(char, files, getSettings()).slice(0, 200);
    if (!candidates.length) {
        toastr.info('Every portrait file is in use. Nothing is lost.', PRODUCT_NAME);
        return false;
    }

    const body = document.createElement('div');
    body.className = 'sillynpc-lost-portraits';
    const intro = document.createElement('p');
    intro.className = 'notes';
    intro.textContent = `These portrait files are on disk but nothing uses them. Tick the ones that are ${char.name || 'this character'} and they go back on. Nothing is deleted.`;
    body.append(intro);

    const grid = document.createElement('div');
    grid.className = 'sillynpc-lost-portraits-grid';
    const boxes = [];
    for (const { path, reason } of candidates) {
        const label = document.createElement('label');
        label.className = 'sillynpc-lost-portrait';
        label.title = baseName(path);
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = path;
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = reason === 'own' || reason === 'name';
        boxes.push({ box, path });
        const note = document.createElement('span');
        note.className = 'notes';
        note.textContent = REASON_LABEL[reason] || '';
        label.append(img, box, note);
        grid.append(label);
    }
    body.append(grid);

    const result = await new Popup(body, POPUP_TYPE.CONFIRM, '', { okButton: 'Put back the ticked ones', cancelButton: 'Cancel', wide: true }).show();
    if (result !== POPUP_RESULT.AFFIRMATIVE) return false;

    const chosen = boxes.filter(b => b.box.checked).map(b => b.path);
    if (!chosen.length) return false;
    for (const path of chosen) addPortrait(char, path, { use: false });
    if (!char.imageUrl) setCurrentPortrait(char, chosen[0]);
    saveSettings();
    toastr.success(`Put back ${chosen.length} portrait${chosen.length === 1 ? '' : 's'}.`, PRODUCT_NAME);
    return true;
}
