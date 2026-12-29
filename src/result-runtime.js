import { forStory } from './who.js';
import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import {
    setExtensionPrompt, extension_prompt_types, extension_prompt_roles, name1,
} from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { placeWritingPrompt, promptListAvailable } from './prompt-slot.js';
import { debugLog, PRODUCT_NAME } from './constants.js';
import {
    normalizeResultInjection, normalizePending, chooseResult, resultBlockText,
} from './result-injection.js';
import { drawKnife, spendKnife } from './knives-runtime.js';

/**
 * The SillyTavern side of result injection (fork): where the waiting report of a fight or a game is kept, how
 * the block is placed in the prompt (in SillyTavern's prompt list on Chat Completion, otherwise as an in-chat
 * prompt), and the per-turn cache that makes a swipe or a regenerate carry the same thing. The rules are in
 * result-injection.js.
 */

// 'knives' has no stored report: a knife is drawn from the characters in the scene at the moment it fires. Nor has 'spark':
// the dates of the open chat that the story has not heard of are looked up then.
export const RESULT_IDS = Object.freeze(['combat', 'games', 'levelup', 'knives', 'activities', 'spark']);
const KEYS = { combat: 'sillynpc_combat_result', games: 'sillynpc_games_result', levelup: 'sillynpc_levelup_result', knives: 'sillynpc_knives_result', activities: 'sillynpc_activities_result', spark: 'sillynpc_spark_result' };
const NAMES = { combat: 'Worldkit - Combat Result', games: 'Worldkit - Game Result', levelup: 'Worldkit - Level Up', knives: 'Worldkit - Twist', activities: 'Worldkit - Activity Result', spark: 'Worldkit - Spark Dates' };
const NOTICES = { combat: 'The combat result', games: 'The game result', levelup: 'The level-up', knives: 'A twist', activities: 'The activity result', spark: 'News of a date' };

const since = { combat: Infinity, games: Infinity, levelup: Infinity, knives: Infinity, activities: Infinity, spark: Infinity };   // replies since it last went; not saved
const turns = {};                                      // id -> { key, text } the decision made for the current turn

/** Where a report is looked up at the moment it goes, instead of kept here. `asked`: whatever it finds goes with the next reply, in every mode. */
const sources = { knives: { draw: drawKnife, spend: spendKnife, asked: false } };
/** @param {{ draw: () => ({ report: string }|null), spend: (drawn: object) => void, asked?: boolean }} source */
export function setResultSource(id, source) { sources[id] = source; }

function box(id) {
    const root = getSettings();
    if (!root.resultInjection || typeof root.resultInjection !== 'object' || Array.isArray(root.resultInjection)) root.resultInjection = {};
    const b = root.resultInjection[id] && typeof root.resultInjection[id] === 'object' ? root.resultInjection[id] : (root.resultInjection[id] = {});
    // Repaired in place, so the object the settings panel holds is always the saved one. Replacing it with a copy
    // left the panel editing a stale object, and every change was lost the next time the settings were read.
    // A level-up is meant to reach the story, so it starts on Always; a fight or a game starts Off.
    if (!b.cfg || typeof b.cfg !== 'object') b.cfg = id === 'levelup' ? { mode: 'always' } : {};
    Object.assign(b.cfg, normalizeResultInjection(b.cfg));
    b.pending = normalizePending(b.pending);
    b.armed = b.armed === true;
    if (typeof b.chat !== 'string') b.chat = '';
    return b;
}

const openChat = () => { try { return String(getContext()?.chatId ?? ''); } catch { return ''; } };

/** The waiting report, if it was made in the chat that is open now (one from before this was kept has no chat and goes anywhere). */
function pendingHere(b) {
    if (!b.pending) return null;
    return !b.chat || b.chat === openChat() ? b.pending : null;
}

/** The settings of one module's result injection (edited in place by the Modules tab). */
export function resultSettings(id) { return box(id).cfg; }

/** The waiting report, whether the next reply was asked for, and the mode. */
export function resultStatus(id) {
    const b = box(id);
    // For knives, "waiting" means somebody in the scene has an unused knife.
    const pending = sources[id] ? normalizePending({ text: sources[id].draw()?.report }) : pendingHere(b);
    return { pending, armed: b.armed && Boolean(pending || id === 'knives'), mode: b.cfg.mode };
}

/**
 * Keeps a finished fight or game's report for the story. Nothing is kept when the mode is off, unless forced: the
 * button in the fight or game window forces it, and the result then goes with the next reply on the default placement.
 * @returns {boolean} Whether it was kept.
 */
export function queueResult(id, text, { force = false, append = false } = {}) {
    const b = box(id);
    if (b.cfg.mode === 'off' && !force) return false;
    // append: a report that has not gone yet keeps its text and gains this (two fights before one reply)
    const here = pendingHere(b);
    const joined = append && here?.text ? `${here.text}\n${text}` : text;
    const pending = normalizePending({ text: joined, at: Date.now() });
    if (!pending) return false;
    b.pending = pending;
    // A fight in one chat is not the story of another: the report waits for the chat it was made in.
    b.chat = openChat();
    saveSettings();
    return true;
}

/** Changes part of the waiting report (to '' takes it out). True when it was in there. */
export function replaceResult(id, from, to = '') {
    const b = box(id);
    const text = pendingHere(b)?.text;
    if (!from || !text?.includes(from)) return false;
    b.pending = normalizePending({ ...b.pending, text: text.replace(from, () => to).replace(/\n{2,}/g, '\n') });
    if (!b.pending) b.armed = false;
    saveSettings();
    return true;
}

/** Asks for the waiting report to go with the next reply (or takes the request back). */
export function armResult(id, on) {
    const b = box(id);
    b.armed = Boolean(on);
    saveSettings();
}

/** Forgets the waiting report. */
export function clearResult(id) {
    const b = box(id);
    b.pending = null;
    b.armed = false;
    saveSettings();
}

function turnKey(type) {
    try {
        const ctx = getContext();
        const chat = Array.isArray(ctx.chat) ? ctx.chat.slice() : [];
        if ((type === 'regenerate' || type === 'swipe') && chat.length && !chat[chat.length - 1]?.is_user) chat.pop();
        // Your own new message is left out too: whether it is in the chat yet when this runs differs
        // between a send and a swipe, and the turn must key the same for both.
        while (chat.length && chat[chat.length - 1]?.is_user) chat.pop();
        const last = chat[chat.length - 1];
        return [ctx.chatId ?? '', chat.length, last?.send_date ?? '', String(last?.mes ?? '').length].join('|');
    } catch { return ''; }
}

/** Puts the block in the prompt, or takes it out (empty text). Same placement rules as the phone's texts. */
function place(id, text) {
    const cfg = box(id).cfg;
    if (cfg.inList && promptListAvailable()) {
        placeWritingPrompt(KEYS[id], forStory(text), { inList: true, depth: cfg.depth, order: cfg.order, name: NAMES[id] });
        return;
    }
    placeWritingPrompt(KEYS[id], '', { inList: false });
    const role = extension_prompt_roles[String(cfg.role).toUpperCase()] ?? extension_prompt_roles.SYSTEM;
    setExtensionPrompt(KEYS[id], forStory(text), extension_prompt_types.IN_CHAT, cfg.depth, false, role);
}

function blockFor(id, report) {
    const b = box(id);
    return resultBlockText({ id, report: report ?? pendingHere(b)?.text, user: name1 || 'the player', instruction: b.cfg.instruction });
}

/** What would go now, without spending the waiting report (or a knife). */
export function previewResult(id) {
    const b = box(id);
    const pending = sources[id] ? normalizePending({ text: sources[id].draw()?.report }) : pendingHere(b);
    const res = chooseResult({ cfg: { ...b.cfg, chance: 100 }, pending, armed: b.cfg.mode !== 'off', since: Infinity });
    return { fire: res.fire, reason: res.reason, text: res.fire ? blockFor(id, pending?.text) : '' };
}

function onGeneration(id, type, _options, dryRun) {
    if (dryRun) return;
    // A placed block stays until replaced: a background request or an impersonation gets none,
    // and the next story reply (a swipe too, from the turn cache) puts it back.
    if (type === 'quiet' || type === 'impersonate') { try { place(id, ''); } catch { /* not ready */ } return; }
    try {
        const b = box(id);
        const armed = b.armed || Boolean(sources[id]?.asked);
        // Off still delivers a result somebody asked for with the button.
        if (!getSettings().enabled || (b.cfg.mode === 'off' && !armed)) {
            placeWritingPrompt(KEYS[id], '', { inList: false });
            setExtensionPrompt(KEYS[id], '', extension_prompt_types.IN_CHAT, 0, false);
            return;
        }
        place(id, '');
        const key = turnKey(type);
        // a swipe or regenerate of the same turn: the same thing again, nothing spent twice. What was agreed since goes along when the turn had nothing yet
        if (key && turns[id] && turns[id].key === key && (turns[id].text || !sources[id]?.asked)) {
            if (turns[id].text) place(id, turns[id].text);
            return;
        }
        const drawn = sources[id] ? sources[id].draw() : null;
        const pending = sources[id] ? normalizePending({ text: drawn?.report }) : pendingHere(b);
        const res = chooseResult({ cfg: b.cfg, pending, armed, since: since[id] });
        if (!res.fire) {
            since[id] += 1;
            turns[id] = key ? { key, text: '' } : null;
            return;
        }
        const text = blockFor(id, pending?.text);
        place(id, text);
        if (drawn) sources[id].spend(drawn);   // a knife goes once, and so does a date
        b.pending = null;       // told to the story once
        b.armed = false;
        since[id] = 0;
        turns[id] = key ? { key, text } : null;
        saveSettings();
        if (b.cfg.notify && typeof toastr !== 'undefined') toastr.info(`${NOTICES[id] || 'The result'} went to the story.`, PRODUCT_NAME);
        debugLog(`Result injected for ${id} (${res.reason})`);
    } catch (err) {
        console.warn('[Worldkit] result injection failed', id, err);
    }
}

export function initResultInjection() {
    for (const id of RESULT_IDS) {
        eventSource.on(event_types.GENERATION_STARTED, (type, options, dryRun) => onGeneration(id, type, options, dryRun));
    }
}
