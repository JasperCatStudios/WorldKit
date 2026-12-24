import { getRequestHeaders } from '../../../../../script.js';
import { EXPLORE_FORMAT, normalizeSet, normalizeSets, setFromPack, withKit } from './explore-core.js';
import { chosenPacks, kitAssetUrl } from './kit-store.js';
import { readKitPacks } from './kit-packs.js';

/**
 * The Explore maps (fork) live in a file of their own, not in SillyTavern's settings: every device of this SillyTavern sees the
 * same maps, and a long list never slows the saving of anything else down. The pictures are ordinary SillyTavern pictures.
 */
const FILE = 'worldkit-explore.json';
export const EXPLORE_FOLDER = 'worldkit-explore';

const toBase64 = (s) => { let bin = ''; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };

/** What the Content Kit brought, as it brought it: { id: its JSON }. A set that is still like this is the kit's and is not saved. */
let fromKit = {};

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

/** Every set there is: yours, then the Content Kit's. */
export async function loadSets() {
    const [own, kit] = await Promise.all([ownSets(), kitSets()]);
    fromKit = Object.fromEntries(kit.map(s => [s.id, JSON.stringify(s)]));
    return withKit(own, kit);
}
/** Whether this set came with the Content Kit (changed or not). */
export const isKitSet = (set) => Object.hasOwn(fromKit, set.id);

/** The sets as saved. No file yet is no sets; a file that cannot be read is an error, so nothing is ever written over it. */
async function ownSets() {
    const response = await fetch(`/user/files/${FILE}`, { cache: 'no-store' });
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`The Explore maps could not be read (HTTP ${response.status}).`);
    let raw = null;
    try { raw = JSON.parse(await response.text()); } catch { throw new Error(`The Explore maps could not be read: ${FILE} is damaged.`); }
    return normalizeSets(raw);
}

let last = Promise.resolve();
/** Saves are written one after another, so an older one never lands on top of a newer one. */
export function saveSets(sets) {
    const body = JSON.stringify({ name: FILE, data: toBase64(JSON.stringify({ format: EXPLORE_FORMAT, version: 1, sets: sets.filter(s => fromKit[s.id] !== JSON.stringify(s)) })) });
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
