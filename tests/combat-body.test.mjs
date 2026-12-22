import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBody, strikeBody, isOpen, weakHit, OPEN_HIT, CLOSED_HIT } from '../src/combat-body.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { validateType } from '../src/combat-types.js';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { startFight, takeTurn, autoTurn, expectedDamage, forecast, offeredActions, bodyFor, activeAbilities, chooseAction, RELEASE } from '../src/combat-fight.js';
import { BATTLE_SOUNDS } from '../src/battle-sounds.js';
import { hitNames, swingNames, stepNames, downNames, figureNames } from '../src/combat-map-core.js';

const SEIZE = 'ability:seize';
const base = structuredClone(BUILTIN_TYPES.fe || BUILTIN_TYPES[0]);
const BODY = { cuts: 2, heal: 1, regen: 0.1, cutBy: ['sword'], slow: true, weak: 'nape', share: { hit: 0.6, strong: 1, crit: 1 } };
const add = [
    { id: 'giant', label: 'Giant Body', kind: 'passive', trigger: 'defend', effect: {}, body: BODY },
    { id: 'nape', label: 'Nape Strike', kind: 'active', prof: 'sword', power: 4, effect: { weak: true } },
    { id: 'seize', label: 'Seize', kind: 'active', prof: 'brawling', power: 30, effect: { grab: 1, bite: 0.5 } },
    { id: 'shift', label: 'Giant Form', kind: 'passive', trigger: 'attack', effect: {}, turns: { id: 'giant', label: 'Test Titan', weapon: { name: 'Fists of Stone', kind: base.gear.kinds[0].id }, stats: {}, health: 150 } },
].map(a => normalizeAbility(a, base) || a);
const type = { ...base, abilities: [...base.abilities, ...add] };
const sheet = (abilities, prof, extra = {}) => ({ stats: { hp: 40, str: 20, mag: 5, dex: 40, spd: 10, lck: 10, def: 5, res: 5, cha: 5, ...extra }, profs: { [prof]: { rank: 'A' } }, abilities, weapon: { name: prof === 'sword' ? 'Iron Sword' : 'Fists', prof } });
const fight = (foe, mode = 'fight', second = false) => {
    const st = startFight(type, [
        { id: 'player', side: 'player', name: 'Scout', data: sheet(['nape'], 'sword'), weapon: { name: 'Iron Sword', prof: 'sword' } },
        ...(second ? [{ id: 'ally', side: 'player', name: 'Friend', data: sheet(['nape'], 'sword'), weapon: { name: 'Iron Sword', prof: 'sword' } }] : []),
        { id: 'foe', side: 'foe', name: 'Giant', data: sheet(foe, 'brawling'), weapon: { name: 'Fists', prof: 'brawling' } },
    ], { mode, seed: 5 });
    st.rng = () => 0.3;
    return st;
};
const turnOf = (st, id) => { st.turn = st.order.indexOf(id); };

test('a body is read from a world file, and nonsense is repaired', () => {
    assert.equal(normalizeBody(null), null);
    const b = normalizeBody({ cuts: 99, heal: -3, share: { hit: 7 } });
    assert.deepEqual([b.cuts, b.heal, b.share.hit, b.share.strong], [12, 0, 1, 1]);
});

test('the overlay keeps a body and its effects, and the rules check them', () => {
    assert.deepEqual(add[0].body.cutBy, ['sword']);
    assert.equal(add[1].effect.weak, true);
    assert.deepEqual([add[2].effect.grab, add[2].effect.bite], [1, 0.5]);
    assert.equal(add[3].turns.health, 150);
    assert.deepEqual(validateType(type).errors, []);
    const wrong = validateType({ ...type, abilities: [{ ...add[0], body: { cuts: 2, cutBy: ['laser'] } }, { ...add[1], kind: 'defensive' }] }).errors.join(' ');
    assert.match(wrong, /laser/);
    assert.match(wrong, /must be active/);
});

test('cuts open the weak spot, only the right weapon makes them, and a kill closes them again', () => {
    const b = normalizeBody(BODY);
    const f = {};
    assert.equal(weakHit(f, b, { effect: { weak: true } }), CLOSED_HIT);
    assert.equal(strikeBody(f, b, { prof: 'axe' }, 'crit', 100).cut, 0);
    assert.equal(strikeBody(f, b, { prof: 'sword' }, 'hit', 100).cut, 1);
    assert.equal(strikeBody(f, b, { prof: 'sword' }, 'hit', 100).opened, true);
    assert.ok(isOpen(f, b));
    assert.equal(weakHit(f, b, { effect: { weak: true } }), OPEN_HIT);
    assert.equal(strikeBody(f, b, { effect: { weak: true } }, 'hit', 100).damage, 60);
    assert.equal(f.cuts, 0);
    assert.equal(strikeBody(f, b, { effect: { weak: true } }, 'strong', 100).damage, 0);
});

test('plate is only cut by a strong blow or one that pierces; a master opens the way alone', () => {
    const b = normalizeBody({ ...BODY, hard: true });
    assert.equal(strikeBody({}, b, { prof: 'sword' }, 'hit', 100).cut, 0);
    assert.equal(strikeBody({}, b, { prof: 'sword' }, 'strong', 100).cut, 1);
    assert.equal(strikeBody({}, b, { effect: { cut: 2, pierce: true } }, 'hit', 100).opened, true);
    const master = { effect: { weak: true, cut: 2 } };
    assert.equal(strikeBody({}, normalizeBody(BODY), master, 'strong', 100).damage, 100);
    assert.equal(strikeBody({}, b, master, 'strong', 100).damage, 0);
});

test('in a fight an ordinary blow takes no health from a body, and the forecast says so', () => {
    const st = fight(['giant', 'seize']);
    const me = st.fighters.player;
    const foe = st.fighters.foe;
    assert.ok(bodyFor(me, foe));
    assert.equal(bodyFor(foe, foe), null);
    const full = foe.view.pools.health.cur;
    turnOf(st, 'player');
    const plain = offeredActions(type, me.view, me.weapon, activeAbilities(me), 'fight', me.loadout).find(a => !a.self && a.prof === 'sword' && !a.effect?.weak);
    assert.equal(forecast(type, st, 'player', 'foe', plain).max, 0);
    assert.ok(expectedDamage(type, me, foe, plain, 0) > 0);
    const r = takeTurn(type, st, plain.key, 'foe');
    const e = r.events.find(x => x.actor === 'player' && x.target === 'foe');
    assert.equal(foe.view.pools.health.cur, full);
    assert.ok(e.body);
    if (e.cut > 0) assert.ok(!hitNames(e, me).includes('miss'));
});

test('whoever is seized loses their turn and is bitten, unless a friend cuts it first', () => {
    const st = fight(['giant', 'seize'], 'fight', true);
    const foe = st.fighters.foe;
    st.fighters.player.view.pools.health.max = st.fighters.player.view.pools.health.cur = 400;
    st.rng = () => 0.6;
    turnOf(st, 'foe');
    assert.ok(takeTurn(type, st, SEIZE, 'player').ok);
    assert.equal(foe.holding, 'player');
    assert.ok(st.fighters.player.stun > 0);
    const before = st.fighters.player.view.pools.health.cur;
    turnOf(st, 'foe');
    const bite = autoTurn(type, st).events.find(e => e.bite);
    assert.equal(bite.taken, 200);
    assert.equal(before - st.fighters.player.view.pools.health.cur, 200);
    assert.equal(foe.holding, null);
    turnOf(st, 'foe');
    assert.ok(takeTurn(type, st, SEIZE, 'player').ok);
    assert.equal(foe.holding, 'player');
    turnOf(st, 'ally');
    const ally = st.fighters.ally;
    const plain = offeredActions(type, ally.view, ally.weapon, activeAbilities(ally), 'fight', ally.loadout).find(a => !a.self && a.prof === 'sword' && !a.effect?.weak);
    const e = takeTurn(type, st, plain.key, 'foe').events.find(x => x.actor === 'ally');
    assert.equal(e.freed, 'player');
    assert.equal(st.fighters.player.stun, 0);
});

test('a form can come with a full bar of health of its own', () => {
    const st = fight(['shift']);
    turnOf(st, 'foe');
    const e = takeTurn(type, st, RELEASE, 'foe').events[0];
    assert.equal(e.turned, true);
    assert.deepEqual([st.fighters.foe.view.pools.health.cur, st.fighters.foe.view.pools.health.max], [150, 150]);
    assert.ok(figureNames(st.fighters.foe).includes('Test Titan'));
    assert.equal(hitNames(e, st.fighters.foe).includes('titan release'), true);
    assert.equal(swingNames({ band: 'hit', label: 'Swipe' }, st.fighters.foe)[0], 'titan swing');
    assert.equal(swingNames({ band: 'hit', label: 'Back-Mounted Guns' }, st.fighters.foe)[0], 'gun swing');
});

test('the computer seizes somebody for the bite that follows, and not somebody already in its hand', () => {
    const grab = (effect) => ({ ...type, abilities: type.abilities.map(a => (a.id === 'seize' ? { ...a, prof: 'sword', power: -3, effect } : a)) });
    const pick = (world, held) => {
        const st = startFight(world, [
            { id: 'player', side: 'player', name: 'Scout', data: sheet(['nape'], 'sword'), weapon: { name: 'Iron Sword', prof: 'sword' } },
            { id: 'foe', side: 'foe', name: 'Giant', data: sheet(['giant', 'seize'], 'sword'), weapon: { name: 'Iron Sword', prof: 'sword' } },
        ], { mode: 'fight', seed: 5 });
        const { foe, player } = st.fighters;
        if (held) player.held = 'somebody else';
        return chooseAction(world, foe.view, foe.weapon, { me: foe, foe: player, mode: 'fight' }).key;
    };
    assert.notEqual(pick(grab({})), SEIZE);
    assert.equal(pick(grab({ grab: 1, bite: 1 })), SEIZE);
    assert.notEqual(pick(grab({ grab: 1, bite: 1 }), true), SEIZE);
});

test('a body has pictures and sounds of its own: cut, open, struck, seized, steam, a heavy tread', () => {
    const scout = { loadout: { main: { name: 'Iron Sword' }, focus: { name: 'ODM Harness' } } };
    const giant = { form: { label: 'Test Titan' } };
    const has = (names, name) => assert.ok(names.includes(name), `${name} in ${names}`);
    has(hitNames({ body: true, cut: 1, band: 'hit', label: 'Attack' }, scout), 'body cut');
    has(hitNames({ body: true, weak: 'struck', taken: 9, band: 'strong', label: 'Nape Strike' }, scout), 'weak struck');
    has(hitNames({ seized: true, taken: 9, band: 'hit', label: 'Seize' }, giant), 'seized');
    assert.deepEqual(hitNames({ mended: 1, healed: 0 }, giant), ['steam']);
    assert.equal(stepNames(giant)[0], 'titan step');
    assert.equal(stepNames(scout)[0], 'odm step');
    assert.equal(downNames(giant)[0], 'titan down');
    for (const n of ['body cut', 'weak open', 'weak struck', 'seized', 'steam', 'titan step', 'titan down', 'odm step', 'titan bite']) assert.ok(BATTLE_SOUNDS[n], n);
});

test('each kind of gun is heard as itself, a perfect shot too', () => {
    const gun = (name) => swingNames({ label: 'Attack', band: 'crit' }, { weapon: { name }, loadout: { main: { name } } });
    for (const [name, sound] of [['Hunting Shotgun', 'shotgun swing'], ['Old Revolver', 'revolver swing'], ['Marleyan Rifle', 'rifle swing'], ['Sniper Rifle', 'sniper swing']]) { assert.equal(gun(name)[0], sound); assert.ok(BATTLE_SOUNDS[sound]); }
});
