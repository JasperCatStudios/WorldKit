import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, AIMS, SHOTS, FULL, weaponsOf, newArchery, stepArchery, aimAt, hold, pullTo, loose, tap, targetAt, driftOf, dropOf, helped, EYE, archeryRewards, archeryOutcome, topArchery, describeArchery } from '../src/activity-archery-core.js';
import { seeded } from '../src/activity-harvest-core.js';

/** A steady hand: allows for the wind, the drop and where the target will be. */
function want(s) {
    const T = s.target; const t = T.z / s.weapon.v;
    const p = targetAt(T, T.t + (t / 0.8) * 0.6);
    return { x: p.x / T.z - driftOf({ ...s, draw: 1 }), y: (p.y - EYE) / T.z + (helped(s) ? 0 : dropOf(s, T.z)) };
}
function play(o, off = () => ({ x: 0, y: 0 })) {
    const s = newArchery({ rng: seeded(o.seed || 1), ...o }); const events = [];
    for (let i = 0; i < 60 * 300 && !s.over; i++) {
        if (!s.shots.length && s.wait <= 0) {
            const w = want(s); const e = off(s); w.x += e.x; w.y += e.y;
            if (s.aim === 'taps') { if (s.sweep.stage === 'x' ? Math.abs(s.at.x - w.x) < 0.006 : Math.abs(s.at.y - w.y) < 0.003) tap(s); }
            else { aimAt(s, w.x, w.y); if (s.aim === 'pull') { pullTo(s, 1); loose(s); } else if (!s.drawing) hold(s); else if (s.draw >= 1) loose(s); }
        }
        events.push(...stepArchery(s, 1 / 60));
    }
    return { s, events };
}

test('every world has something to shoot with', () => {
    assert.deepEqual(weaponsOf('bleach').map(w => w.id), ['kido', 'spirit']);
    for (const w of ['fe', 'bc', 'aot', 'somewhere']) assert.ok(weaponsOf(w).length);
});

for (const weapon of Object.keys(WEAPONS)) for (const aim of AIMS) {
    test(`${weapon}, ${aim}: a careful aim hits, with help and without, on every setting`, () => {
        for (const difficulty of ['easy', 'normal', 'hard']) for (const help of [true, false]) for (let seed = 1; seed < 4; seed++) {
            const { s } = play({ weapon, aim, help, difficulty, seed });
            assert.ok(s.over); assert.equal(s.hits.length, SHOTS); assert.equal(s.theirs.length, SHOTS);
            const got = archeryOutcome(s).mine;
            assert.ok(got >= FULL * (aim === 'taps' ? 0.55 : 0.72), `${difficulty} help ${help} seed ${seed}: ${got} of ${FULL} (${s.hits})`);
        }
    });
    test(`${weapon}, ${aim}: a round of misses still ends, and pays little`, () => {
        const s = newArchery({ weapon, aim, rng: seeded(3) }); let n = 0;
        for (let i = 0; i < 60 * 200 && !s.over; i++) { if (!s.shots.length && s.wait <= 0) { s.at = [{ x: 0, y: 0.2 }, { x: 0.02, y: -0.2 }, { x: -0.3, y: 0 }][n % 3]; s.draw = 1; if (loose(s)) n++; } stepArchery(s, 1 / 60); }
        assert.ok(s.over); assert.deepEqual(s.hits, Array(SHOTS).fill(0)); assert.equal(archeryRewards(s).grade, 'poor'); assert.equal(s.points, 0);
    });
}

test('a quick tap is no shot, and nothing can be shot while one flies', () => {
    const s = newArchery({ weapon: 'longbow', rng: seeded(1) });
    hold(s); stepArchery(s, 0.05); assert.equal(loose(s), false); assert.equal(s.draw, 0);
    hold(s); for (let i = 0; i < 60; i++) stepArchery(s, 1 / 60); assert.equal(loose(s), true);
    hold(s); assert.equal(s.drawing, false); assert.equal(loose(s), false);
});

test('the target that bobs is never out of sight', () => {
    const T = { move: 'bob', y: 1.5, r: 0.58, t: 0 };
    for (let t = 0; t < 20; t += 0.05) assert.ok(targetAt(T, t).y + T.r > 0.95, `at ${t}`);
});

test('stats count: a better sheet is steadier and shoots better as a rival', () => {
    const at = (v) => ({ speed: v, handling: v, power: v, skill: v });
    assert.ok(newArchery({ weapon: 'longbow', me: at(0.9) }).steady < newArchery({ weapon: 'longbow', me: at(0.1) }).steady);
    const rival = (v) => Array.from({ length: 12 }, (_, i) => archeryOutcome(play({ weapon: 'longbow', them: at(v), seed: i + 1 }).s).theirs).reduce((a, b) => a + b) / 12;
    const low = rival(0.1); const high = rival(0.9);
    assert.ok(high > low + 15 && high < FULL * 0.93 && low > FULL * 0.4, `${low} and ${high}`);
});

test('a faultless round is the top of the board, and the words are plain', () => {
    const { s } = play({ weapon: 'rifle', difficulty: 'easy', me: { handling: 1, skill: 1 } });
    assert.ok(s.points <= topArchery() && s.points > topArchery() * 0.8, `${s.points} of ${topArchery()}`);
    assert.match(describeArchery(s, 'Felix'), /training rifle on the range: \d+ to \d+/);
});

test('the words for a round alone name nobody else', () => {
    const { s } = play({ weapon: 'longbow' }); assert.doesNotMatch(describeArchery(s), /rival|won|beat|draw/); assert.match(describeArchery(s, 'Ashe'), /Ashe/);
});
