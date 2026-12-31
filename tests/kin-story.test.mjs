import test from 'node:test';
import assert from 'node:assert/strict';
import { feWorld } from './kin.test.mjs';
import { kinNames, kinTies, personKey } from '../src/cognition-kin-core.js';
import { storyWorld, applyKinPass, kinChangeLine, saveChangeToWorld, storyChangesToFile, storyChangesFromFile, syncKinSecrets, dropKinKnowledge } from '../src/cognition-kin-story-core.js';
import { kinBlockLines, sharedCircles, kinFactRecords, kinNamesForAgent, factId, circleNoteId, circleNoteText } from '../src/cognition-kin-recall-core.js';
import { emptyStore, makeRoster, beginRead, revertRead, normalizeStore, findRelationship, editRecord } from '../src/cognition-store-core.js';
import { castTable } from '../src/cognition-extract-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { knowledgeFor } from '../src/cognition-knowledge-core.js';
import { applyKnownTies } from '../src/cognition-relations-core.js';
import { COGNITION_DEFAULTS } from '../src/cognition-settings-core.js';

const cards = [
    { id: 'jer', name: 'Jeralt', category: 'FE' }, { id: 'byl', name: 'Byleth', category: 'FE' }, { id: 'set', name: 'Seteth', category: 'FE' },
    { id: 'fla', name: 'Flayn', category: 'FE' }, { id: 'dim', name: 'Dimitri', category: 'FE' }, { id: 'ded', name: 'Dedue', category: 'FE' },
];
const roster = makeRoster(cards, { id: 'player:me', name: 'Jessie' });
const worldsFor = (world) => {
    const n = kinNames(world, cards);
    return new Map([['FE', { world, ...n }]]);
};
const worldOf = (id) => cards.find(c => c.id === id)?.category || '';

test('pairs in the scene always go in, an absent relative only when named', () => {
    const w = feWorld();
    const worlds = worldsFor(w);
    const scene = ['jer', 'byl', 'player:me'];
    let lines = kinBlockLines({ worlds, worldOf, roster, scene, recentText: 'Byleth sharpens a sword.' });
    assert.deepEqual(lines.get('byl').family, ['Jeralt is Byleth\'s father.']);
    lines = kinBlockLines({ worlds, worldOf, roster, scene, recentText: 'Jessie: Where is your mother?' });
    assert.ok(lines.get('byl').family.includes('Sitri was Byleth\'s mother. Sitri died.'), 'the kin word brings Sitri in');
    assert.ok(lines.get('jer').family.includes('Sitri was Jeralt\'s wife. Sitri died.'), 'Sitri named lately for Jeralt too');
    const sim = new Map([[factId('FE', personKey('jer'), personKey('', 'Sitri')), 0.8]]);
    lines = kinBlockLines({ worlds, worldOf, roster, scene: ['jer'], recentText: 'A quiet night.', similarity: sim });
    assert.deepEqual(lines.get('jer').family, ['Sitri was Jeralt\'s wife. Sitri died.'], 'found by meaning');
    assert.equal(kinBlockLines({ worlds, worldOf, roster, scene: ['ded'], recentText: 'Hello.' }).size, 0, 'nothing that matters, nothing sent');
});

test('the block gets Family and Circles lists, whole sentences with names and no IDs', () => {
    const w = feWorld();
    const store = emptyStore();
    const scene = ['dim', 'ded', 'player:me'];
    const at = { worlds: worldsFor(w), worldOf, roster, scene, recentText: 'Dimitri, the Officers Academy expects you.' };
    const shared = sharedCircles(at);
    const kin = kinBlockLines({ ...at, shared });
    const block = buildCognitionBlock(store, roster, { scene, inject: COGNITION_DEFAULTS.inject, kin, shared });
    assert.equal(block.text.split('Dimitri and Dedue are both in Blue Lions, a house inside Officers Academy, inside Garreg Mach. Dimitri is the house leader.').length, 2, 'once');
    assert.doesNotMatch(block.text, /is a member of Blue Lions/, 'not again under a name');
    const alone = { ...at, scene: ['dim', 'player:me'] };
    const own = buildCognitionBlock(store, roster, { scene: alone.scene, inject: COGNITION_DEFAULTS.inject, kin: kinBlockLines(alone) });
    assert.match(own.text, /## DIMITRI\nCircles:\n- Dimitri is the house leader of Blue Lions/);
    assert.doesNotMatch(block.text, /c:|n:|kc_|kp_/);
    assert.doesNotMatch(block.text, /\b(he|she|his|her)\b/i);
});

test('a character with no tree and no circles adds nothing', () => {
    const w = feWorld();
    const kin = kinBlockLines({ worlds: worldsFor(w), worldOf, roster, scene: ['set'], recentText: 'Hello.' });
    assert.equal(kin.size, 0);
    const block = buildCognitionBlock(emptyStore(), roster, { scene: ['set'], inject: COGNITION_DEFAULTS.inject, kin });
    assert.equal(block.text, '');
});

test('secrets: the keepers hold the truth, everyone else in the cast the cover story', () => {
    const w = feWorld();
    const store = emptyStore();
    const n = kinNames(w, cards);
    const cast = new Set(['set', 'fla', 'dim']);
    syncKinSecrets(store, [{ name: 'FE', world: w, nameOf: n.nameOf }], roster, { cast });
    const seteth = knowledgeFor(store, roster, 'set', { scene: ['set', 'fla', 'dim'] });
    assert.ok(seteth.secrets.some(l => /Seteth and Flayn keep this secret from Dimitri: Flayn is Seteth's daughter\./.test(l)));
    const dimitri = knowledgeFor(store, roster, 'dim', { scene: ['set', 'fla', 'dim'] });
    const all = [...dimitri.secrets, ...dimitri.known].join(' ');
    assert.match(all, /Dimitri believes what Seteth said: Flayn is Seteth's younger sister\./);
    assert.doesNotMatch(all, /daughter/);
    const before = store.events.length;
    syncKinSecrets(store, [{ name: 'FE', world: w, nameOf: n.nameOf }], roster, { cast });
    assert.equal(store.events.length, before, 'a second sync changes nothing');
    const open = structuredClone(w);
    open.parents.find(l => l.secret.on).secret.on = false;
    syncKinSecrets(store, [{ name: 'FE', world: open, nameOf: kinNames(open, cards).nameOf }], roster, { cast });
    assert.equal(store.events.length, 0, 'a link made public takes its secret and cover out');
});

test('a secret circle sends nothing to others, and its members keep it', () => {
    const w = feWorld();
    w.circles.find(c => c.name === 'Those Who Slither').members.push({ key: personKey('ded'), role: 'agent', secret: false, note: '' });
    const store = emptyStore();
    syncKinSecrets(store, [{ name: 'FE', world: w, nameOf: kinNames(w, cards).nameOf }], roster, { cast: new Set(['ded', 'dim']) });
    assert.match(knowledgeFor(store, roster, 'ded', { scene: ['ded', 'dim'] }).secrets.join(' '), /Dedue is a member of Those Who Slither, which is kept secret/);
    const kin = kinBlockLines({ worlds: worldsFor(w), worldOf, roster, scene: ['ded', 'dim'], recentText: 'Those Who Slither strike again.' });
    assert.doesNotMatch(JSON.stringify([...kin.values()]), /Slither/);
});

test('the tree starts relationships as family, never strangers, and locks romance', () => {
    const w = feWorld();
    const store = emptyStore();
    const extra = kinTies(w, roster, kinNames(w, cards).nameOf);
    applyKnownTies(store, cards, roster, { extra });
    const rel = findRelationship(store, 'jer', 'byl');
    assert.equal(rel.status, 'Jeralt\'s child');
    assert.equal(rel.rules.family, true);
    assert.equal(findRelationship(store, 'byl', 'jer').status, 'Byleth\'s father');
    assert.equal(findRelationship(store, 'dim', 'fla'), null);
});

test('story changes stay in one chat, can be undone, exported, imported and saved to the world', () => {
    const canon = feWorld();
    const store = emptyStore();
    const table = castTable(roster, ['byl', 'dim', 'ded']);
    const read = beginRead(store, { key: '5:0' });
    const story = (world) => storyWorld(canon, store.kinChanges, world, cards).world;
    const result = applyKinPass(store, [
        { type: 'wedding', who: 'C1', with: 'C2' },
        { type: 'birth', who: 'C1', with: 'C2', child: 'Lianna' },
        { type: 'join', who: 'C1', circle: 'Blue Lions', role: 'teacher' },
        { type: 'join', who: 'C1', circle: 'A circle nobody made' },
        { type: 'birth', who: 'C1', child: 'she' },
    ], { table, roster, read, source: { type: 'chat', key: '5:0' }, worldOf, storyOf: story });
    assert.equal(result.added.length, 3);
    assert.equal(result.dropped.length, 2);
    assert.deepEqual(result.added.map(a => a.label), ['Byleth and Dimitri married.', 'Lianna was born to Byleth and Dimitri.', 'Byleth joined Blue Lions as teacher.']);
    const s = storyWorld(canon, store.kinChanges, 'FE', cards).world;
    const n = kinNames(s, cards);
    const lines = kinBlockLines({ worlds: new Map([['FE', { world: s, ...n }]]), worldOf, roster, scene: ['byl', 'dim'], recentText: 'Lianna giggles.' });
    assert.ok(lines.get('byl').family.includes('Dimitri is Byleth\'s husband.'));
    assert.ok(lines.get('byl').family.includes('Lianna is Byleth\'s child.'));
    assert.equal(canon.partners.length, 1, 'canon is untouched');

    const file = JSON.parse(JSON.stringify(storyChangesToFile(store.kinChanges)));
    const other = emptyStore();
    assert.deepEqual(storyChangesFromFile(other, file), { ok: true, added: 3, skipped: 0 });
    assert.equal(storyChangesFromFile(other, file).skipped, 3, 'the same file twice adds nothing');
    assert.equal(storyChangesFromFile(other, { format: 'nope' }).ok, false);

    const saved = saveChangeToWorld(canon, store.kinChanges[0], cards);
    assert.equal(saved.partners.length, 2);
    assert.equal(normalizeStore(JSON.parse(JSON.stringify(store))).kinChanges.length, 3, 'the store keeps story changes across a save');

    revertRead(store, '5:0');
    assert.equal(store.kinChanges.length, 0, 'undo takes them back');
    assert.equal(kinChangeLine({ op: 'death', who: 'Jeralt' }), 'Jeralt died.');
});

test('fact records for the vector search, and names for the recall agent', () => {
    const w = feWorld();
    const n = kinNames(w, cards);
    const facts = kinFactRecords('FE', w, n.nameOf);
    assert.ok(facts.some(f => f.text === 'Sitri was Byleth\'s mother. Sitri died.'));
    assert.ok(!facts.some(f => /daughter/.test(f.text)), 'secrets stay out of the vectors');
    const names = kinNamesForAgent({ worlds: worldsFor(w), worldOf, roster, scene: ['byl', 'dim'] });
    assert.ok(names.includes('Sitri') && names.includes('Lambert') && names.includes('Blue Lions') && names.includes('Garreg Mach'));
});

test('the light pass asks for family changes only while the features are on', async () => {
    const { buildLightPrompt, LIGHT_SYSTEM } = await import('../src/cognition-extract-core.js');
    const table = { lines: () => ['C1: Jeralt', 'C2: Sitri'] };
    const off = buildLightPrompt({ table, message: 'They wed.' });
    assert.equal(off.system, LIGHT_SYSTEM);
    assert.ok(!off.user.includes('CIRCLES'));
    const on = buildLightPrompt({ table, message: 'They wed.', kin: { circles: ['Knights of Seiros (inside Church of Seiros)'] } });
    assert.ok(on.system.includes('- family:'));
    const keys = Object.keys(JSON.parse(on.system.split('Shape:\n')[1]));
    assert.ok(keys.includes('family') && keys.indexOf('family') < keys.indexOf('memories'));
    assert.ok(on.user.includes('### CIRCLES\nKnights of Seiros (inside Church of Seiros)'));
});

test('each public circle has one note saying what it is and who is in it', () => {
    const w = feWorld();
    const { nameOf } = kinNames(w, cards);
    assert.equal(circleNoteText(w, 'bl', nameOf),
        'Blue Lions is a house inside Officers Academy, inside Garreg Mach. Its members: Dimitri (house leader), Dedue.');
    assert.equal(circleNoteText(w, 'oa', nameOf),
        'Officers Academy is a school inside Garreg Mach. Its members: Dimitri (through Blue Lions), Dedue (through Blue Lions). Circles inside it: Blue Lions.');
    assert.equal(circleNoteText(w, 'tws', nameOf), '', 'a secret circle has no note anyone can find');
    const recs = kinFactRecords('FE', w, nameOf);
    const notes = recs.filter(r => r.id.startsWith('kinfact:FE:circle:'));
    assert.deepEqual(notes.map(r => r.id).sort(), ['bl', 'gm', 'oa'].map(id => circleNoteId('FE', id)).sort());
    assert.equal(new Set(recs.map(r => r.id)).size, recs.length, 'no two records share an ID');
    assert.equal(kinFactRecords('FE', w, nameOf, { circles: false }).some(r => r.id.includes(':circle:')), false);
});

test('a circle note found by meaning brings that circle in for its members, with who else is in it', () => {
    const w = feWorld();
    const sim = new Map([[circleNoteId('FE', 'oa'), 0.7]]);
    const lines = kinBlockLines({ worlds: worldsFor(w), worldOf, roster, scene: ['dim'], recentText: 'The students gather.', similarity: sim });
    assert.deepEqual(lines.get('dim').circles, ['Dimitri is the house leader of Blue Lions, a house inside Officers Academy, inside Garreg Mach. Others in it: Dedue.']);
    const none = kinBlockLines({ worlds: worldsFor(w), worldOf, roster, scene: ['dim'], recentText: 'The students gather.', similarity: new Map([[circleNoteId('FE', 'oa'), 0.1]]) });
    assert.equal(none.size, 0, 'below the threshold, nothing');
});

test('a family secret the story learned about is kept while its keeper is out of the cast', async () => {
    const { emptyStore, addRecord, makeRoster } = await import('../src/cognition-store-core.js');
    const { syncKinSecrets } = await import('../src/cognition-kin-story-core.js');
    const { normalizeWorld, kinNames } = await import('../src/cognition-kin-core.js');
    const cards = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cid' }];
    const roster = makeRoster(cards, { id: 'player:x', name: 'Me' });
    const world = normalizeWorld({ people: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }],
        parents: [{ parent: 'c:a', child: 'c:b', kind: 'birth', secret: { on: true, knownBy: ['c:a'] } }] });
    const { nameOf } = kinNames(world, cards);
    const s = emptyStore();
    syncKinSecrets(s, [{ name: '', world, nameOf }], roster, { cast: new Set(['a', 'b', 'c']) });
    const ev = s.events[0];
    addRecord(s, 'knowledge', { holder: 'c', event_id: ev.id, method: 'told', source: { type: 'chat', key: '4:0' } });
    syncKinSecrets(s, [{ name: '', world, nameOf }], roster, { cast: new Set(['b', 'c']) });
    assert.deepEqual(s.knowledge.filter(k => k.holder === 'c').map(k => k.event_id), [ev.id]);
    syncKinSecrets(s, [{ name: '', world, nameOf }], roster, { cast: new Set(['a', 'b', 'c']) });
    assert.equal(s.events.length, 1);
    assert.equal(s.events[0].id, ev.id);
});

test('a changed cover story reaches the people who believed the old one, not a belief reworded by hand', () => {
    const w = feWorld();
    const l = w.parents.find(x => [personKey('set'), 'c:set'].includes(x.parent) && [personKey('fla'), 'c:fla'].includes(x.child));
    l.secret = { on: true, knownBy: [l.parent, l.child], cover: 'Old story.' };
    const cast = new Set(cards.map(c => c.id));
    const store = emptyStore();
    const sync = (now) => syncKinSecrets(store, [{ name: 'FE', world: w, nameOf: kinNames(w, cards).nameOf }], roster, { cast, now });
    const row = (id) => store.knowledge.find(k => k.holder === id && k.believed_version);
    sync(1000);
    assert.equal(row('dim').believed_version, 'Old story.');
    editRecord(store, 'knowledge', row('ded').id, { believed_version: 'My own words.' }, { now: 2000 });
    l.secret.cover = 'New story.';
    assert.equal(sync(3000).updated > 0, true, 'the change is reported, so the chat is saved');
    assert.equal(row('dim').believed_version, 'New story.');
    assert.equal(row('ded').believed_version, 'My own words.');
    assert.deepEqual(sync(4000), { added: 0, removed: 0, updated: 0 }, 'nothing left to do the next time');
    // A chat from before this was kept in step: the event has the new words, the belief the old ones.
    row('dim').believed_version = 'Old story.';
    sync(5000);
    assert.equal(row('dim').believed_version, 'New story.');
    // Another liar: the belief names who tells it now.
    l.secret.knownBy = [l.child];
    sync(6000);
    assert.equal(store.events.find(e => e.kind === 'claim').by, 'fla');
    assert.equal(row('dim').source_char, 'fla');
});

test('a cover story taken from one person by hand stays taken, and the others keep it (Jessica, Dec 31)', () => {
    const w = feWorld();
    const l = w.parents.find(x => [personKey('set'), 'c:set'].includes(x.parent) && [personKey('fla'), 'c:fla'].includes(x.child));
    l.secret = { on: true, knownBy: [l.parent, l.child], cover: 'Flayn is Seteth\'s sister.' };
    const cast = new Set(cards.map(c => c.id));
    let store = emptyStore();
    const sync = () => syncKinSecrets(store, [{ name: 'FE', world: w, nameOf: kinNames(w, cards).nameOf }], roster, { cast });
    const believes = (id) => store.knowledge.some(k => k.holder === id && k.believed_version);
    sync();
    assert.ok(believes('dim') && believes('ded'));
    const row = store.knowledge.find(k => k.holder === 'ded' && k.believed_version);
    assert.equal(dropKinKnowledge(store, row.id), true);
    assert.ok(!believes('ded'));
    assert.ok(!store.events.find(e => e.kind === 'claim').participants.includes('ded'), 'nor is it told to Dedue');
    store = normalizeStore(structuredClone(store));
    assert.deepEqual(sync(), { added: 0, removed: 0, updated: 0 }, 'the next sync gives nothing back');
    assert.ok(!believes('ded') && believes('dim'));
    l.secret.cover = 'Flayn is Seteth\'s cousin.';
    sync();
    assert.ok(!believes('ded'), 'not with new words either');
    // A row the story put there is not the family tree's: it is not taken this way.
    assert.equal(dropKinKnowledge(store, 'kn_nothing'), false);
});

test('a cover story is about its teller and the secret\'s people, not about everyone it was told to', async () => {
    const { peopleOf } = await import('../src/cognition-group-core.js');
    const secret = { id: 'ev1', kind: 'background', participants: ['set', 'fla'], secret: { owners: ['set', 'fla'] } };
    const lie = { id: 'ev2', kind: 'claim', by: 'set', about: 'ev1', participants: ['set', 'dim', 'ded', 'byl'] };
    const events = new Map([[secret.id, secret], [lie.id, lie]]);
    assert.deepEqual(peopleOf('knowledge', { holder: 'dim', source_char: 'set', event_id: 'ev2' }, { events }), ['dim', 'set', 'fla']);
    // A claim with nothing behind it is still about those who were there.
    assert.deepEqual(peopleOf('event', { kind: 'claim', by: 'set', participants: ['set', 'dim'] }), ['set', 'dim']);
});
