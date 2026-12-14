/**
 * The Memory module (fork): the moments each character remembers, kept per chat.
 *
 * It starts from the Bond Tracker's milestones, which it is meant to replace in time: the same
 * milestone vocabulary (a first meeting, a first kiss, a betrayal), the same dated history per
 * person, the same vectors. What it drops is the arithmetic: no meters, no levels, no gates. What
 * it adds is a way to ask the Memory connection to read any one message, yours or a reply, and
 * record what in it is worth remembering, including moments that are not on the milestone list.
 *
 * This file owns the vocabulary, the store and the wording. memory.js does the SillyTavern I/O.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { DEFAULT_MILESTONES, normalizeMilestonePresets, milestoneDate, sameName, slug, newId } from './bonds-core.js';
import { chooseEntries } from './vector-core.js';

export { milestoneDate };

/* ---- vocabulary ---------------------------------------------------------------------- */

export const MEMORY_TIMINGS = Object.freeze({
    after: 'After every reply',
    manual: 'Only when I ask',
});
export const MEMORY_INJECT_POSITIONS = Object.freeze({ chat: 'In the chat', prompt: 'After the story string', before: 'Before the story string' });
export const MEMORY_INJECT_ROLES = Object.freeze({ system: 'System', user: 'User', assistant: 'Assistant' });
export const MEMORY_INJECT_TRIGGERS = Object.freeze({
    scene: 'Who is in the scene',
    mentioned: 'Who was named lately',
    always: 'Everyone',
});
/** Where a memory came from. Only 'auto' and 'pulled' memories are undone when their message goes. */
export const MEMORY_SOURCES = Object.freeze({
    auto: 'Read from a reply',
    pulled: 'Pulled from a message',
    manual: 'Added by hand',
    bonds: 'Brought over from Bonds',
    imported: 'Imported from another chat',
});
/** The type of a memory that is not one of the milestones. */
export const FREEFORM_TYPE = 'moment';
export const MAX_MEMORIES = 300;
const MAX_READS = 400;

export const DEFAULT_MEMORY_INJECT = Object.freeze({
    enabled: true,
    position: 'chat',
    depth: 3,
    role: 'system',
    trigger: 'scene',
    scanDepth: 6,
    maxPeople: 4,
    /** Memories written out per person. With vectors on, the ones that match the scene; otherwise the newest. */
    perPerson: 6,
    instruction: 'These are things each character remembers about their time with {{user}}. They may bring a memory up '
        + 'when it feels natural, and a hurtful one still colours how they act. Do not list them or repeat them word for word.',
});

export const MEMORY_DEFAULTS = Object.freeze({
    enabled: false,
    timing: 'after',
    maxTokens: 800,
    contextMessages: 2,
    /** Empty means the built-in instructions. */
    prompt: '',
    /** Also keep moments that are not on the milestone list. */
    freeform: true,
    /** Most memories one read may add. */
    maxPerRead: 6,
    /** The brain button in each message's toolbar. */
    pullButton: true,
    /** A short list under a message of what was remembered from it. */
    showSection: true,
    /** Characters the model names who have no memories here yet are added when they are known to Worldkit. */
    addKnown: true,
    milestones: DEFAULT_MILESTONES,
    inject: DEFAULT_MEMORY_INJECT,
});

/* ---- small helpers ------------------------------------------------------------------- */

const str = (v, max = 400) => String(v ?? '').trim().slice(0, max);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const pick = (v, table, d) => (Object.prototype.hasOwnProperty.call(table, v) ? v : d);
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/* ---- settings ------------------------------------------------------------------------ */

export function normalizeMemoryInject(raw) {
    const r = isObj(raw) ? raw : {};
    const d = DEFAULT_MEMORY_INJECT;
    return {
        enabled: r.enabled === undefined ? d.enabled : Boolean(r.enabled),
        position: pick(r.position, MEMORY_INJECT_POSITIONS, d.position),
        depth: int(r.depth, 0, 100, d.depth),
        role: pick(r.role, MEMORY_INJECT_ROLES, d.role),
        trigger: pick(r.trigger, MEMORY_INJECT_TRIGGERS, d.trigger),
        scanDepth: int(r.scanDepth, 1, 50, d.scanDepth),
        maxPeople: int(r.maxPeople, 1, 20, d.maxPeople),
        perPerson: int(r.perPerson, 0, 50, d.perPerson),
        instruction: typeof r.instruction === 'string' ? r.instruction.slice(0, 1200) : d.instruction,
    };
}

/** The whole settings object, repaired. Safe on undefined and on garbage. */
export function normalizeMemorySettings(raw) {
    const r = isObj(raw) ? raw : {};
    const d = MEMORY_DEFAULTS;
    return {
        enabled: r.enabled === undefined ? d.enabled : Boolean(r.enabled),
        timing: pick(r.timing, MEMORY_TIMINGS, d.timing),
        maxTokens: int(r.maxTokens, 100, 32000, d.maxTokens),
        contextMessages: int(r.contextMessages, 0, 20, d.contextMessages),
        prompt: typeof r.prompt === 'string' ? r.prompt : '',
        freeform: r.freeform === undefined ? d.freeform : Boolean(r.freeform),
        maxPerRead: int(r.maxPerRead, 1, 20, d.maxPerRead),
        pullButton: r.pullButton === undefined ? d.pullButton : Boolean(r.pullButton),
        showSection: r.showSection === undefined ? d.showSection : Boolean(r.showSection),
        addKnown: r.addKnown === undefined ? d.addKnown : Boolean(r.addKnown),
        milestones: normalizeMilestonePresets(r.milestones),
        inject: normalizeMemoryInject(r.inject),
    };
}

/**
 * What a moment asks of the module. 'rendered' (a reply was shown) reads it in the after timing;
 * 'button' (the brain button, Pull) always reads while the module is on.
 * @returns {'request'|null}
 */
export function memoryAction(settings, moment) {
    if (!settings?.enabled) return null;
    if (moment === 'button') return 'request';
    if (moment === 'rendered' && settings.timing === 'after') return 'request';
    return null;
}

/* ---- the per-chat store -------------------------------------------------------------- */

/**
 * One memory, repaired.
 *   type: a milestone id, or FREEFORM_TYPE for a moment that is not on the list.
 *   key:  the message and swipe that produced it ("12:0"), so a re-read or a deleted message
 *         can take back what it added. Empty for memories added by hand or brought over.
 */
export function normalizeMemory(raw) {
    const m = isObj(raw) ? raw : {};
    return {
        id: str(m.id, 40) || newId('mem'),
        type: str(m.type, 60) || FREEFORM_TYPE,
        label: str(m.label, 120) || 'A moment',
        note: str(m.note, 600),
        tone: m.tone === 'negative' ? 'negative' : 'positive',
        date: str(m.date, 80),
        dateSource: pick(m.dateSource, { story: 1, real: 1, manual: 1 }, 'manual'),
        at: Number.isFinite(Number(m.at)) ? Number(m.at) : Date.now(),
        messageId: Number.isInteger(m.messageId) ? m.messageId : null,
        key: str(m.key, 40),
        source: pick(m.source, MEMORY_SOURCES, 'manual'),
        /** 1 (minor) to 3 (life-changing): a search tie goes to the bigger moment. */
        weight: int(m.weight, 1, 3, 2),
    };
}

export function normalizePerson(raw) {
    const p = isObj(raw) ? raw : {};
    const seen = new Set();
    const memories = (Array.isArray(p.memories) ? p.memories : []).map(normalizeMemory)
        .filter(m => !seen.has(m.id) && seen.add(m.id));
    if (memories.length > MAX_MEMORIES) memories.splice(0, memories.length - MAX_MEMORIES);
    return {
        name: str(p.name, 80),
        /** Inject (fork): off keeps the memories here, and still adds to them, but never sends them to the story. */
        tracked: p.tracked !== false,
        memories,
    };
}

export function normalizeStore(raw) {
    const r = isObj(raw) ? raw : {};
    const people = [];
    for (const p of Array.isArray(r.people) ? r.people : []) {
        const person = normalizePerson(p);
        if (!person.name || people.some(x => sameName(x.name, person.name))) continue;
        people.push(person);
    }
    const reads = (Array.isArray(r.reads) ? r.reads : []).filter(isObj).map(x => ({
        key: str(x.key, 40),
        messageId: Number.isInteger(x.messageId) ? x.messageId : null,
        swipeId: int(x.swipeId, 0, 100000, 0),
        at: Number(x.at) || 0,
        added: (Array.isArray(x.added) ? x.added : []).filter(isObj).map(a => ({ name: str(a.name, 80), id: str(a.id, 40) })).filter(a => a.name && a.id),
    })).filter(x => x.key);
    if (reads.length > MAX_READS) reads.splice(0, reads.length - MAX_READS);
    return {
        version: 1,
        people,
        reads,
        lastDate: str(r.lastDate, 80),
        /** Whether the Bond milestones of this chat have been offered over once. */
        bondsImported: Boolean(r.bondsImported),
    };
}

export function findPerson(store, name) {
    return (store?.people || []).find(p => sameName(p.name, name)) || null;
}

export function ensurePerson(store, name) {
    let person = findPerson(store, name);
    if (person) return person;
    person = normalizePerson({ name: str(name, 80) });
    store.people.push(person);
    return person;
}

export function removePerson(store, name) {
    const before = store.people.length;
    store.people = store.people.filter(p => !sameName(p.name, name));
    return store.people.length !== before;
}

/** Adds one memory to a person, oldest first, and returns it. The label falls back to the milestone's. */
export function addMemory(person, entry, presets = []) {
    const preset = presets.find(p => p.id === entry?.type);
    const m = normalizeMemory({
        ...entry,
        id: entry?.id,
        type: preset ? preset.id : (str(entry?.type, 60) || FREEFORM_TYPE),
        label: str(entry?.label) || preset?.label || 'A moment',
        tone: entry?.tone || preset?.tone,
    });
    person.memories.push(m);
    if (person.memories.length > MAX_MEMORIES) person.memories.splice(0, person.memories.length - MAX_MEMORIES);
    return m;
}

export function editMemory(person, id, patch) {
    const m = person?.memories.find(x => x.id === id);
    if (!m) return false;
    const next = normalizeMemory({ ...m, ...patch, id: m.id, at: m.at, key: m.key, source: m.source });
    if (patch && 'date' in patch && patch.date !== m.date) next.dateSource = 'manual';
    Object.assign(m, next);
    return true;
}

export function removeMemory(person, id) {
    if (!person) return false;
    const before = person.memories.length;
    person.memories = person.memories.filter(x => x.id !== id);
    return person.memories.length !== before;
}

export const hasMemoryOfType = (person, type) => (person?.memories || []).some(m => m.type === type);

/** A memory's id in the vector manifest: the person is part of it, since memory ids are only unique per person. */
export function memoryEntryId(person, memory) {
    return `${String(person?.name ?? '').trim().toLowerCase()}:${memory?.id ?? ''}`;
}

/* ---- the model's answer -------------------------------------------------------------- */

/** The first balanced {...} in some text, or ''. */
function firstJsonObject(text) {
    const s = String(text ?? '');
    const start = s.indexOf('{');
    if (start === -1) return '';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}' && --depth === 0) return s.slice(start, i + 1);
    }
    return '';
}

/**
 * What a model said, as { date, memories }. Tolerant of thinking blocks, code fences and prose
 * around the JSON. Accepts the Bond Tracker's shape too ({ milestones: [...] }), so its prompt can
 * be reused. A reply with no memories is "nothing worth remembering", not an error; with strict, a
 * reply that is not a JSON object at all is.
 */
export function parseMemoryReply(text, { strict = false } = {}) {
    const body = String(text ?? '')
        .replace(/<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/```(?:json)?/gi, '');
    const json = firstJsonObject(body);
    let data = null;
    try { data = json ? JSON.parse(json) : null; } catch { data = null; }
    if (!isObj(data)) {
        if (strict) throw new Error('Expected a JSON object with a memories array. Try pulling the memories from this message again.');
        return { date: '', memories: [] };
    }
    const list = Array.isArray(data.memories) ? data.memories : (Array.isArray(data.milestones) ? data.milestones : []);
    const memories = list.filter(m => isObj(m) && str(m.name || m.character)).map(m => ({
        name: str(m.name || m.character, 80),
        type: slug(m.type) || FREEFORM_TYPE,
        label: str(m.label || m.title, 120),
        note: str(m.note || m.memory || m.description, 600),
        tone: m.tone === 'negative' || m.negative === true ? 'negative' : (m.tone === 'positive' ? 'positive' : ''),
        weight: int(m.weight ?? m.importance, 1, 3, 2),
    }));
    return { date: str(data.date, 80), memories };
}

/* ---- applying a read ----------------------------------------------------------------- */

/** Takes back what one read added (its memories), for a re-read or a message that is gone. */
export function revertRead(store, key) {
    const at = store.reads.findIndex(r => r.key === key);
    if (at === -1) return false;
    const read = store.reads[at];
    for (const a of read.added) removeMemory(findPerson(store, a.name), a.id);
    store.reads.splice(at, 1);
    return true;
}

/**
 * Records what a read proposed. The model is never trusted with who exists: a name is accepted
 * when the person already has memories here, or, with addKnown, when Worldkit knows them (a card or
 * someone in the scene). The player is never given memories of themselves. A milestone that
 * happens once is not recorded twice, and a moment that is not on the list counts only with
 * freeform on. A forced re-read of the same message replaces what it added before.
 *
 * @param {object} store
 * @param {{ date?: string, memories: object[] }} update
 * @param {object} settings normalized
 * @param {{ key: string, messageId?: number, swipeId?: number, source?: 'auto'|'pulled', known?: string[],
 *           player?: string, date?: { date: string, dateSource: string }, now?: number, only?: string[] }} ctx
 * @returns {{ added: { name: string, id: string, label: string, tone: string }[], skipped: number }}
 */
export function applyRead(store, update, settings, ctx) {
    const key = str(ctx.key, 40);
    if (key) revertRead(store, key);
    const presets = settings.milestones || [];
    const known = (ctx.known || []).map(n => str(n, 80)).filter(Boolean);
    const only = (ctx.only || []).map(n => str(n, 80)).filter(Boolean);
    const accepts = (name) => {
        if (!str(name)) return false;
        if (ctx.player && sameName(name, ctx.player)) return false;
        if (only.length && !only.some(n => sameName(n, name))) return false;
        const person = findPerson(store, name);
        // Inject off only keeps a person's memories out of the story; they are still recorded.
        if (person) return true;
        return Boolean(settings.addKnown) && known.some(n => sameName(n, name));
    };

    let when = ctx.date || {};
    if (when.dateSource !== 'story') {
        const worked = str(update?.date, 80) || str(store.lastDate, 80);
        if (worked) when = { date: worked, dateSource: 'story' };
    }
    if (when.dateSource === 'story' && when.date) store.lastDate = when.date;

    const added = [];
    let skipped = 0;
    const seen = new Set();
    for (const m of update?.memories || []) {
        if (added.length >= settings.maxPerRead) { skipped++; continue; }
        if (!accepts(m.name)) { skipped++; continue; }
        const preset = presets.find(p => p.id === m.type);
        if (!preset && !settings.freeform) { skipped++; continue; }
        if (preset && !preset.auto) { skipped++; continue; }
        const canonical = known.find(n => sameName(n, m.name)) || m.name;
        const person = ensurePerson(store, findPerson(store, m.name)?.name || canonical);
        if (preset?.once && hasMemoryOfType(person, preset.id)) { skipped++; continue; }
        const label = preset ? preset.label : (m.label || m.note.split(/[.!?]/)[0].slice(0, 80) || 'A moment');
        // The same moment named twice in one answer is kept once.
        const dedupe = `${person.name.toLowerCase()}|${preset ? preset.id : label.toLowerCase()}`;
        if (seen.has(dedupe)) { skipped++; continue; }
        seen.add(dedupe);
        const memory = addMemory(person, {
            type: preset ? preset.id : FREEFORM_TYPE,
            label,
            note: m.note,
            tone: m.tone || preset?.tone || 'positive',
            weight: m.weight,
            messageId: Number.isInteger(ctx.messageId) ? ctx.messageId : null,
            key,
            source: ctx.source === 'pulled' ? 'pulled' : 'auto',
            at: ctx.now ?? Date.now(),
            ...when,
        }, presets);
        added.push({ name: person.name, id: memory.id, label: memory.label, tone: memory.tone });
    }
    if (key) {
        store.reads.push({
            key, messageId: Number.isInteger(ctx.messageId) ? ctx.messageId : null, swipeId: ctx.swipeId ?? 0,
            at: ctx.now ?? Date.now(), added: added.map(a => ({ name: a.name, id: a.id })),
        });
        if (store.reads.length > MAX_READS) store.reads.splice(0, store.reads.length - MAX_READS);
    }
    return { added, skipped };
}

/** The memories one message (any swipe, or one swipe) produced, as { person, memory } pairs. */
export function memoriesFromMessage(store, messageId, swipeId = null) {
    const out = [];
    for (const read of store?.reads || []) {
        if (read.messageId !== messageId || (swipeId !== null && read.swipeId !== swipeId)) continue;
        for (const a of read.added) {
            const person = findPerson(store, a.name);
            const memory = person?.memories.find(m => m.id === a.id);
            if (memory) out.push({ person, memory });
        }
    }
    return out;
}

/** Keys of reads whose message is gone (ids at or past the new chat length). */
export function readsPast(store, length) {
    return (store?.reads || []).filter(r => Number.isInteger(r.messageId) && r.messageId >= length).map(r => r.key);
}

/** Keys of reads of one message made on another swipe than the one showing now. */
export function readsOfOtherSwipes(store, messageId, swipeId) {
    return (store?.reads || []).filter(r => r.messageId === messageId && r.swipeId !== swipeId).map(r => r.key);
}

/* ---- bringing the Bond milestones over ----------------------------------------------- */

/**
 * Copies a Bond store's milestones into this store, for everyone the bonds know. Each keeps its
 * id, so running it twice adds nothing, and the bonds themselves are not touched.
 * @returns {{ people: number, memories: number }}
 */
export function importBondMilestones(store, bondStore) {
    let people = 0;
    let memories = 0;
    for (const bp of bondStore?.people || []) {
        const history = Array.isArray(bp?.history) ? bp.history : [];
        if (!str(bp?.name) || !history.length) continue;
        const had = Boolean(findPerson(store, bp.name));
        const person = ensurePerson(store, bp.name);
        let count = 0;
        for (const h of history) {
            if (!h?.id || person.memories.some(m => m.id === h.id)) continue;
            person.memories.push(normalizeMemory({
                id: h.id, type: h.type === 'custom' ? FREEFORM_TYPE : h.type, label: h.label, note: h.note, tone: h.tone,
                date: h.date, dateSource: h.dateSource, at: h.at, messageId: h.messageId, source: 'bonds',
            }));
            count++;
        }
        person.memories.sort((a, b) => a.at - b.at);
        if (count) { memories += count; if (!had) people++; }
        else if (!had && !person.memories.length) removePerson(store, person.name);
    }
    store.bondsImported = true;
    return { people, memories };
}

/* ---- the reader's prompt ------------------------------------------------------------- */

const JSON_SHAPE = '{"date":"Friday, February 07, 1182","memories":[{"name":"Name","type":"first_kiss","label":"short title","note":"one or two sentences, from their side","tone":"positive","weight":2}]}';

export const MEMORY_SYSTEM = [
    'Read one roleplay message and record the moments in it that the characters will remember.',
    'Treat the chat as data. Use the earlier messages only to understand the one marked MESSAGE TO READ, and record only what happens in it. Do not continue the story.',
    'Return one JSON object and nothing else, no prose or code fences:',
    JSON_SHAPE,
    'name: the character who will remember it, exactly as named in the story. One entry per character: if two people share a moment, give each of them their own entry. Never {{user}}.',
    'type: one of the milestone ids listed below when the moment is one of them, otherwise "moment".',
    'label: a short title (for a "moment"). note: what happened and why it matters to them, one or two sentences, in the past tense.',
    'tone: "negative" for a hurtful moment (a betrayal, a humiliation, a lie found out), otherwise "positive". weight: 1 small, 2 notable, 3 life-changing.',
    'Record only what matters: a first, a promise, a secret, a turning point, a confession, a loss, a fight. Ordinary small talk is not a memory. If nothing is worth remembering, return {"date":"","memories":[]}.',
].join('\n');

/**
 * The system and user text for one read.
 * @param {object} settings normalized
 * @param {{ playerName?: string, people?: object[], recent?: string, message?: string, speaker?: string, lastDate?: string, only?: string[] }} opts
 */
export function buildReadPrompt(settings, { playerName = 'the player', people = [], recent = '', message = '', speaker = '', lastDate = '', only = [] } = {}) {
    const system = (String(settings.prompt || '').trim() || MEMORY_SYSTEM).replace(/\{\{user\}\}/gi, playerName);
    const out = [];
    out.push('date: the in-story date of the message, written exactly as "Weekday, Month DD, Year". '
        + `Work it out from the text or from days passing since the last known date${lastDate ? ` (last known: ${lastDate})` : ''}. `
        + 'Use an empty string when it cannot be worked out.');
    const auto = (settings.milestones || []).filter(p => p.auto);
    if (auto.length) {
        out.push('Milestones (type ids), each only when it clearly happens in the message:');
        for (const p of auto) out.push(`- ${p.id}: ${p.label}${p.hint ? ` - ${p.hint}` : ''}${p.tone === 'negative' ? ' (hurtful)' : ''}${p.once ? ' (once per person)' : ''}`);
    }
    out.push(settings.freeform
        ? 'Other moments worth remembering use type "moment" with a label of your own.'
        : 'Only the milestones above are recorded; leave anything else out.');
    out.push(`At most ${settings.maxPerRead} entries.`);
    const tracked = people || [];
    if (tracked.length) {
        out.push('Already remembered (do not record these again):');
        for (const p of tracked.slice(0, 20)) {
            const done = p.memories.slice(-8).map(m => m.label);
            if (done.length) out.push(`- ${p.name}: ${done.join('; ')}`);
        }
    }
    if (only.length) out.push(`Only ${only.join(', ')} ${only.length > 1 ? 'matter' : 'matters'} for this read; leave everyone else out.`);
    const user = [
        out.join('\n'),
        '',
        recent ? `EARLIER MESSAGES:\n${recent}\n` : '',
        `MESSAGE TO READ${speaker ? ` (${speaker})` : ''}:`,
        message,
    ].join('\n');
    return { system, user };
}

/* ---- the story prompt ---------------------------------------------------------------- */

/** One memory as it is written for the story model. */
export function memoryLine(m) {
    return `${m.label}${m.tone === 'negative' ? ' [hurtful]' : ''}${m.date ? ` (${m.date})` : ''}${m.note ? ` - ${m.note}` : ''}`;
}

/**
 * Who goes into the story prompt this time: tracked people with memories, whom the trigger allows,
 * the most recently remembered first.
 * @param {{ applies: (name: string) => boolean }} ctx
 */
export function selectPeople(store, opts, ctx) {
    const lastAt = (p) => p.memories.reduce((a, m) => Math.max(a, m.at), 0);
    return (store?.people || [])
        .filter(p => p.tracked && p.memories.length && ctx.applies(p.name))
        .sort((a, b) => lastAt(b) - lastAt(a) || a.name.localeCompare(b.name))
        .slice(0, opts.maxPeople)
        .map(p => p.name);
}

/**
 * The whole block, or '' when the module or its injection is off, or nobody qualifies.
 * picks: vector ids (memoryEntryId) that matched the scene, best first; null for the newest.
 */
export function buildMemoryInjection(store, names, settings, playerName = 'the player', picks = null) {
    if (!settings?.enabled || !settings.inject?.enabled || settings.inject.perPerson <= 0) return '';
    const blocks = [];
    for (const name of names || []) {
        const person = findPerson(store, name);
        if (!person?.tracked || !person.memories.length) continue;
        // Vectors only change which memories fill the slots; without picks it is the newest, as always.
        const chosen = chooseEntries(person.memories, picks, settings.inject.perPerson, { idOf: (m) => memoryEntryId(person, m) });
        if (!chosen.length) continue;
        blocks.push([`${person.name} remembers:`, ...chosen.map(m => `- ${memoryLine(m)}`)].join('\n'));
    }
    if (!blocks.length) return '';
    const instruction = String(settings.inject.instruction || '').replace(/\{\{user\}\}/gi, playerName);
    return ['[Memories]', ...blocks, instruction, '[/Memories]'].filter(Boolean).join('\n');
}


/* ---- carrying memories between chats ---------------------------------------------------- */

export const MEMORY_FILE_FORMAT = 'worldkit-memory';

/**
 * A chat's memories as a file to keep or carry to another chat: everyone's, or only the people
 * named. Which message each came from means nothing in another chat, so that is left out.
 */
export function exportMemories(store, names = null, now = Date.now()) {
    const only = Array.isArray(names) && names.length ? names : null;
    const people = (store?.people || [])
        .filter(p => !only || only.some(n => sameName(n, p.name)))
        .map(p => ({
            name: p.name,
            tracked: p.tracked,
            memories: p.memories.map(m => ({
                id: m.id, type: m.type, label: m.label, note: m.note, tone: m.tone, date: m.date,
                dateSource: m.dateSource, at: m.at, weight: m.weight, source: m.source,
            })),
        }))
        .filter(p => p.memories.length);
    return { format: MEMORY_FILE_FORMAT, version: 1, exportedAt: now, people };
}

/** The same memory, judged by what it says: a milestone of one type once, a moment by its label and date. */
function sameMemory(a, b, onceTypes) {
    if (a.id && a.id === b.id) return true;
    if (a.type !== FREEFORM_TYPE && a.type === b.type && onceTypes.has(a.type)) return true;
    return a.type === b.type && a.label.toLowerCase() === b.label.toLowerCase() && (a.date || '') === (b.date || '');
}

/**
 * Adds a memory file to this chat. Each person's memories join theirs here (people are matched by
 * name); one already here, or a once-only milestone they already have, is skipped. Imported
 * memories belong to no message of this chat, so a re-read or a deleted message never removes them.
 *
 * @param {object} store This chat's store (changed in place).
 * @param {object} data The file's contents.
 * @param {{ names?: string[], presets?: object[] }} [opts] names: only these people. presets: the milestone list (for once-only types).
 * @returns {{ ok: boolean, reason?: string, added: number, skipped: number, people: string[] }}
 */
export function importMemories(store, data, opts = {}) {
    const file = isObj(data) ? data : null;
    const list = Array.isArray(file?.people) ? file.people : null;
    if (!file || (file.format && file.format !== MEMORY_FILE_FORMAT) || !list) {
        return { ok: false, reason: 'That is not a Worldkit memory file.', added: 0, skipped: 0, people: [] };
    }
    const only = Array.isArray(opts.names) && opts.names.length ? opts.names : null;
    const onceTypes = new Set((opts.presets || []).filter(p => p?.once).map(p => p.id));
    let added = 0;
    let skipped = 0;
    const touched = [];
    for (const raw of list) {
        const incoming = normalizePerson(raw);
        if (!incoming.name || (only && !only.some(n => sameName(n, incoming.name)))) continue;
        const person = ensurePerson(store, incoming.name);
        let any = false;
        for (const m of incoming.memories) {
            if (person.memories.some(h => sameMemory(h, m, onceTypes))) { skipped++; continue; }
            const ids = new Set(person.memories.map(h => h.id));
            const copy = { ...m, id: ids.has(m.id) ? newId('mem') : m.id, messageId: null, key: '', source: 'imported' };
            addMemory(person, copy);
            added++;
            any = true;
        }
        if (any) touched.push(person.name);
    }
    return { ok: true, added, skipped, people: touched };
}
