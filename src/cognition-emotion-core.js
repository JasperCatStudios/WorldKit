/**
 * WorldKit Cognition: how each character feels now, the rules (no SillyTavern imports, so they
 * can be tested). The browser side, which asks SillyTavern's Expressions classifier, is in
 * cognition-emotion.js.
 *
 * A reply is split by its speaker tags, so each character who speaks gets their own label. The
 * newest label per person is kept with the chat. The recall agent is told how the people in the
 * scene feel, and a memory whose own feelings match its holder's feeling now ranks a little higher.
 */

/** At most this many people are labelled from one reply. */
export const EMOTION_PARTS_MAX = 6;
/** A part shorter than this says too little to label. */
export const EMOTION_MIN_CHARS = 12;
/** Each part sent to the classifier is cut to this many characters. */
export const EMOTION_PART_CHARS = 1500;
/** The most people whose feeling is kept. */
export const FEELINGS_KEPT = 60;
/** Extra score for a memory whose feelings match how its holder feels now. */
export const FEELING_BONUS = 0.08;

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A message split by its speaker tags. Text before the first tag is the message speaker's; text
 * after a tag is that tag's speaker's, up to the next tag. One part per person, in order of first
 * appearance. Tags in the configured pair and in [[double brackets]] are both read.
 *
 * @returns {{ name: string, text: string }[]}
 */
export function splitBySpeaker(text, { open = '⟦', close = '⟧' } = {}, speaker = '') {
    const t = String(text ?? '');
    const one = (o, c) => `${escapeRe(o)}\\s*((?:(?!${escapeRe(c)})[^\\n]){1,60}?)\\s*${escapeRe(c)}`;
    const pattern = (open === '[[' && close === ']]') ? one(open, close) : `${one(open, close)}|${one('[[', ']]')}`;
    const re = new RegExp(pattern, 'gu');
    const parts = new Map();
    const add = (name, piece) => {
        const n = String(name || '').trim();
        const p = String(piece || '').trim();
        if (!n || !p) return;
        parts.set(n, parts.has(n) ? `${parts.get(n)}\n${p}` : p);
    };
    let current = speaker;
    let from = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
        add(current, t.slice(from, m.index));
        current = (m[1] ?? m[2] ?? '').trim();
        from = m.index + m[0].length;
    }
    add(current, t.slice(from));
    return [...parts].map(([name, body]) => ({ name, text: body }));
}

/** The parts worth labelling: long enough, at most `max`, each cut to EMOTION_PART_CHARS. */
export function partsToLabel(parts, max = EMOTION_PARTS_MAX) {
    return (parts || [])
        .filter(p => p?.name && String(p.text || '').replace(/\s+/g, ' ').trim().length >= EMOTION_MIN_CHARS)
        .slice(0, Math.max(0, max))
        .map(p => ({ name: p.name, text: String(p.text).slice(0, EMOTION_PART_CHARS) }));
}

/** A classifier's label as kept: one lower-case word or short phrase, or ''. */
export function cleanLabel(raw) {
    const s = String(raw ?? '').toLowerCase().replace(/[^a-z \-_]/g, ' ').replace(/[\s_]+/g, ' ').trim();
    return s.length > 40 ? '' : s;
}

/** The kept feelings, repaired: `{ [personId]: { label, messageId, at } }`, newest kept when over the cap. */
export function normalizeFeelings(raw) {
    if (!isObj(raw)) return {};
    const rows = [];
    for (const [id, v] of Object.entries(raw)) {
        if (!id || id.length > 80 || !isObj(v)) continue;
        const label = cleanLabel(v.label);
        if (!label) continue;
        const messageId = Number.isInteger(v.messageId) && v.messageId >= 0 ? v.messageId : -1;
        const at = Number.isFinite(v.at) ? v.at : 0;
        rows.push([id, { label, messageId, at }]);
    }
    rows.sort((a, b) => b[1].at - a[1].at);
    return Object.fromEntries(rows.slice(0, FEELINGS_KEPT));
}

/** The feelings with one reply's labels added. `labels` is `[{ id, label }]`. */
export function withFeelings(feelings, labels, messageId, at = Date.now()) {
    const out = { ...(feelings || {}) };
    for (const { id, label } of labels || []) {
        const l = cleanLabel(label);
        if (id && l) out[id] = { label: l, messageId, at };
    }
    return normalizeFeelings(out);
}

/** The feelings without what one reply added (its swipe changed or it was deleted). */
export function withoutReply(feelings, messageId) {
    return Object.fromEntries(Object.entries(feelings || {}).filter(([, v]) => v.messageId !== messageId));
}

/**
 * The feelings as the chat has them once a reply was swiped away or deleted. Whoever's feeling came from a reply that no longer says
 * it feels again as they did in the newest earlier reply that does.
 * @param {(messageId: number) => ({ id: string, label: string }[]|null|undefined)} labelsOf What a reply was labelled: null when it was
 *   never kept, undefined when the reply is gone or is being written anew.
 * @param {number} last The newest message.
 */
export function feelingsAsTold(feelings, labelsOf, last) {
    const out = {};
    for (const [id, f] of Object.entries(feelings || {})) {
        const here = f.messageId >= 0 ? labelsOf(f.messageId) : undefined;
        if (here === null || here?.some(x => x.id === id && cleanLabel(x.label) === f.label)) { out[id] = f; continue; }
        for (let i = last; i >= 0; i--) {
            const said = labelsOf(i)?.find(x => x.id === id && cleanLabel(x.label));
            if (said) { out[id] = { label: cleanLabel(said.label), messageId: i, at: f.at }; break; }
        }
    }
    return out;
}

/**
 * "Seraphina: embarrassment" for each person in `ids` with a feeling that says something (not neutral).
 * @returns {string[]}
 */
export function feelingLines(feelings, ids, nameOf) {
    const out = [];
    for (const id of ids || []) {
        const f = feelings?.[id];
        const name = nameOf?.(id);
        if (!f || !name || f.label === 'neutral') continue;
        out.push(`${name}: ${f.label}`);
    }
    return out;
}

/* ---- matching a feeling to a memory's feelings ----------------------------------------- */

/** Words close to each of SillyTavern's default expression labels. */
export const FEELING_FAMILIES = Object.freeze({
    admiration: ['admiration', 'admire', 'respect', 'awe', 'impressed', 'reverence'],
    amusement: ['amusement', 'amused', 'laugh', 'fun', 'playful', 'teasing', 'humor'],
    anger: ['anger', 'angry', 'rage', 'fury', 'furious', 'resentment', 'hatred', 'hostile'],
    annoyance: ['annoyance', 'annoyed', 'irritated', 'irritation', 'frustrated', 'frustration', 'impatient'],
    approval: ['approval', 'approve', 'acceptance', 'agreement', 'support'],
    caring: ['caring', 'care', 'concern', 'protective', 'compassion', 'sympathy', 'tender'],
    confusion: ['confusion', 'confused', 'puzzled', 'bewildered', 'uncertain', 'doubt'],
    curiosity: ['curiosity', 'curious', 'intrigued', 'interest', 'wonder'],
    desire: ['desire', 'longing', 'lust', 'yearning', 'attraction', 'craving', 'want'],
    disappointment: ['disappointment', 'disappointed', 'letdown', 'dismay'],
    disapproval: ['disapproval', 'disapprove', 'contempt', 'scorn', 'judgment'],
    disgust: ['disgust', 'disgusted', 'revulsion', 'repulsed', 'loathing'],
    embarrassment: ['embarrassment', 'embarrassed', 'ashamed', 'shame', 'flustered', 'humiliation', 'shy', 'blush'],
    excitement: ['excitement', 'excited', 'thrill', 'eager', 'anticipation', 'exhilaration'],
    fear: ['fear', 'afraid', 'scared', 'terror', 'dread', 'panic', 'horror', 'fright'],
    gratitude: ['gratitude', 'grateful', 'thankful', 'appreciation'],
    grief: ['grief', 'mourning', 'loss', 'bereavement', 'heartbreak'],
    joy: ['joy', 'happy', 'happiness', 'glad', 'delight', 'cheerful', 'elation', 'content'],
    love: ['love', 'affection', 'adoration', 'fondness', 'devotion', 'tenderness'],
    nervousness: ['nervousness', 'nervous', 'anxious', 'anxiety', 'worry', 'uneasy', 'tense', 'apprehension'],
    optimism: ['optimism', 'optimistic', 'hope', 'hopeful', 'confident', 'determination'],
    pride: ['pride', 'proud', 'triumph', 'accomplishment', 'smug'],
    realization: ['realization', 'realize', 'insight', 'epiphany', 'understanding'],
    relief: ['relief', 'relieved', 'reassured', 'calm', 'comfort'],
    remorse: ['remorse', 'guilt', 'guilty', 'regret', 'sorry', 'apologetic'],
    sadness: ['sadness', 'sad', 'sorrow', 'melancholy', 'lonely', 'loneliness', 'hurt', 'despair', 'heartbroken'],
    surprise: ['surprise', 'surprised', 'shock', 'shocked', 'astonishment', 'startled', 'amazed'],
});

const ENDINGS = ['nesses', 'ness', 'ments', 'ment', 'ings', 'ing', 'edly', 'ed', 'ful', 'ous', 'ity', 'ies', 'ion', 'y', 's', 'e'];

/** A word cut to its stem, so "embarrassed" and "embarrassment" meet. */
export function stemOf(word) {
    let w = String(word ?? '').toLowerCase().replace(/[^a-z]/g, '');
    for (const end of ENDINGS) {
        if (w.endsWith(end) && w.length - end.length >= 4) { w = w.slice(0, -end.length); break; }
    }
    return w;
}

const stemsMeet = (a, b) => a.length >= 3 && b.length >= 3 && (a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))));

/** Whether a memory's feelings (its emotion tags) match a feeling label. Neutral matches nothing. */
export function feelingMatches(label, tags) {
    const l = cleanLabel(label);
    if (!l || l === 'neutral' || !Array.isArray(tags) || !tags.length) return false;
    const family = (FEELING_FAMILIES[l] || [l]).map(stemOf);
    const tagStems = tags.flatMap(t => String(t ?? '').split(/[\s,/-]+/)).map(stemOf).filter(Boolean);
    return tagStems.some(t => family.some(f => stemsMeet(t, f)));
}

/**
 * The feelings as recall reads them: by each person's one ID (a persona card with the player's name
 * is the player), the newest when two IDs meet, without the reply being swiped or regenerated.
 */
export function feelingsForRecall(feelings, canon = (id) => id, skipMessageId = -1) {
    const out = {};
    for (const [id, f] of Object.entries(feelings || {})) {
        if (!f?.label || (skipMessageId >= 0 && f.messageId === skipMessageId)) continue;
        const key = canon(id) || id;
        if (!out[key] || (f.at || 0) > (out[key].at || 0)) out[key] = f;
    }
    return out;
}
