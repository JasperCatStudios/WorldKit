import test from 'node:test';
import assert from 'node:assert/strict';
import { slotTextOf, readSearchAnswer, reasonText, compareSummary } from '../src/vectfox-compare-core.js';

test('VectFox slots are read in key order, others left out', () => {
    const prompts = {
        '3_vectfox_eventbase': { value: ' Events here ' },
        '3_vectfox': { value: 'Main recall' },
        worldkit_cognition: { value: 'not VectFox' },
        '3_vectfox_summarizer': { value: '' },
    };
    assert.equal(slotTextOf(prompts), 'Main recall\n\nEvents here');
    assert.equal(slotTextOf(undefined), '');
});

test('search answers and refusals', () => {
    assert.deepEqual(readSearchAnswer({ ok: true, injectionText: ' x ', events: [{}, {}] }), { ok: true, text: 'x', events: 2, why: '' });
    const r = readSearchAnswer({ ok: false, reason: 'backend-unsupported' });
    assert.equal(r.ok, false);
    assert.match(r.why, /Qdrant/);
    assert.equal(readSearchAnswer(null).ok, false);
    assert.match(reasonText('something-new'), /something-new/);
});

test('the summary gives sizes and names only one side brings up', () => {
    const s = compareSummary({ cognition: 'Astrid remembers the fire with Agnes.', vectfox: 'Agnes at the market.', names: ['Astrid', 'Agnes', 'Bo', 'Agnes'] });
    assert.match(s, /^Cognition about 10 tokens, VectFox about 5 tokens\./);
    assert.match(s, /Only Cognition names Astrid\./);
    assert.doesNotMatch(s, /Only VectFox/);
    assert.doesNotMatch(compareSummary({ cognition: 'Astridson', vectfox: '', names: ['Astrid'] }), /Astrid\./);
});
