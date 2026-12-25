import { getRequestHeaders } from '../../../../../script.js';
import { saveBase64AsFile } from '../../../../utils.js';
import { extension_settings } from '../../../../extensions.js';
import { getSettings, saveSettings } from './settings.js';
import { debugLog } from './constants.js';
import { folderFor } from './image-folders.js';
import { GALLERY_FOLDER, GALLERY_MAX, galleryFileName, makeGalleryEntry, normalizeGallery, galleryPaths } from './gallery-core.js';

/**
 * Character galleries, the browser side (fork): writing pictures to disk and keeping the card's `gallery` list.
 * The rules are in gallery-core.js. Pictures go in user/images/world-kit-gallery/ (SillyTavern's upload allows one
 * folder there), named after the character's id, so they work on every browser and are in SillyTavern's backups.
 * Portraits (char.images) are never touched here.
 */

/** The card's gallery, read only. */
export function galleryOf(char) {
    return Array.isArray(char?.gallery) ? char.gallery : [];
}

function writeGallery(char, list) {
    const next = normalizeGallery(list);
    if (next.length) char.gallery = next; else delete char.gallery;
    saveSettings();
    return next;
}

/**
 * Saves a picture (a data URI) to disk and adds it to the character's gallery.
 * @returns {Promise<object>} the new entry
 */
export async function addGalleryPicture(char, dataUri, options = {}) {
    const match = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(String(dataUri || ''));
    if (!match) throw new Error('That file is not a picture.');
    const [, rawFormat, base64] = match;
    const format = rawFormat.toLowerCase() === 'jpeg' ? 'jpg' : rawFormat.toLowerCase().replace(/\+.*$/, '');
    // Checked before the file is written: a full gallery used to drop the new picture silently
    // and leave its file on disk with nothing pointing at it.
    if (galleryOf(char).length >= GALLERY_MAX) throw new Error(`${char?.name || 'This'} gallery is full (${GALLERY_MAX} pictures). Delete some first.`);
    let path = await saveBase64AsFile(base64, folderFor(char, GALLERY_FOLDER), galleryFileName(char), format);
    path = String(path || '');
    if (!path) throw new Error('SillyTavern did not save the picture.');
    if (!path.startsWith('/')) path = `/${path}`;
    const entry = makeGalleryEntry(path, options);
    writeGallery(char, [...galleryOf(char), entry]);
    return galleryOf(char).find(e => e.file === path) || entry;
}

/** Replaces one entry (matched by id) with its edited copy. */
export function saveGalleryEntry(char, entry) {
    const list = galleryOf(char);
    if (!list.some(e => e.id === entry.id)) return null;
    writeGallery(char, list.map(e => (e.id === entry.id ? entry : e)));
    return galleryOf(char).find(e => e.id === entry.id) || null;
}

/** Whether anything other than this entry still points at the file: another gallery, a portrait or the face pool. */
function fileStillUsed(path, char, id) {
    const s = getSettings();
    // The generic enemy classes hold portraits too (settings.enemyPortraits).
    const holders = [...(s.characters || []), ...Object.values(s.personaData || {}), ...Object.values(s.enemyPortraits || {})];
    for (const h of holders) {
        if (!h || typeof h !== 'object') continue;
        if (h.imageUrl === path || h.defaultPortrait === path || h.teaPortrait === path || (h.images || []).includes(path)) return true;
        for (const e of Array.isArray(h.gallery) ? h.gallery : []) if (e?.file === path && !(h === char && e.id === id)) return true;
    }
    if ((s.defaultImages || []).some(e => e?.src === path)) return true;
    // Phone messages show gallery files too: a picture moved to the gallery, or one the phone sent from it.
    const threads = extension_settings?.sillynpc_phone?.threads;
    for (const list of Object.values(threads || {})) {
        if (Array.isArray(list) && list.some(m => m?.gen === path)) return true;
    }
    return false;
}

/**
 * Takes a picture off the character's gallery, and erases the file too when asked and nothing else uses it.
 * @returns {Promise<{ removed: boolean, deletedFile: boolean }>}
 */
export async function removeGalleryPicture(char, id, { deleteFile = false } = {}) {
    const list = galleryOf(char);
    const entry = list.find(e => e.id === id);
    if (!entry) return { removed: false, deletedFile: false };
    let deletedFile = false;
    if (deleteFile && !entry.file.startsWith('data:') && !fileStillUsed(entry.file, char, id)) {
        try {
            const response = await fetch('/api/images/delete', {
                method: 'POST',
                headers: getRequestHeaders(),
                // The endpoint joins this to the user root, so the stored leading slash has to go.
                body: JSON.stringify({ path: entry.file.replace(/^\//, '') }),
            });
            deletedFile = response.ok;
        } catch (err) {
            debugLog('Could not delete the gallery picture', entry.file, err);
        }
    }
    writeGallery(char, list.filter(e => e.id !== id));
    return { removed: true, deletedFile };
}

/** Every gallery file, so a portrait cleanup can leave them alone. */
export function allGalleryPaths(settings = getSettings()) {
    return galleryPaths([...(settings.characters || []), ...Object.values(settings.personaData || {})]);
}
