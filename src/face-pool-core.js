/**
 * The faces for strangers, the rules (fork). Pure, so node can test it; the browser side is face-pool-store.js.
 *
 * The pool is a list of { src, tags, gender, at }: `src` is the picture's path, written the one way portraits are
 * (canonicalPortraitPath), and `at` is when the entry was added or last edited. A face taken out of the pool is
 * remembered in a list of { src, at }, so that two copies of the pool (two open tabs, a phone and a computer) can be
 * merged without bringing it back, and without losing a face the other copy added.
 *
 * Nothing here touches a file: taking a face out of the pool has never deleted its picture.
 */
import { canonicalPortraitPath } from './portraits-core.js';

/** How many faces taken out of the pool are remembered. Older ones fall off. */
export const REMOVED_KEEP = 300;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const src = canonicalPortraitPath(raw.src);
    if (!src) return null;
    const entry = {
        src,
        tags: (Array.isArray(raw.tags) ? raw.tags : []).map(tag => String(tag).trim()).filter(Boolean),
        gender: raw.gender === 'female' || raw.gender === 'male' ? raw.gender : '',
    };
    if (num(raw.at)) entry.at = num(raw.at);
    return entry;
}

/**
 * The pool and its removals in order: each picture once (the copy edited last kept, its place the first one's), and
 * no face whose removal is newer than it. A face added again after it was removed is back, and its removal forgotten.
 *
 * @param {object[]} pool
 * @param {{ src: string, at: number }[]} [removed]
 * @returns {{ pool: object[], removed: { src: string, at: number }[] }}
 */
export function normalizeFacePool(pool, removed = []) {
    const gone = new Map();
    for (const r of Array.isArray(removed) ? removed : []) {
        const src = canonicalPortraitPath(typeof r === 'string' ? r : r?.src);
        if (!src) continue;
        const at = typeof r === 'string' ? 0 : num(r.at);
        if (!gone.has(src) || gone.get(src) < at) gone.set(src, at);
    }

    const order = [];
    const bySrc = new Map();
    for (const raw of Array.isArray(pool) ? pool : []) {
        const entry = cleanEntry(raw);
        if (!entry) continue;
        const had = bySrc.get(entry.src);
        if (!had) { order.push(entry.src); bySrc.set(entry.src, entry); continue; }
        if (num(entry.at) > num(had.at)) bySrc.set(entry.src, entry);
    }

    const out = [];
    for (const src of order) {
        const entry = bySrc.get(src);
        if (gone.has(src)) {
            // An entry with no time predates this file; a removal of it stands.
            if (num(entry.at) > gone.get(src)) gone.delete(src);
            else continue;
        }
        out.push(entry);
    }

    let keep = [...gone].map(([src, at]) => ({ src, at })).sort((a, b) => a.at - b.at);
    if (keep.length > REMOVED_KEEP) keep = keep.slice(-REMOVED_KEEP);
    return { pool: out, removed: keep };
}

/**
 * Two copies of the pool as one: every face either copy has, minus the ones either removed after they were added,
 * with each face's tags and gender from the copy that edited it last. This copy's order first.
 */
export function mergeFacePools(mine, theirs) {
    return normalizeFacePool(
        [...(mine?.pool || []), ...(theirs?.pool || [])],
        [...(mine?.removed || []), ...(theirs?.removed || [])],
    );
}

/**
 * Adds a picture to the pool, or hands back the entry it already has: the same picture added twice is one face.
 *
 * @returns {{ entry: object, added: boolean }}
 */
export function addFace(state, src, now = Date.now()) {
    const path = canonicalPortraitPath(src);
    if (!path) return { entry: null, added: false };
    const had = state.pool.find(e => canonicalPortraitPath(e.src) === path);
    if (had) return { entry: had, added: false };
    const entry = { src: path, tags: [], gender: '', at: now };
    state.pool.push(entry);
    state.removed = (state.removed || []).filter(r => canonicalPortraitPath(r?.src) !== path);
    return { entry, added: true };
}

/** Takes a face out of the pool and remembers that it was taken out. The picture's file is not touched. */
export function removeFace(state, src, now = Date.now()) {
    const path = canonicalPortraitPath(src);
    const before = state.pool.length;
    state.pool = state.pool.filter(e => canonicalPortraitPath(e.src) !== path);
    state.removed = [...(state.removed || []).filter(r => canonicalPortraitPath(r?.src) !== path), { src: path, at: now }];
    return state.pool.length < before;
}

/** Notes that a face's tags or gender were just changed, so a merge keeps this edit. */
export function touchFace(entry, now = Date.now()) {
    if (entry) entry.at = now;
}

/* ---- the file ------------------------------------------------------------------------- */

export const FACES_FORMAT = 'worldkit-faces';
export const FACES_VERSION = 1;
export const FACES_FILE = 'worldkit-faces.json';
export const FACES_URL = `/user/files/${FACES_FILE}`;

/**
 * The file holds one pool per system (Settings, Systems), because each system has a face pool of its own: switching
 * systems swaps the pool, and merging one system's faces into another's would mix the two worlds' crowds.
 *
 *   { format, version, savedAt, systems: { <system name, or '' for none>: { pool, removed } } }
 */
export function packFaces(systems, now = Date.now()) {
    const out = {};
    for (const [name, state] of Object.entries(systems || {})) out[name] = { pool: state?.pool || [], removed: state?.removed || [] };
    return JSON.stringify({ format: FACES_FORMAT, version: FACES_VERSION, savedAt: now, systems: out }, null, 1);
}

/** Every system's pool in a file's text, or null when it is not this file. */
export function parseFaces(text) {
    let data;
    try { data = JSON.parse(String(text)); } catch { return null; }
    if (!data || typeof data !== 'object' || data.format !== FACES_FORMAT) return null;
    if (Number(data.version) > FACES_VERSION) return null;
    if (!data.systems || typeof data.systems !== 'object' || Array.isArray(data.systems)) return null;
    const out = {};
    for (const [name, state] of Object.entries(data.systems)) {
        if (state && typeof state === 'object') out[name] = normalizeFacePool(state.pool, state.removed);
    }
    return out;
}
