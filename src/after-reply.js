import { eventSource, event_types } from '../../../../events.js';
import { is_send_press } from '../../../../../script.js';
import { is_group_generating } from '../../../../group-chats.js';

/**
 * Knows when SillyTavern is writing a story reply, so that nothing which reads replies asks a model anything before the reply is
 * complete (fork).
 *
 * The Stop button alone does not say it: it shows only after everything that waits on GENERATION_STARTED (a memory search, the recall
 * agent, which shows it only for its own part), which can take many seconds, and one reply can be written in several goes (Auto-Continue, a tool, a group). So a reply counts
 * as being written from GENERATION_STARTED until the Stop button and SillyTavern's own "sending" mark are both gone.
 */

const LOOK_EVERY = 250;
/** Looks in a row that must find nothing being written: the next go of an Auto-Continue starts a moment after the last one ends. */
const QUIET_LOOKS = 3;
/** After the work before a reply, the Stop button shows in a moment. If it never does, no reply is coming. */
const STOP_BUTTON_MS = 15000;
/** Work before a reply that never ends must not hold the readers for good. */
const BEFORE_MOST_MS = 600000;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/** The reply asked for and not seen being written yet: { at, readyAt } (readyAt: the work before it is done), or null. */
let coming = null;
let wired = false;

const isStory = (type, dryRun) => !dryRun && type !== 'quiet' && type !== 'impersonate';

/** Follows SillyTavern's generations. Called at start-up, and by whoever waits, once. */
export function initAfterReply() {
    if (wired) return;
    wired = true;
    eventSource.makeFirst(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
        if (isStory(type, dryRun)) coming = { at: Date.now(), readyAt: 0 };
    });
    eventSource.makeLast(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
        if (coming && isStory(type, dryRun)) coming.readyAt = Date.now();
    });
    // Said when the Stop button goes, and when a reply is there. The other marks say whether anything is still being written.
    const done = () => { if (coming?.readyAt) coming = null; };
    eventSource.on(event_types.GENERATION_ENDED, done);
    eventSource.makeFirst(event_types.CHARACTER_MESSAGE_RENDERED, done);
    eventSource.on(event_types.CHAT_CHANGED, () => { coming = null; });
}

/**
 * Work that a reply waits for and that can take long (the recall agent). The listener above that says the work is done was put last when
 * WorldKit started, and later listeners come after it, so such work says itself when it is done.
 * @returns {() => void} call it when the work is done
 */
export function workBeforeReply() {
    const reply = coming;
    if (reply) reply.readyAt = 0;
    return () => { if (reply) reply.readyAt = Date.now(); };
}

function stopShown() {
    const stop = document.getElementById('mes_stop');
    return Boolean(stop) && getComputedStyle(stop).display !== 'none';
}

/** Whether a story reply is being written, or is about to be. */
export function replyComing() {
    // While the work before a reply still runs, the recall agent shows the button too (recall-stop.js): the reply is still coming then.
    if (stopShown()) { if (coming?.readyAt) coming = null; return true; }
    if (is_send_press === true || is_group_generating === true) return true;
    if (!coming) return false;
    const now = Date.now();
    if (coming.readyAt ? now - coming.readyAt > STOP_BUTTON_MS : now - coming.at > BEFORE_MOST_MS) coming = null;
    return Boolean(coming);
}

/**
 * Waits until no reply is being written, however long that takes.
 * @param {() => boolean} [isCurrent] false once the caller's reply is gone or swiped away: the wait ends
 * @returns {Promise<boolean>} whether to go on
 */
export async function waitUntilIdle(isCurrent = () => true) {
    initAfterReply();
    for (let quiet = 0; quiet < QUIET_LOOKS;) {
        await sleep(LOOK_EVERY);
        if (!isCurrent()) return false;
        quiet = replyComing() ? 0 : quiet + 1;
    }
    return true;
}

let pending = Promise.resolve();

/** Runs tracker reads one after another, each after the story reply is complete. */
export function queueAfterReply(task, isCurrent) {
    const work = pending.then(async () => (await waitUntilIdle(isCurrent) ? task() : undefined));
    pending = work.catch(() => {});
    return work;
}

/** A reply can be replaced while waiting for the story or the tracker connection. */
export function isCurrentReply(context, chatId, messageId, message, swipeId) {
    return context.chatId === chatId
        && context.chat?.[messageId] === message
        && (message.swipe_id ?? 0) === swipeId;
}
