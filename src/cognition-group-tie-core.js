import { conflictBetween, conflictSentence, CONFLICT_KINDS, CONFLICT_KIND_LABELS } from './cognition-conflicts-core.js';
import { STANDING_BANDS, bandOf, standingLine } from './cognition-standing-core.js';
import { REPUTATION_LABELS } from './cognition-reputation-core.js';

/**
 * WorldKit Cognition: how two groups get on, as one choice (fork).
 *
 * A conflict (at war, rivals, allied) and a standing (close to hostile) are kept apart, because the story moves them apart: a war ends in
 * a day, a grudge does not. On screen they were two lists, so ending a war there left "Hostile" beside it and looked like nothing had
 * happened (Jan 1). Here the two are read as one word, and picking a word says what has to change in both. Plain data in and out, no DOM.
 */

/** Worst first, as the menu lists them. */
export const TIE_CHOICES = Object.freeze([
    ['war', CONFLICT_KIND_LABELS.war], ['feud', 'In a feud'], ['rivals', CONFLICT_KIND_LABELS.rivals], ['distrust', CONFLICT_KIND_LABELS.distrust],
    ['hostile', 'Hostile'], ['cold', 'Cold'], ['neutral', 'Neutral'], ['warm', 'Warm'], ['close', 'Close'], ['allied', CONFLICT_KIND_LABELS.allied],
].map(x => Object.freeze(x)));
/** What a group can be to everyone outside it: there is no standing with outsiders, only a conflict. */
export const OUTSIDER_CHOICES = Object.freeze(TIE_CHOICES.filter(([id]) => id === 'neutral' || CONFLICT_KINDS.includes(id)));

/** The score a band is set to by hand: its middle. */
const MIDDLE = Object.freeze({ hostile: -80, cold: -40, neutral: 0, warm: 40, close: 80 });
/** The furthest a standing may be from a conflict that is set by hand, so the two do not say opposite things. Rivals can get on. */
const LIMIT = Object.freeze({ war: [-100, -60], feud: [-100, -40], distrust: [-100, -20], rivals: [-100, 100], allied: [40, 100] });

/** How two groups get on, in one word of TIE_CHOICES: the conflict when there is one, else the standing. */
export const tieChoice = (conflict, score = 0) => conflict?.kind || bandOf(score).id;

/** What picking a word does: `conflict` is the kind to have ('' for none), `score` where the standing goes (the same when it already fits). */
export function tiePlan(choice, score = 0) {
    if (CONFLICT_KINDS.includes(choice)) {
        const [lo, hi] = LIMIT[choice];
        return { conflict: choice, score: Math.max(lo, Math.min(hi, score)) };
    }
    if (!(choice in MIDDLE)) return null;
    return { conflict: '', score: bandOf(score).id === choice ? score : MIDDLE[choice] };
}

/** The score a reputation is set to by hand, by band. */
export const reputationScore = (band, score = 0) => (!(band in MIDDLE) ? null : bandOf(score).id === band ? score : MIDDLE[band]);
export const REPUTATION_CHOICES = Object.freeze([...STANDING_BANDS].reverse().map(b => Object.freeze([b.id, REPUTATION_LABELS[b.id]])));

/** Short words for a list: "At war with The Reed Knives". side: 'foe', 'friend' or 'calm'. */
const SHORT = Object.freeze({
    war: ['At war with', 'foe'], feud: ['In a feud with', 'foe'], rivals: ['Rivals of', 'foe'], distrust: ['Distrusts', 'foe'], hostile: ['Hostile to', 'foe'], cold: ['Cold toward', 'foe'],
    warm: ['On good terms with', 'friend'], close: ['Close to', 'friend'], allied: ['Allied with', 'friend'],
});

/**
 * Everything one group has with others, worst first: [{ other (ID, '' for outsiders), name, choice, words, side, secret, conflict, entry }].
 * Neutral pairs are left out. world: as the chat's story has it; standings: standingsOf(world, store).
 */
export function tiesOfGroup(world, standings, id) {
    const circles = world?.circles || [];
    const nameOf = (x) => circles.find(c => c.id === x)?.name || '';
    const others = new Set();
    for (const c of world?.conflicts || []) if (c.a === id || c.b === id) others.add(c.a === id ? c.b : c.a);
    for (const e of standings?.values?.() || []) if (e.a === id || e.b === id) others.add(e.a === id ? e.b : e.a);
    const order = TIE_CHOICES.map(x => x[0]);
    const out = [];
    for (const other of others) {
        const name = other ? nameOf(other) : 'everyone outside it';
        if (!name) continue;
        const conflict = conflictBetween(world.conflicts, id, other);
        const entry = other ? standings.get([id, other].sort().join('|')) || null : null;
        const choice = tieChoice(conflict, entry?.score || 0);
        if (choice === 'neutral') continue;
        out.push({ other, name, choice, words: `${SHORT[choice][0]} ${name}`, side: SHORT[choice][1], secret: Boolean(conflict?.secret), conflict, entry });
    }
    return out.sort((x, y) => order.indexOf(x.choice) - order.indexOf(y.choice) || x.name.localeCompare(y.name));
}

/** What the story is told of a pair, as it is told it; '' when it is told nothing. */
export function toldOfTie(world, conflict, entry) {
    return [conflict ? conflictSentence(conflict, world.circles || []) : '', entry ? standingLine(entry, world.circles || []) : ''].filter(Boolean).join(' ');
}
