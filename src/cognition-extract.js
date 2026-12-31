import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { substituteParams } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { buildMarkerRegex, getMarkerPair } from './speaker-marker.js';
import { requestOnConnection, requestOnProfile, profileDetails } from './connections.js';
import {
    REREAD_DEFAULTS, estimateTokens, isLocalAddress, isRemoteProfile, contextSizeOf, runsOf, planBatches, replyBudget, batchSystem, buildBatchPrompt, splitBatchAnswer,
} from './cognition-reread-core.js';
import { hasReadableText, isAppNote } from './message-content.js';
import { sceneNames } from './scene-cast.js';
import { dateOfMessage, placeOfMessage } from './scene-header.js';
import { META_KEY } from './calendar-core.js';
import { calendarDateOf } from './calendar-link.js';
import { charactersMentionedIn } from './mentions.js';
import { askWho, keyedCards, tellApart, unsettledIn, WHO_CHOSEN_EVENT } from './who.js';
import { sceneClock } from '../modules/shim.js';
import { profileText } from './profile-text.js';
import { MESSAGE_RENDERED_EVENT } from './beats.js';
import { onSwipe, onSwipeDeleted, withoutSwipe } from './swipe-settle.js';
import { waitUntilIdle, isCurrentReply } from './after-reply.js';
import { hideTextCopy, showTextCopy } from './tracker-text-copy.js';
import { statesTextOf, statesTextWhenReady } from './internal-states.js';
import { DOMPurify } from '../../../../../lib.js';
import { getRegexedString, regex_placement } from '../../../regex/engine.js';
import { dressWithTheme, TRACKER_LOOK_CHANGED_EVENT } from './tracker-theme-setting.js';
import { cognitionBlockHtml, standMark } from './cognition-section-core.js';
import { LOG_PREFIX, debugLog, PRODUCT_NAME } from './constants.js';
import {
    cognitionSettings, cognitionStore, saveCognitionStore, changeCognition, cognitionRoster, currentPlayerId,
    castCharacters, COGNITION_CHANGED_EVENT, ACTIVITY_SHARED_EVENT, undoRecord, undoRelationshipChange, undoLoopClose,
} from './cognition.js';
import { addRecord, noteAdded, readKey, beginRead, revertRead, findRead, wasRead, addedByMessage, readsOfOtherSwipes, beforeMoves, noteMoves } from './cognition-store-core.js';
import { applyKnownTies, resolveTies } from './cognition-relations-core.js';
import { knownEventsTable, syncIdentities, claimLine } from './cognition-knowledge-core.js';
import {
    castTable, castTableFrom, buildLightPrompt, applyLightPass, parseJsonReply, replyWasCut, lightReplyBudget, describeBadReply,
    checkPairs, buildCheckPrompt, applyCheck, describeCheck, storyTextOf,
} from './cognition-extract-core.js';
import { whoIsThere, newestText } from './cognition-there-core.js';
import { applyKinPass, applyStandingPass, applyReputationPass, standingFromChanges, kinChangeLine } from './cognition-kin-story-core.js';
import { standingChangeLine, bandOf, scoreAfter } from './cognition-standing-core.js';
import { reputationChangeLine, reputationBand } from './cognition-reputation-core.js';
import { applyDeathPass, deathLine, deathWords } from './cognition-deaths-core.js';
import { deathsOn, chatDeaths, sceneAt, forgetFightDeaths, removeDeath } from './cognition-deaths.js';
import { kinOn, kinTiesForChat, worldOfId, chatWorld, syncKinKnowledge, forgetFightStanding, chatStandings, chatReputations, reputationOn } from './cognition-kin.js';
import { RIVALRY_REMOVED_EVENT } from './rivalry.js';
import { pathOf } from './cognition-circles-core.js';
import { openLoopsTable, touchLoops, pruneLoops, loopLine, endedLine, advanceClock, noteLoopsSeen } from './cognition-loops-core.js';
import { applyLoopPass, expireLoops } from './cognition-loops-story-core.js';
import { pronounJobs, buildRewritePrompt, applyRewrites, rewriteBudget } from './cognition-pronoun-fix-core.js';
import { namedText } from './cognition-extract-core.js';
import { genderLookup, pronounKey } from './cognition-store-core.js';
import { EXTRA_KEY, initCognitionFix, putFixesBack, removeLoop } from './cognition-fix.js';
import { formsOn, formFor, openForm } from './ui-cognition-fix.js';
import { isEditingIn, redrawWhenIdle } from './ui-edit-guard.js';
import { groupIndex, namesOf, peopleOf, peopleIn, byCharacter, byEvent, shortNames } from './cognition-group-core.js';
import { COGNITION_GROUP_EVENT, groupPicker, personFilter } from './ui-cognition-group.js';

/**
 * WorldKit Cognition: reading the story, the SillyTavern side (fork). After each reply the light
 * pass reads it on the Cognition connection; every few replies (and on demand) the relationship
 * check runs. What each pass kept shows briefly under the reply, each line with its own undo, and
 * a swipe, a regenerate or a delete takes back what that reply added. Every rule is in
 * cognition-extract-core.js.
 *
 * A pass's answer is kept on the message, per swipe, so swiping back re-applies it with no new
 * request.
 */

const PEOPLE_PER_READ = 16;

const busy = new Set();
/** Of those, the ones that still wait for the story reply to be complete: nothing is asked yet, so nothing is shown. */
const waiting = new Set();
const failures = new Map();
/** Readings that wait for the player to say which of two same-named characters is in the message, by read key. */
const unread = new Map();

/** Reading the story: Cognition on, and its minds (Story record goes on without them). */
const active = () => Boolean(getSettings().enabled && cognitionSettings().enabled && cognitionSettings().minds !== false);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function latestReplyId() {
    const chat = getContext()?.chat || [];
    for (let i = chat.length - 1; i >= 0; i--) if (!chat[i].is_user && !chat[i].is_system) return i;
    return -1;
}

function remembered(message) {
    return message?.extra?.[EXTRA_KEY]?.[String(message.swipe_id ?? 0)] ?? null;
}

function remember(message, pass, value) {
    message.extra = message.extra || {};
    message.extra[EXTRA_KEY] = message.extra[EXTRA_KEY] || {};
    const k = String(message.swipe_id ?? 0);
    message.extra[EXTRA_KEY][k] = { ...message.extra[EXTRA_KEY][k], [pass]: value };
    getContext()?.saveChat?.();
}

/** Lets go of what was read from a message. keepFixes: it is only written on, so what a person put right in it still holds. */
function forget(message, { keepFixes = false } = {}) {
    const slot = message?.extra?.[EXTRA_KEY];
    if (!slot) return;
    const k = String(message.swipe_id ?? 0);
    const fixes = keepFixes ? slot[k]?.fixes : null;
    delete slot[k];
    if (fixes) slot[k] = { fixes };
}

const speakerOfMessage = (m) => String(m?.name || '');

const storyDate = () => { try { return String(sceneClock(undefined, 'cognition')?.dateText || ''); } catch { return ''; } };

/**
 * The story's date when a message was written: with the calendar linked to Cognition, the day the calendar gave it (a header that kept
 * yesterday's date past midnight does not count); else its own header's, else the nearest one before it. Only the newest
 * message may fall back to the scene clock, which knows the date now.
 */
function dateAt(chat, messageId) {
    return calendarDateOf('cognition', chat?.[messageId]) || dateOfMessage(chat, messageId, { days: getContext()?.chatMetadata?.[META_KEY]?.days }) || (messageId >= chat.length - 2 ? storyDate() : '');
}

/** Where the story was when a message was written: its own header's 📍 place, else the nearest header's before it. */
const placeAt = (chat, messageId) => { try { return placeOfMessage(chat, messageId); } catch { return ''; } };

function earlierText(chat, messageId, count) {
    return chat.slice(Math.max(0, messageId - count), messageId)
        .filter(m => m && !isAppNote(m) && hasReadableText(m))
        .map(m => `${m.name}: ${storyText(m.mes, chat.indexOf(m))}`).join('\n\n');
}

/** A message as the reader reads it: out-of-character notes out, short speaker tags made full names. */
export function storyText(mes, messageId = null) {
    let marker = {};
    try { marker = getMarkerPair(); } catch { /* defaults */ }
    return storyTextOf(tellApart(mes, messageId, buildMarkerRegex()), getSettings().characters || [], marker);
}

/** Who a pass may name: the player, the scene, whoever the messages name, and the speaker. */
function peopleFor(roster, texts, speaker = '', messageId = null) {
    const ids = [currentPlayerId()];
    const add = (id) => { if (id && roster.has(id) && !ids.includes(id)) ids.push(id); };
    try { for (const n of sceneNames()) add(roster.idOf(n)); } catch { /* no scene tracker */ }
    add(roster.idOf(speaker));
    for (const t of texts) for (const c of charactersMentionedIn(t, castCharacters(), { messageId })) add(c.id);
    return ids.slice(0, PEOPLE_PER_READ);
}

/** Who is in a message's scene, out of a table's people, and not only talked about (cognition-there-core.js). */
function sceneOf(table, roster, text, before, speaker = '') {
    let marker = {};
    try { marker = getMarkerPair(); } catch { /* defaults */ }
    return whoIsThere(text, table.rows, { before, speaker: roster.idOf(speaker), marker });
}

/** What the relationship check, and the rewrite of notes with names, are sent of the story, in characters: one long reply whole, and what fits before it. */
const CHECK_STORY = 12000;

const sourceOf = (messageId, swipeId, message) => ({
    type: 'chat', messageId, swipeId, key: readKey(messageId, swipeId), sendDate: String(message?.send_date ?? ''),
});

/**
 * Rewrites the notes of one reading or a batch that use a pronoun WorldKit cannot tie to one
 * person, in one short request on the same connection, so they are kept rather than dropped.
 * A failure changes nothing: those notes go through the usual check as they were.
 * @returns {Promise<number>} how many notes were rewritten
 */
async function fixPronounsIn(readings, { roster, table, context, request }) {
    const cs = cognitionSettings();
    if (!cs.fixPronouns) return 0;
    const store = cognitionStore();
    if (!store) return 0;
    const allNames = roster.people.map(p => p.name);
    const known = genderLookup(store, roster);
    const said = new Map();
    for (const a of readings) {
        for (const [ref, p] of Object.entries(a?.pronouns && typeof a.pronouns === 'object' ? a.pronouns : {})) {
            const id = table.real(ref);
            const k = pronounKey(p);
            if (id && (k === 'm' || k === 'f')) said.set(roster.nameOf(id), k);
        }
    }
    const genderOf = (name) => said.get(name) || known(name);
    // Only notes the names and genders alone cannot settle go back.
    const jobs = pronounJobs(readings).filter(j => !namedText(j.text, [], allNames, { genderOf }).ok).slice(0, 40);
    if (!jobs.length) return 0;
    const sayOf = { m: 'he', f: 'she' };
    const people = table.ids.map((id) => {
        const name = roster.nameOf(id);
        const g = genderOf(name);
        return g ? `${name} (${sayOf[g]})` : name;
    });
    try {
        const { system, user } = buildRewritePrompt({ people, context: newestText([context], CHECK_STORY), jobs });
        const raw = await request(system, user, rewriteBudget(jobs));
        const n = applyRewrites(readings, jobs, parseJsonReply(raw));
        debugLog('Cognition: rewrote', n, 'of', jobs.length, 'notes with names');
        return n;
    } catch (err) {
        console.warn(LOG_PREFIX, 'Cognition: rewriting notes with names failed; they are checked as they were', err);
        return 0;
    }
}

/* ---- the light pass ------------------------------------------------------------------ */

/**
 * The light pass's family part: null while family trees and circles are off. Otherwise the
 * circles of the people's worlds, as this chat has them, one line each with what they sit in.
 */
function kinForPrompt(ids) {
    const on = kinOn();
    if (!on.any) return null;
    const lines = [];
    if (on.circles) {
        for (const w of new Set(ids.map(worldOfId))) {
            const { world } = chatWorld(w);
            for (const c of world.circles.slice(0, 40)) {
                const path = pathOf(world.circles, c.id).map(x => x.name);
                lines.push(path.length ? `${c.name} (inside ${path.join(', inside ')})` : c.name);
            }
        }
    }
    return { circles: [...new Set(lines)], reputation: reputationOn() };
}

/** The light pass's part about deaths: null while they are not kept, else who is dead so far. */
const deathsForPrompt = () => (deathsOn() ? { dead: chatDeaths().slice(0, 40).map(d => d.who) } : null);

/**
 * Reads one message and keeps what its people will remember.
 * @param {number} messageId
 * @param {{ force?: boolean, pulled?: boolean }} [opts] pulled: you asked (the brain button or a
 *   screen button), so any message is read, yours too, even with the light pass off. force: read
 *   again, even when an answer was kept.
 */
export async function runLightPass(messageId, { force = false, pulled = false, quiet = false, request = null } = {}) {
    const cs = cognitionSettings();
    if (!active()) return null;
    const context = getContext();
    const chat = context?.chat;
    const message = chat?.[messageId];
    // With reading by itself off, a reading you asked for still comes back with its swipe: that needs no request.
    if (!cs.lightPass && !pulled && !remembered(message)?.light?.answer) return null;
    if (!message || isAppNote(message) || !hasReadableText(message)) return null;
    if (message.is_user && !pulled) return null;
    const store = cognitionStore();
    if (!store) return null;
    const swipeId = message.swipe_id ?? 0;
    const key = readKey(messageId, swipeId);
    if (!force && wasRead(store, key, 'light')) return null;
    const flight = `${context.chatId}:${key}`;
    if (busy.has(flight)) return null;
    busy.add(flight);
    // What was read before is only put back: that asks nothing, so it need not wait, and the next reply is told of it.
    const waits = !pulled && (force || !remembered(message)?.light?.answer);
    if (waits) waiting.add(flight);
    failures.delete(key);
    redraw(messageId);
    const chatId = context.chatId;
    let raw = String(message.mes);
    const sameSwipe = () => isCurrentReply(getContext(), chatId, messageId, message, swipeId);
    const stillHere = () => sameSwipe() && String(message.mes) === raw;
    try {
        if (waits) {
            if (!await waitUntilIdle(sameSwipe)) return null;
            waiting.delete(flight);
            redraw(messageId);
        }
        if (!sameSwipe() || !hasReadableText(message)) return null;
        // Taken after the wait: a reply can be written in several goes (Auto-Continue), and all of it is read.
        raw = String(message.mes);
        // Somebody here could be either of two cards: nothing is kept under the wrong one, and the read goes on by itself once
        // the player has said who it is.
        const unsettled = unsettledIn(raw, messageId, buildMarkerRegex());
        if (unsettled.length) {
            for (const u of unsettled) askWho(u.name, u.among, { again: pulled });
            unread.set(key, { chatId, messageId, options: { force, pulled, quiet, request } });
            failures.set(key, `Waiting for you to say which ${unsettled[0].name} this is`);
            return null;
        }
        const text = storyText(raw, messageId);
        const roster = cognitionRoster(messageId);
        const earlier = earlierText(chat, messageId, cs.contextMessages);
        // The message's own date: reading an older one must not give it the date the story has now.
        const date = dateAt(chat, messageId);
        const saved = force ? null : remembered(message)?.light;
        let table;
        let answer;
        let known = new Map();
        let loopRefs = new Map();
        if (saved?.answer) {
            table = castTableFrom(roster, saved.table);
            answer = saved.answer;
            known = new Map(Object.entries(saved.known || {}));
            loopRefs = new Map(Object.entries(saved.loops || {}));
        } else {
            const ids = peopleFor(roster, [text, earlier], message.name, messageId);
            if (ids.length < 2) {
                if (pulled && !quiet) toastr.info('Nobody WorldKit knows is in this message.', PRODUCT_NAME);
                return null;
            }
            table = castTable(roster, ids);
            const knownEvents = knownEventsTable(store, roster, table.ids);
            known = knownEvents.refs;
            const open = cs.loops ? openLoopsTable(store, table.ids, { nameOf: roster.nameOf, halfLife: cs.inject.halfLife, text: `${earlier}\n\n${text}`, messageId, canon: roster.canon }) : null;
            if (open) loopRefs = open.refs;
            // The message's Internal States go with it; a live reply waits for a block still being written, a re-read takes what is kept.
            let states = '';
            if (cs.sendStates) {
                try { states = request ? statesTextOf(message) : await statesTextWhenReady(messageId); } catch (err) { debugLog('Cognition: Internal States not read', err); }
                if (!stillHere(text)) return null;
                // That can take a while: another reply may be on its way by now.
                if (!pulled && !await waitUntilIdle(stillHere)) return null;
            }
            const here = sceneOf(table, roster, text, earlier, message.name).there;
            const { system, user } = buildLightPrompt({
                away: table.ids.filter(x => !here.has(x)), table, earlier, message: text, date, place: placeAt(chat, messageId), known: knownEvents.lines, kin: kinForPrompt(table.ids), loops: open, states, deaths: deathsForPrompt(),
                speaker: message.is_user ? `${message.name}, the player` : String(message.name || ''),
            });
            // request: the re-read's own connection, with no fallback to the main API (rereadChat).
            const ask = request || ((sys, u, max) => requestOnConnection('cognitionProfileId', sys, u, max));
            const raw = await ask(system, user, lightReplyBudget(cs.maxTokens, table.ids.length));
            if (!stillHere(text)) return null;
            answer = parseJsonReply(raw);
            if (!answer) {
                console.warn(LOG_PREFIX, 'Cognition: the reading was not usable. Full reply:', raw);
                const why = describeBadReply(raw);
                failures.set(key, why);
                if (!request) toastr.warning(`Cognition could not read this reply: ${why}.`, PRODUCT_NAME);
                return null;
            }
            // The end of the answer is missing, and that is where circles, promises and deaths are.
            if (!request && replyWasCut(raw)) toastr.warning('Cognition kept only part of this reply: the answer was cut off. Raise Reply Budget (Cognition settings) for scenes with many people.', PRODUCT_NAME);
            await fixPronounsIn([answer], { roster, table, context: `${earlier}\n\n${speakerOfMessage(message)}: ${text}`, request: ask });
            if (!stillHere(text)) return null;
            remember(message, 'light', { answer, table: table.toJSON(), known: Object.fromEntries(known), loops: Object.fromEntries(loopRefs) });
        }
        if (!stillHere(text)) return null;
        const result = keepReading(messageId, message, answer, { table, roster, earlier, text, date, known, loopRefs });
        if (pulled && !quiet && result && !result.added.length) toastr.info('Nothing in this message was worth remembering.', PRODUCT_NAME);
        if (!pulled) maybeCheck(messageId);
        return result;
    } catch (err) {
        console.warn(LOG_PREFIX, 'Cognition read failed', err);
        failures.set(key, String(err?.message || err));
        if (!request) toastr.warning(`Cognition could not read this reply: ${err?.message || err}`, PRODUCT_NAME);
        return null;
    } finally {
        busy.delete(flight);
        waiting.delete(flight);
        redraw(messageId);
        // The reply was carried on while it was read, and that reading was let go: the whole of it is read now.
        if (!pulled && sameSwipe() && String(message.mes) !== raw) runLightPass(messageId).catch(err => console.warn(LOG_PREFIX, err));
    }
}

/**
 * Keeps one message's reading as its own read, so its undo, a swipe and a delete take back exactly
 * this: what runLightPass and the re-read both do once they have an answer.
 */
function keepReading(messageId, message, answer, { table, roster, earlier, text, date, known, loopRefs }) {
    const cs = cognitionSettings();
    const swipeId = message.swipe_id ?? 0;
    const key = readKey(messageId, swipeId);
    {
        const source = sourceOf(messageId, swipeId, message);
        const result = changeCognition((s) => {
            applyKnownTies(s, getSettings().characters || [], roster, { only: new Set(table.ids), extra: kinTiesForChat() });
            const read = beginRead(s, { key, pass: 'light', messageId, swipeId, sendDate: source.sendDate });
            const before = beforeMoves(s);
            const found = applyLightPass(s, answer, { table, roster, read, source, text: `${earlier}\n\n${text}`, date, place: placeAt(getContext()?.chat || [], messageId), known, strict: cognitionSettings().dropPronouns, scene: sceneOf(table, roster, text, earlier, message.name) });
            let stoodPairs = [];
            if (deathsOn()) {
                const died = applyDeathPass(s, answer, { table, roster, read, source, scene: sceneAt(messageId), text, add: addRecord, note: noteAdded });
                found.added.push(...died.added);
                found.dropped.push(...died.dropped);
            }
            // A death on the list above shows in the family tree by itself (chatWorld).
            const family = (Array.isArray(answer?.family) ? answer.family : []).filter(f => !deathsOn() || !/^(death|died)$/i.test(String(f?.type || '').trim()));
            if (kinOn().any && family.length) {
                const kin = applyKinPass(s, family, { table, roster, read, source, worldOf: worldOfId, storyOf: (w) => chatWorld(w).world, standing: kinOn().circles ? answer?.standing : [] });
                found.added.push(...kin.added);
                found.dropped.push(...kin.dropped);
                if (kinOn().circles) {
                    const moved = standingFromChanges(s, kin.added, { read, source, date, storyOf: (w) => chatWorld(w).world, on: cs.standing });
                    found.added.push(...moved.added);
                    stoodPairs = moved.pairs;
                }
            }
            if (kinOn().circles && Array.isArray(answer?.standing) && answer.standing.length) {
                const stood = applyStandingPass(s, answer.standing, { table, read, source, date, done: stoodPairs, worldOf: worldOfId, storyOf: (w) => chatWorld(w).world });
                found.added.push(...stood.added);
                found.dropped.push(...stood.dropped);
            }
            if (reputationOn() && Array.isArray(answer?.reputation) && answer.reputation.length) {
                const thought = applyReputationPass(s, answer.reputation, { table, roster, read, source, date, worldOf: worldOfId, storyOf: (w) => chatWorld(w).world });
                found.added.push(...thought.added);
                found.dropped.push(...thought.dropped);
            }
            // The story day this message is on, for when a loop was made and when it runs out.
            s.clock = advanceClock(s.clock, { scene: date, text, sent: source.sendDate });
            if (cs.loops) {
                const loops = applyLoopPass(s, answer, { table, roster, read, source, message: text, refs: loopRefs, day: s.clock.day, clock: s.clock.kind, strict: cognitionSettings().dropPronouns });
                found.added.push(...loops.added);
                found.dropped.push(...loops.dropped);
                if (s.clock.day) found.added.push(...expireLoops(s, s.clock.day, read, s.clock.kind));
                touchLoops(s, text, roster.nameOf, s.order);
                noteLoopsSeen(s, text, messageId, roster.nameOf);
                pruneLoops(s, { openMax: cs.loopsOpenMax, closedKeep: cs.loopsClosedKeep, halfLife: cs.inject.halfLife });
            }
            putFixesBack(s, message, read);
            noteMoves(s, read, before);
            return found;
        });
        if (result?.dropped?.length) debugLog('Cognition: not kept from', key, result.dropped);
        return result;
    }
}

/* ---- the relationship check ---------------------------------------------------------- */

/** The newest check, or null. except: a message's own check, which is about to be done over. */
function lastCheck(store, except = '') {
    return store.reads.filter(r => r.pass === 'check' && r.key !== except).sort((a, b) => b.at - a.at)[0] || null;
}

/** Runs the check once enough replies were read since the last one. */
function maybeCheck(messageId) {
    const every = cognitionSettings().checkEvery;
    const store = cognitionStore();
    if (!every || !store) return;
    const last = lastCheck(store);
    const after = Number.isInteger(last?.messageId) ? last.messageId : -1;
    const read = new Set(store.reads.filter(r => r.pass === 'light' && Number.isInteger(r.messageId) && r.messageId > after).map(r => r.messageId));
    if (read.size >= every) runCheck(messageId).catch(err => console.warn(LOG_PREFIX, err));
}

function aboutPeople(ids) {
    const chars = getSettings().characters || [];
    const out = new Map();
    for (const id of ids) {
        if (id === currentPlayerId()) {
            try {
                const t = String(substituteParams('{{persona}}') || '').trim();
                if (t && t !== '{{persona}}') out.set(id, t);
            } catch { /* no persona */ }
            continue;
        }
        const c = chars.find(x => x?.id === id);
        const t = c ? String(profileText(c) || '').trim() : '';
        if (t) out.set(id, t);
    }
    return out;
}

/**
 * Checks the relationships of the pairs who shared a moment since the last check, and of pairs
 * together now who have none yet. Kept on the message it ran after, so a swipe or a delete of
 * that message takes it back.
 * @param {number} [messageId] The reply it runs after (the newest by default).
 * @param {{ pulled?: boolean, force?: boolean, request?: Function, quiet?: boolean }} [opts] request: the re-read's
 *     own connection; quiet: no notes on screen (the re-read shows its own progress)
 */
export async function runCheck(messageId = latestReplyId(), { pulled = false, force = false, request = null, quiet = false } = {}) {
    const cs = cognitionSettings();
    if (!active()) return null;
    const context = getContext();
    const chat = context?.chat || [];
    const message = chat[messageId];
    const store = cognitionStore();
    if (!message || !store) {
        if (pulled) toastr.info('There is no reply to check after yet.', PRODUCT_NAME);
        return null;
    }
    const swipeId = message.swipe_id ?? 0;
    const key = readKey(messageId, swipeId);
    const flight = `${context.chatId}:${key}:check`;
    if (busy.has(flight)) return null;
    busy.add(flight);
    const waits = !pulled && !quiet && (force || !remembered(message)?.check);
    if (waits) waiting.add(flight);
    redraw(messageId);
    const chatId = context.chatId;
    try {
        if (waits) {
            if (!await waitUntilIdle(() => isCurrentReply(getContext(), chatId, messageId, message, swipeId))) return null;
            waiting.delete(flight);
            redraw(messageId);
        }
        const roster = cognitionRoster(messageId);
        const chars = getSettings().characters || [];
        const scan = chat.slice(Math.max(0, messageId - cs.contextMessages), messageId + 1).filter(m => m && !isAppNote(m));
        const said = scan.map(m => storyText(m.mes, chat.indexOf(m)));
        // Only who is in this reply's scene: somebody asked after, or gone a few messages ago, has no view to judge now.
        const people = castTable(roster, peopleFor(roster, [...said].reverse(), message.name, messageId));
        const there = sceneOf(people, roster, said.at(-1) || '', said.slice(-3, -1).join('\n\n'), message.name).there;
        const present = people.ids.filter(id => there.has(id));
        changeCognition(s => applyKnownTies(s, chars, roster, { only: new Set(present), extra: kinTiesForChat() }));
        const saved = force ? null : remembered(message)?.check;
        const pairs = (saved?.pairs || checkPairs(cognitionStore(), {
            present, since: lastCheck(cognitionStore(), key)?.at || 0, limit: cs.checkPairs, roster, anyone: pulled,
        })).filter(p => roster.has(p.from) && roster.has(p.to));
        if (!pairs.length) {
            if (pulled) toastr.info('Nobody here has a relationship to check yet.', PRODUCT_NAME);
            return null;
        }
        const ties = resolveTies(chars, roster);
        let answer = saved?.answer || null;
        // An answer kept from before was judged when it came, and is only put back.
        let recent = '';
        if (!answer) {
            recent = newestText(scan.map((m, i) => `${m.name}: ${said[i]}`), CHECK_STORY);
            const { system, user } = buildCheckPrompt(cognitionStore(), {
                pairs, roster, ties, recent,
                about: aboutPeople([...new Set(pairs.flatMap(p => [p.from, p.to]))]),
            });
            const raw = await (request ? request(system, user, cs.maxTokens) : requestOnConnection('cognitionProfileId', system, user, cs.maxTokens));
            // Swiped, deleted or written anew meanwhile: the answer is about a reply that is gone.
            if (!isCurrentReply(getContext(), chatId, messageId, message, swipeId)) return null;
            answer = parseJsonReply(raw);
            if (!answer) {
                console.warn(LOG_PREFIX, 'Cognition: the check was not usable. Full reply:', raw);
                if (!quiet) toastr.warning(`The relationship check could not be read: ${describeBadReply(raw)}.`, PRODUCT_NAME);
                return null;
            }
            await fixPronounsIn([answer], { roster, table: people, context: recent, request: request || ((sys, u, max) => requestOnConnection('cognitionProfileId', sys, u, max)) });
            if (!isCurrentReply(getContext(), chatId, messageId, message, swipeId)) return null;
        }
        const source = sourceOf(messageId, swipeId, message);
        const result = changeCognition((s) => {
            const read = beginRead(s, { key, pass: 'check', messageId, swipeId, sendDate: source.sendDate });
            const done = applyCheck(s, answer, { pairs, roster, read, source, ties, date: dateAt(getContext()?.chat || [], messageId), place: placeAt(getContext()?.chat || [], messageId), strict: cognitionSettings().dropPronouns, recent });
            putFixesBack(s, message, read);
            return done;
        });
        if (!result) return null;
        // What was refused stays refused when this swipe comes back: its answer is kept as "no change".
        if (!saved?.answer) {
            const refused = pairs.flatMap((p, i) => (result.dropped.some(d => d.from === p.from && d.to === p.to) ? [{ id: `R${i + 1}`, change: false }] : []));
            remember(message, 'check', { answer: { pairs: [...refused, ...(Array.isArray(answer.pairs) ? answer.pairs : [])] }, pairs });
        }
        if (result.dropped.length) debugLog('Cognition: check changes not kept', result.dropped);
        if (quiet || (saved?.answer && !pulled)) return result;
        if (result.changed.length || pulled) toastr.info(describeCheck(result), 'Relationships');
        if (result.missing.length) {
            toastr.warning(`The relationship check gave no answer for ${result.missing.map(m => m.label).join(', ')}. Those stay as they were.`, PRODUCT_NAME);
        }
        return result;
    } catch (err) {
        console.warn(LOG_PREFIX, 'Cognition check failed', err);
        if (!quiet) toastr.warning(`The relationship check failed: ${err?.message || err}`, PRODUCT_NAME);
        return null;
    } finally {
        busy.delete(flight);
        waiting.delete(flight);
        redraw(messageId);
    }
}

/* ---- what an activity does to a view ---------------------------------------------------- */

/** Who shared an activity just now, until all of them are in: one activity is one request. */
let shared = [];
let sharedTimer = 0;

function activityShared(item) {
    shared.push({ ...item, chatId: getContext()?.chatId });
    clearTimeout(sharedTimer);
    sharedTimer = setTimeout(() => {
        const items = shared.splice(0);
        runActivityCheck(items).catch(err => console.warn(LOG_PREFIX, 'Cognition: the activity check failed', err));
    }, 500);
}

/**
 * Asks whether an activity changed how the people who shared it see the player. What it changes is the activity's own: one read per
 * person, on no message, so it never shows under a reply and is taken back by itself (undoActivity).
 */
async function runActivityCheck(items) {
    const cs = cognitionSettings();
    const chatId = getContext()?.chatId;
    const wanted = () => active() && cognitionSettings().activityBonds && getContext()?.chatId === chatId;
    items = items.filter(x => x.chatId === chatId);
    // The story reply about it may be on its way: that goes first.
    if (!items.length || !wanted() || !await waitUntilIdle(wanted)) return null;
    const roster = cognitionRoster();
    items = items.filter(x => roster.has(x.from) && roster.has(x.to));
    if (!items.length) return null;
    const pairs = items.map(x => ({ from: x.from, to: x.to }));
    const ties = resolveTies(getSettings().characters || [], roster);
    const recent = items.map(x => x.story).join('\n');
    const { system, user } = buildCheckPrompt(cognitionStore(), { pairs, roster, ties, recent, about: aboutPeople([...new Set(pairs.flatMap(p => [p.from, p.to]))]) });
    const ask = (sys, u, max) => requestOnConnection('cognitionProfileId', sys, u, max);
    const answer = parseJsonReply(await ask(system, user, cs.maxTokens));
    if (!answer || !wanted()) return null;
    await fixPronounsIn([answer], { roster, table: castTable(roster, pairs.flatMap(p => [p.from, p.to])), context: recent, request: ask });
    if (!wanted()) return null;
    const given = Array.isArray(answer.pairs) ? answer.pairs : [];
    const changed = changeCognition(s => items.flatMap((x, i) => {
        const key = `act:${x.id}`;
        const mine = given.find(a => String(a?.id ?? '').trim().toUpperCase() === `R${i + 1}`);
        // The moment they shared went meanwhile (undone, or the person was forgotten).
        if (!mine || !s.moments.some(m => m.id === x.id)) return [];
        const read = Object.assign(beginRead(s, { key, pass: 'activity' }), { label: x.label });
        const done = applyCheck(s, { pairs: [{ ...mine, id: 'R1' }] }, { pairs: [pairs[i]], roster, read, source: { type: 'activity', key, label: x.label }, ties, date: x.date, strict: cs.dropPronouns, recent: x.story });
        if (!read.added.length && !read.changed.length) s.reads.splice(s.reads.indexOf(read), 1);
        return done.changed;
    }));
    if (changed?.length) toastr.info(describeCheck({ changed, unchanged: [], missing: [], dropped: [] }), items[0].label);
    return changed;
}

/* ---- re-reading a chat that already exists --------------------------------------------- */

let catching = null;

/** Whether a re-read is running now. */
export const catchingUp = () => Boolean(catching);

/** Stops the re-read after the request it is on. */
/**
 * Reads the message an event came from once more, with today's rules (someone asleep is never
 * one who knows): what was read from it is put back and read anew. For the "Who knew" editor's
 * Check again. Returns { ok, why }.
 */
export async function checkEventAgain(eventId) {
    const store = cognitionStore();
    const ev = store?.events.find(e => e.id === eventId);
    if (!ev) return { ok: false, why: 'The event is gone.' };
    const src = ev.source || {};
    if (src.type !== 'chat' || !Number.isFinite(Number(src.messageId))) return { ok: false, why: 'It was not read from a message, so there is nothing to read again.' };
    const id = Number(src.messageId);
    const message = getContext()?.chat?.[id];
    if (!message || isAppNote(message)) return { ok: false, why: `Message ${id} is gone.` };
    if ((message.swipe_id ?? 0) !== (src.swipeId ?? 0)) return { ok: false, why: `Message ${id} shows another swipe now.` };
    if (!findRead(store, readKey(id, src.swipeId ?? 0), 'light')) return { ok: false, why: `The first read of message ${id} is too old to replace. Use the hand edit.` };
    const out = await runLightPass(id, { force: true, pulled: true });
    return out ? { ok: true, why: '' } : { ok: false, why: `Message ${id} could not be read just now.` };
}

export function stopCatchUp() { if (catching) catching.stop = true; }

/** What a local server itself says its context is, by address: a preset often says far more, and what does not fit is cut off unseen. */
const localContexts = new Map();

const REREAD_KEYS = ['cognitionRereadProfileId', 'cognitionProfileId'];
const chosenProfile = (keys) => keys.map(k => getSettings()[k]).find(Boolean) || '';

/** Asks the re-read's local server (KoboldCpp) for its real context size, once per address. Never throws; an online API is not asked. */
export async function learnLocalContext(keys = REREAD_KEYS) {
    const profile = profileDetails(chosenProfile(keys));
    const address = String(profile?.['api-url'] || '').trim();
    if (!isLocalAddress(address) || localContexts.get(address)) return;
    try {
        const answer = await fetch(new URL('/api/extra/true_max_context_length', address), { signal: AbortSignal.timeout(3000) });
        const n = Math.round(Number((await answer.json())?.value));
        if (answer.ok && n >= 512) localContexts.set(address, n);
    } catch { /* not KoboldCpp, or not running: the preset's size stands */ }
}

/**
 * The connection a re-read runs on: the Cognition re-read profile, else the Cognition one. Never
 * the main API, since a whole chat can be hundreds of requests. Works with any model: the batch
 * size comes from the profile's own context size.
 */
export function rereadConnection() {
    return profileConnection(REREAD_KEYS, 'Pick a connection profile for Cognition re-read (or for Cognition) under Connections first. A chat is not re-read on your main API.');
}

/** The first profile chosen under these settings, with its context size; why: what to say when there is none. */
export function profileConnection(keys, why) {
    const id = chosenProfile(keys);
    if (!id) return { ok: false, why };
    const profile = profileDetails(id);
    if (!profile) return { ok: false, why: 'The chosen connection profile was not found, or Connection Manager is off. Pick it again under Connections.' };
    const cs = cognitionSettings();
    const fromPreset = contextSizeOf(profile.preset);
    const planned = cs.rereadContext || fromPreset || REREAD_DEFAULTS.contextTokens;
    const real = localContexts.get(String(profile['api-url'] || '').trim()) || 0;
    return {
        ok: true,
        id,
        name: profile.name,
        remote: isRemoteProfile(profile),
        contextTokens: real ? Math.min(real, planned) : planned,
        contextFrom: real && real < planned ? 'server' : cs.rereadContext ? 'setting' : fromPreset ? 'profile' : 'guess',
    };
}

/**
 * The messages among the latest count (Infinity: the whole chat) that were never read, oldest
 * first. again: every one of them, read or not, to be read anew.
 */
function unreadIds(chat, count, again = false) {
    const store = cognitionStore();
    const from = Number.isFinite(count) ? Math.max(0, chat.length - Math.max(1, count)) : 0;
    const out = [];
    for (let i = from; i < chat.length; i++) {
        const m = chat[i];
        if (!m || isAppNote(m) || !hasReadableText(m)) continue;
        if (!again && store && wasRead(store, readKey(i, m.swipe_id ?? 0), 'light')) continue;
        out.push(i);
    }
    return out;
}

const speakerOf = (m) => (m.is_user ? `${m.name}, the player` : String(m.name || ''));

/** What a batch's prompt costs before its messages: the rules, the people and the earlier messages. */
function overheadFor(chat, firstId, cs) {
    const system = estimateTokens(batchSystem({ kin: kinOn().any, loops: cs.loops }));
    return system + 1500 + Math.ceil(estimateTokens(earlierText(chat, firstId, cs.contextMessages)) * 1.5);
}

/**
 * What a re-read of the latest count messages (Infinity: the whole chat) would do: on which
 * profile, how many messages, in how many requests.
 */
export function planReread(count, { again = false } = {}) {
    const conn = rereadConnection();
    if (!conn.ok) return conn;
    const chat = getContext()?.chat || [];
    const cs = cognitionSettings();
    const ids = unreadIds(chat, count, again);
    const batches = [];
    for (const run of runsOf(ids)) {
        batches.push(...planBatches([run.map(id => ({ id, tokens: estimateTokens(chat[id].mes) + 20 }))], {
            contextTokens: conn.contextTokens,
            overheadTokens: overheadFor(chat, run[0], cs),
            perBatch: cs.rereadPerBatch,
        }));
    }
    return { ...conn, again, messages: ids.length, requests: batches.length, batches };
}

/**
 * Reads one batch in one request and keeps each message's reading as its own read. A message the
 * answer leaves out, or a batch whose answer cannot be used, is read again one message at a time.
 * @returns {Promise<{ read: number, added: number, failed: string }>} failed: why, when nothing could be read
 */
async function readBatch(batchIds, { chat, chatId, plan, request, cs, again = false }) {
    const store = cognitionStore();
    const ids = batchIds.filter((id) => {
        const m = chat[id];
        return m && !isAppNote(m) && hasReadableText(m) && !(!again && store && wasRead(store, readKey(id, m.swipe_id ?? 0), 'light'))
            && !busy.has(`${chatId}:${readKey(id, m.swipe_id ?? 0)}`);
    });
    if (!ids.length) return { read: batchIds.length, added: 0, failed: '' };
    const open_ = ids.map(id => unsettledIn(chat[id].mes, id, buildMarkerRegex())).find(l => l.length);
    if (open_) {
        askWho(open_[0].name, open_[0].among, { again: true });
        return { read: 0, added: 0, failed: `Say which ${open_[0].name} this chat means first, then read again` };
    }
    const one = async (id) => {
        const m = chat[id];
        const key = readKey(id, m.swipe_id ?? 0);
        const result = await runLightPass(id, { pulled: true, quiet: true, request, force: again });
        return { added: result?.added?.length || 0, failed: failures.get(key) || '' };
    };
    if (ids.length === 1) {
        const r = await one(ids[0]);
        return { read: batchIds.length, added: r.added, failed: r.failed };
    }

    const roster = cognitionRoster(ids.at(-1));
    const snapshot = ids.map(id => ({ id, message: chat[id], swipeId: chat[id].swipe_id ?? 0, raw: String(chat[id].mes), text: storyText(chat[id].mes, id) }));
    const earlier = earlierText(chat, ids[0], cs.contextMessages);
    const people = peopleFor(roster, [earlier, ...snapshot.map(x => x.text)], '');
    for (const x of snapshot) {
        const id = roster.idOf(x.message.name);
        if (id && roster.has(id) && !people.includes(id) && people.length < PEOPLE_PER_READ) people.push(id);
    }
    if (people.length < 2) return { read: batchIds.length, added: 0, failed: '' };
    const table = castTable(roster, people);
    const knownEvents = knownEventsTable(store, roster, table.ids);
    const open = cs.loops ? openLoopsTable(store, table.ids, { nameOf: roster.nameOf, halfLife: cs.inject.halfLife, text: [earlier, ...snapshot.map(x => x.text)].join('\n\n'), messageId: snapshot[0]?.id, canon: roster.canon }) : null;
    const loopRefs = open ? open.refs : new Map();
    const date = dateAt(chat, ids[0]);
    const { system, user } = buildBatchPrompt({
        table, earlier, date, known: knownEvents.lines, kin: kinForPrompt(table.ids), loops: open, deaths: deathsForPrompt(),
        items: snapshot.map((x, i) => ({ n: i + 1, speaker: speakerOf(x.message), text: x.text })),
    });
    const maxTokens = replyBudget(snapshot.length, {
        contextTokens: plan.contextTokens,
        promptTokens: estimateTokens(system) + estimateTokens(user),
        perMessage: Math.max(cs.maxTokens, REREAD_DEFAULTS.replyPerMessage),
    });
    const flights = snapshot.map(x => `${chatId}:${readKey(x.id, x.swipeId)}`);
    flights.forEach(f => busy.add(f));
    snapshot.forEach(x => redraw(x.id));
    let parts = new Map();
    try {
        const raw = await request(system, user, maxTokens);
        if (getContext()?.chatId !== chatId) return { read: 0, added: 0, failed: '' };
        const answer = parseJsonReply(raw);
        parts = splitBatchAnswer(answer, snapshot.length);
        if (!parts.size) console.warn(LOG_PREFIX, 'Cognition re-read: the batch reading was not usable, reading each message on its own. Full reply:', raw);
        if (parts.size) {
            if (plan.remote) await sleep(REREAD_DEFAULTS.remotePauseMs);
            const context = [earlier, ...snapshot.map(x => `${speakerOf(x.message)}: ${x.text}`)].join('\n\n');
            await fixPronounsIn([...parts.values()], { roster, table, context, request });
        }
    } catch (err) {
        console.warn(LOG_PREFIX, 'Cognition re-read: the request failed', err);
        return { read: 0, added: 0, failed: String(err?.message || err) };
    } finally {
        flights.forEach(f => busy.delete(f));
    }

    let added = 0;
    const missing = [];
    snapshot.forEach((x, i) => {
        const reading = parts.get(i + 1);
        const m = x.message;
        if (chat[x.id] !== m || (m.swipe_id ?? 0) !== x.swipeId || String(m.mes) !== x.raw) return;
        if (!reading) { missing.push(x.id); return; }
        try {
            remember(m, 'light', { answer: reading, table: table.toJSON(), known: Object.fromEntries(knownEvents.refs), loops: Object.fromEntries(loopRefs) });
            const result = keepReading(x.id, m, reading, {
                table, roster, earlier: earlierText(chat, x.id, cs.contextMessages), text: x.text, date: dateAt(chat, x.id), known: knownEvents.refs, loopRefs,
            });
            added += result?.added?.length || 0;
        } catch (err) {
            console.warn(LOG_PREFIX, 'Cognition re-read: keeping a reading failed', err);
            missing.push(x.id);
        } finally {
            redraw(x.id);
        }
    });
    let failed = '';
    let readAlone = 0;
    for (const id of missing) {
        if (catching?.stop || getContext()?.chatId !== chatId) break;
        if (plan.remote) await sleep(REREAD_DEFAULTS.remotePauseMs);
        const r = await one(id);
        added += r.added;
        if (r.failed) failed = r.failed; else readAlone++;
    }
    // A failure counts only when nothing in the batch could be read.
    const anyRead = snapshot.length - missing.length + readAlone > 0;
    return { read: batchIds.length, added, failed: anyRead ? '' : failed };
}

/**
 * Re-reads earlier messages that were never read, oldest first, in batches sized to the profile's
 * context: the same read as after each reply, and each message keeps its own undo, so a swipe or a
 * delete still takes back what it added. Stops on Stop, when the chat changes, and after three
 * failed requests in a row. Waits between requests to an online API.
 * @param {number} count How many of the latest messages to look at (Infinity: the whole chat).
 * @param {(done: number, total: number) => void} [onProgress]
 * @param {{ again?: boolean }} [opts] again: read messages read before as well; each new reading
 *     replaces what that message's old one kept
 * @returns {Promise<{ read: number, total: number, added: number, requests: number, checks: number, last: number|null, stopped: boolean, why: string }>}
 *     last: the last message reached, so a stop can say where it got to
 */
export async function rereadChat(count, onProgress = () => {}, { again = false } = {}) {
    const none = (why) => ({ read: 0, total: 0, added: 0, requests: 0, checks: 0, last: null, stopped: Boolean(why), why });
    if (catching) return none('a re-read is running already');
    if (!active()) return none('Cognition is off');
    await learnLocalContext();
    const plan = planReread(count, { again });
    if (!plan.ok) return none(plan.why);
    if (!plan.messages) return none('');
    const context = getContext();
    const chatId = context.chatId;
    const chat = context.chat;
    const cs = cognitionSettings();
    const request = (system, user, maxTokens) => requestOnProfile(plan.id, system, user, maxTokens);
    catching = { stop: false };
    let read = 0;
    let added = 0;
    let requests = 0;
    let inRow = 0;
    let why = '';
    let last = null;
    let checks = 0;
    let sinceCheck = 0;
    const pause = async () => {
        if (!plan.remote) return;
        for (let w = 0; w < REREAD_DEFAULTS.remotePauseMs && !catching.stop; w += 250) await sleep(250);
    };
    try {
        for (let b = 0; b < plan.batches.length; b++) {
            if (b > 0) await pause();
            if (catching.stop) { why = 'stopped'; break; }
            if (getContext()?.chatId !== chatId) { why = 'the chat changed'; break; }
            const r = await readBatch(plan.batches[b], { chat, chatId, plan, request, cs, again });
            requests++;
            if (getContext()?.chatId !== chatId) { why = 'the chat changed'; break; }
            if (r.failed) {
                inRow++;
                if (inRow >= 3) { why = `the connection failed three times in a row (${r.failed})`; break; }
                continue;
            }
            inRow = 0;
            read += r.read;
            added += r.added;
            last = plan.batches[b][plan.batches[b].length - 1];
            onProgress(read, plan.messages);
            // The relationship check, every so many messages as after each reply: what the story
            // did to how two people see each other, and ties for pairs who have none yet.
            sinceCheck += r.read;
            const every = cs.checkEvery;
            if (every && sinceCheck >= every && !catching.stop && getContext()?.chatId === chatId) {
                sinceCheck = 0;
                await pause();
                const c = await runCheck(last, { request, quiet: true });
                requests++;
                if (c) { checks++; added += c.changed?.length || 0; }
            }
        }
        return { read, total: plan.messages, added, requests, checks, last, stopped: Boolean(why), why };
    } finally {
        catching = null;
    }
}

/** The screen's buttons. */
export const readNewestReply = () => {
    const id = latestReplyId();
    if (id < 0) { toastr.info('There is no reply to read yet.', PRODUCT_NAME); return Promise.resolve(null); }
    return runLightPass(id, { pulled: true, force: true });
};
export const checkNow = () => runCheck(latestReplyId(), { pulled: true, force: true });

/* ---- under each reply ---------------------------------------------------------------- */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function lineFor(item, roster) {
    const r = item.record;
    switch (item.kind) {
        case 'memory': return `${roster.nameOf(r.holder) || '?'} remembers: ${r.title || r.summary}`;
        case 'event': if (r.kind === 'claim') return `${claimLine(r, roster)}${r.truth === 'false' ? ' (not true)' : r.truth === 'unknown' ? ' (may not be true)' : ''}`;
            return `${r.secret?.owners?.length ? `Secret of ${r.secret.owners.map(id => roster.nameOf(id) || '?').join(' and ')}` : 'Happened'}: ${r.summary}`;
        case 'knowledge': return r.believed_version ? `${roster.nameOf(r.holder) || '?'} believes: ${r.believed_version}` : r.explanation || `${roster.nameOf(r.holder) || '?'} learned about something`;
        case 'moment': return r.text;
        case 'relationship': return `${roster.nameOf(r.from)}'s view of ${roster.nameOf(r.to)}: ${r.status}`;
        case 'change': return `${roster.nameOf(r.from)}'s view of ${roster.nameOf(r.to)}: ${r.status}${item.before?.status ? ` (was ${item.before.status})` : ''}`;
        case 'kinChange': return `In this story: ${kinChangeLine(r)}`;
        case 'standing': return `Standing: ${standingChangeLine(r)}`;
        case 'reputation': return `Reputation: ${reputationChangeLine(r)}`;
        case 'death': case 'dead': return deathLine(r);
        case 'loop': return `Open: ${loopLine(r)}`;
        case 'closed': return endedLine(r);
        default: return '';
    }
}

function iconButton(icon, title, onClick) {
    const b = el('div', `mes_button fa-solid ${icon}`);
    b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
}

function place(mesEl, section) {
    const after = [...mesEl.querySelectorAll('.sillynpc-inventory-section, .sillynpc-vitals-section, .sillynpc-internal-states')].pop()
        || mesEl.querySelector('.sillynpc-status-box') || mesEl.querySelector('.mes_text');
    after?.insertAdjacentElement('afterend', section);
    hideTextCopy(mesEl, 'COGNITION');
}

/** How each kind is grouped under a message, in this order: what closed comes first. */
const SECTION_GROUPS = [
    { kinds: ['death', 'dead'], block: 'death', title: 'Died in this story', icon: 'fa-cross', one: 'death', many: 'deaths' },
    { kinds: ['closed'], block: 'closed', title: 'Settled this turn', icon: 'fa-circle-check', one: 'settled', many: 'settled' },
    { kinds: ['loop'], block: 'loop', title: 'Unfinished business', icon: 'fa-circle-dot', one: 'unfinished', many: 'unfinished' },
    { kinds: ['memory'], block: 'memory', title: 'Remembered', icon: 'fa-brain', one: 'memory', many: 'memories' },
    { kinds: ['event'], block: 'event', title: 'Happened', icon: 'fa-bolt', one: 'event', many: 'events' },
    { kinds: ['knowledge'], block: 'knowledge', title: 'Learned', icon: 'fa-eye', one: 'thing learned', many: 'things learned' },
    { kinds: ['relationship', 'change'], block: 'views', title: 'Views', icon: 'fa-people-arrows', one: 'view', many: 'views' },
    { kinds: ['moment'], block: 'moment', title: 'Lately', icon: 'fa-clock-rotate-left', one: 'moment', many: 'moments' },
    { kinds: ['kinChange'], block: 'story', title: 'Story changes', icon: 'fa-sitemap', one: 'story change', many: 'story changes' },
    { kinds: ['reputation'], block: 'reputation', title: 'Reputation', icon: 'fa-award', one: 'reputation change', many: 'reputation changes' },
    { kinds: ['standing'], block: 'standing', title: 'How circles stand', icon: 'fa-scale-balanced', one: 'standing change', many: 'standing changes' },
    { kinds: ['now'], block: 'now', title: 'Where things stand', icon: 'fa-ranking-star', one: 'standing kept', many: 'standings kept' },
];
/** Sections opened or closed by hand, by "id:swipe": true open, false closed. */
const sectionOpen = new Map();

const SIZE_WORDS = { small: 'a little', big: 'a lot', huge: 'hugely' };
/** "Up a lot: pulled Dimitri out of the fire" */
const changeWords = (r) => `${r.delta < 0 ? 'Down' : 'Up'} ${SIZE_WORDS[r.size] || ''}${r.why ? `: ${r.why}` : ''}`;
/** "Better lately: pulled Dimitri out of the fire" */
const nowWords = (e) => `${e.trend === 'better' ? 'Better lately' : e.trend === 'worse' ? 'Worse lately' : 'Steady'}${e.why ? `: ${e.why}` : ''}`;
/** At most this many lines of where things stand. */
const NOW_MOST = 6;
/** At most this many of the earlier dead under the newest reply; the Who died tab has them all. */
const DEAD_MOST = 8;

/** Every standing and reputation of the open chat, once for a whole section: { all: [{ who, entry }], of(change) }. */
function standsNow() {
    const { world } = chatWorld('');
    const circle = (id) => world.circles.find(c => c.id === id)?.name || '?';
    const player = cognitionRoster().player?.id;
    const people = reputationOn() ? [...chatReputations(world).values()].map(e => ({ who: `${e.who} with ${circle(e.circle)}`, entry: e, mine: e.whoKey === player })) : [];
    const pairs = [...chatStandings(world).values()].map(e => ({ who: `${circle(e.a)} and ${circle(e.b)}`, entry: e, mine: false }));
    return { people, pairs, of: (list, id) => list.find(x => x.entry.changes.some(c => c.id === id)) };
}

/** The strongest standings this message did not change: the player's own name first, then other people's, then the circles'. */
function nowRows(stands, items) {
    const told = new Set(items.map(it => it.record?.id));
    const strong = (a, b) => (b.mine - a.mine) || Math.abs(b.entry.score) - Math.abs(a.entry.score);
    return [...stands.people.sort(strong), ...stands.pairs.sort(strong)]
        .filter(x => (x.entry.band.id !== 'neutral' || x.entry.trend) && !x.entry.changes.some(c => told.has(c.id)))
        .slice(0, NOW_MOST).map(x => ({ kind: 'now', stand: x }));
}

/** One row under a group: who, in bold, and what. A standing also says where it is on the bar. */
function rowParts(item, roster, stands) {
    const r = item.record;
    if (item.kind === 'now') return { who: item.stand.who, text: nowWords(item.stand.entry), stand: standMark(item.stand.entry.score, item.stand.entry.band) };
    if (item.kind === 'standing' || item.kind === 'reputation') {
        const people = item.kind === 'reputation';
        const x = stands.of(people ? stands.people : stands.pairs, r.id);
        const who = people ? `${r.who} with ${r.circle}` : `${r.a} and ${r.b}`;
        // The circle is gone, or reputations are switched off: the change is told, with no bar to put it on.
        if (!x) return { who, text: changeWords(r) };
        const score = scoreAfter(x.entry, r.id);
        return { who, text: changeWords(r), stand: standMark(score, people ? reputationBand(score) : bandOf(score)) };
    }
    const name = (id) => roster.nameOf(id) || '?';
    switch (item.kind) {
        case 'memory': return { who: name(r.holder), text: r.title || r.summary };
        case 'knowledge': return r.believed_version ? { who: name(r.holder), text: `believes ${r.believed_version}` } : { who: '', text: lineFor(item, roster) };
        case 'relationship': return { who: `${name(r.from)} → ${name(r.to)}`, text: r.status };
        case 'change': return { who: `${name(r.from)} → ${name(r.to)}`, text: `${r.status}${item.before?.status ? ` (was ${item.before.status})` : ''}` };
        case 'death': case 'dead': return { who: r.who, text: deathWords(r) };
        case 'loop': return { who: '', text: loopLine(r) };
        case 'kinChange': return { who: '', text: kinChangeLine(r) };
        default: return { who: '', text: lineFor(item, roster) };
    }
}

/** What a row is, said in front of it where its heading no longer does. The other kinds say it in their own words. */
const ROW_WORDS = { event: 'Happened', moment: 'Lately', kinChange: 'Story change' };
function saidRow(item, roster, stands) {
    const parts = rowParts(item, roster, stands);
    if (item.kind === 'memory') return { ...parts, who: `${parts.who} remembers` };
    if (item.kind === 'knowledge' && parts.who) return { who: `${parts.who} believes`, text: item.record.believed_version };
    if (item.kind === 'death') return { who: '', text: lineFor(item, roster) };
    if (parts.who || !ROW_WORDS[item.kind]) return parts;
    // A claim says who said it, and a secret whose it is.
    return { ...parts, who: item.kind === 'event' && !parts.text.startsWith('Happened: ') ? '' : ROW_WORDS[item.kind], text: parts.text.replace(/^Happened: /, '') };
}

/** Where everybody stands and who died before this reply came from no line of it, so they keep a heading of their own. */
const STANDING_KINDS = ['now', 'dead'];
/** Whose entries a reply's tracker shows ('' or not there: everybody's), by chat and reply. */
const sectionOnly = new Map();

/**
 * The tracker's groups in the chosen order: by kind as they always were, or by character or activity (cognition-group-core.js).
 * @returns {{ groups: object[], everyone: object[] }} groups for cognitionBlockHtml, and who there is to show alone
 */
function sortedGroups(kinds, { roster, stands, store, by, only }) {
    const index = groupIndex(store);
    const nameOf = namesOf(roster, store);
    const who = new Map();
    const people = (it) => {
        if (!who.has(it)) who.set(it, it.kind === 'now' ? [...new Set([roster.idOf(it.stand.entry.who || '')].filter(Boolean))] : peopleOf(it.kind, it.record, { events: index.events, canon: roster.canon, idOf: roster.idOf }));
        return who.get(it);
    };
    const all = kinds.flatMap(g => g.items);
    const everyone = peopleIn(all, people, nameOf);
    const wanted = only && everyone.some(p => p.id === only) ? only : '';
    const fits = (it) => !wanted || people(it).includes(wanted);
    const asKinds = (list, say) => list.map(g => ({ title: g.title, kind: g.block, rows: g.items.filter(fits).map(it => ({ ...say(it, roster, stands), item: it })) }));
    if (by === 'kind') return { groups: asKinds(kinds, rowParts), everyone, only: wanted };
    const told = all.filter(it => !STANDING_KINDS.includes(it.kind));
    const row = (it) => ({ ...saidRow(it, roster, stands), item: it });
    const last = asKinds(kinds.filter(g => g.items.some(it => STANDING_KINDS.includes(it.kind))).map(g => ({ ...g, items: g.items.filter(it => STANDING_KINDS.includes(it.kind)) })), rowParts);
    if (by === 'activity') {
        const words = (it) => { const r = it.record; return [r.title, r.summary, r.text, r.explanation, r.believed_version, r.cause, r.why, r.quote].filter(Boolean).join(' '); };
        const groups = byEvent(told, { people, words, names: everyone.map(p => p.name) })
            .map(g => ({ ...g, items: g.items.filter(fits), shown: g.head && fits(g.head) }))
            .filter(g => g.items.length || g.shown)
            .map(g => (g.head ? { head: { text: lineFor(g.head, roster).replace(/^Happened: /, ''), item: g.head }, rows: g.items.map(row) } : { title: 'Also from this reply', kind: 'event', rows: g.items.map(row) }));
        return { groups: [...groups, ...last], everyone, only: wanted };
    }
    const groups = byCharacter(told, { people, nameOf, only: wanted }).map(g => ({
        title: cutTo(g.title, 50), kind: 'views', count: g.count,
        rows: [...g.items.map(row), ...(g.also ? [{ text: `${g.items.length ? `${g.also.count} more` : g.also.count === 1 ? '1 entry' : `${g.also.count} entries`} with ${g.title}, under ${shortNames(g.also.under)}`, item: { kind: 'also', id: g.id, name: g.title } }] : [])],
    }));
    return { groups: [...groups, ...last], everyone, only: wanted };
}
const cutTo = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The two dropdowns over the rows: how they are sorted, and whose are shown. */
function sortBar(everyone, total, only, onOnly) {
    const bar = el('div', 'snpc-cog-by');
    // SillyTavern listens for clicks and swipes on the whole message.
    for (const e of ['click', 'touchstart', 'touchmove', 'touchend']) bar.addEventListener(e, (ev) => ev.stopPropagation(), { passive: true });
    bar.append(groupPicker());
    if (everyone.length > 1 || only) bar.append(personFilter(everyone, total, only, onOnly));
    return bar;
}

/** The block in the chosen look (the same one as Internal States, Vitals and Inventory), made safe to insert. */
function dressBlock(html) {
    const out = dressWithTheme(html, 'cognition', (h) => {
        try {
            return getRegexedString(h, regex_placement.AI_OUTPUT, { isMarkdown: true });
        } catch (err) {
            debugLog('Preset regexes failed on the Cognition block', err);
            return h;
        }
    });
    return DOMPurify.sanitize(out, { ADD_TAGS: ['details', 'summary'] });
}

/** A row's undo: put a changed view back, open a closed loop again, or remove what was kept. */
function undoButton(it, messageId) {
    const title = it.kind === 'change' ? 'Put this relationship back as it was' : it.kind === 'closed' ? 'Make this unfinished again' : 'Remove this';
    const b = iconButton(it.kind === 'closed' ? 'fa-rotate-left' : 'fa-xmark', title, () => {
        if (it.kind === 'change') undoRelationshipChange(it.key, it.record.id);
        else if (it.kind === 'closed') undoLoopClose(it.key, it.record.id);
        else if (it.kind === 'loop') removeLoop(it.record.id);
        else if (it.kind === 'dead') removeDeath(it.record);
        else undoRecord(it.kind, it.record.id);
        redraw(messageId);
    });
    b.classList.add('snpc-cog-undo-btn');
    return b;
}

/** Opens the form that puts a row right, under it. */
function editButton(it, message, messageId) {
    const b = iconButton('fa-pen', it.kind === 'now' ? 'Raise or lower it' : 'Edit this', () => {
        // Opened by hand, so it stays open when the next reply lands and once the form is saved.
        sectionOpen.set(readKey(messageId, message.swipe_id ?? 0), true);
        openForm(it, message, messageId, () => redraw(messageId));
    });
    b.classList.add('snpc-cog-edit-btn');
    return b;
}

/** The tracker under a message of what Cognition kept from it, in the look of the other trackers, each line with its own edit and undo. */
export function drawSection(mesEl) {
    if (!mesEl) return;
    const shown = mesEl.querySelector(':scope .snpc-cog-section');
    const id = Number(mesEl.getAttribute('mesid'));
    const message = getContext()?.chat?.[id];
    // Someone is typing in a form of this reply: it is drawn again once they leave it.
    if (shown?.querySelector('.snpc-cog-by')?.contains(document.activeElement)) { redrawWhenIdle(shown, () => drawSection(mesEl)); return; }
    if (shown && message && isEditingIn(shown) && formsOn(message, id).some(f => shown.contains(f.host) && f.host.contains(document.activeElement))) { redrawWhenIdle(shown, () => drawSection(mesEl)); return; }
    // A form is put back as it was, with the focus on the button that had it.
    const had = shown?.contains(document.activeElement) && document.activeElement.closest('.snpc-cog-fix') ? document.activeElement : null;
    shown?.remove();
    showTextCopy(mesEl, 'COGNITION');
    const cs = cognitionSettings();
    if (!cs.showSection || !active()) return;
    const store = cognitionStore();
    if (!message || message.is_system || !store) return;
    const swipeId = message.swipe_id ?? 0;
    const key = readKey(id, swipeId);
    const items = addedByMessage(store, id, swipeId);
    // Where everyone stands is only under the newest reply; the one that had it before is drawn again without it.
    const newest = id === latestReplyId();
    const stands = kinOn().circles ? standsNow() : { people: [], pairs: [], of: () => null };
    if (newest && kinOn().circles && cs.standing.now) items.push(...nowRows(stands, items));
    // The newest reply also lists who died before it. While everybody is alive there is nothing to list.
    if (newest) { const told = new Set(items.map(it => it.record?.id)); items.push(...chatDeaths().filter(d => !told.has(d.id)).slice(0, DEAD_MOST).map(d => ({ kind: 'dead', record: d }))); }
    const working = [...busy].some(k => !waiting.has(k) && (k.endsWith(`:${key}`) || k.endsWith(`:${key}:check`)));
    const failure = failures.get(key) || '';
    const forms = formsOn(message, id);
    if (!items.length && !working && !failure && !forms.length) return;

    const roster = cognitionRoster();
    const section = el('div', 'snpc-cog-section sillynpc-tracker-section');
    if (items.some(it => it.kind === 'now' || it.kind === 'dead')) section.dataset.now = '1';
    if (newest) for (const old of document.querySelectorAll('#chat .snpc-cog-section[data-now]')) {
        const mes = old.closest('.mes');
        if (mes && mes !== mesEl) drawSection(mes);
    }
    const groups = SECTION_GROUPS.map(g => ({ ...g, items: items.filter(it => g.kinds.includes(it.kind)) })).filter(g => g.items.length);
    // The newest message opens by itself; older ones stay folded unless opened by hand.
    const latest = id === (getContext()?.chat?.length ?? 0) - 1 || id === latestReplyId();
    const open = sectionOpen.has(key) ? sectionOpen.get(key) : latest;

    const bar = el('div', 'sillynpc-is-bar snpc-cog-bar-row');
    const caret = el('i', `fa-solid ${open ? 'fa-chevron-down' : 'fa-chevron-right'} snpc-cog-caret`);
    const title = el('span', 'sillynpc-is-title', 'Cognition');
    const said = groups.map(g => `${g.items.length} ${g.items.length === 1 ? g.one : g.many}`).join(' · ');
    const status = el('span', 'sillynpc-is-status notes', working ? 'reading…' : failure ? `failed: ${failure}` : said);
    const head = el('div', 'snpc-cog-head');
    head.append(caret, title, status);
    head.title = open ? 'Fold' : 'Show what Cognition kept from this message';
    if (groups.length) head.addEventListener('click', (e) => { e.stopPropagation(); sectionOpen.set(key, !open); redraw(id); });
    const again = iconButton('fa-arrows-rotate', 'Read this message again (replaces what it kept, except what you put right)', () => runLightPass(id, { pulled: true, force: true }));
    const check = iconButton('fa-people-arrows', 'Check relationships now', () => runCheck(id, { pulled: true, force: true }));
    // On the left: the swipe arrows and their counter stand at the right end of the last message.
    bar.append(again, check, head);
    section.append(bar);

    if (open && (groups.length || forms.length)) {
        // A plain block like the other trackers', dressed in the chosen look; each row's slot then gets its undo button.
        const chosen = `${getContext()?.chatId ?? ''}|${key}`;
        const sorted = sortedGroups(groups, { roster, stands, store, by: cs.groupBy, only: sectionOnly.get(chosen) || '' });
        const showOnly = (who) => { sectionOnly.set(chosen, who); sectionOpen.set(key, true); redraw(id); };
        const { html, rows } = cognitionBlockHtml(sorted.groups);
        if (html || forms.length) {
            const body = el('div', 'sillynpc-is-body snpc-cog-body');
            if (html) body.innerHTML = dressBlock(html);
            if (items.length > 1) section.append(sortBar(sorted.everyone, items.length, sorted.only, showOnly));
            section.append(body);
            const left = new Set(forms);
            for (const slot of body.querySelectorAll('[data-cog-ref]')) {
                const it = rows[Number(slot.getAttribute('data-cog-ref'))]?.item;
                const form = it && it.kind !== 'also' && formFor(forms, it);
                if (form) {
                    left.delete(form);
                    const row = slot.parentElement;
                    slot.remove();
                    row.after(form.host);
                } else if (it?.kind === 'also') {
                    const all = iconButton('fa-arrow-right', `Show everything about ${it.name}`, () => showOnly(it.id));
                    all.classList.add('snpc-cog-also-btn');
                    slot.replaceWith(all);
                } else if (it) {
                    const acts = el('span', 'snpc-cog-row-acts');
                    acts.append(editButton(it, message, id));
                    if (it.record) acts.append(undoButton(it, id));
                    slot.replaceWith(acts);
                } else slot.remove();
            }
            // Its row went while the form was open (the message was read again): what was typed is still there to save.
            for (const form of left) body.prepend(form.host);
        }
    }
    place(mesEl, section);
    if (had?.isConnected && had !== document.activeElement) had.focus({ preventScroll: true });
}

function redraw(messageId) {
    try { drawSection(document.querySelector(`#chat .mes[mesid="${messageId}"]`)); } catch (err) { debugLog('Cognition section failed', err); }
}

function addReadButton(mesEl) {
    const toolbar = mesEl?.querySelector?.('.extraMesButtons');
    if (!toolbar) return;
    const old = toolbar.querySelector('.snpc-cog-read-btn');
    if (!cognitionSettings().readButton || !active()) { old?.remove(); return; }
    if (old) return;
    const btn = el('div', 'mes_button snpc-cog-read-btn fa-solid fa-brain');
    btn.title = 'Cognition: read this message for what each character will remember';
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(mesEl.getAttribute('mesid'));
        runLightPass(id, { pulled: true, force: true });
    });
    toolbar.insertBefore(btn, toolbar.firstChild);
}

/* ---- hidden identities --------------------------------------------------------------- */

/** Keeps each hidden identity as a secret of the pair, with a row for everyone listed as knowing. */
export function syncIdentityKnowledge() {
    try {
        if (!cognitionSettings().enabled) return null;
        const store = cognitionStore();
        if (!store) return null;
        const result = syncIdentities(store, keyedCards(), cognitionRoster());
        if (result.added || result.removed) saveCognitionStore();
        return result;
    } catch (err) { debugLog('Cognition identity sync failed', err); return null; }
}

/* ---- wiring -------------------------------------------------------------------------- */

/** A swipe read before brings back what it kept, with no new request; one never read is read. */
function showAgain(id, message) {
    const mem = remembered(message);
    const key = readKey(id, message.swipe_id ?? 0);
    runLightPass(id).then(() => {
        if (mem?.check && !findRead(cognitionStore(), key, 'check')) return runCheck(id);
        return null;
    }).catch(err => console.warn(LOG_PREFIX, err));
}

export function initCognitionExtract() {
    initCognitionFix();
    eventSource.on(RIVALRY_REMOVED_EVENT, (fight) => { forgetFightStanding(fight); forgetFightDeaths(fight); });
    eventSource.on(ACTIVITY_SHARED_EVENT, activityShared);
    eventSource.on(WHO_CHOSEN_EVENT, async () => {
        const waited = [...unread.values()].filter(w => w.chatId === getContext()?.chatId).sort((a, b) => a.messageId - b.messageId);
        unread.clear();
        for (const w of waited) await runLightPass(w.messageId, w.options).catch(err => console.warn(LOG_PREFIX, 'Cognition: a waiting read failed', err));
    });
    // First, so what goes to the story and to the calendar no longer holds the reply that is written anew.
    eventSource.makeFirst(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
        if (dryRun) return;
        syncIdentityKnowledge();
        syncKinKnowledge();
        if (type !== 'regenerate') return;
        try {
            // A regenerate throws the newest reply away, so what was read from it goes too.
            const id = latestReplyId();
            const chat = getContext()?.chat || [];
            // Only when that reply is the last message: with your own message last there is no reply
            // to throw away, and the one before it keeps what was read from it.
            if (id < 0 || id !== chat.length - 1) return;
            const message = chat[id];
            const store = message ? cognitionStore() : null;
            if (!store) return;
            const swipeId = message.swipe_id ?? 0;
            const keys = [...new Set(store.reads.filter(r => r.messageId === id && r.swipeId === swipeId).map(r => r.key))];
            for (const k of keys) revertRead(store, k);
            forget(message);
            if (keys.length) saveCognitionStore();
        } catch (err) { debugLog('Cognition regenerate cleanup failed', err); }
    });

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => {
        if (!active()) return;
        const id = Number(messageId);
        const message = getContext()?.chat?.[id];
        if (type === 'continue' && message) forget(message, { keepFixes: true });
        runLightPass(id, { force: type === 'continue' }).catch(err => console.warn(LOG_PREFIX, err));
    });

    // Only one swipe is the story: what other swipes of this message added is taken back.
    onSwipe((id, how) => {
        try {
            const message = getContext()?.chat?.[id];
            const store = cognitionStore();
            if (!message || !store) return;
            const swipeId = message.swipe_id ?? 0;
            const gone = readsOfOtherSwipes(store, id, swipeId);
            for (const k of gone) revertRead(store, k);
            if (gone.length) saveCognitionStore();
            // Nothing is written yet: the text is still the old reply's.
            if (how === 'writing' || !active()) return;
            showAgain(id, message);
        } catch (err) { console.warn(LOG_PREFIX, 'Cognition swipe failed', err); }
    });

    onSwipeDeleted((id, at) => {
        const message = getContext().chat[id];
        const store = cognitionStore();
        if (!store) return;
        withoutSwipe(message, EXTRA_KEY, at);
        const keys = [...new Set(store.reads.filter(r => r.messageId === id).map(r => r.key))];
        for (const k of keys) revertRead(store, k);
        if (keys.length) saveCognitionStore();
        getContext().saveChat?.();
        if (active()) showAgain(id, message);
    });

    eventSource.on(MESSAGE_RENDERED_EVENT, (mesEl) => {
        try { addReadButton(mesEl); drawSection(mesEl); } catch (err) { debugLog('Cognition section failed', err); }
    });

    eventSource.on(COGNITION_CHANGED_EVENT, () => {
        try {
            const ids = new Set([...document.querySelectorAll('#chat .mes .snpc-cog-section')].map(s => s.closest('.mes')?.getAttribute('mesid')));
            const latest = latestReplyId();
            if (latest >= 0) ids.add(String(latest));
            for (const id of ids) if (id !== null && id !== undefined) redraw(id);
        } catch (err) { debugLog('Cognition sections failed', err); }
    });

    // Sorted another way under one reply: every open tracker follows.
    eventSource.on(COGNITION_GROUP_EVENT, () => {
        try { for (const s of document.querySelectorAll('#chat .mes .snpc-cog-section')) drawSection(s.closest('.mes')); } catch (err) { debugLog('Cognition sections failed', err); }
    });

    // A Look picked in any tracker's menu redraws every Cognition tracker in it.
    eventSource.on(TRACKER_LOOK_CHANGED_EVENT, () => {
        try { document.querySelectorAll('#chat .mes').forEach(drawSection); } catch (err) { debugLog('Cognition sections failed', err); }
    });

    eventSource.on(event_types.CHAT_CHANGED, () => { busy.clear(); waiting.clear(); failures.clear(); unread.clear(); syncIdentityKnowledge(); syncKinKnowledge(); });
}
