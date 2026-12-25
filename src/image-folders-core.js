/**
 * WorldKit's folders under user/images/, and which of them to read (fork).
 *
 * SillyTavern's /api/images/list makes the folder it is asked about when it is not there yet. Asking it about the old
 * portrait folders (sillynpc, worldkit) "just in case" therefore made both of them, empty, on every fresh install, next
 * to the current one (world-kit), which was made the same way before a single portrait existed. So a folder is only
 * listed once SillyTavern's /api/images/folders (which lists and never makes) shows it is there. Pictures already
 * saved in an old folder keep working, because an old folder that exists is still read.
 *
 * Pure, so node can test it.
 */

/** Where portraits are saved unless told otherwise. */
export const DEFAULT_IMAGE_FOLDER = 'world-kit';
/** Where they were saved before the rename. Still read from when they exist, never written to, never made. */
export const LEGACY_IMAGE_FOLDERS = Object.freeze(['sillynpc', 'worldkit']);

/**
 * The single folder name a configured save route collapses to.
 *
 * The upload route sanitises this into one segment under user/images/, so anything path-like loses all but its last
 * part: "images/sillynpc" is written to user/images/sillynpc, not user/images/images/sillynpc.
 *
 * @param {string} configured
 * @returns {string}
 */
export function resolveImageFolder(configured) {
    return String(configured || '').split(/[\\/]/).map(part => part.trim()).filter(Boolean).pop() || DEFAULT_IMAGE_FOLDER;
}

/** The folders portraits can be in: the current one, then the old ones. */
export function imageFolders(configured) {
    const now = resolveImageFolder(configured);
    return [now, ...LEGACY_IMAGE_FOLDERS.filter(f => f !== now)];
}

/**
 * Which of the wanted folders to list, given the folders that are there.
 *
 * @param {string[]} wanted folder names, in the order to read them
 * @param {string[]|null|undefined} existing the folder names under user/images/, or null when they could not be read
 *   (a SillyTavern older than 1.13 has no way to ask): then only the first wanted folder is listed, which is the one
 *   new pictures are written to anyway, so no old name is ever made.
 * @returns {string[]} the folder names to list, spelled as on disk when they differ only in case (Windows)
 */
export function foldersToRead(wanted, existing) {
    const list = (Array.isArray(wanted) ? wanted : []).filter(f => typeof f === 'string' && f);
    if (!Array.isArray(existing)) return list.slice(0, 1);
    const onDisk = new Map(existing.filter(f => typeof f === 'string').map(f => [f.toLowerCase(), f]));
    const out = [];
    for (const f of list) {
        const found = onDisk.get(f.toLowerCase());
        if (found && !out.includes(found)) out.push(found);
    }
    return out;
}

/** Whether one folder is there, by the same rule. Unknown (null) counts as there, so an old SillyTavern behaves as before. */
export function folderExists(name, existing) {
    if (!Array.isArray(existing)) return true;
    return foldersToRead([name], existing).length > 0;
}

/* ---- a folder for each character ----------------------------------------------------- */

const plainPart = (v, max) => String(v ?? '').normalize('NFD').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, max);

/**
 * The folder a character's own pictures go into, right under user/images/ (SillyTavern keeps one folder level):
 * name, faction and the end of the card's id, "Kisuke-Timeline0-7f3a". Only plain letters, so the web path is the same
 * on every machine. `taken` are folders that are somebody else's already.
 */
export function characterFolderName(char, taken = []) {
    const id = plainPart(char?.id, 80).replace(/[_-]/g, '').toLowerCase() || '0';
    const used = new Set([...taken].map(f => String(f).toLowerCase()));
    const front = [plainPart(char?.name, 30) || 'character', plainPart(char?.category, 24)].filter(Boolean).join('-');
    for (let n = 4; n < id.length; n += 4) {
        const name = `${front}-${id.slice(-n)}`;
        if (!used.has(name.toLowerCase())) return name;
    }
    return `${front}-${id}`;
}

/** The folder names kept in the settings, repaired: one plain segment each, no repeats. */
export function cleanFolderList(raw) {
    const out = [];
    for (const f of Array.isArray(raw) ? raw : []) if (typeof f === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(f) && !out.includes(f)) out.push(f);
    return out;
}
