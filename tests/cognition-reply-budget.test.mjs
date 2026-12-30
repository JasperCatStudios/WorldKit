import test from 'node:test';
import assert from 'node:assert/strict';
import { COGNITION_DEFAULTS, OLD_REPLY_BUDGET, normalizeCognitionSettings, raiseOldReplyBudget } from '../src/cognition-settings-core.js';

test('Cognition starts with a 20000 token Reply Budget', () => {
    assert.equal(COGNITION_DEFAULTS.maxTokens, 20000);
    assert.equal(normalizeCognitionSettings(undefined).maxTokens, 20000);
    assert.equal(normalizeCognitionSettings({}).maxTokens, 20000);
});

test('a Reply Budget someone chose is kept, within 200 to 32000', () => {
    assert.equal(normalizeCognitionSettings({ maxTokens: 4000 }).maxTokens, 4000);
    assert.equal(normalizeCognitionSettings({ maxTokens: 50000 }).maxTokens, 32000);
    assert.equal(normalizeCognitionSettings({ maxTokens: 10 }).maxTokens, 200);
});

test('an install still on the old 1500 moves up to 20000, once', () => {
    const s = { cognition: normalizeCognitionSettings({ maxTokens: OLD_REPLY_BUDGET }) };
    assert.equal(raiseOldReplyBudget(s), true);
    assert.equal(s.cognition.maxTokens, 20000);
    assert.equal(s.cognitionReplyBudgetRaised, true);
    // Set back to 1500 afterwards on purpose: left alone.
    s.cognition.maxTokens = OLD_REPLY_BUDGET;
    assert.equal(raiseOldReplyBudget(s), false);
    assert.equal(s.cognition.maxTokens, OLD_REPLY_BUDGET);
});

test('any other saved Reply Budget is left as it is', () => {
    for (const n of [800, 3000, 12000, 32000]) {
        const s = { cognition: { maxTokens: n } };
        assert.equal(raiseOldReplyBudget(s), false);
        assert.equal(s.cognition.maxTokens, n);
        assert.equal(s.cognitionReplyBudgetRaised, true);
    }
});

test('a new install has nothing to move and gets the new default', () => {
    const s = {};
    assert.equal(raiseOldReplyBudget(s), false);
    assert.equal(s.cognitionReplyBudgetRaised, true);
    assert.equal(normalizeCognitionSettings(s.cognition).maxTokens, 20000);
    assert.equal(raiseOldReplyBudget(null), false);
});
