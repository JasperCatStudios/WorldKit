import { getRequestHeaders } from '../../../../../script.js';
import { debugLog } from './constants.js';
import { getSettings } from './settings.js';
import { characterFolderName, cleanFolderList, resolveImageFolder } from './image-folders-core.js';

/**
 * The folder names under user/images/, read with SillyTavern's /api/images/folders, which lists and never makes a
 * folder (unlike /api/images/list). Null when they cannot be read, for instance on a SillyTavern older than 1.13.
 * The rules for using the answer are in image-folders-core.js.
 *
 * @returns {Promise<string[]|null>}
 */
export async function existingImageFolders() {
    try {
        const response = await fetch('/api/images/folders', { method: 'POST', headers: getRequestHeaders() });
        if (!response.ok) return null;
        const folders = await response.json();
        return Array.isArray(folders) ? folders.filter(f => typeof f === 'string') : null;
    } catch (err) {
        debugLog('Could not read the image folders', err);
        return null;
    }
}

/**
 * Where a new picture of this owner is saved. A character has a folder of their own, named when their first picture is
 * saved and kept on the card from then on, so a new name or faction never parts them from it. Everybody else (the
 * player, the faces for strangers, enemy classes) keeps `usual`. Pictures already saved stay where they are.
 *
 * @param {object|string} owner
 * @param {string} [usual] the folder for owners without one of their own
 */
export function folderFor(owner, usual = resolveImageFolder(getSettings().imageSaveRoute)) {
    const settings = getSettings();
    const cards = settings.characters || [];
    const card = owner && typeof owner === 'object' && owner.id ? cards.find(c => c === owner || c.id === owner.id) : null;
    if (!card) return usual;
    const others = cards.filter(c => c !== card).map(c => c.imageFolder).filter(Boolean);
    settings.characterFolders = cleanFolderList(settings.characterFolders);
    // A copied card carries the first one's folder: it gets its own.
    if (!cleanFolderList([card.imageFolder]).length || others.includes(card.imageFolder)) {
        card.imageFolder = characterFolderName(card, [...others, ...settings.characterFolders]);
    }
    if (!settings.characterFolders.includes(card.imageFolder)) settings.characterFolders.push(card.imageFolder);
    return card.imageFolder;
}

/** Every character folder there has been, of deleted characters too, so their loose files can still be found. */
export function characterFolders() {
    return cleanFolderList([...(getSettings().characterFolders || []), ...(getSettings().characters || []).map(c => c?.imageFolder)]);
}
