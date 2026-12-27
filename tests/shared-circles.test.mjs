import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, kinNames, personKey } from '../src/cognition-kin-core.js';
import { kinBlockLines, sharedCircles } from '../src/cognition-kin-recall-core.js';
import { syncKinSecrets } from '../src/cognition-kin-story-core.js';
import { buildCognitionBlock, BONDS_HEADING, BOUNDARY_LINE, pickScene } from '../src/cognition-recall-core.js';
import { buildVoiceBlock } from '../src/cognition-voice-core.js';
import { emptyStore, makeRoster, addRecord } from '../src/cognition-store-core.js';
import { normalizeInject } from '../src/cognition-settings-core.js';

/* A parent (the player), a child and a friend in one circle that nobody names. */

const ME = 'player:me';
const ABOUT = 'Smugglers who hide the hunted from the empire. They swore never to leave one of their own behind.';
const inject = normalizeInject({});
const k = (id) => personKey(id);
/** persona: the player's card is marked as a persona; an ordinary card; or none (only a name in the tree). */
function table(card = 'persona') {
    const cards = [{ id: 'osw', name: 'Oswin' }, { id: 'not', name: 'Notos' }, { id: 'ren', name: 'Renna' },
        ...(card === 'none' ? [] : [{ id: 'vet', name: 'Veta', isPersona: card === 'persona' }])];
    return { cards, roster: makeRoster(cards, { id: ME, name: 'Veta' }), veta: card === 'none' ? personKey('', 'Veta') : k('vet') };
}
function setup({ card, secret = false, circle = {}, circles = [], people = [] } = {}) {
    const t = table(card);
    const world = normalizeWorld({
        people: [...t.cards.map(c => ({ key: k(c.id), id: c.id, name: c.name })), ...(card === 'none' ? [{ key: t.veta, name: 'Veta' }] : []), ...people],
        parents: [{ parent: t.veta, child: k('osw'), kind: 'birth' }],
        circles: [{ id: 'st', name: 'The Stormbound Tide', kind: 'pirate crew', about: ABOUT, secret,
            members: [{ key: t.veta, role: 'captain' }, { key: k('osw'), role: 'lookout' }, { key: k('not'), role: 'member' }], ...circle }, ...circles],
    });
    const names = kinNames(world, t.cards);
    return { ...t, world, names, worlds: new Map([['', { world, ...names }]]) };
}
function block(s, { scene = ['osw', 'not', ME], recentText = 'Rain taps the shutters.', store = emptyStore(), named = [], more = {}, cast = scene } = {}) {
    syncKinSecrets(store, [{ name: '', world: s.world, nameOf: s.names.nameOf }], s.roster, { cast: new Set(cast) });
    const at = { worlds: s.worlds, worldOf: () => '', roster: s.roster, scene, recentText, ...more };
    const shared = sharedCircles({ ...at, named });
    return buildCognitionBlock(store, s.roster, { scene, recentText, inject, kin: kinBlockLines({ ...at, shared }), shared, named }).text;
}
const times = (text, bit) => text.split(bit).length - 1;
const LINE = `are all in The Stormbound Tide, a pirate crew. Veta is the captain; Oswin is the lookout. What it is: ${ABOUT}`.replace('the lookout', 'a lookout');

test('a parent, a child and a friend in one circle nobody names: said once, with roles and what it is', () => {
    for (const card of ['persona', 'ordinary', 'none']) {
        const s = setup({ card });
        const scene = pickScene({ sceneNames: ['Oswin', 'Notos'], roster: s.roster });
        assert.deepEqual(scene, ['osw', 'not', ME], 'the player is always added');
        const text = block(s, { scene });
        assert.equal(times(text, 'Stormbound Tide'), 1, card);
        assert.ok(text.includes(`- Veta, Oswin and Notos ${LINE}`), `${card}\n${text}`);
        assert.match(text, /Veta is Oswin's parent\./, 'family still goes in');
    }
});

test('it stands under its own heading, before the rule on who knows what, and orders no mention', () => {
    const text = block(setup());
    assert.ok(text.indexOf(BONDS_HEADING) > 0 && text.indexOf(BONDS_HEADING) < text.indexOf('Stormbound'));
    assert.ok(text.indexOf('Stormbound') < text.indexOf(BOUNDARY_LINE));
    assert.doesNotMatch(BONDS_HEADING, /\b(must|always|mention|bring up)\b/i);
});

test('a secret one: its members have it in mind, once, and it names who keeps it', () => {
    for (const card of ['persona', 'ordinary', 'none']) {
        const text = block(setup({ card, secret: true }), { scene: ['osw', 'not', 'ren', ME] });
        assert.equal(times(text, 'Stormbound Tide'), 1, `${card}\n${text}`);
        assert.ok(text.includes(`- Secret: Veta, Oswin and Notos ${LINE} Kept by Veta, Oswin and Notos, who can speak of it when no one else can hear.`));
        assert.ok(text.includes(BOUNDARY_LINE));
        const renna = text.split('## RENNA')[1] || '';
        assert.doesNotMatch(renna, /Stormbound/, 'nothing of it under someone outside it');
    }
});

test('a secret one with nobody to share it, or shared only with someone named, is not written as shared', () => {
    const s = setup({ secret: true });
    assert.doesNotMatch(block(s, { scene: ['ren', ME] }), /Stormbound/, 'Renna and the player: not a word');
    const text = block(s, { scene: ['ren', 'osw', 'not'], named: ['osw', 'not'], recentText: 'Renna asks after Oswin and Notos.' });
    assert.doesNotMatch(text, /Stormbound/, 'the secrets of people only named stay out');
    const alone = block(s, { scene: ['osw', 'ren'] });
    assert.match(alone, /Secret: .*The Stormbound Tide, which is kept secret\. What it is: Smugglers.* Kept by Oswin\./, 'one member there keeps it as a secret, now with what it is');
});

test('someone outside who found out keeps their own line of it', () => {
    const s = setup({ secret: true });
    const store = emptyStore();
    const scene = ['osw', 'not', 'ren', ME];
    block(s, { store, scene });
    const e = store.events.find(x => x.source.key === 'kin:c::st');
    addRecord(store, 'knowledge', { holder: 'ren', event_id: e.id, awareness: 'full', method: 'told', source_char: 'not', source: { type: 'hand' } });
    assert.match(block(s, { store, scene }), /Also knows: Renna \(told by Notos\)\./);
});

test('a secret member of an open circle is not given away', () => {
    const s = setup({ circle: { members: [{ key: k('osw'), role: 'captain' }, { key: k('not'), role: 'member' }, { key: k('vet'), role: 'member', secret: true }] } });
    const text = block(s);
    assert.match(text, /- Oswin and Notos are both in The Stormbound Tide/);
    assert.match(text, /Secret: Veta is secretly a member of The Stormbound Tide\. Kept by Oswin\./, 'the captain knows of the player\'s place');
});

test('family lines never crowd it out, and it takes none of their room', () => {
    const s = setup();
    const text = block(s, { more: { most: 1 } });
    assert.match(text, /Stormbound/);
    assert.match(text, /Veta is Oswin's parent\./);
});

test('a full block cuts other things, never the shared circle', () => {
    const s = setup();
    const store = emptyStore();
    for (let i = 0; i < 40; i++) {
        addRecord(store, 'event', { kind: 'event', summary: `Oswin hid letter number ${i} under a different loose board of the old mill.`, participants: ['osw'], secret: { owners: ['osw'] } });
        addRecord(store, 'memory', { holder: 'osw', title: `Day ${i}`, summary: `Day ${i} at sea was long and the wind came from the north all the while.`, importance: 90 });
    }
    assert.match(block(s, { store }), /Stormbound/);
});

test('circles inside circles: the inner one stands for the same people, a wider one for more', () => {
    const wide = { id: 'ff', name: 'The Free Fleet', kind: 'fleet', members: [] };
    let s = setup({ circle: { parentId: 'ff' }, circles: [wide] });
    let text = block(s);
    assert.equal(times(text, 'The Free Fleet'), 1);
    assert.match(text, /The Stormbound Tide, a pirate crew inside The Free Fleet\./);
    s = setup({ circle: { parentId: 'ff' }, circles: [{ ...wide, members: [{ key: k('ren'), role: 'envoy' }] }] });
    text = block(s, { scene: ['osw', 'not', 'ren', ME] });
    assert.match(text, /are all in The Free Fleet, a fleet\. Renna is an envoy;/);
    assert.match(text, /Oswin is in it through The Stormbound Tide/);
    s = setup({ circle: { parentId: 'ff' }, circles: [{ ...wide, secret: true }] });
    text = block(s, { scene: ['osw', 'not', 'ren', ME] });
    for (const line of text.split('\n').filter(l => /Free Fleet/.test(l))) assert.match(line, /^- Secret: /, 'an open circle does not name the secret one around it');
    text = block(s, { scene: ['osw', 'ren'], recentText: 'The Stormbound Tide sails.' });
    for (const line of text.split('\n').filter(l => /Free Fleet/.test(l))) assert.match(line, /^- Secret: /);
});

test('former members are not in it, and many circles stay short', () => {
    const more = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `Club ${i}`, about: 'A club with a purpose.', members: [{ key: k('osw') }, { key: k('not') }] }));
    let s = setup({ circles: more });
    const got = sharedCircles({ worlds: s.worlds, worldOf: () => '', roster: s.roster, scene: ['osw', 'not', ME] });
    assert.equal(got.length, 6);
    assert.match(got[0].line, /Stormbound/, 'what most of them share first');
    assert.equal(got.filter(x => /What it is/.test(x.line)).length, 3);
    s = setup({ circle: { members: [{ key: k('osw'), role: 'former lookout' }, { key: k('not') }] } });
    assert.equal(sharedCircles({ worlds: s.worlds, worldOf: () => '', roster: s.roster, scene: ['osw', 'not'] }).length, 0);
});

test('the phone and activities: only circles the speaker is in, and no secret one when several speak', () => {
    for (const [voices, secret, want] of [[['osw'], false, true], [['osw'], true, true], [['ren'], false, false], [['ren'], true, false], [['osw', 'not'], true, false]]) {
        const s = setup({ secret });
        const scene = [...voices, ...['osw', 'not', 'ren', ME].filter(x => !voices.includes(x))];
        const several = voices.length > 1;
        const at = { worlds: s.worlds, worldOf: () => '', roster: s.roster, scene, secrets: !several };
        const shared = sharedCircles({ ...at, voices, most: 2, full: 1, aboutMax: 160 });
        const store = emptyStore();
        syncKinSecrets(store, [{ name: '', world: s.world, nameOf: s.names.nameOf }], s.roster, { cast: new Set(scene) });
        const text = buildVoiceBlock(store, s.roster, { voices, present: scene.slice(voices.length), kin: kinBlockLines({ ...at, shared }), shared, budget: 400 }).text;
        assert.equal(/Stormbound/.test(text), want, `${voices} ${secret}\n${text}`);
    }
});
