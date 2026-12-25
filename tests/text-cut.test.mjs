import test from 'node:test';
import assert from 'node:assert/strict';
import { cutAtLine, cutBlock } from '../src/text-cut-core.js';
import { buildTalkRequest, buildGroupRequest } from '../src/activity-talk-core.js';

const lines = (n) => Array.from({ length: n }, (_, i) => `- fact number ${i} about Mira`);

test('a short text is left alone', () => {
    assert.equal(cutAtLine('one\ntwo', 100), 'one\ntwo');
    assert.equal(cutAtLine('one\ntwo', 7), 'one\ntwo');
    assert.equal(cutAtLine(null, 5), '');
});

test('a long list ends at its last whole line, never over the limit', () => {
    const all = lines(60);
    for (let max = 100; max < 400; max += 7) {
        const cut = cutAtLine(all.join('\n'), max);
        assert.ok(cut.length <= max);
        assert.deepEqual(cut.split('\n'), all.slice(0, cut.split('\n').length));
    }
    assert.equal(cutAtLine('abc\ndef', 3), 'abc', 'a line that ends exactly at the limit is whole');
});

test('a text without line breaks ends at a sentence or a word', () => {
    assert.equal(cutAtLine('Mira waited. Then she left the old house behind her.', 20), 'Mira waited.');
    assert.equal(cutAtLine('word '.repeat(20), 18), 'word word word');
    assert.equal(cutAtLine('x'.repeat(50), 10).length, 10);
});

test('a bracketed block keeps its closing bracket, inside the limit', () => {
    const wrapped = `[MEMORY OF THE STORY:\n${lines(60).join('\n')}\n]`;
    const cut = cutBlock(wrapped, 300);
    assert.ok(cut.length <= 300);
    assert.ok(cut.endsWith('about Mira\n]'));
    const headed = `[MEMORY]\n${lines(60).join('\n')} [end]`;
    assert.ok(cutBlock(headed, 300).endsWith('about Mira'), 'a heading that closed itself gets no second bracket');
});

test('activity talk: a memory block is cut at a line', () => {
    const block = `[MEMORY:\n${lines(200).join('\n')}\n]`;
    const one = buildTalkRequest({ partner: 'Mira', user: 'You', activity: 'tea', beat: 'chat', blocks: [block], playerText: 'Hi' }).system;
    const many = buildGroupRequest({ names: ['Mira', 'Jon'], user: 'You', activity: 'tea', blocks: [block], playerText: 'Hi', how: '' }).system;
    for (const system of [one, many]) {
        const kept = system.split('\n').filter(l => l.startsWith('- fact'));
        assert.ok(kept.length > 20);
        assert.deepEqual(kept, lines(200).slice(0, kept.length));
    }
});

test('activity talk: a Cognition block goes in whole, however long', () => {
    const cognition = `[WHAT MIRA REMEMBERS, AND HOW MIRA SEES THE OTHERS HERE]\n${lines(90).join('\n')}\nThese are yours. Never say a secret to someone who does not know it.`;
    assert.ok(cognition.length > 2000);
    assert.ok(buildTalkRequest({ partner: 'Mira', user: 'You', activity: 'tea', beat: 'chat', cognition, playerText: 'Hi' }).system.includes(cognition));
    assert.ok(buildGroupRequest({ names: ['Mira', 'Jon'], user: 'You', activity: 'tea', cognition, playerText: 'Hi', how: '' }).system.includes(cognition));
    assert.ok(!/undefined/.test(buildTalkRequest({ partner: 'Mira', user: 'You', activity: 'tea', beat: 'start' }).system));
});
