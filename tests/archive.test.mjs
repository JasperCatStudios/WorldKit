import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/cognition-archive-core.js';
import * as S from '../src/cognition-store-core.js';
import { memoryEmbedText } from '../src/cognition-recall-core.js';

/** A store with `n` memories of one holder, in story order. */
function storeWith(n, holder = 'c1', extra = {}) {
    const store = S.emptyStore();
    for (let i = 1; i <= n; i++) {
        S.addRecord(store, 'memory', {
            id: `m${i}`, holder, summary: `Memory number ${i} by the river.`, triggers: [`word${i}`],
            narrative: `A long account ${i}.`, quotes: [{ speaker: 'c2', text: `Said ${i}` }], importance: 40, source: { type: 'chat', messageId: i }, ...extra,
        }, { now: 1000 + i });
    }
    return store;
}

test('a chat file name keeps only letters, digits, - and _, and tells chats apart', () => {
    const a = A.archiveFileName('Agnes - 2026-12-01@12h00m00s');
    const b = A.archiveFileName('Agnes ~ 2026-12-01@12h00m00s');
    assert.match(a, /^worldkit-cognition-[A-Za-z0-9_-]+\.json$/);
    assert.notEqual(a, b);
    assert.equal(a, A.archiveFileName('Agnes - 2026-12-01@12h00m00s'));
});

test('nothing moves at or under the cap', () => {
    assert.deepEqual(A.pickToMove(storeWith(150)), []);
});

test('past the cap the oldest move until 120 are left, and pinned memories stay', () => {
    const store = storeWith(151);
    store.memories[0].pinned = true;
    const ids = A.pickToMove(store);
    assert.equal(ids.length, 31);
    assert.ok(!ids.includes('m1'));
    assert.deepEqual(ids.slice(0, 2), ['m2', 'm3']);
});

test('a file round trip keeps whole memories, quotes and all; an unreadable file is not taken for an empty one', () => {
    const store = storeWith(2);
    const text = A.packArchive('chat', store.memories);
    const back = A.parseArchive(text);
    assert.equal(back.length, 2);
    assert.equal(back[1].quotes[0].text, 'Said 2');
    assert.equal(back[1].narrative, 'A long account 2.');
    assert.equal(A.parseArchive('not json'), null);
    assert.equal(A.parseArchive('{"memories":[]}'), null);
});

test('moving takes memories out of the chat and lists them in the index, searched by the same text', () => {
    const store = storeWith(151);
    const ids = new Set(A.pickToMove(store));
    const moving = JSON.parse(JSON.stringify(store.memories.filter(m => ids.has(m.id))));
    const before = memoryEmbedText(moving[0]);
    const n = A.applyMove(store, moving, 'worldkit-cognition-x.json');
    assert.equal(n, 31);
    assert.equal(store.memories.length, 120);
    assert.equal(store.archive.index.length, 31);
    assert.equal(store.archive.file, 'worldkit-cognition-x.json');
    assert.equal(memoryEmbedText(store.archive.index[0]), before);
    // It survives the store being read again, and the index line has no account or quotes.
    const again = S.normalizeStore(JSON.parse(JSON.stringify(store)));
    assert.equal(again.archive.index.length, 31);
    assert.equal(again.archive.index[0].narrative, undefined);
});

test('a memory changed while the file was written stays in the chat', () => {
    const store = storeWith(151);
    const ids = new Set(A.pickToMove(store));
    const moving = JSON.parse(JSON.stringify(store.memories.filter(m => ids.has(m.id))));
    S.editRecord(store, 'memory', 'm1', { summary: 'Changed meanwhile.' }, { now: 99999 });
    assert.equal(A.applyMove(store, moving, 'f.json'), 30);
    assert.ok(store.memories.some(m => m.id === 'm1'));
});

test('the next write keeps what the index lists and leaves out what it no longer does', () => {
    const inFile = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const merged = A.mergeArchive(inFile, [{ id: 'c', v: 2 }, { id: 'd' }], ['a', 'c']);
    assert.deepEqual(merged.map(m => m.id), ['a', 'c', 'd']);
    assert.equal(merged.find(m => m.id === 'c').v, 2);
});

test('deleting, forgetting and taking back a read reach the index too', () => {
    const store = storeWith(151);
    const ids = new Set(A.pickToMove(store));
    const moving = store.memories.filter(m => ids.has(m.id)).map(m => ({ ...m }));
    A.applyMove(store, moving, 'f.json');
    assert.equal(S.removeRecord(store, 'memory', 'm1'), true);
    assert.ok(!store.archive.index.some(e => e.id === 'm1'));

    const read = S.beginRead(store, { key: 'r1', messageId: 3 });
    S.noteAdded(read, 'memory', 'm2');
    S.revertRead(store, 'r1');
    assert.ok(!store.archive.index.some(e => e.id === 'm2'));

    assert.ok(S.forgetCharacter(store, 'c1') > 0);
    assert.equal(store.archive.index.length, 0);
});

test('a read taken back leaves a memory kept by hand in the index', () => {
    const store = storeWith(151, 'c1', { source: { type: 'hand' } });
    const ids = new Set(A.pickToMove(store));
    A.applyMove(store, store.memories.filter(m => ids.has(m.id)).map(m => ({ ...m })), 'f.json');
    const read = S.beginRead(store, { key: 'r1', messageId: 3 });
    S.noteAdded(read, 'memory', 'm1');
    S.revertRead(store, 'r1');
    assert.ok(store.archive.index.some(e => e.id === 'm1'));
});

test('the file memories fetched are those of someone here that the search or a trigger word found', () => {
    const store = storeWith(151);
    const ids = new Set(A.pickToMove(store));
    A.applyMove(store, store.memories.filter(m => ids.has(m.id)).map(m => ({ ...m })), 'f.json');
    const sim = new Map([['m1', 0.9], ['m2', 0.1]]);
    assert.deepEqual(A.archivedCandidates(store, { holders: ['c1'], similarity: sim, threshold: 0.25 }), ['m1']);
    assert.deepEqual(A.archivedCandidates(store, { holders: ['c1'], recentText: 'about word3 again' }), ['m3']);
    assert.deepEqual(A.archivedCandidates(store, { holders: ['c1'], agentIds: ['m4'] }), ['m4']);
    assert.deepEqual(A.archivedCandidates(store, { holders: ['c9'], similarity: sim }), []);
});

test('a prompt copy holds the fetched file memories, and only those the index lists', () => {
    const store = storeWith(151);
    const ids = new Set(A.pickToMove(store));
    const moved = store.memories.filter(m => ids.has(m.id)).map(m => ({ ...m }));
    A.applyMove(store, moved, 'f.json');
    S.removeRecord(store, 'memory', 'm2');
    const copy = A.withMemories(store, moved.filter(m => ['m1', 'm2'].includes(m.id)));
    assert.equal(copy.memories.length, 121);
    assert.ok(copy.memories.some(m => m.id === 'm1'));
    assert.equal(store.memories.length, 120);
});

test('with the file taking older memories, the cap in the chat only drops past the hard limit', () => {
    const store = storeWith(200);
    assert.equal(S.applyCaps(store, { memoryCap: S.CAPS.memoriesInChatAtMost }).memory.length, 0);
    assert.equal(S.applyCaps(store).memory.length, 50);
});
