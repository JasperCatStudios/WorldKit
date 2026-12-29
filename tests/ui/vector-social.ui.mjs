import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * The Vectors menu's Buzz and Spark tabs: both start off, their lists are of the open chat, and a new post, another chat or somebody
 * unmatching is followed while the menu is open, without losing what is being typed in it.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const errors = [];
console.warn = console.error = (...a) => { errors.push(a.map(String).join(' ')); };
globalThis.fetch = t.window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ hashes: [], metadata: [] }), text: async () => '' });
const { getSettings } = await t.load('src/settings.js');
const V = await t.load('src/vectors.js');
const { vectorSettings } = await t.load('src/vector-service.js');
const { renderVectorsView } = await t.load('src/ui-vectors.js');
const S = await t.load('src/phone-spark-core.js');
const bus = globalThis.__eventSource;
V.initVectors();
getSettings().enabled = true;
getSettings().characters = ['Oswin', 'Maribel'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));

const settle = async (ms = 4000) => { for (let i = 0; i < 12; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 12); } };
let phone; let view; let n = 0;
const chatWith = (name, count) => { const p = S.personFor(S.chatState(phone.spark, globalThis.__ctx.chatId), name); p.match = 1; for (let i = 0; i < count; i++) S.say(p, i % 2 ? 'them' : 'me', `line ${i} to ${name}`, { now: 90000 + i }); return p; };
const post = (id, by, text) => phone.buzz.posts.push({ id, by, text, ts: 90000 + phone.buzz.posts.length, chat: globalThis.__ctx.chatId, replies: [], reactions: {} });
const tab = async (id) => { t.tap(view.querySelector(`.snpc-vec-tabs [data-view="${id}"]`)); await settle(100); };
const rows = () => [...view.querySelectorAll('.snpc-vec-tabpanel .snpc-vec-row')].map(r => r.textContent);
const saved = async () => { await bus.emit('sillynpc-social-changed'); await settle(); };
const own = () => view.querySelector('.snpc-vec-modhead input[type=checkbox]');

async function start(device) {
    t.setDevice(device); errors.length = 0; d.activeElement?.blur?.(); d.body.replaceChildren();
    phone = globalThis.__extSettings.sillynpc_phone = { enabled: true, muted: {}, threads: {}, buzz: { posts: [], hidden: {} }, spark: S.normalizeSpark(null) };
    Object.assign(vectorSettings(), { enabled: true, socialManifests: {} });
    for (const id of ['buzz', 'spark']) vectorSettings().modules[id].enabled = false;
    vectorSettings().modules.spark.chunkSize = 10;
    Object.assign(globalThis.__ctx, { chatId: `chat ${++n}`, chatMetadata: {}, chat: [] });
    post('a', 'Oswin', 'The copper lantern'); chatWith('Oswin', 24); chatWith('Maribel', 12);
    view = d.body.appendChild(d.createElement('div'));
    renderVectorsView(view); await settle(100);
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: Buzz: off to start with, and once switched on a new post is remembered and shows by itself, once`, async () => {
        await start(device); await tab('buzz');
        assert.equal(own().checked, false); assert.match(rows()[0], /Waiting.*Oswin: The copper lantern/);
        own().click(); await settle(100);
        assert.equal(vectorSettings().modules.buzz.enabled, true);
        await saved(); assert.match(rows()[0], /Remembered/);
        post('b', 'Maribel', 'A silver spoon'); await saved();
        assert.equal(rows().length, 2); assert.match(rows()[0], /Remembered.*Maribel: A silver spoon/);
        assert.equal(view.querySelectorAll('.snpc-vec-tabs').length, 1); assert.deepEqual(errors, []);
    });

    test(`${device}: Buzz: the bin takes a post out of the list and leaves it on Buzz`, async () => {
        await start(device); vectorSettings().modules.buzz.enabled = true; await saved(); await tab('buzz');
        t.tap([...view.querySelectorAll('.snpc-vec-row [role=button]')].find(b => b.title.startsWith('Delete'))); await settle();
        assert.deepEqual(rows(), []); assert.equal(phone.buzz.posts.length, 1); assert.deepEqual(errors, []);
    });

    test(`${device}: Spark: one person's chat at a time, and who unmatches is gone from the list and the picker`, async () => {
        await start(device); vectorSettings().modules.spark.enabled = true; await saved(); await tab('spark');
        const pick = () => view.querySelector('.snpc-vec-tabpanel select');
        assert.deepEqual([...pick().options].map(o => o.textContent), ['Oswin', 'Maribel']);
        assert.equal(rows().length, 3); assert.match(rows()[0], /Not yet/);
        pick().value = pick().options[1].value; t.fire(pick(), 'change'); await settle(100);
        assert.equal(rows().length, 2);
        assert.equal(Object.keys(vectorSettings().socialManifests).length, 2);
        S.unmatch(S.personIn(S.chatState(phone.spark, globalThis.__ctx.chatId), 'Maribel')); await saved();
        assert.deepEqual([...pick().options].map(o => o.textContent), ['Oswin']); assert.equal(rows().length, 3);
        assert.equal(Object.keys(vectorSettings().socialManifests).length, 1); assert.deepEqual(errors, []);
    });

    test(`${device}: another chat shows its own posts and chats, never the last one's`, async () => {
        await start(device); for (const id of ['buzz', 'spark']) vectorSettings().modules[id].enabled = true; await saved(); await tab('spark');
        Object.assign(globalThis.__ctx, { chatId: `chat ${++n}`, chatMetadata: {} }); await bus.emit('CHAT_CHANGED', globalThis.__ctx.chatId); await settle();
        await bus.emit(V.VECTORS_CHANGED_EVENT); await settle(100);
        assert.deepEqual(rows(), []); assert.match(view.textContent, /No Spark chats here yet/);
        await tab('buzz'); assert.deepEqual(rows(), []); assert.deepEqual(errors, []);
    });

    test(`${device}: a number being typed stays while a new post comes in`, async () => {
        await start(device); vectorSettings().modules.buzz.enabled = true; await saved(); await tab('spark');
        const field = view.querySelector('[data-setting="modules.spark.chunkSize"] input, [data-setting="vectors.modules.spark.chunkSize"] input') || [...view.querySelectorAll('.sillynpc-setting')].find(s => /messages make one memory/.test(s.textContent)).querySelector('input');
        field.focus(); field.value = '15'; t.fire(field, 'input');
        post('c', 'Oswin', 'Rain again'); await saved();
        assert.equal(field.isConnected, true); assert.equal(field.value, '15'); assert.deepEqual(errors, []);
    });
}
