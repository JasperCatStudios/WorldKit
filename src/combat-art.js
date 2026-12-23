import { getRequestHeaders } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { debugLog } from './constants.js';
import { folderExists } from './image-folders-core.js';
import { existingImageFolders } from './image-folders.js';
import { kitAssetUrl } from './kit-store.js';
import { readKitPacks, kitPacks, kitPackUrl, kitSoundPacks } from './kit-packs.js';
import { activeCombatType, armoury } from './combat-access.js';
import { playSound, stopSounds, loadSoundMap, loadedMap, loadMapAt, effectiveMapUrl } from './sound-runtime.js';
import {
    ART_FOLDER, ANYONE, artSlug, normalizeArtSettings, buildArtIndex, cuesForTurn, resolveCue, soundForCue, cueMs, ART_KIND_LABELS, lookWho,
} from './combat-art-core.js';

/**
 * Combat art at run time (fork): reads the art folder, turns each turn of a fight into its moments, and plays the ones
 * that have a picture as a cut-in over the screen, each with its sound. A moment with no picture shows and plays
 * nothing. The rules are in combat-art-core.js, the settings view is ui-combat-art.js.
 */

let index = new Map();
let indexFiles = [];
let ignoredFiles = [];
let status = 'Not read yet.';
let reading = null;
let readAt = 0;

/** The settings, repaired in place so a screen's reference stays the live one. */
export function artSettings() {
    const settings = getSettings();
    if (!settings.combatArt || typeof settings.combatArt !== 'object' || Array.isArray(settings.combatArt)) settings.combatArt = {};
    Object.assign(settings.combatArt, normalizeArtSettings(settings.combatArt));
    return settings.combatArt;
}

export function saveArtSettings() {
    artSettings();
    saveSettings();
}

export const artIndex = () => index;
export const artFiles = () => indexFiles;
export const artIgnored = () => ignoredFiles;
export const artStatus = () => status;

/**
 * The ability, action and weapon names of the active world: with them, pictures saved as WHO_WHAT (through SillyTavern's
 * own save, which turns dots into underscores) are read too.
 */
export function knownNames() {
    const out = [];
    try {
        const type = activeCombatType();
        for (const a of type?.abilities || []) out.push(a.label, a.id);
        for (const a of type?.actions || []) out.push(a.label, a.key);
        for (const i of armoury(type?.id) || []) out.push(i.name);
    } catch { /* no world picked */ }
    return out.filter(Boolean);
}

/** Reads the folder's file list (one request). Kept for a minute unless forced; a second call waits for the first. */
export function loadArtIndex(force = false) {
    if (reading) return reading;
    if (!force && readAt && Date.now() - readAt < 60000) return Promise.resolve(index);
    reading = (async () => {
        try {
            // Listing makes the folder, so a folder that is not there yet is not asked about: it appears with the first picture.
            const there = folderExists(ART_FOLDER, await existingImageFolders());
            const response = there ? await fetch('/api/images/list', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({ folder: ART_FOLDER, sortField: 'name', sortOrder: 'asc' }),
            }) : null;
            const files = response?.ok ? await response.json() : [];
            const built = buildArtIndex(Array.isArray(files) ? files : [], undefined, knownNames());
            index = built.index;
            // Then the art of a Content Kit download, for moments that have no picture of yours. It is not in the lists you can delete from.
            await readKitPacks();
            for (const p of kitPacks()['combat-art']) {
                for (const [key, list] of buildArtIndex(p.files, kitPackUrl(p.path), knownNames()).index) if (!index.has(key)) index.set(key, list);
            }
            indexFiles = built.files;
            ignoredFiles = built.ignored;
            status = indexFiles.length
                ? `${indexFiles.length} picture${indexFiles.length === 1 ? '' : 's'} in user/images/${ART_FOLDER}/.`
                : `No pictures in user/images/${ART_FOLDER}/ yet.`;
        } catch (err) {
            index = new Map();
            indexFiles = [];
            ignoredFiles = [];
            status = `Could not read user/images/${ART_FOLDER}/ (${err.message || err}).`;
            debugLog('Combat art folder not read', err);
        } finally {
            readAt = Date.now();
            reading = null;
        }
        return index;
    })();
    return reading;
}

/* ---- sounds ------------------------------------------------------------------------- */

/** The sound maps a cut-in may play from: the one picked under Sound effects, then the Content Kit's. */
function kitMapUrls() {
    return kitSoundPacks().map(p => kitAssetUrl(`${p}/map.json`));
}

/** Every sound a cut-in can play: name -> { map, group, description }. */
export async function availableSounds() {
    const out = new Map();
    await readKitPacks();
    try { await loadSoundMap(); } catch { /* no main map */ }
    const add = (parsed, url) => {
        for (const s of parsed?.sounds?.values?.() || []) {
            if (s.loop || out.has(s.key)) continue;
            out.set(s.key, { map: url, group: s.group || parsed.name || '', description: s.description || '' });
        }
    };
    add(loadedMap(), effectiveMapUrl());
    for (const url of kitMapUrls()) {
        try { add(await loadMapAt(url), url); } catch { /* missing map */ }
    }
    return out;
}

let soundCache = null;
let soundCacheAt = 0;
export async function soundsNow() {
    if (!soundCache || Date.now() - soundCacheAt > 60000) {
        soundCache = await availableSounds();
        soundCacheAt = Date.now();
    }
    return soundCache;
}

/** The tag combat art plays its sounds under, so Stop ends them and no other sound. */
const ART_SOUND_TAG = 'combat-art';

async function playCueSound(name) {
    if (!name) return false;
    const epoch = artEpoch;
    const sounds = await soundsNow();
    if (epoch !== artEpoch) return false;   // stopped while the sounds were being read
    const where = sounds.get(name);
    if (!where) return false;
    try { return await playSound(name, { mapUrl: where.map, tag: ART_SOUND_TAG }); } catch (err) { debugLog('Combat art sound failed', err); return false; }
}

/** Plays one sound by name, for the settings view. False when no map has it or the browser refused. */
export function previewSound(name) {
    return playCueSound(name);
}

/* ---- pictures that were replaced -------------------------------------------------- */

/** A replaced picture keeps its name, so its address gets a mark the browser has not cached. */
const changed = new Map();

/** Marks a picture's address as changed (it was replaced): the next showing loads it afresh. */
export function noteChanged(url) {
    changed.set(url, Date.now());
    loaded.delete(url);
}

/** The address to show a picture at: with a fresh mark when it was replaced this session. */
export function shownUrl(url) {
    const at = changed.get(url);
    return at ? `${url}?v=${at}` : url;
}

/* ---- pictures ----------------------------------------------------------------------- */

const loaded = new Map();

/** Loads a picture once; resolves true when it can be shown, false when it is missing or broken. */
function preload(url, timeoutMs = 2500) {
    if (!loaded.has(url)) {
        loaded.set(url, new Promise((resolve) => {
            const img = new Image();
            // A slow picture is not a broken one: forget the answer so a later play tries again.
            const timer = setTimeout(() => { loaded.delete(url); resolve(false); }, timeoutMs);
            img.onload = () => { clearTimeout(timer); resolve(true); };
            img.onerror = () => { clearTimeout(timer); loaded.delete(url); resolve(false); };
            img.src = shownUrl(url);
        }));
    }
    return loaded.get(url);
}

/** Reads the folder and loads the pictures of these people, so their first cut-in is instant. */
export async function primeArt(names) {
    if (!artSettings().enabled) return;
    await loadArtIndex(true);
    const { look } = artSettings();
    const want = new Set([ANYONE, ...(names || [])].filter(Boolean).flatMap(n => [n, lookWho(n, look)]).map(artSlug).filter(Boolean));
    for (const f of indexFiles) if (want.has(f.who)) preload(f.url, 10000);
    soundsNow().catch(() => {});
}

/* ---- the stage -------------------------------------------------------------------- */

const queue = [];
let playingNow = false;
let stage = null;
let skip = null;

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function ensureStage() {
    if (stage?.isConnected) return stage;
    stage = el('div', 'wk-cutin');
    stage.setAttribute('aria-hidden', 'true');
    stage.addEventListener('click', () => skip?.());
    document.body.append(stage);
    return stage;
}

const wait = (ms) => new Promise(resolve => { const t = setTimeout(resolve, ms); skip = () => { clearTimeout(t); resolve(); }; });

/** Whether cut-ins are playing or waiting (a watched fight waits for them before its next turn). */
export const artBusy = () => playingNow || queue.length > 0;

/** Bumped by stopArt: a turn or picture still loading from before it is dropped, not played. */
let artEpoch = 0;

/** Stops what is playing and drops what is waiting. */
export function stopArt() {
    artEpoch++;
    queue.length = 0;
    stopSounds(ART_SOUND_TAG);   // the cut-in's sound ends with it
    skip?.();
    if (stage) stage.replaceChildren();
    stage?.classList.remove('is-on');
    // Nothing waits for a picture that will not come.
    if (!playingNow) for (const done of idleWaiters.splice(0)) done();
}

/** Shows one moment: { url, sound, kind, name, label, side }. */
async function showOne(item) {
    const epoch = artEpoch;
    if (!await preload(item.url)) return;   // a file that will not load shows nothing and plays nothing
    if (epoch !== artEpoch) return;         // stopped while it loaded
    const s = artSettings();
    const host = ensureStage();
    const ms = cueMs(item.kind, s.speed);
    host.style.setProperty('--wk-cutin-ms', `${ms}ms`);
    host.className = `wk-cutin is-on is-${item.kind} is-${item.side === 'foe' ? 'foe' : 'player'}${item.special ? ' is-special' : ''}`;
    const band = el('div', 'wk-cutin-band');
    band.append(el('div', 'wk-cutin-lines'));
    const art = el('img', 'wk-cutin-art');
    art.src = shownUrl(item.url);
    art.alt = '';
    const text = el('div', 'wk-cutin-text');
    if (item.name) text.append(el('span', 'wk-cutin-name', item.name));
    if (item.label) text.append(el('span', 'wk-cutin-label', item.label));
    host.replaceChildren(band, art, text);
    playCueSound(item.sound);
    await wait(ms);
    host.classList.remove('is-on');
    host.replaceChildren();
    await new Promise(resolve => setTimeout(resolve, 60));
}

async function run() {
    if (playingNow) return;
    playingNow = true;
    try {
        while (queue.length) await showOne(queue.shift());
    } catch (err) {
        debugLog('Combat art failed', err);
    } finally {
        playingNow = false;
        skip = null;
        if (!queue.length) for (const done of idleWaiters.splice(0)) done();
    }
}

const idleWaiters = [];
/** Resolves once nothing is playing or waiting (at once when nothing is). */
export function whenArtDone() {
    if (!artBusy()) return Promise.resolve();
    return new Promise(resolve => idleWaiters.push(resolve));
}

/**
 * Plays the cut-ins of one turn. Moments with no picture are left out, so a fight with no art shows and plays nothing.
 * @param {{ events?: object[] }} turn
 * @param {{ fighters: Record<string, object>, namesOf?: (id: string) => string[], watched?: boolean }} ctx
 */
export async function playTurnArt(turn, { fighters = {}, namesOf, watched = false } = {}) {
    const s = artSettings();
    if (!s.enabled || (watched && !s.watched) || !turn?.events?.length) return 0;
    const epoch = artEpoch;
    await loadArtIndex();
    if (!index.size) return 0;
    const sounds = s.sound ? await soundsNow() : new Map();
    if (epoch !== artEpoch) return 0;       // the fight was stopped, closed or left meanwhile
    let added = 0;
    for (const cue of cuesForTurn(turn, fighters)) {
        const f = fighters[cue.actor];
        const names = namesOf ? namesOf(cue.actor) : [f?.name];
        const match = resolveCue(index, cue, names, Math.random, s.specials, s.look);
        if (!match) continue;
        queue.push({
            url: match.url, kind: cue.kind, side: cue.side, name: f?.name || '', label: match.label || cue.label, special: Boolean(match.label),
            sound: soundForCue(cue, match, s, (n) => sounds.has(n)),
        });
        added++;
    }
    // A long backlog (a fast watched fight) keeps only the newest moments.
    if (queue.length > 8) queue.splice(0, queue.length - 8);
    run();
    return added;
}

/** Plays one picture from the settings view, with the sound a fight would give it. */
export async function previewArt(file) {
    const s = artSettings();
    const kind = Object.prototype.hasOwnProperty.call(ART_KIND_LABELS, file.what) ? file.what : 'attack';
    const cue = { kind, keys: kind === file.what ? [] : [file.what] };
    const special = (s.specials || []).find(sp => sp.who === file.who && sp.what === file.what);
    const sounds = s.sound ? await availableSounds() : new Map();
    soundCache = sounds;
    soundCacheAt = Date.now();
    queue.push({
        url: file.url, kind, side: 'player', name: file.who === ANYONE ? '' : (file.whoName || file.who),
        label: special?.name || (kind === file.what ? ART_KIND_LABELS[kind] : (file.whatName || file.what)),
        special: Boolean(special),
        sound: soundForCue(cue, { who: file.who, what: file.what }, s, (n) => sounds.has(n)),
    });
    run();
}
