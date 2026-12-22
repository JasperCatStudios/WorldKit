import test from 'node:test';
import assert from 'node:assert/strict';
import {
    newBed, stepBed, touchCell, bedResult, bedView, plotNeed, neighbourBeds, companionsOf, companionText, cellAt, allDone, NEEDS, BED_CELLS, BAND,
} from '../src/activity-garden-bed-core.js';
import { normalizeGarden, plantSeed, tendPlot, harvestPlot } from '../src/activity-harvest-core.js';
import { seeded } from '../src/activity-harvest-core.js';

/** A careful gardener: waters every dry cell into the band, then deals with everything else. */
function tendWell(s, rng) {
    for (let guard = 0; guard < 2000 && !s.over; guard++) {
        const v = bedView(s);
        const touch = v.cells.map((c, i) => (c.pest || c.weed || c.leaf === 'brown' || c.debris ? i : -1)).filter(i => i >= 0);
        if (touch.length) { stepBed(s, 16, { tool: 'hand', touched: touch }, rng); continue; }
        const dry = v.cells.findIndex(c => c.moisture < BAND[0] + 0.08);
        stepBed(s, 16, dry >= 0 ? { tool: 'can', cell: dry, held: true } : {}, rng);
    }
}

for (const need of NEEDS) {
    test(`${need}: a careful gardener meets the need and finishes early with perfect care`, () => {
        const rng = seeded(5);
        const s = newBed({ need, difficulty: 'normal' }, rng);
        tendWell(s, rng);
        const r = bedResult(s);
        assert.equal(s.finishedEarly, true, JSON.stringify(bedView(s).todo));
        assert.equal(r.needMet, true);
        assert.equal(r.quality, 'perfect', JSON.stringify(r));
    });
    test(`${need}: doing nothing does not meet the need`, () => {
        const rng = seeded(8);
        const s = newBed({ need, difficulty: 'normal' }, rng);
        for (let i = 0; i < 2000 && !s.over; i++) stepBed(s, 20, {}, rng);
        const r = bedResult(s);
        assert.equal(r.needMet, false);
        assert.notEqual(r.quality, 'perfect');
    });
}

test('watering too long floods the soil, and cutting a green leaf costs care', () => {
    const rng = seeded(2);
    const s = newBed({ need: 'prune' }, rng);
    for (let i = 0; i < 120; i++) stepBed(s, 20, { tool: 'can', cell: 0, held: true }, rng);
    assert.equal(bedView(s).cells[0].soil, 'flooded');
    assert.equal(s.counts.flooded, 1);
    const green = s.cells.findIndex(c => c.leaf === 'green');
    assert.equal(touchCell(s, green)[0].type, 'cut-green');
    assert.equal(s.counts.greenCut, 1);
});

test('a tap deals with a pest first, then a weed, then a leaf, then fallen leaves', () => {
    const rng = seeded(1);
    const s = newBed({ need: 'sun' }, rng);
    const cell = s.cells.findIndex(c => c.debris);
    s.cells[cell].weed = true;
    s.pests.push({ id: 99, cell, still: 0 });
    assert.equal(touchCell(s, cell)[0].type, 'shoo');
    assert.equal(touchCell(s, cell)[0].type, 'pull');
    assert.equal(touchCell(s, cell)[0].type, 'sweep');
    assert.deepEqual(touchCell(s, cell), []);
});

test('pests come more often in a crowded bed and less in a helped one', () => {
    const count = (opts) => { const rng = seeded(4); const s = newBed({ need: 'water', difficulty: 'hard', ...opts }, rng); for (let i = 0; i < 600; i++) stepBed(s, 20, {}, rng); return s.counts.pests; };
    assert.ok(count({ crowded: true }) > count({}));
    assert.ok(count({ helped: true }) <= count({}));
});

test('needs, neighbours and the bed layout', () => {
    const plot = { id: 'p1', seed: 'Daikon Seeds' };
    assert.equal(plotNeed(plot, 'd1'), plotNeed(plot, 'd1'), 'the same need all day');
    assert.ok(new Set(['d1', 'd2', 'd3', 'd4', 'd5', 'd6'].map(d => plotNeed(plot, d))).size >= 2, 'a different need on other days');
    assert.deepEqual(neighbourBeds(0).sort(), [1, 3]);
    assert.deepEqual(neighbourBeds(4).sort(), [1, 3, 5]);
    const g = { plots: [{ id: 'a', bed: 0, produce: 'Daikon', kind: 'food' }, { id: 'b', bed: 1, produce: 'Chrysanthemum', kind: 'plant' }, { id: 'c', bed: 3, produce: 'Daikon', kind: 'food' }, { id: 'd', bed: 5, produce: 'Eggplant', kind: 'food' }] };
    const near = companionsOf(g, g.plots[0]);
    assert.deepEqual(near, { helped: ['Chrysanthemum'], crowded: ['Daikon'] });
    assert.match(companionText(near), /helped by the Chrysanthemum/);
    assert.deepEqual(companionsOf(g, g.plots[3]), { helped: [], crowded: [] }, 'bed 5 is not next to bed 1 or 3');
    assert.equal(cellAt(0, 0), 0);
    assert.equal(cellAt(0.99, 0.99), BED_CELLS - 1);
    assert.equal(cellAt(1.2, 0.5), -1);
});

test('the garden keeps beds in place, and care bonuses give a bigger harvest', () => {
    let g = normalizeGarden({ plots: [{ id: 'p1', seed: 'A', produce: 'A' }, { id: 'p2', seed: 'B', produce: 'B', bed: 4 }] });
    assert.deepEqual(g.plots.map(p => p.bed), [0, 4], 'an old plot gets the first free bed');
    let r = plantSeed(g, { name: 'C', produce: 'C', needs: 1, yield: 2 }, 'd1', 2);
    assert.equal(r.plot.bed, 2);
    r = plantSeed(r.garden, { name: 'D', produce: 'D', needs: 1, yield: 2 }, 'd1', 2);
    assert.equal(r.plot.bed, 1, 'a taken bed gives the first free one');
    g = r.garden;
    const id = g.plots.find(p => p.produce === 'C').id;
    let t = tendPlot(g, id, 'd2', 'perfect', { bonus: 2 });
    assert.equal(t.ready, true);
    const h = harvestPlot(t.garden, id);
    assert.equal(h.qty, 4, 'yield 2, +1 for care, +1 for great care');
    assert.equal(h.item.note, 'lovingly grown');
    t = tendPlot(g, id, 'd2', 'good');
    assert.equal(harvestPlot(t.garden, id).qty, 2);
    assert.equal(allDone(newBed({ need: 'water' }, seeded(1))), false);
});
