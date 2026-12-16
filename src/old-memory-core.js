/**
 * What the removed Memory module left in a chat (fork), and how to take it out. WorldKit Cognition replaces the
 * module; its old records are not kept. Pure: no DOM, no SillyTavern imports, so node can test it.
 */

/** The chat metadata key, and the key on each message's extra, that the Memory module wrote. */
export const OLD_MEMORY_KEY = 'worldkit_memory';
/** The Vectors module that held the memories. */
export const OLD_MEMORY_VECTOR_MODULE = 'memory';

/**
 * Deletes the Memory module's record from a chat's metadata and from every message, every swipe included.
 * @returns {boolean} whether anything was deleted
 */
export function stripOldMemoryFromChat(meta, chat) {
    let changed = false;
    if (meta && typeof meta === 'object' && OLD_MEMORY_KEY in meta) {
        delete meta[OLD_MEMORY_KEY];
        changed = true;
    }
    const dropFrom = (extra) => {
        if (extra && typeof extra === 'object' && OLD_MEMORY_KEY in extra) {
            delete extra[OLD_MEMORY_KEY];
            changed = true;
        }
    };
    for (const message of Array.isArray(chat) ? chat : []) {
        dropFrom(message?.extra);
        for (const swipe of Array.isArray(message?.swipe_info) ? message.swipe_info : []) dropFrom(swipe?.extra);
    }
    return changed;
}
