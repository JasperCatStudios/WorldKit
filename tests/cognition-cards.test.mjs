import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRoster, emptyStore, setRelationshipState, setRules, normalizeStore, findRelationship } from '../src/cognition-store-core.js';
import { relationshipLine } from '../src/cognition-relations-core.js';
import { buildCheckPrompt } from '../src/cognition-extract-core.js';
import { whoKnowsEvent, rememberedBy, pairSummary, meterShare } from '../src/cognition-view-core.js';

const roster = makeRoster([{ id: 'ich', name: 'Ichigo' }, { id: 'rei', name: 'Reina' }, { id: 'ruk', name: 'Rukia' }], { id: 'player:me', name: 'Jessie' });

test('a card lists everyone an event touches, and who did not know stays so', () => {
    const store = normalizeStore({
        events: [{ id: 'e1', summary: 'Ichigo kisses the sleeping Reina.', participants: ['ich', 'rei'], unaware: ['rei'], secret: { owners: ['ich'] } }],
        knowledge: [
            { id: 'k1', holder: 'ich', event_id: 'e1', awareness: 'full', status: 'current' },
            { id: 'k2', holder: 'ruk', event_id: 'e1', awareness: 'suspicion', status: 'current' },
            { id: 'k3', holder: 'rei', event_id: 'e1', awareness: 'full', status: 'current' },
        ],
        memories: [{ id: 'm1', holder: 'ich', event_id: 'e1', summary: 'x' }, { id: 'm2', holder: 'ruk', event_id: 'e1', summary: 'y' }],
    });
    const ev = store.events[0];
    assert.deepEqual(whoKnowsEvent(store, ev).map(p => `${p.id}:${p.stand}`), ['ich:keeps', 'ruk:suspects', 'rei:unaware']);
    assert.deepEqual(rememberedBy(store, store.memories[0]), ['ruk']);
    assert.equal(meterShare(140), 100);
});

test('Not mutual keeps each side its own locks and tells the story and the reader', () => {
    const store = emptyStore();
    const ab = setRelationshipState(store, 'ich', 'rei', { status: 'Longs for her', stance_tags: ['romantic'] }).rel;
    const ba = setRelationshipState(store, 'rei', 'ich', { status: 'Close friend', stance_tags: [] }).rel;
    setRules(store, ab.id, { notMutual: true, romance: { on: true, stage: 'quiet longing' } });
    setRules(store, ba.id, { notMutual: true, platonic: true });
    assert.equal(findRelationship(store, 'ich', 'rei').rules.romance.on, true);
    assert.equal(findRelationship(store, 'rei', 'ich').rules.platonic, true);
    assert.match(relationshipLine(ab, roster), /Not mutual: Reina does not see Ichigo the same way\./);
    const { user } = buildCheckPrompt(store, { pairs: [{ from: 'ich', to: 'rei' }], roster });
    assert.match(user, /NOT MUTUAL: Ichigo and Reina feel differently/);
    assert.match(user, /Reina's side, for contrast: Close friend\./);
    const sum = pairSummary(store, 'ich', 'rei', id => roster.nameOf(id));
    assert.ok(sum.notMutual);
    assert.deepEqual(sum.lines, ['Ichigo → Reina: Longs for her (romantic)', 'Reina → Ichigo: Close friend']);
    assert.equal(normalizeStore(store).relationships.find(r => r.from === 'ich').rules.notMutual, true);
});

test('the list keeps the filters and sort, and the search matches every word', async () => {
    const { matchesQuery, arrange } = await import('../src/ui-cognition-list.js');
    assert.ok(matchesQuery('Reina shields Ichigo from the hollow', 'ichigo HOLLOW'));
    assert.ok(!matchesQuery('Reina shields Ichigo', 'ichigo orihime'));
    const items = [{ n: 2, k: 'a' }, { n: 5, k: 'b' }, { n: 1, k: 'a' }];
    const view = { sort: 'big', filters: { kind: 'a' } };
    const out = arrange(items, {
        sorts: [{ id: 'small', compare: (x, y) => x.n - y.n }, { id: 'big', compare: (x, y) => y.n - x.n }],
        filters: [{ id: 'kind', test: (it, v) => it.k === v }],
        view,
    });
    assert.deepEqual(out.map(x => x.n), [2, 1]);
});
