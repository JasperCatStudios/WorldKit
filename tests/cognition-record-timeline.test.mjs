import test from 'node:test';
import assert from 'node:assert/strict';
import {
    addPart, addFold, messageKey, soFarText, timelineEntries, timelineEntry, placeLine, whoLine, dateLine, foldLines, foldScenes, dropOldShorts, oldShorts,
    readSceneLines, buildSceneFoldPrompt, lineWords, nextRun, standing, normalizeSoFar, SOFAR_HEADING,
} from '../src/cognition-sofar-core.js';
import { normalizeSoFarSettings } from '../src/cognition-settings-core.js';
import { withoutThoughts, spokenText, thoughtsIn, wasSaid, dropThoughtQuotes } from '../src/spoken-core.js';
import { keptQuotes, LIGHT_SYSTEM } from '../src/cognition-extract-core.js';
import { buildStoryRecord, saidLine } from '../src/cognition-story-core.js';
import { emptyStore, addRecord, makeRoster } from '../src/cognition-store-core.js';
import { heardIn } from '../src/cognition-scenes-core.js';

const chatOf = (n) => Array.from({ length: n }, (_, i) => ({ name: i % 2 ? 'Reina' : 'Narrator', is_user: Boolean(i % 2), send_date: `d${i}`, mes: `m${i}` }));
function record(runs) {
    const chat = chatOf(60);
    const s = { parts: [] };
    for (const [a, b, text] of runs) {
        const ids = [];
        for (let i = a; i <= b; i++) ids.push(i);
        addPart(s, { ids, keys: ids.map(i => messageKey(chat[i])), date: `Wednesday, September ${20 + Math.floor(a / 10)}, 2012`, text });
    }
    return s;
}
const SCENES = [
    [0, 4, 'Byakuya Kuchiki wounded Ichigo Kurosaki and took Rukia. Reina Valdez blocked Byakuya and Renji with her cards.'],
    [5, 9, 'Kisuke Urahara healed Ichigo. Ichigo now owes Reina ramen and a movie for saving him.'],
    [10, 14, 'Reina carried Ichigo home. Ichigo woke without his powers.'],
    [15, 19, 'Urahara said Rukia dies in a month and offered Ichigo three days of training.'],
    [20, 24, 'Training began at the Urahara Shop under Yoruichi.'],
];

/* ---- the timeline ---------------------------------------------------------------------- */

test('each entry says when, where, who and what happened, in that order', () => {
    const s = record(SCENES.slice(0, 1));
    const e = timelineEntries(s)[0];
    const text = timelineEntry(e, { dates: ['Wednesday, September 20, 2012', 'Wednesday, September 20, 2012'], places: ['Karakura Town - West District Street', 'Karakura Town - Residential Street'], people: ['Byakuya', 'Ichigo', 'Reina'] });
    assert.equal(text, [
        '• Date: Wednesday, September 20, 2012',
        '  Location: Karakura Town (West District Street, then Residential Street)',
        '  Who: Byakuya, Ichigo, Reina',
        `  What happened: ${SCENES[0][2]}`,
    ].join('\n'));
    assert.equal(timelineEntry(e).split('\n')[0], '• Date: Wednesday, September 20, 2012', 'without what the chat says, the date kept with the scene');
    assert.match(timelineEntry({ text: 'It rained.' }), /^• What happened: It rained\.$/, 'a line with nothing to say is left out');
});

test('places are told short, people once each, days as a span', () => {
    assert.equal(placeLine(['Seireitei - Gate', 'Rukongai - Road', 'Sokyoku Hill - Top', 'Dangai - Corridor', 'Karakura Town - Shop', 'Hueco Mundo - Sand']), 'Seireitei, then Rukongai, then Sokyoku Hill, then Dangai, and 2 more places');
    assert.equal(placeLine(['Urahara Shop', 'Urahara Shop']), 'Urahara Shop');
    assert.equal(placeLine([]), '');
    assert.equal(whoLine(['Reina', 'Ichigo', 'Reina']), 'Reina, Ichigo');
    assert.match(whoLine(Array.from({ length: 13 }, (_, i) => `P${i}`)), /P9 and 3 more$/);
    assert.equal(dateLine('Monday', 'Tuesday'), 'Monday to Tuesday');
    assert.equal(dateLine('Monday', 'Monday'), 'Monday');
});

test('a short version written one line per scene keeps an entry for each scene; full sends every scene in its own words', () => {
    const s = record(SCENES);
    const group = s.parts.slice(0, 3);
    const fold = addFold(s, group, 'Byakuya took Rukia; Reina held him off.\nUrahara healed Ichigo, who owes Reina ramen.\nIchigo woke at Reina\'s without his powers.', group.map(p => [p.id]));
    assert.equal(foldLines(fold).length, 3);
    const short = timelineEntries(s);
    assert.equal(short.length, 5, 'three scene lines and the two newest scenes in full');
    assert.equal(short[1].text, 'Urahara healed Ichigo, who owes Reina ramen.');
    assert.deepEqual(short[1].ids, group[1].ids, 'each line tells the messages of its own scene');
    assert.match(short[1].told, /ramen and a movie/, 'who was there is found in the full words');
    const full = timelineEntries(s, { full: true });
    assert.equal(full.length, 5);
    assert.equal(full[1].text, SCENES[1][2]);
    const text = soFarText(s);
    assert.ok(text.startsWith(SOFAR_HEADING));
    assert.equal(text.split('\n\n').length, 6, 'the heading, then an entry per scene with an empty line between');
    // The record kept with the chat keeps which scenes each line tells.
    const again = normalizeSoFar(JSON.parse(JSON.stringify(s)));
    assert.equal(timelineEntries(again).length, 5);
});

test('a day line stands for all the scenes of that day', () => {
    const s = record(SCENES);
    const group = s.parts.slice(0, 3);
    addFold(s, group, 'Wednesday: Byakuya took Rukia, Urahara healed Ichigo and Ichigo woke without his powers.', [group.map(p => p.id)]);
    const e = timelineEntries(s)[0];
    assert.equal(e.from, 0);
    assert.equal(e.to, 14);
    assert.match(e.told, /owes Reina ramen/);
});

test('a short version whose lines no longer match is sent as one entry, and old ones are set aside to be written again', () => {
    const s = record(SCENES);
    const group = s.parts.slice(0, 3);
    const lined = addFold(s, group, 'One.\nTwo.\nThree.', group.map(p => [p.id]));
    lined.text = 'One and two.\nThree.';
    assert.equal(foldLines(lined), null);
    assert.equal(timelineEntries(s).length, 3, 'one entry for it, and the two newest scenes');
    // From before scenes had lines: set aside, so the scenes are sent until one is written line by line.
    const old = record(SCENES);
    const f = addFold(old, old.parts.slice(0, 3), 'All three in one block.');
    const kept = record(SCENES);
    const h = addFold(kept, kept.parts.slice(0, 3), 'Written by hand.');
    h.hand = true;
    assert.deepEqual(oldShorts(old).map(p => p.id), [f.id]);
    assert.equal(dropOldShorts(old), 1);
    assert.equal(standing(old).length, 5);
    assert.equal(dropOldShorts(kept), 0, 'one written by hand stays');
});

test('the request for scene lines numbers the scenes, and the reply must give one line each, in order', () => {
    const scenes = [{ label: 'Wednesday, Karakura Town', text: SCENES[0][2] }, { text: SCENES[1][2] }];
    const p = buildSceneFoldPrompt({ player: 'Reina', scenes, words: 30 });
    assert.match(p.user, /SCENE 1 \(Wednesday, Karakura Town\):\nByakuya/);
    assert.match(p.user, /SCENE 2:\nKisuke/);
    assert.match(p.system, /at most 30 words/);
    assert.match(p.system, /"1\. \.\.\."/);
    const good = readSceneLines('Here are the lines:\n1. Byakuya took Rukia and Reina held him off.\n2. Urahara healed Ichigo, who owes Reina\nramen and a movie.', 2);
    assert.equal(good.why, '');
    assert.deepEqual(good.lines.map(l => l.nums), [[1], [2]]);
    assert.equal(good.text, 'Byakuya took Rukia and Reina held him off.\nUrahara healed Ichigo, who owes Reina ramen and a movie.');
    assert.match(readSceneLines('1. Byakuya took Rukia away.', 2).why, /one line for each scene/);
    assert.match(readSceneLines('2. Byakuya took Rukia away.\n1. Urahara healed Ichigo well.', 2).why, /in order/);
    assert.match(readSceneLines('1+2. Byakuya took Rukia and Urahara healed Ichigo.', 2).why, /joined/);
    assert.equal(readSceneLines('1+2. Byakuya took Rukia and Urahara healed Ichigo.', 2, { join: true }).why, '');
    assert.match(readSceneLines('<think>hm', 2).why, /thinking/);
});

test('a scene line is about a quarter of its scene, a day line half of its lines', () => {
    const long = [{ text: 'word '.repeat(160) }];
    assert.equal(lineWords(long, 1), 40);
    assert.equal(lineWords([{ text: 'word '.repeat(20) }], 1), 18);
    assert.equal(lineWords([{ text: 'word '.repeat(120) }], 2), 60);
});

/* ---- how much stays whole ------------------------------------------------------------- */

test('the newest messages kept whole can be counted in messages', () => {
    const m = Array.from({ length: 40 }, (_, id) => ({ id, tokens: 100 }));
    const run = nextRun(m, new Set(), { keepMessages: 25, partTokens: 100000 });
    assert.deepEqual(run, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'twelve of the fifteen before the newest twenty five make a scene');
    assert.equal(nextRun(m, new Set(), { keepMessages: 35, partTokens: 100000 }), null, 'five are not enough for a scene');
    const hidden = m.map(x => ({ ...x, hidden: x.id >= 20 && x.id < 30 }));
    assert.equal(nextRun(hidden, new Set(), { keepMessages: 25, partTokens: 100000 }), null, 'hidden messages do not count among those kept whole');
});

test('the new settings have safe defaults and keep what they are given', () => {
    const d = normalizeSoFarSettings({});
    assert.deepEqual([d.keepBy, d.keepMessages, d.where, d.version, d.hide, d.role], ['tokens', 40, 'start', 'short', false, 'system']);
    const s = normalizeSoFarSettings({ keepBy: 'messages', keepMessages: 2, where: 'macro', version: 'full', hide: true, depth: 7, role: 'user' });
    assert.deepEqual([s.keepBy, s.keepMessages, s.where, s.version, s.hide, s.depth, s.role], ['messages', 4, 'macro', 'full', true, 7, 'user']);
    assert.equal(normalizeSoFarSettings({ where: 'elsewhere' }).where, 'start');
});

/* ---- said, never thought ------------------------------------------------------------- */

const MESSAGE = [
    '⟦Reina Valdez⟧ (Every one of you is going to pay for this.)',
    '⟦Reina Valdez⟧ [steady] "Ramen and a movie. With interest."',
    '⟦Ichigo Kurosaki⟧ [shout] (muffled through the curtain) "Somebody drag her back inside."',
    'Ichigo looked at her. *Maybe this time she means it.*',
    '`Reina: So tell me what you need exactly, viejo.`',
].join('\n\n');

test('a thought next to dialogue is never a quote', () => {
    assert.deepEqual(thoughtsIn(MESSAGE), ['Every one of you is going to pay for this.', 'Maybe this time she means it.']);
    assert.doesNotMatch(withoutThoughts(MESSAGE), /pay for this|means it/);
    const said = spokenText(MESSAGE);
    assert.match(said, /Ramen and a movie/);
    assert.match(said, /drag her back inside/, 'a stage note before the words does not make them a thought');
    assert.match(said, /what you need exactly/, 'a text sent on a phone is said');
    assert.equal(wasSaid('Every one of you is going to pay for this.', MESSAGE), false);
    assert.equal(wasSaid('Ramen and a movie. With interest.', MESSAGE), true);
    assert.equal(wasSaid('a thought with no marks at all', 'a thought with no marks at all'), true, 'a chat without quotation marks has its whole text');
    const table = { real: (x) => x };
    const roster = { nameOf: (id) => id };
    const kept = keptQuotes([{ speaker: 'Reina', text: 'Every one of you is going to pay for this.' }, { speaker: 'Reina', text: 'Ramen and a movie. With interest.' }], table, roster, MESSAGE);
    assert.deepEqual(kept.map(q => q.text), ['Ramen and a movie. With interest.']);
    assert.match(LIGHT_SYSTEM, /never a quote/);
});

test('thoughts kept as quotes before are taken out once, and the rest stays', () => {
    const store = emptyStore();
    const source = { type: 'chat', messageId: 0, swipeId: 0, key: '0:0', sendDate: 'd0' };
    addRecord(store, 'event', { kind: 'event', summary: 'Reina vowed revenge', participants: ['r'], quotes: [{ speaker: 'Reina', text: 'Every one of you is going to pay for this.' }, { speaker: 'Reina', text: 'Ramen and a movie. With interest.' }], source }, { now: 1 });
    addRecord(store, 'memory', { holder: 'i', title: 'Somewhere else', summary: 'Ichigo remembers', quotes: [{ speaker: 'Ichigo', text: 'Words from an earlier message.' }], source }, { now: 1 });
    assert.equal(dropThoughtQuotes(store, (id) => (id === 0 ? MESSAGE : null)), 1);
    assert.deepEqual(store.events[0].quotes.map(q => q.text), ['Ramen and a movie. With interest.']);
    assert.equal(store.memories[0].quotes.length, 1, 'words this message does not hold are left alone');
});

test('the record of events tells what was said with the events that fit the newest message', () => {
    assert.equal(saidLine([{ speaker: 'Ichigo', text: 'I will do it.' }]), 'Ichigo said: "I will do it."');
    assert.equal(saidLine([]), '');
    const A = '11111111-1111-1111-1111-111111111111';
    const roster = makeRoster([{ id: A, name: 'Ichigo' }], { id: 'player:me', name: 'Reina' });
    const s = emptyStore();
    addRecord(s, 'event', { kind: 'event', summary: 'Ichigo chose to rescue Rukia', participants: [A, 'player:me'], date: 'Thursday', quotes: [{ speaker: 'Ichigo', text: 'She does not deserve to die for saving my family.' }], source: { type: 'chat', messageId: 3, swipeId: 0, key: '3:0', sendDate: 'd3' } }, { now: 1 });
    const r = buildStoryRecord(s, roster, { scene: [A, 'player:me'], newest: 'Will Ichigo rescue Rukia?', budget: 400 });
    assert.match(r.text, /Ichigo chose to rescue Rukia\. Ichigo said: "She does not deserve to die for saving my family\." \(everyone here knows\)/);
});

test('a mind hears only what it was there for, and never what it slept through or was kept out of', () => {
    const ev = (id, extra) => ({ id, kind: 'event', story_order: id.length, quotes: [], narrative: '', participants: [], witnesses: [], unaware: [], ...extra });
    const scene = {
        events: [
            ev('a', { participants: ['reina', 'ichigo'], quotes: [{ speaker: 'Ichigo', text: 'Ramen and a movie, fine.' }], narrative: 'Ichigo owes Reina ramen.' }),
            ev('bb', { participants: ['ichigo'], unaware: ['reina'], quotes: [{ speaker: 'Ichigo', text: 'Sorry for this.' }], narrative: 'Ichigo kissed the sleeping Reina.' }),
            ev('ccc', { participants: ['urahara'], secret: { owners: ['urahara'] }, quotes: [{ speaker: 'Urahara', text: 'The deck remembers.' }] }),
            ev('dddd', { participants: ['urahara'], witnesses: [{ id: 'reina', part: 'the end' }], quotes: [{ speaker: 'Urahara', text: 'One month, no more.' }] }),
        ],
        entries: [{ kind: 'memory', who: 'reina', r: { quotes: [{ speaker: 'Reina', text: 'With interest.' }] } }],
    };
    const reina = heardIn(scene, 'reina');
    assert.deepEqual(reina.said.map(q => q.text), ['Ramen and a movie, fine.', 'One month, no more.', 'With interest.']);
    assert.deepEqual(reina.notes, ['Ichigo owes Reina ramen.']);
    assert.deepEqual(heardIn(scene, 'urahara').said.map(q => q.text), ['The deck remembers.', 'One month, no more.']);
    assert.equal(heardIn(scene).said.length, 5, 'with nobody picked, everything said');
});

/* ---- clearing scenes from one person's mind ------------------------------------------------- */

import { forgetParts, forgetSceneParts, forgetInWords } from '../src/cognition-scene-delete-core.js';
import { layOut } from '../src/cognition-scenes-core.js';

test('clearing a scene from one mind takes only that person\'s memories, knowledge and moments; the story record is not touched', () => {
    const store = emptyStore();
    const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, key: `${n}:0`, sendDate: `d${n}` });
    const mill = addRecord(store, 'event', { kind: 'event', summary: 'Oswin and Maribel mended the wheel', participants: ['osw', 'mar'], place: 'The Old Mill', date: 'May 2', source: src(1) }, { now: 1 });
    addRecord(store, 'knowledge', { holder: 'osw', event_id: mill.id, method: 'participant', source: src(1) }, { now: 1 });
    addRecord(store, 'knowledge', { holder: 'mar', event_id: mill.id, method: 'participant', source: src(1) }, { now: 1 });
    addRecord(store, 'memory', { holder: 'osw', title: 'The wheel', summary: 'Oswin was proud', event_id: mill.id, source: src(1) }, { now: 1 });
    addRecord(store, 'memory', { holder: 'mar', title: 'The wheel too', summary: 'Maribel was tired', event_id: mill.id, source: src(1) }, { now: 1 });
    addRecord(store, 'moment', { from: 'osw', to: 'mar', text: 'Oswin thanked Maribel', event_id: mill.id, source: src(1) }, { now: 1 });
    addRecord(store, 'event', { kind: 'event', summary: 'They ate at the inn', participants: ['osw', 'mar'], place: 'The Inn', date: 'May 3', source: src(2) }, { now: 1 });
    addRecord(store, 'memory', { holder: 'osw', title: 'Supper', summary: 'Oswin ate well', place: 'The Inn', date: 'May 3', source: src(2) }, { now: 1 });
    store.soFar = { parts: record(SCENES.slice(0, 1)).parts };
    const laid = layOut(store);
    const millScene = [...laid.scenes.values()].find(x => x.name === 'The Old Mill');
    const p = forgetParts([millScene], 'osw');
    assert.deepEqual([p.memories, p.knowledge, p.moments, p.total], [1, 1, 1, 3]);
    assert.equal(forgetInWords(p), '1 memory, 1 thing known and 1 moment');
    assert.equal(forgetSceneParts(store, p.ids), 3);
    assert.deepEqual(store.memories.map(m => m.title), ['The wheel too', 'Supper'], 'Maribel keeps hers, and Oswin keeps the inn');
    assert.deepEqual(store.knowledge.map(k => k.holder), ['mar']);
    assert.equal(store.moments.length, 0);
    assert.equal(store.events.length, 2, 'what happened stays for everyone else');
    assert.equal(store.soFar.parts.length, 1, 'the story record keeps the scene');
    const all = forgetParts([...layOut(store).scenes.values()], 'osw');
    assert.equal(all.total, 1, 'every scene: the one left is the inn');
});

test('minds are on by default and can be switched off on their own, with the story record kept', async () => {
    const { normalizeCognitionSettings } = await import('../src/cognition-settings-core.js');
    assert.equal(normalizeCognitionSettings({}).minds, true);
    const off = normalizeCognitionSettings({ minds: false, soFar: { on: true } });
    assert.deepEqual([off.enabled, off.minds, off.soFar.on], [true, false, true]);
});
