import {
    normalizeSpark, sparkSettings, chatState, personIn, personFor, deckOf, likesOf, requestsOf, matchesOf, waitingOf, passedOf, newsOf,
    likeThem, passThem, bringBack, theyDecide, theyLike, acceptRequest, unmatch, say, askDate, answerDate, openDate, dateWords, agreedDate,
    callOff, canUndo, undoWords, tellDate, wroteSince, isRepeat, mendDates, storyNews, newsText, newsTold,
    decidingNow, sparkDue, countMove, pickAdmirers, sparkLine, SPARK_SYSTEM, bioPrompt, decidePrompt, admirerPrompt, chatPrompt,
    parseBios, parseDecisions, parseAdmirers, parseChat, DATE_KINDS, KIND_WORDS, KIND_NOTES, BIO_MAX, SPARK_PACES, DATE_PACES, MATCH_MOVES,
} from '../../src/phone-spark-core.js';
import { waitsForPress } from '../../src/ui-edit-guard.js';

/**
 * Spark, the phone's dating app (fork, Dec 27 2026): the swipe page, who likes the player, chats with dates, the player's
 * own profile and the list of who may be on it. The rules, the prompts and the store are in src/phone-spark-core.js.
 *
 * It draws on the phone's screen (#rph-roster-body) in its own dark look, whatever skin the phone wears. Everything it
 * needs from the phone is handed in (`deps`), as for Buzz; what is new here:
 *
 * @param {object} deps the ones Buzz has (settings, save, people, online, muted, saved, setMuted, faction, card, story, knows,
 *   imgTag, hydrate, callAI, phoneBusy, player, chatId, storyMs, lang, persona, ago, message, on, looking, changed, news, aiReady,
 *   esc, toast, friends, foes), and:
 * @param {(n: string) => boolean} deps.adult the card is ticked as an adult @param {(n: string, on: boolean) => void} deps.setAdult
 * @param {() => Set<string>} deps.dead lower-case names of the dead
 * @param {(n: string) => { file: string, text: string }[]} deps.photos their dating app photos
 * @param {(n: string) => string} deps.portrait the card's portrait, for somebody without photos
 * @param {(n: string) => string} deps.home the place on their card
 * @param {() => { id: string, file: string, text: string, dating: boolean }[]} deps.myGallery the player's own gallery
 * @param {(id: string, on: boolean) => void} deps.markMine @param {() => Promise<boolean>} deps.uploadMine
 * @param {() => Promise<{ id: string, name: string }[]>} deps.places Explore's places
 * @param {(placeId: string, who: string) => Promise<boolean>} deps.openMap
 * @param {(e: { kind: string, key: string, names: string[], text?: string }) => void} [deps.notify] a like, a match or words for the player
 * @param {(n: string, o: { said: string, place: 'spark'|'texts' }) => Promise<string>} [deps.remember] older words of their Spark chat that matter
 *   (Vectors), for them alone; '' when off
 * @param {(source: { draw: () => object|null, spend: (drawn: object) => void }) => void} deps.feedStory where the story model gets the dates it has not heard of
 */
export function createSpark(deps) {
    const esc = deps.esc;
    let view = 'deck';            // deck | likes | chats | me | person | chat | adults
    let who = '';
    let stack = [];
    let shot = 0;                 // which photo of the open card
    let menu = false;             // the "..." of the open person
    let asking = null;            // the date being put together: { kind, place, when, text }
    let noting = false;           // a first note is being written to somebody
    let find = '';
    let busy = '';                // '' | 'bios' | 'decide' | 'move' | a name being written for
    let retryAt = 0;              // after a request failed: not before this
    let host = null;
    let places = [];
    const drafts = new Map();     // chat id + name -> what is being typed

    const live = (s) => Boolean(s && s.cfg && s.chats && s.bios && s.me && s.joined);
    const store = () => { const s = deps.settings(); if (!live(s.spark)) s.spark = normalizeSpark(s.spark); return s.spark; };
    const cfg = () => sparkSettings(store().cfg);
    const mended = new WeakSet();   // chats whose raw invitations have been turned into cards
    const state = () => {
        const s = chatState(store(), deps.chatId());
        if (!mended.has(s)) { mended.add(s); if (Object.values(s.people).reduce((n, p) => n + mendDates(p), 0)) deps.save(); }
        return s;
    };
    const toStory = () => cfg().toStory;
    const player = () => deps.player() || 'You';
    /** The adult tick on the player's own card; without a card, the one kept here. */
    const joined = () => deps.meAdult() ?? store().joined[player()] === true;
    /** Everyone who may be on Spark here: on the phone in this chat, ticked as an adult, not muted or blocked, not dead. */
    const people = () => { const dead = deps.dead(); return deps.people().filter(n => deps.adult(n) && !deps.muted(n) && !dead.has(n.toLowerCase())); };
    const mine = () => { const m = store().me[player()]; return { name: player(), bio: m?.bio || '', kinds: m?.kinds || [], photos: deps.myGallery().filter(p => p.dating).map(p => p.text) }; };
    const setMine = (patch) => { const { bio, kinds } = mine(); store().me[player()] = { bio, kinds, ...patch }; deps.save(); };
    const bioOf = (n) => (Object.hasOwn(store().bios, n) ? store().bios[n] : null);
    const draftKey = (n) => `${deps.chatId()}|${n}`;
    const day = () => new Date().toDateString();
    const now = () => ({ now: Date.now(), sc: deps.storyMs() });
    const redraw = () => { if (host && host.isConnected && host.dataset.app === 'spark' && !waitsForPress(host, redraw)) render(host); };
    const scroller = () => host?.parentElement;
    const tell = (st, kind, names, text = '', more = {}) => { if (names.length && deps.on() && st === state()) deps.notify?.({ kind, key: kind === 'like' ? 'like' : names[0], names, text, count: names.length, ...more }); };
    const reading = (n) => deps.looking() && view === 'chat' && who === n;

    // The story asks as each reply begins: the dates in this chat it has not heard of. The end of one is told of a blocked person too.
    deps.feedStory({
        draw: () => {
            if (!deps.on() || !cfg().on || !deps.chatId() || !joined()) return null;
            const here = new Set(people()); const dead = deps.dead();
            const news = storyNews(state(), (n, on) => (on ? here.has(n) : deps.adult(n) && !dead.has(n.toLowerCase())));
            return news.length ? { news, report: newsText(news, player()) } : null;
        },
        spend: ({ news }) => { newsTold(news); deps.save(); redraw(); },
    });

    /* ---- asking the model ------------------------------------------------------------------ */

    async function about(n, { note = '', said = note } = {}) {
        const b = bioOf(n);
        const feel = [deps.friends([n]).has(n) ? 'on good terms' : '', deps.foes([n]).has(n) ? 'dislikes them' : ''].filter(Boolean).join(', ');
        return { name: n, card: deps.card(n), story: [deps.story(n).slice(-1500), await deps.knows(n, { said })].filter(Boolean).join('\n'), bio: b?.bio, kinds: b?.kinds, feel, note };
    }
    /** One request at a time, never while the phone writes, and not again for ten minutes by itself after a failure. */
    async function ask(kind, make, use, { manual = false } = {}) {
        if (busy) return { ok: false, why: 'Spark is still busy. Try again in a moment.' };
        if (deps.phoneBusy()) return { ok: false, why: 'The phone is writing a reply. Try again when it is done.' };
        if (!deps.aiReady()) return { ok: false, why: 'No AI is connected, so nobody can answer.' };
        if (!manual && Date.now() < retryAt) return { ok: false, why: '' };
        const chat = deps.chatId();
        if (!chat) return { ok: false, why: 'Open a chat first.' };
        busy = kind; redraw();
        try {
            const out = await deps.callAI(SPARK_SYSTEM, [deps.persona(), await make()].filter(Boolean).join('\n\n'));
            // another chat was opened meanwhile: the answer belongs to the one it was asked in
            const done = use(out, chatState(store(), chat)); retryAt = 0;
            deps.save();
            return { ok: true, done };
        } catch (e) {
            console.warn('[Phone] Spark got no answer', e);
            retryAt = Date.now() + 10 * 60000;
            return { ok: false, why: String(e?.message || e) };
        } finally { busy = ''; redraw(); deps.news(); }
    }

    /** The next few people on the swipe page write their profiles, once for good. */
    async function writeBios(names, manual = false) {
        const need = names.filter(n => !bioOf(n)).slice(0, 5);
        if (!need.length) return;
        await ask('bios', async () => bioPrompt({ people: await Promise.all(need.map(n => about(n))), lang: deps.lang() }), (out) => {
            Object.assign(store().bios, parseBios(out, need));
        }, { manual });
    }
    async function decide(names, manual = false) {
        if (!names.length) return { ok: true };
        const s = state();
        const notes = names.map(n => personIn(s, n)?.thread.findLast(m => m.who === 'me')?.text || '');
        return ask('decide', async () => decidePrompt({ people: await Promise.all(names.map((n, i) => about(n, { note: notes[i] }))), me: mine(), lang: deps.lang() }), (out, st) => {
            for (const [n, a] of parseDecisions(out, names)) {
                const p = personIn(st, n);
                if (p && theyDecide(p, { ...a, ...now() })) tell(st, 'match', [n], a.text);
            }
        }, { manual });
    }
    /** Somebody makes a move: a match writes or asks the player out, or people who have not met them here like them or write first. */
    async function move({ manual = false } = {}) {
        const s = state();
        const here = people();
        const online = here.filter(deps.online);
        const pool = online.length ? online : manual ? here : [];
        const quiet = matchesOf(pool, s).filter(({ p }) => Date.now() - p.ts > Math.min(30, cfg().every) * 60000 && !openDate(p) && p.thread.at(-1)?.who !== 'them');
        countMove(s, { day: day() }); deps.save();
        if (!manual && quiet.length && Math.random() < MATCH_MOVES[cfg().dates]) { await answer(quiet[Math.floor(Math.random() * quiet.length)].name, { first: true }); return { ok: true, count: 1 }; }
        const free = pool.filter(n => { const p = personIn(s, n); return !p || (!p.match && !p.gone && !p.req && p.me !== 'pass' && p.them === '' && !p.ask); });
        const friends = deps.friends(free); const foes = deps.foes(free);
        const names = pickAdmirers(free.map(n => ({ name: n, friend: friends.has(n), foe: foes.has(n), saved: deps.saved(n) })));
        if (!names.length) return { ok: false, why: 'Nobody new is on Spark right now.' };
        const r = await ask('move', async () => admirerPrompt({ people: await Promise.all(names.map(n => about(n))), me: mine(), lang: deps.lang() }), (out, st) => {
            let count = 0; const likes = [];
            for (const [n, a] of parseAdmirers(out, names)) {
                const r = theyLike(personFor(st, n), { ...a, ...now() });
                if (r) count++;
                if (r === 'like') likes.push(n); else if (r) tell(st, r, [n], a.text);
            }
            tell(st, 'like', likes);
            return count;
        }, { manual });
        return { ...r, count: r.done || 0 };
    }
    async function answer(n, { first = false } = {}) {
        const p = personIn(state(), n);
        if (!p?.match) return;
        const open = openDate(p);
        const asked = open?.who === 'me';
        const judge = open?.who === 'them' && wroteSince(p, open);
        // the latest messages, so what they remember is about what was just said
        const said = p.thread.slice(-6).map(m => `${m.who === 'me' ? player() : n}: ${[m.text, m.date ? dateWords(m.date) : ''].filter(Boolean).join(' ')}`).join('\n');
        const r = await ask(n, async () => chatPrompt({ person: await about(n, { said }), earlier: await deps.remember?.(n, { said, place: 'spark' }) || '', me: mine(), thread: p.thread, places: places.map(x => x.name), first, dates: cfg().dates, lang: deps.lang() }), (out, st) => {
            const q = personIn(st, n);
            if (!q || !q.match) return;      // unmatched while they were writing
            const a = parseChat(out, n);
            if (a.unmatch) { unmatch(q); if (who === n && view === 'chat') { view = 'chats'; stack = []; } deps.toast('info', `${n} unmatched you on Spark.`); return; }
            if (a.date && isRepeat(q, a.date)) a.date = null;
            if (asked && a.answer) answerDate(q, 'them', a.answer === 'yes', { toStory: toStory() });
            // what the player wrote answers the invitation they were asked about, unless a new plan came with it or a button was quicker
            else if (judge && a.player && !a.date && openDate(q)?.ts === open.ts) answerDate(q, 'me', a.player === 'yes', { toStory: toStory(), words: true });
            else if (!open && a.off) callOff(q, agreedDate(q), { words: true });
            const last = a.date ? a.texts.pop() || '' : '';
            for (const text of a.texts) say(q, 'them', text, now());
            if (a.date) { const at = places.find(x => x.name.toLowerCase() === a.date.place.toLowerCase()); askDate(q, 'them', { ...a.date, placeId: at?.id || '' }, last, now()); }
            if (reading(n)) q.unread = 0;
            const said = q.thread.at(-1);
            if (said?.who === 'them' && (a.texts.length || a.date)) tell(st, a.date ? 'date' : 'message', [n], said.text || (a.date ? dateWords(said.date) : ''), { answer: !first, count: Math.max(1, a.texts.length) });
        }, { manual: true });
        if (!r.ok && r.why && !first) deps.toast('warning', `${n} did not answer: ${r.why}`);
    }

    /** The minute check. */
    async function tick() {
        if (!deps.on() || !cfg().on || !joined() || !deps.chatId() || busy) return;
        const s = state();
        const due = decidingNow(waitingOf(people(), s), { online: deps.online });
        if (due.length) { await decide(due); return; }
        if (sparkDue(cfg(), s, { day: day() })) await move();
    }

    /* ---- what the player does ------------------------------------------------------------------ */

    function like(n, note = '') {
        const r = likeThem(personFor(state(), n), { note, ...now() });
        shot = 0; noting = false; drafts.delete(draftKey(n)); deps.save();
        if (r === 'match') { deps.toast('success', `You and ${n} matched on Spark.`); if (note) void answer(n); }
        afterCard(r === 'match' ? n : '');
    }
    function pass(n) { passThem(personFor(state(), n)); shot = 0; noting = false; deps.save(); afterCard(); }
    /** After a card is answered: the next one, or back to the list it was opened from; a match opens its chat. */
    function afterCard(matched = '') {
        if (matched) { stack = []; view = 'chats'; go('chat', matched); return; }
        if (view !== 'deck') { if (!back()) redraw(); } else redraw();
        ahead();
    }
    const ahead = () => { if (view === 'deck' && joined() && cfg().on) void writeBios(deckOf(people(), state(), deps.chatId()).slice(0, 5)); };

    async function send(n) {
        const words = (drafts.get(draftKey(n)) || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
        const p = personIn(state(), n);
        if (!words || !p?.match) return;
        if (busy) { deps.toast('info', 'Spark is still busy. Try again in a moment.'); return; }
        drafts.delete(draftKey(n));
        say(p, 'me', words, now()); deps.save(); redraw(); toEnd();
        await answer(n); toEnd();
    }
    async function sendDate(n) {
        const p = personIn(state(), n);
        if (!p?.match || !asking) return;
        if (busy) { deps.toast('info', 'Spark is still busy. Try again in a moment.'); return; }
        const at = places.find(x => x.name === asking.place);
        askDate(p, 'me', { kind: asking.kind, place: asking.place, placeId: at?.id || '', when: asking.when }, asking.text, now());
        asking = null; deps.save(); redraw(); toEnd();
        await answer(n); toEnd();
    }
    function settle(n, yes) {
        const p = personIn(state(), n);
        const m = p && answerDate(p, 'me', yes, { toStory: toStory() });
        if (!m) return;
        // an old invitation, talked about long since: the press only settles it
        if (m.date.late) { deps.save(); redraw(); return; }
        say(p, 'me', yes ? 'Yes. I will be there.' : 'Not this time.', now());
        deps.save(); redraw(); toEnd();
        void answer(n).then(toEnd);
    }
    function cancel(n, m) {
        const p = personIn(state(), n);
        if (!p || busy) { if (busy) deps.toast('info', 'Spark is still busy. Try again in a moment.'); return; }
        if (!callOff(p, m)) return;
        say(p, 'me', 'I have to call off our date.', now());
        deps.save(); redraw(); toEnd();
        void answer(n).then(toEnd);
    }
    const toEnd = () => { const b = scroller(); if (b && view === 'chat') b.scrollTop = b.scrollHeight; };

    /* ---- drawing ---------------------------------------------------------------------------------- */

    const icon = (n) => `<i class="fa-solid fa-${n}" aria-hidden="true"></i>`;
    const photosOf = (n) => { const list = deps.photos(n); if (list.length) return list; const file = deps.portrait(n); return file ? [{ file, text: '' }] : []; };
    const picture = (n, i = 0) => { const list = photosOf(n); const p = list[Math.min(i, list.length - 1)]; return p ? deps.imgTag(p.file) : `<span class="rph-spk-nopic" aria-hidden="true">${esc(n.slice(0, 1).toUpperCase())}</span>`; };
    const where = (n) => [deps.home(n), deps.faction(n)].filter(Boolean).join(' · ');
    const chips = (kinds) => (kinds?.length ? `<div class="rph-spk-chips">${kinds.map(k => `<span>${KIND_WORDS[k]}</span>`).join('')}</div>` : '');
    const menuHtml = (n, matched) => `<button type="button" class="rph-spk-round rph-spk-more" data-do="menu" aria-expanded="${menu}" aria-label="More about ${esc(n)}">${icon('ellipsis')}</button>${!menu ? '' : `<div class="rph-spk-menu" role="group" aria-label="${esc(n)}">
        ${matched ? `<button type="button" data-do="unmatch" data-name="${esc(n)}">${icon('heart-crack')}<span><b>Unmatch</b><small>The chat goes, and you do not see each other on Spark again.</small></span></button>` : ''}
        <button type="button" data-do="block" data-name="${esc(n)}">${icon('ban')}<span><b>Block</b><small>Off Spark and Buzz, and no texts from them. Undo it in Contacts, where they show as Muted.</small></span></button></div>`}`;

    function cardHtml(n) {
        const list = photosOf(n);
        shot = Math.min(shot, Math.max(0, list.length - 1));
        const b = bioOf(n); const p = personIn(state(), n);
        const likesYou = p?.them === 'like' && !p.match;
        return `<div class="rph-spk-card" data-name="${esc(n)}">
            <div class="rph-spk-photo">${picture(n, shot)}</div>
            ${list.length > 1 ? `<div class="rph-spk-bars" aria-hidden="true">${list.map((_, i) => `<i${i === shot ? ' class="on"' : ''}></i>`).join('')}</div>
            <button type="button" class="rph-spk-side left" data-do="shot" data-by="-1" aria-label="Photo before"></button><button type="button" class="rph-spk-side right" data-do="shot" data-by="1" aria-label="Next photo, ${shot + 1} of ${list.length} shown"></button>` : ''}
            <span class="rph-spk-stamp yes" aria-hidden="true">Like</span><span class="rph-spk-stamp no" aria-hidden="true">Pass</span>
            ${menuHtml(n, false)}
            <div class="rph-spk-info">
                <h2>${esc(n)}</h2>
                ${where(n) ? `<p class="rph-spk-where">${icon('location-dot')} ${esc(where(n))}</p>` : ''}
                ${likesYou ? `<p class="rph-spk-likes">${icon('heart')} Likes you${p.kind ? ` · ${KIND_WORDS[p.kind]}` : ''}</p>` : ''}
                <p>${b ? esc(b.bio) : busy === 'bios' ? 'Writing their profile…' : 'Has not written anything yet.'}</p>
                ${chips(b?.kinds)}
                ${noting ? `<div class="rph-spk-note"><textarea id="rph-spk-draft" class="text_pole" rows="2" maxlength="400" aria-label="Your note to ${esc(n)}" placeholder="Say something first"></textarea><div class="rph-spk-row"><button type="button" class="rph-spk-btn" data-do="note" data-name="${esc(n)}">Cancel</button><button type="button" class="rph-spk-btn main" data-do="sendnote" data-name="${esc(n)}">Send with a like</button></div></div>`
            : `<div class="rph-spk-acts"><button type="button" class="rph-spk-act" data-do="pass" data-name="${esc(n)}" aria-label="Pass on ${esc(n)}">${icon('xmark')}</button><button type="button" class="rph-spk-act like" data-do="like" data-name="${esc(n)}" aria-label="Like ${esc(n)}">${icon('heart')}</button><button type="button" class="rph-spk-act" data-do="note" data-name="${esc(n)}" aria-label="Write to ${esc(n)} first">${icon('comment')}</button></div>`}
            </div></div>`;
    }
    const empty = (head, text, button = '') => `<div class="rph-spk-empty"><h2>${head}</h2><p>${text}</p>${button}</div>`;
    const noAi = () => (deps.aiReady() ? '' : '<p class="rph-spk-hint">No AI is connected, so nobody can answer until one is.</p>');

    function deckHtml() {
        const all = people(); const s = state();
        const n = deckOf(all, s, deps.chatId())[0];
        if (n) return noAi() + cardHtml(n);
        if (!all.length) return empty('Nobody is on Spark yet', 'Tick the adults who may be on it. Factions switched off for this chat stay off.', '<button type="button" class="rph-spk-btn main" data-do="adults">Choose who is on Spark</button>');
        const passed = passedOf(all, s).length;
        return empty('That is everyone for now', waitingOf(all, s).length ? 'The people you liked have not all decided yet.' : 'You have seen everybody who is on Spark here.', passed ? `<button type="button" class="rph-spk-btn main" data-do="again">Show the ${passed} you passed on again</button>` : '');
    }
    function likesHtml() {
        const all = people(); const s = state();
        const likes = likesOf(all, s); const asks = requestsOf(all, s); const wait = waitingOf(all, s);
        return `${likes.length ? `<h2>${likes.length === 1 ? '1 person likes you' : `${likes.length} people like you`}</h2><div class="rph-spk-tiles">${likes.map(({ name, p }) => `<button type="button" class="rph-spk-tile" data-do="person" data-name="${esc(name)}">${picture(name)}<span><b>${esc(name)}</b>${p.kind ? `<small>${KIND_WORDS[p.kind]}</small>` : ''}</span></button>`).join('')}</div>` : ''}
            ${asks.length ? `<h2>Message requests</h2>${asks.map(({ name, p }) => `<div class="rph-spk-req"><button type="button" class="rph-spk-face" data-do="person" data-name="${esc(name)}" aria-label="${esc(name)}'s profile">${picture(name)}</button><div><b>${esc(name)}</b>${p.kind ? `<small> · ${KIND_WORDS[p.kind]}</small>` : ''}<p>${esc(p.thread.at(-1)?.text || '')}</p></div>
                <div class="rph-spk-row"><button type="button" class="rph-spk-btn" data-do="block" data-name="${esc(name)}">Block</button><button type="button" class="rph-spk-btn" data-do="pass" data-name="${esc(name)}">Decline</button><button type="button" class="rph-spk-btn main" data-do="accept" data-name="${esc(name)}">Accept</button></div></div>`).join('')}` : ''}
            ${!likes.length && !asks.length ? empty('No likes yet', cfg().when === 'random' ? 'People find you by themselves now and then. A photo and a few words on your profile help.' : 'Nobody comes by themselves: that is set to only when you ask.') : ''}
            ${wait.length ? `<h2>You liked</h2><p class="rph-spk-hint">${wait.map(x => esc(x.name)).join(', ')}. You hear from them if they like you too.</p><button type="button" class="rph-spk-btn" data-do="decide"${busy ? ' disabled' : ''}>${busy === 'decide' ? 'Asking…' : 'Ask them to decide now'}</button>` : ''}
            <button type="button" class="rph-spk-btn" data-do="move"${busy ? ' disabled' : ''}>${busy === 'move' ? 'Looking…' : 'See if anyone likes me now'}</button>${noAi()}`;
    }
    function chatsHtml() {
        const list = matchesOf(people(), state());
        if (!list.length) return empty('No matches yet', 'When you and somebody like each other, you can write here.');
        return list.map(({ name, p }) => {
            const m = p.thread.at(-1);
            const words = m ? `${m.who === 'me' ? 'You: ' : ''}${m.date ? `Date: ${dateWords(m.date)}` : m.text}` : 'You matched. Say hello.';
            return `<button type="button" class="rph-spk-conv${p.unread ? ' new' : ''}" data-do="chat" data-name="${esc(name)}"><span class="rph-spk-face">${picture(name)}</span><span><b>${esc(name)}</b><small>${esc(busy === name ? 'Typing…' : words)}</small></span>${p.unread ? `<em aria-label="${p.unread} new">${p.unread}</em>` : ''}</button>`;
        }).join('');
    }
    const answerRow = '<div class="rph-spk-row"><button type="button" class="rph-spk-btn" data-do="dateno">Not this time</button><button type="button" class="rph-spk-btn main" data-do="dateyes">Accept</button></div>';
    const placeOf = (d) => d.placeId || places.find(x => d.place && x.name.toLowerCase() === d.place.toLowerCase())?.id || '';
    function dateHtml(p, m, n, open) {
        const d = m.date; const theirs = m.who === 'them';
        const head = d.state === 'yes' ? `You have a date with ${esc(n)}` : d.moved ? 'This plan was changed' : d.state === 'no' ? 'This date is off' : theirs ? `${esc(n)} asked you out` : `You asked ${esc(n)} out`;
        const known = { wait: 'The story hears of it with its next reply.', told: 'The story knows about it.', off: 'The story hears with its next reply that it is off.' }[d.story] || '';
        const btn = (act, words, main = false) => `<button type="button" class="rph-spk-btn${main ? ' main' : ''}" data-do="${act}" data-ts="${m.ts}">${words}</button>`;
        const at = d.state === 'yes' && placeOf(d);
        const acts = d.state === 'asked' && open && theirs ? answerRow
            : d.state === 'yes' ? `<div class="rph-spk-row wrap">${at ? `<button type="button" class="rph-spk-btn" data-do="map" data-id="${esc(at)}">${icon('location-dot')} Map</button>` : ''}${btn('calloff', 'Call it off')}${known ? '' : btn('tell', 'Send to story', true)}</div>` : '';
        const undo = canUndo(p, m) ? `<p class="rph-spk-read">${d.was === 'yes' ? 'Called off, going by what was said.' : `Counted as a ${d.state === 'yes' ? 'yes' : 'no'} from what you wrote.`}</p><div class="rph-spk-row wrap">${btn('undo', 'Undo')}</div>` : '';
        return `<div class="rph-spk-date ${d.state}">${theirs && d.state !== 'no' ? `<div class="rph-spk-datepic">${picture(n)}</div>` : ''}<h3>${head}</h3><p>${esc(dateWords(d))}</p>${known ? `<p class="rph-spk-read">${known}</p>` : ''}${acts}${undo}</div>`;
    }
    function chatHtml() {
        const p = personIn(state(), who);
        const open = openDate(p);
        const bubbles = p.thread.map(m => `${m.text ? `<p class="rph-spk-msg ${m.who}">${esc(m.text)}</p>` : ''}${m.date ? dateHtml(p, m, who, m === open) : ''}`).join('');
        return `<div class="rph-spk-chathead"><button type="button" class="rph-spk-face" data-do="person" data-name="${esc(who)}" aria-label="${esc(who)}'s profile">${picture(who)}</button><div><b>${esc(who)}</b><small>${busy === who ? 'Typing…' : deps.online(who) ? 'Active now' : 'Away'}</small></div>
            <button type="button" class="rph-spk-round" data-do="text" data-name="${esc(who)}" aria-label="Text ${esc(who)} in Messages" title="Text in Messages">${icon('comment-sms')}</button>${menuHtml(who, true)}</div>
            <div class="rph-spk-thread" role="log" aria-label="Chat with ${esc(who)}">${bubbles || `<p class="rph-spk-hint">You and ${esc(who)} matched. Say hello.</p>`}${busy === who ? '<p class="rph-spk-msg them" aria-hidden="true">…</p>' : ''}</div>
            ${open?.who === 'them' && open !== p.thread.at(-1) && !asking ? `<div class="rph-spk-open"><p><b>${esc(who)} asked you out</b> ${esc(dateWords(open.date))}</p>${answerRow}</div>` : ''}
            ${asking ? askHtml() : `<div class="rph-spk-write"><textarea id="rph-spk-draft" class="text_pole" rows="1" maxlength="1000" aria-label="Message ${esc(who)}" placeholder="Message"></textarea><button type="button" class="rph-spk-round main" data-do="send" aria-label="Send">${icon('paper-plane')}</button><button type="button" class="rph-spk-btn light" data-do="ask">Ask out</button></div>`}`;
    }
    const askHtml = () => `<div class="rph-spk-ask"><h3>Ask ${esc(who)} out</h3>
        <div role="radiogroup" aria-label="What kind of date">${DATE_KINDS.map(k => `<button type="button" role="radio" aria-checked="${asking.kind === k}" class="rph-spk-kind${asking.kind === k ? ' on' : ''}" data-do="kind" data-kind="${k}"><b>${KIND_WORDS[k]}</b><small>${KIND_NOTES[k]}</small></button>`).join('')}</div>
        <label for="rph-spk-place">Where</label><input id="rph-spk-place" class="text_pole" list="rph-spk-places" maxlength="80" autocomplete="off"><datalist id="rph-spk-places">${places.map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist>
        <label for="rph-spk-when">When</label><input id="rph-spk-when" class="text_pole" maxlength="80" placeholder="Tonight at nine" autocomplete="off">
        <label for="rph-spk-line">Add a line, if you like</label><input id="rph-spk-line" class="text_pole" maxlength="300" autocomplete="off">
        <div class="rph-spk-row"><button type="button" class="rph-spk-btn" data-do="ask">Cancel</button><button type="button" class="rph-spk-btn main" data-do="senddate">Ask</button></div></div>`;
    function meHtml() {
        const m = mine(); const all = deps.myGallery();
        const passed = passedOf(people(), state()).length;
        return `<h2>${esc(player())}</h2><p class="rph-spk-hint">Your photos and words are what people decide on.</p>
            <h3>Your dating photos</h3>${all.length ? `<div class="rph-spk-mine">${all.map(p => `<button type="button" class="${p.dating ? 'on' : ''}" data-do="mine" data-id="${esc(p.id)}" aria-pressed="${p.dating}" aria-label="${esc(p.text.slice(0, 80))}">${deps.imgTag(p.file)}${p.dating ? icon('circle-check') : ''}</button>`).join('')}</div>` : '<p class="rph-spk-hint">Your persona has no pictures yet.</p>'}
            <button type="button" class="rph-spk-btn" data-do="upload">${icon('image')} Upload a photo</button>
            <h3><label for="rph-spk-bio">About you</label></h3><textarea id="rph-spk-bio" class="text_pole" rows="3" maxlength="${BIO_MAX}" placeholder="A few words, as you would write them"></textarea>
            <h3>What you are looking for</h3><div class="rph-spk-row wrap">${DATE_KINDS.map(k => `<button type="button" class="rph-spk-btn${m.kinds.includes(k) ? ' main' : ''}" data-do="mykind" data-kind="${k}" aria-pressed="${m.kinds.includes(k)}">${KIND_WORDS[k]}</button>`).join('')}</div>
            <h3>Who is on Spark</h3><button type="button" class="rph-spk-btn" data-do="adults">Choose who is on Spark (${people().length})</button>
            ${passed ? `<button type="button" class="rph-spk-btn" data-do="again">Show the ${passed} you passed on again</button>` : ''}`;
    }
    function adultsHtml() {
        const groups = new Map();
        const q = find.trim().toLowerCase();
        for (const n of deps.people().filter(x => !q || x.toLowerCase().includes(q) || deps.faction(x).toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b))) { const f = deps.faction(n) || 'Others'; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(n); }
        return `<h2>Who is on Spark</h2><p class="rph-spk-hint">Tick only characters who are adults, 18 or over, in this story. Nobody else is ever on Spark. No age is shown. Each tick is the Spark switch in that character's Apps tab.</p>
            <input id="rph-spk-find" class="text_pole" type="search" aria-label="Find somebody" placeholder="Find somebody">
            ${[...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([f, names]) => `<h3>${esc(f)}</h3>${names.map(n => `<label class="rph-spk-tick"><input type="checkbox" data-adult="${esc(n)}"${deps.adult(n) ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}`).join('') || '<p class="rph-spk-hint">Nobody by that name is on the phone in this chat.</p>'}`;
    }
    /** Only while the player's own character is not ticked as an adult. */
    const joinHtml = () => empty(`${esc(player())} is not ticked as an adult`, 'Only adults are on Spark. The tick is the Spark switch in the Apps tab of your profile, so this is asked once.', `<label class="rph-spk-tick"><input type="checkbox" data-me-adult><span>${esc(player())} is an adult (18 or over)</span></label>`);

    const nav = () => {
        const all = people(); const s = state(); const likes = likesOf(all, s).length + requestsOf(all, s).length; const unread = matchesOf(all, s).reduce((a, x) => a + x.p.unread, 0);
        const at = view === 'person' ? (stack[0]?.view || 'deck') : view === 'chat' ? 'chats' : view === 'adults' ? 'me' : view;
        return `<nav class="rph-spk-nav" aria-label="Spark">${[['deck', 'Discover', 'layer-group', 0], ['likes', 'Likes', 'heart', likes], ['chats', 'Chats', 'comment', unread], ['me', 'Me', 'user', 0]].map(([id, word, ic, n]) => `<button type="button" data-do="tab" data-tab="${id}"${at === id ? ' class="on" aria-current="page"' : ''} aria-label="${word}${n ? `, ${n} new` : ''}">${icon(ic)}${n ? `<em>${n}</em>` : ''}<span>${word}</span></button>`).join('')}</nav>`;
    };
    function pageHtml() {
        if (!deps.chatId()) return empty('Spark', 'Open a chat first: Spark shows the people of its story.');
        if (!cfg().on) return empty('Spark is off', 'Switch it on under Spark in the phone settings.');
        if (!joined()) return joinHtml();
        // somebody blocked, switched off or unmatched while their page was open
        if (['person', 'chat'].includes(view) && (!people().includes(who) || (view === 'chat' && !personIn(state(), who)?.match))) { view = view === 'chat' ? 'chats' : 'deck'; stack = []; menu = false; asking = null; }
        if (view === 'chat' && deps.looking()) { const p = personIn(state(), who); if (p.unread) { p.unread = 0; deps.save(); } }
        const body = { deck: deckHtml, likes: likesHtml, chats: chatsHtml, me: meHtml, adults: adultsHtml, chat: chatHtml, person: () => (personIn(state(), who)?.match ? profileHtml() : cardHtml(who)) }[view]();
        return `<div class="rph-spk-page ${view}">${body}</div>${view === 'chat' ? '' : nav()}`;
    }
    /** The profile of somebody already matched: their photos and words, with nothing to swipe. */
    const profileHtml = () => `<h2>${esc(who)}</h2><p class="rph-spk-hint">${esc(where(who))}</p><p>${esc(bioOf(who)?.bio || '')}</p>${chips(bioOf(who)?.kinds)}${photosOf(who).map(p => `<div class="rph-spk-big">${deps.imgTag(p.file)}</div>`).join('')}`;

    const FIELDS = { 'rph-spk-draft': [() => drafts.get(draftKey(target())) || '', v => drafts.set(draftKey(target()), v)], 'rph-spk-find': [() => find, v => { find = v; }], 'rph-spk-bio': [() => mine().bio, v => setMine({ bio: v.replace(/\s+/g, ' ').slice(0, BIO_MAX) })],
        'rph-spk-place': [() => asking?.place || '', v => { if (asking) asking.place = v; }], 'rph-spk-when': [() => asking?.when || '', v => { if (asking) asking.when = v; }], 'rph-spk-line': [() => asking?.text || '', v => { if (asking) asking.text = v; }] };
    const target = () => (view === 'deck' ? deckOf(people(), state(), deps.chatId())[0] || '' : who);

    /** Draws the open page. Nothing new: the page stays. Something new: what is typed, the cursor and the place on it stay. */
    function render(body) {
        host = body; body.dataset.app = 'spark';
        const html = pageHtml();
        if (body.__html !== html) {
            const at = document.activeElement;
            const held = at && at.id && body.contains(at) ? { id: at.id, from: at.selectionStart, to: at.selectionEnd } : null;
            const box = scroller(); const top = box ? box.scrollTop : 0;
            const bio = body.querySelector('#rph-spk-bio')?.value;
            body.innerHTML = html; body.__html = html;
            deps.hydrate(body);
            for (const [id, [get]] of Object.entries(FIELDS)) { const f = body.querySelector(`#${id}`); if (f) f.value = id === 'rph-spk-bio' && bio !== undefined ? bio : get(); }
            const again = held && body.querySelector(`#${held.id}`);
            if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(held.from, held.to); } catch { /* not a text box */ } }
            if (box) box.scrollTop = top;
        }
        if (!body._sparkBound) bind(body);
        deps.changed();
    }
    function go(next, name = '') {
        const box = scroller();
        stack.push({ view, who, top: box ? box.scrollTop : 0 }); stack = stack.slice(-20);
        view = next; who = name; menu = false; asking = null; noting = false; shot = 0;
        redraw();
        if (next === 'chat') { toEnd(); loadPlaces(); } else if (box) box.scrollTop = 0;
        if (next === 'person' && name && !bioOf(name)) void writeBios([name]);
    }
    function back() {
        if (menu || asking || noting) { menu = false; asking = null; noting = false; redraw(); return true; }
        const last = stack.pop();
        if (!last) { if (view === 'deck') return false; view = 'deck'; redraw(); return true; }
        ({ view, who } = last); shot = 0; redraw();
        const box = scroller(); if (box) box.scrollTop = last.top;
        return true;
    }
    const loadPlaces = () => { void deps.places().then(l => { places = l; if (asking) redraw(); }).catch(() => {}); };

    const dateAt = (b) => personIn(state(), who)?.thread.find(x => x.date && String(x.ts) === b.dataset.ts);
    const DO = {
        tab: (b) => { stack = []; menu = false; asking = null; noting = false; shot = 0; view = b.dataset.tab; who = ''; redraw(); const box = scroller(); if (box) box.scrollTop = 0; ahead(); },
        shot: (b) => { const n = photosOf(target()).length; shot = (shot + Number(b.dataset.by) + n) % n; redraw(); },
        menu: () => { menu = !menu; redraw(); },
        like: (b) => like(b.dataset.name), pass: (b) => pass(b.dataset.name),
        note: () => { noting = !noting; redraw(); if (noting) host.querySelector('#rph-spk-draft')?.focus({ preventScroll: true }); },
        sendnote: (b) => { const t = (drafts.get(draftKey(b.dataset.name)) || '').trim(); if (!t) { deps.toast('info', 'Write something first.'); return; } like(b.dataset.name, t.slice(0, 400)); },
        accept: (b) => { if (acceptRequest(personFor(state(), b.dataset.name))) { deps.save(); go('chat', b.dataset.name); } },
        unmatch: (b) => { unmatch(personFor(state(), b.dataset.name)); menu = false; stack = []; view = 'chats'; deps.save(); redraw(); },
        block: (b) => { const n = b.dataset.name; menu = false; unmatch(personFor(state(), n)); deps.setMuted(n, true); deps.save(); deps.toast('info', `${n} is blocked. Contacts shows them as Muted, where you can undo it.`); if (view === 'person' || view === 'chat') { view = view === 'chat' ? 'chats' : 'likes'; stack = []; } redraw(); ahead(); },
        person: (b) => go('person', b.dataset.name), chat: (b) => go('chat', b.dataset.name), adults: () => go('adults'),
        text: (b) => deps.message(b.dataset.name),
        again: () => { bringBack(state()); deps.save(); view = 'deck'; stack = []; redraw(); ahead(); },
        decide: () => { void decide(waitingOf(people(), state()).slice(0, 5).map(x => x.name), true).then(r => { if (!r.ok && r.why) deps.toast('info', r.why); }); },
        move: () => { void move({ manual: true }).then(r => { if (!r.ok) { if (r.why) deps.toast('info', r.why); } else if (!r.count) deps.toast('info', 'Nobody new this time.'); }); },
        send: () => { void send(who); },
        ask: () => { asking = asking ? null : { kind: mine().kinds[0] || personIn(state(), who)?.kind || 'friends', place: deps.home(who), when: '', text: '' }; redraw(); toEnd(); },
        kind: (b) => { if (asking) { asking.kind = b.dataset.kind; redraw(); host.querySelector('.rph-spk-kind.on')?.focus({ preventScroll: true }); } },
        senddate: () => { void sendDate(who); },
        dateyes: () => settle(who, true), dateno: () => settle(who, false),
        map: (b) => { void deps.openMap(b.dataset.id, who).then(ok => { if (!ok) deps.toast('info', 'Switch Explore on in the Scene module to see it on the map.'); }); },
        tell: (b) => { if (tellDate(dateAt(b)?.date)) { deps.save(); redraw(); deps.toast('success', 'The next story reply will know about your date.'); } },
        calloff: (b) => cancel(who, dateAt(b)),
        undo: (b) => { if (undoWords(personIn(state(), who), dateAt(b), { toStory: toStory() })) { deps.save(); redraw(); } },
        mine: (b) => { const p = deps.myGallery().find(x => x.id === b.dataset.id); if (p) { deps.markMine(p.id, !p.dating); redraw(); } },
        upload: (b) => { b.disabled = true; deps.uploadMine().catch(err => deps.toast('warning', `The photo was not added: ${String(err?.message || err)}`)).finally(() => { if (b.isConnected) b.disabled = false; redraw(); }); },
        mykind: (b) => { const k = b.dataset.kind; const had = mine().kinds; setMine({ kinds: DATE_KINDS.filter(x => (x === k ? !had.includes(k) : had.includes(x))) }); redraw(); },
    };

    function bind(body) {
        body._sparkBound = true;
        const here = () => body.dataset.app === 'spark';
        body.addEventListener('click', (e) => {
            const b = here() && e.target.closest('[data-do]');
            if (!b || b.disabled) return;
            e.stopPropagation();
            DO[b.dataset.do]?.(b);
        });
        body.addEventListener('input', (e) => { if (!here()) return; const f = Object.hasOwn(FIELDS, e.target.id) && FIELDS[e.target.id]; if (!f) return; f[1](e.target.value); if (e.target.id === 'rph-spk-find') redraw(); });
        body.addEventListener('change', (e) => { if (!here()) return;
            if (e.target.matches?.('[data-me-adult]')) { if (!deps.setMeAdult(e.target.checked)) store().joined[player()] = e.target.checked; deps.save(); redraw(); ahead(); return; }
            const n = e.target.dataset?.adult; if (n) deps.setAdult(n, e.target.checked); });
        body.addEventListener('keydown', (e) => {
            if (!here()) return;
            if (e.target.closest('textarea, input')) {
                e.stopPropagation();
                if (e.target.id === 'rph-spk-draft' && view === 'chat' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(who); }
                return;
            }
            const card = body.querySelector('.rph-spk-card');
            if (!card || noting || menu || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            e.preventDefault(); e.stopPropagation();
            if (e.key === 'ArrowRight') like(card.dataset.name); else pass(card.dataset.name);
            body.querySelector('.rph-spk-act.like')?.focus({ preventScroll: true });
        });
        // Swiping: the card follows the finger or the mouse; let go far enough to a side and it counts.
        let drag = null;
        body.addEventListener('pointerdown', (e) => {
            const card = here() && !noting && e.button === 0 && e.target.closest('.rph-spk-card');
            if (card && !e.target.closest('.rph-spk-acts, .rph-spk-menu, .rph-spk-more')) drag = { card, x: e.clientX, y: e.clientY, dx: 0, id: e.pointerId, on: false };
        });
        body.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            drag.dx = e.clientX - drag.x;
            if (!drag.on) { if (Math.abs(drag.dx) < 10 || Math.abs(drag.dx) < Math.abs(e.clientY - drag.y)) return; drag.on = true; drag.card.classList.add('dragging'); try { drag.card.setPointerCapture(e.pointerId); } catch { /* gone already */ } }
            drag.card.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 22}deg)`;
            drag.card.dataset.side = drag.dx > 40 ? 'yes' : drag.dx < -40 ? 'no' : '';
        });
        const drop = (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const { card, dx, on } = drag; drag = null;
            if (!on) return;
            // the click that follows a drag is not a press on the photo
            const eat = (c) => { c.stopPropagation(); c.preventDefault(); }; body.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => body.removeEventListener('click', eat, true), 60);
            card.classList.remove('dragging'); card.style.transform = ''; card.dataset.side = '';
            if (e.type === 'pointerup' && Math.abs(dx) > Math.min(110, card.clientWidth * 0.3)) { if (dx > 0) like(card.dataset.name); else pass(card.dataset.name); }
        };
        body.addEventListener('pointerup', drop); body.addEventListener('pointercancel', drop);
    }

    /* ---- the settings box ------------------------------------------------------------------------ */

    function mountSettings(hostEl) {
        if (!hostEl) return;
        const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
        const set = (patch) => { store().cfg = sparkSettings({ ...cfg(), ...patch }); deps.save(); sync(); redraw(); };
        const lab = el('label', 'checkbox_label'); const on = el('input'); on.type = 'checkbox'; on.id = 'rph-spark-on';
        on.addEventListener('change', () => set({ on: on.checked })); lab.append(on, el('span', '', 'Spark on the phone'));
        const storyLab = el('label', 'checkbox_label'); const story = el('input'); story.type = 'checkbox'; story.id = 'rph-spark-story';
        story.addEventListener('change', () => set({ toStory: story.checked })); storyLab.append(story, el('span', '', 'Send dates to the story by themselves'));
        const storyNote = el('small', 'notes', 'A date you both agree on goes to the story with its next reply, once, and so does calling it off. This uses no AI request of its own. Off: only with Send to story in the chat.');
        const whenLab = el('label', '', 'When people like you or write first'); whenLab.htmlFor = 'rph-spark-when';
        const when = el('select', 'text_pole'); when.id = 'rph-spark-when';
        when.append(new Option('By themselves, now and then', 'random'), new Option('Only when I ask', 'manual'));
        when.addEventListener('change', () => set({ when: when.value }));
        const paceBox = el('div'); const paceLab = el('label', '', 'How often people use Spark'); paceLab.htmlFor = 'rph-spark-pace';
        const pace = el('select', 'text_pole'); pace.id = 'rph-spark-pace';
        for (const [id, p] of Object.entries(SPARK_PACES)) pace.append(new Option(p.label, id));
        pace.append(new Option('My own numbers', 'custom'));
        const paceNote = el('small', 'notes');
        // "My own numbers" starts from the preset picked before it
        pace.addEventListener('change', () => set({ pace: pace.value }));
        paceBox.append(paceLab, pace, paceNote);
        const row = el('div', 'rph-row');
        const num = (id, text, min, max, key) => { const w = el('div'); const l = el('label', '', text); l.htmlFor = id; const i = el('input', 'text_pole'); i.type = 'number'; i.id = id; i.min = String(min); i.max = String(max); i.addEventListener('change', () => { set({ [key]: i.value }); i.value = String(cfg()[key]); }); w.append(l, i); row.append(w); return i; };
        const every = num('rph-spark-every', 'About every this many real minutes', 5, 1440, 'every');
        const most = num('rph-spark-day', 'At most this many times a day', 1, 50, 'perDay');
        const datesBox = el('div'); const datesLab = el('label', '', 'They ask you out'); datesLab.htmlFor = 'rph-spark-dates';
        const dates = el('select', 'text_pole'); dates.id = 'rph-spark-dates';
        for (const [id, words] of Object.entries(DATE_PACES)) dates.append(new Option(words, id));
        dates.addEventListener('change', () => set({ dates: dates.value }));
        datesBox.append(datesLab, dates); row.append(datesBox);
        hostEl.replaceChildren(el('div', 'rph-boxhead', 'Spark, the dating app'),
            el('small', 'notes', 'Swipe, match, chat and go on dates. Only characters you ticked as adults are on it (the Spark switch in their Apps tab, or Spark, Me, Choose who is on Spark), never anybody muted or in a faction switched off for the chat. Pictures marked Dating app photo in a WorldKit gallery show on the swipe page. Profiles, answers and messages each use the phone\'s connection.'), lab, storyLab, storyNote, whenLab, when, paceBox, row);
        function sync() { const c = cfg(); on.checked = c.on; story.checked = c.toStory; when.value = c.when; every.value = String(c.every); most.value = String(c.perDay); 
            pace.value = c.pace; dates.value = c.dates;
            paceNote.textContent = `Somebody likes you, writes or asks you out about every ${c.every >= 120 ? `${Math.round(c.every / 6) / 10} hours` : `${c.every} minutes`}, at most ${c.perDay === 1 ? 'once' : `${c.perDay} times`} a day. They ask for dates ${{ rare: 'rarely', some: 'when it fits', often: 'readily' }[c.dates]}. Each time uses one AI request.`;
            paceBox.style.display = c.when === 'random' ? '' : 'none';
            row.style.display = c.when === 'random' && c.pace === 'custom' ? '' : 'none';
        }
        sync();
    }

    return {
        render, tick, move, back, mountSettings,
        unseen: () => (cfg().on && deps.chatId() && joined() ? newsOf(people(), state()) : 0),
        on: () => cfg().on,
        /** What a notification told of is on the screen: their chat, or the likes. */
        at: (e) => (['like', 'request'].includes(e.kind) ? deps.looking() && view === 'likes' : reading(e.names[0])),
        /** Opens it from outside Spark, once Spark is on the screen. */
        open: (e) => { const n = e.names[0]; if (personIn(state(), n)?.match) go('chat', n); else { DO.tab({ dataset: { tab: 'likes' } }); } },
        start: () => { view = 'deck'; who = ''; stack = []; shot = 0; menu = false; asking = null; noting = false; setTimeout(ahead, 0); },
        deep: () => view !== 'deck' || menu || noting,
        title: () => [{ likes: 'Likes', chats: 'Chats', me: 'Your profile', adults: 'Who is on Spark', person: 'Profile', chat: 'Spark' }[view] || 'Spark', ''],
        chatChanged: () => { view = 'deck'; who = ''; stack = []; shot = 0; menu = false; asking = null; noting = false; find = ''; },
        /** What somebody's own texts are told of Spark. */
        line: (n) => { if (!cfg().on || !deps.chatId() || !joined() || !people().includes(n)) return ''; return sparkLine(personIn(state(), n), n, player()); },
        /** And what of your Spark chat matters to those texts, with that person alone. */
        async earlier(n, said) { return this.line(n) ? await deps.remember?.(n, { said, place: 'texts' }) || '' : ''; },
    };
}
