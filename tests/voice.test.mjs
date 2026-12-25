import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/cognition-store-core.js';
import { buildCognitionBlock, tokens, BOUNDARY_LINE } from '../src/cognition-recall-core.js';
import { buildVoiceBlock, createVoiceCache, voiceHeading, OWN_LINE } from '../src/cognition-voice-core.js';
import { normalizeInject, normalizeCognitionSettings, COGNITION_DEFAULTS, VOICE_PLACES } from '../src/cognition-settings-core.js';
import { busyWorld, roster, PLAYER, EVERYONE, SECRET_WORDS } from './fixtures/busy-world.mjs';

const sample = readFileSync(new URL('./fixtures/busy-block.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const inject = normalizeInject({ budgetTokens: 2000, sized: true });

test('the story\'s own block is the same as before, byte for byte', () => {
    const scene = [...EVERYONE.slice(0, 5), PLAYER];
    assert.equal(buildCognitionBlock(busyWorld(), roster, { scene, recentText: 'They spoke by the lake.', inject }).text, sample);
    assert.equal(buildCognitionBlock(busyWorld(), roster, { scene, recentText: 'They spoke by the lake.', inject, holders: null, heading: '', secrets: true }).text, sample);
});

test('one voice gets only what it knows, whoever else is there', () => {
    const s = busyWorld();
    for (const [i, id] of EVERYONE.entries()) {
        const out = buildVoiceBlock(s, roster, { voices: [id], present: [...EVERYONE, PLAYER], budget: 5000, recentText: 'the lake' });
        const mayKnow = new Set([SECRET_WORDS[id], SECRET_WORDS[EVERYONE[(i + EVERYONE.length - 1) % EVERYONE.length]]]);   // its own, and the one it was told
        for (const word of Object.values(SECRET_WORDS)) if (!mayKnow.has(word)) assert.ok(!out.text.includes(word), `${id} must not know of ${word}`);
        assert.ok(out.text.includes(SECRET_WORDS[id]), `${id} knows its own`);
        assert.equal(out.text.match(/^## /gm).length, 1, 'one section');
        assert.ok(out.text.startsWith(voiceHeading([roster.nameOf(id)])));
        assert.ok(out.text.endsWith(OWN_LINE));
        assert.equal(out.present.length, EVERYONE.length, 'the nine others and the player');
    }
});

test('several voices in one request: no secrets, no memory of one, and no promise only some know of', () => {
    const s = busyWorld();
    const voices = ['c_claude', 'c_dimitri', 'c_sothis'];
    const out = buildVoiceBlock(s, roster, { voices, present: [PLAYER], budget: 5000 });
    for (const word of Object.values(SECRET_WORDS)) assert.ok(!out.text.includes(word), word);
    assert.ok(!/Secret/.test(out.text));
    assert.ok(!out.text.includes('lost at sea'), 'a lie is a secret too');
    assert.ok(!out.text.includes('saddle'));
    assert.ok(out.text.includes('before the first snow'), 'what everyone knows stays');
    assert.ok(out.text.includes(BOUNDARY_LINE));
    assert.ok(!out.text.includes(OWN_LINE));
    assert.equal(out.text.match(/^## /gm).length, 3);
    // One person answering a request that voices others too is held to the same.
    assert.ok(!buildVoiceBlock(s, roster, { voices: ['c_claude'], present: [PLAYER], budget: 5000, group: true }).text.includes(SECRET_WORDS.c_claude));
});

test('the budget holds, in whole lines', () => {
    const s = busyWorld();
    const all = new Set(buildVoiceBlock(s, roster, { voices: EVERYONE.slice(0, 4), present: EVERYONE.concat(PLAYER), budget: 20000, group: false }).text.split('\n'));
    for (const voices of [['c_rhea'], EVERYONE.slice(0, 4)]) {
        for (const budget of [60, 100, 200, 300, 400, 600, 800, 1000]) {
            const out = buildVoiceBlock(s, roster, { voices, present: EVERYONE.concat(PLAYER), budget });
            assert.ok(tokens(out.text) <= budget, `${voices.length} voices at ${budget}: ${tokens(out.text)}`);
            assert.equal(out.tokens, tokens(out.text));
            for (const line of out.text.split('\n').filter(l => l.startsWith('- ') && l.includes('VIEW OF'))) assert.ok(all.has(line), `cut in the middle: ${line}`);
        }
    }
    // With nobody remembering anything, how they see each other is still held to the budget.
    s.memories = [];
    assert.ok(buildVoiceBlock(s, roster, { voices: ['c_rhea'], present: EVERYONE.concat(PLAYER), budget: 150 }).tokens <= 150);
});

test('several voices share the room for how they see the others', () => {
    const out = buildVoiceBlock(busyWorld(), roster, { voices: ['c_claude', 'c_alois', 'c_dimitri'], present: [...EVERYONE, PLAYER], budget: 600 });
    const counts = out.text.split('\n## ').slice(1).map(x => (x.match(/VIEW OF/g) || []).length);
    assert.equal(counts.length, 3);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, counts.join(', '));
});

test('the player is never a voice, and nobody known means no block', () => {
    const s = busyWorld();
    // The store takes no memory for the player; one kept under their persona card counts as theirs all the same.
    s.memories.push({ ...s.memories[0], id: 'mem_private', event_id: '', holder: PLAYER, title: 'Private', summary: 'Byleth kept the silver key.', importance: 99 });
    assert.equal(buildVoiceBlock(s, roster, { voices: [PLAYER], present: ['c_rhea'], budget: 500 }).text, '');
    assert.equal(buildVoiceBlock(s, roster, { voices: ['nobody'], budget: 500 }).text, '');
    assert.equal(buildVoiceBlock(null, roster, { voices: ['c_rhea'] }).text, '');
    assert.ok(!buildVoiceBlock(s, roster, { voices: ['c_rhea'], present: [PLAYER], budget: 5000 }).text.includes('silver key'));
    assert.equal(buildVoiceBlock(S.emptyStore(), roster, { voices: ['c_rhea'], present: [PLAYER], budget: 500 }).text, '', 'nothing known: no block at all');
});

test('a memory the request already shows is left out', () => {
    const s = busyWorld();
    S.addRecord(s, 'memory', { holder: 'c_rhea', title: 'Just now', summary: 'Rhea dropped a teacup.', importance: 95, source: { type: 'chat', messageId: 7, key: '7:0' } });
    const see = (recentIds) => buildVoiceBlock(s, roster, { voices: ['c_rhea'], present: [PLAYER], budget: 800, recentIds }).text.includes('teacup');
    assert.equal(see(null), true);
    assert.equal(see(new Set([7])), false);
});

test('the heading names one or several', () => {
    assert.equal(voiceHeading(['Mira']), '[WHAT MIRA REMEMBERS, AND HOW MIRA SEES THE OTHERS HERE]');
    assert.equal(voiceHeading(['Mira', 'Jon', 'Anders and Sons']), '[WHAT MIRA, JON AND ANDERS AND SONS REMEMBER, AND HOW EACH SEES THE OTHERS HERE]');
});

test('a block is built once for the same request, until Cognition changes or a minute passes', async () => {
    let time = 0;
    let rev = 0;
    let built = 0;
    const cache = createVoiceCache({ ttl: 60000, max: 2, now: () => time, revision: () => rev });
    const build = async () => `block ${++built}`;
    const two = await Promise.all([cache.get('a', build), cache.get('a', build)]);
    assert.deepEqual(two, ['block 1', 'block 1'], 'two asked for at once share one');
    time = 59999;
    assert.equal(await cache.get('a', build), 'block 1');
    time = 60000;
    assert.equal(await cache.get('a', build), 'block 2', 'a minute later');
    rev++;
    assert.equal(await cache.get('a', build), 'block 3', 'after a change');
    assert.equal(await cache.get('b', build), 'block 4', 'another request');
    await assert.rejects(cache.get('c', async () => { throw new Error('no answer'); }));
    assert.equal(await cache.get('c', build), 'block 5', 'a failed one is not kept');
    assert.equal(await cache.get('a', build), 'block 6', 'only the last few are kept');
});

test('the places\' settings are repaired', () => {
    const d = COGNITION_DEFAULTS.places;
    assert.deepEqual(normalizeCognitionSettings(undefined).places, d);
    assert.deepEqual(normalizeCognitionSettings({ places: 'x' }).places, d);
    const p = normalizeCognitionSettings({ places: { phone: { on: false, budget: '50', groupBudget: 'many' }, combat: { search: 1, budget: 99999 }, elsewhere: {} } }).places;
    assert.deepEqual(p.phone, { on: false, budget: 100, groupBudget: 1000, search: true });
    assert.deepEqual(p.combat, { on: true, budget: 8000, groupBudget: 600, search: true });
    assert.deepEqual(Object.keys(p), Object.keys(VOICE_PLACES));
});
