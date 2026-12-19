import { getRequestHeaders } from '../../../../../script.js';
import { debugLog } from './constants.js';
import { FACES_FILE, FACES_URL, packFaces, parseFaces, mergeFacePools, normalizeFacePool } from './face-pool-core.js';
import { digest, toBase64 } from './character-store-core.js';

/**
 * A copy of the faces for strangers in their own file, user/files/worldkit-faces.json (fork).
 *
 * The pool lives in SillyTavern's settings.json, which each open tab writes whole. A tab that had not seen a face
 * added in another tab wrote its own, older, pool over it, and the face was gone from the pool. Now every change is
 * also written to this file, merged with what another tab wrote there first (faces added, faces taken out and the
 * newest edit of each, see mergeFacePools), and start-up merges the file back in. The pool in memory stays in
 * settings.defaultImages, so nothing that reads it changes.
 *
 * Each system keeps its own pool, so the file keeps one per system and only the open system's is merged.
 * Nothing is written until the file has been read, so a failed read can never save an empty pool over it.
 */

const SAVE_DELAY_MS = 400;
const state = { settings: null, loaded: false, timer: null, lastDigest: {}, fileVersion: '', fileSystems: {}, writing: Promise.resolve() };

const systemOf = (settings) => String(settings?.activeSystem || '');

function versionOf(response) {
    return response?.headers?.get?.('etag') || response?.headers?.get?.('last-modified') || '';
}

async function currentFileVersion() {
    try {
        const response = await fetch(FACES_URL, { method: 'HEAD', cache: 'no-store' });
        return response.ok ? versionOf(response) : '';
    } catch {
        return '';
    }
}

async function readFile() {
    const response = await fetch(FACES_URL, { cache: 'no-store' });
    if (!response.ok) return { status: response.status, systems: null };
    const systems = parseFaces(await response.text());
    if (!systems) throw new Error('the faces file could not be read');
    state.fileVersion = versionOf(response);
    return { status: 200, systems };
}

async function upload(text) {
    const response = await fetch('/api/files/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: FACES_FILE, data: toBase64(text) }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

function ownState(settings) {
    if (!Array.isArray(settings.defaultImages)) settings.defaultImages = [];
    return { pool: settings.defaultImages, removed: Array.isArray(settings.removedFaces) ? settings.removedFaces : [] };
}

/** Puts a merged pool back into the settings, keeping the same array. */
function apply(settings, merged) {
    if (!Array.isArray(settings.defaultImages)) settings.defaultImages = [];
    settings.defaultImages.splice(0, settings.defaultImages.length, ...merged.pool);
    if (merged.removed.length) settings.removedFaces = merged.removed; else delete settings.removedFaces;
}

const digestOf = (pool) => digest(JSON.stringify(pool));

/**
 * Reads the faces file and merges the open system's pool into the settings. Call once at start-up, before the
 * settings are normalized.
 * @returns {Promise<boolean>} whether the file is now kept in step
 */
export async function loadFacePool(settings) {
    state.settings = settings;
    try {
        const { status, systems } = await readFile();
        if (status === 200) {
            state.fileSystems = systems;
            const name = systemOf(settings);
            if (systems[name]) {
                apply(settings, mergeFacePools(ownState(settings), systems[name]));
                // What the file holds, so the first save writes only when the merge added something the file lacks.
                state.lastDigest[name] = digestOf(systems[name]);
            }
        } else if (status !== 404) {
            throw new Error(`HTTP ${status}`);
        }
    } catch (err) {
        // Not knowing what is in the file is not the same as it being empty: write nothing this session.
        debugLog('Could not read the faces file; it will not be written this session', err);
        return false;
    }
    state.loaded = true;
    scheduleFacePoolSave();
    return true;
}

/** Writes the open system's pool now, if it changed, merged with whatever another tab wrote first. Never throws. */
export function flushFacePoolSave() {
    clearTimeout(state.timer);
    state.timer = null;
    const settings = state.settings;
    if (!state.loaded || !settings) return state.writing;
    state.writing = state.writing.then(async () => {
        const name = systemOf(settings);
        if (digestOf(normalizeFacePool(settings.defaultImages, settings.removedFaces)) === state.lastDigest[name]) return;
        try {
            const version = await currentFileVersion();
            if (version && version !== state.fileVersion) {
                const { systems } = await readFile();
                if (systems) state.fileSystems = systems;
            }
            // Merged every time, not only after a fresh read: switching systems brings in a pool this tab has not
            // merged yet.
            if (state.fileSystems[name]) apply(settings, mergeFacePools(ownState(settings), state.fileSystems[name]));
            const merged = normalizeFacePool(settings.defaultImages, settings.removedFaces);
            const systems = { ...state.fileSystems, [name]: merged };
            await upload(packFaces(systems));
            state.fileSystems = systems;
            state.lastDigest[name] = digestOf(merged);
            state.fileVersion = await currentFileVersion();
        } catch (err) {
            // settings.json still holds the pool, so a failed write loses nothing; the next change tries again.
            debugLog('Could not save the faces file', err);
        }
    });
    return state.writing;
}

/** Asks for a save soon. Safe to call as often as you like, and before the file has been read. */
export function scheduleFacePoolSave() {
    if (!state.loaded) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { flushFacePoolSave(); }, SAVE_DELAY_MS);
}
