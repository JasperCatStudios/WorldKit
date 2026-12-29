import test from 'node:test';
import assert from 'node:assert/strict';
import { storyPage } from './story-page.mjs';

/*
 * The real phone and the real Vectors on one page: with "Send phone texts to the main chat" and Phone in Vectors both on, no text is in the
 * same story reply twice, on a swipe either; with one of them on, everything is as it was.
 */
const card = (name) => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' });
const p = await storyPage({ characters: [card('Oswin')], phone: { bridge: { mode: 'always', messages: 2, inList: false }, bridgeShown: {} } });
const store = new Map();
globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init?.body || '{}'); const items = store.get(b.collectionId) || new Map();
    if (/vector\/insert/.test(url)) { for (const i of b.items) items.set(i.hash, i); store.set(b.collectionId, items); }
    return { ok: true, status: 200, text: async () => '', json: async () => (/vector\/query/.test(url) ? { metadata: [...items.values()] } : []) };
};
const V = await p.t.load('src/vectors.js');
const { vectorSettings } = await p.t.load('src/vector-service.js');
V.initVectors();
const WORDS = ['Did you find the lantern?', 'It is in the well.', 'Bring a rope then.', 'I have a rope.', 'Good. Noon.'];
const both = () => ['sillynpc_phone_bridge', 'sillynpc_talk_recall'].map(k => String(globalThis.__prompts[k] || ''));
const times = (w) => both().join('\n').split(w).length - 1;
let n = 0;
async function start({ mode, vectors }) {
    p.errors.length = 0; store.clear();
    Object.assign(vectorSettings(), { enabled: true, phoneManifests: {} });
    Object.assign(vectorSettings().modules.phone, { enabled: vectors, chunkSize: 5 });
    p.phone().bridge.mode = mode;
    p.phone().threads.Oswin = WORDS.map((text, i) => ({ who: i % 2 ? 'char' : 'user', name: i % 2 ? 'Oswin' : 'You', text, ts: 1000 + i }));
    p.phone().active.Oswin = true;
    await p.openChat(`twice ${++n}`);
    if (vectors) assert.equal((await V.syncModule('phone', { scope: 'Oswin' })).error, '');
    p.put('I look for the lantern.', true); p.put('Oswin waits by the well.');
}
const ask = async (type) => { await p.bus.emit('GENERATION_STARTED', type, {}, false); };

test('both on: each text goes into the reply once, and a swipe gives the same', async () => {
    await start({ mode: 'always', vectors: true });
    for (const type of ['normal', 'swipe', 'regenerate']) {
        await ask(type);
        for (const w of WORDS) assert.equal(times(w), 1, `${type}: ${w}`);
        assert.match(both()[0], /I have a rope[\s\S]*Good\. Noon/); assert.match(both()[1], /EARLIER TEXTS WITH Oswin/);
    }
    assert.deepEqual(p.errors, []);
});

test('only one of them on: it gives what it always gave', async () => {
    await start({ mode: 'off', vectors: true }); await ask('normal');
    assert.equal(both()[0], ''); for (const w of WORDS) assert.ok(both()[1].includes(w), w);
    await start({ mode: 'always', vectors: false }); await ask('normal');
    assert.equal(both()[1], ''); assert.match(both()[0], /I have a rope[\s\S]*Good\. Noon/); assert.doesNotMatch(both()[0], /Did you find/);
    assert.deepEqual(p.errors, []);
});
