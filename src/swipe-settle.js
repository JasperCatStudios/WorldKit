import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { debugLog } from './constants.js';
import { initAfterReply, replyComing } from './after-reply.js';

/**
 * Tells the trackers and Cognition what became of a swipe (fork).
 *
 * SillyTavern says MESSAGE_SWIPED for two different things: a swipe to a reply that is there, and a swipe that is about to write a new
 * one. In the second case the message still holds the old reply's text under the new swipe number, and what comes of it is not always
 * said: a swipe that fails, or is stopped before a word came, is put back to the old reply with no event at all, and one stopped midway
 * keeps what was written with no event either. So a reader that starts on the event reads the wrong text, and one that takes the old
 * reply's values back on the event never puts them there again.
 *
 * onSwipe(fn) calls fn(messageId, how) with
 *   'shown'    the swipe shows a reply that is there: bring back what was read from it, or read it
 *   'writing'  a new reply is about to be written: take back what the old one did, read nothing yet
 *   'written'  the new reply is there: read it (unless CHARACTER_MESSAGE_RENDERED already has)
 *   'back'     no new reply came, and the old one is shown again: bring back what was read from it
 */

const LOOK_EVERY = 250;
/** A redraw soon after a swipe was put back is not a reply that has just arrived. */
const BACK_MS = 3000;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const handlers = [];
let newest = 0;
let back = { id: -1, at: 0 };

const hasSwipe = (message) => typeof message?.swipes?.[message.swipe_id ?? 0] === 'string';

function tell(messageId, how) {
    for (const fn of handlers) {
        try { fn(messageId, how); } catch (err) { console.warn('[Worldkit] A swipe was not followed', err); }
    }
}

/** Looks until the new reply is written or the old one is back. Nothing is told when the chat was left or another swipe came. */
async function follow(messageId, message) {
    const mine = ++newest;
    const { chatId } = getContext();
    const swipeId = message.swipe_id;
    let seen = null;
    for (;;) {
        await sleep(LOOK_EVERY);
        const context = getContext();
        if (mine !== newest || context?.chatId !== chatId || context.chat?.[messageId] !== message) return;
        if (message.swipe_id !== swipeId) {
            debugLog(`Swipe: no new reply came for message ${messageId}, the old one is back`);
            back = { id: messageId, at: Date.now() };
            tell(messageId, 'back');
            return;
        }
        // Complete only when nothing is being written and the text has stopped changing: some words are there from the first token on.
        const text = String(message.mes);
        const still = text === seen;
        seen = text;
        if (hasSwipe(message) && still && !replyComing()) {
            // Stopped before the first word: SillyTavern keeps its "..." (or nothing) as the reply, and there is nothing in it to read.
            if (!['', '...'].includes(text.trim())) tell(messageId, 'written');
            return;
        }
    }
}

function onSwiped(id) {
    const messageId = Number(id);
    const message = getContext()?.chat?.[messageId];
    if (!message) return;
    newest++;
    // Only a message that keeps swipes can be waiting for one.
    const writing = Array.isArray(message.swipes) && !hasSwipe(message);
    tell(messageId, writing ? 'writing' : 'shown');
    if (writing) follow(messageId, message).catch(err => console.warn('[Worldkit] A swipe was not followed', err));
}

/** Whether this message was just put back after a swipe that came to nothing. */
export const justPutBack = (messageId) => back.id === Number(messageId) && Date.now() - back.at < BACK_MS;

/**
 * Calls fn(messageId, swipeId) once a swipe was deleted and the reply after it, or before it, is on the screen. The swipes after it have
 * moved down by one: withoutSwipe says so to what a reader keeps on the message by swipe.
 */
export function onSwipeDeleted(fn) {
    if (!event_types.MESSAGE_SWIPE_DELETED) return;
    eventSource.on(event_types.MESSAGE_SWIPE_DELETED, (gone) => {
        const [messageId, swipeId] = [Number(gone?.messageId), Number(gone?.swipeId)];
        if (!Number.isInteger(swipeId) || !getContext()?.chat?.[messageId]) return;
        try { fn(messageId, swipeId); } catch (err) { console.warn('[Worldkit] A deleted swipe was not followed', err); }
    });
}

/** Takes one swipe out of what is kept under `key` on a message, on the reply that shows and on every swipe behind it. */
export function withoutSwipe(message, key, swipeId) {
    const places = new Set([message.extra, ...(message.swipe_info || []).map(i => i?.extra)]);
    for (const extra of places) {
        if (!extra?.[key]) continue;
        extra[key] = Object.fromEntries(Object.entries(extra[key]).filter(([k]) => Number(k) !== swipeId).map(([k, v]) => [Number(k) > swipeId ? String(k - 1) : k, v]));
    }
}

/** @param {(messageId: number, how: 'shown' | 'writing' | 'written' | 'back') => void} fn */
export function onSwipe(fn) {
    if (!handlers.length) {
        initAfterReply();
        eventSource.on(event_types.MESSAGE_SWIPED, onSwiped);
    }
    handlers.push(fn);
}
