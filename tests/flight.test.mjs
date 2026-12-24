import test from 'node:test';
import assert from 'node:assert/strict';
import { MOUNTS, GAMES, COUNTDOWN, mountsOf, makeCourse, newFlight, stepFlight, autopilot, goalOf, flightRewards, raceOutcome, describeFlight, targetOf, EDGE } from '../src/activity-flight-core.js';
import { timeOf } from '../src/activity-flight-core.js';
import { seeded } from '../src/activity-harvest-core.js';

function fly(o, pilot = autopilot) {
    const s = newFlight({ rng: seeded(o.seed || 1), ...o });
    const events = [];
    for (let i = 0; i < 60 * 400 && !s.over; i++) events.push(...stepFlight(s, 1 / 60, pilot(s)));
    return { s, events };
}
const count = (events, type) => events.filter(e => e.type === type).length;

test('every world has something to ride, and any other world has the glider and the horse', () => {
    assert.deepEqual(mountsOf('fe').map(m => m.id), ['pegasus', 'wyvern', 'horse']);
    assert.deepEqual(mountsOf('bc').map(m => m.id), ['broom', 'horse']);
    assert.deepEqual(mountsOf('bleach').map(m => m.id), ['flashstep']);
    assert.deepEqual(mountsOf('aot').map(m => m.id), ['odm', 'horse']);
    assert.deepEqual(mountsOf('somewhere').map(m => m.id), ['glider', 'horse']);
});

for (const mount of Object.keys(MOUNTS)) {
    test(`${mount}: no ring is inside anything, and all are inside the country`, () => {
        for (const game of GAMES) for (let seed = 1; seed < 12; seed++) {
            const c = makeCourse({ mount, game, difficulty: 'hard', rng: seeded(seed) });
            for (const r of c.rings) {
                assert.ok(Math.hypot(r.x, r.z) < EDGE, 'inside');
                assert.ok(r.y > c.ground(r.x, r.z) + 1, 'above the ground');
                for (const o of c.things) if (!o.floats) assert.ok(r.y > o.y + o.h || Math.hypot(r.x - o.x, r.z - o.z) > (o.r || Math.min(o.w, o.d) / 2) + 0.5, `${mount} ${game} ${seed}: a ring in a ${o.kind}`);
            }
        }
    });

    test(`${mount}: a good pilot gets nearly every ring in time on every setting, and beats an unskilled rival`, () => {
        for (const difficulty of ['easy', 'normal', 'hard']) for (let seed = 1; seed < 6; seed++) {
            const { s } = fly({ mount, difficulty, seed });
            assert.ok(s.got / goalOf(s) >= 0.8, `${difficulty} seed ${seed}: ${s.got} of ${goalOf(s)}, ${s.timeLeft.toFixed(1)} s left`);
        }
        for (let seed = 1; seed < 6; seed++) {
            const { s, events } = fly({ mount, game: 'race', difficulty: 'normal', seed });
            assert.ok(s.finishedAt, `seed ${seed}: home`);
            assert.equal(count(events, 'lap'), 1);
            assert.equal(raceOutcome(s).winner, 'player', `seed ${seed}: ${JSON.stringify(raceOutcome(s))}`);
        }
    });

    test(`${mount}: with nobody steering the run still ends, and pays little`, () => {
        for (const game of GAMES) {
            const { s } = fly({ mount, game, difficulty: 'hard' }, () => ({}));
            assert.equal(s.over, true);
            assert.ok(['poor', 'fair'].includes(flightRewards(s).grade), flightRewards(s).grade);
            assert.ok(Math.hypot(s.x, s.z) < EDGE + 25, 'turned back at the edge');
        }
    });
}

test('nothing moves during the countdown, then it goes', () => {
    const s = newFlight({ mount: 'pegasus', rng: seeded(1) });
    const at = [s.x, s.y, s.z];
    for (let i = 0; i < 60 * COUNTDOWN - 6; i++) assert.deepEqual(stepFlight(s, 1 / 60, { x: 1, action: true }), []);
    assert.deepEqual([s.x, s.y, s.z], at);
    const events = [];
    for (let i = 0; i < 12; i++) events.push(...stepFlight(s, 1 / 60));
    assert.equal(count(events, 'go'), 1);
});

test('steering goes the way it is pushed', () => {
    for (const [x, y] of [[1, 1], [-1, -1]]) {
        const s = newFlight({ mount: 'broom', rng: seeded(2) });
        while (s.t < 0) stepFlight(s, 1 / 60);
        const yaw = s.yaw; const h = s.y;
        for (let i = 0; i < 25; i++) stepFlight(s, 1 / 60, { x, y });
        assert.equal(Math.sign(s.yaw - yaw), x);
        assert.equal(Math.sign(s.y - h), y);
    }
});

test('flash step: three steps, then they must come back; each one is far', () => {
    const s = newFlight({ mount: 'flashstep', rng: seeded(2) });
    while (s.t < 0) stepFlight(s, 1 / 60);
    const jumps = [];
    for (let i = 0; i < 5; i++) {
        const from = [s.x, s.z];
        const e = stepFlight(s, 1 / 60, { action: true });
        for (let k = 0; k < 14; k++) stepFlight(s, 1 / 60);
        if (e.some(v => v.type === 'dash')) jumps.push(Math.hypot(s.x - from[0], s.z - from[1]));
    }
    assert.equal(jumps.length, 3);
    assert.ok(jumps[0] > 20, `${jumps[0]}`);
});

test('horse: a ring over a fence needs the jump', () => {
    const noJump = fly({ mount: 'horse', difficulty: 'easy' }, s => ({ ...autopilot(s), action: false }));
    assert.equal(noJump.s.course.rings.filter(r => r.jump && r.got).length, 0);
    assert.ok(count(fly({ mount: 'horse', difficulty: 'easy' }).events, 'jump') >= 4);
});

test('odm: the wires pull up while there is gas, and letting go falls', () => {
    const s = newFlight({ mount: 'odm', rng: seeded(3) });
    while (s.t < 0) stepFlight(s, 1 / 60);
    const y = s.y;
    for (let i = 0; i < 40; i++) stepFlight(s, 1 / 60, { action: true });
    assert.ok(s.y > y && s.hooked && s.power < 1);
    for (let i = 0; i < 300; i++) stepFlight(s, 1 / 60);
    assert.ok(s.grounded && !s.hooked);
});

test('a gate left out costs two seconds and does not stop the race', () => {
    const s = newFlight({ mount: 'pegasus', game: 'race', rng: seeded(4) });
    while (s.t < 0) stepFlight(s, 1 / 60);
    const g = s.course.rings[1];
    Object.assign(s, { x: g.x - Math.sin(g.turn) * 1, z: g.z - Math.cos(g.turn) * 1, y: g.y, yaw: g.turn });
    const e = stepFlight(s, 1 / 60);
    assert.equal(e.find(v => v.type === 'missed').count, 1);
    assert.equal(s.penalty, 2);
    assert.equal(targetOf(s), s.course.rings[2]);
});

test('a skilled rival is harder, and the words say who won', () => {
    const time = (tier) => raceOutcome(fly({ mount: 'broom', game: 'race', tier }).s).theirs;
    assert.ok(time(4) < time(0));
    const { s } = fly({ mount: 'broom', game: 'race' });
    assert.match(describeFlight(s, 'Asta'), /the player beat Asta/);
    assert.match(describeFlight(fly({ mount: 'broom' }).s), /rings, \d+ points/);
});

test('a race alone is against the clock: nobody else on the course, and it still ends and pays', () => {
    const { s } = fly({ mount: 'broom', game: 'race', alone: true });
    assert.equal(s.rival, null); assert.equal(s.over, true); assert.ok(timeOf(s) > 0 && s.par > 0); assert.equal(raceOutcome(s), null);
    assert.match(flightRewards(s).grade, /good|perfect/); assert.match(describeFlight(s), /against the clock over: home in \d+ seconds/); assert.doesNotMatch(describeFlight(s), /rival|beat/);
    const idle = newFlight({ mount: 'broom', game: 'race', alone: true }); for (let i = 0; i < 40000 && !idle.over; i++) stepFlight(idle, 0.05, {}); assert.equal(idle.over, true); assert.equal(flightRewards(idle).grade, 'poor');
});
