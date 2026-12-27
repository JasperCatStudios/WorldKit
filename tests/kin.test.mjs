import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeWorld, ensurePerson, relativesOf, kinNames, familyLines, kinTies, parentProblem, treeAround,
    worldToFile, worldFromFile, mergeWorld, personKey, addedTo, stillThere, takeOut, copyFits,
} from '../src/cognition-kin-core.js';
import { canNest, membersOf, circlesOf, membershipSentence, sharedCircleLine, normalizeCircles } from '../src/cognition-circles-core.js';
import { makeRoster } from '../src/cognition-store-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

const cards = [
    { id: 'jer', name: 'Jeralt' }, { id: 'byl', name: 'Byleth' }, { id: 'set', name: 'Seteth' }, { id: 'fla', name: 'Flayn' },
    { id: 'dim', name: 'Dimitri' }, { id: 'ded', name: 'Dedue' }, { id: 'lam', name: 'Lambert' }, { id: 'rod', name: 'Rodrigue' },
];

export function feWorld() {
    const w = normalizeWorld({});
    const p = (id, name, words = 'n', extra = {}) => Object.assign(ensurePerson(w, { id, name }), { words }, extra);
    p('jer', 'Jeralt', 'm'); p('byl', 'Byleth'); p('', 'Sitri', 'f', { died: true });
    p('set', 'Seteth', 'm'); p('fla', 'Flayn', 'f'); p('dim', 'Dimitri', 'm'); p('lam', 'Lambert', 'm', { died: true });
    p('ded', 'Dedue', 'm'); p('', 'Ionius', 'm');
    const k = (id, name) => personKey(id, name);
    return normalizeWorld({
        ...w,
        parents: [
            { parent: k('jer'), child: k('byl'), kind: 'birth' },
            { parent: k('', 'Sitri'), child: k('byl'), kind: 'birth' },
            { parent: k('set'), child: k('fla'), kind: 'birth', secret: { on: true, knownBy: [k('set'), k('fla')], cover: 'Flayn is Seteth\'s younger sister.' } },
            { parent: k('lam'), child: k('dim'), kind: 'birth' },
            { parent: k('', 'Ionius'), child: k('lam'), kind: 'birth' },
        ],
        partners: [{ a: k('jer'), b: k('', 'Sitri'), kind: 'widowed' }],
        circles: [
            { id: 'gm', name: 'Garreg Mach', kind: 'monastery' },
            { id: 'oa', name: 'Officers Academy', kind: 'school', parentId: 'gm' },
            { id: 'bl', name: 'Blue Lions', kind: 'house', parentId: 'oa', members: [{ key: k('dim'), role: 'house leader' }, { key: k('ded'), role: 'member' }] },
            { id: 'tws', name: 'Those Who Slither', secret: true, members: [] },
        ],
    });
}

test('kin words are worked out from two kinds of link, in each person\'s own words', () => {
    const w = feWorld();
    const { nameOf } = kinNames(w, cards);
    const lines = familyLines(w, personKey('byl'), nameOf).map(x => x.line);
    assert.ok(lines.includes('Jeralt is Byleth\'s father.'));
    assert.ok(lines.includes('Sitri was Byleth\'s mother. Sitri died.'));
    const dim = familyLines(w, personKey('dim'), nameOf).map(x => x.line);
    assert.ok(dim.includes('Lambert was Dimitri\'s father. Lambert died.'));
    assert.ok(dim.includes('Ionius is Dimitri\'s grandfather.'));
    const jer = familyLines(w, personKey('jer'), nameOf).map(x => x.line);
    assert.ok(jer.includes('Sitri was Jeralt\'s wife. Sitri died.'));
    assert.ok(jer.includes('Byleth is Jeralt\'s child.'), 'the neutral word for a card with no family words set');
});

test('a secret link is left out of public lines, and shown to someone listed on it', () => {
    const w = feWorld();
    const { nameOf } = kinNames(w, cards);
    assert.equal(familyLines(w, personKey('fla'), nameOf).length, 0);
    const own = familyLines(w, personKey('fla'), nameOf, { viewer: personKey('fla') }).map(x => x.line);
    assert.ok(own.includes('Seteth is Flayn\'s father.'));
});

test('siblings, half siblings, aunts, cousins and in-laws', () => {
    const w = normalizeWorld({});
    for (const n of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) ensurePerson(w, { name: n });
    const k = (n) => personKey('', n);
    w.parents.push(
        { parent: k('A'), child: k('C'), kind: 'birth' }, { parent: k('B'), child: k('C'), kind: 'birth' },
        { parent: k('A'), child: k('D'), kind: 'birth' }, { parent: k('B'), child: k('D'), kind: 'birth' },
        { parent: k('A'), child: k('E'), kind: 'birth' }, { parent: k('F'), child: k('E'), kind: 'birth' },
        { parent: k('D'), child: k('G'), kind: 'birth' },
    );
    w.partners.push({ a: k('C'), b: k('H'), kind: 'spouse' });
    const world = normalizeWorld(w);
    const rel = (from, to) => relativesOf(world, k(from)).find(r => r.key === k(to))?.rel;
    assert.equal(rel('C', 'D'), 'sibling');
    assert.equal(rel('C', 'E'), 'half');
    assert.equal(rel('C', 'G'), 'nibling');
    assert.equal(rel('G', 'C'), 'auntuncle');
    assert.equal(rel('H', 'A'), 'parentinlaw');
    assert.equal(rel('H', 'D'), 'siblinginlaw');
    const { nameOf } = kinNames(world, []);
    const g = familyLines(world, k('G'), nameOf).map(x => x.line);
    assert.ok(g.includes('C is a sibling of G\'s parent D.'), 'neutral aunt or uncle is written out, never guessed');
});

test('nobody becomes their own ancestor, and a child has at most two birth parents', () => {
    const w = feWorld();
    assert.match(parentProblem(w, personKey('byl'), personKey('jer')), /each the parent|ancestor/);
    assert.match(parentProblem(w, personKey('dim'), personKey('', 'Ionius')), /ancestor/);
    assert.match(parentProblem(w, personKey('set'), personKey('byl')), /two birth parents/);
    assert.equal(parentProblem(w, personKey('set'), personKey('byl'), 'guardian'), '');
    const broken = normalizeWorld({ ...w, parents: [...w.parents, { parent: personKey('byl'), child: personKey('jer') }] });
    assert.equal(broken.parents.length, w.parents.length, 'a loop from a file is dropped on repair');
});

test('the tree writes ties for card pairs, with the family lock but not for partners', () => {
    const w = feWorld();
    const roster = makeRoster(cards);
    const { nameOf } = kinNames(w, cards);
    const ties = kinTies(w, roster, nameOf);
    const jb = ties.find(t => t.from === 'jer' && t.to === 'byl');
    assert.equal(jb.label, 'child');
    assert.equal(jb.family, true);
    assert.ok(ties.find(t => t.from === 'byl' && t.to === 'jer' && t.label === 'father'));
    assert.ok(ties.find(t => t.from === 'set' && t.to === 'fla'), 'Seteth is listed on the secret, so Seteth\'s side is set');
    assert.ok(!ties.some(t => t.from === 'dim' && t.to === 'fla'));
});

test('circles nest without loops, and membership counts upward as via', () => {
    const w = feWorld();
    assert.equal(canNest(w.circles, 'gm', 'bl'), false);
    assert.equal(canNest(w.circles, 'bl', 'gm'), true);
    const repaired = normalizeCircles([{ id: 'x', name: 'X', parentId: 'y' }, { id: 'y', name: 'Y', parentId: 'x' }]);
    assert.ok(repaired.some(c => !c.parentId));
    const oa = membersOf(w.circles, 'oa');
    assert.deepEqual(oa.map(m => m.via), ['Blue Lions', 'Blue Lions']);
    assert.equal(membersOf(w.circles, 'bl').length, 2);
    const { nameOf } = kinNames(w, cards);
    const mine = circlesOf(w.circles, personKey('dim'));
    assert.equal(membershipSentence('Dimitri', mine[0]), 'Dimitri is the house leader of Blue Lions, a house inside Officers Academy, inside Garreg Mach.');
const bl = w.circles.find(c => c.id === 'bl');
    assert.equal(sharedCircleLine(bl, membersOf(w.circles, 'bl').map(m => ({ ...m, name: nameOf(m.key) }))), 'Dimitri and Dedue are both in Blue Lions, a house. Dimitri is the house leader.');
});

test('a world goes to a file by name and back onto other card IDs', () => {
    const w = feWorld();
    const { nameOf } = kinNames(w, cards);
    const file = JSON.parse(JSON.stringify(worldToFile(w, nameOf)));
    const other = cards.map(c => ({ ...c, id: `new-${c.id}` }));
    const back = worldFromFile(file, other);
    assert.ok(back.people.some(p => p.id === 'new-jer'));
    assert.equal(back.parents.length, w.parents.length);
    assert.equal(back.parents.find(l => l.secret.on).secret.knownBy.length, 2);
    assert.equal(back.circles.find(c => c.name === 'Blue Lions').parentId, back.circles.find(c => c.name === 'Officers Academy').id);
    const merged = mergeWorld(back, back);
    assert.equal(merged.parents.length, back.parents.length, 'merging the same file twice adds nothing');
    const t = treeAround(back, personKey('new-byl'), kinNames(back, other).nameOf);
    assert.equal(t.parents.length, 2);
});

test('a secret parent is not shown as a stepparent to those who do not know', async () => {
    const { normalizeWorld, familyLines, kinNames } = await import('../src/cognition-kin-core.js');
    const w = normalizeWorld({
        people: [{ id: 'jer', name: 'Jeralt' }, { id: 'sit', name: 'Sitri' }, { id: 'bye', name: 'Byleth' }],
        parents: [
            { parent: 'c:jer', child: 'c:bye', kind: 'birth', secret: { on: true, knownBy: ['c:jer'] } },
            { parent: 'c:sit', child: 'c:bye', kind: 'birth' },
        ],
        partners: [{ a: 'c:jer', b: 'c:sit', kind: 'spouse' }],
    });
    const { nameOf } = kinNames(w, []);
    const lines = familyLines(w, 'c:bye', nameOf).map(f => f.line);
    assert.ok(!lines.some(l => l.includes('Jeralt')), lines.join(' | '));
    assert.ok(familyLines(w, 'c:jer', nameOf, { viewer: 'c:jer' }).some(f => f.rel === 'child' && f.key === 'c:bye'));
});

test('a families file can be taken out again, and what was there before stays', () => {
    const mine = normalizeWorld({ people: [{ id: 'jer', name: 'Jeralt' }, { id: 'byl', name: 'Byleth' }], parents: [{ parent: 'c:jer', child: 'c:byl', kind: 'birth' }], circles: [{ id: 'k1', name: 'Knights', members: [{ key: 'c:jer' }] }] });
    const file = { people: [{ name: 'Jeralt' }, { name: 'Byleth' }, { name: 'Sitri', died: true }], parents: [{ parent: 'Jeralt', child: 'Byleth', kind: 'birth' }, { parent: 'Sitri', child: 'Byleth', kind: 'birth' }], partners: [{ a: 'Jeralt', b: 'Sitri', kind: 'spouse' }], circles: [{ name: 'Knights', members: [{ name: 'Byleth' }] }, { name: 'Band', members: [{ name: 'Sitri' }] }] };
    const both = mergeWorld(mine, worldFromFile(file, cards));
    const added = addedTo(mine, both);
    assert.deepEqual([added.people.length, added.parents.length, added.partners.length, added.circles.length, added.members.length], [1, 1, 1, 1, 1]);
    assert.equal(stillThere(both, added), 3);
    assert.deepEqual(takeOut(both, added), mine);
    assert.deepEqual(addedTo(both, mergeWorld(both, worldFromFile(file, cards)), added), added);   // importing twice changes nothing
    const kept = structuredClone(both);
    kept.circles.find(c => c.name === 'Knights').members.push({ key: personKey('', 'Sitri') });
    assert.ok(takeOut(kept, added).people.some(p => p.name === 'Sitri'), 'somebody you use elsewhere stays');
});

test('a chat\'s copy of the tree counts only in the world it was made from', () => {
    const copy = { from: 'Academy', world: normalizeWorld({}) };
    assert.equal(copyFits(copy, 'Academy'), true);
    assert.equal(copyFits(copy, 'War'), false);
    assert.equal(copyFits({ ...copy, from: '' }, 'War'), true);
    assert.equal(copyFits(undefined, 'Academy'), false);
    assert.equal(copyFits({ from: 'Academy' }, 'Academy'), false);
});

test('Cognition is on for a new install, and a choice already made is kept', () => {
    assert.equal(normalizeCognitionSettings(undefined).enabled, true);
    assert.equal(normalizeCognitionSettings({ enabled: false }).enabled, false);
});
