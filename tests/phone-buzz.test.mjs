import test from 'node:test';
import assert from 'node:assert/strict';
import { quickAction, applyQuick, QUICK_LINES, QUICK_REPLIES_MAX, buzzSettings, BUZZ_DEFAULTS, normalizeBuzz, buzzDue, pickPosters, postPrompt, parsePosts, replyPrompt, parseReplies, feedFor, addPosts, likesOf, EVENT_LINES, MIN_GAP_MIN, MAX_POSTS } from '../src/phone-buzz-core.js';

test('buzzSettings repairs values and reads the older "both" as random', () => {
    assert.deepEqual(buzzSettings(null), { ...BUZZ_DEFAULTS });
    const c = buzzSettings({ on: false, when: 'both', every: 999, many: 0, pics: 'yes', know: false, replies: false });
    assert.deepEqual(c, { on: false, when: 'random', every: 72, many: 1, pics: true, know: false, replies: false, likes: true, quick: true });
    assert.equal(buzzSettings({ when: 'weird' }).when, 'events');
});

test('normalizeBuzz keeps good posts and drops broken ones', () => {
    const s = normalizeBuzz({ posts: [{ id: 'a', by: 'Mira', text: 'Hi', replies: [{ by: 'Kael', text: 'Yo' }, { by: '', text: 'x' }] }, { id: 'b', by: 'Mira' }, 'junk'], follow: { Mira: false, Kael: 'x' }, hidden: { Kael: true, Sera: false }, seen: { c1: '12' } });
    assert.equal(s.posts.length, 1);
    assert.deepEqual(s.posts[0].replies.map(r => r.by), ['Kael']);
    assert.deepEqual(s.follow, { Mira: false });
    assert.deepEqual(s.hidden, { Kael: true });
    assert.deepEqual(s.seen, { c1: 12 });
});

test('buzzDue: after events, at random, never when manual or too soon', () => {
    const now = 10_000_000_000;
    const ev = buzzSettings({ when: 'events' });
    assert.equal(buzzDue({ cfg: ev, chatLen: 20, seenLen: 20 - EVENT_LINES, nowMs: now }).why, 'events');
    assert.equal(buzzDue({ cfg: ev, chatLen: 20, seenLen: 20 - EVENT_LINES + 1, nowMs: now }).due, false);
    assert.equal(buzzDue({ cfg: ev, chatLen: 40, seenLen: 0, nowMs: now, lastAt: now - (MIN_GAP_MIN - 1) * 60000 }).due, false, 'too soon after the last batch');
    assert.equal(buzzDue({ cfg: buzzSettings({ when: 'manual' }), chatLen: 40, seenLen: 0, nowMs: now }).due, false);
    assert.equal(buzzDue({ cfg: buzzSettings({ on: false }), chatLen: 40, seenLen: 0, nowMs: now }).due, false);
    const rnd = buzzSettings({ when: 'random', every: 6 });
    assert.equal(buzzDue({ cfg: rnd, chatLen: 20, seenLen: 20, storyMs: 5 * 3600000, lastRandom: 0, nowMs: now }).due, false, 'less than 60% of six hours');
    assert.equal(buzzDue({ cfg: rnd, chatLen: 20, seenLen: 20, storyMs: 9 * 3600000, lastRandom: 0, nowMs: now }).why, 'random', 'more than 140% of six hours');
    assert.equal(buzzDue({ cfg: ev, chatLen: 20, seenLen: 20, storyMs: 99 * 3600000, lastRandom: 0, nowMs: now }).due, false, 'events only: no random posts');
});

test('pickPosters takes at most the number asked for, without repeats', () => {
    const out = pickPosters(['A', 'B', 'C', 'A', '', 'D'], 3, () => 0.5);
    assert.equal(out.length, 3);
    assert.equal(new Set(out).size, 3);
    assert.deepEqual(pickPosters([], 3), []);
});

test('postPrompt names each poster with what they know and their pictures, and the reply rule', () => {
    const p = postPrompt({ posters: [{ name: 'Mira', card: 'A knight.', story: 'Kael: I lost the duel.', pics: ['A picture of a place. The bridge.'] }], others: ['Kael'], player: 'Jo', recent: [{ by: 'Kael', text: 'Rematch soon' }], lang: 'English' });
    assert.match(p, /### Mira/);
    assert.match(p, /I lost the duel/);
    assert.match(p, /\[pic 1\] A picture of a place/);
    assert.match(p, /@Kael: Rematch soon/);
    assert.match(p, /Replies may only come from: Mira, Kael/);
    assert.match(p, /Jo is the player/);
    assert.doesNotMatch(postPrompt({ posters: [{ name: 'Mira', card: '', story: '', pics: [] }], replies: false }), /Replies may only/);
});

test('parsePosts reads posts, pictures and replies, and drops anyone else', () => {
    const text = [
        '@Mira: Lanterns on the water last night. [pic 1]',
        '> @Kael: We fished three out of the nets.',
        '> @Jo: (the player) I loved it',
        '> @Sera: Same.',
        '> @Bram: one too many',
        '@Mira: a second post from Mira',
        '@Stranger: who am I',
        'Kael: "Rematch when the river is lower." [pic 9]',
        'some narration',
    ].join('\n');
    const out = parsePosts(text, ['Mira', 'Kael'], { others: ['Sera', 'Bram'], picCount: (n) => (n === 'Mira' ? 2 : 0) });
    assert.equal(out.length, 2);
    assert.deepEqual(out[0], { by: 'Mira', text: 'Lanterns on the water last night.', pic: 0, replies: [{ by: 'Kael', text: 'We fished three out of the nets.' }, { by: 'Sera', text: 'Same.' }] });
    assert.equal(out[1].by, 'Kael'); assert.equal(out[1].text, 'Rematch when the river is lower.'); assert.equal(out[1].pic, -1, 'a picture they do not have');
});

test('replyPrompt and parseReplies', () => {
    const p = replyPrompt({ post: { by: 'Mira', text: 'Best festival', picText: 'Lanterns', replies: [{ by: 'Jo', text: 'Agreed!' }] }, from: ['Mira'], cards: 'Mira: a knight.', player: 'Jo' });
    assert.match(p, /@Mira: Best festival \[picture: Lanterns\]/);
    assert.match(p, /> @Jo: Agreed!/);
    assert.match(p, /may only come from: Mira/);
    assert.deepEqual(parseReplies('> @Mira: Glad you came.\n> @Jo: me\nMira: And again.\nMira: third', ['Mira']), [{ by: 'Mira', text: 'Glad you came.' }, { by: 'Mira', text: 'And again.' }]);
});

test('feedFor: this chat, people on the phone, hidden and muted left out, Following keeps your own', () => {
    const posts = [
        { id: '1', by: 'Mira', chat: 'c1' }, { id: '2', by: 'Kael', chat: 'c1' }, { id: '3', by: 'Jo', chat: 'c1' },
        { id: '4', by: 'Sera', chat: 'c2' }, { id: '5', by: 'Quincy', chat: 'c1' }, { id: '6', by: 'Bram', chat: '' }, { id: '7', by: 'Ilse', chat: 'c1' },
    ];
    const on = new Set(['Mira', 'Kael', 'Sera', 'Bram', 'Ilse']);
    const how = { chat: 'c1', player: 'Jo', onPhone: (n) => on.has(n), follows: (n) => n === 'Mira', hidden: (n) => n === 'Kael', muted: (n) => n === 'Ilse' };
    assert.deepEqual(feedFor(posts, { ...how, tab: 'you' }).map(p => p.id), ['1', '3', '6']);
    assert.deepEqual(feedFor(posts, { ...how, tab: 'following' }).map(p => p.id), ['1', '3']);
});

test('addPosts puts new posts on top, counts them as unseen and keeps the newest', () => {
    const s = normalizeBuzz({});
    s.posts = Array.from({ length: MAX_POSTS }, (_, i) => ({ id: `o${i}`, by: 'A', text: 'x', replies: [] }));
    addPosts(s, [{ id: 'n1', by: 'B', text: 'new', replies: [] }]);
    assert.equal(s.posts.length, MAX_POSTS);
    assert.equal(s.posts[0].id, 'n1');
    assert.equal(s.unseen, 1);
});

test('likesOf counts the people who liked a post and the player', () => {
    assert.equal(likesOf({ id: 'a' }), 0);
    assert.equal(likesOf({ id: 'a', likedBy: ['Mira', 'Kael'], liked: true }), 3);
});

test('replyPrompt asks people to react to the picture on a post, and says when they can see it', () => {
    const base = { by: 'Jo', text: 'Look where I am', pic: '/user/images/world-kit-gallery/p_1.png', picText: 'A picture of a place. The lake at dawn.', replies: [] };
    const told = replyPrompt({ post: base, from: ['Mira'], cards: '', player: 'Jo' });
    assert.match(told, /\[picture: A picture of a place\. The lake at dawn\.\]/);
    assert.match(told, /react to it where that fits/);
    assert.match(replyPrompt({ post: base, from: ['Mira'], cards: '', player: 'Jo', seen: true }), /attached to this request and you can see it/);
    assert.doesNotMatch(replyPrompt({ post: { ...base, pic: '', picText: '' }, from: ['Mira'], cards: '', player: 'Jo' }), /picture/);
});

test('a post may be a picture with no words, but not neither', () => {
    const s = normalizeBuzz({ posts: [{ id: 'a', by: 'Jo', text: '', pic: '/user/images/world-kit-gallery/p_1.png' }, { id: 'b', by: 'Jo', text: '', pic: '' }] });
    assert.deepEqual(s.posts.map(p => p.id), ['a']);
});

const HOUR = 3600000;
const seq = (...vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
const quickBase = (over = {}) => ({
    posts: [{ id: 'p1', by: 'Jo', text: 'Look', pic: '', ts: 0, chat: 'c1', replies: [], likedBy: [] }],
    people: [{ name: 'Mira', online: true, saved: true }, { name: 'Kael', online: true, foe: true }, { name: 'Sera', online: false }],
    player: 'Jo', factionOf: () => '', chat: 'c1', nowMs: 2 * HOUR, ...over,
});

test('quickAction: somebody online likes a post now and then, with no AI', () => {
    assert.equal(quickAction({ ...quickBase(), rand: seq(0.9) }), null, 'most minutes nothing happens');
    const a = quickAction({ ...quickBase(), rand: seq(0.1, 0.9, 0.5) });
    assert.deepEqual(a, { type: 'like', postId: 'p1', by: 'Mira' }, 'Kael dislikes you and Sera is offline');
    const s = { posts: quickBase().posts.map(p => ({ ...p })) };
    applyQuick(s, a); applyQuick(s, a);
    assert.deepEqual(s.posts[0].likedBy, ['Mira'], 'one like each');
    assert.equal(quickAction({ ...quickBase(), posts: s.posts, rand: seq(0.1, 0.9, 0.5) }), null, 'nobody left to like it');
});

test('quickAction leaves out muted people, the writer, other chats, posts too new or too old, and switched-off settings', () => {
    const r = () => seq(0.1, 0.9, 0.5);
    assert.equal(quickAction({ ...quickBase(), people: [{ name: 'Mira', online: true, muted: true }], rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), posts: [{ ...quickBase().posts[0], by: 'Mira' }], people: [{ name: 'Mira', online: true }], rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), chat: 'c2', rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), nowMs: 30000, rand: r() }), null, 'under a minute old');
    assert.equal(quickAction({ ...quickBase(), nowMs: 49 * HOUR, rand: r() }), null, 'older than two days');
    assert.equal(quickAction({ ...quickBase(), cfg: { likes: false, quick: false }, rand: r() }), null);
});

test('quickAction: a short reply from the list, about the picture when there is one, never twice', () => {
    const post = { id: 'p1', by: 'Jo', text: 'Lake', pic: '/user/images/world-kit-gallery/p.png', ts: 0, chat: 'c1', replies: [], likedBy: [] };
    const a = quickAction({ ...quickBase({ posts: [post] }), cfg: { likes: false }, rand: seq(0.1, 0.5, 0.0) });
    assert.equal(a.type, 'reply'); assert.equal(a.by, 'Mira');
    const lines = QUICK_LINES.English;
    assert.ok([...lines.any, ...lines.pic, ...lines.you].includes(a.text));
    const s = { posts: [post] };
    applyQuick(s, a, 5);
    assert.deepEqual(s.posts[0].replies, [{ by: 'Mira', text: a.text, ts: 5, quick: true }]);
    assert.equal(quickAction({ ...quickBase({ posts: s.posts }), cfg: { likes: false }, rand: seq(0.1, 0.5, 0.0) }), null, 'Mira already replied');
    const full = { ...post, replies: Array.from({ length: QUICK_REPLIES_MAX }, (_, i) => ({ by: `P${i}`, text: 'x', quick: true })) };
    assert.equal(quickAction({ ...quickBase({ posts: [full] }), cfg: { likes: false }, rand: seq(0.1, 0.5, 0.0) }), null, 'enough quick replies');
});

test('quickAction favours friends and saved contacts on your posts', () => {
    const people = [{ name: 'A', online: true }, { name: 'B', online: true, friend: true, saved: true }];
    let b = 0;
    for (let i = 0; i < 200; i++) {
        const a = quickAction({ ...quickBase({ people }), rand: seq(0.1, 0.9, (i + 0.5) / 200) });
        if (a.by === 'B') b++;
    }
    assert.ok(b > 150, `the friend liked ${b} of 200`);
});
