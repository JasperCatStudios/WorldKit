import { getRequestHeaders } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { debugLog } from './constants.js';
import { folderExists } from './image-folders-core.js';
import { existingImageFolders } from './image-folders.js';
import { buildArtIndex, artSlug } from './combat-art-core.js';
import { BUILTIN_MAPS, normalizeRows, normalizeDrawnMaps, spriteFolderName, figureNames } from './combat-map-core.js';
import { artSettings, soundsNow } from './combat-art.js';
import { battleSound } from './battle-sounds.js';
import { readKitPacks, kitPackUrl } from './kit-packs.js';
import { loadMapAt, playSound, stopSounds } from './sound-runtime.js';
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
/** What a Content Kit download adds (kit-packs.js): figures and effects, and maps with their ground. Yours go first. */
let kitSprites = new Map();
let figures = new Map();
let kitMaps = EMPTY;
let kitGround = {};
const isEffect = (key) => /\|(effect|shot|beam)/.test(key);
async function readKit() {
    const packs = await readKitPacks();
    const pictures = new Map();
    for (const p of packs.sprites) for (const [key, list] of buildArtIndex(p.files, kitPackUrl(p.path)).index) if (!pictures.has(key)) pictures.set(key, list);
    // Abilities that use the effect of another name (names.json in the kit), so that no picture is kept twice.
    for (const [name, uses] of Object.entries(packs.names)) {
        for (const what of ['effect', 'shot', 'beam']) {
            const [key, list] = [`${artSlug(name)}|${what}`, pictures.get(`${artSlug(uses)}|${what}`)];
            if (list && !pictures.has(key)) pictures.set(key, list);
        }
    }
    kitSprites = pictures;
    const [index, files, rows] = [new Map(), [], {}];
    for (const p of packs.maps) {
        const read = buildArtIndex(p.files, kitPackUrl(p.path));
        for (const [key, list] of read.index) if (!index.has(key)) index.set(key, list);
        files.push(...read.files);
        for (const [slug, r] of Object.entries(p.ground || {})) rows[slug] ??= r;
    }
    kitMaps = { index, files };
    kitGround = rows;
}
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
    ownSounds = null;
    try {
        const existing = await existingImageFolders();
        [sprites, maps] = await Promise.all([readFolder(spriteFolder(), existing), readFolder(MAP_FOLDER, existing), readKit()]);
        // Somebody you drew is yours in every pose: no single pose of theirs from the kit in between.
        const drawn = new Set([...sprites.index.keys()].filter(k => !isEffect(k)).map(k => k.split('|')[0]));
        figures = new Map([...[...kitSprites].filter(([k]) => isEffect(k) || !drawn.has(k.split('|')[0])), ...sprites.index]);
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
/** The same with the Content Kit's: what a fight shows. */
export const figureIndex = () => figures;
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
    const scene = (slug) => [`${slug}|scene`, 'any|scene'].map(key => maps.index.get(key)?.[0] || kitMaps.index.get(key)?.[0]).find(Boolean) || '';
    const seen = new Set();
    const own = [];
    // Yours, then the ones all profiles share. `shared`: not this profile's to delete.
    for (const [set, rows, shared] of [[maps, ground, false], [kitMaps, kitGround, true]]) {
        for (const f of set.files) {
            if (f.what !== 'map' || seen.has(f.who)) continue;
            seen.add(f.who);
            const id = `pic:${f.who}`;
            own.push({ id, name: f.whoName, ...(shared ? { shared } : {}), files: set.files.filter(x => x.what === 'map' && x.who === f.who), image: set.index.get(`${f.who}|map`)[0], rows: normalizeRows(terrainStore()[id] || (Object.hasOwn(rows, f.who) ? rows[f.who] : [])), scene: scene(f.who) });
        }
    }
    return [...BUILTIN_MAPS.map(m => ({ ...m, scene: scene(artSlug(m.id)) })),
        ...drawnMaps().map(m => ({ ...m, drawn: true, scene: scene(artSlug(m.name)) })), ...own.sort((a, b) => a.name.localeCompare(b.name))];
}

export const mapById = (id) => allMaps().find(m => m.id === id) || null;

/** "fire crit" -> "fire". */
const plainOf = (name) => String(name).replace(/ crit$/, '');

/** The picture of a blow landing ('effect') or of what flies to the target ('shot'), or ''. */
export const effectFor = (names, what = 'effect') => {
    for (const n of names) {
        // Your own "fire", then the Content Kit's "Battle fire": its files are named so that they never replace yours.
        // A hard hit takes your plain one before the kit's hard one, so that one fight keeps one style.
        for (const key of [`${artSlug(n)}|${what}`, `${artSlug(plainOf(n))}|${what}`, `${artSlug(`battle ${n}`)}|${what}`]) {
            const list = figures.get(key);
            if (list?.length) return list[0];
        }
    }
    return '';
};

/** The battle map's own sounds: a folder with a map.json under user/files/. Without it the Content Kit's sounds are used. */
const MAP_SOUNDS = '/user/files/worldkit-battle-sounds/map.json';
const MAP_SOUND_TAG = 'battle-map';
let stops = 0;
/** Ends every sound of the battle map, those still being looked up too: a fight that is left is quiet at once. */
export function stopMapSounds() {
    stops++;
    stopSounds(MAP_SOUND_TAG);
}
export const mapSoundOn = () => artSettings().mapSound;
const lastPlayed = new Map();
/** The map's own sounds, asked for once each time the pictures are read: without the folder every blow would ask again. */
let ownSounds = null;
const readOwnSounds = () => (ownSounds ??= loadMapAt(MAP_SOUNDS).catch(() => null));

/**
 * Plays the first of these there is: from the map's own folder, each by its name with battle_ before it, else the sound of the
 * Content Kit that suits it (battle-sounds.js). `ms`: stop it after this long. The same sound is not started twice at once.
 */
export async function playMapSound(names, { ms = 0 } = {}) {
    if (!mapSoundOn()) return;
    const asked = stops;
    const [pack, kit] = await Promise.all([readOwnSounds(), soundsNow()]);
    if (asked !== stops) return;   // the fight was left while the sounds were being looked up
    for (const n of names) {
        const own = [n, plainOf(n)].map(x => soundKey(`battle_${x}`)).find(x => pack?.sounds.has(x));
        if (own) { await playSound(own, { mapUrl: MAP_SOUNDS, tag: MAP_SOUND_TAG }); return; }
        // A pack made for the battle map has these names too: battle_fire.
        const made = [n, plainOf(n)].map(x => soundKey(`battle_${x}`)).find(x => kit.has(x));
        const found = made ? { sounds: [made], ms: 3000 } : battleSound([n], (s) => kit.has(s));
        if (!found) continue;
        const name = found.sounds[Math.floor(Math.random() * found.sounds.length)];
        const now = Date.now();
        if (now - (lastPlayed.get(name) || 0) < 140) return;
        lastPlayed.set(name, now);
        await playSound(name, { mapUrl: kit.get(name).map, maxMs: ms || found.ms, tag: MAP_SOUND_TAG });
        return;
    }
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

/** Whose pictures to look for (figureNames), with riders on foot or on their mounts as the figures' setting says. */
export const figuresOf = (fighter, extra = []) => figureNames(fighter, extra, { mounts: getSettings().combatMounts === true });
