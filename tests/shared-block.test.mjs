import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import * as K from '../src/cognition-knowledge-core.js';
import * as R from '../src/cognition-recall-core.js';
import * as L from '../src/cognition-loops-core.js';
import * as X from '../src/cognition-extract-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

const cast = JSON.parse(readFileSync(new URL('./fixtures/cast.json', import.meta.url)));
const P = cast.player.id;
const roster = S.makeRoster(cast.characters, cast.player);
const inject = normalizeCognitionSettings({}).inject;
const PEOPLE = ['c_jeralt', 'c_rhea', 'c_seteth', 'c_flayn', 'c_edelgard', 'c_hubert', 'c_dimitri', 'c_claude', 'c_alois'];

test('a witness part that only says how much was seen is dropped', () => {
    for (const junk of ['all', 'full', 'Kisuke all', 'Orihime the fight', 'everything', '', 'the whole conversation']) {
        assert.equal(K.usefulPart(junk, junk.split(' ')[0]), '', junk);
    }
    assert.equal(K.usefulPart('Byakuya the arrival of the group', 'Byakuya'), 'the arrival of the group');
    assert.equal(K.usefulPart('heard the splash.'), 'heard the splash');
    const ev = { id: 'e', participants: ['c_alois'], witnesses: [{ id: 'c_flayn', part: 'full' }, { id: 'c_rhea', part: 'heard the splash' }] };
    const rows = K.rowsForEvent(ev, roster);
    const flayn = rows.find(r => r.holder === 'c_flayn');
    assert.equal(flayn.awareness, 'full');
    assert.equal(flayn.explanation, '');
    assert.equal(rows.find(r => r.holder === 'c_rhea').explanation, 'Rhea heard the splash');
});

test('a secret is written once, with its keeper once and nobody listed twice', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'event', { summary: 'Jeralt hid the letter.', participants: ['c_jeralt'], secret: { owners: ['c_jeralt'] } });
    const twin = S.makeRoster([...cast.characters, { id: 'c_byleth_card', name: 'Byleth' }], cast.player);
    const out = R.buildCognitionBlock(s, twin, { scene: ['c_jeralt', 'c_rhea', 'c_byleth_card', P], inject });
    const lines = out.text.split('\n').filter(l => l.includes('hid the letter'));
    assert.equal(lines.length, 1);
    assert.equal(lines[0], '- Secret: Jeralt hid the letter. Kept by Jeralt.');
    // The older per-person line names each person once too, and never the keeper.
    const old = K.knowledgeFor(s, twin, 'c_jeralt', { scene: ['c_jeralt', 'c_rhea', 'c_byleth_card', P] });
    assert.equal(old.secrets[0], 'Jeralt keeps this secret from Rhea and Byleth: Jeralt hid the letter.');
});

test('an event several people know goes once, saying who took part, who saw part and who was told', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', {
        summary: 'Alois fell into the moat.', participants: ['c_alois'],
        witnesses: [{ id: 'c_flayn', part: 'the splash' }, { id: 'c_rhea', part: 'the splash' }, { id: 'c_hubert', part: 'all' }],
        secret: { owners: ['c_alois'] },
    });
    S.addRecord(s, 'knowledge', { holder: 'c_seteth', event_id: ev.id, method: 'told', awareness: 'full', source_char: 'c_flayn' });
    S.addRecord(s, 'knowledge', { holder: 'c_jeralt', event_id: ev.id, method: 'rumor', awareness: 'rumor' });
    const out = R.buildCognitionBlock(s, roster, { scene: ['c_alois', 'c_flayn', 'c_rhea', 'c_hubert', 'c_seteth', 'c_jeralt', P], inject });
    const lines = out.text.split('\n').filter(l => l.includes('moat'));
    assert.equal(lines.length, 1, out.text);
    assert.equal(lines[0], '- Secret: Alois fell into the moat. Kept by Alois. Also knows: Hubert and Seteth (told by Flayn). '
        + 'Saw part: Flayn and Rhea (the splash). Heard a rumor: Jeralt.');
});

test('an open loop goes once, naming who knows of it', () => {
    const s = S.emptyStore();
    s.loops.push({ id: 'l1', kind: 'promise', text: 'Jeralt will show Rhea the old map.', status: 'open', owes: 'c_jeralt', to: 'c_rhea', aware: ['c_jeralt', 'c_rhea'], story_order: 1, touched: 1 });
    const out = R.buildCognitionBlock(S.normalizeStore(s), roster, { scene: ['c_jeralt', 'c_rhea', 'c_seteth', P], inject });
    assert.equal(out.text.split('old map').length, 2, out.text);
    assert.match(out.text, /- Promise: Jeralt will show Rhea the old map\. Knows: Jeralt and Rhea\./);
});

test('the same view held by several people is written once', () => {
    const s = S.emptyStore();
    const claim = S.addRecord(s, 'event', { kind: 'claim', summary: 'The bridge is safe.', by: 'c_hubert', participants: ['c_hubert', 'c_rhea', 'c_seteth'], truth: 'unknown' });
    for (const h of ['c_rhea', 'c_seteth']) {
        S.addRecord(s, 'knowledge', { holder: h, event_id: claim.id, method: 'told', awareness: 'full', explanation: `${roster.nameOf(h)} does not believe Hubert about the bridge.` });
    }
    const out = R.buildCognitionBlock(s, roster, { scene: ['c_rhea', 'c_seteth', 'c_hubert', P], inject });
    assert.equal(out.text.split('does not believe Hubert').length, 2, out.text);
    assert.match(out.text, /- Rhea and Seteth: does not believe Hubert about the bridge\./);
});

test('a memory of one event held by several people goes once, with each side under it', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'The tower fell.', participants: ['c_jeralt', 'c_rhea'] });
    const q = { speaker: 'c_jeralt', text: 'Run!' };
    S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: ev.id, title: 'The tower', summary: 'The tower fell on the square.', narrative: 'Jeralt pulled Rhea clear.', quotes: [q], importance: 90 });
    S.addRecord(s, 'memory', { holder: 'c_rhea', event_id: ev.id, title: 'The tower', summary: 'The tower fell on the square.', narrative: 'Rhea froze until Jeralt grabbed her.', quotes: [q], impact: 'Rhea owes Jeralt her life.', importance: 90 });
    const out = R.buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject });
    assert.match(out.text, new RegExp(`${R.TOGETHER_HEADING}\\n- The tower: The tower fell on the square\\. Remembered by (Jeralt and Rhea|Rhea and Jeralt)\\.`));
    assert.equal(out.text.split('The tower fell').length, 2, 'written once');
    assert.equal(out.text.split('"Run!"').length, 2, 'a quote both hold is written once');
    assert.match(out.text, /  Jeralt: Jeralt pulled Rhea clear\./);
    assert.match(out.text, /  Rhea: Rhea froze until Jeralt grabbed her\. Still: Rhea owes Jeralt her life\./);
    assert.ok(!/## JERALT\nMemories/.test(out.text));
});

test('a busy scene still leaves room for memories', () => {
    // Her block once sent no memories: every person's lists filled the room first.
    const s = S.emptyStore();
    for (const [i, a] of PEOPLE.entries()) {
        for (const b of PEOPLE) if (a !== b) S.addRecord(s, 'relationship', { from: a, to: b, label: 'ally', summary: `${roster.nameOf(a)} trusts ${roster.nameOf(b)} with most things, though not everything.` });
        const ev = S.addRecord(s, 'event', { summary: `${roster.nameOf(a)} hid a long and complicated secret about the war number ${i} and the old ledger.`, participants: [a], secret: { owners: [a] } });
        S.addRecord(s, 'knowledge', { holder: a, event_id: ev.id, awareness: 'full', method: 'participant' });
        s.loops.push({ id: `l${i}`, kind: 'promise', text: `${roster.nameOf(a)} will repay a long debt to everyone at the inn, number ${i}.`, status: 'open', owes: a, aware: PEOPLE, story_order: i, touched: i });
        S.addRecord(s, 'memory', { holder: a, title: `Day ${i}`, summary: `${roster.nameOf(a)} remembers the rain on day ${i}.`, importance: 60, story_order: i });
    }
    const budget = 1200;
    const out = R.buildCognitionBlock(S.normalizeStore(s), roster, { scene: [...PEOPLE, P], inject: { ...inject, budgetTokens: budget, reserveTokens: 300, loopsPerCharacter: 3 } });
    const kept = out.people.reduce((a, p) => a + p.kept.length, 0);
    assert.ok(kept > 0, 'some memories go in');
    assert.ok(out.cut > 0, 'something else was cut to make room');
});

test('the whole block sends at most Most Memories, a shared one counting once, and the recall agent\'s finds first', () => {
    const s = S.emptyStore();
    for (const [i, a] of PEOPLE.entries()) {
        const what = ['the rain at the gate', 'a lost silver ring', 'singing in the cathedral'];
        for (let j = 0; j < 3; j++) S.addRecord(s, 'memory', { holder: a, title: `Day ${i}.${j}`, summary: `${roster.nameOf(a)} remembers ${what[j]}.`, importance: 50 + j, story_order: i * 3 + j });
    }
    const out = R.buildCognitionBlock(s, roster, { scene: [...PEOPLE, P], inject: { ...inject, budgetTokens: 20000, mostMemories: 5 } });
    assert.equal(out.people.reduce((a, p) => a + p.kept.length, 0), 5);
    const pick = s.memories.find(m => m.title === 'Day 8.0');
    const withAgent = R.buildCognitionBlock(s, roster, { scene: [...PEOPLE, P], inject: { ...inject, budgetTokens: 20000, mostMemories: 5 }, agent: { lists: [[{ id: pick.id }]], extra: 2 } });
    assert.ok(withAgent.people.some(p => p.kept.includes(pick.id)), 'the agent\'s find goes in');
    assert.equal(withAgent.people.reduce((a, p) => a + p.kept.length, 0), 5);
    assert.equal(normalizeCognitionSettings({ inject: { budgetTokens: 1200 } }).inject.budgetTokens, 4000, 'the old default grows to VectFox\'s size');
    assert.equal(normalizeCognitionSettings({ inject: { budgetTokens: 1200, sized: true } }).inject.budgetTokens, 1200, 'a size chosen after that stays');
});

test('a card marked as a persona with the player\'s name is the player, named once', () => {
    const cards = [...cast.characters, { id: 'c_byleth_card', name: 'Byleth', category: 'OC' }, { id: 'c_other', name: 'Byleth', isPersona: false }];
    const r = S.makeRoster(cards.filter(c => c.id !== 'c_other'), cast.player);
    assert.equal(r.canon('c_byleth_card'), P);
    assert.equal(r.idOf('Byleth'), P, 'reading names the player');
    assert.equal(r.nameOf('c_byleth_card'), 'Byleth');
    assert.ok(!r.people.some(p => p.id === 'c_byleth_card'));
    const unmarked = S.makeRoster([...cast.characters, { id: 'c_b2', name: 'Byleth', isPersona: false }], cast.player);
    assert.equal(unmarked.canon('c_b2'), 'c_b2', 'a card not marked as a persona stays its own person');

    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Jeralt hid the letter.', participants: ['c_jeralt', 'c_byleth_card'], secret: { owners: ['c_jeralt'] } });
    S.addRecord(s, 'memory', { holder: 'c_byleth_card', event_id: ev.id, title: 'The letter', summary: 'Byleth saw Jeralt hide the letter.', importance: 70 });
    S.addRecord(s, 'relationship', { from: 'c_jeralt', to: 'c_byleth_card', label: 'child', summary: 'Jeralt would do anything for Byleth.' });
    const out = R.buildCognitionBlock(s, r, { scene: ['c_jeralt', 'c_byleth_card', P], inject });
    assert.match(out.text, /Kept by Jeralt\. Also knows: Byleth\.$/m);
    assert.match(out.text, /## BYLETH \(THE PLAYER/);
    assert.equal(out.text.match(/## BYLETH/g).length, 1);
    assert.match(out.text, /JERALT'S VIEW OF BYLETH/);
});

test('a memory carries what led to it and what came of it, unless switched off', () => {
    const s = S.emptyStore();
    S.addRecord(s, 'memory', { holder: 'c_jeralt', title: 'The gate', summary: 'Jeralt held the gate.', cause: 'Bandits came at dusk', result: 'The village was safe', importance: 70 });
    assert.equal(s.memories[0].cause, 'Bandits came at dusk');
    const on = R.buildCognitionBlock(s, roster, { scene: ['c_jeralt', P], inject });
    assert.match(on.text, /\n  Because: Bandits came at dusk\. Then: The village was safe\./);
    const off = R.buildCognitionBlock(s, roster, { scene: ['c_jeralt', P], inject: { ...inject, causes: false } });
    assert.doesNotMatch(off.text, /Because:/);
});

test('someone who was there but asleep can be set as unaware without leaving the event', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Jeralt kissed the sleeping Rhea.', participants: ['c_jeralt', 'c_rhea'], secret: { owners: ['c_jeralt', 'c_rhea'] } });
    S.addRecord(s, 'knowledge', { holder: 'c_rhea', event_id: ev.id, method: 'participant', awareness: 'full' });
    S.addRecord(s, 'memory', { holder: 'c_rhea', event_id: ev.id, summary: 'Jeralt kissed me.', importance: 50 });
    S.addRecord(s, 'memory', { holder: 'c_jeralt', event_id: ev.id, summary: 'I kissed Rhea while she slept.', importance: 50 });
    assert.equal(K.knows(s, 'c_rhea', ev), true);
    const out = K.setEventAwareness(s, ev.id, 'c_rhea', { state: 'unaware', name: 'Rhea' });
    assert.equal(out.ok, true);
    assert.equal(out.memories.length, 1);
    assert.equal(K.knows(s, 'c_rhea', ev), false);
    assert.equal(K.awarenessOf(s, ev, 'c_rhea').state, 'unaware');
    assert.ok(K.peopleOfEvent(s, ev).includes('c_rhea'));
    assert.deepEqual(ev.secret.owners, ['c_jeralt']);
    assert.equal(s.knowledge.filter(k => k.holder === 'c_rhea' && k.status === 'current').length, 0);
    const block = R.buildCognitionBlock(s, roster, { scene: ['c_jeralt', 'c_rhea', P], inject });
    const line = block.text.split('\n').find(l => l.includes('sleeping Rhea'));
    assert.equal(line, '- Secret: Jeralt kissed the sleeping Rhea. Kept by Jeralt.');
    // The unaware mark survives a save and load.
    assert.deepEqual(S.normalizeStore(JSON.parse(JSON.stringify(s))).events[0].unaware, ['c_rhea']);
});

test('who knew can be changed to told, with who told them, and back to took part', () => {
    const s = S.emptyStore();
    const ev = S.addRecord(s, 'event', { summary: 'Alois lost the key.', participants: ['c_alois'] });
    K.setEventAwareness(s, ev.id, 'c_seteth', { state: 'told', from: 'c_flayn' });
    assert.deepEqual(K.awarenessOf(s, ev, 'c_seteth'), { state: 'told', part: '', from: 'c_flayn' });
    K.setEventAwareness(s, ev.id, 'c_seteth', { state: 'saw_part', part: 'heard the clatter', name: 'Seteth' });
    assert.deepEqual(K.awarenessOf(s, ev, 'c_seteth'), { state: 'saw_part', part: 'heard the clatter', from: '' });
    assert.equal(s.knowledge.filter(k => k.holder === 'c_seteth' && k.status === 'current').length, 1);
    K.setEventAwareness(s, ev.id, 'c_seteth', { state: 'none' });
    assert.equal(K.awarenessOf(s, ev, 'c_seteth').state, 'none');
    assert.ok(!K.peopleOfEvent(s, ev).includes('c_seteth'));
});

test('a loop made in the message just before is offered to the reader first, so the next reply can close it', () => {
    const s = S.emptyStore();
    for (let i = 0; i < 14; i++) {
        s.loops.push({ id: `old${i}`, kind: 'promise', text: `Jeralt will see Rhea about thing ${i}.`, status: 'open', owes: 'c_jeralt', to: 'c_rhea', aware: ['c_jeralt', 'c_rhea'], story_order: 100 + i, touched: 100 + i, source: { type: 'chat', messageId: 10 + i } });
    }
    s.loops.push({ id: 'call', kind: 'request', text: 'Jeralt will call Flayn for Rhea.', status: 'open', owes: 'c_jeralt', to: 'c_rhea', aware: ['c_jeralt', 'c_rhea'], story_order: 1, touched: 1, source: { type: 'chat', messageId: 344 } });
    const store = S.normalizeStore(s);
    store.order = 200;
    const t = L.openLoopsTable(store, ['c_jeralt', 'c_rhea'], { nameOf: roster.nameOf, messageId: 345, most: 12 });
    assert.equal(t.refs.get('L1'), 'call');
    assert.match(t.lines[0], /just made/);
});

test('the reader reads the story without OOC notes, with short speaker tags as full names', () => {
    const { storyTextOf } = X;
    const cards = [{ name: 'Toshiro Hitsugaya' }, { name: 'Rukia Kuchiki' }, { name: 'Byakuya Kuchiki' }];
    const out = storyTextOf('He looked up.\n\n⟦Toshiro⟧ "Two details."\n\n⟦Kuchiki⟧ "Brother."\n\nOOC: Vex holds the teapot. Director\'s note.', cards);
    assert.equal(out, 'He looked up.\n\n⟦Toshiro Hitsugaya⟧ "Two details."\n\n⟦Kuchiki⟧ "Brother."');
});

test('a note with a he or she WorldKit cannot place is kept as written unless dropping is on', () => {
    const s = S.emptyStore();
    const table = X.castTable(roster, ['c_jeralt', 'c_rhea', 'c_seteth']);
    const ref = (id) => table.refOf ? table.refOf(id) : [...table.ids].indexOf(id);
    const answer = { events: [{ summary: 'Jeralt told Rhea that he would leave at dawn with Seteth.', participants: table.ids.filter(id => id !== P).map(id => table.toJSON ? Object.entries(table.toJSON()).find(([, v]) => v === id)?.[0] : id) }] };
    const read = S.beginRead(s, { key: '5:0', messageId: 5, swipeId: 0, pass: 'light' });
    const kept = X.applyLightPass(s, answer, { table, roster, read, source: { type: 'chat', messageId: 5, swipeId: 0, key: '5:0' }, text: 'x' });
    assert.equal(kept.added.filter(a => a.kind === 'event').length, 1, JSON.stringify(kept.dropped));
    const s2 = S.emptyStore();
    const read2 = S.beginRead(s2, { key: '5:0', messageId: 5, swipeId: 0, pass: 'light' });
    const strict = X.applyLightPass(s2, answer, { table, roster, read: read2, source: { type: 'chat', messageId: 5, swipeId: 0, key: '5:0' }, text: 'x', strict: true });
    assert.equal(strict.added.filter(a => a.kind === 'event').length, 0);
});
