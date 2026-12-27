import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { changeCognition, cognitionRoster, cognitionStore, COGNITION_CHANGED_EVENT } from './cognition.js';
import { findRead, readKey } from './cognition-store-core.js';
import { applyFixes, findAgain, fixEntry, followFixes, readOf, removeEntry } from './cognition-fix-core.js';
import { debugLog } from './constants.js';

/**
 * WorldKit Cognition: putting an entry right under its reply, the SillyTavern side (fork). The rules are in cognition-fix-core.js.
 *
 * A reply's fixes are kept on its message, by swipe, beside the answer its reading gave (cognition-extract.js), so they go wherever
 * the reply goes: a swipe, a branch, a chat brought over.
 */

export const EXTRA_KEY = 'worldkit_cognition';

const slotOf = (message, swipeId = message?.swipe_id ?? 0) => message?.extra?.[EXTRA_KEY]?.[String(swipeId)] ?? null;

/** The fixes of one reply, as its swipe on the screen has them. */
export const fixesOf = (message) => { const f = slotOf(message)?.fixes; return Array.isArray(f) ? f : []; };

function keepFixes(message, fixes) {
    message.extra = message.extra || {};
    const all = message.extra[EXTRA_KEY] = message.extra[EXTRA_KEY] || {};
    const k = String(message.swipe_id ?? 0);
    all[k] = { ...all[k], fixes };
    if (!fixes.length) delete all[k].fixes;
    getContext()?.saveChat?.();
}

/** Lays a reply's fixes over its reading, which was just kept in `store`. */
export function putFixesBack(store, message, read) {
    const fixes = fixesOf(message);
    if (!fixes.length || !read) return 0;
    const n = applyFixes(store, read, fixes);
    keepFixes(message, fixes);
    return n;
}

/** The message a form was opened on, as the open chat has it now: deleting an earlier one moves it. null when it is gone. */
export function messageOf({ chatId, messageId, sendDate, swipeId }) {
    const context = getContext();
    if (!context?.chatId || context.chatId !== chatId) return null;
    const chat = context.chat || [];
    const is = (m) => Boolean(m) && String(m.send_date ?? '') === sendDate && (m.swipe_id ?? 0) === swipeId;
    if (is(chat[messageId])) return { message: chat[messageId], id: messageId };
    const at = sendDate ? chat.findIndex(is) : -1;
    return at < 0 ? null : { message: chat[at], id: at };
}

/**
 * Saves what was changed on one entry of a reply. Throws, with words for the form, when it cannot; nothing is changed then.
 * @param {{ chatId: string, messageId: number, sendDate: string, swipeId: number }} where The reply the form was opened on.
 * @param {object} trace traceOf(...) of the entry when its form opened.
 * @param {string} pass The reading it came from.
 * @param {{ patch: object, people?: object[], heard?: string[], without?: string[] }} change As fixEntry takes it.
 */
export function saveFix(where, trace, pass, change) {
    const here = messageOf(where);
    if (getContext()?.chatId !== where.chatId) throw new Error('Another chat is open now. Go back to the chat this entry is from, then save.');
    if (!here) throw new Error('This reply is gone, or shows another swipe now, so nothing was saved.');
    const roster = cognitionRoster();
    const key = readKey(here.id, where.swipeId);
    return changeCognition((s) => {
        const id = findAgain(s, findRead(s, key, pass || 'light'), trace);
        if (!id) throw new Error('This entry was removed meanwhile, so there is nothing to change.');
        const read = readOf(s, trace.kind, id, key);
        // The reply that holds it: settled business can be an older one's. A reply on another swipe holds nothing any more.
        const owner = read ? getContext().chat?.[read.messageId] : null;
        // Saved after it was taken out: the person wants it after all.
        const fixes = owner ? fixesOf(owner).filter(f => !(f.gone && f.kind === trace.kind && f.id === trace.id)) : [];
        const done = fixEntry(s, { ...change, kind: trace.kind, id }, { read: owner ? read : null, fixes, nameOf: roster.nameOf });
        if (owner) keepFixes(owner, fixes);
        return done;
    });
}

/** The reply that holds an entry, as the open chat shows it: { read, owner }. owner is null for one that no shown reply holds. */
function holderOf(store, kind, id) {
    const read = readOf(store, kind, id);
    const message = read ? getContext()?.chat?.[read.messageId] : null;
    const owner = message && (message.swipe_id ?? 0) === read.swipeId && (!read.sendDate || String(message.send_date ?? '') === read.sendDate) ? message : null;
    return { read, owner };
}

/** The reply an entry belongs to, as saveFix wants it, or null for one nobody but the person holds. */
export function replyOf(kind, id) {
    const store = cognitionStore();
    const { read, owner } = store ? holderOf(store, kind, id) : {};
    return owner ? { chatId: getContext().chatId, messageId: read.messageId, sendDate: String(owner.send_date ?? ''), swipeId: read.swipeId } : null;
}

/** Takes an unfinished business out for good: from Cognition, the story and the calendar. Reading its reply again does not bring it back. */
export function removeLoop(id) {
    return changeCognition((s) => {
        const { read, owner } = holderOf(s, 'loop', id);
        const fixes = owner ? [...fixesOf(owner)] : [];
        const done = removeEntry(s, 'loop', id, { read: owner ? read : null, fixes });
        if (done && owner) keepFixes(owner, fixes);
        return done;
    });
}

/** Keeps the fixes in line when an entry is removed, or changed on another screen. */
function follow() {
    const chat = getContext()?.chat;
    if (!chat?.some(m => fixesOf(m).length)) return;
    const store = cognitionStore();
    for (const read of store?.reads || []) {
        const message = chat[read.messageId];
        if (!message || (message.swipe_id ?? 0) !== read.swipeId) continue;
        const fixes = fixesOf(message);
        if (!fixes.length) continue;
        const r = followFixes(store, read, fixes);
        if (r.changed) keepFixes(message, r.fixes);
    }
}

export function initCognitionFix() {
    eventSource.on(COGNITION_CHANGED_EVENT, () => { try { follow(); } catch (err) { debugLog('Cognition: fixes not brought in line', err); } });
}
