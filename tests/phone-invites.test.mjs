import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeInvites, INVITE_DEFAULTS, normalizeInviteState, countInvite, inviteDue, recentPeople, seesAsEnemy, circleMates,
    pickSender, invitableActivities, pickInvite, pickPin, inviteReason, answerText, normalizeInvite, inviteStatus,
} from '../src/phone-invites-core.js';
import { countsIn } from '../src/cognition-circles-core.js';
import { GENERIC_ACTIVITIES } from '../src/activity-config-core.js';
import { isShownImagePath, pickSendable } from '../src/gallery-core.js';

const DAY = 86400000;
const NOW = 1_800_000_000_000;
const seq = (...xs) => { let i = 0; return () => xs[Math.min(i++, xs.length - 1)]; };

test('settings: defaults, repairs and the four modes', () => {
    assert.deepEqual(normalizeInvites(undefined), { ...INVITE_DEFAULTS });
    const r = normalizeInvites({ mode: 'weekly', everyMinutes: 2, randomMinutes: '90', perDay: 99, activities: false, pins: 'yes' });
    assert.equal(r.mode, 'random');
    assert.equal(r.everyMinutes, 10);
    assert.equal(r.randomMinutes, 90);
    assert.equal(r.perDay, 20);
    assert.equal(r.activities, false);
    assert.equal(r.pins, true);
    for (const mode of ['off', 'manual', 'every', 'random']) assert.equal(normalizeInvites({ mode }).mode, mode);
});

test('off and manual never send by themselves', () => {
    for (const mode of ['off', 'manual']) assert.equal(inviteDue({ mode }, {}, { now: NOW, day: 'd' }, () => 0), false);
});

test('every: by the story clock when there is one, else the real clock', () => {
    const cfg = { mode: 'every', everyMinutes: 120 };
    const st = countInvite({}, { now: NOW, sc: 5_000_000, day: 'Mon' });
    assert.equal(inviteDue(cfg, st, { now: NOW + 3 * 3600000, day: 'Mon', storyMs: 5_000_000 + 60 * 60000 }), false, 'an hour of story is not two');
    assert.equal(inviteDue(cfg, st, { now: NOW + 60000, day: 'Mon', storyMs: 5_000_000 + 121 * 60000 }), true);
    const real = countInvite({}, { now: NOW, day: 'Mon' });
    assert.equal(inviteDue(cfg, real, { now: NOW + 119 * 60000, day: 'Mon' }), false);
    assert.equal(inviteDue(cfg, real, { now: NOW + 121 * 60000, day: 'Mon' }), true);
    assert.equal(inviteDue(cfg, {}, { now: NOW, day: 'Mon' }), true, 'the first one comes at once');
});

test('random: never right after one, and about as often as asked on average', () => {
    const cfg = { mode: 'random', randomMinutes: 100, perDay: 20 };
    const st = countInvite({}, { now: NOW, day: 'd' });
    assert.equal(inviteDue(cfg, st, { now: NOW + 20 * 60000, day: 'd' }, () => 0), false, 'within a quarter of the average');
    // A simulation: a tick a minute, the gap between invites averages the setting.
    let s = {}; let rnd = 12345; const rand = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
    const gaps = []; let last = 0;
    for (let m = 0; m < 200000; m++) {
        const now = NOW + m * 60000;
        if (inviteDue(cfg, s, { now, day: String(Math.floor(m / 1e9)) }, rand)) { if (last) gaps.push(m - last); last = m; s = countInvite(s, { now, day: '0' }); s.today = 0; }
    }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    assert.ok(mean > 85 && mean < 115, `mean gap ${mean}`);
});

test('the most a day holds, and a new day starts again', () => {
    const cfg = { mode: 'every', everyMinutes: 10, perDay: 2 };
    let st = countInvite({}, { now: NOW, day: 'Mon' });
    st = countInvite(st, { now: NOW, day: 'Mon' });
    assert.equal(st.today, 2);
    assert.equal(inviteDue(cfg, st, { now: NOW + DAY, day: 'Mon' }), false);
    assert.equal(inviteDue(cfg, st, { now: NOW + DAY, day: 'Tue' }), true);
    assert.equal(countInvite(st, { now: NOW, day: 'Tue' }).today, 1);
});

test('recent people: texts and activities within the days, and the story', () => {
    const got = recentPeople({
        texts: [{ name: 'Mira', ts: NOW - 2 * DAY }, { name: 'Old', ts: NOW - 30 * DAY }],
        activities: [{ at: NOW - DAY, partners: ['Toru', 'Mira'] }, { at: NOW - 40 * DAY, partners: ['Gone'] }],
        story: ['Sena'], now: NOW, days: 7,
    });
    assert.deepEqual([...got], [['Mira', 'texted'], ['Toru', 'activity'], ['Sena', 'story']]);
});

const circles = [
    { id: 'lions', name: 'Blue Lions', parentId: '', members: [{ key: 'p', role: 'member' }, { key: 'a', role: '' }, { key: 'b', role: 'former member' }], aliases: [] },
    { id: 'guard', name: 'Guard', parentId: '', members: [{ key: 'c', role: '' }], aliases: [] },
    { id: 'squad', name: 'Squad 4', parentId: 'lions', members: [{ key: 'd', role: '' }], aliases: [] },
];
const people = [{ name: 'Ann', key: 'a' }, { name: 'Bo', key: 'b' }, { name: 'Cy', key: 'c' }, { name: 'Di', key: 'd' }, { name: 'Ed', key: '' }];

test('circle mates: shared circles in good standing, former members and enemies out', () => {
    assert.deepEqual([...circleMates({ circles, player: 'p', people, countsIn })], [['Ann', 'Blue Lions'], ['Di', 'Blue Lions']]);
    assert.deepEqual([...circleMates({ circles, player: 'p', people, countsIn, enemy: (n) => n === 'Ann' })], [['Di', 'Blue Lions']]);
    for (const band of ['cold', 'hostile']) assert.equal(circleMates({ circles, player: 'p', people, countsIn, bandOf: () => band }).size, 0, band);
    for (const band of ['neutral', 'warm', 'close']) assert.equal(circleMates({ circles, player: 'p', people, countsIn, bandOf: () => band }).size, 2, band);
    assert.equal(circleMates({ circles, player: '', people, countsIn }).size, 0, 'a player in no circle has no mates');
});

test('enemy words in a relationship', () => {
    assert.equal(seesAsEnemy({ status: 'Sworn enemy', stance_tags: [] }), true);
    assert.equal(seesAsEnemy({ status: 'friend', stance_tags: ['hostile'] }), true);
    assert.equal(seesAsEnemy({ status: 'fond of', stance_tags: ['trusting'] }), false);
    assert.equal(seesAsEnemy(null), false);
});

test('picking who writes: weighted, and not the last one twice', () => {
    const c = [{ name: 'Ann', recent: 'texted', circle: 'Blue Lions' }, { name: 'Bo', recent: 'story' }, { name: 'Cy', circle: 'Guard' }];
    assert.equal(pickSender(c, { rand: () => 0 }).name, 'Ann');
    assert.equal(pickSender(c, { rand: () => 0.99 }).name, 'Cy');
    assert.notEqual(pickSender(c, { last: 'Ann', rand: () => 0 }).name, 'Ann');
    assert.equal(pickSender([{ name: 'Ann' }], { last: 'Ann' }).name, 'Ann', 'alone, the last one may write again');
    assert.equal(pickSender([]), null);
});

test('what to invite to: no missions or exams, nothing switched off', () => {
    const ids = invitableActivities(GENERIC_ACTIVITIES).map(a => a.id);
    assert.ok(ids.includes('tea') && ids.includes('fish'));
    for (const no of ['missions', 'exam', 'potion']) assert.ok(!ids.includes(no), no);
    const acts = GENERIC_ACTIVITIES;
    assert.equal(pickInvite({ activities: acts, missionOk: true, cfg: {} }, seq(0.1, 0)).kind, 'mission');
    assert.equal(pickInvite({ activities: acts, missionOk: true, cfg: {} }, seq(0.9, 0)).kind, 'activity');
    assert.equal(pickInvite({ activities: acts, missionOk: false, cfg: {} }, () => 0.1).kind, 'activity');
    assert.equal(pickInvite({ activities: acts, missionOk: true, cfg: { missions: false } }, () => 0.1).kind, 'activity');
    assert.equal(pickInvite({ activities: acts, missionOk: true, cfg: { activities: false } }, () => 0.9).kind, 'mission');
    assert.equal(pickInvite({ activities: acts, missionOk: false, cfg: { activities: false } }), null);
    assert.equal(pickInvite({ activities: acts, missionOk: false, cfg: {}, want: 'mission' }), null);
    assert.equal(pickInvite({ activities: acts, missionOk: true, cfg: {}, want: 'activity' }).kind, 'activity');
});

test('a pin: a place where the activity is done when there is one', () => {
    const places = [{ id: 'hall', name: 'Dining Hall', spots: [{ activity: 'meal' }] }, { id: 'pond', name: 'The Pond', spots: [{ activity: 'fish' }] }, { id: 'yard', name: 'Yard' }];
    assert.deepEqual(pickPin(places, { id: 'fish', kind: 'harvest' }, () => 0.9), { id: 'pond', name: 'The Pond' });
    assert.deepEqual(pickPin(places, { id: 'tea', kind: 'tea' }, () => 0.99), { id: 'yard', name: 'Yard' });
    assert.equal(pickPin([], { id: 'tea' }), null);
    assert.ok(pickPin(places, null, () => 0));
});

test('the reason the model gets names the activity, the place and the mission', () => {
    const a = inviteReason({ user: 'Jess', invite: { kind: 'activity', activity: { label: 'Tea Time' } }, place: { name: 'The Garden' } });
    assert.match(a, /invite them to tea time/);
    assert.match(a, /The Garden/);
    const m = inviteReason({ user: 'Jess', invite: { kind: 'mission' }, mission: { name: 'Bandit Camp', blurb: 'Clear it out', what: 'Mission' } });
    assert.match(m, /"Bandit Camp": Clear it out\./);
    assert.doesNotMatch(m, /pin/);
});

test('the invite kept on a message, and its answers', () => {
    assert.equal(normalizeInvite({ kind: 'party' }), null);
    const i = normalizeInvite({ kind: 'activity', id: 'tea', label: 'Tea Time', icon: 'fa-mug-hot" onclick="x', place: { id: 'g', name: 'Garden' } });
    assert.equal(i.icon, '', 'only a plain icon name');
    assert.equal(i.state, 'open');
    assert.deepEqual(i.place, { id: 'g', name: 'Garden' });
    assert.equal(inviteStatus({ ...i, state: 'yes' }), 'You said yes.');
    assert.equal(inviteStatus({ kind: 'mission', state: 'yes' }), 'You said yes. It waits under Missions.');
    assert.equal(inviteStatus({ kind: 'mission', state: 'no' }), 'You turned it down.');
    assert.match(answerText(i, true), /in/);
    assert.notEqual(answerText(i, false), answerText(i, true));
});

test('gallery pictures: the phone shows any user image path, and nothing unsafe', () => {
    assert.equal(isShownImagePath('/user/images/world-kit-gallery/abc_1.png'), true);
    assert.equal(isShownImagePath('/user/images/Kisuke-Timeline0-7f3a/abc_1.png'), true);
    assert.equal(isShownImagePath('/user/images/Asta-BC-a1/abc_1.png'), true, 'a short card id: shown blank before');
    assert.equal(isShownImagePath('/user/images/world-kit/bleach/Ichigo.webp'), true, 'a deeper folder');
    for (const bad of ['/user/images/a b.png', '/user/images/x".png', '/user/images/../secrets.json', 'https://x.test/a.png', 'javascript:alert(1)', '']) assert.equal(isShownImagePath(bad), false, bad);
});

test('gallery pictures: a picture sent lately waits its days, NSFW needs the switch', () => {
    const list = [{ id: '1', file: '/user/images/g/1.png', sentAt: [NOW - DAY] }, { id: '2', file: '/user/images/g/2.png', nsfw: true }, { id: '3', file: '/user/images/g/3.png' }];
    const pick = (days, on) => pickSendable(list, 'c1', () => on, { now: NOW, notWithinDays: days }, () => 0)?.id;
    assert.equal(pick(3, false), '3');
    assert.equal(pick(0, true), '1');
    assert.equal(pickSendable(list.slice(0, 2), 'c1', () => false, { now: NOW, notWithinDays: 3 }), null);
});
