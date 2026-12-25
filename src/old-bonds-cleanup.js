import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { saveChatDebounced, saveSettingsDebounced } from '../../../../../script.js';
import { extension_settings } from '../../../../extensions.js';
import { collectionId } from './vector-core.js';
import { purgeCollection } from './vector-service.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { withoutOldBondScripts, stripOldBondsFromChat, OLD_BOND_VECTOR_MODULE } from './old-bonds-core.js';

/**
 * Takes out what the removed Bond Tracker left behind (fork). At start-up: its regex scripts in SillyTavern's Regex list
 * (the context saver Worldkit added itself, and any bond looks imported from the Content Kit). On every chat that is
 * opened: its record in the chat's metadata, what each message carried, and the vectors of its milestones.
 * Nothing is kept or backed up. The rules are in old-bonds-core.js.
 */

const VECTORS_META_KEY = 'sillynpc_vectors';

function cleanRegexList() {
    const { list, removed } = withoutOldBondScripts(extension_settings.regex);
    if (!removed.length) return;
    extension_settings.regex = list;
    saveSettingsDebounced();
    console.info(LOG_PREFIX, 'Removed the old Bond Tracker regex scripts:', removed.join(', '));
}

/** The bond milestones' vector collection, purged; its record is dropped once the purge has worked (or it held nothing). */
async function purgeBondVectors(meta) {
    const bag = meta?.[VECTORS_META_KEY];
    const manifest = bag && typeof bag === 'object' ? bag[OLD_BOND_VECTOR_MODULE] : null;
    if (!manifest) return false;
    if (manifest.key && Object.keys(manifest.entries || {}).length) {
        try {
            await purgeCollection(collectionId(OLD_BOND_VECTOR_MODULE, manifest.key));
        } catch (err) {
            // Ollama may be off: try again the next time this chat is opened.
            debugLog('Old bond vectors not purged yet', err);
            return false;
        }
    }
    delete bag[OLD_BOND_VECTOR_MODULE];
    return true;
}

async function cleanOpenChat() {
    const context = getContext();
    if (!context?.chatId || !context.chatMetadata) return;
    const chatId = context.chatId;
    const changed = stripOldBondsFromChat(context.chatMetadata, context.chat);
    const vectorsChanged = await purgeBondVectors(context.chatMetadata);
    // A purge takes a moment; if another chat was opened meanwhile, its own CHAT_CHANGED cleans it.
    if (getContext()?.chatId !== chatId) return;
    if (changed) saveChatDebounced();
    else if (vectorsChanged) getContext().saveMetadataDebounced?.();
    if (changed) debugLog('Deleted the old Bond Tracker data from this chat');
}

export function initOldBondsCleanup() {
    try { cleanRegexList(); } catch (err) { console.warn(LOG_PREFIX, 'Could not clean the old bond regex scripts', err); }
    eventSource.on(event_types.CHAT_CHANGED, () => {
        cleanOpenChat().catch(err => console.warn(LOG_PREFIX, 'Could not clean the old bond data', err));
    });
}
