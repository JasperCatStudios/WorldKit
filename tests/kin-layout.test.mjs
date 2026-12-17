import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeWorld, kinNames } from '../src/cognition-kin-core.js';
import { membersOf } from '../src/cognition-circles-core.js';
import { treeLayout, treePeople, lineStyle, circleLayout, packRows, portraitSpots, initials, removeWarning, TREE, CIRCLES } from '../src/cognition-kin-layout-core.js';

const world = () => normalizeWorld(JSON.parse(readFileSync(new URL('./fixtures/brindlemoor-kin.json', import.meta.url), 'utf8')));
const names = (w) => kinNames(w, []).nameOf;
const keyOf = (w, name) => w.people.find(p => p.name === name).key;

test('the tree puts parents above children and partners on one row', () => {
    const w = world();
    const L = treeLayout(w, names(w));
    const at = (n) => L.nodes.find(x => x.key === keyOf(w, n));
    assert.equal(L.nodes.length, treePeople(w).length);
    assert.ok(at('Aldous Halloway').gen < at('Wren Halloway').gen);
    assert.ok(at('Wren Halloway').gen < at('Pip Ashdown').gen);
    assert.equal(at('Wren Halloway').gen, at('Corin Ashdown').gen);
    assert.equal(at('Wren Halloway').gen, at('Silas Marrow').gen);
    assert.equal(at('Aldous Halloway').gen, at('Eleanor Halloway').gen);
    // Tamsin is below all three of her parents.
    for (const p of ['Aldous Halloway', 'Marta Vey', 'Ivo Vey']) assert.ok(at(p).gen < at('Tamsin Vey').gen, p);
});

test('no two cards on a row overlap, and the chart holds every card', () => {
    const w = world();
    const L = treeLayout(w, names(w));
    for (let g = 0; g < L.rows; g++) {
        const row = L.nodes.filter(n => n.gen === g).sort((a, b) => a.x - b.x);
        for (let i = 1; i < row.length; i++) assert.ok(row[i].x - row[i - 1].x >= TREE.cardW + TREE.gapIn - 0.01);
    }
    for (const n of L.nodes) {
        assert.ok(n.x >= 0 && n.x + TREE.cardW <= L.width + 0.01);
        assert.ok(n.y >= 0 && n.y + TREE.cardH <= L.height + 0.01);
    }
});

test('a secret parent link is drawn as secret, and a couple shares one line to their child', () => {
    const w = world();
    const L = treeLayout(w, names(w));
    const secret = w.parents.find(l => l.secret.on);
    assert.ok(secret);
    assert.equal(L.lines.find(l => l.linkIds.includes(secret.id)).style, 'secret');
    const pip = keyOf(w, 'Pip Ashdown');
    const toPip = L.lines.filter(l => l.kind === 'child' && l.linkIds.some(id => w.parents.find(p => p.id === id)?.child === pip));
    assert.equal(toPip.length, 1);
    assert.equal(toPip[0].linkIds.length, 2);
    // Wren's former husband sits beside Wren, apart from Corin.
    const x = (n) => L.nodes.find(k => k.key === keyOf(w, n)).x;
    assert.ok(Math.abs(x('Wren Halloway') - x('Silas Marrow')) < TREE.cardW + TREE.gapIn + 1);
    assert.ok(Math.abs(x('Wren Halloway') - x('Corin Ashdown')) < TREE.cardW + TREE.gapIn + 1);
});

test('line styles', () => {
    assert.equal(lineStyle({ kind: 'birth', secret: { on: false } }), 'solid');
    assert.equal(lineStyle({ kind: 'step', secret: { on: false } }), 'dashed');
    assert.equal(lineStyle({ kind: 'ex', secret: { on: false } }, true), 'dashed');
    assert.equal(lineStyle({ kind: 'spouse', secret: { on: true } }, true), 'secret');
});

test('an empty world has an empty chart', () => {
    assert.deepEqual(treeLayout(normalizeWorld({})).nodes, []);
});

test('circles: small ones show portraits, ones with circles inside are rings', () => {
    const w = world();
    const m = (id) => membersOf(w.circles, id);
    const top = circleLayout(w.circles, '', m);
    const byName = (list, n) => list.find(x => x.circle.name === n);
    const council = byName(top, 'Town Council');
    assert.ok(council.big);
    const watch = byName(council.children, 'Fen Watch');
    assert.ok(watch.big);
    assert.equal(watch.children[0].circle.name, 'Night Patrol');
    assert.equal(watch.children[0].big, false);
    const guild = byName(top, 'Ferry Guild');
    assert.equal(guild.big, false);
    assert.equal(guild.members.length, 2);
    assert.ok(council.size > watch.size);
    // Opening the Town Council shows the Fen Watch with Night Patrol inside it.
    const inside = circleLayout(w.circles, council.circle.id, m);
    assert.equal(byName(inside, 'Fen Watch').children[0].circle.name, 'Night Patrol');
});

test('rings deeper than a view opens stay closed, with a count', () => {
    const w = normalizeWorld({ circles: [
        { id: 'a', name: 'A' }, { id: 'b', name: 'B', parentId: 'a' }, { id: 'c', name: 'C', parentId: 'b' }, { id: 'd', name: 'D', parentId: 'c' },
    ] });
    const [a] = circleLayout(w.circles, '', (id) => membersOf(w.circles, id));
    const c = a.children[0].children[0];
    assert.equal(c.circle.name, 'C');
    assert.equal(c.children.length, 0);
    assert.equal(c.closed, 1);
});

test('a circle with more people than fit around it is a ring', () => {
    const people = Array.from({ length: 12 }, (_, i) => ({ key: `n:p${i}`, name: `P${i}` }));
    const w = normalizeWorld({ people, circles: [{ id: 'a', name: 'Officers Academy', members: people.map(p => ({ key: p.key })) }] });
    assert.equal(w.circles[0].members.length, 12);
    const [a] = circleLayout(w.circles, '', (id) => membersOf(w.circles, id));
    assert.equal(a.big, true);
    assert.equal(a.count, 12);
});

test('portraits sit on the ring, inside the circle', () => {
    for (const n of [1, 2, 5, 8]) {
        const size = 180;
        for (const s of portraitSpots(n, size)) {
            assert.ok(s.left >= 0 && s.top >= 0 && s.left + CIRCLES.portrait <= size && s.top + CIRCLES.portrait <= size);
        }
    }
    assert.equal(initials('Wren Halloway'), 'WH');
    assert.equal(initials('Pip'), 'PI');
    assert.equal(initials(''), '?');
});

test('the removal warning says what moves up and who leaves', () => {
    const w = world();
    const nameOf = names(w);
    const watch = w.circles.find(c => c.name === 'Fen Watch');
    const text = removeWarning(w.circles, watch.id, (c) => c.members, nameOf);
    assert.match(text, /Corin Ashdown leaves it/);
    assert.match(text, /Night Patrol sits inside it, so it moves up into Town Council/);
    assert.match(text, /cannot be undone/);
});

test('rows of circles: a ring holds them all and no more than it needs', () => {
    const one = packRows([150]);
    assert.equal(one.reach, 75);
    const two = packRows([150, 150]);
    assert.deepEqual(two.rows, [2]);
    assert.ok(two.reach >= 161 && two.reach < 200);
    const five = packRows([150, 150, 150, 150, 150]);
    assert.deepEqual(five.rows, [3, 2]);
});
