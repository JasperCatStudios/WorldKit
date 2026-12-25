import { normalizeCastStore, renameCast, stepCast } from '../src/scene-cast-core.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFinder, plainWhereAlone, versionsPrompt, followCards, renameInTurns, NO_FACTION } from '../src/who-core.js';
import { makeRoster } from '../src/cognition-store-core.js';
import { namesIn } from '../src/cognition-names-core.js';
import { normalizeStore, applyTurn, revertTurn, normalizeVitalsSettings } from '../src/vitals-core.js';
import { characterFolderName, cleanFolderList } from '../src/image-folders-core.js';
import { latestParts } from '../src/scene-sprites-core.js';

/* A made-up story across timelines: one Kisuke lost his mind, the other tries to stop him. */
const al = (...names) => names.map(pattern => ({ pattern, isRegex: false }));
const evil = { id: 'aaaa-0000', name: 'Kisuke', category: 'Timeline 0', aliases: al('Urahara', 'The Hatter') };
const good = { id: 'bbbb-5858', name: 'Kisuke', category: 'Timeline 58', aliases: al('Urahara') };
const yoruichi = { id: 'cccc-1111', name: 'Yoruichi', category: 'Timeline 58', aliases: al('Kitty') };
const shinji = { id: 'dddd-2222', name: 'Shinji', category: 'Timeline 0', aliases: [] };
const cast = [evil, good, yoruichi, shinji];
const f = makeFinder(cast);
const who = (name, about) => f.find(name, about).card;

test('one card per name: the name finds its card as before, whatever the chat says', () => {
    const one = makeFinder([good, yoruichi]);
    assert.equal(one.groups.length, 0);
    assert.equal(one.keyOf(good), 'Kisuke');
    assert.equal(one.find('kisuke ', { sceneIds: [], chatIds: [], chosen: {} }).card, good);
    assert.equal(one.find('Urahara').card, good);
    assert.equal(one.find('Timeline 58 Kisuke').card, null, 'the faction in front of a name nobody shares is not read as a name');
    assert.equal(one.find('Nobody').card, null);
    assert.equal(one.find('').card, null);
});

test('the id comes first, then the faction written with the name', () => {
    assert.equal(who('aaaa-0000', { sceneIds: [good.id] }), evil);
    for (const said of ['Kisuke (Timeline 0)', 'Timeline 0 Kisuke', 'kisuke [timeline 0]', 'Kisuke, Timeline 0', 'Kisuke of Timeline 0', 'Urahara (Timeline 0)']) {
        assert.equal(who(said, { sceneIds: [good.id], chosen: { kisuke: good.id } }), evil, said);
    }
    assert.equal(who('Kisuke (Timeline 58)'), good);
});

test('the only version in the scene, then in this chat, then the chosen one, else nobody', () => {
    assert.equal(who('Kisuke', { sceneIds: [evil.id], chosen: { kisuke: good.id } }), evil);
    assert.equal(who('Kisuke', { chatIds: [good.id, yoruichi.id] }), good);
    assert.equal(who('Kisuke', { sceneIds: [evil.id, good.id], chosen: { kisuke: good.id } }), good);
    const open = f.find('Kisuke', { sceneIds: [evil.id, good.id] });
    assert.deepEqual([open.card, open.how, open.among.length], [null, 'ask', 2]);
    assert.equal(f.find('Kisuke', { chosen: { kisuke: 'a card that is gone' } }).how, 'ask');
    assert.equal(f.find('Kisuke', { kept: { kisuke: evil.id }, sceneIds: [good.id] }).card, evil, 'an older message keeps who it was');
});

test('a name goes before an alias; an alias two versions have is settled like the name', () => {
    const cat = { id: 'eeee-3333', name: 'Kitty', category: '', aliases: [] };
    assert.equal(makeFinder([...cast, cat]).find('Kitty').card, cat);
    assert.equal(who('The Hatter'), evil);
    assert.equal(who('Urahara', { sceneIds: [good.id] }), good);
    assert.equal(f.find('Urahara').how, 'ask');
    // Two people with different names and one alias: the first, as always.
    const twoCaptains = [{ id: '1', name: 'Shunsui', aliases: al('Captain') }, { id: '2', name: 'Byakuya', aliases: al('Captain') }];
    assert.equal(makeFinder(twoCaptains).find('Captain').card.id, '1');
});

test('two cards of one name in one faction: only the answer tells, and each has a key of its own', () => {
    const copy = { ...evil, id: 'ffff-9999' };
    const g = makeFinder([evil, good, copy]);
    assert.deepEqual(g.twins().map(l => l.map(c => c.id)), [[evil.id, copy.id]]);
    assert.equal(new Set([evil, good, copy].map(g.keyOf)).size, 3);
    assert.equal(g.find('Kisuke (Timeline 0)').how, 'ask');
    assert.equal(g.find('Kisuke (Timeline 0)', { chosen: { 'kisuke (timeline 0)': copy.id } }).card, copy);
    for (const c of [evil, good, copy]) assert.equal(g.find(g.keyOf(c)).card, c, 'a key always finds its card');
});

test('a renamed faction still reads what was written before; no faction has a label too', () => {
    const now = { ...evil, category: 'The Broken World' };
    const g = makeFinder([now, good], { renames: { 'Timeline 0': 'The Broken World' } });
    assert.equal(g.keyOf(now), 'Kisuke (The Broken World)');
    assert.equal(g.find('Kisuke (Timeline 0)').card, now);
    // A new faction took the old name: it means that one now.
    const third = { ...evil, id: '9999-1234', category: 'Timeline 0' };
    assert.equal(makeFinder([now, good, third], { renames: { 'Timeline 0': 'The Broken World' } }).find('Kisuke (Timeline 0)').card, third);
    const none = { ...good, category: '' };
    const h = makeFinder([evil, none]);
    assert.equal(h.keyOf(none), `Kisuke (${NO_FACTION})`);
    assert.equal(h.find(h.keyOf(none)).card, none);
    // When the other one is deleted, older text still finds the one that is left.
    assert.equal(makeFinder([good]).find('Kisuke (Timeline 58)').card, good);
});

test('the player with a namesake: the name is the player, the other goes by the faction', () => {
    const me = { id: 'mako-1', name: 'Mako', category: 'OC', isPersona: true };
    const other = { id: 'mako-2', name: 'Mako', category: 'Timeline 0', isPersona: false };
    const g = makeFinder([other, me], { playerName: 'Mako' });
    assert.equal(g.keyOf(me), 'Mako');
    assert.equal(g.keyOf(other), 'Mako (Timeline 0)');
    assert.equal(g.find('Mako', { sceneIds: [other.id] }).card, me);
    const roster = makeRoster([other, me], { id: 'player:me', name: 'Mako' }, { finder: g });
    assert.equal(roster.idOf('Mako'), 'player:me');
    assert.equal(roster.idOf('Mako (Timeline 0)'), other.id);
});

test('memories: the roster names each version and gives each name to the right one', () => {
    const r = makeRoster(cast, null, { finder: f, about: { sceneIds: [evil.id] } });
    assert.equal(r.nameOf(evil.id), 'Kisuke (Timeline 0)');
    assert.equal(r.idOf('Kisuke'), evil.id);
    assert.equal(r.idOf(r.nameOf(good.id)), good.id);
    assert.equal(makeRoster(cast, null, { finder: f, about: {} }).idOf('Kisuke'), '', 'nobody, rather than the first one');
    assert.equal(r.idOf('Kitty'), yoruichi.id);
    assert.deepEqual(namesIn('Kisuke (Timeline 0) hit Yoruichi', r.people.map(p => p.name)), ['Kisuke (Timeline 0)', 'Yoruichi']);
    assert.deepEqual(namesIn('Kisuke hit Yoruichi', r.people.map(p => p.name)), ['Yoruichi', 'Kisuke']);
});

test('the versions a text names with their faction', () => {
    const a = f.namedIn('Timeline 0 Kisuke laughs. "Stop," says Kisuke.');
    assert.deepEqual(a.cards, [evil]);
    assert.ok(/Kisuke/.test(a.rest) && !/Timeline 0/.test(a.rest));
    assert.deepEqual(f.namedIn('Kisuke (Timeline 0) and Kisuke (Timeline 58)').cards, [evil, good]);
    assert.deepEqual(f.namedIn('Kisuke (Timeline 580)').cards, []);
});

test('the story model hears of factions only while two versions are around', () => {
    assert.equal(versionsPrompt(f, [evil.id, yoruichi.id]), '');
    const both = versionsPrompt(f, [evil.id, good.id]);
    assert.ok(both.includes('Kisuke (Timeline 0)') && both.includes('Kisuke (Timeline 58)'));
    const block = '- Kisuke (Timeline 58): health 80%';
    assert.equal(plainWhereAlone(block, f, { sceneIds: [good.id] }, [good.id]), '- Kisuke: health 80%');
    assert.equal(plainWhereAlone(block, f, { sceneIds: [good.id, evil.id] }, [good.id, evil.id]), block);
    assert.equal(plainWhereAlone(block, f, { sceneIds: [evil.id] }, [evil.id]), block, 'the other one is here: this one keeps the label');
    const two = `${block}\n- Kisuke (Timeline 0): health 10%`;
    assert.equal(plainWhereAlone(two, f, { sceneIds: [good.id] }, [good.id]), two);
});

test('old records: found by name, moved to the card with a copy first, or left alone', () => {
    const copies = [];
    const opts = (about) => ({ about, backUp: r => copies.push(structuredClone(r)) });
    const list = [{ name: 'Kisuke', health: 40 }, { name: 'Yoruichi', health: 90 }, { name: 'Old man', health: 5 }];
    // Nothing tells: it stays exactly as it was.
    followCards(list, f, opts({}));
    assert.deepEqual(list[0], { name: 'Kisuke', health: 40 });
    assert.equal(list[1].id, yoruichi.id);
    assert.deepEqual(list[2], { name: 'Old man', health: 5 });
    assert.equal(copies.length, 0);
    followCards(list, f, opts({ chosen: { kisuke: good.id } }));
    assert.deepEqual(list[0], { name: 'Kisuke (Timeline 58)', health: 40, id: good.id });
    assert.deepEqual(copies, [{ name: 'Kisuke', health: 40 }]);
    // No copy can be kept: nothing is moved.
    const safe = [{ name: 'Kisuke', health: 40 }];
    followCards(safe, f, { about: { chosen: { kisuke: good.id } }, backUp: () => { throw new Error('full'); } });
    assert.deepEqual(safe, [{ name: 'Kisuke', health: 40 }]);
});

test('records follow a renamed card, a renamed faction, a new namesake and a card made again', () => {
    const list = [{ name: 'Kisuke', id: good.id, health: 40 }];
    followCards(list, f);
    assert.equal(list[0].name, 'Kisuke (Timeline 58)', 'a second Kisuke came: the record knows whose it is');
    followCards(list, makeFinder([evil, { ...good, category: 'Home' }]));
    assert.equal(list[0].name, 'Kisuke (Home)');
    followCards(list, makeFinder([evil, { ...good, name: 'Urahara Kisuke' }]));
    assert.equal(list[0].name, 'Urahara Kisuke');
    const again = { ...good, id: 'new-id-1', name: 'Urahara Kisuke' };
    followCards(list, makeFinder([again]));
    assert.deepEqual(list, [{ name: 'Urahara Kisuke', id: 'new-id-1', health: 40 }]);
    const mine = [{ name: 'Kisuke', player: true }];
    followCards(mine, makeFinder([good]));
    assert.equal(mine[0].id, undefined, 'the player\'s record is not a card\'s');
});

test('health: two versions in one reply, and taking the reply back after a faction was renamed', () => {
    const settings = normalizeVitalsSettings({ enabled: true });
    const store = normalizeStore({});
    const known = cast.map(f.keyOf);
    applyTurn(store, { people: [{ name: 'Kisuke (Timeline 0)', health: 80, reason: 'cut' }, { name: 'Kisuke (Timeline 58)', health: 95, reason: 'fell' }] }, settings, { known, key: '3', now: 1 });
    assert.deepEqual(store.people.map(p => [p.name, p.health]), [['Kisuke (Timeline 0)', 80], ['Kisuke (Timeline 58)', 95]]);
    followCards(store.people, f);
    followCards(store.people, makeFinder([{ ...evil, category: 'The Broken World' }, good]), { moved: (from, to) => renameInTurns(store.turns, from, to) });
    revertTurn(store, '3');
    assert.deepEqual(store.people.map(p => [p.name, p.health]), [['Kisuke (The Broken World)', 100], ['Kisuke (Timeline 58)', 100]]);
    assert.equal(normalizeStore(JSON.parse(JSON.stringify(store))).people[0].id, evil.id, 'the id is kept when the chat is loaded');
});

test('the scene holds both versions, with their ids', () => {
    const s = normalizeCastStore({});
    stepCast(s, ['Kisuke (Timeline 0)', 'Kisuke (Timeline 58)'], 1);
    assert.equal(s.present.length, 2);
    s.present[0].id = evil.id;
    assert.equal(normalizeCastStore(JSON.parse(JSON.stringify(s))).present[0].id, evil.id);
});

test('sprites ask who a tag is in the message it stands in', () => {
    const chat = [{ mes: '⟦Kisuke⟧ "Hm."' }, { mes: '⟦Kisuke⟧ "Ha!"' }];
    const parts = latestParts(chat, { resolve: (n, at) => `${n} ${at}` });
    assert.deepEqual([...parts.keys()].sort(), ['kisuke 0', 'kisuke 1']);
});

test('a folder for each character: plain letters, never the same for two', () => {
    const c = { id: '12345678-aaaa-bbbb-cccc-0123456 7f3a', name: 'Kisuke', category: 'Timeline 0' };
    assert.equal(characterFolderName(c), 'Kisuke-Timeline0-7f3a');
    assert.notEqual(characterFolderName(c, ['kisuke-timeline0-7f3a']), 'Kisuke-Timeline0-7f3a');
    assert.equal(characterFolderName({ id: 'x-7f3a', name: 'Dávid', category: '' }), 'David-7f3a');
    assert.equal(characterFolderName({ id: 'x-7f3a', name: '浦原', category: '../..' }), 'character-7f3a');
    assert.deepEqual(cleanFolderList(['ok-1', '../up', 'ok-1', 5, 'a/b']), ['ok-1']);
});

test('somebody whose name changes is still in the scene once', () => {
    const s = normalizeCastStore({ tick: 3, messageId: '3', seen: ['Kisuke'], present: [{ name: 'Kisuke', id: 'g', lastSeenTick: 3 }, { name: 'Old man', lastSeenTick: 2 }] });
    renameCast(s, id => (id === 'g' ? 'Kisuke (Timeline 58)' : ''));
    stepCast(s, ['Kisuke (Timeline 58)', 'Kisuke (Timeline 0)'], 4);
    assert.deepEqual(s.present.map(p => p.name), ['Kisuke (Timeline 58)', 'Old man', 'Kisuke (Timeline 0)']);
    renameCast(s, () => '');
    assert.equal(s.present.length, 3);
});
