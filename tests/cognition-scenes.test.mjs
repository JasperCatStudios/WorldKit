import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecord, emptyStore, normalizeStore, setRelationshipState } from '../src/cognition-store-core.js';
import { aboutWhom, arrange, byDay, findRecord, isIn, layOut, listScenes, matchesQuery, narrow, onePerPair, sceneOfMessage, takenBy } from '../src/cognition-scenes-core.js';

/* The Cognition screen's Minds page: scenes in the story's order, whose mind, who it is about, and nothing out of reach. */
const src = (n) => ({ type: 'chat', messageId: n });
function story() {
    const s = emptyStore();
    const mill = addRecord(s, 'event', { id: 'mill', summary: 'Oswin and Maribel mended the wheel', participants: ['osw', 'mar'], place: 'Ferrymoor - The Old Mill', date: 'May 2', source: src(4) });
    addRecord(s, 'knowledge', { id: 'k1', holder: 'osw', event_id: mill.id, method: 'participant', source: src(4) });
    addRecord(s, 'memory', { id: 'm1', holder: 'osw', title: 'The wheel', summary: 'Oswin was proud', event_id: mill.id, importance: 30, source: src(4) });
    addRecord(s, 'event', { id: 'inn', summary: 'Tamsin hid a letter', participants: ['tam'], secret: { owners: ['tam'] }, place: 'The Inn', date: 'May 3', source: src(8) });
    addRecord(s, 'knowledge', { id: 'k2', holder: 'tam', event_id: 'inn', awareness: 'full', source: src(8) });
    addRecord(s, 'loop', { id: 'l1', kind: 'promise', text: 'Oswin promised Maribel a lantern', owes: 'osw', to: 'mar', aware: ['osw', 'mar', 'tam'], source: src(8) });
    // Read last, but from an older message: a re-read chat keeps the story's order.
    addRecord(s, 'event', { id: 'gate', summary: 'Maribel came to the gate', participants: ['mar'], place: 'The Gate', date: 'May 1', source: src(1) });
    addRecord(s, 'memory', { id: 'm2', holder: 'mar', title: 'The gate', summary: 'Maribel was cold', importance: 90, place: 'The Gate', date: 'May 1', source: src(1) });
    setRelationshipState(s, 'osw', 'mar', { status: 'Old friend' }, { source: { ...src(8), key: '8:0' } });
    setRelationshipState(s, 'mar', 'osw', { status: 'Neighbor' }, { source: { ...src(8), key: '8:0' } });
    addRecord(s, 'memory', { id: 'm3', holder: 'osw', title: 'An old song', summary: 'Oswin always knew it', source: { type: 'hand' } });
    return normalizeStore(s);
}
const names = (list) => list.map(x => x.scene.name);

test('scenes stand in the order of the story, not of the reading, and what has no scene is last', () => {
    const laid = layOut(story());
    assert.deepEqual(names(listScenes(laid)), ['The Inn', 'Ferrymoor, The Old Mill', 'The Gate', 'No scene noted']);
    assert.deepEqual(names(listScenes(laid, { order: 'old' })), ['The Gate', 'Ferrymoor, The Old Mill', 'The Inn', 'No scene noted']);
    assert.deepEqual(byDay(listScenes(laid)).map(d => d.title), ['May 3', 'May 2', 'May 1', 'Without a scene']);
});

test('every record is in one place, and a secret stands once for its keeper', () => {
    const s = story();
    const laid = layOut(s);
    assert.equal(new Set(laid.entries.map(e => e.key)).size, laid.entries.length);
    for (const [kind, list] of [['memory', s.memories], ['relationship', s.relationships], ['loop', s.loops], ['moment', s.moments]]) for (const r of list) assert.ok(laid.entries.some(e => e.kind === kind && e.r.id === r.id), `${kind} ${r.id}`);
    assert.equal([...laid.scenes.values()].reduce((n, x) => n + x.events.length, 0), s.events.length);
    assert.deepEqual(laid.entries.filter(e => e.ev?.id === 'inn').map(e => e.kind), ['secret']);
});

test('one mind: what is theirs, how others see them, business they know of, and one line for a pair', () => {
    const laid = layOut(story());
    const mine = laid.entries.filter(e => isIn(e, 'mar'));
    assert.deepEqual(mine.map(e => e.kind).sort(), ['loop', 'memory', 'relationship', 'relationship']);
    assert.deepEqual(onePerPair(mine, 'mar').filter(e => e.kind === 'relationship').map(e => e.who), ['mar']);
    assert.ok(laid.entries.filter(e => isIn(e, 'tam')).some(e => e.kind === 'loop'), 'Tamsin knows of the promise');
    assert.deepEqual(names(listScenes(laid, { who: 'mar' })), ['The Inn', 'Ferrymoor, The Old Mill', 'The Gate'], 'also where Maribel only took part');
});

test('who the entries are about, and whose they are, most first', () => {
    const laid = layOut(story());
    assert.deepEqual(aboutWhom(laid.entries).map(p => p.id).sort(), ['', 'mar', 'osw']);
    assert.equal(aboutWhom(laid.entries).at(-1).id, '');
    assert.equal(takenBy(laid.entries)[0].id, 'osw');
});

test('a kind, its filters and an order that weighs entries', () => {
    const laid = layOut(story());
    assert.deepEqual(narrow(laid.entries, { kind: 'loop', filters: { status: 'settled' }, o: {} }), []);
    assert.deepEqual(arrange(narrow(laid.entries, { kind: 'memory' }), 'important').map(e => e.r.id), ['m2', 'm3', 'm1']);
    assert.equal(names(listScenes(laid, { kind: 'memory', order: 'important' }))[0], 'The Gate');
    assert.deepEqual(names(listScenes(laid, { kind: 'secret' })), ['The Inn']);
});

test('a search finds a scene by its name, by an entry, and by words of both', () => {
    const laid = layOut(story());
    const textOf = (x) => ('r' in x ? `${x.r.title || ''} ${x.r.summary || ''} ${x.r.text || ''}` : x.summary);
    const find = (query) => names(listScenes(laid, { query, textOf }));
    assert.deepEqual(find('may 1'), ['The Gate']);
    assert.deepEqual(find('lantern'), ['The Inn']);
    assert.deepEqual(find('mill proud'), ['Ferrymoor, The Old Mill']);
    assert.deepEqual(find('old song'), ['No scene noted']);
    assert.ok(matchesQuery('Seraphina shields Ichigo from the hollow', 'ichigo HOLLOW'));
    assert.ok(!matchesQuery('Seraphina shields Ichigo', 'ichigo orihime'));
});

test('the scene of a record and of a message', () => {
    const laid = layOut(story());
    const name = (key) => laid.scenes.get(key)?.name;
    assert.equal(name(findRecord(laid, 'memory', 'm1').scene), 'Ferrymoor, The Old Mill');
    assert.equal(findRecord(laid, 'event', 'mill', 'osw').entry, 'knowledge:k1');
    assert.equal(findRecord(laid, 'event', 'gate').entry, 'event:gate');
    assert.equal(findRecord(laid, 'memory', 'gone'), null);
    assert.equal(name(sceneOfMessage(laid, 4)), 'Ferrymoor, The Old Mill');
    assert.equal(name(sceneOfMessage(laid, 6)), 'Ferrymoor, The Old Mill', 'nothing was read from it: the scene before it');
    assert.equal(sceneOfMessage(laid, 0), null);
});

test('a chat with nothing kept has no scenes', () => assert.deepEqual(listScenes(layOut(emptyStore())), []));
