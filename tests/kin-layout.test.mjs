import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeWorld, kinNames } from '../src/cognition-kin-core.js';
import { membersOf, rankedMembers, rankSentence, setMember, circlesOf, membershipSentence } from '../src/cognition-circles-core.js';
import { worldToFile, worldFromFile, mergeWorld } from '../src/cognition-kin-core.js';
import { circleNoteText } from '../src/cognition-kin-recall-core.js';
import { treeLayout, treePeople, lineStyle, circleLayout, circleBoard, smallCircleSize, packRows, portraitSpots, initials, removeWarning, TREE, CIRCLES } from '../src/cognition-kin-layout-core.js';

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
    const two = packRows([150, 150], 22);
    assert.deepEqual(two.rows, [2]);
    assert.ok(two.reach >= 161 && two.reach < 200);
    const five = packRows([150, 150, 150, 150, 150]);
    assert.deepEqual(five.rows, [3, 2]);
});

test('small circles leave the middle free for the name, and rings keep a band for their label', () => {
    for (const n of [0, 1, 3, 8]) {
        const size = smallCircleSize(n);
        const p = CIRCLES.portrait;
        // The inner edge of every portrait stays outside the title room.
        for (const s of portraitSpots(n, size, p)) {
            const cx = s.left + p / 2 - size / 2;
            const cy = s.top + p / 2 - size / 2;
            assert.ok(Math.hypot(cx, cy) - p / 2 >= CIRCLES.titleRoom - 0.5, `n=${n}`);
        }
        assert.ok(size < 150, `n=${n} is ${size}`);
    }
    const w = world();
    const { nameOf } = kinNames(w, []);
    const top = circleLayout(w.circles, '', (id) => membersOf(w.circles, id));
    const ring = top.find(n => n.big && n.children.length);
    assert.ok(ring, 'a ring with circles inside');
    assert.ok(ring.labelW >= 60);
    // The children, moved down by half the band, still fit inside the ring.
    const r = ring.size / 2 - CIRCLES.ringBorder;
    const { reach } = packRows(ring.children.map(x => x.size));
    assert.ok(reach + CIRCLES.labelH / 2 <= r);
    const board = circleBoard(top);
    assert.equal(board.rows.flat().length, top.length);
    assert.ok(board.width >= board.rows[0].reduce((s, n) => s + n.size, 0));
    assert.ok(nameOf);
});

test('ranks: optional, shown highest first, kept in files, and told to the story', () => {
    const w = world();
    const c = w.circles[0];
    assert.equal(c.ranked, false);
    const keys = c.members.map(m => m.key);
    assert.deepEqual(rankedMembers(c).map(m => m.key), keys, 'an unranked circle keeps its order');
    c.ranked = true;
    c.members.forEach((m, i) => { m.rank = c.members.length - i; });
    assert.deepEqual(rankedMembers(c).map(m => m.key), [...keys].reverse());
    setMember(c, keys[0], { role: c.members[0].role });
    assert.equal(c.members[0].rank, c.members.length, 'a rank left out stays');
    const { nameOf } = kinNames(w, []);
    const file = worldToFile(w, nameOf);
    const back = worldFromFile(file);
    const c2 = back.circles.find(x => x.name === c.name);
    assert.equal(c2.ranked, true);
    const backNames = kinNames(back, []).nameOf;
    assert.deepEqual(rankedMembers(c2).map(m => backNames(m.key)), [...keys].reverse().map(k => nameOf(k)));
    if (c.members.length > 1) {
        const top = rankedMembers(c)[0];
        assert.match(rankSentence(c, top), /^Rank 1 of \d+ there, where 1 is the highest\.$/);
        const entry = circlesOf(w.circles, top.key).find(e => e.circle.id === c.id);
        assert.match(membershipSentence(nameOf(top.key), entry), /Rank 1 of/);
        if (!c.secret) assert.match(circleNoteText(w, c.id, nameOf), /highest rank first/);
    }
    // A merge keeps what is already here.
    const merged = mergeWorld(back, file);
    assert.equal(merged.circles.find(x => x.name === c.name).ranked, true);
    // Bad ranks are dropped.
    const odd = worldFromFile({ circles: [{ name: 'Friends', members: [{ name: 'A', rank: 'high' }, { name: 'B', rank: -3 }] }], people: [{ name: 'A' }, { name: 'B' }] });
    assert.deepEqual(odd.circles[0].members.map(m => m.rank), [0, 0]);
    assert.equal(odd.circles[0].ranked, false);
});
