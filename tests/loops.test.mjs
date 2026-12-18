import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as X from '../src/cognition-extract-core.js';
import * as L from '../src/cognition-loops-core.js';
import { applyLoopPass } from '../src/cognition-loops-story-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import * as T from '../src/cognition-transfer-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const MESSAGE = 'Jeralt grips Byleth\'s shoulder. "I will be back before the moon is full. You have my word." Rhea hears it from the steps.';
const source = { type: 'chat', messageId: 4, swipeId: 0, key: '4:0', sendDate: 'd4' };
const read = (s, key = '4:0', messageId = 4) => S.beginRead(s, { key, pass: 'light', messageId, swipeId: 0, sendDate: `d${messageId}` });

test('a loop is kept only with words from the message, with the people who know of it', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    const out = applyLoopPass(s, {
        loops: [
            { kind: 'promise', text: 'Jeralt promised Byleth to be back before the full moon.', quote: 'I will be back before the moon is full.', owes: 'C1', to: 'P', heard_by: ['C2'], due: 'Before the full moon' },
            { kind: 'threat', text: 'Rhea threatened Jeralt.', quote: 'words nobody said', owes: 'C2' },
            { kind: 'plan', text: 'Seteth plans to leave.', quote: 'You have my word.', owes: 'Seteth' },
        ],
    }, { table, roster, read: read(s), source, message: MESSAGE });
    assert.equal(s.loops.length, 1);
    const l = s.loops[0];
    assert.deepEqual([l.kind, l.owes, l.to, l.status], ['promise', 'c_jeralt', P, 'open']);
    assert.deepEqual(new Set(l.aware), new Set(['c_jeralt', P, 'c_rhea']));
    assert.equal(out.dropped.length, 2);
    assert.ok(L.knowsLoop(l, 'c_rhea'));
    assert.ok(!L.knowsLoop(l, 'c_seteth'));
});

test('settling a loop is undone with its read, and the block shows open loops only to who knows', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', P]);
    applyLoopPass(s, { loops: [{ kind: 'promise', text: 'Jeralt promised Byleth to be back before the full moon.', quote: 'You have my word.', owes: 'C1', to: 'P' }] },
        { table, roster, read: read(s), source, message: MESSAGE });
    const block = buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject: { budgetTokens: 2000 } });
    // Written once, naming who knows of it, and never Rhea, who was not told.
    assert.match(block.text, /Still open[\s\S]*- Promise: Jeralt promised[^\n]* Knows: Jeralt and Byleth\./);
    assert.equal(block.text.split('Promise:').length, 2);
    assert.doesNotMatch(block.text.split('## RHEA')[1] || '', /Promise/);

    const { lines, refs } = L.openLoopsTable(s, ['c_jeralt'], { nameOf: roster.nameOf });
    assert.match(lines[0], /^L1: promise \(Jeralt to Byleth\)/);
    const r2 = read(s, '9:0', 9);
    const out = applyLoopPass(s, { settled: [{ ref: 'L1', how: 'done', why: 'Jeralt came back on the eve of the full moon.' }] },
        { table, roster, read: r2, source: { ...source, key: '9:0', messageId: 9 }, message: 'Jeralt is back.', refs });
    assert.equal(out.added[0].kind, 'closed');
    assert.equal(s.loops[0].status, 'kept');
    assert.equal(S.addedByMessage(s, 9).find(x => x.kind === 'closed')?.record.id, s.loops[0].id);
    S.revertRead(s, '9:0');
    assert.equal(s.loops[0].status, 'open', 'undoing the read opens it again');
    S.revertRead(s, '4:0');
    assert.equal(s.loops.length, 0);
});

test('a loop said twice is kept once, and scores fade with story unless pinned', () => {
    const a = L.normalizeLoop({ kind: 'debt', text: 'Rhea owes Jeralt a favour.', owes: 'c_rhea', to: 'c_jeralt', story_order: 1 });
    const b = L.normalizeLoop({ kind: 'debt', text: 'Rhea owes Jeralt a favour', owes: 'c_rhea', to: 'c_jeralt' });
    assert.ok(L.sameLoop(a, b));
    assert.ok(L.loopScore(a, 2) > L.loopScore(a, 200));
    assert.equal(L.loopScore({ ...a, pinned: true }, 200), Infinity);
    assert.equal(L.loopKind('secret'), 'question');
    assert.equal(L.loopKind('nonsense'), 'plan');
});

test('old threads come in as loops everyone knows of, and pruning keeps hand-written and pinned ones', () => {
    const loops = L.loopsFromThreads({ threads: [
        { kind: 'promise', text: 'Jeralt will return.', who: 'Jeralt', opened: 2, status: 'open' },
        { kind: 'secret', text: 'Who sent the letter?', who: 'Someone Else', opened: 1, status: 'open', pinned: true },
        { kind: 'debt', text: 'The ferry fare.', opened: 3, status: 'closed' },
    ] }, roster.idOf);
    assert.equal(loops.length, 3);
    assert.equal(loops.find(l => l.kind === 'promise').owes, 'c_jeralt');
    assert.equal(loops.find(l => l.kind === 'question').about, 'Someone Else');
    assert.equal(loops.find(l => l.kind === 'debt').status, 'kept');
    assert.ok(loops.every(l => L.everyoneKnows(l) && L.knowsLoop(l, 'c_rhea')));

    const s = S.emptyStore();
    for (const l of loops) S.addRecord(s, 'loop', l, { keepOrder: true });
    S.addRecord(s, 'loop', { kind: 'plan', text: 'A plan written by hand.', source: { type: 'hand' } });
    const gone = L.pruneLoops(s, { openMax: 0, closedKeep: 0 });
    assert.deepEqual(gone.open, 1);
    assert.ok(s.loops.some(l => l.pinned));
    assert.ok(s.loops.some(l => l.source.type === 'hand'));
    const block = buildCognitionBlock(s, roster, { scene: ['c_jeralt', P], inject: { budgetTokens: 2000 } });
    assert.match(block.text, /^\[WHAT EACH[\s\S]*Still open[\s\S]*Who sent the letter/);
});

test('loops travel in a Cognition file and the light prompt only asks for them when on', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'loop', { kind: 'deadline', text: 'Jeralt must reach the monastery by the harvest.', owes: 'c_jeralt', aware: ['c_rhea'] });
    const file = T.exportCognition(s, roster);
    const target = S.emptyStore();
    const res = T.importCognition(target, JSON.parse(JSON.stringify(file)), roster);
    assert.equal(res.added.loop, 1);
    assert.deepEqual(target.loops[0].aware.sort(), ['c_jeralt', 'c_rhea']);
    assert.match(T.describeImport(res), /1 unfinished business/);

    const table = X.castTable(roster, ['c_jeralt', P]);
    assert.doesNotMatch(X.buildLightPrompt({ table, message: 'x' }).system, /"settled"/);
    const on = X.buildLightPrompt({ table, message: 'x', loops: { lines: ['L1: plan (Jeralt): Leave.'] } });
    assert.match(on.system, /"loops":\[[\s\S]*"settled":\[/);
    assert.match(on.user, /### OPEN LOOPS/);
    JSON.parse(on.system.split('Shape:\n')[1]);
});
