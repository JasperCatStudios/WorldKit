import test from 'node:test';
import assert from 'node:assert/strict';
import { TIE_CHOICES, OUTSIDER_CHOICES, REPUTATION_CHOICES, tieChoice, tiePlan, tiesOfGroup, reputationScore, toldOfTie } from '../src/cognition-group-tie-core.js';
import { bandOf, standingsOf, normalizeStandingChange } from '../src/cognition-standing-core.js';

const world = {
    circles: [{ id: 'a', name: 'Night Boats', members: [] }, { id: 'b', name: 'Harbour Watch', members: [] }, { id: 'c', name: 'Regulars', members: [] }],
    conflicts: [{ id: 'x', a: 'a', b: 'b', kind: 'war', about: '', heat: 'medium', secret: false }, { id: 'y', a: 'a', b: '', kind: 'distrust', about: '', heat: 'medium', secret: false }],
    standing: [{ a: 'a', b: 'b', score: -80, note: '' }, { a: 'b', b: 'c', score: 40, note: '' }, { a: 'a', b: 'c', score: 5, note: '' }],
};

test('every choice, picked from any score, is what the pair then is', () => {
    for (const [id] of TIE_CHOICES) {
        for (let score = -100; score <= 100; score += 5) {
            const plan = tiePlan(id, score);
            assert.equal(tieChoice(plan.conflict ? { kind: plan.conflict } : null, plan.score), id, `${id} from ${score}`);
        }
    }
    assert.equal(tiePlan('nonsense'), null);
});

test('peace after a war leaves nothing hostile behind', () => {
    assert.deepEqual(tiePlan('neutral', -80), { conflict: '', score: 0 });
    assert.equal(bandOf(tiePlan('allied', -80).score).id, 'warm');
    assert.equal(bandOf(tiePlan('war', 70).score).id, 'hostile');
});

test('a score that already fits is not moved', () => {
    assert.equal(tiePlan('warm', 25).score, 25);
    assert.equal(tiePlan('war', -95).score, -95);
    assert.equal(tiePlan('rivals', 35).score, 35);
    assert.equal(reputationScore('warm', 25), 25);
    assert.equal(reputationScore('hostile', 25), -80);
    assert.equal(reputationScore('nonsense', 25), null);
});

test('a group lists what it has with others, worst first, and leaves out the neutral', () => {
    const list = tiesOfGroup(world, standingsOf(world, null), 'a');
    assert.deepEqual(list.map(t => [t.words, t.side]), [['At war with Harbour Watch', 'foe'], ['Distrusts everyone outside it', 'foe']]);
    assert.deepEqual(tiesOfGroup(world, standingsOf(world, null), 'b').map(t => t.words), ['At war with Night Boats', 'On good terms with Regulars']);
    assert.deepEqual(tiesOfGroup(world, standingsOf(world, null), 'c').map(t => t.side), ['friend']);
});

test('the menus hold every state, and outsiders only conflicts or nothing', () => {
    assert.deepEqual(OUTSIDER_CHOICES.map(x => x[0]), ['war', 'feud', 'rivals', 'distrust', 'neutral', 'allied']);
    assert.deepEqual(REPUTATION_CHOICES.map(x => x[1]), ['Hated', 'Disliked', 'Neutral', 'Liked', 'Honored']);
});

test('what the story is told is the prompt\'s own sentence, and nothing when neutral', () => {
    assert.match(toldOfTie(world, world.conflicts[0], null), /Night Boats and Harbour Watch are at war/);
    assert.equal(toldOfTie(world, null, null), '');
});

test('a change by hand may cross the whole scale, one the reader makes may not', () => {
    assert.equal(normalizeStandingChange({ a: 'x', b: 'y', delta: 160, by: 'hand' }).delta, 160);
    assert.equal(normalizeStandingChange({ a: 'x', b: 'y', delta: 160, by: 'read' }).delta, 30);
});
