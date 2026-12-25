import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../src/cognition-deaths-core.js';
import { emptyStore, normalizeStore, makeRoster, addRecord, noteAdded, beginRead, revertRead, undoOne, readKey, applyCaps } from '../src/cognition-store-core.js';
import { castTable, buildLightPrompt } from '../src/cognition-extract-core.js';
import { buildBatchPrompt } from '../src/cognition-reread-core.js';
import { buildCognitionBlock } from '../src/cognition-recall-core.js';
import { buildVoiceBlock } from '../src/cognition-voice-core.js';
import { cognitionBlockHtml } from '../src/cognition-section-core.js';
import { exportCognition, importCognition } from '../src/cognition-transfer-core.js';
import { COGNITION_DEFAULTS, normalizeCognitionSettings } from '../src/cognition-settings-core.js';
import { DEFAULT_REGEXES } from '../src/default-regexes.js';

const roster = makeRoster([{ id: 'a', name: 'Jeralt', aliases: [{ pattern: 'Blade Breaker' }] }, { id: 'b', name: 'Monica' }, { id: 'c', name: 'Edelgard' }], { id: 'player:me', name: 'Byleth' });
const table = castTable(roster, ['a', 'b', 'player:me']);
const scene = { date: 'Friday, February 07, 1182', time: '07:24 AM', place: 'Chapel Ruins' };
const read = (store, answer, text, at = 3, extra = scene) => {
    const r = beginRead(store, { key: readKey(at, 0), pass: 'light', messageId: at, swipeId: 0, sendDate: `d${at}` });
    return D.applyDeathPass(store, answer, { table, roster, read: r, source: { type: 'chat', messageId: at, swipeId: 0 }, scene: extra, text, add: addRecord, note: noteAdded });
};
const ref = (id) => table.lines().find(l => l.includes(id)).match(/^\W*(\w+)/)[1];

test('while everybody is alive there is nothing: no lines, no block, no DEAD list', () => {
    const store = emptyStore();
    assert.deepEqual(D.deadNow(store), []);
    assert.deepEqual(D.deathLines(store), []);
    read(store, { deaths: [], returned: [{ who: 'Jeralt' }] }, 'Jeralt laughs.');
    assert.equal(store.deaths.length, 0);
    const p = buildLightPrompt({ table, message: 'x', deaths: { dead: [] } });
    assert.match(p.system, /"deaths"/);
    assert.doesNotMatch(p.system + p.user, /DEAD SO FAR|"returned"/);
    assert.doesNotMatch(buildLightPrompt({ table, message: 'x' }).system, /"deaths"/);
});

test('a death in a reply keeps how, the date, the time and the place, and goes with the message', () => {
    const store = emptyStore();
    const out = read(store, { deaths: [{ who: ref('Jeralt'), how: 'stabbed by Monica' }] }, 'Monica stabs Jeralt.');
    assert.equal(out.added.length, 1);
    const [d] = D.deadNow(store);
    assert.deepEqual([d.who, d.how, d.date, d.time, d.place], ['Jeralt', 'stabbed by Monica', scene.date, scene.time, scene.place]);
    assert.equal(D.deathLine(d), 'Jeralt died: stabbed by Monica. Chapel Ruins, Friday, February 07, 1182, 07:24 AM');
    read(store, { deaths: [{ who: 'Blade Breaker', how: 'again' }] }, 'Blade Breaker is dead.', 4);
    assert.equal(store.deaths.length, 1, 'one death a person');
    revertRead(store, readKey(3, 0), 'light');
    assert.deepEqual(D.deadNow(store), []);
});

test('without a scene header the blanks are left out; the device clock is never the story', () => {
    const store = emptyStore();
    read(store, { deaths: [{ who: 'Jeralt' }] }, 'Jeralt dies.', 3, D.sceneOf({ source: 'device', dateText: 'Today', timeText: '10:00', place: 'Home' }));
    assert.equal(D.deathLine(D.deadNow(store)[0]), 'Jeralt died');
    assert.deepEqual(D.sceneOf({ source: 'header', dateText: 'D', timeText: 'T', place: '' }), { date: 'D', time: 'T', place: '' });
});

test('people with no card count by name, nameless ones and names that were not read do not', () => {
    const store = emptyStore();
    read(store, { deaths: [{ who: 'Captain Holst' }, { who: 'a guard' }, { who: 'two soldiers' }, { who: 'C9' }, { who: 'Solon' }] }, 'Captain Holst and a guard fall.');
    assert.deepEqual(store.deaths.map(d => d.who), ['Captain Holst']);
});

test('the player can die, and a family death counts when a model puts it there', () => {
    const store = emptyStore();
    read(store, { deaths: [{ who: ref('Byleth') }], family: [{ type: 'death', who: 'Monica' }] }, 'Byleth and Monica die.');
    assert.deepEqual(store.deaths.map(d => d.who).sort(), ['Byleth', 'Monica']);
});

test('somebody who lives after all: only from the list, undone with its message, and they can die again', () => {
    const store = emptyStore();
    read(store, { deaths: [{ who: 'Jeralt' }] }, 'Jeralt dies.', 3);
    const p = buildLightPrompt({ table, message: 'x', deaths: { dead: D.deadNow(store).map(d => d.who) } });
    assert.match(p.user, /### DEAD SO FAR\nJeralt/);
    assert.match(p.system, /"returned"/);
    read(store, { returned: [{ who: 'Jeralt', how: 'it was a double' }] }, 'Jeralt walks in.', 5);
    assert.deepEqual(D.deadNow(store), []);
    assert.equal(D.backNow(store).length, 1);
    revertRead(store, readKey(5, 0), 'light');
    assert.equal(D.deadNow(store).length, 1);
    read(store, { returned: [{ who: 'Jeralt' }] }, 'Jeralt walks in.', 6);
    read(store, { deaths: [{ who: 'Jeralt' }] }, 'Jeralt dies.', 7);
    assert.equal(D.deadNow(store).length, 1);
    assert.equal(store.deaths.length, 3);
});

test('the shape of the reading stays valid JSON with everything on, for one message and for a batch', () => {
    const opts = { kin: { circles: ['A', 'B'], reputation: true }, loops: { lines: [] }, deaths: { dead: ['Jeralt'] } };
    for (const sys of [buildLightPrompt({ table, message: 'x', ...opts }).system, buildBatchPrompt({ table, items: [{ n: 1, speaker: 'a', text: 'b' }], ...opts }).system]) {
        const shape = JSON.parse(sys.slice(sys.lastIndexOf('Shape:') + 6));
        for (const k of ['events', 'family', 'standing', 'reputation', 'deaths', 'returned']) assert.ok(Array.isArray(shape[k]), k);
        assert.doesNotMatch(sys, /"death" \(who died\)/);
    }
});

test('fights and missions: their own words, and a removed fight takes its deaths along', () => {
    const store = emptyStore();
    addRecord(store, 'death', { who: 'Monica', by: 'battle', fight: 'f1', from: 'in the fight against Byleth', ...scene });
    addRecord(store, 'death', { who: 'Jeralt', by: 'mission', from: 'Hollow Nest' });
    assert.match(D.deathLine(store.deaths[0]), /^Monica died: in the fight against Byleth\. Chapel Ruins/);
    assert.equal(D.deathLine(store.deaths[1]), 'Jeralt died: on the mission Hollow Nest');
    assert.equal(D.dropFightDeaths(store, 'f1'), 1);
    assert.deepEqual(D.deadNow(store).map(d => d.who), ['Jeralt']);
});

test('the story and a voice hear who died, named lately first, and never past their budget', () => {
    const store = emptyStore();
    addRecord(store, 'memory', { holder: 'c', title: 'A walk', summary: 'Edelgard walked with Byleth.', importance: 60 });
    for (const who of ['Jeralt', 'Monica', 'Captain Holst']) addRecord(store, 'death', { who });
    const deaths = D.deathLines(store, { most: 2, said: (n) => n === 'Jeralt' });
    assert.deepEqual(deaths, ['Jeralt died.', 'Captain Holst died.']);
    const inject = { budgetTokens: 1200, perCharacter: 4 };
    const block = buildCognitionBlock(store, roster, { scene: ['c'], inject, deaths });
    assert.match(block.text, /Died in this story[^\n]*\n- Jeralt died\.\n- Captain Holst died\./);
    assert.doesNotMatch(buildCognitionBlock(store, roster, { scene: ['c'], inject }).text, /Died in this story/);
    const voice = buildVoiceBlock(store, roster, { voices: ['c'], deaths, budget: 200 });
    assert.match(voice.text, /Jeralt died/);
    assert.ok(voice.tokens <= 200);
    assert.ok(buildVoiceBlock(store, roster, { voices: ['c'], deaths, budget: 40 }).tokens <= 40);
});

test('it is kept through saving and a file, once', () => {
    const store = emptyStore();
    addRecord(store, 'death', { who: 'Jeralt', how: 'stabbed', ...scene, by: 'battle', fight: 'f1' });
    const again = normalizeStore(JSON.parse(JSON.stringify(store)));
    assert.equal(again.deaths[0].place, 'Chapel Ruins');
    applyCaps(again);
    assert.equal(again.deaths.length, 1);
    const file = JSON.parse(JSON.stringify(exportCognition(store, roster)));
    const into = emptyStore();
    assert.equal(importCognition(into, file, roster).added.death, 1);
    assert.equal(into.deaths[0].fight, '');
    importCognition(into, file, roster);
    assert.equal(into.deaths.length, 1, 'a second import adds nothing');
    undoOne(into, 'death', into.deaths[0].id);
    assert.deepEqual(D.deadNow(into), []);
});

test('a death an earlier version kept for the family tree still counts', () => {
    const store = emptyStore();
    addRecord(store, 'kinChange', { op: 'death', who: 'Jeralt' });
    assert.deepEqual(D.deadNow(store).map(d => [d.who, d.kin]), [['Jeralt', true]]);
});

test('the default look dresses the group', () => {
    const { html } = cognitionBlockHtml([{ title: 'Died in this story', kind: 'death', rows: [{ who: 'Jeralt', text: 'stabbed. Chapel Ruins' }] }]);
    let out = html;
    for (const r of DEFAULT_REGEXES.cognition) { const m = r.find.match(/^\/([\s\S]*)\/(\w*)$/); out = out.replace(new RegExp(m[1], m[2]), r.replace); }
    assert.doesNotMatch(out, /COGGROUP|COGROW/);
    assert.match(out, /#f38ba8/);
});

test('no default is lost when the settings are repaired, and Who died is on until switched off', () => {
    assert.deepEqual(Object.keys(COGNITION_DEFAULTS).filter(k => !(k in normalizeCognitionSettings({}))), []);
    assert.equal(normalizeCognitionSettings({}).deaths, true);
    assert.equal(normalizeCognitionSettings({ deaths: false }).deaths, false);
});

test('looking up who died never replaces the store: a reading calls it while it holds the store', () => {
    for (const [file, name] of [['cognition-kin.js', 'chatWorld'], ['cognition-deaths.js', 'chatDeaths']]) {
        const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
        const body = text.slice(text.indexOf(`export function ${name}(`)).split(/\n}\r?\n/)[0];
        assert.match(body, /liveDeaths\(\)/, name);
        assert.doesNotMatch(body, /cognitionStore\(/, name);
    }
});
