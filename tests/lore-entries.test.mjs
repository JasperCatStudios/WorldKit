import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bus, context, freshChat, host, put, wait } from './helpers/swipe-host.mjs';
import { wordsOf } from '../src/cognition-search-core.js';

/* The whole way a text takes: added, read into a stand-in vector store, found, and put in the prompt, through the real files. */

const SCENE = readFileSync(new URL('./fixtures/whole-scene.md', import.meta.url), 'utf8');

// A stand-in for SillyTavern's vector store: two texts are as close as the words they share.
const store = new Map();
let ollama = true;
let inserts = 0;
globalThis.fetch = async (url, { body }) => {
    const b = JSON.parse(body);
    const answer = (o) => ({ ok: true, status: 200, json: async () => o });
    const items = store.get(b.collectionId) || new Map();
    if (url === '/api/vector/list') return answer([...items.keys()]);
    if (url === '/api/vector/delete') { for (const h of b.hashes) items.delete(h); return answer({}); }
    if (!ollama) return { ok: false, status: 500 };
    if (url === '/api/vector/insert') { inserts++; for (const i of b.items) items.set(i.hash, i); store.set(b.collectionId, items); return answer({}); }
    if (url === '/api/vector/query') {
        const q = new Set(wordsOf(b.searchText));
        const near = (t) => { const w = new Set(wordsOf(t)); return [...q].filter(x => w.has(x)).length / Math.sqrt(q.size || 1) / 2; };
        return answer({ metadata: [...items.values()].map(i => ({ i, s: near(i.text) })).filter(x => x.s >= b.threshold).sort((x, y) => y.s - x.s).slice(0, b.topK).map(x => x.i) });
    }
    return answer({});
};

const { getSettings } = await import('../src/settings.js');
const { vectorSettings } = await import('../src/vector-service.js');
const { addLore, allLore, changeLore, loreList, moveLore, removeLore } = await import('../src/lore-entries-store.js');
const { initVectors } = await import('../src/vectors.js');
const { initLoreEntries, lastLoreSent, loreRows, makeLoreReady, tryLore } = await import('../src/lore-entries.js');

const s = getSettings();
s.enabled = true;
s.characters = [];
vectorSettings().enabled = true;
initVectors();
initLoreEntries();

const books = { Harbor: { entries: { 3: { uid: 3, comment: 'The Ferry', content: '# The Ferry\n- The ferryman Aldous hides a pearl under the bench.' }, 4: { uid: 4, comment: 'Empty', content: '' } } } };
host.bookNames.push('Harbor');
host.openBook = async (n) => books[n] || null;

const sent = () => host.prompts.worldkit_lore_entries?.value || '';
const typed = { value: '' };
const was = document.getElementById;
document.getElementById = (id) => (id === 'send_textarea' ? typed : was(id));
async function ask(words, { type = 'normal', lorebook = null, dry = false } = {}) {
    typed.value = words;
    await bus.emit('GENERATION_STARTED', type, {}, dry);
    if (lorebook) await bus.emit('WORLD_INFO_ACTIVATED', lorebook);
    typed.value = '';
    return sent();
}
const start = async (name) => { await freshChat(name); s.loreEntries = {}; books.Harbor.entries[3].content = '# The Ferry\n- The ferryman Aldous hides a pearl under the bench.'; vectorSettings().modules.lore = { room: 6000 }; ollama = true; };

test('a pasted scene is found by one line deep in it, and all of it is sent, to the character', async () => {
    await start('one');
    put('They sit by the river.');
    const { added } = await addLore('chat', [{ text: SCENE }]);
    assert.equal(added[0].title, 'The Salt Mill Fire');
    assert.equal(context.chatMetadata.worldkit_lore.entries[0].text, SCENE);
    assert.equal(await makeLoreReady(), '');
    assert.equal(loreRows()[0].state, 'ready');
    const text = await ask('What was the pressed violet doing in the heel of the boot?');
    assert.ok(text.includes(SCENE));
    assert.match(text, /a character knows only what they did, saw or were told/);
    assert.equal(lastLoreSent().how, 'meaning');
    assert.equal(await ask('Good morning. Lovely weather.'), '', 'and the next reply that does not touch it gets nothing');
});

test('a dry run and a quiet request leave the block alone', async () => {
    const text = await ask('Was there a pressed violet in the heel of the boot?');
    assert.equal(await ask('Hello', { dry: true }), text);
    assert.equal(await ask('Hello', { type: 'quiet' }), text);
});

test('emptied vectors lose nothing and are read again', async () => {
    store.clear();
    await makeLoreReady();
    assert.ok((await ask('Was there a pressed violet in the heel of the boot?')).includes(SCENE));
});

test('no Ollama: kept, said, and still found by its words; ready once it is back', async () => {
    await start('down');
    ollama = false;
    await addLore('chat', [{ text: SCENE }]);
    assert.match(await makeLoreReady(), /Ollama/);
    assert.equal(loreRows()[0].state, 'failed');
    assert.ok((await ask('Is there a pressed violet inside the false heel?')).includes(SCENE));
    assert.equal(lastLoreSent().how, 'words');
    ollama = true;
    await makeLoreReady();
    assert.equal(loreRows()[0].state, 'ready');
});

test('vectors off: kept, and nothing sent', async () => {
    vectorSettings().enabled = false;
    assert.equal(await ask('Is there a pressed violet inside the false heel?'), '');
    assert.equal(loreList('chat')[0].text, SCENE);
    vectorSettings().enabled = true;
});

test('a lorebook entry: not sent twice, its edit is followed, a rename too, and the book is never written', async () => {
    await start('book');
    const before = JSON.stringify(books.Harbor);
    const e = books.Harbor.entries[3];
    await addLore('chat', [{ title: 'The Ferry', text: e.content, link: { world: 'Harbor', uid: 3 } }]);
    await makeLoreReady();
    const q = 'What does the ferryman Aldous hide under the bench?';
    assert.ok((await ask(q)).includes(e.content));
    assert.equal(await ask(q, { lorebook: [{ world: 'Harbor', uid: 3, content: e.content }] }), '');
    assert.equal(lastLoreSent().already.length, 1);
    assert.ok((await ask(q, { lorebook: [{ world: 'Harbor', uid: 9, content: 'Another' }] })).includes(e.content));
    assert.equal(JSON.stringify(books.Harbor), before);
    e.content = '# The Ferry\n- The ferryman Aldous hides a silver spoon in the lantern.';
    await bus.emit('WORLDINFO_UPDATED', 'Harbor', books.Harbor);
    assert.equal(loreRows()[0].state, 'waiting');
    await wait(1600); await wait(400);
    assert.equal(loreRows()[0].state, 'ready');
    assert.ok((await ask('A silver spoon in the lantern?')).includes('silver spoon'));
    // Renamed: saved under the new name first, then the old one goes.
    books.Port = books.Harbor; host.bookNames.push('Port');
    await bus.emit('WORLDINFO_UPDATED', 'Port', books.Port);
    delete books.Harbor; host.bookNames.splice(host.bookNames.indexOf('Harbor'), 1);
    await ask('A silver spoon in the lantern?');
    assert.deepEqual(loreList('chat')[0].link, { world: 'Port', uid: 3 });
    // Gone for good: the copy goes on.
    host.bookNames.splice(0, host.bookNames.length, 'Else');
    assert.ok((await ask('A silver spoon in the lantern?')).includes('silver spoon'));
    assert.equal(loreList('chat')[0].gone, true);
    books.Harbor = books.Port; delete books.Port; host.bookNames.splice(0, 1, 'Harbor');
});

test('several at once, and one with no room is left out whole and named', async () => {
    await start('several');
    const two = `${SCENE}\n- A second telling.`;
    await addLore('all', [{ title: 'Second', text: two }]);
    await addLore('chat', [{ text: SCENE }, { title: 'Violets', text: 'A pressed violet in the heel of a boot is an old sailor\'s charm.' }]);
    await makeLoreReady();
    const q = 'What was the pressed violet doing in the heel of the boot?';
    let text = await ask(q);
    assert.ok(text.includes(SCENE) && text.includes(two) && text.includes('sailor\'s charm'));
    vectorSettings().modules.lore.room = 3000;
    text = await ask(q);
    assert.equal(lastLoreSent().left.length, 1);
    assert.ok(text.includes('sailor\'s charm'));
    assert.equal([SCENE, two].filter(t => text.includes(`]\n${t}\n[`)).length, 1);
});

test('the other chat gets the entries of every chat only, and a copied chat keeps its own', async () => {
    await start('home');
    await addLore('chat', [{ text: SCENE }]);
    await addLore('all', [{ title: 'Charm', text: 'A pressed violet in the heel of a boot is an old charm.' }]);
    await makeLoreReady();
    const copy = structuredClone(context.chatMetadata);
    await freshChat('elsewhere');
    const q = 'What was the pressed violet doing in the heel of the boot?';
    let text = await ask(q);
    assert.ok(text.includes('old charm') && !text.includes(SCENE));
    assert.equal(context.chatMetadata.worldkit_lore, undefined, 'nothing is written in a chat that has none');
    // Renamed or branched: the texts come along, and are read again under the new name.
    await freshChat('home, a branch');
    context.chatMetadata = copy;
    await makeLoreReady();
    text = await ask(q);
    assert.ok(text.includes(SCENE));
});

test('off, moved, changed, removed', async () => {
    await start('life');
    const { added: [e] } = await addLore('chat', [{ text: SCENE }]);
    assert.equal((await addLore('all', [{ text: SCENE.replace(/\n/g, '\r\n') }])).had.length, 1, 'the same text is not added twice');
    await makeLoreReady();
    const q = 'What was the pressed violet doing in the heel of the boot?';
    await changeLore('chat', e.id, { on: false }); await makeLoreReady();
    assert.equal(await ask(q), '');
    assert.ok([...store.values()].every(c => ![...c.values()].some(i => i.text.includes('zzz'))));
    await changeLore('chat', e.id, { on: true });
    assert.ok(await moveLore(e.id, 'chat', 'all')); await makeLoreReady();
    assert.deepEqual([loreList('chat').length, loreList('all')[0].text === SCENE], [0, true]);
    assert.ok((await ask(q)).includes(SCENE));
    await changeLore('all', e.id, { text: `${SCENE}The violet boot heel was pressed again.` }); await makeLoreReady();
    assert.ok((await ask(q)).includes('pressed again.\n[END'));
    await removeLore('all', e.id); await makeLoreReady();
    assert.equal(allLore().length, 0);
    assert.equal(await ask(q), '');
});

test('a very long text, Windows line breaks and odd signs go through whole', async () => {
    await start('long');
    const long = `${SCENE.replace(/\n/g, '\r\n').repeat(8)}\t“The orchid ledger” 雪 🌙 {{user}} <i>&amp;</i>  \r\n\r\n`;
    await addLore('chat', [{ title: 'Long', text: long }]);
    vectorSettings().modules.lore.room = 60000;
    inserts = 0;
    await makeLoreReady();
    assert.equal(inserts, 1);
    assert.ok(long.length > 70000);
    assert.ok((await ask('Where did the orchid ledger go?')).includes(`]\n${long}\n[END`));
});

test('trying it changes nothing in the prompt', async () => {
    const text = sent();
    const r = await tryLore('the orchid ledger');
    assert.equal(r.sent.length, 1);
    assert.equal(sent(), text);
});
