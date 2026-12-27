/**
 * Lore Entries: whole lorebook entries found by meaning (fork). The rules, without the I/O.
 *
 * An entry (a long scene record, a place, a history) is kept exactly as it was given. It is searched by its parts, so one
 * line deep inside finds it, and when it is found the whole text goes to the story or none of it does: nothing in here
 * shortens an entry. What does not fit the room is left out whole and named, so the screen can say so.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { hash36, hashString, estimateTokens } from './vector-core.js';
import { wordsOf } from './cognition-search-core.js';

/** The two lists an entry can be on. Kept with the chat's own file, or with the settings. */
export const LORE_SCOPES = Object.freeze(['chat', 'all']);

export const LORE_HEADING = '[LORE AND EARLIER SCENES: a record for the narrator. None of it is happening now. It holds things only some characters know: '
    + 'a character knows only what they did, saw or were told themselves, and nobody else may use or hint at the rest.]';
export const LORE_FOOTER = '[END OF THE RECORD]';

/* ---- the entries themselves ---------------------------------------------------------------- */

/** One entry in its full shape. The text is never trimmed, cut or changed. */
export function normalizeEntry(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const link = r.link && typeof r.link === 'object' && r.link.world ? { world: String(r.link.world), uid: Number(r.link.uid) } : null;
    return {
        id: String(r.id || ''),
        title: String(r.title ?? ''),
        text: typeof r.text === 'string' ? r.text : '',
        on: r.on !== false,
        // Picked from a lorebook: read from there, and only from there; the text here is the copy used when it is gone.
        link,
        gone: Boolean(link && r.gone),
        at: Number(r.at) || 0,
    };
}

/** A saved list, with anything that is not an entry left out. */
export function normalizeEntries(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(normalizeEntry).filter(e => e.id && !seen.has(e.id) && seen.add(e.id));
}

const lines = (text) => String(text ?? '').split(/\r\n|\r|\n/);
/** A heading is a short line: a whole text pasted as one long line behind a # is still a text. */
const HEADING = /^\s{0,3}(#{1,6})\s+(.{1,200}?)\s*#*\s*$/;
/** Markdown marks off, for a title or a heading: "# [The **Mill**]" is "The Mill". */
const plain = (s) => String(s ?? '').replace(/[*_`~]+/g, '').replace(/^\s*\[(.*)\]\s*$/, '$1').replace(/\s+/g, ' ').trim();

/** The title of a pasted entry: its first heading, or its first line with anything on it. */
export function titleFrom(text) {
    const all = lines(text);
    const heading = all.map(l => l.match(HEADING)).find(m => m && plain(m[2]));
    const first = heading ? heading[2] : all.find(l => plain(l)) || '';
    const t = plain(first.replace(/^\s*(?:[-*+•#]+|\d+[.)])\s+/, ''));
    return t.length > 90 ? `${t.slice(0, 89).trimEnd()}…` : t;
}

/** What two texts share when they are the same entry: line breaks and the space around them aside. */
export const sameText = (a, b) => lines(a).join('\n').trim() === lines(b).join('\n').trim();

/* ---- the parts an entry is searched by ------------------------------------------------------- */

/** Bumped when the parts are made another way, so every entry is read again. */
export const PARTS_VERSION = 1;
/** Bullets share a part up to about this long; one longer than this is a part by itself. */
const PART_GOAL = 420;
/** The longest a part gets before it is split between sentences. The entry itself is never split. */
const PART_MOST = 900;

const BULLET = /^(\s*)(?:[-*+•]|\d+[.)])\s+/;

/** A long run of words in pieces no longer than `most`, between sentences where it can, else between words. */
function splitLong(text, most) {
    const out = [];
    let cur = '';
    const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
    for (const s of text.split(/(?<=[.!?…。！？]["'”’)*]*)\s*(?=\S)/u)) {
        if (cur && cur.length + 1 + s.length > most) push();
        cur = cur ? `${cur} ${s}` : s;
        while (cur.length > most) {
            const space = cur.lastIndexOf(' ', most);
            let at = space > most / 2 ? space : most;
            // Never between the two halves of one character.
            if (/[\uD800-\uDBFF]/.test(cur[at - 1])) at--;
            out.push(cur.slice(0, at).trim());
            cur = cur.slice(at).trim();
        }
    }
    push();
    return out;
}

/**
 * The parts one entry is searched by. They follow its headings and bullets, and each starts with the entry's title and the
 * headings it stands under, so it makes sense alone. Every word of the entry is in one of them.
 *
 * @param {string} text
 * @param {string} title
 * @returns {string[]}
 */
export function partsOf(text, title = '') {
    const out = [];
    const heads = [];
    const name = plain(title);
    let items = [];
    let told = true;    // the last heading is in a part already
    const headed = () => [name, ...heads.filter(h => h && h.toLowerCase() !== name.toLowerCase())].filter(Boolean).join(' > ');
    const flush = (under = 0) => {
        const lead = headed();
        // A heading with nothing below it, not even another heading, still says something.
        if (!items.length && !told && under <= heads.length && lead) out.push(lead);
        if (items.length) told = true;
        let cur = [];
        const push = () => { if (cur.length) out.push(lead ? `${lead}\n${cur.join('\n')}` : cur.join('\n')); cur = []; };
        for (const item of items) {
            const size = cur.reduce((n, x) => n + x.length + 1, 0);
            if (cur.length && size + item.length > PART_GOAL) push();
            if (item.length > PART_MOST) { push(); for (const p of splitLong(item, PART_MOST)) { cur = [p]; push(); } } else cur.push(item);
        }
        push();
        items = [];
    };
    let open = false;   // the last item can still take a line: its bullet or paragraph goes on
    for (const line of lines(text)) {
        const h = line.match(HEADING);
        if (h) {
            flush(h[1].length);
            told = false;
            heads.length = h[1].length - 1;
            heads[h[1].length - 1] = plain(h[2]);
            for (let i = 0; i < heads.length; i++) heads[i] ||= '';
            open = false;
            continue;
        }
        if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { open = false; continue; }
        const bullet = line.match(BULLET);
        // A bullet under a bullet belongs with the one above it.
        if (open && (!bullet || bullet[1].length >= 2)) items[items.length - 1] += `\n${line.trimEnd()}`;
        else items.push(line.trim());
        open = true;
    }
    flush();
    return out;
}

/** What says an entry changed: its title, its text and how parts are made. */
export const searchKey = (e) => `${PARTS_VERSION}|${e.title}\n${e.text}`;

/** About how many tokens the story spends on an entry, sent whole. */
export const entryTokens = (e) => estimateTokens(recordText(e)) + 1;

/* ---- finding by words, beside the search by meaning ------------------------------------------ */

/** "hums", "humming" and "hummed" as one word, roughly. */
function stem(w) {
    if (w.length < 5) return w;
    const s = w.replace(/(?:ing|ed|es|s)$/, '');
    if (s.length < 3) return w;
    return s.replace(/([^aeiou\W])\1$/, '$1').replace(/e$/, '');
}
const stems = (t) => [...new Set(wordsOf(t).map(stem))];

/** Of a message's words, how much one part must share before the words alone bring an entry back. */
export const WORDS_SHARE = 0.4;
/** Most sentences of one message searched by words. */
const SENTENCES_MOST = 30;

/**
 * Entries whose title is named, or one part of which shares most of the rarer words of a sentence. Strict on purpose: a
 * whole entry is a lot of room for a word like "door".
 *
 * @param {{ id: string, title: string, parts: string[] }[]} docs
 * @param {string} text
 * @param {{ least?: number }} [opts] least: how many words a part must share
 * @returns {string[]} entry IDs, best first
 */
export function findByWords(docs, text, { least = 2 } = {}) {
    const parts = [];
    for (const d of docs || []) for (const p of d.parts) parts.push({ id: d.id, words: new Set(stems(p)) });
    if (!parts.length) return [];
    const holds = new Map();
    for (const p of parts) for (const w of p.words) holds.set(w, (holds.get(w) || 0) + 1);
    const weight = (w) => Math.log(1 + (parts.length + 1) / ((holds.get(w) || 0) + 0.5));
    const best = new Map();
    const sentences = String(text ?? '').split(/\n+|(?<=[.!?…]["'”’*]*)\s+/).filter(s => s.trim()).slice(-SENTENCES_MOST);
    for (const s of sentences) {
        const q = stems(s);
        if (q.length < least) continue;
        const all = q.reduce((n, w) => n + weight(w), 0);
        for (const p of parts) {
            const got = q.filter(w => p.words.has(w));
            if (got.length < least) continue;
            const share = got.reduce((n, w) => n + weight(w), 0) / all;
            if (share >= WORDS_SHARE) best.set(p.id, Math.max(best.get(p.id) || 0, share + got.length / 100));
        }
    }
    const said = new Set(stems(text));
    for (const d of docs) {
        const t = stems(d.title);
        if (t.length >= 2 && t.every(w => said.has(w))) best.set(d.id, 2);
    }
    return [...best].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * Several searches' answers as one order. The best place an entry got counts most, and being found again lifts it a little.
 * @param {{ ids: string[], weight?: number }[]} lists each best first
 * @returns {string[]} best first
 */
export function rankFound(lists) {
    const got = new Map();
    for (const { ids, weight = 1 } of lists || []) {
        [...new Set(ids || [])].forEach((id, i) => { if (!got.has(id)) got.set(id, []); got.get(id).push(weight / (i + 2)); });
    }
    const score = (all) => { const best = Math.max(...all); return best + 0.25 * (all.reduce((a, b) => a + b, 0) - best); };
    return [...got].map(([id, all]) => [id, score(all)]).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/* ---- what the story gets ------------------------------------------------------------------- */

/** One entry as the story gets it: a line that names it, then its text, every character as it is. */
export function recordText(e) {
    return `[RECORD: ${plain(e.title).replace(/[[\]]/g, '') || 'untitled'}]\n${e.text}`;
}

/**
 * The block for one reply. Entries come best first and go in whole while they fit; one that does not fit is left out whole
 * and named, and the next one still gets its turn. They are written in the order of the list, which is how they were added.
 *
 * @param {object[]} found entries, best first
 * @param {{ room: number, most: number, already?: (e: object) => boolean }} opts room: approx tokens; already: SillyTavern sent it
 * @returns {{ text: string, tokens: number, sent: object[], left: object[], already: object[] }}
 */
export function buildLoreBlock(found, { room, most, already = () => false } = {}) {
    const out = { text: '', tokens: 0, sent: [], left: [], already: [] };
    const frame = estimateTokens(LORE_HEADING) + estimateTokens(LORE_FOOTER) + 2;
    let used = frame;
    const kept = [];
    for (const e of found || []) {
        if (!e?.text?.trim()) continue;
        if (already(e) || kept.some(k => sameText(k.text, e.text))) { out.already.push(e); continue; }
        if (kept.length >= most) break;
        const cost = entryTokens(e);
        if (used + cost > room) { out.left.push({ ...e, tokens: cost, free: Math.max(0, Math.floor(room - used)) }); continue; }
        used += cost;
        kept.push(e);
    }
    if (!kept.length) return out;
    out.sent = kept;
    const shown = [...kept].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    out.text = [LORE_HEADING, ...shown.map(recordText), LORE_FOOTER].join('\n');
    out.tokens = estimateTokens(out.text);
    return out;
}

/** The room an entry needs to be sent at all. */
export const roomFor = (e) => entryTokens(e) + estimateTokens(LORE_HEADING) + estimateTokens(LORE_FOOTER) + 2;

/** Whether SillyTavern's own lorebooks sent this entry already: the same entry, or the same words. */
export function sentByLorebook(e, activated) {
    return (activated || []).some(a => (e.link && String(a?.world ?? '') === e.link.world && Number(a?.uid) === e.link.uid)
        || (typeof a?.content === 'string' && a.content.trim() && sameText(a.content, e.text)));
}

/** An ID for a new entry. */
export const newEntryId = (rng = Math.random) => `lore_${Date.now().toString(36)}${hash36(String(rng())).slice(0, 6)}`;
export const keyHash = (e) => hashString(searchKey(e));
