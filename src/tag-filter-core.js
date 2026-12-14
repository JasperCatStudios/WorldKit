/**
 * The stray tag filter, the pure part (fork). Models sometimes write a delivery tag or a sound tag in
 * square brackets that is not on Worldkit's lists ([giggles nervously], [sfx:thunder_far]). Square
 * brackets are also used for character names, so a plain regex cannot tell them apart. This decides,
 * one bracket at a time, what to keep:
 *
 *   - a delivery tag on the list in force (Appearance > Tonal Typography), open or closing: [whisper], [/whisper], [pause]
 *   - a sound tag whose name is in the sound map: [sfx:door_creak]
 *   - anything that names a character of the world, the user or the card: [Renji], [Renji Abarai], [/Renji]
 *   - anything that does not look like a tag at all: [OOC: ...], [12:30], [x], [[Name]], a link [text](url)
 *
 * Everything else that looks like a tag (a few plain words, letters only) is "stray" and is hidden.
 * Nothing here changes a saved message: the display wraps a stray tag in a hidden span, and the prompt
 * gets a filtered copy of each message.
 */

/** One bracket pair: never part of a double bracket, a link [text](url) or a reference [text][ref]. */
const BRACKET = /(?<![[\]])\[([^[\]\n]{1,60})\](?![[\](])/g;
/** A sound tag: [sfx:name]. */
const SFX = /^sfx\s*:\s*([A-Za-z0-9_ -]{1,60}?)\s*$/i;
/** Looks like a tag: an optional slash, then one to four plain words, then an optional ", extra words" part. */
const TAGLIKE = /^\/?\s*[A-Za-z][A-Za-z'’_-]*(?:\s+[A-Za-z][A-Za-z'’_-]*){0,3}\s*(?:,[A-Za-z'’ _-]{0,40})?$/;
/** Words too common to count as a character's name on their own. */
const COMMON = new Set(['the', 'and', 'of', 'von', 'van', 'der', 'del', 'de', 'la', 'le', 'lady', 'lord', 'sir', 'mr', 'mrs', 'ms', 'miss', 'dr', 'king', 'queen', 'prince', 'princess', 'captain', 'young', 'old', 'little', 'big', 'narrator', 'system']);

const tagKey = (s) => String(s ?? '').toLowerCase().replace(/[\s_]+/g, ' ').trim();
const soundKey = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const words = (s) => tagKey(s).replace(/[’']s\b/g, '').split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Everything the filter needs, built once per pass.
 *
 * @param {{ tags?: Iterable<string>, sounds?: Iterable<string>|null, names?: Iterable<string>, patterns?: RegExp[] }} lists
 *   tags: the delivery tag names in force. sounds: the sound names in the map, or null when no map is loaded yet (every
 *   sound tag is then kept, so a slow map never hides a good one). names: character names and plain aliases.
 *   patterns: regex aliases.
 */
export function buildTagFilter({ tags = [], sounds = null, names = [], patterns = [] } = {}) {
    const tagSet = new Set([...tags].map(tagKey).filter(Boolean));
    const soundSet = sounds === null || sounds === undefined ? null : new Set([...sounds].map(soundKey));
    const fullNames = new Set();
    const nameWords = new Set();
    for (const name of names) {
        const full = words(name).join(' ');
        if (!full) continue;
        fullNames.add(full);
        for (const w of words(name)) if (w.length >= 3 && !COMMON.has(w)) nameWords.add(w);
    }
    return { tagSet, soundSet, fullNames, nameWords, patterns: patterns.filter(p => p instanceof RegExp) };
}

/** Whether the text inside one bracket pair names a character. */
function namesSomeone(inner, f) {
    const ws = words(inner.replace(/^\s*\//, ''));
    if (!ws.length) return false;
    const joined = ` ${ws.join(' ')} `;
    for (const full of f.fullNames) if (joined.includes(` ${full} `)) return true;
    if (ws.some(w => f.nameWords.has(w))) return true;
    return f.patterns.some(p => { p.lastIndex = 0; return p.test(inner); });
}

/**
 * What to do with the text inside one bracket pair.
 * @returns {'keep'|'stray'}
 */
export function judgeTag(inner, f) {
    const text = String(inner ?? '').trim();
    const sfx = SFX.exec(text);
    if (sfx) return !f.soundSet || f.soundSet.has(soundKey(sfx[1])) ? 'keep' : 'stray';
    if (!TAGLIKE.test(text)) return 'keep';
    if ((text.match(/[A-Za-z]/g) || []).length < 2) return 'keep';
    const head = tagKey(text.replace(/^\//, '').split(',')[0]);
    if (f.tagSet.has(head)) return 'keep';
    if (namesSomeone(text, f)) return 'keep';
    return 'stray';
}

/** The stray tags in a piece of plain text: { start, end, inner } in reading order. */
export function findStrayTags(text, f) {
    const out = [];
    for (const m of String(text ?? '').matchAll(BRACKET)) {
        if (judgeTag(m[1], f) === 'stray') out.push({ start: m.index, end: m.index + m[0].length, inner: m[1] });
    }
    return out;
}

/** Code is left alone: fenced blocks and inline code. */
const CODE = /```[\s\S]*?```|`[^`\n]*`/g;

function stripPlain(text, f) {
    const tags = findStrayTags(text, f);
    if (!tags.length) return text;
    let out = '';
    let at = 0;
    for (const t of tags) {
        out += text.slice(at, t.start);
        let after = t.end;
        // Tidy the gap the tag leaves: "Hi [giggles] there" becomes "Hi there", "Hi [giggles]." becomes "Hi."
        if (out === '' || /[ \t\n"\u201c(]$/.test(out)) while (text[after] === ' ' || text[after] === '\t') after += 1;
        if (/^[.,!?;:)"”’]/.test(text.slice(after))) out = out.replace(/[ \t]+$/, '');
        at = after;
    }
    return out + text.slice(at);
}

/**
 * A copy of the text with every stray tag taken out (for the prompt). Code is left as it is.
 * @returns {string}
 */
export function stripStrayTags(text, f) {
    const s = String(text ?? '');
    if (!s.includes('[')) return s;
    let out = '';
    let at = 0;
    for (const m of s.matchAll(CODE)) {
        out += stripPlain(s.slice(at, m.index), f) + m[0];
        at = m.index + m[0].length;
    }
    return out + stripPlain(s.slice(at), f);
}

/**
 * The chat for the prompt with stray tags taken out of every reply. Each changed message is replaced by a copy,
 * so the saved chat is never touched. The user's own messages and system messages are left as they are.
 *
 * @param {object[]} chat SillyTavern's prompt chat (its own copies of the messages).
 * @returns {number} How many messages changed.
 */
export function filterPromptChat(chat, f) {
    if (!Array.isArray(chat)) return 0;
    let changed = 0;
    for (let i = 0; i < chat.length; i++) {
        const m = chat[i];
        if (!m || m.is_user || m.is_system || typeof m.mes !== 'string') continue;
        const mes = stripStrayTags(m.mes, f);
        if (mes !== m.mes) { chat[i] = { ...m, mes }; changed += 1; }
    }
    return changed;
}
