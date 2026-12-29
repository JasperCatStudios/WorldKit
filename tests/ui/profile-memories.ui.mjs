import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Memories page of a character: days and scenes of the open chat, backstory written on the card and left out of one chat, no chat
 * open, the player's own card, two characters of one name, hundreds of memories, and a form that no redraw takes away.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const { addRecord } = await t.load('src/cognition-store-core.js');
const { renderMemoriesPage, DAY_MOST } = await t.load('src/ui-profile-memories.js');
const { buildCurrentCognition } = await t.load('src/cognition-inject.js');
const { serialiseCharacter, importCharacters, exportCharacters } = await t.load('src/character-transfer.js');
const bus = globalThis.__eventSource;
C.initCognition();
Object.assign(getSettings(), { enabled: true });
const settle = async (ms = 400) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
let nth = 0; let view; let opened;
const cast = () => [['c1', 'Oswin', 'Mill'], ['c2', 'Maribel', 'Inn'], ['c3', 'Oswin', 'Harbor'], ['c4', 'You', 'OC']].map(([id, name, category]) => ({ id, name, category, aliases: [], images: [], ...(name === 'You' ? { isPersona: true } : {}) }));
const card = (id) => getSettings().characters.find(c => c.id === id);
const start = async (fill = null, who = 'c1') => {
    d.body.replaceChildren();
    getSettings().characters = cast();
    Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: false, circles: false });
    const id = fill === false ? undefined : `Lantern Nights ${++nth}`;
    Object.assign(globalThis.__ctx, { chatId: id, chat: [], chatMetadata: {} });
    await bus.emit('CHAT_CHANGED', id); await settle();
    if (fill) { C.changeCognition(fill); await settle(); }
    show(who);
};
const show = (who) => { opened = []; view = d.createElement('div'); d.body.replaceChildren(view); renderMemoriesPage(card(who), view, { openCognition: (x) => opened.push(x) }); };
const q = (s) => [...view.querySelectorAll(s)];
const texts = (s) => q(s).map(x => x.textContent);
const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
const type = (el, v) => { el.focus(); el.value = v; t.fire(el, 'input'); };
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0 });
const few = (s) => {
    const ev = addRecord(s, 'event', { summary: 'Supper', participants: ['c1', 'c2'], place: 'Lantern Inn', date: 'Saturday, May 2, 2026', source: src(1) });
    addRecord(s, 'memory', { holder: 'c1', title: 'The soup', summary: 'Oswin liked the soup', event_id: ev.id, source: src(1) });
    addRecord(s, 'memory', { holder: 'c1', summary: 'Oswin found a glove', place: 'River Road', date: 'Friday, May 1, 2026', source: src(0) });
    addRecord(s, 'memory', { holder: 'c3', summary: 'The other Oswin sailed', place: 'Harbor', date: 'Friday, May 1, 2026', source: src(0) });
};

test('it opens on the newest day, one day at a time, with the way to Cognition at each scene', async () => {
    await start(few);
    assert.match(view.textContent, /What Oswin remembers/);
    assert.match(view.textContent, /From your open chat, Lantern Nights/);
    assert.deepEqual(texts('.snpc-mem-day'), ['Before the story0 written by you', 'May 21 memory', 'May 11 memory']);
    assert.deepEqual(texts('.snpc-mem-row p'), ['Oswin liked the soup']);
    assert.match(view.textContent, /With Maribel/);
    await press(q('.snpc-mem-day')[2]);
    assert.deepEqual(texts('.snpc-mem-row p'), ['Oswin found a glove']);
    await press(t.button(view, 'Open this scene in Cognition'));
    assert.equal(opened[0].who, 'c1');
    assert.match(opened[0].scene, /river road\|friday, may 1, 2026/);
    show('c1');
    assert.deepEqual(texts('.snpc-mem-row p'), ['Oswin found a glove'], 'coming back finds the same day');
});

test('the way to Cognition opens that memory there, and how others see you for your own card', async () => {
    const { renderCognitionView, showInCognition } = await t.load('src/ui-cognition.js');
    await start(few);
    await press(q('.snpc-mem-day')[2]);
    await press(t.button(view, 'Open this scene in Cognition'));
    showInCognition(opened[0]);
    const screen = d.createElement('div'); d.body.replaceChildren(screen);
    renderCognitionView(screen); await settle();
    assert.match(screen.querySelector('.snpc-cog-who').textContent, /Oswin/, 'their mind');
    const at = screen.querySelector('.snpc-cog-page').textContent;
    assert.match(at, /River Road/, 'that scene');
    assert.match(at, /Oswin found a glove/);
    assert.doesNotMatch(at, /liked the soup|sailed/);
    await start((s) => { few(s); addRecord(s, 'relationship', { from: 'c2', to: C.currentPlayerId(), status: 'Regular guest', source: src(1) }); }, 'c4');
    await press(t.button(view, 'What others remember about You'));
    showInCognition(opened[0]);
    d.body.replaceChildren(screen); renderCognitionView(screen); await settle();
    assert.match(screen.querySelector('.snpc-cog-page').textContent, /Regular guest/);
    assert.doesNotMatch(screen.querySelector('.snpc-cog-page').textContent, /Oswin/);
});

test('two of one name stay two, each with their faction', async () => {
    await start(few, 'c3');
    assert.equal(q('.snpc-mem-who')[0].textContent, 'Harbor');
    assert.deepEqual(texts('.snpc-mem-row p'), ['The other Oswin sailed']);
    show('c2');
    assert.equal(q('.snpc-mem-who').length, 0);
    assert.match(view.textContent, /Maribel has no memories in this chat yet/);
});

test('backstory is written on the card, goes to the story in every chat, and one chat can leave it out', async () => {
    await start(few);
    await press(q('.snpc-mem-day')[0]);
    await press(t.button(view, 'Add a memory'));
    await press(t.button(view, 'Save'));
    assert.equal(card('c1').backstory, undefined, 'an empty one is not saved');
    assert.match(view.querySelector('.snpc-cog-warn').textContent, /Write what is remembered/);
    type(q('textarea')[0], 'Oswin once hid in the bell tower.');
    type(q('.snpc-cog-field-text input')[0], 'Ten winters ago');
    q('input[type=checkbox]')[0].checked = true;
    await press(t.button(view, 'Save'));
    assert.equal(card('c1').backstory.length, 1);
    assert.equal(card('c1').backstory[0].big, true);
    assert.equal(q('textarea').length, 0, 'the form closes');
    assert.match(view.textContent, /Ten winters ago · matters a lot/);

    C.addByHand('memory', { holder: 'c2', summary: 'x' });
    globalThis.__ctx.chat = [{ name: 'Oswin', is_user: false, mes: 'Oswin and Maribel sit down.' }];
    assert.match((await buildCurrentCognition({ search: false })).text, /hid in the bell tower/);
    await press(t.button(view, 'Leave out of this chat'));
    assert.match(view.textContent, /left out of this chat/);
    assert.doesNotMatch((await buildCurrentCognition({ search: false })).text, /hid in the bell tower/);
    assert.equal(globalThis.__ctx.chatMetadata.worldkit_cognition.memories.some(m => /bell tower/.test(m.summary)), false, 'never copied into the chat');

    // Another chat has it.
    Object.assign(globalThis.__ctx, { chatId: 'another', chatMetadata: {} });
    await bus.emit('CHAT_CHANGED', 'another'); await settle();
    assert.match(view.textContent, /From your open chat, another/, 'the page follows the chat');
    assert.ok(t.button(view, 'Leave out of this chat'));
    assert.match((await buildCurrentCognition({ search: false })).text, /hid in the bell tower/);

    await press(t.button(view, 'Edit'));
    assert.equal(q('textarea')[0].value, 'Oswin once hid in the bell tower.');
    type(q('textarea')[0], 'Oswin once hid in the mill.');
    await press(t.button(view, 'Save'));
    assert.equal(card('c1').backstory.length, 1);
    assert.match(view.textContent, /hid in the mill/);
    await press(t.button(view, 'Delete'));
    assert.equal(card('c1').backstory.length, 0);
});

test('an open form outlives a reply being read', async () => {
    await start(few);
    await press(q('.snpc-mem-day')[0]);
    await press(t.button(view, 'Add a memory'));
    type(q('textarea')[0], 'Half a sente');
    q('textarea')[0].blur();
    C.changeCognition(few); await settle(3000);
    assert.equal(q('textarea')[0].value, 'Half a sente');
    await press(t.button(view, 'Cancel'));
    assert.deepEqual(texts('.snpc-mem-day').slice(1), ['May 22 memories', 'May 12 memories']);
});

test('with no chat open only the backstory shows, and it can still be written', async () => {
    await start(false);
    assert.match(view.textContent, /No chat open/);
    assert.match(view.textContent, /belong to the chat they happened in/);
    assert.equal(q('.snpc-mem-day').length, 1);
    await press(t.button(view, 'Add a memory'));
    type(q('textarea')[0], 'Oswin once kept bees.');
    await press(t.button(view, 'Save'));
    assert.equal(card('c1').backstory[0].text, 'Oswin once kept bees.');
    assert.equal(t.button(view, 'Leave out of this chat'), undefined);
});

test('the card you play keeps no memories', async () => {
    await start(few, 'c4');
    assert.match(view.textContent, /You play You/);
    assert.equal(q('.snpc-mem-day').length, 0);
    assert.equal(t.button(view, 'Add a memory'), undefined);
});

test('hundreds of memories: a day draws a few, and a button the rest', async () => {
    await start((s) => { for (let i = 0; i < 390; i++) addRecord(s, 'memory', { holder: 'c1', summary: `Oswin thing ${i}`, importance: i % 100, place: `Place ${i % 5}`, date: `May ${1 + (i % 13)}, 2026`, source: src(i) }); });
    assert.equal(q('.snpc-mem-day').length, 14);
    assert.equal(q('.snpc-mem-row').length, DAY_MOST);
    await press(t.button(view, /^Show the day's other 22$/));
    assert.equal(q('.snpc-mem-row').length, 30);
});

test('backstory goes along in a character file, and a file without any leaves the card\'s own', async () => {
    await start(null);
    C.saveBackstory(card('c1'), [{ id: 'p1', text: 'Oswin once kept bees.', about: { to: 'c2', name: 'Maribel' } }]);
    const file = await exportCharacters([card('c1')]);
    assert.equal(file.characters[0].backstory[0].about, 'Maribel');
    assert.equal('backstory' in await serialiseCharacter(card('c2')), false);
    getSettings().characters = cast().slice(1, 2);
    await importCharacters(JSON.parse(JSON.stringify(file)));
    const back = getSettings().characters.find(c => c.name === 'Oswin');
    assert.equal(back.backstory[0].text, 'Oswin once kept bees.');
    delete file.characters[0].backstory;
    await importCharacters(file, { onCollision: () => 'overwrite' });
    assert.equal(getSettings().characters.find(c => c.name === 'Oswin').backstory.length, 1);
});

test('on a phone it is the same page, and leaving it leaves nothing running', async () => {
    t.setDevice('phone');
    await start(few);
    const before = await baseline(t);
    await press(q('.snpc-mem-day')[2]);
    d.body.replaceChildren();
    C.changeCognition(few); await settle();
    const left = await leftovers(t, before);
    assert.deepEqual([left.intervals, left.listeners], [0, 0]);
    assert.equal(view.isConnected, false);
});
