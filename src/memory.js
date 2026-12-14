import { isCurrentReply, queueAfterReply } from './after-reply.js';
import { hasReadableText } from './message-content.js';
import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles, name1, saveChatDebounced } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { moduleActive } from './vector-core.js';
import { vectorSettings, currentPicks } from './vector-service.js';
import { requestOnConnection } from './connections.js';
import { sceneNames, sceneSet } from './scene-cast.js';
import { charactersMentionedIn } from './mentions.js';
import { sceneClock } from '../modules/shim.js';
import { LOG_PREFIX, debugLog, PRODUCT_NAME } from './constants.js';
import { MESSAGE_RENDERED_EVENT } from './beats.js';
import {
    normalizeMemorySettings, normalizeStore, findPerson, ensurePerson, memoryAction, applyRead, revertRead,
    parseMemoryReply, buildReadPrompt, selectPeople, buildMemoryInjection, milestoneDate, memoriesFromMessage,
    readsPast, readsOfOtherSwipes, importBondMilestones, addMemory, editMemory, removeMemory,
    exportMemories, importMemories,
} from './memory-core.js';
import { offerDownload } from './utils.js';

/**
 * The Memory module's SillyTavern side (fork): where the memories are kept, when the reader runs,
 * and how they reach the story prompt. Every decision is made in memory-core.js; this file only
 * fetches what those decisions need and stores what they return.
 *
 * Memories are per chat, in the chat's metadata, like the bonds they come from. The reader works
 * on its own connection (Connections, "Memory"), after each reply or only when asked, and any
 * message, yours included, can be read with the brain button in its toolbar.
 */

const META_KEY = 'worldkit_memory';
const INJECT_KEY = 'worldkit_memory';
/** Per swipe, on the message: what the read of that swipe proposed, so swiping back needs no new request. */
const EXTRA_KEY = 'worldkit_memory';
/** Fired whenever the memories of the open chat change, so an open panel and the vectors can follow. */
export const MEMORY_CHANGED_EVENT = 'worldkit-memory-changed';

/* ---- settings ------------------------------------------------------------------------ */

export function memorySettings() {
    const settings = getSettings();
    settings.memory = normalizeMemorySettings(settings.memory);
    return settings.memory;
}

export function saveMemorySettings() {
    memorySettings();
    saveSettings();
}

/* ---- the per-chat store -------------------------------------------------------------- */

export function playerName() {
    return String(name1 || getContext()?.name1 || 'the player');
}

/** This chat's memories, or null when no chat is open. */
export function memoryStore() {
    const context = getContext();
    const meta = context?.chatMetadata;
    if (!meta || !context.chatId) return null;
    const store = normalizeStore(meta[META_KEY]);
    meta[META_KEY] = store;
    return store;
}

export function saveMemoryStore() {
    getContext()?.saveMetadataDebounced?.();
    eventSource.emit(MEMORY_CHANGED_EVENT);
}

/** Who the reader may add on its own: carded characters and whoever is in the scene. */
function knownNames() {
    const names = (getSettings().characters || []).map(c => c?.name).filter(Boolean);
    try {
        for (const n of sceneNames()) names.push(n);
    } catch { /* tracker not available */ }
    return names;
}

/* ---- reading a message --------------------------------------------------------------- */

/** Applies one read's proposal and saves. */
function commit(update, ctx) {
    const store = memoryStore();
    if (!store) return null;
    const result = applyRead(store, update, memorySettings(), {
        known: knownNames(),
        player: playerName(),
        date: milestoneDate(sceneClock()),
        now: Date.now(),
        ...ctx,
    });
    saveMemoryStore();
    return result;
}

function rememberedRead(message) {
    return message?.extra?.[EXTRA_KEY]?.[String(message.swipe_id ?? 0)] ?? null;
}

function rememberRead(message, update) {
    message.extra = message.extra || {};
    message.extra[EXTRA_KEY] = message.extra[EXTRA_KEY] || {};
    message.extra[EXTRA_KEY][String(message.swipe_id ?? 0)] = update;
    saveChatDebounced();
}

/** Which messages are being read, and why the last read of one failed, by "id:swipe". */
const busy = new Set();
const failures = new Map();
const keyOf = (messageId, swipeId) => `${messageId}:${swipeId}`;

/** The newest reply that is not yours, or -1. */
function latestReplyId() {
    const chat = getContext()?.chat || [];
    for (let i = chat.length - 1; i >= 0; i--) if (!chat[i].is_user && !chat[i].is_system) return i;
    return -1;
}

/**
 * Reads one message on the Memory connection and records what it remembers.
 *
 * @param {number} messageId
 * @param {{ force?: boolean, pulled?: boolean, only?: string|string[] }} [options]
 *   pulled is you asking (the brain button, Pull): it works on any message, yours included, in every
 *   timing, and reads again a message read before. Otherwise only a reply that was not read yet.
 * @returns {Promise<{ added: object[], skipped: number }|null>}
 */
export async function runMemoryRead(messageId, { force = false, pulled = false, only: onlyRaw = '' } = {}) {
    const only = [].concat(onlyRaw || []).map(n => String(n).trim()).filter(Boolean);
    if (memoryAction(memorySettings(), pulled ? 'button' : 'rendered') !== 'request') return null;
    const context = getContext();
    const chat = context?.chat;
    const message = chat?.[messageId];
    if (!message || message.is_system) return null;
    if (!pulled && message.is_user) return null;
    if (!hasReadableText(message)) return null;

    const swipeId = message.swipe_id ?? 0;
    const key = keyOf(messageId, swipeId);
    const store = memoryStore();
    if (!store) return null;
    if (!force && !pulled && store.reads.some(r => r.key === key)) return null;

    const chatId = context.chatId;
    const isCurrent = () => isCurrentReply(getContext(), chatId, messageId, message, swipeId);
    if (busy.has(key)) return null;
    busy.add(key);
    failures.delete(key);
    redrawSection(messageId);
    try {
        const work = async () => {
            const settings = memorySettings();
            if (!hasReadableText(message) || memoryAction(settings, pulled ? 'button' : 'rendered') !== 'request') return null;
            const latest = message.mes;
            // Inject off only stops sending: the reader still keeps these memories up to date.
            const people = memoryStore()?.people || [];
            const depth = settings.contextMessages;
            const recent = chat.slice(Math.max(0, messageId - depth), messageId)
                .map(m => `${m.name}: ${String(m.mes)}`).join('\n\n');
            const { system, user } = buildReadPrompt(settings, {
                playerName: playerName(),
                people,
                recent,
                message: String(latest),
                speaker: message.is_user ? `${message.name}, the player` : message.name,
                lastDate: memoryStore()?.lastDate || '',
                only,
            });
            const raw = await requestOnConnection('memoryProfileId', system, user, settings.maxTokens);
            if (!isCurrent() || message.mes !== latest) return null;
            const update = parseMemoryReply(raw, { strict: true });
            const result = commit(update, { key, messageId, swipeId, source: pulled ? 'pulled' : 'auto', only });
            if (!result) return null;
            if (!only.length) rememberRead(message, { ...update, source: pulled ? 'pulled' : 'auto' });
            for (const a of result.added) toastr.info(`${a.name}: ${a.label}`, a.tone === 'negative' ? 'A hurtful memory' : 'New memory');
            if (pulled && !result.added.length) toastr.info('Nothing in this message was worth remembering.', PRODUCT_NAME);
            debugLog('Memories read', key, result);
            return result;
        };
        // A pull from an older message does not wait for a reply in progress; a read of a new reply does.
        return pulled && messageId !== chat.length - 1 ? await work() : await queueAfterReply(work, isCurrent);
    } catch (err) {
        console.warn(LOG_PREFIX, 'Memory read failed', err);
        if (!isCurrent()) return null;
        failures.set(key, String(err?.message || err));
        toastr.warning(`Memories could not be read: ${err?.message || err}`, PRODUCT_NAME);
        return null;
    } finally {
        busy.delete(key);
        if (isCurrent()) redrawSection(messageId);
    }
}

/* ---- the brain button and the section under a message ------------------------------- */

function ensurePullButton(mesEl) {
    const toolbar = mesEl?.querySelector?.('.extraMesButtons');
    if (!toolbar) return;
    const existing = toolbar.querySelector('.worldkit-memory-pull');
    const settings = memorySettings();
    const want = settings.enabled && settings.pullButton && getSettings().enabled;
    if (!want) { existing?.remove(); return; }
    if (existing) return;
    const btn = document.createElement('div');
    btn.className = 'mes_button worldkit-memory-pull fa-solid fa-brain';
    btn.title = 'Pull memories from this message';
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(mesEl.getAttribute('mesid'));
        runMemoryRead(id, { pulled: true, force: true }).catch(err => console.warn(LOG_PREFIX, err));
    });
    toolbar.insertBefore(btn, toolbar.firstChild);
}

function drawSection(mesEl) {
    if (!mesEl) return;
    mesEl.querySelector(':scope .worldkit-memory-section')?.remove();
    const settings = memorySettings();
    if (!settings.enabled || !settings.showSection || !getSettings().enabled) return;
    const id = Number(mesEl.getAttribute('mesid'));
    const message = getContext()?.chat?.[id];
    const store = memoryStore();
    if (!message || message.is_system || !store) return;
    const swipeId = message.swipe_id ?? 0;
    const key = keyOf(id, swipeId);
    const found = memoriesFromMessage(store, id, swipeId);
    const isBusy = busy.has(key);
    const failure = failures.get(key) || '';
    if (!found.length && !isBusy && !failure) return;

    const section = document.createElement('div');
    section.className = 'worldkit-memory-section';
    const bar = document.createElement('div');
    bar.className = 'worldkit-memory-bar';
    const title = document.createElement('span');
    title.className = 'worldkit-memory-title';
    title.textContent = 'Memories';
    const status = document.createElement('span');
    status.className = 'notes';
    status.textContent = isBusy ? 'reading…' : (failure ? `failed: ${failure}` : '');
    bar.append(title, status);
    section.append(bar);
    if (found.length) {
        const list = document.createElement('ul');
        list.className = 'worldkit-memory-list';
        for (const { person, memory } of found) {
            const li = document.createElement('li');
            if (memory.tone === 'negative') li.classList.add('worldkit-memory-hurt');
            const who = document.createElement('b');
            who.textContent = person.name;
            li.append(who, document.createTextNode(` · ${memory.label}${memory.note ? `: ${memory.note}` : ''}`));
            list.append(li);
        }
        section.append(list);
    }
    const anchor = mesEl.querySelector('.sillynpc-bond-section') || mesEl.querySelector('.sillynpc-internal-states')
        || mesEl.querySelector('.sillynpc-status-box') || mesEl.querySelector('.mes_text');
    anchor?.insertAdjacentElement('afterend', section);
}

function redrawSection(messageId) {
    const mesEl = document.querySelector(`#chat .mes[mesid="${messageId}"]`);
    if (mesEl) drawSection(mesEl);
}

/** Draws every message's button and section again, after a settings change. */
export function redrawAllMemorySections() {
    for (const mesEl of document.querySelectorAll('#chat .mes')) {
        try { ensurePullButton(mesEl); drawSection(mesEl); } catch (err) { debugLog('Memory section failed', err); }
    }
}

/* ---- the story prompt ---------------------------------------------------------------- */

const POSITIONS = {
    before: extension_prompt_types.BEFORE_PROMPT,
    prompt: extension_prompt_types.IN_PROMPT,
    chat: extension_prompt_types.IN_CHAT,
};
const ROLES = {
    system: extension_prompt_roles.SYSTEM,
    user: extension_prompt_roles.USER,
    assistant: extension_prompt_roles.ASSISTANT,
};

function appliesFor(opts) {
    const chat = getContext()?.chat || [];
    const known = getSettings().characters || [];
    const recentText = chat.slice(-opts.scanDepth).map(m => String(m?.mes || '')).join('\n');
    const mentioned = (name) => {
        const rec = known.find(c => String(c.name).toLowerCase() === String(name).toLowerCase());
        if (rec) return charactersMentionedIn(recentText, [rec]).length > 0;
        return recentText.toLowerCase().includes(String(name).toLowerCase());
    };
    if (opts.trigger === 'scene') {
        let here = new Set();
        try { here = sceneSet(); } catch { /* no chat open */ }
        if (!here.size) return mentioned;
        return (name) => here.has(String(name).trim().toLowerCase());
    }
    if (opts.trigger === 'mentioned') return mentioned;
    return () => true;
}

/** The text that would be injected right now. With everyone, the trigger is ignored, for the preview. */
export function currentMemoryInjection({ everyone = false } = {}) {
    const settings = memorySettings();
    const store = memoryStore();
    if (!store) return '';
    const opts = settings.inject;
    const names = selectPeople(store, everyone ? { ...opts, trigger: 'always' } : opts, { applies: everyone ? () => true : appliesFor(opts) });
    // With Memories vectors on, the memories that match the scene fill each person's slots; otherwise the newest.
    let picks = null;
    if (!everyone) {
        try { if (moduleActive(vectorSettings(), 'memory')) picks = currentPicks('memory'); } catch { /* vectors unavailable */ }
    }
    return buildMemoryInjection(store, names, settings, playerName(), picks);
}

export function applyMemoryPrompt() {
    const settings = memorySettings();
    const text = getSettings().enabled ? currentMemoryInjection() : '';
    if (text) setExtensionPrompt(INJECT_KEY, text, POSITIONS[settings.inject.position], settings.inject.depth, false, ROLES[settings.inject.role]);
    else setExtensionPrompt(INJECT_KEY, '', extension_prompt_types.IN_PROMPT, 0, false);
}

/* ---- edits from the panel ------------------------------------------------------------ */

export function getMemoryPerson(name) {
    const store = memoryStore();
    return store ? findPerson(store, name) : null;
}

/** Runs a change against one person and saves. Creates them if needed. */
export function editMemoryPerson(name, change) {
    const store = memoryStore();
    if (!store || !String(name || '').trim()) return null;
    const person = ensurePerson(store, String(name).trim());
    change(person, store);
    saveMemoryStore();
    return person;
}

export function addMemoryByHand(name, entry) {
    let made = null;
    editMemoryPerson(name, (p) => {
        made = addMemory(p, { ...milestoneDate(sceneClock()), ...entry, source: 'manual', at: Date.now() }, memorySettings().milestones);
    });
    return made;
}

export function editMemoryEntry(name, id, patch) {
    const store = memoryStore();
    const person = store && findPerson(store, name);
    if (!person || !editMemory(person, id, patch)) return false;
    saveMemoryStore();
    return true;
}

export function removeMemoryEntry(name, id) {
    const store = memoryStore();
    const person = store && findPerson(store, name);
    if (!person || !removeMemory(person, id)) return false;
    saveMemoryStore();
    redrawAllMemorySections();
    return true;
}

export function forgetMemoryPerson(name) {
    const store = memoryStore();
    if (!store) return false;
    const before = store.people.length;
    store.people = store.people.filter(p => p.name.toLowerCase() !== String(name).toLowerCase());
    if (store.people.length === before) return false;
    saveMemoryStore();
    redrawAllMemorySections();
    return true;
}

/** Copies this chat's Bond milestones into its memories. The bonds stay as they are. */
export function importFromBonds() {
    const context = getContext();
    const store = memoryStore();
    if (!store) throw new Error('Open a chat first.');
    const result = importBondMilestones(store, context.chatMetadata?.sillynpc_bonds);
    saveMemoryStore();
    return result;
}

/**
 * Saves this chat's memories as a file (fork): everyone's, or one person's. Memories stay in
 * their chat; the file is how they go to another one.
 * @returns {number} How many memories the file holds.
 */
export function exportMemoryFile(names = null) {
    const store = memoryStore();
    if (!store) throw new Error('Open a chat first.');
    const data = exportMemories(store, names);
    const count = data.people.reduce((n, p) => n + p.memories.length, 0);
    if (!count) return 0;
    const who = names?.length === 1 ? data.people[0]?.name || names[0] : 'all';
    const slug = String(who).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'all';
    const day = new Date().toISOString().slice(0, 10);
    offerDownload(data, `worldkit-memories-${slug}-${day}.json`);
    return count;
}

/** Adds a memory file's memories to this chat. Asks for the file; resolves with what importMemories says, or null when none was picked. */
export function importMemoryFile(names = null) {
    return new Promise((resolve, reject) => {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.json,application/json';
        picker.onchange = async () => {
            const file = picker.files?.[0];
            if (!file) { resolve(null); return; }
            try {
                resolve(importMemoryText(await file.text(), names));
            } catch (err) { reject(err); }
        };
        picker.click();
    });
}

/** The import itself, from the file's text. */
export function importMemoryText(text, names = null) {
    const store = memoryStore();
    if (!store) throw new Error('Open a chat first.');
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'That file is not JSON.', added: 0, skipped: 0, people: [] }; }
    const result = importMemories(store, data, { names, presets: memorySettings().milestones });
    if (result.added) { saveMemoryStore(); redrawAllMemorySections(); }
    return result;
}

/** Pulls memories from the newest reply now (the panel's button). */
export function pullLatest() {
    const id = latestReplyId();
    if (id < 0) return Promise.resolve(null);
    return runMemoryRead(id, { pulled: true, force: true });
}

/* ---- wiring -------------------------------------------------------------------------- */

function loadStylesheet() {
    if (document.getElementById('worldkit-memory-css')) return;
    const link = document.createElement('link');
    link.id = 'worldkit-memory-css';
    link.rel = 'stylesheet';
    link.href = new URL('./memory.css', import.meta.url).href;
    document.head.append(link);
}

export function initMemory() {
    loadStylesheet();

    eventSource.on(event_types.GENERATION_STARTED, (type, _options, dryRun) => {
        if (dryRun) return;
        try {
            // A regenerate throws the newest reply away, so what was remembered from it goes too.
            if (type === 'regenerate') {
                const id = latestReplyId();
                const store = id >= 0 ? memoryStore() : null;
                const gone = store ? store.reads.filter(r => r.messageId === id).map(r => r.key) : [];
                for (const key of gone) revertRead(store, key);
                if (gone.length) saveMemoryStore();
            }
            applyMemoryPrompt();
        } catch (err) {
            debugLog('Memory prompt failed', err);
        }
    });

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => {
        if (memoryAction(memorySettings(), 'rendered') !== 'request') return;
        runMemoryRead(Number(messageId), { force: type === 'continue' || type === 'appendFinal' }).catch(err => console.warn(LOG_PREFIX, err));
    });

    eventSource.on(MESSAGE_RENDERED_EVENT, (mesEl) => {
        try { ensurePullButton(mesEl); drawSection(mesEl); } catch (err) { debugLog('Memory section failed', err); }
    });

    // Only one swipe is the story: what other swipes of this message added is taken back.
    eventSource.on(event_types.MESSAGE_SWIPED, (messageId) => {
        try {
            const id = Number(messageId);
            const message = getContext()?.chat?.[id];
            const store = memoryStore();
            if (!message || !store) return;
            const swipeId = message.swipe_id ?? 0;
            const gone = readsOfOtherSwipes(store, id, swipeId);
            for (const key of gone) revertRead(store, key);
            // A swipe read before brings back what it remembered, with no new request.
            const remembered = rememberedRead(message);
            const settings = memorySettings();
            if (remembered && settings.enabled && !store.reads.some(r => r.key === keyOf(id, swipeId))) {
                commit(remembered, { key: keyOf(id, swipeId), messageId: id, swipeId, source: remembered.source });
            } else if (gone.length) saveMemoryStore();
        } catch (err) {
            console.warn(LOG_PREFIX, 'Memory swipe failed', err);
        }
    });

    eventSource.on(event_types.MESSAGE_DELETED, (newLength) => {
        try {
            const store = memoryStore();
            if (!store) return;
            const gone = readsPast(store, Number(newLength));
            for (const key of gone) revertRead(store, key);
            if (gone.length) saveMemoryStore();
        } catch (err) {
            debugLog('Memory cleanup after a delete failed', err);
        }
    });

    eventSource.on(event_types.CHAT_CHANGED, () => {
        busy.clear();
        failures.clear();
        eventSource.emit(MEMORY_CHANGED_EVENT);
    });
}
