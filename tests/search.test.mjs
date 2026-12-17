import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/cognition-search-core.js';

const mems = [
    { id: 'm1', summary: 'Jeralt found Byleth asleep by the river.', triggers: ['river'], quotes: [{ text: 'The monastery bells woke me.' }] },
    { id: 'm2', summary: 'Jeralt carried a baby out of a burning room at the monastery.', triggers: ['fire', 'smoke'] },
    { id: 'm3', summary: 'Rhea shared tea with Seteth in the garden.', triggers: ['tea'] },
    { id: 'm4', summary: 'Sothis spoke to Byleth in a dream.', triggers: ['throne'] },
];

test('words are lower case, without common words or a possessive s', () => {
    assert.deepEqual(W.wordsOf("The Archbishop's tea was cold!"), ['archbishop', 'tea', 'cold']);
});

test('a memory is searched by its summary and triggers, never its quotes', () => {
    const t = W.memorySearchText(mems[0]);
    assert.equal(t, 'Jeralt found Byleth asleep by the river. river');
    assert.ok(!t.includes('bells'));
    assert.equal(W.memorySearchText({ title: 'Only a title' }), 'Only a title');
});

test('word scoring reaches every memory, and rare words count more', () => {
    const s = W.wordScores(mems, 'Byleth heard about the throne');
    assert.equal(s.get('m4'), 1, 'two shared words, one of them rare');
    assert.ok(s.get('m1') < s.get('m4'));
    assert.equal(s.has('m3'), false);
    assert.equal(W.wordScores(mems, 'the and of').size, 0, 'common words alone find nothing');
    assert.equal(W.wordScores(mems, 'bells').size, 0, 'a word said in a quote does not pull a memory in');
});

test('the blend lifts a memory both sides found and keeps a word-only find', () => {
    const meaning = new Map([['m1', 1], ['m2', 0.98], ['m3', 0.96]]);
    const words = W.wordScores(mems, 'smoke rose over the monastery');
    const b = W.blendScores(meaning, words);
    assert.equal(b.get('m2'), 1, 'found by meaning and by words');
    assert.ok(b.get('m1') < b.get('m2'));
    const onlyWords = W.blendScores(new Map([['m1', 1]]), W.wordScores(mems, 'throne'));
    assert.ok(onlyWords.get('m4') > 0, 'the meaning search never returned it, the words found it');
    assert.equal(W.blendScores(null, words), null, 'no meaning search, so Cognition ranks as before');
});

test('hybridSimilarity returns the blend and the word scores', () => {
    const r = W.hybridSimilarity(mems, 'tea in the garden', new Map([['m3', 1]]));
    assert.equal(r.similarity.get('m3'), 1);
    assert.ok(r.words.get('m3') > 0);
});
