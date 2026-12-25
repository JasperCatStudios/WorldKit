/**
 * WorldKit Cognition: re-reading the messages of a chat that already exists, in batches (fork).
 *
 * The same read as after each reply (cognition-extract-core.js), but several messages go in one
 * request, as many as the chosen connection profile's context size holds. The answer has one
 * reading per message, and each is kept as that message's own read, so its undo, a swipe and a
 * delete work as they always did. A message the answer leaves out is read again on its own.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { lightSystem, standingAsked, reputationAsked } from './cognition-extract-core.js';

export const REREAD_DEFAULTS = Object.freeze({
    /** Used when the profile's preset gives no context size (tokens). 0 in settings means "from the profile". */
    contextTokens: 8192,
    /** At most this many messages in one request, whatever the room: a small model loses track past it. */
    perBatch: 10,
    /** What one message's reading is guessed to take in the reply (tokens). */
    replyPerMessage: 700,
    /** Wait between requests to an online API, so a whole chat does not hit its rate limit. */
    remotePauseMs: 3000,
});

/** A rough token count: about 3.5 characters a token in English prose. */
export const estimateTokens = (text) => Math.ceil(String(text ?? '').length / 3.5);

/* ---- the connection ---------------------------------------------------------------------- */

/** API types that run on your own machine unless an address says otherwise. */
const LOCAL_TYPES = new Set(['ollama', 'koboldcpp', 'llamacpp', 'ooba', 'textgenerationwebui', 'tabby', 'vllm', 'aphrodite', 'kobold', 'generic']);

/** Whether an address points at this machine or a home network. */
export function isLocalAddress(url) {
    let host = '';
    try { host = new URL(String(url)).hostname.toLowerCase(); } catch { return false; }
    host = host.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.lan') || host === '::1' || host === '0.0.0.0') return true;
    const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * Whether a Connection Manager profile looks like an online API, where many requests can cost
 * money and meet rate limits. Its address decides when it has one; otherwise its API type.
 */
export function isRemoteProfile(profile) {
    const url = String(profile?.['api-url'] || '').trim();
    if (url) return !isLocalAddress(url);
    return !LOCAL_TYPES.has(String(profile?.api || '').toLowerCase());
}

/**
 * A preset's context size, in tokens, or 0 when it gives none.
 * Chat completion presets keep it as openai_max_context; text completion ones as max_length or max_context.
 */
export function contextSizeOf(preset) {
    for (const key of ['openai_max_context', 'max_context', 'max_length']) {
        const n = Math.round(Number(preset?.[key]));
        if (Number.isFinite(n) && n >= 512) return n;
    }
    return 0;
}

/* ---- planning ---------------------------------------------------------------------------- */

/**
 * Messages in a row that are not read yet, split where a read one sits between, so each batch's
 * earlier messages are really the ones before it.
 * @param {number[]} ids message ids, ascending
 * @returns {number[][]}
 */
export function runsOf(ids) {
    const out = [];
    for (const id of ids) {
        const last = out[out.length - 1];
        if (last && id === last[last.length - 1] + 1) last.push(id);
        else out.push([id]);
    }
    return out;
}

/**
 * The batches: within each run, as many messages as fit in the context with room for their
 * readings in the reply, up to perBatch. A message too long to share a request goes alone.
 *
 * @param {{ id: number, tokens: number }[][]} runs
 * @param {{ contextTokens: number, overheadTokens: number, replyPerMessage?: number, perBatch?: number }} room
 * @returns {number[][]} message ids per request
 */
export function planBatches(runs, { contextTokens, overheadTokens, replyPerMessage = REREAD_DEFAULTS.replyPerMessage, perBatch = REREAD_DEFAULTS.perBatch }) {
    const space = Math.max(0, contextTokens - overheadTokens);
    const out = [];
    for (const run of runs) {
        let batch = [];
        let used = 0;
        for (const m of run) {
            const cost = m.tokens + replyPerMessage;
            if (batch.length && (batch.length >= perBatch || used + cost > space)) {
                out.push(batch);
                batch = [];
                used = 0;
            }
            batch.push(m.id);
            used += cost;
        }
        if (batch.length) out.push(batch);
    }
    return out;
}

/**
 * The reply budget of one request: room for each message's reading, never more than what the
 * context leaves after the prompt, and never less than one reading.
 */
export function replyBudget(count, { contextTokens, promptTokens, perMessage }) {
    const left = Math.max(0, contextTokens - promptTokens - 64);
    return Math.max(Math.min(perMessage, 32000), Math.min(perMessage * count, left));
}

/* ---- the batch prompt -------------------------------------------------------------------- */

const BATCH_HEAD = [
    'This time several messages come, numbered [1], [2] and so on. Read each one on its own as the NEW MESSAGE, in order: what it holds, with the messages before it as context only.',
    'Reply with ONE JSON object and nothing else: {"messages":[{"n":1,<the reading of message 1>},{"n":2,<the reading of message 2>}]}, one entry for every message, in order. Each reading has the shape below.',
    'A quote must come word for word from its own message. An event ref (e1, e2) belongs to its own message only; to name an event of an earlier message in this batch, give it again in that message\'s own reading only if it happens there too.',
    '',
].join('\n');

/** The light pass's system prompt, read as one of several messages. */
export function batchSystem(opts = {}) {
    return BATCH_HEAD + lightSystem(opts)
        .replace('Reply with ONE JSON object and nothing else. No explanation, no code fence.', 'No explanation, no code fence.');
}

/**
 * The batch's prompt.
 * @param {{ table: object, earlier?: string, items: { n: number, speaker?: string, text: string }[],
 *           date?: string, known?: string[], kin?: object|null, loops?: object|null }} ctx
 */
export function buildBatchPrompt({ table, earlier = '', items, date = '', known = [], kin = null, loops = null, deaths = null }) {
    const user = [
        `### PEOPLE\n${table.lines().join('\n')}`,
        kin?.circles?.length ? `### CIRCLES\n${kin.circles.join('\n')}` : '',
        known.length ? `### KNOWN EVENTS (for "learned" only)\n${known.join('\n')}` : '',
        loops?.lines?.length ? `### OPEN LOOPS (for "settled" only)\n${loops.lines.join('\n')}` : '',
        deaths?.dead?.length ? `### DEAD SO FAR\n${deaths.dead.join('\n')}` : '',
        date ? `### WHEN\nDate now: ${date} (the messages may be earlier)` : '',
        earlier ? `### EARLIER (context only)\n${earlier}` : '',
        ...items.map(it => `### MESSAGE [${it.n}]${it.speaker ? ` (${it.speaker})` : ''}\n${it.text}`),
        items.length > 1
            ? `### TASK\nReturn ONE JSON object: {"messages":[${items.map(it => `{"n":${it.n},...}`).join(',')}]}, with ${items.length} readings, one for each message, n 1 to ${items.length}. Do not merge the messages into one reading.`
            : `### TASK\nReturn the JSON with ${items.length} readings, n 1 to ${items.length}.`,
    ].filter(Boolean).join('\n\n');
    return { system: batchSystem({ kin: Boolean(kin), standing: standingAsked(kin), reputation: reputationAsked(kin), loops: Boolean(loops), deaths: Boolean(deaths), dead: Boolean(deaths?.dead?.length) }), user };
}

/**
 * Each message's reading, by its number. A bare reading (no "messages" list) counts as the
 * first message's when the batch has one message. Entries out of range or repeated are left out.
 * @returns {Map<number, object>}
 */
export function splitBatchAnswer(answer, count) {
    const out = new Map();
    const list = Array.isArray(answer?.messages) ? answer.messages : null;
    if (!list) {
        if (count === 1 && answer && typeof answer === 'object') out.set(1, answer);
        return out;
    }
    list.forEach((entry, i) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
        const n = Number.isInteger(Number(entry.n)) && Number(entry.n) >= 1 ? Number(entry.n) : i + 1;
        if (n > count || out.has(n)) return;
        const { n: _n, ...reading } = entry;
        out.set(n, reading);
    });
    return out;
}
