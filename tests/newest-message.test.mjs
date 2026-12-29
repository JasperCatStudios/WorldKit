import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { box, bus, chat, context, freshChat, host, put, sending, startGeneration } from './helpers/swipe-host.mjs';
import { wordsOf } from '../src/cognition-search-core.js';

/*
 * What is looked up for a reply is looked up from the message it answers. SillyTavern says GENERATION_STARTED while your new message is
 * still in the message box (startGeneration in the stand-in keeps that order), so these send a message that names something the chat
 * before it does not, and look at the searches, at what the recall agent reads and at the prompt. The real files run; the vector store,
 * the agent's model and SillyTavern are stand-ins.
 */

// Two texts are as close as the words they share.
const store = new Map();
const searches = [];
globalThis.fetch = async (url, { body }) => {
    const b = JSON.parse(body);
    const answer = (o) => ({ ok: true, status: 200, json: async () => o });
    const items = store.get(b.collectionId) || new Map();
    if (url === '/api/vector/list') return answer([...items.keys()]);
    if (url === '/api/vector/insert') { for (const i of b.items) items.set(i.hash, i); store.set(b.collectionId, items); return answer({}); }
    if (url === '/api/vector/query') {
        searches.push(b.searchText);
        const q = new Set(wordsOf(b.searchText));
        const near = (t) => [...new Set(wordsOf(t))].filter(w => q.has(w)).length / Math.sqrt(q.size || 1) / 2;
        return answer({ metadata: [...items.values()].map(i => ({ i, s: near(i.text) })).filter(x => x.s >= b.threshold).sort((x, y) => y.s - x.s).slice(0, b.topK).map(x => x.i) });
    }
    return answer({});
};

const settings = await import('../src/settings.js');
settings.initSettings();
const S = settings.getSettings();
const card = (id, name, more = {}) => ({ id, name, category: 'Town', aliases: [], images: [], statusOverrides: {}, ...more });
Object.assign(S, { enabled: true, categories: ['Town'], cognitionRecallProfileId: 'agent', imagePromptInject: true });
S.characters = [card('c-osw', 'Oswin'), card('c-mar', 'Maribel', { imagePrompt: 'red scarf', prefs: { favoriteMeal: 'Plum cake' } })];
const { vectorSettings } = await import('../src/vector-service.js');
const cognition = await import('../src/cognition.js');
const { initVectors, syncModule } = await import('../src/vectors.js');
const { initCognitionInject, lastCognitionSent } = await import('../src/cognition-inject.js');
const { initVitals, vitalsSettings, vitalsStore } = await import('../src/vitals.js');
const { initInventory, inventorySettings, inventoryStore } = await import('../src/inventory.js');
const { initImagePromptInjection } = await import('../src/image-prompts.js');
const { initLikesPrompt, saveLikesSettings, currentLikesText } = await import('../src/likes-inject.js');
const { applyHistoryInjection, saveInjectSettings } = await import('../src/history-inject.js');
const { addRecord } = await import('../src/rivalry.js');
const { initAfterReply, replyComing } = await import('../src/after-reply.js');
const { noteSpeakers } = await import('../src/scene-cast.js');

vectorSettings().enabled = true;
for (const m of ['cognition', 'rivalry']) vectorSettings().modules[m].enabled = true;
Object.assign(cognition.cognitionSettings(), { enabled: true, emotions: false });
initAfterReply(); initVectors(); initCognitionInject(); initVitals(); initInventory(); initImagePromptInjection(); initLikesPrompt();
// As index.js does.
bus.on('GENERATION_STARTED', (type, options, dryRun) => { if (!dryRun) applyHistoryInjection(type, options); });

const read = [];
context.ConnectionManagerRequestService = { async sendRequest(_id, messages) { read.push(messages[1].content.split('Newest message:\n')[1]); return JSON.stringify({ searches: ['the copper lantern in the well'], reason: 'asked' }); } };

const LANTERN = 'Who hid the copper lantern in the well?';
const OLD = 'Rain drums on the tavern roof.';
const block = (key) => host.prompts[key]?.value || '';
let n = 0;

beforeEach(async () => {
    box.value = '';
    await freshChat(`newest ${++n}`);
    put('Robin sits down.', { user: true });
    put(OLD);
    noteSpeakers(['Oswin'], 1);
    cognition.addByHand('memory', { holder: 'c-osw', title: 'The lantern', summary: 'Oswin hid the copper lantern in the old well.' });
    cognition.addByHand('memory', { holder: 'c-osw', title: 'The roof', summary: 'Oswin patched the tavern roof when the rain drums started.' });
    await syncModule('cognition', { mode: 'manual', quiet: true });
    searches.length = 0; read.length = 0;
});

const searched = (words) => searches.some(s => s.includes(words));

for (const type of ['normal', undefined, 'continue']) {
    test(`a message being sent is what is searched and what the recall agent reads (${type})`, async () => {
        box.value = LANTERN;
        await startGeneration(type);
        assert.ok(searched(LANTERN), 'searched');
        assert.deepEqual(read, [LANTERN], 'read by the agent, once');
        assert.match(block('worldkit_cognition'), /copper lantern/);
        assert.equal(chat.at(-1).mes, LANTERN);
        assert.equal(chat.filter(m => m.mes === LANTERN).length, 1, 'and it is in the chat once');
        assert.ok(!searches.some(s => s.split(LANTERN).length > 2), 'never counted twice');
    });
}

test('a swipe and a regenerate go by your message, not by the reply being replaced or a line you have begun', async () => {
    box.value = LANTERN;
    await startGeneration('normal');
    put('A goose walks in.');
    for (const type of ['swipe', 'regenerate']) {
        searches.length = 0; read.length = 0;
        box.value = 'Where is the silver spoon?';
        await startGeneration(type);
        assert.deepEqual(read, [LANTERN]);
        assert.ok(!searched('silver spoon') && !searched('goose'));
        assert.match(block('worldkit_cognition'), /copper lantern/);
    }
    assert.equal(box.value, 'Where is the silver spoon?');
});

test('an empty box, a slash command, an impersonation and a group talking on its own go by the chat', async () => {
    const goesByChat = async (words, type, options) => {
        searches.length = 0; read.length = 0;
        box.value = words;
        await startGeneration(type, options);
        box.value = '';
        assert.deepEqual(read, [OLD], `${words} ${type}`);
        if (words.trim()) assert.ok(!searched(words.trim()));
    };
    await goesByChat('', 'normal');
    await goesByChat('  \n', 'continue');
    chat.length = 2;
    await goesByChat(' /echo the copper lantern', 'normal');
    await goesByChat(LANTERN, 'impersonate');
    await goesByChat(LANTERN, 'normal', { automatic_trigger: true });
});

test('a quiet request and a dry run search nothing and leave the prompt', async () => {
    box.value = LANTERN;
    await startGeneration('normal');
    const was = lastCognitionSent();
    searches.length = 0; read.length = 0;
    box.value = 'Where is the silver spoon?';
    await startGeneration('quiet');
    await startGeneration('normal', {}, { dryRun: true });
    assert.deepEqual([searches, read], [[], []]);
    assert.equal(lastCognitionSent(), was);
});

test('a group: the first member is asked before your message is in the chat, the second after, and both go by the newest message', async () => {
    box.value = LANTERN;
    // Generate says it for the group, and then again for each member; only the member's own Generate sends the box.
    await bus.emit('GENERATION_STARTED', 'normal', {}, false);
    await startGeneration('normal', { force_chid: 1 });
    assert.deepEqual(new Set(read), new Set([LANTERN]));
    put('Oswin shrugs.');
    read.length = 0;
    await startGeneration('normal', { force_chid: 2 });
    assert.deepEqual(read, ['Oswin shrugs.']);
    assert.equal(chat.filter(m => m.mes === LANTERN).length, 1);
});

test('after a tool the same reply goes on: what you typed meanwhile is not part of it', async () => {
    box.value = LANTERN;
    await startGeneration('normal');
    chat.push({ name: 'Tool', is_user: false, is_system: true, mes: '', extra: { tool_invocations: [{}] } });
    box.value = 'Where is the silver spoon?';
    read.length = 0;
    sending(true);
    await startGeneration('normal', {}, { depth: 1 });
    sending(false);
    assert.deepEqual(read, [LANTERN]);
    // A tool's line left last by a reply that was stopped does not hide your next message.
    read.length = 0;
    await startGeneration('normal');
    assert.deepEqual(read, ['Where is the silver spoon?']);
});

test('names in the message are filled in, and no other macro is run', async () => {
    box.value = '{{user}} asks {{char}} about {{roll:1d6}}';
    await startGeneration('normal');
    assert.deepEqual(read, ['Robin asks Story about {{roll:1d6}}']);
});

test('somebody first named in your new message: their history, vitals, things, picture tags and likes go with this reply', async () => {
    await freshChat(`named ${n}`);
    put(OLD);
    addRecord({ kind: 'combat', player: 'Robin', opponent: 'Maribel', result: 'loss' });
    saveInjectSettings({ enabled: true, trigger: 'mentioned', chance: 100 });
    vitalsSettings().enabled = true; vitalsSettings().inject.trigger = 'mentioned';
    Object.assign(inventorySettings(), { enabled: true, includeNpcs: true }); inventorySettings().inject.trigger = 'mentioned';
    vitalsStore().people.push({ name: 'Maribel', tracked: true, health: 41, hunger: 80, energy: 80, mood: { word: 'Calm', level: 0 } });
    inventoryStore().people.push({ name: 'Maribel', tracked: true, gold: 3, items: [{ id: 'i1', name: 'Brass key', qty: 1 }] });
    saveLikesSettings({ enabled: true, story: true });
    const told = () => ({
        history: /Maribel/.test(block('sillynpc_history')), vitals: Object.values(host.prompts).some(p => /Maribel[\s\S]*41/.test(p.value)),
        things: Object.values(host.prompts).some(p => /Brass key/.test(p.value)), tags: Object.values(host.prompts).some(p => /red scarf/.test(p.value)),
        likes: Object.values(host.prompts).some(p => /Plum cake/i.test(p.value)),
    });
    const all = (v) => ({ history: v, vitals: v, things: v, tags: v, likes: v });
    await startGeneration('normal');
    assert.deepEqual(told(), all(false));
    box.value = 'I wave at Maribel.';
    await startGeneration('normal');
    assert.deepEqual(told(), all(true));
    assert.match(currentLikesText(), /Plum cake/i);
    // A swipe of the reply to a message that names nobody, with a line begun that does.
    await freshChat(`named ${n} b`);
    vitalsStore().people.push({ name: 'Maribel', tracked: true, health: 41, hunger: 80, energy: 80, mood: { word: 'Calm', level: 0 } });
    put('Robin waits.', { user: true });
    put('Maribel comes in.');
    box.value = 'I wave at Maribel.';
    await startGeneration('swipe');
    assert.deepEqual(told(), all(false));
});

test('while the recall agent works, Stop shows and Send does not; Stop ends the wait and the reply goes on without the agent', async () => {
    const service = context.ConnectionManagerRequestService;
    const answers = service.sendRequest;
    const state = () => [host.stopShown, sendingNow, document.body.dataset.generating];
    let sendingNow = false;
    host.marks.push((name, v) => { if (name === 'is_send_press') sendingNow = v; });
    let during = null, signal = null, asked = null;
    const isAsked = new Promise(r => { asked = r; });
    service.sendRequest = (_id, _messages, _max, how) => new Promise(() => { during = state(); signal = how.signal; asked(); });
    try {
        box.value = LANTERN;
        const going = startGeneration('normal');
        await isAsked;
        assert.deepEqual(during, [true, true, 'true']);
        assert.equal(replyComing(), true);
        host.stopShown = false;   // as stopGeneration does before it says so
        await bus.emit('GENERATION_STOPPED');
        await going;
        assert.equal(signal.aborted, true, 'the request is dropped');
        assert.deepEqual(state(), [false, false, undefined]);
        assert.equal(chat.at(-1).mes, LANTERN, 'your message is sent');
        assert.match(block('worldkit_cognition'), /copper lantern/, 'the normal search still counts');
        assert.match(lastCognitionSent().agent.why, /stopped/);
        assert.equal(replyComing(), true, 'the reply is still coming, though Stop was shown and hidden before it');
    } finally { service.sendRequest = answers; }
    // With an answer nothing is left on either, and what was on before the wait stays on.
    box.value = LANTERN;
    await startGeneration('normal');
    assert.deepEqual(state(), [false, false, undefined]);
    sending(true); host.stopShown = true;
    await startGeneration('swipe');
    assert.deepEqual(state(), [true, true, undefined]);
    sending(false); host.stopShown = false;
});
