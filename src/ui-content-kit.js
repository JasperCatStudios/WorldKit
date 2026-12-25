import { finder } from './who.js';
import { getRequestHeaders, saveSettingsDebounced } from '../../../../../script.js';
import { extension_settings } from '../../../../extensions.js';
import { importWorldInfo, deleteWorldInfo, world_names } from '../../../../world-info.js';
import { Popup } from '../../../../popup.js';
import { isAdmin } from '../../../../user.js';
import { listWorkflowFiles, readWorkflowFile, saveWorkflowFile, deleteWorkflowFile, WORKFLOWS_CHANGED } from './comfy-workflow-files.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { getSettings, saveSettings } from './settings.js';
import { LOG_PREFIX, PRODUCT_NAME } from './constants.js';
import { parseTransferFile, importCharacters } from './character-transfer.js';
import { deleteCharacter } from './characters.js';
import { mergeItemFile, normalizeItemDatabase } from './item-database.js';
import { parseLocationFile, mergeLocations, removeLocation } from './scene-locations.js';
import { sceneSettings, saveSceneSettings, notifyLocationsChanged } from './scene-state.js';
import { saveItemDatabase } from './inventory.js';
import { parseSoundMap, soundCategories } from './sound-core.js';
import { chooseSoundCategories } from './ui-sound-library.js';
import { soundSettings, saveSoundSettings, loadSoundMap, forgetSoundMap, effectiveMapUrl } from './sound-runtime.js';
import {
    DEFAULT_KIT_URL, KIT_AREAS, isKitUrl, kitFolderName, kitFileUrl, normalizeCatalog, groupCatalog, scriptsFromFile, mergeRegexScripts,
    formatBytes, fitWords, kitPlace, kitPageUrl, packFileUrl,
} from './content-kit.js';
import { chosenPacks, readRemote, fetchRemote, remoteUrl, downloadPack, removePack } from './kit-store.js';
import { exploreRows } from './ui-kit-explore.js';

/** The kit's activity sound map (sounds/activities/map.json) is set for activities, not as the story's main map. */
const isActivitySoundMap = (item) => /(^|\/)sounds\/activities\/map\.json$/i.test(String(item?.file || ''));
/** The activities' saved settings box (read and repaired by the Activities module itself). */
function activitiesBox() {
    const root = getSettings();
    if (!root.activities || typeof root.activities !== 'object' || Array.isArray(root.activities)) root.activities = {};
    return root.activities;
}

/**
 * The Content Kit screen. It lists what the Worldkit-Content repository has, read from GitHub, and fetches only what is
 * chosen: a small file goes straight into Worldkit, and a pack of pictures or sounds is kept on this computer (kit-store.js).
 * The whole repository can still be had at once, fetched with git the way SillyTavern installs an extension. The address
 * is saved in the settings and starts as the official repository. WorldKit needs none of it.
 *
 * Installing needs the repository to carry a manifest.json, as any SillyTavern extension does; the kit has one that
 * loads nothing, so it shows in SillyTavern's extension list but does nothing there.
 *
 * The kit can be downloaded for this user only (data/<user>/extensions/) or, by an admin, once for every user
 * (public/scripts/extensions/third-party/). SillyTavern serves both at the same address, this user's copy first, so
 * every user reads a shared copy with nothing more to do, and Download is only offered when neither copy is there.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** 'unknown' until checked, then 'missing' (not installed), 'ready' (catalog read) or 'broken' (installed, no catalog). */
const state = { status: 'unknown', place: '', sharedToo: false, forAll: null, catalog: null, busy: '', message: '', open: new Set(['worlds']), remote: null, progress: '', found: new Map(), foundIn: '', scanned: false, scanning: false };

/** Asks GitHub what there is. Only the list is read; nothing is downloaded. */
async function loadRemote() {
    const url = savedUrl();
    if (state.remote && state.remote.url === url && state.remote.status !== 'failed') return;
    const mine = { url, status: 'loading', listing: null, bytes: 0, problem: '' };
    state.remote = mine;
    try {
        const { catalog, packs } = await readRemote();
        const { items } = normalizeCatalog(catalog);
        const loose = items.filter(i => !['art', 'sounds', 'sprites', 'maps', 'combat-art', 'backdrops', 'explore'].includes(i.type));
        const packed = packs.map((pack) => {
            const said = items.find(i => i.type === pack.type && i.file.startsWith(`${pack.path}/`) && i.type !== 'art');
            const what = pack.type === 'sounds' ? 'sound file' : 'picture';
            return {
                type: pack.type, name: said?.name || pack.name, group: '', size: pack.size, pack,
                file: pack.type === 'sounds' ? `${pack.path}/map.json` : pack.path,
                description: said?.description || `${pack.files.length} ${what}${pack.files.length === 1 ? '' : 's'}.`,
            };
        });
        mine.listing = { version: 1, items: [...loose, ...packed] };
        mine.bytes = mine.listing.items.reduce((n, i) => n + (i.size || 0), 0);
        mine.status = 'ready';
    } catch (err) {
        console.warn(LOG_PREFIX, 'Content Kit: GitHub could not be read', err);
        mine.status = 'failed';
        mine.problem = err instanceof TypeError ? 'GitHub could not be reached.' : String(err.message || err);
    }
}

/** What the screen lists: the whole download when it is here, else what GitHub has. */
const listing = () => (state.status === 'ready' ? state.catalog : state.remote?.listing);
/** What goes into Worldkit's own lists, and so can be found there and taken out again. */
const IMPORTS = new Set(['system', 'world', 'characters', 'families', 'lorebook', 'items', 'scenes', 'regex', 'sounds', 'workflow']);

/** Of those, what belongs to one world. */
const WORLD_OWN = new Set(['characters', 'families', 'items', 'scenes']);

const savedUrl = () => {
    const url = String(getSettings().contentKitUrl || '').trim();
    return url || DEFAULT_KIT_URL;
};
const folder = () => kitFolderName(savedUrl());

async function fetchKitText(file) {
    if (state.status !== 'ready') return (await fetchRemote(file)).text();   // nothing downloaded whole: this one file
    const response = await fetch(kitFileUrl(folder(), file), { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not read ${file} from the Content Kit (${response.status}).`);
    return response.text();
}

/** Whether the current account may install, update or delete for every user (SillyTavern's own rule). */
const admin = () => { try { return Boolean(isAdmin()); } catch { return false; } };

/**
 * Where the kit is: this user's copy or the shared one (see kitPlace), and, when this user has their own, whether a
 * shared copy sits behind it too (SillyTavern's list leaves a shared copy out when the user has one of the same name).
 */
async function findPlace() {
    state.place = '';
    state.sharedToo = false;
    try {
        const response = await fetch('/api/extensions/discover', { headers: getRequestHeaders() });
        if (response.ok) state.place = kitPlace(await response.json(), folder());
    } catch (err) {
        console.warn(LOG_PREFIX, 'Content Kit: could not ask where extensions are', err);
    }
    if (state.place !== 'local') return;
    try {
        // Answers 404 when there is no shared copy. (It also asks GitHub whether one is current, which takes a moment.)
        const response = await fetch('/api/extensions/version', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ extensionName: folder(), global: true }) });
        state.sharedToo = response.ok;
    } catch { /* unknown: treated as no shared copy */ }
}

/** The global flag SillyTavern's update and delete need for the copy this user is reading. */
const isShared = () => state.place === 'global';

/** Looks for the installed kit's catalog and records what it found. */
async function check() {
    state.status = 'unknown';
    state.catalog = null;
    await findPlace();
    try {
        const response = await fetch(kitFileUrl(folder(), 'catalog.json'), { cache: 'no-store' });
        if (response.status === 404) {
            // Not there, or installed without a catalog: the manifest tells which.
            const manifest = await fetch(kitFileUrl(folder(), 'manifest.json'), { cache: 'no-store' });
            state.status = manifest.ok ? 'broken' : 'missing';
            return;
        }
        if (!response.ok) { state.status = 'missing'; return; }
        state.catalog = normalizeCatalog(await response.json());
        state.status = 'ready';
    } catch (err) {
        console.warn(LOG_PREFIX, 'Content Kit check failed', err);
        state.status = 'missing';
    }
}

async function post(path, body) {
    const response = await fetch(path, { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(body) });
    const text = await response.text();
    return { ok: response.ok, status: response.status, text };
}

async function install() {
    const url = savedUrl();
    if (!isKitUrl(url)) throw new Error('That is not a web address SillyTavern can clone. It looks like https://github.com/owner/repository.git');
    const forAll = Boolean(state.forAll ?? admin()) && admin();
    const result = await post('/api/extensions/install', { url, global: forAll });
    if (result.status === 409) return 'It is already installed. Press Update to get the newest version.';
    if (result.status === 403) throw new Error('Only an admin account can download for all users. Untick "For all users" to download it for this user only.');
    if (!result.ok) throw new Error(`The download failed (${result.status}). ${result.text || 'Check the SillyTavern console for the reason.'}`);
    state.scanned = false;
    return forAll ? 'Downloaded for all users.' : 'Downloaded.';
}

/** Turns this user's copy into the one every user shares (SillyTavern's own move; admins only). */
async function share() {
    const ok = await Popup.show.confirm('Share the Content Kit with all users?',
        'This user\'s download moves to SillyTavern\'s shared extensions folder, so every user reads the same copy and nobody downloads it again. '
        + 'Other users who downloaded their own copy keep it until they press "Use the shared copy". Your imports stay as they are.');
    if (!ok) return '';
    const result = await post('/api/extensions/move', { extensionName: folder(), source: 'local', destination: 'global' });
    if (result.status === 409) throw new Error('A shared copy is already there. Press "Use the shared copy" to drop this user\'s own one instead.');
    if (!result.ok) throw new Error(`The move failed (${result.status}). ${result.text || 'Check the SillyTavern console for the reason.'}`);
    dropStExtensionRow();
    return 'Shared with all users.';
}

/** Deletes this user's own copy when a shared one is there, so the shared one is read instead. */
async function useShared() {
    const ok = await Popup.show.confirm('Use the shared Content Kit?',
        'This user\'s own download is deleted from this computer, and the copy every user shares is read in its place. Your imports stay as they are.');
    if (!ok) return '';
    const result = await post('/api/extensions/delete', { extensionName: folder(), global: false });
    if (!result.ok) throw new Error(`The delete failed (${result.status}). ${result.text || 'Check the SillyTavern console for the reason.'}`);
    dropStExtensionRow();
    state.scanned = false;
    return 'Now using the shared copy.';
}

async function update() {
    const result = await post('/api/extensions/update', { extensionName: folder(), global: isShared() });
    if (!result.ok) throw new Error(`The update failed (${result.status}). ${result.text || 'Check the SillyTavern console for the reason.'}`);
    let upToDate = false;
    try { upToDate = Boolean(JSON.parse(result.text).isUpToDate); } catch { /* not JSON */ }
    // The pull is done, so SillyTavern's own list must stop saying there is something to pull.
    clearStUpdateBadge();
    state.scanned = false;
    return upToDate ? 'Already up to date.' : 'Updated.';
}

/* ---- importing one thing ------------------------------------------------------------- */

const baseName = (file) => file.split('/').pop();

async function importRegex(item) {
    const scripts = scriptsFromFile(JSON.parse(await fetchKitText(item.file)));
    if (!scripts.length) throw new Error(`${item.name} holds no regex scripts.`);
    const { merged, added, replaced } = mergeRegexScripts(extension_settings.regex, scripts);
    extension_settings.regex = merged;
    saveSettingsDebounced();
    return { added, replaced };
}

/** True when a regex catalog entry's script (matched by name, as the merge does) is already in SillyTavern's list. */
function isRegexInstalled(item) {
    if (item.type !== 'regex') return false;
    const name = String(item.name || '').trim().toLowerCase();
    const list = Array.isArray(extension_settings.regex) ? extension_settings.regex : [];
    return !!name && list.some(s => String(s?.scriptName ?? '').trim().toLowerCase() === name);
}

/** Saves a workflow into this profile's own workflow folder, asking before it goes over a file that differs. */
async function importWorkflow(item, text) {
    JSON.parse(text);   // a page or an error instead of the file must never be saved as a workflow
    const file = baseName(item.file);
    if ((await listWorkflowFiles()).includes(file)) {
        if (await readWorkflowFile(file) === text) return `${file} is already in your workflows, and up to date.`;
        if (!await Popup.show.confirm(`Replace ${file}?`, 'A workflow with this name is in your workflows folder and is not the same as this one. If you changed it yourself, your changes are lost.')) return null;
    }
    await saveWorkflowFile(file, text);
    window.dispatchEvent(new CustomEvent(WORKFLOWS_CHANGED));
    return `Saved in your workflows folder as ${file}. Pick it in the Phone's ComfyUI settings.`;
}

/** Imports one catalog entry. Returns a short sentence for the toast. */
async function importItem(item) {
    const text = item.type === 'regex' ? '' : await fetchKitText(item.file);
    switch (item.type) {
        case 'world': {
            const { importTypeText } = await import('../modules/combat/type-editor.js');
            await importTypeText(text);
            return '';   // it says what it did itself
        }
        case 'system': {
            const { importSystemPreset } = await import('./status-logic.js');
            const have = Object.entries(getSettings().statusTracker?.presets || {}).find(([, p]) => p?.metadata?.kit === item.file);
            if (have) return `You already have it, as "${have[0]}". To start it afresh, press Remove first.`;
            const { metadata, world } = importSystemPreset(text, { kit: item.file });
            const n = world?.characters?.length || 0;
            return `Added the world "${metadata.name}"${n ? ` with ${n} characters` : ''}. Open it in World Management. The world you are in is not changed.`;
        }
        case 'characters': {
            const result = await importCharacters(parseTransferFile(text), { onCollision: async () => 'rename' });
            return `Added ${result.added.length} character${result.added.length === 1 ? '' : 's'}${result.skipped.length ? `, skipped ${result.skipped.length}` : ''}.`;
        }
        case 'families': {
            const kin = await import('./cognition-kin.js');
            const data = JSON.parse(text);
            const fit = kin.familiesFit(data);
            if (!fit) throw new Error(`${item.name} is not a WorldKit families file.`);
            const { cognitionSettings } = await import('./cognition.js');
            const on = kin.kinOn();
            const off = !cognitionSettings().enabled ? 'Cognition is off.' : !on.family && !on.circles ? 'Family trees and circles are off.' : !on.family ? 'Family trees are off.' : !on.circles ? 'Circles are off.' : '';
            if (!fit.here && !await Popup.show.confirm(`Add ${item.name}?`, 'Nobody in it has a character in the world you have open. This may be the wrong world, or its characters are not imported yet.')) return null;
            const { links, circles } = kin.addKitFamilies(item.file, data);
            if (!links && !circles) return 'Everything in it was already there.';
            return `Added ${links} family link${links === 1 ? '' : 's'} and ${circles} circle${circles === 1 ? '' : 's'}. See them on the Cognition screen.${off ? ` ${off} Turn it on in the Cognition settings to use them.` : ''}`;
        }
        case 'lorebook':
            await importWorldInfo(new File([text], baseName(item.file), { type: 'application/json' }));
            return '';   // World Info reports its own result
        case 'items': {
            // Items and presets go into your own part of the Item Database; importing again replaces them in place.
            const { database, added, replaced } = mergeItemFile(getSettings().itemDatabase, JSON.parse(text));
            getSettings().itemDatabase = database;
            saveItemDatabase();                       // saves and tells the Inventory screens to redraw
            return `${added} added, ${replaced} updated. Find them in the Inventory tab, under Item Database.`;
        }
        case 'scenes': {
            // Places go into the one global map; a place already there is kept, so importing twice never makes a copy.
            const places = parseLocationFile(text);
            if (!places) throw new Error(`${item.name} is not a Worldkit location map.`);
            const s = sceneSettings();
            const { added, skipped } = mergeLocations(s.locations, places);
            saveSceneSettings();
            notifyLocationsChanged();
            return `${added} added, ${skipped} already in the map. Find them on the Modules tab, under Scene.`;
        }
        case 'sounds': {
            // The audio stays in the downloaded kit and is played from there; this points the Sound Effects setting at its map.
            const parsed = parseSoundMap(text);
            if (!parsed) throw new Error(`${item.name} is not a Worldkit sound map.`);
            const pack = item.pack || null;
            const url = pack ? packFileUrl(item.file, '') : kitFileUrl(folder(), item.file);
            const fetchPack = async (groups) => {
                await downloadPack(pack, { groups, onProgress: item.onProgress });
                forgetSoundMap(url);
            };
            if (parsed.selectable) {
                const others = soundSettings().packs.filter(p => p.url !== url);
                const had = soundSettings().packs.find(p => p.url === url);
                const categories = soundCategories(parsed);
                const groups = await chooseSoundCategories(item.name, categories, had?.groups || (pack && chosenPacks()[pack.path]?.groups));
                if (!groups) return '';   // cancelled
                if (!groups.length) return 'No category was ticked, so nothing changed.';
                if (pack) await fetchPack(groups);
                Object.assign(soundSettings(), { enabled: true, packs: [...others, { url, groups }] });
                saveSoundSettings();
                await loadSoundMap(true);
                const count = categories.filter(c => groups.includes(c.name)).reduce((n, c) => n + c.count, 0);
                return `${count} sounds added from ${groups.length} of ${categories.length} categories. Sound Effects is switched on (Writing Rules, Sound Effects).`;
            }
            if (pack) await fetchPack(null);
            // The activities' own map is the activities' (their music and effects), not the story's main map.
            if (isActivitySoundMap(item)) {
                activitiesBox().soundMapUrl = url;
                saveSettings();
                return `${parsed.sounds.size} sounds ready for activities (Modules, Activities).`;
            }
            Object.assign(soundSettings(), { enabled: true, mapUrl: url });
            saveSoundSettings();
            await loadSoundMap(true);
            return `${parsed.sounds.size} sounds ready. Sound Effects is switched on (Writing Rules, Sound Effects).`;
        }
        case 'preset': {
            // A Chat Completion preset goes into SillyTavern's own preset list, under the preset's own name (the file name).
            const preset = JSON.parse(text);
            const response = await fetch('/api/presets/save', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ apiId: 'openai', name: item.name, preset }) });
            if (!response.ok) throw new Error(`SillyTavern would not save the preset (${response.status}).`);
            return `Saved as "${item.name}". Reload SillyTavern, then pick it in the Chat Completion presets.`;
        }
        case 'workflow':
            return importWorkflow(item, text);
        case 'regex': {
            const { added, replaced } = await importRegex(item);
            return `${added} added, ${replaced} updated. They work now; reload SillyTavern to see them in the Regex list.`;
        }
        default:
            return '';
    }
}

/* ---- removing what an import added ---------------------------------------------------- */

/**
 * What one kit item has put into your settings, found by reading its file again and looking for the same names or ids.
 * Null when none of it is there. `remove` takes it out again and returns a sentence for the toast.
 *
 * Matching is by name or id, so a thing of yours that happens to share one is found too; Remove always asks first and
 * lists what it will take.
 */
async function footprint(item) {
    if (item.type === 'regex') {
        if (!isRegexInstalled(item)) return null;
        const name = String(item.name || '').trim().toLowerCase();
        return {
            names: [item.name],
            remove: async () => {
                extension_settings.regex = (extension_settings.regex || []).filter(s => String(s?.scriptName ?? '').trim().toLowerCase() !== name);
                saveSettingsDebounced();
                return 'Removed. Reload SillyTavern to see the Regex list without it.';
            },
        };
    }
    if (item.type === 'sounds') {
        const url = item.pack ? packFileUrl(item.file, '') : kitFileUrl(folder(), item.file);
        const pack = soundSettings().packs.find(p => p.url === url);
        if (pack) {
            return {
                names: pack.groups.map(g => `${g} sounds`),
                remove: async () => {
                    Object.assign(soundSettings(), { packs: soundSettings().packs.filter(p => p.url !== url) });
                    saveSoundSettings();
                    await loadSoundMap(true);
                    return 'Those categories are no longer in your sounds.';
                },
            };
        }
        if (isActivitySoundMap(item)) {
            if (activitiesBox().soundMapUrl !== url) return null;
            return {
                names: ['Activity sounds'],
                remove: async () => { activitiesBox().soundMapUrl = ''; saveSettings(); return 'Activities no longer use the kit\'s sounds.'; },
            };
        }
        // With no map typed in, Sound Effects uses the kit's Common sounds by default: that counts as installed too.
        const inUse = soundSettings().mapUrl === url || (soundSettings().enabled && !soundSettings().mapUrl && effectiveMapUrl() === url);
        if (!inUse) return null;
        return {
            names: ['Sound Effects map'],
            remove: async () => {
                Object.assign(soundSettings(), { enabled: false, mapUrl: '' });
                saveSoundSettings();
                await loadSoundMap(true);
                return 'Sound Effects is switched off and no longer points at the kit.';
            },
        };
    }
    if (item.type === 'workflow') {
        const file = baseName(item.file);
        if (!(await listWorkflowFiles()).includes(file)) return null;
        return {
            names: [file],
            remove: async () => {
                await deleteWorkflowFile(file);
                window.dispatchEvent(new CustomEvent(WORKFLOWS_CHANGED));
                return `${file} is deleted from your workflows folder.`;
            },
        };
    }
    if (item.type === 'lorebook') {
        const name = baseName(item.file).replace(/\.json$/i, '');
        if (!Array.isArray(world_names) || !world_names.includes(name)) return null;
        return { names: [name], remove: async () => { await deleteWorldInfo(name); return 'Lorebook deleted.'; } };
    }
    if (item.type === 'system') {
        const presets = getSettings().statusTracker?.presets || {};
        const mine = Object.keys(presets).filter(name => presets[name]?.metadata?.kit === item.file);
        if (!mine.length) return null;
        return {
            names: mine,
            remove: async () => {
                const { deleteSystemPreset, getActiveSystem } = await import('./status-logic.js');
                const open = getActiveSystem();
                if (mine.includes(open)) throw new Error(`You are in "${open}". Open another world first, in World Management.`);
                for (const name of mine) deleteSystemPreset(name);
                return `Removed ${mine.length} world${mine.length === 1 ? '' : 's'}, with everything in ${mine.length === 1 ? 'it' : 'them'}.`;
            },
        };
    }
    if (item.type === 'families') {
        const kin = await import('./cognition-kin.js');
        const n = kin.kitFamiliesHere(item.file);
        if (!n) return null;
        return {
            names: [`${n} family links, circles and conflicts it added`],
            remove: async () => `Removed ${kin.removeKitFamilies(item.file)} family links, circles and conflicts. Yours are untouched.`,
        };
    }
    if (!['world', 'characters', 'items', 'scenes'].includes(item.type)) return null;
    const text = await fetchKitText(item.file);
    if (item.type === 'world') {
        const { parseTypeFile } = await import('./combat-types.js');
        const library = getSettings().combatTypes || {};
        const mine = parseTypeFile(text).types.filter(t => t.id in library);
        if (!mine.length) return null;
        return {
            names: mine.map(t => t.name),
            remove: async () => {
                const { deleteCustomType } = await import('../modules/combat/type-editor.js');
                for (const t of mine) deleteCustomType(t.id);
                return `Removed ${mine.length} set${mine.length === 1 ? '' : 's'} of world rules. Characters keep their combat numbers in case you bring it back.`;
            },
        };
    }
    if (item.type === 'characters') {
        const wanted = new Set(parseTransferFile(text).characters.map(c => String(c?.name || '').trim().toLowerCase()).filter(Boolean));
        const file = parseTransferFile(text).characters;
        const f = finder();
        // Of several cards with one name, only the one in the kit's faction is the kit's: another version is the player's own.
        const mine = (getSettings().characters || []).filter(c => wanted.has(String(c.name || '').trim().toLowerCase())
            && (!f.isVersioned(c) || file.some(r => String(r?.name || '').trim().toLowerCase() === String(c.name).trim().toLowerCase()
                && String(r?.category || '').trim().toLowerCase() === String(c.category || '').trim().toLowerCase())));
        if (!mine.length) return null;
        return {
            names: mine.map(c => c.name),
            remove: async () => {
                for (const c of mine) deleteCharacter(c.id);
                return `Removed ${mine.length} character${mine.length === 1 ? '' : 's'}. Their portrait files stay on disk until you clear portraits (Advanced).`;
            },
        };
    }
    if (item.type === 'items') {
        const file = normalizeItemDatabase(JSON.parse(text));
        const have = normalizeItemDatabase(getSettings().itemDatabase);
        const itemIds = new Set(file.items.map(i => i.id));
        const presetIds = new Set(file.presets.map(p => p.id));
        const items = have.items.filter(i => itemIds.has(i.id));
        const presets = have.presets.filter(p => presetIds.has(p.id));
        if (!items.length && !presets.length) return null;
        return {
            names: [`${items.length} items and ${presets.length} presets`],
            remove: async () => {
                getSettings().itemDatabase = { items: have.items.filter(i => !itemIds.has(i.id)), presets: have.presets.filter(p => !presetIds.has(p.id)) };
                saveItemDatabase();
                return `Removed ${items.length} items and ${presets.length} presets from the Item Database.`;
            },
        };
    }
    // scenes
    const places = parseLocationFile(text) || [];
    const ids = new Set(places.map(p => p.id));
    const s = sceneSettings();
    const mine = s.locations.filter(e => ids.has(e.id));
    if (!mine.length) return null;
    return {
        names: [`${mine.length} places`],
        remove: async () => {
            for (const e of mine) removeLocation(s.locations, e.id);
            saveSceneSettings();
            notifyLocationsChanged();
            return `Removed ${mine.length} places from the Scene map.`;
        },
    };
}

/** Looks at every importable item once and remembers which ones are in your settings. True when the list has to be drawn again. */
async function scanInstalled() {
    state.scanning = true;
    // Marked at the start: an import or removal while this runs clears it again, and the next look
    // then scans once more instead of keeping this scan's older answer.
    state.scanned = true;
    const found = new Map();
    const world = openWorld();
    // Read from GitHub, only what was imported from here is looked at: opening the page must not fetch the whole list.
    const online = state.status !== 'ready';
    const imported = new Set(getSettings().kitImported || []);
    for (const item of listing()?.items || []) {
        if (item.pack || !IMPORTS.has(item.type) || (online && !['workflow', 'families'].includes(item.type) && !imported.has(item.file))) continue;
        try {
            const f = await footprint(item);
            if (f) found.set(item.file, f);
        } catch (err) {
            console.warn(LOG_PREFIX, `Content Kit could not check ${item.file}`, err);
        }
    }
    state.scanning = false;
    if (world !== openWorld()) { state.scanned = false; return true; }   // another world was opened meanwhile: this answer is not about it
    const changed = [...found.keys()].join('\n') !== [...state.found.keys()].join('\n');
    state.found = found;
    state.foundIn = world;
    return changed;
}

/** The world that is open. Characters, items, places, family trees and circles are its own, so what is "installed" is too. */
const openWorld = () => String(getSettings().activeSystem || '');

/** Takes one item's import back out, after saying exactly what goes. */
async function removeItem(item) {
    const f = state.found.get(item.file) || await footprint(item);
    if (!f) { toastr.info('Nothing from this is in your settings.', `${PRODUCT_NAME}: ${item.name}`); return ''; }
    const list = f.names.slice(0, 12).join(', ') + (f.names.length > 12 ? `, and ${f.names.length - 12} more` : '');
    const ok = await Popup.show.confirm(`Remove ${item.name}?`, `This takes out: ${list}. ${item.type === 'families' ? 'What was in your tree before stays. Edits you made to what it added are lost.' : 'Anything of yours with the same name or id goes too, and edits you made to it are lost.'}`);
    if (!ok) return '';
    return f.remove();
}

/** Deletes the downloaded repository itself (the folder SillyTavern's own Extensions list shows). Imports stay where they are. */
async function uninstall() {
    const ok = await Popup.show.confirm('Delete the downloaded Content Kit?', isShared()
        ? 'The shared folder is removed from this computer, for every user. Whatever anyone imported from it stays in Worldkit; use Remove on each item first if you want that gone too. Artwork and sounds are used straight from the folder, so they stop until you download the ones you want from the list.'
        : 'The folder is removed from this computer. Whatever you imported from it stays in Worldkit; use Remove on each item first if you want that gone too. Artwork and sounds are used straight from the folder, so they stop until you download the ones you want from the list.');
    if (!ok) return '';
    const result = await post('/api/extensions/delete', { extensionName: folder(), global: isShared() });
    if (!result.ok) throw new Error(`The delete failed (${result.status}). ${result.text || 'Check the SillyTavern console for the reason.'}`);
    state.remote = null;
    state.found = new Map();
    state.scanned = false;
    dropStExtensionRow();
    return 'Deleted.';
}

/** SillyTavern's own extension list is not redrawn when we pull, so its "update available" marks are cleared here. */
function clearStUpdateBadge() {
    try {
        for (const block of document.querySelectorAll(`.extension_block[data-name="${CSS.escape(folder())}"]`)) {
            block.querySelector('.btn_update')?.classList.add('displayNone');
            block.querySelector('.extension_name')?.classList.remove('update_available');
        }
    } catch { /* the list is not open; it checks fresh when it is */ }
}

function dropStExtensionRow() {
    try {
        for (const block of document.querySelectorAll(`.extension_block[data-name="${CSS.escape(folder())}"]`)) block.remove();
    } catch { /* not open */ }
}

/* ---- the screen ----------------------------------------------------------------------- */

function button(label, icon, onClick, { title = '', disabled = false } = {}) {
    const b = el('button', 'menu_button');
    b.type = 'button';
    b.innerHTML = `<i class="fa-solid ${icon}"></i> `;
    b.append(document.createTextNode(label));
    b.title = title;
    b.disabled = disabled;
    // Shut while its work runs: a double press used to import twice (character packs then came
    // in a second time, renamed).
    b.addEventListener('click', async (e) => {
        if (b.disabled) return;
        b.disabled = true;
        try { await onClick(e); } finally { if (b.isConnected) b.disabled = disabled; }
    });
    return b;
}

/** The families files read so far, by address and name, so that drawing the page again reads nothing twice. */
const familyFiles = new Map();
let kinModule = null;

/**
 * Whether the people of a families file have a card in the open world. The file is read when its row comes on the screen,
 * not before: it is small, but there are many. The line holds its place meanwhile, so nothing below it moves.
 */
function fitLine(item) {
    const line = el('small', 'notes snpc-kit-fit', 'Looking for its characters...');
    const key = `${savedUrl()}|${state.status}|${item.file}`;
    const tell = () => {
        const fit = kinModule.familiesFit(familyFiles.get(key));
        line.textContent = !fit ? 'This is not a WorldKit families file.' : fitWords(fit);
    };
    if (kinModule && familyFiles.has(key)) { tell(); return line; }
    const read = async () => {
        try {
            kinModule ||= await import('./cognition-kin.js');
            if (!familyFiles.has(key)) familyFiles.set(key, JSON.parse(await fetchKitText(item.file)));
            tell();
        } catch (err) {
            console.warn(LOG_PREFIX, `Content Kit could not read ${item.file}`, err);
            line.textContent = 'Its characters could not be checked just now.';
        }
    };
    const seen = new IntersectionObserver((entries) => { if (entries.some(e => e.isIntersecting)) { seen.disconnect(); read(); } }, { rootMargin: '200px' });
    seen.observe(line);
    return line;
}

function itemRow(item, rerender) {
    if (item.pack) return packRow(item, rerender);
    const row = el('div', 'sillynpc-setting-row');
    row.style.cssText = 'align-items:flex-start; gap:8px; margin:4px 0;';
    const text = el('div');
    text.style.flex = '1';
    text.append(el('b', '', item.name));
    if (item.size) text.append(el('small', 'notes', ` (${formatBytes(item.size)})`));
    // Art is used straight from the download, so the kit's older advice to copy it by hand is not shown.
    const said = item.type === 'art'
        ? 'Used straight from this download: nothing to copy. The pictures show as soon as the download is here. To use '
            + 'your own instead, put files with the same names under data/<your user>/user/images/worldkit-art/.'
        : item.type === 'explore' ? `${item.description} Used straight from this download: switch on Explore maps in the Scene, then use the compass button.`
        : item.type === 'workflow' ? 'A ComfyUI workflow for the Phone. Import saves it in your profile\'s workflows folder (user/workflows).'
        // Whether its characters are here is said by the row itself, so the catalog's standing advice is not repeated.
        : item.type === 'families' ? item.description.replace(/\s*Import the characters first\./i, '').trim()
        : item.description;
    if (said) text.append(document.createElement('br'), el('small', 'notes', said));
    if (item.type === 'families') text.append(document.createElement('br'), fitLine(item));
    row.append(text);
    if (item.type === 'art' || item.type === 'explore') return row;   // nothing to import: WorldKit reads it from the download
    if (item.link) {   // too big for the repository: it is kept elsewhere, and the browser opens the page
        row.append(button('Open the page', 'fa-arrow-up-right-from-square', () => { window.open(item.link, '_blank', 'noopener'); }, { title: item.link }));
        return row;
    }
    if (item.type === 'tool') {
        const buttons = el('div', 'snpc-kit-buttons');
        const page = item.guide ? kitPageUrl(savedUrl(), item.guide) : '';
        buttons.append(button('Download', 'fa-download', () => saveToBrowser(item), { title: 'Saves a zip where your browser keeps downloads' }));
        if (page) buttons.append(button('Guide', 'fa-book-open', () => { window.open(page, '_blank', 'noopener'); }, { title: 'How to set it up and use it, on GitHub' }));
        row.append(buttons);
        return row;
    }
    if (item.type === 'lora' || item.type === 'animation') {
        row.append(button('Download', 'fa-download', () => saveToBrowser(item), { title: 'Saves the file where your browser keeps downloads' }));
        return row;
    }
    const mark = state.found.get(item.file) || (isRegexInstalled(item) ? {} : null);
    const installed = Boolean(mark);
    if (installed) text.append(document.createElement('br'), el('small', 'notes', item.type === 'families' ? 'In the world you have open. Pressing Update adds back what is missing.' : item.type === 'workflow' ? 'In your workflows folder. Pick it in the Phone\'s ComfyUI settings.' : item.type === 'system' ? 'In your worlds. Open it in World Management.' : 'Installed. Pressing Update refreshes it in place; it is never added twice.'));
    const verb = installed ? 'Update' : 'Import';
    const online = state.status !== 'ready';
    const buttons = el('div');
    buttons.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';
    // A world that is played in is never refreshed over: it is there, or it is removed and imported again.
    if (!(installed && item.type === 'system')) buttons.append(button(verb, installed ? 'fa-rotate' : 'fa-file-import', async () => {
        state.busy = item.file;
        try {
            const sentence = await importItem(item);
            if (sentence !== null && online && IMPORTS.has(item.type)) rememberImport(item.file, true);
            // Said out loud on purpose: it is the only proof that the import went through.
            if (sentence) toastr.success(sentence, `${PRODUCT_NAME}: ${item.name}`);
        } catch (err) {
            console.error(LOG_PREFIX, 'Content Kit import failed', err);
            toastr.error(String(err.message || err), `${PRODUCT_NAME}: ${item.name}`);
        } finally {
            state.busy = '';
            state.scanned = false;
            rerender();
        }
    }, { disabled: state.busy === item.file }));
    if (installed) {
        buttons.append(button('Remove', 'fa-trash', async () => {
            state.busy = item.file;
            try {
                const sentence = await removeItem(item);
                // What a world owns may still be in another world, so that file stays on the list of things to look for.
                if (sentence && !WORLD_OWN.has(item.type)) rememberImport(item.file, false);
                if (sentence) toastr.success(sentence, `${PRODUCT_NAME}: ${item.name}`);
            } catch (err) {
                console.error(LOG_PREFIX, 'Content Kit remove failed', err);
                toastr.error(String(err.message || err), `${PRODUCT_NAME}: ${item.name}`);
            } finally {
                state.busy = '';
                state.scanned = false;
                rerender();
            }
        }, { title: 'Take what this import added back out of Worldkit', disabled: state.busy === item.file }));
    }
    row.append(buttons);
    return row;
}

function rememberImport(file, on) {
    const s = getSettings();
    const list = new Set(Array.isArray(s.kitImported) ? s.kitImported : []);
    if (on) list.add(file); else list.delete(file);
    s.kitImported = [...list];
    saveSettings();
}

/** A file somebody uses outside SillyTavern goes where the browser keeps downloads. */
async function saveToBrowser(item) {
    try {
        const response = state.status === 'ready' ? await fetch(kitFileUrl(folder(), item.file)) : await fetchRemote(item.file);
        if (!response.ok) throw new Error(`The file could not be read (${response.status}).`);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await response.blob());
        link.download = baseName(item.file);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (err) { toastr.error(String(err.message || err), `${PRODUCT_NAME}: ${item.name}`); }
}

/** A pack of pictures or sounds: fetched when asked for, and taken off this computer again just as easily. */
function packRow(item, rerender) {
    const { pack } = item;
    const have = chosenPacks()[pack.path];
    const newer = have && have.sha !== pack.sha;
    const busy = state.busy === pack.path;
    const row = el('div', `snpc-kit-row${have ? ' is-here' : ''}`);
    const text = el('div', 'snpc-kit-text');
    text.append(el('b', '', item.name), el('small', 'notes', ` ${formatBytes(item.size)}`));
    if (item.description) text.append(el('small', 'notes snpc-kit-about', item.description));
    if (have) text.append(el('small', 'notes snpc-kit-about', `On this computer${have.bytes ? `, ${formatBytes(have.bytes)}` : ''}${have.groups ? `: ${have.groups.join(', ')}` : ''}.${newer ? ' A newer version is out.' : ''}`));
    const buttons = el('div', 'snpc-kit-buttons');
    const act = (work, done) => async () => {
        if (state.busy) return;
        state.busy = pack.path;
        state.progress = '';
        rerender();
        try {
            const said = await work();
            if (said) toastr.success(said, `${PRODUCT_NAME}: ${item.name}`);
        } catch (err) {
            console.error(LOG_PREFIX, 'Content Kit pack failed', err);
            toastr.error(String(err.message || err), `${PRODUCT_NAME}: ${item.name}`);
        } finally {
            state.busy = '';
            await done?.();
            rerender();
        }
    };
    const progress = (n, of) => {
        state.progress = `${n} of ${of}`;
        document.querySelectorAll('.snpc-kit-progress').forEach((x) => { x.textContent = state.progress; });
    };
    const get = act(async () => {
        if (item.type === 'sounds') return importItem({ ...item, onProgress: progress });
        const out = await downloadPack(pack, { onProgress: progress });
        if (item.type === 'sprites' || item.type === 'maps') await (await import('./combat-map-art.js')).loadMapArt();
        if (item.type === 'combat-art') await (await import('./combat-art.js')).loadArtIndex(true);
        if (item.type === 'explore') return `${out.files} place${out.files === 1 ? '' : 's'} to walk around in: the Scene, Explore maps.`;
        return `${out.files} picture${out.files === 1 ? '' : 's'} downloaded.${out.kept ? ` ${out.kept} of your own with the same name were left alone.` : ''}`;
    });
    if (busy) buttons.append(el('span', 'notes', 'Working... '), el('span', 'notes snpc-kit-progress', state.progress));
    else {
        const label = !have ? 'Download' : newer ? 'Update' : item.type === 'sounds' && have.groups ? 'Change' : '';
        if (label) buttons.append(button(label, have ? 'fa-rotate' : 'fa-cloud-arrow-down', get, { disabled: Boolean(state.busy) }));
        if (have) {
            buttons.append(button('Remove', 'fa-trash', act(async () => {
                if (!await Popup.show.confirm(`Remove ${item.name}?`, `This deletes ${formatBytes(have.bytes) || 'it'} from this computer. You can download it again later.`)) return '';
                if (item.type === 'sounds') await (await footprint(item))?.remove();
                await removePack(pack.path);
                if (item.type === 'sprites' || item.type === 'maps') await (await import('./combat-map-art.js')).loadMapArt();
                if (item.type === 'combat-art') await (await import('./combat-art.js')).loadArtIndex(true);
                return 'Removed.';
            }), { disabled: Boolean(state.busy) }));
        }
    }
    row.append(text, buttons);
    return row;
}

function renderCatalog(view, rerender) {
    const sections = groupCatalog(listing());
    if (!sections.length) { view.append(el('p', 'notes', 'The catalog is empty.')); return; }
    for (const area of KIT_AREAS) {
        const mine = sections.filter(s => area.types.includes(s.type));
        if (!mine.length) continue;
        const details = el('details', 'sillynpc-prompt-group snpc-kit-area');
        // Kept across redraws: an import redraws the screen, and a section you had opened must not fold shut under you.
        details.open = state.open.has(area.id);
        details.addEventListener('toggle', () => { if (details.open) state.open.add(area.id); else state.open.delete(area.id); });
        const items = mine.flatMap(s => s.groups.flatMap(g => g.items));
        const here = items.filter(i => i.pack && chosenPacks()[i.pack.path]).length;
        const head = el('summary', '');
        head.innerHTML = `<i class="fa-solid ${area.icon}"></i> `;
        const bytes = formatBytes(mine.reduce((n, s) => n + s.bytes, 0));
        head.append(el('b', '', area.label), el('small', 'notes', ` ${items.length}${bytes ? ` · ${bytes}` : ''}${here ? ` · ${here} on this computer` : ''}`));
        details.append(head);
        if (area.note) details.append(el('p', 'notes', area.note));
        if (area.id === 'explore') {
            const whole = state.status === 'ready';
            const read = async (file) => { if (!whole) return fetchRemote(file); const r = await fetch(kitFileUrl(folder(), file), { cache: 'no-cache' }); if (!r.ok) throw new Error(`Could not read ${file} from the Content Kit (${r.status}).`); return r; };
            const rows = el('div');
            // Read when the area is opened, not before.
            const fill = () => { if (details.open && !rows.childElementCount) rows.append(...exploreRows({ items, key: `${savedUrl()}|${state.status}|${items.map(i => i.pack?.sha || '').join()}`, open: state.open, row: item => itemRow(item, rerender), readText: fetchKitText, readFile: read, urlOf: file => (whole ? kitFileUrl(folder(), file) : remoteUrl(file)), rerender })); };
            fill(); details.addEventListener('toggle', fill);
            details.append(rows); view.append(details); continue;
        }
        for (const section of mine) {
            if (mine.length > 1) details.append(el('h4', 'snpc-kit-type', section.label));
            if (section.type === 'families') details.append(el('p', 'notes', `These go into ${openWorld() ? `"${openWorld()}", ` : ''}the world you have open, for all its chats.`));
            for (const group of section.groups) details.append(...groupRows(section, group, rerender));
        }
        view.append(details);
    }
}

/** One group's rows. A look is many scripts that belong together: one row with one button, and the scripts folded under it. */
function groupRows(section, group, rerender) {
    const rows = group.items.map(item => itemRow(item, rerender));
    if (!group.name) return rows;
    const fold = el('details', 'snpc-kit-fold');
    fold.open = state.open.has(group.name);
    fold.addEventListener('toggle', () => { if (fold.open) state.open.add(group.name); else state.open.delete(group.name); });
    const head = el('summary', '');
    head.append(el('b', '', group.name), el('small', 'notes', ` ${group.items.length}${group.bytes ? ` · ${formatBytes(group.bytes)}` : ''} `));
    if (section.type === 'regex') {
        const allIn = group.items.every(isRegexInstalled);
        const all = button(allIn ? 'Update all' : 'Import all', allIn ? 'fa-rotate' : 'fa-file-import', async (e) => {
            e.preventDefault();
            let added = 0; let replaced = 0;
            try {
                for (const item of group.items) { const r = await importRegex(item); added += r.added; replaced += r.replaced; }
                if (state.status !== 'ready') for (const item of group.items) rememberImport(item.file, true);
                state.scanned = false;
                toastr.success(`${added} added, ${replaced} updated. They work now; reload SillyTavern to see them in the Regex list.`, `${PRODUCT_NAME}: ${group.name}`);
            } catch (err) {
                toastr.error(String(err.message || err), `${PRODUCT_NAME}: ${group.name}`);
            } finally {
                rerender();
            }
        }, { title: 'Import every script in this group' });
        head.append(all);
    }
    fold.append(head, ...rows);
    return [fold];
}

/**
 * The page as the menu opens it. What is installed is looked up again each time: another world may be open by now, or
 * something was deleted on its own page. The answer for another world is dropped at once, so its Update and Remove
 * never stand where this world needs Import.
 */
export function renderContentKitView(view) {
    if (!view) return;
    if (state.foundIn !== openWorld()) state.found = new Map();
    state.scanned = false;
    drawContentKit(view);
}

/** The page that is on the screen. */
let shown = null;

function drawContentKit(view) {
    if (view.isConnected) shown = view;
    // The page stays where it was: an import redraws it, and it must not jump back to the top.
    const scroll = view.closest('.sillynpc-tab-panel')?.scrollTop ?? 0;
    view.replaceChildren();
    view.classList.add('snpc-content-kit');
    const rerender = () => drawContentKit(view);

    view.append(el('h3', 'sillynpc-section-title', 'Content Kit'));
    view.append(el('p', 'notes sillynpc-tab-intro',
        'Optional extras. Worldkit works without any of them. Pick what you want: only that is downloaded, and Remove takes it off again.'));

    const chosen = Object.values(chosenPacks()).reduce((n, p) => n + (Number(p.bytes) || 0), 0);
    if (state.status !== 'ready' && chosen) view.append(el('p', 'notes', `On this computer: ${formatBytes(chosen)}.`));

    // What there is comes first; the address and the whole download are for few people, so they fold away under it.
    const list = el('div', 'snpc-kit-list');
    const whole = el('details', 'sillynpc-prompt-group snpc-kit-whole');
    whole.open = state.open.has('whole');
    whole.addEventListener('toggle', () => { if (whole.open) state.open.add('whole'); else state.open.delete('whole'); });
    whole.append(el('summary', '', 'Address, and downloading everything at once'));
    view.append(list, whole);

    // The address, saved as it is typed.
    const wrap = el('div', 'sillynpc-setting');
    const row = el('div', 'sillynpc-setting-row');
    row.append(el('label', 'sillynpc-setting-label', 'Git address'));
    const field = el('input', 'text_pole');
    field.type = 'text';
    field.value = savedUrl();
    field.spellcheck = false;
    field.addEventListener('input', () => { getSettings().contentKitUrl = field.value.trim(); saveSettings(); });
    // A changed address means a different folder, so look again once the box is left.
    field.addEventListener('change', async () => { await check(); rerender(); });
    row.append(field);
    row.append(button('Reset', 'fa-rotate-left', async () => {
        getSettings().contentKitUrl = DEFAULT_KIT_URL;
        saveSettings();
        await check();
        rerender();
    }, { title: 'Use the official Worldkit-Content address again' }));
    wrap.append(row, el('small', 'notes', `Saved for you: ${DEFAULT_KIT_URL}`));
    whole.append(wrap);

    const statusLine = el('p', 'notes');
    const actions = el('div');
    actions.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap; margin:8px 0;';
    const run = (label, fn) => async () => {
        state.busy = label;
        state.message = '';
        rerender();
        try {
            state.message = await fn();
            await check();
            if (state.message) toastr.success(state.message, PRODUCT_NAME);
        } catch (err) {
            console.error(LOG_PREFIX, `Content Kit ${label} failed`, err);
            state.message = String(err.message || err);
            toastr.error(state.message, PRODUCT_NAME);
        } finally {
            state.busy = '';
            rerender();
        }
    };
    const working = Boolean(state.busy) && ['download', 'update'].includes(state.busy);
    if (state.status === 'unknown') statusLine.textContent = 'Checking...';
    else if (state.status === 'ready') statusLine.textContent = `${state.place === 'global' ? 'Downloaded for all users.' : state.place === 'local' ? 'Downloaded for this user only.' : 'Downloaded.'} `;
    else if (state.status === 'broken') statusLine.textContent = 'It is downloaded but has no catalog.json, so there is nothing to list. Press Update to get the newest version.';
    else statusLine.textContent = `Everything at once${state.remote?.bytes ? ` is about ${formatBytes(state.remote.bytes)}` : ''}, fetched with git the way SillyTavern installs an extension. Most people do not need this.`;
    if (working) statusLine.textContent = state.busy === 'download' ? 'Downloading...' : 'Updating...';
    if (state.message) statusLine.textContent += ` ${state.message}`;
    whole.append(statusLine);

    const installed = state.status === 'ready' || state.status === 'broken';
    // A shared copy belongs to every user, so only an admin may change it (SillyTavern refuses anyone else).
    const locked = isShared() && !admin();
    const lockedWhy = 'This copy is shared by every user; only an admin account can update or delete it.';
    if (state.status === 'missing' || state.status === 'unknown') {
        actions.append(button('Download everything', 'fa-cloud-arrow-down', run('download', install), { disabled: working, title: 'Clone the repository with git' }));
    }
    if (installed) {
        actions.append(button('Update', 'fa-rotate', run('update', update), { disabled: working || locked, title: locked ? lockedWhy : 'Pull the newest version' }));
    }
    actions.append(button('Check again', 'fa-magnifying-glass', async () => { state.scanned = false; state.remote = null; await check(); rerender(); }, { disabled: working }));
    if (installed && state.place === 'local' && state.sharedToo) {
        actions.append(button('Use the shared copy', 'fa-users', run('use-shared', useShared), { disabled: working, title: 'Delete this user\'s own download and read the one every user shares' }));
    } else if (installed && state.place === 'local' && admin()) {
        actions.append(button('Share with all users', 'fa-users', run('share', share), { disabled: working, title: 'Move this download to SillyTavern\'s shared extensions folder so every user reads it' }));
    }
    if (installed) {
        actions.append(button('Delete download', 'fa-trash', run('delete', uninstall), { disabled: working || locked, title: locked ? lockedWhy : 'Remove the downloaded folder from this computer. Imports stay until you Remove them.' }));
    }
    whole.append(actions);
    if (state.status === 'missing') {
        // One download every SillyTavern user reads, instead of one each. Admins only, as SillyTavern's own installer.
        const row = el('label', 'checkbox_label');
        const box = el('input');
        box.type = 'checkbox';
        box.checked = admin() && (state.forAll ?? true);
        box.disabled = !admin() || working;
        box.addEventListener('change', () => { state.forAll = box.checked; });
        row.append(box, el('span', '', 'For all users (one shared copy)'));
        whole.append(row, el('small', 'notes', admin()
            ? 'Ticked, it goes in SillyTavern\'s shared extensions folder and every user reads it, so it is downloaded once.'
            : 'Only an admin account can download for all users. If an admin downloads it for everyone, it shows up here by itself.'));
    }
    if (installed && state.place === 'local' && state.sharedToo) {
        whole.append(el('small', 'notes', 'A shared copy is also there, but this user\'s own download is read first. "Use the shared copy" deletes this one.'));
    }

    if (state.status === 'ready' && state.catalog) {
        list.append(el('p', 'notes', `The whole kit is on this computer${isShared() ? ', shared by every user' : ''}, so there is nothing more to download. To keep only parts of it, open "Address, and downloading everything at once", press Delete download, then pick what you want.`));
        renderCatalog(list, rerender);
    } else if (state.status === 'missing' || state.status === 'broken') {
        const remote = state.remote?.url === savedUrl() ? state.remote : null;
        if (!remote && view.isConnected) loadRemote().finally(() => { if (view.isConnected) redrawWhenIdle(view, rerender); });
        if (remote?.status === 'ready') renderCatalog(list, rerender);
        else if (remote?.status === 'failed') {
            list.append(el('p', 'notes', `${remote.problem} What you already have keeps working.`), button('Try again', 'fa-rotate', async () => { await loadRemote(); rerender(); }));
        } else list.append(el('p', 'notes', 'Looking what there is...'));
    } else list.append(el('p', 'notes', 'Checking...'));
    // Which items are already in your settings is read in the background, then the list is drawn again with Remove buttons.
    if (listing() && view.isConnected && !state.scanned && !state.scanning) scanInstalled().then((changed) => {
        // The page on the screen now: the menu may have been closed and opened again while this ran.
        const now = shown;
        if (now?.isConnected && (changed || !state.scanned)) redrawWhenIdle(now, () => drawContentKit(now));
    });

    const panel = view.closest('.sillynpc-tab-panel');
    if (panel) panel.scrollTop = scroll;

    // The first time the screen opens it looks for the kit by itself.
    if (state.status === 'unknown' && !state.busy && view.isConnected) {
        state.busy = 'check';
        check().finally(() => { state.busy = ''; if (view.isConnected) redrawWhenIdle(view, rerender); });
    }
}
