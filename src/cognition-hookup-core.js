/**
 * WorldKit Cognition: what the rest of WorldKit reads from it, and what it leaves there (fork).
 *
 * - A finished activity leaves the partner a memory of it and a moment toward the player, once
 *   per partner per in-story day. The player keeps no memories, and the player's side of a
 *   relationship is only ever set by hand, so only the partner's side gets them.
 * - Tea Time and other one-on-one scenes read how a character sees the player, in words.
 * - The character picker can put the people the player has shared the most with first.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { relationshipLine } from './cognition-relations-core.js';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** How an activity went, as words; matches activity-record.js. */
const WENT = Object.freeze({ perfect: 'went perfectly', good: 'went well', fair: 'went fairly', poor: 'did not go well' });
/** How much a shared activity matters to the partner: a bad one is remembered a little more than a fair one. */
const IMPORTANCE = Object.freeze({ perfect: 45, good: 35, fair: 25, poor: 30 });

/** The key a day's activity records carry, so a second activity that day leaves nothing new. */
export const activityDayKey = (day) => `day:${String(day || '')}`.slice(0, 60);

/** Whether the partner already has an activity memory from this in-story day. */
export function sharedToday(store, holderId, day) {
    const key = activityDayKey(day);
    return (store?.memories || []).some(m => m.holder === holderId && m.source?.type === 'activity' && m.source.key === key);
}

/**
 * The memory and moment a finished activity leaves the partner, or null when it is not theirs to
 * get (no card, played alone, or already once today). Names only, never pronouns.
 *
 * @param {object} store
 * @param {{ holderId: string, holderName: string, playerId: string, playerName: string, label: string,
 *           grade?: string, date?: string, day: string, lines?: { who: string, text: string }[] }} a
 * @returns {{ memory: object, moment: object }|null}
 */
export function activityRecords(store, { holderId, holderName, playerId, playerName, label, grade = 'fair', date = '', day, lines = [] }) {
    if (!holderId || !playerId || !holderName || !playerName) return null;
    if (sharedToday(store, holderId, day)) return null;
    const what = clean(label) || 'an activity';
    const went = WENT[grade] || WENT.fair;
    const source = { type: 'activity', key: activityDayKey(day) };
    const known = new Set([holderName, playerName].map(n => n.toLowerCase()));
    // A word or two that was said, the partner's own first: it is what makes the time come back as it was.
    const said = (lines || [])
        .filter(l => l && known.has(clean(l.who).toLowerCase()) && clean(l.text))
        .sort((a, b) => Number(clean(b.who).toLowerCase() === holderName.toLowerCase()) - Number(clean(a.who).toLowerCase() === holderName.toLowerCase()))
        .slice(0, 2)
        .map(l => ({ speaker: clean(l.who), text: clean(l.text).slice(0, 300) }));
    return {
        memory: {
            holder: holderId,
            title: what,
            type: 'activity',
            summary: `${holderName} and ${playerName} spent time on ${what} together, and it ${went}.`,
            importance: IMPORTANCE[grade] ?? IMPORTANCE.fair,
            emotional_intensity: grade === 'perfect' || grade === 'poor' ? 45 : 25,
            triggers: [what.toLowerCase()],
            quotes: said,
            date,
            source,
        },
        moment: {
            from: holderId,
            to: playerId,
            text: `${holderName} shared ${what} with ${playerName}, and it ${went}.`,
            date,
            source,
        },
    };
}

/**
 * How `fromId` sees `toId`, as one line ("JERALT'S VIEW OF BYLETH: Protective father (fond)."), or
 * '' when no relationship is recorded.
 */
export function viewLine(store, roster, fromId, toId) {
    const rel = (store?.relationships || []).find(r => r.from === fromId && r.to === toId);
    return rel ? relationshipLine(rel, roster) : '';
}

/**
 * How much each person has shared with the player: moments either way between them. Keyed by the
 * person's name in lower case, for the picker's sort.
 */
export function sharedCounts(store, roster, playerId) {
    const out = new Map();
    for (const m of store?.moments || []) {
        const other = m.from === playerId ? m.to : (m.to === playerId ? m.from : '');
        if (!other) continue;
        const name = roster.nameOf(other).toLowerCase();
        if (name) out.set(name, (out.get(name) || 0) + 1);
    }
    return out;
}
