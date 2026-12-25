import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGarden, plantSeed, harvestPlot, isDue, isReady, plotText, growthOf, newVisit, startVisit, stepVisit, settleVisit, clearJob, waterPot, jobsOf, isTidy, companionsOf, lookOf, gardenRewards, dayOrder, REWIND_DAYS, MAX_PLOTS } from '../src/activity-garden-core.js';
import { GENERIC_SEEDS } from '../src/activity-harvest-data.js';
import { seeded } from '../src/activity-harvest-core.js';

const seed = (name, more = {}) => ({ name: `${name} Seeds`, produce: name, needs: 2, yield: 2, kind: 'food', ...more });
const beds = (...names) => names.reduce((g, n) => plantSeed(g, seed(n), 'd1').garden, normalizeGarden({}));
/** Looks after every plant properly; `skip` names the ones left alone. */
function care(g, day, nowMs, { skip = [], ...o } = {}) {
    const v = newVisit(g, { day, nowMs, rng: seeded(nowMs + 3), ...o });
    startVisit(v);
    const seen = [];
    for (let i = 0; i < 6000 && !v.over; i++) {
        const p = v.pots.find(q => !skip.includes(q.name) && !isTidy(q));
        if (p) { if (i % 20 === 0) { const kind = ['weeds', 'bugs', 'dead'].find(k => p[k].length); if (kind) clearJob(v, p, kind); } if (!jobsOf(p)) waterPot(v, p, 1 / 60); }
        seen.push(...stepVisit(v, 1 / 60));
    }
    return { v, seen, ...settleVisit(g, v, { day, nowMs }) };
}

const day = (n) => `story:Sunday, February ${String(n).padStart(2, '0')}, 1182`;

test('three good visits on three days of the story, and it can be harvested', () => {
    let g = beds('Rose', 'Carrot'); let now = 1e9;
    for (let n = 1; n <= 3; n++) {
        const r = care(g, day(n), now); g = r.garden;
        assert.deepEqual(g.plots.map(p => p.streak), [n, n]);
        assert.equal(newVisit(g, { day: day(n) }).pots.length, 0, 'they rest');
        now += 1000;
    }
    assert.ok(g.plots.every(isReady));
    const h = harvestPlot(g, g.plots[0].id);
    assert.equal(h.quality, 'golden'); assert.equal(h.qty, 4); assert.equal(h.garden.plots.length, 1);
});

test('one visit a day: the same day later, even many real hours later, gives no second visit', () => {
    const { garden } = care(beds('Rose'), day(7), 5);
    const p = garden.plots[0];
    assert.equal(isDue(p, day(7)), false);
    assert.equal(newVisit(garden, { day: day(7), nowMs: 5 + 30 * 3600e3 }).pots.length, 0, 'thirty real hours on one story day');
    assert.match(plotText(p, day(7)), /come back tomorrow/);
    assert.equal(isDue(p, day(8)), true);
    assert.equal(isDue(p, 'story:Monday, february 7, 1182'), false, 'the same date with another weekday or case is the same day');
});

test('going back a few days gives no extra visit; a big step back is the story starting over', () => {
    let g = care(beds('Rose'), day(7), 1).garden;
    g = care(g, day(8), 2).garden;
    assert.equal(isDue(g.plots[0], day(7)), false, 'a swipe back to the day before');
    assert.equal(isDue(g.plots[0], day(8)), false, 'and forward again: still the day it was cared for');
    assert.equal(isDue(g.plots[0], day(9)), true);
    assert.equal(isDue(g.plots[0], day(8 - REWIND_DAYS + 1)), false);
    assert.equal(isDue(g.plots[0], `story:Sunday, January 30, 1182`), true, 'more than a week back');
});

test('day keys in order: story dates and device dates, across months and years', () => {
    const n = (k) => dayOrder(k).n;
    assert.equal(n('story:Monday, March 01, 1183') - n('story:Monday, February 28, 1183'), 1);
    assert.equal(n('story:x, January 01, 1183') - n('story:x, December 31, 1182'), 1);
    assert.equal(n('device:2026-03-01') - n('device:2026-02-28'), 1);
    assert.equal(n('story:Friday, May 09, 32') - n('story:Friday, May 08, 32'), 1, 'a year below 100 as written');
    assert.equal(dayOrder('story:the day of the storm'), null);
    assert.equal(dayOrder('d1'), null);
    const p = { streak: 0, last: { day: 'device:2026-12-25', at: 0 } };
    assert.equal(isDue(p, 'story:Sunday, February 07, 1182'), true, 'another kind of key is another day');
    assert.equal(isDue({ streak: 0, last: { day: 'story:Monday', at: 0 } }, 'story:Tuesday'), true, 'keys that cannot be read count when they differ');
});

test('an unhappy visit breaks the streak, does not shrink the plant, and costs the gold', () => {
    let g = care(beds('Rose', 'Carrot'), 'a', 1).garden;
    g = care(g, 'b', 2).garden;
    const size = growthOf(g.plots[1]);
    const r = care(g, 'c', 3, { skip: ['Carrot'] }); g = r.garden;
    assert.deepEqual([r.happy.length, r.lost[0].produce], [1, 'Carrot']);
    assert.equal(g.plots[1].streak, 0); assert.equal(growthOf(g.plots[1]), size);
    for (const d of ['d', 'e', 'f']) g = care(g, d, 4).garden;
    assert.equal(harvestPlot(g, g.plots[1].id).quality, 'fine');
    assert.equal(harvestPlot(g, 'nobody').ok, false);
});

test('a full garden can be made happy in time on every setting, and a puddle drains', () => {
    for (const difficulty of ['easy', 'normal', 'hard']) for (let n = 0; n < 8; n++) {
        let g = beds('Rose', 'Carrot', 'Tomato', 'Rose', 'Herbs', 'Cabbage'); g = care(g, 'a', n).garden;
        const r = care(g, 'b', n, { difficulty }); assert.equal(r.unhappy.length, 0, `${difficulty} ${n}: ${r.v.left}`);
    }
    const v = newVisit(beds('Rose'), { rng: seeded(1) }); startVisit(v); const p = v.pots[0]; p.weeds = [];
    waterPot(v, p, 5); let e = stepVisit(v, 0.01); assert.equal(e[0].type, 'puddle'); assert.ok(!v.over);
    for (let i = 0; i < 1000 && !v.over; i++) e = stepVisit(v, 0.02);
    assert.ok(e.some(x => x.type === 'all'));
});

test('a partner helps; doing nothing runs the clock out', () => {
    const v = newVisit(beds('Rose', 'Carrot', 'Tomato'), { helper: true, rng: () => 0.9 }); startVisit(v); const seen = [];
    for (let i = 0; i < 400 && !v.over; i++) seen.push(...stepVisit(v, 0.1));
    assert.ok(seen.some(e => e.type === 'help')); assert.equal(seen.at(-1).type, 'over');
});

test('a garden from before streaks keeps what it had', () => {
    const g = normalizeGarden({ plots: [{ id: 'p1', seed: 'A', produce: 'Ripe', needs: 2, tended: ['x', 'y'] }, { id: 'p2', seed: 'B', produce: 'Half', needs: 3, planted: 'w', tended: ['w', 'x'] }, { seed: '', produce: 'gone' }, { id: 'p4', seed: 'C', produce: 'New', planted: 'z', wateredFirst: true }] });
    assert.deepEqual(g.plots.map(p => p.streak), [3, 1, 0]); assert.equal(isDue(g.plots[1], 'x'), false); assert.equal(isDue(g.plots[1], 'z'), true);
    assert.deepEqual(normalizeGarden(g), g, 'repairing twice changes nothing'); assert.deepEqual(normalizeGarden('junk').plots, []);
    assert.match(plotText(g.plots[0], 'x', 1), /ready/); assert.match(plotText(g.plots[1], 'x'), /come back tomorrow; 2 more/);
});

test('six beds, neighbours, looks and pay', () => {
    let g = beds('A', 'B', 'C', 'D', 'E', 'F'); assert.equal(plantSeed(g, seed('G'), 'd').ok, false); assert.equal(g.plots.length, MAX_PLOTS);
    g = plantSeed(plantSeed(plantSeed({}, seed('Carrot'), 'd', 0).garden, seed('Rose', { kind: 'plant' }), 'd', 1).garden, seed('Carrot'), 'd', 3).garden;
    assert.deepEqual(companionsOf(g, g.plots[0]), { crowded: ['Carrot'], helped: ['Rose'] });
    for (const x of GENERIC_SEEDS) assert.ok(['flower', 'leafy', 'cabbage', 'berry', 'tree', 'mushroom'].includes(lookOf(x).kind) && /^#[0-9a-f]{6}$/.test(lookOf(x).col), x.produce);
    assert.equal(lookOf({ produce: 'Rose', kind: 'plant' }).kind, 'flower'); assert.equal(gardenRewards([1, 1]).grade, 'perfect'); assert.equal(gardenRewards([0, 0]).grade, 'poor');
});
