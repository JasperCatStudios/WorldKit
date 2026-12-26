import { hasPrefs, PREF_CATEGORIES, PREF_SIDES, PREF_MAX_CHARS, normKey, normalizePrefs } from './likes-core.js';

/**
 * What a character's likes and dislikes can be picked from (fork): the Item Database for teas, foods, gifts and the favourite
 * meal, and the world's activities for activities. Nothing that is not in one of them is taken on: a missing item is offered to
 * the Item Database first (ui-likes-pick.js), and only then picked.
 *
 * `sources` is { items, dishes, activities, teaCategory }: the database's items ({ name, category, desc, locked }), the dishes
 * that can be cooked in this world ({ name, desc }), the activities' names, and the world's word for its tea category.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** The four pickers that choose an item. 'meal' is the favourite meal. */
export const ITEM_KINDS = Object.freeze(['tea', 'food', 'gift', 'meal']);
export const isItemKind = (kind) => ITEM_KINDS.includes(kind);

const FITS = Object.freeze({
    tea: /\b(teas?|infusions?|brews?)\b/i,
    food: /\b(foods?|dish(es)?|meals?|sweets?|cand(y|ies)|snacks?|desserts?|treats?|fish|meats?|produce|fruits?|vegetables?|bak(ed|ery|ing)|breads?|pastr(y|ies)|cheeses?|drinks?|pantry|ingredients?|rations?|provisions?)\b/i,
    gift: /\b(gifts?|flowers?|jewel(le)?ry|trinkets?|toys?|books?|keepsakes?|accessor(y|ies)|ornaments?|presents?)\b/i,
});

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Whether a category of the database is one this picker shows first. */
export function fitsKind(kind, category, { teaCategory = '' } = {}) {
    if (kind === 'tea') return (Boolean(teaCategory) && same(category, teaCategory)) || FITS.tea.test(category);
    return FITS[kind === 'meal' ? 'food' : kind]?.test(String(category ?? '')) || false;
}

/** The category a new item gets when it is added from this picker: one the database already uses when there is one. */
export function categoryFor(kind, { items = [], teaCategory = '' } = {}) {
    const want = kind === 'tea' ? [teaCategory, 'Tea'] : kind === 'gift' ? ['Gift'] : kind === 'meal' ? ['Dish', 'Meal', 'Food'] : ['Food', 'Dish', 'Meal'];
    const have = [...new Set(items.map(i => i.category))];
    for (const w of want.filter(Boolean)) { const hit = have.find(c => same(c, w)); if (hit) return hit; }
    return want.filter(Boolean)[0] === 'Dish' ? 'Food' : want.filter(Boolean)[0];
}

/** The database item with this name (case, spaces and punctuation ignored), or null. */
export function itemNamed(items, name) {
    const key = normKey(name);
    return key ? (items || []).find(i => normKey(i.name) === key) || null : null;
}

/** The world's activity with this name, or ''. */
export const activityNamed = (activities, name) => (activities || []).find(a => normKey(a) === normKey(name) && normKey(a)) || '';

/** Whether a saved value is one of those there are to pick. */
export const isKnown = (kind, name, { items = [], activities = [] } = {}) => Boolean(isItemKind(kind) ? itemNamed(items, name) : activityNamed(activities, name));

/**
 * Everything a picker can show, in order: { name, note, fits, add }. `fits` is false for items of other categories, which only
 * show when they are searched for; `add` marks a dish that can be cooked here but is not in the database yet.
 */
export function pickOptions(kind, { items = [], dishes = [], activities = [], teaCategory = '' } = {}) {
    if (!isItemKind(kind)) {
        const seen = new Set();
        return activities.filter(a => { const k = normKey(a); if (!k || seen.has(k)) return false; seen.add(k); return true; })
            .map(name => ({ name, note: '', fits: true, add: false }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    const out = [];
    const seen = new Set();
    for (const i of items) {
        const key = normKey(i?.name);
        // A thing only an exam hands out is nobody's favourite.
        if (!key || seen.has(key) || i.locked === true) continue;
        seen.add(key);
        out.push({ name: i.name, note: i.category || '', fits: fitsKind(kind, i.category, { teaCategory }), add: false });
    }
    const first = new Set(kind === 'meal' || kind === 'food' ? (dishes || []).map(d => normKey(d.name)) : []);
    for (const o of out) if (first.has(normKey(o.name))) o.fits = true;
    if (first.size) {
        for (const d of dishes) {
            const key = normKey(d?.name);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push({ name: d.name, note: 'a dish you can cook', fits: true, add: true, desc: d.desc || '' });
        }
    }
    const rank = (o) => (kind === 'meal' && first.has(normKey(o.name)) ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || a.note.localeCompare(b.note) || a.name.localeCompare(b.name));
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/** How many are drawn at once; the rest are found by typing. */
export const LIST_MAX = 200;

/**
 * The options that match what is typed, best first: names that start with it, then names with a word that does, then the rest;
 * those that fit the picker before those that do not. With nothing typed, the ones that fit.
 */
export function searchOptions(options, query, { limit = LIST_MAX } = {}) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return options.filter(o => o.fits).slice(0, limit);
    const q = words.join(' ');
    const scored = [];
    options.forEach((o, at) => {
        const name = fold(o.name);
        const text = `${name} ${fold(o.note)}`;
        if (!words.every(w => text.includes(w))) return;
        const score = name === q ? 0 : name.startsWith(q) ? 1 : ` ${name}`.includes(` ${q}`) ? 2 : words.every(w => name.includes(w)) ? 3 : 4;
        scored.push({ o, at, score: score + (o.fits || name === q ? 0 : 10) });
    });
    return scored.sort((a, b) => a.score - b.score || a.at - b.at).slice(0, limit).map(x => x.o);
}

/** The names of each kind for the "suggest from lore" request: those that fit, dishes to add included. */
export function choicesFor(sources) {
    return Object.fromEntries(PREF_CATEGORIES.map(c => [c, pickOptions(c, sources).filter(o => o.fits).map(o => o.name)]));
}

/**
 * Sorts what a model read or suggested into what can be picked as it is (written the way the database or the world writes it)
 * and what the database lacks. An activity this world does not have is left out: it is no item that could be added.
 * @returns {{ prefs: object, missing: { kind: string, side: string, value: string }[] }} side is '' for the favourite meal
 */
export function splitPrefs(raw, sources = {}) {
    const p = normalizePrefs(raw);
    const missing = [];
    for (const side of PREF_SIDES) {
        for (const c of PREF_CATEGORIES) {
            const keep = [];
            for (const v of p[side][c]) {
                if (!isItemKind(c)) { const a = activityNamed(sources.activities, v); if (a) keep.push(a); continue; }
                const item = itemNamed(sources.items, v);
                if (item) keep.push(item.name); else missing.push({ kind: c, side, value: v });
            }
            p[side][c] = keep;
        }
    }
    if (p.favoriteMeal) {
        const item = itemNamed(sources.items, p.favoriteMeal);
        if (item) p.favoriteMeal = item.name; else { missing.push({ kind: 'meal', side: '', value: p.favoriteMeal }); p.favoriteMeal = ''; }
    }
    return { prefs: normalizePrefs(p), missing };
}

/**
 * What the characters read from a wiki like and dislike that the database lacks, each thing once, with who it is for.
 * @param {{ name: string, prefs?: object }[]} records
 * @returns {{ key: string, kind: string, value: string, who: string[] }[]}
 */
export function missingLikes(records, sources = {}) {
    const out = new Map();
    for (const r of records || []) {
        for (const m of splitPrefs(r?.prefs, sources).missing) {
            const key = `${m.kind}|${normKey(m.value)}`;
            if (!out.has(key)) out.set(key, { key, kind: m.kind, value: m.value, who: [] });
            const who = out.get(key).who;
            if (!who.includes(r.name)) who.push(r.name);
        }
    }
    return [...out.values()];
}

/** The same records with only the likes there are to pick; `extra` are names the user said yes to. A record left with none has no `prefs`. */
export function withKnownLikes(records, sources = {}, extra = []) {
    const src = { ...sources, items: [...(sources.items || []), ...extra.map(name => ({ name, category: '' }))] };
    return (records || []).map((r) => {
        if (!r?.prefs) return r;
        const { prefs: raw, ...rest } = r;
        const { prefs } = splitPrefs(raw, src);
        return hasPrefs(prefs) ? { ...rest, prefs } : rest;
    });
}

/** A name as a new item would be saved, cut to what a list can hold. */
export const cleanName = (v) => String(v ?? '').replace(/[|<>\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, PREF_MAX_CHARS).trim();
