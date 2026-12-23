import test from 'node:test';
import assert from 'node:assert/strict';
import { noteCatches, journalRows } from '../src/activity-fishing-core.js';
import { TOP, CLASSES, LEVELS, rod, line, rollKg, watersOf, newPond, castInto, stepPond, tapPond, replaceShadow, newFight, stepFight, partnerCast, tensionRewards, scoreOf, weightOf } from '../src/activity-tension-core.js';
import { abilityOf, normalizeBoards } from '../src/activity-board-core.js';
import { GENERIC_FISH } from '../src/activity-harvest-data.js';
import { newPour, stepPour, endPour, pourScore, needsWhisk, newWhisk, whiskStroke, stepWhisk } from '../src/activity-tea-pour-core.js';
import { seeded } from '../src/activity-harvest-core.js';

const TABLE = [
    { name: 'Minnow', weight: 30, difficulty: 1, size: 1 },
    { name: 'Perch', weight: 20, difficulty: 2, size: 2 },
    { name: 'Pike', weight: 8, difficulty: 3, size: 5 },
];

test('every fish of a preset or the item database can live in the water, and every world has one legend', () => {
    for (const world of ['fe', 'bleach', 'bc', 'aot', '', 'mine']) for (const table of [TABLE, GENERIC_FISH, [{ name: 'Only One', weight: 5, difficulty: 3, size: 6 }]]) {
        const waters = watersOf(table, world);
        assert.ok(waters.every(f => f.name && CLASSES[f.cls] && f.kg[0] > 0 && f.kg[1] > f.kg[0] && f.rarity > 0), `${world}: ${JSON.stringify(waters)}`);
        assert.equal(waters.filter(f => f.cls === 'legend').length, 1);
        assert.ok(waters.some(f => !f.minDist), 'something bites near the jetty');
        if (table === TABLE) assert.ok(TABLE.every(f => waters.some(x => x.name === f.name)), 'a list of your own is kept');
    }
    assert.ok(watersOf(GENERIC_FISH, 'aot').some(f => f.name === 'Northern Pike'), 'a world without a list of its own has its own waters');
    assert.deepEqual(watersOf([], 'fe'), []);
});

/** Plays a fight with a steady hand: reel while the line can take it, pull against the run, let go before a lunge. */
function play(f, rng, wise = true) {
    let end = '';
    while (!end) end = stepFight(f, 16, { reel: wise ? f.tension < 0.78 && f.mode !== 'warn' && f.mode !== 'lunge' : true, steer: wise ? -f.dir : 0 }, rng);
    return end;
}

test('the fight: a careful hand lands fish, a clenched one snaps a thin line, a stiff strong set tames big ones', () => {
    const waters = watersOf(TABLE, 'fe');
    const land = (cls, rodId, lineId, opts = {}) => { let n = 0; for (let i = 0; i < 40; i++) { const rng = seeded(i + 1); const fish = waters.find(f => f.cls === cls); const f = newFight({ fish, kg: rollKg(fish, rng), rod: rod(rodId), line: line(lineId), dist: 24, rng, level: LEVELS[opts.level || 'normal'], touch: opts.touch }); if (play(f, rng, opts.wise !== false) === 'landed') n++; } return n; };
    assert.ok(land('small', 'light', 'standard') >= 38);
    assert.ok(land('large', 'allround', 'standard') > land('large', 'allround', 'fine'));
    assert.ok(land('large', 'allround', 'standard') > 2 * land('large', 'allround', 'standard', { wise: false }) && land('large', 'allround', 'fine', { wise: false }) < 4, 'always reeling breaks the line on a big one');
    assert.ok(land('legend', 'master', 'braid') > 8, `a legend can be landed: ${land('legend', 'master', 'braid')}`);
    assert.ok(land('large', 'light', 'fine', { level: 'easy' }) >= land('large', 'light', 'fine', { level: 'hard' }));
});

test('the pond: a fish near the lure comes, nibbles and bites; striking then hooks it, striking a nibble scares it', () => {
    const rng = seeded(8); const p = newPond(watersOf(TABLE, 'fe'), rng);
    castInto(p, p.shadows[0].x + 3, p.shadows[0].y, rng);
    const seen = new Set();
    for (let i = 0; i < 9000 && !p.shadows.some(s => s.state === 'bite'); i++) for (const e of stepPond(p, 16, line('fine'), rng)) seen.add(e);
    assert.ok(seen.has('bite') && seen.has('notice'));
    const hit = tapPond(p, rng);
    assert.equal(hit.what, 'hooked');
    replaceShadow(p, hit.shadow, rng);
    assert.equal(p.shadows.length, 6);
    p.lure = { x: 0, y: 10, dip: 0 }; p.shadows[0].state = 'nibble';
    assert.equal(tapPond(p, rng).what, 'spooked');
    for (let i = 0; i < 3; i++) assert.equal(tapPond(p, rng).what, 'twitch');
    assert.equal(tapPond(p, rng).what, 'scared');
});

test('the partner fishes as well as their sheet says, and the day is graded, paid and scored', () => {
    const waters = watersOf(TABLE, 'fe');
    const day = (a) => { const rng = seeded(5); let n = 0; for (let i = 0; i < 400; i++) n += partnerCast(waters, a, rng).pts; return n / 80; };
    assert.ok(day(0.9) > day(0.5) * 1.2 && day(0.5) > day(0.1) * 1.2, [day(0.1), day(0.5), day(0.9)].join(' '));
    assert.ok(day(1) < TOP);
    const c = (name, pts, kg) => ({ caught: true, fish: { name }, pts, kg, quality: 0.8 });
    const good = [c('Minnow', 100, 0.3), c('Pike', 1300, 7), c('Pike', 1300, 6.1), c('Perch', 300, 1), { caught: false, end: 'snapped', pts: 0 }];
    const r = tensionRewards(good);
    assert.equal(r.grade, 'perfect');
    assert.equal(r.items.length, 4);
    assert.equal(r.items[1].note, '7 kg');
    assert.equal(scoreOf(good), 3000);
    assert.equal(weightOf(good), 14.4);
    assert.equal(tensionRewards([{ caught: false }]).grade, 'poor');
});

test('the fish journal: new kinds, counts and records', () => {
    let r = noteCatches({}, [{ caught: true, fish: TABLE[0], kg: 0.2 }, { caught: false, fish: TABLE[2] }], 'd1');
    assert.deepEqual(r.newKinds, ['Minnow']);
    r = noteCatches(r.journal, [{ caught: true, fish: TABLE[0], kg: 0.4 }], 'd2');
    assert.deepEqual(r.newKinds, []);
    assert.deepEqual(r.records, [{ name: 'Minnow', weight: 0.4 }]);
    assert.equal(r.journal.Minnow.count, 2);
    const rows = journalRows(r.journal, TABLE);
    assert.equal(rows.length, 3);
    assert.equal(rows.filter(x => x.caught).length, 1);
    assert.equal(rows.find(x => !x.caught).name, '???');
});

test('leaderboards: skill and stats decide, and whoever likes fishing is better at it', () => {
    const at = (o) => abilityOf({ rank: 0.2, speed: 0.4, handling: 0.4, ...o });
    assert.ok(at({ rank: 0.8 }) > at({ taste: 'like' }) && at({ taste: 'like' }) > at({}) && at({}) > at({ taste: 'dislike' }));
    const kept = normalizeBoards({ 'fish-normal': { label: 'Fishing', profs: [], taste: 'fishing', top: TOP } });
    assert.equal(kept['fish-normal'].taste, 'fishing');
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
