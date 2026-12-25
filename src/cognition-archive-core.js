/**
 * WorldKit Cognition: the memory file of a long chat (fork).
 *
 * A chat's Cognition is kept in its metadata, which SillyTavern writes on every message. Past
 * CAPS.memoriesPerHolder memories a character, the oldest move to a file of the chat's own under
 * user/files/, and the chat keeps an index line for each (cognition-store-core.js): enough to search
 * and rank it. The whole memory, with its account and quotes, comes back from the file when a
 * search finds it.
 *
 * The index decides what exists: a memory in the file with no index line is gone (deleted, or a read
 * taken back) and is left out of the next write. Pinned memories always stay in the chat.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { CAPS, normalizeMemory, indexEntryOf } from './cognition-store-core.js';
import { triggerHit } from './cognition-recall-core.js';

export const ARCHIVE_KIND = 'worldkit-cognition-memories';
export const ARCHIVE_VERSION = 1;

/**
 * When a character passes the cap, memories move until this many are left in the chat, so the file
 * is written now and then rather than on every new memory.
 */
export const KEEP_AFTER_MOVE = 120;

/** A short fingerprint of a string. */
function fingerprint(text) {
    let h = 2166136261;
    const s = String(text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The file a chat's older memories go in: SillyTavern takes only letters, digits, - and _ in a
 * file name, so the chat's name is cut to those, and a fingerprint of the whole name tells apart
 * two chats that read the same once cut. A branch of a chat gets its own file.
 */
export function archiveFileName(chatId) {
    const id = String(chatId || '');
    const slug = id.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'chat';
    return `worldkit-cognition-${slug}-${fingerprint(id)}.json`;
}

/** Where SillyTavern serves a file of user/files/. */
export const archiveUrl = (file) => `/user/files/${file}`;

/**
 * Which memories move out of the chat now: for each character over the cap, the oldest in story
 * order until KEEP_AFTER_MOVE are left. Pinned memories stay.
 *
 * @returns {string[]} memory IDs
 */
export function pickToMove(store, { cap = CAPS.memoriesPerHolder, keep = KEEP_AFTER_MOVE } = {}) {
    const out = [];
    const byHolder = new Map();
    for (const m of store?.memories || []) {
        if (!byHolder.has(m.holder)) byHolder.set(m.holder, []);
        byHolder.get(m.holder).push(m);
    }
    for (const mine of byHolder.values()) {
        if (mine.length <= cap) continue;
        const movable = mine.filter(m => !m.pinned).sort((a, b) => a.story_order - b.story_order);
        out.push(...movable.slice(0, Math.max(0, mine.length - Math.min(keep, cap))).map(m => m.id));
    }
    return out;
}

/** The file's text. */
export function packArchive(chatId, memories, now = Date.now()) {
    return JSON.stringify({ kind: ARCHIVE_KIND, version: ARCHIVE_VERSION, chat: String(chatId || ''), saved_at: now, memories });
}

/**
 * The memories in a file's text, repaired, or null when the text is not such a file (a file that
 * cannot be read must never be taken for an empty one).
 * @returns {object[]|null}
 */
export function parseArchive(text) {
    let data;
    try { data = JSON.parse(String(text || '')); } catch { return null; }
    if (!data || data.kind !== ARCHIVE_KIND || !Array.isArray(data.memories)) return null;
    const seen = new Set();
    const out = [];
    for (const raw of data.memories) {
        const m = normalizeMemory(raw);
        if (!m.holder || seen.has(m.id)) continue;
        seen.add(m.id);
        out.push(m);
    }
    return out;
}

/**
 * What the file holds after a move: what it held that the index still lists, and the moving
 * memories (a moving memory replaces an older copy of itself).
 *
 * @param {object[]} inFile the file's memories now
 * @param {object[]} moving the whole memories leaving the chat
 * @param {Iterable<string>} listed IDs the index lists now
 */
export function mergeArchive(inFile, moving, listed) {
    const keep = new Set(listed);
    const movingIds = new Set(moving.map(m => m.id));
    return (inFile || []).filter(m => keep.has(m.id) && !movingIds.has(m.id)).concat(moving);
}

/**
 * Takes the moved memories out of the chat and lists them in the index, once their file is written
 * and read back. A memory changed while the file was being written stays in the chat this time (its
 * copy in the file is older): the next move takes it.
 *
 * @param {object} store
 * @param {object[]} moved the memories as written to the file
 * @param {string} file the file's name
 * @returns {number} how many left the chat
 */
export function applyMove(store, moved, file) {
    const written = new Map(moved.map(m => [m.id, m]));
    const gone = new Set();
    for (const m of store.memories) {
        const copy = written.get(m.id);
        if (!copy || m.pinned || Number(copy.updated_at) !== Number(m.updated_at)) continue;
        gone.add(m.id);
    }
    if (!gone.size) return 0;
    store.memories = store.memories.filter(m => !gone.has(m.id));
    const index = store.archive.index.filter(e => !gone.has(e.id));
    for (const id of gone) index.push(indexEntryOf(written.get(id)));
    store.archive.index = index;
    store.archive.file = file;
    return gone.size;
}

/**
 * Which of the file's memories may matter this turn, so only they are fetched whole: those of
 * someone in the scene that the search scored at least `threshold`, that name a trigger word of the
 * last messages, or that the recall agent found. The best `most` of them, by search score.
 *
 * @param {object} store
 * @param {{ holders: string[], similarity?: Map<string, number>|null, recentText?: string,
 *           agentIds?: Iterable<string>, threshold?: number, most?: number }} opts
 * @returns {string[]}
 */
export function archivedCandidates(store, { holders = [], similarity = null, recentText = '', agentIds = [], threshold = 0.25, most = 24 } = {}) {
    const here = new Set(holders);
    const agent = new Set(agentIds);
    const picked = [];
    for (const e of store?.archive?.index || []) {
        if (!here.has(e.holder)) continue;
        const sim = similarity ? (similarity.get(e.id) || 0) : 0;
        const hit = triggerHit(e, recentText);
        // A trigger word alone brings one back only while vectors are off.
        if (sim < threshold && !(hit && !similarity) && !agent.has(e.id)) continue;
        picked.push({ id: e.id, rank: sim + (hit ? 0.5 : 0) + (agent.has(e.id) ? 1 : 0) + e.importance / 1000 });
    }
    return picked.sort((a, b) => b.rank - a.rank).slice(0, Math.max(0, most)).map(x => x.id);
}

/**
 * A copy of the store for one prompt: the chat's memories and the given memories from the file.
 * Nothing in it is saved.
 */
export function withMemories(store, fromFile) {
    const inChat = new Set(store.memories.map(m => m.id));
    const listed = new Set((store.archive?.index || []).map(e => e.id));
    const extra = (fromFile || []).filter(m => listed.has(m.id) && !inChat.has(m.id));
    return extra.length ? { ...store, memories: store.memories.concat(extra) } : store;
}
