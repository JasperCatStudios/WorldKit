import test from 'node:test';
import assert from 'node:assert/strict';
import { newQuest, step, PIECES, pieceOf, choosePieces, questOf, questRewards, questTold, topQuest, nextGoal, titanPhase, ROWS } from '../src/activity-quest-core.js';
import { fly } from './helpers/quest-pilot.mjs';

const seeded = (n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
const WORLDS = ['fe', 'bleach', 'bc', 'aot'];
const go = (q, input, s) => { const out = []; for (let t = 0; t < s; t += 1 / 60) out.push(...step(q, { x: 0, jump: false, act: false, ...input }, 1 / 60)); return out; };

test('the pieces are whole: one width, known signs, ground at both ends', () => {
    for (const [kind, list] of Object.entries(PIECES)) list.forEach((rows, i) => {
        assert.equal(new Set(rows.map(r => r.length)).size, 1, `${kind} ${i}`); assert.ok(rows.length <= ROWS); assert.match(rows.join(''), /^[.#=^XoefHTg+]+$/, `${kind} ${i}`);
        for (const r of rows.slice(-2)) assert.ok(r.startsWith('##') && r.endsWith('##'), `${kind} ${i}`);
    });
});
test('every world has its own job, its own way to move and its own words', () => {
    assert.equal(new Set(WORLDS.map(w => questOf(w).kind)).size, 4); assert.equal(new Set(WORLDS.map(w => questOf(w).act)).size, 4); assert.equal(questOf('').title, 'Quest Run'); assert.notEqual(questOf('').goal, questOf('fe').goal);
});
test('a run has its marks and is not the same every time', () => {
    for (const w of WORLDS) for (const difficulty of ['easy', 'normal', 'hard']) for (let i = 1; i < 12; i++) { const q = newQuest({ world: w, difficulty, rng: seeded(i * 31) }); assert.ok(q.marks.length >= 3, `${w} ${difficulty} ${q.marks.length}`); if (q.kind === 'relic') assert.equal(q.marks.length, 3); assert.equal(new Set(q.order).size, q.order.length, 'no piece twice'); }
    assert.notDeepEqual(choosePieces('rescue', 9, seeded(3)), choosePieces('rescue', 9, seeded(44)));
});
// The pilot plays every piece, both ways round: without a hit, and with everything in it done.
for (const w of WORLDS) test(`${w}: every piece can be finished, both ways round`, () => {
    const { kind } = questOf(w); const n = PIECES[kind].length;
    for (let i = 0; i < n * 2; i++) { const q = newQuest({ world: w, difficulty: 'hard', pieces: [i], rng: seeded(9) }); const log = fly(q, { limit: 45, width: kind === 'relic' ? 16 : 28 }); assert.ok(q.won && q.hearts >= 2 && q.marks.every(m => m.state === 'done'), `${kind} ${i} ${JSON.stringify(pieceOf(kind, i))} ${q.won} ${q.hearts} ${q.marks.map(m => m.state)} ${JSON.stringify(log.filter(e => e.why))}`); }
});
test('rescue: a hit scatters the last villager, who can be fetched again; a late house burns', () => {
    const q = newQuest({ world: 'fe', pieces: [0], rng: seeded(1) }); const m = q.marks[0]; q.p.x = m.x; q.p.y = m.y - 0.93; go(q, {}, 0.1); assert.equal(q.line.length, 1);
    q.foes.push({ type: 'walk', x: q.p.x, y: q.p.y, w: 0.8, h: 0.8, vx: 0, alive: true }); assert.ok(go(q, {}, 0.1).some(e => e.type === 'scatter')); assert.equal(m.state, 'wait'); assert.equal(q.line.length, 0);
    const late = newQuest({ world: 'fe', pieces: [0], rng: seeded(1) }); late.clock = late.marks[0].limit; go(late, {}, 0.1); assert.equal(late.marks[0].state, 'lost');
    q.foes = []; q.p.vx = 0; go(q, {}, 0.6); q.p.x = m.x; q.p.y = m.y - 0.93; go(q, {}, 1.2); assert.equal(m.state, 'done', 'and comes along again');
});
test('souls: a rite takes a moment, and a lost soul comes back as a Hollow', () => {
    const q = newQuest({ world: 'bleach', pieces: [2], rng: seeded(1) }); const m = q.marks[0]; const foes = q.foes.length; q.p.x = m.x; q.p.y = m.y - 0.93; go(q, {}, 0.3); assert.equal(m.state, 'wait'); go(q, {}, 0.5); assert.equal(m.state, 'done');
    const late = newQuest({ world: 'bleach', pieces: [2], rng: seeded(1) }); late.clock = late.marks[0].limit; go(late, {}, 0.05); assert.equal(late.foes.length, foes + 1);
});
test('relic: the room opens with the last keystone, and the falling stones only come once it is taken', () => {
    const q = newQuest({ world: 'bc', pieces: [6], rng: seeded(1) }); q.p.x = q.relic.x; q.p.y = ROWS - 2.93; go(q, {}, 0.2); assert.equal(q.relic.taken, false); assert.equal(q.wave, null);
    q.marks[0].state = 'done'; assert.ok(go(q, {}, 0.1).some(e => e.type === 'relic')); assert.ok(q.goal.open && q.wave !== null); assert.equal(nextGoal(q).x, q.goal.x);
});
test('relay: no hook without gas; a Titan warns before it grabs', () => {
    const q = newQuest({ world: 'aot', pieces: [0], rng: seeded(1) }); q.p.x = 14; q.tank = 0; assert.ok(go(q, { act: true }, 0.05).some(e => e.type === 'nogas'));
    const seen = []; for (let t = 0; t < 3.8; t += 0.05) { const p = titanPhase({ turn: 0 }, t); if (seen.at(-1) !== p) seen.push(p); } assert.deepEqual(seen, ['rest', 'warn', 'grab']);
});
test('standing still and running blindly both end, and pay little', () => {
    for (const w of WORLDS) { const q = newQuest({ world: w, rng: seeded(4) }); for (let i = 0; i < 60 * 200 && !q.over; i++) step(q, { x: 1, jump: false, act: false }, 1 / 60); assert.ok(!q.won || q.saved < q.marks.length, w); assert.ok(questTold(q)); if (q.over && !q.won) assert.ok(['poor', 'fair'].includes(questRewards(q).grade)); assert.ok(topQuest(w, 'hard') > topQuest(w, 'easy')); }
});
