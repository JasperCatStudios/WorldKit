import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { chatWithNewest } from './story-chat.js';
import { extension_settings } from '../../../../extensions.js';
import { name1, setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { saveSettings, getSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import {
    VECTOR_MODULES, MODULE_IDS, moduleActive, vectorBadge, TEMPLATES, chunkThread, buildQueryText,
    ensureManifest, planSync, markInserted, markFailed, setEntryFlags, clearManifest, entryState,
    manifestStatus, embedText, collectionId, phoneKey, hashString, retrievePicks, selectTopK, droppedNote, overFetch, withTimeout,
    onPhone, sparkScope, sparkScopeParts, hash36,
    forgetMissing, phoneThreadName, phoneRecallTargets, memoryVisibleIn, phoneMemoryText, buildPhoneRecall, shareHistory,
} from './vector-core.js';
import {
    vectorSettings, currentSource, insertItems, deleteHashes, listHashes, purgeCollection, service,
    publishPicks, currentPicks, clearPicks, warnOnce, publishSentTalk, setRecallStats, getRecallStats, clearRecallStats,
    historyTotal, publishRivalryRoom,
} from './vector-service.js';
import { listRecords, removeRecord, RIVALRY_CHANGED_EVENT } from './rivalry.js';
import { sidesText, winnerText, sideNames } from './rivalry-core.js';
import { listTalk, removeTalk, updateTalk, TALK_CHANGED_EVENT } from './talk-store.js';
import { talkEmbedText, talkImportance, talkTextFix, followTalkText, buildTalkInjectionReport, TALK_KINDS } from './talk-log.js';
import { charactersMentionedIn, mentionsName } from './mentions.js';
import { sceneNames, sceneSet } from './scene-cast.js';
import { cardNamed, forStory } from './who.js';
import { cognitionStore, cognitionRoster, storeWithBackstory, removeByHand, COGNITION_CHANGED_EVENT } from './cognition.js';
import { memoryEmbedText, similarityById } from './cognition-recall-core.js';
import { kinVectorEntries, redateFightStanding } from './cognition-kin.js';
import { storyItems } from './cognition-story-core.js';
import { hybridSimilarity } from './cognition-search-core.js';
import { whenLabel, nowLine, textMark, toldWhole } from './phone-bridge.js';
import { inStoryNow } from './phone-story-texts.js';
import { sceneClock, isInChat, isUserName } from '../modules/shim.js';
import {
    buzzEntries, buzzExcluded, buzzItems, buzzReaders, buzzStoryHeading, BUZZ_HEADING, buildSocialRecall,
    sparkEntries, sparkItems, sparkChatHeading, sparkTextsHeading, SPARK_SHOWN,
} from './phone-social-recall-core.js';
import { loreList, loreBag } from './lore-entries-store.js';
import { partsOf, searchKey } from './lore-entries-core.js';

/**
 * Vectors for Worldkit's histories (fork): SillyTavern wiring.
 *
 * Only histories of what happened are vectorized: the rivalry record, phone threads, Buzz posts, Spark
 * chats, and the table talk of games and fights.
 *
 * Each module gets an adapter that lists its entries in vector-core's plain shape. A sync embeds
 * what is new or edited and removes what was disabled, deleted or changed. Before a generation a
 * search picks the entries most related to the last few messages; the modules then put those in
 * the slots they already had, at the position, depth and role they already used. With vectors
 * off, or when the search fails or is slow, nothing is published and every module behaves
 * exactly as it did before.
 */

export const VECTORS_CHANGED_EVENT = 'sillynpc-vectors-changed';
const PHONE_CHANGED_EVENT = 'sillynpc-phone-changed';
const META_KEY = 'sillynpc_vectors';
/** Something on Buzz or Spark was saved (modules/phone/phone.js). */
const SOCIAL_CHANGED_EVENT = 'sillynpc-social-changed';
const PHONE_MODULE = 'sillynpc_phone';

const player = () => String(name1 || getContext()?.name1 || 'the player');

const openChat = () => String(getContext()?.chatId || '');

/* ---- where manifests live ------------------------------------------------------------ */

/** The phone's manifests are kept with the settings, by contact, or by chat for Buzz and Spark: which list, and where in it. */
function onShelf(moduleId, scope) {
    if (moduleId === 'phone') return { all: vectorSettings().phoneManifests, at: phoneKey(scope) };
    return { all: vectorSettings().socialManifests, at: `${moduleId}_${hash36(scope)}` };
}

function chatMeta() {
    const ctx = getContext();
    return ctx?.chatId && ctx.chatMetadata ? ctx.chatMetadata : null;
}

/**
 * Loads a manifest, repaired for the chat (or contact) and model in use. A reset (a copied
 * chat, a new model) is saved at once, so the new key is the one the next sync writes to.
 */
function loadManifest(moduleId, scope, { persist = true } = {}) {
    const model = currentSource().model;
    if (onPhone(moduleId)) {
        if (!scope) return null;
        const { all, at } = onShelf(moduleId, scope);
        const raw = all[at];
        const { manifest, reset } = ensureManifest(raw, { owner: String(scope), model });
        // Only looking (a panel, a search) never writes a manifest that was not there.
        if (!raw && !persist) return manifest;
        all[at] = manifest;
        if (reset) saveSettings();
        return manifest;
    }
    if (moduleId === 'lore' && scope === 'all') {
        // The entries of every chat are kept with the settings, and so is what is known of their vectors.
        const bag = loreBag('all');
        const { manifest, reset } = ensureManifest(bag?.manifest, { owner: 'every chat', model });
        if (!bag || (!bag.manifest && !persist)) return manifest;
        bag.manifest = manifest;
        if (reset) saveSettings();
        return manifest;
    }
    const meta = chatMeta();
    if (!meta) return null;
    const bag = meta[META_KEY] && typeof meta[META_KEY] === 'object' ? meta[META_KEY] : null;
    const raw = bag?.[moduleId];
    const { manifest, reset } = ensureManifest(raw, { owner: String(getContext().chatId), model });
    // Only looking never adds anything to a chat's metadata: with vectors unused, chats stay as they were.
    if (!raw && !persist) return manifest;
    meta[META_KEY] = bag || {};
    meta[META_KEY][moduleId] = manifest;
    if (reset) getContext().saveMetadataDebounced?.();
    return manifest;
}

/** Writes a manifest back. Returns false, writing nothing, when it belongs to a chat no longer open. */
function storeManifest(moduleId, scope, manifest) {
    if (onPhone(moduleId)) {
        const { all, at } = onShelf(moduleId, scope);
        all[at] = manifest;
        saveSettings();
        return true;
    }
    if (moduleId === 'lore' && scope === 'all') {
        loreBag('all', true).manifest = manifest;
        saveSettings();
        return true;
    }
    // A sync runs for many seconds; a chat opened meanwhile must not get this chat's index.
    if (manifest?.owner && String(getContext().chatId) !== manifest.owner) return false;
    const meta = chatMeta();
    if (!meta) return false;
    meta[META_KEY] = meta[META_KEY] || {};
    meta[META_KEY][moduleId] = manifest;
    getContext().saveMetadataDebounced?.();
    return true;
}

function collectionFor(moduleId, scope, manifest) {
    // The phone's collection is per contact, whatever chat is open; Spark's is per chat and person; the rest are per chat.
    if (moduleId === 'buzz' || moduleId === 'spark') return collectionId(moduleId, hash36(scope));
    return moduleId === 'phone' ? collectionId('phone', phoneKey(scope)) : collectionId(moduleId, manifest.key);
}

/* ---- adapters: each module's entries in one shape ------------------------------------ */

function phoneSettings() {
    return extension_settings?.[PHONE_MODULE] || {};
}

/** The Phone module's own switch. Off: nothing of the phone is embedded, searched or sent. */
export function phoneModuleEnabled() {
    return phoneSettings().enabled === true;
}

const flags = () => ({ phoneEnabled: phoneModuleEnabled() });

/** Whether this module's vectors do anything right now (master, its own switch, and the phone's). */
export function moduleInUse(moduleId) {
    return moduleActive(vectorSettings(), moduleId, flags());
}

/** Phone contacts that have a thread, for the panel's picker. */
export function phoneContacts() {
    const threads = phoneSettings().threads || {};
    return Object.keys(threads).filter(k => Array.isArray(threads[k]) && threads[k].length);
}

/** The open chat's posts and people of an app on the phone, read as they are. */
const buzzPosts = () => (Array.isArray(phoneSettings().buzz?.posts) ? phoneSettings().buzz.posts : []);
function sparkThread(scope) {
    const { chat, name } = sparkScopeParts(scope);
    const people = phoneSettings().spark?.chats?.[chat]?.people;
    const person = people && Object.hasOwn(people, name) ? people[name] : null;
    // Unmatched: only a date the story has yet to hear is off may stay on the thread, and that is no chat any more.
    return Array.isArray(person?.thread) && !person.gone ? person.thread : [];
}
/** The open chat's Spark chats with anything in them. */
function sparkScopes() {
    const chat = openChat();
    const people = phoneSettings().spark?.chats?.[chat]?.people || {};
    return Object.keys(people).filter(n => people[n]?.thread?.length && !people[n].gone).map(name => sparkScope(chat, name));
}

/** What a module's lists can be about: contacts, Spark chats, or the open chat's Buzz; the rest have one list, ''. */
export function moduleScopes(moduleId) {
    if (moduleId === 'phone') return phoneContacts().map(c => ({ scope: c, name: c }));
    if (moduleId === 'spark') return sparkScopes().map(scope => ({ scope, name: sparkScopeParts(scope).name }));
    return [{ scope: moduleId === 'buzz' ? openChat() : '', name: '' }];
}

/**
 * A phone message as text worth searching: inline images are dropped, they are only noise, and
 * a very long text is shortened for the search alone. What is recalled is always the full text
 * (phoneMemoryText), rebuilt from the thread.
 */
const phoneText = (t) => String(t ?? '').replace(/data:[^\s)\]]+/g, '[image]').slice(0, 1200);

/** Games or combat talk in the adapters' shape: one embeddable item per game or fight. */
export function talkAdapterEntries(kind, list) {
    return (list || []).map(e => ({
        id: e.id,
        text: talkEmbedText(e, kind),
        at: Number(e.at) || 0,
        importance: talkImportance(e),
        eligible: true,
        label: `${e.title}${e.with?.length ? ` with ${e.with.join(', ')}` : ''}`,
        sub: [e.date, e.result].filter(Boolean).join(' · '),
    }));
}

const ADAPTERS = {
    rivalry: {
        entries() {
            const you = player();
            return listRecords().map(r => ({
                id: r.id,
                // Names everyone on both sides, so a search for any of them finds it.
                text: TEMPLATES.rivalry(r, you),
                at: Number(r.at) || 0,
                importance: 0,
                eligible: true,
                label: `${sidesText(r, you)}: ${r.game || (r.kind === 'game' ? 'Game' : 'Fight')}`,
                sub: winnerText(r, you),
                // Who took part; the history block only writes a person's own records.
                people: [...sideNames(r, 'A', you), ...sideNames(r, 'B', you), ...(r.spectators || [])],
            }));
        },
        remove(entry) {
            return removeRecord(entry.id);
        },
    },
    phone: {
        entries(scope) {
            if (!scope) return [];
            const thread = (phoneSettings().threads || {})[scope];
            if (!Array.isArray(thread) || !thread.length) return [];
            const size = vectorSettings().modules.phone.chunkSize;
            const manifest = loadManifest('phone', scope, { persist: false });
            const known = new Set(Object.keys(manifest?.entries || {}).map(id => Number(id.slice(1))).filter(Number.isFinite));
            return chunkThread(thread, size, known).map(c => ({
                id: `c${c.start}`,
                text: TEMPLATES.phone({ contact: scope, messages: c.messages.map(m => ({ ...m, text: phoneText(m.text) })) }, player()),
                at: c.end,
                start: c.start,
                end: c.end,
                importance: 0,
                // The chunk still being written is left until it is full, so it is embedded once.
                eligible: c.complete,
                // The texts themselves, as they are now: a recalled memory is rebuilt from these,
                // whole, never from the (shortened) text that was stored for the search.
                messages: c.messages,
                // When it was sent, story date first (fork): "3 days ago (from February 04, 1182, 07:24 AM, story time)".
                label: whenLabel(c.messages, phoneTime()) || new Date(c.start).toLocaleString(),
                sub: `${c.messages.length} text${c.messages.length === 1 ? '' : 's'}${c.complete ? '' : ' · still open'}`,
            }));
        },
        remove: null,
    },
    // Their posts and chats belong to Buzz and Spark, so the bin only forgets them here.
    buzz: { entries: (scope) => buzzEntries(buzzPosts(), scope), remove: null },
    spark: {
        entries(scope) {
            const { name } = sparkScopeParts(scope);
            const known = new Set(Object.keys(loadManifest('spark', scope, { persist: false })?.entries || {}).map(id => Number(id.slice(1))).filter(Number.isFinite));
            const time = phoneTime();
            return sparkEntries(sparkThread(scope), { size: vectorSettings().modules.spark.chunkSize, known, me: player(), them: name, labelOf: (m) => whenLabel(m, time) });
        },
        remove: null,
    },
    games: {
        entries: () => talkAdapterEntries('games', listTalk('games')),
        remove: (entry) => removeTalk('games', entry.id),
    },
    combat: {
        entries: () => talkAdapterEntries('combat', listTalk('combat')),
        remove: (entry) => removeTalk('combat', entry.id),
    },
    cognition: {
        entries() {
            const roster = cognitionRoster();
            const store = storeWithBackstory(roster);
            if (!store) return [];
            // The older memories kept in the chat's memory file are searched by their index line, which holds
            // the same summary and triggers, so their vectors stay as they were (cognition-archive-core.js).
            return store.memories.concat(store.archive?.index || []).map((m, i) => ({
                id: m.id,
                // The record a correction goes to; one in the memory file is not at hand, and backstory is put right on the profile.
                fixAs: i < store.memories.length && !m.backstory ? 'memory' : '',
                // What the memory is about, with names; never its quotes (see memoryEmbedText).
                text: memoryEmbedText(m, roster),
                at: Number(m.updated_at) || 0,
                importance: Number(m.importance) || 0,
                eligible: true,
                label: `${roster.nameOf(m.holder) || 'Someone'}: ${m.title || String(m.summary || '').slice(0, 60) || 'A memory'}`,
                sub: [m.date, m.place].filter(Boolean).join(' · '),
            })).concat(storyItems(store, roster).filter(x => x.event).map(x => ({
                // What happened, for the story record (cognition-story-core.js). Secrets are not in it.
                id: x.id, fixAs: 'event', text: x.search.slice(0, 2000), at: 0, importance: 40, eligible: true, label: x.text.slice(0, 80), sub: ['What happened', x.date].filter(Boolean).join(' · '),
            }))).concat(kinVectorEntries().map(f => ({
                // A family or circle fact, so a mention of it in meaning can bring it in.
                id: f.id, text: f.text, at: 0, importance: 50, eligible: true, label: f.label, sub: 'Family and circles',
            })));
        },
        // A family or circle fact lives on its tree or circle, and backstory on its card, so deleting it here only takes it out of
        // the collection: the caller leaves a tombstone instead.
        remove: (entry) => (/^(kinfact:|ev_|back:)/.test(String(entry.id)) ? TOMBSTONE : removeByHand('memory', entry.id)),
    },
    lore: {
        // One that is switched off is not listed, so its vectors go; its text stays on its list.
        entries: (scope) => loreList(scope === 'all' ? 'all' : 'chat').filter(e => e.on && e.text.trim()).map(e => ({
            id: e.id, text: searchKey(e), parts: () => partsOf(e.text, e.title), at: e.at, importance: 0, eligible: true, label: e.title, sub: '',
        })),
        remove: null,
    },
};

/** The module's entries, or null when listing them failed (a sync then changes nothing, rather than forgetting them all). */
function entriesOf(moduleId, scope) {
    try {
        return ADAPTERS[moduleId].entries(scope) || [];
    } catch (err) {
        debugLog(`Vectors: listing ${moduleId} failed`, err);
        return null;
    }
}

/* ---- one queue per collection -------------------------------------------------------- */

/*
 * Syncs, purges and per-entry changes all rewrite the manifest, so for one collection they run
 * one after another; otherwise a sync finishing late would put back an entry just disabled.
 */
const queues = new Map();
/** Bumped by every per-entry change, so a cached search made before it is not used after it. */
let entryEdits = 0;
function queued(moduleId, scope, fn) {
    const key = `${moduleId}|${scope || ''}`;
    const prev = queues.get(key) || Promise.resolve();
    const next = prev.catch(() => { }).then(fn);
    // The tail swallows a failure (the caller gets it from next) and lets the entry go when done.
    const tail = next.catch(() => { }).finally(() => { if (queues.get(key) === tail) queues.delete(key); });
    queues.set(key, tail);
    return next;
}

function changed() {
    eventSource.emit(VECTORS_CHANGED_EVENT);
}

/* ---- sync ---------------------------------------------------------------------------- */

/**
 * Brings a module's collection in line with its entries.
 *
 * @param {string} moduleId
 * @param {{ mode?: 'auto'|'manual'|'all'|'cleanup', scope?: string, only?: string[],
 *           onProgress?: (done: number, total: number) => void, signal?: AbortSignal, quiet?: boolean }} [opts]
 * @returns {Promise<{ inserted: number, removed: number, failed: number, error: string }>}
 */
export function syncModule(moduleId, { mode = 'manual', scope = '', only = null, onProgress, signal, quiet = false } = {}) {
    return queued(moduleId, scope, async () => {
        const result = { inserted: 0, removed: 0, failed: 0, error: '' };
        // The Phone module switched off means nothing of the phone goes to the vector store.
        if (onPhone(moduleId) && !phoneModuleEnabled() && mode !== 'cleanup') {
            return { ...result, error: 'The Phone module is off, so nothing of it is not remembered. Switch it on under Modules > Phone.' };
        }
        const manifest0 = loadManifest(moduleId, scope);
        if (!manifest0) return { ...result, error: moduleId === 'phone' ? 'Choose a contact first.' : moduleId === 'spark' ? 'Choose somebody first.' : 'No chat is open.' };
        const entries = entriesOf(moduleId, scope);
        if (!entries) return { ...result, error: 'Its entries could not be read, so nothing was changed.' };
        // A whole entry is many parts, so each goes by itself: a failure costs one, and the count moves.
        const batchSize = moduleId === 'lore' ? 1 : vectorSettings().batchSize;
        if (moduleId === 'lore' && entries.length) {
            // SillyTavern's own "purge vectors" empties a collection without a word: what is not there is put back.
            try { forgetMissing(manifest0, await listHashes(collectionFor(moduleId, scope, manifest0), { signal })); } catch { /* the insert below says what is wrong */ }
        }
        const plan = planSync(moduleId, manifest0, entries, { mode, only });
        const manifest = plan.manifest;
        const collection = collectionFor(moduleId, scope, manifest);

        if (plan.toDelete.length) {
            try {
                await deleteHashes(collection, plan.toDelete, { signal });
                result.removed = plan.toDelete.length;
            } catch (err) {
                // Harmless for retrieval (unknown hashes are ignored there), but worth saying. They are
                // asked for again next time, and "all" inserts nothing this time: the same hashes
                // would be added beside the ones still there.
                manifest.lastError = String(err?.message || err);
                result.error = manifest.lastError;
                manifest.pendingDelete = [...new Set([...(manifest.pendingDelete || []), ...plan.toDelete])];
                if (mode === 'all') { storeManifest(moduleId, scope, manifest); changed(); return result; }
            }
        }

        const total = plan.toInsert.length;
        onProgress?.(0, total);
        for (let i = 0; i < total; i += batchSize) {
            if (signal?.aborted) { result.error = 'Cancelled.'; break; }
            const batch = plan.toInsert.slice(i, i + batchSize);
            try {
                await insertItems(collection, batch.flatMap(item => item.chunks), { signal });
                for (const item of batch) markInserted(manifest, item);
                result.inserted += batch.length;
            } catch (err) {
                const msg = String(err?.message || err);
                markFailed(manifest, batch, msg);
                result.failed += total - i;
                result.error = msg;
                if (!quiet) warnOnce('insert', msg);
                // Ollama down or the model missing fails every batch the same way; stop asking.
                break;
            }
            if (!storeManifest(moduleId, scope, manifest)) { result.error = 'Another chat was opened, so this one stopped.'; break; }
            onProgress?.(Math.min(total, i + batch.length), total);
        }

        if (!result.error) manifest.lastError = '';
        manifest.lastSync = Date.now();
        storeManifest(moduleId, scope, manifest);
        changed();
        return result;
    });
}

/** Removes the whole collection, and forgets what was in it. Entries stay, ready to vectorize again. */
export function purgeModule(moduleId, scope = '') {
    return queued(moduleId, scope, async () => {
        const manifest = loadManifest(moduleId, scope);
        if (!manifest) return { error: 'Nothing to purge.' };
        try {
            await purgeCollection(collectionFor(moduleId, scope, manifest));
            if (moduleId === 'cognition') await purgeCollection(soFarCollection(manifest));
        } catch (err) {
            manifest.lastError = String(err?.message || err);
            storeManifest(moduleId, scope, manifest);
            changed();
            return { error: manifest.lastError };
        }
        clearManifest(manifest);
        storeManifest(moduleId, scope, manifest);
        changed();
        return { error: '' };
    });
}

/**
 * The user's changes to one entry: { enabled }, { text } (an edit; '' restores the original),
 * { deleted } (a tombstone, for modules whose entries are not ours to delete).
 */
export function setEntry(moduleId, scope, id, patch) {
    return queued(moduleId, scope, async () => {
        const manifest = loadManifest(moduleId, scope);
        if (!manifest) return { error: 'No chat is open.' };
        const drop = setEntryFlags(manifest, id, patch);
        // A change here must not be answered from the search caches.
        entryEdits++;
        let error = '';
        if (drop.length) {
            try {
                await deleteHashes(collectionFor(moduleId, scope, manifest), drop);
            } catch (err) {
                // The manifest already forgets them, so the search ignores them either way.
                error = String(err?.message || err);
                manifest.lastError = error;
            }
        }
        storeManifest(moduleId, scope, manifest);
        changed();
        return { error };
    }).then(async (res) => {
        // An edit or a re-enable takes effect at once when auto-vectorize is on.
        const s = vectorSettings();
        if (!res.error && moduleActive(s, moduleId, flags()) && s.autoVectorize && ('text' in patch || patch.enabled === true || patch.deleted === false)) {
            await syncModule(moduleId, { mode: 'auto', scope, quiet: true });
        }
        return res;
    });
}

/**
 * Puts a game's or a fight's own title, date or ending right: the row, the text it is found by and what comes back to the story all
 * follow. What was said in it stays.
 * @returns {Promise<{ error: string }>}
 */
export async function correctTalk(kind, id, patch) {
    const noun = VECTOR_MODULES[kind]?.noun || 'activity';
    const before = listTalk(kind).find(e => e.id === id);
    if (!before) return { error: `This ${noun} is not in the open chat any more, so nothing was changed.` };
    const after = updateTalk(kind, id, patch);
    if (!after) return { error: `Say how it ended: nothing was said in this ${noun}, so that is all there is of it.` };
    if (kind === 'combat') redateFightStanding(id, after.date);
    entryEdits++;
    const own = loadManifest(kind, '', { persist: false })?.entries?.[id]?.text;
    const text = own ? followTalkText(before, after, own, kind) : '';
    if (own && text !== own) return setEntry(kind, '', id, { text });
    changed();
    return { error: '' };
}

/** What a rewritten search text of a game or fight says differently from the record itself, or null. */
function talkFix(kind, id, text) {
    const entry = TALK_KINDS.includes(kind) ? listTalk(kind).find(e => e.id === id) : null;
    const fix = entry ? talkTextFix(entry, text, kind) : {};
    return Object.keys(fix).length ? { fix, was: { title: entry.title, date: entry.date, result: entry.result } } : null;
}

/** What an adapter's remove returns for an entry that is only taken out of the collection. */
const TOMBSTONE = Symbol('tombstone');

/**
 * Deletes an entry. Rivalry records and games/fight talk are deleted from the history itself,
 * which the next sync follows. Phone messages belong to the phone,
 * so there it is a tombstone: out of the collection and never retrieved, but the message stays.
 */
export async function deleteEntry(moduleId, scope, entry) {
    const remove = ADAPTERS[moduleId]?.remove;
    if (remove && remove(entry) !== TOMBSTONE) {
        return syncModule(moduleId, { mode: 'cleanup', scope, quiet: true });
    }
    return setEntry(moduleId, scope, entry.id, { deleted: true });
}

/* ---- what the panels show ------------------------------------------------------------ */

/**
 * Everything a panel needs for one module.
 * @returns {{ on: boolean, master: boolean, collection: string, status: object, rows: object[], scopeNeeded: boolean }}
 */
export function panelData(moduleId, scope = '') {
    const s = vectorSettings();
    const master = s.enabled;
    const badge = vectorBadge(s, moduleId, flags());
    const on = badge.on;
    if (onPhone(moduleId) && !scope) {
        return { on, master, badge, collection: '', status: manifestStatus(moduleId, null, []), rows: [], scopeNeeded: moduleId !== 'buzz' };
    }
    const manifest = loadManifest(moduleId, scope, { persist: false });
    const entries = entriesOf(moduleId, scope) || [];
    const rows = entries.map(e => {
        const rec = manifest?.entries?.[e.id] || null;
        return {
            ...e,
            state: entryState(moduleId, e, rec),
            enabled: rec ? rec.enabled : true,
            edited: Boolean(rec?.text),
            embedText: embedText(e, rec),
            // A correction that was only made to the search text (rec.text), waiting to be made to the record.
            unmade: rec?.text ? talkFix(moduleId, e.id, rec.text) : null,
            error: rec?.error || '',
        };
    });
    return {
        on,
        master,
        badge,
        collection: manifest ? collectionFor(moduleId, scope, manifest) : '',
        status: manifestStatus(moduleId, manifest, entries),
        rows,
        scopeNeeded: false,
        lastSync: manifest?.lastSync || 0,
    };
}

/** One line per module for the core tab. Lore entries have a page of their own. */
export function overview() {
    return MODULE_IDS.filter(id => id !== 'lore').map(id => {
        if (id === 'phone' || id === 'spark') {
            const contacts = moduleScopes(id);
            const sum = { total: 0, vectorized: 0, stale: 0, errors: 0 };
            for (const c of contacts) {
                const d = panelData(id, c.scope).status;
                sum.total += d.total; sum.vectorized += d.vectorized; sum.stale += d.stale; sum.errors += d.errors;
            }
            const badge = vectorBadge(vectorSettings(), id, flags());
            return { id, label: VECTOR_MODULES[id].label, on: badge.on, badge, status: sum, scope: `${contacts.length} ${id === 'spark' ? 'chat' : 'contact'}${contacts.length === 1 ? '' : 's'}` };
        }
        const d = panelData(id, moduleScopes(id)[0].scope);
        return { id, label: VECTOR_MODULES[id].label, on: d.on, badge: d.badge, status: d.status, scope: 'this chat', collection: d.collection };
    });
}

/* ---- retrieval ----------------------------------------------------------------------- */

/*
 * The last search per collection and query. A swipe or a second listener asking again for the
 * same messages gets the same answer without another round trip to Ollama.
 */
const cache = new Map();
const CACHE_MAX = 30;

async function cachedPicks(moduleId, scope, text, extra = {}) {
    const s = vectorSettings();
    const manifest = loadManifest(moduleId, scope, { persist: false });
    if (!manifest) return { ids: null, error: '' };
    const collection = collectionFor(moduleId, scope, manifest);
    const entries = new Map((entriesOf(moduleId, scope) || []).map(e => [e.id, e]));
    const topK = extra.topK ?? s.topK;
    const key = `${collection}|${manifest.lastSync}|${entryEdits}|${hashString(text)}|${topK}|${s.threshold}|${extra.excludeKey || ''}`;
    if (cache.has(key)) return { ...cache.get(key), entries, manifest };
    const result = await retrievePicks(service, {
        collection, text, manifest, entries, topK, threshold: s.threshold, timeoutMs: s.timeoutMs, exclude: extra.exclude || null,
    });
    // Failures are not cached: the next turn should try again.
    if (Array.isArray(result.ids)) {
        cache.set(key, result);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
    return { ...result, entries, manifest };
}

/**
 * Before each generation: search every chat module that is on, publish the picks, and get out
 * of the way. Never throws and never waits longer than the timeout; any failure leaves no picks,
 * which is the old behavior.
 */
async function onGenerationStarted(type, options, dryRun) {
    // Quiet requests (the tracker's own, other extensions') are frequent and never a story reply;
    // a dry run only counts tokens. Both leave the last story reply's picks and blocks alone, so
    // what the shared history reads still matches the recalled block that stays in the prompt.
    if (dryRun || type === 'quiet') return;
    clearPicks();
    phoneRecall = null;
    buzzRecall = null;
    try {
        await searchChatModules(type, options);
    } catch (err) {
        // Whatever went wrong, the generation goes ahead as if vectors were off.
        clearPicks();
        phoneRecall = null;
        buzzRecall = null;
        debugLog('Vector retrieval failed', err);
    }
    // Set or cleared every time: with vectors off or no picks, the block is gone.
    applyTalkInjection();
}

async function searchChatModules(type, options) {
    const s = vectorSettings();
    if (!s.enabled) return;
    const active = ['rivalry', ...TALK_KINDS].filter(id => moduleActive(s, id, flags()));
    const phoneOn = moduleActive(s, 'phone', flags());
    const buzzOn = moduleActive(s, 'buzz', flags());
    if (!active.length && !phoneOn && !buzzOn) return;
    const chat = chatWithNewest(type, options);
    const text = buildQueryText(chat, {
        count: s.queryMessages,
        // The reply a regenerate or a swipe replaces must not steer the search for its replacement.
        skipLastReply: type === 'regenerate' || type === 'swipe',
    });
    if (!text) return;
    const jobs = active.map(async (id) => {
        const talk = TALK_KINDS.includes(id);
        // Games and fights are recalled whole, so only as many as their own recall setting.
        const r = await cachedPicks(id, '', text, talk ? { topK: s.modules[id].recall } : {});
        if (r.error) {
            warnOnce('search', `Could not search the ${VECTOR_MODULES[id].label.toLowerCase()}, ${talk ? 'so none are remembered this time' : 'so the newest records are used instead'}. ${r.error}`);
            return;
        }
        if (!Array.isArray(r.ids)) return;
        publishPicks(id, r.ids);
    });
    if (phoneOn) jobs.push(searchPhone(text, chat, s).then(r => { phoneRecall = r; }));
    if (buzzOn) jobs.push(searchBuzz(text, chat, s).then(r => { buzzRecall = r; }));
    await Promise.all(jobs);
}

/* ---- Cognition memories ------------------------------------------------------------------ */

/**
 * How close each of this chat's Cognition memories is to `text`, for cognition-inject.js to
 * blend with its other signals. Never throws.
 *
 * Meaning comes from the vector search and words from scoring every memory's summary and
 * triggers; the two are blended as VectFox's A2 does (cognition-search-core.js).
 *
 * @returns {Promise<{ similarity: Map<string, number>|null, meaning?: Map<string, number>,
 *   words?: Map<string, number>, error: string }>} similarity is null
 *   when the module is off, nothing is remembered yet, or the search failed: Cognition then picks
 *   by its other signals alone.
 */
export async function searchCognition(text, { want = 6 } = {}) {
    const s = vectorSettings();
    if (!text || !moduleActive(s, 'cognition', flags())) return { similarity: null, error: '' };
    const manifest = loadManifest('cognition', '', { persist: false });
    const anything = Object.values(manifest?.entries || {}).some(r => r.vectorized && r.enabled && !r.deleted);
    if (!anything) return { similarity: null, error: '' };
    const collection = collectionFor('cognition', '', manifest);
    const k = overFetch(manifest, Math.max(1, Math.min(100, want)));
    const key = `${collection}|${manifest.lastSync}|${entryEdits}|${hashString(text)}|${k}|${s.threshold}`;
    let meaning = cognitionCache.get(key) || null;
    if (!meaning) {
        try {
            const results = await withTimeout(service.query(collection, text, k, s.threshold), s.timeoutMs);
            meaning = similarityById(results, manifest);
            cognitionCache.set(key, meaning);
            if (cognitionCache.size > CACHE_MAX) cognitionCache.delete(cognitionCache.keys().next().value);
        } catch (err) {
            const error = String(err?.message || err);
            warnOnce('search', `Could not search the Cognition memories, so they are picked by trigger words, importance and how recent they are this time. ${error}`);
            return { similarity: null, error };
        }
    }
    // Words as well as meaning, over every memory of the chat (cognition-search-core.js). The word
    // side is worked out fresh each time, because memories change between syncs.
    // Family and circle facts share the collection, so they are word-scored too, by their own text.
    const open = (id) => { const rec = manifest.entries?.[id]; return !rec || (rec.enabled !== false && !rec.deleted); };
    let docs = [];
    // The memory file's older memories are word-scored by their index line: the same summary and triggers.
    try { const st = storeWithBackstory(); docs = (st?.memories || []).concat(st?.archive?.index || []).filter(m => open(m.id)); } catch { /* no store */ }
    try { docs = docs.concat(storyItems(cognitionStore(), cognitionRoster()).filter(x => x.event && open(x.id)).map(x => ({ id: x.id, summary: x.search }))); } catch { /* no store */ }
    try { docs = docs.concat(kinVectorEntries().filter(f => open(f.id)).map(f => ({ id: f.id, summary: f.text }))); } catch { /* no families or circles */ }
    const { similarity, words } = hybridSimilarity(docs, text, meaning);
    return { similarity, meaning, words, error: '' };
}
const cognitionCache = new Map();

/* ---- the story so far, sentence by sentence ------------------------------------------- */

/*
 * The account's sentences have a collection of their own, so hundreds of them never crowd the memories out of a search.
 * It goes by the chat's Cognition key and by each sentence's text, and nothing more is saved in the chat: what is in it
 * is asked of the vector store. On whenever the Cognition memories are.
 */
const soFarCollection = (manifest) => collectionId('cogsofar', manifest.key);

/**
 * Brings the collection in line with the account's sentences. Never throws.
 * @param {{ hash: number, text: string }[]} list
 * @returns {Promise<{ inserted: number, removed: number, error: string }>}
 */
export function syncSoFarSentences(list) {
    return queued('cogsofar', '', async () => {
        const out = { inserted: 0, removed: 0, error: '' };
        if (!moduleInUse('cognition')) return out;
        const manifest = loadManifest('cognition', '');
        if (!manifest) return out;
        const collection = soFarCollection(manifest);
        const want = new Map(list.map(d => [d.hash, d.text]));
        try {
            const have = new Set(await listHashes(collection));
            const gone = [...have].filter(h => !want.has(h));
            const due = [...want].filter(([h]) => !have.has(h)).map(([hash, text], index) => ({ hash, text, index }));
            if (gone.length) { await deleteHashes(collection, gone); out.removed = gone.length; }
            for (let i = 0; i < due.length; i += SENTENCES_AT_ONCE) {
                // Another chat was opened: this one goes on when it is open again.
                if (String(getContext().chatId) !== manifest.owner) break;
                const some = due.slice(i, i + SENTENCES_AT_ONCE);
                await insertItems(collection, some);
                out.inserted += some.length;
            }
        } catch (err) {
            out.error = String(err?.message || err);
            warnOnce('insert', out.error);
        }
        return out;
    });
}
const SENTENCES_AT_ONCE = 32;

/**
 * For each search, the hashes of the account's sentences closest in meaning, best first; null when the vectors are off or
 * did not answer, and then the account's details go by words alone. Never throws.
 */
export async function searchSoFarSentences(searches, { most = 40, floor = 0.4 } = {}) {
    const list = [...new Set((searches || []).filter(Boolean))];
    if (!list.length || !moduleInUse('cognition')) return null;
    const manifest = loadManifest('cognition', '', { persist: false });
    if (!manifest) return null;
    try {
        const found = await Promise.all(list.map(q => withTimeout(service.query(soFarCollection(manifest), q, most, floor), vectorSettings().timeoutMs)));
        return found.map(r => r.map(x => x.hash));
    } catch (err) {
        warnOnce('search', `Could not search the story so far by meaning, so its details are found by words this time. ${err?.message || err}`);
        return null;
    }
}

/* ---- lore entries --------------------------------------------------------------------------- */

/**
 * The lore entries closest in meaning to each search, on both lists. Never throws.
 *
 * @param {string[]} searches
 * @returns {Promise<{ lists: string[][][]|null, error: string }>} for each search, one list of entry IDs per place they are kept,
 *   best first; null when nothing could be searched by meaning, and then words alone have to do.
 */
export async function searchLoreEntries(searches) {
    const list = [...new Set((searches || []).filter(Boolean))];
    if (!list.length || !moduleInUse('lore')) return { lists: null, error: '' };
    const s = vectorSettings();
    const places = ['', 'all'].map(scope => {
        const manifest = loadManifest('lore', scope, { persist: false });
        const any = Object.values(manifest?.entries || {}).some(r => r.vectorized && r.enabled && !r.deleted);
        return any ? { manifest, collection: collectionFor('lore', scope, manifest) } : null;
    }).filter(Boolean);
    if (!places.length) return { lists: null, error: '' };
    try {
        const lists = await Promise.all(list.map(q => Promise.all(places.map(async (p) => {
            // Many parts of one entry can come first: enough is asked for that others are heard too.
            const found = await withTimeout(service.query(p.collection, q, overFetch(p.manifest, 10), s.modules.lore.threshold), s.timeoutMs);
            return selectTopK(found, p.manifest, { topK: 10, threshold: s.modules.lore.threshold });
        }))));
        return { lists, error: '' };
    } catch (err) {
        const error = String(err?.message || err);
        warnOnce('search', `Could not search your lore and scenes by meaning, so only their words were searched this time. ${error}`);
        return { lists: null, error };
    }
}

/* ---- phone memories in the main story ------------------------------------------------ */

/*
 * The phone's texts come back in the MAIN story only, never in the phone's own request (that
 * request is exactly as it always was). The threads searched are those with someone the scene
 * is about: in the scene by the tracker, or named in the last few story messages.
 */
let phoneRecall = null;
/** At most this many threads are searched per reply: each is one more call to the embedder. */
const PHONE_MAX_THREADS = 4;

/** Whether a person matters to the scene now, for the phone recall. */
function sceneRelevance(chat, scanDepth) {
    let here = new Set();
    try { here = sceneSet(); } catch { /* no chat open */ }
    const text = (chat || []).filter(m => m && !m.is_system).slice(-scanDepth).map(m => String(m?.mes || '')).join('\n');
    return (name) => {
        const n = String(name || '').trim();
        if (!n) return false;
        if (here.has(n.toLowerCase())) return true;
        const rec = cardNamed(n);
        // A known character's aliases count too, the way the rest of Worldkit finds names.
        if (rec) return charactersMentionedIn(text, [rec]).length > 0;
        return mentionsName(text, n, true);
    };
}

/**
 * Searches the relevant threads with the story's last messages. Never throws. The block itself
 * is built later, with the room the shared total gives it (currentTalkInjection).
 * @returns {Promise<null | { key: string, name: string, items: object[] }[]>} best first per contact
 */
/** The clock texts are dated against: the story's when it has one, the real one otherwise. */
function phoneTime() {
    let clock = null;
    try { clock = sceneClock(undefined, 'cognition'); } catch { /* no chat open */ }
    return { clock, nowMs: Date.now() };
}

async function searchPhone(text, chat, s) {
    try {
        const time = phoneTime();
        const threads = phoneSettings().threads || {};
        const chats = phoneSettings().chats || {};
        const keys = phoneRecallTargets({
            settings: s, phoneEnabled: phoneModuleEnabled(), threads, chats,
            isRelevant: sceneRelevance(chat, Math.max(6, s.queryMessages)), max: PHONE_MAX_THREADS,
        });
        if (!keys.length) return null;
        // What the story already shows is not recalled again: only a memory whose every text is
        // in the visible chat (pasted, or posted there by the phone) is left out.
        const visible = chat.filter(m => m && !m.is_system).slice(-300).map(m => String(m?.mes || '')).join('\n');
        const you = player();
        const groups = await Promise.all(keys.map(async (key) => {
            const entries = entriesOf('phone', key) || [];
            const exclude = new Set(entries.filter(e => memoryVisibleIn(e.messages.filter(m => !inStoryNow(m)), visible) || !e.messages.some(m => m.text && !inStoryNow(m))).map(e => e.id));
            const r = await cachedPicks('phone', key, text, {
                topK: s.modules.phone.recall, exclude, excludeKey: hashString([...exclude].sort().join(',')),
            });
            if (r.error) {
                warnOnce('search', `Could not search the phone texts with ${phoneThreadName(key, chats)}, so none are remembered this time. ${r.error}`);
                return null;
            }
            if (!Array.isArray(r.ids) || !r.ids.length) return null;
            const byId = r.entries || new Map(entries.map(e => [e.id, e]));
            const name = phoneThreadName(key, chats);
            // One the story wrote itself stands in its own reply, so it is not told a second time.
            return phoneGroup(key, name, r.ids.map(id => byId.get(id)).filter(Boolean).map(e => ({ id: e.id, start: e.start, messages: e.messages.filter(m => !inStoryNow(m)) })), { you, time });
        }));
        const found = groups.filter(Boolean);
        return found.length ? found : null;
    } catch (err) {
        debugLog('Phone memory recall failed', err);
        return null;
    }
}

/** One person's memories as they come back; one with no words left in it is not among them. */
function phoneGroup(key, name, memories, { you, time }) {
    const items = memories.map(e => ({
        ...e,
        // How long ago, by the story clock when there is one (fork): "3 days ago to 2 days ago".
        label: whenLabel(e.messages, time) || new Date(e.start).toLocaleDateString(),
        // Rebuilt from the live thread: every text, at full length, each with how long ago it was sent.
        text: phoneMemoryText(e.messages, { player: you, contact: name, time }),
    })).filter(i => i.text);
    return items.length ? { key, name, items } : null;
}

/**
 * The phone put these texts in this reply itself ("Send phone texts to the main chat"), so what Vectors brings back leaves them out.
 * Called after the search, while the prompt is still being put together. The other blocks stay exactly as they are: the shared
 * history has already gone by what they hold.
 * @param {{ id: string, messages: object[] }[]} picks
 */
export function phoneTextsSent(picks) {
    if (!phoneRecall || !talkSent?.phone) return;
    const told = toldWhole(picks);
    if (!phoneRecall.some(g => g.items.some(i => i.messages.some(m => told.has(textMark(g.key, m)))))) return;
    const how = { you: player(), time: phoneTime() };
    phoneRecall = phoneRecall.map(g => phoneGroup(g.key, g.name, g.items.map(i => ({ ...i, messages: i.messages.filter(m => !told.has(textMark(g.key, m))) })), how)).filter(Boolean);
    const block = phoneBlock(talkSent.phoneRoom);
    talkSent.phone = block.text;
    noteRecall('phone', block, talkSent.phoneRoom);
    placeTalk(talkText(talkSent));
}

/* ---- Buzz and Spark -------------------------------------------------------------------- */

/** Whether somebody's posts may show, and whether they see anybody's: on the phone in this chat, and not muted or blocked. */
function buzzSees() {
    const { muted = {}, buzz } = phoneSettings();
    const known = new Map();
    return (name) => {
        if (!known.has(name)) known.set(name, isUserName(name) || (isInChat(name) && !muted[name] && !buzz?.hidden?.[name]));
        return known.get(name);
    };
}

let buzzRecall = null;
/**
 * The open chat's posts that match, best first; null when there are none or the search failed (it says so once).
 * @param {{ said: string, sees: (n: string) => boolean, shown?: string[] }} o shown: posts the request has already
 */
async function findPosts({ said, sees, shown = [], keep = () => true }) {
    const chat = openChat();
    if (!chat || !said) return null;
    const entries = entriesOf('buzz', chat) || [];
    const exclude = buzzExcluded(entries, { sees, shown: [...shown, ...entries.filter(e => !keep(e.post)).map(e => e.id)] });
    const r = await cachedPicks('buzz', chat, said, { topK: vectorSettings().modules.buzz.recall, exclude, excludeKey: hashString([...exclude].sort().join(',')) });
    if (r.error) { warnOnce('search', `Could not search the Buzz posts, so none are remembered this time. ${r.error}`); return null; }
    const time = phoneTime();
    const byId = r.entries || new Map();
    const items = buzzItems((r.ids || []).map(id => byId.get(id)).filter(Boolean), { sees, labelOf: (p) => whenLabel(p, time) });
    return items.length ? items : null;
}

/** For the story: only when somebody the scene is about can have seen Buzz, and the block says who cannot have. */
async function searchBuzz(text, chat, s) {
    try {
        const sees = buzzSees();
        const relevant = sceneRelevance(chat, Math.max(6, s.queryMessages));
        const wrote = [...new Set(buzzPosts().filter(p => p?.chat === openChat()).flatMap(p => [p.by, ...(p.replies || []).map(r => r.by)]))];
        const names = [...new Set([...sceneNames(), ...wrote.filter(relevant)])].filter(n => !isUserName(n));
        const who = buzzReaders(names, sees);
        if (!who.readers.length) return null;
        const visible = chat.filter(m => m && !m.is_system).slice(-300).map(m => String(m?.mes || '')).join('\n');
        const items = await findPosts({ said: text, sees, keep: (p) => !memoryVisibleIn([p], visible) });
        return items && { items, heading: buzzStoryHeading(who) };
    } catch (err) {
        debugLog('Buzz recall failed', err);
        return null;
    }
}

/**
 * Older posts for the people writing on Buzz now, as a block, '' when there is nothing. Never throws.
 * @param {{ said: string, shown?: string[] }} o said: what is being written about; shown: the posts the request carries itself
 */
export async function buzzMemories({ said = '', shown = [] } = {}) {
    if (!moduleInUse('buzz')) return '';
    try {
        const items = await findPosts({ said: String(said).trim().slice(-2000), sees: buzzSees(), shown });
        return items ? buildSocialRecall(items, { heading: BUZZ_HEADING }).text : '';
    } catch (err) {
        debugLog('Buzz recall failed', err);
        return '';
    }
}

/**
 * Older words from one person's Spark chat with the player, for that person alone, as a block, '' when there is nothing.
 * Never throws.
 * @param {string} name @param {{ said: string, place: 'spark'|'texts' }} o
 */
export async function sparkMemories(name, { said = '', place }) {
    const query = String(said).trim().slice(-2000);
    const chat = openChat();
    if (!query || !chat || !moduleInUse('spark')) return '';
    try {
        const scope = sparkScope(chat, name);
        const thread = sparkThread(scope);
        const entries = entriesOf('spark', scope) || [];
        const time = phoneTime();
        const usable = sparkItems(entries, thread, {
            shown: place === 'spark' ? SPARK_SHOWN : 0, dateTold: place !== 'spark', me: player(), them: name, labelOf: (m) => whenLabel(m, time),
        });
        if (!usable.size) return '';
        const exclude = new Set(entries.filter(e => !usable.has(e.id)).map(e => e.id));
        const r = await cachedPicks('spark', scope, query, { topK: vectorSettings().modules.spark.recall, exclude, excludeKey: hashString([...exclude].sort().join(',')) });
        if (r.error) { warnOnce('search', `Could not search the Spark chat with ${name}, so nothing older is remembered this time. ${r.error}`); return ''; }
        const items = (r.ids || []).map(id => usable.get(id)).filter(Boolean);
        return buildSocialRecall(items, { heading: place === 'spark' ? sparkChatHeading : sparkTextsHeading(name, player()) }).text;
    } catch (err) {
        debugLog('Spark recall failed', err);
        return '';
    }
}

/** Forgets a whole Buzz or Spark collection, whatever the switches say: its source is gone. A failure is tried again later. */
function forgetSocial(moduleId, scope) {
    return queued(moduleId, scope, async () => {
        const { all, at } = onShelf(moduleId, scope);
        if (!all[at]) return;
        await purgeCollection(collectionFor(moduleId, scope, all[at]));
        delete onShelf(moduleId, scope).all[at];
        entryEdits++;
        saveSettings();
        changed();
    }).catch(err => debugLog(`Vectors: could not forget ${moduleId}`, err));
}

/** Every Buzz and Spark collection there is: { id, scope, chat }. */
const socialCollections = () => Object.entries(vectorSettings().socialManifests).map(([at, m]) => {
    const id = at.startsWith('spark_') ? 'spark' : 'buzz';
    const scope = String(m?.owner || '');
    return { id, scope, chat: id === 'spark' ? sparkScopeParts(scope).chat : scope };
}).filter(c => c.chat);

/** A deleted chat's posts and Spark chats are forgotten, though the phone may still hold them. */
function forgetChat(name) {
    const chat = String(name ?? '').replace(/\.jsonl$/, '');
    for (const c of socialCollections()) if (c.chat === chat) void forgetSocial(c.id, c.scope);
}

/** What was in each list when it was last looked at, so a save that changes no words asks nothing of the vectors. */
const lastSeen = new Map();
/** Unmatched, renamed or trimmed away: forgotten. New words: remembered, when that is on. */
function followSocial() {
    const phone = phoneSettings();
    // Not read yet: nothing can be said to be gone.
    if (!Array.isArray(phone.buzz?.posts) && !phone.spark?.chats) return;
    for (const c of socialCollections()) {
        const there = c.id === 'buzz' ? !phone.buzz?.posts || buzzPosts().some(p => p?.chat === c.chat) : !phone.spark?.chats || sparkThread(c.scope).length;
        if (!there) void forgetSocial(c.id, c.scope);
    }
    for (const id of ['buzz', 'spark']) {
        if (!moduleInUse(id)) continue;
        for (const { scope } of moduleScopes(id)) {
            const list = scope ? entriesOf(id, scope) : null;
            if (!list?.length) continue;
            const now = hashString(list.map(e => `${e.id}|${e.eligible}|${e.text}`).join('\n'));
            if (lastSeen.get(`${id}|${scope}`) === now) continue;
            lastSeen.set(`${id}|${scope}`, now);
            scheduleSync(id, scope);
        }
    }
}
let followTimer = 0;
const followSoon = () => { clearTimeout(followTimer); followTimer = setTimeout(() => { try { followSocial(); } catch (err) { debugLog('Vectors: Buzz and Spark not followed', err); } }, 1000); };

/* ---- recalled games, fights and texts in the story prompt ---------------------------- */

const TALK_INJECT_KEY = 'sillynpc_talk_recall';

/** What the last reply's block is made of, by module, and the room the phone had in it. */
let talkSent = null;
const talkText = (parts) => ['games', 'combat', 'phone', 'buzz'].map(id => parts[id] || '').filter(Boolean).join('\n\n');
const phoneBlock = (room) => buildPhoneRecall(phoneRecall, { budgetTokens: room, recall: vectorSettings().modules.phone.recall, now: nowLine(phoneTime()) });

/** Remembers what the last recall left out, for the panels' plain note; logs any drop. */
export function noteRecall(moduleId, r, room = null) {
    const before = droppedNote(getRecallStats(moduleId) || {});
    const kept = r ? r.kept.length : 0;
    const dropped = r ? r.dropped.length : 0;
    setRecallStats(moduleId, r ? { kept, dropped } : null);
    if (dropped) {
        debugLog(`Vectors: ${VECTOR_MODULES[moduleId].label}: ${kept} whole kept, ${dropped} left out to fit ${room ?? '?'} tokens of the total ${historyTotal()}`,
            r.dropped.map(d => d?.id ?? d));
    }
    if (droppedNote(getRecallStats(moduleId) || {}) !== before) changed();
}

/** The modules whose brought-back history is in the main story now, in the order they share it. */
const SHARE_ORDER = Object.freeze(['rivalry', 'games', 'combat', 'phone', 'buzz']);

/**
 * The block this generation's picks make, or ''. Games, fights and phone texts have no injection
 * of their own without vectors, so with vectors this block is their only way into the story.
 * Also says which talk entries it carries, so the shared history does not repeat those events,
 * and what is left of "History brought back, total" for the shared-history block.
 */
export function currentTalkInjection({ record = false } = {}) {
    const s = vectorSettings();
    // Rivalry takes a share only when its block is sent at all ("Put the history in the story prompt").
    let historyOn = false;
    try { historyOn = Boolean(getSettings().enabled && getSettings().historyInject?.enabled); } catch { /* not loaded */ }
    const active = SHARE_ORDER.filter(id => moduleActive(s, id, flags()) && (id !== 'rivalry' || historyOn));
    const build = {};
    for (const kind of TALK_KINDS) {
        if (!active.includes(kind)) continue;
        const ids = currentPicks(kind);
        if (!Array.isArray(ids) || !ids.length) continue;
        build[kind] = (room) => {
            const { text, report } = buildTalkInjectionReport({
                picks: { [kind]: ids }, lists: { [kind]: listTalk(kind) }, recall: { [kind]: s.modules[kind].recall }, budgetTokens: room,
            });
            return report[kind] ? { ...report[kind], text } : null;
        };
    }
    const phoneGroups = active.includes('phone') ? phoneRecall : null;
    if (Array.isArray(phoneGroups) && phoneGroups.length) {
        build.phone = phoneBlock;
    }
    if (active.includes('buzz') && buzzRecall) {
        build.buzz = (room) => buildSocialRecall(buzzRecall.items, { heading: buzzRecall.heading, budgetTokens: room });
    }
    const total = historyTotal();
    const share = shareHistory({ total, active, settings: s, build });
    if (record) {
        for (const kind of TALK_KINDS) {
            const r = share.results[kind];
            publishSentTalk(kind, (r?.kept || []).map(e => e.id));
            if (r) noteRecall(kind, r, share.rooms[kind]);
        }
        for (const id of ['phone', 'buzz']) if (share.results[id]) noteRecall(id, share.results[id], share.rooms[id]);
        // The shared-history block, built next, gets its own amount or what the others left.
        if (active.includes('rivalry')) {
            const own = Number(s.modules.rivalry.amountTokens) || 0;
            publishRivalryRoom(own > 0 ? share.rooms.rivalry : share.left);
        } else publishRivalryRoom(null);
    }
    const parts = Object.fromEntries(Object.entries(share.results).map(([id, r]) => [id, r?.text || '']));
    if (record) talkSent = { ...parts, phoneRoom: share.rooms.phone };
    return talkText(parts);
}

function applyTalkInjection() {
    try {
        placeTalk(currentTalkInjection({ record: true }));
    } catch (err) {
        // Never half a block: on any failure nothing of it is sent, and no event counts as sent.
        try { setExtensionPrompt(TALK_INJECT_KEY, '', extension_prompt_types.IN_CHAT, 0, false); } catch { /* ignore */ }
        talkSent = null;
        for (const kind of TALK_KINDS) publishSentTalk(kind, null);
        debugLog('Could not set the remembered games, fights and texts', err);
    }
}

function placeTalk(text) {
    const s = vectorSettings();
    if (!text) {
        setExtensionPrompt(TALK_INJECT_KEY, '', extension_prompt_types.IN_CHAT, 0, false);
        return;
    }
    const roles = {
        system: extension_prompt_roles.SYSTEM,
        user: extension_prompt_roles.USER,
        assistant: extension_prompt_roles.ASSISTANT,
    };
    setExtensionPrompt(TALK_INJECT_KEY, forStory(text), extension_prompt_types.IN_CHAT, s.injectDepth, false, roles[s.injectRole]);
}

/** What the last story reply left out to save space, in plain words, per module, or ''. */
export function recallNote(moduleId) {
    const m = VECTOR_MODULES[moduleId];
    return m ? droppedNote(getRecallStats(moduleId) || {}, m.noun, m.nouns) : '';
}

/* ---- automatic sync ------------------------------------------------------------------ */

const timers = new Map();

/** Schedules a quiet sync after the changes settle, when the module and auto-vectorize are on. */
function scheduleSync(moduleId, scope = '') {
    const s = vectorSettings();
    if (!moduleActive(s, moduleId, flags()) || !s.autoVectorize) return;
    const key = `${moduleId}|${scope}`;
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => {
        timers.delete(key);
        syncModule(moduleId, { mode: 'auto', scope, quiet: false })
            .catch(err => console.warn(LOG_PREFIX, 'Vector sync failed', err));
    }, 2000));
}

export function initVectors() {
    // makeFirst: the search must finish before the modules' own GENERATION_STARTED listeners
    // read the picks. SillyTavern awaits each listener in turn, so awaiting here is enough.
    eventSource.makeFirst(event_types.GENERATION_STARTED, onGenerationStarted);

    eventSource.on(RIVALRY_CHANGED_EVENT, () => scheduleSync('rivalry'));
    eventSource.on(TALK_CHANGED_EVENT, (kind) => {
        if (!TALK_KINDS.includes(kind)) return;
        // The lists show it at once; what it is found by follows when the changes settle.
        changed();
        scheduleSync(kind);
    });
    eventSource.on(PHONE_CHANGED_EVENT, (contact) => { if (contact) scheduleSync('phone', String(contact)); });
    eventSource.on(SOCIAL_CHANGED_EVENT, followSoon);
    for (const e of [event_types.CHAT_DELETED, event_types.GROUP_CHAT_DELETED]) if (e) eventSource.on(e, forgetChat);
    eventSource.on(COGNITION_CHANGED_EVENT, () => scheduleSync('cognition'));
    eventSource.on(event_types.CHAT_CHANGED, () => {
        clearPicks();
        phoneRecall = null;
        buzzRecall = null;
        cache.clear();
        cognitionCache.clear();
        clearRecallStats();
        // The last chat's remembered games, fights and texts must not reach the next one.
        applyTalkInjection();
        // Catch up on anything written while vectors were off or Ollama was down.
        for (const id of ['rivalry', ...TALK_KINDS, 'cognition']) scheduleSync(id);
        lastSeen.clear();
        followSoon();
    });
}
