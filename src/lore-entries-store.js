import { getContext } from '../../../../st-context.js';
import { getSettings, saveSettings } from './settings.js';
import { normalizeEntries, normalizeEntry, newEntryId, sameText, titleFrom } from './lore-entries-core.js';

/**
 * Lore Entries: where the whole entries are kept (fork).
 *
 * Those of one chat are in that chat's own file (its metadata), so they go with it when it is renamed, exported, copied or
 * branched. Those of every chat are with WorldKit's settings. The vectors are only an index made from these texts: emptying
 * them loses nothing. A lorebook is read and never written.
 */

const META_KEY = 'worldkit_lore';

function meta() {
    const ctx = getContext();
    return ctx?.chatId && ctx.chatMetadata ? ctx.chatMetadata : null;
}

/** Whether a chat is open for its own entries to be kept in. */
export const chatOpen = () => Boolean(meta());

/** The saved record of one list: { entries, manifest? }. Null when there is none, unless `create`. */
export function loreBag(scope, create = false) {
    const home = scope === 'all' ? getSettings() : meta();
    if (!home) return null;
    const key = scope === 'all' ? 'loreEntries' : META_KEY;
    if (!home[key] || typeof home[key] !== 'object' || Array.isArray(home[key])) {
        if (!create) return null;
        home[key] = { v: 1 };
    }
    if (create && !Array.isArray(home[key].entries)) home[key].entries = [];
    return home[key];
}

/** The entries of one list, in the order they were added, each with where it is kept. */
export function loreList(scope) {
    return normalizeEntries(loreBag(scope)?.entries).map((e, i) => ({ ...e, scope, order: (scope === 'all' ? 0 : 1e6) + i }));
}

/** Both lists: every chat's first, then this chat's. */
export const allLore = () => [...loreList('all'), ...loreList('chat')];

/** Writes to disk now rather than in a moment: these are long texts somebody just gave. */
export async function saveLore(scope) {
    if (scope === 'all') { saveSettings(); return; }
    const ctx = getContext();
    if (ctx.saveMetadata) await ctx.saveMetadata();
    else ctx.saveMetadataDebounced?.();
}

/**
 * Adds entries to a list. One that is on either list already (the same lorebook entry, or the same text) is left out.
 * @param {'chat'|'all'} scope
 * @param {{ title?: string, text: string, link?: { world: string, uid: number } }[]} list
 * @returns {Promise<{ added: object[], had: object[] }>}
 */
export async function addLore(scope, list) {
    const bag = loreBag(scope, true);
    const out = { added: [], had: [] };
    if (!bag) return out;
    const known = allLore();
    for (const raw of list) {
        const same = known.find(k => (raw.link && k.link && k.link.world === raw.link.world && k.link.uid === raw.link.uid) || sameText(k.text, raw.text));
        if (same) { out.had.push(same); continue; }
        const e = normalizeEntry({ ...raw, id: newEntryId(), title: String(raw.title || '').trim() || titleFrom(raw.text) || 'Untitled entry', on: true, at: Date.now() });
        bag.entries.push(e);
        known.push(e);
        out.added.push(e);
    }
    if (out.added.length) await saveLore(scope);
    return out;
}

/** Changes one entry in place. Returns false when it is not there (another chat was opened meanwhile). */
export async function changeLore(scope, id, patch) {
    const e = loreBag(scope)?.entries?.find?.(x => x?.id === id);
    if (!e) return false;
    Object.assign(e, patch);
    await saveLore(scope);
    return true;
}

/** Takes one entry off its list. */
export async function removeLore(scope, id) {
    const bag = loreBag(scope);
    const at = bag?.entries?.findIndex?.(x => x?.id === id) ?? -1;
    if (at < 0) return false;
    bag.entries.splice(at, 1);
    await saveLore(scope);
    return true;
}

/** Moves one entry to the other list. It is on the new one, and saved there, before it leaves the old. */
export async function moveLore(id, from, to) {
    const e = loreBag(from)?.entries?.find?.(x => x?.id === id);
    const target = loreBag(to, true);
    if (!e || !target || from === to) return false;
    if (!target.entries.some(x => x?.id === id)) target.entries.push(structuredClone(e));
    await saveLore(to);
    return removeLore(from, id);
}
