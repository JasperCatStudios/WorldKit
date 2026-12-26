import { matchPref, normKey, normalizePrefs } from './likes-core.js';

/**
 * Tea Time (fork): what a tea and the thing brought are worth to a guest, what has been learned of their tastes in this chat, and
 * the teas and snacks there are to choose from. How a session is played and graded is in activity-host-core.js.
 *
 * Everything is decided here from the guest's likes and dislikes; the model decides no number. Every function that needs chance
 * takes an injected `rng`, and every function returns new data.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/* ------------------------------------------------------------------ tea and the thing brought */

/** The tea's score: a liked tea +2, a disliked tea -1, otherwise 0. */
export function scoreTea(teaName, prefs) {
    const m = matchPref(prefs, 'tea', teaName);
    return m === 'like' ? 2 : m === 'dislike' ? -1 : 0;
}

/**
 * The score for what the player brought: liked +2, disliked -2, anything else +1 (the effort counts), nothing 0.
 * With no `kind` it is looked up as a gift and as food (a baked treat is both); a like in either wins.
 * @param {{ kind?: 'gift'|'food'|null, name?: string } | null} bring
 * @returns {number}
 */
export function scoreBring(bring, prefs) {
    const name = text(bring?.name, 60);
    if (!name) return 0;
    const cats = bring.kind === 'gift' || bring.kind === 'food' ? [bring.kind] : ['gift', 'food'];
    const found = cats.map(c => matchPref(prefs, c, name));
    if (found.includes('like')) return 2;
    if (found.includes('dislike')) return -2;
    return 1;
}

/**
 * The tea list for the picker, each with a mark only when the guest's taste for it is already known.
 * @param {string[]} teas tea names
 * @param {{ cat: string, value: string, side: 'likes'|'dislikes' }[]} known what has been learned in this chat
 * @returns {{ name: string, mark: 'like'|'dislike'|null }[]}
 */
export function teaMenu(teas, known = []) {
    return (teas || []).map(name => {
        const hit = (known || []).find(k => k.cat === 'tea' && normKey(k.value) === normKey(name));
        return { name, mark: hit ? (hit.side === 'likes' ? 'like' : 'dislike') : null };
    });
}

/* ------------------------------------------------------------------ known so far */

const sideOf = (m) => (m === 'like' ? 'likes' : 'dislikes');

/**
 * What the choices already made reveal: the tea, and the thing brought (as a gift or as food).
 * @returns {{ cat: string, value: string, side: 'likes'|'dislikes' }[]}
 */
export function knownFrom(state, prefs) {
    const out = [];
    const add = (cat, value, m) => {
        if (!m || !value) return;
        if (!out.some(k => k.cat === cat && normKey(k.value) === normKey(value))) out.push({ cat, value, side: sideOf(m) });
    };
    const tea = text(state?.tea, 60);
    if (tea) add('tea', tea, matchPref(prefs, 'tea', tea));
    const name = text(state?.bring?.name, 60);
    if (name) {
        const cats = state.bring.kind === 'gift' || state.bring.kind === 'food' ? [state.bring.kind] : ['gift', 'food'];
        for (const c of cats) add(c, name, matchPref(prefs, c, name));
    }
    return out;
}

/** The per-chat record of what has been learned, repaired: { [guest]: [{ cat, value, side }] }. */
export function normalizeKnownStore(raw) {
    const out = {};
    for (const [guest, list] of Object.entries(obj(raw))) {
        const name = text(guest, 80);
        if (!name) continue;
        const seen = new Set();
        const clean = [];
        for (const k of Array.isArray(list) ? list : []) {
            const cat = ['tea', 'food', 'gift', 'activity'].includes(k?.cat) ? k.cat : '';
            const value = text(k?.value, 60);
            const side = k?.side === 'dislikes' ? 'dislikes' : k?.side === 'likes' ? 'likes' : '';
            const key = `${cat}:${normKey(value)}`;
            if (!cat || !value || !side || seen.has(key)) continue;
            seen.add(key);
            clean.push({ cat, value, side });
        }
        if (clean.length) out[name] = clean.slice(0, 200);
    }
    return out;
}

/** Adds entries to one guest's record without duplicates. Returns { store, added }. */
export function mergeKnown(store, guest, entries) {
    const next = normalizeKnownStore(store);
    const name = Object.keys(next).find(n => n.toLowerCase() === String(guest).trim().toLowerCase()) || text(guest, 80);
    const list = [...(next[name] || [])];
    const added = [];
    for (const e of normalizeKnownStore({ [name]: entries })[name] || []) {
        if (!list.some(k => k.cat === e.cat && normKey(k.value) === normKey(e.value))) { list.push(e); added.push(e); }
    }
    if (list.length) next[name] = list.slice(0, 200);
    return { store: next, added };
}

/** "likes jasmine, dislikes smoked fish", or '' when nothing is known. */
export function knownLine(entries) {
    const list = entries || [];
    const part = (side) => list.filter(k => k.side === side).map(k => k.value);
    const likes = part('likes');
    const dislikes = part('dislikes');
    return [likes.length ? `likes ${likes.join(', ')}` : '', dislikes.length ? `dislikes ${dislikes.join(', ')}` : ''].filter(Boolean).join(', ');
}

/* ------------------------------------------------------------------ canned lines */

/** Canned reaction lines per reaction word. */
export const NEUTRAL_LINES = Object.freeze({
    delighted: ['That made my day.', 'I could listen to that all afternoon.', 'Now that is just what I hoped to hear.'],
    pleased: ['That is kind of you.', 'I like that.', 'Mm, that is nice to hear.'],
    neutral: ['I see.', 'Is that so.', 'Hm. Go on.'],
    uneasy: ['Ah. That is a little awkward.', 'Perhaps we can talk of something else.', 'Hm. I am not sure what to say to that.'],
    displeased: ['That was not kind.', 'I would rather not hear that.', 'Let us leave it there.'],
});

const shuffle = (list, rng) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
};

/* ------------------------------------------------------------------ the tea list */

/**
 * The teas to choose from: the item database's teas, plus every tea any character in the cast likes or dislikes, so
 * nobody's favourite is missing. It is the same list for every guest (it does not show whom a tea suits). Only when
 * there are none at all does the preset's short built-in list stand in.
 * @param {string[]} dbNames teas from the item database
 * @param {object[]} prefsList every card's prefs
 * @param {string[]} [fallback]
 * @returns {string[]} sorted, no duplicates (case, spaces and punctuation ignored)
 */
export function teaPool(dbNames, prefsList, fallback = []) {
    const seen = new Map();
    const add = (name) => {
        const n = text(name, 60);
        const key = normKey(n);
        if (n && key && !seen.has(key)) seen.set(key, n);
    };
    for (const n of dbNames || []) add(n);
    for (const raw of prefsList || []) {
        const p = normalizePrefs(raw);
        for (const side of ['likes', 'dislikes']) for (const n of p[side].tea) add(n);
    }
    if (!seen.size) for (const n of fallback || []) add(n);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * A random handful from a pool, for the tea table. One entry the guest likes (in this category) is always among them when
 * they like any in the pool, so a good choice is always possible; nothing says which one it is, and the rest are drawn from
 * the whole pool, disliked ones included. A pool no bigger than `count` is shown whole, shuffled.
 * @param {string[]} pool
 * @param {object} prefs the guest's prefs
 * @param {'tea'|'food'|'gift'} category which of their lists decides "liked"
 * @param {{ count?: number, rng?: () => number }} [opts]
 * @returns {string[]}
 */
export function choicesFrom(pool, prefs, category, { count = 8, rng = Math.random } = {}) {
    const all = [...new Set((pool || []).map(n => text(n, 60)).filter(Boolean))];
    const n = Math.max(1, Math.floor(Number(count)) || 8);
    if (all.length <= n) return shuffle(all, rng);
    const liked = all.filter(name => matchPref(prefs, category, name) === 'like');
    const must = liked.length ? [liked[Math.floor(rng() * liked.length) % liked.length]] : [];
    const rest = shuffle(all.filter(name => !must.includes(name)), rng);
    return shuffle([...must, ...rest.slice(0, n - must.length)], rng);
}

/** A random handful of teas (see choicesFrom). */
export const teaChoices = (pool, prefs, opts) => choicesFrom(pool, prefs, 'tea', opts);

/** A random handful of snacks (see choicesFrom); the default is 4. */
export const snackChoices = (pool, prefs, { count = 4, rng = Math.random } = {}) => choicesFrom(pool, prefs, 'food', { count, rng });

/**
 * The snacks to choose from: the preset's own tea-time snacks, plus every food any character in the cast likes or dislikes,
 * so nobody's favourite is missing. The same pool for every guest.
 * @param {object[]} prefsList every card's prefs
 * @param {string[]} [builtIn] the preset's snacks
 * @returns {string[]} sorted, no duplicates
 */
export function snackPool(prefsList, builtIn = []) {
    const seen = new Map();
    const add = (name) => {
        const n = text(name, 60);
        const key = normKey(n);
        if (n && key && !seen.has(key)) seen.set(key, n);
    };
    for (const n of builtIn || []) add(n);
    for (const raw of prefsList || []) {
        const p = normalizePrefs(raw);
        for (const side of ['likes', 'dislikes']) for (const n of p[side].food) add(n);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/* ------------------------------------------------------------------ what each one looks like on the table */

/** The pictures there are: eight cups of tea and ten snacks (art/activities/tea in the Content pack). */
export const TEA_SPRITES = Object.freeze(['berry', 'citrus', 'flower', 'herb', 'spice', 'apple', 'black', 'leaf']);
export const SNACK_SPRITES = Object.freeze(['shortcake', 'macarons', 'cookies', 'tart', 'scone', 'honeycake', 'sandwiches', 'cheese', 'pastry', 'skewer']);

// The first rule that matches wins, so the more particular words come first.
const TEA_RULES = [
    // Japanese teas and sweets first, so they get the closest picture there is instead of an arbitrary one.
    ['leaf', /sencha|gyokuro|bancha|kukicha|shincha/], ['herb', /genmaicha|matcha|sobacha|buckwheat|kabusecha/],
    ['black', /hojicha|houjicha|roasted/], ['spice', /mugicha|barley|umecha|kombu/],
    ['apple', /apple|pear|quince/], ['berry', /berr|cherry|currant|pomegranate|plum/], ['citrus', /lemon|orange|citrus|lime|fruit|peach|mango|honey/],
    ['flower', /rose|lavender|flower|floral|blossom|violet|petal|jasmine|chamomile|lily|moon/], ['herb', /mint|herb|basil|sage|thyme|pine|needle|green/],
    ['spice', /ginger|cinnamon|spice|chai|clove|pepper|cardamom|almond|nut|vanilla/], ['black', /black|dark|bitter|strong|smok|coffee|cocoa|roast|malt/],
    ['leaf', /leaf|leaves|plain|tea of/],
];
const SNACK_RULES = [
    ['skewer', /dango|yakitori|tsukune|kushi/], ['macarons', /mochi|daifuku|wagashi|nerikiri|botamochi/],
    ['pastry', /taiyaki|imagawayaki|dorayaki|bean bun|anpan|melonpan/], ['cookies', /senbei|arare|rice cracker/],
    ['honeycake', /castella|kasutera/], ['tart', /anmitsu|mitarashi|yokan|jelly/], ['sandwiches', /onigiri|musubi|sushi|inari/],
    ['shortcake', /matcha cake|roll cake/],
    ['honeycake', /honey/], ['macarons', /macaron|candy|sweets|sugar|confection|chocolate/], ['shortcake', /shortcake|strawberr|cake|sponge|gateau/],
    ['cookies', /cookie|biscuit|cracker|shortbread|wafer/], ['tart', /tart|pie|berry|berries|fruit/], ['scone', /scone|jam|cream|muffin|crumpet/],
    ['sandwiches', /sandwich|salad|vegetable|produce|cucumber|toast/], ['cheese', /cheese|dairy|grape|butter/],
    ['pastry', /pastry|baked|bun|roll|bread|dough|croissant|danish|treat/], ['skewer', /meat|jerky|smok|sausage|skewer|fish|ham|bacon/],
];

/** A steady pick from a list for a name no rule knows (the same name always looks the same). */
function steady(list, name) {
    let h = 0;
    for (const ch of normKey(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return list[h % list.length];
}

const pick = (rules, list, name) => {
    const n = String(name ?? '').toLowerCase();
    const hit = rules.find(([, re]) => re.test(n));
    return hit ? hit[0] : steady(list, name);
};

/** The picture for a tea, by what it is called. Always one of TEA_SPRITES. */
export const teaSprite = (name) => pick(TEA_RULES, TEA_SPRITES, name);

/** The picture for a snack, by what it is called. Always one of SNACK_SPRITES. */
export const snackSprite = (name) => pick(SNACK_RULES, SNACK_SPRITES, name);
