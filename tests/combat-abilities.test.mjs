import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { startFight, takeTurn, autoTurn, currentActor, forecast, counterStrike } from '../src/combat-fight.js';
import { validateAbilities, chancePercent } from '../src/combat-abilities.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { abilityFactLines } from '../src/combat-ability-facts.js';
import { validateExpr } from '../src/combat-formula.js';
import { project } from '../src/combat-roles.js';

const SEEDS = 60;
/** A stat at a share of its scale. */
const statsOf = (type, share, more = {}) => ({ ...Object.fromEntries((type.stats || []).map(s => [s.id, Math.round((s.scale?.max ?? 100) * share)])), ...more });
const profsOf = (type) => Object.fromEntries(type.proficiencies.map((p) => {
    const rungs = type.ladders?.[p.ladder]?.rungs || [];
    return [p.id, { rank: rungs[Math.floor(rungs.length / 2)] }];
}));
const person = (type, id, side, abilities = [], stats = {}, share = 0.45) => ({ id, name: id, side, data: { stats: statsOf(type, share, stats), meta: {}, profs: profsOf(type), abilities } });
/** The same world with one ability changed. */
const withAbility = (type, id, change) => ({ ...type, shared: [], abilities: type.abilities.map(a => (a.id === id ? change(a) : a)) });
/** The plain attack of whoever is up. */
const plainKey = (type, state, id) => {
    const f = state.fighters[id];
    return f.gearActions?.weapon?.key || 'unarmed';
};
/** One turn of `a` against `b`, from many seeds. `hurt`: the share of health somebody starts with. */
function turns(type, abilitiesA, abilitiesB, { key, mode = 'fight', hurtA = 1, hurtB = 1, statsA, statsB } = {}) {
    const out = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
        const state = startFight(type, [person(type, 'a', 'player', abilitiesA, statsA), person(type, 'b', 'foe', abilitiesB, statsB), person(type, 'c', 'foe')], { seed, mode, poolScale: 20 });
        for (const [id, h] of [['a', hurtA], ['b', hurtB]]) { const p = state.fighters[id].view.pools.health; p.cur = Math.max(1, Math.round(p.max * h)); }
        state.turn = state.order.indexOf('a');
        const r = takeTurn(type, state, key || plainKey(type, state, 'a'), 'b');
        assert.ok(r.ok, `${key || 'attack'}: ${r.reason}`);
        out.push({ state, events: r.events });
    }
    return out;
}
const EFFECTS = new Set(['dmgMult', 'missingBonus', 'drain', 'ignoreDef', 'block', 'heal', 'counter', 'store', 'payout', 'bind', 'area', 'buff', 'again', 'weak', 'cut', 'pierce', 'grab', 'bite', 'move']);
const total = (runs, who = 'a') => runs.reduce((n, r) => n + r.events.filter(e => e.actor === who && e.target === 'b' && !e.splash).reduce((m, e) => m + (e.damage || 0), 0), 0);

for (const type of Object.values(BUILTIN_TYPES)) {
    test(`${type.name}: every ability does what its data says`, () => {
        for (const real of type.abilities) {
            const e = real.effect || {};
            for (const k of Object.keys(e)) assert.ok(EFFECTS.has(k), `${real.id}: nothing reads effect.${k}`);
            // Titan bodies, and turning into something else, have tests of their own (combat-body, combat-worlds).
            if (real.body || real.turns) continue;
            const free = (a) => { const { needs, whenBelow, ...rest } = a; return { ...rest, ...(a.kind === 'passive' ? { chance: '100' } : {}) }; };
            const world = withAbility(type, real.id, free);
            const at = `${type.id} ${real.id}`;
            if (real.kind === 'passive') {
                const mine = real.trigger !== 'defend';
                const hurt = { hurtA: 0.5, hurtB: 0.5 };
                const runs = mine ? turns(world, [real.id], [], hurt) : turns(world, [], [real.id], hurt);
                const none = turns(world, [], [], hurt);
                const events = runs.flatMap(r => r.events);
                if (e.dmgMult > 1 || e.missingBonus || e.ignoreDef) assert.ok(total(runs) > total(none), `${at} hits no harder`);
                if (e.drain) assert.ok(events.some(x => x.drained > 0), `${at} drains nothing`);
                if (e.block) assert.ok(events.some(x => x.blocked >= Math.round(e.block * 100)), `${at} blocks nothing`);
                if (e.heal) assert.ok(events.some(x => x.healed > 0), `${at} heals nothing`);
                if (e.counter) assert.ok(events.some(x => x.counter && x.label === real.label), `${at} does not strike back`);
                continue;
            }
            const key = `ability:${real.id}`;
            if (real.kind === 'support') {
                const state = startFight(world, [person(world, 'a', 'player', [real.id]), person(world, 'd', 'player'), person(world, 'b', 'foe')], { seed: 2, mode: 'fight' });
                const p = state.fighters.d.view.pools.health; p.cur = Math.ceil(p.max / 2);
                state.turn = state.order.indexOf('a');
                const before = { ...state.fighters.d.view.stats };
                // Moving a friend needs a map: combat-moves.test.mjs has those.
                if (e.move) { assert.match(takeTurn(world, state, key, 'd').reason, /map/, at); continue; }
                const r = takeTurn(world, state, key, 'd');
                assert.ok(r.ok, `${at}: ${r.reason}`);
                for (const [id, n] of Object.entries(e.buff || {})) if (id !== 'mov') assert.equal(state.fighters.d.view.stats[id], before[id] + n, `${at} ${id}`);
                if (e.heal) assert.ok(r.events.some(x => x.healed > 0), at);
                if (e.again) assert.equal(currentActor(state).id, 'd', at);
                continue;
            }
            const runs = turns(world, [real.id], [], { key, hurtA: 0.5 });
            const events = runs.flatMap(r => r.events);
            if (real.kind === 'defensive') {
                if (e.block) assert.ok(runs.every(r => r.state.fighters.a.shield >= e.block), `${at} does not brace`);
                if (e.heal) assert.ok(events.some(x => x.healed > 0), `${at} heals nothing`);
                continue;
            }
            assert.ok(events.some(x => x.actor === 'a' && x.damage > 0), `${at} never lands`);
            if (e.area) assert.ok(events.some(x => x.splash), `${at} catches nobody else`);
            if (e.bind) assert.ok(events.some(x => x.bound), `${at} never binds`);
            if (e.drain) assert.ok(events.some(x => x.drained > 0), `${at} drains nothing`);
            if (e.grab) assert.ok(events.some(x => x.seized), `${at} never seizes`);
        }
        assert.deepEqual(validateAbilities(type, validateExpr).errors, []);
    });

    test(`${type.name}: every ability with an effect has it in words`, () => {
        for (const a of type.abilities) {
            const does = Object.entries(a.effect || {}).some(([, v]) => v);
            if (does || a.turns) assert.ok(abilityFactLines(type, a).length, a.id);
            assert.ok(!abilityFactLines(type, a).join(' ').match(/undefined|NaN|\[object/), a.id);
        }
    });
}

const fe = BUILTIN_TYPES.fe;
const sure = (id) => withAbility(fe, id, a => ({ ...a, chance: '100' }));

test('Luna ignores half the defence: worth a lot against armour, nothing against somebody with none', () => {
    const world = sure('luna');
    // Set beside a Luna that does nothing, so both sides throw the same dice.
    const idle = withAbility(fe, 'luna', x => ({ ...x, chance: '100', effect: {} }));
    const gain = (def) => total(turns(world, ['luna'], [], { statsB: { def } })) - total(turns(idle, ['luna'], [], { statsB: { def } }));
    assert.ok(gain(60) > gain(30) && gain(30) > 0);
    assert.equal(gain(0), 0);
});

test('Sol gives back half the damage, and is not even named in a spar', () => {
    const world = sure('sol');
    const hits = turns(world, ['sol'], [], { hurtA: 0.3 }).flatMap(r => r.events).filter(e => e.actor === 'a' && e.damage > 0);
    assert.ok(hits.length && hits.every(e => e.passives.includes('Sol') && e.drained === Math.round(e.damage * 0.5)));
    const spar = turns(world, ['sol'], [], { mode: 'spar' }).flatMap(r => r.events);
    assert.ok(spar.every(e => !e.passives?.includes('Sol')));
});

test('one blow carries one special: Luna or Sol, never both', () => {
    const world = { ...fe, abilities: fe.abilities.map(a => (a.proc ? { ...a, chance: '60' } : a)) };
    const hits = turns(world, ['luna', 'sol'], []).flatMap(r => r.events).filter(e => e.actor === 'a' && e.damage > 0);
    assert.ok(hits.some(e => e.passives.includes('Luna')) && hits.some(e => e.passives.includes('Sol')));
    assert.ok(hits.every(e => !(e.passives.includes('Luna') && e.passives.includes('Sol'))));
});

test('Luna and Sol come up one blow in ten at Dexterity 40, one in five at 80', () => {
    for (const id of ['luna', 'sol']) for (const [dex, pct] of [[40, 10], [80, 20]]) {
        const view = project(person(fe, 'x', 'foe', [], { dex }).data, fe);
        assert.equal(chancePercent(fe.abilities.find(a => a.id === id), view, view), pct);
    }
});

test('a passive set as a weapon\'s Special works while the weapon is held', () => {
    const world = sure('luna');
    const armed = (special) => {
        const p = person(world, 'a', 'player');
        p.data.gear = { items: [{ id: 'w', name: 'Moonblade', kind: 'sword', tier: 'iron', ...(special ? { special } : {}) }], equipped: { main: 'w', off: null, focus: null }, belt: [] };
        return startFight(world, [p, person(world, 'b', 'foe')], { seed: 1, mode: 'fight' }).fighters.a.abilities.map(a => a.id);
    };
    assert.ok(armed('luna').includes('luna'));
    assert.ok(!armed('').includes('luna'));
});

test('Grounder is a sword art made against fliers', () => {
    const g = fe.abilities.find(a => a.id === 'grounder');
    assert.equal(g.prof, 'sword');
    const against = (flying) => {
        const foe = person(fe, 'b', 'foe'); foe.data.profs = { sword: { rank: 'C' }, ...(flying ? { flying: { rank: 'A' } } : {}) };
        const state = startFight(fe, [person(fe, 'a', 'player', ['grounder']), foe], { seed: 1, mode: 'fight' });
        return forecast(fe, state, 'a', 'b', { key: 'ability:grounder', prof: g.prof, power: g.power, effect: {}, vs: ['flying'] }).max;
    };
    assert.ok(against(true) > against(false));
    assert.ok(abilityFactLines(fe, g).some(l => /fliers/.test(l)));
});

test('wards help against an answering blow on the map', () => {
    const world = sure('pavise');
    let blocked = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const state = startFight(world, [person(world, 'a', 'player', ['pavise']), person(world, 'b', 'foe')], { seed, mode: 'fight' });
        const [e] = counterStrike(world, state, 'b', 'a');
        if (e?.blocked === 40) blocked++;
    }
    assert.ok(blocked > 0);
});

test('the new fields survive the ability editor', () => {
    const a = normalizeAbility({ id: 'x', label: 'X', kind: 'passive', trigger: 'attack', chance: '10', proc: true, effect: { ignoreDef: 0.5 } });
    assert.equal(a.proc, true);
    assert.equal(a.effect.ignoreDef, 0.5);
    assert.equal(normalizeAbility({ id: 'x', kind: 'defensive', proc: true, effect: { ignoreDef: 0.5 } }).effect.ignoreDef, undefined);
});

test('balance: the combat skills help, and win no more than about two fights in three against an equal', () => {
    let won = 0;
    const N = 400;
    for (let seed = 1; seed <= N; seed++) {
        const sword = { items: [{ id: 'w', name: 'Iron Sword', kind: 'sword', tier: 'iron' }], equipped: { main: 'w', off: null, focus: null }, belt: [] };
        const one = person(fe, 'a', seed % 2 ? 'player' : 'foe', ['luna', 'sol', 'wrath', 'death_blow', 'quick_riposte'], { def: 30, res: 30 }, 0.4);
        const two = person(fe, 'b', seed % 2 ? 'foe' : 'player', [], { def: 30, res: 30 }, 0.4);
        for (const p of [one, two]) { p.data.gear = sword; p.data.profs = { sword: { rank: 'C' } }; }
        const state = startFight(fe, [one, two], { seed, mode: 'fight', poolScale: 3 });
        for (let i = 0; i < 300 && !state.over; i++) autoTurn(fe, state);
        if (state.over && !state.fighters.a.down) won++;
    }
    const share = won / N;
    assert.ok(share > 0.5 && share < 0.7, `won ${Math.round(share * 100)}%`);
});
