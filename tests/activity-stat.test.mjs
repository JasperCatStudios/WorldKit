import test from 'node:test';
import assert from 'node:assert/strict';
import { runStatsOf, runnerOf, trainingPoints, pointsNeeded, trainStat, PLAIN } from '../src/activity-stat-core.js';
import { newFlight, stepFlight, autopilot, raceOutcome, MOUNTS, mountsOf } from '../src/activity-flight-core.js';
import { seeded } from '../src/activity-harvest-core.js';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';

const type = (id) => BUILTIN_TYPES[id];

test('every built-in world has a stat for each part, and a skill for everything it rides', () => {
    for (const id of ['fe', 'bleach', 'bc', 'aot']) {
        const t = type(id);
        assert.ok(t, id);
        for (const [part, stat] of Object.entries(runStatsOf(t))) assert.ok(stat, `${id} ${part}`);
        for (const m of mountsOf(id)) assert.ok(m.profs.some(p => t.proficiencies.some(q => q.id === p)), `${id} ${m.id}`);
    }
    assert.ok(type('bc').proficiencies.some(p => p.label === 'Broom Flight') && type('bc').proficiencies.some(p => p.label === 'Riding'));
});

test('a sheet gives its shares; without one everybody is plain', () => {
    const fe = type('fe');
    const r = runnerOf(fe, { stats: { spd: 50, dex: 0 } }, 4);
    assert.equal(r.speed, 0.5); assert.equal(r.handling, 0); assert.equal(r.skill, 1);
    assert.equal(r.power, 0.2, 'a stat that is not filled in counts as its default');
    assert.deepEqual([runnerOf(fe, null).speed, runnerOf(null, null).power], [PLAIN, PLAIN]);
    assert.equal(runStatsOf({ id: 'mine', stats: [{ id: 'a', label: 'Agility' }] }).speed.id, 'a', 'a world of one\'s own is matched by names');
});

test('better stats make a quicker run and a quicker rival', () => {
    const best = { speed: 1, handling: 1, power: 1, skill: 1 }; const none = { speed: 0, handling: 0, power: 0, skill: 0 };
    const time = (me, them, key) => { let sum = 0; for (let i = 1; i <= 4; i++) { const s = newFlight({ mount: 'pegasus', game: 'race', me, them, rng: seeded(i) }); while (!s.over) stepFlight(s, 1 / 60, autopilot(s)); sum += raceOutcome(s)[key]; } return sum / 4; };
    assert.ok(time(best, none, 'mine') < time(none, none, 'mine') * 0.95);
    assert.ok(time(none, best, 'theirs') < time(none, none, 'theirs') * 0.95);
    assert.equal(newFlight({ mount: 'pegasus' }).mount.speed, MOUNTS.pegasus.speed, 'nothing is lost without a sheet');
    assert.equal(MOUNTS.pegasus.speed, 25, 'the mount itself is not changed');
});

test('training: points add up, the stat rises by one, once a day, and never past its top', () => {
    const stat = { id: 'spd', scale: { min: 0, max: 100 } };
    assert.deepEqual(['perfect', 'good', 'fair', 'poor'].map(g => trainingPoints(g)), [3, 2, 1, 0]);
    assert.equal(trainingPoints('perfect', 'hard'), 4); assert.equal(trainingPoints('fair', 'easy'), 0); assert.equal(trainingPoints('poor', 'hard'), 0);
    assert.ok(pointsNeeded(stat, 90) > pointsNeeded(stat, 10));
    let held; let value = 40; const need = pointsNeeded(stat, 40);
    for (let i = 0; i < 50; i++) { const out = trainStat(held, stat, value, 3, 'monday'); held = out.held; value = out.to; }
    assert.equal(value, 41, 'one evening gives one point at most');
    assert.ok(held.points <= pointsNeeded(stat, 41) && need > 0);
    assert.equal(trainStat(held, stat, value, 3, 'tuesday').to, 42);
    assert.equal(trainStat(held, stat, value, 0, 'tuesday').to, 41, 'a poor run raises nothing');
    const top = trainStat(held, stat, 100, 9, 'friday'); assert.ok(top.full && top.to === 100);
});
