import test from 'node:test';
import assert from 'node:assert/strict';
import { feWorld } from './kin.test.mjs';
import { kinNames, personKey, normalizeWorld, worldToFile, worldFromFile, mergeWorld } from '../src/cognition-kin-core.js';
import { kinBlockLines, circleNoteText } from '../src/cognition-kin-recall-core.js';
import { applyKinChange, storyWorld, kinChangeLine, applyKinPass } from '../src/cognition-kin-story-core.js';
import { normalizeConflicts, conflictSentence, conflictsGoWarning } from '../src/cognition-conflicts-core.js';
import { makeRoster, emptyStore, beginRead } from '../src/cognition-store-core.js';
import { castTable } from '../src/cognition-extract-core.js';

const cards = [
    { id: 'jer', name: 'Jeralt', category: 'FE' }, { id: 'byl', name: 'Byleth', category: 'FE' }, { id: 'set', name: 'Seteth', category: 'FE' },
    { id: 'fla', name: 'Flayn', category: 'FE' }, { id: 'dim', name: 'Dimitri', category: 'FE' }, { id: 'ded', name: 'Dedue', category: 'FE' },
];
const roster = makeRoster(cards, { id: 'player:me', name: 'Jessie' });
const worldOf = (id) => cards.find(c => c.id === id)?.category || 'FE';
const k = (id) => personKey(id);

function world(conflicts) {
    const w = feWorld();
    w.circles.push(
        { id: 'be', name: 'Black Eagles', kind: 'house', parentId: 'oa', aliases: ['Eagles'], members: [{ key: k('byl'), role: 'professor' }], about: '', secret: false },
        { id: 'bs', name: 'Blade Breakers', kind: 'mercenary band', parentId: '', aliases: [], members: [{ key: k('jer'), role: 'captain' }], about: '', secret: false },
    );
    return normalizeWorld({ ...w, conflicts });
}
const worldsFor = (w) => new Map([['FE', { world: w, ...kinNames(w, cards) }]]);
const lines = (w, scene, recentText = 'A quiet morning.') => kinBlockLines({ worlds: worldsFor(w), worldOf, roster, scene, recentText });

test('conflicts are repaired: real circles, never with itself, one per pair', () => {
    const w = world([]);
    const out = normalizeConflicts([
        { a: 'bl', b: 'be', kind: 'rivalry' }, { a: 'be', b: 'bl', kind: 'war' }, { a: 'bl', b: 'bl' }, { a: 'bl', b: 'nope' }, { a: 'bs', b: '', kind: 'distrust', heat: 'high' },
    ], w.circles);
    assert.equal(out.length, 2);
    assert.equal(out[0].kind, 'rivals');
    assert.equal(conflictSentence(out[1], w.circles), 'Blade Breakers distrusts everyone outside it. Feelings are running high.');
});

test('a conflict goes in when both sides are here, or one is here and the other is named', () => {
    const w = world([{ a: 'bl', b: 'be', kind: 'rivals', about: 'the mock battle', heat: 'high' }]);
    const line = 'Blue Lions and Black Eagles are rivals: the mock battle. Feelings are running high.';
    let got = lines(w, ['dim', 'byl']);
    assert.ok(got.get('dim').circles.includes(line));
    assert.ok(got.get('byl').circles.includes(line));
    got = lines(w, ['dim'], 'The Eagles are training again.');
    assert.ok(got.get('dim').circles.includes(line), 'named by an alias');
    got = lines(w, ['dim', 'ded']);
    assert.ok(!got.get('dim')?.circles.includes(line), 'only Blue Lions here, the Eagles unnamed');
});

test('a conflict with outsiders goes in with a non-member here, and a secret one only to members', () => {
    const open = world([{ a: 'bs', b: '', kind: 'distrust' }]);
    let got = lines(open, ['jer', 'player:me']);
    assert.deepEqual(got.get('jer').circles, ['Blade Breakers distrusts everyone outside it.']);
    got = lines(open, ['jer', 'byl']);
    assert.ok(got.get('byl').circles.includes('Blade Breakers distrusts everyone outside it.'), 'an outsider knows of an open one');
    const hidden = world([{ a: 'bs', b: '', kind: 'distrust', secret: true }]);
    got = lines(hidden, ['jer', 'byl']);
    assert.ok(got.get('jer').circles.some(l => /Only their members know/.test(l)));
    assert.ok(!(got.get('byl')?.circles || []).some(l => /Blade Breakers distrusts/.test(l)), 'a secret one stays with the members');
    assert.equal(lines(open, ['jer']).size, 0, 'nobody outside it here, nothing sent');
});

test('the circle note names its open conflicts, never a secret one', () => {
    const w = world([{ a: 'bl', b: 'be', kind: 'feud' }, { a: 'bl', b: 'bs', kind: 'war', secret: true }]);
    const note = circleNoteText(w, 'bl', kinNames(w, cards).nameOf);
    assert.match(note, /Blue Lions and Black Eagles have a feud\./);
    assert.doesNotMatch(note, /war/);
    assert.equal(conflictsGoWarning(w, 'bl'), 'Its 2 conflicts go too.');
});

test('a story can start, change and end a conflict, and canon stays as it was', () => {
    const w = world([]);
    const changes = [
        { id: 'k1', world: 'FE', op: 'conflict', circle: 'Blue Lions', with: 'Black Eagles', kind: 'war', heat: 'high', note: 'a stolen banner', story_order: 1 },
        { id: 'k2', world: 'FE', op: 'conflict', circle: 'Black Eagles', with: 'Blue Lions', kind: 'rivals', heat: 'low', story_order: 2 },
    ];
    let story = storyWorld(w, changes, 'FE', cards).world;
    assert.equal(story.conflicts.length, 1);
    assert.equal(story.conflicts[0].kind, 'rivals');
    assert.equal(story.conflicts[0].about, 'a stolen banner', 'a change keeps what it does not say');
    story = storyWorld(w, [...changes, { id: 'k3', world: 'FE', op: 'truce', circle: 'Blue Lions', with: 'Black Eagles', story_order: 3 }], 'FE', cards).world;
    assert.equal(story.conflicts.length, 0);
    assert.equal(w.conflicts.length, 0);
    assert.equal(kinChangeLine(changes[0]), 'Blue Lions and Black Eagles went to war (a stolen banner). Feelings are running high.');
    assert.equal(applyKinChange(normalizeWorld(structuredClone(w)), { op: 'truce', circle: 'Blue Lions', with: 'Black Eagles' }), false, 'no peace to make');
});

test('the reading pass keeps a conflict between circles it was given', () => {
    const w = world([]);
    const store = emptyStore();
    const read = beginRead(store, { key: '1:0', messageId: 1 });
    const table = castTable(roster, ['dim', 'byl']);
    const out = applyKinPass(store, [
        { type: 'war', circle: 'Blue Lions', against: 'Black Eagles', heat: 'high', about: 'the banner' },
        { type: 'conflict', circle: 'Knights of Nowhere', against: 'outsiders' },
    ], { table, roster, read, source: { type: 'chat' }, worldOf, storyOf: () => w });
    assert.equal(out.added.length, 1);
    assert.equal(store.kinChanges[0].op, 'conflict');
    assert.equal(store.kinChanges[0].kind, 'war');
    assert.equal(out.dropped.length, 1);
});

test('"outsiders" is the one circle that the same answer names under standing', () => {
    const go = (standing) => {
        const store = emptyStore();
        const read = beginRead(store, { key: '1:0', messageId: 1 });
        applyKinPass(store, [{ type: 'conflict', circle: 'Blue Lions', against: 'outsiders', kind: 'allied' }],
            { table: castTable(roster, ['dim', 'byl']), roster, read, source: { type: 'chat' }, worldOf, storyOf: () => world([]), standing });
        return store.kinChanges[0].with;
    };
    assert.equal(go([{ circle: 'Black Eagles', with: 'Blue Lions', change: 'up' }]), 'Black Eagles');
    assert.equal(go([]), '');
    assert.equal(go([{ circle: 'Black Eagles', with: 'Blue Lions' }, { circle: 'Blue Lions', with: 'Blade Breakers' }]), '', 'two of them: everyone outside stays');
});

test('conflicts travel in a families file by circle name and merge without doubles', () => {
    const w = world([{ a: 'bl', b: 'be', kind: 'feud', about: 'old grudge' }, { a: 'bs', b: '', kind: 'distrust', secret: true }]);
    const { nameOf } = kinNames(w, cards);
    const file = JSON.parse(JSON.stringify(worldToFile(w, nameOf)));
    assert.deepEqual(file.conflicts[0], { a: 'Blue Lions', b: 'Black Eagles', kind: 'feud', about: 'old grudge', heat: 'medium', secret: false });
    const back = worldFromFile(file, cards);
    assert.equal(back.conflicts.length, 2);
    assert.equal(back.circles.find(c => c.id === back.conflicts[1].a).name, 'Blade Breakers');
    const merged = mergeWorld(w, back);
    assert.equal(merged.conflicts.length, 2, 'the same conflicts are not added twice');
    const plain = mergeWorld(world([]), back);
    assert.equal(plain.conflicts.length, 2);
});
