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
    DEFAULT_KIT_URL, KIT_AREAS, isKitUrl, kitFolderName, kitFileUrl, normalizeCatalog, groupCatalog, KIT_LINES, KIT_FILES, countSection, countWords, scriptsFromFile, mergeRegexScripts,
    formatBytes, fitWords, kitPlace, kitPageUrl, packFileUrl,
} from './content-kit.js';
import { chosenPacks, readRemote, fetchRemote, remoteUrl, downloadPack, removePack } from './kit-store.js';
import { exploreRows, lazyFold } from './ui-kit-explore.js';
import { sceneFold, scrollerOf } from './ui-scene-fold.js';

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
const state = { status: 'unknown', place: '', sharedToo: false, forAll: null, catalog: null, busy: '', message: '', remote: null, progress: '', found: new Map(), foundIn: '', scanned: false, scanning: false };

/** Asks GitHub what there is. Only the list is read; nothing is downloaded. */
async function loadRemote() {
    const url = savedUrl();
    if (state.remote && state.remote.url === url && state.remote.status !== 'failed') return;
    const mine = { url, status: 'loading', listing: null, bytes: 0, problem: '' };
    state.remote = mine;
    try {
        const { catalog, packs } = await readRemote();
        const { items } = normalizeCatalog(catalog);
        const loose = items.filter(i => i.type !== 'sounds' && !KIT_FILES.includes(i.type));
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
            const off = !cognitionSettings().enabled ? 'Cognition is off.' : !on.family && !on.circles ? 'Family trees and groups are off.' : !on.family ? 'Family trees are off.' : !on.circles ? 'Groups are off.' : '';
            if (!fit.here && !await Popup.show.confirm(`Add ${item.name}?`, 'Nobody in it has a character in the world you have open. This may be the wrong world, or its characters are not imported yet.')) return null;
            const { links, circles } = kin.addKitFamilies(item.file, data);
            if (!links && !circles) return 'Everything in it was already there.';
            return `Added ${links} family link${links === 1 ? '' : 's'} and ${circles} group${circles === 1 ? '' : 's'}. See them on the Family and groups page.${off ? ` ${off} Turn it on in the Cognition settings to use them.` : ''}`;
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

/** Where the last button was pressed: a redraw keeps that thing where it is on the screen, and gives it the focus back. */
let pressed = null;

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
        pressed = { at: b.closest('[data-kit-at]')?.dataset.kitAt || '', focus: b.contains(document.activeElement) };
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
    const line = el('small', 'notes snpc-kit-about snpc-kit-fit', 'Looking for its characters...');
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

/**
 * One thing that can be had: a box of its own with its name, whether you have it, what it is, and its own buttons.
 * @param {{ at: string, name: string, small?: string, have?: string, lines?: (string|HTMLElement)[], buttons?: HTMLElement[] }} what
 */
function kitRow({ at, name, small = '', have = '', lines = [], buttons = [] }) {
    const row = el('div', `snpc-kit-row${have ? ' is-here' : ''}`);
    row.dataset.kitAt = at;
    const text = el('div', 'snpc-kit-text');
    const title = el('h5', 'snpc-kit-name', name);
    if (small) title.append(' ', el('small', 'snpc-kit-size', small));
    if (have) {
        const chip = el('small', 'snpc-kit-have');
        chip.append(el('i', 'fa-solid fa-check'), ` ${have}`);
        title.append(' ', chip);
    }
    text.append(title);
    for (const line of lines) if (line) text.append(typeof line === 'string' ? el('small', 'notes snpc-kit-about', line) : line);
    row.append(text);
    if (buttons.length) {
        const box = el('div', 'snpc-kit-buttons');
        box.append(...buttons);
        for (const b of box.querySelectorAll('button')) b.setAttribute('aria-label', `${b.textContent.trim()}: ${name}`);
        row.append(box);
    }
    return row;
}

/** What the chip of something imported says: where it is now. */
const HAVE_WORDS = { system: 'In your worlds', workflow: 'In your workflows', lorebook: 'In your lorebooks' };
const haveWords = (item) => HAVE_WORDS[item.type] || (WORLD_OWN.has(item.type) ? 'In this world' : 'Added');

/** Whether you have a thing: imported, on this computer as a pack, or used straight from the whole download. */
const hasItem = (item) => (item.pack ? Boolean(chosenPacks()[item.pack.path]) : KIT_FILES.includes(item.type) ? state.status === 'ready' : state.found.has(item.file) || isRegexInstalled(item));

function itemRow(item, rerender) {
    if (item.pack) return packRow(item, rerender);
    const what = { at: item.file, name: item.name, small: formatBytes(item.size) };
    // Used straight from the download: nothing to import. How is said once, at the top of the card.
    if (KIT_FILES.includes(item.type)) return kitRow({ ...what, have: 'On this computer', lines: [item.description.replace(/\s*Used straight from the download\./i, '').trim()] });
    if (item.link) {   // too big for the repository: it is kept elsewhere, and the browser opens the page
        return kitRow({ ...what, lines: [item.description], buttons: [button('Open the page', 'fa-arrow-up-right-from-square', () => { window.open(item.link, '_blank', 'noopener'); }, { title: item.link })] });
    }
    if (['tool', 'lora', 'animation'].includes(item.type)) {
        const page = item.type === 'tool' && item.guide ? kitPageUrl(savedUrl(), item.guide) : '';
        const buttons = [button('Download', 'fa-download', () => saveToBrowser(item), { title: `Saves ${item.type === 'tool' ? 'a zip' : 'the file'} where your browser keeps downloads` })];
        if (page) buttons.push(button('Guide', 'fa-book-open', () => { window.open(page, '_blank', 'noopener'); }, { title: 'How to set it up and use it, on GitHub' }));
        return kitRow({ ...what, lines: [item.description], buttons });
    }
    const installed = hasItem(item);
    const lines = [
        // The card says what a workflow is, and the row itself whether a family's characters are here, so neither is repeated.
        item.type === 'workflow' ? '' : item.type === 'families' ? item.description.replace(/\s*Import the characters first\./i, '').trim() : item.description,
        item.type === 'families' ? fitLine(item) : '',
        !installed ? '' : item.type === 'families' ? 'Update adds back what is missing.' : item.type === 'system' ? 'Open it in World Management.' : 'Update refreshes it in place; it is never added twice.',
    ];
    const verb = installed ? 'Update' : 'Import';
    const online = state.status !== 'ready';
    const buttons = [];
    // A world that is played in is never refreshed over: it is there, or it is removed and imported again.
    if (!(installed && item.type === 'system')) buttons.push(button(verb, installed ? 'fa-rotate' : 'fa-file-import', async () => {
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
        buttons.push(button('Remove', 'fa-trash', async () => {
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
    return kitRow({ ...what, have: installed ? haveWords(item) : '', lines, buttons });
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
    const buttons = [];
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
    if (busy) buttons.push(el('span', 'notes', 'Working...'), el('span', 'notes snpc-kit-progress', state.progress));
    else {
        const label = !have ? 'Download' : newer ? 'Update' : item.type === 'sounds' && have.groups ? 'Change' : '';
        if (label) buttons.push(button(label, have ? 'fa-rotate' : 'fa-cloud-arrow-down', get, { disabled: Boolean(state.busy) }));
        if (have) {
            buttons.push(button('Remove', 'fa-trash', act(async () => {
                if (!await Popup.show.confirm(`Remove ${item.name}?`, `This deletes ${formatBytes(have.bytes) || 'it'} from this computer. You can download it again later.`)) return '';
                if (item.type === 'sounds') await (await footprint(item))?.remove();
                await removePack(pack.path);
                if (item.type === 'sprites' || item.type === 'maps') await (await import('./combat-map-art.js')).loadMapArt();
                if (item.type === 'combat-art') await (await import('./combat-art.js')).loadArtIndex(true);
                return 'Removed.';
            }), { disabled: Boolean(state.busy) }));
        }
    }
    return kitRow({
        at: pack.path,
        name: item.name,
        small: formatBytes(item.size),
        have: have ? 'On this computer' : '',
        lines: [
            item.description,
            have?.groups ? `${have.groups.join(', ')}${have.bytes ? ` (${formatBytes(have.bytes)})` : ''}.` : '',
            newer ? 'A newer version is out.' : '',
        ],
        buttons,
    });
}

/** What has to be known before pressing anything in a card, said once at its top. Empty when its rows say it all. */
function sectionNote(type) {
    const whole = state.status === 'ready';
    const world = openWorld() ? `"${openWorld()}", the world you have open` : 'the world you have open';
    switch (type) {
        case 'system': return 'Import adds it to your saved worlds. The world you have open is not changed.';
        case 'families': return `These go into ${world}, for all its chats.`;
        case 'characters': case 'items': case 'scenes': return `These go into ${world}.`;
        case 'explore': return 'Switch on Explore maps in the Scene, then use the compass button. You can change the maps there with Edit map, and add your own.';
        case 'art': return whole ? 'Used straight from the download: nothing to copy. To use your own instead, put files with the same names under data/<your user>/user/images/worldkit-art/.' : '';
        case 'workflow': return 'Import saves it in your profile\'s workflows folder (user/workflows). Then pick it in the Phone\'s ComfyUI settings.';
        case 'tool': return 'Download saves a zip where your browser keeps downloads: unzip it, then follow its guide.';
        default: return '';
    }
}

/** A line of advice: marked and set apart, so that it is never taken for something to import. */
function noteLine(text) {
    const line = el('p', 'notes sillynpc-fold-off snpc-kit-note');
    line.append(el('i', 'fa-solid fa-circle-info'), el('span', '', text));
    return line;
}

/** A heading, and the cards under it. */
function kitGroup(page, label, icon) {
    const group = el('section', 'sillynpc-scene-group');
    const head = el('h4', 'sillynpc-combat-heading snpc-kit-area');
    head.append(el('i', `fa-solid ${icon}`), ` ${label}`);
    group.append(head);
    page.append(group);
    return group;
}

/** A heading for each area, and under it a folding card for each kind of thing, with how many there are and how many you have. */
function renderCatalog(page, rerender) {
    const sections = groupCatalog(listing());
    if (!sections.length) { page.append(noteLine('The catalog is empty.')); return; }
    for (const area of KIT_AREAS) {
        const mine = area.types.map(type => sections.find(s => s.type === type)).filter(Boolean);
        if (!mine.length) continue;
        const group = kitGroup(page, area.label, area.icon);
        for (const section of mine) group.append(sectionCard(section, rerender));
    }
}

function sectionCard(section, rerender) {
    const { type, label } = section;
    const { box, body, say } = sceneFold(`kit/${type}`, label, { line: KIT_LINES[type] });
    // The search names the card a thing is in, and opens it.
    box.dataset.searchSub = label;
    box.dataset.kitAt = `card:${type}`;
    const items = section.groups.flatMap(g => g.items);
    const count = countSection(section, hasItem);
    const files = items.some(i => i.pack) || KIT_FILES.includes(type);
    say(countWords(count, { done: files ? 'downloaded' : 'added', bytes: files ? section.bytes : 0 }));
    box.querySelector('.sillynpc-scene-fold-word').classList.toggle('snpc-kit-have', count.have > 0);
    const note = sectionNote(type);
    if (note) body.append(noteLine(note));
    if (type === 'explore') {
        const whole = state.status === 'ready';
        const read = async (file) => { if (!whole) return fetchRemote(file); const r = await fetch(kitFileUrl(folder(), file), { cache: 'no-cache' }); if (!r.ok) throw new Error(`Could not read ${file} from the Content Kit (${r.status}).`); return r; };
        const rows = el('div', 'snpc-kit-things');
        // Read when the card is opened, not before.
        const fill = () => { if (box.open && !rows.childElementCount) rows.append(...exploreRows({ items, key: `${savedUrl()}|${state.status}|${items.map(i => i.pack?.sha || '').join()}`, row: item => itemRow(item, rerender), readText: fetchKitText, readFile: read, urlOf: file => (whole ? kitFileUrl(folder(), file) : remoteUrl(file)), rerender })); };
        fill();
        box.addEventListener('toggle', fill);
        body.append(rows);
        return box;
    }
    for (const group of section.groups) body.append(...groupRows(section, group, rerender));
    return box;
}

/** One group's rows. A look is many scripts that belong together: one thing with one button, and the scripts folded away in it. */
function groupRows(section, group, rerender) {
    const rows = () => group.items.map(item => itemRow(item, rerender));
    if (!group.name) return rows();
    const key = `kit/${section.type}/${group.name}`;
    if (section.type !== 'regex') return [lazyFold(key, group.name, `${group.items.length}${group.bytes ? ` · ${formatBytes(group.bytes)}` : ''}`, rows)];
    const n = group.items.length;
    const scripts = `${n} script${n === 1 ? '' : 's'}`;
    const have = group.items.filter(isRegexInstalled).length;
    const allIn = have === n;
    const all = button(allIn ? 'Update all' : 'Import all', allIn ? 'fa-rotate' : 'fa-file-import', async () => {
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
    }, { title: 'Import every script in this look' });
    const row = kitRow({
        at: `look:${group.name}`,
        name: group.name,
        small: `${scripts}${group.bytes ? ` · ${formatBytes(group.bytes)}` : ''}`,
        have: allIn ? 'Added' : '',
        lines: [have && !allIn ? `${have} of its ${n} scripts are added.` : ''],
        buttons: [all],
    });
    row.append(lazyFold(key, 'One script at a time', String(n), rows));
    return [row];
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

/** What a redraw has to put back: where the page was, by a thing that is on the screen, and which control had the focus. */
function keepPlace(view) {
    const things = () => [...view.querySelectorAll('[data-kit-at]')];
    const controls = (thing) => [...thing.querySelectorAll('button, summary, input')];
    const roll = scrollerOf(view);
    const top = roll?.scrollTop ?? 0;
    const active = document.activeElement;
    // Only while the focus is in the page, or was lost because the pressed button was shut during its work.
    const lost = Boolean(pressed?.focus) && (!active || active === document.body);
    const at = view.contains(active) ? active.closest('[data-kit-at]')?.dataset.kitAt : lost ? pressed.at : '';
    const mine = at ? things().find(t => t.dataset.kitAt === at) : null;
    const index = mine && view.contains(active) ? controls(mine).indexOf(active) : 0;
    let mark = null;
    if (roll) {
        const frame = roll.getBoundingClientRect();
        const showing = (t) => { const r = t.getBoundingClientRect(); return r.height > 0 && r.bottom > frame.top && r.top < frame.bottom; };
        // The thing that was pressed, else the first one that starts on the screen, else the one that fills it.
        const seen = things().filter(showing);
        const held = seen.find(t => t.dataset.kitAt === pressed?.at) || seen.find(t => t.getBoundingClientRect().top >= frame.top) || seen.at(-1);
        if (held) mark = { at: held.dataset.kitAt, top: held.getBoundingClientRect().top };
    }
    return () => {
        if (roll) {
            roll.scrollTop = top;
            const now = mark && things().find(t => t.dataset.kitAt === mark.at);
            if (now && now.getClientRects().length) roll.scrollTop += now.getBoundingClientRect().top - mark.top;
        }
        if (!at || state.busy) return;
        // The place stays held: what is installed is looked up after the press, and the page is drawn once more for it.
        if (pressed) pressed.focus = false;
        const thing = things().find(t => t.dataset.kitAt === at);
        const list = thing ? controls(thing) : [];
        (list[index] || list[0])?.focus({ preventScroll: true });
    };
}

function drawContentKit(view) {
    if (view.isConnected) shown = view;
    // The page stays where it was: an import redraws it, and it must not jump, nor lose the place of somebody on a keyboard.
    const putBack = keepPlace(view);
    view.replaceChildren();
    view.classList.add('snpc-content-kit');
    const rerender = () => drawContentKit(view);

    view.append(el('h3', 'sillynpc-section-title', 'Content Kit'));
    view.append(el('p', 'notes sillynpc-tab-intro',
        'Optional extras. Worldkit works without any of them. Tap a name to see what is in it. Only what you pick is downloaded, and Remove takes it off again.'));

    const page = el('div', 'sillynpc-fold-page');
    view.append(page);

    // Where the kit is read from, apart from what is in it. The address and the whole download are for few people: they stay folded.
    const chosen = Object.values(chosenPacks()).reduce((n, p) => n + (Number(p.bytes) || 0), 0);
    const { box: wholeBox, body: whole, say } = sceneFold('kit/whole', 'Address and full download', {
        line: state.status === 'unknown' ? 'Checking...'
            : state.status === 'ready' ? `The whole kit is on this computer${isShared() ? ', shared by every user' : ''}. Update it or delete it here.`
                : state.status === 'broken' ? 'The download has no list of what is in it. Update it here.'
                    : 'Read online. Most people never need to open this.',
    });
    wholeBox.dataset.searchSub = 'Address and full download';
    wholeBox.dataset.kitAt = 'card:whole';
    if (state.status !== 'ready' && chosen) say(`${formatBytes(chosen)} downloaded`);
    kitGroup(page, 'Where it comes from', 'fa-cloud').append(wholeBox);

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
    const actions = el('div', 'snpc-kit-actions');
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
    else statusLine.textContent = `Everything at once${state.remote?.bytes ? ` is about ${formatBytes(state.remote.bytes)}` : ''}, fetched with git the way SillyTavern installs an extension.`;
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
        whole.append(noteLine('There is nothing more to download. To keep only parts of the kit, press Delete download, then pick what you want.'));
        renderCatalog(page, rerender);
    } else if (state.status === 'missing' || state.status === 'broken') {
        const remote = state.remote?.url === savedUrl() ? state.remote : null;
        if (!remote && view.isConnected) loadRemote().finally(() => { if (view.isConnected) redrawWhenIdle(view, rerender); });
        if (remote?.status === 'ready') renderCatalog(page, rerender);
        else if (remote?.status === 'failed') {
            const again = el('div', 'snpc-kit-actions');
            again.append(button('Try again', 'fa-rotate', async () => { await loadRemote(); rerender(); }));
            page.append(noteLine(`${remote.problem} What you already have keeps working.`), again);
        } else page.append(noteLine('Looking what there is...'));
    } else page.append(noteLine('Checking...'));
    // Which items are already in your settings is read in the background, then the list is drawn again with Remove buttons.
    if (listing() && view.isConnected && !state.scanned && !state.scanning) scanInstalled().then((changed) => {
        // The page on the screen now: the menu may have been closed and opened again while this ran.
        const now = shown;
        if (now?.isConnected && (changed || !state.scanned)) redrawWhenIdle(now, () => drawContentKit(now));
    });

    putBack();

    // The first time the screen opens it looks for the kit by itself.
    if (state.status === 'unknown' && !state.busy && view.isConnected) {
        state.busy = 'check';
        check().finally(() => { state.busy = ''; if (view.isConnected) redrawWhenIdle(view, rerender); });
    }
}
