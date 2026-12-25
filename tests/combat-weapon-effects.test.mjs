import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { FE_CATALOGUE } from '../src/combat-gear-fe-weapons.js';
import { startFight, takeTurn, autoTurn, isPoisoned, openTurn, POISON } from '../src/combat-fight.js';
import { weaponTraits } from '../src/combat-weapon-traits.js';
import { createBoard, actOnMap, endPhase, playOut, hitNames } from '../src/combat-map-core.js';

const fe = BUILTIN_TYPES.fe;
const person = (id, side, weapon, more = {}) => {
    const w = typeof weapon === 'string' ? FE_CATALOGUE.find(x => x.name === weapon) : weapon;
    assert.ok(w, weapon);
    const prof = fe.gear.kinds.find(k => k.id === w.kind).prof;
    return { id, name: id, side, data: {
        stats: { hp: 60, str: 30, mag: 30, dex: 60, spd: 30, def: 30, res: 30, lck: 20, cha: 20, ...more.stats }, meta: { class: 'Hero', level: 10 },
        profs: { [prof]: { rank: 'B' } }, abilities: more.abilities || [],
        gear: { items: [{ ...w, id: 'w' }], equipped: { main: 'w', off: null, focus: null }, belt: [] },
    } };
};
const duel = (mine, theirs = 'Iron Sword', more = {}, opts = {}) => {
    const s = startFight(fe, [person('a', 'player', mine, more), person('z', 'foe', theirs, { stats: { def: 60 } })], { seed: 3, mode: 'fight', ...opts });
    s.turn = s.order.indexOf('a');
    return s;
};
const hp = (s, id) => s.fighters[id].view.pools.health;
const named = (name) => FE_CATALOGUE.find(w => w.name === name);
/** Strikes with `a` over and over until a blow goes in. */
const landOne = (s) => { for (let i = 0; i < 40; i++) { s.turn = s.order.indexOf('a'); const out = takeTurn(fe, s, 'weapon', 'z'); if (out.events.some(e => e.actor === 'a' && e.target === 'z' && e.taken > 0)) return out.events; } throw new Error('never landed'); };

test('what the weapons of the Armoury say is read', () => {
    const of = (n) => weaponTraits(named(n));
    for (const n of ['Devil Sword', 'Devil Axe', 'Cursed Ashiya Sword']) assert.deepEqual(of(n).recoil, { share: 0.03, crestless: false }, n);
    for (const n of ['Thunderbrand', 'Areadbhar', 'Failnaught', 'Aymr', 'Vajra-Mushti']) assert.deepEqual(of(n).recoil, { share: 0.03, crestless: true }, n);
    for (const n of ['Venin Edge', 'Venin Lance', 'Venin Axe', 'Venin Bow']) assert.equal(of(n).poison, true, n);
    assert.deepEqual(of('Blessed Lance').mend, { share: 0.02 });
    for (const [n, crest] of [['Sword of Seiros', 'Seiros'], ['Spear of Assal', 'Cichol'], ['The Inexhaustible', 'Indech'], ['Tathlum Bow', 'Lamine']]) assert.deepEqual(of(n).mend, { share: 0.024, crest, crestShare: 0.04 }, n);
    assert.equal(of('Sword of Seiros').drain, 0.15);
    const plain = of('Iron Sword');
    assert.deepEqual([plain.poison, plain.drain, plain.recoil, plain.mend], [false, 0, undefined, undefined]);
    // Every crest a relic names is one that can be picked.
    const crests = new Set(fe.abilities.filter(a => a.category === 'Crests').map(a => a.label));
    for (const w of FE_CATALOGUE) { const c = weaponTraits(w).mend?.crest; if (c) assert.ok(crests.has(`Crest of ${c}`), `${w.name}: ${c}`); }
});

test('a weapon somebody wrote themselves works the same way', () => {
    const of = (desc) => weaponTraits({ name: 'Mine', desc });
    assert.deepEqual(of('Deals 20 damage to its wielder after each attack.').recoil, { share: 0.06, crestless: false });
    assert.deepEqual(of("Restores 10% of the wielder's health at the start of each turn.").mend, { share: 0.02 });
    assert.equal(of('A thorn that poisons the foe.').poison, true);
    assert.equal(of('Restores half the damage dealt.').drain, 0.15);
    for (const words of ['Cures poison.', 'Immune to poison.', 'Deals 10 damage to the foe after combat.', 'Restores a sense of calm.']) {
        const t = of(words);
        assert.deepEqual([t.poison, t.recoil, t.mend, t.drain], [false, undefined, undefined, 0], words);
    }
});

test('no weapon of the other worlds is taken for one of these by accident', () => {
    for (const type of Object.values(BUILTIN_TYPES)) if (type.id !== 'fe') for (const w of type.gear?.catalogue || []) {
        const t = weaponTraits(w);
        assert.deepEqual([t.poison, t.recoil, t.mend, t.drain], [false, undefined, undefined, 0], `${type.id}: ${w.name}`);
    }
});

test('a Devil Axe costs its wielder something after an attack, once, and never the last of their health', () => {
    const s = duel('Devil Axe', 'Iron Sword');
    const paid = takeTurn(fe, s, 'weapon', 'z').events.filter(e => e.recoil);
    assert.equal(paid.length, 1);
    assert.equal(paid[0].taken, Math.round(hp(s, 'a').max * 0.03));
    assert.equal(s.fighters.a.down, false);
    hp(s, 'a').cur = 1;
    s.turn = s.order.indexOf('a');
    assert.equal(takeTurn(fe, s, 'weapon', 'z').events.some(e => e.recoil), false);
    assert.ok(!takeTurn(fe, duel('Iron Axe'), 'weapon', 'z').events.some(e => e.recoil));
});

test('a Relic asks its price only of somebody without a crest', () => {
    const price = (abilities) => takeTurn(fe, duel('Thunderbrand', 'Iron Sword', { abilities }), 'weapon', 'z').events.some(e => e.recoil);
    assert.equal(price([]), true);
    assert.equal(price(['crest_charon']), false);
    assert.equal(price(['crest_seiros']), false);
});

test('poison works for three of their turns, does not add up, and fells nobody', () => {
    const s = duel('Venin Edge', 'Iron Sword');
    assert.ok(landOne(s).some(e => e.poisoned));
    const z = s.fighters.z;
    assert.ok(isPoisoned(z));
    assert.equal(z.effects.filter(e => e.type === 'poison').length, 1);
    landOne(s);
    assert.equal(z.effects.filter(e => e.type === 'poison').length, 1);
    hp(s, 'z').cur = 2;
    openTurn(s, z);
    assert.equal(hp(s, 'z').cur, 1);
    assert.equal(z.down, false);

    // On the map, with nobody doing anything: three phases of theirs, three times.
    const m = duel('Venin Edge', 'Iron Sword', {}, { poolScale: 3 });
    const board = createBoard(m, null);
    Object.assign(board.units.a, { x: 2, y: 4 });
    Object.assign(board.units.z, { x: 2, y: 3 });
    landOne(m);
    const from = hp(m, 'z').cur;
    let ticks = 0;
    for (let i = 0; i < 12; i++) { endPhase(m, board); ticks += board.opened.filter(e => e.poison && e.target === 'z').length; }
    assert.equal(ticks, POISON.turns);
    assert.equal(from - hp(m, 'z').cur, POISON.turns * Math.round(hp(m, 'z').max * POISON.share));
    assert.equal(isPoisoned(m.fighters.z), false);
});

test('healing from a friend or the belt ends poison, catching your breath does not', () => {
    const sick = () => { const s = duel('Venin Edge'); landOne(s); s.turn = s.order.indexOf('z'); return s; };
    const breath = sick();
    assert.ok(takeTurn(fe, breath, 'heal', 'z').ok);
    assert.ok(isPoisoned(breath.fighters.z));
    const belt = sick();
    belt.fighters.z.loadout = { ...belt.fighters.z.loadout, tools: [{ itemId: 'v', name: 'Vulnerary', effect: { type: 'heal', share: 0.25, area: 'self' }, uses: 1 }] };
    belt.fighters.z.toolUses = { v: 1 };
    const out = takeTurn(fe, belt, 'tool:v', 'z');
    assert.ok(out.ok, out.reason);
    assert.ok(out.events.some(e => e.cured));
    assert.equal(isPoisoned(belt.fighters.z), false);
});

test('a healing weapon gives health back as the turn comes, more with its own crest', () => {
    const gain = (weapon, abilities = []) => { const s = duel(weapon, 'Iron Sword', { abilities }, { poolScale: 5 }); hp(s, 'a').cur = 10; return (openTurn(s, s.fighters.a)[0]?.healed || 0) / hp(s, 'a').max; };
    const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} is not ${b}`);
    near(gain('Blessed Lance'), 0.02);
    near(gain('Sword of Begalta'), 0.024);
    near(gain('Sword of Begalta', ['crest_riegan']), 0.04);
    near(gain('Sword of Begalta', ['crest_seiros']), 0.024);
    assert.equal(gain('Iron Sword'), 0);
    // Not at full health, and nothing said about it.
    const s = duel('Blessed Lance');
    assert.deepEqual(openTurn(s, s.fighters.a), []);
});

test('the Sword of Seiros gives back a share of the damage it does', () => {
    const s = duel('Sword of Seiros', 'Iron Sword', {}, { poolScale: 5 });
    hp(s, 'a').cur = 20;
    const blow = landOne(s).find(e => e.actor === 'a' && e.taken > 0);
    assert.equal(blow.drained, Math.round(blow.damage * 0.15));
});

test('none of it happens in a spar', () => {
    for (const w of ['Devil Axe', 'Venin Edge', 'Sword of Seiros', 'Thunderbrand']) {
        const s = duel(w, 'Iron Sword', {}, { mode: 'spar' });
        for (let i = 0; i < 60 && !s.over; i++) autoTurn(fe, s);
        assert.ok(!s.log.some(e => e.recoil || e.poison || e.poisoned || e.drained > 0 || (e.passive && e.healed > 0)), w);
    }
});

test('on the map the price comes after the answer, and whole fights play out', () => {
    const s = duel('Devil Axe', 'Iron Sword', {}, { poolScale: 5 });
    const board = createBoard(s, null);
    Object.assign(board.units.a, { x: 2, y: 4 });
    Object.assign(board.units.z, { x: 2, y: 3 });
    const out = actOnMap(fe, s, board, 'a', { action: 'weapon', targetId: 'z' });
    assert.ok(out.ok, out.reason);
    assert.ok(out.events.some(e => e.counter));
    assert.equal(out.events.filter(e => e.recoil).length, 1);
    assert.ok(out.events.at(-1).recoil);
    assert.deepEqual(hitNames(out.events.at(-1), s.fighters.a), ['dark']);
    for (const w of ['Venin Edge', 'Blessed Lance', 'Sword of Seiros']) { const f = duel(w); assert.ok(playOut(fe, f, createBoard(f, null)), w); }
});
