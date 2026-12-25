/**
 * The Content Kit's rules: the saved address, what the catalog file may hold, and how regex scripts are merged.
 *
 * Pure, so it is tested in node. The Content Kit is the Worldkit-Content repository (worlds, character packs,
 * lorebooks, regex scripts, workflows). It is fetched with git the same way SillyTavern installs an extension, and
 * read through the catalog.json file the repository carries, so the extension never has to guess what is in it.
 */

export const DEFAULT_KIT_URL = 'https://github.com/JasperCatStudios/Worldkit-Content.git';

/**
 * What a catalog entry may be, and what the screen calls it. Each kind is a card of its own on the Content Kit page.
 * `art` is listed for information; it is read straight from the download, not imported.
 */
export const KIT_TYPES = Object.freeze({
    system: 'Worlds',
    characters: 'Character packs',
    families: 'Family trees and circles',
    lorebook: 'Lorebooks',
    items: 'Item databases',
    scenes: 'Scene maps',
    world: 'Combat rules',
    explore: 'Explore maps',
    maps: 'Battle maps',
    sprites: 'Battle figures and effects',
    'combat-art': 'Combat art',
    art: 'Artwork',
    backdrops: 'Painted backdrops',
    sounds: 'Sound packs',
    regex: 'Regex scripts',
    preset: 'Chat Completion presets',
    workflow: 'Phone picture workflows',
    lora: 'LoRAs',
    animation: 'Animation data',
    tool: 'Tools',
});

/** What a kind is, in the one line under its name: readable while the card is closed. */
export const KIT_LINES = Object.freeze({
    system: 'A new world with its people and rules together.',
    characters: 'People with combat sheets, for the world you have open.',
    families: 'Who is related, and who belongs together. For characters you already have.',
    lorebook: 'World Info books for SillyTavern.',
    items: 'Items and presets for the Inventory.',
    scenes: 'Places with their other names and backgrounds.',
    world: 'Stats, types and rules to fight by, without people.',
    explore: 'World maps, and places to walk around in.',
    maps: 'Ground to fight on.',
    sprites: 'Pictures for the battle map.',
    'combat-art': 'Pictures that show during a fight.',
    art: 'Pictures for games, activities and factions.',
    backdrops: 'Backgrounds for missions and games.',
    sounds: 'Sounds for replies, fights and activities.',
    regex: 'How the trackers look in the chat.',
    preset: 'Prompt presets for SillyTavern.',
    workflow: 'ComfyUI workflows for pictures on the Phone.',
    lora: 'Picture styles for your own image generator.',
    animation: 'Movement for your own animations.',
    tool: 'Programs you run on your own computer, outside SillyTavern.',
});

/** How the screen arranges them: a heading, and under it a card for each kind, in this order. */
export const KIT_AREAS = Object.freeze([
    { id: 'worlds', label: 'Worlds and characters', icon: 'fa-earth-europe', types: ['system', 'characters', 'families', 'lorebook', 'items', 'scenes', 'world'] },
    { id: 'pictures', label: 'Maps and pictures', icon: 'fa-map', types: ['explore', 'maps', 'sprites', 'combat-art', 'art', 'backdrops'] },
    { id: 'looks', label: 'Sounds and looks', icon: 'fa-palette', types: ['sounds', 'regex', 'preset'] },
    { id: 'making', label: 'Workflows and tools', icon: 'fa-screwdriver-wrench', types: ['workflow', 'lora', 'animation', 'tool'] },
]);

/** Kinds that are used straight from the files: there is nothing to import, only to download. */
export const KIT_FILES = Object.freeze(['explore', 'maps', 'sprites', 'combat-art', 'art', 'backdrops']);

/**
 * How many things a card holds and how many you have. The scripts of one look belong together, so a look counts as one thing,
 * and you have it when all of it is in.
 * @param {{ groups: { name: string, items: object[] }[] }} section
 * @param {(item: object) => boolean} has
 * @returns {{ all: number, have: number }}
 */
export function countSection(section, has) {
    let all = 0; let have = 0;
    for (const group of section.groups) {
        if (section.type === 'regex' && group.name) { all++; if (group.items.every(has)) have++; continue; }
        all += group.items.length;
        have += group.items.filter(has).length;
    }
    return { all, have };
}

/** The words at the end of a card's header: "10", "3 · 25 MB", "2 of 10 added" or "1 of 3 downloaded". */
export function countWords({ all, have }, { done = 'added', bytes = 0 } = {}) {
    if (have) return `${have} of ${all} ${done}`;
    const size = formatBytes(bytes);
    return `${all}${size ? ` · ${size}` : ''}`;
}

/* ---- packs: the parts of the kit that are many files ------------------------------------- */

const PACK_TYPES = { art: 'art', sounds: 'sounds', sprites: 'sprites', maps: 'maps', 'combat-art': 'combat-art', backdrops: 'backdrops', explore: 'explore' };
export const isPicture = (name) => /\.(png|webp|jpe?g|gif|avif|bmp)$/i.test(String(name));
const words = (s) => s.replace(/[-_.]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();

/**
 * The packs in a repository, from GitHub's list of its files. A pack is a folder under art/, sounds/, sprites/, maps/, combat-art/, explore/ or backdrops/; an
 * art folder that holds nothing but folders is one pack for each of those (banners, crests...), so they can be chosen apart.
 * @param {{ path: string, type: string, size?: number, sha: string }[]} tree
 */
export function packsFromTree(tree) {
    const all = (Array.isArray(tree) ? tree : []).filter(e => safePath(e?.path));
    const files = all.filter(e => e.type === 'blob');
    const folders = all.filter(e => e.type === 'tree');
    const packs = [];
    const add = (folder, type, name) => {
        const list = files.filter(f => f.path.startsWith(`${folder.path}/`));
        const used = type === 'sounds' ? list.filter(f => /\.(mp3|ogg|wav|m4a|flac|webm)$/i.test(f.path)) : list.filter(f => isPicture(f.path));
        if (!used.length || (type === 'sounds' && !list.some(f => f.path === `${folder.path}/map.json`))) return;
        packs.push({ type, path: folder.path, name, sha: String(folder.sha || ''), size: used.reduce((n, f) => n + (Number(f.size) || 0), 0), files: used.map(f => ({ path: f.path, size: Number(f.size) || 0 })) });
    };
    for (const folder of folders) {
        const [top, name, more] = folder.path.split('/');
        const type = Object.hasOwn(PACK_TYPES, top) ? PACK_TYPES[top] : '';
        if (!type || !name || more) continue;
        const loose = files.some(f => f.path.startsWith(`${folder.path}/`) && f.path.split('/').length === 3);
        if (type !== 'art' || loose) { add(folder, type, words(name)); continue; }
        for (const sub of folders) if (sub.path.startsWith(`${folder.path}/`) && sub.path.split('/').length === 3) add(sub, type, `${words(name)}: ${words(sub.path.split('/')[2]).toLowerCase()}`);
    }
    return packs;
}

/**
 * The lists of a downloaded kit made one, the first given before the next: { sprites, maps, 'combat-art': [{ path, files, ground? }],
 * sounds: [path], names: { 'my spell': 'whose picture it uses' } }. Anything that is not a plain path inside the kit is left out.
 */
export function mergeKitPacks(...lists) {
    const out = { sprites: [], maps: [], 'combat-art': [], backdrops: [], explore: [], sounds: [], names: {} };
    for (const list of lists) {
        for (const [name, uses] of Object.entries(list?.names && typeof list.names === 'object' && !Array.isArray(list.names) ? list.names : {})) if (typeof uses === 'string' && !Object.hasOwn(out.names, name)) out.names[name] = uses;
        for (const kind of ['sprites', 'maps', 'combat-art', 'backdrops', 'explore']) {
            for (const p of Array.isArray(list?.[kind]) ? list[kind] : []) {
                if (!safePath(p?.path) || !Array.isArray(p.files)) continue;
                const files = p.files.filter(f => typeof f === 'string' && safePath(f) && isPicture(f));
                if (files.length) out[kind].push({ path: p.path, files, ...(p.ground && typeof p.ground === 'object' ? { ground: p.ground } : {}), ...(p.set && typeof p.set === 'object' ? { set: p.set } : {}) });
            }
        }
        for (const p of Array.isArray(list?.sounds) ? list.sounds : []) if (safePath(p) && !out.sounds.includes(p)) out.sounds.push(p);
    }
    return out;
}

/** The pack a file belongs to, of the ones that are here, or ''. */
export const packOf = (rel, paths) => paths.find(p => String(rel).startsWith(`${p}/`)) || '';
/** A path as one plain file name: SillyTavern keeps uploads in a single folder. */
export const flatName = (rel) => `wkkit--${String(rel).replace(/\//g, '--').replace(/[^A-Za-z0-9_.-]/g, '_')}`;
export const packFileUrl = (rel, folder) => (isPicture(rel) ? `/user/images/${folder}/${flatName(rel)}` : `/user/files/${flatName(rel)}`);

/** A sound map with only the chosen categories (all for null), its files renamed as they are kept here, and those files' paths. */
export function trimSoundMap(raw, path, groups = null) {
    const files = new Set();
    const sounds = {};
    for (const [name, s] of Object.entries(raw?.sounds && typeof raw.sounds === 'object' ? raw.sounds : {})) {
        if (groups && !groups.includes(s?.group)) continue;
        const list = (Array.isArray(s?.files) ? s.files : [s?.file]).filter(f => typeof f === 'string' && safePath(f)).map(f => `${path}/${f}`);
        if (!list.length) continue;
        for (const f of list) files.add(f);
        const { file: _, ...rest } = s;
        sounds[name] = { ...rest, files: list.map(flatName) };
    }
    return { map: { ...raw, sounds }, files: [...files] };
}

/** Whether the text is an http(s) address SillyTavern's installer would accept. */
export function isKitUrl(text) {
    try {
        const url = new URL(String(text ?? '').trim());
        return (url.protocol === 'https:' || url.protocol === 'http:') && url.pathname.length > 1;
    } catch {
        return false;
    }
}

/**
 * The folder SillyTavern clones into: the last part of the address without `.git`, the same name its installer
 * works out. Returns '' for an address that has none.
 */
export function kitFolderName(address) {
    try {
        const parts = new URL(String(address).trim()).pathname.split('/').filter(Boolean);
        const last = parts[parts.length - 1] || '';
        return last.replace(/\.git$/i, '').replace(/[^A-Za-z0-9._-]/g, '');
    } catch {
        return '';
    }
}

/**
 * Where SillyTavern has the kit, from its /api/extensions/discover answer: 'local' (this user's data/<user>/extensions),
 * 'global' (public/scripts/extensions/third-party, one copy every user shares) or '' (not installed). The same web path
 * serves either one, this user's copy first, so reading the kit never needs to know; updating and deleting do.
 * @param {{ type?: string, name?: string }[]} discovered
 * @param {string} folder the kit's folder name (kitFolderName)
 * @returns {'local'|'global'|''}
 */
export function kitPlace(discovered, folder) {
    const want = `third-party/${String(folder || '')}`.toLowerCase();
    if (!folder || !Array.isArray(discovered)) return '';
    const hit = discovered.find(e => String(e?.name || '').toLowerCase() === want && (e.type === 'local' || e.type === 'global'));
    return hit ? hit.type : '';
}

/** Where a file of the installed kit is served from. */
export function kitFileUrl(folder, file) {
    return `/scripts/extensions/third-party/${encodeURIComponent(folder)}/${String(file).split('/').map(encodeURIComponent).join('/')}`;
}

/** A path inside the kit: relative, forward slashes, no way out of the folder. */
function safePath(file) {
    const f = String(file ?? '');
    if (!f || f.startsWith('/') || f.includes('\\') || f.includes(':')) return false;
    return !f.split('/').some(part => part === '..' || part === '' || part === '.');
}

/**
 * Reads the catalog file and keeps only entries that are usable: a known type, a name, a safe path.
 * @returns {{ version: number, items: { type: string, name: string, file: string, description: string, group: string }[] }}
 */
export function normalizeCatalog(raw) {
    const items = [];
    for (const it of Array.isArray(raw?.items) ? raw.items : []) {
        if (!it || typeof it !== 'object') continue;
        const type = Object.prototype.hasOwnProperty.call(KIT_TYPES, it.type) ? it.type : '';
        const name = String(it.name ?? '').trim().slice(0, 120);
        if (!type || !name || !safePath(it.file)) continue;
        items.push({
            type,
            name,
            file: String(it.file),
            description: String(it.description ?? '').trim().slice(0, 300),
            group: String(it.group ?? '').trim().slice(0, 80),
            ...(/^https:\/\//.test(String(it.link ?? '')) ? { link: String(it.link) } : {}),
            ...(safePath(it.guide) ? { guide: String(it.guide) } : {}),
            size: Number.isFinite(Number(it.size)) && Number(it.size) >= 0 ? Math.round(Number(it.size)) : 0,
        });
    }
    return { version: Number(raw?.version) || 1, items };
}

/** What a families file's row says about its people: how many have a card in the open world. */
export function fitWords({ people, here }) {
    if (!people) return 'It names nobody.';
    if (!here) return 'None of its characters are in this world yet. Import them first: the trees find them by name.';
    if (here >= people) return `${people === 1 ? 'Its one character is' : `All ${people} of its characters are`} in this world.`;
    return `${here} of its ${people} characters ${here === 1 ? 'is' : 'are'} in this world. The others show by name only.`;
}

/** The catalog arranged for the screen: one section per type in KIT_TYPES order, with sub-groups (regex looks). */
export function groupCatalog(catalog) {
    const sections = [];
    for (const type of Object.keys(KIT_TYPES)) {
        const items = catalog.items.filter(i => i.type === type);
        if (!items.length) continue;
        const groups = new Map();
        for (const item of items) {
            if (!groups.has(item.group)) groups.set(item.group, []);
            groups.get(item.group).push(item);
        }
        const made = [...groups.entries()].map(([name, list]) => ({ name, items: list, bytes: list.reduce((n, i) => n + (i.size || 0), 0) }));
        sections.push({ type, label: KIT_TYPES[type], groups: made, bytes: made.reduce((n, g) => n + g.bytes, 0) });
    }
    return sections;
}

const SERIES = { fe: 'Fire Emblem', bleach: 'Bleach', bc: 'Black Clover', aot: 'Attack on Titan' };
/**
 * The Explore maps arranged by series: its world maps, and its sets of room maps with the places in their areas.
 * @param {object[]} items the catalog's explore entries
 * @param {object|null} worldMaps world-maps.json, or null when it could not be read
 * @param {Record<string, object>} sets explore.json by the folder it is in; a set that is missing is listed without its places
 * @returns {{ type: string, label: string, worlds: object[], rooms: { item: object, areas: { name: string, places: { name: string, picture: string }[] }[] }[] }[]}
 */
export function exploreBySeries(items, worldMaps, sets = {}) {
    const all = new Map();
    const of = (type, label) => {
        const key = type || label;
        if (!all.has(key)) all.set(key, { type, label: SERIES[type] || label, worlds: [], rooms: [] });
        return all.get(key);
    };
    const word = (v) => String(v ?? '').trim().slice(0, 80);
    for (const item of items) {
        const path = item.pack?.path || String(item.file).replace(/\/[^/]*\.json$/, '');
        const set = sets[path]; const areas = new Map();
        for (const p of Array.isArray(set?.places) ? set.places : []) {
            const name = word(p?.name); if (!name) continue;
            const area = word(p.area);
            if (!areas.has(area)) areas.set(area, []);
            areas.get(area).push({ name, picture: isPicture(p.picture) && safePath(p.picture) ? `${path}/${p.picture}` : '' });
        }
        of(word(set?.type), item.name).rooms.push({ item, areas: [...areas].map(([name, places]) => ({ name, places })) });
    }
    for (const m of Array.isArray(worldMaps?.maps) ? worldMaps.maps : []) {
        const name = word(m?.name); if (!name || !isPicture(m.picture) || !safePath(m.picture)) continue;
        of(word(m.type), name).worlds.push(m);
    }
    const order = Object.keys(SERIES); const rank = (s) => (order.includes(s.type) ? order.indexOf(s.type) : order.length);
    return [...all.values()].sort((a, b) => rank(a) - rank(b));
}

/** A size in bytes as people read it: 0 or unknown is empty text, then B, KB, MB or GB with one decimal where it helps. */
export function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n < 1024) return `${Math.round(n)} B`;
    const units = ['KB', 'MB', 'GB'];
    let v = n / 1024;
    let u = 0;
    while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
    return `${v >= 100 ? Math.round(v) : Math.round(v * 10) / 10} ${units[u]}`;
}

/** The owner and repository of a github.com address, or null for any other host. */
export function githubRepoOf(address) {
    try {
        const url = new URL(String(address ?? '').trim());
        if (url.hostname.toLowerCase() !== 'github.com') return null;
        const [owner, repo] = url.pathname.split('/').filter(Boolean);
        if (!owner || !repo) return null;
        return { owner, repo: repo.replace(/\.git$/i, '') };
    } catch {
        return null;
    }
}

/** The page on github.com that shows a file of the kit, or '' when the kit is kept somewhere else. */
export function kitPageUrl(address, file) {
    const repo = githubRepoOf(address);
    return repo && safePath(file) ? `https://github.com/${repo.owner}/${repo.repo}/blob/HEAD/${String(file).split('/').map(encodeURIComponent).join('/')}` : '';
}

/** A regex file may hold one script or a list of them. */
export function scriptsFromFile(data) {
    const list = Array.isArray(data) ? data : [data];
    return list.filter(s => s && typeof s === 'object' && typeof s.scriptName === 'string' && typeof s.findRegex === 'string');
}

/**
 * Adds regex scripts to SillyTavern's list. A script that is already there (same id, or same name) is replaced in place so its
 * position and the order it runs in stay as they were; a new one goes on the end. Nothing is ever removed.
 *
 * @returns {{ merged: object[], added: number, replaced: number }}
 */
export function mergeRegexScripts(existing, incoming) {
    const merged = Array.isArray(existing) ? existing.slice() : [];
    let added = 0;
    let replaced = 0;
    const nameOf = (s) => String(s?.scriptName ?? '').trim().toLowerCase();
    for (const script of incoming) {
        // Same id, or the same name: SillyTavern gives a script a new id when it is imported through its own Regex menu, so
        // the name is what says it is already there. It keeps the id it has, so nothing that points at it breaks.
        let at = script.id ? merged.findIndex(s => s?.id === script.id) : -1;
        if (at < 0 && nameOf(script)) at = merged.findIndex(s => nameOf(s) === nameOf(script));
        if (at >= 0) { merged[at] = { ...script, id: merged[at].id ?? script.id }; replaced++; } else { merged.push(script); added++; }
    }
    return { merged, added, replaced };
}

/**
 * Does the jobs a few at a time. The first one that fails stops the rest: what is under way ends, nothing new begins.
 * @returns {Promise<{ error: any }|null>} null when all went well
 */
export async function runJobs(jobs, run, lanes = 6) {
    const queue = [...jobs];
    let failed = null;
    await Promise.all(Array.from({ length: lanes }, async () => {
        while (queue.length && !failed) {
            try { await run(queue.shift()); } catch (error) { failed ??= { error }; }
        }
    }));
    return failed;
}
