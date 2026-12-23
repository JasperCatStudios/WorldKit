import test from 'node:test';
import assert from 'node:assert/strict';
import { chatterboxTable, CHATTERBOX_TONES, DEFAULT_TONE_TAGS } from '../src/tts-text.js';
import { buildDeliveryPrompt } from '../src/delivery-core.js';
import { faceForReaction, readMovingPack, talkTime, MOVING_FORMAT } from '../src/moving-portrait-core.js';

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
