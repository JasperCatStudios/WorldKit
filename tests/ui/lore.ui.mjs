import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Lore & Scenes page while other things redraw it: nothing drawn twice, nothing typed or ticked lost, no jump of a scrolled list,
 * nothing of the last chat left, and every button still working on what is there now. The real page, search and lists run; the vector
 * store and the lorebooks are stand-ins.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
let hold = null;   // a vector search waits for this
globalThis.fetch = async (url, { body } = {}) => {
    if (url === '/api/vector/query' && hold) await hold;
    const b = JSON.parse(body || '{}');
    return { ok: true, status: 200, json: async () => (url === '/api/vector/query' ? { metadata: [] } : url === '/api/vector/list' ? (store.get(b.collectionId) || []) : (url === '/api/vector/insert' && store.set(b.collectionId, [...(store.get(b.collectionId) || []), ...b.items.map(i => i.hash)]), {})) };
};
const store = new Map();
const { getSettings } = await t.load('src/settings.js');
const { vectorSettings } = await t.load('src/vector-service.js');
const { initVectors } = await t.load('src/vectors.js');
const lore = await t.load('src/lore-entries.js');
const { addLore, loreList, removeLore } = await t.load('src/lore-entries-store.js');
const { renderLoreEntriesView, resetLoreView } = await t.load('src/ui-lore-entries.js');
const { Popup } = await t.load('../../../popup.js');
const bus = globalThis.__eventSource;
initVectors(); lore.initLoreEntries();
vectorSettings().enabled = true;

const settle = async (ms = 0) => { for (let i = 0; i < 6; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 6 + 1); } };
let view;
let nth = 0;
const openChat = async (id) => { globalThis.__ctx.chatId = id; globalThis.__ctx.chatMetadata = chats[id] ||= {}; await bus.emit('CHAT_CHANGED', id); await settle(); };
const chats = {};
const start = async (entries = []) => {
    d.activeElement?.blur?.();
    d.body.replaceChildren();
    resetLoreView();
    getSettings().loreEntries = {};
    hold = null;
    await openChat(`chat ${++nth}`);
    if (entries.length) await addLore('chat', entries);
    view = d.createElement('div');
    d.body.append(view);
    renderLoreEntriesView(view);
    await settle();
};
/** Something elsewhere changed what the page shows: a reply was sent, a text was read. */
const elsewhere = async () => { await bus.emit(lore.LORE_CHANGED_EVENT); await settle(300); };
const press = async (el) => { assert.ok(el, 'the button is there'); assert.ok(el.isConnected && !el.disabled, 'and can be pressed'); el.focus?.(); t.tap(el); await settle(); };
const btn = (text, root = view) => t.button(root, text);
const row = (title) => [...view.querySelectorAll('.snpc-lore-row')].find(r => r.querySelector('.snpc-lore-name')?.textContent === title);
const type = (el, words) => { el.focus(); el.value = words; t.fire(el, 'input'); };
const tryIt = () => view.querySelector('.snpc-lore-try input');
const once = () => { for (const s of ['.snpc-lore-status', '.snpc-lore-add', '.snpc-lore-list', '.snpc-lore-try', '.snpc-lore-settings']) assert.ok(view.querySelectorAll(s).length <= 1, `${s} once`); const ids = [...view.querySelectorAll('.snpc-lore-row')].map(r => r.dataset.id); assert.equal(new Set(ids).size, ids.length, 'every text once'); };
const FERRY = { title: 'The Ferry', text: 'The ferryman Aldous hides a pearl under the bench.' };
const MILL = { title: 'The Mill', text: 'The miller keeps a silver spoon in the lantern.' };

test('drawn again and again, everything is there once and its buttons act once', async () => {
    await start([FERRY, MILL]);
    for (let i = 0; i < 5; i++) { renderLoreEntriesView(view); await elsewhere(); }
    once();
    assert.equal(view.querySelectorAll('.snpc-lore-row').length, 2);
    let asked = 0;
    const was = Popup.show.confirm;
    Popup.show.confirm = async () => { asked++; return true; };
    await press(btn('Remove', row('The Ferry')));
    Popup.show.confirm = was;
    assert.equal(asked, 1);
    assert.deepEqual(loreList('chat').map(e => e.title), ['The Mill']);
    assert.equal(row('The Ferry'), undefined);
    assert.ok(row('The Mill'));
});

test('a text being typed keeps its words, its box and the caret while the page is told to redraw, and is all there after', async () => {
    await start([MILL]);
    await press(btn('Paste a text'));
    const box = view.querySelector('.snpc-lore-text');
    assert.equal(d.activeElement, box, 'ready to type in');
    type(box, 'A long story about a bell.');
    box.setSelectionRange(7, 7);
    await elsewhere();
    assert.equal(view.querySelector('.snpc-lore-text'), box);
    assert.equal(d.activeElement, box);
    assert.equal(box.selectionStart, 7);
    const title = view.querySelector('.snpc-lore-form input[type=text]');
    type(title, 'The Bell');
    await elsewhere();
    assert.equal(d.activeElement, title);
    title.blur();
    await settle(50);
    assert.notEqual(view.querySelector('.snpc-lore-text'), box, 'the waiting redraw came once the box was left');
    assert.equal(view.querySelector('.snpc-lore-text').value, 'A long story about a bell.');
    assert.equal(view.querySelector('.snpc-lore-form input[type=text]').value, 'The Bell');
    await press(btn('Add', view.querySelector('.snpc-lore-form')));
    assert.deepEqual(loreList('chat').map(e => [e.title, e.text]), [[MILL.title, MILL.text], ['The Bell', 'A long story about a bell.']]);
    once();
});

test('ticks and the place in a long lorebook list stay when something else redraws the page', async () => {
    await start();
    globalThis.__books = { Harbor: { entries: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, { uid: i, comment: `Entry ${i}`, content: `Text number ${i}.` }])) } };
    globalThis.__bookNames.splice(0, 9, 'Harbor');
    await press(btn('Pick from a lorebook'));
    const sel = view.querySelector('.snpc-lore-form select');
    sel.focus(); sel.value = 'Harbor'; t.fire(sel, 'change');
    await settle();
    const tick = (i) => [...view.querySelectorAll('.snpc-lore-pick')].find(l => l.querySelector('.snpc-lore-pick-name').textContent === `Entry ${i}`).querySelector('input');
    for (const i of [3, 31]) { tick(i).checked = true; t.fire(tick(i), 'change'); }
    view.querySelector('.snpc-lore-picks').scrollTop = 640;
    await elsewhere();
    assert.equal(view.querySelectorAll('.snpc-lore-pick').length, 40);
    assert.deepEqual([3, 31, 4].map(i => tick(i).checked), [true, true, false]);
    assert.equal(view.querySelector('.snpc-lore-picks').scrollTop, 640, 'the list does not jump to its top');
    await press(btn('Add 2'));
    assert.deepEqual(loreList('chat').map(e => e.link.uid), [3, 31]);
});

test('a text opened to read, and one being pasted, stay where they were scrolled to', async () => {
    await start([FERRY, MILL]);
    await press(btn('Read', row('The Ferry')));
    await press(btn('Read', row('The Mill')));
    row('The Mill').querySelector('pre').scrollTop = 90;
    await press(btn('Paste a text'));
    const box = view.querySelector('.snpc-lore-text');
    type(box, 'A bell.\n'.repeat(80));
    box.scrollTop = 333;
    box.blur();
    await elsewhere();
    assert.equal(row('The Mill').querySelector('pre').scrollTop, 90);
    assert.equal(row('The Ferry').querySelector('pre').scrollTop, 0);
    assert.equal(view.querySelector('.snpc-lore-text').scrollTop, 333);
});

test('a lorebook that opens late does not take the box you are typing in', async () => {
    await start([MILL]);
    let open;
    globalThis.__openBook = () => new Promise(r => { open = () => r({ entries: { 1: { uid: 1, comment: 'Pier', content: 'The pier.' } } }); });
    globalThis.__bookNames.splice(0, 9, 'Harbor');
    await press(btn('Pick from a lorebook'));
    const sel = view.querySelector('.snpc-lore-form select');
    sel.value = 'Harbor'; t.fire(sel, 'change');
    await settle();
    const box = tryIt();
    type(box, 'a silver sp');
    open(); await settle();
    globalThis.__openBook = null;
    assert.equal(tryIt(), box);
    assert.equal(d.activeElement, box);
    box.blur(); await settle(50);
    assert.equal(tryIt().value, 'a silver sp');
    assert.equal(view.querySelectorAll('.snpc-lore-pick').length, 1, 'and the book is there after');
});

test('Try it: an answer that comes after a redraw is shown, and does not take what is being typed next', async () => {
    await start([MILL]);
    await lore.makeLoreReady(); await settle();
    type(tryIt(), 'silver spoon lantern');
    let go; hold = new Promise(r => { go = r; });
    await press(btn('Try it'));
    renderLoreEntriesView(view);
    const box = tryIt();
    type(box, 'something else');
    go(); hold = null; await settle();
    assert.equal(tryIt(), box, 'the box is the same one');
    assert.equal(d.activeElement, box);
    assert.match(view.querySelector('.snpc-lore-try-out').textContent, /The Mill/);
    assert.equal(view.querySelector('.snpc-lore-try-out').textContent.split('The Mill').length, 2, 'once');
});

test('another chat: nothing of the last one stays on the page', async () => {
    await start([MILL]);
    const first = globalThis.__ctx.chatId;
    type(tryIt(), 'silver spoon lantern');
    await press(btn('Try it'));
    assert.match(view.querySelector('.snpc-lore-try-out').textContent, /The Mill/);
    await press(btn('Edit', row('The Mill')));
    type(row0().querySelector('textarea'), 'The miller keeps a golden spoon.');
    row0().querySelector('textarea').blur();
    await openChat('elsewhere');
    await addLore('chat', [FERRY]); await elsewhere();
    assert.ok(!/The Mill/.test(view.textContent), 'no row and no answer of the other chat');
    assert.ok(row('The Ferry'));
    assert.equal(view.querySelector('.snpc-lore-text').value, 'The miller keeps a golden spoon.', 'words typed there are kept, to add or to throw away');
    assert.equal(chats[first].worldkit_lore.entries[0].text, MILL.text, 'and the other chat is as it was');
    once();
});
const row0 = () => view.querySelector('.snpc-lore-row');

test('an answer for the chat that was open before is not shown in the next one', async () => {
    await start([MILL]);
    await lore.makeLoreReady(); await settle();
    type(tryIt(), 'silver spoon lantern');
    let go; hold = new Promise(r => { go = r; });
    await press(btn('Try it'));
    await openChat('elsewhere two');
    await addLore('chat', [FERRY]); await elsewhere();
    go(); hold = null; await settle();
    assert.ok(!/The Mill/.test(view.textContent));
    assert.equal(btn('Try it').disabled, false);
    type(tryIt(), 'the ferryman Aldous pearl');
    await press(btn('Try it'));
    assert.match(view.querySelector('.snpc-lore-try-out').textContent, /The Ferry/, 'and it can be asked again');
});

test('a text taken off the list is no longer named as what would be sent', async () => {
    await start([MILL, FERRY]);
    type(tryIt(), 'silver spoon lantern');
    await press(btn('Try it'));
    const was = Popup.show.confirm; Popup.show.confirm = async () => true;
    await press(btn('Remove', row('The Mill')));
    Popup.show.confirm = was;
    assert.ok(!/The Mill/.test(view.textContent));
});

test('"This chat only" is not turned into "Every chat" by a moment with no chat open', async () => {
    await start();
    await press(btn('Paste a text'));
    type(view.querySelector('.snpc-lore-text'), 'A bell.');
    view.querySelector('.snpc-lore-text').blur();
    globalThis.__ctx.chatId = undefined;
    globalThis.__ctx.chatMetadata = {};
    await bus.emit('CHAT_CHANGED', undefined); await settle(300);
    assert.equal(view.querySelector('.snpc-lore-add select').value, 'all', 'with no chat there is only every chat');
    await openChat('back again'); await elsewhere();
    assert.equal(view.querySelector('.snpc-lore-add select').value, 'chat');
    await press(btn('Add', view.querySelector('.snpc-lore-form')));
    assert.deepEqual([loreList('chat').length, loreList('all').length], [1, 0]);
});

test('a number being typed in the settings is not redrawn away, and counts once it is left', async () => {
    await start([MILL]);
    const field = () => view.querySelector('[data-setting="modules.lore.room"] input');
    const box = field();
    type(box, '7'); await elsewhere();
    type(box, '7500'); await elsewhere();
    assert.equal(field(), box);
    t.fire(box, 'change'); box.blur(); await settle(300);
    assert.equal(vectorSettings().modules.lore.room, 7500);
    assert.equal(field().value, '7500');
    once();
});

test('a redraw asked for in the middle of a press waits for it, so the press counts', async () => {
    await start([MILL]);
    const b = btn('Read', row('The Mill'));
    t.fire(b, 'pointerdown', { button: 0 });
    await bus.emit(lore.LORE_CHANGED_EVENT); await settle();
    assert.ok(b.isConnected);
    t.fire(b, 'pointerup', { button: 0 }); t.fire(b, 'click'); await settle(50);
    assert.ok(row('The Mill').querySelector('pre'));
});

test('left and opened again: no timers, frames or listeners are left, and nothing redraws a page that is gone', async () => {
    await start([MILL]);
    await settle(4000);
    const before = await baseline(t);
    const heard = () => Object.values(bus._L).reduce((n, l) => n + l.length, 0);
    const had = heard();
    for (let i = 0; i < 4; i++) { const v = d.createElement('div'); d.body.replaceChildren(v); renderLoreEntriesView(v); await settle(); v.remove(); }
    const gone = view; const html = gone.innerHTML;
    await elsewhere(); await settle(4000);
    assert.equal(gone.innerHTML, html);
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners, heard() - had], [0, 0, 0, 0, 0]);
});

test('on a phone the same, by touch', async () => {
    t.setDevice('phone');
    await start([MILL]);
    await press(btn('Paste a text'));
    type(view.querySelector('.snpc-lore-text'), FERRY.text);
    await elsewhere();
    await press(btn('Add', view.querySelector('.snpc-lore-form')));
    assert.equal(loreList('chat').length, 2);
    await removeLore('chat', loreList('chat')[0].id); await elsewhere();
    assert.equal(view.querySelectorAll('.snpc-lore-row').length, 1);
    once();
    t.setDevice('desktop');
});
