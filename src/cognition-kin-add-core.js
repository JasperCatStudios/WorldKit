/**
 * WorldKit Cognition: adding a relative to someone in the family tree (fork).
 *
 * The tree stores only parent and partner links, so a sibling, an aunt or uncle, a cousin or a
 * stepsibling is added through the people in between. When one of those is missing (nobody
 * knows Wren's father), an unknown person takes that place, so the link can still be made and
 * named later. Unknown people never reach the story by themselves (cognition-kin-core.js).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import {
    personOf, parentProblem, normalizeParentLink, normalizePartnerLink, addUnknownPerson, relativesOf, normalizeSecret, normalizePairSecret, pairSecretOf,
} from './cognition-kin-core.js';

export const ADD_RELS = Object.freeze(['parent', 'partner', 'child', 'sibling', 'stepsibling', 'auntuncle', 'cousin']);

const BLOOD = new Set(['birth', 'adoptive']);
const WHAT = {
    parent: { n: 'parent', m: 'father', f: 'mother' },
    partner: { n: 'partner', m: 'partner', f: 'partner' },
    child: { n: 'child', m: 'son', f: 'daughter' },
    sibling: { n: 'sibling', m: 'brother', f: 'sister' },
    stepsibling: { n: 'stepsibling', m: 'stepbrother', f: 'stepsister' },
    auntuncle: { n: 'aunt or uncle', m: 'uncle', f: 'aunt' },
    cousin: { n: 'cousin', m: 'cousin', f: 'cousin' },
};

const PLURAL = { parent: 'parents', partner: 'partners', child: 'children', sibling: 'siblings', stepsibling: 'stepsiblings', auntuncle: 'aunts or uncles', cousin: 'cousins' };

/** What an unknown person added as `rel` is called: "father", "aunt or uncle". */
export const unknownWhat = (rel, words = 'n') => WHAT[rel]?.[words] || WHAT[rel]?.n || 'relative';

const bloodParents = (world, k) => world.parents.filter(l => l.child === k && BLOOD.has(l.kind)).map(l => l.parent);

/** A parent of `k` (the first full one), made unknown when there is none. */
function parentOrUnknown(world, k, nameOf, made) {
    const have = bloodParents(world, k)[0];
    if (have) return have;
    const p = addUnknownPerson(world, 'parent', nameOf(k));
    world.parents.push(normalizeParentLink({ parent: p.key, child: k, kind: 'birth' }));
    made.push(p.key);
    return p.key;
}

/** Makes `b` a sibling of `a`: `b` gets `a`'s full parents (an unknown one when `a` has none). */
function joinAsSiblings(world, a, b, nameOf, made) {
    if (!bloodParents(world, a).length) parentOrUnknown(world, a, nameOf, made);
    const links = world.parents.filter(l => l.child === a && BLOOD.has(l.kind));
    let added = 0;
    for (const l of links) {
        if (world.parents.some(x => x.parent === l.parent && x.child === b)) continue;
        const why = parentProblem(world, l.parent, b, l.kind);
        if (why) return why;
        world.parents.push(normalizeParentLink({ parent: l.parent, child: b, kind: l.kind }));
        added++;
    }
    return added ? '' : 'Those two are already siblings.';
}

/**
 * Keeps secret what two people are to each other: on their own link when they have one (parent,
 * child, partner), else on everything between them (siblings, cousins, an aunt).
 */
export function keepSecret(world, a, b, { knownBy = [], cover = '' } = {}) {
    const secret = normalizeSecret({ on: true, knownBy, cover });
    const link = world.parents.find(l => (l.parent === a && l.child === b) || (l.parent === b && l.child === a))
        || world.partners.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    if (link) { link.secret = secret; return; }
    const had = pairSecretOf(world, a, b);
    world.pairSecrets = (world.pairSecrets || []).filter(x => x !== had);
    world.pairSecrets.push(normalizePairSecret({ id: had?.id, a, b, knownBy: secret.knownBy, cover: secret.cover }));
}

/**
 * The people an aunt, uncle or cousin can be added through, for the panel's "Through" list.
 * @returns {{ key: string, rel: string }[]}
 */
export function throughOptions(world, self, rel) {
    if (rel === 'auntuncle') return bloodParents(world, self).map(key => ({ key, rel: 'parent' }));
    if (rel === 'cousin') return relativesOf(world, self).filter(r => r.rel === 'auntuncle').map(r => ({ key: r.key, rel: 'auntuncle' }));
    return [];
}

/**
 * Adds a relative of `self`.
 * @param {object} world The canon record (changed in place).
 * @param {string} self The person's key (already in the world).
 * @param {{ rel: string, other?: string, unknown?: boolean, words?: string, kind?: string, through?: string }} what
 *   other: the relative's key (already in the world), or unknown: true to add an unknown person;
 *   kind: a parent or partner kind; through: for an aunt or uncle, which parent; for a cousin,
 *   which aunt or uncle ('' to use an unknown one).
 * @param {(key: string) => string} nameOf
 * @returns {{ ok: boolean, said: string, other: string, made: string[] }}
 */
export function addRelative(world, self, what, nameOf) {
    // Several unknown relatives of one kind at once (Edelgard's ten unknown siblings).
    const count = what.unknown ? Math.max(1, Math.min(30, Math.floor(Number(what.count) || 1))) : 1;
    if (count > 1) {
        const all = [];
        let through = what.through || '';
        for (let i = 0; i < count; i++) {
            const res = addRelative(world, self, { ...what, count: 1, through }, nameOf);
            if (!res.ok) {
                // Nothing of the batch stays when one of them cannot go in.
                world.people = world.people.filter(p => !all.includes(p.key));
                world.parents = world.parents.filter(l => !all.includes(l.parent) && !all.includes(l.child));
                world.partners = world.partners.filter(l => !all.includes(l.a) && !all.includes(l.b));
                return res;
            }
            all.push(...res.made);
            // The next cousins share the unknown aunt or uncle the first one came through.
            if (what.rel === 'cousin' && !through) through = res.made.find(k => k !== res.other && throughOptions(world, self, 'cousin').some(x => x.key === k)) || '';
        }
        const between = all.length - count;
        return {
            ok: true, other: '', made: all,
            said: ` Added ${count} unknown ${PLURAL[what.rel] || 'relatives'}${between ? `, with ${between === 1 ? 'an unknown person' : `${between} unknown people`} in between` : ''}. Press one to name them when you know who it is.`,
        };
    }
    const made = [];
    const fail = (said) => ({ ok: false, said, other: '', made: [] });
    const rel = what.rel;
    if (!ADD_RELS.includes(rel)) return fail('Pick what they are.');
    let other = what.other || '';
    if (what.unknown) {
        const p = addUnknownPerson(world, unknownWhat(rel, what.words), nameOf(self), what.words || 'n');
        other = p.key;
        made.push(p.key);
    }
    if (!other || !personOf(world, other)) return fail('Pick someone, or tick Unknown.');
    if (other === self) return fail('Pick someone else.');
    const said = (() => {
        if (rel === 'partner') {
            if (world.partners.some(l => (l.a === self && l.b === other) || (l.b === self && l.a === other))) return 'Those two are already partners.';
            world.partners.push(normalizePartnerLink({ a: self, b: other, kind: what.kind }));
            return '';
        }
        if (rel === 'parent' || rel === 'child') {
            const [p, c] = rel === 'parent' ? [other, self] : [self, other];
            const why = parentProblem(world, p, c, what.kind || 'birth');
            if (why) return why;
            world.parents.push(normalizeParentLink({ parent: p, child: c, kind: what.kind || 'birth' }));
            return '';
        }
        if (rel === 'sibling') return joinAsSiblings(world, self, other, nameOf, made);
        if (rel === 'stepsibling') {
            // A stepsibling's parent is married to one of this person's parents.
            const mine = parentOrUnknown(world, self, nameOf, made);
            const theirs = parentOrUnknown(world, other, nameOf, made);
            if (mine === theirs) return 'Those two share a parent, so they are siblings, not stepsiblings.';
            if (!world.partners.some(l => (l.a === mine && l.b === theirs) || (l.a === theirs && l.b === mine))) {
                world.partners.push(normalizePartnerLink({ a: mine, b: theirs, kind: 'spouse' }));
            }
            return '';
        }
        if (rel === 'auntuncle') {
            const parent = what.through && bloodParents(world, self).includes(what.through) ? what.through : parentOrUnknown(world, self, nameOf, made);
            return joinAsSiblings(world, parent, other, nameOf, made);
        }
        if (rel === 'cousin') {
            let aunt = what.through && throughOptions(world, self, 'cousin').some(x => x.key === what.through) ? what.through : '';
            if (!aunt) {
                const parent = parentOrUnknown(world, self, nameOf, made);
                const u = addUnknownPerson(world, 'aunt or uncle', nameOf(self));
                made.push(u.key);
                const why = joinAsSiblings(world, parent, u.key, nameOf, made);
                if (why) return why;
                aunt = u.key;
            }
            const why = parentProblem(world, aunt, other, 'birth');
            if (why) return why;
            world.parents.push(normalizeParentLink({ parent: aunt, child: other, kind: 'birth' }));
            return '';
        }
        return 'Pick what they are.';
    })();
    if (said) {
        // Nothing half made stays behind.
        world.people = world.people.filter(p => !made.includes(p.key));
        world.parents = world.parents.filter(l => !made.includes(l.parent) && !made.includes(l.child));
        world.partners = world.partners.filter(l => !made.includes(l.a) && !made.includes(l.b));
        return fail(said);
    }
    const unknownMade = made.filter(k => k !== other).length;
    return {
        ok: true, other, made,
        said: unknownMade ? ` Added, with ${unknownMade === 1 ? 'an unknown person' : `${unknownMade} unknown people`} in between. Press one to name them when you know who it is.` : '',
    };
}

/**
 * Puts a real person in an unknown person's place: every link, membership and secret moves to
 * them, and the unknown person goes. Returns '' or why it cannot.
 */
export function nameUnknown(world, unknownKey, realKey) {
    const u = personOf(world, unknownKey);
    if (!u?.unknown) return 'That person is not an unknown one.';
    if (!realKey || realKey === unknownKey || !personOf(world, realKey)) return 'Pick who it is.';
    const swap = (k) => (k === unknownKey ? realKey : k);
    const parents = world.parents.map(l => ({ ...l, parent: swap(l.parent), child: swap(l.child) }));
    const test = { ...world, parents: [] };
    for (const l of parents) {
        if (l.parent === l.child) return 'That would make someone their own parent.';
        if (test.parents.some(x => x.parent === l.parent && x.child === l.child)) continue;
        const why = parentProblem(test, l.parent, l.child, l.kind);
        if (why) return why;
        test.parents.push(l);
    }
    world.parents = test.parents;
    const pairs = new Set();
    world.partners = world.partners.map(l => ({ ...l, a: swap(l.a), b: swap(l.b) })).filter(l => {
        const k = [l.a, l.b].sort().join('|');
        if (l.a === l.b || pairs.has(k)) return false;
        pairs.add(k);
        return true;
    });
    for (const c of world.circles) {
        for (const m of c.members) m.key = swap(m.key);
        c.members = c.members.filter((m, i) => c.members.findIndex(x => x.key === m.key) === i);
    }
    for (const l of [...world.parents, ...world.partners]) l.secret.knownBy = [...new Set(l.secret.knownBy.map(swap))];
    world.pairSecrets = (world.pairSecrets || []).map(x => ({ ...x, a: swap(x.a), b: swap(x.b), knownBy: [...new Set(x.knownBy.map(swap))] })).filter(x => x.a !== x.b);
    const real = personOf(world, realKey);
    if (u.died && !real.died) real.died = true;
    if (u.family && !real.family) real.family = u.family;
    world.people = world.people.filter(p => p.key !== unknownKey);
    return '';
}
