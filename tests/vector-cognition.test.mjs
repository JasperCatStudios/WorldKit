import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVectorSettings, VECTOR_MODULES, vectorizeTargets, historySourceLine, moduleActive, VECTORIZE_CHOICES } from '../src/vector-core.js';

test('Cognition memories are a vector module of their own, off until switched on', () => {
    assert.equal(VECTOR_MODULES.cognition.scope, 'chat');
    const s = normalizeVectorSettings({ enabled: true });
    assert.equal(s.modules.cognition.enabled, false);
    assert.equal(moduleActive(s, 'cognition'), false);
    const on = normalizeVectorSettings({ enabled: true, modules: { cognition: { enabled: true } } });
    assert.equal(moduleActive(on, 'cognition'), true);
    assert.ok(VECTORIZE_CHOICES.some(c => c.value === 'cognition'));
    assert.ok(vectorizeTargets('all').some(t => t.id === 'cognition'));
    assert.match(historySourceLine('cognition', true), /whole memories/);
});
