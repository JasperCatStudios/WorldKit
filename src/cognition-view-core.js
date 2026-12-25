/**
 * WorldKit Cognition: what the Cognition screen shows about each record, the rules (no
 * SillyTavern imports, so they can be tested). The drawing is in ui-cognition.js.
 *
 * Every card says who knows: for an event, everyone it touches and how they stand to it; for a
 * memory, who else remembers the same event; for a relationship, whether the two sides match.
 */

/** How someone stands to an event, in the order the screen lists them. */
export const STANDS = Object.freeze(['keeps', 'took_part', 'saw_part', 'knows', 'part', 'suspects', 'rumor', 'unaware']);

/** The words on each person's chip. */
export const STAND_WORDS = Object.freeze({
    keeps: 'keeps it secret',
    took_part: 'was there',
    saw_part: 'saw part',
    knows: 'knows',
    part: 'knows part',
    suspects: 'suspects',
    rumor: 'heard a rumour',
    unaware: 'did not know',
});

const AWARENESS_STAND = { full: 'knows', partial: 'part', suspicion: 'suspects', rumor: 'rumor' };

/** The words for how much someone knows. */
export const AWARENESS_WORDS = Object.freeze({ full: 'Knows all of it', partial: 'Knows part of it', suspicion: 'Suspects it', rumor: 'Heard a rumour' });

/** The words for how someone came to know. */
export const METHOD_WORDS = Object.freeze({
    participant: 'was there', witness: 'saw it', told: 'was told', inference: 'worked it out', document: 'read it',
    rumor: 'heard it around', background: 'always knew', creator: 'set by the author',
});

/**
 * Everyone an event touches and how each stands to it, one row per person (one ID each, a persona
 * card that is the player counted as the player), sorted by STANDS.
 *
 * @returns {{ id: string, stand: string, part: string }[]}
 */
export function whoKnowsEvent(store, ev, canon = (id) => id) {
    if (!ev) return [];
    const out = new Map();
    const put = (raw, stand, part = '') => {
        const id = canon(raw) || raw;
        if (!id) return;
        const had = out.get(id);
        // A stronger stand wins, except that "did not know" is never overruled by a guess.
        if (!had || (had.stand !== 'unaware' && STANDS.indexOf(stand) < STANDS.indexOf(had.stand))) out.set(id, { id, stand, part });
    };
    for (const id of ev.unaware || []) out.set(canon(id) || id, { id: canon(id) || id, stand: 'unaware', part: '' });
    for (const id of ev.secret?.owners || []) put(id, 'keeps');
    for (const id of ev.participants || []) put(id, 'took_part');
    for (const w of ev.witnesses || []) put(w.id, w.part ? 'saw_part' : 'took_part', w.part || '');
    for (const k of store?.knowledge || []) {
        if (k.event_id !== ev.id || k.status !== 'current') continue;
        put(k.holder, AWARENESS_STAND[k.awareness] || 'knows');
    }
    return [...out.values()].sort((a, b) => STANDS.indexOf(a.stand) - STANDS.indexOf(b.stand));
}

/** The others who keep a memory of the same event, by one ID each. */
export function rememberedBy(store, memory, canon = (id) => id) {
    if (!memory?.event_id) return [];
    const me = canon(memory.holder) || memory.holder;
    const ids = (store?.memories || []).filter(m => m.event_id === memory.event_id && m.id !== memory.id).map(m => canon(m.holder) || m.holder);
    return [...new Set(ids)].filter(id => id && id !== me);
}

/** A number from 0 to 100 as a share for a meter, never outside it. */
export const meterShare = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

/**
 * The two sides of a pair in a line each, for the top of its card: "Ichigo → Seraphina: longs for
 * her (romantic)". `mutual` is false when the pair is marked Not mutual.
 */
export function pairSummary(store, a, b, nameOf) {
    const side = (from, to) => store?.relationships?.find(r => r.from === from && r.to === to) || null;
    const ab = side(a, b);
    const ba = side(b, a);
    const line = (rel, from, to) => `${nameOf(from)} → ${nameOf(to)}: ${rel ? `${rel.status || 'no status yet'}${rel.stance_tags?.length ? ` (${rel.stance_tags.join(', ')})` : ''}` : 'nothing yet'}`;
    const notMutual = Boolean(ab?.rules?.notMutual || ba?.rules?.notMutual);
    return { lines: [line(ab, a, b), line(ba, b, a)], notMutual };
}
