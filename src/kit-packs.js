import { debugLog } from './constants.js';
import { kitUrl, chosenPacks } from './kit-store.js';
import { kitFolderName, kitFileUrl, mergeKitPacks } from './content-kit.js';

/**
 * What a whole Content Kit download holds that WorldKit uses by itself: battle maps, map figures and effects, combat art and
 * sound packs, read where they are, so every profile shares one copy. A browser cannot list a folder, so the kit brings its
 * own list: packs.json, and local/packs.json for what somebody keeps there for themselves (both written by the kit's tools).
 * Without a download there is simply nothing here.
 */
const NONE = mergeKitPacks();
let found = NONE;
let reading = null;
let readAt = 0;

export const kitPacks = () => found;
const at = (rel) => kitFileUrl(kitFolderName(kitUrl()), rel);
export const kitPackUrl = (path) => at(`${path}/`);

/** Reads the lists, at most once in 20 seconds. */
export function readKitPacks() {
    if (reading) return reading;
    if (readAt && Date.now() - readAt < 20000) return Promise.resolve(found);
    const list = async (rel) => {
        try {
            const response = await fetch(at(rel), { cache: 'no-cache' });
            return response.ok ? await response.json() : null;
        } catch (err) { debugLog(`Content Kit: ${rel} not read`, err); return null; }
    };
    reading = (async () => {
        const shared = await list('packs.json');
        // No kit here: no need to ask for the private part of it.
        found = shared ? mergeKitPacks(await list('local/packs.json'), shared) : NONE;
        readAt = Date.now();
        reading = null;
        return found;
    })();
    return reading;
}

/** The folders of the sound packs there are, downloaded whole or chosen one by one. Those of the games are left out. */
export function kitSoundPacks() {
    const chosen = Object.keys(chosenPacks()).filter(p => p.startsWith('sounds/'));
    return [...new Set(['sounds/effects', 'sounds/common', ...found.sounds, ...chosen])].filter(p => p !== 'sounds/activities');
}
