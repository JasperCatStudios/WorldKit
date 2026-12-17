import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { name1 } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { getCurrentPersonaKey } from './status-logic.js';
import { offerDownload } from './utils.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import {
    STORE_KEY, normalizeStore, makeRoster, playerId, addRecord, editRecord, removeRecord, forgetCharacter,
    setRelationshipState, restoreRelationshipState, getRecord, setRules, reconcileWithChat, applyCaps, undoOne, undoChange, counts,
    normalizeKinChange,
} from './cognition-store-core.js';
import { normalizeCognitionSettings } from './cognition-settings-core.js';
import { applyKnownTies } from './cognition-relations-core.js';
import { exportCognition, importCognition, describeImport } from './cognition-transfer-core.js';
import { activityRecords, viewLine, sharedCounts } from './cognition-hookup-core.js';
import { kinTiesForChat } from './cognition-kin.js';

/**
 * WorldKit Cognition, the SillyTavern side (fork): where the store lives (this chat's metadata),
 * who the characters are, saving, and keeping the store in line with the chat when messages are
 * deleted or a branch is opened. Every rule is in the cognition-*-core.js files; this file only
 * fetches what they need and saves what they return.
 */

/** Fired whenever the open chat's Cognition changes, so an open screen and the vectors can follow. */
export const COGNITION_CHANGED_EVENT = 'worldkit-cognition-changed';

/* ---- settings ------------------------------------------------------------------------ */

export function cognitionSettings() {
    const settings = getSettings();
    settings.cognition = normalizeCognitionSettings(settings.cognition);
    return settings.cognition;
}

export function saveCognitionSettings() {
    cognitionSettings();
    saveSettings();
}

/* ---- people -------------------------------------------------------------------------- */

export function playerName() {
    return String(name1 || getContext()?.name1 || 'the player');
}

/** The player's reserved ID in this chat: one per persona. */
export function currentPlayerId() {
    let key = '';
    try { key = getCurrentPersonaKey(); } catch { /* no persona yet */ }
    return playerId(key || playerName());
}

/**
 * Everyone Cognition can name: every WorldKit character (records stay when someone leaves the
 * cast), and the player.
 */
export function cognitionRoster() {
    return makeRoster(getSettings().characters || [], { id: currentPlayerId(), name: playerName() });
}

/** The characters of this chat's cast, for pickers. */
export function castCharacters() {
    return getActiveCharacters().filter(c => c?.id && c.name);
}

/* ---- the store ----------------------------------------------------------------------- */

/** This chat's Cognition store, or null when no chat is open. */
export function cognitionStore() {
    const context = getContext();
    const meta = context?.chatMetadata;
    if (!meta || !context.chatId) return null;
    const store = normalizeStore(meta[STORE_KEY]);
    meta[STORE_KEY] = store;
    return store;
}

/**
 * This chat's story changes to family trees and circles, read without replacing the store.
 * cognitionStore() puts a repaired copy in place each call, so code that runs while a change holds
 * the store (changeCognition) reads through this instead.
 */
export function liveKinChanges() {
    const context = getContext();
    const raw = context?.chatId ? context.chatMetadata?.[STORE_KEY]?.kinChanges : null;
    return Array.isArray(raw) ? raw.map(c => normalizeKinChange(c)) : [];
}

export function saveCognitionStore() {
    const store = getContext()?.chatMetadata?.[STORE_KEY];
    if (store) {
        const dropped = applyCaps(store);
        const n = Object.values(dropped).reduce((a, b) => a + b.length, 0);
        if (n) debugLog('Cognition: over a cap, dropped', dropped);
    }
    getContext()?.saveMetadataDebounced?.();
    eventSource.emit(COGNITION_CHANGED_EVENT);
}

/** Runs a change against the store and saves. Returns what the change returns, or null with no chat. */
export function changeCognition(change) {
    const store = cognitionStore();
    if (!store) return null;
    const result = change(store);
    saveCognitionStore();
    return result;
}

/* ---- what the rest of WorldKit reads and leaves --------------------------------------- */

/**
 * A finished activity: the partner's memory of it and a moment toward the player, once per
 * partner per in-story day, while Cognition is on. Returns a line for the result panel, or ''.
 */
export function recordActivity({ partner, label, grade, date = '', day, lines = [] }) {
    try {
        if (!cognitionSettings().enabled) return '';
        const roster = cognitionRoster();
        const holderId = roster.idOf(partner);
        if (!holderId || roster.get(holderId)?.player) return '';
        const store = cognitionStore();
        if (!store) return '';
        const made = activityRecords(store, {
            holderId, holderName: roster.nameOf(holderId), playerId: currentPlayerId(), playerName: playerName(),
            label, grade, date, day, lines,
        });
        if (!made) return '';
        changeCognition(s => {
            addRecord(s, 'memory', made.memory);
            addRecord(s, 'moment', made.moment);
        });
        return `${roster.nameOf(holderId)} will remember this.`;
    } catch (err) {
        debugLog('Cognition: could not keep the activity', err);
        return '';
    }
}

/** How a character (by name) sees the player, in one line, or '' when nothing is recorded. */
export function viewOfPlayer(name) {
    try {
        const store = cognitionStore();
        if (!store) return '';
        const roster = cognitionRoster();
        const id = roster.idOf(name);
        return id ? viewLine(store, roster, id, currentPlayerId()) : '';
    } catch { return ''; }
}

/** Moments each person has shared with the player in this chat, by lower-case name. */
export function sharedWithPlayer() {
    try {
        const store = cognitionStore();
        return store ? sharedCounts(store, cognitionRoster(), currentPlayerId()) : new Map();
    } catch { return new Map(); }
}

/* ---- edits by hand ------------------------------------------------------------------- */

const HAND = { type: 'hand' };

export const addByHand = (kind, raw) => changeCognition(s => addRecord(s, kind, { ...raw, source: HAND }));
export const editByHand = (kind, id, patch) => changeCognition(s => editRecord(s, kind, id, { ...patch, source: HAND }));
export const removeByHand = (kind, id) => changeCognition(s => removeRecord(s, kind, id));
export const forgetByHand = (charId) => changeCognition(s => forgetCharacter(s, charId));
export const undoRecord = (kind, id) => changeCognition(s => undoOne(s, kind, id));
export const undoRelationshipChange = (key, relId) => changeCognition(s => undoChange(s, key, relId));

/** Sets one direction's words by hand. A fix by hand is kept as a moment too, so the history shows it. */
export function setRelationshipByHand(from, to, state, { asMoment = '' } = {}) {
    return changeCognition(s => {
        const { rel } = setRelationshipState(s, from, to, state, { source: HAND });
        if (asMoment) addRecord(s, 'moment', { from, to, text: asMoment, stance_tags: rel.stance_tags, pinned: true, source: HAND });
        return rel;
    });
}

export const setRulesByHand = (relId, patch) => changeCognition(s => setRules(s, relId, patch));

/** Puts one side of a relationship back to the state it had before its last change. */
export function putBackRelationship(relId) {
    return changeCognition((s) => {
        const rel = getRecord(s, 'relationship', relId);
        const before = rel?.history?.[rel.history.length - 1];
        return before ? restoreRelationshipState(s, relId, before) : false;
    });
}

/** Starts every pair of this chat's cast that has a known tie and no relationship yet. */
export function applyTiesToCast() {
    const roster = cognitionRoster();
    const only = new Set([...castCharacters().map(c => c.id), currentPlayerId()]);
    return changeCognition(s => applyKnownTies(s, getSettings().characters || [], roster, { only, extra: kinTiesForChat() })) || [];
}

export function cognitionCounts() {
    const store = cognitionStore();
    return store ? counts(store) : null;
}

/* ---- files --------------------------------------------------------------------------- */

const fileSlug = (s) => String(s || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all';

/**
 * Saves this chat's Cognition as a file: the whole chat, one character, or one memory.
 * @returns {number} How many records the file holds.
 */
export function exportCognitionFile({ character = '', memoryId = '' } = {}) {
    const store = cognitionStore();
    if (!store) throw new Error('Open a chat first.');
    const roster = cognitionRoster();
    const data = exportCognition(store, roster, { character, memoryId });
    const n = data.events.length + data.knowledge.length + data.memories.length + data.relationships.length + data.moments.length;
    if (!n) return 0;
    const who = memoryId ? 'memory' : character ? roster.nameOf(character) || 'character' : 'chat';
    offerDownload(data, `worldkit-cognition-${fileSlug(who)}-${new Date().toISOString().slice(0, 10)}.json`);
    return n;
}

/** Adds a Cognition file's text to this chat. */
export function importCognitionText(text, mode = 'merge') {
    const store = cognitionStore();
    if (!store) throw new Error('Open a chat first.');
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'That file is not JSON.', message: 'That file is not JSON.' }; }
    const result = importCognition(store, data, cognitionRoster(), { mode });
    if (result.ok) saveCognitionStore();
    return { ...result, message: describeImport(result) };
}

/** Asks for a file and imports it. Resolves with the result, or null when none was picked. */
export function importCognitionFile(mode = 'merge') {
    return new Promise((resolve, reject) => {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.json,application/json';
        picker.onchange = async () => {
            const file = picker.files?.[0];
            if (!file) { resolve(null); return; }
            try { resolve(importCognitionText(await file.text(), mode)); } catch (err) { reject(err); }
        };
        picker.click();
    });
}

/* ---- keeping the store in line with the chat --------------------------------------------- */

/**
 * After a delete, or when a chat (or a branch of one) opens: every read is matched to its message
 * by send date. A read whose message moved follows it; one whose message is gone (deleted, or
 * past a branch point) is taken back.
 */
function reconcile() {
    const context = getContext();
    const meta = context?.chatMetadata;
    if (!meta?.[STORE_KEY] || !context.chatId) return;
    const store = cognitionStore();
    const { moved, reverted } = reconcileWithChat(store, context.chat || []);
    if (moved || reverted) {
        debugLog('Cognition: lined up with the chat', { moved, reverted });
        saveCognitionStore();
    }
}

export function initCognition() {
    eventSource.on(event_types.CHAT_CHANGED, () => {
        try { reconcile(); } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not line up with this chat', err); }
        eventSource.emit(COGNITION_CHANGED_EVENT);
    });
    eventSource.on(event_types.MESSAGE_DELETED, () => {
        try { reconcile(); } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not follow a delete', err); }
    });
}
