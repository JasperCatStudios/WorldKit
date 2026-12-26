/**
 * Likes and dislikes on a character card (fork): the data, without the I/O.
 *
 * Shape, on the card as `prefs`:
 *   { version: 1,
 *     likes:    { tea:[], food:[], activity:[], gift:[] },
 *     dislikes: { tea:[], food:[], activity:[], gift:[] },
 *     favoriteMeal: '', feedback: {}, note: '' }
 * Older cards and files may also hold a `topic` list. It is no longer used: it is dropped when the card is read.
 * Values are short strings (PREF_MAX_CHARS), at most PREF_MAX_PER_LIST per list, compared without
 * regard to case, spaces or dashes. A card with no `prefs` field means "nothing set"; nothing here
 * adds the field to a card just by reading it.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

export const PREF_CATEGORIES = Object.freeze(['tea', 'food', 'activity', 'gift']);
export const PREF_LABELS = Object.freeze({ tea: 'Teas', food: 'Foods', activity: 'Activities', gift: 'Gifts' });
export const PREF_SIDES = Object.freeze(['likes', 'dislikes']);
/** As long as an item's name in the Item Database can be. */
export const PREF_MAX_CHARS = 60;
export const PREF_MAX_PER_LIST = 40;
export const PREF_NOTE_MAX = 300;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, PREF_MAX_CHARS);

/** The key two spellings of one thing share: lower case, no punctuation or spaces. */
export const normKey = (v) => String(v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/* ------------------------------------------------------------------ how a character takes feedback */

/** The four ways to answer someone's work, as the crafting help offers them. */
export const FEEDBACK_KEYS = Object.freeze(['praise', 'critique', 'empathize', 'silence']);
export const FEEDBACK_LABELS = Object.freeze({ praise: 'Praise', critique: 'Critique', empathize: 'Empathy or pity', silence: 'Saying nothing' });

/**
 * Ready-made styles to start from. Each says which answers the character likes ('like') or dislikes ('dislike'); anything not named is
 * neutral, which means the answer counts the way the moment calls for.
 */
export const FEEDBACK_STYLES = Object.freeze({
    balanced: { label: 'Balanced (no strong feelings)', taste: {} },
    proud: { label: 'Proud: wants critique or nothing, hates pity', taste: { critique: 'like', silence: 'like', empathize: 'dislike' } },
    driven: { label: 'Driven: wants honest critique', taste: { critique: 'like', praise: 'dislike' } },
    gentle: { label: 'Gentle: likes praise and kindness, dislikes harshness', taste: { praise: 'like', empathize: 'like', critique: 'dislike' } },
    insecure: { label: 'Needs reassurance: likes praise and comfort', taste: { praise: 'like', empathize: 'like', silence: 'dislike' } },
    independent: { label: 'Independent: prefers to be left alone', taste: { silence: 'like', praise: 'dislike', empathize: 'dislike' } },
});

/** The feedback tastes repaired: only known answers, only 'like' or 'dislike'. */
export function normalizeFeedback(raw) {
    const r = obj(raw);
    const out = {};
    for (const k of FEEDBACK_KEYS) if (r[k] === 'like' || r[k] === 'dislike') out[k] = r[k];
    return out;
}

/** One taste: 'like', 'dislike' or '' (neutral). */
export const feedbackTaste = (raw, key) => normalizeFeedback(obj(raw).feedback)[key] || '';

/** Sets one taste ('' clears it). Returns new prefs. */
export function setFeedbackTaste(raw, key, taste) {
    const prefs = normalizePrefs(raw);
    if (!FEEDBACK_KEYS.includes(key)) return prefs;
    const fb = { ...prefs.feedback };
    if (taste === 'like' || taste === 'dislike') fb[key] = taste; else delete fb[key];
    prefs.feedback = fb;
    return prefs;
}

/** Applies a ready-made style (all four tastes at once). An unknown id changes nothing. */
export function applyFeedbackStyle(raw, styleId) {
    const prefs = normalizePrefs(raw);
    const style = FEEDBACK_STYLES[styleId];
    if (!style) return prefs;
    prefs.feedback = normalizeFeedback(style.taste);
    return prefs;
}

/** The id of the ready-made style these tastes match exactly, or '' when custom. */
export function feedbackStyleOf(raw) {
    const fb = normalizeFeedback(obj(raw).feedback);
    const key = (o) => JSON.stringify(FEEDBACK_KEYS.map(k => o[k] || ''));
    return Object.entries(FEEDBACK_STYLES).find(([, s]) => key(normalizeFeedback(s.taste)) === key(fb))?.[0] || '';
}

const emptySide = () => Object.fromEntries(PREF_CATEGORIES.map(c => [c, []]));

export function emptyPrefs() {
    return { version: 1, likes: emptySide(), dislikes: emptySide(), favoriteMeal: '', feedback: {}, note: '' };
}

function normalizeSide(raw) {
    const r = obj(raw);
    const out = emptySide();
    for (const c of PREF_CATEGORIES) {
        const seen = new Set();
        for (const v of Array.isArray(r[c]) ? r[c] : []) {
            const s = clean(v);
            const k = normKey(s);
            if (!s || !k || seen.has(k)) continue;
            seen.add(k);
            out[c].push(s);
            if (out[c].length >= PREF_MAX_PER_LIST) break;
        }
    }
    return out;
}

/**
 * Repairs whatever is there. A value that is in both a like list and a dislike list stays a like:
 * a character cannot both love and hate the same thing, and the like was the one written to be kept.
 */
export function normalizePrefs(raw) {
    const r = obj(raw);
    const likes = normalizeSide(r.likes);
    const dislikes = normalizeSide(r.dislikes);
    for (const c of PREF_CATEGORIES) {
        const liked = new Set(likes[c].map(normKey));
        dislikes[c] = dislikes[c].filter(v => !liked.has(normKey(v)));
    }
    return { version: 1, likes, dislikes, favoriteMeal: clean(r.favoriteMeal), feedback: normalizeFeedback(r.feedback), note: String(r.note ?? '').replace(/\s+/g, ' ').trim().slice(0, PREF_NOTE_MAX) };
}

/** Whether there is anything worth keeping or sending. */
export function hasPrefs(raw) {
    const p = normalizePrefs(raw);
    return Boolean(p.note) || Boolean(p.favoriteMeal) || Object.keys(p.feedback).length > 0 || PREF_CATEGORIES.some(c => p.likes[c].length || p.dislikes[c].length);
}

/**
 * Adds one value. Returns the new prefs, and whether it changed. A value already on the other
 * side moves over (so saying "likes jasmine" after "dislikes jasmine" is a change of mind).
 * @returns {{ prefs: object, changed: boolean, reason?: string }}
 */
export function addPref(raw, side, category, value) {
    const prefs = normalizePrefs(raw);
    if (!PREF_SIDES.includes(side) || !PREF_CATEGORIES.includes(category)) return { prefs, changed: false, reason: 'Unknown list.' };
    const text = clean(value);
    const key = normKey(text);
    if (!text || !key) return { prefs, changed: false, reason: 'Nothing to add.' };
    const other = side === 'likes' ? 'dislikes' : 'likes';
    const had = prefs[other][category].length;
    prefs[other][category] = prefs[other][category].filter(v => normKey(v) !== key);
    const moved = prefs[other][category].length !== had;
    if (prefs[side][category].some(v => normKey(v) === key)) return { prefs, changed: moved };
    if (prefs[side][category].length >= PREF_MAX_PER_LIST) return { prefs, changed: moved, reason: `At most ${PREF_MAX_PER_LIST} per list.` };
    prefs[side][category].push(text);
    return { prefs, changed: true };
}

/** Removes one value from a list. */
export function removePref(raw, side, category, value) {
    const prefs = normalizePrefs(raw);
    if (!PREF_SIDES.includes(side) || !PREF_CATEGORIES.includes(category)) return { prefs, changed: false };
    const key = normKey(value);
    const before = prefs[side][category].length;
    prefs[side][category] = prefs[side][category].filter(v => normKey(v) !== key);
    return { prefs, changed: prefs[side][category].length !== before };
}

/** The character's favourite meal (one dish name; empty clears it). */
export function setFavoriteMeal(raw, text) {
    const prefs = normalizePrefs(raw);
    prefs.favoriteMeal = clean(text);
    return prefs;
}

/** Whether a dish is this character's favourite meal: the same name, or one containing the other as whole words. */
export function isFavoriteMeal(raw, dish) {
    const fav = normalizePrefs(raw).favoriteMeal;
    const key = normKey(dish);
    if (!fav || !key) return false;
    if (normKey(fav) === key) return true;
    const words = (v) => ` ${String(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    return words(dish).includes(words(fav)) || words(fav).includes(words(dish));
}

/** The free-text note. */
export function setNote(raw, text) {
    const prefs = normalizePrefs(raw);
    prefs.note = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, PREF_NOTE_MAX);
    return prefs;
}

/**
 * Whether a value is liked, disliked, or neither, in one category. Whole values match without
 * regard to case or spacing; a value also matches when it contains a listed one as whole words
 * ("iced jasmine tea" matches the like "jasmine").
 * @returns {'like'|'dislike'|null}
 */
export function matchPref(raw, category, value) {
    const prefs = normalizePrefs(raw);
    if (!PREF_CATEGORIES.includes(category)) return null;
    const key = normKey(value);
    if (!key) return null;
    const words = ` ${String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    const hit = (list) => list.some(v => {
        const k = normKey(v);
        if (k === key) return true;
        const w = ` ${String(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
        return w.trim() !== '' && words.includes(w);
    });
    // The like wins a tie, as in normalizePrefs.
    if (hit(prefs.likes[category])) return 'like';
    if (hit(prefs.dislikes[category])) return 'dislike';
    return null;
}

const join = (list) => list.join(', ');

/** How many of each kind the story, the phone and Buzz are told, so a long list does not fill the prompt. */
export const PROMPT_PER_KIND = 6;

/**
 * The prompt line: "Likes: jasmine tea, fishing. Dislikes: bitter tea, crowds. Note: ...". Empty
 * when there is nothing. Categories are not named: the values say what they are.
 * @param {object} raw
 * @param {{ perKind?: number }} [opts] at most this many of each kind on each side, the first ones
 */
export function likesPromptText(raw, { perKind = PREF_MAX_PER_LIST } = {}) {
    const p = normalizePrefs(raw);
    const flat = (side) => PREF_CATEGORIES.flatMap(c => p[side][c].slice(0, perKind));
    const parts = [];
    const likes = flat('likes');
    const dislikes = flat('dislikes');
    if (likes.length) parts.push(`Likes: ${join(likes)}.`);
    if (dislikes.length) parts.push(`Dislikes: ${join(dislikes)}.`);
    if (p.favoriteMeal) parts.push(`Favourite meal: ${p.favoriteMeal}.`);
    const liked = FEEDBACK_KEYS.filter(k => p.feedback[k] === 'like').map(k => FEEDBACK_LABELS[k].toLowerCase());
    const disliked = FEEDBACK_KEYS.filter(k => p.feedback[k] === 'dislike').map(k => FEEDBACK_LABELS[k].toLowerCase());
    if (liked.length) parts.push(`Responds well to: ${join(liked)}.`);
    if (disliked.length) parts.push(`Dislikes being met with: ${join(disliked)}.`);
    if (p.note) parts.push(`Note: ${p.note}`);
    return parts.join(' ');
}

/** What the story model is told to do with them. */
export const LIKES_INSTRUCTION = 'Tastes of the characters here. Let them show in how they act and react when they fit; never list them.';

/**
 * The block for the main story: one line for each person who has something set, each person once. Empty, with no heading,
 * when nobody has.
 * @param {{ id?: string, name: string, prefs?: object }[]} people
 */
export function likesStoryBlock(people) {
    const seen = new Set();
    const lines = [];
    for (const c of people || []) {
        const key = String(c?.id || c?.name || '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const text = likesPromptText(c.prefs, { perKind: PROMPT_PER_KIND });
        if (text) lines.push(`- ${c.name}: ${text}`);
    }
    return lines.length ? `[${LIKES_INSTRUCTION}\n${lines.join('\n')}]` : '';
}

/** The line that goes with a character's description on the phone and on Buzz, or ''. */
export function likesCardLine(name, prefs) {
    const text = likesPromptText(prefs, { perKind: PROMPT_PER_KIND });
    return text ? `${name}'s tastes (show them only when they fit; never list them): ${text}` : '';
}

/* ------------------------------------------------------------------ where they are sent */

export const LIKES_POSITIONS = Object.freeze({ prompt: 'After the main prompt', before: 'Before the main prompt', chat: 'In the chat, some messages back' });
export const LIKES_ROLES = Object.freeze({ system: 'System', user: 'User', assistant: 'Assistant' });

/** The settings repaired: everything on, in the chat 4 messages back, unless said otherwise. */
export function normalizeLikesSettings(raw) {
    const r = obj(raw);
    const depth = Math.round(Number(r.depth ?? 4));
    return {
        enabled: r.enabled !== false,
        story: r.story !== false,
        phone: r.phone !== false,
        buzz: r.buzz !== false,
        position: Object.hasOwn(LIKES_POSITIONS, r.position) ? r.position : 'chat',
        depth: Number.isFinite(depth) ? Math.max(0, Math.min(50, depth)) : 4,
        role: Object.hasOwn(LIKES_ROLES, r.role) ? r.role : 'system',
    };
}

/* ------------------------------------------------------------------ suggestions */

/** How many names of each kind the request lists. */
const REQUEST_CHOICES = 80;

export const PREFS_SYSTEM = 'You read a character description and list what the character likes and dislikes. Answer with one JSON object and nothing else.';

/**
 * The request for "suggest from lore". The reply is read by parsePrefSuggestion and shown as chips
 * for the user to keep or drop; nothing is applied silently. `choices` names what there is to choose from (the world's items and
 * activities), so most of what comes back can be picked as it is.
 * @param {{ choices?: Partial<Record<string, string[]>> }} [a]
 * @returns {{ system: string, user: string }}
 */
export function buildPrefsRequest({ name, profile, existing, system, choices = {} } = {}) {
    const lists = PREF_CATEGORIES.filter(c => choices[c]?.length).map(c => `- ${c}: ${choices[c].slice(0, REQUEST_CHOICES).join(', ')}`);
    const have = likesPromptText(existing);
    const lines = [
        `Character: ${name || 'Unknown'}`,
        '',
        profile ? `Description:\n${profile}` : 'Description: (none given; suggest only what a typical person of that name and manner might like.)',
        '',
        have ? `Already noted (do not repeat): ${have}` : '',
        '',
        `Suggest what ${name || 'this character'} likes and dislikes. Use these keys for each side: ${PREF_CATEGORIES.join(', ')}.`,
        lists.length ? `Use these exact names wherever one fits${choices.activity?.length ? ' (for activity, only these)' : ''}:\n${lists.join('\n')}` : '',
        `Each value is a short word or phrase (at most ${PREF_MAX_CHARS} characters). At most 5 per key; leave a key empty when the description gives no hint.`,
        'Also name their single favourite meal (one dish) as "favoriteMeal", or leave it empty.',
        'Also say how they take feedback on their work, as "feedback": for each of praise, critique, empathize (pity or comfort) and silence (being left alone), "like" if they would welcome it, "dislike" if it would annoy them, or "" if neither.',
        'Answer only with JSON of this shape: {"likes":{"tea":[],"food":[],"activity":[],"gift":[]},"dislikes":{"tea":[],"food":[],"activity":[],"gift":[]},"favoriteMeal":"","feedback":{"praise":"","critique":"","empathize":"","silence":""}}',
    ];
    return { system: system || PREFS_SYSTEM, user: lines.filter((l, i) => l || lines[i - 1]).join('\n') };
}

/**
 * Reads a reply into prefs (without a note). Tolerates a code fence or words around the JSON.
 * Returns null when no object could be read.
 */
export function parsePrefSuggestion(reply) {
    const text = String(reply ?? '');
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
        const parsed = JSON.parse(text.slice(start, end + 1));
        if (!parsed || typeof parsed !== 'object') return null;
        const p = normalizePrefs({ likes: parsed.likes, dislikes: parsed.dislikes, favoriteMeal: parsed.favoriteMeal, feedback: parsed.feedback });
        return hasPrefs(p) ? p : null;
    } catch {
        return null;
    }
}

/**
 * Adds every value of `suggested` that is not already there, keeping what is. Used for "keep all";
 * the editor adds single chips through addPref.
 */
export function mergePrefs(raw, suggested) {
    let prefs = normalizePrefs(raw);
    const s = normalizePrefs(suggested);
    if (!prefs.favoriteMeal && s.favoriteMeal) prefs.favoriteMeal = s.favoriteMeal;
    // A suggested taste fills a gap and never overrules one that is set.
    prefs.feedback = { ...s.feedback, ...prefs.feedback };
    for (const side of PREF_SIDES) {
        for (const c of PREF_CATEGORIES) {
            for (const v of s[side][c]) {
                // Never flip something the user already set: a suggestion fills gaps, it does not overrule.
                const set = prefs.likes[c].concat(prefs.dislikes[c]).some(x => normKey(x) === normKey(v));
                if (!set) prefs = addPref(prefs, side, c, v).prefs;
            }
        }
    }
    return prefs;
}

/* ------------------------------------------------------------------ character files */

/** The field a character file carries: `{ prefs }` when there is something, else `{}` (no field at all). */
export function prefsForExport(raw) {
    return hasPrefs(raw) ? { prefs: normalizePrefs(raw) } : {};
}

/**
 * What an imported record does to a card's prefs.
 * No `prefs` in the record: 'keep' (the card's own stay). A record with prefs: 'set' with the repaired value,
 * or 'clear' when the record's prefs hold nothing.
 * @returns {{ action: 'keep' } | { action: 'set', prefs: object } | { action: 'clear' }}
 */
export function prefsFromRecord(record) {
    const raw = record && typeof record === 'object' ? record.prefs : undefined;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { action: 'keep' };
    const prefs = normalizePrefs(raw);
    if (hasPrefs(prefs)) return { action: 'set', prefs };
    // An older file may hold nothing but topics, which are no longer kept: that is no reason to empty the card.
    return PREF_SIDES.some(s => obj(raw[s]).topic?.length) ? { action: 'keep' } : { action: 'clear' };
}
