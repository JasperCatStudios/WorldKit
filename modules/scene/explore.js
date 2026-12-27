import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../../script.js';
import { eventSource, event_types } from '../../../../../events.js';
import { getContext } from '../../../../../extensions.js';
import { forStory } from '../../src/who.js';
import { ensureButtonRow } from '../../src/floating-buttons.js';
import { getSettings } from '../../src/settings.js';
import { sceneSettings } from '../../src/scene-state.js';
import { debugLog } from '../../src/constants.js';
import { onSwipe } from '../../src/swipe-settle.js';
import { placeWritingPrompt } from '../../src/prompt-slot.js';
import { exploreTracksPlaces, lastPlaces, placesNote } from '../../src/npc-locations-core.js';

/**
 * Explore, inside the Scene module (fork): walking on top-down maps of the Scene's places, in a panel beside the chat (a
 * sheet on a phone). This file is the light part that is always loaded while the Scene module is: the floating button,
 * and the notes that tell the story where the player went and who they went up to. The map itself (explore-dock.js) is
 * loaded the first time it is opened, so a fault there takes nothing else with it.
 *
 * Off by default: it needs the Scene module and its Explore switch.
 */

const BUTTON_ID = 'worldkit-explore-btn';
const NOTE_KEY = 'worldkit_explore';

let dock = null;
let loading = null;

/** Whether Explore may be used now: the extension, the Scene module and its Explore switch all on. */
export function exploreOn() {
    try {
        const s = sceneSettings();
        return getSettings().enabled !== false && s.enabled && s.explore.enabled;
    } catch { return false; }
}

async function dockModule() {
    if (dock) return dock;
    loading ||= import('./explore-dock.js').then((m) => { dock = m; return m; }).finally(() => { loading = null; });
    return loading;
}

/** Opens the map beside the chat, or closes it when it is open. */
export async function toggleExplore() {
    if (!exploreOn()) return;
    try { (await dockModule()).toggleDock(); } catch (err) {
        console.error('[Worldkit] Explore failed to open', err);
        try { toastr.error(`Explore could not open: ${err?.message || err}`, 'Worldkit'); } catch { /* no toastr */ }
    }
}

/** Opens the map (used by the Activities tile). */
export async function openExplore() {
    if (!exploreOn()) return false;
    try { (await dockModule()).openDock(); return true; } catch (err) { console.error('[Worldkit] Explore failed to open', err); return false; }
}

/** Opens the map on a place somebody asked to meet at (a pin in a phone text). False when Explore is off or the map failed. */
export async function openExploreAt(placeId, who = '') {
    if (!exploreOn()) return false;
    try { (await dockModule()).openDockAt(placeId, who); return true; } catch (err) { console.error('[Worldkit] Explore failed to open', err); return false; }
}

/** Shows the floating button while Explore is on, and closes the map when it is switched off. */
export function syncExplore() {
    const on = exploreOn();
    let btn = document.getElementById(BUTTON_ID);
    if (on && !btn) {
        btn = document.createElement('button');
        btn.id = BUTTON_ID;
        btn.type = 'button';
        btn.className = 'rpg-floating-btn wk-explore-btn';
        btn.title = 'Explore';
        btn.setAttribute('aria-label', 'Explore the map of this place');
        btn.innerHTML = '<i class="fa-solid fa-compass"></i>';
        btn.addEventListener('click', () => { void toggleExplore(); });
        ensureButtonRow().append(btn);
    }
    if (!on && btn) btn.remove();
    if (!on && dock?.isDockOpen()) dock.closeDock();
    else if (dock?.isDockOpen()) dock.refreshDock();
}

/* ------------------------------------------------------------------ telling the story */

let note = '';
let noteChat = '';
let about = '';
// The chat has not seen the player go: without the last part the story carries on where it was, or has them set out again.
const told = () => (note ? `[Explore: ${note}${about ? ` ${about}` : ''} This was played on a map outside the chat, after the last message, and it is done: write it as having happened, and do not have anybody walk there again.]` : '');

function place(text) {
    try { setExtensionPrompt(NOTE_KEY, forStory(text), extension_prompt_types.IN_CHAT, 0, false, extension_prompt_roles.SYSTEM); } catch (err) { debugLog('Explore note not placed', err); }
}

/**
 * Tells the story, with the next reply, something that happened on the map: "{{user}} walked from the Courtyard to the
 * Blue Lions classroom". `there` is what is said of the place they came to; only the last one counts ('' when there is nothing to
 * say of it). Notes pile up until a reply has been written with them, then they are gone.
 */
export function tellStory(text, there = null) {
    const chat = String(getContext()?.chatId ?? '');
    if (noteChat !== chat) { note = ''; about = ''; }
    noteChat = chat;
    note = [note, String(text || '').trim()].filter(Boolean).join(' ').slice(-1200);
    if (there !== null) about = there;
    place(told());
}

/** What the story will be told with the next reply, for the map's card. */
export const pendingNote = () => note;

/** Forgets what the story was to be told. */
export function clearNote() { note = ''; about = ''; place(''); }

/* ------------------------------------------------------------------ where people are */

const PLACES_PROMPT = 'worldkit-explore-places';
let tracker = null;
/** Reads where people are after a reply (explore-track.js, loaded the first time). Only while Explore and its tracking are on. */
function track(messageId, force = false) {
    if (!exploreTracksPlaces(getSettings())) return;
    tracker ||= import('./explore-track.js');
    tracker.then(m => m.trackPlaces(Number(messageId), { force })).catch(err => console.warn('[Worldkit] Explore tracking failed', err));
}

/**
 * Tells the story model the last known places, as Internal States told it its locations (it leaves them out while this runs).
 * A swipe or a regenerate is writing the last reply again: what was read for it is not "last known".
 */
export function applyPlacesPrompt(type = '') {
    const text = exploreTracksPlaces(getSettings()) ? placesNote(lastPlaces(getContext()?.chat || [], lastEnd(type))) : '';
    placePlaces(text);
    return text;
}
function lastEnd(type) {
    const chat = getContext()?.chat || [];
    return (type === 'regenerate' || type === 'swipe') && chat.length && !chat[chat.length - 1]?.is_user ? chat.length - 1 : chat.length;
}
function placePlaces(text) {
    try { placeWritingPrompt(PLACES_PROMPT, forStory(text), { depth: Number(getSettings().internalStatesInjectDepth ?? 1), name: 'Worldkit - Explore, where people are' }); } catch (err) { debugLog('Explore places prompt not placed', err); }
}

/**
 * The same with the starting places of the profiles (start-place-core.js), when anybody has one: they need the maps, which are read
 * from files. SillyTavern waits for this before it puts the prompt together. When the maps cannot be read, what was placed stands.
 */
export async function applyStartPlaces(type = '') {
    if (!exploreTracksPlaces(getSettings()) || !(getSettings().characters || []).some(c => c?.startPlace)) return;
    try {
        tracker ||= import('./explore-track.js');
        const text = await (await tracker).storyPlaces(lastEnd(type));
        // Switched off, or another chat, while the maps were read.
        if (text === null || !exploreTracksPlaces(getSettings())) return;
        placePlaces(text);
    } catch (err) { console.warn('[Worldkit] Explore could not tell the story where people start', err); }
}

let attached = false;
export function initExplore() {
    syncExplore();
    if (attached) return;
    attached = true;
    // A background request (a summary, the expression classifier) or your own impersonated line is not told; the story reply is.
    eventSource.on(event_types.GENERATION_STARTED, (type, _o, dryRun) => {
        place(note && type !== 'quiet' && type !== 'impersonate' ? told() : '');
        if (dryRun) return undefined;
        applyPlacesPrompt(type);
        return applyStartPlaces(type);
    });
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => track(messageId, type === 'continue' || type === 'appendFinal'));
    onSwipe((messageId, how) => { if (how !== 'writing') track(messageId); });
    eventSource.on(event_types.MESSAGE_RECEIVED, (_id, type) => { if (type !== 'quiet' && note) clearNote(); });
    eventSource.on(event_types.CHAT_CHANGED, () => { clearNote(); if (dock?.isDockOpen()) dock.refreshDock(); });
}
