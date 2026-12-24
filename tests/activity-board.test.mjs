import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBoard, abilityOf, normalizeHighScores, highScoreKey, passedText, pickChallenger } from '../src/activity-board-core.js';
import { toBeat } from '../src/activity-board-core.js';
import { normalizeBests, topScore } from '../src/activity-drill-moves-core.js';
import { normalizeActivitySettings } from '../src/activity-config-core.js';
import { normalizeActivityStore } from '../src/activity-store-core.js';

const people = Array.from({ length: 30 }, (_, i) => ({ name: `P${i}`, ability: i / 40 }));

test('the skilled stand near the top, the same each time, and below a faultless score', () => {
    const a = makeBoard({ board: 'x', people, top: 5000, show: 30 }); const b = makeBoard({ board: 'x', people, top: 5000, show: 30 });
    assert.deepEqual(a, b);
    assert.equal(a.place, 0); assert.equal(a.count, 30);
    assert.ok(a.rows[0].points < 5000 && a.rows.at(-1).points > 500);
    const place = (n) => a.rows.find(r => r.name === n).place;
    assert.ok(place('P29') <= 5 && place('P28') <= 6 && place('P0') >= 24);
    assert.notDeepEqual(makeBoard({ board: 'y', people, top: 5000, show: 30 }).rows.map(r => r.name), a.rows.map(r => r.name), 'another board has another order');
    assert.ok(abilityOf({ rank: 1 }) > abilityOf({ speed: 1 }));
});

test('the player is placed among them, with who is next, and the partner is always listed', () => {
    const b = makeBoard({ board: 'x', people, top: 5000, player: { name: 'Me', points: 2600 }, keep: 'p0' });
    const me = b.rows.find(r => r.me);
    assert.equal(me.place, b.place);
    assert.ok(b.next.points >= 2600 && b.rows.some(r => r.place === b.place - 1) && b.rows.some(r => r.name === 'P0'));
    const first = makeBoard({ board: 'x', people, top: 5000, player: { name: 'Me', points: 9999 } });
    assert.equal(first.place, 1); assert.equal(first.next, null);
    assert.equal(makeBoard({ board: 'x', people: [...people, { name: 'me', ability: 1 }, people[0]], top: 5000, player: { name: 'Me', points: 5 } }).count, 31, 'nobody is listed twice');
    assert.equal(makeBoard({ board: 'x', people: [], top: 5000 }).count, 0);
});

test('high scores are kept by world and player, and repaired', () => {
    const key = highScoreKey('fe', ' Byleth ');
    assert.equal(key, 'fe|byleth');
    const s = normalizeActivitySettings({ highScores: { [key]: { moving: { points: 1200.4, combo: 5 }, bad: { points: 'x' } }, nonsense: 4, 'bc|a': {} } });
    assert.deepEqual(Object.keys(s.highScores), [key]);
    assert.equal(s.highScores[key].moving.points, 1200); assert.equal(s.highScores[key].bad, undefined);
    assert.deepEqual(normalizeHighScores(null, normalizeBests), {});
    assert.ok(topScore(12) > topScore(8) && topScore(12, 'track') > topScore(12));
});

test('a new best names whose score it beat: a rival first, then the partner', () => {
    const all = [{ name: 'A', points: 900 }, { name: 'B', points: 700 }, { name: 'C', points: 600 }, { name: 'D', points: 500 }, { name: 'Me', points: 800, me: true }];
    const say = (o) => passedText({ all, player: 'Me', label: 'Archery', before: 400, after: 800, ...o });
    assert.match(say({}), /beating B, C and 1 other, and now stands number 2 of 5/);
    assert.match(say({ partner: 'd' }), /beating D, B and 1 other/);
    assert.match(say({ beaten: { c: { points: 600 } } }), /winning the place back from C, B/);
    assert.equal(say({ before: 750 }), ''); assert.equal(say({ after: 300 }), '');
    assert.match(say({ after: 950, before: 800 }), /beating A, and now stands first of 5/);
});

test('somebody near the player can beat the score, and it stays on the board', () => {
    const player = { name: 'Me', points: 2600 };
    const b = makeBoard({ board: 'x', people, top: 5000, player });
    for (let i = 0; i < 50; i++) {
        const who = pickChallenger({ all: b.all, top: 5000, rng: () => i / 50 });
        assert.ok(who.points > 2600 && who.points <= 5000 && b.all.find(r => r.name === who.name).points <= 2600);
        const after = makeBoard({ board: 'x', people, top: 5000, player, beaten: { [who.name.toLowerCase()]: who } });
        assert.equal(after.place, b.place + 1); assert.equal(after.rival, who.name);
    }
    assert.equal(pickChallenger({ all: [{ name: 'Me', points: 5000, me: true }, { name: 'A', points: 4900 }], top: 5000 }), null);
    assert.equal(pickChallenger({ all: [{ name: 'A', points: 1 }], top: 5000 }), null);
    const kept = normalizeActivityStore({ rivalDay: 'd', boards: { x: { label: 'L', profs: ['bow'], top: 5000, beaten: { A: { points: 9 } } }, bad: 3 } });
    assert.deepEqual(kept.boards, { x: { label: 'L', profs: ['bow'], top: 5000, beaten: { a: { points: 9, day: '' } } } });
});

test('alone, the next score to beat is the lowest above your best, then the one after it; a partner comes first', () => {
    const all = [{ name: 'Shamir', points: 900 }, { name: 'Ashe', points: 700 }, { name: 'Me', points: 500, me: true }, { name: 'Lena', points: 400 }];
    const at = (now, partner) => toBeat({ all, now, partner });
    assert.deepEqual(at(0), { name: 'Ashe', points: 700, best: 500 }); assert.equal(at(700).name, 'Shamir'); assert.equal(at(650).name, 'Ashe'); assert.equal(at(901).name, '');
    assert.equal(at(100, 'lena').name, 'Lena'); assert.equal(at(401, 'Lena').name, 'Ashe'); assert.equal(at(0, 'Nobody').name, 'Ashe');
    assert.equal(toBeat({ all: all.slice(3) }).name, 'Lena'); assert.deepEqual(toBeat(), { name: '', points: 0, best: 0 });
});
