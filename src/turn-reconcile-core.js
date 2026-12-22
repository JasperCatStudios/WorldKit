/**
 * Keeps per-reply records (the Inventory and Vitals turns) on their own messages after a delete (fork).
 *
 * Turns are kept by message index. SillyTavern says only how long the chat is after a delete, so
 * deleting an earlier message used to take back the newest reply's turn (its index was now past
 * the end) and leave every later turn on an index that now held another message. A turn that knows
 * its message's send date is matched to that message instead: kept where it still is, moved where
 * the message moved, and taken back only when its message is gone. Older turns, with no date, keep
 * the old rule (taken back when their index is past the end). Pure: no imports.
 *
 * @param {{ key: string, messageId: number, swipeId?: number, sendDate?: string }[]} turns
 * @param {{ send_date?: string }[]} chat
 * @param {number} newLength what SillyTavern said the chat's length is now
 * @returns {{ gone: string[], moved: { turn: object, at: number }[] }} gone: keys to take back, newest first
 */
export function reconcileTurns(turns, chat, newLength = chat?.length ?? 0) {
    const list = Array.isArray(chat) ? chat : [];
    const at = new Map();
    list.forEach((m, i) => { const d = String(m?.send_date ?? ''); if (d && !at.has(d)) at.set(d, i); });
    const gone = [];
    const moved = [];
    for (const t of Array.isArray(turns) ? turns : []) {
        if (!t || !Number.isInteger(t.messageId)) continue;
        if (!t.sendDate) {
            if (t.messageId >= Number(newLength)) gone.push(t);
            continue;
        }
        if (String(list[t.messageId]?.send_date ?? '') === t.sendDate) continue;
        const now = at.get(t.sendDate);
        if (now === undefined) gone.push(t);
        else moved.push({ turn: t, at: now });
    }
    gone.sort((a, b) => b.messageId - a.messageId);
    return { gone: gone.map(t => t.key), moved };
}
