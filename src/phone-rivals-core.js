/**
 * Texts from people who dislike the player (fork, Phone). Jessie, Dec 25: "have people who dislike you send you texts too ...
 * they wont invite you to things but they might have things to say". Pure: src/phone-invites.js reads Cognition, the phone
 * (modules/phone/phone.js) sends.
 *
 * Who dislikes the player: a member of a circle that sees the player as Disliked or Hated (the player need not be in it: the
 * rival house's people share its view), or somebody whose relationship toward the player has enemy words. That is Cognition's
 * to say, so with Cognition (or its circles, for the first part) off, nobody is known to dislike the player.
 *
 * They text with the phone's own unprompted texts ("They text first"), now and then, about one every so many real minutes on
 * average, at most so many a day, outside quiet hours. They never invite the player to anything and never ask them along on a
 * mission: invites by text leave them out (phone-invites-core.js).
 */

import { seesAsEnemy } from './phone-invites-core.js';

const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export const RIVAL_DEFAULTS = Object.freeze({ rivalTexts: true, rivalMinutes: 240, rivalPerDay: 2 });
/** The bands of a circle's view of somebody that mean dislike, worst first, in the words the screen uses. */
export const DISLIKE_BANDS = Object.freeze({ hostile: 'Hated', cold: 'Disliked' });

/** The three settings, repaired, from the phone's settings object. */
export function rivalSettings(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
        rivalTexts: typeof r.rivalTexts === 'boolean' ? r.rivalTexts : RIVAL_DEFAULTS.rivalTexts,
        rivalMinutes: whole(r.rivalMinutes, 10, 10080, RIVAL_DEFAULTS.rivalMinutes),
        rivalPerDay: whole(r.rivalPerDay, 1, 20, RIVAL_DEFAULTS.rivalPerDay),
    };
}

/**
 * Who dislikes the player, by name: { enemy, circle, band }. An enemy (by their relationship) counts first; else the circle that
 * sees the player worst.
 *
 * @param {{ circles?: object[], people: { name: string, key: string }[], bandOf?: (circleId: string) => string,
 *           relationOf?: (name: string) => object|null, countsIn: Function }} p
 *   bandOf: the band id of the player's reputation with a circle ('neutral' when none). relationOf: the person's relationship
 *   toward the player, or null.
 * @returns {Map<string, { enemy: boolean, circle: string, band: string }>}
 */
export function dislikers({ circles = [], people = [], bandOf = () => 'neutral', relationOf = () => null, countsIn }) {
    const out = new Map();
    const bad = circles
        .map(c => ({ c, band: bandOf(c.id) }))
        .filter(x => x.band in DISLIKE_BANDS)
        .sort((a, b) => (a.band === 'hostile' ? 0 : 1) - (b.band === 'hostile' ? 0 : 1));
    for (const p of people) {
        if (!p?.name || out.has(p.name)) continue;
        const enemy = seesAsEnemy(relationOf(p.name));
        const hit = p.key ? bad.find(x => countsIn(circles, x.c.id, p.key)) : null;
        if (enemy || hit) out.set(p.name, { enemy, circle: hit ? str(hit.c.name, 80) : '', band: hit ? hit.band : '' });
    }
    return out;
}

/** Why they write, for the phone's reply prompt: how they feel and that they invite nothing. */
export function rivalReason({ user, enemy = false, circle = '', band = '' }) {
    const who = str(user, 80) || 'the player';
    const feeling = enemy
        ? `You do not like ${who}: you see them as an enemy.`
        : `You do not like ${who}: ${str(circle, 80) || 'your circle'} ${band === 'hostile' ? 'hates' : 'dislikes'} them, and so do you.`;
    return `${feeling} You are texting them anyway, because you have something to say: a jab, a warning, a grudge, a demand, a rumour you want them to hear, or something you want them to know you noticed. Let how you feel show in your voice, the way you would really talk to someone you dislike. Do not invite them to anything, do not suggest meeting, and do not ask them along on anything.`;
}

/** The line added to an ordinary unprompted text of someone who dislikes the player, so the voice fits. */
export function dislikeNote(entry, user) {
    if (!entry) return '';
    const who = str(user, 80) || 'the player';
    return entry.enemy ? ` You see ${who} as an enemy; let it show, and do not invite them to anything.`
        : ` ${str(entry.circle, 80) || 'Your circle'} ${entry.band === 'hostile' ? 'hates' : 'dislikes'} ${who}, and so do you; let it show, and do not invite them to anything.`;
}

/**
 * Who writes, from those who dislike the player and may text now: somebody else than the last one when anybody else can.
 * @param {string[]} names
 */
export function pickRival(names, { last = '', rand = Math.random } = {}) {
    const list = [...new Set((names || []).filter(Boolean))];
    const pool = list.length > 1 ? list.filter(n => n.toLowerCase() !== String(last).toLowerCase()) : list;
    return pool.length ? pool[Math.floor(rand() * pool.length) % pool.length] : '';
}
