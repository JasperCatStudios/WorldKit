import test from 'node:test';
import assert from 'node:assert/strict';
import { chatterboxTable, CHATTERBOX_TONES, DEFAULT_TONE_TAGS } from '../src/tts-text.js';
import { buildDeliveryPrompt } from '../src/delivery-core.js';
import { faceForFeeling, faceForReaction, framePortrait, readMovingPack, talkTime, MOVING_FORMAT, MOVING_FORMAT_PICTURES } from '../src/moving-portrait-core.js';

test('Chatterbox is offered only the tags it acts on', () => {
    const table = chatterboxTable(DEFAULT_TONE_TAGS);
    for (const name of Object.keys(table)) assert.ok(CHATTERBOX_TONES.includes(name));
    for (const gone of ['sigh', 'curious', 'uncertain', 'flirtatious', 'amused', 'reverent']) assert.ok(!(gone in table), gone);
    assert.equal(Object.keys(table).length, CHATTERBOX_TONES.length);
    assert.ok(!('whisper' in chatterboxTable(DEFAULT_TONE_TAGS, new Set(['whisper']))), 'a tag made standalone is not offered');
    const prompt = buildDeliveryPrompt(table, {}, { inline: new Set() });
    assert.match(prompt, /  whisper:/);
    assert.doesNotMatch(prompt, /  (sigh|amused|reverent):/);
});

test('a reaction picks a face the portrait has', () => {
    assert.equal(faceForReaction('delighted', ['Neutral', 'Happy']), 'Happy');
    assert.equal(faceForReaction('displeased', ['Neutral', 'Angry']), 'Angry');
    assert.equal(faceForReaction('uneasy', ['Neutral']), 'Neutral');
    assert.equal(faceForReaction('', ['Calm']), 'Calm');
    assert.ok(talkTime('Hm.') >= 700 && talkTime('x'.repeat(900)) === 6000);
});

test('a moving portrait file is checked before it is used', () => {
    const pic = 'data:image/webp;base64,AAAA';
    const good = () => ({
        format: MOVING_FORMAT,
        rig: { size: 100, face: [1, 1, 9, 9], eyes: [1, 1, 9, 9], mouth: [1, 1, 9, 9], names: ['Neutral'], motion: { rise: 50, chest: [1, 1, 1], neck: [1, 1], nose: [1, 1, 1, 1], back: [1, 1, 1], hair: [1, 1], wisps: [] } },
        img: Object.fromEntries(['body', 'head', 'strands', 'face-Neutral', 'eyes-Neutral-1', 'eyes-Neutral-2', 'mouth-Neutral-1', 'mouth-Neutral-2'].map(k => [k, pic])),
    });
    assert.equal(readMovingPack(good()).rig.names[0], 'Neutral');
    assert.throws(() => readMovingPack({}), /not a WorldKit moving portrait/);
    const missing = good(); delete missing.img.head;
    assert.throws(() => readMovingPack(missing), /missing a picture/);
    const outside = good(); outside.img.head = 'https://example.com/a.png';
    assert.throws(() => readMovingPack(outside), /missing a picture/);
    const still = good(); delete still.rig.motion;
    assert.throws(() => readMovingPack(still), /how it moves/);
});

test('a moving portrait of whole pictures: neutral is enough, blinking and talking are optional', () => {
    const pic = 'data:image/webp;base64,AAAA';
    const good = () => ({ format: MOVING_FORMAT_PICTURES, rig: { width: 200, height: 300, head: [100, 20, 60], faces: { Neutral: { eyes: null, mouth: null } }, motion: { still: 300, chest: [100, 120, 30], neck: [100, 80, 110] } }, img: { 'face-Neutral': pic } });
    assert.deepEqual(readMovingPack(good()).rig.names, ['Neutral']);
    const blinks = good(); blinks.rig.faces.Neutral.eyes = [80, 40, 120, 60];
    assert.throws(() => readMovingPack(blinks), /missing a picture \(eyes-Neutral-1\)/);
    const outside = good(); outside.rig.faces.Neutral.mouth = [80, 40, 900, 60];
    assert.throws(() => readMovingPack(outside), /measurements/);
});

test('a frame is filled and comes closer to a small head', () => {
    const bust = { width: 1000, height: 1000, head: [460, 70, 430] }, figure = { width: 896, height: 1184, head: [450, 60, 150] };
    for (const rig of [bust, figure]) for (const [w, h] of [[226, 368], [226, 458], [154, 150], [70, 150]]) {
        const v = framePortrait(rig, w, h);
        assert.ok(v.x >= 0 && v.y >= 0 && v.x + v.w <= rig.width + 0.01 && v.y + v.h <= rig.height + 0.01, 'inside the picture');
        assert.ok(Math.abs(v.w / v.h - w / h) < 0.001, 'not stretched');
        assert.ok(v.y <= rig.head[1] && v.y + v.h >= rig.head[1] + rig.head[2], 'the whole head shows');
    }
    assert.ok(150 / framePortrait(figure, 154, 150).h > 0.4, 'close on a phone');
});

test('every expression has a face, and a portrait with few faces still answers', async () => {
    const { SPRITE_LABELS, normalizeSpriteSettings } = await import('../src/scene-sprites-core.js');
    const all = ['Neutral', 'Happy', 'Angry', 'Sad', 'Surprised', 'Blush'];
    const say = (l, names = all) => faceForFeeling(l, names);
    assert.deepEqual(['joy', 'anger', 'grief', 'fear', 'love', 'neutral', 'curiosity'].map(l => say(l)), ['Happy', 'Angry', 'Sad', 'Surprised', 'Blush', 'Neutral', 'Neutral']);
    for (const l of SPRITE_LABELS) { assert.ok(all.includes(say(l))); assert.equal(say(l, ['Neutral']), 'Neutral'); }
    assert.equal(say('love', ['Neutral', 'Happy']), 'Happy');
    assert.equal(say('smug', ['Neutral', 'Smug']), 'Smug', 'a custom expression with a face of that name');
    assert.equal(say('joy', ['Angry']), 'Angry');
    assert.equal(normalizeSpriteSettings({}).moving, true);
    assert.equal(normalizeSpriteSettings({ moving: false }).moving, false);
});
