import { getRequestHeaders } from '../../../../../script.js';
import { EXPLORE_FORMAT, normalizeSet, normalizeSets, normalizeMaps, migrateSets, setFromPack, setsFor, withKitMaps } from './explore-core.js';
import { chosenPacks, kitAssetUrl } from './kit-store.js';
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
    if (!sets.length) return keep({ maps: {}, away: {} });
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

/**
 * The maps to walk on: yours, and those of the Content Kit for this world (withKitMaps). `own` is what is saved: only that is changed.
 * @returns {Promise<{ own: object, store: object, locations: object[], kit: Set<string> }>}
 */
export async function loadAllMaps() {
    const own = await loadMaps();
    let type = ''; try { type = combatPrefs().activeType || ''; } catch { /* no combat rules */ }
    const kit = await kitSets().catch(() => []);
    const { locations, matchWorld } = sceneSettings();
    return { own, ...withKitMaps(own, locations, setsFor(kit, matchWorld, type), matchWorld) };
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
export async function savePicture(file, name) {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} is not a picture this browser can open.`); });
    // Always square, the middle of it: the grid is.
    const side = Math.min(bitmap.width, bitmap.height); const out = Math.min(1600, side);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = out;
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
    const cut = bitmap.width !== bitmap.height;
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
