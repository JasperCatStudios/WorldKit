import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { saveChatDebounced } from '../../../../../script.js';
import { collectionId } from './vector-core.js';
import { purgeCollection } from './vector-service.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { stripOldMemoryFromChat, OLD_MEMORY_VECTOR_MODULE } from './old-memory-core.js';

/**
 * Takes out what the removed Memory module left behind (fork), on every chat that is opened: its record in the chat's
 * metadata, what each message carried, and the vectors of its memories. Nothing is kept or backed up.
 */

const VECTORS_META_KEY = 'sillynpc_vectors';

/** The memories' vector collection, purged; its record is dropped once the purge has worked (or it held nothing). */
async function purgeMemoryVectors(meta) {
    const bag = meta?.[VECTORS_META_KEY];
    const manifest = bag && typeof bag === 'object' ? bag[OLD_MEMORY_VECTOR_MODULE] : null;
    if (!manifest) return false;
    if (manifest.key && Object.keys(manifest.entries || {}).length) {
        try {
            await purgeCollection(collectionId(OLD_MEMORY_VECTOR_MODULE, manifest.key));
        } catch (err) {
            // Ollama may be off: try again the next time this chat is opened.
            debugLog('Old memory vectors not purged yet', err);
            return false;
        }
    }
    delete bag[OLD_MEMORY_VECTOR_MODULE];
    return true;
}

async function cleanOpenChat() {
    const context = getContext();
    if (!context?.chatId || !context.chatMetadata) return;
    const chatId = context.chatId;
    const changed = stripOldMemoryFromChat(context.chatMetadata, context.chat);
    const vectorsChanged = await purgeMemoryVectors(context.chatMetadata);
    // A purge takes a moment; if another chat was opened meanwhile, its own CHAT_CHANGED cleans it.
    if (getContext()?.chatId !== chatId) return;
    if (changed) saveChatDebounced();
    else if (vectorsChanged) getContext().saveMetadataDebounced?.();
    if (changed) debugLog('Deleted the old Memory module data from this chat');
}

export function initOldMemoryCleanup() {
    eventSource.on(event_types.CHAT_CHANGED, () => {
        cleanOpenChat().catch(err => console.warn(LOG_PREFIX, 'Could not clean the old memory data', err));
    });
}
