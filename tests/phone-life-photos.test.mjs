import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLife, normalizeLifeState, lifeLeft, lifeShot, lifeDrawPrompt, lifeBuzzRule, takePhotoTag, pictureFormat, LIFE_MODELS, LIFE_PAUSE_MS, LIFE_TEXT_PROMPT } from '../src/phone-life-photos-core.js';
import { postPrompt, parsePosts } from '../src/phone-buzz-core.js';

const NOW = Date.parse('2026-12-26T12:00:00Z');

test('settings: off at first, 30 a day, and only a model the subscription includes', () => {
    const d = normalizeLife();
    assert.equal(d.enabled, false); assert.equal(d.perDay, 30); assert.equal(d.model, 'z-image-turbo');
    assert.equal(normalizeLife({ model: 'some-paid-model' }).model, 'z-image-turbo');
    for (const [id] of LIFE_MODELS) assert.equal(normalizeLife({ model: id }).model, id);
    assert.equal(normalizeLife({ perDay: 999 }).perDay, 100); assert.equal(normalizeLife({ chance: '' }).chance, 25);
    assert.equal(normalizeLife({ style: '' }).style, '', 'an empty look stays empty');
});

test('the daily count starts again on a new day (UTC), stops at the limit, and waits after a failure', () => {
    const cfg = { enabled: true, perDay: 5 };
    assert.equal(lifeLeft(cfg, { day: '2026-12-26', count: 3 }, 'buzz', NOW), 2);
    assert.equal(lifeLeft(cfg, { day: '2026-12-26', count: 9 }, 'buzz', NOW), 0);
    assert.equal(lifeLeft(cfg, { day: '2026-12-25', count: 9 }, 'buzz', NOW), 5);
    assert.equal(lifeLeft({ ...cfg, texts: false }, {}, 'texts', NOW), 0);
    assert.equal(lifeLeft({ perDay: 5 }, {}, 'buzz', NOW), 0, 'off');
    assert.equal(lifeLeft(cfg, { failAt: NOW - 1000 }, 'buzz', NOW), 0);
    assert.equal(lifeLeft(cfg, { failAt: NOW - LIFE_PAUSE_MS }, 'buzz', NOW), 5);
    assert.equal(normalizeLifeState({ day: '2026-12-26', count: 'x' }, NOW).count, 0);
});

test('a picture of a person is refused; the drawing words ask for no people and stay within 1200 characters', () => {
    for (const s of ['a selfie by the river', 'a mirror pic', 'a photo of myself at dinner', '']) assert.equal(lifeShot(s), '', s);
    assert.equal(lifeShot('a stray cat [asleep]\n on a wall'), 'a stray cat asleep on a wall');
    const p = lifeDrawPrompt('a stray cat on a wall.', 'ink style.');
    assert.match(p, /ink style\. a stray cat on a wall\. No people/);
    const long = lifeDrawPrompt('x'.repeat(5000), 'y'.repeat(5000)); assert.ok(long.length <= 1200); assert.match(long, /No people, no faces/);
});

test('the photo tag is taken out of a post, also when it is not closed', () => {
    assert.deepEqual(takePhotoTag('Dinner! [photo: rice and honey]'), { text: 'Dinner!', shot: 'rice and honey' });
    assert.deepEqual(takePhotoTag('Dinner! [Photo : rice and'), { text: 'Dinner!', shot: 'rice and' });
    assert.deepEqual(takePhotoTag('Me [photo: a selfie]'), { text: 'Me', shot: '' });
    assert.deepEqual(takePhotoTag('No tag'), { text: 'No tag', shot: '' });
});

test('Buzz: the request offers photos only when some are left, and the answer gives what they show', () => {
    const posters = [{ name: 'Mira', card: '', story: '', pics: [{ text: 'a garden' }] }, { name: 'Dedue', card: '', story: '', pics: [] }];
    assert.ok(!postPrompt({ posters }).includes('[photo:'));
    assert.match(postPrompt({ posters, photos: 2 }), /Up to 2 of the posts.*\[photo:/s);
    assert.equal(lifeBuzzRule(0), '');
    const posts = parsePosts('@Mira: Look. [pic 1] [photo: a cat]\n@Dedue: The kettle broke. [photo: a cracked kettle on a stove]\n> @Mira: Oh no [photo: x]', ['Mira', 'Dedue'], { picCount: (n) => (n === 'Mira' ? 1 : 0) });
    assert.deepEqual(posts.map(p => [p.text, p.pic, p.shot]), [['Look.', 0, ''], ['The kettle broke.', -1, 'a cracked kettle on a stove']]);
    assert.equal(posts[1].replies[0].text, 'Oh no');
});

test('texts: the prompt speaks to the person themselves; a file gets its right ending', () => {
    assert.match(LIFE_TEXT_PROMPT, /\[sent a photo:/); assert.ok(!/\btheir\b|\bthey\b/.test(LIFE_TEXT_PROMPT));
    assert.deepEqual(['iVBORw', 'UklGRa', '/9j/4A'].map(pictureFormat), ['png', 'webp', 'jpg']);
});
