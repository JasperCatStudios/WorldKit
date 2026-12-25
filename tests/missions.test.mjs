import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/mission-core.js';
import { KEEPSAKES } from '../src/mission-keepsakes.js';
import { CLIMBS, drawClimb } from '../src/mission-climb.js';
import { readMission, missionsFor, readWords } from '../src/mission-data.js';
import { MISSION_PACKS, packFor } from '../src/mission-packs.js';
import { starterEnemies } from '../src/combat-enemies.js';
import { normalizeGenericList } from '../src/combat-generic.js';

const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
const CLASSES = [{ id: 'wolf', name: 'Wolf', meta: { level: 1 } }, { id: 'drake', name: 'Drake', meta: { level: 9 } }];
const RAW = {
    id: 'test', name: 'Test', enemies: ['wolf'], boss: { id: 'drake', guards: 0 }, loot: ['Stone'], rare: ['Gem'],
    events: [{ text: 'A door', options: [{ label: 'Push', test: 'force', good: { text: 'Open', loot: true }, bad: { text: 'Ambush', fight: true } }] }],
};
const MAP = {
    floors: 5,
    spots: [['a', 'entrance'], ['b', 'fight'], ['c', 'treasure'], ['e', 'mystery'], ['d', 'rest'], ['x', 'elite'], ['z', 'boss']].map(([id, kind], i) => ({ id, kind, x: 0.5, y: 1 - i / 7, floor: [0, 1, 2, 2, 3, 4, 5][i] })),
    lines: [['a', 'b'], ['b', 'c'], ['b', 'e'], ['c', 'd'], ['e', 'd'], ['d', 'x'], ['d', 'z'], ['x', 'z']],
};
const mission = () => ({ ...core.atDifficulty(readMission(RAW, CLASSES), 'normal'), ...MAP });
const PARTY = [{ id: 'player', name: 'You' }, { id: 'x', name: 'Ada', resource: 1 }];
const start = (n = 7, party = PARTY) => {
    const run = core.startRun(mission(), party, { rng: seeded(n), map: structuredClone(MAP) });
    // Nothing left to luck, but for what a test is about.
    Object.assign(run.holds, { b: { foes: ['wolf'], loot: [] }, c: { foes: [], loot: [] }, e: { is: 'event', foes: [], loot: [], event: 0 }, x: { foes: ['wolf', 'wolf'], loot: [] } });
    return run;
};
const win = (m, run, people = {}) => core.endFight(m, run, { no: core.beginFight(run), won: true, rounds: 4, par: 5, people }, { rng: () => 0.5 });
const go = (m, run, ...ids) => { for (const id of ids) { assert.equal(core.moveTo(m, run, id), true, id); if (core.foesHere(run).length) win(m, run); } };

test('the party only climbs, and enemies close the way on', () => {
    const m = mission(); const run = start();
    assert.deepEqual(core.openWays(m, run), ['b']);
    assert.equal(core.moveTo(m, run, 'z'), false);
    core.moveTo(m, run, 'b');
    assert.deepEqual(core.openWays(m, run), []);
    assert.equal(core.leave(m, run), false);
    win(m, run);
    assert.deepEqual(core.openWays(m, run), ['c', 'e']);
    core.moveTo(m, run, 'c');
    assert.deepEqual([...core.stillAhead(m, run)].sort(), ['c', 'd', 'x', 'z']);
});

test('health is carried on, and a camp is good for one thing', () => {
    const m = mission(); const run = start();
    core.moveTo(m, run, 'b');
    assert.deepEqual(win(m, run, { player: { health: 0.4, dealt: 1 }, x: { health: 0, resource: 0.2, dealt: 3 } }).fell, ['Ada']);
    go(m, run, 'c', 'd');
    const rested = structuredClone(run);
    assert.equal(core.camp(m, rested, 'bond', 'x').ok, false);   // nobody talks to somebody who is down
    assert.equal(core.revive(m, rested, 'player'), false);
    assert.equal(core.revive(m, rested, 'x'), true);
    assert.equal(core.revive(m, rested, 'x'), false);
    assert.equal(core.camp(m, rested, 'rest').ok, true);
    assert.equal(core.camp(m, rested, 'rest').ok, false);
    assert.deepEqual(rested.party.map(p => p.health.toFixed(2)), ['1.00', '0.95']);
    assert.equal(rested.party[1].resource, 1);
    run.party[1].health = 0.5;
    assert.equal(core.camp(m, run, 'bond', 'x').ok, true);
    assert.equal(run.party[1].health, 0.5 + core.BOND_HEAL);
    core.moveTo(m, run, 'x');
    assert.deepEqual(win(m, run, { x: { health: 0 } }).back, ['Ada']);
    core.moveTo(m, run, 'z');
    assert.deepEqual(win(m, run, { x: { health: 0 } }).back, []);
});

test('scouting ahead, or a map, shows what unknown places hold', () => {
    const m = mission(); const run = start();
    const e = m.spots.find(s => s.id === 'e');
    assert.equal(core.isKnown(run, e), false);
    run.keeps.push({ id: 'worn-map' });
    assert.equal(core.isKnown(run, e), true);
});

test('the result of a fight counts once, and only for the fight it belongs to', () => {
    const m = mission(); const run = start();
    core.moveTo(m, run, 'b');
    const no = core.beginFight(run);
    const saved = JSON.parse(JSON.stringify(run));   // the browser is closed here
    core.dropFight(saved);
    const again = core.beginFight(saved);
    assert.equal(core.endFight(m, saved, { no, won: true, people: {} }).ok, false);
    assert.equal(core.endFight(m, saved, { no: again, won: true, people: {} }).ok, true);
    assert.equal(core.endFight(m, saved, { no: again, won: true, people: {} }).ok, false);
    assert.equal(saved.wins, 1);
});

test('losing: driven back while somebody stands, else the end and no rewards', () => {
    const m = mission(); const run = start();
    core.moveTo(m, run, 'b');
    let out = core.endFight(m, run, { no: core.beginFight(run), won: false, people: { player: { health: 0.3 }, x: { health: 0 } } });
    assert.equal(out.retreat, true);
    assert.equal(run.at, 'a');
    run.loot.push({ name: 'Stone', qty: 1 });
    core.moveTo(m, run, 'b');
    out = core.endFight(m, run, { no: core.beginFight(run), won: false, people: { player: { health: 0 } } });
    assert.equal(run.over, 'fallen');
    assert.deepEqual(core.settleRun(m, run).loot, []);
});

test('a treasure opens once and gives one keepsake of three, also after a reload', () => {
    const m = mission(); let run = start();
    go(m, run, 'b', 'c');
    assert.equal(core.openChest(m, run, { rng: seeded(3) }).ok, true);
    assert.equal(run.offer.length, 3);
    run = JSON.parse(JSON.stringify(run));
    assert.deepEqual(core.thingsHere(m, run), ['offer']);
    assert.deepEqual(core.openWays(m, run), []);
    assert.equal(core.takeOffer(run, 'no-such'), false);
    const [mine, ...others] = run.offer;
    assert.equal(core.takeOffer(run, mine), true);
    assert.equal(core.takeOffer(run, others[0]), false);
    assert.equal(core.openChest(m, run).ok, false);
    assert.deepEqual(run.keeps, [{ id: mine }]);
    const deck = [...run.deck.common, ...run.deck.rare];
    assert.ok(others.every(id => deck.includes(id)) && !deck.includes(mine));
    assert.deepEqual(run.loot, []);   // never among what is brought home
});

test('keepsakes do what they say', () => {
    const m = mission();
    const having = (...ids) => { const run = start(); run.keeps = ids.map(id => ({ id })); return run; };
    let run = having('warm-bandages', 'calming-charm');
    core.moveTo(m, run, 'b');
    win(m, run, { player: { health: 0.5 }, x: { health: 0.5, resource: 0 } });
    assert.equal(run.party[0].health.toFixed(2), '0.75');
    assert.equal(run.party[1].resource, 0.25);
    // Alone and beaten: back up once, and driven back.
    run = start(7, [PARTY[0]]); run.keeps = [{ id: 'second-wind' }];
    core.moveTo(m, run, 'b');
    const lose = () => core.endFight(m, run, { no: core.beginFight(run), won: false, people: { player: { health: 0 } } });
    assert.deepEqual(lose().back, ['You']);
    assert.equal(run.at, 'a');
    core.moveTo(m, run, 'b'); lose();
    assert.equal(run.over, 'fallen');
    // Stronger against the big ones only, and never past what is fair.
    run = having('hunters-mark', 'whetstone');
    core.moveTo(m, run, 'b'); assert.equal(core.edgeHere(m, run), 1); win(m, run);
    go(m, run, 'c', 'd'); core.moveTo(m, run, 'x'); assert.equal(core.edgeHere(m, run), 3);
    run.keeps.push({ id: 'battle-drum' }, { id: 'cracked-mask' }, { id: 'last-stand' }); run.party[0].health = 0.2;
    assert.equal(core.edgeHere(m, run), 6);
    run = having('knotted-string', 'lucky-coin');
    go(m, run, 'b', 'e');
    assert.equal(core.eventChance(run, 0.5), 0.65);
    assert.equal(core.tryEvent(m, run, 0, { rng: () => 0.99, chance: 0 }).good, true);
    assert.equal(run.keeps[0].used, 'again');
    run = having('thick-cloak'); run.holds.c.trap = true;
    go(m, run, 'b', 'c');
    core.openChest(m, run, { rng: () => 0.9, chance: 0 });
    assert.equal(run.party[0].health, 1);
    run = having('shared-flask'); run.party[0].health = 0.1;
    go(m, run, 'b', 'c', 'd'); core.camp(m, run, 'bond', 'x');
    assert.equal(run.party[0].health.toFixed(2), '0.72');
    run = having('smoke-pellets'); run.holds.b.foes = ['wolf', 'wolf', 'wolf'];
    core.moveTo(m, run, 'b'); assert.equal(core.foesHere(run).length, 2);
});

test('an elite always leaves a keepsake, and a bargain can be left', () => {
    const m = mission(); const run = start();
    run.holds.e = { is: 'bargain', foes: [], loot: [] };
    go(m, run, 'b', 'e');
    assert.ok(core.thingsHere(m, run).includes('bargain'));
    const offered = core.bargainHere(run);
    assert.equal(KEEPSAKES.find(x => x.id === offered).tier, 'risky');
    assert.equal(core.takeBargain(m, run, false), true);
    assert.equal(core.takeBargain(m, run, true), false);
    assert.equal(run.keeps.length, 0);
    core.moveTo(m, run, 'd'); core.moveTo(m, run, 'x');
    assert.equal(win(m, run).keeps.length, 1);
    assert.equal(run.keeps.length, 1);
});

test('every keepsake can be told apart and does something; none is offered that could do nothing', () => {
    assert.equal(new Set(KEEPSAKES.map(x => x.id)).size, KEEPSAKES.length);
    assert.ok(KEEPSAKES.length >= 24);
    for (const x of KEEPSAKES) assert.ok(x.name && x.text && /^fa-/.test(x.icon) && Object.keys(x.does).length, x.id);
    const alone = Object.values(start(3, [PARTY[0]]).deck).flat();
    assert.ok(!alone.includes('shared-flask') && !alone.includes('calming-charm') && alone.includes('whetstone'));
});

test('an event that goes wrong can start a fight, which closes the way on', () => {
    const m = mission(); const run = start();
    go(m, run, 'b', 'e');
    assert.equal(core.tryEvent(m, run, 0, { rng: () => 0.9, chance: 0.2 }).good, false);
    assert.deepEqual(core.thingsHere(m, run), ['fight']);
    win(m, run);
    assert.equal(core.tryEvent(m, run, 0).ok, false);
    assert.deepEqual(core.goalCount(m, run), { did: 0, of: 1 });
});

test('the rating, and rewards to choose from after the boss: better ones for a better rating', () => {
    const m = mission(); const early = start();
    core.leave(m, early);
    assert.equal(early.over, 'left');
    assert.equal(core.rateRun(m, early).score, 0);
    assert.equal(core.prizesOf(m, early), null);
    let run = start();
    go(m, run, 'b', 'c'); core.openChest(m, run, { chance: 1 }); core.takeOffer(run);
    go(m, run, 'd'); core.camp(m, run, 'bond', 'x'); go(m, run, 'x', 'z');
    run.done.b.loot = true;   // four things dared
    core.leave(m, run);
    assert.equal(run.over, 'won');
    assert.equal(core.rateRun(m, run).grade, 'S');
    const prizes = core.prizesOf(m, run, { rng: seeded(4) });
    assert.deepEqual(prizes.items.map(i => i.name).sort(), ['Gem', 'Stone']);   // all this world has
    run = JSON.parse(JSON.stringify(run));
    assert.deepEqual(core.prizesOf(m, run), prizes);
    const had = run.loot.reduce((n, i) => n + i.qty, 0);
    assert.equal(core.takePrize(run, 0), true);
    assert.equal(core.takePrize(run, 1), false);
    assert.ok(core.settleRun(m, run).loot.reduce((n, i) => n + i.qty, 0) > had);
    assert.equal(core.betterGrade('B', 'A'), 'A');
    assert.equal(core.betterGrade('', 'D'), 'D');
});

test('a mission that cannot be played is left out; unknown enemies are replaced; old names of places are kept', () => {
    assert.equal(readMission(RAW, []), null);
    assert.equal(readMission({ ...RAW, enemies: ['nobody'], boss: 'nobody' }, CLASSES).boss.id, 'drake');
    assert.deepEqual(readMission({ ...RAW, spots: [{ id: 'a', kind: 'fight', name: 'Old Hall' }] }, CLASSES).rooms, { fight: ['Old Hall'] });
});

test('a drawn map: every place leads to the boss, no ways cross, a camp comes before the boss', () => {
    const rng = seeded(11);
    const sizes = {};
    for (const d of ['easy', 'normal', 'hard']) for (let i = 0; i < 400; i++) {
        const map = drawClimb(rng, d, { fight: ['Hall', 'Stair'], boss: ['Altar'] });
        const at = Object.fromEntries(map.spots.map(s => [s.id, s]));
        const { floors } = CLIMBS[d];
        assert.equal(map.spots.at(-1).name, 'Altar');
        for (const s of map.spots) {
            const up = map.lines.filter(l => l[0] === s.id).map(l => at[l[1]]);
            if (s.kind !== 'boss') assert.ok(up.length >= 1 && up.every(t => t.floor === s.floor + 1), `${d} ${s.id}`);
            if (s.kind !== 'entrance') assert.ok(map.lines.some(l => l[1] === s.id));
            if (s.floor === 1) assert.equal(s.kind, 'fight');
            if (s.floor === floors) assert.equal(s.kind, 'rest');
            if (['elite', 'rest', 'treasure'].includes(s.kind)) assert.ok(up.every(t => t.kind !== s.kind), `${d}: two of ${s.kind}`);
            assert.ok(s.x > 0.05 && s.x < 0.95 && s.y > 0.01 && s.y < 0.99);
        }
        for (const [a, b] of map.lines) for (const [c, e] of map.lines) if (at[a].floor === at[c].floor && at[a].x < at[c].x) assert.ok(at[b].x <= at[e].x + 1e-9, `${d}: ways cross`);
        assert.ok(map.lines.filter(l => l[0] === 'start').length >= 2);
        for (const a of map.spots) for (const b of map.spots) if (a.id < b.id && a.floor === b.floor) assert.ok(Math.abs(a.x - b.x) > 0.13, 'too close for a finger');
        (sizes[d] ||= []).push(map.spots.length);
        assert.ok(map.spots.filter(s => s.kind === 'elite').length >= CLIMBS[d].elites);
    }
    const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    assert.ok(mean(sizes.easy) < mean(sizes.normal) && mean(sizes.normal) < mean(sizes.hard));
});

test('every mission of every world can be climbed to the end at every difficulty', () => {
    const src = { fe: 'fe', bleach: 'bleach', bc: 'bc', aot: 'aot' };
    for (const typeId of [...Object.keys(MISSION_PACKS), 'my-own']) {
        const classes = normalizeGenericList(starterEnemies(src[typeId] || 'fe'));
        const pack = packFor(typeId, classes);
        const all = missionsFor(pack, classes);
        assert.equal(all.length, pack.missions.length, typeId);
        for (const full of all) {
            const raw = pack.missions.find(x => x.id === full.id);
            if (raw.boss) {
                assert.equal(full.boss.id, raw.boss.id, `${full.id}: boss`);
                assert.deepEqual(full.enemies.map(e => e.id), raw.enemies.map(e => e.id), `${full.id}: enemies`);
            }
            for (const { id: d } of core.DIFFICULTIES) for (let n = 1; n < 12; n++) {
                const rng = seeded(n * 97);
                const people = [...PARTY, { id: 'y', name: 'Bo' }, { id: 'w', name: 'Cy' }].slice(0, 1 + n % 4);
                let run = core.startRun(core.atDifficulty(full, d), people, { rng });
                const m = core.onMap(full, run);
                let guard = 0;
                while (!run.over && guard++ < 200) {
                    run = JSON.parse(JSON.stringify(run));
                    assert.ok(core.runFits(full, run));
                    const [what] = core.thingsHere(m, run);
                    if (what === 'revive') core.revive(m, run, run.party.find(p => p.health <= 0).id);
                    else if (what === 'fight') { assert.ok(core.foesHere(run).length <= 5); core.endFight(m, run, { no: core.beginFight(run), won: true, people: {} }, { rng }); }
                    else if (what === 'offer') core.takeOffer(run, run.offer[n % run.offer.length]);
                    else if (what === 'loot') core.openChest(m, run, { rng });
                    else if (what === 'event') core.tryEvent(m, run, 0, { rng });
                    else if (what === 'bargain') core.takeBargain(m, run, n % 2 === 0);
                    else if (what === 'rest') core.camp(m, run, ['rest', 'scout'][n % 2]);
                    else if (run.boss) core.leave(m, run);
                    else { const up = core.openWays(m, run); core.moveTo(m, run, up[Math.floor(rng() * up.length)]); }
                }
                assert.equal(run.over, 'won', `${full.id} ${d}`);
                assert.ok(run.keeps.length >= 1 && run.party.every(p => p.health > 0));
                const prizes = core.prizesOf(m, run, { rng });
                assert.ok(prizes.items.length >= 3 && new Set(prizes.items.map(i => i.name)).size === prizes.items.length, `${full.id}: rewards`);
            }
        }
    }
});

test('the trophy shelf puts the same things together', async () => {
    const { normalizeTrophies } = await import('../src/activity-store-core.js');
    assert.deepEqual(normalizeTrophies([{ name: 'Gem', qty: 1, from: 'A' }, null, { name: '' }, { name: 'Gem', qty: 2 }]).map(t => [t.name, t.qty, t.from]), [['Gem', 3, 'A']]);
    assert.deepEqual(normalizeTrophies('x'), []);
});

test('a test asks for the stat the world has', () => {
    assert.equal(core.testStat({ stats: [{ id: 'offense' }] }, 'force').id, 'offense');
    assert.equal(core.testStat({ stats: [{ id: 'dex' }] }, 'quick').id, 'dex');
    assert.equal(core.testStat({ stats: [] }, 'charm'), null);
    assert.ok(core.testChance(80, 40) > core.testChance(40, 40));
    assert.equal(core.testChance(undefined, 4), 0.5);
    assert.equal(readWords({}).ratings.S, 'S');
});

test('every walk has drawn scenery, and Bleach has streets of its own', async () => {
    const { drawnScene, layerPace, sceneNames } = await import('../src/mission-scenery.js');
    for (const look of ['cave', 'stone', 'forest', 'sand', 'town']) for (const type of ['fe', 'bc', 'bleach', 'aot', 'mine']) {
        const s = drawnScene(type, look);
        assert.ok(s.floor && s.mid, `${type} ${look}`);
        for (const url of Object.values(s)) assert.ok(!/NaN|undefined/.test(decodeURIComponent(url)), `${type} ${look}`);
    }
    assert.notEqual(drawnScene('bleach', 'town').mid, drawnScene('bleach', 'town', 'rukongai-lanterns').mid);
    assert.notEqual(drawnScene('bleach', 'town').mid, drawnScene('aot', 'town').mid);
    assert.deepEqual(sceneNames({ id: 'night-patrol', look: 'town' }, 'bleach'), ['night-patrol', 'bleach-town', 'bleach', 'town']);
    assert.equal(layerPace({ back: 'x' }).back, 1);
    assert.equal(layerPace({ back: 'x', floor: 'y' }).back, 0.12);
});

test('an answer of the model becomes a mission, with its new monsters', async () => {
    const { dungeonFrom, buildDungeonRequest } = await import('../src/mission-make.js');
    const classes = [{ id: 'wolf', name: 'Wolf', meta: { level: 4 }, stats: { hp: 20, str: 10 } }, { id: 'ogre', name: 'Ogre', meta: { level: 9 }, stats: { hp: 60, str: 20 } }];
    const plan = dungeonFrom({
        name: 'Drowned Crypt', look: 'stone', newMonsters: [{ name: 'Drowned Knight', like: 'ogre', strength: 'boss' }, { name: 'Wolf', like: 'wolf' }], monsters: ['wolf', 'Drowned Knight', 'dragon'], boss: 'Drowned Knight',
        rooms: { fight: ['Flooded Stair'], boss: 'The Altar' }, events: [{ text: 'A bell.', options: [{ label: 'Ring it', test: 'wits', good: { text: 'It sings.' }, bad: { text: 'Silence.', hurt: 9 } }] }], loot: [{ item: 'Wet Coin' }],
    }, { classes, level: 6, taken: ['own-drowned-crypt'] });
    assert.deepEqual(plan.monsters.map(m => [m.name, m.like, m.stats.hp, m.meta.level]), [['Drowned Knight', 'Ogre', 78, 12]]);
    const all = [...classes, { ...plan.monsters[0], id: 'drowned-knight' }];
    const m = readMission(plan.finish(() => 'drowned-knight'), all);
    assert.equal(m.id, 'own-drowned-crypt-2');
    assert.deepEqual(m.enemies.map(e => e.id), ['wolf', 'drowned-knight']);
    assert.equal(m.boss.id, 'drowned-knight');
    assert.deepEqual([m.rooms.fight, m.rooms.boss], [['Flooded Stair'], ['The Altar']]);
    // Rubbish is no mission, and a thin answer still is one.
    assert.equal(dungeonFrom({}, { classes, level: 1 }), null);
    assert.ok(readMission(dungeonFrom({ name: 'Hole' }, { classes, level: 5 }).finish(() => ''), classes));
    assert.match(buildDungeonRequest({ world: 'Test', words: { one: 'Mission' }, classes, level: 5 }).user, /ogre: Ogre, level 9/);
});

test('the habits of small models are put right', async () => {
    const { dungeonFrom, mendJson } = await import('../src/mission-make.js');
    const stray = mendJson('{"name":"Shrine","events":[{"text":"A","options":[{"label":"x"}]}],{"text":"B","options":[{"label":"y"}]}],"goal":"Rooms"}');
    assert.deepEqual([stray.events.map(e => e.text), stray.goal], [['A', 'B'], 'Rooms']);
    const classes = [{ id: 'wolf', name: 'Wolf', meta: { level: 4 }, stats: { hp: 20 } }];
    const plan = dungeonFrom({ name: 'midnight-arcade', newMonsters: [{ name: 'shadow-stalker', like: 'wolf' }], monsters: ['Shadow Stalker'], boss: 'shadow_stalker', events: [{ text: 'Maps.', options: [{ label: 'Search', test: 'wits' }] }] }, { classes, level: 4 });
    assert.equal(plan.monsters[0].name, 'Shadow Stalker');
    const m = readMission(plan.finish(() => 'x'), [...classes, { id: 'x', meta: { level: 4 } }]);
    assert.deepEqual([m.name, m.boss.id, m.enemies[0].id, m.events[0].options.length], ['Midnight Arcade', 'x', 'x', 2]);
});

test('a forgotten bracket or a cut answer is mended', async () => {
    const { mendJson } = await import('../src/mission-make.js');
    assert.deepEqual(mendJson('Here: {"e":[{"t":"a","o":[{"l":1}]},{"t":"b, {","o":[]}]} done'), { e: [{ t: 'a', o: [{ l: 1 }] }, { t: 'b, {', o: [] }] });
    assert.deepEqual(mendJson('{"e":[{"t":"a","o":[{"l":1}], {"t":"b"}],"n":"x"}'), { e: [{ t: 'a', o: [{ l: 1 }] }, { t: 'b' }], n: 'x' });
    assert.deepEqual(mendJson('{"e":[{"t":"a"],"n":"x"}'), { e: [{ t: 'a' }], n: 'x' });
    assert.deepEqual(mendJson('{"n":"x","l":[{"item":"Coin"},{"item":"Ri'), { n: 'x', l: [{ item: 'Coin' }, { item: 'Ri' }] });
    assert.deepEqual(mendJson('{"n":"x","blu'), { n: 'x' });
    assert.deepEqual(mendJson('{"e":[{"o":[1], {"o":[2]},"l":[3]}'), { e: [{ o: [1] }, { o: [2] }], l: [3] });
    assert.equal(mendJson('Sorry, no.'), null);
});

test('a made dungeon has nobody in it far above its level', async () => {
    const { dungeonFrom, buildDungeonRequest } = await import('../src/mission-make.js');
    const classes = normalizeGenericList(starterEnemies('fe'));
    const level = (c) => Number(c.meta.level);
    const plan = dungeonFrom({ name: 'Crypt', newMonsters: [{ name: 'Flood Giant', like: 'golem', strength: 'boss' }], monsters: ['golem', 'bandit'], boss: 'golem' }, { classes, level: 8 });
    assert.ok(level(plan.monsters[0]) <= 21, String(level(plan.monsters[0])));
    const m = readMission(plan.finish(() => ''), classes);
    for (const id of [m.boss.id, ...m.enemies.map(e => e.id)]) assert.ok(level(classes.find(c => c.id === id)) <= 16, id);
    assert.doesNotMatch(buildDungeonRequest({ world: 'x', words: { one: 'Mission' }, classes, level: 8 }).user, /golem/);
});

test('missions have a tab of their own in every world, and are still an activity', async () => {
    const { HUB_TABS, GENERIC_PRESET, normalizePreset } = await import('../src/activity-config-core.js');
    const presets = await import('../src/activity-presets.js');
    assert.ok(HUB_TABS.some(([id, label]) => id === 'missions' && label === 'Missions'));
    const worlds = [GENERIC_PRESET, ...Object.values(presets).flatMap(v => (v?.activities ? [v] : v && typeof v === 'object' ? Object.values(v).filter(x => x?.activities) : []))];
    assert.ok(worlds.length >= 3, 'the presets were found');
    for (const w of worlds) {
        const on = normalizePreset(w).activities.filter(a => a.tab === 'missions');
        assert.deepEqual(on.map(a => a.kind), ['mission'], w.id);
    }
});

test('a drawn mission: squad, commander, tiers, dice, and an end every time', async () => {
    const draw = await import('../src/mission-draw-core.js');
    assert.deepEqual([[1, 0], [5, 0], [6, 0], [14, 0], [15, 0], [20, -5], [4, 4], [8, -3]].map(([n, m]) => draw.readRoll(n, m).kind), ['miss', 'miss', 'hit', 'hit', 'strong', 'critical', 'hit', 'miss']);
    assert.deepEqual([30, 24, 20, 12, 5].map(l => draw.tierFor(l, 20)), ['S', 'A', 'B', 'C', 'D']);
    let seed = 7;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const pack of Object.keys(MISSION_PACKS)) {
        const classes = normalizeGenericList(starterEnemies(pack));
        const missions = missionsFor(packFor(pack, classes), classes);
        if (!missions.length) continue;
        const nameOf = (id) => classes.find(c => c.id === id)?.name || '';
        for (let i = 0; i < 120; i++) {
            const people = Array.from({ length: i % 6 }, (_, n) => ({ id: `p${n}`, name: `P${n}`, level: 40 }));
            const { mission, run } = draw.drawMission({ missions, people, player: { name: 'You', level: 40 }, nameOf }, { rng });
            assert.equal(run.squad.length, Math.min(4, people.length + 1));
            assert.equal(run.squad.filter(p => p.commander).length, 1);
            assert.ok(run.squad.filter(p => p.tier === 'S').length <= 1);
            assert.ok(run.foes.length && run.foes.every(f => f.name && f.name !== 'Enemy'));
            for (let n = 0; !run.over; n++) {
                assert.ok(n < draw.ROUNDS_MAX, 'it ends');
                for (const l of draw.playRound(mission, run, draw.ACTIONS[(i + n) % 4].id, { rng, nameOf })) assert.ok(l.text && !/undefined|NaN/.test(l.text), l.text);
            }
            assert.deepEqual(draw.playRound(mission, run, 'strike', { rng, nameOf }), []);
            const out = draw.settleDraw(run);
            assert.ok(out.people.every(p => /^[SABCD]$/.test(p.grade) && p.score >= 0 && p.score <= 100) && out.score >= 0 && out.score <= 100 && out.xp >= 0);
            if (run.over === 'fallen') assert.equal(out.finds, 0);
        }
    }
});

test('a drawn mission comes down to one fight: who waits there, what happens on the way, and how it is settled', async () => {
    const draw = await import('../src/mission-draw-core.js');
    let seed = 11;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const kinds = new Set();
    for (const pack of Object.keys(MISSION_PACKS)) {
        const classes = normalizeGenericList(starterEnemies(pack));
        const missions = missionsFor(packFor(pack, classes), classes);
        if (!missions.length) continue;
        const nameOf = (id) => classes.find(c => c.id === id)?.name || '';
        for (let i = 0; i < 200; i++) {
            const people = Array.from({ length: i % 6 }, (_, n) => ({ id: `p${n}`, name: `P${n}`, level: 40 }));
            const giants = i % 7 === 0;
            const { mission, run } = draw.drawMission({ missions, people, player: { name: 'You', level: 40 }, nameOf }, { rng });
            const boss = run.foes.some(f => f.boss);
            run.foes = draw.battleFoes(run, giants);
            assert.ok(run.foes.length >= 1 && run.foes.length <= Math.max(run.squad.length, 1) + 1 && run.foes.some(f => f.boss) === boss, `${run.foes.length} for ${run.squad.length}`);
            const terms = draw.battleTerms(run);
            assert.ok(terms.want > 0.5 && terms.want < 1 && terms.most > 0);
            const twist = draw.twistOnTheWay(mission, run, { rng, nameOf, giants });
            if (twist) { kinds.add(twist.kind); assert.ok(twist.title && twist.text && !/undefined/.test(twist.text)); }
            assert.ok(run.edge >= -1 && run.edge <= 2 && run.foes.length <= 6);
            const won = i % 3 === 0; const all = i % 3 === 1;
            const health = Object.fromEntries(run.squad.map((p, n) => [p.id, { health: all ? 0 : n ? 0 : 0.4, dealt: 1 }]));
            assert.ok(draw.takeBattle(run, { won, rounds: 6, par: 6, people: health }));
            assert.equal(run.over, won ? 'won' : all ? 'fallen' : 'left');
            assert.equal(draw.takeBattle(run, { won: true, people: {} }), false, 'a fight counts once');
            assert.equal(run.squad[0].hearts, all ? 0 : 1);
            const out = draw.settleDraw(run);
            assert.ok(out.people.every(p => /^[SABCD]$/.test(p.grade)) && out.xp >= 0 && out.score >= 0 && out.score <= 100);
        }
    }
    assert.deepEqual([...kinds].sort(), ['foe', 'friend', 'ground', 'object', 'personal']);
});

test('one or two people meet a smaller mission, and three or four the one that was written', () => {
    const party = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, health: 1 }));
    const classes = normalizeGenericList(starterEnemies('bleach'));
    for (const full of missionsFor(packFor('bleach', classes), classes)) for (const d of core.DIFFICULTIES) {
        const m = core.atDifficulty(full, d.id);
        const more = d.id === 'hard' ? 1 : 0;
        for (let i = 0; i < 20; i++) {
            for (const n of [1, 2]) {
                const run = core.startRun(m, party(n));
                const boss = 'boss';
                for (const [id, h] of Object.entries(run.holds)) if (id !== boss) assert.ok(h.foes.length <= n + more, `${m.id} ${d.id} for ${n}`);
                assert.ok(run.holds[boss].foes.length <= (n === 1 ? 1 : 2 + more));
            }
        }
        assert.ok(core.scaleOf(4).ease < core.scaleOf(1).ease && core.scaleOf(3) === core.scaleOf(4));
        assert.equal(core.guardsFor({ ...m, boss: { ...m.boss, guards: 2 } }, 4), Math.max(0, 2 + d.foes));
    }
    const m = core.atDifficulty(missionsFor(packFor('bleach', classes), classes)[0], 'easy');
    const run = Object.assign(core.startRun(m, party(1)), { boss: true, wins: 2, rounds: 4, par: 8 });
    const rated = core.rateRun(core.onMap(m, run), run);
    assert.ok(!rated.parts.some(p => p.id === 'standing') && rated.parts.reduce((n, p) => n + p.of, 0) === 100);
});

test('the missions of a chat are remembered, tidied and capped', async () => {
    const store = await import('../src/activity-store-core.js');
    const one = { at: 5, name: 'Night Patrol', difficulty: 'hard', over: 'won', grade: 'A', score: 80, with: ['P1'], report: 'They went.' };
    const log = store.normalizeMissionLog([{ name: 'no grade' }, null, ...Array.from({ length: 60 }, () => one)]);
    assert.equal(log.length, store.MISSION_LOG_MAX);
    assert.equal(log[0].report, 'They went.');
    assert.deepEqual(store.normalizeActivityStore({ missionLog: 'x' }).missionLog, []);
});

test('nobody is without a sheet for long: balanced by itself, or leaning the way that was picked', async () => {
    const S = await import('../src/combat-starter.js');
    const { hasTypeData, getTypeData } = await import('../src/combat-store.js');
    const { BUILTIN_TYPES } = await import('../src/combat-builtins.js');
    const { genericSheet } = await import('../src/combat-generic.js');
    for (const type of Object.values(BUILTIN_TYPES)) {
        const enemies = normalizeGenericList(starterEnemies(type.id)).map(genericSheet);
        const auto = S.starterSheet(type, { enemies, level: 20 });
        for (const b of S.buildsFor(type)) {
            const sheet = S.starterSheet(type, { enemies, level: 20, build: b.id });
            for (const s of type.stats) if (sheet.stats[s.id] !== undefined) assert.ok(sheet.stats[s.id] >= (s.scale?.min ?? 0) && sheet.stats[s.id] <= (s.scale?.max ?? Infinity), `${type.id} ${b.id} ${s.id}`);
            assert.ok(sheet.prof && sheet.profs[sheet.prof], `${type.id} ${b.id} has something to fight with`);
            if (b.id !== 'auto') assert.notDeepEqual(sheet.stats, auto.stats);
            const record = { name: 'New' };
            assert.ok(S.giveSheet(record, type, sheet) && hasTypeData(record, type.dataKey));
            assert.equal(S.starterLevel(type, [record]), 20);
            const before = JSON.stringify(getTypeData(record, type.dataKey).stats);
            assert.equal(S.giveSheet(record, type, auto), false, 'a sheet somebody has is never replaced');
            assert.equal(JSON.stringify(getTypeData(record, type.dataKey).stats), before);
        }
    }
});

test('enemies are made for the party: weak or strong, by the difficulty, each still different from the others', async () => {
    const B = await import('../src/mission-balance.js');
    const { BUILTIN_TYPES } = await import('../src/combat-builtins.js');
    const { genericSheet } = await import('../src/combat-generic.js');
    for (const type of Object.values(BUILTIN_TYPES)) {
        const classes = normalizeGenericList(starterEnemies(type.id));
        const m = missionsFor(packFor(type.id, classes), classes)[0];
        const sheets = m.enemies.map(e => genericSheet(classes.find(c => c.id === e.id)));
        const boss = genericSheet(classes.find(c => c.id === m.boss.id));
        const party = (n) => Array.from({ length: 3 }, () => ({ stats: Object.fromEntries(type.stats.filter(s => s.id !== 'mov').map(s => [s.id, n])), meta: {}, profs: {}, pools: {} }));
        const avg = (list) => list.reduce((a, d) => a + B.sizeOf(type, d).stat, 0) / list.length;
        const top = Math.max(...type.stats.filter(s => s.id !== 'hp' && s.id !== 'mov').map(s => s.scale?.max ?? 100));
        for (const n of [12, Math.round(top * 0.6)]) for (const [id, by] of Object.entries(B.STRENGTH)) {
            const scale = B.partyScale(type, party(n), sheets, id);
            const got = avg(sheets.map(s => B.fitFoe(type, s, scale)));
            assert.ok(Math.abs(got - n * by) <= Math.max(1.5, n * 0.12), `${type.id} ${id} ${n}: ${got}`);
            assert.ok(B.sizeOf(type, B.fitFoe(type, boss, scale)).stat >= got * 0.95, `${type.id}: the boss is still the boss`);
        }
        assert.deepEqual(B.partyScale(type, [], sheets, 'hard'), { stat: 1, health: 1 });
    }
});

test('several people can be asked at once, with the enemies told apart', async () => {
    const { buildGroupRequest } = await import('../src/activity-talk-core.js');
    const req = buildGroupRequest({ names: ['Ann', 'Hollow 1'], user: 'Me', activity: 'hollow hunt', enemies: [{ name: 'Hollow 1', note: 'Hungry.' }], people: [{ name: 'Ann', about: 'A healer.' }], playerText: 'Ready?', how: 'HOW', stateText: 'S' });
    assert.match(req.system, /ABOUT Ann/);
    assert.match(req.system, /Enemies, not friends: Hollow 1 \(Hungry\.\)/);
    assert.ok(req.system.endsWith('HOW') && req.user === 'Me: Ready?');
});

test('a starting weapon fits who they are, is given once, and never takes the place of one they put away', async () => {
    const { giveWeapons } = await import('../src/combat-starting-weapon.js');
    const { equip } = await import('../src/combat-edit.js');
    const { BUILTIN_TYPES } = await import('../src/combat-builtins.js');
    const { startFight, offeredActions, activeAbilities } = await import('../src/combat-fight.js');
    const type = BUILTIN_TYPES.bleach;
    const stats = Object.fromEntries(type.stats.map(s => [s.id, 40]));
    const who = (category, faction, ranks) => ({ id: category, name: 'Somebody', category, combat: { version: 2, types: { bleach: { stats, meta: { faction, level: 20 }, profs: Object.fromEntries(Object.entries(ranks).map(([k, rank]) => [k, { rank, xp: 0 }])), pools: {}, history: [], abilities: [] } } } });
    const attacks = (r) => { const f = startFight(type, [{ id: 'p', name: 'p', side: 'player', data: r.combat.types.bleach }, { id: 'f', name: 'f', side: 'foe', data: r.combat.types.bleach }], { mode: 'fight', seed: 1 }).fighters.p; return { f, names: offeredActions(type, f.view, f.weapon, activeAbilities(f), 'fight', f.loadout, {}).map(a => a.key) }; };

    const hollow = who('Hollow', 'Arrancar', { hakuda: 'B', cero: 'B', bala: 'D' });
    assert.deepEqual(giveWeapons(type, hollow), ['Fists']);
    assert.ok(['cero', 'bala'].every(k => attacks(hollow).names.includes(k)), 'fists on the sheet leave a cero alone');
    const arrancar = who('Espada', 'Arrancar', { zanjutsu: 'C', hakuda: 'B', cero: 'B' });
    giveWeapons(type, arrancar);
    assert.ok(attacks(arrancar).f.loadout.main.kind === 'zanpakuto' && attacks(arrancar).names.includes('cero'), 'and so does a blade');
    const vizard = who('Vizard', 'Vizard', { zanjutsu: 'B', cero: 'C', bala: 'D' });
    giveWeapons(type, vizard);
    assert.ok(attacks(vizard).names.includes('cero'));

    // Far better at Kidō than with a nameless sealed blade: she fights with Kidō. A blade with a name is used.
    const caster = who('Soul Society', 'Shinigami', { zanjutsu: 'C', kido: 'S' });
    const gear = (name) => { caster.combat.types.bleach.gear = { items: [{ id: 'g1', name, kind: 'zanpakuto', tier: 'sealed' }, { id: 'g2', name: 'Kidō', kind: 'kido_art', tier: 'high' }], equipped: { main: 'g1', off: null, focus: 'g2' }, belt: [] }; return attacks(caster); };
    const hers = gear('Zanpakutō');
    assert.ok(hers.f.loadout.main.sheathed && hers.names.includes('kido_bolt') && !hers.names.includes('cero') && !hers.names.includes('slash'));
    assert.ok(!gear('Tobiume').f.loadout.main.sheathed);

    assert.deepEqual(giveWeapons(type, arrancar), [], 'only once');
    equip(arrancar, type, 'main', null);
    arrancar.combat.types.bleach.gear.items = [];
    assert.deepEqual(giveWeapons(type, arrancar), [], 'put away by hand: left alone');
});

test('who is down at the end recovers, unless the player says they died', async () => {
    const m = mission(); const run = start();
    assert.deepEqual(core.fallenOf(run), []);
    run.party[1].health = 0;
    const row = (l) => l.join(' and ');
    assert.deepEqual(core.fallenOf(run).map(p => p.id), ['x']);
    assert.match(core.fallenStory(core.fallenOf(run), [], row).join(' '), /^Ada fell on the way.*will recover\.$/);
    const told = core.fallenStory([...core.fallenOf(run), { id: 'y', name: 'Bo' }], ['x'], row);
    assert.equal(told.length, 2);
    assert.match(told[0], /Ada fell there and died/); assert.match(told[1], /Bo .*recover/);
    const { activityReport } = await import('../src/activity-record.js');
    assert.match(activityReport({ label: 'Hunt', user: 'You', partners: ['Ada'], grade: 'perfect', lost: ['Ada'] }), /You and Ada .*not everybody came back alive/);
    assert.match(activityReport({ label: 'Hunt', user: 'You', partners: ['Ada'], grade: 'perfect' }), /went perfectly/);
    const { normalizeActivityStore } = await import('../src/activity-store-core.js');
    const kept = normalizeActivityStore({ missionDead: [{ id: 'x', name: 'Ada', from: 'Cave' }, { id: 'x', name: 'Ada' }, { name: 'no id' }, null], missionLog: [{ name: 'Cave', grade: 'S', died: 'Ada' }] });
    assert.deepEqual([kept.missionDead.map(p => p.name), kept.missionLog[0].died], [['Ada'], 'Ada']);
    assert.deepEqual(normalizeActivityStore({}).missionDead, []);
});

test('Share a Meal is an activity in every world, with food from the pack first', async () => {
    const { mealChoices } = await import('../src/activity-harvest-core.js');
    const { GENERIC_PRESET, normalizePreset } = await import('../src/activity-config-core.js');
    const { FIRE_EMBLEM_PRESET, BLEACH_PRESET } = await import('../src/activity-presets.js');
    for (const w of [GENERIC_PRESET, FIRE_EMBLEM_PRESET, BLEACH_PRESET]) assert.equal(normalizePreset(w).activities.find(a => a.kind === 'meal')?.tab, 'leisure', w.id);
    const got = mealChoices([{ id: 'stew', name: 'Stew' }, { id: 'pie', name: 'Pie' }], [{ name: 'stew', qty: 2, note: 'perfectly cooked' }, { name: 'Iron' }, { name: 'Pie', note: 'burnt beyond saving' }, { name: 'Old roast', note: 'well cooked' }]);
    assert.deepEqual(got.map(c => [c.recipe.name, c.grade, c.own]), [['Stew', 'perfect', true], ['Old roast', 'good', true], ['Stew', 'fair', false], ['Pie', 'fair', false]]);
    assert.equal(new Set(got.map(c => c.id)).size, got.length);
});

test('a chest is only called empty when nothing is in it: keepsakes to choose from are not nothing', () => {
    const m = mission(); const run = start();
    go(m, run, 'b'); win(m, run); if (run.offer) core.takeOffer(run);
    go(m, run, 'c');
    const out = core.openChest(m, run, { rng: seeded(3) });
    assert.deepEqual(out.loot, []);
    assert.ok(run.offer.length > 1);
    assert.equal(core.chestWord(run), 'Choose one');
    run.offer = run.offer.slice(0, 1);
    assert.equal(core.chestWord(run), 'A keepsake');
    run.offer = null;
    assert.equal(core.chestWord(run), 'Empty');
});

test('a mission that was given up is not a defeat', async () => {
    const run = start();
    assert.equal(core.gaveUp(run), false, 'still under way');
    run.over = 'fallen';
    assert.equal(core.gaveUp(run), true, 'somebody still stood');
    for (const p of run.party) p.health = 0;
    assert.equal(core.gaveUp(run), false, 'everybody is down: a defeat');
    run.over = 'won';
    assert.equal(core.gaveUp(run), false);
    const store = await import('../src/activity-store-core.js');
    const kept = store.normalizeMissionLog([{ at: 5, name: 'Night Patrol', difficulty: 'hard', over: 'quit', grade: 'D', score: 10, with: [], report: '' }]);
    assert.equal(kept[0].over, 'quit');
});
