import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { mayJoinScene, resolveCanonicalName } from './status-logic.js';
import { idFor, keyOf, noteFirst } from './who.js';
import { findCharacter } from './characters.js';
import { debugLog } from './constants.js';
import { normalizeCastStore as normalizeStore, renameCast, stepCast } from './scene-cast-core.js';

/**
 * Who is in the scene right now (fork). This used to be a side effect of the original SillyNPC tracker, which
 * kept a list of characters, with stats, inside its own saved state. Only the list was ever needed by the rest
 * of Worldkit (the Vitals "scene" trigger, the phone's "away" status, the history and vector
 * injections), so it is kept here, on its own, as plain names.
 *
 * How it works: each message that names or shows a speaker puts them in the scene, and somebody who has not
 * appeared for a few messages (castGraceMessages, three by default) leaves it. Re-rendering a message does not
 * move the clock. A chat that had a list in the old tracker state starts from that list once.
 */

const META_KEY = 'sillynpc_scene';

function store() {
    const context = getContext();
    const meta = context?.chatMetadata;
    if (!meta || !context.chatId) return null;
    if (!meta[META_KEY]) {
        const old = Array.isArray(meta.sillynpc_status_state?.characters) ? meta.sillynpc_status_state.characters : [];
        meta[META_KEY] = normalizeStore({ present: old.filter(c => c?.name).map(c => ({ name: c.name, lastSeenTick: 0 })) });
    } else {
        meta[META_KEY] = normalizeStore(meta[META_KEY]);
    }
    return meta[META_KEY];
}

/** The names of everyone in the scene now, or an empty list when there is no chat or nobody yet. */
export function sceneNames() {
    // By id where it is known, so somebody whose card or faction was renamed is still the same person.
    try { return (store()?.present || []).map(p => keyOf(p.id && findCharacter(p.id)) || p.name); } catch { return []; }
}

/** The same, lower-cased, for quick checks. */
export function sceneSet() {
    return new Set(sceneNames().map(n => String(n).trim().toLowerCase()));
}

/**
 * Records who appeared in a message. Call it for the latest message; calling it again for the same message
 * adds to the same moment instead of advancing the clock.
 *
 * @param {string[]} names
 * @param {string|number} messageId
 * @returns {boolean} Whether the scene changed.
 */
export function noteSpeakers(names, messageId) {
    const s = store();
    if (!s) return false;
    const incoming = [];
    for (const raw of names || []) {
        if (!mayJoinScene(raw)) continue;
        const name = resolveCanonicalName(raw);
        if (name && !incoming.some(n => n.toLowerCase() === name.toLowerCase())) incoming.push(name);
    }

    const grace = Math.max(0, Number(getSettings().statusTracker?.castGraceMessages ?? 3));
    renameCast(s, id => keyOf(findCharacter(id)) || '', (from, id) => noteFirst(from, id, Number(messageId)));
    const { changed, left } = stepCast(s, incoming, messageId, grace);
    for (const p of s.present) if (!p.id && incoming.includes(p.name)) { const id = idFor(p.name); if (id) p.id = id; }
    if (left.length) debugLog('Scene cast: leaving', left);

    if (!changed) return false;
    getContext()?.saveMetadataDebounced?.();
    eventSource.emit('sillynpc-status-updated');
    return true;
}
