/**
 * A stand-in for SillyTavern that swipes the way SillyTavern does, for the tests of what happens to the trackers and Cognition.
 *
 * The real vitals.js, inventory.js, internal-states.js, cognition-extract.js and cognition-emotion.js run on top of it; the files of
 * SillyTavern they import are replaced here, and the model answers from `answer`. The order of the steps is SillyTavern 1.20's (swipe,
 * saveReply, StreamingProcessor and endSwipe in its script.js), and three of them matter:
 *   - A swipe to a new reply says MESSAGE_SWIPED before anything is written: the message has the new swipe number and still the old text.
 *   - The Stop button only shows once everything that waits on GENERATION_STARTED is done, which a memory search can make many seconds.
 *   - A swipe that failed is put back in silence: the old number, text and extra return and the message is drawn again, with no event.
 * Waiting goes 20 times as fast as it says.
 */
import { register } from 'node:module';

const root = new URL('../../', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = ${JSON.stringify(root)}, wanted = {};
const real = {
    eventSource: 'globalThis.__host.bus', event_types: 'new Proxy({}, { get: (t, k) => String(k) })',
    getContext: '() => globalThis.__host.context', extension_settings: 'globalThis.__host.settings',
    saveChatDebounced: '() => {}', substituteParams: '(s) => String(s ?? "")', name1: '"Robin"',
    getRegexedString: '(s) => s', regex_placement: '{ AI_OUTPUT: 2 }', DOMPurify: '{ sanitize: (h) => h }',
    extension_prompt_types: '{ IN_CHAT: 1, IN_PROMPT: 0, BEFORE_PROMPT: 2 }', extension_prompt_roles: '{ SYSTEM: 0, USER: 1, ASSISTANT: 2 }',
    setExtensionPrompt: '(key, value, position, depth, scan, role) => { globalThis.__host.prompts[key] = { value, position, depth, role }; }',
    world_names: 'globalThis.__host.bookNames', loadWorldInfo: '(name) => globalThis.__host.openBook(name)', getRequestHeaders: '() => ({})',
    setSendButtonState: '(v) => globalThis.__host.sending(v)',
};
const any = 'const any = new Proxy(function () {}, { get: (t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => "" : any), apply: () => any, construct: () => any });';
const ask = 'export const requestOnConnection = (...a) => globalThis.__host.ask(...a); export const requestOnProfile = requestOnConnection;';
export async function resolve(s, c, next) {
    if (!s.startsWith('.') || !c.parentURL?.startsWith(root)) return next(s, c);
    const url = new URL(s, c.parentURL).href;
    if (url.startsWith(root) && !url.endsWith('/src/connections.js')) return next(s, c);
    const names = wanted[url] ??= new Set();
    const src = readFileSync(fileURLToPath(c.parentURL.split('?')[0]), 'utf8');
    for (const m of src.matchAll(/import\\s*(?:(\\w+)\\s*,?\\s*)?(?:\\{([^}]*)\\})?\\s*from\\s*['"]([^'"]+)['"]/g)) if (m[3] === s) (m[2] || '').split(',').map(n => n.trim().split(/\\s+as\\s+/)[0]).filter(Boolean).forEach(n => names.add(n));
    return { url: 'stand-in:' + [...names].join(',') + '#' + url, shortCircuit: true, format: 'module' };
}
export async function load(url, c, next) {
    if (!url.startsWith('stand-in:')) return next(url, c);
    if (url.endsWith('/expressions/index.js')) return { format: 'module', shortCircuit: true, source: 'export const getExpressionLabel = (t) => globalThis.__host.feeling(t);' };
    const names = url.slice(9).split('#')[0].split(',').filter(Boolean);
    const own = url.endsWith('/src/connections.js');
    // SillyTavern's own marks change while it runs, and whoever imports them sees the change.
    const marks = names.filter(n => n === 'is_send_press' || n === 'is_group_generating');
    const live = marks.map(n => 'export let ' + n + ' = false; globalThis.__host.marks.push((k, v) => { if (k === "' + n + '") ' + n + ' = v; });').join('');
    return { format: 'module', shortCircuit: true, source: any + live + (own ? ask : '') + names.filter(n => !marks.includes(n)).filter(n => !own || !/^requestOn(Connection|Profile)$/.test(n)).map(n => 'export const ' + n + ' = ' + (real[n] || 'any') + ';').join('\\n') + '\\nexport default {};' };
}`), import.meta.url);

const FASTER = 20;
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms = 0, ...a) => realTimeout(fn, (Number(ms) || 0) / FASTER, ...a);
const realNow = Date.now, began = realNow();
Date.now = () => began + (realNow() - began) * FASTER;
export const wait = (ms) => new Promise(r => globalThis.setTimeout(r, ms));

const listeners = {};
const bus = {
    on(e, f) { (listeners[e] ||= []).push(f); }, makeFirst(e, f) { (listeners[e] ||= []).unshift(f); }, makeLast(e, f) { bus.on(e, f); },
    removeListener(e, f) { listeners[e] = (listeners[e] || []).filter(x => x !== f); },
    async emit(e, ...a) { for (const f of [...(listeners[e] || [])]) { try { await f(...a); } catch (err) { console.error('listener of', e, err); } } },
};

const chat = [];
const context = { chat, chatId: 'chat-1', chatMetadata: {}, name1: 'Robin', name2: 'Story', saveMetadataDebounced() {}, async saveChat() {}, saveChatDebounced() {} };
const host = globalThis.__host = { bus, context, settings: {}, asked: [], marks: [], log: [], hiddenStop: false, ask: async () => '', feeling: async () => '', stopShown: false, sending: (on) => mark('is_send_press', on),
    // What was put in the prompt, by key; and the lorebooks, for the tests that have any.
    prompts: {}, bookNames: [], openBook: async () => null };

/** The message box. */
export const box = { value: '' };

// Only what the readers look at without a page: the Stop button, and that no message is drawn (unless a test brings a page of its own).
if (!globalThis.document) {
    const none = { addEventListener() {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, dataset: {} };
    globalThis.document = { body: none, addEventListener() {}, getElementById: (id) => (id === 'mes_stop' ? { stop: true, style: { set display(v) { host.stopShown = v !== 'none'; } } } : id === 'send_textarea' ? box : null), querySelector: () => null, querySelectorAll: () => [] };
    globalThis.getComputedStyle = (el) => ({ display: el.stop && host.stopShown && !host.hiddenStop ? 'flex' : 'none' });
}
globalThis.requestAnimationFrame ||= (fn) => realTimeout(fn, 0);
globalThis.toastr ||= { info() {}, warning() {}, error() {}, success() {}, options: {} };

let clock = Date.UTC(2026, 11, 26, 20);
const stamp = () => new Date(clock += 61000).toISOString();
const infoOf = (m) => ({ send_date: m.send_date, extra: structuredClone(m.extra) });

/** Puts a message in the chat as SillyTavern does, without saying so. */
export function put(mes, { user = false } = {}) {
    const m = { name: user ? 'Robin' : 'Story', is_user: user, is_system: false, mes, send_date: stamp(), extra: {} };
    if (!user) Object.assign(m, { swipe_id: 0, swipes: [mes], swipe_info: [{ send_date: m.send_date, extra: {} }] });
    chat.push(m);
    return chat.length - 1;
}

function mesToSwipe(m) {
    if (typeof m.swipes?.[m.swipe_id] !== 'string' || !m.swipe_info?.[m.swipe_id]) return;
    m.swipes[m.swipe_id] = m.mes;
    m.swipe_info[m.swipe_id] = infoOf(m);
}

function swipeToMes(m, id) {
    m.swipe_id = id;
    m.mes = m.swipes[id];
    m.send_date = m.swipe_info[id]?.send_date;
    m.extra = structuredClone(m.swipe_info[id]?.extra) ?? {};
}

/** Writes the swipe's text over the last message, as saveReply does. */
function saveSwipe(m, mes) {
    m.mes = mes;
    m.send_date = stamp();
    m.swipes[m.swipe_id] = mes;
    m.swipe_info[m.swipe_id] = infoOf(m);
}

/** Called when SillyTavern draws a message anew (a test with a page of its own sets it). */
export const page = { redraw() {} };

const mark = (name, v) => { for (const f of host.marks) f(name, v); };

/**
 * A story reply being written over the last message, from the ask to the end, with a line in host.log at both ends.
 * @param {string} type 'normal', 'swipe', 'regenerate' or 'continue'
 * @param {(text: string) => void} save puts the text in the chat, as saveReply does
 */
async function generate(type, text, save, { streaming = false, search = 0, writing = 3000, fail = false, stopAt = '', silent = false, first = writing / 2, drop = null } = {}) {
    host.log.push('asked');
    mark('is_send_press', true);
    await bus.emit('GENERATION_STARTED', type, {}, false);
    if (search) await wait(search);
    host.stopShown = true;
    if (drop) await drop();
    if (streaming && !fail) {
        save('...');
        await wait(first);
        for (const part of [text.slice(0, 12), stopAt || text]) { save(part); if (part !== (stopAt || text)) await wait(writing / 2); }
    } else await wait(writing);
    // Streaming and a failure hide the Stop button first; without streaming it goes once the reply is saved.
    const free = () => { mark('is_send_press', false); if (host.stopShown && !host.hiddenStop) bus.emit('GENERATION_ENDED', chat.length); host.stopShown = false; };
    if (streaming || fail) free();
    if (fail) { host.log.push('failed'); await bus.emit('GENERATION_STOPPED'); return false; }
    if (!streaming) save(text);
    host.log.push('complete');
    const id = chat.length - 1;
    if (!silent) {
        await bus.emit('MESSAGE_RECEIVED', id, type);
        await bus.emit('CHARACTER_MESSAGE_RENDERED', id, type);
    }
    free();
    return true;
}

/**
 * A swipe to the right past the last reply: writes a new one.
 * @param {string} text
 * @param {{ streaming?: boolean, search?: number, writing?: number, fail?: boolean, stopAt?: string, silent?: boolean }} [how] search: how long the memory
 *   search before the request takes. fail: the request fails, or is stopped before a word came. stopAt: streaming, stopped at this text.
 *   first: how long the first word takes, streaming.
 *   silent: the connection broke there instead, which SillyTavern says nothing of (your own Stop does say the reply is there).
 */
export async function swipeNew(text, how = {}) {
    const id = chat.length - 1, m = chat[id], was = m.swipe_id;
    mesToSwipe(m);
    m.swipe_id = m.swipes.length;
    await bus.emit('MESSAGE_SWIPED', id);
    if (await generate('swipe', text, (t) => saveSwipe(m, t), how)) return;
    await wait(400);   // the shake and the red flash
    swipeToMes(m, was);
    page.redraw(id);
}

/** A swipe to a reply that is already there. */
export async function swipeTo(swipeId) {
    const id = chat.length - 1, m = chat[id];
    mesToSwipe(m);
    swipeToMes(m, swipeId);
    page.redraw(id);
    await bus.emit('MESSAGE_SWIPED', id);
}

/** Deletes a swipe of the last reply, as SillyTavern's Delete Swipe does: the next one shows, the chat is drawn anew, and then it says so. */
export async function deleteSwipe(swipeId) {
    const id = chat.length - 1, m = chat[id];
    mesToSwipe(m);
    m.swipes.splice(swipeId, 1); m.swipe_info.splice(swipeId, 1);
    const newSwipeId = Math.min(swipeId, m.swipes.length - 1);
    swipeToMes(m, newSwipeId);
    await bus.emit('CHAT_CHANGED', context.chatId);
    await bus.emit('MESSAGE_SWIPE_DELETED', { messageId: id, swipeId, newSwipeId });
}

/** Your message, and the story reply after it. */
export async function reply(text, how = {}) {
    put('Robin looks around.', { user: true });
    await generate('normal', text, writeLast(), how);
    return chat.length - 1;
}

/**
 * Starts a generation as Generate in SillyTavern 1.20's script.js does, up to the prompt: GENERATION_STARTED goes out first, then a slash
 * command ends it, and only then is what is in the message box put in the chat.
 */
export async function startGeneration(type, options = {}, { dryRun = false, depth = 0 } = {}) {
    await bus.emit('GENERATION_STARTED', type, options, dryRun);
    if (dryRun || depth || ['regenerate', 'swipe', 'quiet', 'impersonate'].includes(type)) return;
    const words = box.value;
    if (words.trim().startsWith('/')) { box.value = ''; return; }
    box.value = '';
    if (!words || options.automatic_trigger) return;
    const id = put(words.replaceAll('{{user}}', context.name1).replaceAll('{{char}}', context.name2), { user: true });
    await bus.emit('MESSAGE_SENT', id);
}

/** For a test of what happens while SillyTavern is, or is not, sending. */
export const sending = (on) => mark('is_send_press', on);

/** The first save puts a new message in the chat, the next ones write it on. */
function writeLast() {
    let m = null;
    return (t) => { if (!m) { put(t); m = chat.at(-1); } else saveSwipe(m, t); };
}

/** The last reply is written anew; the old one goes once everything that waits on GENERATION_STARTED is done. */
export async function regenerate(text, how = {}) {
    await generate('regenerate', text, writeLast(), { ...how, async drop() { chat.pop(); await bus.emit('MESSAGE_DELETED', chat.length); } });
}

/** More is written after the last reply, as Continue and Auto-Continue do. */
export async function carryOn(more, how = {}) {
    const m = chat.at(-1), was = m.mes;
    await generate('continue', more, (t) => saveSwipe(m, was + (t === '...' ? '' : t)), how);
}

/** The page is loaded again: the chat comes back from its file. */
export async function reload() {
    const saved = structuredClone(chat);
    chat.length = 0; chat.push(...saved);
    context.chatMetadata = structuredClone(context.chatMetadata);
    await bus.emit('CHAT_CHANGED', context.chatId);
}

/** Another chat: empty, with nothing recorded. */
export async function freshChat(name) {
    host.log.length = 0; host.hiddenStop = false; mark('is_send_press', false);
    chat.length = 0;
    context.chatId = name;
    context.chatMetadata = {};
    host.asked.length = 0; host.stopShown = false;
    await bus.emit('CHAT_CHANGED', name);
}

export { host, chat, context, bus };
