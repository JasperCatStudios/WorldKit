import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers } from './harness.mjs';
import { storyPage } from './story-page.mjs';

/*
 * Texts the story writes and the phone's notifications, on a whole page: the line in the reply, the phone's screens and the card, through
 * replies, swipes, edits, deletes, other chats, the phone put away or off, and several texts close together. On a computer and a phone.
 */
const cast = ['Mira', 'Dedue', 'Annette'].map(name => ({ id: `c-${name}`, name, category: 'Town', aliases: [], images: [], color: '#4a7bd0' }));
const p = await storyPage({ characters: cast, phone: { active: { Mira: true, Dedue: true } } });
const { t, d, settle, press, errors } = p;
const $id = (id) => d.getElementById(id);
const phone = p.phone;
const card = () => d.querySelector('.rph-notice');
const cardUp = () => Boolean(card()) && !card().hidden;
const says = () => (cardUp() ? card().textContent.replace(/\s+/g, ' ').trim() : '');
const lines = (id) => [...p.mes(id).querySelectorAll('.wk-ptext')];
const texts = (id = 'Mira') => (phone().threads[id] || []).map(m => m.text);
const layer = () => $id('rph-layer');
const home = async () => { if (layer().style.display === 'none') { $id('rph-btn').click(); await settle(300); } $id('rph-homebtn').click(); await settle(300); };
const app = async (id) => { await home(); $id('rph-roster-body').querySelector(`.rph-app[data-app="${id}"]`).click(); await settle(300); };
const badge = () => layer().querySelector('.rph-app[data-app="messages"] .rph-app-badge')?.textContent || '';
const T = (words, from = 'Mira') => `The rain goes on.\n\n[TEXT ${from} > You: ${words}]\n\nA cart rolls by.`;
/** Who answers a post is drawn by lot, so everybody says it. */
const anyone = (words) => cast.map(c => `> @${c.name}: ${words}`).join('\n');
let nth = 0;
const start = async (device = 'desktop') => {
    d.activeElement?.blur?.(); t.setDevice(device); p.look.focused = true;
    delete globalThis.__ctx.generateRawData;
    Object.assign(phone(), { buzz: { cfg: { when: 'manual', likes: false } }, threads: {}, unread: {}, storyTaken: {}, muted: {}, notify: true, noticeApps: { messages: true, buzz: true, spark: true } });
    await p.openChat(`rain ${++nth}`); await home(); await settle(20000);
    assert.equal(cardUp(), false, 'no card from before');
    errors.length = 0;
};
const once = () => {
    assert.ok(d.querySelectorAll('.rph-notice').length <= 1, 'one card'); assert.equal(d.querySelectorAll('.rph-sr[role=status]').length, card() ? 1 : 0, 'one line that reads it out');
    assert.equal(d.querySelectorAll('#rph-layer').length, 1, 'one phone'); assert.deepEqual(errors, []);
};

for (const device of ['desktop', 'phone']) {
    test(`${device}: a text in a reply is a line there, a text on the phone and one card, and the line opens the chat`, async () => {
        await start(device);
        const id = await p.reply(T('Running late'));
        assert.equal(lines(id).length, 1); assert.match(lines(id)[0].textContent, /Mira texted you/);
        assert.doesNotMatch(p.mes(id).textContent, /Running late/); assert.match(p.mes(id).textContent, /A cart rolls by/);
        assert.deepEqual(texts(), ['Running late']); assert.equal(badge(), '1');
        assert.match(says(), /Messages.*Mira.*Running late/);
        assert.ok(layer().contains(card()), 'on the phone, which is out');
        for (let i = 0; i < 4; i++) { p.drawChat(); await settle(200); }
        assert.equal(lines(id).length, 1, 'drawn again, still one line'); assert.deepEqual(texts(), ['Running late']);
        await press(lines(id)[0].querySelector('.wk-ptext-open'));
        assert.equal(phone().openChat, 'Mira'); assert.match($id('rph-stack').textContent, /Running late/);
        assert.equal(cardUp(), false, 'read, so the card goes'); assert.equal(phone().unread.Mira, undefined);
        once();
    });
}

test('the card: a press opens the chat, the cross only closes it, and by itself it goes after a while', async () => {
    await start();
    await p.reply(T('One')); await press(card().querySelector('.rph-notice-x'));
    assert.equal(cardUp(), false); assert.equal(phone().unread.Mira, 1, 'closed is not read');
    await p.reply(T('Two')); await press(card().querySelector('.rph-notice-main'));
    assert.equal(cardUp(), false); assert.equal(phone().openChat, 'Mira'); assert.equal(phone().phoneApp, 'chat');
    await home(); await p.reply(T('Three')); assert.ok(cardUp()); await settle(9000); assert.equal(cardUp(), false); assert.equal(phone().unread.Mira, 1);
    once();
});

test('with the phone put away the card is on the page, and a press brings the phone out at that chat', async () => {
    await start('phone');
    $id('rph-btn').click(); await settle(300); assert.equal(layer().style.display, 'none');
    await p.reply(T('Look outside'));
    assert.equal(card().parentElement, d.body); assert.ok(card().classList.contains('on-page'));
    await press(card().querySelector('.rph-notice-main'));
    assert.equal(layer().style.display, ''); assert.equal(phone().openChat, 'Mira');
    once();
});

test('a text in the chat being read shows there at once, with no card and no count', async () => {
    await start();
    await p.reply(T('One')); await press(lines(1)[0].querySelector('.wk-ptext-open'));
    await p.reply(T('Two'));
    assert.equal(cardUp(), false); assert.equal(phone().unread.Mira, undefined);
    assert.equal([...$id('rph-stack').querySelectorAll('.rph-msg')].filter(m => /Two/.test(m.textContent)).length, 1);
    once();
});

test('a swipe takes the text, its card, its count and its line back; swiped to again, the text returns with no new card', async () => {
    await start();
    const id = await p.reply(T('Running late')); assert.ok(cardUp());
    await p.swipeNew('Nobody writes tonight.');
    assert.deepEqual(texts(), []); assert.equal(cardUp(), false, 'the card of a text that is gone'); assert.equal(badge(), ''); assert.equal(lines(id).length, 0);
    await p.swipeTo(0);
    assert.deepEqual(texts(), ['Running late']); assert.equal(badge(), '1'); assert.equal(lines(id).length, 1); assert.equal(cardUp(), false, 'it is no news');
    await p.swipeTo(1); await p.swipeTo(0, { wait: false }); await p.swipeTo(1, { wait: false }); await p.swipeTo(0);
    assert.deepEqual(texts(), ['Running late'], 'swiped to and fro in a hurry'); assert.equal(phone().unread.Mira, 1);
    once();
});

test('the reply deleted while its text is open on the phone: the text and the card go, and the screen stays', async () => {
    await start();
    await p.reply(T('One')); await p.reply(T('Two'));
    await p.remove(); assert.deepEqual(texts(), ['One']); assert.equal(badge(), '1');
    await press(lines(1)[0].querySelector('.wk-ptext-open'));
    await p.remove(); await p.remove();
    assert.deepEqual(texts(), []); assert.equal(phone().phoneApp, 'chat'); assert.doesNotMatch($id('rph-stack').textContent, /One/);
    once();
});

test('an earlier text still waits when the swipe takes back a newer one from the same person', async () => {
    await start();
    await p.reply(T('One')); await p.reply(T('Two')); assert.match(says(), /2 new/);
    await p.swipeNew('Nobody writes tonight.');
    assert.deepEqual(texts(), ['One']); assert.equal(phone().unread.Mira, 1);
    assert.doesNotMatch(says(), /Two|2 new/, 'the card never tells of a text that is gone');
    once();
});

test('an edit changes the words on the phone, in the line\'s chat and in the card', async () => {
    await start();
    const id = await p.reply(T('Runing late'));
    await p.edit(id, T('Running late'));
    assert.deepEqual(texts(), ['Running late']); assert.equal(phone().unread.Mira, 1); assert.equal(lines(id).length, 1);
    assert.doesNotMatch(says(), /Runing/, 'the card has the words of now');
    await p.edit(id, 'Only rain.'); assert.deepEqual(texts(), []); assert.equal(lines(id).length, 0); assert.equal(cardUp(), false);
    once();
});

test('the arrow puts the text back in the story and the button sends it to the phone again, quietly', async () => {
    await start();
    const id = await p.reply(T('Running late'));
    await press(lines(id)[0].querySelector('.wk-ptext-btn')); await settle();
    assert.deepEqual(texts(), []); assert.match(p.mes(id).textContent, /Running late/); assert.equal(cardUp(), false); assert.equal(badge(), '');
    assert.equal(lines(id).length, 1);
    await press(lines(id)[0].querySelector('.wk-ptext-btn')); await settle();
    assert.deepEqual(texts(), ['Running late']); assert.doesNotMatch(p.mes(id).textContent, /Running late/); assert.equal(cardUp(), false); assert.equal(phone().unread.Mira, undefined);
    assert.equal(lines(id).length, 1);
    once();
});

test('several texts close together: one card at a time, none lost, each line in its reply', async () => {
    await start();
    await p.reply(T('One'), { wait: false }); await p.reply(T('Two', 'Dedue'), { wait: false }); await p.reply(`${T('Three')}\n\n[TEXT Mira > You: Four]`);
    await settle(3000);
    assert.deepEqual(texts('Mira'), ['One', 'Three', 'Four']); assert.deepEqual(texts('Dedue'), ['Two']);
    for (const id of [1, 3, 5]) assert.equal(lines(id).length, id === 5 ? 2 : 1, `the line of reply ${id}`);
    once();
    const seen = new Set(); for (let i = 0; i < 40 && cardUp(); i++) { seen.add(says()); once(); await settle(500); }
    assert.equal(cardUp(), false, 'the cards end');
    const unread = Object.values(phone().unread).reduce((a, n) => a + n, 0);
    assert.equal(unread, texts('Mira').length + texts('Dedue').length); await home(); assert.equal(badge(), String(unread));
});

test('another chat while a card is up and one half typed: the words stay with the phone, and coming back doubles nothing', async () => {
    await start();
    const first = p.ctx.chatId;
    const id = await p.reply(T('Running late'));
    await press(lines(id)[0].querySelector('.wk-ptext-open'));
    const box = layer().querySelector('#rph-input'); p.type(box, 'On my w'); box.setSelectionRange(3, 3);
    await p.reply(T('Hello?', 'Dedue'));
    assert.equal(box.isConnected && box.value, 'On my w'); assert.equal(d.activeElement, box); assert.equal(box.selectionStart, 3);
    await p.openChat(`rain ${++nth}`); await p.openChat(first);
    assert.deepEqual(texts(), ['Running late']); assert.deepEqual(texts('Dedue'), ['Hello?']); assert.equal(lines(id).length, 1); assert.equal(lines(id + 2).length, 1);
    once();
});

test('the phone off, or its switches off: no card and nothing taken from the story, and on again it works', async () => {
    await start();
    const sw = $id('rph-notify'); sw.checked = false; t.fire(sw, 'change'); await p.reply(T('One')); assert.equal(cardUp(), false); assert.equal(badge(), '1');
    sw.checked = true; t.fire(sw, 'change'); await p.reply(T('Two')); assert.ok(cardUp());
    layer().querySelector('.rph-power').click(); await settle(500); assert.equal(cardUp(), false, 'switched off, the card goes');
    const id = await p.reply(T('Three')); assert.deepEqual(texts(), ['One', 'Two']); assert.match(p.mes(id).textContent, /Three/);
    $id('rph-off-on').click(); await settle(500);
    const next = await p.reply(T('Four')); assert.ok(texts().includes('Four')); assert.equal(lines(next).length, 1); assert.ok(cardUp());
    once();
});

test('the card waits while the page is not looked at, and goes once it is', async () => {
    await start();
    p.look.focused = false; t.window.dispatchEvent(new t.window.Event('blur'));
    await p.reply(T('One')); await settle(60000); assert.ok(cardUp(), 'still there');
    p.look.focused = true; t.window.dispatchEvent(new t.window.Event('focus')); await settle(9000);
    assert.equal(cardUp(), false); once();
});

test('Accept pressed while another text lands, and a message being edited: neither is lost', async () => {
    await start('phone');
    await p.reply(T('Tea?')); phone().threads.Mira[0].invite = { kind: 'activity', id: 'tea', label: 'Tea Time', icon: 'fa-mug-hot', place: { id: 'courtyard', name: 'Courtyard' }, state: 'open' };
    await press(lines(1)[0].querySelector('.wk-ptext-open'));
    const no = $id('rph-stack').querySelector('.rph-inv-no'); let moved = 0;
    const seen = new t.window.MutationObserver((l) => { moved += l.filter(x => [...x.removedNodes].some(n => n.contains(no))).length; }); seen.observe($id('rph-stack'), { childList: true });
    t.fire(no, 'pointerdown', { pointerType: 'touch' }); await p.reply(T('Or coffee?'));
    seen.takeRecords(); assert.equal(moved, 0, 'the button is not taken off the page under the finger');
    t.fire(no, 'pointerup', { pointerType: 'touch' }); t.fire(no, 'click'); await settle(); seen.disconnect();
    assert.equal(phone().threads.Mira[0].invite.state === 'open', false, 'the press counted'); assert.match($id('rph-stack').textContent, /Or coffee\?/);
    const bubble = [...$id('rph-stack').querySelectorAll('.rph-msg')].find(m => /Or coffee/.test(m.textContent));
    bubble.querySelector('.rph-edit-btn').click(); await settle(300);
    const box = () => $id('rph-stack').querySelector('.rph-edit-in'); p.type(box(), 'Or cocoa'); box().setSelectionRange(3, 3);
    await p.reply(T('Hello?')); await p.reply(T('Psst', 'Dedue'));
    assert.equal(box().value, 'Or cocoa'); assert.equal(d.activeElement, box()); assert.equal(box().selectionStart, 3); assert.equal($id('rph-stack').querySelectorAll('.rph-edit-in').length, 1);
    once();
});

test('Buzz tells of a reply to your post with one card, which opens that post; seen there, no card comes', async () => {
    await start(); phone().onlineShare = 100;
    const answers = []; let hold = null;
    globalThis.__ctx.generateRawData = async () => { if (hold) await hold; return answers.shift() || ''; }; globalThis.__ctx.extractMessageFromData = (r) => r;
    await app('buzz'); $id('rph-roster-body').querySelector('.rph-buzz-write').click(); await settle(300);
    p.type($id('rph-buzz-draft'), 'Soup is ready.'); let go; hold = new Promise(r => { go = r; });
    answers.push(anyone('Save me a bowl.'));
    $id('rph-roster-body').querySelector('.rph-buzz-send').click(); await settle(500);
    await home(); go(); hold = null; await settle(2000);
    assert.match(says(), /Buzz.*replied to your post/); assert.notEqual(layer().querySelector('.rph-app[data-app="buzz"] .rph-app-badge'), null, 'the mark on Buzz'); once();
    await press(card().querySelector('.rph-notice-main')); assert.equal(phone().phoneApp, 'buzz');
    assert.match($id('rph-roster-body').textContent, /Save me a bowl/); assert.equal(cardUp(), false);
    answers.push(anyone('More, please.')); p.type($id('rph-buzz-reply'), 'Of course'); $id('rph-roster-body').querySelector('.rph-buzz-replysend').click(); await settle(3000);
    assert.match($id('rph-roster-body').textContent, /More, please/); assert.equal(cardUp(), false, 'it is being looked at');
    await p.reply(T('Running late')); assert.match(says(), /Messages.*Mira/, 'a text while in Buzz'); await press(card().querySelector('.rph-notice-main')); assert.equal(phone().openChat, 'Mira');
    await press($id('rph-contacts')); await home(); assert.equal(layer().querySelector('.rph-app-badge'), null, 'all seen');
    once();
});

test('a Buzz card does not outlive its chat', async () => {
    await start(); phone().onlineShare = 100;
    const answers = [anyone('Save me a bowl.')]; let go; const hold = new Promise(r => { go = r; });
    globalThis.__ctx.generateRawData = async () => { await hold; return answers.shift() || ''; };
    await app('buzz'); $id('rph-roster-body').querySelector('.rph-buzz-write').click(); await settle(300); p.type($id('rph-buzz-draft'), 'Soup.');
    $id('rph-roster-body').querySelector('.rph-buzz-send').click(); await settle(300); await home(); go(); await settle(1500); assert.ok(cardUp());
    await p.openChat(`rain ${++nth}`); assert.equal(cardUp(), false); once();
});

test('a text and its card come and go many times: nothing is left running', async () => {
    await start(); await p.reply(T('One')); await settle(20000);
    const before = await baseline(t);
    for (let i = 0; i < 4; i++) { await p.reply(T(`Text ${i}`)); await p.swipeNew('Rain.'); await p.swipeTo(0); $id('rph-btn').click(); await settle(300); $id('rph-btn').click(); await settle(20000); }
    const left = await leftovers(t, before);
    assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
    once();
});
