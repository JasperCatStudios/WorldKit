import test from 'node:test';
import assert from 'node:assert/strict';
import { newChain, passTime, pressSign, chainRewards, chainTold, chainOf, CHAINS, ROUNDS, topChain } from '../src/activity-chain-core.js';
import { newDodge, stepDodge, careful, touches, dodgeRewards, DODGES, LASTS } from '../src/activity-dodge-core.js';

const seeded = (n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
const watch = (c) => { for (let i = 0; i < 4000 && c.phase !== 'say' && !c.over; i++) passTime(c, 16); };
const signed = ['', 'fe', 'bleach', 'bc', 'aot'];

test('chain: every world has six different signs, each with a word', () => {
    for (const w of signed) { const { signs } = chainOf(w); assert.equal(new Set(signs.map(s => s.mark)).size, 6, w); assert.ok(signs.every(s => s.label && /^#/.test(s.color))); }
    assert.equal(Object.keys(CHAINS).length, 4);
});
test('chain: it grows by one and keeps what came before; twelve win', () => {
    const c = newChain({ rng: seeded(5) }); let before = [];
    for (let r = 1; r <= ROUNDS; r++) { watch(c); assert.equal(c.order.length, r + 2); assert.deepEqual(c.order.slice(0, before.length), before); before = [...c.order]; for (const i of before) pressSign(c, i); }
    assert.ok(c.over && c.won && c.points > topChain('normal')); assert.equal(chainRewards(c).grade, 'perfect'); assert.match(chainTold(c), /12 chains .*14/);
});
test('chain: presses while it is shown do nothing; a mistake shows the same chain again; three end it', () => {
    const c = newChain({ rng: seeded(2) }); passTime(c, 800); assert.deepEqual(pressSign(c, 0), []);
    const same = [...c.order];
    for (let k = 3; k > 0; k--) { watch(c); assert.deepEqual(c.order, same); assert.equal(pressSign(c, (c.order[0] + 1) % c.signs.length)[0].type, 'wrong'); assert.equal(c.lives, k - 1); }
    assert.ok(c.over && !c.won); assert.equal(chainRewards(c).grade, 'poor');
});
test('chain: waiting too long is a mistake, and assist gives more time', () => {
    const c = newChain({ rng: seeded(2) }); watch(c); assert.equal(passTime(c, 4000)[0].type, 'slow'); assert.ok(newChain({ assist: true }).time > c.time);
});
test('dodge: every threat is announced before it can hurt, and three hits end it', () => {
    for (const difficulty of ['easy', 'normal', 'hard']) {
        const s = newDodge({ difficulty, rng: seeded(7) }); const born = new Map();
        while (!s.over) { const ev = stepDodge(s, { x: 0, y: 0 }, 1 / 60); for (const t of s.threats) if (!born.has(t)) born.set(t, s.clock); if (ev.some(e => e.type === 'hit')) for (const t of s.threats) if (t.hit) assert.ok(s.clock - born.get(t) > 0.65, difficulty); }
        assert.ok(!s.won && s.lives === 0 && s.hits.length === 3);
    }
});
test('dodge: a careful player holds out in many runs, wide or tall', () => {
    for (const aspect of [1.7, 0.8]) { let won = 0; for (let i = 1; i <= 8; i++) { const s = newDodge({ difficulty: 'easy', rng: seeded(i * 99), aspect }); let go = { x: 0, y: 0 }; let n = 0; while (!s.over) { if (n++ % 6 === 0) go = careful(s); stepDodge(s, go, 1 / 60); } won += s.won; if (s.won) assert.ok(s.clock >= LASTS && dodgeRewards(s).grade !== 'poor'); } assert.ok(won >= 4, `${aspect}: ${won} of 8`); }
});
test('dodge: the field has the same room in every shape, and worlds have words for all three threats', () => {
    const [a, b] = [newDodge({ aspect: 1.7 }), newDodge({ aspect: 0.8 })]; assert.ok(Math.abs(a.w * a.h - b.w * b.h) < 0.01);
    for (const d of Object.values(DODGES)) for (const k of ['dart', 'blast', 'sweep']) assert.ok(d[k].label);
    assert.equal(touches({ type: 'blast', x: 1, y: 1, r: 1, born: 0, warn: 1 }, 1, 1, 0.5), false);
});
