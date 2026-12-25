/**
 * WorldKit Cognition: names, never pronouns (fork).
 *
 * Every saved event, memory, moment, status summary and injected line names each person, and uses
 * no he, she, they, I, me or you. Pronouns confuse the story model once several characters share
 * a scene. This file finds them, and rewrites the ones that can only mean one person.
 *
 * Words inside quotation marks are someone's own speech, kept verbatim, so they are not checked.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const PRONOUNS = Object.freeze({
    third: ['he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself'],
    plural: ['they', 'them', 'their', 'theirs', 'themselves', 'themself'],
    first: ['i', 'me', 'my', 'mine', 'myself', 'we', 'us', 'our', 'ours', 'ourselves'],
    second: ['you', 'your', 'yours', 'yourself', 'yourselves'],
});
const ALL = new Set(Object.values(PRONOUNS).flat());
const CONTRACTIONS = /^(?:i'm|i've|i'd|i'll|he's|he'd|he'll|she's|she'd|she'll|they're|they've|they'd|they'll|we're|we've|we'd|we'll|you're|you've|you'd|you'll)$/i;

/** The text with quoted speech blanked out (same length, so positions still line up). */
export function withoutQuotes(text) {
    return String(text || '').replace(/"[^"]*"|“[^”]*”|«[^»]*»|„[^“”]*[“”]/g, m => ' '.repeat(m.length));
}

const WORD = /[\p{L}']+/gu;

/**
 * The pronouns that stand for a person in a text, outside quotation marks, lower-cased, each
 * once, in the order they appear. "I" counts only as a capital, so a roman numeral in a name
 * ("Henry I") is the one case it misses on purpose.
 */
export function findPronouns(text) {
    const body = withoutQuotes(text);
    const found = [];
    for (const m of body.matchAll(WORD)) {
        const raw = m[0].replace(/^'+|'+$/g, '');
        const w = raw.toLowerCase();
        const hit = CONTRACTIONS.test(raw) ? raw.split("'")[0].toLowerCase() : (ALL.has(w) ? w : '');
        if (!hit) continue;
        if (hit === 'i' && raw[0] !== 'I') continue;
        // "US" as a country, and "Us" starting a title, are rare enough to accept; "us" is a pronoun.
        if (hit === 'us' && raw === 'US') continue;
        if (!found.includes(hit)) found.push(hit);
    }
    return found;
}

export const hasPronouns = (text) => findPronouns(text).length > 0;

/** Words after "her" that mean it is not a possessive ("told her the truth", "saw her at dawn"). */
const NOT_A_NOUN = new Set([
    'a', 'an', 'the', 'to', 'and', 'or', 'but', 'that', 'this', 'about', 'at', 'in', 'on', 'with', 'for', 'from',
    'of', 'by', 'as', 'again', 'away', 'back', 'up', 'down', 'off', 'out', 'alone', 'now', 'then', 'before',
    'after', 'when', 'so', 'too', 'very', 'how', 'why', 'what', 'where', 'go', 'leave', 'stay', 'be', 'into',
    'onto', 'over', 'under', 'through', 'until', 'while', 'because', 'if', 'than', 'once', 'there', 'here',
]);

const possessive = (name) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/**
 * Replaces he, him, his, himself, she, her, hers and herself with a name, when the record can
 * only mean one person by them. First and second person (I, you, we) and they are not guessed:
 * they are reported back as unresolved, for the model to rewrite or for the record to be dropped.
 *
 * @param {string} text
 * @param {string[]} candidates Every person the text could mean by a third-person pronoun: the
 *   people it names, plus the record's own (holder, participants). One means a sure rewrite.
 * @returns {{ text: string, changed: boolean, unresolved: string[] }}
 */
export function fixPronouns(text, candidates = []) {
    const src = String(text || '');
    const found = findPronouns(src);
    if (!found.length) return { text: src, changed: false, unresolved: [] };
    const people = [...new Set((candidates || []).map(c => String(c || '').trim()).filter(Boolean))];
    if (people.length !== 1) return { text: src, changed: false, unresolved: found };
    return fixPronounsBy(src, { m: people[0], f: people[0] });
}

const MASC_WORDS = new Set(['he', 'him', 'his', 'himself', "he's", "he'd", "he'll"]);
const FEM_WORDS = new Set(['she', 'her', 'hers', 'herself', "she's", "she'd", "she'll"]);
const FIRST_WORDS = new Set(['i', 'me', 'my', 'mine', 'myself', "i'm", "i've", "i'd", "i'll"]);

/**
 * Replaces pronouns with names by kind: he and the rest with byFamily.m, she and the rest with
 * byFamily.f, and I, me and my with byFamily.first (only for a record written from its holder's
 * side). A kind with no name given is left, and reported back as unresolved.
 * @param {string} text
 * @param {{ m?: string, f?: string, first?: string }} byFamily
 * @returns {{ text: string, changed: boolean, unresolved: string[] }}
 */
export function fixPronounsBy(text, byFamily = {}) {
    const src = String(text || '');
    const quoted = withoutQuotes(src);
    let out = '';
    let last = 0;
    let changed = false;
    const re = /[\p{L}']+/gu;
    let m;
    while ((m = re.exec(quoted))) {
        const word = m[0];
        const w = word.toLowerCase();
        const first = FIRST_WORDS.has(w) && (!w.startsWith('i') || word[0] === 'I');
        const name = MASC_WORDS.has(w) ? byFamily.m : FEM_WORDS.has(w) ? byFamily.f : first ? byFamily.first : '';
        if (!name) continue;
        let rep = null;
        if (['he', 'she', 'him', 'himself', 'herself', 'i', 'me', 'myself'].includes(w)) rep = name;
        else if (['his', 'hers', 'my', 'mine'].includes(w)) rep = possessive(name);
        else if (w === "he's" || w === "she's" || w === "i'm") rep = `${name} is`;
        else if (w === "i've") rep = `${name} has`;
        else if (w === "he'd" || w === "she'd" || w === "i'd") rep = `${name} would`;
        else if (w === "he'll" || w === "she'll" || w === "i'll") rep = `${name} will`;
        else if (w === 'her') {
            const next = quoted.slice(m.index + word.length).match(/^\s+([\p{L}']+)/u)?.[1]?.toLowerCase() || '';
            rep = next && !NOT_A_NOUN.has(next) && !/(?:ed|ly)$/.test(next) ? possessive(name) : name;
        }
        if (rep === null) continue;
        out += src.slice(last, m.index) + rep;
        last = m.index + word.length;
        changed = true;
    }
    out += src.slice(last);
    return { text: out, changed, unresolved: findPronouns(out) };
}

/**
 * Names that a text mentions, out of a list (whole words, any case). Used to work out who a
 * pronoun could mean.
 */
export function namesIn(text, names) {
    const body = withoutQuotes(text).toLowerCase();
    const out = [];
    for (const n of names || []) {
        const name = String(n || '').trim();
        if (!name) continue;
        const re = new RegExp(`(?<![\\p{L}\\p{N}_])${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u');
        if (re.test(body) && !out.includes(name)) out.push(name);
    }
    // Several cards of one name go by "Kisuke (Timeline 0)": the text may still say just "Kisuke", which names somebody.
    const bases = new Map();
    for (const n of names || []) {
        const base = /^(.+) \([^()]+\)$/.exec(String(n || '').trim())?.[1];
        if (base) bases.set(base, [...(bases.get(base) || []), String(n).trim().toLowerCase()]);
    }
    for (const [base, full] of bases) {
        if (full.length < 2 || out.includes(base)) continue;
        const rest = full.reduce((t, f) => t.split(f).join(' '), body);
        const re = new RegExp(`(?<![\\p{L}\\p{N}_])${base.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u');
        if (re.test(rest)) out.push(base);
    }
    return out;
}
