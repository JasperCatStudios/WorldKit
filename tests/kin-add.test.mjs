import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeWorld, ensurePerson, relativesOf, partOf, kinNames, familyLines, kinTies, worldToFile, worldFromFile, mergeWorld, pairSecretOf, normalizePairSecret, personView,
} from '../src/cognition-kin-core.js';
import { setSecret } from '../src/cognition-kin-secret-core.js';
import { addRelative, nameUnknown, throughOptions } from '../src/cognition-kin-add-core.js';
import { familyGroups, treeLayout, TREE } from '../src/cognition-kin-layout-core.js';
import { makeRoster } from '../src/cognition-store-core.js';

const setup = (...names) => {
    const w = normalizeWorld({});
    const k = {};
    for (const n of names) k[n] = ensurePerson(w, { name: n }).key;
    return { w, k, nameOf: kinNames(w, []).nameOf };
};
const rel = (w, a, b) => relativesOf(w, a).find(r => r.key === b)?.rel || '';

test('a sibling with no known parent gets an unknown shared parent', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Finn Halloway');
    const res = addRelative(w, k['Wren Halloway'], { rel: 'sibling', other: k['Finn Halloway'] }, nameOf);
    assert.ok(res.ok, res.said);
    assert.match(res.said, /an unknown person/);
    assert.equal(rel(w, k['Wren Halloway'], k['Finn Halloway']), 'sibling');
    const unknown = w.people.filter(p => p.unknown);
    assert.equal(unknown.length, 1);
    assert.equal(unknown[0].name, 'Unknown parent of Wren Halloway');
    // The story hears that they are siblings, never about the unknown parent.
    const lines = familyLines(w, k['Wren Halloway'], kinNames(w, []).nameOf).map(x => x.line);
    assert.deepEqual(lines, ["Finn Halloway is Wren Halloway's sibling."]);
});

test('an unknown father, then naming him later', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Aldous Halloway');
    const res = addRelative(w, k['Wren Halloway'], { rel: 'parent', unknown: true, words: 'm' }, nameOf);
    assert.ok(res.ok);
    const u = w.people.find(p => p.unknown);
    assert.equal(u.name, 'Unknown father of Wren Halloway');
    assert.equal(rel(w, k['Wren Halloway'], u.key), 'parent');
    assert.equal(nameUnknown(w, u.key, k['Aldous Halloway']), '');
    assert.equal(rel(w, k['Wren Halloway'], k['Aldous Halloway']), 'parent');
    assert.ok(!w.people.some(p => p.unknown));
});

test('uncles and cousins, through a known parent or an unknown one', () => {
    const { w, k, nameOf } = setup('Wren', 'Aldous', 'Bram', 'Pip', 'Odile');
    addRelative(w, k.Wren, { rel: 'parent', other: k.Aldous, kind: 'birth' }, nameOf);
    assert.deepEqual(throughOptions(w, k.Wren, 'auntuncle').map(x => x.key), [k.Aldous]);
    const u = addRelative(w, k.Wren, { rel: 'auntuncle', other: k.Bram, through: k.Aldous }, nameOf);
    assert.ok(u.ok, u.said);
    assert.equal(rel(w, k.Wren, k.Bram), 'auntuncle');
    assert.equal(rel(w, k.Aldous, k.Bram), 'sibling');
    const c = addRelative(w, k.Wren, { rel: 'cousin', other: k.Pip, through: k.Bram }, nameOf);
    assert.ok(c.ok, c.said);
    assert.equal(rel(w, k.Wren, k.Pip), 'cousin');
    // A cousin with no aunt or uncle in the tree comes through an unknown one.
    const c2 = addRelative(w, k.Wren, { rel: 'cousin', other: k.Odile }, nameOf);
    assert.ok(c2.ok, c2.said);
    assert.equal(rel(w, k.Wren, k.Odile), 'cousin');
});

test('stepsiblings: their parents become married; a pair secret hides it from both', () => {
    const { w, k, nameOf } = setup('Dimitri', 'Edelgard', 'Rhea');
    const res = addRelative(w, k.Dimitri, { rel: 'stepsibling', other: k.Edelgard }, nameOf);
    assert.ok(res.ok, res.said);
    assert.equal(rel(w, k.Dimitri, k.Edelgard), 'stepsibling');
    w.pairSecrets.push(normalizePairSecret({ a: k.Dimitri, b: k.Edelgard, knownBy: [k.Rhea] }));
    const names = kinNames(w, []).nameOf;
    assert.ok(pairSecretOf(w, k.Edelgard, k.Dimitri));
    assert.equal(familyLines(w, k.Dimitri, names).length, 0, 'not in the open lines');
    assert.equal(familyLines(w, k.Dimitri, names, { viewer: k.Dimitri }).length, 0, 'Dimitri does not know');
    assert.equal(familyLines(w, k.Dimitri, names, { viewer: k.Rhea }).length, 1, 'Rhea knows');
    const roster = makeRoster([{ id: 'd', name: 'Dimitri' }, { id: 'e', name: 'Edelgard' }]);
    assert.ok(!kinTies(w, roster, names).some(t => t.from && t.to), 'no stepsibling tie for either');
    // Kept in files and merges.
    const back = worldFromFile(worldToFile(w, names));
    const bn = kinNames(back, []).nameOf;
    const sec = back.pairSecrets[0];
    assert.deepEqual([bn(sec.a), bn(sec.b)].sort(), ['Dimitri', 'Edelgard']);
    assert.deepEqual(sec.knownBy.map(bn), ['Rhea']);
    assert.equal(back.people.filter(p => p.unknown).length, 2);
    assert.equal(mergeWorld(back, worldToFile(w, names) && back).pairSecrets.length, 1);
});

test('a refused relative leaves no unknown person behind', () => {
    const { w, k, nameOf } = setup('A', 'B', 'C');
    addRelative(w, k.B, { rel: 'parent', other: k.A }, nameOf);
    // C's cousin A would need an unknown aunt or uncle as A's third parent... A has one parent,
    // so make A's parents full first: then a cousin link is refused.
    addRelative(w, k.B, { rel: 'parent', unknown: true }, nameOf);
    addRelative(w, k.A, { rel: 'parent', unknown: true }, nameOf);
    addRelative(w, k.A, { rel: 'parent', unknown: true }, nameOf);
    const before = w.people.length;
    const res = addRelative(w, k.C, { rel: 'cousin', other: k.A }, nameOf);
    assert.equal(res.ok, false);
    assert.match(res.said, /two birth parents/);
    assert.equal(w.people.length, before, 'the unknown people made for it are gone');
});

test('separate families get names and room between them', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Aldous Halloway', 'Ivo Vey', 'Marta Vey', 'Solo Person');
    addRelative(w, k['Wren Halloway'], { rel: 'parent', other: k['Aldous Halloway'] }, nameOf);
    addRelative(w, k['Ivo Vey'], { rel: 'parent', other: k['Marta Vey'] }, nameOf);
    let groups = familyGroups(w, kinNames(w, []).nameOf);
    assert.deepEqual(groups.map(g => g.name).sort(), ['The Halloway family', 'The Vey family']);
    assert.ok(groups.every(g => !g.picked));
    for (const key of groups.find(g => g.name === 'The Vey family').keys) w.people.find(p => p.key === key).family = 'House Vey';
    groups = familyGroups(w, kinNames(w, []).nameOf);
    assert.ok(groups.some(g => g.name === 'House Vey' && g.picked));
    const L = treeLayout(w, kinNames(w, []).nameOf);
    assert.equal(L.families.length, 2);
    const [a, b] = L.families.sort((x, y) => x.x - y.x);
    assert.ok(b.x - (a.x + a.width) >= TREE.familyGap - 1, 'room between families');
    for (const n of L.nodes) assert.ok(n.y >= TREE.familyLabel, 'cards sit below the name band');
});

test('the family tree and the circles go in files of their own', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Aldous Halloway', 'Bram Marrow');
    addRelative(w, k['Wren Halloway'], { rel: 'parent', other: k['Aldous Halloway'] }, nameOf);
    w.circles.push({ id: 'c1', name: 'Night Patrol', kind: 'patrol', parentId: '', about: '', aliases: [], secret: false, ranked: false, members: [{ key: k['Bram Marrow'], role: 'watchman', secret: false, note: '', rank: 0 }] });
    const whole = worldToFile(normalizeWorld(w), kinNames(w, []).nameOf);
    const tree = partOf(whole, 'tree');
    const circles = partOf(whole, 'circles');
    assert.deepEqual(tree.people.map(p => p.name).sort(), ['Aldous Halloway', 'Wren Halloway']);
    assert.equal(tree.parents.length, 1);
    assert.equal(tree.circles, undefined);
    assert.deepEqual(circles.people.map(p => p.name), ['Bram Marrow']);
    assert.equal(circles.circles.length, 1);
    assert.equal(circles.parents, undefined);
    // Each comes back on its own, and adds to what is here.
    const empty = normalizeWorld({});
    const t = mergeWorld(empty, worldFromFile(tree));
    assert.equal(t.parents.length, 1);
    assert.equal(t.circles.length, 0);
    const both = mergeWorld(t, worldFromFile(circles));
    assert.equal(both.circles.length, 1);
    assert.equal(both.parents.length, 1);
});

test('ten unknown siblings at once share one unknown parent; cousins share one aunt or uncle', () => {
    const { w, k, nameOf } = setup('Edelgard', 'Lysithea');
    const res = addRelative(w, k.Edelgard, { rel: 'sibling', unknown: true, count: 10 }, nameOf);
    assert.ok(res.ok, res.said);
    assert.match(res.said, /Added 10 unknown siblings, with an unknown person in between/);
    const sibs = relativesOf(w, k.Edelgard).filter(r => r.rel === 'sibling');
    assert.equal(sibs.length, 10);
    assert.equal(w.people.filter(p => p.unknown).length, 11, 'ten siblings and one shared parent');
    assert.equal(new Set(w.people.map(p => p.name)).size, w.people.length, 'every name differs');
    // Any kind works: three unknown cousins, through one unknown aunt or uncle.
    const c = addRelative(w, k.Lysithea, { rel: 'cousin', unknown: true, count: 3 }, nameOf);
    assert.ok(c.ok, c.said);
    assert.equal(relativesOf(w, k.Lysithea).filter(r => r.rel === 'cousin').length, 3);
    assert.equal(relativesOf(w, k.Lysithea).filter(r => r.rel === 'auntuncle').length, 1);
    // A count is only for unknown people, and stays in bounds.
    const one = addRelative(w, k.Lysithea, { rel: 'child', unknown: true, count: 500 }, nameOf);
    assert.match(one.said, /Added 30 unknown children/);
});

test('an unknown made from an unknown is named for the nearest known person', () => {
    const { w, k, nameOf } = setup('Edelgard');
    addRelative(w, k.Edelgard, { rel: 'sibling', unknown: true }, nameOf);
    const sib = w.people.find(p => p.name === 'Unknown sibling of Edelgard');
    assert.ok(sib);
    const names = () => kinNames(w, []).nameOf;
    addRelative(w, sib.key, { rel: 'sibling', unknown: true }, names());
    assert.ok(w.people.some(p => p.name === 'Unknown sibling of Edelgard (2)'), w.people.map(p => p.name).join(', '));
    addRelative(w, sib.key, { rel: 'partner', unknown: true }, names());
    assert.ok(w.people.some(p => p.name === "Unknown partner in Edelgard's family"));
    assert.ok(!w.people.some(p => /Unknown \w+ of Unknown/.test(p.name)));
});

test('a cousin added as a secret is known only to the people listed', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Finn Marsh', 'Ada');
    assert.ok(addRelative(w, k['Wren Halloway'], { rel: 'cousin', other: k['Finn Marsh'] }, nameOf).ok);
    setSecret(w, { a: k['Wren Halloway'], b: k['Finn Marsh'], knownBy: [k.Ada], cover: 'Old friends.' }, nameOf);
    setSecret(w, { a: k['Finn Marsh'], b: k['Wren Halloway'], knownBy: [k.Ada], cover: 'Old friends.' }, nameOf);
    assert.equal(w.pairSecrets.length, 1, 'said twice, kept once');
    const lines = viewer => familyLines(w, k['Wren Halloway'], kinNames(w, []).nameOf, { viewer }).map(x => x.line);
    assert.deepEqual(lines(null), []);
    assert.deepEqual(lines(k['Wren Halloway']), []);
    assert.equal(lines(k.Ada).length, 1);
});

test('a secret parent keeps the secret on the link itself', () => {
    const { w, k, nameOf } = setup('Wren Halloway', 'Aldous');
    addRelative(w, k['Wren Halloway'], { rel: 'parent', other: k.Aldous, kind: 'birth' }, nameOf);
    setSecret(w, { a: k['Wren Halloway'], b: k.Aldous, knownBy: [k.Aldous] }, nameOf);
    assert.equal(w.pairSecrets.length, 0);
    assert.deepEqual([w.parents[0].secret.on, w.parents[0].secret.knownBy], [true, [k.Aldous]]);
});

test('one person\'s family: close, or everyone related', () => {
    const { w, k, nameOf } = setup('Wren', 'Mother', 'Cousin of Mother', 'Child of Cousin', 'Stranger', 'Child of Stranger');
    addRelative(w, k.Wren, { rel: 'parent', other: k.Mother, kind: 'birth' }, nameOf);
    addRelative(w, k.Mother, { rel: 'cousin', other: k['Cousin of Mother'] }, nameOf);
    addRelative(w, k['Cousin of Mother'], { rel: 'child', other: k['Child of Cousin'], kind: 'birth' }, nameOf);
    addRelative(w, k.Stranger, { rel: 'child', other: k['Child of Stranger'], kind: 'birth' }, nameOf);
    const names = (...a) => personView(w, ...a).people.filter(p => !p.unknown).map(p => p.name).sort();
    assert.deepEqual(names(k.Wren), ['Mother', 'Wren']);
    assert.deepEqual(names(k.Mother), ['Cousin of Mother', 'Mother', 'Wren']);
    assert.deepEqual(names(k.Wren, 'all'), ['Child of Cousin', 'Cousin of Mother', 'Mother', 'Wren']);
    assert.equal(personView(w, 'n:nobody'), w);
    assert.equal(treeLayout(personView(w, k.Mother), nameOf).families.length, 1, 'the cousin stays joined to her');
});
