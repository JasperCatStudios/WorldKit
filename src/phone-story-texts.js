import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { getActiveCharacters } from './characters.js';
import { whoIs, keyOf, forStory, WHO_CHOSEN_EVENT } from './who.js';
import { queueAfterReply, initAfterReply } from './after-reply.js';
import { onSwipe, onSwipeDeleted, withoutSwipe } from './swipe-settle.js';
import { promptSteps } from './tag-filter.js';
import { groupLabel } from './phone-groups.js';
import { storyTextInstruction, planTexts, hasTag, rewriteTexts, inWords, textsOf, takeBack, bringBack, diffTexts, removeText } from './phone-story-texts-core.js';

/**
 * Texts that the story model writes into its reply go to the phone (fork). The format, the reading and the rules are in
 * phone-story-texts-core.js; this file follows SillyTavern's replies, and the phone gives it the chats (connectStoryTexts).
 *
 * The saved reply is never changed: the text stays in it, as the model wrote it, and only the page shows a line in its place. So no words can
 * be lost, the story model reads its own text once, where it stands, and a swipe, an edit or the switch need nothing put back.
 *
 * Kept with the message, by swipe:   message.extra.wk_phone_texts = { [swipe]: { id, sent: [key], kept: [key] } }
 * Kept with the text on the phone:   text.story = { id, key, gone? }   gone: its reply is not the story now, but it was answered
 */

const EXTRA_KEY = 'wk_phone_texts';
const PROMPT_KEY = 'sillynpc_phone_story_texts';
const CHIP = 'wk-ptext';

let phone = null;
/** The replies of the open chat that ever sent a text: one that is gone from the chat was deleted. */
let known = new Set();

const swipeOf = (m) => String(m?.swipe_id ?? 0);
const slotOf = (m) => m?.extra?.[EXTRA_KEY]?.[swipeOf(m)] || null;
const playerName = () => String(getContext()?.name1 || '');
const isReply = (m) => Boolean(m) && !m.is_user && !m.is_system;
export const storyTextsOn = () => Boolean(phone?.on()) && getSettings().enabled !== false;

/** The newest reply, or -1: the last message, or the one before your own newest. */
function newestReply() {
    const chat = getContext()?.chat || [];
    let i = chat.length - 1;
    while (i >= 0 && (chat[i]?.is_user || chat[i]?.is_system)) i--;
    return i;
}

/* ---- who a text is from, and where it goes -------------------------------------------- */

function senderOf(name, messageId) {
    const { card, among } = whoIs(name, { messageId });
    if (card) return keyOf(card);
    if (among.length) return '';   // several of that name, and nothing says which
    // "Mira" for Mira Vale, when nobody else in this chat has that name in theirs.
    const n = String(name).trim().toLowerCase();
    const fits = getActiveCharacters().filter(c => String(c?.name || '').toLowerCase().split(/\s+/).includes(n));
    return n.length > 1 && fits.length === 1 ? keyOf(fits[0]) : '';
}

/** The chat a text lands in: theirs with the player, or a group chat they are in. '' when the phone has none for it. */
function threadOf(sender, others, forMe, messageId) {
    if (!phone.reachable(sender)) return '';
    if (!others.length) return forMe ? phone.chatWith(sender) : '';
    const low = (s) => String(s).trim().toLowerCase().replace(/^the\s+/, '').replace(/\s+(?:group\s*)?(?:chat|group)$/, '');
    const groups = phone.groups().filter(g => g.members.includes(sender));
    if (!forMe && others.length === 1) return groups.find(g => low(groupLabel(g.id)) === low(others[0]))?.id || '';
    if (!forMe) return '';
    const names = others.map(o => senderOf(o, messageId));
    if (names.some(n => !n)) return '';
    const all = new Set([sender, ...names]);
    // To the player and others: the group of exactly those people, else it is in the player's chat with the sender all the same.
    return groups.find(g => g.members.length === all.size && g.members.every(m => all.has(m)))?.id || phone.chatWith(sender);
}

function planOf(messageId, message) {
    const slot = slotOf(message);
    const there = slot ? new Map(textsOf(phone.settings().threads, slot.id).map(x => [x.m.story.key, x.id])) : new Map();
    return planTexts(message.mes, {
        user: playerName(), guess: phone.guess() || Boolean(slot),
        sender: (n) => senderOf(n, messageId),
        thread: (s, others, forMe) => threadOf(s, others, forMe, messageId),
    // What was decided for a text stays, whatever was switched off or muted since.
    }).filter(t => t.kind === 'tag' || phone.guess() || slot.sent.includes(t.key) || slot.kept.includes(t.key))
        .map(t => (there.has(t.key) ? { ...t, place: 'phone', thread: there.get(t.key) } : t));
}

/* ---- keeping the phone in step with the chat ------------------------------------------- */

function saveSlot(message, slot) {
    const swipe = swipeOf(message);
    message.extra ||= {};
    // SillyTavern keeps a copy of `extra` with each swipe: both say the same.
    for (const extra of new Set([message.extra, message.swipe_info?.[Number(swipe)]?.extra])) {
        if (!extra || typeof extra !== 'object') continue;
        extra[EXTRA_KEY] = { ...extra[EXTRA_KEY], [swipe]: structuredClone(slot) };
    }
}

function changed(chats) {
    if (!chats.length) return;
    phone.changed([...new Set(chats)]);
}

const idsIn = (message) => {
    const out = [];
    for (const extra of [message?.extra, ...(message?.swipe_info || []).map(i => i?.extra)]) for (const s of Object.values(extra?.[EXTRA_KEY] || {})) if (s?.id) out.push(s.id);
    return out;
};

/** The texts of every reply that shows are on the phone, and those of any other are not. */
function settle() {
    if (!phone) return;
    const p = phone.settings();
    const chat = getContext()?.chat || [];
    const showing = new Set(chat.map(m => slotOf(m)?.id).filter(Boolean));
    for (const m of chat) for (const id of idsIn(m)) known.add(id);
    const chats = [];
    for (const id of known) {
        if (showing.has(id)) { chats.push(...bringBack(p, id)); continue; }
        if (!textsOf(p.threads, id).some(x => !x.m.story.gone)) continue;
        const r = takeBack(p, id);
        chats.push(...r.chats);
        phone.forget(r.dropped);
    }
    changed(chats);
}

/**
 * Reads a finished reply, or reads it again after an edit: new texts arrive on the phone, and what is not in it any more leaves.
 * `wasNewest`: it was the newest reply when it came. The next one can be there by now (a group chat, a quick answer), and its texts still count.
 */
function read(messageId, wasNewest = false) {
    const context = getContext();
    const message = context?.chat?.[messageId];
    if (!phone || !isReply(message)) return;
    const had = slotOf(message);
    if (!storyTextsOn() || (!had && !wasNewest && messageId !== newestReply())) return;
    const p = phone.settings();
    const slot = had ? structuredClone(had) : { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, sent: [], kept: [] };
    const wanted = planOf(messageId, message).filter(t => t.place === 'phone' && !slot.kept.includes(t.key));
    if (!had && !wanted.length) return;
    const chats = had ? bringBack(p, slot.id) : [];
    const { fresh, stale, changed: edited } = diffTexts(textsOf(p.threads, slot.id), wanted, slot.sent);
    for (const x of edited) { x.m.text = x.to.words; x.m.story.key = x.to.key; chats.push(x.id); }
    for (const x of stale) {
        const th = p.threads[x.id];
        if (th.slice(th.indexOf(x.m) + 1).some(m => m?.who === 'user')) continue;   // answered: it stays with its answer
        removeText(p, x.id, x.m);
        phone.forget([x.m]);
        chats.push(x.id);
    }
    const arrived = fresh.map(t => ({ thread: t.thread, name: t.sender, text: t.words, story: { id: slot.id, key: t.key } }));
    // An older reply that was edited is not the story's now, so its text gets the time of that reply.
    if (arrived.length) phone.arrive(arrived, messageId === newestReply() ? null : context.chat.slice(0, messageId + 1));
    known.add(slot.id);
    slot.sent = wanted.map(t => t.key);
    if (!had || JSON.stringify(had) !== JSON.stringify(slot)) {
        saveSlot(message, slot);
        context.saveChat?.();
    }
    changed(chats);
    redraw(messageId);
    if (arrived.length) debugLog(`Story texts: ${arrived.length} to the phone from message ${messageId}`);
}

function readWhenDone(messageId) {
    const context = getContext();
    const message = context?.chat?.[messageId];
    if (!storyTextsOn() || !isReply(message)) return;
    const { chatId } = context;
    const wasNewest = messageId === newestReply();
    // Not tied to the swipe: whatever shows once nothing is being written is what is read.
    const same = () => getContext()?.chatId === chatId && getContext().chat?.[messageId] === message;
    queueAfterReply(() => { if (same()) { settle(); read(messageId, wasNewest); } }, same).catch(err => console.warn(LOG_PREFIX, 'Story texts not read', err));
}

/** Puts a text back in the story (or, with `to` 'phone', on the phone again). An answered one also stays on the phone. */
export function moveStoryText(messageId, keys, to) {
    const message = getContext()?.chat?.[messageId];
    if (!phone || !isReply(message)) return;
    const slot = structuredClone(slotOf(message) || { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, sent: [], kept: [] });
    const p = phone.settings();
    if (to === 'phone') {
        slot.kept = slot.kept.filter(k => !keys.includes(k));
        const items = planOf(messageId, message).filter(t => t.place === 'phone' && keys.includes(t.key));
        const there = new Set(textsOf(p.threads, slot.id).map(x => x.m.story.key));
        const send = items.filter(t => !there.has(t.key));
        // The player moved it by hand: it is no news to them.
        if (send.length) phone.arrive(send.map(t => ({ thread: t.thread, name: t.sender, text: t.words, story: { id: slot.id, key: t.key } })), messageId === newestReply() ? null : getContext().chat.slice(0, messageId + 1), { quiet: true });
        slot.sent = [...new Set([...slot.sent, ...items.map(t => t.key)])];
        known.add(slot.id);
    } else {
        slot.kept = [...new Set([...slot.kept, ...keys])];
        slot.sent = slot.sent.filter(k => !keys.includes(k));
        const chats = [];
        for (const x of textsOf(p.threads, slot.id).filter(y => keys.includes(y.m.story.key))) {
            const th = p.threads[x.id];
            if (th.slice(th.indexOf(x.m) + 1).some(m => m?.who === 'user')) continue;
            removeText(p, x.id, x.m); phone.forget([x.m]); chats.push(x.id);
        }
        changed(chats);
    }
    saveSlot(message, slot);
    getContext().saveChat?.();
    redraw(messageId);
}

/* ---- in the prompts --------------------------------------------------------------------- */

function placeInstruction(type) {
    const on = storyTextsOn() && type !== 'quiet' && type !== 'impersonate';
    const text = on ? storyTextInstruction({ user: playerName() || 'the player', groups: phone.groups().map(g => groupLabel(g.id)) }) : '';
    setExtensionPrompt(PROMPT_KEY, forStory(text), extension_prompt_types.IN_CHAT, 1, false, extension_prompt_roles.SYSTEM);
}

/** Switched off, the replies from before must not teach the model a format that nothing reads: the prompt's copy tells the texts in words. */
function tellInWords(chat) {
    if (storyTextsOn() || !Array.isArray(chat)) return;
    for (let i = 0; i < chat.length; i++) {
        const m = chat[i];
        if (!isReply(m) || typeof m.mes !== 'string' || !hasTag(m.mes)) continue;
        const items = planTexts(m.mes, { user: playerName(), sender: () => '', thread: () => '', guess: false });
        if (items.length) chat[i] = { ...m, mes: rewriteTexts(m.mes, items, t => inWords(t, playerName())) };
    }
}

/** Whether the story model reads this text in the open chat already, in the reply that sent it. */
export function inStoryNow(text) {
    const id = text?.story?.id;
    if (!id || text.story.gone) return false;
    const context = getContext();
    const at = (context?.chat || []).findIndex(m => slotOf(m)?.id === id);
    const from = Number(context?.chatMetadata?.lastInContextMessageId);
    return at >= 0 && !(Number.isFinite(from) && at < from) && !context.chat[at].is_system;
}

/** A story message as somebody on the phone reads it: without the texts their chat holds already, or that were not for them. */
export function storyWithoutTexts(message, names) {
    const mes = String(message?.mes ?? '');
    const slot = slotOf(message);
    if (!phone || (!slot && !hasTag(mes))) return mes;
    const messageId = (getContext()?.chat || []).indexOf(message);
    const about = (n) => names.some(x => x === n) || names.includes(senderOf(n, messageId));
    return rewriteTexts(mes, planOf(messageId, message), (t) => {
        if (slot?.sent.includes(t.key)) return '';
        if (t.kind !== 'tag') return null;
        return about(t.from) || about(t.to) ? inWords(t, playerName()) : '';
    });
}

/* ---- on the page ------------------------------------------------------------------------ */

const LETTER = /[\p{L}\p{N}]/u;
const BLOCKS = 'p, li, blockquote, div, h1, h2, h3, h4, h5, h6, tr';

/** The words of a rendered message as characters that know where they stand; line breaks and block ends are '\n'. */
function charsOf(root) {
    const chars = [];
    const walk = (node) => {
        for (const child of [...node.childNodes]) {
            if (child.nodeType === 3) { for (let i = 0; i < child.nodeValue.length; i++) chars.push({ c: child.nodeValue[i], node: child, i }); continue; }
            if (child.nodeType !== 1 || child.matches(`code, pre, details, style, script, .${CHIP}`)) continue;
            if (child.tagName === 'BR') { chars.push({ c: '\n' }); continue; }
            const block = child.matches(BLOCKS);
            if (block) chars.push({ c: '\n' });
            walk(child);
            if (block) chars.push({ c: '\n' });
        }
    };
    walk(root);
    return chars;
}

/** Where a piece of the raw reply stands on the page: [from, to) in the characters, or null. Goes by letters and digits alone. */
function placeOf(chars, raw, after) {
    const want = [...raw.replace(/<br\s*\/?>/gi, ' ').replace(/&gt;/g, '>')].filter(c => LETTER.test(c)).join('').toLowerCase();
    if (!want) return null;
    const at = []; let have = '';
    chars.forEach((x, i) => { if (i >= after && LETTER.test(x.c)) { const c = x.c.toLowerCase(); have += c; for (let k = 0; k < c.length; k++) at.push(i); } });
    const n = have.indexOf(want);
    if (n < 0) return null;
    let from = at[n]; let to = at[n + want.length - 1] + 1;
    // The marks round it go too, up to the next word or the end of the line. An opening quote or bracket after it is the next one's.
    const lead = /^[^\p{L}\p{N}]*/u.exec(raw)[0].replace(/[*_>\s]/g, '').length;
    for (let k = 0; k < lead && from > 0;) { const c = chars[from - 1].c; if (c === '\n' || LETTER.test(c)) break; from--; if (!/\s/.test(c)) k++; }
    const tail = /[^\p{L}\p{N}]*$/u.exec(raw)[0].replace(/[*_\s]/g, '').length;
    for (let k = 0; k < tail && to < chars.length;) { const c = chars[to].c; if (c === '\n' || LETTER.test(c)) break; to++; if (!/\s/.test(c)) k++; }
    return [from, to];
}

const element = (tag, className, text = '') => { const e = document.createElement(tag); e.className = className; if (text) e.textContent = text; return e; };
function button(icon, title, onClick) {
    const b = element('button', `${CHIP}-btn`);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.append(element('i', `fa-solid ${icon}`));
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
}

/** The line that stands for texts that are on the phone. */
function phoneLine(messageId, texts) {
    const chip = element('span', CHIP);
    const open = element('button', `${CHIP}-open`);
    open.type = 'button';
    const group = texts[0].thread.startsWith('#group:');
    const name = phone.shownAs(texts[0].sender);
    const many = texts.length > 1 ? `${texts.length} texts` : 'a text';
    open.append(element('i', 'fa-solid fa-comment-sms'), element('span', '', group ? `${name} sent ${many} to ${groupLabel(texts[0].thread)}` : texts.length > 1 ? `${name} sent you ${many}` : `${name} texted you`));
    open.title = 'Open it on the phone';
    open.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); phone.open(texts[0].thread); });
    chip.append(open, button('fa-rotate-left', 'Show it here in the story instead', () => moveStoryText(messageId, texts.map(t => t.key), 'story')));
    return chip;
}

/** The line for a text in the format that stays in the story: its words, told plainly. */
function wordsLine(messageId, t, canMove, only = false) {
    const chip = element('span', `${CHIP} ${CHIP}-words`);
    if (only) { chip.append(button('fa-mobile-screen-button', 'Move it to the phone', () => moveStoryText(messageId, [t.key], 'phone'))); return chip; }
    const to = t.to && t.to.toLowerCase() !== 'you' ? ` to ${t.to}` : '';
    chip.append(element('i', 'fa-solid fa-comment-sms'), element('b', '', `${t.from}${to}`), element('span', '', t.words));
    if (canMove) chip.append(button('fa-mobile-screen-button', 'Move it to the phone', () => moveStoryText(messageId, [t.key], 'phone')));
    return chip;
}

/** Draws the lines of one message. Run before the speakers of the message are looked for, so a text is nobody speaking in the scene. */
export function drawStoryTexts(mesEl) {
    const root = mesEl?.querySelector?.('.mes_text');
    const messageId = Number(mesEl?.getAttribute?.('mesid'));
    const message = getContext()?.chat?.[messageId];
    if (!phone || !root || !isReply(message) || root.querySelector('textarea')) return;
    const slot = slotOf(message);
    if (!slot && !hasTag(message.mes) && !(storyTextsOn() && messageId === newestReply())) return;
    const on = storyTextsOn();
    const shows = planOf(messageId, message).map((t) => {
        const kept = slot?.kept.includes(t.key);
        const onPhone = !kept && t.place === 'phone' && (slot?.sent.includes(t.key) || (on && messageId === newestReply()));
        if (onPhone) return { t, as: 'phone' };
        if (t.kind === 'tag') return { t, as: 'words', move: on && t.place === 'phone' };
        return kept && on ? { t, as: 'button' } : null;
    }).filter(Boolean);
    const sign = JSON.stringify([swipeOf(message), shows.map(s => [s.t.key, s.as, s.move, s.t.thread, s.as === 'phone' ? phone.shownAs(s.t.sender) : ''])]);
    if (root.querySelector(`.${CHIP}`)) {
        if (mesEl.dataset.wkPtext === sign) return;
        freshText(messageId, message);
    }
    mesEl.dataset.wkPtext = sign;
    if (!shows.length) return;
    const chars = charsOf(root);
    let after = 0;
    const lines = [];   // { from, to, make }
    for (const s of shows) {
        const at = placeOf(chars, message.mes.slice(s.t.start, s.t.end), after);
        if (!at) continue;   // a regex changed how it reads on the page: it stays as it is
        const last = lines.at(-1);
        const between = last ? chars.slice(last.to, at[0]).some(x => /\S/.test(x.c)) : true;
        if (s.as === 'phone' && last?.as === 'phone' && last.texts[0].thread === s.t.thread && last.texts[0].sender === s.t.sender && !between) {
            last.texts.push(s.t); last.cuts.push(at);
        } else lines.push({ as: s.as, texts: [s.t], cuts: [at], move: s.move });
        lines.at(-1).to = at[1];
        after = at[1];
    }
    // From the last to the first, so the places found before stay right.
    for (const l of lines.reverse()) for (const [n, cut] of [...l.cuts.entries()].reverse()) {
        const make = n > 0 ? null : l.as === 'phone' ? phoneLine(messageId, l.texts) : wordsLine(messageId, l.texts[0], l.move, l.as === 'button');
        cutOut(root, chars.slice(...cut).filter(x => x.node), make, l.as === 'button');
    }
}

/** Takes these characters off the page and puts `line` where they began (or, with `keep`, only puts it after them). */
function cutOut(root, own, line, keep) {
    if (!own.length) return;
    const spans = new Map();
    for (const x of own) { const s = spans.get(x.node); if (s) s[1] = x.i + 1; else spans.set(x.node, [x.i, x.i + 1]); }
    if (keep) { const node = [...spans.keys()].at(-1); node.parentNode.insertBefore(line, node.nextSibling); return; }
    const [first] = spans.keys();
    for (const [node, [from, to]] of spans) {
        const text = node.nodeValue;
        node.nodeValue = text.slice(0, from);
        const rest = text.slice(to);
        const after = rest ? document.createTextNode(rest) : null;
        if (after) node.parentNode.insertBefore(after, node.nextSibling);
        if (node !== first || !line) continue;
        // Not inside the bold or the quote the text stood in, when it was all of it.
        let at = node;
        const alone = (el) => ![...el.childNodes].some(c => c !== at && String(c.textContent ?? c.nodeValue ?? '').trim() && !own.some(x => c.contains(x.node)));
        while (!node.nodeValue.trim() && at.parentNode !== root && !at.parentNode.matches(BLOCKS) && alone(at.parentNode)) at = at.parentNode;
        at.parentNode.insertBefore(line, at === node ? node.nextSibling : at);
    }
    // What held nothing but the text goes with it.
    for (const node of spans.keys()) {
        for (let el = node.parentNode; el && el !== root; ) {
            const up = el.parentNode;
            if (String(el.textContent).trim() || el.querySelector(`img, video, .${CHIP}`)) break;
            el.remove(); el = up;
        }
    }
}

/** The message as SillyTavern draws it, with nothing of ours in it. */
function freshText(messageId, message) {
    try { getContext().updateMessageBlock?.(messageId, message); } catch (err) { debugLog('Story texts: message not drawn anew', err); }
}

let decorate = null;
/** chat.js hands in how a message is decorated, which this file cannot import. */
export function setStoryTextRedraw(fn) { decorate = fn; }

function redraw(messageId) {
    const mesEl = document.querySelector?.(`#chat .mes[mesid="${messageId}"]`);
    if (mesEl) decorate?.(mesEl);
}
export function redrawStoryTexts() {
    for (const mesEl of document.querySelectorAll?.('#chat .mes') || []) if (mesEl.querySelector(`.${CHIP}`) || hasTag(getContext()?.chat?.[Number(mesEl.getAttribute('mesid'))]?.mes)) decorate?.(mesEl);
}

/* ---- wiring ----------------------------------------------------------------------------- */

const safely = (what, fn) => (...args) => { try { return fn(...args); } catch (err) { console.warn(LOG_PREFIX, `Story texts: ${what} failed`, err); return undefined; } };

/**
 * Called once by the phone when it is ready.
 * @param {object} fns on, guess, settings, reachable(name), chatWith(name), groups(), shownAs(name), arrive(texts, chat, how), changed(ids),
 *   forget(messages), open(id)
 */
export function connectStoryTexts(fns) {
    const first = !phone;
    phone = fns;
    if (!first) return;
    initAfterReply();
    connectStoryTexts.chatId = getContext()?.chatId;
    settle();
    promptSteps.push(tellInWords);
    eventSource.on(event_types.GENERATION_STARTED, safely('the instruction', (type, _options, dryRun) => {
        if (dryRun) return;
        placeInstruction(type);
    }));
    // Before the phone gives its texts to the story: the reply that is written anew is not the story any more.
    eventSource.makeFirst(event_types.GENERATION_STARTED, safely('a regenerate', (type, _options, dryRun) => {
        if (dryRun || type !== 'regenerate') return;
        const chat = getContext()?.chat || [];
        const id = slotOf(chat.at(-1))?.id;
        if (!id || !isReply(chat.at(-1))) return;
        const r = takeBack(phone.settings(), id);
        phone.forget(r.dropped);
        changed(r.chats);
    }));
    // A regenerate that was stopped before the old reply went still shows it.
    for (const e of [event_types.GENERATION_STOPPED, event_types.GENERATION_ENDED]) eventSource.on(e, safely('settling', settle));
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, safely('a reply', (id) => readWhenDone(Number(id))));
    eventSource.on(event_types.MESSAGE_UPDATED, safely('an edit', (id) => readWhenDone(Number(id))));
    eventSource.on(event_types.MESSAGE_DELETED, safely('a delete', settle));
    onSwipe(safely('a swipe', (id, how) => { settle(); if (how !== 'writing') readWhenDone(Number(id)); }));
    onSwipeDeleted(safely('a deleted swipe', (id, at) => {
        const message = getContext().chat[id];
        for (const x of idsIn(message)) known.add(x);
        withoutSwipe(message, EXTRA_KEY, at);
        settle();
        getContext().saveChat?.();
        readWhenDone(id);
    }));
    eventSource.on(event_types.CHAT_CHANGED, safely('another chat', () => {
        const chat = getContext()?.chat || [];
        const chatId = getContext()?.chatId;
        // A deleted swipe draws the chat anew too: what was known stays known in the same chat.
        if (connectStoryTexts.chatId !== chatId) known = new Set();
        connectStoryTexts.chatId = chatId;
        if (chat.length) settle();
    }));
    // The player said which of two people of one name is meant here.
    eventSource.on(WHO_CHOSEN_EVENT, safely('a chosen name', () => { const id = newestReply(); if (id >= 0) readWhenDone(id); }));
}
