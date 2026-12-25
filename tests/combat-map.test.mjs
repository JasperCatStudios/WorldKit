import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_TYPES } from '../src/combat-builtins.js';
import { startFight, takeTurn, currentActor, concede, offeredActions, activeAbilities } from '../src/combat-fight.js';
import { buildArtIndex, figureSize, parseArtFileName } from '../src/combat-art-core.js';
import { battleSound, BATTLE_SOUNDS } from '../src/battle-sounds.js';
import * as M from '../src/combat-map-core.js';
import { addXp } from '../src/combat-edit.js';

const fe = BUILTIN_TYPES.fe;
const sheet = (prof, extra = {}) => ({ stats: { hp: 40, str: 30, mag: 30, dex: 30, spd: 25, def: 20, res: 20, ...extra.stats }, meta: { class: extra.class || '' }, profs: { [prof]: { rank: 'B' } } });
const person = (id, side, prof = 'sword', extra = {}) => ({ id, name: id, side, data: sheet(prof, extra), weapon: { name: `Iron ${prof}`, prof } });
const open = { rows: [] };

function setup(people, map = open, opts = {}) {
    const state = startFight(fe, people, { mode: 'fight', seed: 7, ...opts });
    return { state, board: M.createBoard(state, map) };
}
const put = (board, id, x, y) => Object.assign(board.units[id], { x, y });

test('a map of the wrong shape becomes eight rows of six', () => {
    assert.deepEqual(M.normalizeRows(['fz', null]).slice(0, 2), ['f.....', '......']);
    for (const m of M.BUILTIN_MAPS) assert.deepEqual(M.normalizeRows(m.rows), [...m.rows], m.id);
});

test('sides start apart, nobody shares a tile or stands where they cannot', () => {
    for (const map of M.BUILTIN_MAPS) {
        const people = [...'abcd'].map(i => person(i, 'player')).concat([...'stuvwxyz'].map(i => person(i, 'foe', 'axe', { class: 'Paladin' })));
        const { board } = setup(people, map);
        const units = Object.values(board.units);
        assert.equal(new Set(units.map(u => M.keyOf(u.x, u.y))).size, 12, map.id);
        for (const u of units) assert.ok(M.stepCost(board.rows[u.y][u.x], u.flying) < Infinity, `${map.id} ${u.id}`);
    }
});

test('terrain: forests cost two steps, only flyers cross mountains and water', () => {
    assert.equal(M.stepCost('f'), 2);
    assert.equal(M.stepCost('f', true), 1);
    assert.equal(M.stepCost('w'), Infinity);
    assert.equal(M.stepCost('w', true), 1);
    assert.equal(M.stepCost('#', true), Infinity);
});

test('MOV is how far somebody goes, and one step into a forest is always allowed', () => {
    const { state, board } = setup([person('a', 'player'), person('z', 'foe')]);
    board.rows = ['......', '......', '......', '......', '......', '......', 'f.....', '......'];
    put(board, 'a', 0, 7); put(board, 'z', 5, 0);
    const far = (steps) => { board.units.a.steps = steps; return Math.max(...[...M.reachable(state, board, 'a').values()].map(n => M.distance(n, { x: 0, y: 7 }))); };
    assert.deepEqual([1, 2, 3, 4, 5].map(far), [1, 2, 3, 4, 5]);
    board.units.a.steps = 1;
    const reach = M.reachable(state, board, 'a');
    assert.equal(reach.has('0,6'), true);
    assert.equal(reach.has('0,5'), false);
});

test('friends can be passed but not stood on, foes block', () => {
    const { state, board } = setup([person('a', 'player'), person('b', 'player'), person('z', 'foe')]);
    put(board, 'a', 0, 7); put(board, 'b', 0, 6); put(board, 'z', 1, 7);
    const reach = M.reachable(state, board, 'a');
    assert.equal(reach.get('0,6').stop, false);
    assert.equal(reach.get('0,5').stop, true);
    assert.equal(reach.has('1,7'), false);
    assert.equal(reach.has('2,7'), false);
    assert.deepEqual(M.pathTo(reach, 0, 5), [{ x: 0, y: 7 }, { x: 0, y: 6 }, { x: 0, y: 5 }]);
});

test('reach: blades 1, bows only 2, spells 1 and 2', () => {
    const { state } = setup([person('s', 'player', 'sword'), person('b', 'player', 'bow'), person('m', 'foe', 'reason')]);
    const range = (id) => M.attacksOf(fe, state, state.fighters[id])[0].range;
    assert.deepEqual(range('s'), [1, 1]);
    assert.deepEqual(range('b'), [2, 2]);
    assert.deepEqual(range('m'), [1, 2]);
});

test('a bow reaches as a bow in a world where it is used with another skill', () => {
    const type = BUILTIN_TYPES.bc;
    const kind = type.gear.kinds.find(k => k.id === 'bow');
    const bow = { view: { prof: () => ({ id: 'hand_to_hand', roles: ['weapon'], tags: [] }), profs: [] }, loadout: { main: { kind: kind.id, kindLabel: kind.label } } };
    assert.deepEqual(M.actionRange(bow, { key: 'weapon', weapon: true, prof: 'hand_to_hand' }), [2, 2]);
    assert.deepEqual(M.actionRange(bow, { key: 'unarmed', prof: 'hand_to_hand' }), [1, 1]);
    assert.equal(M.weaponStyle(bow), 'bow');
});

test('every weapon kind of every world has a style', () => {
    const want = { fe: 'sword dagger lance axe bow fists beast fists tome staff', bleach: 'sword fists bow tome tome', bc: 'sword dagger lance bow fists sword fists tome' };
    for (const [id, styles] of Object.entries(want)) {
        assert.equal(BUILTIN_TYPES[id].gear.kinds.map(k => M.weaponStyle({ loadout: { main: { kind: k.id, kindLabel: k.label } } })).join(' '), styles, id);
    }
});

test('odd weapons have a style, a reach and a figure to borrow; a form changes them', () => {
    const f = (kind, name, form) => ({ name: 'Asta', view: { prof: () => null, profs: [] }, loadout: { main: { kind, kindLabel: kind, name } }, ...(form ? { form: { id: 'f', label: form } } : {}) });
    for (const [kind, name, style] of [
        ['fullbring', 'Dirty Boots', 'fists'], ['fullbring', 'Bookmark', 'dagger'], ['zanpakuto', 'Zabimaru Chain', 'whip'], ['zanpakuto', 'Zangetsu', 'sword'],
        ['anti_magic_blade', 'Demon-Slayer Sword', 'greatsword'], ['anti_magic_blade', 'Demon-Dweller Sword', 'sword'], ['spirit_bow', 'Spirit Rifle', 'gun'],
        ['sword', 'Flaming Bat', 'sword'], ['axe', 'Flaming Bat', 'axe'], ['grimoire', 'Sea Dragon Lance', 'lance'], ['trap', 'Ash Trap', 'gadget'],
    ]) assert.equal(M.weaponStyle(f(kind, name)), style, name);
    assert.deepEqual(M.actionRange(f('spirit_bow', 'Spirit Rifle'), { weapon: true, prof: 'archery' }), [1, 2]);
    assert.deepEqual(M.figureNames(f('spirit_bow', 'Spirit Rifle')).slice(-2), ['gun', 'bow']);
    assert.equal(M.figureNames(f('zanpakuto', 'Zangetsu', 'Bankai'))[0], 'Asta Bankai');
    for (const base of Object.values(M.WEAPON_STYLES)) assert.ok(!base || M.WEAPON_STYLES[base] === '');
});

test('an attack out of reach is refused and the fighter stays put with their turn', () => {
    const { state, board } = setup([person('a', 'player'), person('z', 'foe')]);
    const was = { ...board.units.a };
    const act = M.attacksOf(fe, state, state.fighters.a)[0].action.key;
    const out = M.actOnMap(fe, state, board, 'a', { to: { x: was.x, y: was.y - 1 }, action: act, targetId: 'z' });
    assert.equal(out.ok, false);
    assert.deepEqual(board.units.a, was);
    assert.equal(state.log.length, 0);
});

test('whoever is struck answers when they reach, and not when they do not', () => {
    const duel = (prof, at) => {
        const { state, board } = setup([person('a', 'player', prof, { stats: { spd: 25 } }), person('z', 'foe', 'sword', { stats: { hp: 100 } })], open, { poolScale: 5 });
        put(board, 'z', 2, 2); put(board, 'a', ...at);
        const act = M.attacksOf(fe, state, state.fighters.a)[0].action.key;
        const out = M.actOnMap(fe, state, board, 'a', { action: act, targetId: 'z' });
        assert.ok(out.ok, out.reason);
        return out.events.filter(e => e.answered).length;
    };
    assert.equal(duel('sword', [2, 3]), 1);
    assert.equal(duel('bow', [2, 4]), 0);
});

test('phases: a side acts in any order, once each, then the other side', () => {
    const { state, board } = setup([person('a', 'player'), person('b', 'player'), person('z', 'foe')]);
    assert.ok(M.actOnMap(fe, state, board, 'b', {}).ok);
    assert.equal(M.actOnMap(fe, state, board, 'b', {}).ok, false);
    assert.equal(M.actOnMap(fe, state, board, 'z', {}).ok, false);
    assert.equal(M.actOnMap(fe, state, board, 'a', {}).phaseOver, true);
    M.endPhase(state, board);
    assert.equal(board.phase, 'foe');
    assert.equal(board.turn, 1);
    M.endPhase(state, board);
    assert.equal(board.phase, 'player');
    assert.equal(board.turn, 2);
    assert.equal(state.round, 2);
});

test('the stunned lose one phase, then act again', () => {
    const { state, board } = setup([person('a', 'player'), person('y', 'foe'), person('z', 'foe')]);
    state.fighters.z.stun = 1;
    M.endPhase(state, board);
    assert.deepEqual(M.waiting(state, board).map(f => f.id), ['y']);
    M.endPhase(state, board);
    M.endPhase(state, board);
    assert.equal(M.waiting(state, board).length, 2);
});

test('the bound lose one phase, cannot answer a blow meanwhile, and act before they can be bound again', () => {
    const { state, board } = setup([person('a', 'player'), person('y', 'foe'), person('z', 'foe')]);
    const z = state.fighters.z;
    put(board, 'a', 2, 3); put(board, 'z', 2, 4);
    assert.equal(M.canAnswer(fe, state, board, 'z', board.units.a), true);
    z.effects = [{ type: 'bind', left: 1, at: -1 }];
    assert.equal(M.canAnswer(fe, state, board, 'z', board.units.a), false);
    M.endPhase(state, board);
    assert.deepEqual(M.waiting(state, board).map(f => f.id), ['y']);
    assert.match(state.log.at(-1).reason, /bound and cannot act/);
    assert.equal(z.brokeLoose, true);
    M.endPhase(state, board);
    M.endPhase(state, board);
    assert.equal(M.waiting(state, board).length, 2);
    assert.equal(z.brokeLoose, true, 'still theirs until they have acted');
    M.endPhase(state, board);
    assert.equal(z.brokeLoose, false);
});

test('the computer closes in, and every map can be fought to an end by either way of moving', () => {
    const classes = ['', 'Paladin', 'Fortress Knight', 'Falcon Knight'];
    for (const map of M.BUILTIN_MAPS) {
        for (let seed = 1; seed <= 6; seed++) {
            const people = ['sword', 'lance', 'bow', 'reason'].flatMap((p, i) => [
                person(`a${i}`, 'player', p, { class: classes[(i + seed) % 4] }), person(`z${i}`, 'foe', p, { class: classes[(i * 3 + seed) % 4] }),
            ]);
            const { state, board } = setup(people, map, { seed });
            assert.ok(M.playOut(fe, state, board, 60), `${map.id} seed ${seed} never ended`);
        }
    }
});

test('the other worlds fight on a map too', () => {
    for (const id of ['bleach', 'bc']) {
        const type = BUILTIN_TYPES[id];
        const state = startFight(type, [{ id: 'a', name: 'a', side: 'player', data: {} }, { id: 'z', name: 'z', side: 'foe', data: {} }], { mode: 'fight', seed: 3 });
        const board = M.createBoard(state, M.BUILTIN_MAPS[1]);
        assert.ok(M.playOut(type, state, board, 100), id);
    }
});

test('a fight without a map keeps the initiative order and has no reach', () => {
    const state = startFight(fe, [person('a', 'player'), person('z', 'foe')], { mode: 'fight', seed: 7 });
    const first = currentActor(state);
    const foe = first.id === 'a' ? 'z' : 'a';
    assert.ok(takeTurn(fe, state, 'defend', first.id).ok);
    assert.equal(currentActor(state).id, foe);
    assert.equal(state.tactical, undefined);
    assert.ok(!state.log.some(e => e.answered));
});

test('giving up ends the fight for the whole side', () => {
    const { state } = setup([person('a', 'player'), person('b', 'player'), person('z', 'foe')]);
    concede(state, 'player', 'They fall back.');
    assert.deepEqual(state.over, { loser: 'player' });
});

test('pictures: their own, then their class, then their weapon; frames in order', () => {
    const { index } = buildArtIndex(['Seraphina.idle.webp', 'Seraphina.attack.2.webp', 'Seraphina.attack.webp', 'Paladin.idle.webp', 'Sword.idle.webp'], '/m/');
    assert.deepEqual(M.spriteFor(index, ['Seraphina', 'Paladin'], 'attack'), ['/m/Seraphina.attack.webp', '/m/Seraphina.attack.2.webp']);
    assert.deepEqual(M.spriteFor(index, ['Seraphina'], 'hurt'), ['/m/Seraphina.idle.webp']);
    assert.deepEqual(M.spriteFor(index, ['Bandit', 'Paladin', 'Sword'], 'idle'), ['/m/Paladin.idle.webp']);
    assert.deepEqual(M.spriteFor(index, ['Bandit'], 'idle'), []);
});

test('figures: a picture for one kind of weapon comes before the plain one, and a form before both', () => {
    const f = { name: 'Ashe', loadout: { main: { kind: 'bow', name: 'Iron Bow' } }, view: { meta: { class: 'Archer' } } };
    assert.equal(M.weaponStyle(f), 'bow');
    assert.deepEqual(M.figureNames(f).slice(0, 2), ['Ashe bow', 'Ashe']);
    assert.deepEqual(M.figureNames({ ...f, form: { label: 'Masked' } }).slice(0, 3), ['Ashe Masked', 'Masked', 'Ashe bow']);
    const { index } = buildArtIndex(['Ashe.idle.webp', 'Ashe axe.idle.webp'], '/x/');
    assert.deepEqual(M.spriteFor(index, M.figureNames(f), 'attack'), ['/x/Ashe.idle.webp']);
});

test('figures: the folder name stays one plain folder', () => {
    assert.equal(M.spriteFolderName(''), 'combat-sprites');
    assert.equal(M.spriteFolderName(undefined), 'combat-sprites');
    assert.equal(M.spriteFolderName('../../secrets'), 'secrets');
    assert.equal(M.spriteFolderName('..'), 'combat-sprites');
    assert.equal(M.spriteFolderName('  My  sprites_2 '), 'My sprites_2');
});

test('figures: a batch goes by its names', () => {
    const plan = M.planFigures(['Seraphina.idle.webp', 'attack.png', 'Seraphina Bankai.hurt.webp', 'holiday.png', 'Seraphina.idle.txt', 'Seraphina.constructor.png'], 'Edda');
    assert.deepEqual(plan.map(p => [p.who, p.pose]), [['Seraphina', 'idle'], ['Edda', 'attack'], ['Seraphina Bankai', 'hurt'], ['Edda', ''], ['Seraphina.idle', ''], ['Seraphina', '']]);
});

test('figures: a soldier without a picture rides, flies or wears what their class says, and rides only when asked', () => {
    const f = (name, cls, kind) => ({ name, loadout: { main: { kind, name: `Iron ${kind}` } }, view: { meta: { class: cls } } });
    const { index } = buildArtIndex(['lance', 'sword', 'horse lance', 'pegasus lance', 'wyvern axe', 'armor lance', 'axe'].map(n => `${n}.idle.webp`), '/x/');
    const shown = (x, mounts = true) => M.spriteFor(index, M.figureNames(x, [], { mounts }), 'idle')[0];
    assert.equal(shown(f('Imperial Cavalier', '', 'lance'), false), '/x/lance.idle.webp'); assert.equal(shown(f('Lena', 'Wyvern Rider', 'axe'), false), '/x/axe.idle.webp');
    assert.ok(!M.figureNames(f('Lena', 'Cavalier', 'lance')).some(n => /horse/.test(n)), 'on foot when nothing is said'); assert.equal(shown(f('Guard', 'Fortress Knight', 'lance'), false), '/x/armor%20lance.idle.webp', 'armour is no mount');
    assert.equal(shown(f('Bandit', '', 'lance')), '/x/lance.idle.webp');
    assert.equal(shown(f('Imperial Cavalier', '', 'lance')), '/x/horse%20lance.idle.webp');
    assert.equal(shown(f('Ladislava', 'Falcon Knight', 'lance')), '/x/pegasus%20lance.idle.webp');
    assert.equal(shown(f('Scout', 'Wyvern Rider', 'axe')), '/x/wyvern%20axe.idle.webp');
    assert.equal(shown(f('Guard', 'Fortress Knight', 'lance')), '/x/armor%20lance.idle.webp');
    assert.equal(shown(f('Guard', 'Paladin', 'sword')), '/x/sword.idle.webp', 'no mounted swordsman there: the one on foot');
    assert.equal(M.soldierBuild(f('Hedge Knight', '', 'sword')), '');
});

test('effects: a blow is named after its ability, its element, then its weapon', () => {
    const f = (kind) => ({ name: 'A', loadout: { main: { kind, name: `Iron ${kind}` } }, view: { meta: {} } });
    assert.deepEqual(M.hitNames({ taken: 5, label: 'Iron sword', band: 'hit' }, f('sword')), ['Iron sword', 'sword', 'slash']);
    assert.deepEqual(M.hitNames({ taken: 5, label: 'Iron lance', band: 'crit' }, f('lance')), ['Iron lance', 'lance crit', 'lance', 'pierce crit', 'pierce']);
    assert.deepEqual(M.hitNames({ taken: 5, label: 'Thoron', band: 'hit' }, f('tome')), ['Thoron', 'thunder', 'tome', 'magic']);
    assert.deepEqual(M.hitNames({ taken: 0, blocked: 4 }, f('axe')), ['block']);
    assert.deepEqual(M.hitNames({ taken: 0 }, f('axe')), ['miss']);
    assert.deepEqual(M.hitNames({ taken: 0, healed: 9, label: 'Physic' }, f('staff')), ['Physic', 'heal']);
    assert.deepEqual(M.hitNames(null, f('staff')), []);
});

test('effects: spells go by their element, then by what is closest to it', () => {
    const mage = (affinity, kind = 'sword') => ({ name: 'A', loadout: { main: { kind, name: 'Iron sword' } }, view: { meta: { affinity }, prof: (id) => ({ roles: id === 'magic' ? ['magic'] : ['weapon'] }) } });
    const names = M.hitNames({ taken: 5, label: 'Leo Rugiens', element: 'fire', prof: 'magic', band: 'crit' }, mage(''));
    assert.ok(names.indexOf('fire crit') >= 0 && names.indexOf('fire crit') < names.indexOf('fire') && names.indexOf('fire') < names.indexOf('sword'));
    const sea = M.hitNames({ taken: 5, label: "Sea Dragon's Roar", element: 'water', band: 'hit' }, mage(''));
    assert.ok(sea.indexOf('water') >= 0 && sea.indexOf('water') < sea.indexOf('ice'));
    assert.equal(M.elementOf({ label: 'Spell', prof: 'magic' }, mage('Lightning Magic & Fire Magic')), 'thunder');
    assert.equal(M.elementOf({ label: 'Iron sword', prof: 'sword', tier: 'Iron' }, mage('Fire Magic')), '', 'a sword is not on fire because its owner casts');
    assert.equal(M.swingNames({ label: 'Spell', prof: 'magic', band: 'hit' }, mage(''))[0], 'tome swing');
    assert.deepEqual(M.swingNames({ band: 'crit' }, mage('')), ['crit']);
    assert.deepEqual(M.hitNames({ taken: 0, evaded: true }, mage('')), ['dodge', 'miss']);
});

test('sounds: each moment finds a sound that is there', () => {
    assert.deepEqual(battleSound(['Leo Rugiens', 'fire'], (s) => s === 'magic_fire'), { sounds: ['magic_fire'], ms: 1500 });
    assert.equal(battleSound(['fire'], () => false), null);
    assert.equal(battleSound(['toString', 'nothing']), null);
    for (const [name, row] of Object.entries(BATTLE_SOUNDS)) assert.ok(row.sounds.length && row.ms <= 3000, name);
});

test('maps: a fight opens on the picked map, else on any, else on the list when that is asked for', () => {
    const maps = [{ id: 'plains' }, { id: 'pic:a', image: 'a' }, { id: 'pic:b', image: 'b' }];
    assert.equal(M.pickMap(maps, 'plains').id, 'plains');
    assert.equal(M.pickMap(maps, '', () => 0).id, 'pic:a', 'your own pictures first');
    assert.equal(M.pickMap(maps, '', () => 0.99).id, 'pic:b');
    assert.equal(M.pickMap(maps, 'pic:gone', () => 0).id, 'pic:a', 'a map that is gone');
    assert.equal(M.pickMap([{ id: 'plains' }], '').id, 'plains');
    assert.equal(M.pickMap(maps, M.NO_MAP), null);
    assert.equal(M.pickMap([], ''), null);
});

test('editor: drawn maps are cleaned, and keep names and ids apart', () => {
    const maps = M.normalizeDrawnMaps([
        { id: 'own:a1', name: '  Old   Bridge ', look: 'snow', rows: ['wwwwww', 'zz'] }, { id: 'own:a1', name: 'Twin', rows: [] },
        { id: '__proto__', name: '', look: 'constructor', rows: [] }, { name: 'no rows' }, null, 'x',
    ]);
    assert.deepEqual(maps.map(m => [m.name, m.look]), [['Old Bridge', 'snow'], ['Twin', 'grass'], ['My map', 'grass']]);
    assert.equal(new Set(maps.map(m => m.id)).size, 3);
    assert.deepEqual(maps[0].rows.slice(0, 2), ['wwwwww', '......']);
    assert.equal(maps[0].rows.length, 8);
    assert.deepEqual(M.normalizeDrawnMaps('nope'), []);
});

test('editor: halves are copied, and a map that cannot work says why', () => {
    const rows = ['......', '......', '......', '......', 'f.....', '......', '......', '#w....'];
    assert.equal(M.mirrorRows(rows, 'sides')[7], '#w..w#');
    assert.equal(M.mirrorRows(rows, 'ends')[0], '#w....');
    assert.equal(M.mirrorRows(rows, 'ends')[3], 'f.....');
    assert.deepEqual(M.mapProblems(rows), []);
    for (const m of M.BUILTIN_MAPS) assert.deepEqual(M.mapProblems(m.rows), [], m.name);
    assert.match(M.mapProblems(['......', '......', 'wwwwww', '......', '......', '......', '......', '......']).join(' '), /12 open tiles are cut off.*foes have nowhere/);
    assert.match(M.mapProblems(Array(8).fill('######')).join(' '), /very little room/);
});

test('editor: a map drawn here is as good as a picture when any map will do', () => {
    assert.equal(M.pickMap([{ id: 'plains' }, { id: 'own:1', drawn: true }], '', () => 0).id, 'own:1');
});

test('running from the map: they leave the field, or lose the turn', () => {
    let got = 0; let caught = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const { state, board } = setup([person('a', 'player'), person('b', 'player'), person('z', 'foe')], open, { seed });
        const out = M.actOnMap(fe, state, board, 'a', { action: M.FLEE });
        assert.ok(out.ok, out.reason);
        const ev = out.events.find(e => e.flee);
        assert.ok(!out.events.some(e => e.counter), 'nobody answers a runner twice');
        if (ev.escaped) { got++; assert.ok(state.fighters.a.fled && !state.over); } else if (!ev.cutDown) { caught++; assert.ok(board.units.a.acted && !state.fighters.a.down); }
        assert.deepEqual(M.waiting(state, board).map(f => f.id), ['b']);
    }
    assert.ok(got && caught, `${got} got away, ${caught} caught`);
    const spar = setup([person('a', 'player'), person('z', 'foe')], open, { mode: 'spar' });
    assert.equal(M.actOnMap(fe, spar.state, spar.board, 'a', { action: M.FLEE }).ok, false);
    assert.equal(spar.board.units.a.acted, false);
});

test('XP reaches a sheet that was saved without a history', () => {
    const record = { combat: { types: { [fe.dataKey]: { stats: { hp: 9 } } } } };
    assert.equal(addXp(record, fe, 10).gained, 10);
    assert.equal(record.combat.types[fe.dataKey].stats.hp, 9);
    assert.equal(record.combat.types[fe.dataKey].history.length, 1);
});

test('on the map: guarding a friend beside you, a tool from the belt, and entering a form', () => {
    const type = structuredClone(fe);
    type.gear.tools = [
        { id: 'potion', label: 'Potion', uses: 1, verb: 'drinks', effect: { type: 'heal', share: 0.25, area: 'self' } },
        { id: 'bomb', label: 'Bomb', uses: 1, verb: 'throws', effect: { type: 'damage', power: 4, area: 'one', range: 'ranged' } },
    ];
    type.abilities.push({ id: 'test_form', label: 'Beast Form', kind: 'defensive', form: { id: 'beast', label: 'Beast' }, effect: { block: 0.1 } });
    const me = person('a', 'player');
    me.data.gear = { items: [{ id: 'p1', name: 'Potion', tool: true, kind: 'potion' }, { id: 'b1', name: 'Bomb', tool: true, kind: 'bomb' }], equipped: {}, belt: ['p1', 'b1'] };
    me.data.abilities = ['test_form'];
    const fresh = () => {
        const state = startFight(type, [structuredClone(me), person('b', 'player'), person('z', 'foe')], { mode: 'fight', seed: 7 });
        const board = M.createBoard(state, open);
        put(board, 'a', 2, 5); put(board, 'b', 3, 5); put(board, 'z', 3, 4);
        return { state, board, act: (id, order) => M.actOnMap(type, state, board, id, order) };
    };
    {
        const { state, board, act } = fresh();
        assert.ok(act('a', { action: 'guard', targetId: 'b' }).ok);
        act('b', {});
        M.endPhase(state, board);
        const before = { a: state.fighters.a.view.pools.health.cur, b: state.fighters.b.view.pools.health.cur };
        const out = act('z', { action: offeredActions(type, state.fighters.z.view, state.fighters.z.weapon, [], 'fight', state.fighters.z.loadout).find(x => !x.self).key, targetId: 'b' });
        assert.ok(out.ok, out.reason);
        assert.equal(state.fighters.b.view.pools.health.cur, before.b, 'the one guarded is not hurt');
        assert.ok(out.events.some(e => e.actor === 'z' && e.target === 'a'), 'the blow goes to the guard');
    }
    {
        const { state, act } = fresh();
        state.fighters.a.view.pools.health.cur = 5;
        const out = act('a', { action: 'tool:p1', targetId: 'a' });
        assert.ok(out.ok, out.reason);
        assert.ok(state.fighters.a.view.pools.health.cur > 5);
    }
    {
        const { state, act } = fresh();
        const hp = state.fighters.z.view.pools.health.cur;
        const out = act('a', { action: 'tool:b1', targetId: 'z' });
        assert.ok(out.ok, out.reason);
        assert.ok(state.fighters.z.view.pools.health.cur <= hp && !out.events.some(e => e.counter), 'a tool is not answered');
    }
    {
        const { state, board, act } = fresh();
        const form = activeAbilities(state.fighters.a).find(x => x.id === 'test_form');
        assert.ok(form, 'the ability is known');
        const key = offeredActions(type, state.fighters.a.view, state.fighters.a.weapon, activeAbilities(state.fighters.a), 'fight', state.fighters.a.loadout).find(x => x.form)?.key;
        const out = act('a', { action: key, targetId: 'a' });
        assert.ok(out.ok, out.reason);
        assert.equal(state.fighters.a.form.id, 'beast');
        assert.equal(board.units.a.acted, true);
        assert.equal(M.figureNames(state.fighters.a)[0], 'a Beast');
    }
});

test('a chain blade is a whip once it is let out, by its name or by what is written about it', () => {
    const f = (main) => ({ name: 'R', view: { prof: () => null, profs: [] }, loadout: { main: { kind: 'sword', kindLabel: 'Sword', tier: '', ...main } } });
    const z = { kind: 'zanpakuto', kindLabel: 'Zanpakuto', name: 'Zabimaru' };
    assert.equal(M.weaponStyle(f({ ...z, tier: 'shikai' })), 'whip');
    assert.equal(M.weaponStyle(f({ ...z, tier: 'sealed' })), 'sword');
    assert.deepEqual(M.actionRange(f({ ...z, tier: 'shikai' }), { key: 'weapon', weapon: true }), [1, 2]);
    assert.equal(M.weaponStyle(f({ name: 'Serpent Blade' })), 'whip');
    assert.equal(M.weaponStyle(f({ name: 'Fang', desc: 'A blade split into seven segments on a cord.' })), 'whip');
    assert.equal(M.weaponStyle(f({ name: 'Oath', desc: 'A plain sword. It hung by a chain in the hall.' })), 'sword');
    assert.equal(M.weaponStyle(f({ kind: 'lance', kindLabel: 'Lance', name: 'Pike', desc: 'The blade extends.' })), 'lance');
});

test('a figure larger than the rest says so in its file name', () => {
    assert.deepEqual(['Renji.attack.x2.5.webp', '/user/images/s/Menos%20Grande.idle.x2.webp?v=3', 'Seraphina.idle.webp', 'Seraphina.x2.webp', 'A.idle.x9.png', '100%.idle.png'].map(figureSize), [2.5, 2, 1, 2, 4, 1]);
    assert.equal(parseArtFileName('Renji.attack.x2.5.webp').what, 'attack');
    assert.deepEqual([parseArtFileName('Seraphina.attack.2.x2.webp').variant, parseArtFileName('Seraphina.attack.2.webp').variant], [2, 2]);
    assert.equal(parseArtFileName('Seraphina.x2.webp').what, 'x2');
    assert.deepEqual(M.planFigures(['Renji.attack.x2.5.webp', 'idle.png'], 'Lyn').map(x => [x.who, x.pose, x.size]), [['Renji', 'attack', 2.5], ['Lyn', 'idle', 1]]);
});

test('archers and mages stand where they are, and an arrow flies', () => {
    const f = (kind, name = kind) => ({ name: 'R', view: { prof: () => null, profs: [] }, loadout: { main: { kind, kindLabel: kind, name, tier: '' } } });
    assert.deepEqual(M.shotOf({ label: 'Attack' }, f('bow')), { names: ['Attack', 'bow', 'bow'], bolt: true });
    assert.equal(M.shotOf({ label: 'Fire' }, f('tome')).bolt, false);
    assert.equal(M.shotOf({ label: 'Attack' }, f('sword')), null);
    assert.equal(M.shotOf({ label: 'Attack' }, f('lance', 'Javelin'), true).bolt, true);
    assert.equal(M.shotOf({ label: 'Fire' }, f('sword'), true).bolt, false);
    assert.equal(M.shotOf({ label: 'Attack' }, f('whip', 'Whip'), true), null);
});

test('a lance that is carried is taken in hand, so a knight who knows some magic does not strike from afar', () => {
    const item = (id, kind, tier) => ({ id, name: `${tier} ${kind}`, kind, tier });
    const knight = (items, extra = {}) => ({ ...sheet('lance'), profs: { lance: { rank: 'A' }, reason: { rank: 'A' }, bow: { rank: 'E' } }, gear: { items, equipped: {}, belt: [] }, ...extra });
    const reach = (data, mode = 'fight') => {
        const state = startFight(fe, [{ id: 'a', name: 'a', side: 'player', data }, person('b', 'foe')], { mode, seed: 1 });
        return [state.fighters.a.weaponName, Math.max(...M.attacksOf(fe, state, state.fighters.a).map(x => x.range[1]))];
    };
    const lances = [item('t', 'lance', 'training'), item('i', 'lance', 'iron')];
    const data = knight(lances);
    assert.deepEqual(reach(data), ['iron lance', 1]);
    assert.deepEqual(reach(data, 'spar'), ['training lance', 1]);
    assert.deepEqual(data.gear.equipped, {}, 'the sheet is left alone');
    assert.deepEqual(reach(knight([...lances, item('w', 'bow', 'iron')])), ['iron lance', 1], 'what they are best with');
    assert.deepEqual(reach(knight([item('w', 'bow', 'iron')])), ['iron bow', 2]);
    assert.equal(reach(knight(lances, { history: [{ target: 'equip.main', from: 'i', to: null }] }))[0], '', 'put away on purpose');
});

test('everybody has a weapon of the kind they are best with, and only that', () => {
    const reach = (data, basic = true) => {
        const f = startFight(fe, [{ id: 'a', name: 'a', side: 'player', data, basic }, person('b', 'foe')], { mode: 'fight', seed: 1 });
        return [M.weaponStyle(f.fighters.a), M.attacksOf(fe, f, f.fighters.a).map(x => x.range.join('-')).join(' ')];
    };
    const who = (profs, items) => ({ ...sheet('sword'), profs: Object.fromEntries(Object.entries(profs).map(([k, rank]) => [k, { rank }])), ...(items ? { gear: { items, equipped: {}, belt: [] } } : {}) });
    assert.deepEqual(reach(who({ sword: 'E', axe: 'A', reason: 'B' })), ['axe', '1-1']);
    assert.deepEqual(reach(who({ sword: 'E', bow: 'A' })), ['bow', '2-2']);
    assert.equal(reach(who({ sword: 'E', reason: 'A' }))[0], 'tome');
    assert.deepEqual(reach(who({ brawling: 'A', bow: 'B', reason: 'C' }, [{ id: 'g', name: 'Iron Gauntlets', kind: 'gauntlets', tier: 'iron' }])), ['fists', '1-1']);
    assert.equal(startFight(fe, [{ id: 'a', name: 'a', side: 'player', data: who({ axe: 'A' }) }, person('b', 'foe')], { seed: 1 }).fighters.a.weaponName, '', 'a monster is lent nothing');
});

test('thrown weapons, magic blades and far spells reach further', () => {
    const far = (kind, name, desc = '') => M.actionRange({ name: 'R', weaponName: name, view: { prof: () => null, profs: [] }, loadout: { main: { kind, kindLabel: kind, name, tier: '', desc } } }, { key: 'weapon', weapon: true, label: 'Attack' }).join('-');
    for (const [k, n] of [['lance', 'Javelin'], ['lance', 'Spear'], ['axe', 'Hand Axe'], ['axe', 'Bolt Axe'], ['sword', 'Levin Sword'], ['sword', 'Sword of the Creator'], ['dagger', 'Throwing Knife'], ['bow', 'Mini Bow']]) assert.equal(far(k, n), '1-2', n);
    for (const [k, n] of [['lance', 'Iron Lance'], ['lance', 'Killer Spear'], ['axe', 'Steel Axe'], ['sword', 'Silver Sword'], ['dagger', 'Dagger']]) assert.equal(far(k, n), '1-1', n);
    assert.deepEqual([far('bow', 'Iron Bow'), far('bow', 'Longbow')], ['2-2', '2-3']);
    assert.deepEqual([far('sword', 'Oath', 'It can be thrown.'), far('sword', 'Oath', 'Found at a distance from home.')], ['1-2', '1-1']);
    const mage = { view: { prof: () => ({ id: 'reason', roles: ['magic'], tags: ['ranged'] }) } };
    assert.deepEqual(['Fire', 'Thoron', 'Meteor'].map(label => M.actionRange(mage, { prof: 'reason', label }).join('-')), ['1-2', '1-3', '3-5']);
});

test('the arrow of a walk ends in the last tile, and there is none for standing still', () => {
    assert.deepEqual(M.walkArrow([{ x: 1, y: 1 }]), { points: '', head: '' });
    assert.deepEqual(M.walkArrow(null), { points: '', head: '' });
    const a = M.walkArrow([{ x: 0, y: 2 }, { x: 1, y: 2 }, { x: 1, y: 1 }]);
    assert.equal(a.points.split(' ').length, 3);
    const tip = a.head.split(' ')[0].split(',').map(Number);
    assert.ok(tip[0] === 1.5 && tip[1] > 1 && tip[1] < 1.5, 'the point is in the upper half of the tile it went up into');
});

test('the arrow of a blow is straight beside them and a bow from afar, and stays on the field', () => {
    const nums = (t) => t.match(/-?[\d.]+/g).map(Number);
    const [sx, sy, cx, cy] = nums(M.aimArrow({ x: 2, y: 3 }, { x: 3, y: 3 }).d);
    assert.ok(sx > 2.5 && sy === 3.5 && cx === 3 && cy === 3.5);
    assert.ok(nums(M.aimArrow({ x: 1, y: 3 }, { x: 3, y: 3 }).d)[3] < 3, 'over the tile between');
    assert.deepEqual(M.aimArrow({ x: 1, y: 1 }, { x: 1, y: 1 }), { d: '', head: '' });
    for (let ax = 0; ax < M.COLS; ax++) for (let ay = 0; ay < M.ROWS; ay++) for (let bx = 0; bx < M.COLS; bx++) for (let by = 0; by < M.ROWS; by++) {
        if (ax === bx && ay === by) continue;
        const { d, head } = M.aimArrow({ x: ax, y: ay }, { x: bx, y: by });
        const [x0, y0, x1, y1, x2, y2] = nums(d);
        for (let t = 0; t <= 1; t += 0.1) {
            const x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * x1 + t * t * x2;
            const y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t * t * y2;
            assert.ok(x >= 0 && x <= M.COLS && y >= 0 && y <= M.ROWS, `${ax},${ay} to ${bx},${by} leaves the field`);
        }
        const [hx, hy] = nums(head);
        assert.ok(Math.hypot(hx - bx - 0.5, hy - by - 0.5) < 0.2, 'it points at them');
    }
});
