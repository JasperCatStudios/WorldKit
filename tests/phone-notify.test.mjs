import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeApps, noticeWords, nameList, shorten, mentions, mergeNotices, soundsNow, createNoticeQueue, STAY_MS, LEAST_MS, LIKES_APART_MS, MOST_WAITING, SOUND_APART_MS } from '../src/phone-notify-core.js';
import { normalizeBuzz } from '../src/phone-buzz-core.js';

/** A queue on a clock moved by hand. `log` is what came up, by title; '-' when the card went. */
function desk() {
    let t = 1e6; let timer = null; const log = []; const cards = [];
    const q = createNoticeQueue({ now: () => t, setTimer: (fn, ms) => (timer = { fn, at: t + ms }), clearTimer: (x) => { if (timer === x) timer = null; },
        show: (n, isNew) => { cards.push({ ...n, isNew }); log.push(noticeWords(n).title); }, hide: () => log.push('-') });
    const pass = (ms) => { const end = t + ms; while (timer && timer.at <= end) { const x = timer; timer = null; t = x.at; x.fn(); } t = end; };
    return { q, log, cards, pass };
}
const text = (name, words = 'Hey', more = {}) => ({ app: 'messages', kind: 'text', key: `messages|${name}`, names: [name], text: words, ...more });
const like = (name, more = {}) => ({ app: 'spark', kind: 'like', key: 'spark|like', names: [name], ...more });

test('every app notifies until it is switched off, whatever was stored', () => {
    assert.deepEqual(noticeApps(null), { messages: true, buzz: true, spark: true });
    assert.deepEqual(noticeApps({ buzz: false, spark: 'x', other: true }), { messages: true, buzz: false, spark: true });
});

test('what a notification says', () => {
    const w = (n) => noticeWords({ app: 'buzz', count: 1, ...n });
    assert.deepEqual(noticeWords(text('Mira', 'Tea?', { count: 1 })), { title: 'Mira', text: 'Tea?', app: 'Messages' });
    assert.equal(noticeWords(text('Mira', 'Tea?', { count: 3 })).app, 'Messages · 3 new');
    assert.equal(w({ kind: 'reply', names: ['A', 'B'] }).title, 'A and B replied to your post');
    assert.equal(w({ kind: 'reply', names: ['A'], own: false }).title, 'A replied to you');
    assert.equal(w({ kind: 'react', names: ['A', 'B', 'C', 'D', 'E'], places: ['1', '2'] }).title, 'A, B and 3 others reacted to your posts');
    assert.equal(w({ kind: 'like', names: ['A'] }).title, 'A likes you');
    assert.equal(w({ kind: 'like', names: ['A', 'B'] }).title, 'A and B like you');
    assert.equal(w({ kind: 'match', names: ['A'] }).title, 'You matched with A');
    assert.equal(nameList(['A', 'B', 'C']), 'A, B and C');
});

test('a long text is cut at a word, and a letter of several parts is not split', () => {
    const s = shorten('word '.repeat(80)); assert.ok(s.length <= 140); assert.match(s, /word…$/);
    assert.equal(shorten('  a \n b '), 'a b');
    assert.equal(shorten('🐝'.repeat(200), 5), '🐝🐝🐝🐝…');
});

test('a mention is the player\'s name as a word of its own', () => {
    assert.ok(mentions('Has anyone seen Ana Reyes?', 'Ana Reyes')); assert.ok(mentions('thanks @ana', 'Ana Reyes')); assert.ok(mentions('Ana, you owe me.', 'Ana Reyes'));
    assert.ok(!mentions('A banana, an analysis', 'Ana Reyes')); assert.ok(!mentions('will you come?', 'Will Stone')); assert.ok(!mentions('hello', ''));
    assert.ok(mentions('Где Анна?', 'Анна')); assert.ok(!mentions('Аннабель тут', 'Анна')); assert.ok(mentions('ask A.J. (really)', 'A.J.'));
});

test('several texts of one person are one notification, and it goes by itself', () => {
    const { q, log, cards, pass } = desk();
    q.add(text('Mira', 'One')); q.add(text('Mira', 'Two'));
    assert.equal(cards.at(-1).count, 2); assert.equal(cards.at(-1).text, 'Two'); assert.equal(cards.at(-1).isNew, false);
    pass(STAY_MS); assert.deepEqual(log, ['Mira', 'Mira', '-']);
});

test('people take turns, and only a few wait', () => {
    const { q, log, pass } = desk();
    for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) q.add(text(n));
    assert.deepEqual(log, ['A']); pass(LEAST_MS); assert.deepEqual(log, ['A', 'B']);
    pass(60000); assert.deepEqual(log, ['A', 'B', 'C', 'D', '-']); assert.equal(MOST_WAITING, 3);
});

test('a text goes ahead of a like, and the like comes back after it', () => {
    const { q, log, pass } = desk();
    q.add(like('A')); q.add(text('Mira')); assert.deepEqual(log, ['A likes you', 'Mira']);
    q.add({ app: 'buzz', kind: 'react', key: 'buzz|react', names: ['Z'], place: 'p1' }); q.add(text('Bo'));
    pass(60000); assert.deepEqual(log, ['A likes you', 'Mira', 'Bo', 'A likes you', 'Z reacted to your post', '-']);
});

test('likes come up together, at most once in ten minutes', () => {
    const { q, log, pass } = desk();
    assert.equal(q.add(like('A')), true); pass(STAY_MS);
    assert.equal(q.add(like('B')), false); pass(60000); assert.equal(q.add(like('C')), false);
    assert.deepEqual(log, ['A likes you', '-']);
    pass(LIKES_APART_MS); assert.equal(q.add(like('D')), true); assert.equal(log.at(-1), 'D, C and B like you');
});

test('what has been seen is not told of, and goes when it is opened', () => {
    const { q, log, pass } = desk(); let seen = true; const done = () => seen;
    assert.equal(q.add(text('Mira', 'x', { done })), false); assert.deepEqual(log, []);
    seen = false; q.add(text('Mira', 'x', { done })); q.add(text('Bo')); seen = true; q.check(); assert.deepEqual(log, ['Mira', 'Bo']);
    seen = false; q.add(text('Mira', 'x', { done })); seen = true; pass(60000); assert.deepEqual(log, ['Mira', 'Bo', '-'], 'nor when its turn comes');
});

test('it stays while it is held, and closing it brings the next', () => {
    const { q, log, pass } = desk();
    q.add(like('A')); q.hold(true); q.add(text('Mira')); pass(1e6); assert.deepEqual(log, ['A likes you'], 'nothing changes under the pointer');
    q.close(); assert.equal(log.at(-1), 'Mira'); pass(STAY_MS); assert.equal(log.at(-1), '-');
    q.add(text('A')); q.add(text('B')); q.clear(); assert.equal(log.at(-1), '-'); assert.equal(q.current(), null);
});

test('a match and then their words are one notification that says the words', () => {
    const m = mergeNotices({ kind: 'match', names: ['A'], text: '', count: 1 }, { kind: 'message', names: ['A'], text: 'Hi!', count: 1 });
    assert.equal(m.kind, 'message'); assert.equal(m.text, 'Hi!'); assert.deepEqual(m.names, ['A']);
});

test('when it sounds: switched on, not in quiet hours except an answer, and never a run of sounds', () => {
    const at = (x) => soundsNow({ on: true, now: 1e6, ...x });
    assert.equal(at({}), true); assert.equal(at({ on: false }), false); assert.equal(at({ quiet: true }), false); assert.equal(at({ quiet: true, answer: true }), true);
    assert.equal(at({ last: 1e6 - SOUND_APART_MS + 1 }), false); assert.equal(at({ last: 1e6 - SOUND_APART_MS }), true);
});

test('Buzz keeps what is new for the player, and an older store has nothing new', () => {
    assert.deepEqual(normalizeBuzz({}).fresh, {}); assert.deepEqual(normalizeBuzz({ fresh: { p1: 2, p2: 'x' } }).fresh, { p1: 2 });
});
