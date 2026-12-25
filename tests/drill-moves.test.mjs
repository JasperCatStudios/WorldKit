import test from 'node:test';
import assert from 'node:assert/strict';
import {
    newMoveRun, stepMoveRun, actMoveRun, moveView, swipeDir, keyDir, combineDirs, laneOfKey, cellOfKey, sparOutcome, partnerRoll,
    noteBest, normalizeBests, MOVE_MECHANICS, paceOf,
} from '../src/activity-drill-moves-core.js';
import { normalizeDrill, GENERIC_DRILLS, gradeOf } from '../src/activity-drill-core.js';
import { seeded } from '../src/activity-harvest-core.js';

const drill = (mechanic, extra = {}) => normalizeDrill({ id: `d-${mechanic}`, mechanic, rounds: 6, ...extra });

/** Steps the run until a round is live (or a note is near the line, for beat). */
function untilLive(run, limit = 5000) {
    for (let t = 0; t < limit; t += 25) { stepMoveRun(run, 25); if (run.phase === 'live' || run.over) return; }
}

/** A perfect player for each move: acts at the best moment. */
function playPerfect(run) {
    const events = [];
    for (let guard = 0; guard < 4000 && !run.over; guard++) {
        if (run.mechanic === 'beat') {
            const n = run.beat.notes.find(x => !x.judged && !x.ghost && Math.abs(run.t - x.hitAt) <= 10);
            if (n) events.push(...actMoveRun(run, { type: 'lane', lane: n.lane }));
            events.push(...stepMoveRun(run, 10));
            continue;
        }
        if (run.phase !== 'live') { events.push(...stepMoveRun(run, 25)); continue; }
        const v = moveView(run);
        if (run.mechanic === 'popup') events.push(...actMoveRun(run, { type: 'cell', cell: v.cells.find(c => c.kind === 'mark').cell }));
        else if (run.mechanic === 'swipe') {
            if (run.cur.at < run.cur.window * 0.7) { events.push(...stepMoveRun(run, Math.min(25, run.cur.window * 0.7 - run.cur.at))); continue; }
            events.push(...actMoveRun(run, { type: 'dir', dir: v.dir }));
        } else if (run.mechanic === 'sigil') {
            for (const p of [...v.points].filter(x => !x.decoy).sort((a, b) => a.n - b.n)) events.push(...actMoveRun(run, { type: 'point', index: v.points.indexOf(v.points.find(q => q.n === p.n && !q.decoy)) }));
        } else if (run.mechanic === 'track') {
            events.push(...actMoveRun(run, { type: 'shot', x: v.mark.x, y: v.mark.y }));
        } else if (run.mechanic === 'target') {
            // Wait until the mark is at the ring's centre.
            const d = Math.abs(v.mark - v.center);
            if (d > run.cur.width / 8) { events.push(...stepMoveRun(run, 5)); continue; }
            events.push(...actMoveRun(run, { type: 'press' }));
        }
    }
    return events;
}

for (const mech of MOVE_MECHANICS) {
    test(`${mech}: a perfect player gets a perfect grade, a combo and points`, () => {
        const run = newMoveRun(drill(mech), { rng: seeded(7) });
        playPerfect(run);
        assert.equal(run.over, true);
        assert.equal(run.results.length, 6);
        assert.equal(gradeOf(run.results), 'perfect', `results ${run.results.join(',')}`);
        assert.equal(run.bestCombo, 6);
        assert.ok(run.points > 600, `points ${run.points}`);
    });

    test(`${mech}: a player who never acts misses every round, and the run still ends`, () => {
        const run = newMoveRun(drill(mech), { rng: seeded(3) });
        for (let i = 0; i < 2000 && !run.over; i++) stepMoveRun(run, 50);
        assert.equal(run.over, true);
        assert.deepEqual(run.results, Array(6).fill('miss'));
        assert.equal(run.points, 0);
        assert.equal(run.bestCombo, 0);
    });
}

test('combo makes the pace quicker, a miss resets it', () => {
    const run = newMoveRun(drill('popup'), { rng: seeded(1) });
    const p0 = paceOf(run);
    untilLive(run);
    actMoveRun(run, { type: 'cell', cell: run.cur.cell });
    untilLive(run);
    actMoveRun(run, { type: 'cell', cell: run.cur.cell });
    assert.equal(run.combo, 2);
    assert.ok(paceOf(run) > p0);
    untilLive(run);
    actMoveRun(run, { type: 'cell', cell: (run.cur.cell + 1) % 9 === run.cur.decoy ? (run.cur.cell + 2) % 9 : (run.cur.cell + 1) % 9 });
    assert.equal(run.combo, 0, 'a wrong cell is a stray that breaks the combo');
    assert.equal(run.results.length, 2, 'a stray is not a round');
});

test('a popup decoy (feint) is a miss when tapped', () => {
    let run;
    for (let seed = 1; seed < 50; seed++) {
        run = newMoveRun(drill('popup'), { rng: seeded(seed), twist: 'feint' });
        untilLive(run);
        if (run.cur.decoy >= 0) break;
    }
    assert.ok(run.cur.decoy >= 0);
    const ev = actMoveRun(run, { type: 'cell', cell: run.cur.decoy });
    assert.equal(ev[0].quality, 'miss');
});

test('swipe: the wrong way is a miss, a feint shows another arrow first', () => {
    const run = newMoveRun(drill('swipe'), { rng: seeded(5), twist: 'feint' });
    let feinted = false;
    for (let i = 0; i < 6 && !run.over; i++) {
        untilLive(run);
        if (run.cur.first !== run.cur.dir) {
            feinted = true;
            assert.equal(moveView(run).dir, run.cur.first, 'the fake arrow shows first');
            stepMoveRun(run, run.cur.flipAt + 5);
            assert.equal(moveView(run).dir, run.cur.dir, 'then the real one');
        }
        const wrong = ['up', 'right', 'down', 'left'].find(d => d !== run.cur.dir);
        if (run.phase === 'live') assert.equal(actMoveRun(run, { type: 'dir', dir: wrong })[0].quality, 'miss');
    }
    assert.ok(feinted);
});

test('sigil: two wrong points fail the round; a decoy fails it at once', () => {
    const run = newMoveRun(drill('sigil'), { rng: seeded(9), twist: 'feint' });
    untilLive(run);
    const pts = run.cur.points;
    const wrong = pts.findIndex(p => !p.decoy && p.n === 3);
    assert.equal(actMoveRun(run, { type: 'point', index: wrong })[0].type, 'stray');
    assert.equal(actMoveRun(run, { type: 'point', index: wrong })[0].quality, 'miss');
    untilLive(run);
    const decoy = run.cur.points.findIndex(p => p.decoy);
    assert.ok(decoy >= 0);
    assert.equal(actMoveRun(run, { type: 'point', index: decoy })[0].quality, 'miss');
});

test('beat: a ghost note left alone is not a miss, a ghost stepped on is', () => {
    let run;
    for (let seed = 1; seed < 40; seed++) {
        run = newMoveRun(drill('beat', { rounds: 8 }), { rng: seeded(seed), twist: 'feint' });
        for (let i = 0; i < 400 && !run.beat.notes.some(n => n.ghost); i++) stepMoveRun(run, 25);
        if (run.beat.notes.some(n => n.ghost)) break;
    }
    const ghost = run.beat.notes.find(n => n.ghost);
    assert.ok(ghost);
    const resultsBefore = run.results.length;
    while (run.t < ghost.hitAt) stepMoveRun(run, 5);
    const ev = actMoveRun(run, { type: 'lane', lane: ghost.lane });
    const hitGhost = ev.find(e => e.type === 'round' && e.ghost);
    if (hitGhost) assert.equal(hitGhost.quality, 'miss');
    else assert.equal(run.results.length >= resultsBefore, true);
});

test('spar: the last three rounds are the spar, and the partner rolls by skill', () => {
    const run = newMoveRun(drill('popup'), { rng: seeded(2), spar: { tier: 2 } });
    playPerfect(run);
    const out = sparOutcome(run);
    assert.ok(out);
    assert.equal(run.spar.rolls.length, 3);
    assert.equal(out.mine, 300);
    assert.ok(['player', 'draw'].includes(out.winner));
    let perfect = 0;
    const rng = seeded(11);
    for (let i = 0; i < 1000; i++) if (partnerRoll(4, rng) === 'perfect') perfect++;
    assert.ok(perfect > 500 && perfect < 700, `tier 4 is perfect about 60% of the time, got ${perfect}`);
});

test('input helpers: swipes, keys, lanes and the keypad', () => {
    assert.equal(swipeDir(0.3, 0.02), 'right');
    assert.equal(swipeDir(-0.01, -0.4), 'up');
    assert.equal(swipeDir(0.02, 0.01), '', 'too short');
    assert.equal(swipeDir(0.3, -0.3, { eight: true }), 'up-right');
    assert.equal(keyDir('KeyA'), 'left');
    assert.equal(combineDirs('up', 'right'), 'up-right');
    assert.equal(combineDirs('down', 'down'), 'down');
    assert.equal(laneOfKey('ArrowRight', 2), 1);
    assert.equal(laneOfKey('KeyS', 3), 1);
    assert.equal(laneOfKey('KeyS', 2), -1);
    assert.equal(cellOfKey('Digit1'), 0);
    assert.equal(cellOfKey('Numpad1'), 6);
});

test('personal bests: only a higher score replaces the old one', () => {
    let r = noteBest({}, 'Target', { points: 500, combo: 4 }, 'd1');
    assert.equal(r.isBest, true);
    r = noteBest(r.bests, 'target', { points: 400, combo: 6 }, 'd2');
    assert.equal(r.isBest, false);
    assert.equal(r.previous.points, 500);
    r = noteBest(r.bests, 'target', { points: 900, combo: 6 }, 'd3');
    assert.equal(r.isBest, true);
    assert.deepEqual(normalizeBests(r.bests).target, { points: 900, combo: 6, day: 'd3' });
    assert.deepEqual(normalizeBests({ x: { points: 'lots' } }), {});
});

test('the built-in drills have their own moves', () => {
    assert.equal(normalizeDrill(GENERIC_DRILLS.target).mechanic, 'popup');
    assert.equal(normalizeDrill(GENERIC_DRILLS.moving).mechanic, 'track');
    assert.equal(normalizeDrill({ id: 'x', mechanic: 'sigil' }).mechanic, 'sigil');
    assert.equal(normalizeDrill({ id: 'x', mechanic: 'nonsense' }).mechanic, 'popup');
    assert.equal(normalizeDrill({ id: 'x', mechanic: 'target' }).mechanic, 'popup', 'the lane with the green ring is gone: an old drill of it pops up now');
    assert.equal(normalizeDrill({ id: 'x', game: 'axe' }).game, 'axe'); assert.equal(normalizeDrill({ id: 'x', game: 'constructor' }).game, undefined); assert.equal(normalizeDrill({ id: 'x', range: 'longbow' }).range, 'longbow');
});

test('exam: each test is a different move, with a twist after the first', async () => {
    const { examPlan, examScorecard, judgeExam } = await import('../src/activity-exam-core.js');
    const drills = { sword: normalizeDrill({ id: 'sword', mechanic: 'swipe' }) };
    const plan = examPlan({ exam: { testsMin: 5 } }, { tier: 0 }, ['sword'], drills);
    assert.equal(plan.length, 5);
    assert.equal(plan[0].mechanic, 'swipe', 'the drill\'s own move first');
    assert.equal(new Set(plan.map(p => p.mechanic)).size, 5, 'all five moves');
    assert.equal(plan[0].twist, '');
    assert.ok(plan.slice(1).every(p => ['feint', 'fast', 'small'].includes(p.twist)));
    assert.deepEqual(examPlan({ exam: { testsMin: 5 } }, { tier: 0 }, ['sword'], drills), plan, 'the same plan every time');
    const card = examScorecard(plan, [{ score: 0.95, need: 0.45, passed: true }], { current: 1, chance: true });
    assert.deepEqual(card.rows.map(r => r.state), ['passed', 'now', 'waiting', 'waiting', 'waiting']);
    assert.equal(card.rows[0].perfect, true);
    assert.equal(card.chance, true);
    // A retried test keeps only its last verdict, and an empty slot is not counted.
    assert.equal(judgeExam([{ score: 0.9, passed: true }, { score: 0.6, passed: true }], 2).passed, true);
    assert.equal(judgeExam([{ score: 0.9, passed: true }, undefined], 2).passed, false);
});

test('track: targets stay in reach; a shot at nothing is a stray, the middle is perfect, the edge good', () => {
    const run = newMoveRun(drill('track', { rounds: 12 }), { rng: seeded(2) });
    untilLive(run);
    const v = moveView(run);
    assert.ok(v.mark.x > 0 && v.mark.x < 1 && v.mark.y > 0 && v.mark.y < 1);
    assert.deepEqual(actMoveRun(run, { type: 'shot', x: 0.01, y: 0.99 }).map(e => e.type), ['stray']);
    assert.equal(run.results.length, 0, 'a stray is not a round');
    const edge = actMoveRun(run, { type: 'shot', x: v.mark.x + v.r * 0.8, y: v.mark.y });
    assert.equal(edge[0].quality, 'good');
    untilLive(run);
    const v2 = moveView(run);
    assert.equal(actMoveRun(run, { type: 'shot', x: v2.mark.x, y: v2.mark.y })[0].quality, 'perfect');
});

/** Plays a whole range, hitting every mark; `each` sees the view before every shot. */
function playRange(opts, each = () => {}) {
    const run = newMoveRun(drill('track', { rounds: 12, wobble: 0.6 }), opts);
    const events = [];
    for (let i = 0; i < 20000 && !run.over; i++) {
        events.push(...stepMoveRun(run, 25));
        const v = moveView(run);
        each(run, v, events);
        if (v.mark) events.push(...actMoveRun(run, { type: 'shot', x: v.mark.x, y: v.mark.y }));
    }
    return { run, events };
}

test('track: far and gold targets are worth more', () => {
    const worth = {};
    for (let seed = 1; seed < 12; seed++) for (const e of playRange({ rng: seeded(seed) }).events) if (e.type === 'round' && e.quality === 'perfect') (worth[e.target.gold ? 'gold' : e.target.lane] ||= new Set()).add(e.worth);
    assert.deepEqual([[...worth.far], [...worth.mid], [...worth.near]], [[1.5], [1], [0.7]]);
    assert.ok([...worth.gold].every(w => w >= 2));
});

test('track: hitting a friend costs points and the combo, and is not a round', () => {
    let hit = 0;
    for (let seed = 1; seed < 20 && !hit; seed++) {
        playRange({ rng: seeded(seed), twist: 'feint' }, (run, v) => {
            const f = v.targets.find(t => t.kind === 'friend' && t.seen && v.targets.every(o => o === t || Math.hypot(o.x - t.x, o.y - t.y) > 0.3));
            if (hit || !f || run.points < 60) return;
            const before = [run.points, run.results.length];
            const [e] = actMoveRun(run, { type: 'shot', x: f.x, y: f.y });
            assert.equal(e.type, 'friend');
            assert.deepEqual([run.points, run.results.length, run.combo], [before[0] - 50, before[1], 0]);
            hit += 1;
        });
    }
    assert.ok(hit, 'a friend crossed the range');
});

test('track: five hits fill Focus, which slows the range and then ends', () => {
    let used = false;
    playRange({ rng: seeded(3) }, (run, v) => {
        if (used || v.focus < 5) { if (!used && v.focus < 5) assert.deepEqual(actMoveRun(run, { type: 'focus' }), []); return; }
        used = true;
        assert.equal(actMoveRun(run, { type: 'focus' })[0].type, 'focus');
        assert.equal(moveView(run).focus, 0);
        assert.ok(moveView(run).slow > 0);
    });
    assert.ok(used);
});

test('track: every run ends with as many rounds as it has, and the last ones come together', () => {
    for (const difficulty of ['easy', 'normal', 'hard']) for (const spar of [null, { tier: 2 }]) for (let seed = 1; seed < 8; seed++) {
        const { run, events } = playRange({ rng: seeded(seed), difficulty, spar });
        assert.equal(run.results.length, 12);
        assert.equal(events.filter(e => e.type === 'rush').length, 1);
        assert.equal(events.find(e => e.type === 'rush').count, spar ? 3 : 4);
    }
    // An exam may ask for only a few rounds: no rush then.
    const short = newMoveRun(drill('track', { rounds: 3 }), { rng: seeded(1) });
    for (let i = 0; i < 4000 && !short.over; i++) stepMoveRun(short, 25);
    assert.deepEqual(short.results, ['miss', 'miss', 'miss']);
});

test('Moving Targets is now the track move', () => {
    assert.equal(GENERIC_DRILLS.moving.mechanic, 'track');
});
