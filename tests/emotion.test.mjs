import test from 'node:test';
import assert from 'node:assert/strict';
import {
    splitBySpeaker, partsToLabel, withFeelings, withoutReply, feelingLines, feelingMatches, normalizeFeelings, feelingsForRecall, stemOf,
} from '../src/cognition-emotion-core.js';
import { plannerPrompt } from '../src/cognition-agent-core.js';
import { scoreMemory } from '../src/cognition-recall-core.js';
import { FEELING_BONUS } from '../src/cognition-emotion-core.js';
import { normalizeStore } from '../src/cognition-store-core.js';

test('a reply is split by its speaker tags, one part per person', () => {
    const text = 'The rain kept on.\n⟦Seraphina⟧ "Ichigo, call Orihime now."\n⟦Ichigo⟧ "Fine, fine."\n⟦Seraphina⟧ (Why is my face so hot?)';
    const parts = splitBySpeaker(text, { open: '⟦', close: '⟧' }, 'Narrator');
    assert.deepEqual(parts.map(p => p.name), ['Narrator', 'Seraphina', 'Ichigo']);
    assert.match(parts[1].text, /call Orihime/);
    assert.match(parts[1].text, /face so hot/);
    assert.equal(splitBySpeaker('[[Rangiku]] Cheers!', { open: '⟦', close: '⟧' })[0].name, 'Rangiku');
    assert.equal(partsToLabel(parts).length, 3);
    assert.equal(partsToLabel([{ name: 'A', text: 'Hi.' }]).length, 0);
});

test('feelings keep the newest label per person and drop a swiped reply', () => {
    let f = withFeelings({}, [{ id: 'r', label: 'Embarrassment' }, { id: 'i', label: 'annoyance' }], 5, 100);
    f = withFeelings(f, [{ id: 'r', label: 'joy' }], 7, 200);
    assert.equal(f.r.label, 'joy');
    assert.equal(f.i.label, 'annoyance');
    assert.deepEqual(Object.keys(withoutReply(f, 5)), ['r']);
    assert.deepEqual(feelingLines({ ...f, n: { label: 'neutral' } }, ['r', 'i', 'n'], id => ({ r: 'Seraphina', i: 'Ichigo', n: 'Rukia' }[id])), ['Seraphina: joy', 'Ichigo: annoyance']);
    assert.deepEqual(normalizeFeelings({ x: { label: '' }, y: 'bad' }), {});
    assert.equal(normalizeStore({ feelings: f }).feelings.r.label, 'joy');
    const recall = feelingsForRecall({ a: { label: 'fear', messageId: 3, at: 1 }, b: { label: 'joy', messageId: 9, at: 2 } }, id => (id === 'b' ? 'a' : id), 9);
    assert.equal(recall.a.label, 'fear');
});

test('a feeling matches memories that felt the same way', () => {
    assert.equal(stemOf('embarrassed'), stemOf('embarrassment'));
    assert.ok(feelingMatches('embarrassment', ['flustered']));
    assert.ok(feelingMatches('nervousness', ['anxious', 'hopeful']));
    assert.ok(feelingMatches('desire', ['longing']));
    assert.ok(!feelingMatches('joy', ['grief', 'anger']));
    assert.ok(!feelingMatches('neutral', ['calm']));
    const m = { id: 'm1', holder: 'r', importance: 50, emotional_intensity: 50, emotions: ['embarrassed'], story_order: 1, triggers: [] };
    const plain = scoreMemory(m, { latest: 1 });
    const felt = scoreMemory(m, { latest: 1, feeling: 'embarrassment' });
    assert.ok(felt.felt);
    assert.ok(Math.abs(felt.score - plain.score - FEELING_BONUS) < 1e-9);
});

test('the recall agent is told how the scene feels', () => {
    const { system, user } = plannerPrompt({ message: 'Hi', scene: ['Seraphina'], feelings: ['Seraphina: embarrassment'] });
    assert.match(user, /How they feel now: Seraphina: embarrassment\./);
    assert.match(system, /felt the way they feel now/);
    assert.doesNotMatch(plannerPrompt({ message: 'Hi' }).system, /feel now/);
});
