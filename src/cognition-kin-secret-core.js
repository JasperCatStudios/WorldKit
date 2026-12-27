/**
 * WorldKit Cognition: secret relationships in the family tree (fork).
 *
 * One way in and out for a secret between any two people, whether the tree already links them or
 * not. The caller says who, what they really are to each other and who knows; this works out where
 * it is kept: on the parent or partner link between the two, or, for siblings, cousins and other
 * kin worked out through people in between, on the pair, with the links made for it kept secret
 * too. What the two openly are stays what everyone else believes.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import {
    relativesOf, pairSecretOf, pairTruth, normalizePairSecret, normalizeSecret, parentProblem, personOf, kinLabel, kinSentence, familyLines,
} from './cognition-kin-core.js';
import { addRelative, throughOptions } from './cognition-kin-add-core.js';

const DIRECT = new Set(['parent', 'child', 'partner']);

/** What someone can secretly be to a person. The first ones are offered at once, the rest behind More. */
export const SECRET_RELS = Object.freeze([
    { id: 'partner', rel: 'partner', kind: 'partner', first: true },
    { id: 'spouse', rel: 'partner', kind: 'spouse', first: true },
    { id: 'parent', rel: 'parent', kind: 'birth', first: true },
    { id: 'child', rel: 'child', kind: 'birth', first: true },
    { id: 'sibling', rel: 'sibling', kind: '', first: true },
    { id: 'auntuncle', rel: 'auntuncle', kind: '', first: true },
    { id: 'nibling', rel: 'nibling', kind: '', first: true },
    { id: 'cousin', rel: 'cousin', kind: '', first: true },
    { id: 'engaged', rel: 'partner', kind: 'engaged' },
    { id: 'ex', rel: 'partner', kind: 'ex' },
    { id: 'adoptive', rel: 'parent', kind: 'adoptive' },
    { id: 'adopted', rel: 'child', kind: 'adoptive' },
    { id: 'stepparent', rel: 'parent', kind: 'step' },
    { id: 'stepchild', rel: 'child', kind: 'step' },
    { id: 'stepsibling', rel: 'stepsibling', kind: '' },
    { id: 'guardian', rel: 'parent', kind: 'guardian' },
    { id: 'ward', rel: 'child', kind: 'guardian' },
]);
const relOf = (id) => SECRET_RELS.find(x => x.id === id) || null;

const PLAIN = {
    partner: { n: 'partner' }, spouse: { n: 'husband or wife', m: 'husband', f: 'wife' }, sibling: { n: 'brother or sister', m: 'brother', f: 'sister' },
    auntuncle: { n: 'aunt or uncle', m: 'uncle', f: 'aunt' }, nibling: { n: 'niece or nephew', m: 'nephew', f: 'niece' },
};

/** The words for one of SECRET_RELS, in that person's own family words. */
export function secretRelLabel(id, words = 'n') {
    const x = relOf(id);
    if (!x) return '';
    return PLAIN[id]?.[words] || PLAIN[id]?.n || kinLabel(x, words);
}

const parentLink = (world, p, c) => world.parents.find(l => l.parent === p && l.child === c) || null;
const partnerLink = (world, a, b) => world.partners.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a)) || null;
/** The link between two people for a direct relation of `b` to `a`. */
const linkFor = (world, a, b, rel) => (rel === 'partner' ? partnerLink(world, a, b) : rel === 'parent' ? parentLink(world, b, a) : rel === 'child' ? parentLink(world, a, b) : null);

/**
 * What two people are to each other now, and the secret on it.
 * @returns {{ r: object|null, secret: { knownBy: string[], cover: string }|null, link: object|null, made: object[] }}
 *   r: what `b` is to `a` (an entry of relativesOf), the secret truth when there is one;
 *   link: the direct link that is it; made: the secret links between others that make it so.
 */
export function secretBetween(world, a, b) {
    for (const rel of ['partner', 'parent', 'child']) {
        const link = linkFor(world, a, b, rel);
        if (link?.secret.on) return { r: { key: b, rel, kind: link.kind, via: '' }, secret: { knownBy: link.secret.knownBy, cover: link.secret.cover }, link, made: [] };
    }
    const pair = pairSecretOf(world, a, b);
    // Asked from a's side, whichever way round the pair is kept.
    const truth = pairTruth(world, { a, b, knownBy: pair?.knownBy || [] });
    const link = truth.r && !truth.links.length && DIRECT.has(truth.r.rel) ? linkFor(world, a, b, truth.r.rel) : null;
    return { r: truth.r, secret: pair ? { knownBy: pair.knownBy, cover: pair.cover } : null, link, made: pair ? truth.links : [] };
}

/** Which of SECRET_RELS an entry of relativesOf is, or '' (a grandparent, someone widowed). */
export const secretRelId = (r) => SECRET_RELS.find(x => r && x.rel === (r.rel === 'half' ? 'sibling' : r.rel) && x.kind === (DIRECT.has(r.rel) ? r.kind : ''))?.id || '';

/** What everyone else can tell from the open tree about two people: a sentence, or ''. */
export function openLine(world, a, b, nameOf) {
    return familyLines(world, a, nameOf).find(f => f.key === b)?.line || '';
}

/** The truth between two people as a sentence. */
export function truthLine(world, a, b, nameOf) {
    const { r } = secretBetween(world, a, b);
    if (!r) return '';
    const p = personOf(world, b);
    return kinSentence(world, a, r, nameOf) || `${nameOf(b)} is ${nameOf(a)}'s ${kinLabel(r, p?.words || 'n')}.`;
}

/** Whose side someone can be related on, when there is more than one: [{ key }]. */
export function secretSides(world, a, b, id) {
    if (id === 'nibling') return throughOptions(world, b, 'auntuncle');
    return throughOptions(world, a, relOf(id)?.rel);
}

/** Takes out the links a secret was made of, and the unknown people put in only to join them. */
function unmake(world, links) {
    const gone = new Set(links);
    world.parents = world.parents.filter(l => !gone.has(l));
    world.partners = world.partners.filter(l => !gone.has(l));
    // Only the placeholders WorldKit puts in between, and only once nothing but one link holds them.
    const spare = (k) => /^Unknown (parent|aunt or uncle) /.test(personOf(world, k)?.name || '') && personOf(world, k).unknown;
    const look = links.flatMap(l => [l.parent, l.child, l.a, l.b]).filter(Boolean);
    while (look.length) {
        const k = look.pop();
        if (!spare(k)) continue;
        const mine = [...world.parents.filter(l => l.parent === k || l.child === k), ...world.partners.filter(l => l.a === k || l.b === k)];
        if (mine.length > 1) continue;
        world.people = world.people.filter(p => p.key !== k);
        world.parents = world.parents.filter(l => !mine.includes(l));
        world.partners = world.partners.filter(l => !mine.includes(l));
        look.push(...mine.flatMap(l => [l.parent, l.child, l.a, l.b]).filter(x => x && x !== k));
    }
}

const dropPair = (world, a, b) => { const had = pairSecretOf(world, a, b); world.pairSecrets = (world.pairSecrets || []).filter(x => x !== had); return had; };

/**
 * Makes or changes the secret between two people.
 * @param {object} world The canon record (changed in place; throw it away when this is not ok).
 * @param {{ a: string, b: string, is?: string, through?: string, knownBy: string[], cover?: string }} what
 *   is: what `b` really is to `a` (an id of SECRET_RELS), or '' to keep what the tree already has.
 * @param {(key: string) => string} nameOf
 * @returns {{ ok: boolean, said: string }}
 */
export function setSecret(world, { a, b, is = '', through = '', knownBy = [], cover = '' }, nameOf) {
    if (!a || !b || !personOf(world, a) || !personOf(world, b)) return { ok: false, said: 'Pick both people.' };
    if (a === b) return { ok: false, said: 'Pick two different people.' };
    const now = secretBetween(world, a, b);
    const want = relOf(is);
    const secret = normalizeSecret({ on: true, knownBy, cover });
    if (!want && !now.r) return { ok: false, said: `Pick what ${nameOf(b)} is to ${nameOf(a)}.` };

    if (!want || secretRelId(now.r) === want.id) {
        // The truth stays; only who knows it and the cover change.
        if (now.link) {
            const why = now.link.parent && !now.link.secret.on ? parentProblem(world, now.link.parent, now.link.child, now.link.kind, now.link.id, true) : '';
            if (why) return { ok: false, said: why };
            now.link.secret = secret;
            dropPair(world, a, b);
            return { ok: true, said: '' };
        }
        for (const l of now.made) l.secret = { ...l.secret, knownBy: [...secret.knownBy] };
        const had = dropPair(world, a, b);
        world.pairSecrets.push(normalizePairSecret({ id: had?.id, a, b, knownBy: secret.knownBy, cover: secret.cover }));
        return { ok: true, said: '' };
    }

    // A different truth. The same sort of link is only corrected: a stepfather who is the real father.
    const same = linkFor(world, a, b, want.rel);
    if (same) {
        const believed = same.secret.on ? '' : openLine(world, a, b, nameOf);
        if (same.parent) {
            const why = parentProblem(world, same.parent, same.child, want.kind, same.id, true);
            if (why) return { ok: false, said: why };
        }
        same.kind = want.kind;
        same.secret = { ...secret, cover: secret.cover || believed };
        dropPair(world, a, b);
        return { ok: true, said: '' };
    }
    if (now.secret) {
        unmake(world, now.link?.secret.on ? [now.link] : now.made);
        dropPair(world, a, b);
    }
    // A niece is the same link seen from the other side.
    const [self, other, rel] = want.rel === 'nibling' ? [b, a, 'auntuncle'] : [a, b, want.rel];
    const res = addRelative(world, self, { rel, other, kind: want.kind || undefined, through, secret: { knownBy: secret.knownBy } }, nameOf);
    if (!res.ok) return { ok: false, said: res.said };
    const link = linkFor(world, a, b, want.rel);
    if (link) link.secret = secret;
    else world.pairSecrets.push(normalizePairSecret({ a, b, knownBy: secret.knownBy, cover: secret.cover }));
    return { ok: true, said: res.said.trim() };
}

/** Lets everyone know: the relationship stays in the tree, and is no secret any more. '' or why not. */
export function openSecret(world, a, b) {
    const now = secretBetween(world, a, b);
    const links = now.link?.secret.on ? [now.link] : now.made;
    for (const l of links) {
        const why = l.parent ? parentProblem(world, l.parent, l.child, l.kind, l.id, false) : '';
        if (why) return `${why} Take out the one that is not true first, then this can be in the open.`;
        l.secret = normalizeSecret(null);
    }
    dropPair(world, a, b);
    return '';
}

/** Whether taking the secret out can take the relationship out too: only one the secret itself is made of. */
export const canUnmake = (world, a, b) => { const now = secretBetween(world, a, b); return Boolean(now.link?.secret.on || now.made.length); };

/** Takes a secret relationship out of the tree altogether. */
export function removeSecret(world, a, b) {
    const now = secretBetween(world, a, b);
    unmake(world, now.link?.secret.on ? [now.link] : now.made);
    dropPair(world, a, b);
}

/** Every secret between two people: [{ a, b, knownBy }], a secret and the links made for it counted once. */
export function allSecrets(world) {
    const pairs = world.pairSecrets || [];
    const made = new Set(pairs.flatMap(s => pairTruth(world, s).links.map(l => l.id)));
    const out = pairs.map(s => ({ a: s.a, b: s.b, knownBy: s.knownBy }));
    for (const l of [...world.partners, ...world.parents]) {
        if (!l.secret.on || made.has(l.id)) continue;
        const [a, b] = [l.a || l.child, l.b || l.parent];
        if (!out.some(x => (x.a === a && x.b === b) || (x.a === b && x.b === a))) out.push({ a, b, knownBy: l.secret.knownBy });
    }
    return out;
}
