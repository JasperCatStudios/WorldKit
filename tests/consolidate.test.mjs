import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as C from '../src/cognition-consolidate-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const inject = normalizeCognitionSettings({}).inject;

function store() {
    const s = S.emptyStore();
    const gate = S.addRecord(s, 'event', { summary: 'Jeralt warned Byleth at the gate.', participants: ['c_jeralt', P] });
    const other = S.addRecord(s, 'event', { summary: 'Jeralt drank with Alois.', participants: ['c_jeralt', 'c_alois'] });
    const a = S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: gate.id, title: 'The warning at the gate', summary: 'Jeralt warned Byleth at the gate about Rhea.', importance: 60, triggers: ['gate'], quotes: [{ speaker: 'Jeralt', text: 'Not a word.' }], source: { type: 'chat', messageId: 2, swipeId: 0, key: '2:0' } });
    const b = S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: gate.id, title: 'Warning Byleth', summary: 'Jeralt warned Byleth at the gate to stay quiet about Rhea.', importance: 85, emotions: ['worried'], quotes: [{ speaker: 'Jeralt', text: 'Whatever happens in there.' }] });
    const c = S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: other.id, title: 'Drinks', summary: 'Jeralt warned Byleth at the gate about Rhea, Alois said.' });
    const r = S.addRecord(s, 'memory', { holder: 'c_rhea', event_id: gate.id, title: 'The gate', summary: 'Jeralt warned Byleth at the gate about Rhea.' });
    S.beginRead(s, { key: '2:0', messageId: 2 }).added.push({ kind: 'memory', id: a.id });
    return { s, gate, a, b, c, r };
}

test('merges only one person\'s memories of one event, keeps every quote, and undoes', () => {
    const { s, a, b, c, r } = store();
    const found = C.suggestMerges(s, roster);
    assert.equal(found.length, 1);
    assert.deepEqual(found[0].ids.sort(), [a.id, b.id].sort(), 'not the memory of another event, not Rhea\'s');
    const out = C.applySuggestion(s, roster, found[0], { now: 5 });
    assert.ok(out.ok);
    const kept = S.getRecord(s, 'memory', b.id);
    assert.ok(kept && !S.getRecord(s, 'memory', a.id), 'the more important one stays');
    assert.deepEqual(kept.quotes.map(q => q.text), ['Not a word.', 'Whatever happens in there.']);
    assert.deepEqual([kept.importance, kept.story_order, kept.emotions[0], kept.triggers[0]], [85, a.story_order, 'worried', 'gate']);
    assert.ok(S.getRecord(s, 'memory', c.id) && S.getRecord(s, 'memory', r.id));
    // Swipes no longer take back what was reviewed.
    S.revertRead(s, '2:0');
    assert.ok(S.getRecord(s, 'memory', b.id));
    // Undo, after a round-trip through saving.
    const saved = S.normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.equal(saved.tidy.length, 1);
    assert.equal(C.undoTidy(saved), found[0].label);
    assert.equal(S.getRecord(saved, 'memory', b.id).quotes.length, 1);
    assert.equal(S.getRecord(saved, 'memory', a.id).summary, a.summary);
    assert.equal(C.undoTidy(saved), null);
});

test('older, weaker notes are suggested out of date; a rumor is never made fact', () => {
    const { s, gate } = store();
    const rumor = S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: gate.id, awareness: 'rumor', method: 'rumor' });
    const belief = S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: gate.id, awareness: 'full', method: 'told', believed_version: 'Jeralt praised the gate.' });
    const full = S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: gate.id, awareness: 'full', method: 'told' });
    S.addRecord(s, 'knowledge', { holder: 'c_seteth', event_id: gate.id, awareness: 'rumor', method: 'rumor' });
    const found = C.suggestSupersedes(s, roster);
    assert.equal(found.length, 1);
    assert.deepEqual(found[0].ids.sort(), [rumor.id, belief.id].sort());
    C.applySuggestion(s, roster, found[0]);
    assert.equal(S.getRecord(s, 'knowledge', rumor.id).awareness, 'rumor', 'the rumor row itself is unchanged');
    assert.equal(S.getRecord(s, 'knowledge', rumor.id).status, 'superseded');
    assert.equal(S.getRecord(s, 'knowledge', full.id).status, 'current');
    C.undoTidy(s);
    assert.equal(S.getRecord(s, 'knowledge', belief.id).status, 'current');
    // A newer suspicion does not replace older full knowledge.
    const t = S.emptyStore();
    S.addRecord(t, 'knowledge', { holder: 'c_rhea', event_id: 'e', awareness: 'full' });
    S.addRecord(t, 'knowledge', { holder: 'c_rhea', event_id: 'e', awareness: 'suspicion' });
    assert.deepEqual(C.suggestSupersedes(t, roster), []);
});

test('an understanding is written from one side, checked, and stands in for what it sums up', () => {
    const s = S.emptyStore();
    const ids = [];
    for (const [i, line] of ['Byleth saved Jeralt in the forest.', 'Byleth refused to leave Jeralt behind.', 'Byleth beat Jeralt at swords.', 'Byleth kept the mercenaries fed.'].entries()) {
        ids.push(S.addRecord(s, 'memory', { holder: 'c_jeralt', title: `Day ${i}`, summary: line, importance: 50 + i, quotes: i === 0 ? [{ speaker: 'Byleth', text: 'Hold on.' }] : [] }).id);
    }
    const found = C.suggestUnderstandings(s, roster);
    assert.equal(found.length, 1);
    assert.deepEqual([found[0].holder, found[0].about], ['c_jeralt', P]);
    const prompt = C.buildUnderstandingPrompt(s, roster, found[0]);
    assert.match(prompt.user, /### JERALT'S MEMORIES\nM1\. Day 0\. Byleth saved Jeralt/);
    assert.match(prompt.user, /Byleth: "Hold on\."/);
    assert.equal(C.understandingFrom(s, roster, found[0], { summary: 'He trusts Byleth.' }).ok, false);
    const answer = { title: 'Byleth is dependable', summary: 'Jeralt has come to rely on Byleth in a fight.', quotes: [{ speaker: 'Byleth', text: 'hold on.' }, { speaker: 'Byleth', text: 'Made up.' }] };
    const out = C.applySuggestion(s, roster, found[0], { answer });
    assert.ok(out.ok);
    const u = S.getRecord(s, 'memory', out.id);
    assert.deepEqual([u.type, u.covers, u.quotes.map(q => q.text), u.importance], ['understanding', ids, ['Hold on.'], 53]);
    assert.deepEqual(C.suggestUnderstandings(s, roster), [], 'nothing left to sum up');
    for (const id of ids) assert.ok(S.getRecord(s, 'memory', id), 'the memories stay');
    const block = buildCognitionBlock(s, roster, { scene: ['c_jeralt', P], inject: { ...inject, weights: { importance: 1, similarity: 0, triggers: 0, recency: 0, emotion: 0 } } });
    assert.match(block.text, /Byleth is dependable/);
    assert.ok(!block.text.includes('Byleth kept the mercenaries fed'), 'a summed-up memory that ranks below the understanding stays out');
    C.undoTidy(s);
    assert.equal(s.memories.length, 4);
});
