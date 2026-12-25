/**
 * What the removed Bond Tracker left behind, and how to take it out (fork). The Bond Tracker was removed in Dec 2026, before
 * WorldKit Cognition is built. Nothing it recorded is kept or moved anywhere: its data is deleted, not migrated.
 *
 * Pure: no DOM, no SillyTavern imports, so it can be checked in node. old-bonds-cleanup.js does the SillyTavern side.
 */

/** Where the tracker kept its data: the chat's metadata, and each message (per swipe). */
export const OLD_BOND_META_KEY = 'sillynpc_bonds';
export const OLD_BOND_EXTRA_KEYS = Object.freeze(['sillynpc_bonds', 'sillynpc_bond_lines']);
/** The Vectors module that held bond milestones. */
export const OLD_BOND_VECTOR_MODULE = 'bonds';

/** The regex scripts that only ever served the Bond Tracker, by name (SillyTavern renames ids on import). */
const OLD_BOND_SCRIPT_NAMES = new Set([
    'worldkit - bonds frame',
    'worldkit - bond bars (positive)',
    'worldkit - bond bars (negative)',
    'worldkit - bond tracker context saver',
    'sillynpc - bond tracker context saver',
    'sillynpc - bonds frame',
    'sillynpc - bond bars (positive)',
    'sillynpc - bond bars (negative)',
]);
/** The themed copies: "Worldkit - Bonds Parchment Frame", "... Persona (Positive)", "... Tactical (Negative)". */
const OLD_BOND_THEMED = /^worldkit - bonds (parchment|persona|tactical) (frame|\(positive\)|\(negative\))$/;
/** The Bond Tracker Context Saver's shipped id. */
const OLD_BOND_SAVER_ID = 'e3f05bcb-fc93-4170-8142-9a06ae2e2997';

/** Whether a regex script is one the Bond Tracker shipped. Matched by name (any case) or by the saver's shipped id. */
export function isOldBondScript(script) {
    if (!script || typeof script !== 'object') return false;
    if (script.id === OLD_BOND_SAVER_ID) return true;
    const name = String(script.scriptName ?? '').trim().toLowerCase();
    return OLD_BOND_SCRIPT_NAMES.has(name) || OLD_BOND_THEMED.test(name);
}

/** The regex list without the Bond Tracker's scripts, and the names taken out. The list given is not changed. */
export function withoutOldBondScripts(list) {
    const all = Array.isArray(list) ? list : [];
    const removed = all.filter(isOldBondScript).map(s => String(s.scriptName ?? s.id ?? ''));
    return { list: removed.length ? all.filter(s => !isOldBondScript(s)) : all, removed };
}

const dropKeys = (extra) => {
    if (!extra || typeof extra !== 'object') return false;
    let changed = false;
    for (const key of OLD_BOND_EXTRA_KEYS) {
        if (Object.prototype.hasOwnProperty.call(extra, key)) { delete extra[key]; changed = true; }
    }
    return changed;
};

/**
 * Deletes the Bond Tracker's data from one chat, in place: the metadata record and what each message and each of its
 * swipes carried. The text of the messages is not touched. Returns true when anything was deleted.
 * @param {object|null} meta the chat's metadata
 * @param {object[]} chat the chat's messages
 */
export function stripOldBondsFromChat(meta, chat) {
    let changed = false;
    if (meta && typeof meta === 'object' && Object.prototype.hasOwnProperty.call(meta, OLD_BOND_META_KEY)) {
        delete meta[OLD_BOND_META_KEY];
        changed = true;
    }
    for (const message of Array.isArray(chat) ? chat : []) {
        if (!message || typeof message !== 'object') continue;
        if (dropKeys(message.extra)) changed = true;
        for (const swipe of Array.isArray(message.swipe_info) ? message.swipe_info : []) {
            if (dropKeys(swipe?.extra)) changed = true;
        }
    }
    return changed;
}
