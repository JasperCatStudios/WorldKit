/**
 * WorldKit Cognition: finding people for the pickers (fork). A world can hold hundreds of
 * characters, so a picker is a search box, not a list of every name: you type, it offers the
 * best few, and what you pick is always a real character (or, where a picker allows it, a name
 * you typed for someone with no card, kept as an unlisted name).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { UNLISTED_PREFIX } from './cognition-store-core.js';

const fold = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** How well one text matches the query: 0 is best, Infinity is no match. */
function rank(text, q) {
    const t = fold(text);
    if (!t || !q) return Infinity;
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    if (t.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(q))) return 2;
    if (t.includes(q)) return 4;
    return Infinity;
}

/**
 * The people that match a query, best first.
 *
 * @param {{ id: string, name: string, aliases?: { pattern: string, isRegex?: boolean }[], player?: boolean }[]} people
 * @param {string} query What was typed. Empty gives the `first` people (the chat's cast), in order.
 * @param {{ first?: Set<string>|string[], exclude?: Set<string>|string[], limit?: number }} [opts]
 *   first: people to put ahead of the rest (the chat's cast, the people already in this record).
 * @returns {{ id: string, name: string, player: boolean, via: string }[]} via: the alias that matched, when it was not the name.
 */
export function matchPeople(people, query, { first = [], exclude = [], limit = 12 } = {}) {
    const q = fold(query);
    const firstSet = new Set(first);
    const skip = new Set(exclude);
    const out = [];
    for (const p of people || []) {
        if (!p?.id || skip.has(p.id)) continue;
        if (!q) {
            if (firstSet.has(p.id)) out.push({ p, score: 0, via: '' });
            continue;
        }
        let score = rank(p.name, q);
        let via = '';
        for (const a of p.aliases || []) {
            if (a.isRegex) continue;
            const s = rank(a.pattern, q) + 1;
            if (s < score) { score = s; via = a.pattern; }
        }
        if (score !== Infinity) out.push({ p, score, via });
    }
    out.sort((a, b) => a.score - b.score
        || Number(firstSet.has(b.p.id)) - Number(firstSet.has(a.p.id))
        || Number(Boolean(b.p.player)) - Number(Boolean(a.p.player))
        || a.p.name.localeCompare(b.p.name));
    return out.slice(0, Math.max(1, limit)).map(({ p, via }) => ({ id: p.id, name: p.name, player: Boolean(p.player), via }));
}

/** Whether a typed name is exactly someone's name or plain alias (so it is not offered as unlisted). */
export function exactPerson(people, query) {
    const q = fold(query);
    if (!q) return null;
    return (people || []).find(p => fold(p.name) === q || (p.aliases || []).some(a => !a.isRegex && fold(a.pattern) === q)) || null;
}

/** The stored value for a person with no card: their name, marked so nobody takes it for an ID. */
export const unlistedValue = (name) => {
    const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return n ? `${UNLISTED_PREFIX}${n}` : '';
};
export const isUnlisted = (v) => String(v ?? '').startsWith(UNLISTED_PREFIX);
