/**
 * Buzz, the phone's social app (fork, Dec 25 2026). People in the story post about what just happened in it, now and then
 * with a picture from their own WorldKit gallery, and reply to each other and to the player. The story's events are
 * never listed on screen: the people posting are given what they know of the story in the prompt (the main chat lines
 * that involve them, and Cognition when it is on), so the feed reads as people talking.
 *
 * Pure: modules/phone/buzz.js reads the story, asks the model and draws; this file holds the settings, the store, when
 * to post, who posts, the prompts and reading the answers.
 *
 * settings.buzz = {
 *   cfg:    { on, when: 'events'|'random'|'manual', every (story hours), many, pics, know, replies }
 *   posts:  [{ id, by, text, pic: file|'' , picText, ts, sc, chat, liked, replies: [{ by, text, ts }] }]   newest first
 *   follow: { name: true|false }   who the player follows; unset = followed when saved in Contacts
 *   hidden: { name: true }         posts hidden from the feed
 *   seen:   { chatId: number }      the main chat's length at the last batch, per chat
 *   lastRandom: { chatId: storyMs } the story time of the last post made at random, per chat
 *   lastAt: ms                       when the last batch was made (real time), to keep batches apart
 *   unseen: number                   posts not looked at yet, for the badge on the icon
 * }
 */

export const BUZZ_WHEN = Object.freeze(['events', 'random', 'manual']);
export const BUZZ_DEFAULTS = Object.freeze({ on: true, when: 'events', every: 6, many: 3, pics: true, know: true, replies: true });
export const MAX_POSTS = 200;
export const MAX_REPLIES = 24;
/** New lines in the main chat that count as something having happened. */
export const EVENT_LINES = 6;
/** Real minutes kept between two batches, however fast the story moves. */
export const MIN_GAP_MIN = 20;

const str = (v, max = 600) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const bool = (v, dflt) => (typeof v === 'boolean' ? v : dflt);

/** The settings, repaired. 'both' (an older word for after events and at random) reads as 'random'. */
export function buzzSettings(raw) {
    const r = isObj(raw) ? raw : {};
    const when = r.when === 'both' ? 'random' : BUZZ_WHEN.includes(r.when) ? r.when : BUZZ_DEFAULTS.when;
    return {
        on: bool(r.on, BUZZ_DEFAULTS.on), when,
        every: int(r.every, 1, 72, BUZZ_DEFAULTS.every), many: int(r.many, 1, 10, BUZZ_DEFAULTS.many),
        pics: bool(r.pics, BUZZ_DEFAULTS.pics), know: bool(r.know, BUZZ_DEFAULTS.know), replies: bool(r.replies, BUZZ_DEFAULTS.replies),
    };
}

const reply = (r) => (isObj(r) && str(r.by, 80) && str(r.text) ? { by: str(r.by, 80), text: str(r.text), ts: Number(r.ts) || 0 } : null);
const post = (p) => {
    if (!isObj(p) || !str(p.id, 40) || !str(p.by, 80) || !str(p.text)) return null;
    return {
        id: str(p.id, 40), by: str(p.by, 80), text: str(p.text), pic: typeof p.pic === 'string' ? p.pic.slice(0, 400) : '',
        picText: str(p.picText, 300), ts: Number(p.ts) || 0, sc: Number.isFinite(Number(p.sc)) && p.sc !== null && p.sc !== '' ? Number(p.sc) : null,
        chat: str(p.chat, 200), liked: p.liked === true,
        replies: (Array.isArray(p.replies) ? p.replies : []).map(reply).filter(Boolean).slice(-MAX_REPLIES),
    };
};
const flags = (raw, onlyTrue) => {
    const out = {};
    if (!isObj(raw)) return out;
    for (const [k, v] of Object.entries(raw)) if (str(k, 80) && typeof v === 'boolean' && (!onlyTrue || v)) out[str(k, 80)] = v;
    return out;
};
const numbers = (raw) => {
    const out = {};
    if (!isObj(raw)) return out;
    for (const [k, v] of Object.entries(raw)) if (Number.isFinite(Number(v))) out[String(k).slice(0, 200)] = Number(v);
    return out;
};

/** The whole store, repaired. */
export function normalizeBuzz(raw) {
    const r = isObj(raw) ? raw : {};
    return {
        cfg: buzzSettings(r.cfg),
        posts: (Array.isArray(r.posts) ? r.posts : []).map(post).filter(Boolean).slice(0, MAX_POSTS),
        follow: flags(r.follow, false), hidden: flags(r.hidden, true),
        seen: numbers(r.seen), lastRandom: numbers(r.lastRandom),
        lastAt: Number(r.lastAt) || 0, unseen: int(r.unseen, 0, 999, 0),
    };
}

/**
 * Whether people should post now, and why. 'events': the main chat has moved on by EVENT_LINES lines since the last
 * batch. 'random': as well, about every `every` story hours (a different moment each time, from the seed), going by the
 * story's clock, or the real clock when the story has none. Never twice within MIN_GAP_MIN real minutes.
 * @returns {{ due: boolean, why: ''|'events'|'random' }}
 */
export function buzzDue({ cfg, chatLen = 0, seenLen = null, storyMs = null, lastRandom = null, nowMs = Date.now(), lastAt = 0, seed = '' }) {
    const c = buzzSettings(cfg);
    const no = { due: false, why: '' };
    if (!c.on || c.when === 'manual') return no;
    if (lastAt && nowMs - lastAt < MIN_GAP_MIN * 60000) return no;
    if (seenLen !== null && chatLen - seenLen >= EVENT_LINES) return { due: true, why: 'events' };
    if (c.when !== 'random') return no;
    const at = storyMs ?? nowMs;
    if (lastRandom === null) return no;   // the first look only notes the time
    const wait = c.every * 3600000 * (0.6 + (hash(`${seed}|${lastRandom}`) % 81) / 100);   // 60% to 140% of `every`
    return at - lastRandom >= wait ? { due: true, why: 'random' } : no;
}

/** Up to `many` of the names, in a random order. */
export function pickPosters(names, many, rand = Math.random) {
    const list = [...new Set((Array.isArray(names) ? names : []).filter(Boolean))];
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list.slice(0, Math.max(0, many));
}

export const hash = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Likes on a post from people in the story: a small, steady number for each post, plus the player's own. */
export const likesOf = (p) => 2 + (hash(`likes|${p.id}`) % 37) + (p.liked ? 1 : 0);

export const BUZZ_SYSTEM = 'You write posts for Buzz, a social app on the phones of the characters in a roleplay story. '
    + 'Each person writes in their own voice, as a real person posts: short, casual, sometimes funny, sometimes upset, with opinions, in-jokes and gossip. '
    + 'They talk about what happened in the story only as they know it, the way people talk about things, never like a news report or a list of events, '
    + 'and they never mention anything they would not know. Nobody narrates, and nobody writes stage directions, hashtags or emoji walls.';

/**
 * The request for a batch of posts.
 * @param {{ posters: { name: string, card: string, story: string, pics: string[] }[], recent?: { by: string, text: string }[],
 *   others?: string[], player?: string, why?: string, replies?: boolean, lang?: string }} o
 */
export function postPrompt({ posters, recent = [], others = [], player = 'the player', why = 'events', replies = true, lang = 'English' }) {
    const people = posters.map(p => {
        const pics = p.pics.length ? `\nPictures in ${p.name}'s own phone gallery they may post (at most one, only if it fits):\n${p.pics.map((d, i) => `  [pic ${i + 1}] ${d}`).join('\n')}` : '';
        return `### ${p.name}\n${str(p.card, 1500)}\nWhat ${p.name} knows of the story lately:\n${p.story || '(nothing new: they post about their own day)'}${pics}`;
    }).join('\n\n');
    const feed = recent.length ? `\n\nRecent posts on Buzz, so nobody repeats them:\n${recent.slice(0, 12).map(r => `@${r.by}: ${str(r.text, 200)}`).join('\n')}` : '';
    const repliers = [...new Set([...posters.map(p => p.name), ...others])];
    const rule = why === 'random'
        ? 'Each person posts once, about their day, a thought, or something from the story they know.'
        : 'Each person posts once, about something that just happened in the story that they know about, or about how it touched them.';
    const replyRule = replies
        ? `\nUnder a post, 0 to 2 replies may follow from other people, each on its own line starting with "> @Name:". Replies may only come from: ${repliers.join(', ')}.`
        : '';
    return `${people}${feed}\n\n[Write Buzz posts now, in ${lang}. ${rule} ${player} is the player: people may mention or tag them, but never write as them.\n`
        + `Format, nothing else: each post on its own line as "@Name: the post", one to three sentences. To post a picture, end the post with its tag, like [pic 2].${replyRule}]`;
}

const NAME_LINE = /^\s*(>\s*)?@?\s*([^:\n]{1,80}?)\s*:\s*(.+)$/;
const cleanText = (t) => str(str(String(t).replace(/\[pic\s*\d+\]/gi, '')).replace(/^["“]|["”]$/g, ''));

/**
 * Reads a batch of posts. Lines from anyone but the posters (and, for replies, the allowed people) are dropped, as are
 * a second post from the same person and replies with no post above them.
 * @param {string} text
 * @param {string[]} posters
 * @param {{ others?: string[], picCount?: (name: string) => number }} o
 * @returns {{ by: string, text: string, pic: number, replies: { by: string, text: string }[] }[]}
 */
export function parsePosts(text, posters, { others = [], picCount = () => 0 } = {}) {
    const canon = (list) => { const m = new Map(); for (const n of list) m.set(String(n).toLowerCase(), n); return m; };
    const postNames = canon(posters);
    const replyNames = canon([...posters, ...others]);
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const m = NAME_LINE.exec(line);
        if (!m) continue;
        const isReply = Boolean(m[1]);
        const who = (isReply ? replyNames : postNames).get(m[2].replace(/^@/, '').trim().toLowerCase());
        const words = cleanText(m[3]);
        if (!who || !words) continue;
        if (isReply) {
            const last = out[out.length - 1];
            if (last && last.by !== who && last.replies.length < 2) last.replies.push({ by: who, text: words });
            continue;
        }
        if (out.some(p => p.by === who)) continue;
        const tag = /\[pic\s*(\d+)\]/i.exec(m[3]);
        const n = tag ? Number(tag[1]) : 0;
        out.push({ by: who, text: words, pic: n >= 1 && n <= picCount(who) ? n - 1 : -1, replies: [] });
    }
    return out;
}

/**
 * The request for replies under one post, after the player replied or posted.
 * @param {{ post: { by: string, text: string, picText?: string, replies: { by: string, text: string }[] }, from: string[],
 *   cards: string, player: string, lang?: string }} o
 */
export function replyPrompt({ post: p, from, cards, player, lang = 'English' }) {
    const thread = [`@${p.by}: ${p.text}${p.picText ? ` [picture: ${p.picText}]` : ''}`, ...p.replies.map(r => `> @${r.by}: ${r.text}`)].join('\n');
    return `${cards}\n\nA post on Buzz and its replies so far:\n${thread}\n\n[Write the next replies now, in ${lang}: 1 or 2 short replies, each on its own line as "> @Name: the reply". `
        + `They may only come from: ${from.join(', ')}. Answer what ${player} wrote last, in character. Never write as ${player}.]`;
}

/** Reads replies: allowed names only, at most two, none from the player. */
export function parseReplies(text, from) {
    const names = new Map(from.map(n => [String(n).toLowerCase(), n]));
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const m = NAME_LINE.exec(line);
        if (!m) continue;
        const who = names.get(m[2].replace(/^@/, '').trim().toLowerCase());
        const words = cleanText(m[3]);
        if (who && words && out.length < 2) out.push({ by: who, text: words });
    }
    return out;
}

/**
 * The posts to show: this chat's (or ones made with no chat open), newest first, from people still on the phone and
 * not hidden or muted; 'following' keeps the people followed and the player's own.
 * @param {object[]} posts
 * @param {{ tab: 'you'|'following', chat: string, player: string, onPhone: (n: string) => boolean, follows: (n: string) => boolean,
 *   hidden: (n: string) => boolean, muted: (n: string) => boolean }} o
 */
export function feedFor(posts, { tab, chat, player, onPhone, follows, hidden, muted }) {
    return posts.filter(p => (!p.chat || !chat || p.chat === chat)
        && (p.by === player || (onPhone(p.by) && !hidden(p.by) && !muted(p.by)))
        && (tab !== 'following' || p.by === player || follows(p.by)));
}

/** A new post id. */
export const newPostId = (now = Date.now(), rand = Math.random) => `b${now.toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;

/** Puts new posts on top and keeps the newest MAX_POSTS. */
export function addPosts(store, list) {
    store.posts = [...list, ...store.posts].slice(0, MAX_POSTS);
    store.unseen = Math.min(999, (store.unseen || 0) + list.length);
    return store;
}
