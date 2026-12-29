/**
 * WorldKit Cognition: the recall agent, the pure part (fork).
 *
 * Before a story reply a second model, on a connection profile of its own, reads the user's
 * message, the last few turns and who is in the scene, and writes a few short searches of the
 * Cognition memories. Each search runs beside the normal one, and the memories they find join the
 * block on top of the normal pick, after the same rules (who may recall what, not already in
 * view, no near-copies). The idea follows VectFox's Agent Mode (agentic-retrieval.js).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

export const RECALL_AGENT_DEFAULTS = Object.freeze({
    /** On before every story reply; it runs only once a profile is chosen for it in Connections. */
    enabled: true,
    /** Most searches the agent may write. */
    searches: 6,
    /** Most memories it may add on top of the normal pick. */
    extra: 4,
    /** All of the agent's work, planning and searching, in milliseconds. A minute: many APIs need more than a few seconds to answer. */
    waitMs: 60000,
    /** One search, in milliseconds. */
    searchTimeoutMs: 3000,
    /** The last messages it reads. */
    turns: 4,
    /** The most the agent's model may write. Room for a thinking model's reasoning. */
    maxTokens: 600,
});

/** The settings as stored, repaired. Safe on undefined and on garbage. */
export function normalizeRecallAgent(raw) {
    const r = isObj(raw) ? raw : {};
    const d = RECALL_AGENT_DEFAULTS;
    return {
        enabled: r.enabled === undefined ? d.enabled : Boolean(r.enabled),
        searches: int(r.searches, 1, 6, d.searches),
        extra: int(r.extra, 0, 10, d.extra),
        // Until 0.5.7 this was timeoutMs, 10 seconds unless changed. Saved settings hold that number, so only a longer one was a choice worth keeping.
        waitMs: int(r.waitMs ?? (Number(r.timeoutMs) > 10000 ? r.timeoutMs : undefined), 2000, 180000, d.waitMs),
        searchTimeoutMs: int(r.searchTimeoutMs, 500, 20000, d.searchTimeoutMs),
        turns: int(r.turns, 1, 12, d.turns),
        maxTokens: int(r.maxTokens, 100, 8000, d.maxTokens),
    };
}

/** How much of the newest message the agent reads: all of it, short of a pasted book. */
export const MESSAGE_CHARS = 8000;
/** How much of each earlier turn the agent reads, from its end: enough to tell who is meant, not enough to search for instead. */
export const TURN_CHARS = 500;

/** Search words: 5 to 15 words each, at most this many characters. */
export const SEARCH_MAX_CHARS = 200;

/**
 * What the agent's model is asked.
 *
 * @param {{ message: string, turns: { name: string, text: string }[], scene: string[], max?: number, feelings?: string[] }} input
 *   message: what the user just wrote; turns: the last few messages, oldest first; scene: names of who is there;
 *   feelings: how people in the scene feel now, as "Seraphina: embarrassment" lines;
 *   people: the names the story knows, so somebody who is only described can be told
 * @returns {{ system: string, user: string }}
 */
export function plannerPrompt({ message = '', turns = [], scene = [], max = RECALL_AGENT_DEFAULTS.searches, feelings = [], people = [] } = {}) {
    const system = [
        'You help a story recall what happened earlier. The record is a long list of short past-tense sentences about past events, searched by meaning and by words.',
        'Go through the newest message from its first line to its last and find every place that reaches back to something earlier: a question about the past, a promise or a debt, an object, a place, somebody\'s history, "remember when". Spoken lines and questions count most. A long message mostly describes what happens right now: do not search for that.',
        `Write one search for each such place, at most ${max}, the most direct question first. When nothing reaches back, write one search about the people and the matter at hand.`,
        'Each search is one thing only, 5 to 15 words, with people\'s and places\' names, never he, she, they, you, your father or the like. Keep the telling words of the message, and say the thing a second way when it was only described. The turns before the message are only there to tell who and what is meant; never search for them.',
        people?.length
            ? 'When somebody is only described ("the bald one", "that thief"), work out who of the people in this story it most likely is and search with that name; when two fit, write one search for each. Do not guess a place or a date that nothing supports.'
            : 'Do not guess a name, a place or a date that nothing supports.',
        ...(feelings?.length ? ['When it fits the scene, one search may look for an earlier time a person felt the way they feel now, naming the person and the feeling.'] : []),
        'Answer with JSON only, nothing before or after it: {"searches": ["..."], "reason": "one short sentence"}',
    ].join('\n');
    const lines = (turns || []).map(t => `${oneLine(t?.name) || 'Someone'}: ${oneLine(t?.text).slice(-TURN_CHARS)}`).filter(Boolean);
    const user = [
        people?.length ? `People in this story: ${people.map(oneLine).filter(Boolean).join(', ')}.` : '',
        scene?.length ? `In the scene: ${scene.map(oneLine).filter(Boolean).join(', ')}.` : '',
        feelings?.length ? `How they feel now: ${feelings.map(oneLine).filter(Boolean).join('; ')}.` : '',
        lines.length ? `Last turns, oldest first:\n${lines.join('\n')}` : '',
        `Newest message:\n${oneLine(message).slice(0, MESSAGE_CHARS) || '(none)'}`,
    ].filter(Boolean).join('\n\n');
    return { system, user };
}

/** A thinking model's reasoning taken out, so only its answer is read. */
export function stripReasoning(text) {
    return String(text ?? '')
        .replace(/<(think|thinking|reasoning|thought)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/^[\s\S]*?<\/(think|thinking|reasoning|thought)>/i, '')
        .trim();
}

/**
 * The agent's answer as searches, or null when it holds no usable JSON. Searches are one line
 * each, trimmed to SEARCH_MAX_CHARS, without copies, at most `max`.
 *
 * @returns {{ searches: string[], reason: string } | null}
 */
export function parsePlan(raw, max = RECALL_AGENT_DEFAULTS.searches) {
    const text = stripReasoning(raw).replace(/```(?:json)?/gi, '');
    let data = null;
    for (let start = text.indexOf('{'); start >= 0 && !data; start = text.indexOf('{', start + 1)) {
        const end = text.lastIndexOf('}');
        if (end <= start) break;
        try { data = JSON.parse(text.slice(start, end + 1)); } catch { data = null; }
    }
    if (!isObj(data)) return null;
    const list = Array.isArray(data.searches) ? data.searches : Array.isArray(data.queries) ? data.queries : null;
    if (!list) return null;
    const seen = new Set();
    const searches = [];
    for (const item of list) {
        const s = oneLine(typeof item === 'string' ? item : item?.query ?? item?.text).slice(0, SEARCH_MAX_CHARS);
        const key = s.toLowerCase();
        if (!s || seen.has(key)) continue;
        seen.add(key);
        searches.push(s);
        if (searches.length >= max) break;
    }
    if (!searches.length) return null;
    return { searches, reason: oneLine(data.reason ?? data.rationale).slice(0, 300) };
}

/**
 * One search's hits, best first: ids from a similarity Map at or above the threshold. Only
 * memories: family and circle facts (`kinfact:`) already reach the block their own way.
 *
 * @param {Map<string, number> | null} similarity
 * @returns {{ id: string, score: number }[]}
 */
export function hitsOf(similarity, { threshold = 0.25, limit = 12 } = {}) {
    if (!(similarity instanceof Map)) return [];
    return [...similarity]
        .filter(([id, score]) => !String(id).startsWith('kinfact:') && score >= threshold)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([id, score]) => ({ id, score }));
}

/**
 * The family and circle facts one or more searches found (`kinfact:` ids, a circle's own note
 * among them), each at its best score, for the Family and Circles lines. Kept apart from the
 * memory hits, because those lines choose their own facts and count them on their own.
 *
 * @param {(Map<string, number> | null)[]} maps
 * @returns {Map<string, number>}
 */
export function kinHitsOf(maps, { threshold = 0.25 } = {}) {
    const out = new Map();
    for (const m of maps) {
        if (!(m instanceof Map)) continue;
        for (const [id, score] of m) {
            if (!String(id).startsWith('kinfact:') || !(score >= threshold)) continue;
            if (score > (out.get(id) || 0)) out.set(id, score);
        }
    }
    return out;
}

/** Two similarity Maps as one, each ID at its higher score; null when both are null. */
export function bestOf(a, b) {
    if (!(a instanceof Map) && !(b instanceof Map)) return null;
    const out = new Map(a instanceof Map ? a : []);
    if (b instanceof Map) for (const [id, score] of b) if (score > (out.get(id) || 0)) out.set(id, score);
    return out;
}

/**
 * The memories the agent adds, chosen one per search in turn (VectFox's round robin), skipping
 * what is taken already or not allowed. `canAdd(id)` says whether a memory may go in now and puts
 * it in when it may; it is asked at most once per id.
 *
 * @param {{ id: string }[][]} lists each search's hits, best first
 * @returns {{ id: string, search: number }[]} what was added, in the order it was added
 */
export function roundRobin(lists, canAdd, max = RECALL_AGENT_DEFAULTS.extra) {
    const added = [];
    const asked = new Set();
    const at = (lists || []).map(() => 0);
    let moved = true;
    while (added.length < max && moved) {
        moved = false;
        for (let i = 0; i < at.length && added.length < max; i++) {
            const list = lists[i] || [];
            while (at[i] < list.length) {
                const id = String(list[at[i]++]?.id ?? '');
                if (!id || asked.has(id)) continue;
                asked.add(id);
                moved = true;
                if (canAdd(id)) { added.push({ id, search: i }); break; }
            }
        }
    }
    return added;
}
