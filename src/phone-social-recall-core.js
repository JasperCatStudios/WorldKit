import { chunkThread, buildRecalled } from './vector-core.js';
import { agreedDate, dateStood, dateWords } from './phone-spark-core.js';
import { visiblePost } from './phone-buzz-core.js';

/**
 * Buzz and Spark in the vectors (fork): their entries, and what comes back of them.
 *
 * Buzz is public. A post comes back to the story when somebody there can have seen it, and to whoever writes on Buzz.
 * Spark is private to two people. A chat comes back only on Spark with that same person and in that person's own texts:
 * nothing here ever hands it to the story, to a group or to anybody else.
 *
 * What comes back is rebuilt from the posts and chats as they are now, without what the request already carries.
 *
 * Pure: src/vectors.js does the searching.
 */

/** Newest messages of a Spark chat that its own request always carries (chatPrompt in phone-spark-core.js). */
export const SPARK_SHOWN = 30;
/** Room, in approx tokens, for what comes back in a request of the phone's own. The best match always goes in whole. */
export const SOCIAL_ROOM = 600;
/** A post comes back with at most this many of its replies, the latest. */
export const POST_REPLIES = 6;

const line = (t, max = 1200) => String(t ?? '').replace(/data:[^\s)\]]+/g, '[image]').replace(/\s+/g, ' ').trim().slice(0, max);

/* ---- Buzz ----------------------------------------------------------------------------- */

/** One post with its last replies, as text. */
export function buzzPostText(p) {
    const pic = p.pic || p.picText ? ` [picture${p.picText ? `: ${line(p.picText, 300)}` : ''}]` : '';
    return [`${p.by} posted: ${line(p.text)}${pic}`.trim(), ...(p.replies || []).slice(-POST_REPLIES).map(r => `${r.by} replied: ${line(r.text)}`)].join('\n');
}

/** The posts made in one chat, oldest first, as entries. */
export function buzzEntries(posts, chat) {
    if (!chat || !Array.isArray(posts)) return [];
    return posts.filter(p => p?.id && p.by && p.chat === chat && (line(p.text) || line(p.picText))).map(p => ({
        id: String(p.id), text: buzzPostText(p), at: Number(p.ts) || 0, importance: 0, eligible: true, post: p,
        label: `${p.by}: ${line(p.text || p.picText, 60)}`, sub: p.replies?.length ? `${p.replies.length} ${p.replies.length === 1 ? 'reply' : 'replies'}` : '',
    })).sort((a, b) => a.at - b.at);
}

/** Posts that must not come back: written by somebody nobody is to see, or already in the request. */
export function buzzExcluded(entries, { sees, shown = [] }) {
    const there = new Set(shown);
    return new Set(entries.filter(e => there.has(e.id) || !sees(e.post.by)).map(e => e.id));
}

/** The picked posts as they come back, best first, without the replies of people who are not to be seen. */
export const buzzItems = (picked, { sees, labelOf = () => '' }) => picked.map(e => ({ id: e.id, start: e.at, label: labelOf(e.post), text: buzzPostText(visiblePost(e.post, sees)) }));

/** Who in the scene can have seen Buzz, and who cannot: `can` answers for one name. */
export function buzzReaders(names, can) {
    const all = [...new Set((names || []).filter(Boolean))];
    return { readers: all.filter(can), others: all.filter(n => !can(n)) };
}
const few = (names) => names.slice(0, 12).join(', ');
export const buzzStoryHeading = ({ readers, others = [] }) => `[EARLIER POSTS ON BUZZ THAT MAY MATTER. Buzz is a public social app on their phones. ${few(readers)} can have seen these.${others.length ? ` ${few(others)} cannot have, and know${others.length === 1 ? 's' : ''} nothing of them unless told.` : ''}]`;
export const BUZZ_HEADING = '[EARLIER ON BUZZ, which everybody here can have seen and may bring up if it fits. Do not repeat it:]';

const oldestFirst = (a, b) => (Number(a.start) || 0) - (Number(b.start) || 0);
/** @returns {{ text: string, kept: object[], dropped: object[], tokens: number, over: boolean }} */
export const buildSocialRecall = (items, { heading, budgetTokens = SOCIAL_ROOM }) => buildRecalled(items, { heading, budgetTokens, order: oldestFirst });

/* ---- Spark ---------------------------------------------------------------------------- */

/**
 * A Spark thread in the shape of a phone thread. Several messages can be sent in the same moment, and a memory goes by the
 * time of its first message, so each gets a time of its own.
 */
export function sparkMessages(thread) {
    let last = 0;
    return (Array.isArray(thread) ? thread : []).filter(m => m && (line(m.text) || m.date)).map(m => {
        const at = Number(m.ts) || 0;
        const ts = Math.max(at, last + 1);
        last = ts;
        return { ...m, ts };
    });
}

/** @param {{ me: string, them: string, told?: object|null }} who told: a date the request already tells of, left out here */
function sparkText(messages, { me, them, told = null }) {
    return messages.map(m => {
        const date = m.date && m.date !== told ? `(asks for a date: ${dateWords(m.date)}; ${dateStood(m.date)})` : '';
        const words = [line(m.text), date].filter(Boolean).join(' ');
        return words ? `${m.who === 'me' ? me : them}: ${words}` : '';
    }).filter(Boolean).join('\n');
}

/** One person's Spark chat as entries: whole memories of `size` messages. */
export function sparkEntries(thread, { size = 10, known = new Set(), me, them, labelOf = () => '' }) {
    return chunkThread(sparkMessages(thread), size, known).map(c => ({
        id: `c${c.start}`, text: sparkText(c.messages, { me, them }), at: c.end, start: c.start, importance: 0,
        // The one still being written waits until it is full, so it is embedded once.
        eligible: c.complete, messages: c.messages,
        label: labelOf(c.messages) || new Date(c.start).toLocaleString(),
        sub: `${c.messages.length} message${c.messages.length === 1 ? '' : 's'}${c.complete ? '' : ' · still open'}`,
    })).filter(e => e.text);
}

/**
 * The memories as they may come back, without the newest `shown` messages, which the request has already, and without the
 * agreed date when the request tells of that itself (`dateTold`). A memory with nothing left is not among them.
 * @returns {Map<string, object>} by entry id
 */
export function sparkItems(entries, thread, { shown = 0, dateTold = false, me, them, labelOf = () => '' }) {
    const all = sparkMessages(thread);
    const from = shown > 0 ? (all.length > shown ? all[all.length - shown].ts : -1) : Infinity;
    const told = dateTold ? agreedDate({ thread: all })?.date || null : null;
    const out = new Map();
    for (const e of entries) {
        const left = e.messages.filter(m => m.ts < from);
        const text = sparkText(left, { me, them, told });
        if (text) out.set(e.id, { id: e.id, start: e.start, label: labelOf(left), text });
    }
    return out;
}

export const sparkChatHeading = '[EARLIER IN THIS SPARK CHAT, before the messages below, that may matter:]';
export const sparkTextsHeading = (name, player) => `[FROM ${name}'S SPARK CHAT WITH ${player} THAT MAY MATTER. Spark is a dating app, and only the two of them know what was said there:]`;
