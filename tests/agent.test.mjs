import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as C from '../src/cognition-recall-core.js';
import * as A from '../src/cognition-agent-core.js';
import { normalizeInject } from '../src/cognition-settings-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);

test('agent settings: defaults, and numbers kept in range', () => {
    assert.deepEqual(A.normalizeRecallAgent(undefined), { ...A.RECALL_AGENT_DEFAULTS });
    const r = A.normalizeRecallAgent({ enabled: false, searches: 40, extra: -1, waitMs: 1 });
    assert.equal(r.enabled, false);
    assert.equal(r.searches, 6);
    assert.equal(r.extra, 0);
    assert.equal(r.waitMs, 2000);
});

test('the agent has a minute, also where the old ten seconds were saved', () => {
    assert.equal(A.normalizeRecallAgent(undefined).waitMs, 60000);
    assert.equal(A.normalizeRecallAgent({ timeoutMs: 10000 }).waitMs, 60000);
    assert.equal(A.normalizeRecallAgent({ timeoutMs: 45000 }).waitMs, 45000, 'a longer limit somebody chose stays');
    assert.equal(A.normalizeRecallAgent({ waitMs: 10000 }).waitMs, 10000, 'ten seconds can still be chosen');
    assert.equal(A.normalizeRecallAgent({ timeoutMs: 45000, waitMs: 20000 }).waitMs, 20000);
});

test('the planner prompt holds the scene, the turns and the newest message', () => {
    const { system, user } = A.plannerPrompt({ message: 'Do you remember the river?', turns: [{ name: 'Jeralt', text: 'Morning.' }], scene: ['Jeralt', 'Byleth'], max: 3 });
    assert.match(system, /at most 3/);
    assert.match(system, /never he, she, they/);
    assert.match(user, /In the scene: Jeralt, Byleth\./);
    assert.match(user, /Jeralt: Morning\./);
    assert.match(user, /Newest message:\nDo you remember the river\?/);
});

test('reading the plan: reasoning and fences taken out, copies dropped, capped', () => {
    const raw = '<think>Let me think about "{" this.</think>\n```json\n{"searches": ["Jeralt river morning", "jeralt river morning", "  Byleth   mother secret  ", "", "Church fire baby", "Rhea tea Seteth"], "reason": "Asked about the river."}\n```';
    const plan = A.parsePlan(raw, 3);
    assert.deepEqual(plan.searches, ['Jeralt river morning', 'Byleth mother secret', 'Church fire baby']);
    assert.equal(plan.reason, 'Asked about the river.');
    assert.deepEqual(A.parsePlan('{"queries": [{"query": "Seteth tea"}]}').searches, ['Seteth tea']);
    assert.equal(A.parsePlan('no json here'), null);
    assert.equal(A.parsePlan('{"searches": []}'), null);
    assert.equal(A.parsePlan('{"searches": "one"}'), null);
});

test('hits: memories at or above the threshold, best first, no family or circle facts', () => {
    const sim = new Map([['a', 0.3], ['kinfact:x', 1], ['b', 0.9], ['c', 0.1]]);
    assert.deepEqual(A.hitsOf(sim, { threshold: 0.25 }).map(h => h.id), ['b', 'a']);
    assert.deepEqual(A.hitsOf(null), []);
});

test('round robin: one per search in turn, skipping what cannot go in', () => {
    const lists = [[{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ id: 'a' }, { id: 'x' }, { id: 'y' }], [{ id: 'z' }]];
    const no = new Set(['x']);
    const out = A.roundRobin(lists, id => !no.has(id), 4);
    assert.deepEqual(out, [{ id: 'a', search: 0 }, { id: 'y', search: 1 }, { id: 'z', search: 2 }, { id: 'b', search: 0 }]);
    assert.deepEqual(A.roundRobin([], () => true, 4), []);
});

function world() {
    const s = S.emptyStore();
    S.setRelationshipState(s, 'c_jeralt', P, { status: 'Protective father' });
    S.addRecord(s, 'memory', { id: 'mem_river', holder: 'c_jeralt', title: 'The river', summary: 'Jeralt found Byleth asleep by the river.', importance: 60 });
    S.addRecord(s, 'memory', { id: 'mem_fire', holder: 'c_jeralt', title: 'The fire', summary: 'Jeralt carried a baby out of a burning room.', importance: 95 });
    S.addRecord(s, 'memory', { id: 'mem_sword', holder: 'c_jeralt', title: 'The sword', summary: 'Jeralt sharpened his sword before the battle at the bridge.', importance: 10,
        quotes: [{ speaker: 'Jeralt', text: 'Keep your edge.' }] });
    S.addRecord(s, 'memory', { id: 'mem_tea', holder: 'c_rhea', title: 'Tea', summary: 'Rhea shared tea with Seteth.', importance: 10 });
    return s;
}

test('the block: the agent adds memories on top of the normal pick, under the same rules', () => {
    const inject = normalizeInject({ perCharacter: 1 });
    const similarity = new Map([['mem_fire', 0.9], ['mem_river', 0.1], ['mem_sword', 0.05], ['mem_tea', 0.05]]);
    const plain = C.buildCognitionBlock(world(), roster, { scene: ['c_jeralt', P], similarity, inject, threshold: 0.25 });
    assert.deepEqual(plain.people[0].kept, ['mem_fire']);
    assert.deepEqual(plain.agent, []);

    // mem_tea belongs to someone not in the scene, so it never goes in; mem_fire is in already.
    const agent = { lists: [[{ id: 'mem_tea' }, { id: 'mem_fire' }, { id: 'mem_sword' }], [{ id: 'mem_river' }]], extra: 4 };
    const out = C.buildCognitionBlock(world(), roster, { scene: ['c_jeralt', P], similarity, inject, threshold: 0.25, agent });
    assert.deepEqual(out.agent, [{ id: 'mem_sword', search: 0 }, { id: 'mem_river', search: 1 }]);
    assert.deepEqual(out.people[0].agent, ['mem_sword', 'mem_river']);
    assert.match(out.text, /Keep your edge/, 'a memory the agent adds goes whole, with its quotes');
    assert.ok(!out.text.includes('Seteth'));

    const capped = C.buildCognitionBlock(world(), roster, { scene: ['c_jeralt', P], similarity, inject, threshold: 0.25, agent: { ...agent, extra: 1 } });
    assert.deepEqual(capped.agent.map(a => a.id), ['mem_sword']);
});

test('the agent keeps family and circle facts apart from memories, each at its best score', () => {
    const one = new Map([['a', 0.9], ['kinfact:W:circle:x', 0.4], ['kinfact:W:c:1:circle:y', 0.1]]);
    const two = new Map([['kinfact:W:circle:x', 0.6]]);
    assert.deepEqual([...A.kinHitsOf([one, null, two], { threshold: 0.25 })], [['kinfact:W:circle:x', 0.6]]);
    assert.deepEqual([...A.bestOf(new Map([['a', 0.2], ['b', 0.5]]), new Map([['a', 0.4]]))].sort(), [['a', 0.4], ['b', 0.5]]);
    assert.equal(A.bestOf(null, null), null);
});

test('the planner is told who is in the story, and only then to put a name to a description', () => {
    const withPeople = A.plannerPrompt({ message: 'The bald one?', people: ['Ikkaku', 'Aizen'] });
    assert.match(withPeople.user, /People in this story: Ikkaku, Aizen\./);
    assert.match(withPeople.system, /only described/);
    const without = A.plannerPrompt({ message: 'The bald one?' });
    assert.doesNotMatch(without.user, /People in this story/);
    assert.match(without.system, /Do not guess a name/);
});

test('the planner reads the end of a long message and the end of each turn', () => {
    const { user } = A.plannerPrompt({ message: `${'word '.repeat(700)}LASTQUESTION`, turns: [{ name: 'A', text: `TURNSTART ${'word '.repeat(300)}TURNEND` }] });
    assert.match(user, /LASTQUESTION/);
    assert.match(user, /TURNEND/);
    assert.doesNotMatch(user, /TURNSTART/);
});
