/**
 * A whole SillyTavern page for the tests of windows that are open while the story goes on: the chat with its messages, the real phone, Cognition
 * and the WorldKit menu, all loaded together as index.js does. Replies are put in the chat, swiped, edited and deleted in SillyTavern's own
 * order (see tests/helpers/swipe-host.mjs, which does the same without a page).
 *
 *   const p = await storyPage({ characters, phone, model })     model(messages): what the stand-in model answers when a reply is read; without it none is read
 *   await p.openChat('rain')            another chat; one that was open before comes back as it was
 *   await p.reply('Mira waves.')        your message and a reply, drawn and read; the reply's number
 *   await p.swipeNew(text), p.swipeTo(n), p.edit(id, text), p.remove()
 *   await p.openMenu({ tab: 'cognition' })    the WorldKit menu as it opens in SillyTavern, in a popup on the page
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from './harness.mjs';

const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function storyPage({ device = 'desktop', characters = [], phone = {}, model = null } = {}) {
    const t = await setup({ device });
    const d = t.document;
    { const m = require('jquery'); const jq = typeof m.fn === 'object' ? m : m(t.window); globalThis.$ = globalThis.jQuery = t.window.$ = t.window.jQuery = jq; }
    globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) });
    // One clock: the phone's times and the page's timers go together.
    const began = Date.now(); const zero = t.clock.now();
    Date.now = () => began + t.clock.now() - zero;
    const look = { focused: true };
    d.hasFocus = () => look.focused;
    const errors = [];
    const keep = (...a) => { const s = a.map(x => x?.stack || String(x)).join(' '); if (!/workflow files unavailable/.test(s)) errors.push(s); };
    console.warn = keep; console.error = keep;
    globalThis.__templates = { manage: fs.readFileSync(path.join(repo, 'manage.html'), 'utf8') };
    globalThis.__popups = [];

    for (const id of ['chat', 'extensions_settings']) { const box = d.createElement('div'); box.id = id; d.body.append(box); }
    const { getSettings } = await t.load('src/settings.js');
    Object.assign(getSettings(), { enabled: true, characters });
    // Unprompted texts are drawn by lot once a minute (initiativeTick), so a long file of tests met one now and then, and this page has no
    // model for the phone to ask. Off unless a test asks for them (phone: { initiative: true }).
    globalThis.__extSettings.sillynpc_phone = { enabled: true, threads: {}, active: {}, tts: false, initiative: false, ...phone };

    const ctx = globalThis.__ctx;
    const bus = globalThis.__eventSource;
    const settle = async (ms = 1500) => { for (let i = 0; i < 15; i++) { t.advance(ms / 15); await new Promise(r => setImmediate(r)); } };
    const cognition = await t.load('src/cognition.js');
    cognition.initCognition();
    Object.assign(cognition.cognitionSettings(), { enabled: true, familyTrees: false, circles: false });
    if (model) {
        const profile = { id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' };
        ctx.ConnectionManagerRequestService = { getProfile: () => profile, sendRequest: async (_id, messages) => ({ content: model(messages) }) };
        ctx.extensionSettings.connectionManager = { profiles: [profile] };
        getSettings().cognitionProfileId = 'p1';
        Object.assign(cognition.cognitionSettings(), { checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false, showSection: true });
        (await t.load('src/cognition-extract.js')).initCognitionExtract();
    }
    const { reprocessMessage } = await t.load('src/chat.js');
    const manage = await t.load('src/ui-manage.js');
    await t.load('modules/phone/phone.js');
    await settle(4000);

    /* ---- the chat, as SillyTavern draws it ---- */
    const mes = (id) => d.querySelector(`#chat .mes[mesid="${id}"]`);
    const markup = (text) => text.split(/\n\n+/).map(b => `<p>${b.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`).join('');
    const fill = (id) => { mes(id).querySelector('.mes_text').innerHTML = markup(ctx.chat[id].mes); };
    ctx.updateMessageBlock = (id) => fill(Number(id));
    ctx.saveChat = async () => {};
    const decorate = (id) => reprocessMessage(mes(id));
    const drawChat = () => {
        d.getElementById('chat').replaceChildren(...ctx.chat.map((m, i) => {
            const box = d.createElement('div'); box.className = 'mes'; box.setAttribute('mesid', String(i));
            const text = d.createElement('div'); text.className = 'mes_text'; box.append(text);
            return box;
        }));
        ctx.chat.forEach((_, i) => { fill(i); decorate(i); });
    };
    let clock = Date.UTC(2026, 11, 1);
    const infoOf = (m) => ({ send_date: m.send_date, extra: structuredClone(m.extra) });
    const put = (text, user = false) => {
        const m = { name: user ? 'You' : 'Story', is_user: user, is_system: false, mes: text, send_date: new Date(clock += 61000).toISOString(), extra: {} };
        if (!user) Object.assign(m, { swipe_id: 0, swipes: [text], swipe_info: [{ send_date: m.send_date, extra: {} }] });
        ctx.chat.push(m); drawChat();
        return ctx.chat.length - 1;
    };
    const store = (m) => { if (m.swipe_info?.[m.swipe_id]) { m.swipes[m.swipe_id] = m.mes; m.swipe_info[m.swipe_id] = infoOf(m); } };
    const show = (m, n) => { m.swipe_id = n; m.mes = m.swipes[n]; m.send_date = m.swipe_info[n].send_date; m.extra = structuredClone(m.swipe_info[n].extra) || {}; };
    const last = () => ctx.chat.length - 1;
    const chats = {};

    const page = {
        t, d, ctx, bus, errors, look, settle, getSettings, cognition, manage, mes, put, drawChat,
        phone: () => globalThis.__extSettings.sillynpc_phone,
        async openChat(id) {
            chats[id] ||= { chat: [], meta: {} };
            Object.assign(ctx, { chatId: id, chat: chats[id].chat, chatMetadata: chats[id].meta });
            drawChat(); await bus.emit('CHAT_CHANGED', id); await settle();
        },
        /** @param {{ wait?: boolean }} [how] wait: false leaves the reply unread, so more can happen close behind it */
        async reply(text, { wait = true } = {}) {
            put('Go on.', true); const id = put(text);
            await bus.emit('GENERATION_STARTED', 'normal', {}, false); await bus.emit('CHARACTER_MESSAGE_RENDERED', id, 'normal'); await bus.emit('GENERATION_ENDED', ctx.chat.length);
            if (wait) await settle(4000);
            return id;
        },
        async swipeNew(text, { wait = true } = {}) {
            const id = last(); const m = ctx.chat[id];
            store(m); m.swipe_id = m.swipes.length;
            await bus.emit('MESSAGE_SWIPED', id); await settle(600);
            Object.assign(m, { mes: text, send_date: new Date(clock += 61000).toISOString() }); m.swipes[m.swipe_id] = text; m.swipe_info[m.swipe_id] = infoOf(m);
            fill(id); decorate(id);
            await bus.emit('CHARACTER_MESSAGE_RENDERED', id, 'swipe');
            if (wait) await settle(4000);
        },
        async swipeTo(n, { wait = true } = {}) {
            const id = last(); const m = ctx.chat[id];
            store(m); show(m, n); fill(id); decorate(id);
            await bus.emit('MESSAGE_SWIPED', id);
            if (wait) await settle(4000);
        },
        async edit(id, text) { const m = ctx.chat[id]; m.mes = text; store(m); fill(id); decorate(id); await bus.emit('MESSAGE_UPDATED', id); await settle(4000); },
        async remove() { ctx.chat.pop(); drawChat(); await bus.emit('MESSAGE_DELETED', ctx.chat.length); await settle(4000); },
        async openMenu(where) { void manage.openManagePopup(where); await settle(); return globalThis.__popups.at(-1).content; },
        async closeMenu() { const popup = globalThis.__popups.pop(); popup?.options?.onClose?.(popup); await popup?.completeCancelled(); await settle(); },
        press: async (el) => { if (!el?.isConnected) throw new Error('nothing there to press'); t.tap(el); await settle(300); },
        type: (el, words) => { el.focus(); el.value = words; t.fire(el, 'input'); },
    };
    return page;
}
