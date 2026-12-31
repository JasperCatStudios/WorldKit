import {
    normalizeBuzz, buzzSettings, buzzDue, pickPosters, postPrompt, parsePosts, replyPrompt, parseReplies, feedFor,
    newPostId, addPosts, pickAnswerers, visiblePost, storyShare, peopleOnline, whoToFollow, mostReacted, BUZZ_SYSTEM, REACTIONS, REACTION_EMOJI, REACTION_WORDS, reactionCounts, topReactions, toggleMine, MAX_REPLIES, quickAction, applyQuick, keepPosts, claimOwn,
} from '../../src/phone-buzz-core.js';
import { followState } from '../../src/phone-follow-core.js';
import { LIFE_PER_BATCH } from '../../src/phone-life-photos-core.js';
import { mentions } from '../../src/phone-notify-core.js';
import { waitsForPress } from '../../src/ui-edit-guard.js';

/**
 * Buzz, the phone's social app (fork, Dec 25 2026): its home page (write a post, who is online, the feed, who to follow),
 * a post with its replies, a person's page and your own, the settings box, and making posts when the story moves on. The rules and the prompts are in src/phone-buzz-core.js.
 *
 * It draws on the phone's screen (#rph-roster-body), so it takes the phone's skin; the phone's header holds the title and
 * Back. Everything it needs from the
 * phone is handed in (`deps`), so this file never reaches into the phone's own state.
 *
 * @param {object} deps
 * @param {() => object} deps.settings the phone's live settings; Buzz keeps its own part in settings.buzz
 * @param {() => void} deps.save
 * @param {() => string[]} deps.people everyone on the phone in this chat (switched-off factions are not)
 * @param {(n: string) => boolean} deps.online @param {(n: string) => boolean} deps.muted @param {(n: string) => boolean} deps.saved
 * @param {(n: string, on: boolean) => void} deps.setMuted the phone's own mute, called Block here @param {() => string[]} deps.mutedNames
 * @param {(n: string) => string} deps.faction @param {(n: string) => string} deps.card
 * @param {(n: string) => string} deps.avatar the avatar's html
 * @param {(n: string) => string} deps.story what this person knows of the story lately, as lines; '' when nothing
 * @param {() => string} deps.storyAll the story's last lines for everybody (when "only what they would know" is off)
 * @param {(n: string, o?: { said?: string, several?: boolean }) => Promise<string>} deps.knows Cognition's block for this person, '' when off;
 *   said: what was just written, for the search; several: more people are in the same request, so half as long
 * @param {(o: { said: string, shown: string[] }) => Promise<string>} [deps.earlier] older posts that matter (Vectors), '' when off
 * @param {(n: string) => { file: string, text: string }[]} deps.pictures pictures in their WorldKit gallery they may post
 * @param {(file: string) => string} deps.imgTag @param {(el: HTMLElement) => void} deps.hydrate
 * @param {(system: string, user: string) => Promise<string>} deps.callAI
 * @param {() => boolean} deps.phoneBusy the phone is writing a reply already
 * @param {() => string} deps.player @param {() => string} deps.chatId @param {() => number} deps.chatLen
 * @param {() => number|null} deps.storyMs @param {() => string} deps.lang @param {() => string} deps.persona
 * @param {(ts: number, sc: number|null, chat: string) => string} deps.ago
 * @param {(n: string) => void} deps.message opens the person's phone conversation
 * @param {() => boolean} deps.looking Buzz is on the phone's screen now @param {() => void} deps.changed another Buzz page is open
 * @param {() => void} deps.news there may be new posts: the badge on the home screen
 * @param {() => boolean} deps.aiReady there is an AI connected to write with
 * @param {(s: string) => string} deps.esc @param {(kind: string, text: string) => void} deps.toast
 * @param {() => { id: string, file: string, text: string }[]} deps.myPictures the player's own persona gallery
 * @param {() => string} [deps.myPortrait] the player's picture: their WorldKit portrait, or their persona's avatar; '' for none
 * @param {() => string} [deps.personaKey] the player's persona (its avatar file), kept on what they write, so it stays theirs
 * @param {() => Promise<{ file: string, text: string }|null>} deps.uploadPicture asks for a file, keeps it in the
 *   player's gallery and gives it back; null when nothing was picked
 * @param {(file: string) => Promise<string>} deps.seePicture the picture as a data URL for the model, '' when the
 *   phone's vision is off or the file cannot be read
 * @param {{ left: (kind: string) => number, draw: (words: string) => Promise<string> }} [deps.life] life photos (modules/phone/life-photos.js)
 * @param {(e: { kind: string, key: string, names: string[], text: string, place: string }) => void} [deps.notify] something for the player: a reply,
 *   a mention or a reaction, on the post `place` (src/phone-notify-core.js)
 * @param {(names: string[]) => Set<string>} deps.friends people in a circle with the player who think well of them (Cognition)
 * @param {(names: string[]) => { on: boolean, mates: Map<string, string> }} [deps.circles] who shares a circle with the player that
 *   anyone may know of, to the circle's name (src/phone-circles.js); on: false while Cognition or its circles are off
 * @param {(names: string[]) => Set<string>} deps.foes people who dislike the player (Cognition)
 */
export function createBuzz(deps) {
    const esc = deps.esc;
    let view = 'feed';
    let tab = 'you';
    let postId = '';
    let person = '';
    let composing = false;
    let busy = '';
    let host = null;
    let stack = [];          // the pages behind this one, for Back: { view, postId, person, top }
    const kept = new Map();  // what was being written in each chat: { draft, draftPic }
    const taking = new Set();    // posts whose life photo is being drawn
    const replies = new Map();   // the reply being typed under each post

    const store = () => { const s = deps.settings(); s.buzz = normalizeBuzzLive(s.buzz); claimMine(s.buzz); return s.buzz; };
    /** The player's own posts and replies, found again when the persona or its name changed (claimOwn). Once per change. */
    let claimed = { posts: null, key: '', name: '' };
    function claimMine(b) {
        const key = deps.personaKey?.() || ''; const name = deps.player();
        if (claimed.posts === b.posts && claimed.key === key && claimed.name === name) return;
        claimed = { posts: b.posts, key, name };
        if (claimOwn(b.posts, { key, name })) deps.save();
    }
    /** What the player writes carries their persona. */
    const mineMark = () => { const key = deps.personaKey?.() || ''; return key ? { pk: key } : {}; };
    // normalizing on every read would copy 200 posts each time: only when the shape is off
    const normalizeBuzzLive = (b) => (b && Array.isArray(b.posts) && b.cfg && b.follow && b.hidden && b.passed && b.seen && b.lastRandom ? b : normalizeBuzz(b));
    const cfg = () => buzzSettings(store().cfg);
    const player = () => deps.player() || 'You';
    const hidden = (n) => Boolean(store().hidden[n]);
    /** Muted here, or blocked (muted on the whole phone): nothing of theirs shows, and they do nothing on Buzz. */
    const off = (n) => deps.muted(n) || hidden(n);
    /** Whether a name may show on Buzz: you, and anybody on the phone in this chat who is not muted or blocked. */
    const seer = () => { const set = onPhoneSet(); return (n) => n === player() || (set.has(n) && !off(n)); };
    const onPhoneSet = () => new Set(deps.people());
    const redraw = () => { if (host && host.isConnected && host.dataset.app === 'buzz' && !waitsForPress(host, redraw)) render(host); };
    /** The post is on the screen by itself, with its replies. */
    const at = (id) => deps.looking() && view === 'post' && postId === id;
    /** Something for the player happened on a post: it counts on Buzz's icon until it is seen, and the phone tells of it. */
    function forMe(kind, p, names, text, { marks = names.length, ...more } = {}) {
        const s = store();
        if (marks && !at(p.id)) { s.fresh = { ...s.fresh, [p.id]: (s.fresh?.[p.id] || 0) + marks }; deps.save(); }
        deps.notify?.({ kind, key: kind === 'react' ? 'react' : p.id, names, text, place: p.id, count: names.length, ...more });
        deps.news();
    }
    const scroller = () => host?.parentElement;

    /* ---- making posts ----------------------------------------------------------------- */

    async function makePosts({ manual = false, why = 'events' } = {}) {
        const c = cfg();
        if (!c.on && !manual) return { ok: false, why: 'off' };
        if (busy) return { ok: false, why: 'Buzz is already busy.' };
        if (deps.phoneBusy()) return { ok: false, why: 'The phone is writing a reply. Try again when it is done.' };
        const chat = deps.chatId();
        if (!chat) return { ok: false, why: 'Open a chat first.' };
        const everyone = deps.people().filter(n => !off(n));
        const online = everyone.filter(deps.online);
        let pool = online.length ? online : manual ? everyone : [];
        if (!pool.length) return { ok: false, why: 'Nobody who can post is online right now.' };
        const storyOf = new Map(pool.map(n => [n, c.know ? deps.story(n) : '']));
        if (why === 'events' && c.know) {
            const knowing = pool.filter(n => storyOf.get(n));
            if (knowing.length) pool = knowing;
            else if (!manual) return { ok: false, why: 'Nobody online knows what happened.' };
        }
        const posters = pickPosters(pool, c.many);
        const all = c.know ? '' : deps.storyAll();
        busy = 'posts'; redraw();
        try {
            const pics = new Map(posters.map(n => [n, c.pics ? shuffle(deps.pictures(n)).slice(0, 4) : []]));
            const blocks = [];
            for (const n of posters) {
                const knows = c.know ? await deps.knows(n) : '';
                blocks.push({ name: n, card: deps.card(n), story: [storyOf.get(n) || all, knows].filter(Boolean).join('\n'), pics: pics.get(n).map(p => p.text) });
            }
            const s = store();
            const others = online.filter(n => !posters.includes(n)).slice(0, 8);
            const photos = Math.min(LIFE_PER_BATCH, deps.life?.left('buzz') || 0);
            const recent = s.posts.filter(p => seer()(p.by)).slice(0, 12);
            const earlier = await deps.earlier?.({ said: all || blocks.map(b => b.story.slice(-700)).join('\n'), shown: recent.map(p => p.id) }) || '';
            const user = [deps.persona(), postPrompt({ photos, earlier, posters: blocks, recent, others, player: player(), why, replies: c.replies, lang: deps.lang() })].filter(Boolean).join('\n\n');
            const out = await deps.callAI(BUZZ_SYSTEM, user);
            const shots = new Map();   // post id -> what its photo shows
            const now = Date.now();
            const sc = deps.storyMs();
            const made = parsePosts(out, posters, { others: c.replies ? others : [], picCount: (n) => pics.get(n)?.length || 0 }).map((p, i) => {
                const pic = p.pic >= 0 ? pics.get(p.by)[p.pic] : null;
                const id = newPostId(now + i); if (p.shot && shots.size < photos) shots.set(id, p.shot);
                return { id, by: p.by, text: p.text, pic: pic ? pic.file : '', picText: pic ? pic.text : '', ts: now + i, sc, chat, mine: '', reactions: {}, replies: p.replies.map(r => ({ ...r, ts: now + i })) };
            });
            noteBatch(why);
            if (!made.length) return { ok: false, why: 'The model wrote no posts this time.' };
            addPosts(s, made);
            deps.save();
            if (deps.chatId() === chat && deps.player()) for (const p of made) {
                const by = [p, ...p.replies].filter(x => mentions(x.text, deps.player()));
                if (by.length) forMe('mention', p, by.map(x => x.by), by[0].text, { marks: by.filter(x => x !== p).length });   // the new post counts already
            }
            for (const [id, shot] of shots) void takePhoto(id, shot);
            return { ok: true, count: made.length };
        } catch (e) {
            console.warn('[Phone] Buzz could not make posts', e);
            return { ok: false, why: String(e?.message || e) };
        } finally { busy = ''; redraw(); deps.news(); }
    }

    /** The photo of a post is drawn after it is up, and put on it when it is there. Without one the post is just words. */
    async function takePhoto(id, shot) {
        taking.add(id); redraw();
        try {
            const file = await deps.life.draw(shot); const p = store().posts.find(x => x.id === id);
            if (p) { p.pic = file; p.picText = shot.slice(0, 300); deps.save(); }
        } catch (e) { console.info('[Phone] no life photo for a post:', e.message); } finally { taking.delete(id); redraw(); }
    }

    function noteBatch(why) {
        const s = store();
        const chat = deps.chatId();
        s.lastAt = Date.now();
        s.seen[chat] = deps.chatLen();
        if (why === 'random' || s.lastRandom[chat] === undefined) s.lastRandom[chat] = deps.storyMs() ?? Date.now();
        deps.save();
    }

    /** The minute check: posts after the story moves on, and at random when set so. */
    /** A reaction from somebody online, now and then, with no AI request. Words always go through the phone's connection. */
    function quickTick() {
        const c = cfg();
        if (!c.on || !c.likes) return null;
        const names = deps.people();
        const friends = deps.friends(names); const foes = deps.foes(names);
        const people = names.map(n => ({ name: n, online: deps.online(n), muted: off(n), saved: deps.saved(n), friend: friends.has(n), foe: foes.has(n) }));
        const a = quickAction({ posts: store().posts, people, player: player(), factionOf: deps.faction, chat: deps.chatId(), cfg: c });
        if (!a || !applyQuick(store(), a)) return null;
        deps.save();
        const p = store().posts.find(x => x.id === a.postId);
        if (p.by === player()) forMe('react', p, [a.by], p.text);
        redraw();
        return a;
    }

    async function tick() {
        if (!deps.on()) return;   // the phone is off or not enabled
        try { quickTick(); } catch (e) { console.warn('[Phone] Buzz likes failed', e); }
        const c = cfg();
        if (!c.on || c.when === 'manual' || busy) return;
        const chat = deps.chatId();
        if (!chat) return;
        const s = store();
        const chatLen = deps.chatLen();
        // the first look at a chat only notes where it is, so an old chat does not set off a batch
        if (s.seen[chat] === undefined) { s.seen[chat] = chatLen; s.lastRandom[chat] = deps.storyMs() ?? Date.now(); deps.save(); return; }
        if (chatLen < s.seen[chat]) { s.seen[chat] = chatLen; deps.save(); return; }   // messages were deleted
        if (deps.phoneBusy()) return;
        const due = buzzDue({ cfg: c, chatLen, seenLen: s.seen[chat], storyMs: deps.storyMs(), lastRandom: s.lastRandom[chat] ?? null, lastAt: s.lastAt, seed: chat });
        if (!due.due) return;
        const r = await makePosts({ why: due.why });
        if (!r.ok) noteBatch(due.why);   // nobody could post: wait for the story to move on again
    }

    /* ---- replies ------------------------------------------------------------------------ */

    async function answer(p, from) {
        if (!from.length) return;
        busy = p.id; redraw();
        try {
            const cards = from.map(deps.card).join('\n\n');
            const post = visiblePost(p, seer());
            const said = [`${post.by}: ${post.text || post.picText}`, ...post.replies.slice(-6).map(r => `${r.by}: ${r.text}`)].join('\n');
            // what they know, as for posts: their own lines and memories, or with that switched off the story's last lines for all
            const { know } = cfg(); const several = from.length > 1;
            const knows = know ? await Promise.all(from.map(async n => ({ name: n, story: [storyShare(deps.story(n), from.length), await deps.knows(n, { said, several })].filter(Boolean).join('\n') }))) : [];
            const earlier = await deps.earlier?.({ said, shown: [p.id] }) || '';
            const image = p.pic ? await deps.seePicture(p.pic) : '';
            const out = await deps.callAI(BUZZ_SYSTEM, [deps.persona(), replyPrompt({ post, from, cards, knows, story: know ? '' : storyShare(deps.storyAll(), 1), earlier, player: player(), lang: deps.lang(), seen: Boolean(image) })].filter(Boolean).join('\n\n'), image ? [image] : []);
            const now = Date.now();
            const came = parseReplies(out, from).map((r, i) => ({ ...r, ts: now + i }));
            p.replies.push(...came);
            p.replies = p.replies.slice(-MAX_REPLIES);
            deps.save();
            const seen = came.filter(r => !off(r.by));
            if (seen.length && (!p.chat || p.chat === deps.chatId())) forMe('reply', p, seen.map(r => r.by), seen.at(-1).text, { own: p.by === player(), answer: true });
        } catch (e) {
            console.warn('[Phone] Buzz could not get replies', e);
            deps.toast('warning', `Nobody answered: ${String(e?.message || e)}`);
        } finally { busy = ''; redraw(); }
    }
    /** Who answers the player's own post: two people who are online, whoever they are, one of them somebody who knows the player. */
    const answerersOfMine = () => {
        const names = deps.people().filter(n => !off(n) && deps.online(n));
        const friends = deps.friends(names); const flw = following();
        return pickAnswerers(names, (n) => deps.saved(n) || flw.on(n) || friends.has(n));
    };

    async function reply(id, text) {
        const p = store().posts.find(x => x.id === id);
        const words = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
        if (!p || !words) return;
        // refused: the words stay in the box
        if (busy) { deps.toast('info', 'Buzz is still busy. Try again in a moment.'); return; }
        if (deps.phoneBusy()) { deps.toast('info', 'The phone is writing a reply. Try again when it is done.'); return; }
        replies.delete(id);
        p.replies.push({ by: player(), text: words, ts: Date.now(), ...mineMark() });
        deps.save(); redraw();
        if (!cfg().replies || !deps.aiReady()) return;
        const from = p.by === player() ? answerersOfMine() : [p.by];
        await answer(p, from);
    }

    async function postMine(text, picture = null) {
        const words = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
        if (!words && !picture) return false;
        // a post may be a picture alone
        const chat = deps.chatId();
        const p = { id: newPostId(), by: player(), text: words, pic: picture ? picture.file : '', picText: picture ? String(picture.text || '').slice(0, 300) : '', ts: Date.now(), sc: deps.storyMs(), chat, mine: '', reactions: {}, replies: [], ...mineMark() };
        const s = store();
        s.posts = keepPosts([p, ...s.posts], (x) => x.by === player() || Boolean(x.pk));
        deps.save();
        composing = false; view = 'feed'; stack = []; redraw();
        const top = scroller(); if (top) top.scrollTop = 0;
        if (cfg().replies && deps.aiReady() && !busy && !deps.phoneBusy()) await answer(p, answerersOfMine());
        return true;
    }

    /* ---- following (src/phone-follow-core.js) ---------------------------------------------- */

    /** How everybody stands now: (name) => { on, why, circle }. Reads the circles once, so ask for it once per page. */
    function following() {
        const s = store();
        const { on, mates } = deps.circles?.(deps.people()) || { on: false, mates: new Map() };
        const auto = cfg().circles;
        const of = (n) => {
            const circle = mates.get(n) || '';
            return { ...followState({ pressed: s.follow[n], saved: deps.saved(n), circle, auto, passed: Boolean(s.passed[n]) }), circle };
        };
        return Object.assign(of, { on: (n) => of(n).on, ready: on, any: mates.size > 0 });
    }
    /** Follows or unfollows by hand. Pressed twice on one page, it is as it was before, and somebody pressed stays where they are listed. */
    function toggleFollow(n) {
        if (!n || n === player()) return;
        const s = store();
        const want = !following().on(n);
        if (touched.has(n)) {
            const was = touched.get(n);
            if (was === undefined) delete s.follow[n]; else s.follow[n] = was;
            if (following().on(n) !== want) s.follow[n] = want;
        } else { touched.set(n, s.follow[n]); s.follow[n] = want; }
        deps.save();
    }
    /** Somebody muted or blocked, or let back: never followed for a circle again. What was pressed by hand stays. */
    function passOver(n) { store().passed[n] = true; }
    const whyWords = (f) => (f.why === 'circle' ? `In ${f.circle} with you` : f.why === 'saved' ? 'In your contacts' : '');
    const followBtn = (n, f, cls) => `<button type="button" class="${cls} rph-buzz-fol${f.on ? ' on' : ''}" data-name="${esc(n)}" aria-pressed="${f.on}" aria-label="${f.on ? 'Following' : 'Follow'} ${esc(n)}">${f.on ? 'Following' : 'Follow'}</button>`;
    /** Beside a name on a post or a reply: only for somebody not followed, or just now followed here. */
    const quickFollow = (n, flw) => { if (n === player()) return ''; const f = flw(n); return f.on && !touched.has(n) ? '' : followBtn(n, f, 'rph-buzz-quick'); };
    const autoSwitch = (flw) => {
        const c = cfg().circles; const n = c ? deps.people().filter(x => !off(x) && flw(x).why === 'circle').length : 0;
        const say = !flw.ready ? 'Needs Cognition and its Circles switched on.' : !c ? 'Off. People you followed yourself stay followed.'
            : !flw.any ? 'Nobody here shares a circle with you yet.' : `${n} ${n === 1 ? 'person' : 'people'} now. Unfollow anyone and they stay unfollowed.`;
        return `<button type="button" class="rph-buzz-auto" role="switch" aria-checked="${c}"><span><b>Follow people in my circles</b><small>${say}</small></span><i class="fa-solid ${c ? 'fa-toggle-on' : 'fa-toggle-off'}" aria-hidden="true"></i></button>`;
    };
    /** Everybody on Buzz here, or the ones followed, with a search box: the quick way to follow several. */
    function peopleHtml() {
        const flw = following();
        const all = deps.people().filter(n => !off(n)).sort((a, b) => a.localeCompare(b));
        const mine = all.filter(n => flw.on(n) || touched.has(n));
        const list = folk === 'following' ? mine : all;
        return `${autoSwitch(flw)}
            <label class="rph-sr" for="rph-buzz-find">Find someone</label><input type="search" id="rph-buzz-find" class="text_pole" placeholder="Find someone" autocomplete="off">
            <div class="rph-buzz-tabs" role="group" aria-label="Who to show">${[['all', 'Everyone', all.length], ['following', 'Following', all.filter(flw.on).length]].map(([id, label, n]) => `<button type="button" class="menu_button rph-buzz-folk${folk === id ? ' on' : ''}" data-folk="${id}" aria-pressed="${folk === id}">${label} ${n}</button>`).join('')}</div>
            ${list.map(n => { const f = flw(n); return `<div class="rph-buzz-meetrow rph-buzz-folkrow" data-find="${esc(`${n} ${f.circle} ${deps.faction(n)}`.toLowerCase())}">${avatarBtn(n)}<button type="button" class="rph-buzz-person rph-buzz-meetname" data-name="${esc(n)}"><b>${esc(n)}</b><small>${esc(whyWords(f) || (f.circle ? `In ${f.circle} with you` : '') || deps.faction(n) || (deps.online(n) ? 'Online now' : ''))}</small></button>${followBtn(n, f, 'menu_button')}</div>`; }).join('')}
            <div class="rph-hint rph-buzz-nofolk"${list.length ? ' hidden' : ''}>${list.length ? 'Nobody by that name.' : folk === 'following' ? 'You follow nobody yet. Press Everyone to find people.' : 'Nobody is on the phone in this chat yet.'}</div>`;
    }
    /** The search only hides rows, so the box being typed in is never drawn again. */
    function filterFolk(body) {
        const rows = [...body.querySelectorAll('.rph-buzz-folkrow')]; if (!rows.length) return;
        const q = find.trim().toLowerCase(); let left = 0;
        for (const r of rows) { r.hidden = Boolean(q) && !r.dataset.find.includes(q); if (!r.hidden) left++; }
        body.querySelector('.rph-buzz-nofolk').hidden = left > 0;
    }
    const folkLink = (flw) => `<button type="button" class="rph-buzz-folklink"><i class="fa-solid fa-user-plus"></i><span>Find people to follow</span><small>Following ${deps.people().filter(x => !off(x) && flw.on(x)).length}</small><i class="fa-solid fa-chevron-right"></i></button>`;

    /* ---- drawing ------------------------------------------------------------------------ */

    const pic = (p) => (p.pic ? `<div class="rph-buzz-pic">${deps.imgTag(p.pic)}</div>` : taking.has(p.id) ? '<div class="rph-buzz-taking"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> The photo is loading...</div>' : '');
    const meta = (p) => esc([p.by === player() ? 'You' : deps.faction(p.by), deps.ago(p.ts, p.sc, p.chat)].filter(Boolean).join(' · '));
    // your own picture where you have one, as everybody else has theirs; the first letter of your name otherwise
    const myAva = () => {
        let url = ''; try { url = String(deps.myPortrait?.() || ''); } catch { /* no picture */ }
        return url ? `<img class="rph-ava" src="${esc(url)}" alt="" draggable="false">`
            : `<span class="rph-ava rph-ava-npc" style="background:#2F6FD6">${esc(player().slice(0, 1).toUpperCase())}</span>`;
    };
    const avatarBtn = (n, cls = '') => (n === player()
        ? `<button type="button" class="rph-buzz-ava rph-buzz-person${cls}" data-name="${esc(n)}" aria-label="Your page">${myAva()}</button>`
        : `<button type="button" class="rph-buzz-ava rph-buzz-person${cls}" data-name="${esc(n)}" aria-label="${esc(n)}: their page">${deps.avatar(n)}</button>`);
    /** The React button: your reaction, or a plain thumbs up, with the post's top reactions and the total beside it. */
    const reactBtn = (p, cls = '') => {
        const { total } = reactionCounts(p);
        const top = topReactions(p).map(r => REACTION_EMOJI[r]).join('');
        const mineWord = p.mine ? REACTION_WORDS[p.mine] : 'React';
        return `<button type="button" class="rph-buzz-react${p.mine ? ' on' : ''}${cls}" data-id="${esc(p.id)}" aria-expanded="${picker === p.id}" aria-label="${esc(p.mine ? `Your reaction: ${mineWord}. ${total} reactions. Change it` : `React. ${total} reactions`)}"><span class="rph-buzz-emoji" aria-hidden="true">${p.mine ? REACTION_EMOJI[p.mine] : '👍'}</span>${top && total ? ` <span class="rph-buzz-top" aria-hidden="true">${top}</span> ${total}` : total ? ` ${total}` : ''}</button>`;
    };
    /** The bar of six reactions, open under one post at a time. */
    const reactBar = (p) => (picker !== p.id ? '' : `<div class="rph-buzz-reactbar" role="group" aria-label="Reactions">${REACTIONS.map(r => `<button type="button" class="rph-buzz-pickr${p.mine === r ? ' on' : ''}" data-id="${esc(p.id)}" data-r="${r}" aria-pressed="${p.mine === r}" aria-label="${REACTION_WORDS[r]}" title="${REACTION_WORDS[r]}">${REACTION_EMOJI[r]}</button>`).join('')}</div>`);
    const likedLine = (p) => {
        const who = [...(p.mine ? [['you', p.mine]] : []), ...Object.entries(p.reactions || {})];
        if (!who.length) return '';
        const shown = who.slice(0, 3).map(([n, r]) => `${REACTION_EMOJI[r] || ''} ${n}`).join(', ');
        const more = who.length - 3;
        return `<small class="rph-buzz-likedby">${esc(shown)}${more > 0 ? ` and ${more} ${more === 1 ? 'other' : 'others'}` : ''}</small>`;
    };
    /** The "..." beside a post or a reply of somebody else's, and the box it opens. `key` tells the open one from the rest. */
    const moreBtn = (n, key) => (n === player() ? '' : `<button type="button" class="rph-buzz-more" data-key="${esc(key)}" aria-expanded="${menu === key}" aria-label="More about ${esc(n)}" title="Follow, mute or block"><i class="fa-solid fa-ellipsis"></i></button>`);
    const moreBox = (n, key, flw) => (menu !== key ? '' : `<div class="rph-buzz-menu" role="group" aria-label="${esc(n)}">
        <button type="button" class="rph-buzz-folmenu" data-name="${esc(n)}"><i class="fa-solid ${flw.on(n) ? 'fa-user-minus' : 'fa-user-plus'}"></i><span><b>${flw.on(n) ? 'Unfollow' : 'Follow'} ${esc(n)}</b><small>${esc(!flw.on(n) ? 'Their posts show under Following.' : flw(n).why === 'circle' ? `Followed for you: ${whyWords(flw(n))}.` : flw(n).why === 'saved' ? 'Followed for you: they are in your contacts.' : 'You followed them.')}</small></span></button>
        <button type="button" class="rph-buzz-mute" data-name="${esc(n)}"><i class="fa-solid fa-volume-xmark"></i><span><b>Mute ${esc(n)}</b><small>Hides their posts and replies. They can still text you.</small></span></button>
        <button type="button" class="rph-buzz-block" data-name="${esc(n)}"><i class="fa-solid fa-ban"></i><span><b>Block ${esc(n)}</b><small>No posts, replies or texts from them. Shows as Muted in Contacts.</small></span></button></div>`);
    const postHtml = (p, flw) => `<article class="rph-buzz-post">
        ${avatarBtn(p.by)}
        <div class="rph-buzz-main">
            <div class="rph-buzz-head"><b>${esc(p.by === player() ? 'You' : p.by)}</b><small>${meta(p)}</small>${quickFollow(p.by, flw)}${moreBtn(p.by, p.id)}</div>
            ${moreBox(p.by, p.id, flw)}
            <div class="rph-buzz-text">${esc(p.text)}</div>
            ${pic(p)}
            <div class="rph-buzz-acts">
                <button type="button" class="rph-buzz-open" data-id="${esc(p.id)}" aria-label="Replies: ${p.replies.length}"><i class="fa-regular fa-comment"></i> ${p.replies.length}</button>
                ${reactBtn(p)}
            </div>
            ${reactBar(p)}
            ${likedLine(p)}
        </div>
    </article>`;

    function feedHtml() {
        const s = store();
        const c = cfg();
        const sees = seer(); const flw = following();
        const list = feedFor(s.posts, { tab, chat: deps.chatId(), player: player(), onPhone: sees, follows: flw.on, hidden, muted: deps.muted }).map(p => visiblePost(p, sees));
        const ai = deps.aiReady();
        const making = busy === 'posts';
        const people = deps.people().filter(n => !off(n));
        let html = c.on ? '' : '<div class="rph-hint">Buzz is off, so nobody posts by themselves. Switch it on under Buzz in the phone settings.</div>';
        html += composing
            ? `<div class="rph-buzz-compose"><label for="rph-buzz-draft">New post. Anyone who is online may reply.</label>
                <textarea id="rph-buzz-draft" class="text_pole" rows="3" maxlength="600" placeholder="Say something"></textarea>
                ${composePicHtml()}
                <div class="rph-btnrow"><button type="button" class="menu_button rph-buzz-send">Post</button><button type="button" class="menu_button rph-buzz-cancel">Cancel</button></div></div>`
            : `<div class="rph-buzz-prompt">${avatarBtn(player())}<button type="button" class="rph-buzz-write">${draft.trim() ? esc(draft.trim().slice(0, 60)) : "What's on your mind?"}</button><button type="button" class="rph-buzz-writepic" aria-label="Post a picture" title="Post a picture"><i class="fa-solid fa-image"></i></button></div>`;
        const online = peopleOnline(people, { online: deps.online, follows: flw.on });
        html += '<div class="rph-buzz-tophead"><div class="rph-roster-letter">Online now</div><button type="button" class="rph-buzz-folklink rph-buzz-findtop"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Find people</button></div>';
        html += online.length
            ? `<div class="rph-buzz-strip">${online.map(n => `<button type="button" class="rph-buzz-person rph-buzz-now" data-name="${esc(n)}" aria-label="${esc(n)}: their page"><span class="rph-ava-wrap">${deps.avatar(n)}<i class="rph-dot on"></i></span><span>${esc(n)}</span></button>`).join('')}</div>`
            : `<div class="rph-hint">${people.length ? 'Nobody right now. People come and go through the story day.' : 'Nobody is on the phone in this chat yet.'}</div>`;
        const top = mostReacted(list);
        if (top) html += `<div class="rph-roster-letter">Most reactions</div><button type="button" class="rph-buzz-open rph-buzz-hot" data-id="${esc(top.id)}"><span class="rph-buzz-emoji" aria-hidden="true">${topReactions(top).map(r => REACTION_EMOJI[r]).join('')}</span><span><b>${esc(top.by === player() ? 'You' : top.by)}</b> ${esc(top.text || 'posted a picture')}</span><small>${reactionCounts(top).total}</small></button>`;
        html += `<div class="rph-buzz-tabs" role="group" aria-label="What to show">${[['you', 'For you'], ['following', 'Following']].map(([id, label]) => `<button type="button" class="menu_button rph-buzz-tab${tab === id ? ' on' : ''}" data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</div>`;
        if (making) html += '<div class="rph-hint rph-buzz-busy"><i class="fa-solid fa-ellipsis fa-beat-fade"></i> People are writing posts…</div>';
        const make = `<button type="button" class="menu_button rph-buzz-make"${ai && !making ? '' : ' disabled'} title="Asks the AI once">Make posts now</button>`;
        if (!list.length) {
            const how = !ai ? 'People need an AI to write with. Pick a connection for the phone on the Connections tab. Until then you can post, follow people and look at their pages.'
                : tab === 'following' ? 'Nobody you follow has posted yet.'
                    : c.on && c.when !== 'manual' ? 'People who are online post after things happen in the story.' : 'People post when you press Make posts now.';
            html += `<div class="rph-buzz-none"><b>Nobody has posted yet</b><span>${how}</span><div class="rph-btnrow">${make}<button type="button" class="menu_button rph-buzz-first">Write a post</button></div></div>`;
        }
        const posts = list.map(p => postHtml(p, flw));
        // somebody followed here a moment ago keeps their row, so the list does not move under the finger
        const meet = whoToFollow(people, { online: deps.online, follows: (n) => flw.on(n) && !touched.has(n), circle: (n) => flw(n).circle, posts: s.posts });
        if (meet.length) {
            posts.splice(3, 0, `<div class="rph-buzz-meet"><div class="rph-roster-letter">Who to follow</div>${meet.map(n => `<div class="rph-buzz-meetrow">${avatarBtn(n)}<button type="button" class="rph-buzz-person rph-buzz-meetname" data-name="${esc(n)}"><b>${esc(n)}</b><small>${esc((flw(n).circle && `In ${flw(n).circle} with you`) || deps.faction(n) || (deps.online(n) ? 'Online now' : ''))}</small></button>${followBtn(n, flw(n), 'menu_button rph-buzz-followone')}</div>`).join('')}</div>`);
        }
        html += posts.join('');
        if (list.length) html += `<div class="rph-btnrow rph-buzz-end">${make}</div>`;
        html += offLink();
        return html;
    }

    /** Everybody muted or blocked, by name, whichever chat they are in. */
    const offNames = () => [...new Set([...Object.keys(store().hidden), ...deps.mutedNames()])].sort((a, b) => a.localeCompare(b));
    const offLink = () => { const n = offNames().length; return `<button type="button" class="rph-buzz-offlink"><i class="fa-solid fa-ban"></i><span>Muted and blocked</span><small>${n || 'Nobody'}</small><i class="fa-solid fa-chevron-right"></i></button>`; };
    function offHtml() {
        const names = offNames(); const set = onPhoneSet();
        if (!names.length) return '<div class="rph-hint">Nobody is muted or blocked. Press ... on a post or a reply to mute or block who wrote it.</div>';
        return `<div class="rph-hint">Muted: you don't see their posts, replies or reactions. Blocked: they can't text you first either.</div>${names.map(n => {
            const b = deps.muted(n);
            return `<div class="rph-buzz-meetrow"><span class="rph-buzz-ava">${deps.avatar(n)}</span><span class="rph-buzz-meetname"><b>${esc(n)}</b><small>${b ? 'Blocked' : 'Muted'}${set.has(n) ? '' : ' · not in this chat'}</small></span><button type="button" class="menu_button rph-buzz-undo" data-name="${esc(n)}" aria-label="${b ? 'Unblock' : 'Unmute'} ${esc(n)}">${b ? 'Unblock' : 'Unmute'}</button></div>`;
        }).join('')}`;
    }
    /** Mutes ('mute') or blocks ('block') somebody, or takes either back (''). A block takes the place of a mute, so one press undoes it. */
    function setOff(n, how) {
        const s = store();
        if (how === 'mute') s.hidden[n] = true; else delete s.hidden[n];
        passOver(n);
        if (how === 'block' || deps.muted(n)) deps.setMuted(n, how === 'block');
        menu = ''; picker = '';
        deps.save(); redraw();
        if (how) deps.toast('info', `${n} is ${how === 'block' ? 'blocked' : 'muted'}. To undo it, tap your own picture in Buzz, then Muted and blocked.`);
    }

    function composePicHtml() {
        if (draftPic) {
            return `<div class="rph-buzz-draftpic"><span class="rph-buzz-pic">${deps.imgTag(draftPic.file)}</span><button type="button" class="menu_button rph-buzz-picdrop">Remove picture</button></div>`;
        }
        let html = '<div class="rph-btnrow rph-buzz-picrow"><button type="button" class="menu_button rph-buzz-picpick" aria-expanded="' + picking + '"><i class="fa-solid fa-images"></i> From your gallery</button><button type="button" class="menu_button rph-buzz-picup"><i class="fa-solid fa-upload"></i> Upload one</button></div>';
        if (picking) {
            const mine = deps.myPictures();
            html += mine.length
                ? `<div class="rph-buzz-grid rph-buzz-mine" role="group" aria-label="Your gallery">${mine.map(m => `<button type="button" class="rph-buzz-pickone" data-file="${esc(m.file)}" aria-label="${esc(m.text || 'A picture')}">${deps.imgTag(m.file)}</button>`).join('')}</div>`
                : '<div class="rph-hint">Your gallery is empty. Upload one, or add pictures in your profile\'s Gallery tab.</div>';
        }
        return html;
    }

    function postViewHtml() {
        const sees = seer();
        const whole = store().posts.find(x => x.id === postId);
        if (!whole || !sees(whole.by)) { view = 'feed'; stack = []; return feedHtml(); }
        const p = visiblePost(whole, sees); const flw = following();
        let html = postHtml(p, flw);
        html += '<div class="rph-roster-letter">Replies</div>';
        html += p.replies.map(r => { const key = `${p.id}|${r.by}|${r.ts}|${r.text.slice(0, 40)}`; return `<div class="rph-buzz-reply">${avatarBtn(r.by, ' small')}<div><b>${esc(r.by === player() ? 'You' : r.by)}</b>${quickFollow(r.by, flw)} ${esc(r.text)}</div>${moreBtn(r.by, key)}</div>${moreBox(r.by, key, flw)}`; }).join('') || '<div class="rph-hint">No replies yet.</div>';
        if (busy === p.id) html += '<div class="rph-hint rph-buzz-busy"><i class="fa-solid fa-ellipsis fa-beat-fade"></i> Someone is replying…</div>';
        html += `<div class="rph-buzz-replybar"><label for="rph-buzz-reply" class="rph-sr">Your reply</label><input id="rph-buzz-reply" class="text_pole" maxlength="600" placeholder="Reply to ${esc(p.by === player() ? 'your post' : p.by)}"><button type="button" class="menu_button rph-buzz-replysend" data-id="${esc(p.id)}">Reply</button></div>`;
        return html;
    }

    function personHtml() {
        const n = person;
        const me = n === player();
        if (!me && !onPhoneSet().has(n)) { view = 'feed'; stack = []; return feedHtml(); }
        const theirs = store().posts.filter(p => p.by === n && (!p.chat || p.chat === deps.chatId())).map(p => visiblePost(p, seer()));
        const flw = following(); const f = flw(n); const b = deps.muted(n);
        const count = `${theirs.length} ${theirs.length === 1 ? 'post' : 'posts'}`;
        let html = me ? `<div class="rph-buzz-who"><span class="rph-buzz-bigava">${myAva()}</span><b>${esc(n)}</b><small>${count}</small>
            <div class="rph-btnrow"><button type="button" class="menu_button rph-buzz-first">Write a post</button></div></div>${folkLink(flw)}${offLink()}` : `<div class="rph-buzz-who"><span class="rph-buzz-bigava">${deps.avatar(n)}</span><b>${esc(n)}</b><small>${esc([deps.faction(n), deps.online(n) ? 'online' : '', count].filter(Boolean).join(' · '))}</small>
            ${off(n) ? `<div class="rph-btnrow"><button type="button" class="menu_button rph-buzz-undo" data-name="${esc(n)}">${b ? 'Unblock' : 'Unmute'}</button>${b ? '' : `<button type="button" class="menu_button rph-buzz-msg">Message</button><button type="button" class="menu_button rph-buzz-block" data-name="${esc(n)}">Block</button>`}</div>
            <small>${b ? 'Blocked: you see nothing of theirs on Buzz, and they never text you first. In Contacts they show as Muted.' : 'Muted: you don\'t see their posts, replies or reactions. They can still text you.'}</small></div>` : `<div class="rph-btnrow">${followBtn(n, f, 'menu_button rph-buzz-follow')}<button type="button" class="menu_button rph-buzz-msg">Message</button></div>
            ${f.why === 'circle' || f.why === 'saved' ? `<small class="rph-buzz-why">Followed for you: ${esc(f.why === 'circle' ? whyWords(f) : 'they are in your contacts')}.</small>` : ''}
            <div class="rph-btnrow"><button type="button" class="menu_button rph-buzz-mute" data-name="${esc(n)}">Mute</button><button type="button" class="menu_button rph-buzz-block" data-name="${esc(n)}">Block</button></div>
            <small>Mute hides their posts and replies. Block stops their texts too, and shows as Muted in Contacts.</small></div>`}`;
        if (!me && off(n)) return html;
        const pics = theirs.filter(p => p.pic);
        html += '<div class="rph-roster-letter">' + (me ? 'Pictures you posted' : 'Pictures they posted') + '</div>';
        html += pics.length ? `<div class="rph-buzz-grid">${pics.map(p => `<span class="rph-buzz-pic rph-buzz-tile">${deps.imgTag(p.pic)}${reactBtn(p, ' rph-buzz-piclike')}</span>`).join('')}</div>` : '<div class="rph-hint">No pictures yet.</div>';
        const open = pics.find(p => p.id === picker);
        if (open) html += reactBar(open);
        html += '<div class="rph-roster-letter">Posts</div>';
        html += theirs.map(p => postHtml(p, flw)).join('') || '<div class="rph-hint">No posts yet.</div>';
        return html;
    }

    /**
     * Draws the open page. When nothing on it changed the page is left alone; when something did, what is being typed,
     * the cursor and the place on the page stay. The cursor is only put in a box when a person opened that box.
     */
    function render(body) {
        host = body;
        body.dataset.app = 'buzz';
        const html = view === 'post' ? postViewHtml() : view === 'person' ? personHtml() : view === 'off' ? offHtml() : view === 'people' ? peopleHtml() : feedHtml();
        if (view === 'feed' && deps.looking() && (store().unseen || Object.keys(store().fresh || {}).length)) { store().unseen = 0; store().fresh = {}; deps.save(); }
        if (at(postId) && store().fresh?.[postId]) { delete store().fresh[postId]; deps.save(); }
        if (body.__html !== html) {
            const at = document.activeElement;
            const held = at && at.id && body.contains(at) ? { id: at.id, from: at.selectionStart, to: at.selectionEnd } : null;
            const box = scroller(); const top = box ? box.scrollTop : 0;
            const strip = body.querySelector('.rph-buzz-strip')?.scrollLeft || 0;
            body.innerHTML = html; body.__html = html;
            deps.hydrate(body);
            const d = body.querySelector('#rph-buzz-draft'); if (d) d.value = draft;
            const r = body.querySelector('#rph-buzz-reply'); if (r) r.value = replies.get(postId) || '';
            const q = body.querySelector('#rph-buzz-find'); if (q) { q.value = find; filterFolk(body); }
            const again = held && body.querySelector(`#${held.id}`);
            if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(held.from, held.to); } catch { /* not a text box */ } }
            const row = body.querySelector('.rph-buzz-strip'); if (row) row.scrollLeft = strip;
            if (box) box.scrollTop = top;
        }
        if (!body._buzzBound) bind(body);
        deps.changed();
    }
    /** Opens a page of Buzz over this one; Back returns here, at the same place. */
    function go(next) {
        const box = scroller();
        stack.push({ view, postId, person, top: box ? box.scrollTop : 0 });
        stack = stack.slice(-30);
        picker = ''; menu = ''; touched.clear(); if (next.view === 'people') find = '';
        view = next.view; postId = next.postId || ''; person = next.person || '';
        redraw();
        if (box) box.scrollTop = 0;
    }
    /** One step back inside Buzz; false when this is its home page. */
    function back() {
        menu = ''; touched.clear();
        if (view === 'feed' && composing) { composing = false; picking = false; redraw(); return true; }   // the words wait in the box
        const last = stack.pop();
        if (!last) { if (view === 'feed') return false; view = 'feed'; picker = ''; redraw(); return true; }
        ({ view, postId, person } = last); picker = '';
        redraw();
        const box = scroller(); if (box) box.scrollTop = last.top;
        return true;
    }
    function write(withPicture = false) {
        if (view !== 'feed') { view = 'feed'; stack = []; }
        composing = true; picking = withPicture;
        redraw();
        const box = scroller(); if (box) box.scrollTop = 0;
        host?.querySelector('#rph-buzz-draft')?.focus({ preventScroll: true });
    }
    let draft = '';
    let draftPic = null;     // { file, text } on the post being written
    let picking = false;     // the persona gallery is open in the compose box
    let picker = '';         // the post whose reaction bar is open
    const touched = new Map();   // who was followed or unfollowed on this page, to how it was before (see toggleFollow)
    let folk = 'all';        // the people page shows 'all' or 'following'
    let find = '';           // the words in its search box
    let menu = '';           // the post or reply whose "..." box is open

    function bind(body) {
        body._buzzBound = true;
        body.addEventListener('keydown', (e) => { if (body.dataset.app === 'buzz' && e.target.closest('textarea, input')) e.stopPropagation(); });
        body.addEventListener('input', (e) => { if (body.dataset.app !== 'buzz') return; if (e.target.id === 'rph-buzz-draft') draft = e.target.value; if (e.target.id === 'rph-buzz-reply') replies.set(postId, e.target.value); if (e.target.id === 'rph-buzz-find') { find = e.target.value; filterFolk(body); } });
        body.addEventListener('click', (e) => {
            if (body.dataset.app !== 'buzz') return;
            const t = e.target.closest('button');
            if (!t) return;
            e.stopPropagation();
            const s = store();
            const id = t.dataset.id || '';
            if (t.classList.contains('rph-buzz-tab')) { tab = t.dataset.tab === 'following' ? 'following' : 'you'; touched.clear(); render(body); return; }
            if (t.classList.contains('rph-buzz-write') || t.classList.contains('rph-buzz-first')) { write(); return; }
            if (t.classList.contains('rph-buzz-writepic')) { write(true); return; }
            if (t.classList.contains('rph-buzz-fol')) { toggleFollow(t.dataset.name); render(body); return; }
            if (t.classList.contains('rph-buzz-folmenu')) { toggleFollow(t.dataset.name); menu = ''; render(body); return; }
            if (t.classList.contains('rph-buzz-folk')) { folk = t.dataset.folk === 'following' ? 'following' : 'all'; touched.clear(); render(body); return; }
            if (t.classList.contains('rph-buzz-folklink')) { folk = 'all'; go({ view: 'people' }); return; }
            if (t.classList.contains('rph-buzz-auto')) { touched.clear(); s.cfg = buzzSettings({ ...cfg(), circles: !cfg().circles }); deps.save(); syncSettings(); render(body); return; }
            if (t.classList.contains('rph-buzz-cancel')) { composing = false; draft = ''; draftPic = null; picking = false; render(body); return; }
            if (t.classList.contains('rph-buzz-send')) {
                const words = draft; const picture = draftPic;
                if (!words.trim() && !picture) { deps.toast('info', 'Write something or add a picture first.'); return; }
                draft = ''; draftPic = null; picking = false;
                void postMine(words, picture);
                return;
            }
            if (t.classList.contains('rph-buzz-picpick')) { picking = !picking; render(body); return; }
            if (t.classList.contains('rph-buzz-picdrop')) { draftPic = null; render(body); return; }
            if (t.classList.contains('rph-buzz-pickone')) {
                const m = deps.myPictures().find(x => x.file === t.dataset.file);
                if (m) { draftPic = { file: m.file, text: m.text }; picking = false; render(body); }
                return;
            }
            if (t.classList.contains('rph-buzz-picup')) {
                t.disabled = true;
                const chat = deps.chatId();
                // the phone may be on another screen or in another chat by the time the file is read
                deps.uploadPicture().then((m) => {
                    if (!m) return;
                    if (deps.chatId() === chat) { draftPic = m; picking = false; } else kept.set(chat, { draft: '', ...kept.get(chat), draftPic: m });
                }).catch((err) => deps.toast('warning', `The picture was not added: ${String(err?.message || err)}`))
                    .finally(() => { if (t.isConnected) t.disabled = false; redraw(); });
                return;
            }
            if (t.classList.contains('rph-buzz-make')) {
                void makePosts({ manual: true, why: 'events' }).then(r => { if (!r.ok) deps.toast('info', r.why); });
                return;
            }
            if (t.classList.contains('rph-buzz-open')) { if (view !== 'post' || postId !== id) go({ view: 'post', postId: id }); return; }
            if (t.classList.contains('rph-buzz-react')) { picker = picker === id ? '' : id; menu = ''; render(body); return; }
            if (t.classList.contains('rph-buzz-pickr')) {
                const p = s.posts.find(x => x.id === id);
                if (p) { toggleMine(p, t.dataset.r); deps.save(); }
                picker = ''; render(body);
                return;
            }
            if (t.classList.contains('rph-buzz-person')) { const n = t.dataset.name || ''; if (view !== 'person' || person !== n) go({ view: 'person', person: n }); return; }
            if (t.classList.contains('rph-buzz-more')) { menu = menu === t.dataset.key ? '' : t.dataset.key; picker = ''; render(body); return; }
            if (t.classList.contains('rph-buzz-mute')) { setOff(t.dataset.name, 'mute'); return; }
            if (t.classList.contains('rph-buzz-block')) { setOff(t.dataset.name, 'block'); return; }
            if (t.classList.contains('rph-buzz-undo')) { setOff(t.dataset.name, ''); return; }
            if (t.classList.contains('rph-buzz-offlink')) { go({ view: 'off' }); return; }
            if (t.classList.contains('rph-buzz-msg')) { deps.message(person); return; }
            if (t.classList.contains('rph-buzz-replysend')) {
                const box = body.querySelector('#rph-buzz-reply');
                void reply(id, box ? box.value : '');
            }
        });
        body.addEventListener('keydown', (e) => {
            if (body.dataset.app !== 'buzz' || e.key !== 'Enter' || e.isComposing) return;
            if (e.target.id === 'rph-buzz-reply') { e.preventDefault(); body.querySelector('.rph-buzz-replysend')?.click(); }
        });
    }

    /* ---- the settings box --------------------------------------------------------------- */
    let syncSettings = () => {};

    function mountSettings(hostEl) {
        if (!hostEl) return;
        const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
        const set = (patch) => { store().cfg = buzzSettings({ ...cfg(), ...patch }); deps.save(); sync(); redraw(); };
        hostEl.replaceChildren();
        hostEl.append(el('div', 'rph-boxhead', 'Buzz, the social app'));
        hostEl.append(el('small', 'notes', 'People in Contacts who are online post about what just happened in the story, and reply to each other and to you. What happened reaches them in the prompt, so the posts read as people talking. Muted people and factions switched off for the chat never post.'));
        const check = (id, text, key) => {
            const lab = el('label', 'checkbox_label');
            const box = el('input'); box.type = 'checkbox'; box.id = id; box.checked = cfg()[key];
            box.addEventListener('change', () => set({ [key]: box.checked }));
            lab.append(box, el('span', '', text));
            return { lab, box };
        };
        const on = check('rph-buzz-on', 'Buzz on the phone', 'on');
        hostEl.append(on.lab);
        const whenLab = el('label', '', 'When people post'); whenLab.htmlFor = 'rph-buzz-when';
        const when = el('select', 'text_pole'); when.id = 'rph-buzz-when';
        for (const [v, words] of [['events', 'After main story events'], ['random', 'After events, and at random times'], ['manual', 'Only when I press Make posts now']]) { const o = el('option', '', words); o.value = v; when.append(o); }
        when.addEventListener('change', () => set({ when: when.value }));
        const whenNote = el('small', 'notes');
        hostEl.append(whenLab, when, whenNote);
        const number = (id, text, min, max, key) => {
            const wrap = el('div'); const lab = el('label', '', text); lab.htmlFor = id;
            const input = el('input', 'text_pole'); input.type = 'number'; input.id = id; input.min = String(min); input.max = String(max);
            input.addEventListener('change', () => { set({ [key]: input.value }); input.value = String(cfg()[key]); });
            wrap.append(lab, input);
            return { wrap, input };
        };
        const row = el('div', 'rph-row');
        const every = number('rph-buzz-every', 'At random, about every this many story hours', 1, 72, 'every');
        const many = number('rph-buzz-many', 'Posts after each event, at most', 1, 10, 'many');
        row.append(many.wrap, every.wrap);
        hostEl.append(row);
        const pics = check('rph-buzz-pics', 'Add pictures from their WorldKit gallery', 'pics');
        const know = check('rph-buzz-know', 'Only what they would know (the story lines that involve them, and Cognition when it is on)', 'know');
        const replies = check('rph-buzz-replies', 'They reply to each other and to you', 'replies');
        const likes = check('rph-buzz-likes', 'People react to posts and pictures at random, by how they feel about you and the post (no AI request; anything they write uses the phone\'s connection)', 'likes');
        const circles = check('rph-buzz-circles', 'Follow people in my circles automatically (Cognition\'s Circles). Secret circles and secret members are left out', 'circles');
        hostEl.append(pics.lab, know.lab, replies.lab, likes.lab, circles.lab);
        const btnRow = el('div', 'rph-btnrow');
        const make = el('div', 'menu_button', 'Make posts now'); make.id = 'rph-buzz-make-now';
        const said = el('small', 'notes'); said.setAttribute('role', 'status');
        make.addEventListener('click', async () => {
            said.textContent = 'Asking people to post…';
            const r = await makePosts({ manual: true, why: 'events' });
            said.textContent = r.ok ? `${r.count} new ${r.count === 1 ? 'post' : 'posts'} on Buzz.` : r.why;
        });
        btnRow.append(make);
        hostEl.append(btnRow, said);
        function sync() {
            const c = cfg();
            on.box.checked = c.on; when.value = c.when; pics.box.checked = c.pics; know.box.checked = c.know; replies.box.checked = c.replies; likes.box.checked = c.likes; circles.box.checked = c.circles;
            every.input.value = String(c.every); many.input.value = String(c.many);
            every.wrap.style.display = c.when === 'random' ? '' : 'none';
            whenNote.textContent = { events: 'A few people post after something happens in the main story.', random: 'As above, and people who are online also post at random about their day or what happened.', manual: 'Nobody posts until you press Make posts now.' }[c.when];
        }
        sync();
        syncSettings = sync;
    }

    return {
        render, tick, quickTick, makePosts, reply, mountSettings,
        unseen: () => (store().unseen || 0) + Object.values(store().fresh || {}).reduce((a, n) => a + n, 0),
        at,
        /** Opens a post from outside Buzz, once Buzz is on the screen. */
        open: (id) => { if (!at(id)) go({ view: 'post', postId: id }); },
        /** Opened from the home screen: always its home page. A post being written stays. */
        start: () => { touched.clear(); view = 'feed'; stack = []; picker = ''; menu = ''; },
        back, deep: () => view !== 'feed' || composing,
        /** The header's words: the page's name and a line under it. */
        title: () => (view === 'post' ? ['Post', ''] : view === 'person' ? [person === player() ? 'Your page' : 'Profile', ''] : view === 'off' ? ['Muted and blocked', ''] : view === 'people' ? ['People', ''] : ['Buzz', '']),
        /** Another chat: its people and posts, on the home page. What was being written stays with the chat it was for. */
        chatChanged: (from, to) => {
            kept.set(from, { draft, draftPic });
            ({ draft, draftPic } = kept.get(to) || { draft: '', draftPic: null });
            touched.clear(); view = 'feed'; stack = []; picker = ''; menu = ''; composing = false; picking = false;
        },
        isBusy: () => Boolean(busy),
        passOver,
    };
}

function shuffle(list) {
    const a = Array.isArray(list) ? list.slice() : [];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}
