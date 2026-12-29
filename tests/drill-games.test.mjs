import test from 'node:test';
import assert from 'node:assert/strict';
import { DRILLS, gameText, gameOptions, mayPlayGame, crestOf, guardOf, resultsOf, worldOfGame, topOfGame } from '../src/drill-games/index.js';
import { TEXTS } from '../src/drill-games/texts.js';
import { advance, stars } from '../src/drill-games/kit.js';
import { gradeOf, scoreOf } from '../src/activity-drill-core.js';
import { groundOf } from '../modules/activities/games/drill-stage/cutout.js';
import { play } from './drill-bots/robots.mjs';

/** Plays a game to its end, or for four minutes. */
function run(id, level, how, care, seed) {
    const s = DRILLS[id].make({ W: seed % 2 ? 960 : 540, level, seed, crest: ['flame', 'seiros', 'riegan'][seed % 3], kin: ['reiatsu', 'hierro', 'blut'][seed % 3] });
    for (let n = 0; n < 60 * 240 && !s.over; n++) { advance(DRILLS, s, 1 / 60, play(s, how, care)); s.events.length = 0; }
    return s;
}
const NEED = { relaxed: 2.4, normal: 2.1, hard: 1.1 };
for (const id of Object.keys(DRILLS)) {
    test(`${id}: a careful player ends it well with one button and with the pointer alone, a careless one does not`, () => {
        for (const how of ['key', 'point']) for (const level of ['relaxed', 'normal', 'hard']) {
            const games = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(seed => run(id, level, how, 1, seed));
            assert.ok(games.every(s => s.over), `${how} ${level}: every game ends`);
            const got = games.reduce((n, s) => n + stars(s), 0) / games.length;
            assert.ok(got >= NEED[level], `${how} ${level}: ${got} stars`);
        }
        const idle = [1, 2].map((seed) => { const s = DRILLS[id].make({ level: 'hard', seed }); for (let n = 0; n < 60 * 240 && !s.over; n++) { advance(DRILLS, s, 1 / 60, { x: 0, y: 0, turn: 0 }); s.events.length = 0; } return stars(s); });
        assert.deepEqual(idle, [0, 0], 'doing nothing earns nothing');
    });
}

test('every game has its words, with the teacher\'s name in them, and none names a character of a series', () => {
    assert.deepEqual(Object.keys(TEXTS).sort(), Object.keys(DRILLS).sort());
    for (const id of Object.keys(DRILLS)) {
        const t = gameText(id, 'Catherine'); const all = Object.values(t).flat().join(' ');
        for (const k of ['name', 'aim', 'point', 'key', 'big', 'start']) assert.ok(t[k], `${id} ${k}`);
        assert.match(all, /Catherine/, `${id} never names its teacher`);
        assert.equal(t.won.length, 3); assert.doesNotMatch(all, /\{|<|Asta|Yami|Noelle|Ichigo|Byleth/); assert.ok(topOfGame(id) > 100);
        assert.doesNotMatch(Object.values(gameText(id)).flat().join(' '), /\{teacher|(^|[.!?] )your teacher/);
        assert.equal(DRILLS[id].make({ seed: 2 }).id, id);
    }
    assert.equal(worldOfGame('kata'), 'fe'); assert.equal(worldOfGame('guard'), 'bleach'); assert.equal(worldOfGame('training'), 'devil'); assert.equal(worldOfGame('riding'), 'bc');
});

test('some games are only for some people', () => {
    const ok = (id, data, card) => mayPlayGame(id, data, card).ok;
    assert.equal(ok('sword', null, null), true);
    assert.equal(ok('cero', { meta: { faction: 'Arrancar' } }), true); assert.equal(ok('cero', { meta: { faction: 'Vizard' } }), true); assert.equal(ok('cero', { meta: { faction: 'Shinigami' } }), false); assert.equal(ok('cero', { meta: { faction: 'Quincy' } }), false);
    assert.equal(ok('fullbring', { meta: { faction: 'Fullbringer' } }), true); assert.equal(ok('fullbring', { meta: { faction: 'Shinigami' } }), false);
    assert.equal(ok('relic', { abilities: [{ id: 'crest_riegan' }] }), true); assert.equal(ok('relic', { abilities: [] }), false);
    assert.equal(ok('training', { meta: {} }, { name: 'Asta' }), true); assert.equal(ok('training', { meta: {} }, { name: 'Noelle' }), false); assert.equal(ok('training', { gear: 'Demon-Slayer, an anti-magic sword' }, { name: 'X' }), true);
    assert.equal(ok('relic', { abilities: [] }, { name: 'Byleth' }), true); assert.equal(ok('relic', { abilities: [] }, { name: 'Raphael' }), false); assert.equal(ok('relic', null, null), false);
    for (const [about, id] of [['| **Crest:** Minor Crest of Lamine | Views: none', 'lamine'], ['Crest Required: Crest of Indech (Secret)', 'indech'], ['She possesses the Crest of Macuil.', 'macuil'], ['A wooden pendant of the Crest of Seiros hangs from his neck.', ''], ['Major Crest of The Beast', 'beast']]) assert.equal(crestOf(null, { name: 'Somebody', about }), id, about);
    assert.equal(crestOf({ abilities: ['crest_noa'] }, { name: 'Byleth' }), 'noa'); assert.deepEqual(gameOptions('relic', null, { name: 'Sylvain Jose Gautier' }), { crest: 'gautier' }); assert.equal(crestOf(null, { name: 'Nobody', tags: ['Crest of Macuil'] }), 'macuil');
    assert.equal(crestOf({ abilities: ['Crest of Blaiddyd'] }), 'blaiddyd'); assert.equal(crestOf({ abilities: ['Major Crest of the Beast'] }), 'beast'); assert.equal(crestOf({ abilities: [{ id: 'crest_of_flames' }] }), 'flame'); assert.equal(crestOf(null), '');
    assert.equal(guardOf({ meta: { faction: 'Arrancar' } }), 'hierro'); assert.equal(guardOf({ meta: { faction: 'Quincy' } }), 'blut'); assert.equal(guardOf(null), 'reiatsu');
    assert.deepEqual(gameOptions('guard', { meta: { faction: 'Quincy' } }), { kin: 'blut' }); assert.deepEqual(gameOptions('sword', null), {});
});

test('stars become the grade: three perfect, two good, one fair, a lost game poor', () => {
    const at = (good, more = {}) => resultsOf({ good, slips: 0, total: 100, over: 'done', ...more });
    for (const [from, to, grade] of [[85, 100, 'perfect'], [60, 84, 'good'], [30, 59, 'fair'], [0, 29, 'poor']]) for (let g = from; g <= to; g++) assert.equal(gradeOf(at(g)), grade, `${g}%`);
    assert.equal(gradeOf(at(95, { over: 'lost' })), 'poor'); assert.equal(at(50).length, 10); assert.equal(scoreOf(at(100)), 1);
    let last = 0; for (let g = 0; g <= 100; g++) { const v = scoreOf(at(g)); assert.ok(v >= last, `${g}%`); last = v; }
});

test('a portrait is cut out only from a plain ground', () => {
    const w = 60; const h = 60; const px = new Uint8ClampedArray(w * h * 4).fill(255);
    const inside = (x, y) => x > 18 && x < 42 && y > 12;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) px.set([90, 40, 30, 255], (y * w + x) * 4);
    const cut = groundOf(px, w, h); assert.equal(cut.plain, true); assert.equal(cut.ground[0], 1); assert.equal(cut.ground[30 * w + 30], 0);
    for (let i = 0; i < w * h; i++) px.set([(i * 53) % 256, (i * 97) % 256, (i * 31) % 256, 255], i * 4);
    assert.deepEqual(groundOf(px, w, h), { plain: false, ground: null });
});

test('the lines of a Crest are read from its picture', async () => {
    const { linesOf } = await import('../src/drill-games/crest-lines.js'); const N = 64, px = new Uint8Array(N * N);
    // A ring with a staff through its middle, three pixels thick, as the pictures are.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.abs(Math.hypot(x - 32, y - 32) - 18) < 1.6 || (Math.abs(x - 32) < 1.6 && y > 3 && y < 61)) px[y * N + x] = 255;
    const lines = linesOf(px, N, N); assert.ok(lines.length >= 2 && lines.length <= 5, `${lines.length} lines`);
    const all = lines.flat(); assert.ok(all.every(p => Math.abs(p[0]) <= 1.01 && Math.abs(p[1]) <= 1.01)); assert.ok(lines.some(l => l.every(p => Math.abs(p[0]) < 0.08) && Math.abs(l[0][1] - l.at(-1)[1]) > 1.8), 'the staff is one line');
    assert.ok(all.every(([x, y]) => Math.abs(x) < 0.09 || Math.abs(Math.hypot(x, y) - 18 / 28.5) < 0.07), 'nothing beside the sign');
    assert.deepEqual(linesOf(new Uint8Array(N * N), N, N), []); assert.ok(linesOf(new Uint8Array(N * N).fill(255), N, N).length <= 26);
    const s = DRILLS.relic.make({ W: 760, seed: 1, level: 'normal', crest: 'seiros', lines }); assert.equal(s.crest, 'seiros'); assert.ok(s.rounds.flat().every(n => n < s.main));
    const { play } = await import('./drill-bots/robots.mjs'); for (let i = 0; i < 60 * 240 && !s.over; i++) advance(DRILLS, s, 1 / 60, play(s, 'point', 1)); assert.equal(s.over, 'done'); assert.ok(stars(s) >= 2, `${stars(s)} stars`);
});
