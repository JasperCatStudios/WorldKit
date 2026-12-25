import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGarden, plantSeed, harvestPlot, isDue, isReady, plotText, growthOf, newVisit, startVisit, stepVisit, settleVisit, clearJob, waterPot, jobsOf, isTidy, companionsOf, lookOf, gardenRewards, LATER_MS, MAX_PLOTS } from '../src/activity-garden-core.js';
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

test('three good visits in a row, each later than the last, and it can be harvested', () => {
    let g = beds('Rose', 'Carrot'); let now = 1e9;
    for (let n = 1; n <= 3; n++) {
        const r = care(g, 'd1', now); g = r.garden;
        assert.deepEqual(g.plots.map(p => p.streak), [n, n]);
        assert.equal(newVisit(g, { day: 'd1', nowMs: now + LATER_MS - 1000 }).pots.length, 0, 'they rest');
        now += LATER_MS;
    }
    assert.ok(g.plots.every(isReady));
    const h = harvestPlot(g, g.plots[0].id);
    assert.equal(h.quality, 'golden'); assert.equal(h.qty, 4); assert.equal(h.garden.plots.length, 1);
});

test('the next story day also counts as later', () => {
    const { garden } = care(beds('Rose'), 'story:Monday', 5);
    assert.equal(isDue(garden.plots[0], 'story:Monday', 6), false);
    assert.equal(isDue(garden.plots[0], 'story:Tuesday', 6), true);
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
    assert.deepEqual(g.plots.map(p => p.streak), [3, 1, 0]); assert.equal(isDue(g.plots[1], 'x', 1), false); assert.equal(isDue(g.plots[1], 'z', 1), true);
    assert.deepEqual(normalizeGarden(g), g, 'repairing twice changes nothing'); assert.deepEqual(normalizeGarden('junk').plots, []);
    assert.match(plotText(g.plots[0], 'x', 1), /ready/); assert.match(plotText(g.plots[1], 'x', 1), /next day of the story; 2 more/);
});

test('six beds, neighbours, looks and pay', () => {
    let g = beds('A', 'B', 'C', 'D', 'E', 'F'); assert.equal(plantSeed(g, seed('G'), 'd').ok, false); assert.equal(g.plots.length, MAX_PLOTS);
    g = plantSeed(plantSeed(plantSeed({}, seed('Carrot'), 'd', 0).garden, seed('Rose', { kind: 'plant' }), 'd', 1).garden, seed('Carrot'), 'd', 3).garden;
    assert.deepEqual(companionsOf(g, g.plots[0]), { crowded: ['Carrot'], helped: ['Rose'] });
    for (const x of GENERIC_SEEDS) assert.ok(['flower', 'leafy', 'cabbage', 'berry', 'tree', 'mushroom'].includes(lookOf(x).kind) && /^#[0-9a-f]{6}$/.test(lookOf(x).col), x.produce);
    assert.equal(lookOf({ produce: 'Rose', kind: 'plant' }).kind, 'flower'); assert.equal(gardenRewards([1, 1]).grade, 'perfect'); assert.equal(gardenRewards([0, 0]).grade, 'poor');
});
