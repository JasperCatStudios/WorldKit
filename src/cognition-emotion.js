import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { extension_settings } from '../../../../extensions.js';
import { getSettings } from './settings.js';
import { tellApart } from './who.js';
import { buildMarkerRegex, getMarkerPair } from './speaker-marker.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { onSwipe } from './swipe-settle.js';
import { isCurrentReply } from './after-reply.js';
import { cognitionSettings, cognitionStore, cognitionRoster, saveCognitionStore } from './cognition.js';
import { storyTextOf } from './cognition-extract-core.js';
import { splitBySpeaker, partsToLabel, withFeelings, withoutReply, cleanLabel, EMOTION_PARTS_MAX } from './cognition-emotion-core.js';

/**
 * WorldKit Cognition: how each character feels now, the browser side (fork). The rules are in
 * cognition-emotion-core.js.
 *
 * After each reply, each character who speaks in it is labelled by SillyTavern's own Expressions
 * classifier, with whatever Expressions is set to use (Local, Extras, LLM, WebLLM). With
 * Expressions off or set to None, or Cognition's Check Emotions off, nothing is asked. A failure
 * changes nothing: recall goes on without feelings.
 */

/** With an LLM labelling, each label is one more request on the main API, so fewer are asked. */
const LLM_PARTS_MAX = 3;

/** Whether Cognition's Check Emotions is labelling each speaker (scene-sprites.js reads its labels instead of asking again). */
export const emotionsActive = () => Boolean(getSettings().enabled && cognitionSettings().enabled && cognitionSettings().emotions);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let expressions = null;
let warned = false;

/** SillyTavern's Expressions module, or null when it is not there. */
export async function expressionsModule() {
    if (expressions) return expressions;
    try {
        expressions = await import('../../../expressions/index.js');
    } catch (err) {
        if (!warned) { warned = true; console.warn(LOG_PREFIX, 'Cognition could not reach SillyTavern\'s Expressions, so it cannot check emotions.', err); }
        return null;
    }
    return expressions;
}

/** The Expressions classifier SillyTavern is set to use, or '' when none. */
export function classifierApi() {
    const s = extension_settings?.expressions;
    if (!s || s.api === undefined || s.api === null) return '';
    // EXPRESSION_API.none is 99 in SillyTavern; a missing or none setting means no classifier.
    return Number(s.api) === 99 ? '' : s.api;
}

/** Waits while SillyTavern is still writing a reply, so a label never races the story model. */
export async function waitUntilIdle() {
    await sleep(400);
    for (let i = 0; i < 240; i++) {
        const stop = document.getElementById('mes_stop');
        if (!stop || getComputedStyle(stop).display === 'none') return;
        await sleep(500);
    }
}

/** The labels of each swipe, kept on the message, so a swipe back needs no classifier. */
const EXTRA_KEY = 'worldkit_feelings';
const keptLabels = (message) => message?.extra?.[EXTRA_KEY]?.[String(message.swipe_id ?? 0)] || null;

const running = new Set();

/** Labels each speaker of one reply and keeps the labels. Never throws. */
export async function checkEmotions(messageId) {
    const at = `${getContext()?.chatId}:${messageId}:${getContext()?.chat?.[messageId]?.swipe_id ?? 0}`;
    if (!emotionsActive() || running.has(at)) return 0;
    const api = classifierApi();
    if (api === '') return 0;
    running.add(at);
    try {
        const { chatId } = getContext();
        const message = getContext().chat?.[messageId];
        const swipeId = message?.swipe_id ?? 0;
        await waitUntilIdle();
        if (!isCurrentReply(getContext(), chatId, messageId, message, swipeId)) return 0;
        if (!message || message.is_user || message.is_system) return 0;
        const mod = await expressionsModule();
        if (!mod?.getExpressionLabel) return 0;
        let marker = {};
        try { marker = getMarkerPair(); } catch { /* defaults */ }
        const text = storyTextOf(tellApart(message.mes, messageId, buildMarkerRegex()), getSettings().characters || [], marker);
        const roster = cognitionRoster(messageId);
        const isLlm = Number(api) === 2 || Number(api) === 3;
        const parts = partsToLabel(splitBySpeaker(text, marker, message.name || ''), isLlm ? LLM_PARTS_MAX : EMOTION_PARTS_MAX)
            .map(p => ({ ...p, id: roster.idOf(p.name) }))
            .filter(p => p.id);
        const labels = [];
        for (const p of parts) {
            try {
                const label = cleanLabel(await mod.getExpressionLabel(p.text));
                if (label) labels.push({ id: p.id, label });
            } catch (err) { debugLog('Cognition: one emotion label failed', err); }
            // The chat changed or the reply was swiped while the classifier worked.
            if (!isCurrentReply(getContext(), chatId, messageId, message, swipeId)) return 0;
        }
        if (!labels.length) return 0;
        const store = cognitionStore();
        if (!store) return 0;
        message.extra = message.extra || {};
        message.extra[EXTRA_KEY] = { ...message.extra[EXTRA_KEY], [String(swipeId)]: labels };
        getContext().saveChat?.();
        store.feelings = withFeelings(withoutReply(store.feelings, messageId), labels, messageId);
        saveCognitionStore();
        debugLog('Cognition: emotions', labels);
        return labels.length;
    } catch (err) {
        console.warn(LOG_PREFIX, 'Cognition could not check emotions', err);
        return 0;
    } finally {
        running.delete(at);
    }
}

/** Drops what one reply said about feelings, when that reply changes or goes. */
function forgetReply(messageId) {
    const store = cognitionStore();
    if (!store?.feelings) return;
    const before = Object.keys(store.feelings).length;
    store.feelings = withoutReply(store.feelings, messageId);
    if (Object.keys(store.feelings).length !== before) saveCognitionStore();
}

/** A swipe takes back how the other reply left people feeling, and brings back what this one said, if it was labelled. */
function swiped(messageId, how) {
    const message = getContext()?.chat?.[messageId];
    const labels = how === 'writing' || !emotionsActive() ? null : keptLabels(message);
    const store = labels ? cognitionStore() : null;
    if (store) {
        store.feelings = withFeelings(withoutReply(store.feelings, messageId), labels, messageId);
        saveCognitionStore();
    } else if (how !== 'written') forgetReply(messageId);
    // A reply stopped midway, which SillyTavern does not say was written.
    if (!labels && how === 'written') checkEmotions(messageId).catch(err => console.warn(LOG_PREFIX, err));
}

export function initCognitionEmotion() {
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId) => {
        if (!emotionsActive()) return;
        checkEmotions(Number(messageId)).catch(err => console.warn(LOG_PREFIX, err));
    });
    onSwipe((messageId, how) => {
        try { swiped(messageId, how); } catch (err) { debugLog('Cognition: emotion swipe cleanup failed', err); }
    });
    eventSource.on(event_types.MESSAGE_DELETED, () => {
        // Message numbers move after a delete, so a feeling from a reply that is gone or moved is dropped.
        try {
            const store = cognitionStore();
            const chat = getContext()?.chat || [];
            if (!store?.feelings) return;
            const kept = Object.fromEntries(Object.entries(store.feelings).filter(([, f]) => f.messageId >= 0 && f.messageId < chat.length && !chat[f.messageId]?.is_user));
            if (Object.keys(kept).length !== Object.keys(store.feelings).length) { store.feelings = kept; saveCognitionStore(); }
        } catch (err) { debugLog('Cognition: emotion delete cleanup failed', err); }
    });
}
