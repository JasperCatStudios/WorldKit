/**
 * Texts that the story model writes into its reply (fork), the pure part: what it is asked to write, and finding the texts in a reply.
 *
 * The format is one line for each text:
 *
 *     [TEXT Mira > Jessie: Running late, save me a seat]
 *
 * It clashes with nothing else WorldKit reads: speaker markers are double or white square brackets round a name, delivery and sound tags have no
 * ">" in them, and the scene header and the Internal States block have shapes of their own. Models bend a format, so close spellings are read too.
 *
 * A text written without the format is taken only when the whole line can be nothing else ("**Text from Mira:** "Running late.""). Anything
 * less sure stays in the story: a missed text costs little, a line of the story gone costs more.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

export const STORY_TEXT_DEFAULTS = Object.freeze({ on: true, guess: true });

export function normalizeStoryTexts(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return { on: r.on !== false, guess: r.guess !== false };
}

/** What the story model is told. Sent only while the phone is on. */
export function storyTextInstruction({ user = 'the player', groups = [] } = {}) {
    const list = groups.filter(Boolean).slice(0, 6);
    return `[Text messages: when somebody texts ${user} in the story, write each text on its own line in exactly this form: [TEXT Sender > ${user}: the words they typed]\n`
        + 'It appears on the phone, so do not repeat its words in the prose. For a text to somebody else, put their name after the >.'
        + (list.length ? ` For a group chat, put its name there: ${list.join(', ')}.` : '')
        + ` Never write a text from ${user}. Send one only when the story calls for it.]`;
}

/* ---- finding them ------------------------------------------------------------------- */

const blank = (s) => s.replace(/[^\n]/g, ' ');

/** The reply with everything that is not story blanked out, each character still in its place. */
export function storyOnly(text) {
    let t = String(text ?? '');
    for (const re of [
        /<(think|thinking|thought|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
        /<!--\s*GFX_START\s*-->[\s\S]*?<!--\s*GFX_END\s*-->/gi,
        /<internal_states\b[^>]*>[\s\S]*?<\/internal_states>/gi,
        /<!--[\s\S]*?-->/g,
        /```[\s\S]*?(?:```|$)/g,
        /`[^`\n]*`/g,
    ]) t = t.replace(re, blank);
    // Blocks of a tracker, from the inside out.
    for (let i = 0; i < 40 && /<details\b/i.test(t); i++) {
        const next = t.replace(/<details\b[^>]*>(?:(?!<\/?details\b)[\s\S])*<\/details>/gi, blank);
        if (next === t) break;
        t = next;
    }
    return t;
}

const EMOJI = '(?:📱|📲|💬|🗨️?|✉️?|📩|📨)';
const TIME = '(?:[\\s,|@·•-]*[(\\[]?\\s*(?:at\\s+)?\\d{1,2}[:.]\\d{2}(?:\\s*[ap]\\.?m\\.?)?\\s*[)\\]]?)?';
const NAME = '[^\\[\\]⟦⟧【】<>\\n:：→➜➔]{1,60}?';
const ARROW = '(?:\\s*(?:-{1,2}>|=>|&gt;|>|→|➜|➔|»)\\s*|\\s+to\\s+)';
const OPEN = '[\\[⟦【]';
const PAIR = { '[': ']', '⟦': '⟧', '【': '】' };
/** "[TEXT Mira > Jessie" up to the colon or the closing bracket after it. */
const TAG = new RegExp(`(${OPEN})\\s*(?:${EMOJI}\\s*)?(?:TEXT|SMS)(?:\\s*(?:MESSAGE|MSG))?\\s*(?:[:|-]\\s*)?(?:from\\s+)?(${NAME})(?:${ARROW}(${NAME}))?${TIME}\\s*([:：]|[\\]⟧】]\\s*[:：]?)`, 'giu');
const MAX_WORDS = 1500;

const QUOTES = [['"', '"'], ['“', '”'], ['„', '“'], ['«', '»'], ['„', '”'], ['”', '”']];
/** The words inside when all of it is one quotation, else null. */
function quoted(s) {
    for (const [a, b] of QUOTES) if (s.length > 2 && s.startsWith(a) && s.endsWith(b)) {
        const inner = s.slice(1, -1);
        if (!inner.includes(a) && !inner.includes(b)) return inner.trim();
    }
    return null;
}
/** The words inside when all of it stands in emphasis, else null. */
function emphasised(s) {
    const m = /^(\*{1,3}|_{1,3})([^\s*_](?:[\s\S]*[^\s*_])?)\1$/.exec(s);
    return m && !m[2].includes(m[1]) ? m[2].trim() : null;
}
/** A text as it goes on the phone: no quotes, emphasis or line breaks of HTML round it. */
export function cleanWords(raw) {
    let s = String(raw ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/^[ \t]*>[ \t]?/gm, '').replace(/[ \t]+\n/g, '\n').trim();
    for (let i = 0; i < 3; i++) { const inner = emphasised(s) ?? quoted(s); if (inner === null) break; s = inner; }
    return s.slice(0, MAX_WORDS);
}
const cleanName = (s) => String(s ?? '').replace(/[*_"“”]/g, '').replace(/\s+/g, ' ').trim().replace(/^@/, '').replace(/[,;.-]+$/, '').trim();

/** Where the bracket opened before `at` is closed, counting brackets inside; -1 when it is not (a blank line ends the search). */
function closeOf(text, at, open) {
    const close = PAIR[open];
    let depth = 1;
    for (let i = at; i < text.length && i - at < MAX_WORDS + 200; i++) {
        const c = text[i];
        if (c === '\n' && /^\n[ \t]*\n/.test(text.slice(i, i + 40))) return -1;
        // The next text starts here: this one was never closed.
        if (c === open && depth === 1 && i > at && /^.\s*TEXT\b/i.test(text.slice(i, i + 12))) return -1;
        if (c === open) depth += 1;
        else if (c === close && --depth === 0) return i;
    }
    return -1;
}

const lineEnd = (text, at) => { const n = text.indexOf('\n', at); return n < 0 ? text.length : n; };

function findTags(text) {
    const out = [];
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(text))) {
        const [whole, open, from, to = '', end] = m;
        const headEnd = m.index + whole.length;
        let words; let stop;
        if (/^[:：]/.test(end)) {
            const close = closeOf(text, headEnd, open);
            if (close >= 0) { words = text.slice(headEnd, close); stop = close + 1; } else {
                // Not closed: the line is the text.
                stop = lineEnd(text, headEnd);
                const next = text.slice(headEnd, stop).search(/\[\s*TEXT\b/i);
                if (next > 0) stop = headEnd + next;
                words = text.slice(headEnd, stop);
            }
        } else {
            // "[TEXT Mira > Jessie] the words"
            stop = lineEnd(text, headEnd);
            words = text.slice(headEnd, stop);
            const q = /^\s*(["“«])/.exec(words);
            if (q) { const e = words.indexOf({ '"': '"', '“': '”', '«': '»' }[q[1]], q[0].length); if (e > 0) { words = words.slice(0, e + 1); stop = headEnd + e + 1; } }
        }
        const item = { kind: 'tag', from: cleanName(from), to: cleanName(to), words: cleanWords(words), start: m.index, end: stop };
        TAG.lastIndex = Math.max(stop, m.index + 1);
        if (!item.from || !/[\p{L}\p{N}]|\p{Extended_Pictographic}/u.test(item.words)) continue;
        // Emphasis put round the whole of it goes too.
        for (const e of ['***', '**', '*', '__', '_']) if (text.slice(item.start - e.length, item.start) === e && text.slice(item.end, item.end + e.length) === e) { item.start -= e.length; item.end += e.length; break; }
        out.push(item);
    }
    return out;
}

/* ---- texts without the format -------------------------------------------------------- */

const WHAT = '(?:(?:new|incoming|unread|1\\s+new|one\\s+new)\\s+)?(?:text(?:\\s+message)?|sms|imessage|dm)s?';
const HEADS = [
    // Text from Mira:   New message from Mira to Jessie:   📱 Message from Mira:
    new RegExp(`^(${EMOJI})?\\s*(?:${WHAT}|(?:new|incoming|unread)\\s+message)\\s*(?:received\\s+)?from\\s+(${NAME})(?:${ARROW}(${NAME}))?${TIME}\\s*(?:[:：]|$)\\s*`, 'iu'),
    new RegExp(`^(${EMOJI})\\s*message\\s+from\\s+(${NAME})(?:${ARROW}(${NAME}))?${TIME}\\s*(?:[:：]|$)\\s*`, 'iu'),
    // 📱 Mira:   💬 Mira → Jessie:
    new RegExp(`^(${EMOJI})\\s*(${NAME})(?:${ARROW}(${NAME}))?${TIME}\\s*[:：]\\s*`, 'iu'),
    // Mira (text):   Mira [via text]:
    new RegExp(`^()(${NAME})\\s*[(\\[](?:via\\s+|by\\s+|over\\s+)?(?:text|sms|text\\s+message|texting|dm)[)\\]]\\s*[:：]?\\s*`, 'iu'),
];
const MARKED = /\*\*|__|^\s*>|^\s*[*_]/;
/** Marks that say how a line looks and not what it says, taken out for the look at its head. */
const bare = (s) => s.replace(/^\s*>\s?/, '').replace(/\*\*|__|[*_]/g, '').replace(/[⟦⟧]|\[\[|\]\]/g, '').trim();

/** Whether the words before a guessed text say that the phone is somebody else's. */
function otherPhone(before, isMe) {
    const last = before.trimEnd().slice(-300);
    if (/\b(?:your|my)\s+(?:cell\s*|mobile\s+)?(?:phone|screen|cell)\b/i.test(last)) return false;
    const owners = [...last.matchAll(/([\p{L}\p{M}'’-]+?)['’]s?\s+(?:\w+\s+)?(?:phone|screen|cell)\b/giu)].map(m => m[1]);
    if (owners.length) return !isMe(owners.at(-1));
    return /\b(?:his|her|their|its)\s+(?:\w+\s+)?(?:phone|screen|cell)\b/i.test(last);
}

/**
 * The whole line is a header and the words, or a header with the words on the lines under it.
 * @returns {{ from: string, to: string, parts: { words: string, start: number, end: number }[] } | null}
 */
function guessAt(lines, i) {
    const { text, start, end } = lines[i];
    let line = text.trim();
    let boxed = false;
    const wrap = /^(?:\*\*|\*|_)?\[(?!\[)([\s\S]*)\](?:\*\*|\*|_)?$/.exec(line);
    if (wrap && !/[[\]]/.test(wrap[1])) { line = wrap[1]; boxed = true; }
    const plain = bare(line);
    for (const [n, re] of HEADS.entries()) {
        const m = re.exec(plain);
        if (!m) continue;
        const from = cleanName(m[2]); const to = cleanName(m[3]);
        const rest = plain.slice(m[0].length).trim();
        if (!from || from.split(' ').length > 6) return null;
        if (rest) {
            const marked = boxed || Boolean(m[1]) || MARKED.test(line);
            const q = quoted(rest);
            // Quoted words with more after them are prose; plain words need a header nobody writes in prose.
            if (q === null && (/^["“«„]/.test(rest) || !marked || rest.length > 400 || n === 3)) return null;
            return { from, to, parts: [{ words: q ?? rest, start, end }] };
        }
        if (boxed || (!/[:：]\s*$/.test(plain) && !MARKED.test(line) && !m[1])) return null;
        const parts = [];
        for (let j = i + 1; j < lines.length && parts.length < 5; j++) {
            const raw = lines[j].text.trim();
            if (!raw) { if (parts.length || j > i + 1) break; continue; }
            const isQuote = /^>/.test(raw);
            const inner = raw.replace(/^>\s?/, '').trim();
            const words = quoted(inner) ?? (emphasised(inner) ?? (isQuote ? inner : null));
            if (!words || HEADS.some(h => h.test(bare(inner)))) break;
            parts.push({ words: cleanWords(words), start: lines[j].start, end: lines[j].end });
        }
        if (!parts.length) return null;
        parts[0].start = start;   // the header goes with the first
        return { from, to, parts };
    }
    return null;
}

function findGuesses(text, taken) {
    const lines = [];
    for (let at = 0; at <= text.length;) { const e = lineEnd(text, at); lines.push({ text: text.slice(at, e), start: at, end: e }); at = e + 1; }
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.text.trim() || taken.some(t => t.start < l.end && t.end > l.start)) continue;
        const g = guessAt(lines, i);
        if (!g) continue;
        for (const p of g.parts) out.push({ kind: 'guess', from: g.from, to: g.to, ...p, head: l.start });
        while (i + 1 < lines.length && lines[i + 1].start < g.parts.at(-1).end) i++;
    }
    return out;
}

const hash = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const ME = new Set(['you', 'me', 'user', '{{user}}', 'the player', 'player']);
const low = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Whether a name is the player's: the persona's name, a part of it that no character has, or "you". */
export function isPlayer(name, user, isCharacter = () => false) {
    const n = low(name); const u = low(user);
    if (!n) return false;
    if (ME.has(n) || n === u) return true;
    return n.length > 1 && u.split(' ').includes(n) && !isCharacter(name);
}

/**
 * The texts in a reply and where each goes.
 *
 * @param {string} mes
 * @param {object} who
 * @param {string} who.user the player's name
 * @param {(name: string) => string} who.sender the character a name means, by the name they are kept under; '' when nobody, or not settled
 * @param {(sender: string, to: string[]) => string} who.thread the chat on the phone it lands in ('' when there is none). `to`: whom it is
 *   for beside the player; empty for a text to the player alone
 * @param {boolean} [who.guess] also look for texts without the format
 * @returns {{ kind: 'tag'|'guess', from: string, to: string, words: string, start: number, end: number, key: string,
 *   place: 'phone'|'story', thread: string, sender: string, mine: boolean }[]} in reading order
 */
export function planTexts(mes, { user = '', sender, thread, guess = true }) {
    const text = storyOnly(mes);
    const isMe = (n) => isPlayer(n, user, (x) => Boolean(sender(x)));
    const place = (item) => {
        const mine = isMe(item.from);
        const who = mine ? '' : sender(item.from);
        // "Jessie", "Jessie and Rukia", "the squad": the whole is a name first, then a list.
        const whole = item.to;
        let forMe = !whole || isMe(whole);
        let others = [];
        if (!forMe) {
            const parts = whole.split(/\s*(?:,|&|\+|\band\b)\s*/i).filter(Boolean);
            if (parts.length > 1 && !sender(whole) && parts.some(isMe)) { forMe = true; others = parts.filter(p => !isMe(p)); } else others = [whole];
        }
        const id = who ? thread(who, others, forMe) : '';
        return { ...item, sender: who, mine, forMe, place: id ? 'phone' : 'story', thread: id || '' };
    };
    // "[TEXT ...: ...]" with no ">" is one only when a character sent it.
    const tags = findTags(text).map(place).filter(t => t.to || t.sender);
    let guesses = [];
    if (guess) {
        const found = findGuesses(text, tags).map(place);
        // The player's own lines among them: a conversation being told, not texts coming in.
        if (!found.some(g => g.mine)) guesses = found.filter(g => g.place === 'phone' && !otherPhone(text.slice(0, g.head), isMe));
    }
    const seen = {};
    return [...tags, ...guesses].sort((a, b) => a.start - b.start).map(({ head: _h, forMe: _f, ...t }) => {
        const base = `${low(t.sender || t.from)}|${low(t.to)}|${hash(t.words)}`;
        const n = seen[base] = (seen[base] || 0) + 1;
        return { ...t, key: n > 1 ? `${base}|${n}` : base };
    });
}

/** Whether a reply has the format in it at all: a quick look, before anything is worked out. */
export const hasTag = (mes) => /[[⟦【]\s*(?:📱\s*|📲\s*|💬\s*)?(?:TEXT|SMS)\b/i.test(String(mes ?? ''));

/** The reply with some of its texts cut out, or written another way: `write(item)` gives what stands there, null keeps it. */
export function rewriteTexts(mes, items, write) {
    const s = String(mes ?? '');
    let out = ''; let at = 0;
    for (const t of items) {
        const as = write(t);
        if (as === null || as === undefined || t.start < at) continue;
        out += s.slice(at, t.start) + as;
        at = t.end;
    }
    out += s.slice(at);
    return at ? out.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim() : s;
}

/** A text told in words, for a prompt that does not use the format. */
export const inWords = (t, user) => `${t.mine ? user : (t.sender || t.from)} texted ${t.to || user}: "${t.words}"`;

/* ---- on the phone -------------------------------------------------------------------- */

/** Whether the player wrote in this chat after the text at `index`. */
const answeredAfter = (thread, index) => thread.slice(index + 1).some(m => m?.who === 'user');

const KEEP_TAKEN = 60;

/** The texts of a reply on the phone: [{ id, index, m }]. */
export function textsOf(threads, replyId) {
    const out = [];
    for (const [id, th] of Object.entries(threads || {})) if (Array.isArray(th)) th.forEach((m, index) => { if (m?.story?.id === replyId) out.push({ id, index, m }); });
    return out;
}

/** Which texts of a chat were not read yet: the newest `unread` ones from them. */
function unreadSet(thread, unread) {
    const out = new Set();
    for (let i = thread.length - 1; i >= 0 && out.size < (Number(unread) || 0); i--) if (thread[i]?.who !== 'user') out.add(thread[i]);
    return out;
}

/** Takes one text out of its chat and out of the count of new ones. */
export function removeText(phone, id, m) {
    const th = phone.threads[id];
    const i = th.indexOf(m);
    if (i < 0) return false;
    const fresh = unreadSet(th, phone.unread[id]).has(m);
    th.splice(i, 1);
    if (fresh) { if (phone.unread[id] > 1) phone.unread[id] -= 1; else delete phone.unread[id]; }
    return fresh;
}

/**
 * The reply is not the story any more (swiped away, written again, deleted): its texts leave the phone, and are kept aside in case it comes
 * back. A text the player answered stays, with the answer.
 * @param {{ threads: object, unread: object, storyTaken: object }} phone the phone's settings
 * @returns {{ chats: string[], dropped: object[] }} the chats that changed, and texts let go for good to keep the list short
 */
export function takeBack(phone, replyId, now = Date.now()) {
    const chats = new Set();
    const list = [];
    for (const { id, m } of textsOf(phone.threads, replyId)) {
        const th = phone.threads[id];
        if (answeredAfter(th, th.indexOf(m))) { m.story.gone = true; continue; }
        const fresh = removeText(phone, id, m);
        list.push({ id, m, fresh });
        chats.add(id);
    }
    const dropped = [];
    if (list.length) {
        phone.storyTaken[replyId] = { at: now, list: [...(phone.storyTaken[replyId]?.list || []), ...list] };
        const old = Object.entries(phone.storyTaken).sort((a, b) => b[1].at - a[1].at).slice(KEEP_TAKEN);
        for (const [k, v] of old) { dropped.push(...v.list.map(x => x.m)); delete phone.storyTaken[k]; }
    }
    return { chats: [...chats], dropped };
}

/** The reply shows again: its texts are back where they were. Returns the chats that changed. */
export function bringBack(phone, replyId) {
    for (const { m } of textsOf(phone.threads, replyId)) delete m.story.gone;
    const kept = phone.storyTaken[replyId];
    if (!kept) return [];
    delete phone.storyTaken[replyId];
    const chats = new Set();
    for (const { id, m, fresh } of kept.list) {
        const th = phone.threads[id];
        if (!Array.isArray(th)) { if (id.startsWith('#')) continue; phone.threads[id] = []; }
        const list = phone.threads[id];
        if (list.some(x => x.story?.id === replyId && x.story.key === m.story.key)) continue;
        let i = list.length;
        while (i > 0 && list[i - 1].ts > m.ts) i--;
        // Two texts of one moment must still be told apart.
        while (list.some(x => x.ts === m.ts)) m.ts += 1;
        list.splice(i, 0, m);
        if (fresh) phone.unread[id] = (Number(phone.unread[id]) || 0) + 1;
        chats.add(id);
    }
    return [...chats];
}

/**
 * What changes on the phone for a reply that was read, or read again.
 * @param {object[]} onPhone the texts of this reply that the phone has (textsOf)
 * @param {object[]} wanted the planned texts that belong on the phone
 * @param {string[]} sent the keys sent before: one of those that is not there any more was deleted by the player, and stays deleted
 */
export function diffTexts(onPhone, wanted, sent) {
    const has = new Set(onPhone.map(x => x.m.story.key));
    const want = new Set(wanted.map(w => w.key));
    const stale = onPhone.filter(x => !want.has(x.m.story.key));
    const fresh = wanted.filter(w => !has.has(w.key) && !sent.includes(w.key));
    // The words of a text were edited in the story: the same text, in the same place, says the new ones.
    const changed = [];
    for (const f of [...fresh]) {
        const i = stale.findIndex(x => x.id === f.thread && x.m.name === f.sender);
        if (i < 0) continue;
        changed.push({ ...stale.splice(i, 1)[0], to: f });
        fresh.splice(fresh.indexOf(f), 1);
    }
    return { fresh, stale, changed };
}
