import { getRequestHeaders } from '../../../../../script.js';
import { debugLog } from './constants.js';
import { normalizeEnemyPortraits, mergeEnemyPortraitMaps } from './portraits-core.js';
import { digest, toBase64 } from './character-store-core.js';

/**
 * A copy of the generic enemies' portraits in their own file, user/files/worldkit-enemy-portraits.json (fork).
 *
 * They live in settings.enemyPortraits inside SillyTavern's settings.json, which each open tab writes whole, so a
 * tab that had not seen a portrait added in another would write its older list over it. Every change is also written
 * here, merged first with what another tab wrote (record by record, the newer change winning, removals kept; see
 * mergePortraits), and start-up merges the file back in. The same protection the characters' portraits have.
 *
 * Nothing is written until the file has been read, so a failed read can never save an empty list over it.
 */

export const ENEMY_PORTRAITS_FORMAT = 'worldkit-enemy-portraits';
export const ENEMY_PORTRAITS_VERSION = 1;
const FILE = 'worldkit-enemy-portraits.json';
const URL = `/user/files/${FILE}`;
const SAVE_DELAY_MS = 400;

const state = { settings: null, loaded: false, timer: null, lastDigest: '', fileVersion: '', fromFile: {}, writing: Promise.resolve() };

function versionOf(response) {
    return response?.headers?.get?.('etag') || response?.headers?.get?.('last-modified') || '';
}

async function currentFileVersion() {
    try {
        const response = await fetch(URL, { method: 'HEAD', cache: 'no-store' });
        return response.ok ? versionOf(response) : '';
    } catch {
        return '';
    }
}

/** The records in a file's text, or null when it is not this file. */
function parse(text) {
    let data;
    try { data = JSON.parse(String(text)); } catch { return null; }
    if (!data || typeof data !== 'object' || data.format !== ENEMY_PORTRAITS_FORMAT) return null;
    if (Number(data.version) > ENEMY_PORTRAITS_VERSION) return null;
    return normalizeEnemyPortraits(data.portraits);
}

async function readFile() {
    const response = await fetch(URL, { cache: 'no-store' });
    if (!response.ok) return { status: response.status, portraits: null };
    const portraits = parse(await response.text());
    if (!portraits) throw new Error('the enemy portraits file could not be read');
    state.fileVersion = versionOf(response);
    return { status: 200, portraits };
}

function live(settings) {
    if (!settings.enemyPortraits || typeof settings.enemyPortraits !== 'object' || Array.isArray(settings.enemyPortraits)) settings.enemyPortraits = {};
    return settings.enemyPortraits;
}

const digestOf = (map) => digest(JSON.stringify(normalizeEnemyPortraits(map)));

/** Reads the file and merges it in. Call once at start-up, before the settings are normalized. */
export async function loadEnemyPortraits(settings) {
    state.settings = settings;
    try {
        const { status, portraits } = await readFile();
        if (status === 200) {
            state.fromFile = portraits;
            mergeEnemyPortraitMaps(live(settings), portraits);
            state.lastDigest = digestOf(portraits);
        } else if (status !== 404) {
            throw new Error(`HTTP ${status}`);
        }
    } catch (err) {
        debugLog('Could not read the enemy portraits file; it will not be written this session', err);
        return false;
    }
    state.loaded = true;
    scheduleEnemyPortraitSave();
    return true;
}

/** Writes the records now, if they changed, merged with whatever another tab wrote first. Never throws. */
export function flushEnemyPortraitSave() {
    clearTimeout(state.timer);
    state.timer = null;
    const settings = state.settings;
    if (!state.loaded || !settings) return state.writing;
    state.writing = state.writing.then(async () => {
        if (digestOf(live(settings)) === state.lastDigest) return;
        try {
            const version = await currentFileVersion();
            if (version && version !== state.fileVersion) {
                const { portraits } = await readFile();
                if (portraits) state.fromFile = portraits;
            }
            mergeEnemyPortraitMaps(live(settings), state.fromFile);
            const clean = normalizeEnemyPortraits(live(settings));
            const response = await fetch('/api/files/upload', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({ name: FILE, data: toBase64(JSON.stringify({ format: ENEMY_PORTRAITS_FORMAT, version: ENEMY_PORTRAITS_VERSION, savedAt: Date.now(), portraits: clean }, null, 1)) }),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            state.fromFile = clean;
            state.lastDigest = digest(JSON.stringify(clean));
            state.fileVersion = await currentFileVersion();
        } catch (err) {
            // settings.json still holds them, so a failed write loses nothing; the next change tries again.
            debugLog('Could not save the enemy portraits file', err);
        }
    });
    return state.writing;
}

export function scheduleEnemyPortraitSave() {
    if (!state.loaded) return;
    clearTimeout(state.timer);
    state.timer = setTimeout(() => { flushEnemyPortraitSave(); }, SAVE_DELAY_MS);
}
