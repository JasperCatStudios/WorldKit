import { getRequestHeaders } from '../../../../../script.js';
import { EXPLORE_FORMAT, normalizeSets, normalizeMaps, migrateSets } from './explore-core.js';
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
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`The Explore maps could not be read (HTTP ${response.status}).`);
    let raw = null;
    try { raw = JSON.parse(await response.text()); } catch { throw new Error(`The Explore maps could not be read: ${FILE} is damaged.`); }
    return raw && typeof raw === 'object' ? raw : {};
}
let readNow = null;
const read = () => (readNow ||= readFile().finally(() => { readNow = null; }));

/** The old sets, as saved before maps belonged to Scene places (kept in the file as oldSets after the move). */
export async function loadSets() {
    const raw = await read();
    return raw ? normalizeSets(raw.sets ? raw : { sets: raw.oldSets }) : [];
}

/** The Scene place a name belongs to: its name or an exact other name, in this world or with no world label. */
function findPlace(list, name, world) {
    const key = foldPlace(name);
    const fits = (l) => (!world || !l.world || l.world === world) && (foldPlace(l.name) === key || l.aliases.some(a => !a.isRegex && foldPlace(a.pattern) === key));
    return list.find(l => fits(l) && l.world === world)?.id || list.find(fits)?.id || null;
}

/**
 * The maps of Scene places: { maps: { [placeId]: place }, away: { [world]: names } }. A file of the old shape (sets of
 * places) is moved over the first time: each place goes to the Scene place of its name, or a new one, and the old sets
 * stay in the file as oldSets.
 */
export async function loadMaps() {
    const raw = await read();
    if (!raw) return { maps: {}, away: {} };
    if (Array.isArray(raw.oldSets)) oldSets = raw.oldSets;
    if (raw.maps || !Array.isArray(raw.sets) || !raw.sets.length) return normalizeMaps(raw);
    const list = sceneSettings().locations;
    const moved = migrateSets(normalizeSets(raw), {
        find: (name, world) => findPlace(list, name, world),
        add: (name, world) => addLocation(list, { name, world }).id,
    });
    const store = normalizeMaps(moved);
    if (moved.added.length) { saveSceneSettings(); notifyLocationsChanged(); }
    await saveMaps(store, raw.sets);
    console.info(`[Worldkit] Explore: ${moved.moved} map${moved.moved === 1 ? '' : 's'} moved onto Scene places${moved.added.length ? `, ${moved.added.length} of them new places` : ''}.`);
    return store;
}

let last = Promise.resolve();
let oldSets = null;
/** Saves are written one after another, so an older one never lands on top of a newer one. The old sets ride along untouched. */
export function saveMaps(store, keepOld = oldSets) {
    if (keepOld) oldSets = keepOld;
    const body = JSON.stringify({ name: FILE, data: toBase64(JSON.stringify({ format: EXPLORE_FORMAT, version: 2, maps: store.maps, away: store.away, ...(oldSets ? { oldSets } : {}) })) });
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
