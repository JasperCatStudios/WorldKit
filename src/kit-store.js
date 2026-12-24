import { getRequestHeaders } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { DEFAULT_KIT_URL, kitFolderName, kitFileUrl, githubRepoOf, packsFromTree, flatName, packFileUrl, packOf, isPicture, trimSoundMap, runJobs } from './content-kit.js';
import { setFromPack } from './explore-core.js';
import { spriteFolderName } from './combat-map-core.js';
import { ART_FOLDER } from './combat-art-core.js';

/**
 * The parts of the Content Kit somebody chose, fetched one file at a time from GitHub and kept in this user's own folders:
 * pictures in user/images/worldkit-kit/, sounds in user/files/. Battle figures and maps go where the battle map looks.
 * What each part put there is written down beside it (an index file), so removing it takes exactly that.
 *
 * Nothing in WorldKit needs any of it. kitAssetUrl() answers with the chosen part when it is here, else with the place the
 * whole kit would be, and whoever asked already copes with a file that is not there.
 */
const FOLDER = 'worldkit-kit';
const TARGETS = { sprites: () => spriteFolderName(getSettings().combatSpriteFolder), maps: () => 'worldkit-battle-maps', 'combat-art': () => ART_FOLDER, backdrops: () => 'mission-walks' };

export const kitUrl = () => String(getSettings().contentKitUrl || '').trim() || DEFAULT_KIT_URL;

/** The parts that are here: { path: { sha, bytes, groups? } }. */
export function chosenPacks() {
    const s = getSettings();
    if (!s.kitPacks || typeof s.kitPacks !== 'object' || Array.isArray(s.kitPacks)) s.kitPacks = {};
    return s.kitPacks;
}

/** Where a file of the kit is read from. */
export function kitAssetUrl(rel) {
    return packOf(rel, Object.keys(chosenPacks())) ? packFileUrl(rel, FOLDER) : kitFileUrl(kitFolderName(kitUrl()), rel);
}

/* ---- GitHub ---------------------------------------------------------------------------- */

let branch = 'main';
const rawUrl = (rel) => {
    const repo = githubRepoOf(kitUrl());
    return `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${branch}/${rel.split('/').map(encodeURIComponent).join('/')}`;
};

/** Where GitHub has a file of the kit, for a picture on the screen. */
export const remoteUrl = (rel) => { try { return rawUrl(rel); } catch { return ''; } };

/** Reads one file of the kit straight from GitHub. */
export async function fetchRemote(rel) {
    const response = await fetch(rawUrl(rel), { cache: 'no-cache' });
    if (!response.ok) throw new Error(`GitHub did not send ${rel} (${response.status}).`);
    return response;
}

/** What GitHub has: the catalog as written and the packs. Throws when it cannot be reached. */
export async function readRemote() {
    const repo = githubRepoOf(kitUrl());
    if (!repo) throw new Error('Choosing parts works with an address on github.com. Any other address can be downloaded whole.');
    const api = `https://api.github.com/repos/${repo.owner}/${repo.repo}`;
    const info = await fetch(api);
    if (info.status === 403 || info.status === 429) throw new Error('GitHub is not answering this computer for a while (too many questions). Try again in an hour.');
    if (!info.ok) throw new Error(`GitHub has nothing at that address (${info.status}).`);
    branch = String((await info.json()).default_branch || 'main');
    const [tree, catalog] = await Promise.all([
        fetch(`${api}/git/trees/${encodeURIComponent(branch)}?recursive=1`).then(r => { if (!r.ok) throw new Error(`GitHub did not list the files (${r.status}).`); return r.json(); }),
        fetchRemote('catalog.json').then(r => r.json()),
    ]);
    return { catalog, packs: packsFromTree(tree.tree) };
}

/* ---- this computer --------------------------------------------------------------------- */

async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`SillyTavern did not take a file (${response.status}).`);
    return response;
}
const base64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});
const saveFile = async (name, blob) => (await (await post('/api/files/upload', { name, data: await base64(blob) })).json()).path;
async function savePicture(folder, name, blob) {
    const format = name.split('.').pop().toLowerCase();
    return (await (await post('/api/images/upload', { image: await base64(blob), ch_name: folder, filename: name, format })).json()).path;
}
/** Deletes what a pack put here. A file that is already gone is fine. */
async function drop(paths) {
    for (const path of paths) {
        const at = String(path).replace(/\\/g, '/').replace(/^\/?/, '/');
        const kind = at.startsWith('/user/images/') ? 'images' : 'files';
        try { await fetch(`/api/${kind}/delete`, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ path: at }) }); } catch { /* gone */ }
    }
}

const indexName = (path) => flatName(`index/${path}.json`);
async function readIndex(path) {
    try {
        const response = await fetch(`/user/files/${indexName(path)}`, { cache: 'no-store' });
        const list = response.ok ? await response.json() : [];
        return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
    } catch { return []; }
}

/**
 * Fetches a pack. For a sound library `groups` says which categories. Figures and maps of your own are never written over.
 * @returns {Promise<{ files: number, kept: number, bytes: number }>} kept: files of yours that were left alone
 */
export async function downloadPack(pack, { groups = null, onProgress = () => {} } = {}) {
    const before = await readIndex(pack.path);
    const own = TARGETS[pack.type]?.();
    const jobs = [];
    let kept = 0;
    if (pack.type === 'sounds') {
        const { map, files } = trimSoundMap(await (await fetchRemote(`${pack.path}/map.json`)).json(), pack.path, groups);
        const sizes = new Map(pack.files.map(f => [f.path, f.size]));
        for (const f of files) jobs.push({ rel: f, size: sizes.get(f) || 0, save: (blob) => saveFile(flatName(f), blob) });
        jobs.push({ rel: '', size: 0, save: () => saveFile(flatName(`${pack.path}/map.json`), new Blob([JSON.stringify(map)])) });
    } else {
        const there = own ? await listOwn(own) : new Set();
        const mine = new Set(before.map(p => p.split(/[\\/]/).pop().toLowerCase()));
        for (const f of pack.files) {
            const name = f.path.split('/').pop();
            if (!isPicture(name)) continue;
            if (own && there.has(name.toLowerCase()) && !mine.has(name.toLowerCase())) { kept++; continue; }
            jobs.push({ rel: f.path, size: f.size, save: (blob) => savePicture(own || FOLDER, own ? name : flatName(f.path), blob) });
        }
    }
    if (pack.type === 'explore') {
        // The places, with the pictures where they are kept here. A folder without an explore.json is a place for each picture.
        const response = await fetch(rawUrl(`${pack.path}/explore.json`), { cache: 'no-cache' });
        if (!response.ok && response.status !== 404) throw new Error(`GitHub did not send the places (${response.status}).`);
        const set = setFromPack(pack.path, pack.files.map(f => f.path.slice(pack.path.length + 1)), response.ok ? await response.json() : null, (rel) => packFileUrl(rel, FOLDER));
        jobs.push({ rel: '', size: 0, save: () => saveFile(flatName(`${pack.path}/explore.json`), new Blob([JSON.stringify(set)])) });
    }
    const saved = [];
    let done = 0;
    const failed = await runJobs(jobs, async (job) => {
        saved.push(await job.save(job.rel ? await (await fetchRemote(job.rel)).blob() : null));
        onProgress(++done, jobs.length);
    });
    if (failed) {
        await drop(saved.filter(p => !before.includes(p)));
        throw new Error(`The download stopped: ${failed.error?.message || failed.error} Nothing of it was kept.`);
    }
    await drop(before.filter(p => !saved.includes(p)));
    await saveFile(indexName(pack.path), new Blob([JSON.stringify(saved)]));
    if (pack.type === 'maps') {
        // Which tiles are woods, water or walls. Ground somebody painted themselves stays.
        const ground = await fetchRemote(`${pack.path}/ground.json`).then(r => r.json()).catch(() => null);
        const settings = getSettings();
        if (!settings.combatMaps || typeof settings.combatMaps !== 'object' || Array.isArray(settings.combatMaps)) settings.combatMaps = {};
        for (const [slug, rows] of Object.entries(ground && typeof ground === 'object' ? ground : {})) settings.combatMaps[`pic:${slug}`] ??= rows;
    }
    const bytes = jobs.reduce((n, j) => n + j.size, 0);
    chosenPacks()[pack.path] = { sha: pack.sha, bytes, ...(groups ? { groups } : {}) };
    saveSettings();
    return { files: jobs.filter(j => j.rel).length, kept, bytes };
}

async function listOwn(folder) {
    const response = await fetch('/api/images/list', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ folder, sortField: 'name', sortOrder: 'asc' }) });
    if (!response.ok) throw new Error('Your own pictures could not be listed, so nothing was written.');
    return new Set((await response.json()).map(n => String(n).toLowerCase()));
}

/** Takes a pack off this computer: exactly the files it brought. */
export async function removePack(path) {
    await drop([...await readIndex(path), `/user/files/${indexName(path)}`]);
    delete chosenPacks()[path];
    saveSettings();
}
