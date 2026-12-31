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
 *   cfg:    { on, when: 'events'|'random'|'manual', every (story hours), many, pics, know, replies, likes, circles }
 *   posts:  [{ id, by, text, pic: file|'' , picText, ts, sc, chat, liked, replies: [{ by, text, ts }] }]   newest first
 *   follow: { name: true|false }   who the player followed or unfollowed by hand; unset = followed when saved in Contacts, or in a
 *                                  circle with the player (phone-follow-core.js, worked out each time, never kept here)
 *   passed: { name: true }         ever muted or blocked: not followed for a circle any more
 *   hidden: { name: true }         muted on Buzz: their posts, replies and reactions are not shown (blocked is the phone's own mute)
 *   seen:   { chatId: number }      the main chat's length at the last batch, per chat
 *   lastRandom: { chatId: storyMs } the story time of the last post made at random, per chat
 *   lastAt: ms                       when the last batch was made (real time), to keep batches apart
 *   unseen: number                   posts not looked at yet, for the badge on the icon
 *   fresh: { postId: n }             replies, mentions and reactions for the player not looked at yet, for the badge too
 * }
 */
import { lifeBuzzRule, takePhotoTag } from './phone-life-photos-core.js';

export const BUZZ_WHEN = Object.freeze(['events', 'random', 'manual']);
export const BUZZ_DEFAULTS = Object.freeze({ on: true, when: 'events', every: 6, many: 3, pics: true, know: true, replies: true, likes: true, circles: true });
export const MAX_POSTS = 200;
/** The player's own posts kept besides the MAX_POSTS of everybody else, so a busy feed never pushes them out. */
export const MAX_OWN = 100;
export const MAX_REPLIES = 24;
export const MAX_LIKES = 80;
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
        likes: bool(r.likes, BUZZ_DEFAULTS.likes), circles: bool(r.circles, BUZZ_DEFAULTS.circles),
    };
}

/** The player's persona (its avatar file) on what they wrote, so their posts stay theirs when the persona is renamed. */
const ownKey = (v) => (str(v, 200) ? { pk: str(v, 200) } : {});
const reply = (r) => (isObj(r) && str(r.by, 80) && str(r.text) ? { by: str(r.by, 80), text: str(r.text), ts: Number(r.ts) || 0, ...ownKey(r.pk) } : null);
const names = (v) => [...new Set((Array.isArray(v) ? v : []).map(n => str(n, 80)).filter(Boolean))].slice(0, MAX_LIKES);
/** name -> reaction, repaired; an older post's likedBy (hearts) and thumbsBy (thumbs up) are read too. */
const reactionMap = (p) => {
    const out = {};
    if (isObj(p.reactions)) for (const [k, v] of Object.entries(p.reactions)) if (str(k, 80) && REACTIONS.includes(v)) out[str(k, 80)] = v;
    for (const n of names(p.thumbsBy)) if (!out[n]) out[n] = 'like';
    for (const n of names(p.likedBy)) if (!out[n]) out[n] = 'love';
    return Object.fromEntries(Object.entries(out).slice(0, MAX_LIKES));
};
const post = (p) => {
    // a post is words, a picture, or both
    if (!isObj(p) || !str(p.id, 40) || !str(p.by, 80) || (!str(p.text) && !(typeof p.pic === 'string' && p.pic))) return null;
    return {
        id: str(p.id, 40), by: str(p.by, 80), text: str(p.text), pic: typeof p.pic === 'string' ? p.pic.slice(0, 400) : '',
        picText: str(p.picText, 300), ts: Number(p.ts) || 0, sc: Number.isFinite(Number(p.sc)) && p.sc !== null && p.sc !== '' ? Number(p.sc) : null,
        chat: str(p.chat, 200), mine: REACTIONS.includes(p.mine) ? p.mine : p.liked === true ? 'love' : p.thumbed === true ? 'like' : '',
        reactions: reactionMap(p),
        replies: (Array.isArray(p.replies) ? p.replies : []).map(reply).filter(Boolean).slice(-MAX_REPLIES),
        ...ownKey(p.pk),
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
        posts: keepPosts((Array.isArray(r.posts) ? r.posts : []).map(post).filter(Boolean)),
        follow: flags(r.follow, false), hidden: flags(r.hidden, true), passed: flags(r.passed, true),
        seen: numbers(r.seen), lastRandom: numbers(r.lastRandom),
        lastAt: Number(r.lastAt) || 0, unseen: int(r.unseen, 0, 999, 0), fresh: numbers(r.fresh),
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
/* ---- reactions ----------------------------------------------------------------------------------- */

/** The six reactions, in the order the bar shows them, each a plain emoji. */
export const REACTIONS = Object.freeze(['like', 'love', 'haha', 'wow', 'sad', 'angry']);
export const REACTION_EMOJI = Object.freeze({ like: '👍', love: '❤️', haha: '😂', wow: '😮', sad: '😢', angry: '😠' });
export const REACTION_WORDS = Object.freeze({ like: 'Like', love: 'Love', haha: 'Haha', wow: 'Wow', sad: 'Sad', angry: 'Angry' });

/** Each reaction's count on a post, the player's included, and the total. */
export function reactionCounts(p) {
    const counts = Object.fromEntries(REACTIONS.map(r => [r, 0]));
    for (const r of Object.values(p?.reactions || {})) if (r in counts) counts[r]++;
    if (REACTIONS.includes(p?.mine)) counts[p.mine]++;
    return { counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}
/** The reactions shown on a post: the most given first, at most three. */
export const topReactions = (p) => {
    const { counts } = reactionCounts(p);
    return REACTIONS.filter(r => counts[r]).sort((a, b) => counts[b] - counts[a]).slice(0, 3);
};
/** All reactions on a post (kept for older callers): the total. */
export const likesOf = (p) => reactionCounts(p).total;

/** The player's reaction: the same one again takes it back, another one replaces it. */
export const toggleMine = (p, r) => { p.mine = p.mine === r || !REACTIONS.includes(r) ? '' : r; return p; };

/* ---- reactions at random, with no AI request ------------------------------------------------------ */
/* Only reactions come this way. Anything a person writes, a reply included, goes through the phone's connection. */

/** The chance, each minute, that somebody reacts to a post. */
export const QUICK_CHANCE = 0.35;
/** Only posts this new (real hours) get reactions, and only once they are a minute old. */
export const QUICK_HOURS = 48;
export const QUICK_MIN_AGE_MS = 60000;

const MOOD_WORDS = {
    sad: /\b(died|dead|death|funeral|lost|loss|miss(ed)? (him|her|them|you)|grief|cried|crying|tears|hurt|wounded|sorry|gone|alone|sick|ill)\b|умер|погиб|похорон|плак|скуча|больно|грус/i,
    angry: /\b(furious|angry|hate|unfair|betray(ed)?|liar|lied|how dare|disgust(ing)?|ruined|cheat(ed)?)\b|бесит|ненавиж|предал|злюсь|нечестно/i,
    haha: /\b(lol|lmao|haha+|ha ha|joke|hilarious|funny|ridiculous|tripped|fell over|snack)\b|😂|ахах|смешн|шутк/i,
    wow: /\b(can'?t believe|unbelievable|no way|incredible|amazing|huge|finally|record|first time|shock(ed|ing)?|what\?!)\b|!!|невероят|не верю|впервые/i,
};
/** The feeling of a post from its words, cheaply: 'sad', 'angry', 'haha', 'wow' or '' when none stands out. */
export function moodOf(text) {
    const t = String(text || '');
    for (const m of ['sad', 'angry', 'haha', 'wow']) if (MOOD_WORDS[m].test(t)) return m;
    return '';
}

/**
 * How likely each reaction is, from how the person feels about the player (on the player's posts) and the post's mood.
 * Friends lean to love and like, people who dislike the player to haha and angry; a sad post gets sad, and nobody but
 * someone who dislikes the player laughs at it.
 */
export function reactionWeights({ mine = false, friend = false, foe = false, mood = '' }) {
    let w = mine && foe ? { like: 0, love: 0, haha: 4, wow: 1, sad: 0, angry: 3 }
        : mine && friend ? { like: 3, love: 5, haha: 1, wow: 1, sad: 0, angry: 0 }
            : { like: 5, love: 1.5, haha: 1, wow: 1, sad: 0, angry: 0 };
    w = { ...w };
    if (mood === 'sad') { w.sad += foe && mine ? 0 : 7; if (!(foe && mine)) { w.haha = 0; w.angry = 0; } w.like *= 0.5; }
    if (mood === 'angry') { w.angry += foe && mine ? 0 : 3; if (!(foe && mine)) w.like += 1; }
    if (mood === 'haha') w.haha += 4;
    if (mood === 'wow') w.wow += 4;
    return w;
}

const pickWeighted = (weights, rand) => {
    const list = Object.entries(weights).filter(([, v]) => v > 0);
    let roll = rand() * list.reduce((a, [, v]) => a + v, 0);
    for (const [k, v] of list) { roll -= v; if (roll <= 0) return k; }
    return list.length ? list[list.length - 1][0] : 'like';
};

/**
 * One reaction, picked by simple rules, or null. Somebody online who can see the post (not its writer, not muted)
 * reacts to it once. Friends of the player (a good circle), saved contacts and people of the writer's faction react
 * more often; which reaction follows reactionWeights.
 * @param {{ posts: object[], people: { name: string, online: boolean, muted?: boolean, saved?: boolean, friend?: boolean, foe?: boolean }[],
 *   player: string, factionOf: (n: string) => string, chat?: string, cfg?: object, nowMs?: number, rand?: () => number }} o
 * @returns {{ type: string, postId: string, by: string } | null}
 */
export function quickAction({ posts, people, player, factionOf, chat = '', cfg, nowMs = Date.now(), rand = Math.random }) {
    const c = buzzSettings(cfg);
    if (!c.on || !c.likes) return null;
    if (rand() >= QUICK_CHANCE) return null;
    const fresh = posts.filter(p => (!p.chat || !chat || p.chat === chat) && nowMs - p.ts >= QUICK_MIN_AGE_MS && nowMs - p.ts <= QUICK_HOURS * 3600000);
    const options = [];
    for (const p of fresh) {
        const mine = p.by === player;
        const done = p.reactions || {};
        for (const who of people) {
            if (!who.online || who.muted || who.name === p.by || who.name === player || done[who.name]) continue;
            let w = 1;
            if (mine) w *= who.friend ? 4 : who.saved ? 2 : who.foe ? 0.7 : 1;
            else if (factionOf(who.name) && factionOf(who.name) === factionOf(p.by)) w *= 2;
            if (who.saved) w *= 1.5;
            w *= 1 + Math.max(0, 1 - (nowMs - p.ts) / (QUICK_HOURS * 3600000));   // newer posts first
            options.push({ p, who, w });
        }
    }
    if (!options.length) return null;
    let roll = rand() * options.reduce((a, o) => a + o.w, 0);
    const pick = options.find(o => (roll -= o.w) <= 0) || options[options.length - 1];
    const mine = pick.p.by === player;
    const type = pickWeighted(reactionWeights({ mine, friend: mine && pick.who.friend, foe: mine && pick.who.foe, mood: moodOf(pick.p.text) }), rand);
    return { type, postId: pick.p.id, by: pick.who.name };
}

/** Puts a reaction on its post, once per person. Returns the post, or null when it is gone. */
export function applyQuick(store, a) {
    const p = store.posts.find(x => x.id === a?.postId);
    if (!p || !a.by || !REACTIONS.includes(a.type)) return null;
    p.reactions = { ...(p.reactions || {}) };
    if (!p.reactions[a.by]) p.reactions[a.by] = a.type;
    return p;
}

export const BUZZ_SYSTEM = 'You write posts for Buzz, a social app on the phones of the characters in a roleplay story. '
    + 'Each person writes in their own voice, as a real person posts: short, casual, sometimes funny, sometimes upset, with opinions, in-jokes and gossip. '
    + 'They talk about what happened in the story only as they know it, the way people talk about things, never like a news report or a list of events, '
    + 'and they never mention anything they would not know. Nobody narrates, and nobody writes stage directions, hashtags or emoji walls.';

/**
 * The request for a batch of posts.
 * @param {{ posters: { name: string, card: string, story: string, pics: string[] }[], recent?: { by: string, text: string }[],
 *   others?: string[], player?: string, why?: string, replies?: boolean, lang?: string, photos?: number, earlier?: string }} o   photos: how many posts may come with a life photo; earlier: older posts that may matter (src/vectors.js)
 */
export function postPrompt({ posters, recent = [], others = [], player = 'the player', why = 'events', replies = true, lang = 'English', photos = 0, earlier = '' }) {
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
    return `${people}${earlier ? `\n\n${earlier}` : ''}${feed}\n\n[Write Buzz posts now, in ${lang}. ${rule} ${player} is the player: people may mention or tag them, but never write as them.\n`
        + `Format, nothing else: each post on its own line as "@Name: the post", one to three sentences. To post a picture, end the post with its tag, like [pic 2].${lifeBuzzRule(photos)}${replyRule}]`;
}

const NAME_LINE = /^\s*(>\s*)?@?\s*([^:\n]{1,80}?)\s*:\s*(.+)$/;
const cleanText = (t) => str(str(takePhotoTag(String(t).replace(/\[pic\s*\d+\]/gi, '')).text).replace(/^["“]|["”]$/g, ''));

/**
 * Reads a batch of posts. Lines from anyone but the posters (and, for replies, the allowed people) are dropped, as are
 * a second post from the same person and replies with no post above them.
 * @param {string} text
 * @param {string[]} posters
 * @param {{ others?: string[], picCount?: (name: string) => number }} o
 * @returns {{ by: string, text: string, pic: number, shot: string, replies: { by: string, text: string }[] }[]}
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
        const pic = n >= 1 && n <= picCount(who) ? n - 1 : -1;
        out.push({ by: who, text: words, pic, shot: pic < 0 ? takePhotoTag(m[3]).shot : '', replies: [] });
    }
    return out;
}

/**
 * The request for replies under one post, after the player replied or posted.
 * @param {{ post: { by: string, text: string, picText?: string, replies: { by: string, text: string }[] }, from: string[],
 *   cards: string, player: string, lang?: string, knows?: { name: string, story: string }[], story?: string, earlier?: string }} o
 *   knows: what each of them knows of the story, theirs alone; story: its last lines, for everybody; earlier: older posts that may matter
 */
export function replyPrompt({ post: p, from, cards, player, lang = 'English', seen = false, knows = [], story = '', earlier = '' }) {
    const pic = p.pic || p.picText ? ` [picture${p.picText ? `: ${p.picText}` : ''}]` : '';
    const thread = [`@${p.by}: ${p.text}${pic}`, ...p.replies.map(r => `> @${r.by}: ${r.text}`)].join('\n');
    const look = !pic ? ''
        : seen ? ' The post\'s picture is attached to this request and you can see it: react to what is actually in it where that fits, with a specific detail.'
            : ' The post has a picture, described in brackets: react to it where that fits.';
    const mine = knows.filter(k => k.story).map(k => `What ${k.name} knows of the story lately:\n${k.story}`);
    const about = [cards, ...mine, story ? `The story lately:\n${story}` : '', earlier].filter(Boolean).join('\n\n');
    const rule = !mine.length ? '' : from.length > 1 ? ' Each knows only what stands under their own name: nobody uses or hints at what only another of them knows.' : ` ${from[0]} uses only what ${from[0]} knows.`;
    return `${about}\n\nA post on Buzz and its replies so far:\n${thread}\n\n[Write the next replies now, in ${lang}: 1 or 2 short replies, each on its own line, starting with who is replying: ${from.map(n => `"> @${n}: "`).join(' or ')}. `
        + `They may only come from: ${from.join(', ')}. Answer what ${player} wrote last, in character.${rule}${look} ${player} does not reply here: no line starts with "> @${player}:".]`;
}

/** Characters of the story one reply request carries, shared by everybody who answers in it. */
export const REPLY_STORY = 3000;
/** A person's part of it: the newest lines, whole ones where there are any. */
export function storyShare(text, people, room = REPLY_STORY) {
    const max = Math.floor(room / Math.max(1, people));
    const t = String(text || '');
    if (t.length <= max) return t;
    const cut = t.slice(-max); const at = cut.indexOf('\n');
    return at >= 0 && at < cut.length - 1 ? cut.slice(at + 1) : cut;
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

/**
 * Who answers the player's own post: anybody online. The first is somebody who knows the player, when there is one,
 * the second is any of the others, a stranger included.
 */
export function pickAnswerers(names, knows, rand = Math.random) {
    const first = pickPosters(names.filter(knows), 1, rand);
    return [...first, ...pickPosters(names.filter(n => !first.includes(n)), 2 - first.length, rand)];
}

/** A post as it is shown: without the replies and reactions of people who are not to be seen. The stored post is left whole. */
export function visiblePost(p, sees) {
    return { ...p, replies: p.replies.filter(r => sees(r.by)), reactions: Object.fromEntries(Object.entries(p.reactions || {}).filter(([n]) => sees(n))) };
}

/* ---- the home page: only people really on the phone and posts really made ---- */

/** Who is online now, the people followed first, then by name. */
export function peopleOnline(names, { online, follows, max = 20 }) {
    return names.filter(online).sort((a, b) => (follows(b) - follows(a)) || a.localeCompare(b)).slice(0, max);
}
/** People not followed: who shares a circle with the player first, then who has posted, then who is online, then by name. */
export function whoToFollow(names, { online, follows, posts = [], circle = () => '', max = 4 }) {
    const wrote = new Set(posts.map(p => p.by));
    const rank = (n) => (circle(n) ? 4 : 0) + (wrote.has(n) ? 2 : 0) + (online(n) ? 1 : 0);
    return names.filter(n => !follows(n)).sort((a, b) => rank(b) - rank(a) || a.localeCompare(b)).slice(0, max);
}
/** The post with the most reactions, once there are enough posts to choose from (4) and it has at least 2; null otherwise. */
export function mostReacted(posts) {
    if (posts.length < 4) return null;
    const best = posts.reduce((a, p) => (reactionCounts(p).total > reactionCounts(a).total ? p : a));
    return reactionCounts(best).total >= 2 ? best : null;
}

/** A new post id. */
export const newPostId = (now = Date.now(), rand = Math.random) => `b${now.toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;

/**
 * The posts to keep, newest first: the newest MAX_POSTS of other people's, and besides them the player's own newest
 * MAX_OWN, so posts by people in the story never push out what the player wrote. The order is kept.
 * @param {(p: object) => boolean} [own] whether a post is the player's; by default, the ones marked with their persona
 */
export function keepPosts(posts, own = (p) => Boolean(p.pk)) {
    let mine = 0; let others = 0;
    return posts.filter(p => (own(p) ? ++mine <= MAX_OWN : ++others <= MAX_POSTS));
}

/**
 * The player's posts and replies, found again (fork): marked with their persona (key) when they are theirs by name and
 * not marked yet, and renamed to their name now when the persona they were written with has a new name.
 * Changes the posts in place. Returns whether anything changed, so it can be saved.
 */
export function claimOwn(posts, { key, name }) {
    if (!key || !name) return false;
    let changed = false;
    const claim = (x) => {
        if (x.pk === key && x.by !== name) { x.by = name; changed = true; }
        else if (!x.pk && x.by === name) { x.pk = key; changed = true; }
    };
    for (const p of posts) { claim(p); for (const r of p.replies || []) claim(r); }
    return changed;
}

/** Puts new posts on top and keeps the newest (keepPosts). */
export function addPosts(store, list) {
    store.posts = keepPosts([...list, ...store.posts]);
    store.unseen = Math.min(999, (store.unseen || 0) + list.length);
    return store;
}
