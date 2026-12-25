import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    REREAD_DEFAULTS, estimateTokens, isLocalAddress, isRemoteProfile, contextSizeOf, runsOf, planBatches,
    replyBudget, batchSystem, buildBatchPrompt, splitBatchAnswer,
} from '../src/cognition-reread-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

test('local addresses', () => {
    for (const u of ['http://localhost:11434', 'http://127.0.0.1:5001', 'http://192.168.1.20:8080', 'http://10.0.0.5', 'http://172.20.1.1', 'http://[::1]:5000', 'http://desktop.local:11434', 'http://100.70.1.2'])
        assert.equal(isLocalAddress(u), true, u);
    for (const u of ['https://openrouter.ai/api/v1', 'https://api.openai.com', 'http://172.40.0.1', 'not a url', ''])
        assert.equal(isLocalAddress(u), false, u);
});

test('remote profiles: the address decides, else the API type', () => {
    assert.equal(isRemoteProfile({ api: 'openrouter' }), true);
    assert.equal(isRemoteProfile({ api: 'ollama' }), false);
    assert.equal(isRemoteProfile({ api: 'koboldcpp', 'api-url': 'http://127.0.0.1:5001' }), false);
    assert.equal(isRemoteProfile({ api: 'ollama', 'api-url': 'https://my-ollama.example.com' }), true);
    assert.equal(isRemoteProfile({ api: 'custom', 'api-url': 'http://localhost:1234/v1' }), false);
    assert.equal(isRemoteProfile(null), true);
});

test('context size from a preset', () => {
    assert.equal(contextSizeOf({ openai_max_context: 32768 }), 32768);
    assert.equal(contextSizeOf({ max_length: 8192 }), 8192);
    assert.equal(contextSizeOf({ max_context: 16384, max_length: 4096 }), 16384);
    assert.equal(contextSizeOf({ openai_max_context: 100 }), 0);
    assert.equal(contextSizeOf(null), 0);
});

test('runs split where a read message sits between', () => {
    assert.deepEqual(runsOf([1, 2, 3, 5, 6, 9]), [[1, 2, 3], [5, 6], [9]]);
    assert.deepEqual(runsOf([]), []);
});

test('batches fit the context and the per-request limit', () => {
    const run = Array.from({ length: 25 }, (_, i) => ({ id: i, tokens: 300 }));
    const big = planBatches([run], { contextTokens: 100000, overheadTokens: 2000, perBatch: 10 });
    assert.deepEqual(big.map(b => b.length), [10, 10, 5]);
    // 8192 context, 2000 overhead: 6192 left, 1000 a message (300 + 700) → 6 a batch.
    const small = planBatches([run], { contextTokens: 8192, overheadTokens: 2000, perBatch: 10 });
    assert.ok(small.every(b => b.length <= 6));
    assert.deepEqual(small.flat(), run.map(m => m.id));
    // A message too long to share goes alone, never dropped.
    const huge = planBatches([[{ id: 1, tokens: 50000 }, { id: 2, tokens: 10 }]], { contextTokens: 8192, overheadTokens: 2000 });
    assert.deepEqual(huge, [[1], [2]]);
    // Batches never join two runs.
    const two = planBatches([[{ id: 1, tokens: 10 }], [{ id: 5, tokens: 10 }]], { contextTokens: 100000, overheadTokens: 100 });
    assert.deepEqual(two, [[1], [5]]);
});

test('reply budget', () => {
    assert.equal(replyBudget(5, { contextTokens: 100000, promptTokens: 3000, perMessage: 1500 }), 7500);
    assert.equal(replyBudget(5, { contextTokens: 8192, promptTokens: 6000, perMessage: 1500 }), 2128);
    assert.equal(replyBudget(5, { contextTokens: 8192, promptTokens: 8000, perMessage: 1500 }), 1500);
});

test('the batch prompt numbers each message and asks for one reading each', () => {
    const table = { lines: () => ['P = Byleth (the player)', 'C1 = Jeralt'] };
    const { system, user } = buildBatchPrompt({
        table, earlier: 'Jeralt: Hello.', date: 'Day 3',
        items: [{ n: 1, speaker: 'Jeralt', text: 'Come here.' }, { n: 2, speaker: 'Byleth, the player', text: 'Coming.' }],
    });
    assert.match(user, /### MESSAGE \[1\] \(Jeralt\)\nCome here\./);
    assert.match(user, /### MESSAGE \[2\] \(Byleth, the player\)\nComing\./);
    assert.match(user, /2 readings, one for each message, n 1 to 2/);
    assert.ok(user.includes('{"messages":[{"n":1,...},{"n":2,...}]}'));
    assert.match(system, /"messages":\[/);
    assert.equal((system.match(/Reply with ONE JSON object/g) || []).length, 1);
    assert.equal(batchSystem({ loops: true }).includes('"messages"'), true);
});

test('splitting the answer by message number', () => {
    const parts = splitBatchAnswer({ messages: [{ n: 2, memories: ['b'] }, { n: 1, memories: ['a'] }, { n: 2, memories: ['dup'] }, { n: 9 }, 'junk'] }, 3);
    assert.deepEqual([...parts.keys()].sort(), [1, 2]);
    assert.deepEqual(parts.get(2), { memories: ['b'] });
    assert.equal(parts.has(3), false);
    assert.deepEqual(splitBatchAnswer({ messages: [{ memories: [] }, { memories: [1] }] }, 2).get(2), { memories: [1] });
    assert.deepEqual(splitBatchAnswer({ memories: [] }, 1).get(1), { memories: [] });
    assert.equal(splitBatchAnswer({ memories: [] }, 2).size, 0);
    assert.equal(splitBatchAnswer(null, 2).size, 0);
});

test('tokens and settings', () => {
    assert.equal(estimateTokens('x'.repeat(35)), 10);
    const d = normalizeCognitionSettings({});
    assert.equal(d.rereadContext, 0);
    assert.equal(d.rereadPerBatch, REREAD_DEFAULTS.perBatch);
    assert.equal(normalizeCognitionSettings({ rereadContext: 100 }).rereadContext, 512);
    assert.equal(normalizeCognitionSettings({ rereadContext: '0' }).rereadContext, 0);
    assert.equal(normalizeCognitionSettings({ rereadContext: 32768, rereadPerBatch: 99 }).rereadPerBatch, 40);
});
