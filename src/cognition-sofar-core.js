/**
 * WorldKit Cognition: the story so far (fork).
 *
 * One running account of the whole chat, written in short parts from the messages themselves, oldest first. A part
 * covers a few messages. When the account outgrows its room, the oldest parts are folded into one shorter part; the
 * parts it was made from are kept, so a deleted message or a branch only costs the fold. Messages a part covers can
 * be left out of the prompt, which never changes the chat: only what is sent.
 *
 * It is for the narrator, not for the characters: what only some people know is marked with who knows it.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { hashString } from './vector-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const clean = (s) => String(s ?? '').replace(/\r/g, '').trim();
export const roughTokens = (text) => Math.ceil(String(text ?? '').length / 4);

export const SOFAR_HEADING = '[THE STORY SO FAR (oldest first; the chat below continues it, and where they differ the chat is right). This is for you, the narrator: a character knows only what they saw or were told, so never let one act on or hint at the rest, least of all what is marked as known only to some]';

/** Longest a part may be, in characters: a reply past it is not a summary. */
const PART_MOST = 8000;
const PART_LEAST = 80;
/** The newest messages that are always sent word for word, whatever their size. */
export const ALWAYS_KEEP = 4;
/** Messages in one part, whatever their size. */
export const PART_MESSAGES = 12;
/** How many parts are folded into one. */
export const FOLD = 3;

/** What tells one message from another: messages have no ID, and their numbers move when one is deleted. */
export const messageKey = (m) => `${clean(m?.send_date)}|${clean(m?.name)}|${m?.is_user ? 1 : 0}`;

/* ---- what is kept ------------------------------------------------------------------------ */

export function normalizePart(raw) {
    if (!isObj(raw)) return null;
    const text = clean(raw.text).slice(0, PART_MOST * 2);
    const keys = (Array.isArray(raw.keys) ? raw.keys : []).filter(k => typeof k === 'string' && k).map(k => k.slice(0, 200));
    const of = (Array.isArray(raw.of) ? raw.of : []).filter(k => typeof k === 'string' && k);
    if (!raw.id || !text || (!keys.length && !of.length)) return null;
    return {
        id: String(raw.id).slice(0, 60), level: Math.max(0, Math.min(20, Math.round(Number(raw.level)) || 0)), of,
        from: Math.max(0, Math.round(Number(raw.from)) || 0), to: Math.max(0, Math.round(Number(raw.to)) || 0),
        ids: (Array.isArray(raw.ids) ? raw.ids : []).filter(i => Number.isInteger(i) && i >= 0),
        keys, date: clean(raw.date).slice(0, 80), until: clean(raw.until).slice(0, 80), text, hand: raw.hand === true,
    };
}

/** The kept account, repaired. A fold whose parts are gone goes too. */
export function normalizeSoFar(raw) {
    const seen = new Set();
    let parts = (Array.isArray(raw?.parts) ? raw.parts : []).map(normalizePart).filter(p => p && !seen.has(p.id) && seen.add(p.id));
    parts = dropBroken(parts);
    return { parts };
}

function dropBroken(parts) {
    let list = parts;
    for (;;) {
        const ids = new Set(list.map(p => p.id));
        const next = list.filter(p => !p.of.length || p.of.every(id => ids.has(id)));
        if (next.length === list.length) return list;
        list = next;
    }
}

/** The parts that stand for the story now, oldest first: a fold in place of the parts it was made from. */
export function standing(soFar) {
    const parts = soFar?.parts || [];
    const folded = new Set(parts.flatMap(p => p.of));
    return parts.filter(p => !folded.has(p.id)).sort((a, b) => a.from - b.from || a.to - b.to);
}

let made = 0;
const newId = () => `sf_${Date.now().toString(36)}${(made++).toString(36)}`;

/** Every message a part covers, as chat indexes. */
export function coveredIds(soFar) {
    const out = new Set();
    for (const p of soFar?.parts || []) if (!p.of.length) for (const id of p.ids || []) out.add(id);
    return out;
}

/**
 * Lines the parts up with the chat as it is now. A part whose messages moved follows them. One that has lost
 * messages past the chat's end (a branch, a deleted tail) or more than a fifth of them goes, with every fold made
 * from it. Sets each part's `ids`, its messages' numbers in the chat now.
 *
 * @returns {number} how many parts went
 */
export function alignSoFar(soFar, chat) {
    const where = new Map();
    (chat || []).forEach((m, i) => { const k = messageKey(m); if (!where.has(k)) where.set(k, []); where.get(k).push(i); });
    const before = soFar.parts.length;
    const kept = [];
    const byId = new Map();
    const lasts = soFar.parts.filter(p => !p.of.length).sort((a, b) => a.from - b.from);
    let after = -1;
    for (const p of lasts) {
        const ids = [];
        let at = -1;
        for (const k of p.keys) {
            // Messages with the same mark (an imported chat has one date for all) are taken in their order.
            const hit = (where.get(k) || []).find(i => i > at && i > after);
            if (hit === undefined) continue;
            ids.push(hit);
            at = hit;
        }
        const lastGone = (where.get(p.keys[p.keys.length - 1]) || []).length === 0;
        if (!ids.length || ids.length < p.keys.length * 0.8 || (lastGone && ids[ids.length - 1] >= (chat?.length || 0) - 1)) continue;
        p.ids = ids;
        p.from = ids[0];
        p.to = ids[ids.length - 1];
        after = p.to;
        byId.set(p.id, p);
        kept.push(p);
    }
    const folds = soFar.parts.filter(p => p.of.length).sort((a, b) => a.level - b.level);
    for (const f of folds) {
        const of = f.of.map(id => byId.get(id));
        if (of.some(x => !x)) continue;
        f.from = Math.min(...of.map(x => x.from));
        f.to = Math.max(...of.map(x => x.to));
        byId.set(f.id, f);
        kept.push(f);
    }
    soFar.parts = kept;
    return before - kept.length;
}

/* ---- what to write next ------------------------------------------------------------------ */

/**
 * The next messages to write a part about, or null when none are due. The newest `keepTokens` of the chat stay word
 * for word. A part is written once there is enough for one, or when later messages are covered already (a gap).
 *
 * @param {{ id: number, tokens: number, hidden?: boolean }[]} messages every message that can be read, in order; hidden: SillyTavern does not send it
 * @param {Set<number>} covered
 * @param {{ keepTokens: number, partTokens: number }} opts
 */
export function nextRun(messages, covered, { keepTokens = 22000, partTokens = 8000 } = {}) {
    let used = 0;
    let end = messages.length;
    while (end > 0 && (messages.length - end < ALWAYS_KEEP || used + messages[end - 1].tokens <= keepTokens)) { end--; used += messages[end].hidden ? 0 : messages[end].tokens; }
    // Hidden messages next to them are sent nowhere else, so they are due as well.
    while (messages[end]?.hidden && messages.length - end > ALWAYS_KEEP) end++;
    const run = [];
    let size = 0;
    for (let i = 0; i < end; i++) {
        const m = messages[i];
        if (covered.has(m.id)) {
            if (run.length) return run;
            continue;
        }
        if (run.length && (size + m.tokens > partTokens || run.length >= PART_MESSAGES)) return run;
        run.push(m.id);
        size += m.tokens;
    }
    return size >= partTokens * 0.8 || run.length >= PART_MESSAGES || (run.length && messages[end - 1].hidden) ? run : null;
}

/** How many parts are due, so a long catch-up can say how far it is. */
export function runsDue(messages, covered, opts) {
    const have = new Set(covered);
    let n = 0;
    for (let run = nextRun(messages, have, opts); run; run = nextRun(messages, have, opts)) { run.forEach(id => have.add(id)); n++; }
    return n;
}

/**
 * The parts to fold into one, or null while the account fits its room. The oldest of the least folded go first; the
 * newest two parts never do, so what just happened keeps its detail.
 */
export function nextFold(soFar, budgetTokens) {
    const list = standing(soFar);
    if (list.reduce((n, p) => n + roughTokens(p.text), 0) <= budgetTokens) return null;
    const old = list.slice(0, -2);
    const levels = [...new Set(old.map(p => p.level))].sort((a, b) => a - b);
    for (const level of levels) {
        for (let i = 0; i + FOLD <= old.length; i++) {
            const group = old.slice(i, i + FOLD);
            if (group.every(p => p.level === level)) return group;
        }
    }
    // No three of one kind side by side: the smallest neighbours.
    let best = null;
    for (let i = 0; i + 2 <= old.length; i++) {
        const group = old.slice(i, i + 2);
        const size = group.reduce((n, p) => n + p.text.length, 0);
        if (!best || size < best.size) best = { group, size };
    }
    return best?.group || null;
}

export function addPart(soFar, { ids, keys, date = '', until = '', text }) {
    const part = { id: newId(), level: 0, of: [], ids: [...ids], keys, from: ids[0], to: ids[ids.length - 1], date, until, text, hand: false };
    soFar.parts.push(part);
    return part;
}

export function addFold(soFar, group, text) {
    const part = {
        id: newId(), level: Math.max(...group.map(p => p.level)) + 1, of: group.map(p => p.id), keys: [],
        from: group[0].from, to: group[group.length - 1].to, date: group[0].date, until: group[group.length - 1].until || group[group.length - 1].date, text, hand: false,
    };
    soFar.parts.push(part);
    return part;
}

/** Takes one part away, with every fold made from it. */
export function removePart(soFar, id) {
    soFar.parts = dropBroken(soFar.parts.filter(p => p.id !== id));
}

/** Changes a part's words by hand. Folds made from it before keep theirs. */
export function setPartText(soFar, id, text) {
    const part = soFar.parts.find(p => p.id === id);
    const t = clean(text).slice(0, PART_MOST * 2);
    if (!part || !t) return null;
    part.text = t;
    part.hand = true;
    return part;
}

/* ---- the requests ------------------------------------------------------------------------ */

const KEEP_RULES = `What must survive, because a later scene may turn on it:
- what each person did, decided, won, lost, or refused, and why; for a great deed, also how it was done
- promises, debts, prices, deals, dares, deadlines and dates set, with their exact terms, and whether they were settled
- small concrete facts: gifts, objects and who has them now, places, where someone sleeps or lives, names, numbers, nicknames, running jokes; always say who gave, owes or did it, and to whom
- confessions, kisses, fights, injuries, first times, and how two people stand with each other afterwards
- what someone found out, from whom, and what is still a mystery
Leave out scenery, gestures, mood and repetition.`;

const WRITE_RULES = `Rules:
- Third person, past tense, plain sentences, in the order it happened. No headings, no lists, no comments, no quotes longer than a few words.
- Always write names. Never "he" or "she" where two people could be meant, and never "you": the player's character is a person like the others.
- Only what the text says. Do not guess, explain, judge, or say what may come next.
- A few things are still secret at the end: something done to a person who slept or was away, a hidden feeling or thought, what was confided and must not get out. End only those sentences with a mark like (known only to Rose and Tom), with every name that knows. What was said or done in front of others, or is told to the person it concerns, is no secret: no mark. Most sentences have none.
- Keep a mark you find, unless the secret came out since.
- Reply with the account alone.`;

/**
 * The request for one new part.
 * @param {{ player: string, earlier: string, date: string, messages: { speaker: string, text: string }[], secrets?: string[], words?: number }} x
 */
export function buildPartPrompt({ player, earlier = '', date = '', messages, secrets = [], words = 260 }) {
    const system = `You keep the written record of a long story, so that it can go on after its old pages are gone. You are given the next pages. Write what happened in them, in at most ${words} words.\n\n${KEEP_RULES}\n\n${WRITE_RULES}`;
    const user = [
        `The player's character: ${player}`,
        date ? `Date in the story: ${date}` : '',
        earlier ? `THE RECORD JUST BEFORE THESE PAGES (for names and context only; do not repeat it):\n${earlier}` : '',
        secrets.length ? `KNOWN ONLY TO SOME (mark these when you tell them):\n${secrets.map(s => `- ${s}`).join('\n')}` : '',
        `THE PAGES:\n${messages.map(m => `### ${m.speaker}\n${m.text}`).join('\n\n')}`,
        `Now write what happened in these pages, in at most ${words} words.`,
    ].filter(Boolean).join('\n\n');
    return { system, user };
}

/** The request that folds several parts into one. */
export function buildFoldPrompt({ player, parts, words = 340 }) {
    const system = `You keep the written record of a long story. Join these parts of it into one, in at most ${words} words. Cut how things happened before you cut that they happened: shorten the long scenes, and keep the small facts in as few words as they need.\n\n${KEEP_RULES}\nA debt, question or plan that a later part settles is told once, as settled, with what settled it and who gave what to whom. What was done in secret, unseen or while somebody slept is still told as that.\n\n${WRITE_RULES}`;
    const user = [
        `The player's character: ${player}`,
        ...parts.map((p, i) => `PART ${i + 1}${p.date ? ` (${dateSpan(p)})` : ''}:\n${p.text}`),
        `Now write them as one, in at most ${words} words.`,
    ].join('\n\n');
    return { system, user };
}

/** The model's words, or '' with why they cannot be used. */
export function readAccount(raw) {
    let t = clean(raw).replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
    if (/<think(?:ing)?>/i.test(t)) return { text: '', why: 'the model ran out of room while thinking' };
    t = t.replace(/^```\w*\n?|\n?```$/g, '').replace(/^\s*(?:#+ .*|\*\*[^*\n]+\*\*:?)\s*\n/, '').replace(/\n{2,}/g, '\n').trim();
    if (t.length < PART_LEAST) return { text: '', why: t ? 'the reply was too short' : 'the reply was empty' };
    if (t.length > PART_MOST) return { text: '', why: 'the reply was far too long' };
    if (/^(?:I['’]m sorry|I am sorry|I can(?:no|['’])t|I cannot|As an AI)\b/i.test(t)) return { text: '', why: 'the model refused' };
    if (!/[.!?…"'”’)\]]$/.test(t)) {
        // Cut off in the middle of a sentence: what is whole still counts when it is most of it.
        const end = Math.max(...['. ', '! ', '? ', '." ', ') '].map(x => t.lastIndexOf(x)));
        if (end < t.length * 0.7) return { text: '', why: 'the reply was cut off' };
        t = t.slice(0, end + 1).trim();
    }
    return { text: t, why: '' };
}

/* ---- what is sent ------------------------------------------------------------------------ */

const dateSpan = (p) => (p.until && p.until !== p.date ? `${p.date} to ${p.until}` : p.date);

/** The account as it is sent. Nothing is cut when it is over its room (a fold failed): the messages it covers are not sent either. */
export function soFarText(soFar) {
    const parts = standing(soFar);
    if (!parts.length) return '';
    const lines = [SOFAR_HEADING];
    let last = '';
    for (const p of parts) {
        const when = dateSpan(p);
        lines.push(when && when !== last ? `${when}: ${p.text}` : p.text);
        last = when;
    }
    return lines.join('\n');
}

export const DETAILS_HEADING = '[DETAILS FROM THE STORY SO FAR that touch on the newest message, oldest first (for the narrator, under the same rule)]';
/** Below this, a sentence does not fit the message. */
const DETAIL_FLOOR = 0.45;
/** A word in at most this many of the sentences is rare: sharing it is enough. */
const RARE = 3;
const COMMON = new Set('about after again already also another anything around away back because been before being both came come could does doing done down each even ever every everyone everything from gave give going gone good have having here into itself just know knows last like long look made make many more most much must never next nothing often once only other over really said same says should since some someone something still such sure take tell than that their them then there these they thing think this those through time told took until very want wants well went were what when where which while will with without would yeah your yours morning tonight today'.split(' '));
/** How much of a sentence's words must be in the account already for it to be left out. */
const TOLD_ALREADY = 0.85;

const wordsOf = (s) => new Set(clean(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 3));
/** A text in sentences. A mark in brackets stays with the sentence it follows. */
const sentences = (text) => clean(text).split(/\n+|(?<=[.!?]["'”’]?)\s+(?=[\p{Lu}"“])/u).map(clean).filter(Boolean);

/** How a sentence is known in the vector collection: by its text alone, so a sentence that did not change keeps its vector. */
export const sentenceHash = (text) => hashString(clean(text));

/** Every sentence of the parts written from the messages, oldest first. Folds are left out: they only retell these. */
export function accountSentences(soFar) {
    const out = [];
    for (const p of [...(soFar?.parts || [])].filter(x => !x.of.length).sort((a, b) => a.from - b.from)) {
        sentences(p.text).forEach((text, i) => out.push({ id: `${p.id}:${i}`, part: p.id, text, date: p.date, at: out.length, hash: sentenceHash(text) }));
    }
    return out;
}

/** How closely a sentence must fit a search in meaning (cosine). Measured with qwen3-embedding on a 346 message chat. */
export const MEANING_FLOOR = 0.4;
/**
 * What folding left out, found again: the sentences of the parts behind the folds that fit the newest message (or one of
 * the recall agent's searches). By meaning first when the vectors answered, then by the words they share with it: a small
 * vector model can miss a rare name, and words alone miss everything said another way. A sentence the account still tells
 * is not told twice.
 *
 * @param {object} soFar
 * @param {{ queries: string[], score: (docs: object[], query: string, opts: object) => Map<string, number>, budget?: number,
 *           meaning?: number[][]|null }} opts meaning: for each search the sentence hashes the vectors found, best first
 */
export function detailsText(soFar, { queries = [], score, budget = 600, meaning = null } = {}) {
    const now = standing(soFar);
    const shown = new Set(now.map(p => p.id));
    const docs = accountSentences(soFar).filter(d => !shown.has(d.part));
    if (!docs.length || !(budget > 0)) return '';
    const told = now.flatMap(p => sentences(p.text)).map(wordsOf);
    const best = new Map();
    const has = new Map(docs.map(d => [d.id, wordsOf(d.text)]));
    for (const q of queries.filter(Boolean)) {
        const asked = [...wordsOf(q)].filter(w => !COMMON.has(w));
        const rare = new Set(asked.filter(w => docs.filter(d => has.get(d.id).has(w)).length <= RARE));
        for (const [id, s] of score(docs, asked.join(' '), { textOf: d => d.text })) {
            const both = asked.filter(w => has.get(id).has(w));
            if (both.length > 1 || both.some(w => rare.has(w))) best.set(id, Math.max(best.get(id) || 0, s));
        }
    }
    // Each search gets its best sentence in before any gets its second: they look for different things.
    const near = new Map();
    for (const list of meaning || []) {
        // Counted among the folded sentences only, so one the account still shows takes no place.
        const place = new Map([...new Set(list)].filter(h => docs.some(d => d.hash === h)).map((h, i) => [h, i]));
        for (const d of docs) {
            if (!place.has(d.hash)) continue;
            const was = near.get(d.id) || { first: Infinity, times: 0 };
            near.set(d.id, { first: Math.min(was.first, place.get(d.hash)), times: was.times + 1 });
        }
    }
    const order = [
        ...docs.filter(d => near.has(d.id)).sort((a, b) => near.get(a.id).first - near.get(b.id).first || near.get(b.id).times - near.get(a.id).times || b.at - a.at),
        ...docs.filter(d => !near.has(d.id) && (best.get(d.id) || 0) >= DETAIL_FLOOR).sort((a, b) => best.get(b.id) - best.get(a.id) || b.at - a.at),
    ];
    const kept = [];
    const dates = new Set();
    let used = roughTokens(DETAILS_HEADING);
    for (const d of order) {
        const words = wordsOf(d.text);
        if (told.some(t => [...words].filter(w => t.has(w)).length >= words.size * TOLD_ALREADY)) continue;
        const cost = roughTokens(`- ${d.text}`) + 1 + (dates.has(d.date) ? 0 : roughTokens(d.date) + 1);
        if (used + cost > budget) break;
        used += cost;
        dates.add(d.date);
        told.push(words);
        kept.push(d);
    }
    if (!kept.length) return '';
    const lines = [DETAILS_HEADING];
    let last = '';
    for (const d of kept.sort((a, b) => a.at - b.at)) {
        if (d.date && d.date !== last) lines.push(`${d.date}:`);
        last = d.date;
        lines.push(`- ${d.text}`);
    }
    return lines.join('\n');
}

/**
 * Takes the covered messages out of the prompt's own copy of the chat, in place. A message that cannot be told from
 * one that is not covered stays, and so do the newest ones.
 *
 * @param {object[]} promptChat SillyTavern's copies
 * @param {object[]} chat the real chat
 * @param {Set<number>} covered
 * @returns {number} how many were taken out
 */
export function leaveOutCovered(promptChat, chat, covered) {
    if (!covered?.size) return 0;
    const out = new Set();
    const stay = new Set();
    (chat || []).forEach((m, i) => (covered.has(i) ? out : stay).add(messageKey(m)));
    let n = 0;
    for (let i = promptChat.length - 1 - ALWAYS_KEEP; i >= 0; i--) {
        const k = messageKey(promptChat[i]);
        if (!out.has(k) || stay.has(k)) continue;
        promptChat.splice(i, 1);
        n++;
    }
    return n;
}
