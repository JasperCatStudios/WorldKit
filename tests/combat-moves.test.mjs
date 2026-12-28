import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { startFight, activeAbilities } from '../src/combat-fight.js';
import * as M from '../src/combat-map-core.js';
import { battleReport, describeEvent } from '../src/combat-log.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { abilityFactLines } from '../src/combat-ability-facts.js';
import { MOVES } from '../src/combat-moves.js';
import { starterEnemies } from '../src/combat-enemies.js';
import { normalizeGenericList, expandGenericPicks, genericSheet, missingBosses } from '../src/combat-generic.js';
import { getTypeData } from '../src/combat-store.js';
import { fitReport, normalizePending, MAX_REPORT } from '../src/result-injection.js';

const fe = BUILTIN_TYPES.fe;
const person = (id, side, abilities = [], more = {}) => ({ id, name: id, side, ...more, data: { stats: { hp: 60, str: 40, mag: 20, dex: 60, spd: 30, def: 30, res: 20, lck: 30 }, meta: { class: more.class || '' }, profs: { sword: { rank: 'B' } }, abilities }, weapon: { name: 'Iron Sword', prof: 'sword' } });
const ALL = ['shove', 'smite', 'swap', 'reposition', 'draw_back'];
function field(rows = [], more = []) {
    const state = startFight(fe, [person('Ana', 'player', ALL), person('Bo', 'player'), person('Foe', 'foe'), ...more], { mode: 'fight', seed: 5 });
    const board = M.createBoard(state, { rows });
    const put = (id, x, y) => Object.assign(board.units[id], { x, y });
    put('Ana', 2, 5); put('Bo', 2, 4); put('Foe', 5, 0);
    const at = (id) => [board.units[id].x, board.units[id].y];
    return { state, board, put, at, go: (id) => M.actOnMap(fe, state, board, 'Ana', { action: `ability:${id}`, targetId: 'Bo' }) };
}

test('each move puts both where it says, takes the turn and leaves the friend theirs', () => {
    for (const [id, ana, bo] of [['shove', [2, 5], [2, 3]], ['smite', [2, 5], [2, 2]], ['swap', [2, 4], [2, 5]], ['reposition', [2, 5], [2, 6]], ['draw_back', [2, 6], [2, 5]]]) {
        const f = field();
        const out = f.go(id);
        assert.ok(out.ok, `${id}: ${out.reason}`);
        assert.deepEqual([f.at('Ana'), f.at('Bo')], [ana, bo], id);
        assert.equal(f.board.units.Ana.acted, true); assert.equal(f.board.units.Bo.acted, false);
        assert.equal(f.state.log.at(-1).move, fe.abilities.find(a => a.id === id).effect.move);
    }
});

test('nobody is put in a wall, off the map or on somebody else; Smite stops one short', () => {
    const blocked = field(); blocked.put('Foe', 2, 2); assert.ok(blocked.go('smite').ok); assert.deepEqual(blocked.at('Bo'), [2, 3]);
    const full = field(); full.put('Foe', 2, 3);
    for (const id of ['smite', 'shove']) { const out = full.go(id); assert.equal(out.ok, false); assert.match(out.reason, /no room/i); }
    assert.equal(full.board.units.Ana.acted, false, 'the turn is still theirs'); assert.deepEqual(full.at('Bo'), [2, 4]);
    const edge = field(); edge.put('Ana', 2, 7); edge.put('Bo', 2, 6);
    assert.equal(edge.go('draw_back').ok, false); assert.equal(edge.go('reposition').ok, false); assert.ok(edge.go('swap').ok);
    const water = field(['......', '......', '......', '..w...']); assert.equal(water.go('shove').ok, false, 'not into water on foot');
    const apart = field(); apart.put('Bo', 4, 4); assert.equal(apart.go('swap').ok, false);
    const foe = field(); foe.put('Foe', 2, 4); foe.put('Bo', 0, 0);
    assert.equal(M.actOnMap(fe, foe.state, foe.board, 'Ana', { action: 'ability:shove', targetId: 'Foe' }).ok, false, 'friends only');
});

test('the computer carries a badly hurt friend out of reach, and leaves a healthy one be', () => {
    for (const hurt of [true, false]) {
        const f = field(['......', '......', 'mmmmmm']);
        f.put('Ana', 3, 6); f.put('Bo', 3, 5); f.put('Foe', 3, 3);
        f.board.units.Foe.steps = 1; f.state.fighters.Bo.view.pools.health.cur = Math.round(f.state.fighters.Bo.view.pools.health.max * (hurt ? 0.2 : 1));
        f.board.units.Bo.acted = true;
        f.board.units.Ana.steps = 1;
        const plan = M.planTurn(fe, f.state, f.board, 'Ana');
        const moves = ALL.map(id => `ability:${id}`).includes(plan.action);
        assert.equal(moves, hurt && M.dangerArea(fe, f.state, f.board, 'foe').has('3,5'), JSON.stringify(plan));
        if (hurt) assert.ok(moves, 'the friend was in reach of the foe');
    }
});

test('a move survives the editor, and says what it does', () => {
    for (const id of ALL) {
        const a = fe.abilities.find(x => x.id === id);
        assert.equal(normalizeAbility(a).effect.move, a.effect.move);
        assert.ok(abilityFactLines(fe, a).join(' ').includes(MOVES[a.effect.move].where));
    }
    assert.equal(normalizeAbility({ label: 'x', kind: 'support', effect: { move: 'teleport' } }).effect.move, undefined);
});

test('every world has bosses: marked, with several skills they can really use, and a figure to borrow', () => {
    for (const type of Object.values(BUILTIN_TYPES)) {
        const list = normalizeGenericList(starterEnemies(type.id));
        const bosses = list.filter(c => c.boss);
        assert.ok(bosses.length >= 4, type.id);
        for (const b of bosses) {
            assert.ok(!b.like || list.some(c => c.name === b.like && !c.boss), `${b.name} looks like nobody`);
            assert.ok(b.abilities.length >= 3 && b.abilities.length <= 5, b.name);
            for (const [id, p] of Object.entries(b.profs)) assert.ok(type.ladders[type.proficiencies.find(x => x.id === id).ladder].rungs.includes(p.rank), `${b.name} ${id} ${p.rank}`);
            const [r] = expandGenericPicks([{ classId: b.id, count: 1 }], list, type);
            assert.equal(r.boss, true);
            const s = startFight(type, [person('me', 'player'), { id: r.id, name: r.name, side: 'foe', boss: r.boss, data: getTypeData(r, type.dataKey) }].map((p, i) => (i ? p : { ...p, data: genericSheet(list.find(c => !c.boss)), weapon: undefined })), { mode: 'fight', seed: 1 });
            assert.equal(s.fighters[r.id].boss, true);
            const has = new Set(activeAbilities(s.fighters[r.id]).map(a => a.id));
            for (const id of b.abilities) assert.ok(has.has(id), `${b.name} cannot use ${id}`);
        }
    }
});

test('bosses are offered to a changed list, and only those it lacks', () => {
    const own = starterEnemies('fe');
    const before = normalizeGenericList(own).filter(c => !c.boss);
    const all = missingBosses(before, own);
    assert.equal(all.length, normalizeGenericList(own).filter(c => c.boss).length);
    assert.equal(missingBosses([...before, all[0]], own).length, all.length - 1);
});

test('the report has every round, the boss and its skills, what a special did and who was moved', () => {
    const f = field([], [person('King', 'foe', ['pavise'], { boss: true })]);
    const { state } = f;
    state.fighters.King.name = 'Bandit King';
    assert.ok(f.go('smite').ok);
    const [ana, king] = [state.fighters.Ana, state.fighters.King];
    ana.abilities.push(...['luna', 'sol'].map(id => fe.abilities.find(a => a.id === id)));
    const blow = { actor: 'Ana', target: 'King', action: 'weapon', label: 'Iron Sword', band: 'hit', pool: 'health', taken: Math.round(king.view.pools.health.max / 4), advantage: [], blocked: 0, healed: 0, drained: 0, passives: [] };
    state.log.push({ ...blow, round: 2, passives: ['Luna'], ignored: 50 }, { ...blow, round: 2, passives: ['Sol', 'Pavise'], drained: 5, blocked: 40 }, { ...blow, round: 3, down: true });
    king.down = true; state.round = 3; state.over = { loser: 'foe' };
    const text = battleReport({ state, type: fe });
    for (const re of [/against .*Bandit King \(boss\)/, /Bandit King \(boss, Iron Sword\).*Skills: Pavise\./, /Round 1:\n- Ana — Smite: Ana pushes Bo two tiles towards the enemy\./, /Round 2:/, /Luna: the blow goes past 50% of Bandit King's defence/,
        /Sol: the blow feeds Ana; Bandit King's Pavise wards off part of it; 40% blocked; Ana drains \d+% health/, /Round 3:/, /Bandit King, the boss, falls\./]) assert.match(text, re);
    assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test('whole fights of every world with a boss are told without a gap', () => {
    for (const type of Object.values(BUILTIN_TYPES)) {
        const list = normalizeGenericList(starterEnemies(type.id));
        const boss = list.find(c => c.boss);
        const people = [...[0, 1, 2].map(i => ({ id: `p${i}`, name: `P${i}`, side: 'player', data: genericSheet(list.filter(c => !c.boss).at(-1 - i)) })), { id: 'b', name: boss.name, side: 'foe', boss: true, data: genericSheet(boss) }];
        const state = startFight(type, people, { mode: 'fight', seed: 9 });
        const board = M.createBoard(state, { rows: [] });
        M.playOut(type, state, board, 60);
        for (const e of state.log) { assert.ok(e.round >= 1, type.id); assert.doesNotMatch(describeEvent(state, e), /undefined|NaN|\[object|\bnull\b/, type.id); }
        for (let i = 1; i < state.log.length; i++) assert.ok(state.log[i].round >= state.log[i - 1].round, 'rounds only go up');
        if (state.over) assert.match(battleReport({ state, type }), /\(boss\)/);
    }
});

test('a long report keeps who fought and how it ended', () => {
    const long = ['[Combat report: fight]', ...Array.from({ length: 2000 }, (_, i) => `- line ${i} of the fight`), '- The boss falls.'].join('\n');
    const cut = fitReport(long);
    assert.ok(cut.length <= MAX_REPORT && cut.startsWith('[Combat report: fight]\n') && cut.endsWith('- The boss falls.') && cut.includes('left out'));
    const some = long.slice(0, 15000); assert.equal(normalizePending({ text: some }).text, some.trim());
});
