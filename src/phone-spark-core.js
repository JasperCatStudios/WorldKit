/**
 * Spark, the phone's dating app (fork, Dec 27 2026): swiping, likes, message requests, matches, chats and dates.
 *
 * Pure: modules/phone/spark.js reads the story, asks the model and draws; this file holds the settings, the store, who may
 * be on it, what each action does, the prompts and reading the answers.
 *
 * Only adults. A card says so with `adult: true`, ticked by the player; anybody without the tick is never shown, never
 * likes anybody and is never named in a prompt here. No age is asked for or shown. Factions switched off for the chat are
 * left out by the phone's own list of people.
 *
 * settings.spark = {
 *   cfg:    { on, when: 'random'|'manual', pace, every (real minutes), perDay, dates }   pace: a preset of the last three, or 'custom'
 *   joined: { player name: true }          the same tick for a player who has no card of their own
 *   me:     { player name: { bio, kinds: [] } }
 *   bios:   { name: { bio, kinds: [] } }   what people wrote about themselves, once, for every chat
 *   chats:  { chatId: { people: { name: Person }, day, today, lastAt } }
 * }
 * Person = { me: ''|'like'|'pass', them: ''|'like'|'no', kind, ask, req, match (ms or 0), gone, unread, ts, thread: [Message] }
 *   ask   the player liked them or wrote, and they have not decided yet
 *   req   they wrote before any match, and the player has not answered
 * Message = { who: 'me'|'them', text, ts, sc, date?: { kind, place, placeId, when, state: 'asked'|'yes'|'no' } }
 */

export const DATE_KINDS = Object.freeze(['fling', 'serious', 'friends']);
export const KIND_WORDS = Object.freeze({ fling: 'Casual fling', serious: 'Serious date', friends: 'Just friends' });
export const KIND_NOTES = Object.freeze({ fling: 'See where the night goes', serious: 'I mean it', friends: 'Good company, nothing more' });
export const SPARK_WHEN = Object.freeze(['random', 'manual']);
/** How often people use the app by themselves: the wait between moves, the most a day, and how readily they ask for a date. */
export const SPARK_PACES = Object.freeze({
    rare: Object.freeze({ label: 'Rarely', every: 240, perDay: 1, dates: 'rare' }),
    calm: Object.freeze({ label: 'Now and then', every: 120, perDay: 3, dates: 'some' }),
    regular: Object.freeze({ label: 'Regularly', every: 45, perDay: 6, dates: 'some' }),
    often: Object.freeze({ label: 'Often', every: 20, perDay: 12, dates: 'often' }),
    always: Object.freeze({ label: 'All the time', every: 10, perDay: 30, dates: 'often' }),
});
export const DATE_PACES = Object.freeze({ rare: 'Rarely', some: 'When it fits', often: 'Readily' });
/** The chance that somebody already matched makes the move, rather than somebody new. */
export const MATCH_MOVES = Object.freeze({ rare: 0.3, some: 0.5, often: 0.7 });
export const SPARK_DEFAULTS = Object.freeze({ on: true, when: 'random', pace: 'regular', every: 45, perDay: 6, dates: 'some' });
export const MAX_THREAD = 120;
export const MAX_CHATS = 60;
export const BIO_MAX = 240;
/** Real minutes after which somebody answers a like even if they have not come online. */
export const ANSWER_LATEST_MIN = 30;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v, max = 600) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v !== '' && v !== null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const time = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const one = (v, list) => (list.includes(v) ? v : '');
/** A map by name that a character called "constructor" cannot trip over. */
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);

/** A kind of date from any of its names: the id, the words on the button, or how a model says it. '' when it is none. */
export function kindFrom(v) {
    const s = str(v, 60).toLowerCase();
    if (!s) return '';
    if (/friend|platonic/.test(s)) return 'friends';
    if (/fling|casual/.test(s)) return 'fling';
    if (/serious|romantic|relationship/.test(s)) return 'serious';
    return '';
}
const kindsFrom = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[,/&]|\band\b|\bor\b/)).map(kindFrom).filter(Boolean))];

export function sparkSettings(raw) {
    const r = isObj(raw) ? raw : {};
    const own = {
        every: int(r.every, 5, 1440, SPARK_DEFAULTS.every),
        perDay: int(r.perDay, 1, 50, SPARK_DEFAULTS.perDay),
        dates: Object.hasOwn(DATE_PACES, String(r.dates)) ? r.dates : SPARK_DEFAULTS.dates,
    };
    // saved before there were presets: the numbers someone changed are their own
    const pace = r.pace === 'custom' || Object.hasOwn(SPARK_PACES, String(r.pace)) ? r.pace
        : own.every === SPARK_DEFAULTS.every && own.perDay === SPARK_DEFAULTS.perDay ? SPARK_DEFAULTS.pace : 'custom';
    const { every, perDay, dates } = pace === 'custom' ? own : SPARK_PACES[pace];
    return {
        on: typeof r.on === 'boolean' ? r.on : SPARK_DEFAULTS.on,
        when: SPARK_WHEN.includes(r.when) ? r.when : SPARK_DEFAULTS.when,
        pace, every, perDay, dates,
    };
}

function normalizeDate(raw) {
    if (!isObj(raw)) return null;
    return { kind: one(raw.kind, DATE_KINDS) || 'friends', place: str(raw.place, 80), placeId: str(raw.placeId, 80), when: str(raw.when, 80), state: one(raw.state, ['yes', 'no']) || 'asked' };
}
function normalizeMessage(raw) {
    if (!isObj(raw)) return null;
    const date = normalizeDate(raw.date);
    const text = str(raw.text, 1200);
    if (!text && !date) return null;
    return { who: raw.who === 'me' ? 'me' : 'them', text, ts: time(raw.ts), sc: Number.isFinite(raw.sc) ? raw.sc : null, ...(date ? { date } : {}) };
}
export function normalizePerson(raw) {
    const r = isObj(raw) ? raw : {};
    const thread = (Array.isArray(r.thread) ? r.thread : []).map(normalizeMessage).filter(Boolean).slice(-MAX_THREAD);
    return {
        me: one(r.me, ['like', 'pass']), them: one(r.them, ['like', 'no']), kind: one(r.kind, DATE_KINDS), ask: r.ask === true, req: r.req === true,
        match: time(r.match), gone: r.gone === true, unread: int(r.unread, 0, 99, 0), ts: time(r.ts), thread,
    };
}
const profile = (raw) => ({ bio: str(raw?.bio, BIO_MAX), kinds: kindsFrom(raw?.kinds) });
const mapOf = (raw, fn) => { const out = {}; for (const [k, v] of Object.entries(isObj(raw) ? raw : {})) if (str(k)) Object.defineProperty(out, k, { value: fn(v), enumerable: true, writable: true, configurable: true }); return out; };

export function normalizeSpark(raw) {
    const r = isObj(raw) ? raw : {};
    const chats = Object.entries(isObj(r.chats) ? r.chats : {}).sort((a, b) => time(b[1]?.lastAt) - time(a[1]?.lastAt)).slice(0, MAX_CHATS);
    return {
        cfg: sparkSettings(r.cfg),
        joined: mapOf(r.joined, v => v === true),
        me: mapOf(r.me, profile),
        bios: mapOf(r.bios, profile),
        chats: Object.fromEntries(chats.map(([id, c]) => [id, { people: mapOf(c?.people, normalizePerson), day: str(c?.day, 40), today: int(c?.today, 0, 999, 0), lastAt: time(c?.lastAt) }])),
    };
}

/** This chat's part of the store, made when it is not there. */
export function chatState(store, chatId, now = Date.now()) {
    if (!own(store.chats, chatId)) store.chats[chatId] = { people: {}, day: '', today: 0, lastAt: now };
    return store.chats[chatId];
}
export const personIn = (state, name) => own(state?.people, name) || null;
export function personFor(state, name) {
    if (!own(state.people, name)) Object.defineProperty(state.people, name, { value: normalizePerson(null), enumerable: true, writable: true, configurable: true });
    return state.people[name];
}

/** Everything about one name, under the new one, after a character is renamed. */
export function renameInSpark(store, from, to) {
    if (!isObj(store) || from === to) return;
    const move = (m) => { if (own(m, from) === undefined) return; if (own(m, to) === undefined) m[to] = m[from]; delete m[from]; };
    move(store.bios);
    for (const c of Object.values(isObj(store.chats) ? store.chats : {})) move(c?.people);
}

/* ---- who shows where ------------------------------------------------------------------ */

const hash = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };

/**
 * The people to swipe on, in an order that stays the same in a chat. Somebody who already likes the player comes within
 * the first few, as real apps do.
 */
export function deckOf(names, state, seed = '') {
    const left = names.filter(n => { const p = personIn(state, n); return !p || (!p.me && !p.match && !p.gone && !p.req); });
    const rank = (n) => hash(`${seed}|${n}`) / (personIn(state, n)?.them === 'like' ? 4 : 1);
    return left.sort((a, b) => rank(a) - rank(b));
}
const listed = (names, state, test) => names.map(n => ({ name: n, p: personIn(state, n) })).filter(x => x.p && !x.p.gone && test(x.p)).sort((a, b) => b.p.ts - a.p.ts);
/** People who like the player and have not been answered. */
export const likesOf = (names, state) => listed(names, state, p => !p.match && p.them === 'like' && !p.req && !p.me);
export const requestsOf = (names, state) => listed(names, state, p => !p.match && p.req);
export const matchesOf = (names, state) => listed(names, state, p => p.match > 0);
/** People the player liked who have not decided. */
export const waitingOf = (names, state) => listed(names, state, p => p.ask && !p.match);
export const passedOf = (names, state) => names.filter(n => personIn(state, n)?.me === 'pass');
/** What the badge counts: likes, requests and unread messages. */
export const newsOf = (names, state) => likesOf(names, state).length + requestsOf(names, state).length + matchesOf(names, state).reduce((a, x) => a + x.p.unread, 0);

/* ---- what each action does ------------------------------------------------------------- */

export function say(p, who, text, { now = Date.now(), sc = null, date = null } = {}) {
    const m = normalizeMessage({ who, text, ts: now, sc, date });
    if (!m) return null;
    p.thread = [...p.thread, m].slice(-MAX_THREAD);
    p.ts = now;
    if (who === 'them') p.unread = Math.min(99, p.unread + 1);
    return m;
}
function makeMatch(p, now) { p.match = now; p.ask = false; p.req = false; p.me = 'like'; p.them = 'like'; p.ts = now; }

/** The player likes them, with a note or without. 'match' when they already liked the player, else 'waiting'. */
export function likeThem(p, { note = '', now = Date.now(), sc = null } = {}) {
    if (p.gone || p.match) return p.match ? 'match' : '';
    const already = p.them === 'like';
    p.me = 'like'; p.ts = now;
    if (note) say(p, 'me', note, { now, sc });
    if (already) { makeMatch(p, now); return 'match'; }
    p.ask = true; p.them = '';
    return 'waiting';
}
/** Not for the player: off the swipe page, the likes and the requests. They are not told. */
export function passThem(p, now = Date.now()) { if (p.match) return; p.me = 'pass'; p.ask = false; p.req = false; p.unread = 0; p.ts = now; }
/** People passed on come back to the swipe page. Somebody who turned the player down stays away. */
export function bringBack(state) { let n = 0; for (const p of Object.values(state.people)) if (p.me === 'pass' && !p.gone) { p.me = ''; n++; } return n; }

/** They decide on a like. A no is never told to the player: nothing happens, as on a real app. */
export function theyDecide(p, { yes, kind = '', text = '', now = Date.now(), sc = null }) {
    if (!p.ask || p.gone) return false;
    p.ask = false;
    if (!yes) { p.them = 'no'; return false; }
    if (kind) p.kind = kind;
    makeMatch(p, now);
    if (text) say(p, 'them', text, { now, sc }); else p.unread = Math.max(1, p.unread);
    return true;
}
/** They like the player, or write first. Anyone passed on, turned down or gone does nothing. */
export function theyLike(p, { kind = '', text = '', now = Date.now(), sc = null }) {
    if (p.gone || p.match || p.me === 'pass' || p.them === 'no' || p.req || (p.them === 'like' && !text)) return '';
    if (kind) p.kind = kind;
    if (p.me === 'like') { makeMatch(p, now); if (text) say(p, 'them', text, { now, sc }); else p.unread = 1; return 'match'; }
    p.them = 'like'; p.ts = now;
    if (!text) return 'like';
    p.req = true; say(p, 'them', text, { now, sc });
    return 'request';
}
export function acceptRequest(p, now = Date.now()) { if (!p.req || p.gone) return false; makeMatch(p, now); p.unread = 0; return true; }
/** Unmatched, by either side: the chat goes, and neither sees the other here again. */
export function unmatch(p, now = Date.now()) { Object.assign(p, normalizePerson({ gone: true, ts: now })); }

/** The date still waiting for an answer, and who asked. */
export const openDate = (p) => p.thread.findLast(m => m.date?.state === 'asked') || null;
/** The date they last agreed on. */
export const agreedDate = (p) => p.thread.findLast(m => m.date?.state === 'yes') || null;
/** One question at a time: a new one takes the place of one still open. */
export function askDate(p, who, date, text = '', { now = Date.now(), sc = null } = {}) {
    if (!p.match || p.gone) return null;
    const old = openDate(p); if (old) old.date.state = 'no';
    return say(p, who, text, { now, sc, date: { ...date, state: 'asked' } });
}
/** Answers the open date. Only the one who was asked can. */
export function answerDate(p, who, yes) {
    const m = openDate(p);
    if (!m || m.who === who) return null;
    m.date.state = yes ? 'yes' : 'no';
    if (yes) p.kind = m.date.kind;
    return m;
}
export function dateWords(d) {
    return [KIND_WORDS[d.kind], d.place, d.when].filter(Boolean).join(' · ');
}

/* ---- when somebody acts by themselves -------------------------------------------------- */

/** The likes to be decided now: people online decide within a few minutes, anybody else after half an hour. */
export function decidingNow(waiting, { online, now = Date.now(), rng = Math.random, most = 4 }) {
    return waiting.filter(({ name, p }) => (online(name) && now - p.ts > 20000 && rng() < 0.6) || now - p.ts > ANSWER_LATEST_MIN * 60000).slice(0, most).map(x => x.name);
}
/** Whether somebody makes a move this minute. The wait varies between half and one and a half times the setting. */
export function sparkDue(cfg, state, { now = Date.now(), day = '' } = {}) {
    if (!cfg.on || cfg.when !== 'random') return false;
    if (state.day === day && state.today >= cfg.perDay) return false;
    return now - state.lastAt >= cfg.every * 60000 * (0.5 + (hash(state.lastAt) % 1000) / 1000);
}
export function countMove(state, { now = Date.now(), day = '' } = {}) {
    if (state.day !== day) { state.day = day; state.today = 0; }
    state.today++; state.lastAt = now;
}
/** Who might notice the player: up to `many`, people who know and like the player ahead of the rest, enemies rarely. */
export function pickAdmirers(people, { many = 4, rng = Math.random } = {}) {
    return people.map(x => ({ name: x.name, at: rng() ** (1 / (x.foe ? 0.15 : 1 + (x.friend ? 2 : 0) + (x.saved ? 1 : 0))) })).sort((a, b) => b.at - a.at).slice(0, many).map(x => x.name);
}

/* ---- prompts --------------------------------------------------------------------------- */

export const SPARK_SYSTEM = 'You write for Spark, a dating app on the phones of the characters in a roleplay story. Everyone on Spark is an adult. '
    + 'Each person is themselves: their own voice, pride, shyness, taste, loyalties and secrets decide what they write and whom they want. '
    + 'They are not there to please the player. Many are not interested, some are already taken, some only want a friend, and some are bad at this. '
    + 'They write as people write on a dating app: short, in character, no narration, no stage directions, no hashtags. '
    + 'Flirting is fine; nothing sexually explicit is ever written.';

const block = (p) => [`### ${p.name}`, str(p.card, 1500), p.bio ? `Their Spark profile: ${p.bio}` : '', p.kinds?.length ? `They are open to: ${p.kinds.map(k => KIND_WORDS[k]).join(', ')}` : '',
    p.feel ? `How they feel about the player: ${p.feel}` : '', p.story ? `What they know of the story lately:\n${p.story}` : '', p.note ? `The player wrote to them: "${str(p.note, 400)}"` : ''].filter(Boolean).join('\n');
export function profileWords(me) {
    return [`The player's Spark profile. Name: ${me.name}.`, me.bio ? `They wrote: "${me.bio}"` : 'They wrote nothing about themselves.',
        me.kinds?.length ? `Looking for: ${me.kinds.map(k => KIND_WORDS[k]).join(', ')}.` : '', me.photos?.length ? `Photos: ${me.photos.slice(0, 4).map((t, i) => `(${i + 1}) ${str(t, 200)}`).join(' ')}` : ''].filter(Boolean).join('\n');
}
const KIND_RULE = 'KIND is one of: fling (a casual fling), serious (a serious date), friends (just friends).';

export function bioPrompt({ people, lang = 'English' }) {
    return `${people.map(block).join('\n\n')}\n\nEach of these people fills in their Spark profile. Write in ${lang}. One line each, in exactly this form:\n@Name: KINDS | what they wrote about themselves\n`
        + `${KIND_RULE} KINDS is one or more of them with commas between, as fits the person; somebody already taken, or not looking for romance, puts friends. `
        + 'What they wrote is one to three short sentences, at most 35 words, in their own voice, and never says how old they are or gives away a secret.';
}
export function decidePrompt({ people, me, lang = 'English' }) {
    return `${people.map(block).join('\n\n')}\n\n${profileWords(me)}\n\nThe player liked each of these people on Spark. Each decides alone whether to like the player back, honestly, from who they are, how they feel about the player and what the player wrote. `
        + `Write in ${lang}. One line each, in exactly one of these forms:\n@Name: yes | KIND | their first message to the player\n@Name: no\n${KIND_RULE} The first message is one or two short sentences.`;
}
export function admirerPrompt({ people, me, lang = 'English' }) {
    return `${people.map(block).join('\n\n')}\n\n${profileWords(me)}\n\nThe player's profile comes up while these people are on Spark. Each does what they really would. Most people swipe past most profiles. `
        + `Write in ${lang}. One line each, in exactly one of these forms:\n@Name: pass\n@Name: like | KIND\n@Name: message | KIND | what they write\n${KIND_RULE} A message is one or two short sentences, and only from somebody bold enough to write first.`;
}
/** @param {{ person: object, me: object, thread: object[], places?: string[], first?: boolean, lang?: string }} o `first`: they write by themselves, nobody has asked them anything */
export function chatPrompt({ person, me, thread, places = [], first = false, dates = 'some', lang = 'English' }) {
    const lines = thread.slice(-30).map(m => `${m.who === 'me' ? me.name : person.name}: ${[m.text, m.date ? `(asks for a date: ${dateWords(m.date)}; ${{ asked: 'not answered yet', yes: 'accepted', no: 'turned down' }[m.date.state]})` : ''].filter(Boolean).join(' ')}`).join('\n');
    const last = thread.findLast(m => m.date?.state === 'asked');
    const asked = last && last.who === 'me';
    return [block(person), profileWords(me), `They matched on Spark. Their chat so far:\n${lines || '(nothing yet)'}`,
        `${first ? `${person.name} writes to the player by themselves now` : `${person.name} answers now`}. Write in ${lang}: one to three short messages, each on its own line, only what ${person.name} types, with no name in front.`,
        asked ? `The player's question about a date is open. ${person.name} must answer it the way they really would: put [YES] or [NO] alone on the last line. Saying no and offering another time or another kind of date is fine.`
            : `${{ rare: 'Rarely, and only once they know each other well,', often: 'As soon as the chat goes well enough, if it is at all like them,' }[dates] || 'Only when it fits who they are and how the chat is going,'} ${person.name} may ask the player out, with this alone on the last line: [DATE KIND | place | when]. ${KIND_RULE}${places.length ? ` The place is one of: ${places.slice(0, 40).join('; ')}.` : ''}`,
        `If ${person.name} has had enough of the player, they may unmatch, with [UNMATCH] alone on the last line. That is rare.`].join('\n\n');
}

/* ---- reading the answers ----------------------------------------------------------------- */

const unquote = (t) => str(t, 1200).replace(/^["“](.*)["”]$/s, '$1').trim();
/** Lines of the form "@Name: a | b | c", for the names asked about, one each. */
export function parseLines(out, names) {
    const byLength = [...names].sort((a, b) => b.length - a.length);
    const found = new Map();
    for (const raw of String(out ?? '').split(/\r?\n/)) {
        const line = raw.replace(/^[\s>*\-•]+/, '').replace(/\*\*/g, '').replace(/^@/, '').trim();
        const name = byLength.find(n => line.toLowerCase().startsWith(n.toLowerCase()) && /^\s*[:|]/.test(line.slice(n.length)));
        if (!name || found.has(name)) continue;
        found.set(name, line.slice(name.length).replace(/^\s*[:|]\s*/, '').split('|').map(s => s.trim()));
    }
    return found;
}
export function parseBios(out, names) {
    const res = {};
    for (const [n, [kinds, ...rest]] of parseLines(out, names)) { const bio = unquote(rest.join('|')).slice(0, BIO_MAX); if (bio) res[n] = { bio, kinds: kindsFrom(kinds) }; }
    return res;
}
export function parseDecisions(out, names) {
    const res = new Map();
    for (const [n, [word, kind, ...rest]] of parseLines(out, names)) {
        if (/^yes\b/i.test(word)) res.set(n, { yes: true, kind: kindFrom(kind), text: unquote(rest.join('|')) });
        else if (/^no\b/i.test(word)) res.set(n, { yes: false, kind: '', text: '' });
    }
    return res;
}
export function parseAdmirers(out, names) {
    const res = new Map();
    for (const [n, [word, kind, ...rest]] of parseLines(out, names)) {
        const text = unquote(rest.join('|'));
        if (/^like/i.test(word)) res.set(n, { kind: kindFrom(kind), text: '' });
        else if (/^(message|date)/i.test(word) && text) res.set(n, { kind: kindFrom(kind), text });
    }
    return res;
}
/** @returns {{ texts: string[], answer: ''|'yes'|'no', date: object|null, unmatch: boolean }} */
export function parseChat(out, name) {
    const res = { texts: [], answer: '', date: null, unmatch: false };
    const text = String(out ?? '').replace(/\[([^\]\n]*)\]/g, (all, inside) => {
        const s = inside.trim();
        if (/^(yes|accept)$/i.test(s)) { res.answer = 'yes'; return ''; }
        if (/^(no|decline)$/i.test(s)) { res.answer = 'no'; return ''; }
        if (/^unmatch$/i.test(s)) { res.unmatch = true; return ''; }
        if (/^date\b/i.test(s)) {
            const [kind, place, when] = s.replace(/^date\b\s*[:|]?\s*/i, '').split('|');
            if (kindFrom(kind)) res.date = { kind: kindFrom(kind), place: str(place, 80), placeId: '', when: str(when, 80) };
            return '';
        }
        return all;
    });
    const lead = new RegExp(`^@?${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*`, 'i');
    res.texts = text.split(/\r?\n/).map(l => unquote(l.trim().replace(lead, ''))).filter(Boolean).slice(0, 3);
    return res;
}

/* ---- what the rest is told ---------------------------------------------------------------- */

/** One line for the phone's own texts, so somebody matched on Spark knows it there too. '' when there is nothing. */
export function sparkLine(p, name, player) {
    if (!p?.match || p.gone) return '';
    const d = agreedDate(p)?.date;
    return `${name} and ${player} matched on Spark, a dating app.${d ? ` They agreed on a date (${dateWords(d)}).` : ''} Nobody else knows unless they were told.`;
}
/** The agreed date as the story is told it. */
export function dateReport(name, player, d) {
    const kind = { fling: 'a casual fling, with no promises', serious: 'a serious date', friends: 'time together as friends, nothing romantic' }[d.kind];
    return `${player} and ${name} matched on the dating app Spark and agreed to meet: ${[kind, d.place ? `at ${d.place}` : '', d.when].filter(Boolean).join(', ')}. They both said yes to it. It has not happened yet.`;
}
