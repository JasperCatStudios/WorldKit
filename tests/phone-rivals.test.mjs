import test from 'node:test';
import assert from 'node:assert/strict';
import { rivalSettings, RIVAL_DEFAULTS, dislikers, rivalReason, dislikeNote, pickRival } from '../src/phone-rivals-core.js';
import { circleMates, inviteDue, countInvite } from '../src/phone-invites-core.js';
import { countsIn } from '../src/cognition-circles-core.js';

const circles = [
    { id: 'eagles', name: 'Black Eagles', parentId: '', members: [{ key: 'h', role: '' }, { key: 'f', role: 'former member' }], aliases: [] },
    { id: 'lions', name: 'Blue Lions', parentId: '', members: [{ key: 'p', role: '' }, { key: 'd', role: '' }, { key: 's', role: '' }], aliases: [] },
    { id: 'church', name: 'Church', parentId: '', members: [{ key: 'r', role: '' }], aliases: [] },
];
const people = [{ name: 'Hubert', key: 'h' }, { name: 'Ferdie', key: 'f' }, { name: 'Dimitri', key: 'd' }, { name: 'Sylvain', key: 's' }, { name: 'Rhea', key: 'r' }, { name: 'Nobody', key: '' }];
const bands = { eagles: 'hostile', church: 'cold' };
const bandOf = (id) => bands[id] || 'neutral';

test('settings: on by default, numbers held in range', () => {
    assert.deepEqual(rivalSettings({}), { ...RIVAL_DEFAULTS });
    assert.deepEqual(rivalSettings({ rivalTexts: false, rivalMinutes: 3, rivalPerDay: 50 }), { rivalTexts: false, rivalMinutes: 10, rivalPerDay: 20 });
});

test('who dislikes the player: members of a circle that dislikes them, and enemies', () => {
    const rel = { Sylvain: { status: 'rival', stance_tags: ['hostile'] } };
    const got = dislikers({ circles, people, bandOf, relationOf: (n) => rel[n] || null, countsIn });
    assert.deepEqual([...got], [
        ['Hubert', { enemy: false, circle: 'Black Eagles', band: 'hostile' }],
        ['Sylvain', { enemy: true, circle: '', band: '' }],
        ['Rhea', { enemy: false, circle: 'Church', band: 'cold' }],
    ]);
    assert.ok(!got.has('Ferdie'), 'a former member does not share the view');
    assert.ok(!got.has('Dimitri'), 'a neutral circle is no dislike');
});

test('with no circles (Cognition circles off), only enemies count; with no reputations, nobody by circle', () => {
    assert.deepEqual([...dislikers({ people, relationOf: (n) => (n === 'Rhea' ? { status: 'enemy' } : null), countsIn }).keys()], ['Rhea']);
    assert.equal(dislikers({ circles, people, countsIn }).size, 0);
});

test('people who dislike the player are left out of invites', () => {
    // An enemy who shares a circle with the player gets no invite; nor does anyone in a circle that dislikes the player.
    const mates = circleMates({ circles, player: 'p', people, countsIn, bandOf, enemy: (n) => n === 'Sylvain' });
    assert.deepEqual([...mates.keys()], ['Dimitri']);
});

test('the reason: how they feel, and never an invite', () => {
    const r = rivalReason({ user: 'Byleth', circle: 'Black Eagles', band: 'hostile' });
    assert.match(r, /Black Eagles hates them/);
    assert.match(r, /Do not invite them to anything/);
    assert.match(rivalReason({ user: 'Byleth', enemy: true }), /as an enemy/);
    assert.match(rivalReason({ user: 'Byleth', circle: 'Church', band: 'cold' }), /dislikes them/);
    assert.equal(dislikeNote(null, 'Byleth'), '');
    assert.match(dislikeNote({ enemy: false, circle: 'Church', band: 'cold' }, 'Byleth'), /Church dislikes Byleth/);
});

test('who writes: not the last one twice when anybody else can', () => {
    assert.equal(pickRival(['Hubert', 'Rhea'], { last: 'Hubert', rand: () => 0 }), 'Rhea');
    assert.equal(pickRival(['Hubert'], { last: 'Hubert' }), 'Hubert');
    assert.equal(pickRival([]), '');
});

test('how often: about the average, within the most a day', () => {
    const cfg = { mode: 'random', randomMinutes: 240, perDay: 2 };
    let st = countInvite({}, { now: 0, day: 'Mon' });
    st = countInvite(st, { now: 0, day: 'Mon' });
    assert.equal(inviteDue(cfg, st, { now: 999 * 60000, day: 'Mon' }, () => 0), false, 'two a day at most');
    assert.equal(inviteDue(cfg, st, { now: 999 * 60000, day: 'Tue' }, () => 0), true);
});
