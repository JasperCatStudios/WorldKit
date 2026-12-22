import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getRequestHeaders } from '../../../../../script.js';
import { LOG_PREFIX, PRODUCT_NAME, debugLog } from './constants.js';
import { toBase64 } from './character-store-core.js';
import { cognitionStore, COGNITION_CHANGED_EVENT } from './cognition.js';
import { archiveFileName, archiveUrl, pickToMove, packArchive, parseArchive, mergeArchive, applyMove } from './cognition-archive-core.js';
import { bumpCognitionRevision } from './cognition-rev.js';

/**
 * WorldKit Cognition: the memory file of a long chat, the SillyTavern side (fork).
 *
 * Moves a character's oldest memories out of the chat's metadata once they pass the cap, into
 * user/files/<the chat's file>.json, and reads them back when a search finds them. The rules are in
 * cognition-archive-core.js.
 *
 * Safety: a memory leaves the chat only after the file has been written and read back with it in.
 * A file that cannot be read is never taken for an empty one: nothing moves, and nothing is lost.
 */

/** Wait after a change before moving, so a burst of new memories makes one write. */
const MOVE_DELAY_MS = 4000;
/** After a failed write, how long before this chat tries again. */
const RETRY_MS = 5 * 60 * 1000;

const state = { timer: null, moving: null, failedAt: new Map(), warned: false };
/** The memories of each file read this session, by file name. */
const cache = new Map();

function warnOnce(text) {
    if (state.warned) return;
    state.warned = true;
    console.warn(LOG_PREFIX, text);
    try { toastr.warning(text, PRODUCT_NAME); } catch { /* no toast available */ }
}

/** A file's memories. A missing file holds none; a file that cannot be read throws. */
async function readFile(file, { fresh = false } = {}) {
    if (!fresh && cache.has(file)) return cache.get(file);
    const response = await fetch(archiveUrl(file), { cache: 'no-store' });
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const memories = parseArchive(await response.text());
    if (!memories) throw new Error('the memory file could not be read');
    cache.set(file, memories);
    return memories;
}

async function writeFile(file, text) {
    const response = await fetch('/api/files/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: file, data: toBase64(text) }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

/**
 * Whole memories from this chat's memory file, for the given IDs. Never throws: a file that cannot
 * be read gives none, with one warning, and the prompt goes on with the chat's own memories.
 * @returns {Promise<object[]>}
 */
export async function archivedMemories(store, ids) {
    const file = store?.archive?.file;
    const want = new Set(ids || []);
    if (!file || !want.size) return [];
    try {
        return (await readFile(file)).filter(m => want.has(m.id));
    } catch (err) {
        warnOnce(`Could not read this chat's Cognition memory file, so its older memories are left out for now. ${err?.message || err}`);
        return [];
    }
}

/** Every memory the chat's memory file holds that its index still lists (for a file of the whole chat). Throws when unreadable. */
export async function allArchivedMemories(store) {
    const file = store?.archive?.file;
    if (!file || !store.archive.index.length) return [];
    const listed = new Set(store.archive.index.map(e => e.id));
    return (await readFile(file)).filter(m => listed.has(m.id));
}

/**
 * Moves the oldest memories of anyone past the cap into the chat's memory file.
 * @returns {Promise<number>} how many left the chat
 */
export function moveOldMemories() {
    if (state.moving) return state.moving;
    state.moving = (async () => {
        const context = getContext();
        const chatId = context?.chatId;
        const store = cognitionStore();
        if (!store || !chatId) return 0;
        if (Date.now() - (state.failedAt.get(chatId) || 0) < RETRY_MS) return 0;
        const ids = new Set(pickToMove(store));
        if (!ids.size) return 0;
        const moving = JSON.parse(JSON.stringify(store.memories.filter(m => ids.has(m.id))));
        const target = archiveFileName(chatId);
        try {
            // A branch reads the file of the chat it came from, and writes its own from then on.
            const inFile = await readFile(store.archive.file || target, { fresh: true });
            // Index lines whose memory the file no longer holds (a branch reads its parent's file,
            // which the parent may have tidied since) cannot come back: they are let go, said in the
            // log, rather than failing this move, and every later one, for good.
            const inFileIds = new Set(inFile.map(m => m.id));
            const lost = new Set(inFile.length ? store.archive.index.map(e => e.id).filter(id => !inFileIds.has(id)) : []);
            if (lost.size) debugLog(`Cognition: ${lost.size} older memories were no longer in ${store.archive.file || target}; their index lines are let go`);
            const listed = store.archive.index.map(e => e.id).filter(id => !lost.has(id));
            const merged = mergeArchive(inFile, moving, listed);
            await writeFile(target, packArchive(chatId, merged));
            const back = await readFile(target, { fresh: true });
            const have = new Set(back.map(m => m.id));
            const missing = moving.filter(m => !have.has(m.id)).length + listed.filter(id => !have.has(id)).length;
            if (missing) throw new Error(`${missing} memories were missing when the file was read back`);
            // The chat may have changed while the file was written: the memories stay where they are then.
            if (getContext()?.chatId !== chatId) return 0;
            const now = cognitionStore();
            if (!now) return 0;
            if (lost.size) now.archive.index = now.archive.index.filter(e => !lost.has(e.id));
            const n = applyMove(now, moving, target);
            if (n) {
                debugLog(`Cognition: moved ${n} older memories into ${target}`);
                getContext()?.saveMetadataDebounced?.();
                bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT);
            }
            return n;
        } catch (err) {
            state.failedAt.set(chatId, Date.now());
            warnOnce(`Could not write this chat's Cognition memory file, so its older memories stay in the chat for now. ${err?.message || err}`);
            return 0;
        }
    })().finally(() => { state.moving = null; });
    return state.moving;
}

function schedule() {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
        moveOldMemories().catch(err => console.warn(LOG_PREFIX, 'Cognition could not move older memories', err));
    }, MOVE_DELAY_MS);
}

export function initCognitionArchive() {
    eventSource.on(COGNITION_CHANGED_EVENT, schedule);
    eventSource.on(event_types.CHAT_CHANGED, schedule);
}
