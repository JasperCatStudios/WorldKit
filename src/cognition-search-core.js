/**
 * WorldKit Cognition: finding memories by meaning and by words (fork).
 *
 * The meaning search (vectors) is only half of it. A memory can also be found by a word or a name
 * it shares with the last messages, even when its meaning ranks it far down or the vector search
 * never returned it. Every memory of the chat sits in WorldKit's own store, so the word side scores
 * all of them (BM25 over what a memory is searched by: its summary and trigger words), with how
 * rare each word is counted over the whole set. That is what VectFox's Qdrant hybrid search gains,
 * done in the browser.
 *
 * The two sides are blended as VectFox's A2 does: 0.55 meaning and 0.45 words, a small lift when
 * both find the memory and a cut when only one does. The result stands in for the similarity that
 * cognition-recall-core.js ranks by, scaled so the best memory is 1.
 *
 * Quotes are never part of it: words someone happened to say cannot pull a memory in.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** VectFox A2's blend. */
export const MEANING_WEIGHT = 0.55;
export const WORDS_WEIGHT = 0.45;
/** Lift for a memory found by both, times the weaker of the two. */
export const BOTH_BONUS = 0.08;
/** Cut for a memory found by only one of the two. */
export const ONE_SIDE_FACTOR = 0.9;
/** BM25 constants. */
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
/** Below this, a word score counts as no match (normalised 0 to 1). */
export const WORDS_FLOOR = 0.05;

const STOP = new Set(('a an and are as at be been but by can could did do does for from had has have he her hers him his how i if '
    + 'in into is it its just me my no not of on or our out she so than that the their them then there these they this to too '
    + 'up us was we were what when where which who why will with would you your yours yes oh ok okay all any some very').split(' '));

/**
 * Words of a text for scoring: lower case, letters and digits, no possessive 's, no very common
 * words, at least two letters.
 */
export function wordsOf(text) {
    return String(text ?? '')
        .toLowerCase()
        .normalize('NFKC')
        .split(/[^\p{L}\p{N}']+/u)
        .map(w => w.replace(/^'+|'+$/g, '').replace(/'s$/, ''))
        .filter(w => w.length >= 2 && !STOP.has(w));
}

/** Most questions of one message that are searched on their own. */
const QUESTIONS_MOST = 4;
/** Past this many characters a message is about too much at once for one search by meaning to find any of it. */
const ONE_THING = 600;

/**
 * What to search for by meaning in the newest message: the message itself while it is short, and in a long one each
 * question it asks, the last ones first. One vector for a whole long message is close to nothing in particular.
 *
 * @param {string} text plain text
 * @returns {string[]}
 */
export function meaningSearches(text) {
    const all = String(text ?? '').trim();
    if (wordsOf(all).length < 2) return []; // "Okay." is close to everything.
    if (all.length <= ONE_THING) return [all];
    const parts = all.split(/\n+|(?<=[.!?]["'”’*]*)\s+/).map(x => x.trim()).filter(Boolean);
    const asked = [];
    parts.forEach((p, i) => {
        if (!/\?["'”’*]*$/.test(p)) return;
        // "Remember?" says nothing without the line before it.
        const line = wordsOf(p).length < 3 && i ? `${parts[i - 1]} ${p}` : p;
        if (wordsOf(line).length >= 2) asked.push(line.slice(-300));
    });
    const last = [...new Set(asked)].slice(-QUESTIONS_MOST).reverse();
    return last.length ? last : [all.slice(-8000)];
}

/** What a memory is searched by: its summary (its title when it has none) and its trigger words. */
export function memorySearchText(m) {
    const summary = String(m?.summary ?? '').replace(/\s+/g, ' ').trim() || String(m?.title ?? '').replace(/\s+/g, ' ').trim();
    const triggers = (m?.triggers || []).map(t => String(t ?? '').trim()).filter(Boolean);
    return [summary, triggers.length ? triggers.join(', ') : ''].filter(Boolean).join(' ');
}

/**
 * BM25 word scores of every memory against `query`, each divided by the best, so 0 to 1.
 * Memories scoring under WORDS_FLOOR are left out.
 *
 * @param {object[]} memories
 * @param {string} query
 * @param {{ textOf?: (m: object) => string }} [opts]
 * @returns {Map<string, number>} memory id → word score
 */
export function wordScores(memories, query, { textOf = memorySearchText } = {}) {
    const out = new Map();
    const q = [...new Set(wordsOf(query))];
    const list = (memories || []).filter(m => m && m.id);
    if (!q.length || !list.length) return out;
    const docs = list.map(m => {
        const words = wordsOf(textOf(m));
        const tf = new Map();
        for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);
        return { id: String(m.id), len: words.length, tf };
    });
    const n = docs.length;
    const avg = docs.reduce((a, d) => a + d.len, 0) / n || 1;
    const df = new Map();
    for (const w of q) df.set(w, docs.reduce((a, d) => a + (d.tf.has(w) ? 1 : 0), 0));
    const raw = new Map();
    let best = 0;
    for (const d of docs) {
        let s = 0;
        for (const w of q) {
            const f = d.tf.get(w) || 0;
            if (!f) continue;
            const k = df.get(w);
            const idf = Math.log(1 + (n - k + 0.5) / (k + 0.5));
            s += idf * (f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + BM25_B * (d.len / avg)));
        }
        if (s > 0) { raw.set(d.id, s); best = Math.max(best, s); }
    }
    if (best <= 0) return out;
    for (const [id, s] of raw) {
        const v = s / best;
        if (v >= WORDS_FLOOR) out.set(id, Math.round(v * 10000) / 10000);
    }
    return out;
}

/**
 * Blends the meaning and word scores (VectFox A2), then scales so the best memory is 1.
 *
 * @param {Map<string, number>|null} meaning from the vector search; null when it did not run
 * @param {Map<string, number>} words from wordScores
 * @returns {Map<string, number>|null} null only when the meaning search did not run, so Cognition
 *   keeps ranking by its other signals as before
 */
export function blendScores(meaning, words) {
    if (!meaning) return null;
    const ids = new Set([...meaning.keys(), ...(words?.keys() || [])]);
    const fused = new Map();
    let best = 0;
    for (const id of ids) {
        const s = Number(meaning.get(id)) || 0;
        const l = Number(words?.get(id)) || 0;
        if (s <= 0 && l <= 0) continue;
        let v = MEANING_WEIGHT * s + WORDS_WEIGHT * l;
        if (s > 0 && l > 0) v += BOTH_BONUS * Math.min(s, l);
        else v *= ONE_SIDE_FACTOR;
        fused.set(id, v);
        best = Math.max(best, v);
    }
    if (best <= 0) return fused;
    for (const [id, v] of fused) fused.set(id, Math.round((v / best) * 10000) / 10000);
    return fused;
}

/**
 * Meaning plus words for a chat's memories, in one call.
 *
 * @param {object[]} memories
 * @param {string} query the last messages, as the vector search used them
 * @param {Map<string, number>|null} meaning
 * @returns {{ similarity: Map<string, number>|null, words: Map<string, number> }}
 */
export function hybridSimilarity(memories, query, meaning) {
    const words = wordScores(memories, query);
    return { similarity: blendScores(meaning, words), words };
}
