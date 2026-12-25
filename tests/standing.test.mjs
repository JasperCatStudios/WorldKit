import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/cognition-standing-core.js';

const circles = [
    { id: 'bl', name: 'Blue Lions', aliases: ['Lions'], parentId: 'off', secret: false, members: [{ key: 'c:dim', role: 'house leader' }, { key: 'c:ded', role: 'member' }] },
    { id: 'be', name: 'Black Eagles', aliases: [], parentId: 'off', secret: false, members: [{ key: 'c:ede', role: 'house leader' }, { key: 'c:old', role: 'former' }] },
    { id: 'gd', name: 'Golden Deer', aliases: [], parentId: 'off', secret: false, members: [{ key: 'c:cla', role: 'house leader' }, { key: 'c:spy', role: 'member', secret: true }] },
    { id: 'fe', name: 'Flame Emperor\'s Guard', aliases: [], parentId: '', secret: true, members: [{ key: 'c:ede', role: 'leader' }, { key: 'c:hub', role: 'member' }] },
    { id: 'off', name: 'Officers Academy', aliases: [], parentId: '', secret: false, members: [] },
];
const world = (standing = []) => ({ circles, standing: D.normalizeStandings(standing, circles) });
let order = 0;
const change = (a, b, delta, why = '', at = ++order) => ({ ...D.normalizeStandingChange({ a, b, delta, why }), story_order: at });
const chat = (standing, more = {}) => ({ standing, standingBase: [], order: Math.max(0, ...standing.map(x => x.story_order)), ...more });

test('bands change exactly where they should', () => {
    for (const [score, id] of [[100, 'close'], [60, 'close'], [59, 'warm'], [20, 'warm'], [19, 'neutral'], [0, 'neutral'], [-19, 'neutral'], [-20, 'cold'], [-59, 'cold'], [-60, 'hostile'], [-100, 'hostile'], [900, 'close'], [-900, 'hostile'], ['x', 'neutral']]) {
        assert.equal(D.bandOf(score).id, id, String(score));
    }
});

test('the score is the start plus every change, held in range once, so order never matters', () => {
    const w = world([{ a: 'bl', b: 'be', score: 80 }]);
    const list = [30, 30, 30, -15, -5].map((d, i) => change('Blue Lions', 'Black Eagles', d, '', i + 1));
    const score = (l) => D.standingBetween(w, chat(l), 'be', 'bl').score;
    assert.equal(score(list), 100, '80 + 70 is held at 100');
    assert.equal(score([...list].reverse()), 100);
    assert.equal(score(list.slice(1)), 100, '80 + 40');
    assert.equal(score([...list, change('Black Eagles', 'Lions', -30), change('Black Eagles', 'Lions', -30)]), 90, 'counted from 150, not from 100, and by an alias');
    assert.equal(D.standingBetween(w, chat([]), 'gd', 'be').score, 0, 'a pair nobody wrote about is neutral');
    assert.equal(D.standingBetween(w, null, 'bl', 'be').score, 80, 'with no chat open');
});

test('taking any one change away leaves exactly the rest', () => {
    const w = world([{ a: 'bl', b: 'be', score: -20 }]);
    const list = [15, -30, 5, -5, 30, -15].map((d, i) => change('Blue Lions', 'Black Eagles', d, '', i + 1));
    const sum = (l) => l.reduce((n, x) => n + x.delta, 0);
    for (const x of list) {
        const rest = list.filter(y => y !== x);
        assert.equal(D.standingBetween(w, chat(rest), 'bl', 'be').score, -20 + sum(rest));
    }
});

test('lately: only the last steps count, and the reason is the newest change that way', () => {
    const w = world([{ a: 'bl', b: 'be', score: 40, note: 'old friends' }]);
    const s = chat([change('Blue Lions', 'Black Eagles', -30, 'the war', 10), change('Blue Lions', 'Black Eagles', -5, 'a public insult at the duel.', 95), change('Blue Lions', 'Black Eagles', 5, 'a shared meal', 96), change('Blue Lions', 'Black Eagles', -15, 'a broken promise', 97)], { order: 100 });
    const e = D.standingBetween(w, s, 'bl', 'be');
    assert.equal(e.trend, 'worse');
    assert.equal(e.why, 'a broken promise');
    assert.equal(D.standingLine(e, circles), 'Blue Lions and Black Eagles: neutral, worse lately (a broken promise).');
    assert.equal(e.changes[0].why, 'a broken promise', 'newest first');
    const later = D.standingBetween(w, { ...s, order: 200 }, 'bl', 'be');
    assert.equal(later.trend, '');
    assert.equal(D.standingLine(later, circles), '', 'neutral and quiet says nothing');
    assert.equal(D.standingLine(D.standingBetween(w, chat([]), 'bl', 'be'), circles), 'Blue Lions and Black Eagles: warm (old friends).');
    assert.ok(!/\d/.test(D.standingLine(e, circles)), 'never a number');
});

test('folding old changes keeps every total', () => {
    const w = world([{ a: 'bl', b: 'be', score: 10 }]);
    const names = [['Blue Lions', 'Black Eagles'], ['Golden Deer', 'Blue Lions'], ['Lions', 'Black Eagles']];
    const list = Array.from({ length: 640 }, (_, i) => change(...names[i % 3], [5, -5, 15, -5, -5][i % 5], `n${i}`, i + 1));
    const s = chat(list);
    const before = [...D.standingsOf(w, s)].map(([k, e]) => [k, e.score, e.sum]).sort();
    assert.equal(D.foldStanding(s), 140);
    assert.equal(s.standing.length, 500);
    assert.equal(s.standing[0].story_order, 141, 'the oldest went');
    assert.deepEqual([...D.standingsOf(w, s)].map(([k, e]) => [k, e.score, e.sum]).sort(), before);
    assert.equal(D.foldStanding(s), 0);
    assert.equal(D.foldStanding(s, 0), 500);
    assert.deepEqual([...D.standingsOf(w, s)].map(([k, e]) => [k, e.score, e.sum]).sort(), before, 'folding again on top');
});

test('the world\'s list is repaired', () => {
    const s = D.normalizeStandings([
        { a: 'bl', b: 'be', score: 500 }, { a: 'be', b: 'bl', score: 3 }, { a: 'bl', b: 'bl', score: 9 }, { a: 'bl', b: 'gone', score: 9 }, { a: 'gd', b: 'be', score: 0 }, { a: 'gd', b: 'bl', score: 'x', note: 'old maps' }, null, 'x',
    ], circles);
    assert.deepEqual(s.map(x => [x.a, x.b, x.score, x.note]), [['bl', 'be', 100, ''], ['gd', 'bl', 0, 'old maps']]);
    assert.deepEqual(D.normalizeStandings(undefined, circles), []);
    const w = world();
    assert.equal(D.setStandingStart(w, 'bl', 'be', { score: -25 }), true);
    assert.equal(D.setStandingStart(w, 'be', 'bl', { score: -25 }), false, 'nothing new');
    assert.equal(D.setStandingStart(w, 'be', 'bl', { note: 'the border' }), true);
    assert.deepEqual(w.standing.map(x => [x.a, x.b, x.score, x.note]), [['bl', 'be', -25, 'the border']]);
    assert.equal(D.setStandingStart(w, 'be', 'bl', { score: 0, note: '' }), true);
    assert.equal(w.standing.length, 0, 'back to nothing');
    assert.equal(D.setStandingStart(w, 'bl', 'bl', { score: 5 }), false);
});

test('the words small models use for a size and a way', () => {
    for (const [w, s] of [['small', 'small'], ['Minor', 'small'], ['BIG', 'big'], ['moderate', 'big'], ['huge', 'huge'], ['extreme', 'huge'], ['purple', ''], [7, '']]) assert.equal(D.standingSize(w), s, String(w));
    for (const [w, n] of [['up', 1], ['improved', 1], ['+5', 1], ['down', -1], ['Worse', -1], ['-15', -1], ['', 0], ['same', 0], [undefined, 0]]) assert.equal(D.standingWay(w), n, String(w));
    assert.equal(D.normalizeStandingChange({ delta: -400 }).delta, -30);
    assert.equal(D.normalizeStandingChange({ delta: -15 }).size, 'big');
});

test('who has a pair in mind: a side there, or named; secret circles only for their own', () => {
    const w = world([{ a: 'bl', b: 'be', score: -40 }, { a: 'fe', b: 'bl', score: -90 }, { a: 'gd', b: 'bl', score: 70 }]);
    const all = D.standingsOf(w, null);
    const lines = (me, sceneKeys, word = '') => D.standingLinesFor(w, all, { me, sceneKeys, said: (n) => n === word }).map(x => x.line);
    assert.deepEqual(lines('c:dim', ['c:ede']), ['Blue Lions and Black Eagles: cold.'], 'not the secret guard');
    assert.deepEqual(lines('c:ede', ['c:dim']), ['Flame Emperor\'s Guard and Blue Lions: hostile.', 'Blue Lions and Black Eagles: cold.'], 'the strongest first, and her own secret');
    assert.deepEqual(lines('c:dim', ['c:ded']), [], 'nobody from the other side');
    assert.deepEqual(lines('c:dim', [], 'Golden Deer'), ['Golden Deer and Blue Lions: close.']);
    assert.deepEqual(lines('c:dim', ['c:spy']), [], 'a secret member is not given away');
    assert.deepEqual(lines('c:dim', ['c:old']), [], 'a former member is no side');
    assert.deepEqual(lines('c:nobody', ['c:dim', 'c:ede']), []);
    assert.equal(D.standingLinesFor(w, all, { me: 'c:hub', sceneKeys: ['c:dim'] })[0].secret, true);
});

test('files: by name, there and back, and twice is once', () => {
    const w = world([{ a: 'bl', b: 'be', score: -40, note: 'the border' }]);
    const other = circles.map(c => ({ ...c, id: `x${c.id}` }));
    assert.deepEqual(D.standingFromFile(D.standingToFile(w), other).map(x => [x.a, x.b, x.score, x.note]), [['xbl', 'xbe', -40, 'the border']]);
    assert.deepEqual(D.standingFromFile(undefined, other), [], 'an older file has no list');
    const merged = D.mergeStandings(w.standing, [{ id: 'n', a: 'y1', b: 'y2', score: 9, note: '' }, { id: 'm', a: 'y1', b: 'y3', score: 9, note: '' }], new Map([['y1', 'bl'], ['y2', 'be'], ['y3', 'gd']]));
    assert.deepEqual(merged.map(x => [x.a, x.b, x.score]), [['bl', 'be', -40], ['bl', 'gd', 9]], 'what is here is not changed');

    const s = chat([change('Blue Lions', 'Black Eagles', -5, 'an insult'), change('Blue Lions', 'Black Eagles', -5, 'an insult'), change('Golden Deer', 'Black Eagles', 15, 'a feast')], { standingBase: [{ a: 'Blue Lions', b: 'Black Eagles', sum: -35 }] });
    const file = JSON.parse(JSON.stringify(D.standingChangesToFile(s)));
    const into = chat([]);
    const got = D.standingChangesFromFile(into, file);
    assert.equal(got.add.length, 3, 'two that read the same are two');
    into.standing = got.add; into.standingBase = got.base;
    assert.equal(D.standingBetween(w, into, 'bl', 'be').score, D.standingBetween(w, s, 'bl', 'be').score);
    const again = D.standingChangesFromFile(into, file);
    assert.deepEqual([again.add.length, again.base.length, again.skipped], [0, 0, 4]);
    assert.deepEqual(D.standingChangesFromFile(into, [null, 'x', { a: 'Blue Lions', b: 'blue lions', delta: 5 }, { a: 'A', b: 'B', delta: 'x' }]).add, []);
});

test('a circle that goes, and a pair made canon', () => {
    const w = world([{ a: 'bl', b: 'be', score: -40 }]);
    const s = chat([change('Lions', 'Black Eagles', -5), change('Golden Deer', 'Blue Lions', 15), change('Golden Deer', 'Black Eagles', 15)], { standingBase: [{ a: 'Blue Lions', b: 'Black Eagles', sum: -5 }] });
    assert.equal(D.standingGoWarning(w, s, 'bl'), 'Its standing with 2 circles goes too.');
    assert.equal(D.standingGoWarning(w, s, 'fe'), '');
    assert.equal(D.dropStandingChanges(s, circles, 'be', 'bl'), 1);
    assert.equal(s.standingBase.length, 0);
    assert.equal(s.standing.length, 2);
    assert.equal(D.dropStandingChanges(s, circles, 'bl'), 1);
});

test('a conflict that says the opposite is only pointed out', () => {
    const at = (score) => D.standingBetween(world([{ a: 'bl', b: 'be', score }]), null, 'bl', 'be');
    assert.equal(D.conflictSuggestion(at(-70), { kind: 'allied' }).kind, 'feud');
    assert.equal(D.conflictSuggestion(at(70), { kind: 'war' }).kind, 'allied');
    assert.equal(D.conflictSuggestion(at(-40), { kind: 'allied' }), null);
    assert.equal(D.conflictSuggestion(at(-70), { kind: 'war' }), null);
    assert.equal(D.conflictSuggestion(at(-70), null), null);
});

/* ---- in the store and the world record ---- */

const S = await import('../src/cognition-store-core.js');
const K = await import('../src/cognition-kin-core.js');
const T = await import('../src/cognition-transfer-core.js');
const CC = await import('../src/cognition-circles-core.js');

const chatLog = () => ['d0', 'd1', 'd2', 'd3'].map(d => ({ send_date: d }));
/** One message's read that kept one change. */
function readChange(s, i, delta, { swipe = 0, why = '' } = {}) {
    const key = S.readKey(i, swipe);
    const read = S.beginRead(s, { key, messageId: i, swipeId: swipe, sendDate: `d${i}` });
    const rec = S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta, why, source: { type: 'chat', messageId: i, swipeId: swipe, key, sendDate: `d${i}` } });
    S.noteAdded(read, 'standing', rec.id);
    return rec;
}
const scoreOf = (s) => D.standingBetween(world([{ a: 'bl', b: 'be', score: 10 }]), s, 'bl', 'be').score;

test('a delete, a swipe and a re-read each take back only their own change', () => {
    const s = S.emptyStore();
    readChange(s, 1, -15); readChange(s, 2, -5); readChange(s, 3, 30);
    S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: 5, by: 'hand' });
    assert.equal(scoreOf(s), 25);
    const log = chatLog();
    log.splice(2, 1);   // message 2 deleted
    assert.deepEqual(S.reconcileWithChat(s, log), { moved: 1, reverted: 1 });
    assert.equal(scoreOf(s), 30);
    assert.equal(s.standing.find(x => x.delta === 30).source.key, S.readKey(2, 0), 'the later one follows its message');
    S.revertRead(s, S.readKey(2, 0), 'light');   // swiped away
    assert.equal(scoreOf(s), 0);
    readChange(s, 1, -30);   // read again
    assert.equal(scoreOf(s), -15);
    assert.equal(s.standing.length, 2, 'the hand-made one stayed');
});

test('the store repairs and keeps standing, and an older chat has none', () => {
    const old = S.normalizeStore({ version: 1, events: [] });
    assert.deepEqual([old.standing, old.standingBase], [[], []]);
    const s = S.emptyStore();
    const rec = S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: -15, why: 'an insult', source: { type: 'chat', messageId: 2, key: '2:0' } });
    s.standing.push({ a: '', b: 'x', delta: 5 }, { a: 'A', b: 'B', delta: 0 }, null);
    s.standingBase = [{ a: 'Blue Lions', b: 'Black Eagles', sum: 5 }, 'x'];
    const again = S.normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(again.standing, [rec]);
    assert.equal(scoreOf(again), 0);
    for (let i = 0; i < 510; i++) S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: i % 2 ? 5 : -5 });
    const before = scoreOf(S.normalizeStore(s));
    const full = S.normalizeStore(s);
    S.applyCaps(full);
    assert.equal(full.standing.length, 500);
    assert.equal(scoreOf(full), before);
});

test('the world record, its file and a merge carry the starts; a file from before has none', () => {
    const w = K.normalizeWorld({ circles: circles.map(c => ({ ...c, members: [] })), standing: [{ a: 'bl', b: 'be', score: -40, note: 'the border' }] });
    assert.equal(w.standing.length, 1);
    const file = JSON.parse(JSON.stringify(K.worldToFile(w, () => '')));
    assert.deepEqual(file.standing, [{ a: 'Blue Lions', b: 'Black Eagles', score: -40, note: 'the border' }]);
    const back = K.worldFromFile(file);
    assert.equal(D.standingBetween(back, null, back.circles.find(c => c.name === 'Blue Lions').id, back.circles.find(c => c.name === 'Black Eagles').id).score, -40);
    assert.equal(K.worldFromFile(K.partOf(file, 'circles')).standing.length, 1, 'the circles file has it');
    assert.equal(K.partOf(file, 'tree').standing, undefined);
    const { standing, ...older } = file;
    assert.deepEqual(K.worldFromFile(older).standing, []);
    const mine = K.normalizeWorld({ circles: [{ id: 'q', name: 'Blue Lions' }, { id: 'r', name: 'Golden Deer' }] });
    const both = K.mergeWorld(mine, back);
    assert.equal(both.standing.length, 1);
    assert.equal(both.standing[0].a, 'q', 'by the circle already here');
    assert.deepEqual(K.takeOut(both, K.addedTo(mine, both)), mine);
    assert.deepEqual(K.normalizeWorld({ ...w, circles: w.circles.filter(c => c.id !== 'be') }).standing, [], 'a circle that goes takes its standing');
});

test('a chat file carries the changes and what older ones added up to, once', () => {
    const roster = S.makeRoster([], null);
    const s = S.emptyStore();
    readChange(s, 1, -15, { why: 'an insult' }); readChange(s, 2, -15, { why: 'an insult' });
    s.standingBase = [{ a: 'Blue Lions', b: 'Black Eagles', sum: 5 }];
    const file = JSON.parse(JSON.stringify(T.exportCognition(s, roster)));
    const into = S.emptyStore();
    const got = T.importCognition(into, file, roster);
    assert.equal(got.added.standing, 2);
    assert.match(T.describeImport(got), /2 changes in how circles stand/);
    assert.equal(scoreOf(into), scoreOf(s));
    assert.equal(into.standing[0].source.type, 'import', 'no message of this chat takes it back');
    T.importCognition(into, file, roster);
    assert.equal(scoreOf(into), scoreOf(s), 'twice is once');
    T.importCognition(into, T.exportCognition(S.emptyStore(), roster), roster, { mode: 'replace' });
    assert.equal(scoreOf(into), 10);
});

/* ---- the reading pass ---- */

const E = await import('../src/cognition-extract-core.js');
const R = await import('../src/cognition-kin-story-core.js');

test('a reading keeps what circles did to each other, and nothing small models get wrong', () => {
    const roster = S.makeRoster([{ id: 'dim', name: 'Dimitri' }, { id: 'ede', name: 'Edelgard' }], null);
    const table = E.castTable(roster, ['dim', 'ede']);
    const w = world();
    const run = (list, s = S.emptyStore(), key = '1:0') => {
        const read = S.beginRead(s, { key, messageId: 1 });
        return { s, read, ...R.applyStandingPass(s, list, { table, read, source: { type: 'chat', key, messageId: 1 }, worldOf: () => '', storyOf: () => w }) };
    };
    const one = run([{ circle: 'Lions', with: 'Black Eagles', change: 'down', size: 'big', why: 'a public insult at the duel' }]);
    assert.deepEqual(one.s.standing.map(x => [x.a, x.b, x.delta, x.size, x.by]), [['Blue Lions', 'Black Eagles', -15, 'big', 'read']]);
    assert.equal(one.added[0].label, 'Blue Lions and Black Eagles: down, big (a public insult at the duel).');
    S.revertRead(one.s, '1:0', 'light');
    assert.equal(one.s.standing.length, 0, 'the read owns it');

    const wrong = run([
        { circle: 'Knights of Nowhere', with: 'Blue Lions', change: 'up', size: 'small' },
        { circle: 'Blue Lions', with: 'Lions', change: 'up', size: 'small' },
        { circle: 'Blue Lions', with: 'Golden Deer', change: 'sideways', size: 'small' },
        { circle: 'Blue Lions', with: 'Golden Deer', change: -15, size: '' },
        { circle: 'Golden Deer', with: 'Blue Lions', change: 'down', size: 'big' },
        'x', null, {},
    ]);
    assert.deepEqual(wrong.s.standing.map(x => [x.b, x.delta]), [['Golden Deer', -15]]);
    assert.deepEqual(wrong.dropped.map(d => d.why), ['not circles of this world', 'a circle has no standing with itself', 'neither up nor down', 'that pair again']);
    assert.equal(run([{ circle: 'Blue Lions', with: 'Golden Deer', change: 'up', size: 30 }]).s.standing[0].size, 'huge');
    assert.equal(run([{ circle: 'Blue Lions', with: 'Golden Deer', change: 'up', size: 'purple' }]).s.standing[0].delta, 5);
    assert.equal(run([['Blue Lions', 'Golden Deer'], ['Blue Lions', 'Black Eagles'], ['Golden Deer', 'Black Eagles']].map(([circle, b]) => ({ circle, with: b, change: 'up', size: 'small' }))).s.standing.length, 2);
    for (const bad of [undefined, 'none', {}, 7]) assert.equal(run(bad).added.length, 0);
});

test('a reading is asked for standing only with two circles to choose from', () => {
    const table = { lines: () => ['C1: Dimitri'] };
    const ask = (kin) => E.buildLightPrompt({ table, message: 'x', kin }).system;
    assert.ok(!ask({ circles: ['Blue Lions'] }).includes('"standing"'));
    assert.ok(!ask(null).includes('"standing"'));
    const two = ask({ circles: ['Blue Lions', 'Black Eagles'] });
    assert.ok(two.includes('- standing:'));
    const shape = two.slice(two.lastIndexOf('\n{') + 1);
    const both = E.lightSystem({ kin: true, standing: true, loops: true });
    assert.ok(both.trim().endsWith('}]}'), 'the shape still closes');
    assert.ok(both.indexOf('"family"') < both.indexOf('"standing":['));
    assert.ok(shape.includes('"standing":[{"circle":"","with":"","change":"down","size":"small","why":""}]'));
});

/* ---- what the story is told ---- */

const { kinBlockLines } = await import('../src/cognition-kin-recall-core.js');

test('the prompt line: once for everyone, never a number, a secret circle only to its own', () => {
    const roster = S.makeRoster([['dim', 'Dimitri'], ['ded', 'Dedue'], ['ede', 'Edelgard'], ['hub', 'Hubert']].map(([id, name]) => ({ id, name })), { id: 'player:me', name: 'Jess' });
    const w = K.normalizeWorld({
        people: [['dim', 'Dimitri'], ['ded', 'Dedue'], ['ede', 'Edelgard'], ['hub', 'Hubert']].map(([id, name]) => ({ key: K.personKey(id, name), id, name })),
        circles: circles.filter(c => c.id !== 'gd').map(c => ({ ...c, parentId: '', members: c.members.filter(m => m.key !== 'c:old') })),
        standing: [{ a: 'fe', b: 'bl', score: -90 }],
    });
    assert.ok(w.circles.find(c => c.id === 'bl').members.length === 2, 'the test world is whole');
    const s = S.emptyStore();
    S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: -30, why: 'a public insult at the duel' });
    const nameOf = (key) => w.people.find(p => p.key === key)?.name || '';
    const lines = (scene, more = {}) => kinBlockLines({
        worlds: new Map([['', { world: w, nameOf, keyOf: (n) => w.people.find(p => p.name === n)?.key || '', standings: D.standingsOf(w, s) }]]),
        worldOf: () => '', roster, scene, recentText: '', ...more,
    });
    const said = (m, id) => (m.get(id)?.circles || []);
    const line = 'Blue Lions and Black Eagles: cold, worse lately (a public insult at the duel).';
    const secret = 'Flame Emperor\'s Guard and Blue Lions: hostile.';
    const all = lines(['dim', 'ded', 'ede', 'hub']);
    assert.equal([...all.values()].flatMap(x => x.circles).filter(x => x === line).length, 1, 'once');
    assert.ok(said(all, 'dim').includes(line));
    assert.ok(said(all, 'ede').includes(secret) && said(all, 'hub').includes(secret), 'each member has their own secret in mind');
    assert.ok(!said(all, 'dim').includes(secret) && !said(all, 'ded').includes(secret));
    assert.ok(![...lines(['dim', 'ded', 'ede'], { secrets: false }).values()].flatMap(x => x.circles).includes(secret), 'not in one answer for several people');
    assert.ok(![...lines(['dim', 'ded']).values()].flatMap(x => x.circles).includes(line), 'nobody from the other side');
    assert.ok(said(lines(['dim'], { recentText: 'The Black Eagles rode by.' }), 'dim').includes(line), 'named lately');
    assert.equal(said(lines(['dim', 'ede'], { most: 1 }), 'dim').length, 1, 'counted in the limit');
    assert.deepEqual(said(lines(['dim', 'ede'], { circles: false, family: true }), 'dim'), []);
});

test('a renamed circle keeps its changes, and its own name wins over an old one', () => {
    const C = K.normalizeWorld({ circles: [{ id: 'x', name: 'Blue Lions' }, { id: 'y', name: 'Black Eagles' }] });
    const s = S.emptyStore();
    S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: -30 });
    assert.equal(CC.renameCircle(C.circles, 'x', 'Azure Lions'), true);
    assert.equal(CC.renameCircle(C.circles, 'x', 'black eagles'), false, 'taken');
    assert.equal(D.standingBetween(C, s, 'x', 'y').score, -30);
    C.circles.push(...K.normalizeWorld({ circles: [{ id: 'z', name: 'Blue Lions' }] }).circles);
    assert.equal(CC.circleByName(C.circles, 'Blue Lions').id, 'z');
    CC.renameCircle(C.circles, 'x', 'Blue Lionesses'); CC.renameCircle(C.circles, 'x', 'Azure Lions');
    assert.deepEqual(C.circles[0].aliases, ['Blue Lionesses', 'Blue Lions'], 'never its own name');
});

test('save to world: the start takes the sum, by name, held in range', () => {
    const w = K.normalizeWorld({ circles: [{ id: 'x', name: 'Blue Lions' }, { id: 'y', name: 'Black Eagles' }], standing: [{ a: 'x', b: 'y', score: -80 }] });
    assert.equal(D.addToStart(w, 'Black Eagles', 'Blue Lions', -45), true);
    assert.equal(w.standing[0].score, -100);
    assert.equal(D.addToStart(w, 'Black Eagles', 'Nobody', 5), false);
});

/* ---- fights, truces, wars and the story file ---- */

const { normalizeCognitionSettings, COGNITION_DEFAULTS } = await import('../src/cognition-settings-core.js');

test('a fight is between the circles openly on each side, and goes back with the fight', () => {
    const w = world();
    assert.deepEqual(D.fightPairs(circles, ['c:dim'], ['c:ede']), [['bl', 'be']], 'not the secret guard');
    assert.deepEqual(D.fightPairs(circles, ['c:dim', 'c:cla'], ['c:ede']), [['bl', 'be'], ['gd', 'be']]);
    assert.deepEqual(D.fightPairs(circles, ['c:dim'], ['c:ded']), [], 'the same circle on both sides');
    assert.deepEqual(D.fightPairs(circles, ['c:dim', 'c:ede'], ['c:ede']), [], 'people of one circle on both sides');
    assert.deepEqual(D.fightPairs(circles, ['c:dim'], ['c:spy']), [], 'a secret member gives nothing away');
    assert.deepEqual(D.fightPairs(circles, ['c:dim'], ['c:old']), []);
    assert.deepEqual(D.fightPairs(undefined, undefined, ['x']), []);
    const s = S.emptyStore();
    for (const fight of ['f1', 'f2']) S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: -5, by: 'fight', fight });
    assert.equal(D.dropFightStanding(s, 'f1'), 1);
    assert.equal(D.dropFightStanding(s, ''), 0, 'never the changes with no fight');
    assert.deepEqual(S.normalizeStore(s).standing.map(x => [x.by, x.fight]), [['fight', 'f2']]);
    assert.equal(D.standingBetween(w, s, 'bl', 'be').score, -5);
});

test('a truce and a war move standing only when switched on, go back with the read, and count once', () => {
    const roster = S.makeRoster([{ id: 'dim', name: 'Dimitri' }], null);
    const table = E.castTable(roster, ['dim']);
    const w = K.normalizeWorld({ circles: circles.map(c => ({ ...c, members: [] })), conflicts: [{ a: 'gd', b: 'be', kind: 'feud' }] });
    const run = (on) => {
        const s = S.emptyStore();
        const read = S.beginRead(s, { key: '1:0', messageId: 1 });
        const ctx = { table, roster, read, source: { type: 'chat', key: '1:0', messageId: 1 }, worldOf: () => '', storyOf: () => w };
        const kin = R.applyKinPass(s, [{ type: 'war', circle: 'Blue Lions', against: 'Black Eagles', about: 'a stolen banner' }, { type: 'truce', circle: 'Golden Deer', against: 'Black Eagles' }, { type: 'war', circle: 'Blue Lions', against: 'outsiders' }], ctx);
        const moved = R.standingFromChanges(s, kin.added, { ...ctx, on });
        const more = R.applyStandingPass(s, [{ circle: 'Blue Lions', with: 'Black Eagles', change: 'down', size: 'huge' }], { ...ctx, done: moved.pairs });
        return { s, more };
    };
    const on = run({ truces: true, wars: true });
    assert.deepEqual(on.s.standing.map(x => [x.a, x.b, x.delta, x.by, x.why]), [['Blue Lions', 'Black Eagles', -30, 'war', 'a stolen banner'], ['Golden Deer', 'Black Eagles', 15, 'truce', 'they made peace']]);
    assert.equal(on.more.added.length, 0, 'the reading says the same thing again');
    S.revertRead(on.s, '1:0', 'light');
    assert.equal(on.s.standing.length + on.s.kinChanges.length, 0);
    assert.equal(run({ truces: false, wars: false }).s.standing.length, 1, 'only what was read');
    assert.deepEqual(COGNITION_DEFAULTS.standing, { fights: false, truces: false, wars: false, reputation: true, now: true });
    assert.deepEqual(normalizeCognitionSettings({ standing: { wars: true, fights: 0 } }).standing, { fights: false, truces: false, wars: true, reputation: true, now: true });
});

test('the story file carries standing beside the changes; older files and older readers do without', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'standing', { a: 'Blue Lions', b: 'Black Eagles', delta: -15, why: 'an insult', date: '12 Horsebow' });
    s.standingBase = [{ a: 'Golden Deer', b: 'Black Eagles', sum: 40 }];
    const file = JSON.parse(JSON.stringify(R.storyChangesToFile(s.kinChanges, { store: s })));
    assert.equal(file.version, 1);
    const into = S.emptyStore();
    assert.deepEqual(R.storyChangesFromFile(into, file, { world: '' }), { ok: true, added: 2, skipped: 0 });
    assert.equal(into.standing[0].date, '12 Horsebow');
    assert.equal(D.standingBetween(world(), into, 'gd', 'be').score, 40);
    assert.deepEqual(R.storyChangesFromFile(into, file, { world: '' }), { ok: true, added: 0, skipped: 2 });
    const { standing, ...older } = file;
    assert.deepEqual(R.storyChangesFromFile(S.emptyStore(), older), { ok: true, added: 0, skipped: 0 });
});
