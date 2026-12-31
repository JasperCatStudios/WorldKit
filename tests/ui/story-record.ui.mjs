import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * Cognition's Story record tab while other things redraw it: a scene being written elsewhere, a reply being read, another chat. Nothing
 * twice, nothing typed or ticked lost, the caret stays, and the buttons act on what is there now. The whole Cognition page is drawn.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const F = await t.load('src/cognition-sofar.js');
const K = await t.load('src/cognition-sofar-core.js');
const { addRecord } = await t.load('src/cognition-store-core.js');
const { renderCognitionView } = await t.load('src/ui-cognition.js');
const { Popup } = await t.load('../../../popup.js');
const bus = globalThis.__eventSource;
C.initCognition(); F.initCognitionSoFar();
const S = getSettings();
Object.assign(S, { enabled: true, cognitionStoryProfileId: 'p1' });
S.characters = [{ id: 'c-osw', name: 'Oswin' }, { id: 'c-mar', name: 'Maribel' }];
Object.assign(C.cognitionSettings(), { enabled: true });
Object.assign(C.cognitionSettings().soFar, { on: true, leaveOut: true, keepTokens: 2000, partTokens: 1000, budgetTokens: 4000 });

/** What the stand-in model says, once let go. */
let answer = null;
let say = 'Oswin gave Maribel the iron ring at the mill. Rain fell. '.concat('Maribel mended the wheel while Oswin counted the lanterns along the road. '.repeat(4));
globalThis.__ctx.ConnectionManagerRequestService = { getProfile: () => ({ id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' }), async sendRequest() { if (answer) await answer; return { content: say }; } };
globalThis.__ctx.extensionSettings.connectionManager = { profiles: [{ id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' }] };
globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });

const settle = async (ms = 0) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 1); } };
const TEXTS = ['Oswin took a room at the inn. Maribel paid for the night.', 'Maribel mended the wheel. Oswin gave the brass ring to Maribel at the mill. Rain fell.', 'They crossed the river in a storm.'];
const chats = {};
function makeChat(id, texts = TEXTS) {
    const chat = Array.from({ length: 72 }, (_, i) => ({ name: i % 2 ? 'You' : 'Oswin', is_user: i % 2 === 1, is_system: false, mes: i === 14 ? 'Oswin pressed the iron ring into the hand of Maribel at the mill.' : `Message number ${i} went by.${i >= 40 ? ' And the river ran on and on.'.repeat(24) : ''}`, send_date: new Date(17e11 + i * 6e4).toISOString(), extra: {} }));
    chats[id] = { chat, meta: {} };
}
const openChat = async (id) => { if (!chats[id]) makeChat(id); Object.assign(globalThis.__ctx, { chatId: id, chat: chats[id].chat, chatMetadata: chats[id].meta }); await bus.emit('CHAT_CHANGED', id); await settle(400); };
let view, panel;
let nth = 0;
const ids = {};
function write(texts = TEXTS) {
    const store = C.cognitionStore();
    const { chat } = globalThis.__ctx;
    texts.forEach((text, p) => { const n = Array.from({ length: 10 }, (_, k) => p * 10 + k); ids[p] = K.addPart(store.soFar, { ids: n, keys: n.map(i => K.messageKey(chat[i])), prints: n.map(i => K.messagePrint(chat[i])), date: `Monday, March ${p + 2}, 1182`, text }).id; });
    addRecord(store, 'memory', { id: 'm1', holder: 'c-osw', title: 'The brass ring', summary: 'Oswin gave Maribel the brass ring', source: { type: 'chat', messageId: 14, swipeId: 0, sendDate: chat[14].send_date } });
    C.saveCognitionStore();
}
/** Until the stand-in model has written all that was asked. */
const written = async () => { for (let i = 0; i < 60 && F.soFarWriting(); i++) await settle(3000); assert.ok(!F.soFarWriting(), 'it is done'); await settle(1200); };
const start = async () => {
    d.activeElement?.blur?.();
    d.body.replaceChildren();
    answer = null;
    F.stopSoFar(); await written();
    await openChat(`record ${++nth}`);
    write();
    panel = d.createElement('div'); panel.className = 'sillynpc-tab-panel';
    view = d.createElement('div');
    panel.append(view); d.body.append(panel);
    renderCognitionView(view);
    await press([...view.querySelectorAll('.snpc-cog-tabs button')].find(b => /Story record/.test(b.textContent)));
};
const rec = () => view.querySelector('.snpc-rec');
const btn = (text, root = rec()) => t.button(root, text);
const card = (p) => rec().querySelector(`[data-scene="${ids[p]}"]`);
const press = async (el) => { assert.ok(el, 'the button is there'); assert.ok(el.isConnected && !el.disabled, 'and can be pressed'); el.focus?.(); t.tap(el); await settle(); };
const sentence = (p, words) => [...card(p).querySelectorAll('.snpc-rec-sentence')].find(b => b.textContent.includes(words));
const type = (el, words) => { el.focus(); el.value = words; t.fire(el, 'input'); };
/** A reply was read, somewhere else: Cognition says it changed. */
const elsewhere = async () => { C.addByHand('memory', { holder: 'c-mar', title: 'The bell', summary: 'Maribel heard a bell' }); await settle(1200); };
const once = () => { assert.equal(view.querySelectorAll('.snpc-rec').length, 1); assert.equal(view.querySelectorAll('.snpc-cog-tabs').length, 1); assert.equal(rec().querySelectorAll('.snpc-rec-scene').length, new Set([...rec().querySelectorAll('.snpc-rec-scene')].map(c => c.dataset.scene)).size); assert.ok(rec().querySelectorAll('.snpc-rec-box').length <= 1); assert.ok(rec().querySelectorAll('.snpc-rec-undo').length <= 1); };

test('drawn again and again, every scene is there once and an open one stays open', async () => {
    await start();
    await press(card(1).querySelector('.snpc-rec-head'));
    for (let i = 0; i < 4; i++) { await elsewhere(); renderCognitionView(view); }
    once();
    assert.equal(rec().querySelectorAll('.snpc-rec-scene').length, 3);
    assert.ok(card(1).classList.contains('is-open'));
    await press(btn('Read the messages'));
    await elsewhere();
    assert.equal(rec().querySelectorAll('.snpc-rec-messages').length, 1);
});

test('a fix being typed keeps its box and caret through a redraw, is saved once, and what else is offered keeps its ticks and words', async () => {
    await start();
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(sentence(1, 'brass ring'));
    const box = rec().querySelector('.snpc-rec-write');
    assert.equal(d.activeElement, box);
    type(box, 'Oswin gave the iron ring to Maribel at the mill.');
    box.setSelectionRange(5, 5);
    await elsewhere();
    assert.equal(rec().querySelector('.snpc-rec-write'), box);
    assert.equal(box.selectionStart, 5);
    box.blur(); await settle(400);
    assert.equal(rec().querySelector('.snpc-rec-write').value, 'Oswin gave the iron ring to Maribel at the mill.');
    await press(btn('Save the fix'));
    assert.match(F.soFarScenes()[1].text, /^Maribel mended the wheel\. Oswin gave the iron ring to Maribel at the mill\. Rain fell\.$/);
    const link = () => rec().querySelector('.snpc-rec-link');
    assert.ok(link(), 'the memory is offered');
    await press(btn('Change the wording', link()));
    type(link().querySelector('textarea'), 'The iron ring');
    link().querySelector('textarea').blur();
    await elsewhere();
    assert.equal(link().querySelector('textarea').value, 'The iron ring');
    const tick = link().querySelector('input'); tick.checked = false; t.fire(tick, 'change');
    await elsewhere();
    assert.equal(link().querySelector('input').checked, false);
    once();
    await press(btn('Undo the fix'));
    assert.match(F.soFarScenes()[1].text, /brass ring/);
});

test('the search box keeps what is typed, and its place, while a catch-up ends', async () => {
    await start();
    let go; answer = new Promise(r => { go = r; });
    await press(btn(/Catch up/));
    const find = () => rec().querySelector('input[type=search]');
    const box = find();
    type(box, 'river');
    assert.equal(rec().querySelectorAll('.snpc-rec-scene').length, 1);
    go(); answer = null; await written();
    assert.equal(find(), box, 'the box was not swapped');
    assert.equal(d.activeElement, box);
    box.blur(); await settle(400);
    assert.equal(find().value, 'river');
    once();
});

test('a scene written again does not take the fix being typed in another one', async () => {
    await start();
    let go; answer = new Promise(r => { go = r; });
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(btn('Write this again from the messages', card(1)));
    await press(card(0).querySelector('.snpc-rec-head'));
    await press(sentence(0, 'paid for'));
    const box = rec().querySelector('.snpc-rec-write');
    type(box, 'Maribel paid for two nights.');
    go(); answer = null; await written();
    assert.equal(rec().querySelector('.snpc-rec-write'), box);
    assert.equal(d.activeElement, box);
    await press(btn('Save the fix'));
    assert.match(F.soFarScenes()[0].text, /two nights/);
    // The new words of the other scene are not lost either.
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(btn('See the new words', card(1)));
    assert.match(rec().querySelector('.snpc-rec-write').value, /iron ring/);
    await press(btn('Use the new one'));
    assert.match(F.soFarScenes()[1].text, /iron ring/);
    once();
});

test('a scene written again while it is still open shows the new words next to the old', async () => {
    await start();
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(btn('Write this again from the messages', card(1)));
    await written();
    assert.match(rec().querySelector('.snpc-rec-write').value, /iron ring/);
    await press(btn('Keep the old one'));
    assert.match(F.soFarScenes()[1].text, /brass ring/);
});

test('another chat: its own scenes only, no open fix, no undo of the last one, and what was running there says nothing here', async () => {
    await start();
    const first = globalThis.__ctx.chatId;
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(sentence(1, 'Rain'));
    type(rec().querySelector('.snpc-rec-write'), 'Snow fell.');
    await press(btn('Save the fix'));
    await press(btn('Done') || btn('Leave them all'));
    assert.ok(rec().querySelector('.snpc-rec-undo'));
    let go; answer = new Promise(r => { go = r; });
    await press(btn('Write this again from the messages', card(1)));
    await openChat('other record');
    write(['A bell rang in the tower.']);
    await bus.emit(C.COGNITION_CHANGED_EVENT); await settle(1200);
    go(); answer = null; await written();
    assert.deepEqual([...rec().querySelectorAll('.snpc-rec-scene')].length, 1);
    assert.equal(rec().querySelector('.snpc-rec-box'), null);
    assert.equal(rec().querySelector('.snpc-rec-undo'), null);
    assert.ok(!/again|ring to Maribel/.test(rec().textContent));
    once();
    await openChat(first);
    assert.match(F.soFarScenes()[1].text, /Snow fell/);
});

test('a fix still open when the chat is changed cannot be saved into the next one', async () => {
    await start();
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(sentence(1, 'Rain'));
    const box = rec().querySelector('.snpc-rec-write');
    type(box, 'Snow fell.');
    const save = btn('Save the fix');
    await openChat('third record'); write(['A bell rang.']);
    save.click(); await settle(1200);
    assert.deepEqual(F.soFarScenes().map(s => s.text), ['A bell rang.']);
});

test('a scene taken out asks once, and undo brings it back', async () => {
    await start();
    await press(card(2).querySelector('.snpc-rec-head'));
    await elsewhere();
    let asked = 0; const was = Popup.show.confirm; Popup.show.confirm = async () => { asked++; return true; };
    await press(btn('Take this scene out'));
    Popup.show.confirm = was;
    assert.equal(asked, 1);
    assert.equal(F.soFarScenes().length, 2);
    await elsewhere();
    await press(btn('Undo'));
    assert.equal(F.soFarScenes().length, 3);
    once();
});

test('the page keeps its scroll and the picked scene through a redraw', async () => {
    await start();
    const jump = rec().querySelector('select');
    jump.value = ids[2]; t.fire(jump, 'change'); await settle();
    assert.ok(card(2).classList.contains('is-open'));
    await press(btn('Read the messages'));
    panel.scrollTop = 512;
    rec().querySelector('.snpc-rec-messages').scrollTop = 77;
    t.fire(rec().querySelector('.snpc-rec-messages'), 'scroll');
    await elsewhere();
    assert.equal(panel.scrollTop, 512);
    assert.equal(rec().querySelector('.snpc-rec-messages').scrollTop, 77, 'the messages stay where they were read to');
});

test('left: no timers, frames or listeners stay, and a page that is gone is not drawn', async () => {
    await start();
    await settle(12000);
    const before = await baseline(t);
    const heard = () => Object.values(bus._L).reduce((n, l) => n + l.length, 0);
    const had = heard();
    for (let i = 0; i < 4; i++) { const v = d.createElement('div'); d.body.replaceChildren(v); renderCognitionView(v); await settle(); v.remove(); }
    await elsewhere(); await settle(12000);
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
    // A settings box that is gone stops listening at the next change, so there can be fewer.
    assert.ok(heard() <= had, 'no listener more for every opening');
});

test('on a phone the same, by touch, and no keyboard comes up over what was not read yet', async () => {
    t.setDevice('phone');
    await start();
    await press(card(1).querySelector('.snpc-rec-head'));
    await press(sentence(1, 'brass ring'));
    const box = rec().querySelector('.snpc-rec-write');
    assert.notEqual(d.activeElement, box);
    type(box, 'Oswin gave the iron ring to Maribel at the mill.');
    await elsewhere();
    await press(btn('Save the fix'));
    assert.match(F.soFarScenes()[1].text, /iron ring/);
    once();
    t.setDevice('desktop');
});

/* ---- the timeline, the readout and the macro (Jessica, Dec 31) ---------------------------------------------- */

const { promptSteps } = await t.load('src/tag-filter.js');
/** A reply goes out: the record is set, and the prompt's copy of the chat goes through the steps. */
const reply = async () => { F.applySoFar(); const copy = globalThis.__ctx.chat.filter(m => !m.is_system).map(m => ({ ...m })); for (const step of promptSteps) step(copy); await settle(400); return copy; };

test('the record is sent as a timeline, and the readout says what the last reply sent', async () => {
    await start();
    const copy = await reply();
    const sent = globalThis.__prompts.worldkit_story_so_far;
    assert.match(sent, /^\[THE STORY SO FAR, one entry per scene/);
    assert.match(sent, /\n\n• Date: Monday, March 2, 1182\n {2}Who: Oswin, Maribel\n {2}What happened: Oswin took a room at the inn\./);
    assert.match(sent, /\n\n• Date: Monday, March 4, 1182\n {2}What happened: They crossed the river in a storm\.$/, 'nobody named, no Who line');
    assert.equal(sent.split('\n\n').length, 4, 'the heading and one entry for each of the three scenes');
    assert.equal(copy.length, 42, 'the thirty messages in the record are left out');
    renderCognitionView(view); await settle();
    const usage = rec().querySelector('.snpc-rec-usage');
    assert.match(usage.textContent, /Last reply: 42 messages sent word for word \(about [\d,]+ tokens\), 30 older ones left out, and the record took about \d+ tokens/);
    assert.match(usage.textContent, /Full scenes: 3 entries/);
    globalThis.__popups = [];
    try {
        await press(btn('See what is sent', usage));
        assert.equal(globalThis.__popups.length, 1);
        assert.equal(globalThis.__popups[0].content.textContent, F.soFarPreview());
        await globalThis.__popups[0].completeCancelled();
    } finally { delete globalThis.__popups; }
    once();
});

/** The record's settings as they are now: each read makes them anew, so a change goes on the newest. */
const so = () => C.cognitionSettings().soFar;

test('macro only sends the record where {{cognition_record}} is, and still leaves the old messages out', async () => {
    await start();
    so().where = 'macro';
    try {
        const copy = await reply();
        assert.ok(!globalThis.__prompts.worldkit_story_so_far, 'nothing is put in the prompt by itself');
        assert.equal(copy.length, 42);
        assert.match(F.soFarPreview(), /What happened: Maribel mended the wheel/);
        renderCognitionView(view); await settle();
        assert.match(rec().querySelector('.snpc-rec-usage').textContent, /only where \{\{cognition_record\}\} is/);
    } finally { so().where = 'start'; }
});

test('with hiding on, what the record covers is hidden in the chat, shown again when its scene goes, and what you hid stays hidden', async () => {
    await start();
    const { chat, chatMetadata } = globalThis.__ctx;
    chat[50].is_system = true;
    try {
        assert.deepEqual(await F.syncHidden(), { hid: 0, showed: 0 }, 'off: nothing is hidden');
        so().hide = true;
        assert.deepEqual(await F.syncHidden(), { hid: 30, showed: 0 });
        assert.equal(chat.slice(0, 30).every(m => m.is_system), true);
        assert.equal(chat.slice(30, 50).some(m => m.is_system), false);
        assert.equal(chatMetadata.worldkit_record_hidden.length, 30);
        F.removeSoFarPart(ids[0]);
        await F.syncHidden();
        assert.equal(chat.slice(0, 10).some(m => m.is_system), false, 'its messages are shown again');
        assert.equal(chat.slice(10, 30).every(m => m.is_system), true);
        so().hide = false;
        await F.syncHidden();
        assert.equal(chat.slice(0, 50).some(m => m.is_system), false, 'off again: all of them are shown');
        assert.equal(chat[50].is_system, true, 'the one you hid yourself stays hidden');
    } finally { so().hide = false; chat[50].is_system = false; await F.syncHidden(); }
});

test('the newest messages kept whole can be counted in messages', async () => {
    await start();
    Object.assign(so(), { keepBy: 'messages', keepMessages: 60 });
    try {
        assert.equal(F.soFarStatus().due, 0, 'the newest sixty stay whole, and the twelve before them are in the record already');
        so().keepMessages = 20;
        assert.ok(F.soFarStatus().due >= 1, 'with twenty, more is due to be written');
    } finally { Object.assign(so(), { keepBy: 'tokens', keepMessages: 40 }); }
});
