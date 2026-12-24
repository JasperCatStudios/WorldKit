import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { startFight, takeTurn, areaTargets, chooseAction, autoTurn } from '../src/combat-fight.js';
import { AREA_SHAPES, areaText, inArea } from '../src/combat-area.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { validateAbilities } from '../src/combat-abilities.js';
import { cuesForTurn } from '../src/combat-art-core.js';
import * as M from '../src/combat-map-core.js';

const fe = BUILTIN_TYPES.fe;
const sheet = (prof, abilities = [], stats = {}) => ({ stats: { hp: 60, str: 30, mag: 60, dex: 60, spd: 25, def: 10, res: 10, ...stats }, meta: { class: '' }, profs: { [prof]: { rank: 'A' } }, abilities });
const person = (id, side, prof = 'sword', abilities = [], stats = {}) => ({ id, name: id, side, data: sheet(prof, abilities, stats), weapon: { name: `Iron ${prof}`, prof } });
const mage = (spell, stats) => person('a', 'player', 'reason', [spell], stats);
const foes = (n) => Array.from({ length: n }, (_, i) => person(`f${i}`, 'foe'));
const start = (people, seed = 7) => { const s = startFight(fe, people, { mode: 'fight', seed }); s.turn = s.order.indexOf('a'); return s; };
const onMap = (people, spots, seed) => {
    const state = start(people, seed);
    const board = M.createBoard(state, { rows: [] });
    for (const [id, [x, y]] of Object.entries(spots)) Object.assign(board.units[id], { x, y });
    return { state, board };
};
const splashes = (out) => out.events.filter(e => e.splash);
const ability = (state, id) => ({ ...fe.abilities.find(a => a.id === id), key: `ability:${id}` });

test('every area named in the four worlds is a shape there is, and only on attacks', () => {
    let seen = 0;
    for (const type of Object.values(BUILTIN_TYPES)) for (const a of type.abilities || []) {
        if (a.effect?.area === undefined) continue;
        seen++;
        assert.ok(AREA_SHAPES[a.effect.area], `${type.id} ${a.id}`);
        assert.equal(a.kind, 'active', a.id);
    }
    assert.ok(seen >= 30, String(seen));
});

test('every element in Black Clover has one big spell with an area, and none catches more than another', () => {
    const by = {};
    for (const a of BUILTIN_TYPES.bc.abilities) if (/_(minor|mid|major)$/.test(a.id)) (by[a.element] ||= []).push(a);
    assert.equal(Object.keys(by).length, 10);
    for (const [element, list] of Object.entries(by)) {
        assert.deepEqual(list.filter(a => a.effect?.area).map(a => a.id), [`${element}_major`]);
        assert.equal(AREA_SHAPES[list.at(-1).effect.area].others, 1, element);
    }
});

test('the shapes on the tiles', () => {
    const at = (x, y) => ({ x, y });
    assert.ok(inArea('burst', at(0, 0), at(3, 3), at(3, 4), [1, 2]));
    assert.ok(!inArea('burst', at(0, 0), at(3, 3), at(4, 4), [1, 2]));
    assert.ok(inArea('blast', at(0, 0), at(3, 3), at(4, 4), [1, 2]));
    assert.ok(inArea('line', at(2, 6), at(2, 5), at(2, 3), [1, 3]), 'behind them');
    assert.ok(!inArea('line', at(2, 6), at(2, 5), at(2, 2), [1, 3]), 'out of reach');
    assert.ok(!inArea('line', at(2, 6), at(2, 5), at(2, 7), [1, 3]), 'behind the caster');
    assert.ok(!inArea('line', at(2, 6), at(2, 5), at(3, 5), [1, 3]), 'beside the line');
    assert.ok(inArea('line', at(0, 0), at(1, 1), at(2, 2), [1, 4]), 'slantwise');
    assert.ok(inArea('around', at(2, 2), at(2, 3), at(1, 2), [1, 1]));
    assert.ok(!inArea('around', at(2, 2), at(2, 3), at(1, 1), [1, 1]));
});

test('without a map it catches the next few still standing, never a friend, never the fallen', () => {
    const s = start([mage('ragnarok'), person('b', 'player'), ...foes(5)]);
    s.fighters.f1.down = true;
    const ids = areaTargets(s, s.fighters.a, s.fighters.f0, ability(s, 'ragnarok')).map(f => f.id);
    assert.equal(ids.length, 2);
    assert.ok(ids.every(id => /^f[234]$/.test(id)), ids.join());
    assert.deepEqual(areaTargets(s, s.fighters.a, s.fighters.f0, ability(s, 'wind')), []);
});

test('the others take a lesser blow of their own, and the turn is one turn', () => {
    let main = 0, side = 0, n = 0;
    for (let seed = 1; seed <= 150; seed++) {
        const s = start([mage('ragnarok', { spd: 1 }), ...foes(3)], seed);
        for (const f of Object.values(s.fighters)) f.view.pools.health.max = f.view.pools.health.cur = 9999;
        const out = takeTurn(fe, s, 'ability:ragnarok', 'f0');
        assert.ok(out.ok, out.reason);
        assert.equal(splashes(out).length, 2);
        assert.equal(new Set(splashes(out).map(e => e.target)).size, 2);
        const first = out.events.find(e => e.actor === 'a' && !e.splash && !e.follow);
        main += first.taken; for (const e of splashes(out)) { side += e.taken; n++; }
    }
    const ratio = (side / n) / (main / 150);
    assert.ok(ratio > 0.35 && ratio < 0.6, String(ratio));
});

test('a brace turns some of it aside, and nobody at the edge strikes back', () => {
    for (let seed = 1; seed <= 40; seed++) {
        const s = start([mage('ragnarok'), ...foes(2)], seed);
        s.fighters.f1.shield = 0.5;
        const out = takeTurn(fe, s, 'ability:ragnarok', 'f0');
        const e = splashes(out)[0];
        if (e.damage > 0) { assert.equal(e.blocked, 50); assert.equal(s.fighters.f1.shield, 0); }
        assert.ok(!out.events.some(x => x.actor === 'f1'));
    }
});

test('on the map the tiles decide, and what is shown is what is caught', () => {
    const { state, board } = onMap([mage('ragnarok'), person('b', 'player'), ...foes(4)], { a: [2, 6], b: [2, 5], f0: [2, 4], f1: [2, 3], f2: [3, 3], f3: [5, 0] });
    const act = ability(state, 'ragnarok');
    const from = { x: 2, y: 6 };
    const tiles = M.areaTiles(state, board, 'a', 'f0', from, act);
    const ids = areaTargets(state, state.fighters.a, state.fighters.f0, act, from).map(f => f.id).sort();
    assert.deepEqual(ids, ['f1', 'f2']);
    for (const id of ids) assert.ok(tiles.has(M.keyOf(board.units[id].x, board.units[id].y)));
    const before = state.fighters.b.view.pools.health.cur;
    const out = M.actOnMap(fe, state, board, 'a', { action: 'ability:ragnarok', targetId: 'f0' });
    assert.ok(out.ok, out.reason);
    assert.deepEqual(splashes(out).map(e => e.target).sort(), ['f1', 'f2']);
    assert.equal(state.fighters.b.view.pools.health.cur, before);
    // Only the one aimed at may answer.
    assert.ok(out.events.filter(e => e.actor !== 'a').every(e => e.actor === 'f0'));
});

test('the computer reaches for it when several stand together', () => {
    const pick = (spots) => {
        const { state, board } = onMap([person('a', 'player', 'reason', ['ragnarok']), ...foes(3)], spots);
        for (const f of Object.values(state.fighters)) f.view.pools.health.max = f.view.pools.health.cur = 400;
        const plan = M.planTurn(fe, state, board, 'a');
        return { plan, caught: areaTargets(state, state.fighters.a, state.fighters[plan.targetId], ability(state, 'ragnarok'), plan.to).length };
    };
    const packed = pick({ a: [2, 7], f0: [2, 5], f1: [2, 4], f2: [3, 5] });
    assert.equal(packed.plan.action, 'ability:ragnarok');
    assert.equal(packed.caught, 2);
    const s = start([mage('ragnarok'), ...foes(3)]);
    const worth = [];
    chooseAction(fe, s.fighters.a.view, s.fighters.a.weapon, { me: s.fighters.a, foe: s.fighters.f0, others: a => { worth.push(a.key); return 0; } });
    assert.ok(worth.includes('ability:ragnarok'));
});

test('whole fights with areas end, the same way each time from one seed', () => {
    const play = (seed) => {
        const s = startFight(fe, [mage('ragnarok'), person('b', 'player', 'reason', ['blizzard']), person('x', 'foe', 'reason', ['meteor']), ...foes(3)], { mode: 'fight', seed });
        for (let i = 0; i < 400 && !s.over; i++) autoTurn(fe, s);
        return s;
    };
    for (let seed = 1; seed <= 25; seed++) {
        const s = play(seed);
        assert.ok(s.over, `seed ${seed}`);
        assert.deepEqual(play(seed).log, s.log);
        for (const side of ['player', 'foe']) if (side !== s.over.loser) assert.ok(Object.values(s.fighters).some(f => f.side === side && !f.down));
    }
});

test('the thunder spear nicks the giants beside the one it is aimed at', () => {
    const { aot } = BUILTIN_TYPES;
    const giant = (id) => ({ id, name: id, side: 'foe', data: { stats: {}, meta: {}, profs: {}, abilities: [aot.abilities.find(a => a.body && /^titan/.test(a.id))?.id].filter(Boolean) } });
    const me = { id: 'a', name: 'a', side: 'player', data: { stats: {}, meta: {}, profs: {}, abilities: [] } };
    const s = startFight(aot, [me, giant('t1'), giant('t2')], { mode: 'fight', seed: 3 });
    const spear = { ...aot.abilities.find(a => a.id === 'spear_blast'), key: 'x' };
    assert.deepEqual(areaTargets(s, s.fighters.a, s.fighters.t1, spear).map(f => f.id), ['t2']);
    assert.deepEqual(areaTargets(s, s.fighters.a, s.fighters.t1, { ...spear, effect: { area: 'burst' } }), [], 'what cannot cut one leaves it alone');
});

test('the art of an area attack is shown once, and each it hurt after', () => {
    const f = { a: { side: 'player' }, x: { side: 'foe' }, y: { side: 'foe' } };
    const hit = (target, more) => ({ actor: 'a', target, action: 'ability:q', label: 'Q', band: 'hit', damage: 5, taken: 5, ...more });
    const cues = cuesForTurn({ events: [hit('x'), hit('y', { splash: true })] }, f);
    assert.deepEqual(cues.map(c => `${c.kind} ${c.actor}`), ['attack a', 'hurt x', 'hurt y']);
});

test('your own abilities can have one, and nonsense is dropped or named', () => {
    const base = { id: 'q', label: 'Q', kind: 'active', prof: 'reason' };
    assert.equal(normalizeAbility({ ...base, effect: { area: 'line' } }).effect.area, 'line');
    for (const area of ['', 'moon', 'constructor', null]) assert.equal(normalizeAbility({ ...base, effect: { area } }).effect.area, undefined);
    assert.equal(normalizeAbility({ ...base, kind: 'defensive', effect: { area: 'line', block: 0.5 } }).effect.area, undefined);
    const errors = (a) => validateAbilities({ ...fe, abilities: [a] }, () => ({ ok: true })).errors;
    assert.ok(errors({ ...base, effect: { area: 'moon' } }).some(e => /area/.test(e)));
    assert.deepEqual(errors({ ...base, effect: { area: 'burst' } }), []);
    assert.match(areaText({ effect: { area: 'blast' } }), /up to 2 more foes, at 50%/);
    assert.match(areaText({ effect: { area: 'blast' } }, true), /two tiles/);
    assert.equal(areaText({ effect: {} }), '');
});
