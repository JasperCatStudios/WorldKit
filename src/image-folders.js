import { getRequestHeaders } from '../../../../../script.js';
import { debugLog } from './constants.js';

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
