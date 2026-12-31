/**
 * WorldKit: what is said aloud in a message, and what is only thought (fork).
 *
 * A quote is words someone said. A thought is never one: it may change how that person sees someone, in their own
 * mind, but nobody else heard it, so it is never kept as a quote or told in the story record (Jessica, Dec 31).
 *
 * Thoughts are written in these ways, which is what is taken out here:
 *   ⟦Reina Valdez⟧ (Every one of you is going to pay for this.)      a name tag, then words in parentheses
 *   *maybe this time he means it*  _maybe_  <i>maybe</i>               between asterisks or underscores, or in italics, without quotation marks
 * What is said is what stands inside quotation marks: "…", “…”, «…», 「…», and what is sent as a text on a phone: `Reina: …` or
 * [TEXT Rangiku > Reina: …]. A stage note such as ⟦Ichigo⟧ (muffled) "Get her
 * back inside." is said: the words in quotation marks follow it. A chat that never uses quotation marks has its whole
 * text, thoughts taken out.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const NAME_THOUGHT = /⟦[^⟧\n]+⟧[ \t]*(?:\[[^\]\n]*\][ \t]*)?\(([^)\n]+)\)(?![ \t]*(?:\[[^\]\n]*\][ \t]*)?["“«「])/g;
const MARKED = [/<(i|em)>[\s\S]*?<\/\1>/gi, /(?<![*\w])\*(?!\*)[^*\n]+\*(?![*\w])/g, /(?<![_\w])_(?!_)[^_\n]+_(?![_\w])/g];
const SAID = /"([^"\n]+)"|“([^”\n]+)”|«([^»\n]+)»|「([^」\n]+)」|`([^`\n]+)`|\[TEXT [^\]:\n]*:([^\]\n]+)\]/g;
const QUOTE_MARK = /["“”«»「」]/;

/** A text with its thoughts taken out. A span with quotation marks in it is kept: it holds words said. */
export function withoutThoughts(text) {
    let t = String(text ?? '').replace(NAME_THOUGHT, ' ');
    for (const re of MARKED) t = t.replace(re, (m) => (QUOTE_MARK.test(m) ? m : ' '));
    return t;
}

/** The thoughts of a text, each as written inside its marks. */
export function thoughtsIn(text) {
    const src = String(text ?? '');
    const out = [];
    for (const m of src.matchAll(NAME_THOUGHT)) out.push(m[1].trim());
    for (const re of MARKED) for (const m of src.matchAll(re)) if (!QUOTE_MARK.test(m[0])) out.push(m[0].replace(/^<[^>]+>|<\/[^>]+>$|^[*_]|[*_]$/g, '').trim());
    return out.filter(Boolean);
}

/** What a text says aloud: the words in quotation marks, or, when it has none, the whole text without its thoughts. */
export function spokenText(text) {
    const t = withoutThoughts(text);
    const said = [...t.matchAll(SAID)].map(m => m.slice(1).find(Boolean));
    return said.length ? said.join('\n') : t;
}

const squash = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether words were said aloud in a text, and not only thought there. */
export function wasSaid(words, text) {
    const key = squash(words);
    return key.length >= 3 && squash(spokenText(text)).includes(key);
}

/**
 * Takes thoughts out of the quotes already kept: a quote of an event or a memory that its own message holds only as a
 * thought goes. A record whose message is not there (deleted, another branch) is left as it is.
 *
 * @param {object} store Cognition's store, changed in place
 * @param {(messageId: number) => string|null} textOf the message's text, or null when it is not there
 * @returns {number} how many quotes went
 */
export function dropThoughtQuotes(store, textOf) {
    let n = 0;
    for (const list of [store?.events, store?.memories]) {
        for (const r of list || []) {
            if (!r?.quotes?.length || r.source?.type !== 'chat' || !Number.isInteger(r.source.messageId)) continue;
            const text = textOf(r.source.messageId);
            if (typeof text !== 'string' || !text) continue;
            const kept = r.quotes.filter(q => wasSaid(q?.text, text) || !squash(text).includes(squash(q?.text)));
            if (kept.length === r.quotes.length) continue;
            n += r.quotes.length - kept.length;
            r.quotes = kept;
        }
    }
    return n;
}
