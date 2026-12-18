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
const source = { type: 'chat', messageId: 4, swipeId: 0, key: '4:0', sendDate: 'd4' };
const read = (s) => S.beginRead(s, { key: '4:0', pass: 'light', messageId: 4, swipeId: 0, sendDate: 'd4' });
const inject = normalizeCognitionSettings({}).inject;

function secretStore() {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Jeralt hid Byleth\'s mother\'s fate from the Church.', participants: ['c_jeralt'], secret: { owners: ['c_jeralt'] } });
    const told = S.addRecord(s, 'event', { summary: 'Seteth found an old letter from Jeralt in the archive.', participants: ['c_seteth'] });
    return { s, ev, told };
}

test('a keeper sees their own secret, and who in the scene does not know it', () => {
    const { s, ev } = secretStore();
    S.addRecord(s, 'knowledge', { holder: 'c_seteth', event_id: ev.id, awareness: 'suspicion', method: 'inference' });
    const jeralt = K.knowledgeFor(s, roster, 'c_jeralt', { scene: ['c_jeralt', 'c_rhea', 'c_seteth', P] });
    assert.equal(jeralt.secrets.length, 1);
    assert.match(jeralt.secrets[0], /^Jeralt keeps this secret from Rhea, Seteth and Byleth: /, 'a suspicion is not knowing, and Jeralt is not told of it');
    S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: ev.id, awareness: 'full', method: 'told' });
    assert.match(K.knowledgeFor(s, roster, 'c_jeralt', { scene: ['c_jeralt', 'c_rhea', 'c_seteth', P] }).secrets[0], /^Jeralt keeps this secret from Seteth and Byleth: /);
    S.removeRecord(s, 'knowledge', s.knowledge.at(-1).id);
    const seteth = K.knowledgeFor(s, roster, 'c_seteth', { scene: ['c_jeralt', 'c_seteth'] });
    assert.equal(seteth.secrets.length, 1);
    assert.equal(seteth.secrets[0], 'Seteth suspects: Jeralt hid Byleth\'s mother\'s fate from the Church. It is a secret Jeralt keeps.');
    // With the keeper away, a secret someone else holds stays out of the story.
    const away = K.knowledgeFor(s, roster, 'c_seteth', { scene: ['c_seteth', 'c_rhea'] });
    assert.equal(away.secrets.length, 0);
    // Nobody else's section ever carries it.
    const rhea = K.knowledgeFor(s, roster, 'c_rhea', { scene: ['c_jeralt', 'c_rhea', 'c_seteth'] });
    assert.deepEqual(rhea, { secrets: [], known: [] });
    for (const line of [...jeralt.secrets, ...seteth.secrets]) assert.deepEqual(findPronouns(line), [], line);
});

test('the block carries each person\'s own secrets and knowledge, permission first', () => {
    const { s, ev, told } = secretStore();
    S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: told.id, awareness: 'rumor', method: 'rumor' });
    const block = buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject });
    // Each fact once, near the top, naming who knows it; a secret names only its keeper.
    const secret = block.text.split('\n').find(l => l.includes('Jeralt hid'));
    assert.match(secret, /^- Secret: Jeralt hid[^\n]* Kept by Jeralt\.$/);
    assert.ok(!/Rhea|Byleth/.test(secret.replace(/^- Secret: [^.]*\./, '')), 'nobody it is kept from is named on it');
    assert.equal(block.text.split('Jeralt hid').length, 2, 'written once');
    assert.ok(K.knows(s, 'c_jeralt', ev) && !K.knows(s, 'c_rhea', ev));
    assert.match(block.text, /- Seteth found an old letter[^\n]*Heard a rumor: Rhea\./);
    const rheaPart = block.text.slice(block.text.indexOf('## RHEA'));
    assert.ok(!rheaPart.includes(ev.summary), 'the secret is never under Rhea');
    const none = buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject: { ...inject, knowledgePerCharacter: 0 } });
    assert.equal(none.text, '', 'with no lines allowed and nothing else, there is no block');
});

test('a light pass leaves knowledge rows, a secret, and what someone learned, all undone with the read', () => {
    const { s, ev } = secretStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', 'c_seteth', P]);
    const known = K.knownEventsTable(s, roster, table.ids);
    assert.equal(known.lines.length, 2);
    assert.match(known.lines.find(l => l.includes('hid')), /\(a secret Jeralt keeps\)$/);
    const kRef = [...known.refs].find(([, id]) => id === ev.id)[0];
    const prompt = X.buildLightPrompt({ table, message: 'x', known: known.lines });
    assert.match(prompt.user, /### KNOWN EVENTS/);
    const r = read(s);
    const out = X.applyLightPass(s, {
        events: [{ ref: 'e1', summary: 'Jeralt told Seteth the truth about Byleth\'s mother in private.', participants: ['C1', 'C3'],
            witnesses: [{ id: 'C2', part: 'saw Jeralt and Seteth talking, heard nothing' }], secret: ['C1', 'C3', 'C2'] }],
        learned: [
            { who: 'C3', event: kRef, from: 'C1', awareness: 'full', how: 'told', what: 'Jeralt hid what happened to Byleth\'s mother.' },
            { who: 'C2', event: 'e1', awareness: 'suspicion', how: 'inference', what: 'Rhea suspects Jeralt and Seteth share a secret.' },
            { who: 'P', event: kRef, awareness: 'full' },
            { who: 'C3', event: 'K99' },
            { who: 'C1', event: kRef, awareness: 'full', what: 'He knew.' },
        ],
    }, { table, roster, read: r, source, text: 'x', date: 'Day 3', known: known.refs });
    const e1 = s.events.find(e => e.summary.startsWith('Jeralt told'));
    assert.deepEqual(e1.secret.owners, ['c_jeralt', 'c_seteth', 'c_rhea']);
    const rows = s.knowledge.filter(k => k.event_id === e1.id);
    assert.deepEqual(rows.map(k => [k.holder, k.awareness, k.method]), [['c_jeralt', 'full', 'participant'], ['c_seteth', 'full', 'participant'], ['c_rhea', 'partial', 'witness']]);
    assert.equal(rows[2].explanation, 'Rhea saw Jeralt and Seteth talking, heard nothing');
    const learned = out.added.filter(a => a.kind === 'knowledge');
    assert.equal(learned.length, 1, 'Rhea already saw part of e1, and a suspicion is weaker; the player, an unknown ref and the keeper are skipped');
    const kn = S.getRecord(s, 'knowledge', learned[0].id);
    assert.deepEqual([kn.holder, kn.method, kn.source_char], ['c_seteth', 'told', 'c_jeralt']);
    assert.equal(kn.explanation, 'Seteth learned from Jeralt: Jeralt hid what happened to Byleth\'s mother.');
    assert.ok(out.dropped.some(d => /no event/.test(d.why)));
    S.revertRead(s, '4:0');
    assert.equal(s.knowledge.length, 0, 'every row the read left is gone');
    assert.equal(s.events.length, 2);
});

test('hidden identities become a secret of the pair, kept in step with the cards', () => {
    const chars = [
        ...cast.characters,
        { id: 'c_flame', name: 'Flame Emperor', identity: { withId: 'c_edelgard', knownBy: [{ id: 'c_hubert', name: 'Hubert' }] } },
    ];
    const ro = S.makeRoster(chars, cast.player);
    const s = S.emptyStore();
    let r = K.syncIdentities(s, chars, ro);
    assert.deepEqual(r, { added: 2, removed: 0 });
    const ev = s.events[0];
    assert.equal(ev.summary, 'Edelgard and Flame Emperor are the same person.');
    assert.deepEqual([...ev.secret.owners].sort(), ['c_edelgard', 'c_flame']);
    assert.deepEqual(s.knowledge.map(k => k.holder), ['c_hubert']);
    assert.deepEqual(K.syncIdentities(s, chars, ro), { added: 0, removed: 0 }, 'nothing changes on a second run');
    const hubert = K.knowledgeFor(s, ro, 'c_hubert', { scene: ['c_hubert', 'c_edelgard', 'c_dimitri'] });
    assert.equal(hubert.secrets[0], 'Hubert knows: Edelgard and Flame Emperor are the same person. It is a secret Edelgard and Flame Emperor keep.');
    const el = K.knowledgeFor(s, ro, 'c_edelgard', { scene: ['c_hubert', 'c_edelgard', 'c_dimitri'] });
    assert.match(el.secrets[0], /^Edelgard and Flame Emperor keep this secret from Dimitri: /);
    // Hubert taken off the list, Dimitri added.
    chars[chars.length - 1] = { ...chars[chars.length - 1], identity: { withId: 'c_edelgard', knownBy: [{ id: 'c_dimitri', name: 'Dimitri' }] } };
    r = K.syncIdentities(s, chars, S.makeRoster(chars, cast.player));
    assert.deepEqual(s.knowledge.map(k => k.holder), ['c_dimitri']);
    // The link removed: the secret goes too.
    chars[chars.length - 1] = { id: 'c_flame', name: 'Flame Emperor' };
    K.syncIdentities(s, chars, S.makeRoster(chars, cast.player));
    assert.equal(s.events.length, 0);
    assert.equal(s.knowledge.length, 0);
});

test('knowledge lines, ranks and rows for an event', () => {
    const ev = S.normalizeEvent({ id: 'e', summary: 'The bridge fell', participants: ['c_alois', P], witnesses: [{ id: 'c_flayn', part: '' }, { id: P, part: 'saw it' }] });
    const rows = K.rowsForEvent(ev, roster);
    assert.deepEqual(rows.map(r => [r.holder, r.awareness]), [['c_alois', 'full'], ['c_flayn', 'full']], 'a witness with no part saw it all; the player keeps no rows');
    const line = (k) => K.knowledgeLine(S.normalizeKnowledge({ holder: 'c_alois', event_id: 'e', ...k }), ev, roster);
    assert.equal(line({ awareness: 'full' }), 'Alois knows: The bridge fell.');
    assert.equal(line({ awareness: 'partial' }), 'Alois knows only part of it: The bridge fell.');
    assert.equal(line({ believed_version: 'Flayn broke the bridge' }), 'Alois believes: Flayn broke the bridge.');
    assert.ok(K.AWARE_RANK.full > K.AWARE_RANK.partial && K.AWARE_RANK.suspicion > K.AWARE_RANK.rumor);
});

test('a row that only says someone was there stays out; one they were told goes in', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Alois fell into the moat.', participants: ['c_alois'], witnesses: [{ id: 'c_flayn', part: 'Flayn heard the splash' }] });
    for (const row of K.rowsForEvent(ev, roster)) S.addRecord(s, 'knowledge', row);
    S.addRecord(s, 'knowledge', { holder: 'c_seteth', event_id: ev.id, method: 'told', awareness: 'full' });
    const scene = ['c_alois', 'c_flayn', 'c_seteth'];
    assert.deepEqual(K.knowledgeFor(s, roster, 'c_alois', { scene }).known, []);
    assert.deepEqual(K.knowledgeFor(s, roster, 'c_flayn', { scene }).known, ['Flayn heard the splash.']);
    assert.deepEqual(K.knowledgeFor(s, roster, 'c_seteth', { scene }).known, ['Seteth knows: Alois fell into the moat.']);
    S.addRecord(s, 'memory', { holder: 'c_flayn', event_id: ev.id, summary: 'Flayn heard Alois fall in.' });
    assert.deepEqual(K.knowledgeFor(s, roster, 'c_flayn', { scene }).known, [], 'the memory carries it');
});
