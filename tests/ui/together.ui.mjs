import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers } from './harness.mjs';
import { storyPage } from './story-page.mjs';

/*
 * The windows against each other, on a whole page: the Cognition menu, a character's Memories page and Buzz each open while replies and texts
 * land, swipes take entries back, and the chat, the character or the persona changes. What is typed, picked and scrolled stays; nothing is
 * drawn twice, and nothing keeps running once a window has closed. On a computer and a phone.
 */
const cast = ['Mira', 'Dedue', 'Annette'].map(name => ({ id: `c-${name}`, name, category: 'Town', aliases: [], images: [], color: '#4a7bd0' }));
let answer = {};
const p = await storyPage({ characters: cast, phone: { active: { Mira: true, Dedue: true, Annette: true } }, model: () => JSON.stringify(answer) });
const { t, d, settle, press, type, errors, bus } = p;
const { addRecord, beginRead, noteAdded, revertRead } = await t.load('src/cognition-store-core.js');
const C = p.cognition;
const phone = p.phone;
const [mira, dedue] = ['c-Mira', 'c-Dedue'];
const $id = (id) => d.getElementById(id);
const layer = () => $id('rph-layer');
const buzzBody = () => $id('rph-roster-body');
const card = () => d.querySelector('.rph-notice');
const cardUp = () => Boolean(card()) && !card().hidden;
const T = (words, from = 'Mira') => `The rain goes on.\n\n[TEXT ${from} > You: ${words}]`;
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, key: `${n}:0`, sendDate: p.ctx.chat[n].send_date });
/** What reading a reply keeps: something that happened, a memory of it and a view. */
const readScene = (n, place, holder = mira, date = `May ${n + 1}, 2026`) => { while (p.ctx.chat.length <= n) p.put('Rain.', p.ctx.chat.length % 2 === 0); C.changeCognition((s) => {
    const read = beginRead(s, { key: `${n}:0`, pass: 'light', messageId: n, swipeId: 0, sendDate: p.ctx.chat[n].send_date });
    const ev = addRecord(s, 'event', { summary: `Supper at ${place}`, participants: [mira, dedue], place, date, source: src(n) }); noteAdded(read, 'event', ev.id);
    const m = addRecord(s, 'memory', { holder, title: `At ${place}`, summary: `Remembers ${place}`, event_id: ev.id, place, date, source: src(n) }); noteAdded(read, 'memory', m.id);
}); };
const takeBack = (n) => C.changeCognition(s => revertRead(s, `${n}:0`));
let nth = 0; let menu = null;
const start = async (device = 'desktop') => {
    d.activeElement?.blur?.(); answer = {}; while (globalThis.__popups.length) await p.closeMenu();
    p.getSettings().characters = cast.map(c => ({ ...c }));
    globalThis.__ctx.user_avatar = undefined;
    t.setDevice(device);
    Object.assign(phone(), { threads: {}, unread: {}, storyTaken: {}, muted: {}, saved: {}, buzz: null });
    await p.openChat(`inn ${++nth}`);
    readScene(1, 'Lantern Inn'); readScene(3, 'River Road');
    if (layer().style.display === 'none') $id('rph-btn').click();
    $id('rph-homebtn').click(); await settle(20000);
    errors.length = 0;
};
const all = (sel, root = menu) => [...root.querySelectorAll(sel)];
const by = (sel, words, root = menu) => all(sel, root).find(x => x.textContent.includes(words));
const calm = () => {
    assert.deepEqual(errors, []);
    assert.ok(d.querySelectorAll('.rph-notice').length <= 1, 'one card'); assert.equal(d.querySelectorAll('#rph-layer').length, 1, 'one phone');
    assert.ok(globalThis.__popups.length <= 1, 'one menu');
    if (!globalThis.__popups.length) return;
    for (const s of ['.snpc-cog-top', '.snpc-cog-who', '.snpc-cog-spine', '.snpc-cog-page', '.snpc-mem-lead', '.snpc-mem-days', '.sillynpc-editor-sticky']) assert.ok(all(s).length <= 1, `${s} once`);
};
const openMinds = async () => { menu = await p.openMenu({ tab: 'cognition' }); };
const openMemories = async (who = mira) => { menu = await p.openMenu({ tab: 'characters', charId: who }); await press(by('.sillynpc-charview-tab', 'Memories')); };
const scenes = () => all('.snpc-cog-scene').map(b => b.querySelector('b').textContent);
const sceneOn = () => menu.querySelector('.snpc-cog-scene.is-on b')?.textContent;
const app = async (id) => { $id('rph-homebtn').click(); await settle(300); buzzBody().querySelector(`.rph-app[data-app="${id}"]`).click(); await settle(300); };
const post = (id, by2, text) => ({ id, by: by2, text, pic: '', picText: '', ts: Date.now(), sc: null, chat: p.ctx.chatId, mine: '', reactions: {}, replies: [] });

/* ---- the Cognition menu ---- */

for (const device of ['desktop', 'phone']) {
    test(`${device}: a text and a reply land while the Cognition menu is open: the scene, the open entry and the search stay`, async () => {
        await start(device); await openMinds();
        await press(by('.snpc-cog-scene', 'Lantern Inn')); await press(by('.snpc-cog-entry-head', 'At Lantern Inn'));
        assert.equal(all('.snpc-cog-page .snpc-cog-card-title').length, 1);
        const box = menu.querySelector('.snpc-cog-tools input'); type(box, 'at'); await settle(500);
        const now = () => menu.querySelector('.snpc-cog-tools input'); now().setSelectionRange(1, 1);
        menu.querySelector('.snpc-cog-spine').scrollTop = 40;
        await p.reply(T('Where are you?')); readScene(5, 'Old Mill'); await settle(2000);
        assert.equal(now().value, 'at'); assert.equal(d.activeElement, now(), 'the cursor stays'); assert.equal(now().selectionStart, 1);
        now().blur(); await settle(1000);
        assert.ok(scenes().includes('Old Mill'), 'the new scene is in the list'); assert.equal(sceneOn(), 'Lantern Inn');
        assert.equal(all('.snpc-cog-page .snpc-cog-card-title').length, 1, 'the entry is still open'); assert.equal(menu.querySelector('.snpc-cog-spine').scrollTop, 40);
        assert.deepEqual(phone().threads.Mira.map(m => m.text), ['Where are you?']); assert.ok(cardUp());
        calm();
    });
}

test('a form open in the menu outlives replies read behind it, and saves once', async () => {
    await start(); await openMinds();
    await press(t.button(menu.querySelector('.snpc-cog-who'), 'Change')); await press(by('.snpc-cog-tile, .snpc-cog-person', 'Mira'));
    await press(t.button(menu.querySelector('.snpc-cog-who'), 'Add')); await press(t.button(menu.querySelector('.snpc-cog-add'), 'A memory'));
    const title = () => menu.querySelector('.snpc-cog-editing input.text_pole');
    type(title(), 'The bell'); readScene(5, 'Old Mill'); await settle(2000); assert.equal(title().value, 'The bell');
    title().blur(); await settle(1500); readScene(7, 'Bell Tower'); await settle(2000);
    assert.equal(all('.snpc-cog-editing').length, 1, 'one form, also with the cursor elsewhere'); assert.equal(title().value, 'The bell');
    await press(all('.snpc-cog-formbar button').find(b => b.textContent === 'Add')); await settle();
    assert.equal(C.cognitionStore().memories.filter(m => m.title === 'The bell').length, 1); assert.equal(all('.snpc-cog-editing').length, 0);
    calm();
});

test('a swipe takes back the scene that is open: the menu goes to the newest one left, and back again when it is read anew', async () => {
    await start(); readScene(5, 'Old Mill'); await openMinds();
    await press(by('.snpc-cog-scene', 'Old Mill')); await press(by('.snpc-cog-entry-head', 'At Old Mill'));
    takeBack(5); await settle(2000);
    assert.ok(!scenes().includes('Old Mill')); assert.equal(sceneOn(), 'River Road'); assert.ok(!menu.querySelector('.snpc-cog-page').textContent.includes('Old Mill'));
    readScene(5, 'Old Mill'); await settle(2000); assert.ok(scenes().includes('Old Mill'));
    await p.remove(); assert.ok(!scenes().includes('Old Mill'), 'the reply deleted'); assert.equal(scenes().length, 2);
    calm();
});

test('ten updates close together draw one page each time and leave no timer', async () => {
    await start(); await openMinds(); const before = await baseline(t);
    for (let i = 0; i < 10; i++) { readScene(5 + i * 2, `Place ${i}`); if (i % 3 === 0) void bus.emit('sillynpc-phone-refresh'); t.advance(30); }
    await settle(3000);
    assert.equal(scenes().filter(x => x.startsWith('Place')).length, 10); calm();
    const left = await leftovers(t, before); assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
});

test('another chat with the menu open shows that chat, and nothing of the last one is saved into it', async () => {
    await start(); const first = p.ctx.chatId; await openMinds();
    await press(by('.snpc-cog-scene', 'Lantern Inn'));
    await p.openChat(`empty ${nth}`); await settle(2000);
    assert.deepEqual(scenes(), []); assert.equal(C.cognitionStore().memories.length, 0);
    await p.openChat(first); await settle(2000); assert.equal(C.cognitionStore().memories.length, 2); assert.equal(scenes().length, 2); calm();
});

test('another persona: the menu says who is you now', async () => {
    await start(); C.changeCognition(s => { addRecord(s, 'moment', { from: mira, to: C.currentPlayerId(), text: 'Mira thanked You', source: src(3) }); });
    await openMinds(); await press(by('.snpc-cog-seg button', 'Characters'));
    const you = () => all('.snpc-cog-spine .snpc-cog-person').filter(b => /Your character/.test(b.textContent)).length;
    const was = menu.querySelector('.snpc-cog-spine').textContent; assert.equal(you(), 1);
    globalThis.__ctx.user_avatar = 'other.png'; await bus.emit('PERSONA_CHANGED', 'other.png'); await settle(2000);
    const live = menu.querySelector('.snpc-cog-spine').textContent; const { renderCognitionView } = await t.load('src/ui-cognition.js');
    renderCognitionView($id('sillynpc-cognition-view')); await settle(300);
    assert.equal(live, menu.querySelector('.snpc-cog-spine').textContent, 'as it is when drawn anew'); assert.ok(was); calm();
});

test('the settings behind the gear: Change Bonds keeps what was pressed, and the panel stays open through a reply', async () => {
    await start('phone'); await openMinds(); await press(menu.querySelector('.snpc-cog-top-btn.is-gear'));
    const gear = () => menu.querySelector('.snpc-cog-gear'); assert.equal(gear().open, true);
    const box = () => gear().querySelector('[data-setting="activityBonds"] input'); const tick = box(); const was = tick.checked;
    tick.checked = !was; t.fire(tick, 'change'); assert.equal(C.cognitionSettings().activityBonds, !was);
    await p.reply(T('Hello')); readScene(5, 'Old Mill'); await settle(2000);
    assert.equal(box(), tick, 'the same switch'); assert.equal(tick.checked, !was); assert.equal(gear().open, true);
    await press(menu.querySelector('.snpc-cog-top-btn.is-reading')); assert.equal(gear().open, false); readScene(7, 'Bell Tower'); await settle(2000);
    assert.equal(all('.snpc-cog-overview').length, 1, 'the book panel, once'); C.cognitionSettings().activityBonds = was; calm();
});

for (const device of ['desktop', 'phone']) {
    test(`${device}: one reply that holds a text and is read: its line, its tracker, the menu and the card, and a swipe takes all of it back`, async () => {
        await start(device); await openMinds();
        answer = { events: [{ summary: 'Mira and Dedue rowed across', participants: ['Mira', 'Dedue'], place: 'Far Shore' }], memories: [{ holder: 'Mira', title: 'The crossing', summary: 'Mira rowed across with Dedue' }] };
        const id = await p.reply(`Mira and Dedue row across.\n\n[TEXT Mira > You: We made it]`); await settle(12000);
        const sec = () => p.mes(id).querySelectorAll('.snpc-cog-section');
        assert.equal(sec().length, 1, 'one tracker'); assert.match(sec()[0].textContent, /The crossing/); assert.equal(p.mes(id).querySelectorAll('.wk-ptext').length, 1);
        assert.ok(C.cognitionStore().memories.some(m => m.title === 'The crossing')); assert.match(menu.querySelector('.snpc-cog-spine').textContent, /Far Shore/);
        for (let i = 0; i < 3; i++) { p.drawChat(); await settle(300); } assert.equal(sec().length, 1); assert.equal(p.mes(id).querySelectorAll('.wk-ptext').length, 1);
        answer = {}; await p.swipeNew('Nobody rows today.'); await settle(12000);
        assert.ok(!C.cognitionStore().memories.some(m => m.title === 'The crossing')); assert.doesNotMatch(menu.querySelector('.snpc-cog-spine').textContent, /Far Shore/);
        assert.equal(p.mes(id).querySelectorAll('.wk-ptext').length, 0); assert.deepEqual(phone().threads.Mira || [], []); assert.equal(cardUp(), false);
        await p.swipeTo(0); await settle(12000);
        assert.equal(C.cognitionStore().memories.filter(m => m.title === 'The crossing').length, 1); assert.equal(sec().length, 1); assert.deepEqual(phone().threads.Mira.map(m => m.text), ['We made it']);
        calm();
    });
}

test('Stop while recall works: it shows once, goes when pressed or done, and leaves nothing, with the menu open and the chat changing', async () => {
    const { holdStop } = await t.load('src/recall-stop.js');
    const stop = d.createElement('div'); stop.id = 'mes_stop'; stop.style.display = 'none'; d.body.append(stop);
    await start(); await openMinds(); const before = await baseline(t); const listening = () => (bus._L.GENERATION_STOPPED || []).length; const had = listening();
    let stopped = 0;
    const end = holdStop(() => { stopped++; }); assert.equal(stop.style.display, 'flex'); assert.equal(d.body.dataset.generating, 'true');
    readScene(5, 'Old Mill'); await settle(2000); assert.equal(stop.style.display, 'flex', 'still there while other things land');
    await bus.emit('GENERATION_STOPPED'); await bus.emit('GENERATION_STOPPED'); assert.equal(stopped, 1); assert.equal(stop.style.display, 'none'); assert.equal(d.body.dataset.generating, undefined);
    end(); assert.equal(listening(), had);
    const other = holdStop(() => { stopped++; }); await p.openChat(`inn ${++nth}`); other(); other(); assert.equal(stop.style.display, 'none'); assert.equal(stopped, 1); assert.equal(listening(), had);
    const left = await leftovers(t, before); assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
    stop.remove(); calm();
});

/* ---- the Memories page ---- */

test('the Memories page follows a reply and a swipe, on the day it was on, with its place kept', async () => {
    await start(); await openMemories();
    const days = () => all('.snpc-mem-day').map(b => b.textContent);
    assert.equal(days().length, 3); await press(by('.snpc-mem-day', 'May 2'));
    menu.querySelector('.snpc-mem-days').scrollLeft = 30;
    await p.reply(T('Hello')); readScene(5, 'Old Mill'); await settle(2000);
    assert.equal(days().length, 4); assert.match(menu.querySelector('.snpc-mem-day.is-on').textContent, /May 2/); assert.equal(menu.querySelector('.snpc-mem-days').scrollLeft, 30);
    takeBack(1); await settle(2000);
    assert.equal(days().length, 3); assert.doesNotMatch(menu.querySelector('.snpc-mem').textContent, /Lantern Inn/);
    calm();
});

test('backstory half written stays through a text, a reply and another chat, and is saved on the card it was for', async () => {
    await start('phone'); await openMemories();
    await press(by('.snpc-mem-day', 'Before the story')); await press(t.button(menu, 'Add a memory'));
    const box = () => menu.querySelector('.snpc-mem-form textarea'); type(box(), 'Mira once kept be'); box().setSelectionRange(4, 4);
    await p.reply(T('Hello')); readScene(5, 'Old Mill'); await settle(2000);
    assert.equal(d.activeElement, box()); assert.equal(box().selectionStart, 4);
    box().blur(); await p.openChat(`inn ${++nth}`); await settle(1000);
    assert.equal(box().value, 'Mira once kept be'); type(box(), 'Mira once kept bees.');
    await press(t.button(menu.querySelector('.snpc-mem-form'), 'Save'));
    const of = (id) => (p.getSettings().characters.find(c => c.id === id).backstory || []).map(x => x.text);
    assert.deepEqual(of(mira), ['Mira once kept bees.']); assert.deepEqual(of(dedue), []);
    assert.match(menu.querySelector('.snpc-mem-lead').textContent, new RegExp(p.ctx.chatId), 'the page is the open chat\'s again');
    calm();
});

test('another persona with the Memories page or the menu open: the page says who is played now', async () => {
    await start();
    p.getSettings().characters.push({ id: 'c-You', name: 'You', category: '', aliases: [], images: [], isPersona: true });
    await openMemories('c-You'); assert.match(menu.querySelector('.snpc-mem').textContent, /You play You/);
    p.getSettings().characters.at(-1).isPersona = false; p.getSettings().characters.at(-1).name = 'Robin';
    globalThis.__ctx.user_avatar = 'other.png'; await bus.emit('PERSONA_CHANGED', 'other.png'); await settle(2000);
    assert.doesNotMatch(menu.querySelector('.snpc-mem').textContent, /You play/, 'the Memories page');
    calm();
});

test('from a memory to its scene and back, with replies in between', async () => {
    await start(); await openMemories(); await press(by('.snpc-mem-day', 'May 2'));
    await press(t.button(menu, 'Open this scene in Cognition')); await settle();
    assert.equal(sceneOn(), 'Lantern Inn'); assert.match(menu.querySelector('.snpc-cog-who').textContent, /Mira/);
    readScene(5, 'Old Mill'); await settle(2000); assert.equal(sceneOn(), 'Lantern Inn');
    await press(menu.querySelector('.sillynpc-tab[data-tab="characters"]')); calm();
    await p.manage.openManagePopup({ tab: 'characters', charId: dedue }); await settle();
    await press(by('.sillynpc-charview-tab', 'Memories')); assert.match(menu.querySelector('.snpc-mem-lead').textContent, /Dedue/); assert.equal(globalThis.__popups.length, 1);
    calm();
});

/* ---- Buzz ---- */

for (const device of ['desktop', 'phone']) {
    test(`${device}: Buzz open while texts and posts land: the search, the draft and the place stay, and the press lands`, async () => {
        await start(device); await app('buzz');
        phone().buzz.posts = [post('p1', 'Dedue', 'Soup tonight.')]; await bus.emit('sillynpc-phone-refresh'); await settle(300);
        await press(buzzBody().querySelector('.rph-buzz-findtop'));
        const find = () => $id('rph-buzz-find'); type(find(), 'mi'); find().setSelectionRange(1, 1);
        const row = (n) => all('.rph-buzz-folkrow', buzzBody()).find(r => r.textContent.includes(n));
        assert.ok(row('Dedue').hidden && !row('Mira').hidden);
        await p.reply(T('Hello')); phone().buzz.posts.unshift(post('p2', 'Annette', 'Rain again.')); await bus.emit('sillynpc-phone-refresh'); await settle(300);
        assert.equal(find().value, 'mi'); assert.equal(d.activeElement, find()); assert.equal(find().selectionStart, 1); assert.ok(row('Dedue').hidden);
        await press(row('Mira').querySelector('.rph-buzz-fol')); assert.equal(phone().buzz.follow.Mira, true); assert.equal(row('Mira').querySelector('.rph-buzz-fol').textContent, 'Following');
        assert.ok(row('Dedue').hidden, 'the search still holds'); assert.equal(all('.rph-buzz-folkrow', buzzBody()).length, 3);
        await press($id('rph-contacts')); await press(buzzBody().querySelector('.rph-buzz-write')); type($id('rph-buzz-draft'), 'Half a po');
        $id('rph-roster').scrollTop = 50; await p.reply(T('Still there?')); phone().buzz.posts.unshift(post('p3', 'Mira', 'New bread.')); await bus.emit('sillynpc-phone-refresh'); await settle(300);
        assert.equal($id('rph-buzz-draft').value, 'Half a po'); assert.equal($id('rph-roster').scrollTop, 50); assert.equal(all('.rph-buzz-compose', buzzBody()).length, 1);
        calm();
    });
}

test('a finger down on a Buzz button while a post lands: the button is still there when it lifts', async () => {
    await start('phone'); await app('buzz');
    phone().buzz.posts = [post('p1', 'Dedue', 'Soup tonight.')]; await bus.emit('sillynpc-phone-refresh'); await settle(300);
    const b = buzzBody().querySelector('.rph-buzz-react'); t.fire(b, 'pointerdown', { pointerType: 'touch' });
    phone().buzz.posts.unshift(post('p2', 'Annette', 'Rain again.')); await bus.emit('sillynpc-phone-refresh'); await settle(300);
    assert.ok(b.isConnected, 'not redrawn under the finger'); t.fire(b, 'pointerup', { pointerType: 'touch' }); t.fire(b, 'click'); await settle(500);
    assert.equal(all('.rph-buzz-reactbar', buzzBody()).length, 1, 'the press worked'); assert.match(buzzBody().textContent, /Rain again/, 'and the post is there now');
    calm();
});

test('Buzz open while the chat changes: its home page, the other chat\'s posts, and each draft with its own chat', async () => {
    await start(); const first = p.ctx.chatId; await app('buzz');
    phone().buzz.posts = [post('p1', 'Dedue', 'Soup tonight.')]; await press(buzzBody().querySelector('.rph-buzz-write')); type($id('rph-buzz-draft'), 'For the first');
    await p.openChat(`inn ${++nth}`); assert.doesNotMatch(buzzBody().textContent, /Soup tonight|For the first/);
    await p.openChat(first); assert.match(buzzBody().textContent, /Soup tonight/); assert.match(buzzBody().textContent, /For the first/);
    calm();
});

test('all of them open, then all closed: nothing is left running', async () => {
    await start(); let before;
    for (let i = 0; i < 3; i++) {
        // The first round also sets up what WorldKit makes once and keeps.
        if (i === 1) before = await baseline(t);
        await app('buzz'); await openMinds(); readScene(5 + 2 * i, `Place ${i}`); await p.reply(T(`Text ${i}`)); await p.closeMenu();
        await openMemories(); readScene(30 + i, `Mill ${i}`); await p.closeMenu();
        readScene(40 + i, `Late ${i}`); await settle(1000); calm();
    }
    $id('rph-btn').click(); await settle(20000);
    const left = await leftovers(t, before); assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
    assert.equal(d.querySelectorAll('dialog').length, 0);
});
