/**
 * Whether a message has anything in it to read. The trackers (vitals, inventory, internal states, the
 * status tracker) read a reply to see what changed; an empty one, such as a blank greeting or a message
 * still being written when a chat opens, has nothing to read, and asking a model about it only costs a
 * request and fails.
 *
 * @param {{ mes?: any } | null | undefined} message
 */
/**
 * A note from SillyTavern itself (help, a comment, a welcome), not part of the story. A story message hidden with /hide or by
 * a summary extension carries the same is_system mark, but it did happen, so it is no note.
 */
export function isAppNote(message) {
    if (!message?.is_system) return false;
    const type = message.extra?.type;
    return Boolean(type && type !== 'narrator') || message.name === 'SillyTavern System';
}

export function hasReadableText(message) {
    return String(message?.mes ?? '').trim().length > 0;
}
