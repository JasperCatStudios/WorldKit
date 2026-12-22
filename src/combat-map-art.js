import { getRequestHeaders } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { debugLog } from './constants.js';
import { folderExists } from './image-folders-core.js';
import { existingImageFolders } from './image-folders.js';
import { buildArtIndex, artSlug } from './combat-art-core.js';
import { BUILTIN_MAPS, normalizeRows, normalizeDrawnMaps, spriteFolderName } from './combat-map-core.js';
import { artSettings } from './combat-art.js';
import { loadMapAt, playSound, soundSettings } from './sound-runtime.js';
import { soundKey } from './sound-core.js';

/**
 * Pictures for the battle map (fork): the figures and the battlefields. Both are plain folders under user/images/:
 *
 *   combat-sprites/        WHO.POSE.webp     (or the folder named in Map figures) WHO a person, a class or a weapon style (sword, bow...); POSE idle, ready,
 *                                            attack or hurt. Square, facing right. A strip of squares side by side is a
 *                                            movement, played left to right.
 *                          WHO.POSE.x2.webp  the same, drawn twice as large (up to x4): a chain that reaches far, a giant
 *                          NAME.effect.webp  what a blow looks like as it lands: an ability, an element or a kind of weapon
 *                          NAME.shot.webp    what flies to the target, pointing right: bow, gun, an ability or an element
 *                          NAME.beam.webp    what reaches from one to the other at once, pointing right: a cero, a blade that lengthens
 *   worldkit-battle-maps/  NAME.map.webp     a battlefield, 6 tiles wide and 8 tall
 *                          NAME.scene.webp   what stands behind the fighters there (any.scene for everywhere)
 *
 * Nothing here is needed: without pictures the maps are drawn and the fighters are their portraits.
 */

/** Where the figures are: combat-sprites, or the folder picked in Modules, Combat, Map figures. */
export const spriteFolder = () => spriteFolderName(getSettings().combatSpriteFolder);
export const MAP_FOLDER = 'worldkit-battle-maps';

const EMPTY = { index: new Map(), files: [] };
let sprites = EMPTY;
let maps = EMPTY;
/** Ground that came with a set of maps: { slug: eight rows }. What is painted on the setup screen goes before it. */
const GROUND_FILE = '/user/files/worldkit-battle-maps.json';
let ground = {};

// A picture saved over another keeps its address, so the browser would show the old one: a changed one gets a number.
const changed = new Map();
const fresh = (url) => (changed.has(url) ? `${url}?v=${changed.get(url)}` : url);
export const noteFigureChanged = (url) => changed.set(url, Date.now());

async function readFolder(folder, existing) {
    // Listing makes the folder, so one that is not there yet is not asked about.
    if (!folderExists(folder, existing)) return EMPTY;
    const response = await fetch('/api/images/list', {
        method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ folder, sortField: 'name', sortOrder: 'asc' }),
    });
    const files = response.ok ? await response.json() : [];
    const read = buildArtIndex(Array.isArray(files) ? files : [], `/user/images/${folder}/`);
    for (const [key, list] of read.index) read.index.set(key, list.map(fresh));
    return read;
}

/** Reads both folders again. A folder that cannot be read counts as empty. */
export async function loadMapArt() {
    try {
        const existing = await existingImageFolders();
        [sprites, maps] = await Promise.all([readFolder(spriteFolder(), existing), readFolder(MAP_FOLDER, existing)]);
        if (maps.files.some(f => f.what === 'map')) {
            const response = await fetch(GROUND_FILE, { cache: 'no-store' });
            const data = response.ok ? await response.json().catch(() => null) : null;
            ground = data && typeof data === 'object' ? data : {};
        }
    } catch (err) {
        debugLog('Battle map pictures not read', err);
    }
}

export const spriteIndex = () => sprites.index;
/** The figures there are: [{ who, whoName, what, file, url }], url without a change number. */
export const spriteFiles = () => sprites.files;

/** The ground painted for each picture map, by its name. */
function terrainStore() {
    const settings = getSettings();
    if (!settings.combatMaps || typeof settings.combatMaps !== 'object' || Array.isArray(settings.combatMaps)) settings.combatMaps = {};
    return settings.combatMaps;
}

export function saveTerrain(id, rows) {
    terrainStore()[id] = normalizeRows(rows);
    saveSettings();
}

/** The maps drawn in the editor. */
export const drawnMaps = () => normalizeDrawnMaps(getSettings().combatDrawnMaps);
export function saveDrawnMaps(list) {
    getSettings().combatDrawnMaps = normalizeDrawnMaps(list);
    saveSettings();
}

/** Forgets the ground painted for a picture that is gone. */
export function forgetTerrain(id) {
    delete terrainStore()[id];
    saveSettings();
}

/** Every battlefield there is: the drawn ones, yours, then your pictures. [{ id, name, rows, look?, drawn?, image?, files?, scene? }] */
export function allMaps() {
    const scene = (slug) => maps.index.get(`${slug}|scene`)?.[0] || maps.index.get('any|scene')?.[0] || '';
    const seen = new Set();
    const own = [];
    for (const f of maps.files) {
        if (f.what !== 'map' || seen.has(f.who)) continue;
        seen.add(f.who);
        const id = `pic:${f.who}`;
        own.push({ id, name: f.whoName, files: maps.files.filter(x => x.what === 'map' && x.who === f.who), image: maps.index.get(`${f.who}|map`)[0], rows: normalizeRows(terrainStore()[id] || (Object.hasOwn(ground, f.who) ? ground[f.who] : [])), scene: scene(f.who) });
    }
    return [...BUILTIN_MAPS.map(m => ({ ...m, scene: scene(artSlug(m.id)) })),
        ...drawnMaps().map(m => ({ ...m, drawn: true, scene: scene(artSlug(m.name)) })), ...own.sort((a, b) => a.name.localeCompare(b.name))];
}

export const mapById = (id) => allMaps().find(m => m.id === id) || null;

/** The picture of a blow landing ('effect') or of what flies to the target ('shot'), or ''. */
export const effectFor = (names, what = 'effect') => {
    for (const n of names) { const list = sprites.index.get(`${artSlug(n)}|${what}`); if (list?.length) return list[0]; }
    return '';
};

/** The battle map's own sounds: a folder with a map.json under user/files/. Without it the map is silent. */
const MAP_SOUNDS = '/user/files/worldkit-battle-sounds/map.json';
/** Plays the first of these there is, each by its name with battle_ before it. */
export async function playMapSound(names) {
    if (!artSettings().sound || !soundSettings().enabled) return;
    const pack = await loadMapAt(MAP_SOUNDS);
    const name = names.map(n => soundKey(`battle_${n}`)).find(k => pack?.sounds.has(k));
    if (name) await playSound(name, { mapUrl: MAP_SOUNDS });
}

const shapes = new Map();
/** Loads a picture and says how many square frames it holds. 0 when it cannot be shown. */
export function framesOf(url) {
    if (!shapes.has(url)) {
        shapes.set(url, new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(Math.max(1, Math.round(img.naturalWidth / Math.max(1, img.naturalHeight))));
            img.onerror = () => { shapes.delete(url); resolve(0); };
            img.src = url;
        }));
    }
    return shapes.get(url);
}
