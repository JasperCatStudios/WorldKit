import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeSoFar, standing, coveredIds, alignSoFar, nextRun, runsDue, nextFold, addPart, addFold, removePart, fixPart, undoFix, foldsOver, shortOver, originalsOf, messageKey, messagePrint, stampPrints, printsOf, editedSince, sentenceSpans, replaceSentence,
    readAccount, soFarText, detailsText, DETAILS_HEADING, accountSentences, sentenceHash, leaveOutCovered, buildPartPrompt, buildFoldPrompt, SOFAR_HEADING,
} from '../src/cognition-sofar-core.js';
import { wordScores, meaningSearches } from '../src/cognition-search-core.js';
import { normalizeStore } from '../src/cognition-store-core.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

const chatOf = (n, date = (i) => `d${i}`) => Array.from({ length: n }, (_, i) => ({ name: i % 2 ? 'Rose' : 'Narrator', is_user: Boolean(i % 2), send_date: date(i), mes: `m${i}` }));
const cover = (chat, runs) => { const s = { parts: [] }; for (const [a, b] of runs) { const ids = []; for (let i = a; i <= b; i++) ids.push(i); addPart(s, { ids, keys: ids.map(i => messageKey(chat[i])), date: `day ${a}`, text: `What happened from ${a} to ${b}. `.repeat(8).trim() }); } return s; };
const sized = (n, tokens = 1000) => Array.from({ length: n }, (_, id) => ({ id, tokens }));

test('the newest messages are never in a part, and a part waits until there is enough for one', () => {
    const opts = { keepTokens: 5000, partTokens: 4000 };
    assert.equal(nextRun(sized(8), new Set(), opts), null);
    assert.deepEqual(nextRun(sized(9), new Set(), opts), [0, 1, 2, 3]);
    assert.equal(runsDue(sized(17), new Set(), opts), 3);
    assert.equal(nextRun(sized(6, 90000), new Set(), opts).includes(2), false, 'the last four stay however long they are');
});

test('a gap before covered messages is written however small it is', () => {
    assert.deepEqual(nextRun(sized(20), new Set([0, 1, 4, 5, 6]), { keepTokens: 5000, partTokens: 4000 }), [2, 3]);
});

test('messages another extension hid are due right up to the newest, since nothing else sends them', () => {
    const m = sized(20).map((x, i) => ({ ...x, hidden: i < 14 }));
    const opts = { keepTokens: 9000, partTokens: 4000 };
    const have = new Set();
    for (let run = nextRun(m, have, opts); run; run = nextRun(m, have, opts)) run.forEach(id => have.add(id));
    assert.deepEqual([...have], Array.from({ length: 14 }, (_, i) => i));
});

test('one huge message still gets a part of its own', () => {
    const m = sized(12); m[0].tokens = 50000;
    assert.deepEqual(nextRun(m, new Set(), { keepTokens: 4000, partTokens: 4000 }), [0]);
});

test('folds take the oldest three, stand in for them, and give them back when removed', () => {
    const chat = chatOf(40);
    const s = cover(chat, [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    assert.equal(nextFold(s, 100000), null);
    const group = nextFold(s, 10);
    assert.deepEqual(group.map(p => p.from), [0, 5, 10]);
    const f = addFold(s, group, 'All of it in one.');
    assert.deepEqual(standing(s).map(p => [p.from, p.to]), [[0, 14], [15, 19], [20, 24]]);
    assert.equal(coveredIds(s).size, 25);
    assert.equal(nextFold(s, 10), null, 'the newest two parts are never folded');
    removePart(s, f.id);
    assert.equal(standing(s).length, 5);
});

test('removing a part takes the folds made from it', () => {
    const s = cover(chatOf(40), [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    addFold(s, nextFold(s, 10), 'All.');
    removePart(s, s.parts[1].id);
    assert.deepEqual(standing(s).map(p => p.from), [0, 10, 15, 20]);
});

test('parts follow their messages when an earlier one is deleted', () => {
    const chat = chatOf(30);
    const s = cover(chat, [[0, 9], [10, 19]]);
    chat.splice(3, 1);
    assert.equal(alignSoFar(s, chat), 0);
    assert.deepEqual(standing(s).map(p => [p.from, p.to]), [[0, 8], [9, 18]]);
    assert.equal(coveredIds(s).has(19), false);
});

test('a branch drops what had not happened yet, folds of it too', () => {
    const chat = chatOf(40);
    const s = cover(chat, [[0, 9], [10, 19], [20, 29], [30, 32], [33, 35]]);
    addFold(s, nextFold(s, 10), 'One to twenty nine.');
    const gone = alignSoFar(s, chat.slice(0, 29));
    assert.equal(gone, 4);
    assert.deepEqual(standing(s).map(p => [p.from, p.to]), [[0, 9], [10, 19]]);
});

test('messages with one date for all are told apart by their order', () => {
    const chat = chatOf(20, () => 'same');
    const s = cover(chat, [[0, 5], [6, 11]]);
    assert.equal(alignSoFar(s, chat), 0);
    assert.deepEqual(standing(s).map(p => [p.from, p.to]), [[0, 5], [6, 11]]);
});

test('only covered messages leave the prompt, and the chat itself is untouched', () => {
    const chat = chatOf(20);
    chat[2].is_system = true;
    const prompt = chat.filter(m => !m.is_system).map((m, index) => ({ ...m, mes: `${m.mes}!`, index }));
    assert.equal(leaveOutCovered(prompt, chat, new Set([0, 1, 2, 3, 4])), 4);
    assert.equal(prompt[0].send_date, 'd5');
    assert.equal(chat.length, 20);
    assert.equal(leaveOutCovered(prompt, chat, new Set()), 0);
});

test('a message that cannot be told from one still needed stays', () => {
    const chat = chatOf(20, () => 'same');
    const prompt = chat.map(m => ({ ...m }));
    assert.equal(leaveOutCovered(prompt, chat, new Set([0, 1, 2])), 0);
});

test('a reply that is no account is not kept', () => {
    const good = 'Rose walked to the river and met Ichigo there. '.repeat(4).trim();
    assert.equal(readAccount(`<think>hm</think>\n${good}`).text, good);
    assert.equal(readAccount(`## Record\n${good}`).text, good);
    assert.equal(readAccount('').text, '');
    assert.equal(readAccount('Sure.').text, '');
    assert.equal(readAccount(`I'm sorry, but ${good}`).text, '');
    assert.equal(readAccount(`<think>${good}`).text, '');
    assert.equal(readAccount(`${good} And then they`).text, good, 'cut off: the whole sentences count');
});

test('the text says it is for the narrator and is a timeline, one entry per scene', () => {
    const s = cover(chatOf(20), [[0, 4], [5, 9]]);
    s.parts[1].date = s.parts[0].date;
    const text = soFarText(s);
    assert.ok(text.startsWith(SOFAR_HEADING));
    assert.equal(text.split('• Date: day 0').length, 3, 'each scene has its own entry with its date');
    assert.match(text, /\n {2}What happened: What happened from 0 to 4\./);
    assert.equal(soFarText({ parts: [] }), '');
});

test('the requests carry the pages, the secrets and who knows them', () => {
    const p = buildPartPrompt({ player: 'Rose', messages: [{ speaker: 'Narrator', text: 'It rained.' }], secrets: ['Rose took the key (Rose)'] });
    assert.match(p.user, /It rained\./);
    assert.match(p.user, /Rose took the key \(Rose\)/);
    assert.match(p.system, /known only to/);
    assert.match(buildFoldPrompt({ player: 'Rose', parts: [{ text: 'A.', date: 'Monday' }, { text: 'B.' }] }).user, /PART 1 \(Monday\):\nA\.[\s\S]*PART 2:\nB\./);
});

test('it is kept with the chat, and garbage is not', () => {
    const s = cover(chatOf(20), [[0, 4]]);
    const again = normalizeStore(normalizeStore({ soFar: JSON.parse(JSON.stringify(s)) }));
    assert.deepEqual(again.soFar.parts, s.parts);
    assert.deepEqual(normalizeSoFar({ parts: [null, 5, { id: 'x' }, { id: 'f', of: ['gone'], text: 'words' }] }), { parts: [] });
    assert.deepEqual(normalizeStore({}).soFar, { parts: [] });
    fixPart(s, s.parts[0].id, 'Mine.');
    assert.equal(s.parts[0].hand, true);
});

test('it is off until asked for', () => {
    const d = normalizeCognitionSettings({}).soFar;
    assert.equal(d.on, false);
    assert.equal(d.leaveOut, true);
    assert.equal(normalizeCognitionSettings({ soFar: { on: true, keepTokens: 5 } }).soFar.keepTokens, 2000);
});

test('what folding left out comes back when the newest message touches on it, once', () => {
    const chat = chatOf(40);
    const s = cover(chat, [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    s.parts[0].text = 'Rukia sleeps in the closet at the clinic (known only to Rose, Rukia). It rained all night in Karakura.';
    s.parts[1].text = 'Renji paid with a strawberry candy. Uryu mended the fence.';
    s.parts[4].text = 'Rukia painted the closet door blue.';
    const ask = (q, budget = 500) => detailsText(s, { queries: [q], score: wordScores, budget });
    assert.equal(ask('Where does Rukia sleep, the closet?'), '', 'nothing is folded, so nothing was left out');
    const group = nextFold(s, 1);
    addFold(s, group, 'Much happened. Uryu mended the fence.');
    const out = ask('Does Rukia still sleep in that closet?');
    assert.ok(out.startsWith(DETAILS_HEADING));
    assert.match(out, /closet at the clinic \(known only to Rose, Rukia\)\./);
    assert.doesNotMatch(out, /painted|strawberry/);
    assert.equal(ask('Who mended the fence?'), '', 'the account still tells it');
    assert.equal(ask('Does Rukia still sleep in that closet?', 0), '');
    assert.equal(ask('Good morning.'), '');
});

test('details found by meaning need no shared word, and words fill what room is left', () => {
    const s = cover(chatOf(40), [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    s.parts[0].text = 'Rukia sleeps in the closet at the clinic. It rained all night in Karakura.';
    s.parts[1].text = 'Renji paid with a strawberry candy. Uryu mended the fence.';
    s.parts[4].text = 'Rukia painted the closet door blue.';
    addFold(s, nextFold(s, 1), 'Much happened. Uryu mended the fence.');
    const candy = sentenceHash('Renji paid with a strawberry candy.');
    const ask = (q, meaning, budget = 500) => detailsText(s, { queries: [q], score: wordScores, budget, meaning });
    assert.equal(ask('Which sweets did he hand me?', null), '', 'words alone miss it');
    assert.match(ask('Which sweets did he hand me?', [[candy]]), /strawberry candy/);
    const both = ask('Does Rukia still sleep in that closet?', [[candy]]);
    assert.match(both, /strawberry/);
    assert.match(both, /closet at the clinic/);
    assert.equal(ask('Which?', [[sentenceHash('Uryu mended the fence.')]]), '', 'the account still tells it');
    assert.equal(ask('Which?', [[sentenceHash('Rukia painted the closet door blue.'), 12345]]), '', 'a part sent as it is, and a sentence that is gone, are not details');
});

test('a sentence found by several searches comes before one found by a single search', () => {
    const s = cover(chatOf(40), [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    s.parts[0].text = 'Alpha went north to the old mill. Bravo stayed home with the lamp.';
    addFold(s, nextFold(s, 1), 'Much happened.');
    const [a, b] = ['Alpha went north to the old mill.', 'Bravo stayed home with the lamp.'].map(sentenceHash);
    const room = Math.ceil(DETAILS_HEADING.length / 4) + 18;
    const out = detailsText(s, { queries: [], score: wordScores, budget: room, meaning: [[a, b], [b]] });
    assert.match(out, /Bravo/);
    assert.doesNotMatch(out, /Alpha/);
});

test('the sentences to search are those of the written parts, never of a fold', () => {
    const s = cover(chatOf(40), [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]);
    addFold(s, nextFold(s, 1), 'A fold tells it again.');
    const list = accountSentences(s);
    assert.equal(list.some(d => d.text.includes('fold tells')), false);
    assert.equal(new Set(list.map(d => d.part)).size, 5);
});

test('a short message is one search by meaning, a long one is searched question by question', () => {
    assert.deepEqual(meaningSearches('Okay.'), []);
    assert.deepEqual(meaningSearches('Where does Rukia sleep?'), ['Where does Rukia sleep?']);
    const filler = 'She walks slowly along the river and looks at the lights. '.repeat(12);
    assert.deepEqual(meaningSearches(`${filler}"Who mended the old fence?" ${filler}"Renji paid with candy. Remember?" ${filler}`),
        ['"Renji paid with candy. Remember?"', '"Who mended the old fence?"']);
    assert.equal(meaningSearches(filler).length, 1);
});

const five = () => { const chat = chatOf(40); return { chat, s: cover(chat, [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24]]) }; };
const snap = (s) => JSON.parse(JSON.stringify(s.parts)).sort((a, b) => a.id.localeCompare(b.id));

test('a fix is what is sent: the fold told from the old words goes, and no detail brings them back', () => {
    const { s } = five();
    s.parts[1].text = 'Tobin gave the brass key to Mara at the mill. It rained.';
    const f = addFold(s, nextFold(s, 1), 'Tobin gave Mara a key.');
    const before = snap(s);
    assert.equal(shortOver(s, s.parts[1].id).id, f.id);
    assert.deepEqual(originalsOf(s, f.id).map(p => p.from), [0, 5, 10]);
    const done = fixPart(s, s.parts[1].id, 'Tobin gave the brass key to Isolde at the mill. It rained.');
    assert.deepEqual(done.gone.map(p => p.id), [f.id]);
    assert.doesNotMatch(soFarText(s), /Mara/);
    assert.match(soFarText(s), /key to Isolde/);
    addFold(s, nextFold(s, 1), 'Much happened.');
    assert.doesNotMatch(detailsText(s, { queries: ['Who has the brass key from the mill?'], score: wordScores }), /Mara/);
    assert.equal(undoFix(s, done), true);
    assert.deepEqual(snap(s), before, 'undo brings the old fold back, and the one written since goes');
    assert.equal(undoFix(s, { ...done, after: 'other words' }), false);
});

test('a fix reaches folds of folds', () => {
    const { s } = five();
    const f = addFold(s, s.parts.slice(0, 2), 'One.');
    const g = addFold(s, [f, s.parts[2]], 'Two.');
    assert.deepEqual(foldsOver(s, s.parts[0].id).map(p => p.id).sort(), [f.id, g.id].sort());
    const before = snap(s);
    const done = fixPart(s, s.parts[0].id, 'Fixed.');
    assert.equal(standing(s).length, 5);
    assert.equal(undoFix(s, done), true);
    assert.deepEqual(snap(s), before);
});

test('a fold written by hand can be kept, and what lies under it goes with it later', () => {
    const { s } = five();
    const f = addFold(s, s.parts.slice(0, 2), 'One.');
    const g = addFold(s, [f, s.parts[2]], 'Two.');
    fixPart(s, g.id, 'Mine.');
    const before = snap(s);
    const done = fixPart(s, s.parts[0].id, 'Fixed.', { keepHand: true });
    assert.deepEqual(standing(s).map(p => p.id), [g.id, s.parts[3].id, s.parts[4].id]);
    assert.equal(s.parts.find(p => p.id === f.id).stale, true);
    assert.equal(normalizeSoFar(JSON.parse(JSON.stringify(s))).parts.find(p => p.id === f.id).stale, true);
    assert.equal(undoFix(s, done), true);
    assert.deepEqual(snap(s), before);
    fixPart(s, s.parts[0].id, 'Fixed.', { keepHand: true });
    removePart(s, g.id);
    assert.equal(standing(s).length, 5, 'the old fold under it told the old words, so it does not come back');
});

test('taking a part away can be undone until its messages are told again', () => {
    const { chat, s } = five();
    addFold(s, nextFold(s, 1), 'All.');
    const before = snap(s);
    const done = removePart(s, s.parts[1].id);
    assert.equal(coveredIds(s).has(6), false);
    assert.equal(undoFix(s, done), true);
    assert.deepEqual(snap(s), before);
    const again = removePart(s, s.parts.find(p => p.from === 5).id);
    addPart(s, { ids: [5, 6], keys: [5, 6].map(i => messageKey(chat[i])), text: 'New.' });
    assert.equal(undoFix(s, again), false);
});

test('a message edited after it was told shows, also after another one is deleted, until it is told again', () => {
    const { chat, s } = five();
    assert.equal(stampPrints(s, chat), 5);
    assert.equal(stampPrints(s, chat), 0, 'only parts that have none');
    const p = s.parts[1];
    assert.deepEqual(editedSince(p, chat), []);
    chat[6].mes = ` ${chat[6].mes}\n`;
    assert.deepEqual(editedSince(p, chat), [], 'spaces are no edit');
    chat[6].mes = 'Something else.';
    assert.deepEqual(editedSince(p, chat), [6]);
    chat.splice(5, 1);
    alignSoFar(s, chat);
    assert.deepEqual(editedSince(p, chat), [5]);
    const done = fixPart(s, p.id, p.text, { prints: printsOf(p, chat) });
    assert.deepEqual(editedSince(p, chat), []);
    assert.equal(p.hand, false);
    undoFix(s, done);
    assert.deepEqual(editedSince(p, chat), [5]);
    assert.equal(messagePrint({ mes: 'a  b' }), messagePrint({ mes: 'a b' }));
});

test('one sentence changes and the rest stays as it is', () => {
    const t = 'Mara came to Harrow. "Stay," said Tobin.\nTobin gave Mara the key (known only to Mara, Tobin). It rained.';
    assert.deepEqual(sentenceSpans(t).map(x => t.slice(x.start, x.end)), sentenceSpans(t).map(x => x.text));
    assert.equal(sentenceSpans(t).length, 4);
    assert.equal(replaceSentence(t, 2, 'Tobin kept the key.'), t.replace(/Tobin gave[^.]*\./, 'Tobin kept the key.'));
    assert.equal(replaceSentence('One. Two. Three.', 1, ''), 'One. Three.');
    assert.equal(replaceSentence('One. Two.', 0, ''), 'Two.');
    assert.equal(replaceSentence('One. Two.', 9, 'x'), 'One. Two.');
});

test('a part ends where the place changes, once it is half full', () => {
    const opts = { keepTokens: 5000, partTokens: 8000 };
    const m = (cut) => sized(24).map((x, i) => ({ ...x, place: i < cut ? 'Mill' : 'Ferry' }));
    assert.deepEqual(nextRun(m(5), new Set(), opts), [0, 1, 2, 3, 4]);
    assert.equal(nextRun(m(2), new Set(), opts).length, 8, 'a short scene is told with the next one');
});
