import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as K from '../src/cognition-knowledge-core.js';
import * as X from '../src/cognition-extract-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';
import { findPronouns } from '../src/cognition-names-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const inject = normalizeCognitionSettings({}).inject;
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, key: `${n}:0`, sendDate: `d${n}` });
const read = (s, n) => S.beginRead(s, { key: `${n}:0`, pass: 'light', messageId: n, swipeId: 0, sendDate: `d${n}` });
const scene = ['c_jeralt', 'c_rhea', 'c_seteth', P];

function lieStore() {
    const s = S.emptyStore();
    const truth = S.addRecord(s, 'event', { summary: 'Byleth\'s mother gave Byleth a crest stone before dying.', participants: ['c_jeralt'], secret: { owners: ['c_jeralt'] } });
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', 'c_seteth', P]);
    const known = K.knownEventsTable(s, roster, table.ids);
    const out = X.applyLightPass(s, {
        claims: [{ by: 'C1', to: ['C2', 'C3'], said: 'Byleth\'s mother died of a fever with nothing left behind.', truth: 'false', about: 'K1', doubted_by: ['C3'] }],
    }, { table, roster, read: read(s, 3), source: src(3), text: 'x', known: known.refs });
    return { s, truth, table, out };
}

test('a lie: the liar knows it, a listener who believes it holds it as true, a doubter does not', () => {
    const { s, truth, out } = lieStore();
    const claim = s.events.find(e => e.kind === 'claim');
    assert.deepEqual([claim.by, claim.truth, claim.about], ['c_jeralt', 'false', truth.id]);
    assert.equal(out.added.length, 1);
    const jeralt = K.knowledgeFor(s, roster, 'c_jeralt', { scene });
    assert.ok(jeralt.secrets.includes('Jeralt lied to Rhea and Seteth: Byleth\'s mother died of a fever with nothing left behind. Rhea believes it.'), jeralt.secrets.join('\n'));
    const rhea = K.knowledgeFor(s, roster, 'c_rhea', { scene });
    assert.deepEqual(rhea.known, ['Rhea believes what Jeralt said: Byleth\'s mother died of a fever with nothing left behind.']);
    const seteth = K.knowledgeFor(s, roster, 'c_seteth', { scene });
    assert.deepEqual(seteth.known, ['Seteth does not believe what Jeralt said: Byleth\'s mother died of a fever with nothing left behind.']);
    const block = buildCognitionBlock(s, roster, { scene, inject });
    const rheaPart = block.text.slice(block.text.indexOf('## RHEA'), block.text.indexOf('## SETETH'));
    assert.ok(!/\blie\b|\blied\b|not true|crest/i.test(rheaPart), `a false belief is never corrected in the believer's section:\n${rheaPart}`);
    for (const line of [...jeralt.secrets, ...rhea.known, ...seteth.known]) assert.deepEqual(findPronouns(line), [], line);
});

test('the truth coming out puts the belief out of date, and undo brings it back', () => {
    const { s } = lieStore();
    const table = X.castTable(roster, ['c_rhea', 'c_seteth']);
    const known = K.knownEventsTable(s, roster, table.ids);
    const ref = [...known.refs].find(([, id]) => s.events.find(e => e.id === id)?.kind === 'claim')[0];
    assert.match(known.lines.find(l => l.startsWith(`${ref}:`)), /^K\d: Jeralt told Rhea and Seteth: .* \(not true\)$/);
    const out = X.applyLightPass(s, {
        learned: [{ who: 'C1', event: ref, from: 'C2', awareness: 'full', how: 'told', what: 'Rhea learned from Seteth that Jeralt lied about Byleth\'s mother.' }],
    }, { table, roster, read: read(s, 5), source: src(5), text: 'y', known: known.refs });
    assert.equal(out.added.length, 1);
    const rhea = K.knowledgeFor(s, roster, 'c_rhea', { scene });
    assert.deepEqual(rhea.known, ['Rhea learned from Seteth that Jeralt lied about Byleth\'s mother.']);
    assert.match(K.knowledgeFor(s, roster, 'c_jeralt', { scene }).secrets[0], /\.$/, 'Jeralt no longer sees Rhea as believing it');
    assert.ok(!K.knowledgeFor(s, roster, 'c_jeralt', { scene }).secrets[0].includes('Rhea believes it'));
    // The one-tap undo of what Rhea learned brings the old belief back.
    S.undoOne(s, 'knowledge', out.added[0].id);
    assert.deepEqual(K.knowledgeFor(s, roster, 'c_rhea', { scene }).known, ['Rhea believes what Jeralt said: Byleth\'s mother died of a fever with nothing left behind.']);
    // So does a revert of the whole read.
    const again = X.applyLightPass(s, { learned: [{ who: 'C1', event: ref, awareness: 'full' }] }, { table, roster, read: read(s, 5), source: src(5), text: 'y', known: known.refs });
    assert.equal(again.added.length, 1);
    assert.equal(K.knowledgeFor(s, roster, 'c_rhea', { scene }).known[0], 'Rhea knows that Jeralt lied to Rhea and Seteth: Byleth\'s mother died of a fever with nothing left behind.');
    S.revertRead(s, '5:0');
    assert.match(K.knowledgeFor(s, roster, 'c_rhea', { scene }).known[0], /^Rhea believes what Jeralt said/);
    // The store round-trips what the reads marked.
    const back = S.normalizeStore(JSON.parse(JSON.stringify(s)));
    assert.equal(back.events.find(e => e.kind === 'claim').by, 'c_jeralt');
});

test('a wrong belief without a lie, and claims that cannot be kept', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Flayn hid in the library all night.', participants: ['c_flayn'] });
    const table = X.castTable(roster, ['c_seteth', 'c_flayn', P]);
    const known = K.knownEventsTable(s, roster, table.ids);
    const out = X.applyLightPass(s, {
        learned: [{ who: 'C1', event: 'K1', awareness: 'full', how: 'inference', believes: 'Flayn was kidnapped in the night.' }],
        claims: [{ by: 'C9', to: ['C1'], said: 'Nothing.' }, { by: 'P', to: ['C2'], said: 'He did it.' }, { by: 'P', to: ['C1'], said: 'Byleth never left the dorm.', truth: 'maybe' }],
    }, { table, roster, read: read(s, 7), source: src(7), text: 'z', known: known.refs, strict: true });
    const kinds = out.added.map(a => a.kind);
    assert.deepEqual(kinds, ['event', 'knowledge']);
    const claim = s.events.find(e => e.kind === 'claim');
    assert.deepEqual([claim.by, claim.truth], [P, 'unknown'], 'the player can say something; only a sure lie is marked false');
    assert.ok(out.dropped.some(d => /pronouns/.test(d.why)) && out.dropped.some(d => /not someone/.test(d.why)));
    const seteth = K.knowledgeFor(s, roster, 'c_seteth', { scene: ['c_seteth', 'c_flayn', P] });
    assert.ok(seteth.known.includes('Seteth believes: Flayn was kidnapped in the night.'));
    assert.ok(seteth.known.includes('Seteth believes what Byleth said: Byleth never left the dorm.'));
    assert.equal(K.knowledgeLine(S.normalizeKnowledge({ holder: 'c_seteth', event_id: claim.id, awareness: 'full', method: 'told' }), claim, roster), 'Seteth heard Byleth say to Seteth: Byleth never left the dorm.');
    assert.ok(ev.id);
});
