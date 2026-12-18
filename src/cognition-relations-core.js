/**
 * WorldKit Cognition: relationships (fork). Known ties, locks, romance and gates.
 *
 * A known tie is a relationship that existed before the story: Jeralt and Byleth are father
 * and son before they ever share a scene. Ties are written on a character's profile as a short
 * list ("Byleth: son", meaning Byleth is this character's son), by hand or by a world pack, and
 * a model never overrides them. They are the first thing the starting relationship comes from,
 * so a pair with a tie never starts as strangers.
 *
 * Each direction is its own. A tie on Jeralt's card sets Jeralt's view of Byleth; it also tells
 * Byleth's side that the tie exists (Byleth knows Jeralt is Byleth's father), but how Byleth
 * feels is Byleth's own, and the player's side is never set by anything but the player.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { str, TEXT, isPlayerId, findRelationship, setRelationshipState, setRules, addRecord, momentsOf } from './cognition-store-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Words that make a tie family, which sets the family lock (no romance) unless it is switched off by hand. */
export const FAMILY_WORDS = Object.freeze([
    'father', 'mother', 'parent', 'dad', 'mom', 'mum', 'son', 'daughter', 'child', 'kid',
    'brother', 'sister', 'sibling', 'twin', 'half-brother', 'half-sister', 'stepbrother', 'stepsister',
    'stepfather', 'stepmother', 'stepson', 'stepdaughter', 'grandfather', 'grandmother', 'grandparent',
    'grandson', 'granddaughter', 'grandchild', 'uncle', 'aunt', 'nephew', 'niece', 'cousin',
    'adoptive father', 'adoptive mother', 'adopted son', 'adopted daughter', 'ward', 'guardian',
]);

export function isFamilyLabel(label) {
    const l = String(label || '').trim().toLowerCase();
    if (!l) return false;
    return FAMILY_WORDS.some(w => l === w || l.split(/[\s,/]+/).includes(w) || l.endsWith(` ${w}`));
}

/**
 * One tie, repaired: { to, name, label, note }. to is the other card's ID; name is kept beside
 * it so the tie survives a card transfer (IDs differ between installs) and can point at the
 * player, who has no card: a tie whose name is the persona's name is a tie to the player.
 */
export function normalizeTie(raw) {
    const t = isObj(raw) ? raw : {};
    return {
        to: str(t.to, 120),
        name: str(t.name, TEXT.name),
        label: str(t.label, 60),
        note: str(t.note, TEXT.short),
    };
}

export function normalizeTies(raw) {
    const out = [];
    for (const t of Array.isArray(raw) ? raw : []) {
        const tie = normalizeTie(t);
        if ((!tie.to && !tie.name) || !tie.label) continue;
        if (out.some(x => (tie.to && x.to === tie.to) || (!tie.to && x.name.toLowerCase() === tie.name.toLowerCase()))) continue;
        out.push(tie);
    }
    return out.slice(0, 30);
}

/** The ID a tie points at in this chat: a card by ID, else by name (the player too), else ''. */
export function tieTarget(tie, roster) {
    if (tie.to && roster.has(tie.to)) return tie.to;
    if (tie.name) return roster.idOf(tie.name);
    return '';
}

/** Every resolved tie in a roster: { from, to, label, note, family }. A tie to oneself is dropped. */
export function resolveTies(characters, roster) {
    const out = [];
    for (const c of Array.isArray(characters) ? characters : []) {
        if (!c?.id || !roster.has(c.id)) continue;
        for (const tie of normalizeTies(c.ties)) {
            const to = tieTarget(tie, roster);
            if (!to || to === c.id) continue;
            out.push({ from: c.id, to, label: tie.label, note: tie.note, family: isFamilyLabel(tie.label) });
        }
    }
    return out;
}

/**
 * The words a tie gives one direction of a pair. The tie "Byleth: son" on Jeralt's card gives
 * Jeralt's view of Byleth the status "Jeralt's son", and Byleth's view of Jeralt the status
 * "Known tie": Byleth knows the fact, and how Byleth feels about it is Byleth's own.
 */
export function tieWords(tie, roster, side = 'holder') {
    const a = roster.nameOf(tie.from) || 'Someone';
    const b = roster.nameOf(tie.to) || 'someone';
    if (side === 'holder') {
        return {
            status: `${a}'s ${tie.label}`,
            summary: `${b} is ${a}'s ${tie.label}.${tie.note ? ` ${tie.note}` : ''}`,
        };
    }
    return {
        status: 'Known tie',
        summary: `${b} is ${a}'s ${tie.label}.${tie.note ? ` ${tie.note}` : ''}`,
    };
}

/**
 * Sets the starting relationship of every pair with a known tie, where the relationship does not
 * exist yet. A relationship already there (from the story, or fixed by hand) is left alone: a
 * tie only decides where a pair starts. The player's own side is never set.
 *
 * @param {object} store
 * @param {object[]} characters WorldKit characters (with ties).
 * @param {object} roster makeRoster(...)
 * @param {{ only?: Set<string>|null, now?: number, extra?: object[] }} [opts] only: just the pairs whose two IDs are both in it (a scene).
 *   extra: ties the family tree writes (kinTies), each side its own, after the cards' own ties.
 * @returns {{ from: string, to: string, created: object }[]} What was set.
 */
export function applyKnownTies(store, characters, roster, { only = null, now = Date.now(), extra = [] } = {}) {
    const done = [];
    const ties = resolveTies(characters, roster);
    const set = (from, to, words, tie) => {
        if (isPlayerId(from)) return;
        if (only && !(only.has(from) && only.has(to))) return;
        if (findRelationship(store, from, to)) return;
        const { rel } = setRelationshipState(store, from, to, { status: words.status, stance_tags: [], summary: words.summary }, {
            now, source: { type: 'tie', key: tie.key || `tie:${tie.from}>${tie.to}` }, knownFrom: 'background',
        });
        if (tie.family) setRules(store, rel.id, { family: true });
        addRecord(store, 'moment', {
            from, to, text: words.summary, pinned: true, source: { type: 'tie', key: tie.key || `tie:${tie.from}>${tie.to}` },
        }, { now });
        done.push({ from, to, created: rel });
    };
    // The holder's side first, so a tie on both cards gives each side its own words.
    for (const tie of ties) set(tie.from, tie.to, tieWords(tie, roster, 'holder'), tie);
    for (const tie of ties) set(tie.to, tie.from, tieWords(tie, roster, 'other'), tie);
    // The family tree's ties: each side is worked out on its own, from what that side knows.
    for (const tie of extra || []) {
        if (!tie?.from || !tie?.to || tie.from === tie.to || !roster.has(tie.from) || !roster.has(tie.to)) continue;
        const words = tieWords(tie, roster, 'holder');
        set(tie.from, tie.to, { status: words.status, summary: tie.summary || words.summary }, { ...tie, from: tie.from, to: tie.to });
    }
    return done;
}

/* ---- what a relationship says, in words ------------------------------------------------ */

/**
 * One direction as a line for the story: "JERALT'S VIEW OF BYLETH: Protective father (fond,
 * guarded). Jeralt hides something about Byleth's mother." Rules go in words too: a lock, the
 * romance stage while the track is on, and a gate's guidance while gates are on.
 */
export function relationshipLine(rel, roster, { withRules = true } = {}) {
    if (!rel) return '';
    const a = roster.nameOf(rel.from);
    const b = roster.nameOf(rel.to);
    if (!a || !b) return '';
    const head = `${a.toUpperCase()}'S VIEW OF ${b.toUpperCase()}:`;
    const tags = rel.stance_tags.length ? ` (${rel.stance_tags.join(', ')})` : '';
    const parts = [`${head} ${rel.status || 'No status yet'}${tags}.`.replace(/\.\.$/, '.')];
    if (rel.summary) parts.push(rel.summary);
    if (withRules) {
        if (rel.rules.family) parts.push(`${a} and ${b} are family; nothing romantic between ${a} and ${b}.`);
        else if (rel.rules.platonic) parts.push(`${a}'s feelings for ${b} stay platonic.`);
        else if (rel.rules.romance.on && rel.rules.romance.stage) parts.push(`Romance: ${rel.rules.romance.stage}.`);
        if (rel.rules.gates.on && rel.rules.gates.text) parts.push(`What fits now: ${rel.rules.gates.text}`);
        if (rel.rules.notMutual) parts.push(`Not mutual: ${b} does not see ${a} the same way.`);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** The newest moments of one direction, newest last. */
export function recentMoments(store, from, to, count = 3) {
    return momentsOf(store, from, to).slice(-count);
}
