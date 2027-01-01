import { normalizeDeath } from './cognition-deaths-core.js';
import { dropThoughtQuotes } from './spoken-core.js';
import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { name1 } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { aboutFor, finder } from './who.js';
import { getCurrentPersonaKey } from './status-logic.js';
import { offerDownload } from './utils.js';
import { LOG_PREFIX, PRODUCT_NAME, debugLog } from './constants.js';
import {
    isPlayerId,
    STORE_KEY, normalizeStore, makeRoster, playerId, addRecord, editRecord, removeRecord, forgetCharacter,
    setRelationshipState, restoreRelationshipState, getRecord, setRules, reconcileWithChat, applyCaps, undoOne, undoChange, undoClose, counts, nextOrder, CAPS,
    normalizeKinChange,
    mergeDuplicateRelationships, undoActivity,
} from './cognition-store-core.js';
import { addFirstMeeting, markImportant, markMeeting } from './cognition-scenes-core.js';
import { normalizeCognitionSettings } from './cognition-settings-core.js';
import { applyKnownTies } from './cognition-relations-core.js';
import { exportCognition, importCognition, describeImport } from './cognition-transfer-core.js';
import { activityRecords, viewLine, sharedCounts } from './cognition-hookup-core.js';
import { kinTiesForChat, kinForChatFile, kinForCharacterFile, mergeFamilies } from './cognition-kin.js';
import { loopsFromThreads } from './cognition-loops-core.js';
import { setEventAwareness } from './cognition-knowledge-core.js';
import { joinScene, applyJoinAnswer } from './cognition-scene-join-core.js';
import { deleteSceneParts, forgetSceneParts } from './cognition-scene-delete-core.js';
import { bumpCognitionRevision } from './cognition-rev.js';
import { noteNames, relinkPeople, repairDates } from './cognition-story-core.js';
import { storyDay } from './cognition-loops-core.js';
import { dateOfMessage, placeOfMessage } from './scene-header.js';
import { fillPlaces } from './cognition-place-core.js';
import { normalizeBackstory, setBackstoryOff, withBackstory } from './cognition-backstory-core.js';
import { dropKinKnowledge, dropKinEvent, editKinByHand } from './cognition-kin-story-core.js';
import { META_KEY as CALENDAR_KEY } from './calendar-core.js';

/**
 * WorldKit Cognition, the SillyTavern side (fork): where the store lives (this chat's metadata),
 * who the characters are, saving, and keeping the store in line with the chat when messages are
 * deleted or a branch is opened. Every rule is in the cognition-*-core.js files; this file only
 * fetches what they need and saves what they return.
 */

/** Fired whenever the open chat's Cognition changes, so an open screen and the vectors can follow. */
export const COGNITION_CHANGED_EVENT = 'worldkit-cognition-changed';

/** Fired when somebody was given a memory of an activity they shared with the player: { id, from, to, label, date, story }. */
export const ACTIVITY_SHARED_EVENT = 'worldkit-cognition-activity-shared';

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
export function cognitionRoster(messageId = null) {
    // With a message, a name shared by several cards is whoever it is there; without one, whoever this chat says.
    const f = finder();
    return makeRoster(getSettings().characters || [], { id: currentPlayerId(), name: playerName() },
        f.groups.length ? { finder: f, about: aboutFor(f, messageId) } : {});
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

/** This chat's deaths and family changes for cognition-deaths-core.js, read without replacing the store (see liveKinChanges). */
export function liveDeaths() {
    const context = getContext();
    const raw = context?.chatId ? context.chatMetadata?.[STORE_KEY]?.deaths : null;
    return { deaths: Array.isArray(raw) ? raw.map(d => normalizeDeath(d)).filter(d => d.who) : [], kinChanges: liveKinChanges() };
}

export function saveCognitionStore() {
    const store = getContext()?.chatMetadata?.[STORE_KEY];
    if (store) {
        // One relationship per pair: a persona card that is the player counts as the player.
        try {
            const n = mergeDuplicateRelationships(store, cognitionRoster().canon);
            if (n) debugLog(`Cognition: folded ${n} doubled relationships into one`);
            noteNames(store, cognitionRoster());
        } catch (err) { debugLog('Cognition: could not fold doubled relationships', err); }
        // Older memories move to the chat's memory file (cognition-archive.js); only when it cannot be
        // written do they stay here, up to the hard limit.
        const dropped = applyCaps(store, { memoryCap: CAPS.memoriesInChatAtMost });
        const n = Object.values(dropped).reduce((a, b) => a + b.length, 0);
        if (n) debugLog('Cognition: over a cap, dropped', dropped);
    }
    getContext()?.saveMetadataDebounced?.();
    bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT);
}

/**
 * This chat's store with everyone's backstory among the memories (cognition-backstory-core.js): for what is sent and searched.
 * A copy, never to be changed or saved. Null when no chat is open.
 */
export function storeWithBackstory(roster = cognitionRoster()) {
    return withBackstory(cognitionStore(), getSettings().characters, roster);
}

/** Keeps a card's backstory and tells everything that reads Cognition. */
export function saveBackstory(char, list) {
    char.backstory = normalizeBackstory(list);
    saveSettings();
    bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT);
}

/** Leaves one piece of someone's backstory out of the open chat, or takes it back in. */
export const leaveBackstoryOut = (id, off) => changeCognition(s => setBackstoryOff(s, id, off));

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
        if (!cognitionSettings().enabled || cognitionSettings().minds === false) return '';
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
        const moment = changeCognition(s => {
            addRecord(s, 'memory', made.memory);
            return addRecord(s, 'moment', made.moment);
        });
        if (moment && cognitionSettings().activityBonds) {
            eventSource.emit(ACTIVITY_SHARED_EVENT, { id: moment.id, from: moment.from, to: moment.to, label, date, story: [moment.text, ...made.memory.quotes.map(q => `${q.speaker}: "${q.text}"`)].join('\n') });
        }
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
/** A secret of its own: the event, with whoever keeps it knowing it. */
export function addSecretByHand({ owners = [], ...rest }, fallback = '') {
    const ev = addByHand('event', { ...rest, secret: { owners: owners.length ? owners : [fallback].filter(Boolean) } });
    for (const id of (ev?.secret?.owners || []).filter(x => !isPlayerId(x))) addByHand('knowledge', { holder: id, event_id: ev.id, awareness: 'full', method: 'participant', confidence: 100 });
    return ev;
}
export const editByHand = (kind, id, patch) => changeCognition(s => (kind === 'event' && editKinByHand(s, id, patch, editRecord)) || editRecord(s, kind, id, { ...patch, source: HAND }));
// What the family tree gave someone would come back at its next sync: it is taken from them for good.
export const removeByHand = (kind, id) => changeCognition(s => (kind === 'knowledge' && dropKinKnowledge(s, id)) || (kind === 'event' && dropKinEvent(s, id)) || removeRecord(s, kind, id));
export const forgetByHand = (charId) => changeCognition(s => forgetCharacter(s, charId));
/** A scene marked important, or the mark taken off (Jessica, Jan 1). */
export const markImportantByHand = (sceneKey, on) => changeCognition(s => markImportant(s, sceneKey, on));
/** A scene marked as where two people first met, or the mark taken off. */
export const markMeetingByHand = (sceneKey, a, b, on) => changeCognition(s => markMeeting(s, sceneKey, a, b, on));
/** "Add how they first met": a scene of its own for two people whose first meeting is not in the story. */
export const addFirstMeetingByHand = (raw) => changeCognition(s => addFirstMeeting(s, { ...raw, source: HAND }));

/**
 * Sets who knew of an event, by hand: `changes` is [{ id, state, part, from }]. With `dropMemories`,
 * the memories of it held by someone who did not know of it go too.
 */
export function setEventAwarenessByHand(eventId, changes, { dropMemories = false } = {}) {
    const roster = cognitionRoster();
    return changeCognition((s) => {
        for (const c of changes || []) {
            // A persona card that is the player is the same person: it is set under the player's ID.
            const id = roster.canon(c.id);
            const aliases = [...roster.merged].filter(([, to]) => to === id).map(([card]) => card);
            for (const a of aliases) {
                const gone = setEventAwareness(s, eventId, a, { state: 'none', source: HAND });
                if (dropMemories && (c.state === 'unaware' || c.state === 'none')) for (const m of gone.memories) removeRecord(s, 'memory', m);
            }
            const out = setEventAwareness(s, eventId, id, { state: c.state, part: c.part, from: roster.canon(c.from), name: roster.nameOf(id), source: HAND });
            if (dropMemories) for (const m of out.memories) removeRecord(s, 'memory', m);
        }
    });
}
/**
 * Adds someone to every event of a scene by hand (the + of Minds' "In this scene"), as one change. A persona card that is the player is set
 * under the player's ID. Someone who knew nothing keeps no memory of these events.
 * @param {{ id: string, state: string, part?: string, from?: string }} who
 */
export function addToSceneByHand(eventIds, { id, state = 'took_part', part = '', from = '' }) {
    const roster = cognitionRoster();
    const who = roster.canon(id);
    if (!who) return null;
    return changeCognition((s) => {
        for (const card of [...roster.merged].filter(([, to]) => to === who).map(([c]) => c)) joinScene(s, eventIds, card, { state: 'none', source: HAND });
        const out = joinScene(s, eventIds, who, { state, part, from: roster.canon(from), name: roster.nameOf(who), source: HAND });
        if (state === 'unaware') for (const m of out.memories) removeRecord(s, 'memory', m);
        return { ...out, id: who };
    });
}

/** Keeps what Cognition read of a scene for one person (readSceneFor in cognition-extract.js). */
export const keepSceneSide = (answer, ctx) => changeCognition(s => applyJoinAnswer(s, answer, { ...ctx, source: HAND }));

/** Deletes a scene's events, memories, knowledge, moments and loops, by the IDs sceneDeleteParts gave (cognition-scene-delete-core.js). */
export const deleteSceneByHand = (partIds) => changeCognition(s => deleteSceneParts(s, partIds));
/** Clears scenes from one person's mind: their memories, knowledge and moments of them (cognition-scene-delete-core.js#forgetParts). */
export const forgetScenesByHand = (partIds) => changeCognition(s => forgetSceneParts(s, partIds));

export const undoRecord = (kind, id) => changeCognition(s => undoOne(s, kind, id));
export const undoRelationshipChange = (key, relId) => changeCognition(s => undoChange(s, key, relId));
/** Takes back what one activity did to a view, and nothing else. */
export const undoActivityBond = (key) => changeCognition(s => undoActivity(s, key));
export const undoLoopClose = (key, loopId) => changeCognition(s => undoClose(s, key, loopId));
/** Settles a loop by hand (kept, broken, dropped or expired), or opens it again with how 'open'. */
/** Keeps a maybe-stale loop open, counting its quiet messages again from messageId. */
export function keepLoopOpen(loopId, messageId) {
    return changeCognition((s) => {
        const loop = getRecord(s, 'loop', loopId);
        if (!loop || !Number.isInteger(messageId)) return null;
        loop.seen_msg = Math.max(loop.seen_msg ?? -1, messageId);
        return loop;
    });
}

export function settleLoopByHand(loopId, how, why = '') {
    return changeCognition((s) => {
        const loop = getRecord(s, 'loop', loopId);
        if (!loop) return null;
        if (how === 'open') Object.assign(loop, { status: 'open', why: '', closed_order: 0, touched: nextOrder(s) });
        else Object.assign(loop, { status: how, why: String(why || '').trim().slice(0, 160), closed_order: nextOrder(s) });
        loop.source = { type: 'hand' };
        return loop;
    });
}

/** Sets one direction's words by hand. A fix by hand is kept as a moment too, so the history shows it. */
export function setRelationshipByHand(from, to, state, { asMoment = '' } = {}) {
    // The one ID each person goes by, so a pair set by hand never becomes a second copy.
    const canon = cognitionRoster().canon || ((id) => id);
    from = canon(from) || from;
    to = canon(to) || to;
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
    // archived: older memories kept in the chat's memory file (cognition-archive.js).
    return store ? { ...counts(store), archived: store.archive.index.length } : null;
}

/* ---- files --------------------------------------------------------------------------- */

const fileSlug = (s) => String(s || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all';

/**
 * Saves this chat's Cognition as a file: the whole chat, one character, or one memory.
 * archived: whole memories from the chat's memory file (cognition-archive.js), to go in with the rest.
 * @returns {number} How many records the file holds.
 */
export function exportCognitionFile({ character = '', memoryId = '', archived = [] } = {}) {
    const live = cognitionStore();
    if (!live) throw new Error('Open a chat first.');
    const store = archived.length ? { ...live, memories: live.memories.concat(archived) } : live;
    const roster = cognitionRoster();
    const data = exportCognition(store, roster, { character, memoryId });
    // The trees, circles and conflicts go with it, by name, so another install can take them in.
    if (!memoryId) {
        let families = {};
        try {
            const card = character && (getSettings().characters || []).find(c => String(c?.id) === String(character));
            families = character ? (card ? kinForCharacterFile([card]) : {}) : kinForChatFile();
        } catch (err) { debugLog('Cognition export: families left out', err); }
        if (Object.keys(families).length) data.families = families;
    }
    const kin = Object.values(data.families || {}).reduce((a, f) => a + (f.circles?.length || 0) + (f.parents?.length || 0) + (f.partners?.length || 0), 0);
    const n = data.events.length + data.knowledge.length + data.memories.length + data.relationships.length + data.moments.length
        + (data.loops?.length || 0) + (data.kinChanges?.length || 0) + (data.standing?.length || 0) + (data.standingBase?.length || 0) + (data.reputation?.length || 0) + (data.reputationBase?.length || 0) + (data.deaths?.length || 0) + kin;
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
    if (!result.ok) return { ...result, message: describeImport(result) };
    // A file's trees, circles and conflicts are laid over canon: what is missing is added, nothing
    // here is changed or removed, in either mode (canon is every story's, not this chat's).
    let kin = null;
    if (data.families && typeof data.families === 'object') {
        try { kin = mergeFamilies(data.families); } catch (err) { debugLog('Cognition import: families left out', err); }
        if (kin && (kin.changed || kin.people || kin.links || kin.circles || kin.conflicts)) saveSettings();
    }
    saveCognitionStore();
    const words = familiesWords(kin);
    const base = describeImport(result);
    return { ...result, families: kin, message: words && base.startsWith('Nothing new to add.') ? `${base.replace('Nothing new to add.', '').trim()} ${words}`.trim() : `${base} ${words}`.trim() };
}

/** What an import added to the trees and circles, as words after the rest. */
function familiesWords(kin) {
    if (!kin) return '';
    const parts = [];
    if (kin.people) parts.push(`${kin.people} ${kin.people === 1 ? 'person' : 'people'}`);
    if (kin.links) parts.push(`${kin.links} family ${kin.links === 1 ? 'link' : 'links'}`);
    if (kin.circles) parts.push(`${kin.circles} ${kin.circles === 1 ? 'circle' : 'circles'}`);
    if (kin.conflicts) parts.push(`${kin.conflicts} ${kin.conflicts === 1 ? 'conflict' : 'conflicts'}`);
    return parts.length ? `Families and circles: added ${parts.join(', ')}.` : '';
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
    let found = 0;
    let dated = 0;
    let placed = 0;
    let unsaid = 0;
    // The one-time repairs mark the store when they have run. That mark is saved too, also when they found nothing to put right,
    // or they run again each time the chat opens.
    const runs = () => [store.datesFixed, store.redatesChecked, store.placesFilled, store.quotesSpoken].map(Boolean).join();
    const ranBefore = runs();
    try {
        // A chat brought over from another install: its people's cards have other IDs here, so they are matched by name.
        const roster = cognitionRoster();
        if (roster.people.some(p => !p.player)) {
            const scene = Object.fromEntries((meta.sillynpc_scene?.present || []).filter(p => p?.id && p.name).map(p => [String(p.id), String(p.name)]));
            const r = relinkPeople(store, roster, scene);
            found = r.moved.size;
            if (r.lost.length) console.warn(LOG_PREFIX, `Cognition: ${r.lost.length} people in this chat have no card here, so what they remember is kept but not sent.`);
            if (found) toastr.info(`Cognition found ${found} ${found > 1 ? 'people' : 'person'} of this chat again by name.`, PRODUCT_NAME);
        }
        if (!store.datesFixed) { dated = repairDates(store, id => dateOfMessage(context.chat, id, { own: true, days: meta[CALENDAR_KEY]?.days })); store.datesFixed = true; }
        // Setting the calendar a day forward used to move along entries from messages that were really on the old day, long before the
        // calendar was on. Once, those get the day of their own message back; what the calendar dated on the wrong day stays moved.
        const days = meta[CALENDAR_KEY]?.days;
        if (!store.redatesChecked && Array.isArray(days) && days.length) {
            const moved = new Set(days.map(d => storyDay(d.now)).filter(Boolean));
            dated += repairDates(store, id => dateOfMessage(context.chat, id, { own: true, days }), date => moved.has(storyDay(date)));
            store.redatesChecked = true;
        }
        // What was kept before a reading took its place from the scene header gets it now, once (Jessica, Dec 30).
        if (!store.placesFilled) { placed = fillPlaces(store, id => placeOfMessage(context.chat, id)); store.placesFilled = true; }
        // A thought is never a quote (Jessica, Dec 31): what was kept as one before goes, once.
        if (!store.quotesSpoken) { unsaid = dropThoughtQuotes(store, id => (typeof context.chat?.[id]?.mes === 'string' ? context.chat[id].mes : null)); store.quotesSpoken = true; }
        noteNames(store, roster);
    } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not match this chat\'s people or dates', err); }
    let folded = 0;
    try { folded = mergeDuplicateRelationships(store, cognitionRoster().canon); } catch { /* no roster yet */ }
    const marked = runs() !== ranBefore;
    if (moved || reverted || folded || found || dated || placed || unsaid || marked) {
        debugLog('Cognition: lined up with the chat', { moved, reverted, found, dated, placed, unsaid, marked });
        saveCognitionStore();
    }
}

/* ---- from Threads ---------------------------------------------------------------------- */

/** Where Threads kept a chat's threads, and where it kept them before that. Read here, never changed. */
const THREADS_KEY = 'sillynpc_threads';

/**
 * Moves this chat's threads into Cognition as open loops, once per chat. The old threads stay in
 * the chat file as they are, so nothing is lost if you go back to an older WorldKit.
 * @returns {number} How many loops were added.
 */
export function moveThreadsIn() {
    const context = getContext();
    const meta = context?.chatMetadata;
    if (!meta || !context.chatId) return 0;
    const old = meta[THREADS_KEY]?.threads ?? meta.sillynpc_status_state?.threads;
    const raw = meta[STORE_KEY];
    if (raw?.threadsMoved) return 0;
    if (!Array.isArray(old) || !old.length) {
        if (raw) raw.threadsMoved = true;
        return 0;
    }
    const roster = cognitionRoster();
    return changeCognition((s) => {
        const loops = loopsFromThreads({ threads: old }, roster.idOf, s.order || 0);
        for (const l of loops) {
            if (s.loops.some(x => x.kind === l.kind && x.text.toLowerCase() === l.text.toLowerCase())) continue;
            addRecord(s, 'loop', l, { keepOrder: true });
        }
        s.threadsMoved = true;
        return loops.length;
    }) || 0;
}

export function initCognition() {
    eventSource.on(event_types.CHAT_CHANGED, () => {
        try { reconcile(); } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not line up with this chat', err); }
        try {
            const n = moveThreadsIn();
            if (n) debugLog(`Cognition: moved ${n} threads in as open loops`);
        } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not move this chat\'s threads in', err); }
        bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT);
    });
    eventSource.on(event_types.MESSAGE_DELETED, () => {
        try { reconcile(); } catch (err) { console.warn(LOG_PREFIX, 'Cognition could not follow a delete', err); }
    });
}
