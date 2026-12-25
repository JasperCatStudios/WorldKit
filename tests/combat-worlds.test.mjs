import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { project } from '../src/combat-roles.js';
import { startFight, takeTurn, autoTurn, currentActor, offeredActions, activeAbilities, RELEASE } from '../src/combat-fight.js';
import { normalizeGenericList, normalizeGenericLibrary } from '../src/combat-generic.js';
import { starterEnemies } from '../src/combat-enemies.js';
import { weightOf } from '../src/combat-abilities.js';
import { effectHit } from '../src/combat-fight.js';
import { normalizeAbility } from '../src/combat-ability-overlay.js';
import { calibrate } from '../src/combat-pace.js';
import { validateType } from '../src/combat-types.js';
import * as M from '../src/combat-map-core.js';

const { bleach, bc, fe, aot } = BUILTIN_TYPES;
const OPEN = { id: 'o', name: 'Open', rows: Array(8).fill('......') };
const soul = (id, side, { faction = 'Shinigami', profs = { zanjutsu: 'A', hoho: 'B' }, blade = null, abilities = [], stats = {} } = {}) => ({ id, name: id, side, data: {
    stats: { offense: 60, defense: 60, mobility: 60, kido: 60, intellect: 60, endurance: 60, reiatsu: 60, ...stats }, meta: { faction, level: 40 },
    profs: Object.fromEntries(Object.entries(profs).map(([k, rank]) => [k, { rank }])), abilities,
    gear: { items: blade ? [{ id: 'g1', kind: 'zanpakuto', ...blade }] : [], equipped: { main: blade ? 'g1' : null, off: null, focus: null }, belt: [] },
} });
const mage = (affinity, spd, more = {}) => project({ stats: { spd, ...more }, meta: { affinity }, profs: {} }, bc);

test('the built-in worlds are valid', () => { for (const t of [bleach, bc, fe]) assert.deepEqual(validateType(t).errors || [], [], t.id); });

test('in Bleach the flash step moves people, not a class', () => {
    const go = (profs, faction) => { const v = project(soul('a', 'player', { profs, faction }).data, bleach); return [v.mov, v.flies, v.passes]; };
    assert.deepEqual(go({ zanjutsu: 'S' }), [2, false, false]);
    assert.deepEqual(go({ hoho: 'C' }), [2, false, false]);
    assert.deepEqual(go({ hoho: 'B' }), [3, true, false]);
    assert.deepEqual(go({ sonido: 'SS' }, 'Arrancar'), [4, true, true]);
    assert.deepEqual(go({ hirenkyaku: 'S' }, 'Quincy'), [4, true, true]);
    const written = soul('a', 'player', { profs: { hoho: 'S' }, stats: { mov: 1 } });
    assert.equal(project(written.data, bleach).mov, 1, 'the sheet still counts first');
});

test('a master of the flash step goes past enemies, others do not', () => {
    const reachOf = (rank) => {
        const s = startFight(bleach, [soul('a', 'player', { profs: { hoho: rank } }), soul('z', 'foe')], { seed: 1, mode: 'fight' });
        const b = M.createBoard(s, { ...OPEN, rows: ['######', '######', '######', '######', '#.####', '#.####', '#.####', '#.####'] });
        Object.assign(b.units.a, { x: 1, y: 7 }); Object.assign(b.units.z, { x: 1, y: 6 });
        return M.reachable(s, b, 'a');
    };
    assert.ok(!reachOf('A').has('1,5'));
    assert.ok(reachOf('S').get('1,5').stop);
    assert.equal(reachOf('S').get('1,6').stop, false, 'nobody ends on somebody else');
});

test('a zanpakuto starts sealed and is let loose step by step, without costing the turn', () => {
    const s = startFight(bleach, [soul('a', 'player', { blade: { name: 'Zangetsu', tier: 'bankai' }, abilities: ['bankai', 'getsuga'], stats: { mobility: 99 } }), soul('z', 'foe', { stats: { mobility: 1, endurance: 100 } })], { seed: 2, mode: 'fight', poolScale: 20 });
    const a = s.fighters.a;
    const has = (id) => activeAbilities(a).some(x => x.id === id);
    const power = () => a.gearActions.weapon.power;
    assert.equal(currentActor(s).id, 'a');
    assert.equal(a.loadout.main.tier, 'sealed');
    assert.ok(!has('getsuga') && !has('bankai'));
    const p0 = power();
    const hp = a.view.pools.health.cur;
    assert.ok(takeTurn(bleach, s, RELEASE, 'a').ok);
    assert.equal(currentActor(s).id, 'a', 'still their turn');
    assert.ok(has('getsuga') && !has('bankai') && power() > p0);
    assert.equal(a.form.label, 'Shikai');
    assert.equal(takeTurn(bleach, s, RELEASE, 'a').ok, false, 'one a turn');
    assert.ok(offeredActions(bleach, a.view, a.weapon, [], 'fight', a.loadout, { generic: true, fighter: a }).find(x => x.key === RELEASE).locked);
    assert.equal(a.view.pools.health.cur, hp);
    takeTurn(bleach, s, 'weapon', 'z');
    while (!s.over && currentActor(s).id !== 'a') autoTurn(bleach, s);
    assert.ok(takeTurn(bleach, s, RELEASE, 'a').ok);
    assert.ok(has('bankai') && a.loadout.main.tier === 'bankai');
    assert.equal(takeTurn(bleach, s, RELEASE, 'a').ok, false, 'nothing left');
});

test('an Arrancar goes straight to Resurreccion; a blade that knows no release has none', () => {
    const at = (o) => startFight(bleach, [soul('a', 'player', o), soul('z', 'foe')], { seed: 1, mode: 'fight' }).fighters.a.release?.steps.map(x => x.id);
    assert.deepEqual(at({ faction: 'Arrancar', blade: { name: 'Pantera', tier: 'sealed' }, abilities: ['resurreccion'] }), ['resurreccion']);
    assert.deepEqual(at({ blade: { name: 'Hyorinmaru', tier: 'shikai' } }), ['shikai']);
    assert.equal(at({ blade: { name: 'Nozarashi', tier: 'sealed' } }), undefined);
    assert.equal(at({ blade: null }), undefined);
    assert.equal(startFight(fe, [{ id: 'a', name: 'a', side: 'player', data: { stats: {}, meta: {}, profs: {} } }], { seed: 1 }).fighters.a.release, undefined);
});

test('on the map a release keeps the turn, and what is released reaches further', () => {
    const s = startFight(bleach, [soul('a', 'player', { blade: { name: 'Shinsō', tier: 'shikai' } }), soul('z', 'foe')], { seed: 1, mode: 'fight' });
    const b = M.createBoard(s, OPEN);
    const a = s.fighters.a;
    const weapon = () => M.actionRange(a, a.gearActions.weapon);
    assert.deepEqual(weapon(), [1, 1]);
    const out = M.actOnMap(bleach, s, b, 'a', { to: { x: 0, y: 7 }, action: RELEASE });
    assert.ok(out.ok && out.free && !b.units.a.acted);
    assert.deepEqual(weapon(), [1, 3]);
    assert.ok(M.actOnMap(bleach, s, b, 'a', {}).ok);
});

test('the computer releases too, and fights still end', () => {
    let bankai = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const o = { blade: { name: 'Tachi', tier: 'bankai' }, abilities: ['bankai', 'shikai_full'] };
        const s = startFight(bleach, [soul('a', 'player', o), soul('z', 'foe', o)], { seed, mode: 'fight', poolScale: 1.5 });
        M.playOut(bleach, s, M.createBoard(s, OPEN), 300);
        assert.ok(s.over);
        bankai += s.log.filter(e => e.release && e.form === 'Bankai').length;
    }
    assert.ok(bankai > 5, `${bankai}`);
    assert.ok(calibrate(bleach, [soul('a', 'player', {}), soul('z', 'foe', {})], { mode: 'fight' }).scale > 0);
});

test('in Black Clover speed and the kind of magic move people', () => {
    assert.deepEqual([mage('Fire Magic', 40).mov, mage('Fire Magic', 75).mov, mage('Lightning Magic', 75).mov, mage('Wind Magic', 40).mov], [2, 3, 4, 3]);
    assert.ok(mage('Wind Magic', 40).flies && mage('Spatial Magic', 40).flies && !mage('Fire Magic', 99).flies);
    assert.equal(mage('Fire Magic & Wind Magic', 88).mov, 4);
    assert.equal(mage('Wind Magic', 99, { mov: 2 }).mov, 2);
});

test('the elemental wheel counts on the map as it does in the list', () => {
    const one = (id, side, affinity) => ({ id, name: id, side, data: { stats: { mag: 60, res: 40, hp: 60 }, meta: { affinity, level: 30 }, profs: { mana_control: { rank: 'B' } }, abilities: ['water_minor'] } });
    const s = startFight(bc, [one('a', 'player', 'Water Magic'), one('z', 'foe', 'Fire Magic')], { seed: 5, mode: 'fight' });
    const b = M.createBoard(s, OPEN);
    Object.assign(b.units.a, { x: 2, y: 3 }); Object.assign(b.units.z, { x: 2, y: 2 });
    const out = M.actOnMap(bc, s, b, 'a', { action: 'ability:water_minor', targetId: 'z' });
    assert.ok(out.ok);
    assert.ok(out.events[0].advantage.some(x => /water/i.test(x)), JSON.stringify(out.events[0].advantage));
});

test('somebody without magic casts nothing from the grimoire they carry', () => {
    const with_ = (mag, profs) => { const s = startFight(bc, [{ id: 'a', name: 'a', side: 'player', data: { stats: { mag, str: 90 }, meta: { affinity: 'Anti-Magic' }, profs, gear: { items: [{ id: 'g', name: 'Grimoire', kind: 'grimoire', tier: 'five_leaf' }], equipped: { main: null, off: null, focus: 'g' }, belt: [] } } }], { seed: 1 }); const f = s.fighters.a; return offeredActions(bc, f.view, f.weapon, [], 'fight', f.loadout).filter(x => bc.proficiencies.find(p => p.id === x.prof)?.channel === 'magic').length; };
    assert.equal(with_(0, { hand_to_hand: { rank: 'S' } }), 0);
    assert.ok(with_(60, { mana_control: { rank: 'B' } }) > 0);
});

test('a Mod Soul is quick but stays on the ground; Orihime has something to shoot', () => {
    const kon = project(soul('k', 'player', { profs: { mod_speed: 'B' }, faction: 'Mod Soul' }).data, bleach);
    assert.deepEqual([kon.mov, kon.flies], [3, false]);
    const f = startFight(bleach, [soul('o', 'player', { profs: { spiritual_projection: 'B' }, faction: 'Spiritual Human' })], { seed: 1 }).fighters.o;
    const shot = offeredActions(bleach, f.view, f.weapon, [], 'fight', f.loadout).find(a => a.key === 'spirit_shot');
    assert.deepEqual(M.actionRange(f, shot), [1, 2]);
});

test('a cero is loosed from where they stand, and looks for a picture of its own', () => {
    const f = { view: { profs: [] }, loadout: { main: { kind: 'zanpakuto', kindLabel: 'Zanpakutō', name: 'Shinsō', tier: 'shikai' } } };
    assert.deepEqual(M.shotOf({ label: 'Cero Oscuras' }, f).names.slice(0, 2), ['Cero Oscuras', 'Cero']);
    assert.equal(M.shotOf({ label: 'Hadō 4: Byakurai' }, f).names[1], 'Kido');
    assert.equal(M.shotOf({ label: 'Attack', action: 'weapon', weapon: 'Shinsō' }, f), null, 'next to them it is a cut');
    assert.deepEqual(M.shotOf({ label: 'Attack', action: 'weapon', weapon: 'Shinsō' }, f, true).names.slice(1, 3), ['Shinsō', 'Zanpakutō']);
    assert.deepEqual(M.hitNames({ release: true, label: 'Zangetsu', form: 'Bankai' }, f), ['Zangetsu Bankai', 'Bankai', 'release']);
});

test('Senbonzakura belongs to its blade: petals from Shikai, the storm from Bankai', () => {
    const ids = (name) => { const s = startFight(bleach, [soul('a', 'player', { blade: { name, tier: 'bankai' }, stats: { mobility: 99 } }), soul('z', 'foe', { stats: { mobility: 1 } })], { seed: 2, mode: 'fight', poolScale: 20 }); const out = []; for (let i = 0; i < 3; i++) { out.push(activeAbilities(s.fighters.a).map(x => x.id).filter(x => /senbon/.test(x)).length); takeTurn(bleach, s, RELEASE, 'a'); s.round++; } return out; };
    assert.deepEqual(ids('Senbonzakura'), [0, 1, 2]);
    assert.deepEqual(ids('Zabimaru'), [0, 0, 0]);
});

/* ---- abilities anybody can build with ---- */
const withAb = (...abilities) => ({ ...bleach, shared: undefined, abilities: [...bleach.abilities, ...abilities] });
const duel = (type, a, d, seed = 3) => startFight(type, [soul('a', 'player', a), soul('d', 'foe', d)], { seed, mode: 'fight', poolScale: 10 });

test('a ward that stores keeps the blow, weighs its owner down, and pays out once', () => {
    const type = withAb({ id: 'w', label: 'Wall', kind: 'passive', trigger: 'defend', chance: '100', effect: { block: 1, store: 1 } }, { id: 'p', label: 'Pay', kind: 'active', prof: 'zanjutsu', power: 0, effect: { payout: 1 } });
    assert.deepEqual(validateType(type).errors || [], []);
    const s = duel(type, { stats: { offense: 100, mobility: 99 }, blade: { name: 'X', tier: 'sealed' } }, { abilities: ['w', 'p'], stats: { mobility: 1 }, blade: { name: 'Y', tier: 'sealed' } });
    const d = s.fighters.d;
    const steps = M.movOf(d);
    for (let i = 0; i < 400 && weightOf(d) < 1; i++) { s.turn = s.order.indexOf('a'); takeTurn(type, s, 'weapon', 'd'); }
    assert.equal(weightOf(d), 1, 'never more than full');
    assert.equal(d.view.pools.health.cur, d.view.pools.health.max, 'nothing got through');
    assert.equal(M.movOf(d), Math.max(1, steps - 2));
    assert.equal(effectHit(s.fighters.a, d), 3);
    const had = d.stored;
    let paid;
    for (let i = 0; i < 60 && !paid; i++) { s.turn = s.order.indexOf('d'); paid = takeTurn(type, s, 'ability:p', 'a').events.find(e => e.paid); if (!paid) assert.equal(d.stored, had, 'a miss keeps it'); }
    assert.ok(paid.damage >= had);
    assert.equal(d.stored, 0);
    assert.equal(M.movOf(d), steps);
});

test('a binding holds somebody for one turn of their own', () => {
    const type = withAb({ id: 'b', label: 'Bind', kind: 'active', prof: 'zanjutsu', power: 5, effect: { bind: 1 } });
    const s = duel(type, { abilities: ['b'], stats: { offense: 100 }, blade: { name: 'X', tier: 'sealed' } }, { blade: { name: 'Y', tier: 'sealed' } });
    let hit;
    for (let i = 0; i < 60 && !hit; i++) { s.turn = s.order.indexOf('a'); hit = takeTurn(type, s, 'ability:b', 'd').events.find(e => e.bound); }
    const d = s.fighters.d;
    const lost = s.log.filter(e => e.actor === 'd' && e.skip);
    assert.equal(lost.length, 1);
    assert.match(lost[0].reason, /bound and cannot act/);
    assert.equal(s.order[s.turn], 'a', 'the turn came straight back');
    assert.ok(M.movOf(d) > 0);
    // Not again before they have had a turn of their own.
    for (let i = 0; i < 20 && !d.down; i++) { d.view.pools.health.cur = d.view.pools.health.max; s.turn = s.order.indexOf('a'); d.brokeLoose = true; assert.ok(!takeTurn(type, s, 'ability:b', 'd').events.some(e => e.bound)); }
    s.turn = s.order.indexOf('d');
    takeTurn(type, s, 'defend', 'd');
    assert.equal(d.brokeLoose, false);
});

test('the ability editor keeps the new fields, and only where they mean something', () => {
    const n = normalizeAbility({ id: 'x', label: 'X', kind: 'active', power: 3, range: [1, 3], effect: { payout: 9, bind: 0.5, store: 1 } });
    assert.deepEqual([n.range, n.effect], [[1, 3], { payout: 3, bind: 0.5 }]);
    assert.deepEqual(normalizeAbility({ id: 'y', kind: 'defensive', effect: { block: 1, store: 0.5, bind: 1 } }).effect, { block: 1, store: 0.5 });
});

test('training teaches spells and sword forms on top of what was picked, always the same ones', () => {
    const know = (name, profs, faction) => { const p = soul(name, 'player', { profs, faction, blade: { name: 'X', tier: 'sealed' } }); return startFight(bleach, [p, soul('z', 'foe')], { seed: 1, mode: 'fight' }).fighters[name].abilities.map(a => a.id); };
    const master = know('Tess', { kido: 'SS', bakudo: 'SS', zanjutsu: 'A' });
    assert.equal(master.length, 6);
    assert.deepEqual(master, know('Tess', { kido: 'SS', bakudo: 'SS', zanjutsu: 'A' }));
    assert.deepEqual(know('Tess', { kido: 'E' }), ['hado_sho'], 'a beginner has the first spell');
    assert.deepEqual(know('Tess', { hand_to_hand: 'S' }, 'Mod Soul'), []);
    const ids = new Set(bleach.abilities.map(a => a.id));
    for (const set of bleach.shared) for (const [id] of set.list) assert.ok(ids.has(id), id);
});

test('a Fullbring goes as far as a sword does: Shikai strength, and Bankai strength when complete', () => {
    const tier = (ladder, id) => { const { power, hit, crit, mult } = bleach.gear.ladders[ladder].tiers.find(t => t.id === id); return { power, hit, crit, mult }; };
    assert.deepEqual(tier('fullbring', 'fullbring'), tier('release', 'shikai'));
    assert.deepEqual(tier('fullbring', 'complete'), tier('release', 'bankai'));
    const s = startFight(bleach, [soul('a', 'player', { faction: 'Fullbringer', profs: { fullbring_control: 'A' }, blade: { kind: 'fullbring', name: 'Old Boots', tier: 'silver' } }), soul('z', 'foe')], { seed: 1, mode: 'fight' });
    assert.deepEqual(s.fighters.a.release.steps.map(x => x.id), ['fullbring'], 'one saved before there was a ladder counts as awakened');
});

test('every built-in world comes with enemies that fit its rules, and a changed list is left alone', () => {
    for (const type of [bleach, bc, fe, aot]) {
        const list = normalizeGenericList(starterEnemies(type.id));
        assert.ok(list.length >= 14, type.id);
        const [stats, skills, abilities] = [type.stats, type.proficiencies, type.abilities].map(l => new Set(l.map(x => x.id)));
        for (const c of list) {
            for (const id of Object.keys(c.stats)) assert.ok(stats.has(id), `${c.name} ${id}`);
            for (const id of [...Object.keys(c.profs), c.weapon.prof]) assert.ok(skills.has(id), `${c.name} ${id}`);
            for (const id of c.abilities) assert.ok(abilities.has(id), `${c.name} ${id}`);
        }
    }
    assert.deepEqual(starterEnemies('mine'), []);
    assert.deepEqual(normalizeGenericLibrary({ bleach: [] }), { bleach: [] }, 'none at all is a choice too');
});

test('luck in Bleach follows Intellect until a sheet sets its own, and may be negative', () => {
    const plain = project({ stats: { intellect: 70 }, meta: {} }, bleach);
    const cursed = project({ stats: { intellect: 70, luck: -100 }, meta: {} }, bleach);
    assert.equal(plain.role('luck'), 70);
    assert.equal(cursed.role('luck'), -100);
    assert.equal(cursed.role('awareness'), 70);
});

test('somebody who turns into a beast: free, once, stronger, with claws, and the pools stay theirs', () => {
    const type = BUILTIN_TYPES.fe;
    const sheet = { stats: { hp: 60, str: 50, mag: 20, dex: 50, spd: 50, lck: 40, def: 40, res: 30, cha: 40 }, meta: { class: 'Mercenary', level: 10 }, profs: { sword: { rank: 'A', xp: 0 }, brawling: { rank: 'E', xp: 0 } }, abilities: ['demonic_beast_form'] };
    const s = startFight(type, [{ id: 'a', name: 'A', side: 'player', data: structuredClone(sheet) }, { id: 'b', name: 'B', side: 'foe', data: { ...structuredClone(sheet), abilities: [] } }], { mode: 'fight', seed: 3 });
    const a = s.fighters.a;
    assert.equal(s.fighters.b.release, undefined);
    assert.ok(!a.abilities.some(x => x.turns), 'it is not a passive that fires');
    s.turn = s.order.indexOf('a');
    const [hp, str, rank] = [a.view.pools.health.cur, a.view.stats.str, a.view.prof('sword').rankIndex];
    const out = takeTurn(type, s, 'release', 'a');
    assert.ok(out.ok, out.reason);
    assert.ok(out.events[0].turned);
    assert.deepEqual(a.form, { id: 'demonic', label: 'Demonic Beast' });
    assert.equal(a.view.stats.str, str + 12);
    assert.equal(a.view.pools.health.cur, hp);
    assert.equal(a.weaponName, 'Demonic Claws');
    assert.equal(a.view.prof('brawling').rankIndex, rank, 'claws are used as well as the sword was');
    assert.equal(a.release.steps.length, 0);
    let n = 0;
    while (!s.over && n++ < 300) autoTurn(type, s);
    assert.ok(s.over);
});

test('there is no nameless Spell: every spell is a button of its own, and everybody can still attack', () => {
    const keys = (abilities, mana) => {
        const s = startFight(bc, [{ id: 'a', name: 'a', side: 'player', data: { stats: { mag: 90, hp: 60 }, meta: { affinity: 'Fire Magic', level: 34 }, profs: { mana_control: { rank: 'A' } }, abilities } }], { seed: 1 });
        const f = s.fighters.a;
        if (mana !== undefined) f.view.pools.resource.cur = mana;
        return offeredActions(bc, f.view, f.weapon, activeAbilities(f), 'fight', f.loadout, { generic: true, fighter: f }).map(a => a.key);
    };
    for (const [abilities, mana] of [[['fire_major']], [[]], [['mana_skin']], [['fire_major'], 0], [['crushing_blow']]]) {
        const got = keys(abilities, mana);
        assert.ok(!got.includes('spell'), `${got}`);
        assert.ok(got.some(k => !k.startsWith('ability:') && !['defend', 'evade', 'heal'].includes(k)), `a plain attack in ${got}`);
    }
    assert.ok(keys(['fire_major', 'fire_minor']).includes('ability:fire_major'));
    assert.ok(keys(['fire_major', 'fire_minor']).includes('ability:fire_minor'));
});

test('a fighter who starts wounded does not make everybody\'s health larger', () => {
    const fresh = [soul('a', 'player', {}), soul('z', 'foe', {})];
    const hurt = structuredClone(fresh);
    hurt[1].data.pools = { health: 2 };
    assert.equal(calibrate(bleach, hurt, { mode: 'fight' }).scale, calibrate(bleach, fresh, { mode: 'fight' }).scale);
});

test('a world of your own that ships with Worldkit now gives way, and what only yours had is kept', async () => {
    const { keepOwnParts, normalizeTypeLibrary, validateType } = await import('../src/combat-types.js');
    assert.deepEqual(validateType(aot).errors, []);
    const mine = structuredClone(aot);
    mine.builtin = false;
    mine.abilities[0] = { ...mine.abilities[0], power: 9 };
    mine.abilities.push({ id: 'my_move', label: 'My Move', kind: 'active', prof: 'blades', power: 3 });
    mine.gear.catalogue.push({ id: 'my_blade', name: 'My Blade', kind: 'odm_blade', tier: 'issue' });
    const settings = { combatTypes: { aot: mine, other: { id: 'other', name: 'Other' } }, combatAbilities: { bleach: { added: [], edited: {}, removed: [] }, aot: { added: [{ id: 'older', label: 'Older' }], edited: {}, removed: [] } } };
    assert.equal(keepOwnParts(settings), true);
    assert.deepEqual(settings.combatAbilities.aot.added.map(a => a.id), ['older', 'my_move']);
    assert.deepEqual(Object.keys(settings.combatAbilities.aot.edited), [aot.abilities[0].id]);
    assert.deepEqual(settings.combatGear.aot.catalogue.map(i => i.id), ['my_blade']);
    const once = JSON.stringify([settings.combatAbilities, settings.combatGear]);
    keepOwnParts(settings);
    assert.equal(JSON.stringify([settings.combatAbilities, settings.combatGear]), once, 'twice changes nothing');
    settings.combatTypes = normalizeTypeLibrary(settings.combatTypes);
    assert.deepEqual(Object.keys(settings.combatTypes), ['other']);
    assert.equal(keepOwnParts(settings), false);
    assert.equal(keepOwnParts({}), false);
});
