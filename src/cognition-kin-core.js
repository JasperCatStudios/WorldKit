/**
 * WorldKit Cognition: family trees (fork).
 *
 * One family tree per world (a character's world is their category), kept in the extension
 * settings beside the location map, so every chat in that world reads the same canon. A chat's
 * own story changes are kept in that chat's Cognition store and laid over canon
 * (cognition-kin-story-core.js).
 *
 * A world's record holds its people and two kinds of link, and the world's circles
 * (cognition-circles-core.js):
 *
 *   people    { key, id, name, died, words, note }
 *             key is "c:<card ID>" for a card and "n:<name>" for someone with no card (Sitri).
 *             words: 'm' father/son/brother, 'f' mother/daughter/sister, 'n' parent/child/sibling.
 *             The default is 'n': WorldKit never guesses from a name.
 *   parents   { id, parent, child, kind, secret, note }   kind: birth, adoptive, step, guardian
 *   partners  { id, a, b, kind, secret, note }            kind: spouse, partner, engaged, ex, widowed
 *
 * Everything else (siblings, half siblings, grandparents, aunts and uncles, cousins, in-laws,
 * step relations) is worked out from the links, so a tree can never say two things at once. A
 * gap stays a gap: nobody is guessed.
 *
 * A secret is { on, knownBy: [person keys], cover }. Only the people listed know the link; cover
 * is what everyone else believes, if anything.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { normalizeCircles } from './cognition-circles-core.js';
import { normalizeStandings, standingToFile, standingFromFile, mergeStandings } from './cognition-standing-core.js';
import { normalizeReputations, reputationToFile, reputationFromFile, mergeReputations } from './cognition-reputation-core.js';
import { normalizeConflicts, conflictsToFile, conflictsFromFile, conflictBetween } from './cognition-conflicts-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

export const WORDS = Object.freeze(['m', 'f', 'n']);
export const PARENT_KINDS = Object.freeze(['birth', 'adoptive', 'step', 'guardian']);
export const PARTNER_KINDS = Object.freeze(['spouse', 'partner', 'engaged', 'ex', 'widowed']);
export const KIN_CAPS = Object.freeze({ people: 500, parents: 1000, partners: 500 });

/** Parent kinds that make a full parent for working out siblings, grandparents and cousins. */
const BLOODLIKE = new Set(['birth', 'adoptive']);
/** Partner kinds that make in-laws and step relations. */
const BOUND = new Set(['spouse', 'widowed']);
const TOGETHER = new Set(['spouse', 'partner', 'widowed']);

let counter = 0;
export function kinId(prefix) {
    counter = (counter + 1) % 1296;
    return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
}

const fold = (s) => str(s).toLowerCase();
/** The key a person has in a world's tree. */
export const personKey = (id, name) => (str(id, 120) ? `c:${str(id, 120)}` : (fold(name) ? `n:${fold(name).slice(0, 80)}` : ''));

export function normalizeSecret(raw) {
    if (raw === true) return { on: true, knownBy: [], cover: '' };
    const s = isObj(raw) ? raw : {};
    const knownBy = [...new Set((Array.isArray(s.knownBy) ? s.knownBy : []).map(k => str(k, 200)).filter(Boolean))].slice(0, 40);
    return { on: Boolean(s.on), knownBy, cover: str(s.cover, 300) };
}

export function normalizePerson(raw) {
    const p = isObj(raw) ? raw : {};
    const id = str(p.id, 120);
    const name = str(p.name, 80);
    const key = str(p.key, 200) || personKey(id, name);
    return {
        key, id, name, died: Boolean(p.died), words: oneOf(p.words, WORDS, 'n'), note: str(p.note, 300),
        // A parent or relative nobody knows (an unknown father): a place in the tree, never a name in the story.
        unknown: !id && Boolean(p.unknown),
        // The family name picked for the family this person is in (see familyGroups).
        family: str(p.family, 60),
    };
}

/**
 * A secret on everything between two people: whatever they are to each other (stepsiblings,
 * cousins, half-siblings) is known only to `knownBy`, which may leave out the two themselves.
 */
export function normalizePairSecret(raw) {
    const s = isObj(raw) ? raw : {};
    const [a, b] = [str(s.a, 200), str(s.b, 200)];
    const sec = normalizeSecret({ ...s, on: true });
    return { id: str(s.id, 60) || kinId('ks'), a, b, knownBy: sec.knownBy, cover: sec.cover };
}

/** The secret on everything between two people, or null. */
export function pairSecretOf(world, a, b) {
    return (world.pairSecrets || []).find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;
}

/**
 * Whether `viewer` (a person key, or null for everyone) may know how `a` and `b` are related. When the
 * secret is in the links themselves (cousins to everyone, brothers in secret), what the viewer can work
 * out from the links they know of is only what everyone believes, so it stays in the open.
 */
export function pairVisible(world, a, b, viewer = null) {
    const s = pairSecretOf(world, a, b);
    return !s || Boolean(viewer && s.knownBy.includes(viewer)) || pairTruth(world, s).links.length > 0;
}

const sameKnowers = (a, b) => a.length === b.length && a.every(k => b.includes(k));

/** The links that make `r` (an entry of relativesOf for `a`) true, for whoever is related through people in between. */
function linksBetween(world, a, r) {
    const b = r.key;
    const up = (x) => world.parents.filter(l => l.child === x && BLOODLIKE.has(l.kind));
    const shared = (x, y) => {
        const theirs = up(y);
        return up(x).flatMap(l => { const m = theirs.find(o => o.parent === l.parent); return m ? [l, m] : []; });
    };
    const to = (p, c) => world.parents.filter(l => l.parent === p && l.child === c);
    if (r.rel === 'sibling' || r.rel === 'half') return shared(a, b);
    if (r.rel === 'auntuncle') return [...to(r.via, a), ...shared(r.via, b)];
    if (r.rel === 'nibling') return [...to(r.via, b), ...shared(r.via, a)];
    if (r.rel === 'cousin') return [...to(r.via, b), ...up(a).flatMap(l => { const s = shared(l.parent, r.via); return s.length ? [l, ...s] : []; })];
    if (r.rel === 'stepsibling') {
        const [mine, theirs] = [a, b].map(x => world.parents.filter(l => l.child === x).map(l => l.parent));
        return world.partners.filter(l => (mine.includes(l.a) && theirs.includes(l.b)) || (mine.includes(l.b) && theirs.includes(l.a)));
    }
    return [];
}

/**
 * What a secret between two people is really about: { r, links }. r is what `b` is to `a` in truth
 * (an entry of relativesOf, or null), and links are the secret links that were made for it. No links
 * means the tree itself is open and only the pair is hidden.
 */
export function pairTruth(world, s) {
    const of = (opts) => relativesOf(world, s.a, { ...opts, every: true }).filter(r => r.key === s.b);
    const all = of({});
    const open = new Set(of({ visible: publicOnly }).map(r => (r.rel === 'half' ? 'sibling' : r.rel)));
    for (const r of all) {
        if (open.has(r.rel === 'half' ? 'sibling' : r.rel)) continue;
        const links = [...new Set(linksBetween(world, s.a, r))].filter(l => l.secret.on && sameKnowers(l.secret.knownBy, s.knownBy));
        if (links.length) return { r, links };
    }
    return { r: all[0] || null, links: [] };
}

/**
 * A new unknown relative, named for whom they belong to so files can tell them apart:
 * "Unknown father of Wren Halloway".
 */
export function addUnknownPerson(world, what, ofName, words = 'n') {
    // Named for the nearest known person: a sibling of Edelgard's unknown sibling is one more
    // "Unknown sibling of Edelgard", and anyone else further out is "in Edelgard's family".
    let root = str(ofName, 80) || 'someone';
    const chain = [];
    for (let m; (m = /^Unknown (.+?) (?:of|in) (.+?)(?:'s family)?(?: \(\d+\))?$/.exec(root));) { chain.push(m[1]); root = m[2]; }
    const SAME = ['sibling', 'brother', 'sister', 'stepsibling', 'stepbrother', 'stepsister', 'cousin'];
    const base = !chain.length ? `Unknown ${what} of ${root}`
        : chain.length === 1 && SAME.includes(chain[0]) && SAME.includes(what) && (chain[0].startsWith('step') === what.startsWith('step')) && (chain[0] === 'cousin') === (what === 'cousin')
            ? `Unknown ${what} of ${root}`
            : `Unknown ${what} in ${root}'s family`;
    let name = base;
    for (let i = 2; world.people.some(p => fold(p.name) === fold(name)); i++) name = `${base} (${i})`;
    const p = normalizePerson({ name, words, unknown: true });
    world.people.push(p);
    return p;
}

export function normalizeParentLink(raw) {
    const l = isObj(raw) ? raw : {};
    return {
        id: str(l.id, 60) || kinId('kp'),
        parent: str(l.parent, 200), child: str(l.child, 200),
        kind: oneOf(l.kind, PARENT_KINDS, 'birth'),
        secret: normalizeSecret(l.secret), note: str(l.note, 300),
    };
}

export function normalizePartnerLink(raw) {
    const l = isObj(raw) ? raw : {};
    const [a, b] = [str(l.a, 200), str(l.b, 200)];
    return {
        id: str(l.id, 60) || kinId('kr'),
        a, b, kind: oneOf(l.kind, PARTNER_KINDS, 'spouse'),
        secret: normalizeSecret(l.secret), note: str(l.note, 300),
    };
}

export function emptyWorld() {
    return { people: [], parents: [], partners: [], circles: [], conflicts: [], standing: [], reputation: [], pairSecrets: [] };
}

/** Whether `a` is an ancestor of `b` through any parent link (or is `b`). */
export function isAncestor(world, a, b, seen = new Set()) {
    if (a === b) return true;
    if (seen.has(b)) return false;
    seen.add(b);
    for (const l of world.parents) if (l.child === b && isAncestor(world, a, l.parent, seen)) return true;
    return false;
}

/**
 * Why a parent link cannot go in, or '' when it can: nobody is their own parent or ancestor, a
 * pair is linked once, and a child has at most two birth parents. Secret birth parents are counted
 * apart from the open ones: a child can have the two everyone believes in and the two only some know of.
 */
export function parentProblem(world, parent, child, kind = 'birth', ignoreId = '', secret = false) {
    if (!parent || !child) return 'Pick both people.';
    if (parent === child) return 'Nobody can be their own parent.';
    const links = world.parents.filter(l => l.id !== ignoreId);
    if (links.some(l => l.parent === parent && l.child === child)) return 'That link is already there.';
    if (links.some(l => l.parent === child && l.child === parent)) return 'That would make each the parent of the other.';
    if (isAncestor({ parents: links }, child, parent)) return 'That would make someone their own ancestor.';
    if (kind === 'birth' && links.filter(l => l.child === child && l.kind === 'birth' && Boolean(l.secret?.on) === Boolean(secret)).length >= 2) return `That child already has two ${secret ? 'secret ' : ''}birth parents.`;
    return '';
}

/** One world's record, repaired: unknown people dropped from links, loops and repeats left out. */
export function normalizeWorld(raw) {
    const r = isObj(raw) ? raw : {};
    const out = emptyWorld();
    const keys = new Set();
    for (const p of Array.isArray(r.people) ? r.people : []) {
        const person = normalizePerson(p);
        if (!person.key || keys.has(person.key) || (!person.id && !person.name)) continue;
        keys.add(person.key);
        out.people.push(person);
        if (out.people.length >= KIN_CAPS.people) break;
    }
    const known = (k) => keys.has(k);
    const fixKnown = (s) => ({ ...s, knownBy: s.knownBy.filter(known) });
    for (const l of Array.isArray(r.parents) ? r.parents : []) {
        const link = normalizeParentLink(l);
        if (!known(link.parent) || !known(link.child) || out.parents.some(x => x.id === link.id)) continue;
        if (parentProblem(out, link.parent, link.child, link.kind, '', link.secret.on)) continue;
        link.secret = fixKnown(link.secret);
        out.parents.push(link);
        if (out.parents.length >= KIN_CAPS.parents) break;
    }
    for (const l of Array.isArray(r.partners) ? r.partners : []) {
        const link = normalizePartnerLink(l);
        if (!known(link.a) || !known(link.b) || link.a === link.b || out.partners.some(x => x.id === link.id)) continue;
        if (out.partners.some(x => (x.a === link.a && x.b === link.b) || (x.a === link.b && x.b === link.a))) continue;
        link.secret = fixKnown(link.secret);
        out.partners.push(link);
        if (out.partners.length >= KIN_CAPS.partners) break;
    }
    out.circles = normalizeCircles(r.circles, keys);
    out.conflicts = normalizeConflicts(r.conflicts, out.circles);
    out.standing = normalizeStandings(r.standing, out.circles);
    out.reputation = normalizeReputations(r.reputation, out.circles);
    for (const x of Array.isArray(r.pairSecrets) ? r.pairSecrets : []) {
        const sec = normalizePairSecret(x);
        if (!known(sec.a) || !known(sec.b) || sec.a === sec.b || pairSecretOf(out, sec.a, sec.b)) continue;
        sec.knownBy = sec.knownBy.filter(known);
        out.pairSecrets.push(sec);
        if (out.pairSecrets.length >= KIN_CAPS.partners) break;
    }
    return out;
}

/** Every world's record ({ [world]: record }), repaired. */
export function normalizeWorlds(raw) {
    const out = {};
    for (const [world, rec] of Object.entries(isObj(raw) ? raw : {})) out[str(world, 120)] = normalizeWorld(rec);
    return out;
}

/** Whether a world's record has anything in it. */
export const worldHasKin = (w) => Boolean(w && (w.parents.length || w.partners.length));

/* ---- people ---------------------------------------------------------------------------- */

export function personOf(world, key) {
    return world.people.find(p => p.key === key) || null;
}

/**
 * The person for a card or a name, added to the world when missing.
 * @param {object} world
 * @param {{ id?: string, name: string, words?: string }} who
 */
export function ensurePerson(world, who) {
    const key = personKey(who.id, who.name);
    if (!key) return null;
    let p = personOf(world, key);
    if (!p && !who.id) {
        // A name-only entry for someone who is a card in this world is that card.
        p = world.people.find(x => fold(x.name) === fold(who.name)) || null;
    }
    if (p) return p;
    p = normalizePerson({ key, id: who.id, name: who.name, words: who.words });
    world.people.push(p);
    return p;
}

/**
 * A name lookup over a world: the display name of a key (a card's current name, else the saved
 * one), and the key for a name typed or read in the story.
 * @param {object} world
 * @param {object[]} cards The characters of this world.
 */
export function kinNames(world, cards = []) {
    const byId = new Map((cards || []).filter(c => c?.id).map(c => [String(c.id), c]));
    const nameOf = (key) => {
        const p = personOf(world, key);
        if (!p) return '';
        return (p.id && byId.get(p.id)?.name) || p.name;
    };
    const keyOf = (name) => {
        const n = fold(name);
        if (!n) return '';
        for (const p of world.people) if (fold(nameOf(p.key)) === n) return p.key;
        for (const c of cards || []) {
            if (fold(c.name) === n || (c.aliases || []).some(a => !a?.isRegex && fold(a?.pattern) === n)) return personKey(c.id, c.name);
        }
        return '';
    };
    return { nameOf, keyOf };
}

/* ---- working out kin --------------------------------------------------------------------- */

const visibleTo = (viewer) => (link) => !link.secret.on || (viewer && link.secret.knownBy.includes(viewer));
const publicOnly = (link) => !link.secret.on;
const BY_MARRIAGE = new Set(['stepparent', 'stepchild', 'stepsibling', 'parentinlaw', 'childinlaw', 'siblinginlaw']);

/**
 * Everyone one person is related to, closest first, each once:
 * { key, rel, kind, via } where rel is parent, child, partner, sibling, half, stepsibling,
 * stepparent, stepchild, grandparent, grandchild, auntuncle, nibling, cousin, parentinlaw,
 * childinlaw or siblinginlaw; kind is the parent or partner link's kind; via is the person in
 * between (the parent of an aunt, the sibling of a niece).
 *
 * @param {object} world
 * @param {string} key
 * @param {{ visible?: (link) => boolean, every?: boolean }} [opts] visible: which links count (all of
 *   them by default); every: someone related in more ways than one has an entry for each.
 */
export function relativesOf(world, key, { visible = () => true, every = false } = {}) {
    const parents = world.parents.filter(visible);
    const partners = world.partners.filter(visible);
    const up = (x, kinds = BLOODLIKE) => parents.filter(l => l.child === x && kinds.has(l.kind)).map(l => l.parent);
    const down = (x, kinds = BLOODLIKE) => parents.filter(l => l.parent === x && kinds.has(l.kind)).map(l => l.child);
    const partnersOf = (x, kinds = TOGETHER) => partners.filter(l => kinds.has(l.kind) && (l.a === x || l.b === x)).map(l => (l.a === x ? l.b : l.a));
    const siblingsOf = (x) => {
        const mine = new Set(up(x));
        const out = [];
        for (const p of mine) {
            for (const y of down(p)) {
                if (y === x || out.some(s => s.key === y)) continue;
                const theirs = new Set(up(y));
                const shared = [...mine].filter(k => theirs.has(k)).length;
                const half = mine.size >= 2 && theirs.size >= 2 && shared < 2;
                out.push({ key: y, rel: half ? 'half' : 'sibling', via: p });
            }
        }
        return out;
    };

    const out = [];
    const add = (r) => { if (r.key && r.key !== key && !out.some(x => x.key === r.key && (!every || x.rel === r.rel))) out.push({ kind: '', via: '', ...r }); };

    for (const l of parents) if (l.child === key) add({ key: l.parent, rel: 'parent', kind: l.kind });
    for (const l of parents) if (l.parent === key) add({ key: l.child, rel: 'child', kind: l.kind });
    for (const l of partners) if (l.a === key || l.b === key) add({ key: l.a === key ? l.b : l.a, rel: 'partner', kind: l.kind });
    const sibs = siblingsOf(key);
    for (const s of sibs) add(s);
    // Step relations: a parent's partner who is not a parent, and their children.
    const myParents = up(key);
    for (const p of myParents) for (const s of partnersOf(p, BOUND)) if (!myParents.includes(s)) add({ key: s, rel: 'stepparent', via: p });
    for (const s of partnersOf(key, BOUND)) for (const c of down(s)) if (!down(key).includes(c)) add({ key: c, rel: 'stepchild', via: s });
    for (const p of [...myParents, ...up(key, new Set(['step']))]) {
        for (const s of [...partnersOf(p, BOUND), p]) {
            for (const y of [...down(s), ...down(s, new Set(['step']))]) if (!sibs.some(x => x.key === y)) add({ key: y, rel: 'stepsibling', via: s });
        }
    }
    for (const p of myParents) for (const g of up(p)) add({ key: g, rel: 'grandparent', via: p });
    for (const c of down(key)) for (const g of down(c)) add({ key: g, rel: 'grandchild', via: c });
    for (const p of myParents) for (const s of siblingsOf(p)) add({ key: s.key, rel: 'auntuncle', via: p });
    for (const s of sibs) for (const n of down(s.key)) add({ key: n, rel: 'nibling', via: s.key });
    for (const p of myParents) for (const s of siblingsOf(p)) for (const c of down(s.key)) add({ key: c, rel: 'cousin', via: s.key });
    for (const s of partnersOf(key, BOUND)) {
        for (const p of up(s)) add({ key: p, rel: 'parentinlaw', via: s });
        for (const x of siblingsOf(s)) add({ key: x.key, rel: 'siblinginlaw', via: s });
    }
    for (const s of sibs) for (const x of partnersOf(s.key, BOUND)) add({ key: x, rel: 'siblinginlaw', via: s.key });
    for (const c of down(key)) for (const x of partnersOf(c, BOUND)) add({ key: x, rel: 'childinlaw', via: c });
    // Two people joined by a link the viewer may not see are not shown as step family or in-laws
    // either: a secret father married to the mother is not "a stepfather" to those who do not know.
    // What they are openly by blood or marriage (an uncle, a cousin) is what everyone believes, and stays.
    const hidden = new Set([
        ...world.parents.filter(l => !visible(l) && (l.parent === key || l.child === key)).map(l => (l.parent === key ? l.child : l.parent)),
        ...world.partners.filter(l => !visible(l) && (l.a === key || l.b === key)).map(l => (l.a === key ? l.b : l.a)),
    ]);
    return hidden.size ? out.filter(r => !hidden.has(r.key) || !BY_MARRIAGE.has(r.rel)) : out;
}

const W = (m, f, n) => ({ m, f, n });
const NOUNS = Object.freeze({
    parent: { birth: W('father', 'mother', 'parent'), adoptive: W('adoptive father', 'adoptive mother', 'adoptive parent'), step: W('stepfather', 'stepmother', 'stepparent'), guardian: W('guardian', 'guardian', 'guardian') },
    child: { birth: W('son', 'daughter', 'child'), adoptive: W('adopted son', 'adopted daughter', 'adopted child'), step: W('stepson', 'stepdaughter', 'stepchild'), guardian: W('ward', 'ward', 'ward') },
    partner: {
        spouse: W('husband', 'wife', 'spouse'), partner: W('partner', 'partner', 'partner'), engaged: W('fiancé', 'fiancée', 'betrothed'),
        ex: W('former husband', 'former wife', 'former partner'), widowed: W('husband', 'wife', 'spouse'),
    },
    sibling: W('brother', 'sister', 'sibling'),
    half: W('half-brother', 'half-sister', 'half-sibling'),
    stepsibling: W('stepbrother', 'stepsister', 'stepsibling'),
    stepparent: W('stepfather', 'stepmother', 'stepparent'),
    stepchild: W('stepson', 'stepdaughter', 'stepchild'),
    grandparent: W('grandfather', 'grandmother', 'grandparent'),
    grandchild: W('grandson', 'granddaughter', 'grandchild'),
    auntuncle: W('uncle', 'aunt', ''),
    nibling: W('nephew', 'niece', ''),
    cousin: W('cousin', 'cousin', 'cousin'),
    parentinlaw: W('father-in-law', 'mother-in-law', 'parent-in-law'),
    childinlaw: W('son-in-law', 'daughter-in-law', 'child-in-law'),
    siblinginlaw: W('brother-in-law', 'sister-in-law', 'sibling-in-law'),
});

/** The word for what a relative is, in that relative's own family words ('' when the neutral set has none). */
export function kinWord(r, words = 'n') {
    const table = NOUNS[r.rel];
    if (!table) return '';
    const set = table.m ? table : table[r.kind] || Object.values(table)[0];
    return set[words] ?? set.n ?? '';
}

/** A short label for a relative, never empty (used for ties and the views). */
export function kinLabel(r, words = 'n') {
    const w = kinWord(r, words);
    if (w) return w;
    if (r.rel === 'auntuncle') return "parent's sibling";
    if (r.rel === 'nibling') return "sibling's child";
    return 'relative';
}

/** Which relatives make a pair family (the family lock): everyone but partners and in-laws. */
export const isFamilyRel = (rel) => !['partner', 'parentinlaw', 'childinlaw', 'siblinginlaw'].includes(rel);

/**
 * One fact as a sentence with names: "Byleth is Jeralt's son." or "Sitri was Byleth's mother.
 * Sitri died." No pronouns, no IDs, no arrows.
 */
export function kinSentence(world, holder, r, nameOf) {
    const h = nameOf(holder);
    const x = nameOf(r.key);
    if (!h || !x) return '';
    const p = personOf(world, r.key);
    if (p?.unknown || personOf(world, holder)?.unknown) return '';
    const past = Boolean(p?.died) || r.kind === 'widowed';
    const verb = past ? 'was' : 'is';
    const word = kinWord(r, p?.words || 'n');
    let line;
    if (word) line = `${x} ${verb} ${h}'s ${word}.`;
    else if (r.rel === 'auntuncle') line = personOf(world, r.via)?.unknown || !nameOf(r.via) ? `${x} ${verb} a sibling of one of ${h}'s parents.` : `${x} ${verb} a sibling of ${h}'s parent ${nameOf(r.via)}.`;
    else if (r.rel === 'nibling') line = personOf(world, r.via)?.unknown || !nameOf(r.via) ? `${x} ${verb} a child of one of ${h}'s siblings.` : `${x} ${verb} a child of ${h}'s sibling ${nameOf(r.via)}.`;
    else return '';
    if (p?.died) line += ` ${x} died.`;
    return line;
}

/**
 * A person's family as sentences, from what the holder may know: public links and secret links
 * the holder is listed on. Lines that rest on a secret go under Secrets through the sync, so by
 * default only public links count.
 * @returns {{ key: string, rel: string, line: string, family: boolean }[]}
 */
export function familyLines(world, holder, nameOf, { viewer = null } = {}) {
    const visible = viewer ? visibleTo(viewer) : publicOnly;
    return relativesOf(world, holder, { visible })
        .filter(r => pairVisible(world, holder, r.key, viewer) && !personOf(world, r.key)?.unknown)
        .map(r => ({ key: r.key, rel: r.rel, kind: r.kind, via: r.via, line: kinSentence(world, holder, r, nameOf), family: isFamilyRel(r.rel) }))
        .filter(x => x.line);
}

/**
 * Ties the tree writes into a chat: one for each side of each pair whose two people are in the
 * roster, worded from the holder's side, with the family lock for family. A side that rests on a
 * secret the holder is not listed on is left out.
 *
 * @param {object} world
 * @param {object} roster makeRoster(...)
 * @param {(key: string) => string} nameOf
 * @returns {{ from: string, to: string, label: string, note: string, family: boolean, summary: string, key: string }[]}
 */
export function kinTies(world, roster, nameOf) {
    const rosterId = (key) => {
        const p = personOf(world, key);
        if (!p) return '';
        if (p.id && roster.has(p.id)) return p.id;
        return roster.idOf(nameOf(key)) || '';
    };
    const out = [];
    for (const p of world.people) {
        const from = rosterId(p.key);
        if (!from) continue;
        for (const r of relativesOf(world, p.key, { visible: visibleTo(p.key) })) {
            if (!pairVisible(world, p.key, r.key, p.key)) continue;
            const to = rosterId(r.key);
            if (!to || to === from) continue;
            const other = personOf(world, r.key);
            out.push({
                from, to, label: kinLabel(r, other?.words || 'n'), note: '', family: isFamilyRel(r.rel),
                summary: kinSentence(world, p.key, r, nameOf), key: `kin:${p.key}>${r.key}`,
            });
        }
    }
    return out;
}

/* ---- the views ---------------------------------------------------------------------------- */

/**
 * The tree around one person, for the Family tab: parents (with "unknown" for a missing birth
 * parent of someone who has one), partners, siblings, children, and the grandparents above.
 * Every entry carries what that person is to the one in the middle.
 */
export function treeAround(world, key, nameOf) {
    const rels = relativesOf(world, key);
    const label = (r) => kinLabel(r, personOf(world, r.key)?.words || 'n');
    const entry = (r, link = null) => ({
        key: r.key, name: nameOf(r.key), label: label(r), died: Boolean(personOf(world, r.key)?.died),
        kind: r.kind, rel: r.rel, secret: Boolean(link?.secret?.on), linkId: link?.id || '', cover: link?.secret?.cover || '',
    });
    const parentLink = (r) => world.parents.find(l => (r.rel === 'parent' ? l.parent === r.key && l.child === key : l.parent === key && l.child === r.key));
    const partnerLink = (r) => world.partners.find(l => (l.a === key && l.b === r.key) || (l.b === key && l.a === r.key));
    const parents = rels.filter(r => r.rel === 'parent').map(r => entry(r, parentLink(r)));
    const birth = parents.filter(p => p.kind === 'birth').length;
    return {
        key, name: nameOf(key), person: personOf(world, key),
        grandparents: rels.filter(r => r.rel === 'grandparent').map(r => ({ ...entry(r), via: nameOf(r.via) })),
        parents,
        unknownParents: birth === 1 ? 1 : 0,
        partners: rels.filter(r => r.rel === 'partner').map(r => entry(r, partnerLink(r))),
        siblings: rels.filter(r => ['sibling', 'half', 'stepsibling'].includes(r.rel)).map(r => entry(r)),
        children: rels.filter(r => r.rel === 'child').map(r => entry(r, parentLink(r))),
        others: rels.filter(r => !['parent', 'grandparent', 'partner', 'sibling', 'half', 'stepsibling', 'child'].includes(r.rel)).map(r => ({ ...entry(r), via: nameOf(r.via) })),
    };
}

/* ---- removing ---------------------------------------------------------------------------- */

/** Removes a person and every link and membership of theirs. */
export function removePerson(world, key) {
    world.people = world.people.filter(p => p.key !== key);
    world.parents = world.parents.filter(l => l.parent !== key && l.child !== key);
    world.partners = world.partners.filter(l => l.a !== key && l.b !== key);
    for (const l of [...world.parents, ...world.partners]) l.secret.knownBy = l.secret.knownBy.filter(k => k !== key);
    for (const c of world.circles) c.members = c.members.filter(m => m.key !== key);
    world.pairSecrets = (world.pairSecrets || []).filter(x => x.a !== key && x.b !== key);
    for (const x of world.pairSecrets) x.knownBy = x.knownBy.filter(k => k !== key);
}

/** A person with no link, no circle and no secret left is dropped, unless they are a card. */
export function pruneNameOnly(world) {
    const used = new Set([
        ...world.parents.flatMap(l => [l.parent, l.child]), ...world.partners.flatMap(l => [l.a, l.b]),
        ...world.circles.flatMap(c => c.members.map(m => m.key)),
        ...[...world.parents, ...world.partners].flatMap(l => (l.secret.on ? l.secret.knownBy : [])),
        ...(world.pairSecrets || []).flatMap(x => [x.a, x.b, ...x.knownBy]),
    ]);
    world.people = world.people.filter(p => p.id || used.has(p.key));
}

/* ---- transfer: by name ------------------------------------------------------------------- */

/**
 * A world's record by name only, for a file: card IDs differ between installs, so each person
 * goes by name and is matched to a card of that name when it comes back in.
 */
export function worldToFile(world, nameOf) {
    const name = (key) => nameOf(key) || personOf(world, key)?.name || '';
    return {
        people: world.people.map(p => ({ name: name(p.key), died: p.died, words: p.words, note: p.note, ...(p.unknown ? { unknown: true } : {}), ...(p.family ? { family: p.family } : {}) })),
        parents: world.parents.map(l => ({ parent: name(l.parent), child: name(l.child), kind: l.kind, note: l.note, secret: fileSecret(l.secret, name) })),
        partners: world.partners.map(l => ({ a: name(l.a), b: name(l.b), kind: l.kind, note: l.note, secret: fileSecret(l.secret, name) })),
        circles: world.circles.map(c => ({
            name: c.name, kind: c.kind, inside: world.circles.find(x => x.id === c.parentId)?.name || '', about: c.about, aliases: c.aliases, secret: c.secret,
            ...(c.ranked ? { ranked: true } : {}),
            members: c.members.map(m => ({ name: name(m.key), role: m.role, secret: m.secret, note: m.note, ...(m.rank ? { rank: m.rank } : {}) })),
        })),
        conflicts: conflictsToFile(world),
        standing: standingToFile(world),
        reputation: reputationToFile(world),
        pairSecrets: (world.pairSecrets || []).map(x => ({ a: name(x.a), b: name(x.b), knownBy: x.knownBy.map(name).filter(Boolean), cover: x.cover })),
    };
}
const fileSecret = (s, name) => (s.on ? { on: true, knownBy: s.knownBy.map(name).filter(Boolean), cover: s.cover } : undefined);

/**
 * A world's record back from a file, people matched to this install's cards by name (and
 * alias). Someone with no card of that name comes in as a name-only person.
 * @param {object} file worldToFile(...)
 * @param {object[]} cards The characters of the world it goes into.
 */
export function worldFromFile(file, cards = []) {
    const f = isObj(file) ? file : {};
    const world = emptyWorld();
    const keyFor = (name) => {
        const n = str(name, 80);
        if (!n) return '';
        const card = (cards || []).find(c => fold(c.name) === fold(n)) || (cards || []).find(c => (c.aliases || []).some(a => !a?.isRegex && fold(a?.pattern) === fold(n)));
        const p = ensurePerson(world, card ? { id: card.id, name: card.name } : { name: n });
        return p?.key || '';
    };
    for (const p of Array.isArray(f.people) ? f.people : []) {
        const key = keyFor(p?.name);
        const person = key && personOf(world, key);
        if (!person) continue;
        person.died = Boolean(p.died);
        person.words = oneOf(p.words, WORDS, 'n');
        person.note = str(p.note, 300);
        person.unknown = !person.id && Boolean(p.unknown);
        person.family = str(p.family, 60);
    }
    const sec = (s) => (isObj(s) && s.on ? { on: true, knownBy: (s.knownBy || []).map(keyFor).filter(Boolean), cover: str(s.cover, 300) } : null);
    for (const l of Array.isArray(f.parents) ? f.parents : []) {
        world.parents.push({ parent: keyFor(l?.parent), child: keyFor(l?.child), kind: l?.kind, note: l?.note, secret: sec(l?.secret) });
    }
    for (const l of Array.isArray(f.partners) ? f.partners : []) {
        world.partners.push({ a: keyFor(l?.a), b: keyFor(l?.b), kind: l?.kind, note: l?.note, secret: sec(l?.secret) });
    }
    const circles = (Array.isArray(f.circles) ? f.circles : []).filter(isObj).map(c => ({ ...c, id: kinId('kc') }));
    for (const c of circles) {
        c.parentId = circles.find(x => fold(x.name) === fold(c.inside) && x !== c)?.id || '';
        c.members = (Array.isArray(c.members) ? c.members : []).map(m => ({ key: keyFor(m?.name), role: m?.role, secret: m?.secret, note: m?.note, rank: m?.rank }));
    }
    world.circles = circles;
    world.conflicts = conflictsFromFile(f.conflicts, normalizeCircles(structuredClone(circles)));
    world.standing = standingFromFile(f.standing, normalizeCircles(structuredClone(circles)));
    world.reputation = reputationFromFile(f.reputation, normalizeCircles(structuredClone(circles)));
    for (const x of Array.isArray(f.pairSecrets) ? f.pairSecrets : []) {
        if (!isObj(x)) continue;
        world.pairSecrets.push({ a: keyFor(x.a), b: keyFor(x.b), knownBy: (x.knownBy || []).map(keyFor).filter(Boolean), cover: x.cover });
    }
    return normalizeWorld(world);
}

/**
 * One part of a whole file (worldToFile): the family tree (its people, links and the secrets
 * between two) or the circles (their members, the circles, their conflicts, how they stand and what they think of people).
 * @param {object} file
 * @param {'tree'|'circles'} part
 */
export function partOf(file, part) {
    const f = isObj(file) ? file : {};
    const list = (x) => (Array.isArray(x) ? x : []);
    const keep = new Set(part === 'tree'
        ? [...list(f.parents).flatMap(l => [l?.parent, l?.child]), ...list(f.partners).flatMap(l => [l?.a, l?.b]), ...list(f.pairSecrets).flatMap(x => [x?.a, x?.b, ...list(x?.knownBy)]),
            ...[...list(f.parents), ...list(f.partners)].flatMap(l => list(l?.secret?.knownBy))]
        : list(f.circles).flatMap(c => list(c?.members).map(m => m?.name)));
    const out = { people: list(f.people).filter(p => keep.has(p?.name)) };
    if (part === 'tree') Object.assign(out, { parents: list(f.parents), partners: list(f.partners), pairSecrets: list(f.pairSecrets) });
    else Object.assign(out, { circles: list(f.circles), conflicts: list(f.conflicts), standing: list(f.standing), reputation: list(f.reputation) });
    return out;
}

/**
 * Lays a file's world over one already here: people, links and circles not there yet are added,
 * nothing already there is changed or removed.
 */
export function mergeWorld(into, add) {
    const out = normalizeWorld(into);
    const extra = normalizeWorld(add);
    for (const p of extra.people) {
        const had = personOf(out, p.key);
        if (!had) out.people.push(p);
        else if (!had.family && p.family) had.family = p.family;
    }
    for (const l of extra.parents) if (!parentProblem(out, l.parent, l.child, l.kind, '', l.secret.on)) out.parents.push(l);
    for (const l of extra.partners) {
        if (!out.partners.some(x => (x.a === l.a && x.b === l.b) || (x.a === l.b && x.b === l.a))) out.partners.push(l);
    }
    const ids = new Map();
    for (const c of extra.circles) {
        const had = out.circles.find(x => fold(x.name) === fold(c.name));
        if (had) {
            ids.set(c.id, had.id);
            for (const m of c.members) if (!had.members.some(x => x.key === m.key)) had.members.push(m);
        } else {
            ids.set(c.id, c.id);
            out.circles.push(c);
        }
    }
    for (const c of out.circles) if (ids.has(c.parentId)) c.parentId = ids.get(c.parentId);
    for (const x of extra.conflicts) {
        const a = ids.get(x.a);
        const b = x.b ? ids.get(x.b) : '';
        if (!a || (x.b && !b) || conflictBetween(out.conflicts, a, b)) continue;
        out.conflicts.push({ ...x, a, b });
    }
    out.standing = mergeStandings(out.standing, extra.standing, ids);
    out.reputation = mergeReputations(out.reputation, extra.reputation, ids);
    for (const x of extra.pairSecrets || []) if (!pairSecretOf(out, x.a, x.b)) out.pairSecrets.push(x);
    return normalizeWorld(out);
}

/* ---- a chat's own copy ---- */

/** Whether a chat's copy of the tree belongs to the world that is open. A world with no name fits any. */
export function copyFits(copy, activeWorld) {
    if (!isObj(copy) || !isObj(copy.world)) return false;
    return !copy.from || !activeWorld || copy.from === activeWorld;
}

/* ---- a file that can be taken out again ---- */

const KIN_LISTS = ['parents', 'partners', 'circles', 'conflicts', 'standing', 'reputation', 'pairSecrets'];

/** What `after` has that `before` had not: { people: [key], parents: [id], ..., members: ['circle id|key'] }. `was` is an earlier list, kept. */
export function addedTo(before, after, was = {}) {
    const out = { people: [...new Set([...(was.people || []), ...after.people.map(p => p.key).filter(k => !personOf(before, k))])] };
    for (const list of KIN_LISTS) {
        const had = new Set((before[list] || []).map(x => x.id));
        out[list] = [...new Set([...(was[list] || []), ...(after[list] || []).map(x => x.id).filter(id => id && !had.has(id))])];
    }
    const old = new Map(before.circles.map(c => [c.id, new Set(c.members.map(m => m.key))]));
    out.members = [...new Set([...(was.members || []), ...after.circles.filter(c => old.has(c.id)).flatMap(c => c.members.filter(m => !old.get(c.id).has(m.key)).map(m => `${c.id}|${m.key}`))])];
    return out;
}

/** How many of the links and circles in such a list are still there. */
export const stillThere = (world, added) => KIN_LISTS.reduce((n, list) => n + (world[list] || []).filter(x => (added?.[list] || []).includes(x.id)).length, 0);

/** The world without what the list names. Someone it brought stays when anything else has come to use them. */
export function takeOut(world, added) {
    const out = normalizeWorld(world);
    for (const list of KIN_LISTS) out[list] = out[list].filter(x => !(added?.[list] || []).includes(x.id));
    const members = new Set(added?.members || []);
    for (const c of out.circles) {
        c.members = c.members.filter(m => !members.has(`${c.id}|${m.key}`));
        if (c.parentId && !out.circles.some(x => x.id === c.parentId)) c.parentId = '';
    }
    const used = new Set([
        ...out.parents.flatMap(l => [l.parent, l.child, ...l.secret.knownBy]), ...out.partners.flatMap(l => [l.a, l.b, ...l.secret.knownBy]),
        ...out.circles.flatMap(c => c.members.map(m => m.key)), ...out.pairSecrets.flatMap(x => [x.a, x.b, ...x.knownBy]),
    ]);
    out.people = out.people.filter(p => used.has(p.key) || !(added?.people || []).includes(p.key));
    return normalizeWorld(out);
}

/* ---- one tree for everyone (Jessie, Dec 18: "one family tree for everyone with groups as a filter") ---- */

/**
 * Every world's record laid into one: the record kept under '' first, then the others by name.
 * People are matched by card (or by name for someone with no card), circles by name.
 */
export function oneWorldOf(worldKin) {
    const all = isObj(worldKin) ? worldKin : {};
    const names = Object.keys(all).filter(k => k !== '').sort((a, b) => a.localeCompare(b));
    let out = normalizeWorld(all['']);
    for (const name of names) out = mergeWorld(out, all[name]);
    return out;
}

/**
 * The part of the tree a group filter shows: the group's cards and their close family (parents,
 * partners and children), with only the links between them. `group` null shows everyone.
 */
export function groupView(world, cards, group) {
    if (group === null || group === undefined) return world;
    const inGroup = new Set((cards || []).filter(c => c?.id && (c.category || '') === group).map(c => String(c.id)));
    const mine = new Set(world.people.filter(p => p.id && inGroup.has(String(p.id))).map(p => p.key));
    const keep = new Set(mine);
    for (const l of world.parents) if (mine.has(l.parent) || mine.has(l.child)) { keep.add(l.parent); keep.add(l.child); }
    for (const l of world.partners) if (mine.has(l.a) || mine.has(l.b)) { keep.add(l.a); keep.add(l.b); }
    return {
        ...world,
        people: world.people.filter(p => keep.has(p.key)),
        parents: world.parents.filter(l => keep.has(l.parent) && keep.has(l.child)),
        partners: world.partners.filter(l => keep.has(l.a) && keep.has(l.b)),
    };
}

/** Everyone a person is close to: parents and their partners, siblings, children, grandparents, grandchildren, aunts, uncles, nieces, nephews and cousins. */
const NEAR_RELS = new Set(['parent', 'stepparent', 'partner', 'sibling', 'half', 'stepsibling', 'child', 'stepchild', 'grandparent', 'grandchild', 'auntuncle', 'nibling', 'cousin']);

/**
 * One person's part of the tree, for the "Whose family" filter: the world with only their family.
 * @param {string} reach 'near': their close family; 'all': everyone joined to them by any chain of links.
 */
export function personView(world, key, reach = 'near') {
    if (!key || !personOf(world, key)) return world;
    const keep = new Set([key]);
    if (reach === 'all') {
        for (let before = 0; before !== keep.size;) {
            before = keep.size;
            for (const l of world.parents) if (keep.has(l.parent) || keep.has(l.child)) { keep.add(l.parent); keep.add(l.child); }
            for (const l of world.partners) if (keep.has(l.a) || keep.has(l.b)) { keep.add(l.a); keep.add(l.b); }
        }
    } else for (const r of relativesOf(world, key)) if (NEAR_RELS.has(r.rel)) keep.add(r.key);
    return {
        ...world,
        people: world.people.filter(p => keep.has(p.key)),
        parents: world.parents.filter(l => keep.has(l.parent) && keep.has(l.child)),
        partners: world.partners.filter(l => keep.has(l.a) && keep.has(l.b)),
    };
}

/** The circles a group filter shows: those with a member of the group, and the circles they sit inside. */
export function groupCircles(world, cards, group) {
    if (group === null || group === undefined) return world.circles;
    const inGroup = new Set((cards || []).filter(c => c?.id && (c.category || '') === group).map(c => String(c.id)));
    const keys = new Set(world.people.filter(p => p.id && inGroup.has(String(p.id))).map(p => p.key));
    const byId = new Map(world.circles.map(c => [c.id, c]));
    const keep = new Set();
    for (const c of world.circles) {
        if (!c.members.some(m => keys.has(m.key))) continue;
        for (let at = c, n = 0; at && !keep.has(at.id) && n < 50; at = byId.get(at.parentId), n++) keep.add(at.id);
    }
    return world.circles.filter(c => keep.has(c.id));
}
