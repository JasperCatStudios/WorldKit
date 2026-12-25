import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../src/cognition-reputation-core.js';
import { scoreAfter } from '../src/cognition-standing-core.js';
import { emptyStore, normalizeStore, addRecord, beginRead, revertRead, undoOne, addedByMessage, makeRoster, applyCaps, reconcileWithChat } from '../src/cognition-store-core.js';
import { castTable, buildLightPrompt, reputationAsked } from '../src/cognition-extract-core.js';
import { buildBatchPrompt } from '../src/cognition-reread-core.js';
import { applyReputationPass, storyChangesToFile, storyChangesFromFile } from '../src/cognition-kin-story-core.js';
import { normalizeWorld, worldToFile, worldFromFile, mergeWorld, addedTo, takeOut, partOf } from '../src/cognition-kin-core.js';
import { kinBlockLines } from '../src/cognition-kin-recall-core.js';
import { exportCognition, importCognition, describeImport } from '../src/cognition-transfer-core.js';
import { withTrackerSavers, TRACKER_SAVER_SCRIPTS } from '../src/saver-scripts.js';
import { cognitionBlockHtml, standMark } from '../src/cognition-section-core.js';

const roster = makeRoster([{ id: 'dim', name: 'Dimitri', aliases: [{ pattern: 'The Boar' }] }, { id: 'ede', name: 'Edelgard' }, { id: 'hub', name: 'Hubert' }], { id: 'player:1', name: 'Byleth' });
const keyOf = (n) => roster.idOf(n) || n.toLowerCase();
const world = (reputation = []) => normalizeWorld({
    people: [{ id: 'dim', name: 'Dimitri' }, { id: 'ede', name: 'Edelgard' }, { id: 'hub', name: 'Hubert' }],
    circles: [
        { id: 'bl', name: 'Blue Lions', aliases: ['Lions'], members: [{ key: 'c:dim', role: 'leader' }] },
        { id: 'be', name: 'Black Eagles', members: [{ key: 'c:ede', role: 'leader' }] },
        { id: 'fe', name: 'Flame Guard', secret: true, members: [{ key: 'c:hub', role: 'member' }] },
    ],
    reputation,
});
const put = (s, who, circle, delta, why = '') => addRecord(s, 'reputation', { who, circle, delta, why, source: { type: 'hand' } });

test('the score is the start plus the changes, one entry for all of a person\'s names', () => {
    const w = world([{ who: 'Dimitri', circle: 'be', score: -40, note: 'the old war' }, { who: 'Dimitri', circle: 'be', score: 10 }, { who: 'X', circle: 'gone', score: 9 }]);
    assert.equal(w.reputation.length, 1, 'one a pair, and only circles that exist');
    const s = emptyStore();
    const first = put(s, 'The Boar', 'Black Eagles', -30, 'broke the truce');
    const second = put(s, 'dimitri', 'Black Eagles', 5);
    put(s, 'Byleth', 'Lions', 30, 'saved Dimitri');
    const all = R.reputationsOf(w, s, keyOf);
    assert.equal(all.size, 2);
    const boar = all.get('be|dim');
    assert.deepEqual([boar.score, boar.band.label, boar.trend, boar.why], [-65, 'Hated', 'worse', 'broke the truce']);
    assert.deepEqual([scoreAfter(boar, first.id), scoreAfter(boar, second.id)], [-70, -65], 'as it was after each change');
    assert.equal(R.reputationLine(all.get('bl|player:1'), w.circles), 'How Blue Lions see Byleth: liked, better lately (saved Dimitri).');
    undoOne(s, 'reputation', first.id);
    assert.equal(R.reputationsOf(w, s, keyOf).get('be|dim').score, -35);
});

test('a start is set, changed and taken out again', () => {
    const w = world();
    assert.ok(R.setReputationStart(w, 'Dimitri', 'be', { score: 250 }, keyOf));
    assert.ok(R.setReputationStart(w, 'The Boar', 'be', { note: 'feared' }, keyOf));
    assert.deepEqual(w.reputation.map(x => [x.who, x.score, x.note]), [['Dimitri', 100, 'feared']]);
    assert.equal(R.setReputationStart(w, 'Dimitri', 'nope', { score: 1 }), false);
    assert.ok(R.setReputationStart(w, 'Dimitri', 'be', { score: 0, note: '' }, keyOf));
    assert.equal(w.reputation.length, 0);
});

test('the reading pass keeps what fits, notes it on the read, and gives it back', () => {
    const s = emptyStore();
    const w = world();
    const table = castTable(roster, ['player:1', 'dim', 'ede']);
    const read = beginRead(s, { key: '4:0', pass: 'light', messageId: 4, swipeId: 0 });
    const run = (list) => applyReputationPass(s, list, { table, roster, read, source: { type: 'chat', key: '4:0' }, worldOf: () => '', storyOf: () => w });
    const { added, dropped } = run([
        { who: 'P', circle: 'Lions', change: 'up', size: 'major', why: 'saved Dimitri' }, { who: 'Byleth', circle: 'Blue Lions', change: 'down' },
        { who: 'C9', circle: 'Blue Lions', change: 'up' }, { who: 'C1', circle: 'Nobody', change: 'up' }, { who: 'C1', circle: 'Black Eagles', change: 'sideways' }, { who: 'C1', circle: 'Black Eagles', change: '-20' }]);
    assert.deepEqual(added.map(a => a.label), ['Byleth with Blue Lions: up, big (saved Dimitri).', 'Dimitri with Black Eagles: down, big.']);
    assert.equal(dropped.length, 4);
    assert.deepEqual(addedByMessage(normalizeStore(structuredClone(s)), 4, 0).map(x => x.kind), ['reputation', 'reputation'], 'kept through a save');
    assert.equal(run('nonsense').added.length, 0);
    revertRead(s, '4:0');
    assert.equal(s.reputation.length, 0);
});

test('it is asked for only with a circle and the switch on, in one reading and in a batch', () => {
    const table = castTable(roster, ['player:1', 'dim']);
    const ask = (kin) => buildLightPrompt({ table, message: 'x', kin }).system;
    assert.match(ask({ circles: ['Blue Lions'], reputation: true }), /- reputation: only when[\s\S]*"reputation":\[\{"who":"P"/);
    for (const kin of [null, { circles: [], reputation: true }, { circles: ['Blue Lions'], reputation: false }]) assert.doesNotMatch(ask(kin), /reputation/);
    assert.equal(reputationAsked(undefined), false);
    const full = buildBatchPrompt({ table, items: [{ n: 1, speaker: 'a', text: 'b' }], kin: { circles: ['A', 'B'], reputation: true }, loops: { lines: [] } }).system;
    for (const part of ['"family"', '"standing"', '"reputation"', '"settled"']) assert.ok(full.includes(part), part);
});

test('the circle knows it, the person knows it, nobody else does, and a secret circle keeps its own', () => {
    const w = world();
    const s = emptyStore();
    put(s, 'Byleth', 'Blue Lions', 30, 'saved Dimitri');
    put(s, 'Edelgard', 'Blue Lions', -30);
    put(s, 'Byleth', 'Flame Guard', -30, 'asked too much');
    const people = new Map(w.people.map(p => [p.key, p.name]));
    const rec = { world: w, nameOf: (k) => people.get(k) || '', keyOf: (n) => w.people.find(p => p.name === n)?.key || '', reputations: R.reputationsOf(w, s, keyOf) };
    const lines = (scene, more = {}) => kinBlockLines({ worlds: new Map([['', rec]]), worldOf: () => '', roster, scene, most: 6, ...more });
    const all = lines(['player:1', 'dim', 'ede', 'hub']);
    assert.ok(all.get('dim').circles.includes('How Blue Lions see Byleth: liked, better lately (saved Dimitri).'));
    assert.ok(all.get('dim').circles.includes('How Blue Lions see Edelgard: disliked, worse lately.'), 'told once, by the first it is about');
    assert.ok(!(all.get('ede')?.circles || []).some(l => /see Byleth|see Edelgard/.test(l)));
    assert.ok(all.get('hub').circles.some(l => /Flame Guard see Byleth/.test(l)));
    assert.ok(![...all].some(([id, x]) => id !== 'hub' && x.circles.some(l => /Flame Guard/.test(l))), 'the secret stays with its member');
    assert.ok(!lines(['player:1', 'dim', 'hub'], { secrets: false }).get('hub')?.circles?.length, 'and out of an answer for several voices');
    assert.equal(lines(['dim', 'hub']).get('dim'), undefined, 'nobody it is about is there');
    assert.ok(lines(['dim', 'hub'], { recentText: 'Where is Byleth?' }).get('dim').circles.length, 'named lately');
    assert.ok(!JSON.stringify([...all].map(([, x]) => x)).match(/\d/), 'never a number');
});

test('files: a world, a story and a whole chat carry it, and twice adds nothing', () => {
    const w = world([{ who: 'Byleth', circle: 'bl', score: 30, note: 'their professor' }]);
    const file = JSON.parse(JSON.stringify(worldToFile(w, (k) => w.people.find(p => p.key === k)?.name)));
    const back = worldFromFile(partOf(file, 'circles'), []);
    assert.deepEqual(R.reputationToFile(back), [{ who: 'Byleth', circle: 'Blue Lions', score: 30, note: 'their professor' }]);
    const merged = mergeWorld(world(), back);
    assert.equal(merged.reputation.length, 1);
    assert.equal(merged.reputation[0].circle, 'bl');
    assert.equal(mergeWorld(merged, back).reputation.length, 1);
    assert.equal(takeOut(merged, addedTo(world(), merged)).reputation.length, 0);

    const s = emptyStore();
    put(s, 'Byleth', 'Blue Lions', 5, 'a gift'); put(s, 'Byleth', 'Blue Lions', 5, 'a gift');
    s.reputationBase = [{ who: 'Byleth', circle: 'Blue Lions', sum: 12 }];
    const story = JSON.parse(JSON.stringify(storyChangesToFile([], { store: s })));
    const other = emptyStore();
    assert.deepEqual([storyChangesFromFile(other, story).added, storyChangesFromFile(other, story).added], [3, 0]);
    assert.equal(R.reputationsOf(world(), other, keyOf).get('bl|player:1').score, 22);

    const chat = JSON.parse(JSON.stringify(exportCognition(s, roster)));
    const third = emptyStore();
    const got = importCognition(third, chat, roster);
    assert.match(describeImport(got), /2 changes in reputation/);
    assert.equal(R.reputationsOf(world(), third, keyOf).get('bl|player:1').score, 22);
    importCognition(third, chat, roster);
    assert.equal(R.reputationsOf(world(), third, keyOf).get('bl|player:1').score, 22);
});

test('old changes fold into a number with every score unchanged, and a circle that goes takes its own', () => {
    const w = world();
    const s = emptyStore();
    for (let i = 0; i < 620; i++) put(s, i % 2 ? 'Byleth' : 'Edelgard', i % 3 ? 'Blue Lions' : 'Black Eagles', i % 5 ? 1 : -3);
    const score = () => [...R.reputationsOf(w, s, keyOf)].map(([k, e]) => [k, e.sum]).sort();
    const was = score();
    applyCaps(s);
    assert.equal(s.reputation.length, 500);
    assert.deepEqual(score(), was);
    assert.match(R.reputationGoWarning(w, s, 'bl', keyOf), /2 people goes too/);
    R.dropReputationChanges(s, w.circles, 'bl');
    assert.ok([...R.reputationsOf(w, s, keyOf).keys()].every(k => k.startsWith('be|')));
});

test('a message that moves takes its reputation along, one that goes takes it away', () => {
    const s = emptyStore();
    const w = world();
    for (const [i, d] of [[1, 'one'], [2, 'two']]) {
        const read = beginRead(s, { key: `${i}:0`, pass: 'light', messageId: i, swipeId: 0, sendDate: d });
        applyReputationPass(s, [{ who: 'P', circle: 'Blue Lions', change: 'up', why: d }], { table: castTable(roster, ['player:1', 'dim']), roster, read, source: { type: 'chat', key: `${i}:0`, messageId: i, swipeId: 0 }, worldOf: () => '', storyOf: () => w });
    }
    reconcileWithChat(s, [{ send_date: 'zero' }, { send_date: 'two' }]);
    assert.deepEqual(s.reputation.map(x => [x.why, x.source.messageId]), [['two', 1]]);
});

test('the Cognition context saver takes out the whole block and stray lines, and an older copy is brought up to date', () => {
    const saver = TRACKER_SAVER_SCRIPTS.find(x => /Cognition/.test(x.scriptName));
    const file = JSON.parse(fs.readFileSync(new URL('../regex/cognition/Worldkit-Cognition-Context-Saver.json', import.meta.url), 'utf8'));
    assert.deepEqual(file, saver);
    const re = (s) => { const cut = s.lastIndexOf('/'); return new RegExp(s.slice(1, cut), s.slice(cut + 1)); };
    const { html } = cognitionBlockHtml([{ title: 'Reputation', kind: 'reputation', rows: [{ who: 'Byleth with Blue Lions', text: 'Up a lot', stand: standMark(30, { id: 'warm', label: 'Liked' }) }] }]);
    assert.equal(`Hello.\n${html}\nBye.`.replace(re(saver.findRegex), ''), 'Hello.\n\nBye.');
    const loose = html.split('\n').slice(1, -1).join('\n');
    assert.equal(`Hello.\n${loose}\nBye.`.replace(re(saver.findRegex), ''), 'Hello.\nBye.');
    const story = 'The COGNITION of a cogstand: nothing here.\n- A list line | REF: 2\n';
    assert.equal(story.replace(re(saver.findRegex), ''), story, 'the story is left alone');

    const old = { ...saver, disabled: true, minDepth: 7, findRegex: saver.findRegex.split('|^[')[0] + '/gi' };
    const { list, added, updated } = withTrackerSavers([old]);
    assert.deepEqual([added, updated], [3, 1]);
    assert.deepEqual([list[0].findRegex, list[0].disabled, list[0].minDepth], [saver.findRegex, true, 7], 'still off, still at its depth');
    const own = { ...saver, findRegex: '/my own/g' };
    assert.equal(withTrackerSavers([own]).list[0].findRegex, '/my own/g');
});
