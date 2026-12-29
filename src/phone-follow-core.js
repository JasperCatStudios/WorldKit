/**
 * Who the player follows on Buzz (fork, Dec 29 2026), and why. Pure: phone-circles.js reads Cognition's circles for it and
 * modules/phone/buzz.js draws it.
 *
 * Following somebody because of a circle is never written down: it is worked out each time from the circles as they are now,
 * for whoever is being played now. So it comes and goes with a membership or a persona by itself, and what the player did by
 * hand (settings.buzz.follow) is never touched by it.
 */
import { pathOf, isFormer } from './cognition-circles-core.js';

/** Beyond a circle's own members (circles inside it, circles it sits in), only a circle of at most this many people counts. */
export const WIDE_MAX = 20;

/** Everyone in a circle as anyone may know it: no secret members, nobody who left, and nothing that hangs under a secret circle. */
export function openMembers(circles, circle, { deep = false } = {}) {
    const out = new Set();
    const seen = new Set();
    const take = (c) => {
        if (!c || c.secret || seen.has(c.id)) return;
        seen.add(c.id);
        for (const m of c.members) if (m.key && !m.secret && !isFormer(m.role)) out.add(m.key);
        if (deep) for (const x of circles) if (x.parentId === c.id) take(x);
    };
    take(circle);
    return out;
}

/**
 * The people in the player's circles, by key, each to the name of the circle to say it with (the smallest one shared).
 *
 * Everybody in a circle the player is in counts, whatever its size. The people in circles inside it, and in the bigger ones
 * it sits in, count while there are at most WIDE_MAX of them: a house and its army are people the player knows, a whole
 * academy or country is not. Secrets stay out on both sides, the player's own too, since a follow or its label would show them.
 *
 * @param {{ circles: object[], player: string, wideMax?: number }} o player: the person key of whoever is played
 * @returns {Map<string, string>}
 */
export function circleFollows({ circles = [], player = '', wideMax = WIDE_MAX }) {
    const out = new Map();
    if (!player) return out;
    const own = circles.filter(c => openMembers(circles, c).has(player));
    const groups = own.map(c => ({ name: c.name, keys: openMembers(circles, c) }));
    const wide = new Map();
    for (const c of own) {
        wide.set(c.id, c);
        for (const up of pathOf(circles, c.id)) { if (up.secret) break; wide.set(up.id, up); }
    }
    for (const c of wide.values()) {
        const keys = openMembers(circles, c, { deep: true });
        if (keys.size <= wideMax) groups.push({ name: c.name, keys });
    }
    groups.sort((a, b) => a.keys.size - b.keys.size);
    for (const g of groups) for (const k of g.keys) if (k !== player && !out.has(k)) out.set(k, g.name);
    return out;
}

/**
 * Whether somebody is followed, and why: 'hand' (the player pressed Follow), 'saved' (in Contacts) or 'circle'.
 * What was pressed comes first, so somebody unfollowed stays so; somebody who was ever muted or blocked (`passed`) is not
 * followed for a circle again.
 * @param {{ pressed?: boolean, saved?: boolean, circle?: string, auto?: boolean, passed?: boolean }} o
 * @returns {{ on: boolean, why: ''|'hand'|'saved'|'circle' }}
 */
export function followState({ pressed, saved = false, circle = '', auto = true, passed = false }) {
    if (typeof pressed === 'boolean') return { on: pressed, why: pressed ? 'hand' : '' };
    if (saved) return { on: true, why: 'saved' };
    if (circle && auto && !passed) return { on: true, why: 'circle' };
    return { on: false, why: '' };
}

