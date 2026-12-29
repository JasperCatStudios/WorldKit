import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { bus, chat, context, freshChat, host, put, wait } from './helpers/swipe-host.mjs';
import { wordsOf } from '../src/cognition-search-core.js';
import { normalizeBuzz, replyPrompt, postPrompt, storyShare, REPLY_STORY } from '../src/phone-buzz-core.js';
import { normalizeSpark, personFor, chatState, say, askDate, answerDate, unmatch, chatPrompt, storyNews, newsTold } from '../src/phone-spark-core.js';
import { vectorizeTargets, vectorizeDecision, normalizeVectorSettings, moduleActive, sparkScope, sparkScopeParts, VECTOR_DEFAULTS } from '../src/vector-core.js';
import { sparkMessages, sparkEntries, sparkItems, buzzPostText, SPARK_SHOWN } from '../src/phone-social-recall-core.js';

/*
 * Buzz posts and Spark chats in Vectors: who may be told what, that nothing is told twice, and that what is gone is forgotten. The real
 * vectors.js runs on the stand-in host; the vector store finds texts by the words they share. Everybody here is made up.
 */
const store = new Map();
const purged = [];
globalThis.fetch = async (url, { body }) => {
    const b = JSON.parse(body);
    const answer = (o) => ({ ok: true, status: 200, json: async () => o });
    const items = store.get(b.collectionId) || new Map();
    if (url === '/api/vector/list') return answer([...items.keys()]);
    if (url === '/api/vector/purge') { purged.push(b.collectionId); store.delete(b.collectionId); return answer({}); }
    if (url === '/api/vector/delete') { for (const h of b.hashes) items.delete(h); return answer({}); }
    if (url === '/api/vector/insert') { for (const i of b.items) items.set(i.hash, i); store.set(b.collectionId, items); return answer({}); }
    if (url === '/api/vector/query') {
        const q = new Set(wordsOf(b.searchText));
        const near = (t) => [...new Set(wordsOf(t))].filter(w => q.has(w)).length / Math.sqrt(q.size || 1) / 2;
        return answer({ metadata: [...items.values()].map(i => ({ i, s: near(i.text) })).filter(x => x.s >= b.threshold).sort((x, y) => y.s - x.s).slice(0, b.topK).map(x => x.i) });
    }
    return answer({});
};

const settings = await import('../src/settings.js');
settings.initSettings();
const S = settings.getSettings();
const card = (id, name) => ({ id, name, category: 'Town', aliases: [], images: [], statusOverrides: {} });
Object.assign(S, { enabled: true, categories: ['Town'], characters: [card('c1', 'Oswin'), card('c2', 'Maribel'), card('c3', 'Tobin')] });
const { vectorSettings } = await import('../src/vector-service.js');
const { initVectors, syncModule, buzzMemories, sparkMemories, panelData, moduleScopes, deleteEntry } = await import('../src/vectors.js');
const { noteSpeakers } = await import('../src/scene-cast.js');
const { createBuzz } = await import('../modules/phone/buzz.js');
initVectors();

const phone = host.settings.sillynpc_phone = { enabled: true, muted: {}, threads: {} };
const kept = () => [...store.entries()].filter(([, v]) => v.size).map(([k]) => k);
const told = () => host.prompts.sillynpc_talk_recall?.value || '';
const story = async (words) => { put(words, { user: true }); await bus.emit('GENERATION_STARTED', 'normal', {}, false); return told(); };
const saved = async () => { await bus.emit('sillynpc-social-changed'); await wait(3500); await new Promise(r => setImmediate(r)); };
const post = (id, by, text, more = {}) => ({ id, by, text, ts: 1000 + phone.buzz.posts.length, chat: context.chatId, replies: [], reactions: {}, ...more });
/** A Spark chat of `n` messages; the ones in `odd` say something of their own. */
function sparkChat(name, n, odd = {}) {
    const p = personFor(chatState(phone.spark, context.chatId), name);
    p.match = 1;
    for (let i = 0; i < n; i++) say(p, i % 2 ? 'them' : 'me', odd[i] || `filler number${i}`, { now: 5000 + i });
    return p;
}
let n = 0;
beforeEach(async () => {
    store.clear(); purged.length = 0;
    Object.assign(phone, { enabled: true, muted: {}, buzz: normalizeBuzz(null), spark: normalizeSpark(null) });
    Object.assign(vectorSettings(), { enabled: true, socialManifests: {}, phoneManifests: {} });
    for (const m of ['buzz', 'spark']) vectorSettings().modules[m].enabled = true;
    await freshChat(`social ${++n}`);
    put('Rain on the tavern roof.');
    noteSpeakers(['Oswin'], 0);
});

test('both switches start off, need the Phone module, and older settings gain them switched off', () => {
    const s = normalizeVectorSettings({ enabled: true, modules: { phone: { enabled: true } } });
    assert.equal(s.modules.buzz.enabled, false); assert.equal(s.modules.spark.enabled, false); assert.equal(s.modules.phone.enabled, true);
    assert.equal(VECTOR_DEFAULTS.modules.buzz.enabled, false);
    s.modules.buzz.enabled = true;
    assert.equal(moduleActive(s, 'buzz', { phoneEnabled: false }), false);
    assert.equal(moduleActive(s, 'buzz', { phoneEnabled: true }), true);
});

test('switched off, nothing of Buzz or Spark is stored or told', async () => {
    for (const m of ['buzz', 'spark']) vectorSettings().modules[m].enabled = false;
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern fell in the well'));
    sparkChat('Oswin', 50, { 2: 'copper lantern in the well' });
    await saved();
    assert.deepEqual(kept(), []);
    assert.equal(await story('Who has the copper lantern from the well?'), '');
    assert.equal(await buzzMemories({ said: 'copper lantern well' }), '');
    assert.equal(await sparkMemories('Oswin', { said: 'copper lantern well', place: 'texts' }), '');
});

test('a post that matters comes back to the story, once, and says who can have seen it', async () => {
    phone.buzz.posts.push(post('a', 'Maribel', 'The copper lantern fell in the well', { replies: [{ by: 'Oswin', text: 'I heard the splash' }] }));
    await saved();
    const block = await story('Who has the copper lantern from the well?');
    assert.match(block, /Maribel posted: The copper lantern fell in the well/);
    assert.match(block, /Oswin replied: I heard the splash/);
    assert.match(block, /Oswin can have seen these|Maribel, Oswin can|Oswin, Maribel can/);
    assert.equal(block.split('fell in the well').length, 2);
    put('Oswin reads aloud: "The copper lantern fell in the well"');
    assert.equal(await story('That copper lantern in the well again!'), '', 'the story shows it already');
});

test('nobody muted, blocked or off the phone is told of Buzz, and nothing of theirs comes back', async () => {
    phone.buzz.posts.push(post('a', 'Maribel', 'The copper lantern fell in the well', { replies: [{ by: 'Tobin', text: 'a lantern secret of Tobin' }] }), post('b', 'Tobin', 'My copper lantern, my well'));
    await saved();
    phone.muted.Tobin = true;
    noteSpeakers(['Tobin'], 0);
    const block = await story('The copper lantern and the well?');
    assert.match(block, /Maribel posted/);
    assert.doesNotMatch(block, /Tobin posted|Tobin replied|secret of Tobin/);
    assert.match(block, /Tobin cannot have, and knows nothing of them/);
    phone.buzz.hidden.Oswin = true;
    phone.buzz.hidden.Maribel = true;
    assert.equal(await story('Copper lantern, well, anybody?'), '', 'nobody there can have seen any');
});

test('posts of another chat stay there', async () => {
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern fell in the well', { chat: 'elsewhere' }));
    await saved();
    assert.equal(await story('The copper lantern in the well?'), '');
    assert.deepEqual(kept(), []);
});

test('people writing on Buzz get older posts, but not ones their request has already', async () => {
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern fell in the well'));
    await saved();
    assert.match(await buzzMemories({ said: 'copper lantern well' }), /Oswin posted/);
    assert.equal(await buzzMemories({ said: 'copper lantern well', shown: ['a'] }), '');
});

test('a Spark chat comes back to that person alone, never to the story or to anybody else', async () => {
    sparkChat('Oswin', 50, { 2: 'I once hid a copper lantern in the well' });
    sparkChat('Maribel', 50, { 3: 'My sister fears the copper lantern' });
    await saved();
    assert.equal(kept().length, 2, 'a collection each');
    const said = 'Tell me of the copper lantern';
    for (const place of ['spark', 'texts']) {
        const o = await sparkMemories('Oswin', { said, place });
        assert.match(o, /hid a copper lantern/); assert.doesNotMatch(o, /sister/);
        assert.doesNotMatch(await sparkMemories('Maribel', { said, place }), /hid a copper/);
        assert.equal(await sparkMemories('Tobin', { said, place }), '');
    }
    const block = await story('Where is the copper lantern, the well, the sister?');
    assert.equal(block, '');
    assert.ok(!Object.values(host.prompts).some(p => /copper lantern/.test(p.value)), 'in no story slot');
    assert.equal(await buzzMemories({ said }), '');
});

test('on Spark, messages the request already carries are not told again', async () => {
    const p = sparkChat('Oswin', 60, { 25: 'an amber whistle at dawn', 35: 'the amber whistle again', 31: 'amber whistle in the snow' });
    await saved();
    const back = await sparkMemories('Oswin', { said: 'amber whistle', place: 'spark' });
    assert.match(back, /amber whistle at dawn/);
    const shown = p.thread.slice(-SPARK_SHOWN).map(m => m.text);
    assert.ok(shown.every(t => !back.includes(t)), back);
    assert.match(await sparkMemories('Oswin', { said: 'amber whistle', place: 'texts' }), /amber whistle again/);
});

test('a memory cut by the newest messages gives only its older half, and an agreed date is told once in texts', () => {
    const p = personFor({ people: {} }, 'Oswin'); p.match = 1;
    for (let i = 0; i < 34; i++) say(p, 'me', `line ${i}.`, { now: 7000 });   // all in the same moment
    const list = sparkMessages(p.thread);
    assert.equal(new Set(list.map(m => m.ts)).size, 34);
    const who = { me: 'Robin', them: 'Oswin' };
    const got = sparkItems(sparkEntries(p.thread, { size: 10, ...who }), p.thread, { shown: 30, ...who });
    assert.deepEqual([...got.values()].map(i => i.text), ['Robin: line 0.\nRobin: line 1.\nRobin: line 2.\nRobin: line 3.']);
    askDate(p, 'them', { kind: 'serious', place: 'The pier', when: 'Noon' }, 'Come with me?', { now: 8000 }); answerDate(p, 'me', true);
    const entries = sparkEntries(p.thread, { size: 5, ...who });
    const all = (o) => [...sparkItems(entries, p.thread, { ...who, ...o }).values()].map(i => i.text).join('\n');
    assert.match(all({}), /The pier/);
    assert.doesNotMatch(all({ dateTold: true }), /The pier/); assert.match(all({ dateTold: true }), /Come with me/);
});

test('unmatched, a chat is forgotten at once, also with the switch off by then', async () => {
    const p = sparkChat('Oswin', 20, { 2: 'copper lantern' });
    askDate(p, 'them', { kind: 'serious', place: 'The pier', when: 'Noon' }, 'Come with me?'); answerDate(p, 'me', true, { toStory: true });
    newsTold(storyNews(chatState(phone.spark, context.chatId), () => true));
    await saved();
    assert.equal(kept().length, 1);
    vectorSettings().modules.spark.enabled = false;
    unmatch(p);
    assert.equal(p.thread.length, 1, 'the story has yet to hear that the date is off');
    await saved();
    assert.deepEqual(moduleScopes('spark'), []);
    assert.deepEqual(kept(), []); assert.equal(purged.length, 1);
    assert.deepEqual(vectorSettings().socialManifests, {});
});

test('a deleted chat takes its Buzz and Spark memories along, and no others', async () => {
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern')); sparkChat('Oswin', 20);
    await saved();
    const gone = context.chatId;
    await freshChat(`social ${++n}`);
    phone.buzz.posts.push(post('b', 'Oswin', 'A silver spoon'));
    await saved();
    assert.equal(kept().length, 3);
    await bus.emit('CHAT_DELETED', gone); await wait(400);
    assert.equal(kept().length, 1);
    assert.match(await buzzMemories({ said: 'silver spoon' }), /silver spoon/);
});

test('the bin forgets a post for good without taking it off Buzz, and the lists count', async () => {
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern'), post('b', 'Oswin', 'A silver spoon'));
    sparkChat('Oswin', 25);
    await saved();
    const chatId = context.chatId;
    assert.equal(panelData('buzz', chatId).status.vectorized, 2);
    const [one] = moduleScopes('spark'); assert.equal(one.name, 'Oswin');
    const s = panelData('spark', one.scope).status;
    assert.equal(s.vectorized, 2); assert.equal(s.skipped, 1, 'the one still being written waits');
    await deleteEntry('buzz', chatId, panelData('buzz', chatId).rows[0]);
    await syncModule('buzz', { scope: chatId, mode: 'all' });
    assert.equal(await buzzMemories({ said: 'copper lantern' }), '');
    assert.equal(phone.buzz.posts.length, 2);
});

test('a save that changes no words asks nothing of the vectors, and new words are embedded', async () => {
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern'));
    await saved();
    const at = Object.values(vectorSettings().socialManifests)[0].lastSync;
    phone.buzz.posts[0].reactions.Maribel = 'like';
    await saved();
    assert.equal(Object.values(vectorSettings().socialManifests)[0].lastSync, at);
    phone.buzz.posts[0].replies.push({ by: 'Maribel', text: 'What a splash', ts: 5 });
    await saved();
    assert.match([...store.values()][0].values().next().value.text, /What a splash/);
});

test('Remember now covers Buzz and each Spark chat', () => {
    const scope = sparkScope('c "1"', 'Osw|in');
    assert.deepEqual(sparkScopeParts(scope), { chat: 'c "1"', name: 'Osw|in' });
    const all = vectorizeTargets('all', { sparks: [scope], buzz: 'c' });
    assert.deepEqual(all.filter(t => ['buzz', 'spark'].includes(t.id)), [{ id: 'buzz', scope: 'c' }, { id: 'spark', scope }]);
    const set = normalizeVectorSettings({ enabled: true });
    const d = vectorizeDecision('spark', { settings: set, phoneEnabled: true, scope, rows: [{ state: 'pending' }] });
    assert.equal(d.action, 'off'); assert.deepEqual(d.fix, ['module']); assert.match(d.message, /with Osw\|in/);
    assert.match(vectorizeDecision('spark', { settings: set, phoneEnabled: true }).message, /No Spark chats/);
});

/* ---- what a reply on Buzz is written with ---- */

async function answered({ know, by = 'Robin' }) {
    const asked = []; const knew = []; const looked = [];
    const s = { buzz: normalizeBuzz({ cfg: { know }, posts: [{ id: 'p', by, text: 'The bridge is down', chat: 'c', ts: 1 }] }) };
    const buzz = createBuzz({
        settings: () => s, save() {}, people: () => ['Oswin', 'Maribel'], online: () => true, muted: () => false, saved: () => true, faction: () => '',
        card: (n) => `${n}: a card.`, story: (n) => `${n} heard the bell.\n`.repeat(400), storyAll: () => 'The bell rang for all.', knows: async (n, o) => { knew.push({ n, ...o }); return `${n} remembers the flood.`; },
        earlier: async (o) => { looked.push(o); return '[EARLIER ON BUZZ]\n- Oswin posted: old news'; },
        friends: () => new Set(), foes: () => new Set(), persona: () => '', player: () => 'Robin', chatId: () => 'c', lang: () => 'English', aiReady: () => true, phoneBusy: () => false,
        callAI: async (_, user) => { asked.push(user); return '> @Oswin: I saw it fall.'; }, looking: () => false, news() {}, toast() {}, seePicture: async () => '',
    });
    await buzz.reply('p', 'Who saw it?');
    assert.equal(s.buzz.posts[0].replies.at(-1).by, 'Oswin');
    return { prompt: asked[0], knew, looked };
}

test('people who answer on Buzz know their own part of the story and their memories', async () => {
    const { prompt, knew, looked } = await answered({ know: true });
    for (const n of ['Oswin', 'Maribel']) { assert.match(prompt, new RegExp(`What ${n} knows of the story lately:\\n${n} heard the bell`)); assert.match(prompt, new RegExp(`${n} remembers the flood`)); }
    assert.match(prompt, /Each knows only what stands under their own name/);
    assert.ok(knew.every(k => k.several && /Who saw it\?/.test(k.said)), 'half as long each, and searched with what was written');
    assert.match(prompt, /old news/); assert.deepEqual(looked[0].shown, ['p']);
    assert.ok(prompt.length < REPLY_STORY + 1500, `${prompt.length}`);
    const one = await answered({ know: true, by: 'Oswin' });
    assert.doesNotMatch(one.prompt, /Maribel/); assert.equal(one.knew[0].several, false);
});

test('with "Only what they would know" off, they get the story for everybody and no memories, as posts do', async () => {
    const { prompt, knew } = await answered({ know: false });
    assert.match(prompt, /The story lately:\nThe bell rang for all/);
    assert.equal(knew.length, 0); assert.doesNotMatch(prompt, /knows of the story/);
});

test('without anything new the requests are what they were', () => {
    const p = replyPrompt({ post: { by: 'Oswin', text: 'Hi', replies: [] }, from: ['Oswin'], cards: 'Oswin: a card.', player: 'Robin' });
    assert.ok(p.startsWith('Oswin: a card.\n\nA post on Buzz and')); assert.doesNotMatch(p, /knows/);
    assert.doesNotMatch(postPrompt({ posters: [{ name: 'Oswin', card: '', story: '', pics: [] }] }), /EARLIER/);
    const c = { person: { name: 'Oswin', card: 'x' }, me: { name: 'Robin' }, thread: [] };
    assert.doesNotMatch(chatPrompt(c), /\n\n\n/);
    assert.ok(chatPrompt({ ...c, earlier: 'OLD WORDS' }).indexOf('OLD WORDS') < chatPrompt({ ...c, earlier: 'OLD WORDS' }).indexOf('They matched on Spark'));
    assert.equal(storyShare('one\ntwo\nthree', 1, 9), 'three'); assert.equal(storyShare('short', 2), 'short');
    assert.equal(buzzPostText({ by: 'Oswin', text: '', picText: 'A pier' }), 'Oswin posted:  [picture: A pier]');
});

/* ---- phone texts that the same reply gets another way ---- */

const { phoneTextsSent } = await import('../src/vectors.js');
const { toldWhole } = await import('../src/phone-bridge.js');
async function texted() {
    vectorSettings().modules.phone.enabled = true; vectorSettings().modules.phone.chunkSize = 5;
    const say5 = ['Did you find the copper lantern?', 'The lantern is in the well.', 'Bring a rope then.', 'I have a rope.', 'Good. Noon.'];
    phone.threads = { Oswin: say5.map((text, i) => ({ who: i % 2 ? 'char' : 'user', name: i % 2 ? 'Oswin' : 'Robin', text, ts: 100 + i })) };
    await syncModule('phone', { scope: 'Oswin' });
    return phone.threads.Oswin;
}
const ASK = 'The copper lantern, the well and the rope?';

test('texts the phone sends to the story itself are left out of what Vectors brings back, the others stay', async () => {
    const texts = await texted();
    assert.match(await story(ASK), /EARLIER TEXTS WITH Oswin[\s\S]*Did you find[\s\S]*Good\. Noon/, 'with only Vectors on, all of them');
    phoneTextsSent([{ id: 'Oswin', messages: texts.slice(-2) }]);
    assert.match(told(), /Did you find/); assert.doesNotMatch(told(), /I have a rope|Good\. Noon/);
    await story(ASK);
    assert.match(told(), /Good\. Noon/, 'the next reply starts afresh');
    phoneTextsSent([{ id: 'Oswin', messages: texts }]);
    assert.equal(told(), '', 'nothing left: no empty heading');
    phoneTextsSent([{ id: 'Oswin', messages: texts }]);
});

test('the other blocks stay as they are, and somebody else\'s same words are not taken for these', async () => {
    const texts = await texted();
    phone.buzz.posts.push(post('a', 'Oswin', 'The copper lantern fell in the well')); await saved();
    await story(ASK);
    phoneTextsSent([{ id: 'Maribel', messages: texts }]);
    assert.match(told(), /Did you find/);
    phoneTextsSent([{ id: 'Oswin', messages: texts }]);
    assert.match(told(), /Oswin posted: The copper lantern/); assert.doesNotMatch(told(), /EARLIER TEXTS/);
});

test('a text the story wrote is left out while its reply is there, and back once it is not', async () => {
    const texts = await texted();
    const id = put('The rope swings. [TEXT Oswin > Robin: The lantern is in the well.]');
    chat[id].extra.wk_phone_texts = { 0: { id: 'm1', sent: ['k'], kept: [] } };
    texts[1].story = { id: 'm1', key: 'k' };
    const now = await story(ASK);
    assert.match(now, /Did you find/); assert.doesNotMatch(now, /The lantern is in the well/);
    chat[id].is_system = true;
    assert.match(await story(ASK), /The lantern is in the well/);
});

test('a text only pointed at, a photo or one cut short does not count as told', () => {
    const m = (more) => ({ who: 'char', ts: 1, text: 'Hi', ...more });
    assert.equal(toldWhole([{ id: 'Oswin', messages: [m(), m({ ts: 2, inStory: true }), m({ ts: 3, text: '', img: 'x' }), m({ ts: 4, text: 'long '.repeat(90) })] }]).size, 1);
    assert.equal(toldWhole(undefined).size, 0);
});
