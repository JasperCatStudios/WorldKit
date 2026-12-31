import test from 'node:test';
import assert from 'node:assert/strict';
import { quickAction, applyQuick, REACTIONS, REACTION_EMOJI, reactionCounts, topReactions, toggleMine, moodOf, reactionWeights, buzzSettings, BUZZ_DEFAULTS, normalizeBuzz, buzzDue, pickPosters, postPrompt, parsePosts, replyPrompt, parseReplies, feedFor, addPosts, likesOf, EVENT_LINES, MIN_GAP_MIN, MAX_POSTS, pickAnswerers, visiblePost, peopleOnline, whoToFollow, mostReacted,
} from '../src/phone-buzz-core.js';

test('buzzSettings repairs values and reads the older "both" as random', () => {
    assert.deepEqual(buzzSettings(null), { ...BUZZ_DEFAULTS });
    const c = buzzSettings({ on: false, when: 'both', every: 999, many: 0, pics: 'yes', know: false, replies: false });
    assert.deepEqual(c, { on: false, when: 'random', every: 72, many: 1, pics: true, know: false, replies: false, likes: true, circles: true });
    assert.equal(buzzSettings({ when: 'weird' }).when, 'events');
});

test('normalizeBuzz keeps good posts and drops broken ones', () => {
    const s = normalizeBuzz({ posts: [{ id: 'a', by: 'Mira', text: 'Hi', replies: [{ by: 'Kael', text: 'Yo' }, { by: '', text: 'x' }] }, { id: 'b', by: 'Mira' }, 'junk'], follow: { Mira: false, Kael: 'x' }, hidden: { Kael: true, Sera: false }, seen: { c1: '12' } });
    assert.equal(s.posts.length, 1);
    assert.deepEqual(s.posts[0].replies.map(r => r.by), ['Kael']);
    assert.deepEqual(s.follow, { Mira: false });
    assert.deepEqual(s.hidden, { Kael: true });
    assert.deepEqual(s.passed, {});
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
    assert.deepEqual(out[0], { by: 'Mira', text: 'Lanterns on the water last night.', pic: 0, shot: '', replies: [{ by: 'Kael', text: 'We fished three out of the nets.' }, { by: 'Sera', text: 'Same.' }] });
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

test('reactions: six plain emoji, counts with yours, the top three, and your own one to change or take back', () => {
    assert.deepEqual([...REACTIONS], ['like', 'love', 'haha', 'wow', 'sad', 'angry']);
    assert.equal(REACTION_EMOJI.haha, '😂');
    const p = { reactions: { Mira: 'love', Kael: 'haha', Sera: 'love', Bram: 'wow', Ilse: 'like' }, mine: 'haha' };
    const { counts, total } = reactionCounts(p);
    assert.equal(total, 6); assert.equal(counts.love, 2); assert.equal(counts.haha, 2);
    assert.deepEqual(topReactions(p).slice(0, 2).sort(), ['haha', 'love']);
    assert.equal(topReactions(p).length, 3);
    toggleMine(p, 'sad'); assert.equal(p.mine, 'sad');
    toggleMine(p, 'sad'); assert.equal(p.mine, '');
    assert.equal(likesOf(p), 5);
});

test('older posts: hearts and thumbs up become reactions', () => {
    const s = normalizeBuzz({ posts: [{ id: 'a', by: 'Mira', text: 'x', likedBy: ['Kael'], thumbsBy: ['Sera', 'Kael'], liked: true }, { id: 'b', by: 'Mira', text: 'y', reactions: { Bram: 'angry', Ilse: 'nope' }, mine: 'wow' }] });
    assert.deepEqual(s.posts[0].reactions, { Sera: 'like', Kael: 'like' });
    assert.equal(s.posts[0].mine, 'love');
    assert.deepEqual(s.posts[1].reactions, { Bram: 'angry' });
    assert.equal(s.posts[1].mine, 'wow');
});

test('moodOf reads a post\'s feeling cheaply', () => {
    assert.equal(moodOf('We lost Captain Rhys today. Funeral is at dawn.'), 'sad');
    assert.equal(moodOf('How dare they, that was so unfair'), 'angry');
    assert.equal(moodOf('lol Kael tripped over his own cape'), 'haha');
    assert.equal(moodOf("I can't believe we finally won"), 'wow');
    assert.equal(moodOf('Tea in the courtyard today.'), '');
});

test('reactionWeights follow how people feel about you and the mood', () => {
    const friend = reactionWeights({ mine: true, friend: true });
    assert.ok(friend.love > friend.haha && friend.angry === 0);
    const foe = reactionWeights({ mine: true, foe: true });
    assert.equal(foe.love, 0); assert.equal(foe.like, 0); assert.ok(foe.haha > 0 && foe.angry > 0);
    const sad = reactionWeights({ mood: 'sad' });
    assert.ok(sad.sad > sad.like); assert.equal(sad.haha, 0, 'nobody laughs at a sad post unless they dislike you');
    assert.ok(reactionWeights({ mood: 'haha' }).haha > reactionWeights({}).haha);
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
    posts: [{ id: 'p1', by: 'Jo', text: 'Look', pic: '', ts: 0, chat: 'c1', replies: [], reactions: {}, mine: '' }],
    people: [{ name: 'Mira', online: true, saved: true, friend: true }, { name: 'Sera', online: false }],
    player: 'Jo', factionOf: () => '', chat: 'c1', nowMs: 2 * HOUR, ...over,
});

test('quickAction: somebody online reacts to a post now and then, with no AI and no words', () => {
    assert.equal(quickAction({ ...quickBase(), rand: seq(0.9) }), null, 'most minutes nothing happens');
    const a = quickAction({ ...quickBase(), rand: seq(0.1, 0.5, 0.5) });
    assert.equal(a.by, 'Mira'); assert.equal(a.postId, 'p1');
    assert.ok(['like', 'love', 'haha', 'wow'].includes(a.type), a.type);
    const s = { posts: quickBase().posts.map(p => ({ ...p })) };
    applyQuick(s, a); applyQuick(s, { ...a, type: 'angry' });
    assert.deepEqual(s.posts[0].reactions, { Mira: a.type }, 'one reaction each');
    assert.equal(s.posts[0].replies.length, 0, 'no words are ever added');
    assert.equal(quickAction({ ...quickBase(), posts: s.posts, rand: seq(0.1, 0.5, 0.5) }), null, 'nobody left to react');
});

test('quickAction: friends lean to love and like on your posts, people who dislike you to haha and angry', () => {
    const tally = (who) => {
        const out = {};
        for (let i = 0; i < 300; i++) {
            const a = quickAction({ ...quickBase({ people: [who] }), rand: seq(0.1, 0.5, (i + 0.5) / 300) });
            out[a.type] = (out[a.type] || 0) + 1;
        }
        return out;
    };
    const f = tally({ name: 'Mira', online: true, friend: true });
    assert.ok((f.love || 0) + (f.like || 0) > 200, JSON.stringify(f)); assert.equal(f.angry || 0, 0);
    const e = tally({ name: 'Kael', online: true, foe: true });
    assert.ok((e.haha || 0) + (e.angry || 0) > 200, JSON.stringify(e)); assert.equal((e.love || 0) + (e.like || 0), 0);
    const sad = (() => { const out = {}; for (let i = 0; i < 300; i++) { const a = quickAction({ ...quickBase({ posts: [{ ...quickBase().posts[0], by: 'Bram', text: 'We lost him today.' }], people: [{ name: 'Mira', online: true }] }), rand: seq(0.1, 0.5, (i + 0.5) / 300) }); out[a.type] = (out[a.type] || 0) + 1; } return out; })();
    assert.ok((sad.sad || 0) > 150, JSON.stringify(sad)); assert.equal(sad.haha || 0, 0);
});

test('quickAction leaves out muted people, the writer, other chats, posts too new or too old, and the switch', () => {
    const r = () => seq(0.1, 0.5, 0.2);
    assert.equal(quickAction({ ...quickBase(), people: [{ name: 'Mira', online: true, muted: true }], rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), posts: [{ ...quickBase().posts[0], by: 'Mira' }], people: [{ name: 'Mira', online: true }], rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), chat: 'c2', rand: r() }), null);
    assert.equal(quickAction({ ...quickBase(), nowMs: 30000, rand: r() }), null, 'under a minute old');
    assert.equal(quickAction({ ...quickBase(), nowMs: 49 * HOUR, rand: r() }), null, 'older than two days');
    assert.equal(quickAction({ ...quickBase(), cfg: { likes: false }, rand: r() }), null);
});

test('the home page: who is online, who to follow and the post with the most reactions', () => {
    const on = new Set(['Ana', 'Cid', 'Bo']); const f = new Set(['Cid']);
    const o = { online: (n) => on.has(n), follows: (n) => f.has(n) };
    const all = ['Dee', 'Cid', 'Bo', 'Ana'];
    assert.deepEqual(peopleOnline(all, o), ['Cid', 'Ana', 'Bo'], 'followed first, then by name; nobody offline');
    assert.deepEqual(peopleOnline(all, { ...o, max: 1 }), ['Cid']);
    assert.deepEqual(whoToFollow(all, { ...o, posts: [{ by: 'Dee' }] }), ['Dee', 'Ana', 'Bo'], 'who has posted, then who is online; nobody followed');
    assert.deepEqual(whoToFollow(all, { ...o, posts: [{ by: 'Dee' }], circle: (n) => (n === 'Bo' ? 'Rowers' : '') }), ['Bo', 'Dee', 'Ana'], 'somebody in a circle with you comes first');
    const p = (id, n) => ({ id, reactions: Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, 'like'])), mine: '' });
    assert.equal(mostReacted([p('a', 5), p('b', 1), p('c', 0)]), null, 'too few posts to choose from');
    assert.equal(mostReacted([p('a', 1), p('b', 1), p('c', 0), p('d', 0)]), null, 'one reaction is not much');
    assert.equal(mostReacted([p('a', 1), p('b', 3), p('c', 3), p('d', 0)]).id, 'b');
});

test('anybody online may answer your post: one who knows you when there is one, and somebody else', () => {
    const names = ['Ana', 'Bo', 'Cid', 'Dee'];
    for (let i = 0; i < 50; i++) {
        const two = pickAnswerers(names, (n) => n === 'Cid');
        assert.equal(two[0], 'Cid'); assert.equal(two.length, 2); assert.notEqual(two[1], 'Cid');
    }
    assert.equal(new Set(pickAnswerers(names, () => false)).size, 2, 'strangers answer too');
    assert.deepEqual(pickAnswerers(['Ana'], () => true), ['Ana']); assert.deepEqual(pickAnswerers([], () => true), []);
});

test('a post is shown without the replies and reactions of people who are muted, and is kept whole', () => {
    const p = { id: 'a', by: 'Ana', replies: [{ by: 'Bo', text: 'x' }, { by: 'Cid', text: 'y' }], reactions: { Bo: 'like', Cid: 'love' }, mine: 'wow' };
    const v = visiblePost(p, (n) => n !== 'Bo');
    assert.deepEqual(v.replies.map(r => r.by), ['Cid']); assert.deepEqual(v.reactions, { Cid: 'love' }); assert.equal(v.mine, 'wow');
    assert.equal(p.replies.length, 2); assert.equal(Object.keys(p.reactions).length, 2);
});

test('the reply request shows each replier\'s own line start, and says the player is not one of them', () => {
    // A small local model copied "@Name" as the player's name, and every reply was thrown away.
    const ask = replyPrompt({ post: { by: 'Kay', text: 'Hi', replies: [] }, from: ['Mira', 'Jo'], cards: '', player: 'Kay' });
    assert.ok(ask.includes('"> @Mira: " or "> @Jo: "'));
    assert.ok(!ask.includes('@Name'));
    assert.ok(ask.includes('no line starts with "> @Kay:"'));
});

test('your own posts are never pushed out by other people\'s, and keep their persona when stored', async () => {
    const { keepPosts, MAX_OWN } = await import('../src/phone-buzz-core.js');
    const s = normalizeBuzz({});
    s.posts = [{ id: 'm1', by: 'Reina', text: 'mine', replies: [], pk: 'reina.png' }, ...Array.from({ length: MAX_POSTS }, (_, i) => ({ id: `o${i}`, by: 'A', text: 'x', replies: [] }))];
    addPosts(s, [{ id: 'n1', by: 'B', text: 'new', replies: [] }]);
    assert.ok(s.posts.some(p => p.id === 'm1'), 'your post stays');
    assert.equal(s.posts.filter(p => !p.pk).length, MAX_POSTS, 'everybody else keeps the newest MAX_POSTS');
    assert.equal(s.posts[0].id, 'n1');
    assert.equal(keepPosts(Array.from({ length: MAX_OWN + 5 }, (_, i) => ({ id: `m${i}`, pk: 'k' }))).length, MAX_OWN, 'and yours have their own limit');
    const kept = normalizeBuzz({ posts: [{ id: 'a', by: 'Reina', text: 'Hi', pk: 'reina.png', replies: [{ by: 'Reina', text: 'Me again', pk: 'reina.png' }, { by: 'Mira', text: 'Yo' }] }] });
    assert.equal(kept.posts[0].pk, 'reina.png'); assert.equal(kept.posts[0].replies[0].pk, 'reina.png'); assert.equal('pk' in kept.posts[0].replies[1], false);
});

test('claimOwn: posts written under your name are marked as yours, and follow your persona when it is renamed', async () => {
    const { claimOwn } = await import('../src/phone-buzz-core.js');
    const posts = [
        { id: 'a', by: 'Reina', text: 'old', replies: [{ by: 'Mira', text: 'hi' }, { by: 'Reina', text: 'thanks' }] },
        { id: 'b', by: 'Mira', text: 'hers', replies: [] },
        { id: 'c', by: 'Rei', text: 'before the rename', pk: 'reina.png', replies: [] },
        { id: 'd', by: 'Reina', text: 'another persona with the same name', pk: 'other.png', replies: [] },
    ];
    assert.equal(claimOwn(posts, { key: 'reina.png', name: 'Reina' }), true);
    assert.deepEqual(posts.map(p => [p.by, p.pk]), [['Reina', 'reina.png'], ['Mira', undefined], ['Reina', 'reina.png'], ['Reina', 'other.png']]);
    assert.equal(posts[0].replies[1].pk, 'reina.png'); assert.equal(posts[0].replies[0].pk, undefined);
    assert.equal(claimOwn(posts, { key: 'reina.png', name: 'Reina' }), false, 'nothing more to do the second time');
    assert.equal(claimOwn(posts, { key: '', name: 'Reina' }), false, 'no persona, nothing claimed');
});
