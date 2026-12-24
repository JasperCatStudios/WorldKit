import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { FE_CATALOGUE } from '../src/combat-gear-fe-weapons.js';
import { startFight, takeTurn, autoTurn, forecast, currentActor, offeredActions, supportsOf, supportBlocked } from '../src/combat-fight.js';
import { weaponTraits, madeAgainst } from '../src/combat-weapon-traits.js';
import { classTags, unitType, hasUnitTypes } from '../src/combat-mov.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { validateType } from '../src/combat-types.js';
import * as M from '../src/combat-map-core.js';

const fe = BUILTIN_TYPES.fe;
const BASE = { hp: 60, str: 30, mag: 30, dex: 30, spd: 30, def: 30, res: 30, lck: 20, cha: 20 };
/** Somebody holding a named weapon of the Armoury. */
const person = (id, side, weapon, cls = 'Hero', more = {}) => {
    const w = FE_CATALOGUE.find(x => x.name === weapon);
    assert.ok(w, weapon);
    const prof = fe.gear.kinds.find(k => k.id === w.kind).prof;
    return { id, name: id, side, data: {
        stats: { ...BASE, ...more.stats }, meta: { class: cls, level: 10 }, profs: { [prof]: { rank: 'B' }, ...more.profs }, abilities: more.abilities || [],
        gear: { items: [{ id: 'w', name: w.name, kind: w.kind, tier: w.tier, desc: w.desc, bonus: w.bonus }], equipped: { main: 'w', off: null, focus: null }, belt: [] },
    } };
};
const fight = (a, b, rest = []) => startFight(fe, [a, b, ...rest], { seed: 3, mode: 'fight' });
const weaponAct = (state, id) => { const f = state.fighters[id]; return offeredActions(fe, f.view, f.weapon, [], 'fight', f.loadout).find(a => !a.self); };
const blow = (a, b) => { const s = fight(a, b); return forecast(fe, s, a.id, b.id, weaponAct(s, a.id)); };
const against = (mine, theirs, cls, more) => blow(person('a', 'player', mine), person('z', 'foe', theirs, cls, more));

test('sword beats axe, axe beats lance, lance beats sword, and the other way round is worse', () => {
    for (const [strong, weak] of [['Iron Sword', 'Iron Axe'], ['Iron Axe', 'Iron Lance'], ['Iron Lance', 'Iron Sword']]) {
        const up = against(strong, weak);
        const even = against(strong, strong);
        const down = against(weak, strong);
        assert.ok(up.max > even.max && up.hit >= even.hit, `${strong} over ${weak}`);
        assert.ok(down.max < against(weak, weak).max, `${weak} under ${strong}`);
    }
});

test('the weapon in hand counts, not what else they once learned', () => {
    const plain = against('Iron Sword', 'Iron Axe');
    const trained = against('Iron Sword', 'Iron Axe', 'Hero', { profs: { sword: { rank: 'B' } } });
    assert.equal(trained.max, plain.max);
});

test('an Armorslayer goes through heavy armour, and only that', () => {
    const wall = { stats: { def: 60 } };
    const thick = (w, cls) => against(w, 'Iron Sword', cls, wall).max;
    assert.ok(thick('Armorslayer', 'Fortress Knight') > thick('Armorslayer', 'Hero') * 2);
    for (const cls of ['Paladin', 'Falcon Knight', 'Mage', 'Swordmaster']) assert.equal(thick('Armorslayer', cls), thick('Armorslayer', 'Hero'), cls);
    assert.equal(thick('Iron Sword', 'Fortress Knight'), thick('Iron Sword', 'Hero'));
    assert.ok(thick('Armorslayer', 'Great Knight') > thick('Armorslayer', 'Hero'));
});

test('the other weapons made against somebody', () => {
    const on = (w, cls) => against(w, 'Training Gauntlets', cls).max > against(w, 'Training Gauntlets', 'Hero').max;
    const table = { Hammer: ['Emperor'], Mace: ['Armored Knight'], Horseslayer: ['Paladin', 'Bow Knight', 'Great Knight'], Rapier: ['Cavalier', 'Fortress Knight'], 'Iron Bow': ['Falcon Knight', 'Wyvern Lord', 'Barbarossa'] };
    for (const [w, classes] of Object.entries(table)) for (const c of ['Emperor', 'Armored Knight', 'Paladin', 'Bow Knight', 'Great Knight', 'Cavalier', 'Fortress Knight', 'Falcon Knight', 'Wyvern Lord', 'Barbarossa', 'Mage']) {
        const armour = ['Emperor', 'Armored Knight', 'Great Knight', 'Fortress Knight'].includes(c);
        const should = classes.includes(c) || (['Hammer', 'Mace', 'Rapier'].includes(w) && armour) || (['Horseslayer', 'Rapier'].includes(w) && ['Paladin', 'Bow Knight', 'Great Knight', 'Cavalier'].includes(c));
        assert.equal(on(w, c), should, `${w} on ${c}`);
    }
});

test('a Levin Sword is magic, a brave weapon strikes twice, an Iron Sword neither', () => {
    const mage = { stats: { str: 5, mag: 60 } };
    const f = (w) => blow(person('a', 'player', w, 'Hero', mage), person('z', 'foe', 'Iron Sword')).max;
    assert.ok(f('Levin Sword') > f('Silver Sword') * 1.5);
    const hits = (w) => { const s = fight(person('a', 'player', w), person('z', 'foe', 'Iron Sword', 'Hero', { stats: { hp: 100, def: 90 } })); s.turn = s.order.indexOf('a'); return takeTurn(fe, s, 'weapon', 'z').events.filter(e => e.actor === 'a' && !e.follow && !e.passive).length; };
    assert.deepEqual([hits('Brave Sword'), hits('Iron Sword'), hits('Thunderbrand')], [2, 1, 2]);
});

test('what an art or a crest does is not taken for what the weapon does', () => {
    const of = (name) => weaponTraits(FE_CATALOGUE.find(w => w.name === name));
    assert.deepEqual(of('Thunderbrand').vs, []);
    assert.deepEqual(of('Areadbhar').vs, []);
    assert.deepEqual(of('Failnaught').vs, ['flying']);
    assert.deepEqual(weaponTraits({ name: 'Wyrmslayer' }).vs, ['dragon']);
    assert.deepEqual(madeAgainst('Effective against Armored and Dragon foes.'), ['armored', 'dragon']);
    assert.deepEqual(madeAgainst('A blade against the dark.'), []);
});

test('class types as in Three Houses; learning to ride makes nobody a rider', () => {
    const type = (c) => unitType(new Set(classTags(c)));
    assert.deepEqual(['Paladin', 'Great Knight', 'Valkyrie', 'Wyvern Lord', 'Dark Flier', 'Emperor', 'Fortress Knight', 'Dancer', 'War Master'].map(type),
        ['cavalry', 'cavalry', 'cavalry', 'flier', 'flier', 'armor', 'armor', 'infantry', 'infantry']);
    assert.deepEqual(classTags('Great Knight'), ['mounted', 'armored']);
    const s = fight(person('a', 'player', 'Iron Sword', 'Swordmaster', { profs: { riding: { rank: 'A' } } }), person('z', 'foe', 'Iron Sword'));
    assert.equal(s.fighters.a.view.tags.has('mounted'), false);
    assert.deepEqual([hasUnitTypes(fe), hasUnitTypes(BUILTIN_TYPES.bleach), hasUnitTypes(BUILTIN_TYPES.bc)], [true, false, false]);
});

const three = (abilities, cls = 'Hero') => {
    const s = fight(person('d', 'player', 'Iron Sword', cls, { abilities }), person('z', 'foe', 'Iron Lance', 'Hero', { stats: { hp: 100 } }), [person('f', 'player', 'Silver Axe')]);
    return s;
};

test('a rally raises a friend, shows in the odds, and is gone after their turn', () => {
    const s = three(['rally_strength']);
    s.turn = s.order.indexOf('d');
    const before = forecast(fe, s, 'f', 'z', weaponAct(s, 'f')).max;
    const out = takeTurn(fe, s, 'ability:rally_strength', 'f');
    assert.equal(out.ok, true, out.reason);
    assert.deepEqual(out.events[0].buffs, [{ id: 'str', name: 'STR', n: 12 }]);
    assert.equal(s.fighters.f.view.stats.str, 42);
    assert.ok(forecast(fe, s, 'f', 'z', weaponAct(s, 'f')).max > before);
    s.fighters.f.view.pools.health.cur = 20;
    s.turn = s.order.indexOf('f');
    takeTurn(fe, s, 'weapon', 'z');
    assert.equal(s.fighters.f.view.stats.str, 30);
    assert.ok(s.fighters.f.view.pools.health.cur <= 20, 'wounds stay');
    s.turn = s.order.indexOf('d');
    assert.equal(takeTurn(fe, s, 'ability:rally_strength', 'z').ok, false);
    assert.equal(takeTurn(fe, s, 'ability:rally_strength', 'd').ok, false);
});

test('without a map a dance puts the friend next, and the order goes on from the dancer', () => {
    const s = three([], 'Dancer');
    s.turn = s.order.indexOf('d');
    const after = s.order[(s.turn + 1) % 3];
    assert.deepEqual(supportsOf(s.fighters.d).map(a => a.label), ['Dance']);
    assert.equal(takeTurn(fe, s, 'ability:dance', 'f').ok, true);
    assert.equal(currentActor(s).id, 'f');
    takeTurn(fe, s, 'weapon', 'z');
    assert.equal(currentActor(s).id, after);
});

test('on the map a dance is for a neighbour who has acted, and never for a dancer', () => {
    const s = three(['rally_movement', 'rally_defense'], 'Dancer');
    const board = M.createBoard(s, { rows: Array(8).fill('......') });
    const put = (id, x, y) => Object.assign(board.units[id], { x, y });
    put('d', 0, 7); put('f', 1, 7); put('z', 5, 0);
    assert.equal(M.actOnMap(fe, s, board, 'd', { action: 'ability:dance', targetId: 'f' }).reason, 'f has not acted yet.');
    M.actOnMap(fe, s, board, 'f', {});
    assert.equal(M.actOnMap(fe, s, board, 'd', { action: 'ability:dance', targetId: 'f' }).ok, true);
    assert.deepEqual([board.units.f.acted, board.units.d.acted], [false, true]);
    s.fighters.f.abilities = s.fighters.d.abilities;
    board.units.d.acted = false; board.units.f.acted = true;
    assert.match(supportBlocked(s, s.fighters.d, supportsOf(s.fighters.d).find(a => a.effect.again), s.fighters.f), /dancer too/);
    board.units.f.acted = false;
    put('f', 3, 3);
    assert.equal(M.actOnMap(fe, s, board, 'd', { action: 'ability:rally_defense', targetId: 'f' }).ok, false, 'too far');
});

test('on the map a rally holds through the other side and ends when your side is up again', () => {
    const s = three(['rally_movement', 'rally_defense']);
    const board = M.createBoard(s, { rows: Array(8).fill('......') });
    Object.assign(board.units.d, { x: 0, y: 7 }); Object.assign(board.units.f, { x: 1, y: 7 });
    M.actOnMap(fe, s, board, 'd', { action: 'ability:rally_movement', targetId: 'f' });
    assert.equal(board.units.f.steps, 3);
    M.actOnMap(fe, s, board, 'f', {});
    M.endPhase(s, board);
    assert.equal(s.fighters.f.view.mov, 3);
    M.endPhase(s, board);
    assert.deepEqual([board.phase, board.units.f.steps, s.fighters.f.view.mov], ['player', 2, 2]);
});

test('the computer uses them, and every fight still ends', () => {
    let danced = 0; let rallied = 0;
    for (let seed = 1; seed <= 24; seed++) for (const map of [true, false]) {
        const s = startFight(fe, [
            person('d', 'foe', 'Training Sword', seed % 3 ? 'Dancer' : 'Hero', { abilities: seed % 3 ? [] : ['rally_strength', 'rally_spectrum'] }), person('f', 'foe', 'Silver Axe'),
            person('a', 'player', 'Iron Lance', 'Paladin'), person('b', 'player', 'Steel Bow', 'Sniper'),
        ], { seed, mode: seed % 2 ? 'fight' : 'spar' });
        if (map) assert.equal(M.playOut(fe, s, M.createBoard(s, M.BUILTIN_MAPS[seed % 5])), true, `map ${seed}`);
        else { let n = 0; while (!s.over && n++ < 1500) autoTurn(fe, s); assert.ok(s.over, `list ${seed}`); }
        danced += s.log.filter(e => e.support && e.again).length;
        rallied += s.log.filter(e => e.support && e.buffs.length).length;
    }
    assert.ok(danced > 5 && rallied > 5, `${danced} dances, ${rallied} rallies`);
});

test('the rules are valid, and a home-made rally survives being saved', () => {
    assert.deepEqual(validateType(fe).errors, []);
    const kept = normalizeAbility({ label: 'War Cry', kind: 'support', effect: { buff: { str: 5, mov: 1 }, again: false, block: 1 }, classes: ['Bard'] });
    assert.deepEqual([kept.kind, kept.effect, kept.classes], ['support', { buff: { str: 5, mov: 1 } }, ['Bard']]);
});

test('healing is for a friend who is hurt, in reach, and never in a spar', () => {
    const priest = (mode = 'fight') => startFight(fe, [person('d', 'player', 'Iron Sword', 'Priest', { abilities: ['heal', 'physic'], profs: { faith: { rank: 'A' } } }), person('f', 'player', 'Iron Axe'), person('z', 'foe', 'Iron Lance')], { seed: 3, mode });
    const s = priest();
    const heal = supportsOf(s.fighters.d, 'fight').find(a => a.effect.heal > 0);
    assert.ok(heal, 'Faith brings healing for others');
    s.turn = s.order.indexOf('d');
    assert.match(supportBlocked(s, s.fighters.d, heal, s.fighters.f), /not hurt/);
    const pool = s.fighters.f.view.pools.health;
    pool.cur = Math.round(pool.max * 0.2);
    const before = pool.cur;
    assert.equal(takeTurn(fe, s, heal.key, 'f').ok, true);
    assert.ok(s.fighters.f.view.pools.health.cur > before && s.log.at(-1).healed > 0);
    assert.equal(supportsOf(priest('spar').fighters.d, 'spar').filter(a => a.effect.heal > 0).length, 0);
});

test('the computer mends a badly hurt friend', () => {
    let mended = 0;
    for (let seed = 1; seed <= 12; seed++) {
        const s = startFight(fe, [person('d', 'foe', 'Training Sword', 'Priest', { profs: { faith: { rank: 'A' } } }), person('f', 'foe', 'Silver Axe'), person('a', 'player', 'Iron Lance', 'Paladin')], { seed, mode: 'fight' });
        const pool = s.fighters.f.view.pools.health;
        pool.cur = Math.round(pool.max * 0.3);
        if (seed % 2) M.playOut(fe, s, M.createBoard(s, M.BUILTIN_MAPS[seed % 5])); else { let n = 0; while (!s.over && n++ < 800) autoTurn(fe, s); }
        assert.ok(s.over, `seed ${seed}`);
        mended += s.log.filter(e => e.support && e.healed > 0).length;
    }
    assert.ok(mended > 3, `${mended} times`);
});
