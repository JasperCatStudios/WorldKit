import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, LURES, spotOf, chargePower, pullPower, weightedTable, fishFor, biteDelayFor, noteCatches, journalRows } from '../src/activity-fishing-core.js';
import { newPour, stepPour, endPour, pourScore, needsWhisk, newWhisk, whiskStroke, stepWhisk } from '../src/activity-tea-pour-core.js';
import { seeded } from '../src/activity-harvest-core.js';

const TABLE = [
    { name: 'Minnow', weight: 30, difficulty: 1, size: 1 },
    { name: 'Perch', weight: 20, difficulty: 2, size: 2 },
    { name: 'Pike', weight: 8, difficulty: 3, size: 5 },
];

test('a longer cast lands further out, and the charge rises and falls', () => {
    assert.equal(spotOf(0.1).id, 'shallows');
    assert.equal(spotOf(0.5).id, 'reeds');
    assert.equal(spotOf(0.95).id, 'deep');
    assert.equal(spotOf(1).id, 'deep');
    assert.equal(chargePower(0), 0);
    assert.ok(Math.abs(chargePower(1400) - 1) < 1e-9);
    assert.ok(Math.abs(chargePower(2100) - 0.5) < 1e-9, 'held on past full, it falls again');
    assert.equal(pullPower(0.7), 1);
    assert.equal(pullPower(-0.2), 0);
});

test('the deep water and a fly bring the big fish; the shallows and a worm the small ones', () => {
    const count = (spot, lure, name) => { const rng = seeded(4); let n = 0; for (let i = 0; i < 2000; i++) if (fishFor(TABLE, spot, lure, rng).name === name) n++; return n; };
    const deepFly = count(SPOTS[2], LURES[2], 'Pike');
    const shallowWorm = count(SPOTS[0], LURES[0], 'Pike');
    assert.ok(deepFly > shallowWorm * 3, `pike: deep with a fly ${deepFly}, shallows with a worm ${shallowWorm}`);
    assert.ok(weightedTable(TABLE, SPOTS[0], LURES[0]).find(f => f.name === 'Minnow').weight > 30);
    const quick = biteDelayFor(SPOTS[0], LURES[0], () => 0.5);
    const slow = biteDelayFor(SPOTS[2], LURES[2], () => 0.5);
    assert.ok(slow > quick * 2);
});

test('the fish journal: new kinds, counts and records', () => {
    let r = noteCatches({}, [{ caught: true, fish: TABLE[0], quality: 0.5 }, { caught: false, fish: TABLE[2] }], 'd1');
    assert.deepEqual(r.newKinds, ['Minnow']);
    r = noteCatches(r.journal, [{ caught: true, fish: TABLE[0], quality: 1 }], 'd2');
    assert.deepEqual(r.newKinds, []);
    assert.equal(r.records.length, 1);
    assert.equal(r.journal.Minnow.count, 2);
    const rows = journalRows(r.journal, TABLE);
    assert.equal(rows.length, 3);
    assert.equal(rows.filter(x => x.caught).length, 1);
    assert.equal(rows.find(x => !x.caught).name, '???');
});

test('pouring: a steady tip to the line is a full cup, past the brim spills', () => {
    const p = newPour();
    for (let i = 0; i < 400 && !p.over; i++) { stepPour(p, 20, p.level < p.target - 0.02 ? 0.8 : 0); }
    assert.equal(p.over, true, 'it ends a moment after the pouring stops');
    assert.ok(pourScore(p) >= 0.8, `level ${p.level}`);
    const spill = newPour();
    for (let i = 0; i < 300; i++) stepPour(spill, 20, 1);
    assert.ok(spill.spilled > 0);
    assert.ok(pourScore(spill) <= 0.3);
    const short = newPour();
    stepPour(short, 400, 1);
    endPour(short);
    assert.ok(pourScore(short) < 0.6);
});

test('whisking matcha: a steady pace makes froth, too fast splashes', () => {
    assert.equal(needsWhisk('Matcha'), true);
    assert.equal(needsWhisk('Sencha'), false);
    const w = newWhisk();
    let dir = 1;
    for (let t = 0; t < 6000 && !w.over; t += 200) { stepWhisk(w, 200); whiskStroke(w, dir); dir = -dir; }
    assert.ok(w.froth >= 0.75, `froth ${w.froth}`);
    const fast = newWhisk();
    for (let i = 0; i < 40; i++) { stepWhisk(fast, 20); whiskStroke(fast, i % 2 ? 1 : -1); }
    assert.ok(fast.splashes > 0);
    assert.equal(whiskStroke(fast, fast.lastDir), '', 'the same way twice is one stroke');
});
