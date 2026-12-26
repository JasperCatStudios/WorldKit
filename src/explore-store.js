import { getRequestHeaders } from '../../../../../script.js';
import { EXPLORE_FORMAT, normalizeSet, normalizeSets, normalizeMaps, migrateSets, setFromPack, setsFor, withKitMaps, mapsFor } from './explore-core.js';
import { kitWorldFor, normalizeWorld, allPins, pinPlaces, withKitLevels } from './explore-world.js';
import { chosenPacks, kitAssetUrl, fetchRemote } from './kit-store.js';
import { readKitPacks } from './kit-packs.js';
import { combatPrefs } from './combat-access.js';
import { getActiveSystem } from './status-logic.js';
import { sceneSettings, saveSceneSettings, notifyLocationsChanged } from './scene-state.js';
import { addLocation, foldPlace } from './scene-locations.js';

/**
 * The Explore maps (fork) live in a file of their own, not in SillyTavern's settings: every device of this SillyTavern sees the
 * same maps, and a long list never slows the saving of anything else down. The pictures are ordinary SillyTavern pictures.
 */
const FILE = 'worldkit-explore.json';
export const EXPLORE_FOLDER = 'worldkit-explore';

const toBase64 = (s) => { let bin = ''; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };

/** The file as saved, or null when there is none yet. A file that cannot be read is an error, so nothing is ever written over it. */
async function readFile() {
    const response = await fetch(`/user/files/${FILE}`, { cache: 'no-store' });
    if (response.status === 404) return {};
    if (!response.ok) throw new Error(`The Explore maps could not be read (HTTP ${response.status}).`);
    let raw = null;
    try { raw = JSON.parse(await response.text()); } catch { throw new Error(`The Explore maps could not be read: ${FILE} is damaged.`); }
    return raw && typeof raw === 'object' ? raw : {};
}
let readNow = null;
const read = () => (readNow ||= readFile().finally(() => { readNow = null; }));

/** The Scene place a name belongs to: its name or an exact other name, in this world or with no world label. */
function findPlace(list, name, world) {
    const key = foldPlace(name);
    const fits = (l) => (!world || !l.world || l.world === world) && (foldPlace(l.name) === key || l.aliases.some(a => !a.isRegex && foldPlace(a.pattern) === key));
    return list.find(l => fits(l) && l.world === world)?.id || list.find(fits)?.id || null;
}

/**
 * Everything in the file, as last read or written. The Scene's list of places belongs to a world profile (it is swapped with it), so the
 * maps do too: { version: 3, systems: { [profile]: { maps: { [placeId]: place }, away: { [world label]: names } } }, oldSets }.
 */
let file = { systems: {}, oldSets: null };
/** The profile whose maps were read last: they are saved back to it, also when another one is open by then. */
const homes = new WeakMap();

function readSystems(raw, here) {
    const systems = {};
    const src = raw.systems && typeof raw.systems === 'object' && !Array.isArray(raw.systems) ? raw.systems : {};
    for (const [name, v] of Object.entries(src).slice(0, 100)) systems[name] = normalizeMaps(v);
    // Version 2 kept one list for all profiles: it is the one of the profile it is read in.
    if (raw.maps && !raw.systems) systems[here] = normalizeMaps(raw);
    return { systems, oldSets: Array.isArray(raw.oldSets) ? raw.oldSets : Array.isArray(raw.sets) && raw.sets.length ? raw.sets : null };
}
/** A profile that was renamed or copied brings its places along, not its name: the maps of the profile with the same places. */
function twinOf(systems, locations) {
    const ids = new Set(locations.map(l => l.id)); let best = null; let top = 0;
    for (const v of Object.values(systems)) { const all = Object.keys(v.maps); const hit = all.filter(id => ids.has(id)).length; if (hit > top && hit >= all.length * 0.6) { top = hit; best = v; } }
    return best ? normalizeMaps(JSON.parse(JSON.stringify(best))) : null;
}

/**
 * The maps of the Scene places of the open profile: { maps, away }. Maps of the older shape (sets of places) are moved over the first
 * time a profile they were made for is open: each place goes to the Scene place of its name, or a new one. The old sets stay in the file.
 */
export function loadMaps() {
    const next = reading.then(readMaps, readMaps);
    reading = next.catch(() => {});
    return next;
}
/** One read at a time, and never while a save is on its way: a half written file would look damaged, and old sets would be moved over twice. */
let reading = Promise.resolve();
async function readMaps() {
    await last.catch(() => {});
    const here = getActiveSystem();
    file = readSystems(await read(), here);
    const scene = sceneSettings(); const list = scene.locations;
    const keep = (store) => { homes.set(store, here); return store; };
    if (file.systems[here]) return keep(file.systems[here]);
    const twin = twinOf(file.systems, list);
    if (twin) return keep(twin);
    const sets = file.oldSets ? normalizeSets({ sets: file.oldSets }).filter(s => !s.worlds.length || s.worlds.includes(here)).map(s => ({ ...s, worlds: [scene.matchWorld].filter(Boolean) })) : [];
    if (!sets.length) return keep({ maps: {}, away: {}, worlds: {} });
    const moved = migrateSets(sets, {
        find: (name, world) => findPlace(list, name, world),
        add: (name, world) => addLocation(list, { name, world }).id,
    });
    const store = keep(normalizeMaps(moved));
    if (moved.added.length) { saveSceneSettings(); notifyLocationsChanged(); }
    await saveMaps(store);
    console.info(`[Worldkit] Explore: ${moved.moved} map${moved.moved === 1 ? '' : 's'} moved onto Scene places${moved.added.length ? `, ${moved.added.length} of them new places` : ''}.`);
    return store;
}

/** The sets of the Content Kit: the packs chosen one by one, and those of a kit downloaded whole. None is fine. */
async function kitSets() {
    const chosen = Object.keys(chosenPacks()).filter(p => p.startsWith('explore/'));
    const out = await Promise.all(chosen.map(async (path) => {
        try {
            const response = await fetch(kitAssetUrl(`${path}/explore.json`), { cache: 'no-store' });
            return response.ok ? normalizeSet(await response.json()) : null;
        } catch { return null; }
    }));
    const whole = (await readKitPacks().catch(() => null))?.explore || [];
    for (const p of whole) if (!chosen.includes(p.path)) out.push(setFromPack(p.path, p.files, p.set, kitAssetUrl));
    return out.filter(s => s?.places.length);
}

const WORLDS = 'world-maps';
const rules = () => { try { return combatPrefs().activeType || ''; } catch { return ''; } };
/** The world map a downloaded Content Kit has for this world, or null. */
async function kitWorld(world) {
    // Nothing downloaded, nothing to ask for.
    const packs = await readKitPacks(); if (!packs.explore.length && !packs.maps.length && !packs.backdrops.length) return null;
    const response = await fetch(kitAssetUrl(`${WORLDS}/${WORLDS}.json`), { cache: 'no-cache' });
    const list = response.ok ? await response.json() : null; const map = kitWorldFor(list, world, rules());
    const placed = (m) => ({ ...m, picture: kitAssetUrl(`${WORLDS}/${m.picture}`), pins: (m.pins || []).map(p => (p?.map ? { ...p, map: placed(p.map) } : p)) });
    return map ? normalizeWorld(placed(withKitLevels(list, map))) : null;
}
/** Gets the Content Kit's world map for this world from GitHub: the pins and a copy of the picture. Null when it has none. */
export async function fetchKitWorld() {
    const list = await (await fetchRemote(`${WORLDS}/${WORLDS}.json`)).json(); const map = kitWorldFor(list, sceneSettings().matchWorld, rules());
    return map ? copyKitWorld(withKitLevels(list, map)) : null;
}
/** A world map of the kit as a copy of your own: its picture is saved here, its pins ride along, and so do the maps inside them. */
async function copyKitWorld(map, read = fetchRemote) {
    const blob = await (await read(`${WORLDS}/${map.picture}`)).blob();
    const { picture } = await savePicture(new File([blob], map.picture, { type: blob.type || 'image/webp' }), 'world map', { whole: true });
    const pins = [];
    for (const p of map.pins || []) pins.push(p?.map ? { ...p, map: await copyKitWorld(p.map, read) } : p);
    return normalizeWorld({ ...map, picture, pins });
}

/** Whether the open world has a world map of its own already. */
export const hasOwnWorld = async () => Boolean((await loadMaps()).worlds?.[sceneSettings().matchWorld]);
/** Makes one of the kit's world maps the one of the open world. `read` fetches a file of the kit. */
export async function useKitWorld(map, read) {
    const world = sceneSettings().matchWorld;
    const inner = (map.pins || []).some(p => typeof p?.map === 'string');
    const made = await copyKitWorld(inner ? withKitLevels(await (await (read || fetchRemote)(`${WORLDS}/${WORLDS}.json`)).json(), map) : map, read);
    const store = await loadMaps();
    store.worlds ||= {}; store.worlds[world] = made;
    await saveMaps(store);
    notifyLocationsChanged();
    return world;
}

/**
 * The maps to walk on: yours, and those of the Content Kit for this world (withKitMaps). `own` is what is saved: only that is changed.
 * @returns {Promise<{ own: object, store: object, locations: object[], kit: Set<string> }>}
 */
export async function loadAllMaps() {
    const own = await loadMaps();
    let type = ''; try { type = combatPrefs().activeType || ''; } catch { /* no combat rules */ }
    const kit = await kitSets().catch(() => []);
    const { locations, matchWorld } = sceneSettings();
    own.worlds ||= {};
    // Your world map counts before the kit's.
    const kitMap = own.worlds[matchWorld] ? null : await kitWorld(matchWorld).catch(() => null);
    return { own, worldMap: own.worlds[matchWorld] || kitMap, worldFromKit: Boolean(kitMap), ...withKitMaps(own, locations, setsFor(kit, matchWorld, type), matchWorld) };
}

/**
 * What can be walked in this world, from loadAllMaps: the places with a room map (`places`), and with them the pinned places
 * of the world map that have none (`all`), the Scene's places, the world map and its pins. The map and the tracking of where
 * people are (explore-track.js) read the same list.
 */
export function exploreSet({ store, locations, worldMap }) {
    const world = sceneSettings().matchWorld;
    const set = mapsFor(store, locations, world);
    set.locations = locations; set.worldMap = worldMap;
    set.pins = allPins(worldMap, locations.filter(l => !l.world || !world || l.world === world));
    // A pinned place without a room map is a place too: people are there, and you can go.
    set.all = [...set.places, ...pinPlaces(set.pins, set.places)];
    return set;
}

/**
 * The places of exploreSet with every other name they have: the map's own, and those of the Scene place (not the patterns),
 * so "the archives" of the story finds the Library. For reading where people are.
 */
export function placesCalled(set) {
    return set.all.map((p) => {
        const loc = set.locations?.find(l => l.id === p.id);
        const more = (loc?.aliases || []).filter(a => a && !a.isRegex && a.pattern).map(a => String(a.pattern));
        return { ...p, aliases: [...new Set([...(p.aliases || []), ...more])] };
    });
}

let last = Promise.resolve();
/** Saves are written one after another, so an older one never lands on top of a newer one. Other profiles and the old sets ride along. */
export function saveMaps(store) {
    file.systems[homes.get(store) ?? getActiveSystem()] = store;
    const body = JSON.stringify({ name: FILE, data: toBase64(JSON.stringify({ format: EXPLORE_FORMAT, version: 3, systems: file.systems, ...(file.oldSets ? { oldSets: file.oldSets } : {}) })) });
    const write = async () => {
        const response = await fetch('/api/files/upload', { method: 'POST', headers: getRequestHeaders(), body });
        if (!response.ok) throw new Error(`The Explore maps could not be saved (HTTP ${response.status}).`);
    };
    last = last.then(write, write);
    return last;
}

/** Uploads a picture and says where it is. Pictures are made at most 1600 pixels wide, so a phone can show them. */
export async function savePicture(file, name, { whole = false } = {}) {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} is not a picture this browser can open.`); });
    // Always square, the middle of it: the grid is. Only a world map is kept whole.
    const side = Math.min(bitmap.width, bitmap.height); const out = Math.min(1600, side); const small = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = whole ? Math.round(bitmap.width * small) : out; canvas.height = whole ? Math.round(bitmap.height * small) : out;
    if (whole) canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    else canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
    const cut = !whole && bitmap.width !== bitmap.height;
    bitmap.close?.();
    const format = 'jpg';
    const stem = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place'}-${Date.now().toString(36)}`;
    const response = await fetch('/api/images/upload', {
        method: 'POST', headers: getRequestHeaders(),
        body: JSON.stringify({ image: canvas.toDataURL('image/jpeg', 0.9).split(',')[1], ch_name: EXPLORE_FOLDER, filename: `${stem}.${format}`, format }),
    });
    const answer = await response.json().catch(() => null);
    const saved = response.ok ? String(answer?.path || '').split(/[\\/]/).pop() : '';
    if (!saved) throw new Error(answer?.error || `SillyTavern did not save ${file.name} (it answered ${response.status}).`);
    return { picture: `/user/images/${EXPLORE_FOLDER}/${encodeURIComponent(saved)}`, cut };
}
