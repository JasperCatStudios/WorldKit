import test from 'node:test';
import assert from 'node:assert/strict';
import { bus, context, host, put } from './helpers/swipe-host.mjs';

/*
 * Spark's own file (modules/phone/spark.js) and the real result injection, from an invitation to the prompt of the story. The phone
 * around Spark, the page and the model are stand-ins, and so are the people.
 */
const { getSettings } = await import('../src/settings.js');
const { initResultInjection } = await import('../src/result-runtime.js');
const { feedSparkDates } = await import('../src/phone-spark.js');
const { createSpark } = await import('../modules/phone/spark.js');
getSettings().enabled = true;
initResultInjection();

const kept = {}; const answers = []; const asked = []; const toasts = [];
const flags = { muted: new Set(), adults: new Set(['Mira', 'Bo']) };
const deps = {
    settings: () => kept, save() {}, chatId: () => context.chatId, player: () => 'Ann', meAdult: () => true, dead: () => new Set(),
    people: () => ['Mira', 'Bo', 'Lys'], adult: (n) => flags.adults.has(n), muted: (n) => flags.muted.has(n), setMuted: (n) => flags.muted.add(n), online: () => true, storyMs: () => null,
    friends: () => new Set(), foes: () => new Set(), card: () => '', story: () => '', knows: async () => '', persona: () => '', lang: () => 'English',
    phoneBusy: () => false, aiReady: () => true, callAI: async (_s, u) => { asked.push(u); return answers.shift() ?? ''; }, on: () => true, looking: () => true, news() {}, changed() {}, hydrate() {},
    photos: () => [], portrait: () => '', home: () => '', faction: () => '', myGallery: () => [], places: async () => [], imgTag: () => '', esc: (s) => String(s), toast: (_k, t) => toasts.push(t), feedStory: feedSparkDates,
};
const spark = createSpark(deps);
const on = {}; const draft = { value: '' };
const body = { dataset: {}, isConnected: true, contains: () => false, querySelector: (q) => (q === '#rph-spk-draft' ? draft : null), addEventListener: (e, f) => { on[e] ??= f; }, innerHTML: '' };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const press = async (what) => {
    const tag = [...body.innerHTML.matchAll(/<button[^>]*>/g)].map(m => m[0]).find(t => t.includes(`data-do="${what}"`)); assert.ok(tag, `${what} is there`);
    const dataset = Object.fromEntries([...tag.matchAll(/data-(\w+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    const b = { dataset, disabled: false, closest: () => b }; on.click({ target: b, stopPropagation() {}, preventDefault() {} }); await settle();
};
const write = async (words, reply) => { answers.push(reply); on.input({ target: { id: 'rph-spk-draft', value: words } }); await press('send'); };
/** A new story reply: what of Spark is in its prompt. */
const reply = async (type = 'normal') => { await bus.emit('GENERATION_STARTED', type, {}, false); return host.prompts.sillynpc_spark_result?.value || ''; };
const next = async () => { const t = await reply(); put('The story goes on.'); return t; };
const thread = (...list) => list.map(([who, text], i) => ({ who, text, ts: 1000 + i, sc: null }));
const chatWith = async (list, name = 'Mira') => { context.chatId = `chat-${Math.random()}`; kept.spark ??= undefined; spark.render(body); kept.spark.chats[context.chatId] = { people: { [name]: { me: 'like', them: 'like', kind: 'serious', match: 5, thread: list, ts: 5, unread: 0, gone: false, ask: false, req: false } }, day: '', today: 0, lastAt: Date.now() }; spark.open({ names: [name] }); await settle(); };

test('an invitation from an old chat: a card, one press, no words and no request, and the story hears of it once', async () => {
    await chatWith(thread(['them', '[serious | The Pier | 6:00 PM]'], ['me', 'Fine, I will come.'], ['them', 'Be on time.']));
    assert.doesNotMatch(body.innerHTML, /\[serious/); assert.match(body.innerHTML, /Mira asked you out/); assert.match(body.innerHTML, /rph-spk-open/, 'the question is also by the message box');
    const n = asked.length; await press('dateyes');
    assert.equal(asked.length, n); assert.match(body.innerHTML, /You have a date with Mira/); assert.match(body.innerHTML, /hears of it with its next reply/); assert.doesNotMatch(body.innerHTML, /data-do="tell"|rph-spk-open/);
    const t = await reply(); assert.match(t, /Ann and Mira matched.*a serious date, at The Pier, 6:00 PM/); assert.match(t, /do not skip ahead/); assert.match(body.innerHTML, /The story knows about it/);
    assert.equal(await reply('regenerate'), t, 'the same turn again carries the same'); put('The story goes on.');
    assert.equal(await next(), '');
    answers.push('A pity.'); await press('calloff'); assert.match(asked.at(-1), /agreed, then called off/); assert.match(body.innerHTML, /This date is off/);
    assert.match(await next(), /is called off/); assert.equal(await next(), '');
});

test('a yes in the player\'s own words, judged with the reply, and undone', async () => {
    await chatWith([]);
    await write('Hello.', 'Come out with me.\n[serious | The Pier | 6:00 PM]'); assert.match(body.innerHTML, /data-do="dateyes"/);
    const n = asked.length; await write('Will there be food?', 'Of course.'); assert.match(body.innerHTML, /rph-spk-open/, 'a question leaves it open'); assert.match(asked.at(-1), /PLAYER YES/);
    await write('I would not miss it.', 'Good.\n[PLAYER YES]'); assert.equal(asked.length, n + 2, 'no request of its own');
    assert.match(body.innerHTML, /Counted as a yes from what you wrote/); await press('undo'); assert.match(body.innerHTML, /Mira asked you out/); assert.equal(await next(), '', 'taken back in time');
    await write('No, sorry.', 'Hm.\n[PLAYER NO]'); assert.match(body.innerHTML, /Counted as a no/); assert.equal(await next(), '');
});

test('another plan is a new card, and the same one again is none', async () => {
    await chatWith([]);
    await write('Hello.', '[DATE serious | The Pier | 6:00 PM]'); await write('Hm.', 'Well?\n[DATE serious | The Pier | 6:00 PM]'); assert.equal(body.innerHTML.match(/class="rph-spk-date /g).length, 1);
    await write('Yes, but later.', 'Eight, then.\n[PLAYER YES]\n[DATE serious | The Pier | 8:00 PM]'); assert.match(body.innerHTML, /data-do="dateyes"/, 'the new plan waits for an answer');
    answers.push('Good.'); await press('dateyes'); assert.match(await next(), /8:00 PM/);
    await write('I am ill.', 'Rest.\n[DATE OFF]'); assert.match(body.innerHTML, /Called off, going by what was said/); assert.match(await next(), /called off/);
});

test('the switch off, another chat, and somebody no longer ticked as an adult', async () => {
    spark.render(body); kept.spark.cfg = { ...kept.spark.cfg, toStory: false };
    await chatWith([]); await write('Hello.', '[DATE friends | The Pier | noon]'); answers.push('Good.'); await press('dateyes'); assert.equal(await next(), '');
    await press('tell'); assert.match(toasts.at(-1), /know about your date/); const home = context.chatId;
    context.chatId = 'elsewhere'; spark.chatChanged(); assert.equal(await next(), '');
    context.chatId = home; flags.adults.delete('Mira'); assert.equal(await next(), '');
    flags.adults.add('Mira'); assert.match(await next(), /as friends/); assert.equal(await next(), '');
    kept.spark.cfg = { ...kept.spark.cfg, toStory: true };
});

test('a date agreed after a reply goes along when that reply is swiped or written again', async () => {
    await chatWith([]); put('Something happens.'); assert.equal(await reply(), ''); put('A first try.');
    await write('Hello.', '[DATE serious | The Pier | 6:00 PM]'); answers.push('Good.'); await press('dateyes');
    const t = await reply('swipe'); assert.match(t, /at The Pier/); assert.equal(await reply('swipe'), t); assert.equal(await next(), '', 'and not again with the next one');
});
