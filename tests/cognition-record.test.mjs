import test from 'node:test';
import assert from 'node:assert/strict';
import { wordDiff, whatChanged, swapWords, scenesOf, sceneTitle, linkedTo, changeRecords, undoRecords, sceneFits, likelySource, excerpt } from '../src/cognition-record-core.js';
import { normalizeStore, addRecord } from '../src/cognition-store-core.js';
import { addPart, fixPart } from '../src/cognition-sofar-core.js';

const NAMES = { a: 'Mara', b: 'Tobin', c: 'Isolde', d: 'Garrick' };
const nameOf = (id) => NAMES[id] || '';
const OLD = 'Tobin gave the brass key to Mara at the mill.';
const NEW = 'Tobin gave the brass key to Isolde at the mill.';
const chat = (messageId) => ({ type: 'chat', messageId, swipeId: 0, sendDate: `d${messageId}` });

function world() {
    const s = normalizeStore({});
    const p = addPart(s.soFar, { ids: [5, 6, 7], keys: ['a', 'b', 'c'], text: `Rain fell. ${OLD} Mara hid the brass key under the mill floor.` });
    addPart(s.soFar, { ids: [8, 9], keys: ['d', 'e'], text: 'Mara slept. Garrick saw the brass key from the mill in the hand of Mara.' });
    const add = (kind, raw) => addRecord(s, kind, raw);
    const ev = add('event', { summary: 'Tobin gave Mara the brass key', participants: ['a', 'b'], source: chat(6) });
    const mem = add('memory', { holder: 'b', title: 'The brass key', summary: 'Tobin trusted Mara with the brass key', quotes: [{ by: 'b', text: 'Keep the key, Mara.' }], source: chat(6) });
    const own = add('memory', { holder: 'a', title: 'A key to keep', summary: 'Mara was given the brass key by Tobin', source: chat(6) });
    const belief = add('knowledge', { holder: 'd', event_id: ev.id, believed_version: 'Mara stole the brass key', source: chat(6) });
    add('knowledge', { holder: 'b', event_id: ev.id, source: chat(6) });
    const loop = add('loop', { kind: 'promise', text: 'Mara keeps the brass key hidden until the thaw', owes: 'b', to: 'd', source: chat(7) });
    const far = add('moment', { from: 'b', to: 'd', text: 'Tobin told Garrick that Mara holds the brass key of the mill', source: chat(30) });
    add('memory', { holder: 'b', title: 'Breakfast', summary: 'Mara burned the porridge', source: chat(6) });
    return { s, p, ev, mem, own, belief, loop, far };
}
const link = (s, p, opts = {}) => { fixPart(s.soFar, p.id, p.text.replace(OLD, NEW)); return linkedTo(s, { partId: p.id, before: OLD, after: NEW, nameOf, ...opts }); };

test('what a fix changed, and when it can be proposed elsewhere', () => {
    assert.deepEqual(whatChanged(OLD, NEW).swap, { from: 'Mara', to: 'Isolde' });
    assert.deepEqual(whatChanged("Mara's horse bit Mara.", "Isolde's horse bit Isolde.").swap, { from: 'Mara', to: 'Isolde' });
    assert.equal(whatChanged('Mara met Tobin.', 'Isolde met Garrick.').swap, null, 'two different swaps');
    assert.equal(whatChanged(OLD, `${OLD} It rained.`).swap, null, 'only added');
    assert.equal(whatChanged('Mara went with Tobin.', 'Mara went to Tobin.').swap, null, 'a small word is nothing to look for elsewhere');
    assert.deepEqual([...whatChanged(OLD, '').gone].sort(), ['brass', 'key', 'mara', 'mill', 'tobin']);
    assert.deepEqual(wordDiff('a b c', 'a x c'), [{ same: 'a' }, { cut: 'b', put: 'x' }, { same: 'c' }]);
    assert.deepEqual(wordDiff('a', 'a'), [{ same: 'a' }]);
    assert.deepEqual(wordDiff('', 'a'), [{ cut: '', put: 'a' }]);
});

test('a name is changed as a whole word, dollar signs and all', () => {
    assert.equal(swapWords("Mara saw Marabel take Mara's cup.", { from: 'Mara', to: 'Isolde' }), "Isolde saw Marabel take Isolde's cup.");
    assert.equal(swapWords('He paid 5 coins.', { from: '5 coins', to: '$& gold' }), 'He paid $& gold.');
    assert.equal(swapWords('Élan ran.', { from: 'lan', to: 'x' }), 'Élan ran.');
});

test('a fix brings up what else holds the mistake, ticked only where it is safe to guess', () => {
    const { s, p, ev, mem, own, belief, loop, far } = world();
    const { list } = link(s, p);
    const by = (id) => list.find(x => x.id === id);
    assert.equal(by(ev.id).on, true);
    assert.equal(by(mem.id).on, true);
    assert.equal(by(loop.id).on, true);
    assert.equal(by(mem.id).fields.find(f => f.key === 'summary').to, 'Tobin trusted Isolde with the brass key');
    assert.equal(by(belief.id).on, false, 'someone may be wrong on purpose');
    assert.equal(by(own.id).on, false);
    assert.equal(by(own.id).misplaced, true, 'it is kept under Mara, and words do not move it');
    assert.equal(by(far.id).on, false, 'from another scene');
    assert.equal(list.some(x => x.fields.some(f => /porridge/.test(f.text))), false);
    const said = list.filter(x => x.kind === 'record');
    assert.deepEqual(said.map(x => [x.index, x.near]).sort(), [[1, false], [2, true]]);
    assert.ok(list.findIndex(x => !x.on) >= list.filter(x => x.on).length, 'the ticked ones come first');
});

test('where message numbers cannot be trusted, records go by their words', () => {
    const { s, p, mem } = world();
    const got = link(s, p, { isMessage: () => false }).list.find(x => x.id === mem.id);
    assert.equal(got.near, false);
    assert.equal(got.on, false);
});

test('ticked records change and can be put back; quotes stay, and one changed since is left alone', () => {
    const { s, p, mem, loop, ev } = world();
    const list = link(s, p).list.filter(x => x.on && x.kind !== 'record');
    ev.summary = 'Changed meanwhile';
    const done = changeRecords(s, list);
    assert.deepEqual(done.map(d => d.id).sort(), [mem.id, loop.id].sort());
    assert.equal(mem.summary, 'Tobin trusted Isolde with the brass key');
    assert.equal(mem.quotes[0].text, 'Keep the key, Mara.');
    assert.equal(mem.source.type, 'hand');
    assert.equal(loop.text, 'Isolde keeps the brass key hidden until the thaw');
    loop.text = 'Something newer';
    assert.equal(undoRecords(s, done), 1);
    assert.equal(mem.summary, 'Tobin trusted Mara with the brass key');
    assert.equal(mem.source.messageId, 6);
    assert.equal(loop.text, 'Something newer');
});

test('a scene is named by where it took place', () => {
    const at = (...places) => places.map(place => ({ place, date: 'x' }));
    const t = (...places) => sceneTitle(scenesOf({ ids: places.map((_, i) => i) }, at(...places)));
    assert.equal(t('Mill', 'Mill'), 'Mill');
    assert.equal(t('Mill', 'Ferry'), 'Mill, then Ferry');
    assert.equal(t('Mill', 'Ferry', 'Mill'), 'Mill, then Ferry');
    assert.equal(t('Mill', 'Ferry', 'Inn'), 'Mill, then 2 more places');
    assert.equal(t('', ''), '');
});

test('a scene is found by a word or a message number', () => {
    const s = { title: 'The old mill', date: 'March 3', from: 12, to: 21, text: 'Tobin owed 14 silver.' };
    for (const q of ['', 'MILL', '17', '#17', 'tobin silver', 'march', '14']) assert.equal(sceneFits(s, q), true, q);
    for (const q of ['ferry', '40', 'tobin ferry']) assert.equal(sceneFits(s, q), false, q);
});

test('the message a sentence came from is guessed from its words', () => {
    const m = [{ id: 1, speaker: 'Mara', text: 'Rain again.' }, { id: 2, speaker: 'Tobin', text: 'It was late. He pressed the brass key into her palm at the mill. They left.' }];
    assert.equal(likelySource(OLD, m).id, 2);
    assert.equal(likelySource('Nothing alike.', m), null);
    assert.match(excerpt(m[1].text, OLD, 60), /brass key/);
    assert.equal(excerpt('', OLD), '');
});
