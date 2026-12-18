import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as X from '../src/cognition-extract-core.js';
import * as L from '../src/cognition-loops-core.js';
import { applyLoopPass, expireLoops } from '../src/cognition-loops-story-core.js';
import { pronounJobs, applyRewrites, buildRewritePrompt } from '../src/cognition-pronoun-fix-core.js';
import { fixPronounsBy } from '../src/cognition-names-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const read = (s, key = '4:0', messageId = 4) => S.beginRead(s, { key, pass: 'light', messageId, swipeId: 0, sendDate: `d${messageId}` });
const source = { type: 'chat', messageId: 4, swipeId: 0, key: '4:0', sendDate: 'd4' };

test('story days come from written dates, and bad dates give none', () => {
    assert.equal(L.storyDay('Thursday, September 20, 2012, evening'), '2012-09-20');
    assert.equal(L.storyDay('the 3rd of March 2001'), '2001-03-03');
    assert.equal(L.storyDay('Sep. 9 2020'), '2020-09-09');
    assert.equal(L.storyDay('2026-12-18T06:20:00Z'), '2026-12-18');
    assert.equal(L.storyDay('December 18, 2026 6:20am'), '2026-12-18');
    assert.equal(L.storyDay('Feb 30, 2012'), '');
    assert.equal(L.storyDay('Day 3'), '');
    assert.equal(L.daysBetween('2012-09-20', '2012-09-28'), 8);
    assert.equal(L.addDays('2012-09-30', 2), '2012-10-02');
});

test('the story clock prefers the scene, ignores dates in talk, and never mixes in send dates', () => {
    let c = L.advanceClock({}, { sent: 'December 1, 2026 9:00am' });
    assert.deepEqual(c, { day: '2026-12-01', kind: 'real' }, 'no scene date: the day it was sent');
    c = L.advanceClock(c, { text: 'Karakura Town, September 20, 2012.', sent: 'December 1, 2026' });
    assert.deepEqual(c, { day: '2012-09-20', kind: 'scene' });
    c = L.advanceClock(c, { text: 'She was born on March 3, 2001.', sent: 'December 2, 2026' });
    assert.deepEqual(c, { day: '2012-09-20', kind: 'scene' }, 'a date far from the story is talk, and no send date replaces the scene');
    c = L.advanceClock(c, { scene: 'September 23, 2012' });
    assert.deepEqual(c, { day: '2012-09-23', kind: 'scene' });
    c = L.advanceClock(c, { scene: 'September 21, 2012' });
    assert.equal(c.day, '2012-09-23', 'the story day never goes back');
});

test('a loop with a time runs out once the story passes it, on the same clock only', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const message = 'Jeralt grips Byleth\'s shoulder. "I will be back in three days. You have my word."';
    applyLoopPass(s, { loops: [{ kind: 'promise', text: 'Jeralt promised Byleth to be back in three days.', quote: 'I will be back in three days.', owes: 'C1', to: 'P', due: 'In three days', due_days: 3 }] },
        { table, roster, read: read(s), source, message, day: '2012-09-20', clock: 'scene' });
    const loop = s.loops[0];
    assert.deepEqual([loop.start_day, loop.start_clock, loop.due_days], ['2012-09-20', 'scene', 3]);
    assert.match(L.openLoopsTable(s, ['c_jeralt'], { nameOf: roster.nameOf }).lines[0], /made 2012-09-20, runs out 2012-09-23/);
    assert.equal(L.loopsRunOut(s, '2012-09-23').length, 0, 'not on the day itself');
    assert.equal(L.loopsRunOut(s, '2026-12-01', 'real').length, 0, 'a send date never runs out a scene-dated loop');
    const r2 = read(s, '9:0', 9);
    const closed = expireLoops(s, '2012-09-24', r2);
    assert.equal(closed.length, 1);
    assert.equal(s.loops[0].status, 'expired');
    assert.match(s.loops[0].why, /ran out/);
    S.revertRead(s, '9:0');
    assert.equal(s.loops[0].status, 'open', 'undoing that read opens it again');
});

test('a loop the messages talk about goes first in the table, however old', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const msg = (q) => `Jeralt says, "${q}"`;
    applyLoopPass(s, { loops: [{ kind: 'promise', text: 'Jeralt promised to find the sword.', quote: 'I will find the sword.', owes: 'C1' }] },
        { table, roster, read: read(s, '1:0', 1), source, message: msg('I will find the sword.') });
    s.order += 50;
    applyLoopPass(s, { loops: [{ kind: 'plan', text: 'Jeralt plans to ride north.', quote: 'We ride north at dawn.', owes: 'C1' }] },
        { table, roster, read: read(s, '2:0', 2), source, message: msg('We ride north at dawn.') });
    const north = L.openLoopsTable(s, ['c_jeralt'], { nameOf: roster.nameOf, text: 'They ride north through the snow.' });
    assert.match(north.lines[0], /ride north/);
    const asked = L.openLoopsTable(s, ['c_jeralt'], { nameOf: roster.nameOf, text: 'Byleth holds up the sword Jeralt was looking for.' });
    assert.match(asked.lines[0], /find the sword/);
});

test('he and she are rewritten only when the gender fits one person', () => {
    const all = roster.people.map(p => p.name);
    const genderOf = (n) => ({ Jeralt: 'm', Rhea: 'f', Seteth: 'm' }[n] || '');
    assert.equal(X.namedText('Rhea told Jeralt that she would wait for him.', [], ['Rhea', 'Jeralt'], { genderOf }).text, 'Rhea told Jeralt that Rhea would wait for Jeralt.');
    assert.equal(X.namedText('She watched him leave.', [], ['Rhea', 'Jeralt'], { genderOf }).ok, false, 'nobody named: not guessed');
    assert.equal(X.namedText('He told him to go.', [], ['Jeralt', 'Seteth'], { genderOf }).ok, false, 'two men: not guessed');
    assert.equal(X.namedText('They left together.', [], ['Rhea', 'Jeralt'], { genderOf }).ok, false, 'they is never guessed');
    assert.deepEqual(X.namedText('I kept my word.', ['Jeralt'], all, { genderOf, firstPerson: 'Jeralt' }).text, 'Jeralt kept Jeralt\'s word.');
    assert.equal(fixPronounsBy('Her sword was his.', { m: 'Jeralt', f: 'Rhea' }).text, 'Rhea\'s sword was Jeralt\'s.');
});

test('the reader\'s pronouns are learned, and keep notes that would have been dropped', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const text = 'Jeralt bows to Rhea. "My lady." Rhea nods.';
    const out = X.applyLightPass(s, {
        pronouns: { C1: 'he', C2: 'she' },
        events: [{ ref: 'e1', summary: 'Jeralt bowed to Rhea, and she nodded to him.', participants: ['C1', 'C2'], witnesses: [] }],
    }, { table, roster, read: read(s), source, text, date: '' });
    assert.equal(s.pronouns.c_jeralt, 'm');
    assert.equal(s.events.length, 1);
    assert.equal(s.events[0].summary, 'Jeralt bowed to Rhea, and Rhea nodded to Jeralt.');
    assert.equal(out.dropped.filter(d => /pronouns/.test(d.why)).length, 0);
});

test('someone asleep or unaware is never one who knows, and keeps no memory of it', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const text = 'While Byleth sleeps, Jeralt kisses Byleth\'s forehead. Rhea sees it from the door.';
    const out = X.applyLightPass(s, {
        events: [{ ref: 'e1', summary: 'Jeralt kissed the sleeping Byleth\'s forehead.', participants: ['C1', 'P'], witnesses: [{ id: 'C2', part: 'saw the kiss from the door' }], unaware: ['P'], secret: ['P'] }],
        memories: [
            { holder: 'C1', event: 'e1', title: 'A goodnight', summary: 'Jeralt kissed the sleeping Byleth goodnight.' },
            { holder: 'C2', event: 'e1', title: 'At the door', summary: 'Rhea saw Jeralt kiss the sleeping Byleth.' },
        ],
    }, { table, roster, read: read(s), source, text, date: '' });
    const ev = s.events[0];
    assert.ok(!ev.participants.includes(P), 'the sleeper took no part they know of');
    assert.ok(!(ev.witnesses || []).some(w => w.id === P));
    const knows = s.knowledge.map(k => k.holder);
    assert.ok(!knows.includes(P), 'the sleeper does not know');
    assert.ok(knows.includes('c_jeralt') && knows.includes('c_rhea'));
    assert.equal(out.added.filter(a => a.kind === 'memory').length, 2);
});

test('the pronoun rewrite finds notes, and uses only rewrites with no pronoun left', () => {
    const readings = [{ events: [{ summary: 'Rhea saw him leave.', witnesses: [{ id: 'C1', part: 'heard her' }] }], memories: [{ summary: 'Jeralt left.' }] }];
    const jobs = pronounJobs(readings);
    assert.deepEqual(jobs.map(j => j.text), ['Rhea saw him leave.', 'heard her']);
    assert.match(buildRewritePrompt({ people: ['Rhea (she)', 'Jeralt (he)'], context: 'x', jobs }).user, /\[2\] heard her/);
    const n = applyRewrites(readings, jobs, { 1: 'Rhea saw Jeralt leave.', 2: 'heard her again' });
    assert.equal(n, 1);
    assert.equal(readings[0].events[0].summary, 'Rhea saw Jeralt leave.');
    assert.equal(readings[0].events[0].witnesses[0].part, 'heard her');
});

test('a message read long ago stays marked as read once its undo is let go', () => {
    const s = S.emptyStore();
    for (let i = 0; i < 405; i++) S.beginRead(s, { key: `${i}:0`, pass: 'light', messageId: i, swipeId: 0 });
    assert.equal(s.reads.length, 400);
    assert.equal(S.findRead(s, '0:0', 'light'), null);
    assert.ok(S.wasRead(s, '0:0', 'light'));
    const back = S.normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.ok(S.wasRead(back, '3:0', 'light'), 'kept through a save');
    S.revertRead(back, '3:0');
    assert.ok(!S.wasRead(back, '3:0', 'light'), 'a delete or swipe clears it');
});
