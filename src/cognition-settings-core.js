/**
 * WorldKit Cognition: settings (fork). Kept in settings.cognition and repaired on every read.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { GROUP_BY } from './cognition-group-core.js';
import { RECALL_AGENT_DEFAULTS, normalizeRecallAgent } from './cognition-agent-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const bool = (v, d) => (v === undefined ? d : Boolean(v));
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const pick = (v, table, d) => (Object.prototype.hasOwnProperty.call(table, v) ? v : d);

export const INJECT_POSITIONS = Object.freeze({ chat: 'In the chat', prompt: 'After the story string', before: 'Before the story string' });
export const INJECT_ROLES = Object.freeze({ system: 'System', user: 'User', assistant: 'Assistant' });
export const INJECT_WHO = Object.freeze({ scene: 'Who is in the scene', mentioned: 'Who was named lately' });
/** What marking a scene important does to what is sent (Jessica, Jan 1: optional, "some users just might want it to look nice"). */
export const INJECT_IMPORTANT = Object.freeze({ off: 'Only the look', first: 'Sent before others', always: 'Always sent' });

/** Starting weights for ranking memories and moments. Re-spread over the signals present. */
export const DEFAULT_WEIGHTS = Object.freeze({ importance: 35, similarity: 30, triggers: 20, recency: 10, emotion: 5 });

/** The places outside the story that get a Cognition block of their own (cognition-voice.js), as the settings name them. */
export const VOICE_PLACES = Object.freeze({ phone: 'Phone', activities: 'Activities', combat: 'Combat' });

export const COGNITION_DEFAULTS = Object.freeze({
    enabled: true,
    /** Minds: what each person remembers, read after each reply and sent to the story. Off: nothing is read and no minds are sent; the story record goes on. */
    minds: true,
    /** The light pass after every reply (events, memories, moments). */
    lightPass: true,
    /** Before a reading is kept, its notes that say he, she or they go back to the model once to be written with names. */
    fixPronouns: true,
    dropPronouns: false,
    sendStates: true,
    /** After each reply, each speaker is labelled by SillyTavern's Expressions classifier, for recall. */
    emotions: true,
    /** The relationship check, every this many replies (0: only when asked). */
    checkEvery: 4,
    /** A finished activity may change how the people who shared it see you: one request of its own, kept as that activity's. */
    activityBonds: true,
    /** At most this many pairs (one direction each) in one check. */
    checkPairs: 8,
    /** The slower pass for beliefs, rumors and merges, every this many replies (0: only when asked). */
    slowEvery: 10,
    /** Earlier messages sent with the one being read, for context. */
    contextMessages: 3,
    /** The most the Cognition connection may write for one pass. High, so a thinking model has room to reason and still answer. */
    maxTokens: 20000,
    /** Re-reading a chat that already exists: the context size to plan batches by (tokens). 0: the re-read profile's own. */
    rereadContext: 0,
    /** At most this many messages in one re-read request. */
    rereadPerBatch: 10,
    /** A short list under each reply of what was kept, with undo. */
    showSection: true,
    /** How entries are sorted in that list: character, activity or kind (cognition-group-core.js). */
    groupBy: 'character',
    /** The brain button in each message's toolbar, to read any message. */
    readButton: true,
    /** Family trees: the tree in each world sets family ties and sends family facts. A character with none sends nothing. */
    familyTrees: true,
    /** Circles: groups a character belongs to that are not family. */
    circles: true,
    /**
     * What else moves how two circles stand: a fight between their members, a truce, a war. All off until asked for.
     * reputation: what circles think of people is read and sent. now: the newest reply's section also lists where everyone stands.
     */
    standing: Object.freeze({ fights: false, truces: false, wars: false, reputation: true, now: true }),
    /** Who died in this story: read from replies, told by fights and missions, sent to the story. Nothing at all while everybody lives. */
    deaths: true,
    /** Open loops: promises, threats, debts, deadlines, plans and open questions, kept until the story settles them. */
    loops: true,
    /** Most open loops kept; past it the least worth goes (pinned ones and ones written by hand never do). */
    loopsOpenMax: 20,
    /** An open loop not talked about for this many messages is shown as maybe stale, with a Close button. 0: never. */
    loopsStaleAfter: 50,
    /** Settled loops kept, so you can see how each ended. */
    loopsClosedKeep: 10,
    /** The recall agent (cognition-agent-core.js): a few searches of its own before each reply, on its own connection. */
    recall: RECALL_AGENT_DEFAULTS,
    /**
     * The phone, the activities and the fights: a small block for whoever speaks there. `budget` is for one person (approx tokens),
     * `groupBudget` for several answering in one request, all together. `search`: find memories by meaning for each request (fights
     * ask several times a turn, so not there).
     */
    places: Object.freeze({
        phone: Object.freeze({ on: true, budget: 800, groupBudget: 1000, search: true }),
        activities: Object.freeze({ on: true, budget: 400, groupBudget: 600, search: true }),
        combat: Object.freeze({ on: true, budget: 300, groupBudget: 600, search: false }),
    }),
    /** The story so far (cognition-sofar-core.js): a running account of the whole chat, sent in place of the messages it covers. Off until asked for: it costs requests. */
    soFar: Object.freeze({
        on: false,
        /** The messages it covers are left out of the prompt. The chat itself is never changed. */
        leaveOut: true,
        /** The newest messages always sent word for word (approx tokens), or with keepBy 'messages' how many. */
        keepTokens: 22000,
        keepBy: 'tokens',
        keepMessages: 40,
        /** Where it goes (SOFAR_WHERE): 'start', before every message of the chat that is still sent; 'macro', only where {{cognition_record}} is. */
        where: 'start',
        /** With where 'chat': this many messages back. */
        depth: 4,
        role: 'system',
        /** The messages it covers are hidden in the chat as well (as /hide does), and shown again when they are no longer covered. */
        hide: false,
        /** 'short': the oldest scenes are sent short once it is over its room; 'full': every scene in its own words. */
        version: 'short',
        /** Past this the oldest parts are folded together (approx tokens). */
        budgetTokens: 8000,
        /** Room for details folding left out that fit the newest message (approx tokens), beside the Cognition block. */
        detailTokens: 1200,
        /** About this much of the chat goes into one part (approx tokens). */
        partTokens: 8000,
    }),
    inject: Object.freeze({
        enabled: true,
        position: 'chat',
        depth: 2,
        role: 'system',
        who: 'scene',
        scanDepth: 6,
        /** Approx tokens for the whole block: about what VectFox sends (Jessie, Dec 18). */
        budgetTokens: 4000,
        /** Most memories in the whole block, as VectFox caps its events; a memory several people share counts once. 0: no cap. */
        mostMemories: 10,
        /** Approx tokens for the story record: the events that fit the newest message, then the latest ones. Beside the block's own room. 0: none. */
        storyTokens: 1500,
        /** Someone the newest message names, though the scene tracker has not heard them lately, gets a section too (no secrets). */
        named: true,
        /** Each present character's own room for memories before the rest goes by relevance (their best one always goes when the block has room). */
        reserveTokens: 300,
        /** Recency halves every this many steps of story order. */
        halfLife: 40,
        /** Most memories and moments written out for one character. */
        perCharacter: 6,
        /** Most lines about secrets and what one character knows that others may not. */
        knowledgePerCharacter: 4,
        /** Most Family and Circles lines for one character (whole lines; one that does not fit is left out). */
        kinPerCharacter: 4,
        /** Most open loops written out for one character (and for the loops everyone knows of). */
        loopsPerCharacter: 3,
        boundaries: true,
        /** Each memory's cause and result ("Because:", "Then:"), when the reader wrote them. */
        causes: true,
        /** Scenes marked important: off (only the look), first (ranked before others), always (sent while their people are here, room allowing). */
        important: 'off',
        weights: DEFAULT_WEIGHTS,
    }),
});

export function normalizeWeights(raw) {
    const r = isObj(raw) ? raw : {};
    const out = {};
    for (const [k, d] of Object.entries(DEFAULT_WEIGHTS)) out[k] = int(r[k], 0, 100, d);
    return out;
}

export function normalizeInject(raw) {
    const r = isObj(raw) ? raw : {};
    const d = COGNITION_DEFAULTS.inject;
    return {
        enabled: bool(r.enabled, d.enabled),
        position: pick(r.position, INJECT_POSITIONS, d.position),
        depth: int(r.depth, 0, 100, d.depth),
        role: pick(r.role, INJECT_ROLES, d.role),
        who: pick(r.who, INJECT_WHO, d.who),
        scanDepth: int(r.scanDepth, 1, 50, d.scanDepth),
        // 1200 was the old default; a block that size sent no memories in a full scene (Dec 18).
        budgetTokens: r.sized ? int(r.budgetTokens, 100, 20000, d.budgetTokens) : (Number(r.budgetTokens) === 1200 ? d.budgetTokens : int(r.budgetTokens, 100, 20000, d.budgetTokens)),
        sized: true,
        mostMemories: int(r.mostMemories, 0, 100, d.mostMemories),
        storyTokens: int(r.storyTokens, 0, 20000, d.storyTokens),
        named: bool(r.named, d.named),
        reserveTokens: int(r.reserveTokens, 0, 4000, d.reserveTokens),
        halfLife: int(r.halfLife, 1, 1000, d.halfLife),
        perCharacter: int(r.perCharacter, 0, 30, d.perCharacter),
        knowledgePerCharacter: int(r.knowledgePerCharacter, 0, 20, d.knowledgePerCharacter),
        kinPerCharacter: int(r.kinPerCharacter, 0, 20, d.kinPerCharacter),
        loopsPerCharacter: int(r.loopsPerCharacter, 0, 20, d.loopsPerCharacter),
        boundaries: bool(r.boundaries, d.boundaries),
        causes: bool(r.causes, d.causes),
        important: pick(r.important, INJECT_IMPORTANT, d.important),
        weights: normalizeWeights(r.weights),
    };
}

export const SOFAR_KEEP_BY = Object.freeze({ tokens: 'By tokens', messages: 'By messages' });
export const SOFAR_WHERE = Object.freeze({ start: 'At the start of the chat', before: 'Before the story string', prompt: 'After the story string', chat: 'In the chat, some messages back', macro: 'Only where {{cognition_record}} is' });
export const SOFAR_VERSIONS = Object.freeze({ short: 'Short lines for the oldest scenes, when it is over its room', full: 'Every scene in full' });

export function normalizeSoFarSettings(raw) {
    const r = isObj(raw) ? raw : {};
    const d = COGNITION_DEFAULTS.soFar;
    return {
        on: bool(r.on, d.on), leaveOut: bool(r.leaveOut, d.leaveOut),
        keepTokens: int(r.keepTokens, 2000, 1000000, d.keepTokens),
        keepBy: pick(r.keepBy, SOFAR_KEEP_BY, d.keepBy),
        keepMessages: int(r.keepMessages, 4, 100000, d.keepMessages),
        where: pick(r.where, SOFAR_WHERE, d.where),
        depth: int(r.depth, 0, 10000, d.depth),
        role: pick(r.role, INJECT_ROLES, d.role),
        version: pick(r.version, SOFAR_VERSIONS, d.version),
        hide: bool(r.hide, d.hide),
        budgetTokens: int(r.budgetTokens, 1000, 100000, d.budgetTokens),
        detailTokens: int(r.detailTokens, 0, 10000, d.detailTokens),
        partTokens: int(r.partTokens, 1000, 50000, d.partTokens),
    };
}

export function normalizePlaces(raw) {
    const r = isObj(raw) ? raw : {};
    const out = {};
    for (const [id, d] of Object.entries(COGNITION_DEFAULTS.places)) {
        const p = isObj(r[id]) ? r[id] : {};
        out[id] = {
            on: bool(p.on, d.on),
            budget: int(p.budget, 100, 8000, d.budget),
            groupBudget: int(p.groupBudget, 100, 8000, d.groupBudget),
            search: bool(p.search, d.search),
        };
    }
    return out;
}

/** The Reply Budget Cognition shipped with before 20000. */
export const OLD_REPLY_BUDGET = 1500;

/**
 * Moves an install's Reply Budget from the old default to the new one, once.
 *
 * A thinking model spent all of 1500 on its reasoning and sent back an empty reply, so the
 * default went up to 20000. settings.cognition is written back whole on every read, so an
 * install that never touched the setting holds the old 1500 and would never see the new
 * default. Exactly 1500 was the shipped value, so it moves up; any other number was chosen
 * and stays. The flag keeps a 1500 that someone sets afterwards.
 *
 * @param {object} settings The extension's settings (settings.cognition inside). Mutated.
 * @returns {boolean} Whether the budget was raised.
 */
export function raiseOldReplyBudget(settings) {
    if (!isObj(settings) || settings.cognitionReplyBudgetRaised) return false;
    settings.cognitionReplyBudgetRaised = true;
    if (!isObj(settings.cognition) || Number(settings.cognition.maxTokens) !== OLD_REPLY_BUDGET) return false;
    settings.cognition.maxTokens = COGNITION_DEFAULTS.maxTokens;
    return true;
}

/** The whole settings object, repaired. Safe on undefined and on garbage. */
export function normalizeCognitionSettings(raw) {
    const r = isObj(raw) ? raw : {};
    const d = COGNITION_DEFAULTS;
    return {
        enabled: bool(r.enabled, d.enabled),
        minds: bool(r.minds, d.minds),
        lightPass: bool(r.lightPass, d.lightPass),
        fixPronouns: bool(r.fixPronouns, d.fixPronouns),
        dropPronouns: bool(r.dropPronouns, d.dropPronouns),
        sendStates: bool(r.sendStates, d.sendStates),
        emotions: bool(r.emotions, d.emotions),
        checkEvery: int(r.checkEvery, 0, 50, d.checkEvery),
        activityBonds: bool(r.activityBonds, d.activityBonds),
        checkPairs: int(r.checkPairs, 1, 30, d.checkPairs),
        slowEvery: int(r.slowEvery, 0, 200, d.slowEvery),
        contextMessages: int(r.contextMessages, 0, 20, d.contextMessages),
        maxTokens: int(r.maxTokens, 200, 32000, d.maxTokens),
        rereadContext: Number(r.rereadContext) <= 0 ? 0 : int(r.rereadContext, 512, 2000000, d.rereadContext),
        rereadPerBatch: int(r.rereadPerBatch, 1, 40, d.rereadPerBatch),
        showSection: bool(r.showSection, d.showSection),
        groupBy: pick(r.groupBy, GROUP_BY, d.groupBy),
        readButton: bool(r.readButton, d.readButton),
        familyTrees: bool(r.familyTrees, d.familyTrees),
        circles: bool(r.circles, d.circles),
        deaths: bool(r.deaths, d.deaths),
        standing: { fights: bool(r.standing?.fights, d.standing.fights), truces: bool(r.standing?.truces, d.standing.truces), wars: bool(r.standing?.wars, d.standing.wars), reputation: bool(r.standing?.reputation, d.standing.reputation), now: bool(r.standing?.now, d.standing.now) },
        loops: bool(r.loops, d.loops),
        loopsOpenMax: int(r.loopsOpenMax, 1, 200, d.loopsOpenMax),
        loopsStaleAfter: int(r.loopsStaleAfter, 0, 5000, d.loopsStaleAfter),
        loopsClosedKeep: int(r.loopsClosedKeep, 0, 200, d.loopsClosedKeep),
        recall: normalizeRecallAgent(r.recall),
        places: normalizePlaces(r.places),
        soFar: normalizeSoFarSettings(r.soFar),
        inject: normalizeInject(r.inject),
    };
}
