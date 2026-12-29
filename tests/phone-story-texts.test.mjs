import test from 'node:test';
import assert from 'node:assert/strict';
import { host, chat, context, bus, wait, put, reply, regenerate, swipeNew, swipeTo, deleteSwipe, carryOn, reload, freshChat } from './helpers/swipe-host.mjs';
import { planTexts, storyTextInstruction, isPlayer, normalizeStoryTexts, rewriteTexts, hasTag } from '../src/phone-story-texts-core.js';
import { chooseBridge, bridgeText } from '../src/phone-bridge.js';

/* Texts that the story model writes into its reply: finding them, and what becomes of them on the phone (the real reader on a stand-in SillyTavern). */

const CAST = ['Mira', 'Renji Abarai', 'Rukia'];
const sender = (n) => CAST.find(c => c.toLowerCase() === n.toLowerCase() || c.toLowerCase().split(' ').includes(n.toLowerCase())) || '';
const thread = (s, others, forMe) => (forMe ? s : /squad/i.test(others[0]) ? '#group:The Squad' : '');
const plan = (mes, x = {}) => planTexts(mes, { user: 'Robin Vale', sender, thread, ...x });
const short = (mes, x) => plan(mes, x).map(t => `${t.place} ${t.sender || t.from}: ${t.words}`);

/* ---- the format ---- */

for (const [what, mes, want] of [
    ['as asked for', '[TEXT Mira > Robin: Running late]', ['phone Mira: Running late']],
    ['in the middle of a paragraph', 'Your phone buzzes. [TEXT Mira > Robin: Hey] You look down.', ['phone Mira: Hey']],
    ['in bold', '**[TEXT Mira > Robin: Hey]**', ['phone Mira: Hey']],
    ['with an arrow', '[Text: Mira → Robin: Hey]', ['phone Mira: Hey']],
    ['from and to', '[TEXT from Mira to Robin: Hey]', ['phone Mira: Hey']],
    ['with the time in it', '[TEXT Mira > Robin, 8:42 PM: Hey]', ['phone Mira: Hey']],
    ['words outside the bracket', '[TEXT Mira > Robin] "Hey" She waits.', ['phone Mira: Hey']],
    ['the words in quotes', '[TEXT Mira > Robin: "Hey"]', ['phone Mira: Hey']],
    ['never closed', '[TEXT Mira > Robin: Hey\nThe rain goes on.', ['phone Mira: Hey']],
    ['two on lines, the first never closed', '[TEXT Mira > Robin: One\n[TEXT Mira > Robin: Two]', ['phone Mira: One', 'phone Mira: Two']],
    ['nobody named to', '[TEXT Mira: Hey]', ['phone Mira: Hey']],
    ['a photo in it', '[TEXT Mira > Robin: [photo: a cat] look!]', ['phone Mira: [photo: a cat] look!']],
    ['white square brackets', '⟦TEXT Mira > Robin: Hey⟧', ['phone Mira: Hey']],
    ['an emoji alone', '[TEXT Mira > Robin: 😊]', ['phone Mira: 😊']],
    ['the persona\'s full name', '[TEXT Mira > Robin Vale: Hey]', ['phone Mira: Hey']],
    ['to you', '[TEXT Mira > you: Hey]', ['phone Mira: Hey']],
    ['a first name', '[TEXT Renji > Robin: Yo]', ['phone Renji Abarai: Yo']],
    ['a group chat', '[TEXT Mira > The Squad: Movie?]', ['phone Mira: Movie?']],
    ['between two others', '[TEXT Renji > Rukia: Is Robin there?]', ['story Renji Abarai: Is Robin there?']],
    ['in your name', '[TEXT Robin > Mira: On my way]', ['story Robin: On my way']],
    ['somebody with no card', '[TEXT Mom > Robin: Call me]', ['story Mom: Call me']],
]) test(`the format, ${what}`, () => assert.deepEqual(short(mes), want));

test('the format is not looked for in code, thinking, comments or a tracker block', () => {
    for (const mes of ['```\n[TEXT Mira > Robin: x]\n```', '`[TEXT Mira > Robin: x]`', '<think>[TEXT Mira > Robin: x]</think>', '<!-- [TEXT Mira > Robin: x] -->',
        '<details><summary>INTERNAL STATES</summary><details><summary>a</summary>b</details>[TEXT Mira > Robin: x]</details>']) assert.deepEqual(short(mes), [], mes);
});

test('speaker markers, voice tags, sounds and the scene header are no texts', () => {
    for (const mes of ['⟦Mira⟧ "Text me later."', '[whisper]Mira[/whisper]', '[sfx:phone_buzz]', '📅 Monday, March 3 | 🕒 8:42 PM | 📍 Café', '[Mira] to [Robin]: hi', '[[Mira]] (The text was short.)']) assert.deepEqual(short(mes), [], mes);
});

test('a text in brackets is nobody speaking, whatever the marker brackets are', async () => {
    const { parseMarkedLines } = await import('../src/speaker-marker.js');
    assert.deepEqual(parseMarkedLines('⟦TEXT Mira > Robin: Hey⟧\n[[TEXT Mira > Robin: Hey]]'), []);
    assert.equal(parseMarkedLines('⟦Mira⟧ Hey')[0].speaker, 'Mira');
});

test('the same words twice are two texts, and each knows its place in the reply', () => {
    const mes = '[TEXT Mira > Robin: Hey]\n[TEXT Mira > Robin: Hey]';
    const [a, b] = plan(mes);
    assert.notEqual(a.key, b.key);
    assert.equal(mes.slice(b.start, b.end), '[TEXT Mira > Robin: Hey]');
    assert.equal(rewriteTexts(`Rain.\n\n${mes}\n\nMore rain.`, plan(`Rain.\n\n${mes}\n\nMore rain.`), () => ''), 'Rain.\n\nMore rain.');
});

/* ---- without the format ---- */

for (const [mes, words] of [
    ['**Text from Mira:** Running late', ['Running late']], ['Text from Mira: "Running late"', ['Running late']], ['*Text message from Mira:* *Running late*', ['Running late']],
    ['📱 **Mira:** Running late', ['Running late']], ['📱 Mira → Robin: Running late', ['Running late']], ['[New message from Mira: Running late]', ['Running late']],
    ['⟦Mira⟧ (text) "Running late"', ['Running late']], ['**Text from Mira:**\n> Running late\n> Sorry!', ['Running late', 'Sorry!']], ['Your phone buzzes.\n\n**Text from Mira:**\n\n"Running late"\n\nYou sigh.', ['Running late']],
]) test(`taken: ${JSON.stringify(mes)}`, () => { const got = plan(mes); assert.deepEqual(got.map(t => t.words), words); assert.ok(got.every(t => t.kind === 'guess' && t.sender === 'Mira')); assert.deepEqual(plan(mes, { guess: false }), []); });

for (const mes of [
    'Text from Mira: she would be late, and could Robin bring wine.', 'Text from Mira: "Late." She put the phone away.', 'Your phone buzzed with a text from Mira: "Running late."', 'The text from Mira was short.',
    'Mira texted you: "Running late."', '⟦Mira⟧ "Running late."', 'Message from Mira: "Running late."', '📱 **Mira:** Hey\n📱 **Robin:** Hey yourself', '**Text from Mom:** Call me', '**Text from Mira to Rukia:** Hey',
    "Renji's phone buzzed.\n\n**Text from Mira:** Hey", 'He checked his phone.\n\n**Text from Mira:** Hey', '**Text from Mira:**\n\nThe rain went on.', '**Mira:** Running late', '📱 The screen lit up: nothing.',
]) test(`left in the story: ${JSON.stringify(mes)}`, () => assert.deepEqual(plan(mes), []));

test('your name: whole, a part of it, or "you", but not a part a character has', () => {
    assert.ok(isPlayer('robin', 'Robin Vale') && isPlayer('You', 'Robin Vale') && !isPlayer('Mira', 'Robin Vale') && !isPlayer('', 'Robin'));
    assert.ok(!isPlayer('Vale', 'Robin Vale', () => true));
});

test('the instruction is short, shows the format it reads, and names the group chats', () => {
    const t = storyTextInstruction({ user: 'Robin', groups: ['The Squad'] });
    assert.ok(t.length < 620, `${t.length} characters`);
    assert.match(t, /\[TEXT Sender > Robin: /); assert.match(t, /The Squad/); assert.match(t, /Never write a text from Robin/);
    assert.deepEqual(normalizeStoryTexts(null), { on: true, guess: true }); assert.ok(hasTag(t) && !hasTag('⟦Mira⟧ hi'));
});

test('the phone\'s own prompt points at a text the story holds, and does not say it again', () => {
    const own = { who: 'char', name: 'Mira', text: 'Running late', ts: 1, inStory: true };
    const give = (messages) => chooseBridge({ bridge: { mode: 'always' }, contacts: [{ id: 'Mira', name: 'Mira', messages }] });
    assert.equal(give([own]).fire, false);
    const res = give([own, { who: 'user', name: 'Robin', text: 'No problem', ts: 2 }]);
    const text = bridgeText({ picks: res.picks, user: 'Robin' });
    assert.match(text, /in the story above/); assert.match(text, /Robin: No problem/);
    assert.match(bridgeText({ picks: give([{ ...own, inStory: false }]).picks, user: 'Robin' }), /Mira: Running late/);
});

/* ---- on the phone, through swipes and the rest ---- */

const settings = await import('../src/settings.js');
settings.initSettings();
Object.assign(settings.getSettings(), { enabled: true, categories: ['Town', 'Past'] });
const card = (id, name, category = 'Town') => ({ id, name, category, aliases: [], images: [], statusOverrides: {} });
settings.getSettings().characters = [card('id-mira', 'Mira'), card('id-renji', 'Renji'), card('id-k1', 'Kisuke', 'Town'), card('id-k2', 'Kisuke', 'Past')];
const { connectStoryTexts, moveStoryText, inStoryNow, storyWithoutTexts } = await import('../src/phone-story-texts.js');
const { tagFilterInterceptor } = await import('../src/tag-filter.js');

const phone = { threads: {}, unread: {}, storyTaken: {} };
let on = true; let guess = true; let rings = 0; let muted = [];
connectStoryTexts({
    on: () => on, guess: () => guess, settings: () => phone, reachable: (n) => !muted.includes(n), chatWith: (n) => n,
    groups: () => [{ id: '#group:The Squad', members: ['Mira', 'Renji'] }], shownAs: (n) => n, changed() {}, forget() {}, open() {},
    arrive: (texts, _chat, { quiet = false } = {}) => {
        for (const t of texts) {
            const th = phone.threads[t.thread] ||= [];
            th.push({ who: 'char', name: t.name, text: t.text, ts: (th.at(-1)?.ts || 0) + 10, story: t.story });
            if (!quiet) phone.unread[t.thread] = (phone.unread[t.thread] || 0) + 1;
        }
        if (!quiet) rings++;
    },
});
const settle = () => wait(4000);
const texts = (id = 'Mira') => (phone.threads[id] || []).map(m => m.text);
const answer = (text, id = 'Mira') => { const th = phone.threads[id]; th.push({ who: 'user', name: 'Robin', text, ts: th.at(-1).ts + 10 }); };
const T = (words, from = 'Mira', to = 'Robin') => `The rain goes on.\n\n[TEXT ${from} > ${to}: ${words}]`;
let nth = 0;
const check = (name, fn) => test(name, async () => {
    Object.assign(phone, { threads: {}, unread: {}, storyTaken: {} }); on = true; guess = true; rings = 0; muted = [];
    await freshChat(`texts ${++nth}`); put('Robin waits.', { user: true }); await fn();
});

for (const streaming of [false, true]) check(`a text arrives once the reply is complete, once (${streaming ? 'streaming' : 'not streaming'})`, async () => {
    const id = await reply(T('One'), { streaming }); await settle();
    assert.deepEqual(texts(), ['One']); assert.equal(phone.unread.Mira, 1); assert.equal(rings, 1);
    // Drawn again, read again, loaded again: still one.
    await bus.emit('CHARACTER_MESSAGE_RENDERED', id, 'normal'); await bus.emit('MESSAGE_UPDATED', id); await settle();
    await reload(); await bus.emit('MESSAGE_UPDATED', id); await settle();
    assert.deepEqual(texts(), ['One']); assert.equal(rings, 1);
    assert.match(chat.at(-1).mes, /\[TEXT Mira > Robin: One\]/, 'the saved reply keeps its words');
});

check('a text is not lost when the next reply is there before it was read (a group chat, a quick answer)', async () => {
    await reply(T('One')); await reply(T('Two', 'Renji')); await reply(T('Three')); await settle();
    assert.deepEqual([texts(), texts('Renji')], [['One', 'Three'], ['Two']]); assert.equal(rings, 3);
    // An old reply that never sent one still sends none when it is edited later.
    const old = await reply('Rain.'); await settle(); await reply('More rain.'); await settle();
    chat[old].mes = T('Late'); await bus.emit('MESSAGE_UPDATED', old); await settle();
    assert.deepEqual(texts(), ['One', 'Three']);
});

check('several texts, to a group and from two people, each to its own chat', async () => {
    await reply(`${T('A')}\n${T('B')}\n${T('Yo', 'Renji')}\n${T('All here?', 'Mira', 'The Squad')}\n${T('Psst', 'Renji', 'Mira')}\n${T('Mine', 'Robin', 'Mira')}`); await settle();
    assert.deepEqual(phone.threads, { Mira: phone.threads.Mira, Renji: phone.threads.Renji, '#group:The Squad': phone.threads['#group:The Squad'] });
    assert.deepEqual([texts(), texts('Renji'), texts('#group:The Squad')], [['A', 'B'], ['Yo'], ['All here?']]);
});

check('a new swipe takes the old text back, and swiping back brings it again, read or unread as it was', async () => {
    await reply(T('One')); await settle();
    await swipeNew(T('Two')); await settle();
    assert.deepEqual(texts(), ['Two']); assert.equal(phone.unread.Mira, 1);
    delete phone.unread.Mira;   // read
    await swipeTo(0); await settle();
    assert.deepEqual(texts(), ['One']); assert.equal(phone.unread.Mira, 1);
    await swipeTo(1); await settle();
    assert.deepEqual(texts(), ['Two']); assert.equal(phone.unread.Mira, undefined); assert.equal(rings, 2, 'a text that comes back does not ring again');
    await swipeNew('Nobody writes.'); await settle();
    assert.deepEqual(texts(), []);
});

check('a swipe that fails, or is stopped, puts the text back', async () => {
    await reply(T('One')); await settle();
    await swipeNew(T('Two'), { fail: true }); await settle();
    assert.deepEqual(texts(), ['One']); assert.equal(rings, 1);
});

check('a text that was answered stays with its answer, and is not doubled when its reply comes back', async () => {
    await reply(T('One')); await settle(); answer('On my way');
    await swipeNew(T('Two')); await settle();
    assert.deepEqual(texts(), ['One', 'On my way', 'Two']);
    assert.equal(inStoryNow(phone.threads.Mira[0]), false, 'the story does not hold it now, so the story model is told');
    await swipeTo(0); await settle();
    assert.deepEqual(texts(), ['One', 'On my way']); assert.equal(inStoryNow(phone.threads.Mira[0]), true);
});

check('regenerate and delete take it back', async () => {
    await reply(T('One')); await settle();
    await regenerate(T('Two')); await settle();
    assert.deepEqual(texts(), ['Two']);
    chat.pop(); await bus.emit('MESSAGE_DELETED', chat.length); await settle();
    assert.deepEqual(texts(), []); assert.equal(phone.unread.Mira, undefined);
});

check('deleting an earlier message leaves the text alone', async () => {
    await reply(T('One')); await settle(); await reply('Quiet.'); await settle();
    chat.splice(0, 1); await bus.emit('MESSAGE_DELETED', chat.length); await settle();
    assert.deepEqual(texts(), ['One']);
});

check('deleting a swipe takes its text, and the others keep theirs', async () => {
    await reply(T('One')); await settle(); await swipeNew(T('Two')); await settle();
    await deleteSwipe(0); await settle();
    assert.deepEqual(texts(), ['Two']);
    await swipeNew(T('Three')); await settle(); await swipeTo(0); await settle();
    assert.deepEqual(texts(), ['Two']);
});

check('an edit changes the words, adds a text or takes one away', async () => {
    const id = await reply(T('One')); await settle();
    const edit = async (mes) => { chat[id].mes = mes; chat[id].swipes[0] = mes; await bus.emit('MESSAGE_UPDATED', id); await settle(); };
    await edit(T('One!')); assert.deepEqual(texts(), ['One!']);
    await edit(`${T('One!')}\n${T('And two')}`); assert.deepEqual(texts(), ['One!', 'And two']);
    await edit('Nothing.'); assert.deepEqual(texts(), []);
    await edit(T('Back')); assert.deepEqual(texts(), ['Back']);
});

check('Continue adds the new text only', async () => {
    await reply(T('One')); await settle(); await carryOn(`\n${T('Two')}`); await settle();
    assert.deepEqual(texts(), ['One', 'Two']);
});

check('a text deleted on the phone stays deleted', async () => {
    const id = await reply(T('One')); await settle(); phone.threads.Mira.length = 0;
    await bus.emit('MESSAGE_UPDATED', id); await settle(); await reload(); await settle();
    assert.deepEqual(texts(), []);
});

check('put back in the story, it leaves the phone and stays in the story; moved again, it is back without a sound', async () => {
    const id = await reply('**Text from Mira:** Hey'); await settle();
    assert.deepEqual(texts(), ['Hey']);
    const key = phone.threads.Mira[0].story.key;
    moveStoryText(id, [key], 'story'); await bus.emit('MESSAGE_UPDATED', id); await settle();
    assert.deepEqual(texts(), []);
    moveStoryText(id, [key], 'phone'); await bus.emit('MESSAGE_UPDATED', id); await settle();
    assert.deepEqual(texts(), ['Hey']); assert.equal(rings, 1);
});

check('two of one name: with the faction it is that one, alone it stays in the story', async () => {
    await reply(T('Who?', 'Kisuke')); await settle(); assert.deepEqual(phone.threads, {});
    await reply(T('Now', 'Kisuke (Town)')); await settle();
    assert.deepEqual(texts('Kisuke (Town)'), ['Now']); assert.deepEqual(Object.keys(phone.threads), ['Kisuke (Town)']);
});

check('somebody the phone would not show keeps their text in the story', async () => {
    muted = ['Mira']; await reply(T('One')); await settle();
    assert.deepEqual(phone.threads, {});
});

check('replies from before are not searched', async () => {
    put(T('Old')); put('Robin nods.', { user: true }); await reply('Quiet.'); await settle();
    await bus.emit('MESSAGE_UPDATED', 1); await settle(); await reload(); await settle();
    assert.deepEqual(phone.threads, {});
});

check('off: nothing is asked for, read or kept with the message, and what was sent before still follows a swipe', async () => {
    const said = () => host.prompts.sillynpc_phone_story_texts?.value;
    await reply(T('One')); await settle(); assert.match(said(), /\[TEXT Sender > Robin/);
    on = false;
    await swipeNew(T('Two')); await settle();
    assert.equal(said(), ''); assert.deepEqual(texts(), []);
    await freshChat(`texts off ${nth}`); await reply(T('Three')); await settle();
    assert.deepEqual(texts(), []); assert.deepEqual(chat.at(-1).extra, {});
    const sent = structuredClone(chat); tagFilterInterceptor(sent);
    assert.match(sent.at(-1).mes, /Mira texted Robin: "Three"/); assert.match(chat.at(-1).mes, /\[TEXT/);
});

check('a background request is not told to write texts', async () => {
    await reply('Quiet.'); await bus.emit('GENERATION_STARTED', 'quiet', {}, false);
    assert.equal(host.prompts.sillynpc_phone_story_texts.value, '');
});

check('on the phone, the story is told without the texts that are there already or were for others', async () => {
    const id = await reply(`${T('One')}\n${T('Psst', 'Renji', 'Kisuke (Town)')}`); await settle();
    assert.equal(storyWithoutTexts(chat[id], ['Mira']).replace(/\s+/g, ' '), 'The rain goes on. The rain goes on.');
    assert.match(storyWithoutTexts(chat[id], ['Renji']), /Renji texted Kisuke \(Town\): "Psst"/);
});

check('another chat keeps the texts of this one', async () => {
    await reply(T('One')); await settle(); await freshChat('elsewhere'); await reply('Quiet.'); await settle();
    assert.deepEqual(texts(), ['One']);
});
