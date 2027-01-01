/**
 * WorldKit Cognition: how close everyone is to one person, for the orbit on a person's page (Jessica, Jan 1: "i like the orbit option").
 *
 * Each person who keeps something about the person sits on a ring: the warmer they feel, the nearer the middle. The warmth is what the
 * relationship check read from the story (-100 to 100); a view with none yet is guessed from its own words, and says so. The colour around a
 * face is the kind of tie: romance, family, friend, protector, rival, curious, or other.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { soundsRomantic } from './cognition-extract-core.js';

/** The kinds of tie, in the order they are offered, with their word and colour. */
export const TIE_KINDS = Object.freeze({
    romance: ['Romance', '#e58aa5'], family: ['Family', '#b48ad8'], friend: ['Friends', '#8fb878'], protector: ['Protectors', '#6fa8c7'],
    rival: ['Rivals', '#c96a5c'], curious: ['Curious', '#d9b45a'], other: ['Other', '#8a857a'],
});

const WARM = { love: 2, loving: 2, loves: 2, devoted: 2, adore: 2, adores: 2, beloved: 2, lover: 2, soulmate: 2, fond: 1, close: 1, trusted: 1, trust: 1, trusts: 1, friend: 1, friendly: 1, friends: 1, loyal: 1, protective: 1, caring: 1, cares: 1, warm: 1, affection: 1, affectionate: 1, confidant: 1, confidante: 1, defender: 1, benefactor: 1, devotion: 2, ally: 1, admire: 1, admires: 1, respect: 1, respects: 1, respected: 1, grateful: 1, comfort: 1, tender: 1, sweet: 1, best: 1, partner: 1, crush: 1, attracted: 1, supportive: 1, romantic: 1, romance: 1, smitten: 1, playful: 0.5, amused: 0.5, curious: 0.5, intrigued: 0.5, interested: 0.5, protector: 1, sibling: 1, sister: 1, brother: 1, family: 1, mentor: 1, student: 0.5, teasing: 0.5 };
const COLD = { hate: 2, hates: 2, hatred: 2, hostile: 2, enemy: 2, enemies: 2, contempt: 2, despise: 2, despises: 2, loathe: 2, rival: 1, rivals: 1, resent: 1, resents: 1, resentful: 1, distrust: 1, distrusts: 1, wary: 1, suspicious: 1, cold: 1, annoyed: 1, irritated: 1, fear: 1, fears: 1, afraid: 1, jealous: 1, bitter: 1, angry: 1, anger: 1, dismissive: 1, disdain: 1, threat: 1, betrayed: 1, betrayal: 1, estranged: 1, awkward: 0.5, tense: 0.5, guarded: 0.5, uneasy: 0.5, defensive: 0.5, frustrated: 0.5, frustration: 0.5, disappointed: 0.5, hurt: 0.5, patronizing: 0.5, combative: 0.5, condescending: 0.5 };
const NOT = /\b(?:not|no|never|less|lost|without)\s+$/;

/** Warmth from the words of a view alone: its status, feelings and summary. A guess, and 0 when the words say nothing either way. */
export function guessWarmth(view) {
    const text = ` ${[view?.status, ...(view?.stance_tags || []), view?.summary].filter(Boolean).join(' ').toLowerCase().replace(/[^\p{L}\s]+/gu, ' ')} `;
    let score = 0;
    const re = /\p{L}+/gu;
    let m;
    while ((m = re.exec(text))) {
        const w = m[0];
        const before = text.slice(Math.max(0, m.index - 12), m.index);
        const sign = NOT.test(before) ? -1 : 1;
        if (WARM[w]) score += sign * WARM[w];
        else if (COLD[w]) score -= sign * COLD[w];
    }
    return Math.max(-100, Math.min(100, Math.round(score * 20)));
}

/** A view's warmth, and whether it was guessed. */
export function warmthOf(view) {
    if (view && Number.isFinite(view.warmth) && view.warmth !== null) return { value: view.warmth, guessed: false };
    return { value: guessWarmth(view), guessed: true };
}

const has = (text, words) => words.some(w => new RegExp(`\\b${w}\\b`, 'i').test(text));

/** The kind of tie a view shows, from its rules and its words. */
export function tieKind(view) {
    const text = [view?.status, ...(view?.stance_tags || []), view?.summary].filter(Boolean).join(' ');
    if (!text && !view?.rules) return 'other';
    if (view?.rules?.family || has(text, ['father', 'mother', 'dad', 'mom', 'sister', 'brother', 'sibling', 'son', 'daughter', 'cousin', 'uncle', 'aunt', 'family', 'grandfather', 'grandmother', 'niece', 'nephew'])) return 'family';
    if (!view?.rules?.platonic && soundsRomantic([view?.status, ...(view?.stance_tags || [])].filter(Boolean).join(' '))) return 'romance';
    if (has(text, ['rival', 'rivals', 'enemy', 'enemies', 'hostile', 'threat', 'nemesis', 'opponent'])) return 'rival';
    if (has(text, ['protective', 'protector', 'guardian', 'overprotective', 'bodyguard', 'defender', 'benefactor', 'watches over', 'looks out for'])) return 'protector';
    if (has(text, ['friend', 'friends', 'ally', 'allies', 'companion', 'buddy', 'confidant', 'confidante', 'comrade', 'teammate', 'partner in crime', 'mentor', 'student'])) return 'friend';
    if (has(text, ['curious', 'intrigued', 'interested', 'acquaintance', 'stranger', 'new', 'unknown', 'wary', 'suspicious'])) return 'curious';
    return 'other';
}

/**
 * Everyone who keeps something about `who`, with how they see them: a view, its warmth and kind, how it changed, and how much they keep.
 * Warmest first; those with no view yet last.
 *
 * @param {object} store
 * @param {{ who: string, about: string[], to: string, kind: string, r: object }[]} entries the chat's entries (cognition-scenes-core.js#layOut):
 *   its views are the relationship entries, so each person goes by the one ID the entries use
 * @param {string} who whom the orbit is about
 */
export function orbitOf(store, entries, who) {
    const kept = new Map();
    const views = new Map();
    const backs = new Map();
    for (const e of entries) {
        if (e.kind === 'relationship') {
            if (e.to === who && e.who && e.who !== who) views.set(e.who, e.r);
            if (e.who === who && e.to) backs.set(e.to, e.r);
        }
        if (!e.who || e.who === who) continue;
        if (e.about.includes(who) || e.to === who) kept.set(e.who, (kept.get(e.who) || 0) + 1);
    }
    for (const id of views.keys()) if (!kept.has(id)) kept.set(id, 0);
    const back = (id) => backs.get(id) || null;
    const out = [...kept].map(([id, count]) => {
        const view = views.get(id) || null;
        const w = view ? warmthOf(view) : { value: null, guessed: false };
        const steps = view ? [...(view.history || []), view].filter(x => x.status).map(x => ({ status: x.status, warmth: warmthOf(x).value, order: x.story_order || 0 })) : [];
        const first = steps[0]?.warmth ?? null;
        return {
            id, view, kept: count, warmth: w.value, guessed: w.guessed, kind: view ? tieKind(view) : 'other',
            steps, change: steps.length > 1 && first !== null && w.value !== null ? w.value - first : 0, back: back(id),
        };
    });
    return out.sort((a, b) => (b.warmth ?? -999) - (a.warmth ?? -999) || b.kept - a.kept);
}

/**
 * Where each face sits, as a share of the orbit's width from its middle: the nearer the middle, the warmer. Faces start round by the
 * golden angle, then are pushed apart until none sits on another, each kept near the ring its warmth puts it on.
 *
 * @param {{ id: string, warmth: number|null }[]} people
 * @param {{ gap?: number, rounds?: number }} [opts] gap: the least distance between two faces, as a share of the width
 * @returns {{ id: string, x: number, y: number, r: number }[]} x, y from 0 to 1
 */
export function orbitPlaces(people, { gap = 0.14, rounds = 160 } = {}) {
    const want = people.map(p => (p.warmth === null ? 0.44 : 0.17 + ((100 - p.warmth) / 200) * 0.27));
    const at = people.map((p, i) => { const a = i * 2.39996 - Math.PI / 2; return { x: want[i] * Math.cos(a), y: want[i] * Math.sin(a) }; });
    for (let round = 0; round < rounds; round++) {
        let moved = false;
        for (let i = 0; i < at.length; i++) {
            for (let j = i + 1; j < at.length; j++) {
                const dx = at[j].x - at[i].x; const dy = at[j].y - at[i].y;
                const d = Math.hypot(dx, dy) || 1e-6;
                if (d >= gap) continue;
                const push = (gap - d) / 2;
                const ux = dx / d; const uy = dy / d;
                at[i].x -= ux * push; at[i].y -= uy * push; at[j].x += ux * push; at[j].y += uy * push;
                moved = true;
            }
        }
        // Back toward its own ring, and inside the orbit.
        for (let i = 0; i < at.length; i++) {
            const r = Math.hypot(at[i].x, at[i].y) || 1e-6;
            const keep = Math.min(0.46, Math.max(0.13, r + (want[i] - r) * 0.2, want[i] - 0.07));
            const r2 = Math.min(keep, want[i] + 0.07);
            at[i].x *= r2 / r; at[i].y *= r2 / r;
        }
        if (!moved) break;
    }
    return people.map((p, i) => ({ id: p.id, r: Math.hypot(at[i].x, at[i].y), x: 0.5 + at[i].x, y: 0.5 + at[i].y }));
}
