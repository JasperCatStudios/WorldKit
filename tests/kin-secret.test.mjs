import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, ensurePerson, relativesOf, kinNames, familyLines, normalizePairSecret, pruneNameOnly, worldToFile, worldFromFile, parentProblem } from '../src/cognition-kin-core.js';
import { addRelative } from '../src/cognition-kin-add-core.js';
import { SECRET_RELS, setSecret, secretBetween, openSecret, removeSecret, allSecrets, canUnmake, openLine } from '../src/cognition-kin-secret-core.js';
import { syncKinSecrets } from '../src/cognition-kin-story-core.js';
import { knowledgeFor } from '../src/cognition-knowledge-core.js';
import { makeRoster, normalizeStore } from '../src/cognition-store-core.js';

const setup = (...names) => {
    let w = normalizeWorld({});
    const k = {};
    for (const n of names) k[n] = ensurePerson(w, { id: n.toLowerCase(), name: n }).key;
    const nameOf = (x) => kinNames(w, []).nameOf(x);
    const t = {
        k, nameOf, get w() { return w; },
        add: (a, rel, b, x = {}) => { const r = addRelative(w, k[a], { rel, other: k[b], ...x }, nameOf); assert.ok(r.ok, r.said); },
        set: (a, b, is, knownBy, x = {}) => { const r = setSecret(w, { a: k[a], b: k[b], is, knownBy: knownBy.map(n => k[n]), ...x }, nameOf); w = normalizeWorld(structuredClone(w)); return r; },
        line: (a, b, viewer = null) => familyLines(w, k[a], nameOf, { viewer: viewer && k[viewer] }).find(f => f.key === k[b])?.line || '',
        /** Everything one person of the cast is told in the story. */
        told: (who, cast = names) => {
            const roster = makeRoster(cast.map(n => ({ id: n.toLowerCase(), name: n })));
            const store = normalizeStore({});
            syncKinSecrets(store, [{ name: '', world: w, nameOf }], roster, { cast: new Set(cast.map(n => n.toLowerCase())) });
            const got = knowledgeFor(store, roster, who.toLowerCase(), { scene: cast.map(n => n.toLowerCase()) });
            return [...got.secrets, ...got.known].join(' | ');
        },
    };
    return t;
};

test('any relation works for two people with no link, and only those who know can tell', () => {
    for (const x of SECRET_RELS) {
        const t = setup('Ada', 'Bram', 'Cleo');
        const r = t.set('Ada', 'Bram', x.id, ['Ada', 'Cleo']);
        assert.ok(r.ok, `${x.id}: ${r.said}`);
        const now = secretBetween(t.w, t.k.Ada, t.k.Bram);
        assert.equal(now.r.rel, x.rel, x.id);
        assert.deepEqual(now.secret.knownBy, [t.k.Ada, t.k.Cleo], x.id);
        assert.equal(secretBetween(t.w, t.k.Bram, t.k.Ada).secret.knownBy.length, 2, `${x.id}, asked the other way`);
        assert.equal(t.line('Ada', 'Bram'), '', x.id);
        assert.equal(t.line('Bram', 'Ada', 'Bram'), '', `${x.id}: Bram does not know`);
        assert.notEqual(t.line('Ada', 'Bram', 'Cleo'), '', `${x.id}: Cleo knows`);
        assert.match(t.told('Ada'), /secret/i, x.id);
        assert.equal(t.told('Bram'), '', x.id);
        assert.doesNotMatch(t.told('Ada'), /Unknown/, x.id);
        assert.equal(allSecrets(t.w).length, 1, x.id);
        // Undone, nothing is left behind.
        removeSecret(t.w, t.k.Ada, t.k.Bram);
        assert.deepEqual([relativesOf(t.w, t.k.Ada).filter(y => y.key === t.k.Bram).length, t.w.pairSecrets.length], [0, 0], x.id);
        assert.ok(!t.w.parents.some(l => l.secret.on) && !t.w.partners.some(l => l.secret.on), x.id);
    }
});

test('secret siblings: the shared parent does not give it away', () => {
    const t = setup('Ada', 'Bram', 'Father', 'Sister');
    t.add('Ada', 'parent', 'Father');
    t.add('Sister', 'parent', 'Father');
    assert.ok(t.set('Ada', 'Bram', 'sibling', ['Ada', 'Bram']).ok);
    assert.equal(t.line('Bram', 'Father'), '');
    assert.equal(t.line('Bram', 'Sister'), '');
    assert.match(t.line('Ada', 'Sister'), /sibling/);
    assert.equal(t.told('Sister'), '');
    assert.match(t.told('Bram'), /Bram is Ada's sibling|Ada is Bram's sibling/);
});

test('cousins to everyone, siblings in truth, both with full parents', () => {
    const t = setup('Ada', 'Bram', 'Mum', 'Dad', 'Aunt', 'Uncle');
    for (const [c, p] of [['Ada', 'Mum'], ['Ada', 'Dad'], ['Bram', 'Aunt'], ['Bram', 'Uncle']]) t.add(c, 'parent', p);
    t.add('Mum', 'sibling', 'Aunt');
    assert.match(t.line('Ada', 'Bram'), /cousin/);
    const r = t.set('Ada', 'Bram', 'sibling', ['Mum']);
    assert.ok(r.ok, r.said);
    assert.match(t.line('Ada', 'Bram'), /cousin/);
    assert.match(t.line('Ada', 'Bram', 'Ada'), /cousin/);
    assert.match(t.line('Ada', 'Bram', 'Mum'), /sibling/);
    assert.match(t.told('Mum'), /sibling/);
    // It cannot be made known while two other parents stand in the open, and says so.
    assert.match(openSecret(t.w, t.k.Ada, t.k.Bram), /two birth parents/);
    // A new truth takes the place of the old one.
    assert.ok(t.set('Ada', 'Bram', 'partner', ['Ada', 'Bram']).ok);
    assert.equal(t.w.pairSecrets.length, 0);
    assert.match(t.line('Ada', 'Bram'), /cousin/, 'and what everyone knows stays');
    assert.match(t.line('Ada', 'Bram', 'Ada'), /partner/);
});

test('a stepfather who is the real father: everyone goes on believing it', () => {
    const t = setup('Ada', 'Bram');
    t.add('Ada', 'parent', 'Bram', { kind: 'step' });
    assert.ok(t.set('Ada', 'Bram', 'parent', ['Bram']).ok);
    assert.equal(t.w.parents.length, 1);
    assert.equal(t.w.parents[0].kind, 'birth');
    assert.match(t.told('Ada'), /stepparent/);
    assert.match(t.told('Bram'), /Ada is Bram's child/);
});

test('what the tree already has becomes a secret as it is, is changed, and is let out', () => {
    const t = setup('Ada', 'Bram', 'Cleo');
    t.add('Ada', 'stepsibling', 'Bram');
    assert.ok(t.set('Ada', 'Bram', '', ['Cleo']).ok);
    assert.equal(t.line('Ada', 'Bram'), '');
    assert.equal(canUnmake(t.w, t.k.Ada, t.k.Bram), false, 'the tree itself is open');
    t.set('Ada', 'Bram', '', ['Ada'], { cover: 'Neighbours.' });
    assert.equal(t.w.pairSecrets.length, 1);
    assert.match(t.told('Cleo'), /Neighbours/);
    assert.equal(openSecret(t.w, t.k.Ada, t.k.Bram), '');
    assert.match(openLine(t.w, t.k.Ada, t.k.Bram, t.nameOf), /stepsibling/);
});

test('a secret kept the old way opens, and moves to the link itself when saved', () => {
    const t = setup('Ada', 'Bram');
    t.add('Ada', 'partner', 'Bram', { kind: 'spouse' });
    t.w.pairSecrets.push(normalizePairSecret({ a: t.k.Bram, b: t.k.Ada, knownBy: [t.k.Ada], cover: 'Friends.' }));
    const now = secretBetween(t.w, t.k.Ada, t.k.Bram);
    assert.deepEqual([now.r.rel, now.secret.cover, now.secret.knownBy], ['partner', 'Friends.', [t.k.Ada]]);
    t.set('Ada', 'Bram', '', ['Ada', 'Bram']);
    assert.equal(t.w.pairSecrets.length, 0);
    assert.equal(t.w.partners[0].secret.on, true);
});

test('impossible ones are refused with a reason, and a secret goes through a file', () => {
    const t = setup('Ada', 'Bram', 'Cleo');
    t.add('Bram', 'parent', 'Ada');
    t.add('Cleo', 'parent', 'Bram');
    assert.match(setSecret(t.w, { a: t.k.Ada, b: t.k.Cleo, is: 'parent', knownBy: [] }, t.nameOf).said, /own ancestor/);
    assert.match(setSecret(t.w, { a: t.k.Ada, b: t.k.Ada, is: 'parent', knownBy: [] }, t.nameOf).said, /two different/);
    assert.ok(t.set('Ada', 'Cleo', 'partner', ['Ada']).ok);
    const back = worldFromFile(worldToFile(t.w, t.nameOf));
    assert.equal(back.partners[0].secret.on, true);
    // Two parents everyone believes in and two secret ones; not three of either.
    const full = setup('Kid', 'A', 'B', 'C', 'D', 'E');
    full.add('Kid', 'parent', 'A');
    full.add('Kid', 'parent', 'B');
    assert.ok(full.set('Kid', 'C', 'parent', ['C']).ok && full.set('Kid', 'D', 'parent', ['D']).ok);
    assert.equal(full.w.parents.length, 4);
    assert.match(full.set('Kid', 'E', 'parent', ['E']).said, /two secret birth parents/);
    assert.match(parentProblem(full.w, full.k.E, full.k.Kid), /two birth parents/);
});

test('someone with no card who only knows a secret keeps their place', () => {
    const t = setup('Ada', 'Bram');
    const nurse = ensurePerson(t.w, { name: 'Old Nurse' }).key;
    setSecret(t.w, { a: t.k.Ada, b: t.k.Bram, is: 'parent', knownBy: [nurse] }, t.nameOf);
    pruneNameOnly(t.w);
    assert.deepEqual(normalizeWorld(t.w).parents[0].secret.knownBy, [nurse]);
});

/* Jessica, Dec 31: a family tree secret changed by hand turned into a hand-written copy, and the tree wrote its own again beside it. */
test('a family tree secret changed by hand stays one secret, keeps its new words, and the tree still says who knows it', async () => {
    const { editKinByHand } = await import('../src/cognition-kin-story-core.js');
    const { editRecord } = await import('../src/cognition-store-core.js');
    const t = setup('Ada', 'Bram', 'Cleo');
    assert.ok(t.set('Ada', 'Bram', 'sibling', ['Ada', 'Cleo']).ok);
    const roster = makeRoster(['Ada', 'Bram', 'Cleo'].map(n => ({ id: n.toLowerCase(), name: n })));
    const store = normalizeStore({});
    const sync = () => syncKinSecrets(store, [{ name: '', world: t.w, nameOf: t.nameOf }], roster, { cast: new Set(['ada', 'bram', 'cleo']) });
    sync();
    const secrets = () => store.events.filter(e => e.secret);
    assert.equal(secrets().length, 1);
    const [ev] = secrets();
    const words = 'Ada and Bram are siblings, and Ada found out from their mother\'s letters.';
    assert.ok(editKinByHand(store, ev.id, { summary: words, secret: { owners: ev.secret.owners }, participants: ev.participants }, editRecord));
    assert.deepEqual([ev.source.type, ev.hand], ['kin', ['summary']], 'still the tree\'s, with what was changed noted');
    sync();
    const again = normalizeStore(structuredClone(store));
    const after = again.events.filter(e => e.secret);
    assert.equal(after.length, 1, 'no second copy');
    assert.equal(after[0].summary, words, 'the words written by hand stay, through a save too');
    assert.deepEqual(after[0].hand, ['summary']);
    // Who knows it is still the tree's.
    assert.ok(t.set('Ada', 'Bram', 'sibling', ['Ada', 'Bram', 'Cleo']).ok);
    sync();
    assert.equal(secrets().length, 1);
    assert.ok(store.knowledge.some(k => k.holder === 'bram' && k.event_id === ev.id) || ev.secret.owners.includes('bram'), 'Bram is in on it now');
    assert.equal(secrets()[0].summary, words);
    // Anything else is not the tree's, and is edited as before.
    assert.equal(editKinByHand(store, 'no such id', { summary: 'x' }, editRecord), null);
});

/* Jessica, Jan 1: secrets can be deleted from a character's page. A family tree secret deleted there stays deleted in this chat. */
test('a family tree secret deleted by hand is not written again, and its cover story goes with it', async () => {
    const { dropKinEvent } = await import('../src/cognition-kin-story-core.js');
    const t = setup('Ada', 'Bram', 'Cleo');
    assert.ok(t.set('Ada', 'Bram', 'sibling', ['Ada'], { cover: 'Ada and Bram only met last year.' }).ok);
    const roster = makeRoster(['Ada', 'Bram', 'Cleo'].map(n => ({ id: n.toLowerCase(), name: n })));
    const store = normalizeStore({});
    const sync = () => syncKinSecrets(store, [{ name: '', world: t.w, nameOf: t.nameOf }], roster, { cast: new Set(['ada', 'bram', 'cleo']) });
    sync();
    const secret = store.events.find(e => e.secret);
    assert.ok(secret);
    assert.ok(store.events.some(e => e.kind === 'claim'), 'a cover story, told to who is not in on it');
    assert.equal(dropKinEvent(store, secret.id), true);
    sync();
    const again = normalizeStore(structuredClone(store));
    sync.call(null);
    assert.equal(again.events.filter(e => e.source.type === 'kin').length, 0, 'neither comes back, through a save too');
    assert.equal(store.events.filter(e => e.source.type === 'kin').length, 0);
    assert.equal(store.knowledge.filter(k => k.source.type === 'kin').length, 0);
    assert.equal(dropKinEvent(store, 'no such id'), false, 'anything else is deleted as before');
});
