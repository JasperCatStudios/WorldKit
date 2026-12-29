/**
 * WorldKit Cognition: open loops, what is said and not yet settled (fork).
 *
 * This is what the Threads module did, moved into Cognition. A promise, a threat, a debt, a
 * deadline, a plan or an open question is caught when it is said, kept with the words it was
 * said in, sent along while it is open, and settled when the story settles it. The reader is
 * never asked "will this matter later", only "did anything here start something that is not
 * finished": those are acts people can see as they happen, and they are few.
 *
 * What Cognition adds to Threads: a loop belongs to the people who know about it (who made it,
 * who it is to, and who heard it), so it reaches only their part of the story block, the way a
 * secret does. A loop marked `everyone` (or with nobody listed) is known to everyone in the scene:
 * a loop moved over from Threads, which kept no people, starts like that.
 *
 * A loop:
 *   { id, kind, text, quote, owes, to, aware: [ids], everyone, about, due, status, why, pinned,
 *     touched, closed_order, story_order, source, created_at, updated_at }
 *   kind: LOOP_KINDS. owes: who made it (the one who promised, threatens, owes, plans, asks).
 *   to: who it is toward, if anyone. aware: everyone who knows of it (owes and to always).
 *   about: a name the loop is about that is nobody Cognition knows (a moved-over thread).
 *   status: open, or how it ended (LOOP_ENDS). why: one line on how it ended.
 *   touched: the story order when the story last had to do with it; fading starts from there.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, n = 600) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const idList = (v) => [...new Set((Array.isArray(v) ? v : []).map(x => str(x, 120)).filter(Boolean))].slice(0, 40);
const fold = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The kinds. weight is how well a kind lasts when the story leaves it alone: a promise or a
 * debt stays true until it is paid, a threat is often talk the scene moves past, and a plan is
 * the one most often dropped without anyone saying so.
 */
export const LOOP_KIND_LIST = Object.freeze([
    { id: 'promise', label: 'Promise', word: 'a promise', hint: 'someone undertook to do something', weight: 1.0 },
    { id: 'threat', label: 'Threat', word: 'a threat', hint: 'someone said what would happen if', weight: 0.6 },
    { id: 'debt', label: 'Debt', word: 'a debt', hint: 'someone owes or is owed a thing or a favour', weight: 1.0 },
    { id: 'deadline', label: 'Deadline', word: 'a deadline', hint: 'something must happen by a time or an event', weight: 0.8 },
    { id: 'plan', label: 'Plan', word: 'a plan', hint: 'someone set out to do something later', weight: 0.5 },
    { id: 'question', label: 'Question', word: 'an open question', hint: 'something asked or wondered that nobody has answered yet', weight: 0.7 },
]);
export const LOOP_KINDS = Object.freeze(LOOP_KIND_LIST.map(k => k.id));
const KIND = new Map(LOOP_KIND_LIST.map(k => [k.id, k]));
/** How a loop can end. */
export const LOOP_ENDS = Object.freeze(['kept', 'broken', 'dropped', 'expired']);
export const LOOP_END_WORDS = Object.freeze({ kept: 'kept', broken: 'broken', dropped: 'dropped', expired: 'ran out' });
/** Threads' kinds that are not loop kinds, and what each becomes. */
const OLD_KINDS = Object.freeze({ secret: 'question' });

export const loopKind = (v) => {
    const w = String(v ?? '').trim().toLowerCase();
    return KIND.has(w) ? w : OLD_KINDS[w] || 'plan';
};
export const loopWeight = (kind) => KIND.get(kind)?.weight ?? 0.5;
export const loopLabel = (kind) => KIND.get(kind)?.label || 'Plan';
export const isOpen = (l) => l?.status === 'open';

export function normalizeLoop(raw, now = Date.now(), { source = null } = {}) {
    const r = isObj(raw) ? raw : {};
    const owes = str(r.owes, 120);
    const to = str(r.to, 120);
    const aware = idList([owes, to, ...(Array.isArray(r.aware) ? r.aware : [])]);
    const status = r.status === 'open' || !LOOP_ENDS.includes(r.status) ? 'open' : r.status;
    const created = Number.isFinite(Number(r.created_at)) ? Number(r.created_at) : now;
    return {
        id: str(r.id, 60),
        kind: loopKind(r.kind),
        text: str(r.text, 300),
        quote: str(r.quote, 300),
        owes,
        to,
        aware,
        everyone: r.everyone === true,
        about: str(r.about, 80),
        due: str(r.due, 80),
        // The story day it was made on (YYYY-MM-DD), and how many days after that it runs out: it
        // closes as "ran out" once the story is past that day. No day, or no days given: never by time.
        start_day: storyDayOk(r.start_day) ? r.start_day : '',
        // Which clock that day is on: 'scene' (the story's own date) or 'real' (when the message was sent).
        start_clock: r.start_clock === 'real' ? 'real' : 'scene',
        due_days: Number.isFinite(Number(r.due_days)) && r.due_days !== null && r.due_days !== '' ? int(r.due_days, 0, 3650, 0) : null,
        status,
        why: status === 'open' ? '' : str(r.why, 300),
        pinned: Boolean(r.pinned),
        touched: int(r.touched, 0, 1e9, int(r.story_order, 0, 1e9, 0)),
        // The last message that talked about it (its own words, or it was made there): -1 when not
        // known, as for one written by hand. A loop silent for long enough is shown as maybe stale.
        seen_msg: Number.isInteger(r.seen_msg) && r.seen_msg >= 0 ? r.seen_msg
            : Number.isInteger(r.source?.messageId) && r.source.messageId >= 0 ? r.source.messageId : -1,
        closed_order: status === 'open' ? 0 : int(r.closed_order, 0, 1e9, 0),
        story_order: int(r.story_order, 0, 1e9, 0),
        source: source ?? r.source,
        created_at: created,
        updated_at: Math.max(created, Number(r.updated_at) || created),
    };
}

/** Whether everyone in the scene knows of the loop. */
export const everyoneKnows = (loop) => Boolean(loop.everyone) || !loop.aware.length;
/** Whether someone knows of the loop. */
export const knowsLoop = (loop, id) => everyoneKnows(loop) || loop.aware.includes(id);

/**
 * How much a loop is worth now: its kind's weight, halved each halfLife of story since it was
 * last touched. A pinned loop is worth the most whatever its age.
 */
export function loopScore(loop, latest, halfLife = 60) {
    if (loop.pinned) return Infinity;
    const age = Math.max(0, (latest || 0) - (loop.touched || loop.story_order || 0));
    return loopWeight(loop.kind) / (1 + age / Math.max(1, halfLife));
}

/** The open loops someone knows of, best first. */
export function openLoopsFor(store, id, { halfLife = 60 } = {}) {
    const latest = store.order || 0;
    return (store.loops || []).filter(l => isOpen(l) && knowsLoop(l, id))
        .map(l => ({ l, score: loopScore(l, latest, halfLife) }))
        .sort((a, b) => b.score - a.score || b.l.story_order - a.l.story_order)
        .map(x => x.l);
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The parts of a name worth looking for: the whole name and each part of three letters or more. */
const nameParts = (name) => {
    const n = String(name || '').trim();
    return n ? [n, ...n.split(/\s+/).filter(w => w.length >= 3)] : [];
};
const named = (text, name) => nameParts(name).some(p => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(p)}($|[^\\p{L}\\p{N}])`, 'iu').test(text));

/**
 * Touches the open loops whose people are named in `text`, so a loop someone walks back into
 * the story with is no longer cold. Returns how many were touched.
 */
export function touchLoops(store, text, nameOf, order) {
    const t = String(text || '');
    if (!t) return 0;
    let n = 0;
    for (const l of store.loops || []) {
        if (!isOpen(l)) continue;
        const names = [l.owes, l.to].map(nameOf).filter(Boolean);
        if (l.about) names.push(l.about);
        if (names.some(name => named(t, name)) && l.touched < order) { l.touched = order; n++; }
    }
    return n;
}

/**
 * Keeps the list in bounds: past openMax open loops the least worth goes (pinned ones and ones
 * written by hand do not count and never go), and past closedKeep settled ones the oldest go.
 * @returns {{ open: number, closed: number, ids: string[] }} What went.
 */
export function pruneLoops(store, { openMax = 20, closedKeep = 10, halfLife = 60 } = {}) {
    const latest = store.order || 0;
    const ids = [];
    const loose = (l) => !l.pinned && l.source?.type !== 'hand';
    const open = (store.loops || []).filter(l => isOpen(l) && loose(l))
        .sort((a, b) => loopScore(b, latest, halfLife) - loopScore(a, latest, halfLife));
    const openGone = open.slice(Math.max(0, openMax));
    const closed = (store.loops || []).filter(l => !isOpen(l)).sort((a, b) => b.closed_order - a.closed_order);
    const closedGone = closed.slice(Math.max(0, closedKeep)).filter(loose);
    for (const l of [...openGone, ...closedGone]) ids.push(l.id);
    if (ids.length) store.loops = store.loops.filter(l => !ids.includes(l.id));
    return { open: openGone.length, closed: closedGone.length, ids };
}

/** Whether two loops are the same one said again (the same words, or the same act by the same people). */
export function sameLoop(a, b) {
    if (a.quote && b.quote && fold(a.quote) === fold(b.quote)) return true;
    return a.kind === b.kind && a.owes === b.owes && a.to === b.to && fold(a.text) === fold(b.text);
}

const sentence = (s) => {
    const t = str(s, 400);
    return !t ? '' : /[.!?…"']$/.test(t) ? t : `${t}.`;
};

/** A loop as one line of the story block. */
export function loopLine(loop, nameOf = () => '') {
    const bits = [`${KIND.get(loop.kind)?.label || 'Plan'}: ${sentence(loop.text)}`];
    if (loop.due) bits.push(`Due: ${sentence(loop.due)}`);
    if (loop.quote && fold(loop.quote) !== fold(loop.text)) bits.push(`("${loop.quote}")`);
    return bits.join(' ');
}

/** A settled loop as one line: how it ended. */
export function endedLine(loop) {
    const how = LOOP_END_WORDS[loop.status] || loop.status;
    return `${KIND.get(loop.kind)?.label || 'Plan'} ${how}: ${sentence(loop.text)}${loop.why ? ` ${sentence(loop.why)}` : ''}`;
}

/* ---- the reader's part ------------------------------------------------------------------ */

/** What the light pass is told about loops (added to its rules). */
export const LOOP_RULES = [
    `- loops: things started in the NEW MESSAGE that are not finished: ${LOOP_KIND_LIST.map(k => `${k.id} (${k.hint})`).join(', ')}. Only acts the message shows, never guesses.`,
    '- Each loop: kind; text: what is outstanding, in one line with names; quote: the words from the NEW MESSAGE it was said in, copied exactly (no quote, no loop); owes: who made it, from PEOPLE; to: who it is toward, from PEOPLE, if anyone; heard_by: others from PEOPLE who heard it; due: by when, if said; due_days: when due says a time, how many days after this message it runs out (0 later the same day, 1 tomorrow, 7 in a week), else null.',
    '- An open loop is settled when the NEW MESSAGE shows it done, failed, given up, or its time passed (a day in OPEN LOOPS that the story is now past).',
    '- A request or errand meant for right now (call someone, fetch something, answer a question) is settled as kept as soon as the NEW MESSAGE shows it being done, even if it is not finished yet: a phone ringing for the call settles "call her". Loops marked [just made] were made in the messages right before, so check those first.',
    '- settled: loops from OPEN LOOPS that the NEW MESSAGE settles. how: kept, broken, dropped or expired. why: one line with names.',
].join('\n');
export const LOOP_SHAPE = ' "loops":[{"kind":"promise","text":"","quote":"","owes":"C1","to":"C2","heard_by":[],"due":"","due_days":null}],\n "settled":[{"ref":"L1","how":"kept","why":""}]';

/**
 * The OPEN LOOPS lines for the prompt (the open loops of the people being read), and the refs
 * to loop IDs. At most `most`, the best first.
 */
export function openLoopsTable(store, ids, { nameOf = () => '', most = 12, halfLife = 60, text = '', messageId = null, canon = (x) => x } = {}) {
    const latest = store.order || 0;
    const want = new Set(ids.map(canon));
    // A loop made in the few messages just before goes first (a request is often settled by the
    // very next reply), then one whose words come up in the messages read, however old.
    const words = fold(text);
    const hit = (l) => Boolean(words) && loopWords(l).some(w => words.includes(w));
    const made = (l) => (Number.isInteger(l.source?.messageId) ? l.source.messageId : (Number.isInteger(l.seen_msg) ? l.seen_msg : -1));
    const fresh = (l) => Number.isInteger(messageId) && made(l) >= 0 && made(l) < messageId && messageId - made(l) <= 3;
    const list = (store.loops || []).filter(l => isOpen(l) && (everyoneKnows(l) || l.aware.some(id => want.has(canon(id))) || [l.owes, l.to].some(id => id && want.has(canon(id)))))
        .map(l => ({ l, fresh: fresh(l), hit: hit(l), score: loopScore(l, latest, halfLife) }))
        .sort((a, b) => Number(b.fresh) - Number(a.fresh) || Number(b.hit) - Number(a.hit) || b.score - a.score)
        .slice(0, most)
        .map(x => x.l);
    const refs = new Map();
    const lines = list.map((l, i) => {
        const ref = `L${i + 1}`;
        refs.set(ref, l.id);
        const who = [l.owes && nameOf(l.owes), l.to && `to ${nameOf(l.to)}`].filter(Boolean).join(' ');
        const when = [fresh(l) && 'just made', l.start_day && `made ${l.start_day}`, l.due_days !== null && l.start_day && `runs out ${addDays(l.start_day, l.due_days)}`].filter(Boolean).join(', ');
        return `${ref}: ${l.kind}${who ? ` (${who})` : ''}: ${l.text}${when ? ` [${when}]` : ''}`;
    });
    return { lines, refs };
}

const STOP_WORDS = new Set(['will', 'wants', 'want', 'owes', 'must', 'have', 'with', 'from', 'that', 'this', 'about', 'into', 'their', 'there', 'after', 'before', 'again', 'other', 'others', 'what', 'when', 'which', 'would', 'could', 'should', 'proper', 'someone', 'something']);
/** The words of a loop worth looking for in a message: its longer words, names aside. */
function loopWords(l) {
    return [...new Set(String(l.text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
        .filter(w => w.length >= 5 && !STOP_WORDS.has(w)).map(fold))]
        .slice(0, 8);
}

/**
 * Notes the open loops a message talks about: at least two of a loop's own words (its people's
 * names aside, since they come up all the time), or its one word when it has only one.
 * @returns {number} how many
 */
export function noteLoopsSeen(store, text, messageId, nameOf = () => '') {
    const words = fold(text);
    if (!words || !Number.isInteger(messageId)) return 0;
    let n = 0;
    for (const l of store.loops || []) {
        if (!isOpen(l)) continue;
        const names = new Set([l.owes, l.to].filter(Boolean).flatMap(id => fold(nameOf(id) || '').split(/\s+/)).filter(Boolean));
        const own = loopWords(l).filter(w => !names.has(w));
        const hits = own.filter(w => words.includes(w)).length;
        if (own.length && hits >= Math.min(2, own.length) && messageId > (l.seen_msg ?? -1)) { l.seen_msg = messageId; n++; }
    }
    return n;
}

/** How many messages an open loop has gone without being talked about, or null when not known. */
export function loopSilence(loop, lastMessageId) {
    if (!isOpen(loop) || !Number.isInteger(loop.seen_msg) || loop.seen_msg < 0 || !Number.isInteger(lastMessageId)) return null;
    return Math.max(0, lastMessageId - loop.seen_msg);
}

/**
 * Open loops that may be stale: not talked about for `after` messages or more (0: never). A pinned
 * loop, and one that runs out on a story day, never is: the day closes that one.
 */
export function isStaleLoop(loop, lastMessageId, after) {
    if (!after || loop.pinned || (loop.start_day && loop.due_days !== null)) return false;
    const quiet = loopSilence(loop, lastMessageId);
    return quiet !== null && quiet >= after;
}

/* ---- story days ---------------------------------------------------------------------------- */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n) => String(n).padStart(2, '0');
const storyDayOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * The first date a text gives, as YYYY-MM-DD: "September 20, 2012", "20 September 2012",
 * "Sep 20 2012" or "2012-09-20". '' when it gives none, or a date without a year. A story year
 * may be short: "March 30, 850" is 0850-03-30. A year of one or two figures is taken only after a
 * weekday, as the scene header writes it ("Monday, March 3, 12"), since "May 5, 12 of them" is no date.
 */
export function storyDay(text) {
    const t = String(text || '');
    let m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/);
    if (m) return valid(+m[1], +m[2], +m[3]);
    const month = `(${MONTHS.map(x => `${x.slice(0, 3)}(?:${x.slice(3)})?`).join('|')})\.?`;
    m = t.match(new RegExp(`\\b(?:${WEEKDAYS}),?\\s+${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{1,4})(?!\\d|:\\d)`, 'i'));
    if (m) return valid(+m[3], monthOf(m[1]), +m[2]);
    m = t.match(new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{3,4})(?!\\d|:\\d)`, 'i'));
    if (m) return valid(+m[3], monthOf(m[1]), +m[2]);
    m = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month},?\\s+(\\d{3,4})(?!\\d|:\\d)`, 'i'));
    if (m) return valid(+m[3], monthOf(m[2]), +m[1]);
    return '';
}
const WEEKDAYS = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
const monthOf = (w) => MONTHS.findIndex(x => x.startsWith(String(w).toLowerCase().slice(0, 3))) + 1;
/** UTC ms of a day; years below 100 as written (Date.UTC would take 50 for 1950). */
const utcDay = (y, mo, d) => { const dt = new Date(Date.UTC(2000, 0, 1)); dt.setUTCFullYear(y, mo - 1, d); return dt.getTime(); };
function valid(y, mo, d) {
    if (!(y >= 1 && y <= 9999 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
    const dt = new Date(utcDay(y, mo, d));
    return dt.getUTCMonth() === mo - 1 ? `${String(y).padStart(4, '0')}-${pad(mo)}-${pad(d)}` : '';
}
const dayMs = (day) => utcDay(+day.slice(0, 4), +day.slice(5, 7), +day.slice(8, 10));
/** Whole days from one story day to another (negative when b is earlier). */
export const daysBetween = (a, b) => (storyDayOk(a) && storyDayOk(b) ? Math.round((dayMs(b) - dayMs(a)) / 86400000) : 0);
export function addDays(day, n) {
    if (!storyDayOk(day)) return '';
    const dt = new Date(dayMs(day) + n * 86400000);
    return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** The open loops whose time is up on `day`: made on a known day, with days given, and past them. */
export function loopsRunOut(store, day, clock = 'scene') {
    if (!storyDayOk(day)) return [];
    return (store.loops || []).filter(l => isOpen(l) && !l.pinned && l.start_day && l.due_days !== null
        && (l.start_clock || 'scene') === clock && daysBetween(l.start_day, day) > l.due_days);
}

/**
 * Moves the chat's story clock on with one message. The scene's own date wins: the scene clock, or
 * a date the message gives that is not before the story's day and at most 90 days on (a date in
 * talk, like a birthday, is not taken for today). Once a chat has a scene date it keeps counting on
 * that, and never falls back to when messages were sent, since the two would not compare. A chat
 * that never gives one counts by the day each message was sent.
 * @param {{ day?: string, kind?: string }} clock The store's clock now.
 * @param {{ scene?: string, text?: string, sent?: string }} from
 * @returns {{ day: string, kind: '' | 'scene' | 'real' }}
 */
export function advanceClock(clock, { scene = '', text = '', sent = '' } = {}) {
    const now = { day: storyDayOk(clock?.day) ? clock.day : '', kind: clock?.kind === 'scene' || clock?.kind === 'real' ? clock.kind : '' };
    const onScene = now.kind === 'scene' ? now.day : '';
    const fromScene = storyDay(scene);
    const fromText = storyDay(text);
    const plausible = fromText && (!onScene || (daysBetween(onScene, fromText) >= 0 && daysBetween(onScene, fromText) <= 90));
    const next = fromScene || (plausible ? fromText : '');
    if (next) return { day: onScene && daysBetween(onScene, next) < 0 ? onScene : next, kind: 'scene' };
    if (now.kind === 'scene') return now;
    const sentDay = storyDay(sent);
    return sentDay ? { day: sentDay, kind: 'real' } : now;
}

/** Whether the quote is words of `text` (spacing and case aside). */
export function quoteIn(quote, text) {
    const q = fold(quote);
    return q.length >= 4 && fold(text).includes(q);
}

/* ---- from Threads ---------------------------------------------------------------------- */

/**
 * The threads a Threads store kept, as loops. A thread named who it was about by a name only:
 * a name Cognition knows becomes the one who made it; any other name is kept as what it is
 * about. Its people are not known, so everyone in the scene knows of it, as with Threads.
 *
 * @param {object} threadsStore The chat's Threads store ({ threads: [...] }).
 * @param {(name: string) => string} idOf A name to a Cognition ID, or ''.
 * @param {number} startOrder The story order to number them from.
 */
export function loopsFromThreads(threadsStore, idOf, startOrder = 0) {
    const list = Array.isArray(threadsStore?.threads) ? threadsStore.threads.filter(isObj) : [];
    const sorted = [...list].sort((a, b) => (Number(a.opened) || 0) - (Number(b.opened) || 0));
    let order = startOrder;
    return sorted.map(t => {
        order += 1;
        const who = str(t.who, 80);
        const id = who ? idOf(who) : '';
        const closed = t.status === 'closed';
        return normalizeLoop({
            kind: t.kind, text: t.text || t.quote, quote: t.quote, owes: id, about: id ? '' : who, everyone: true,
            pinned: t.pinned === true, status: closed ? 'kept' : 'open', why: closed ? 'Settled in Threads.' : '',
            story_order: order, touched: order, closed_order: closed ? order : 0,
        }, Date.now(), { source: { type: 'import' } });
    }).filter(l => l.text);
}
