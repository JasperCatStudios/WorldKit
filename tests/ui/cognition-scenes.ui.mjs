import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Cognition screen, scene by scene: scenes by day, what each person took from one, whose mind is shown, who the entries are about, the
 * filter, adding, and the way in from elsewhere. Buttons act on the entry they stand on, and folds, typing and the focus stay through a redraw.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const { addRecord, beginRead, noteAdded, noteChanged, setRelationshipState } = await t.load('src/cognition-store-core.js');
const { renderCognitionView, showInCognition } = await t.load('src/ui-cognition.js');
const bus = globalThis.__eventSource;
C.initCognition();
Object.assign(getSettings(), { enabled: true });
getSettings().characters = ['Oswin', 'Maribel', 'Tamsin'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));
const [osw, mar, tam] = ['c-Oswin', 'c-Maribel', 'c-Tamsin'];
Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: false, circles: false });
const settle = async (ms = 400) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
let view; let nth = 0;
const q = (s) => [...view.querySelectorAll(s)];
const start = async (fill) => {
    d.body.replaceChildren();
    const chat = Array.from({ length: 6 }, (_, i) => ({ name: 'Oswin', is_user: false, mes: 'x', send_date: `2026-12-0${i + 1}`, swipe_id: 0, extra: {} }));
    const id = `groups ${++nth}`;
    Object.assign(globalThis.__ctx, { chatId: id, chat, chatMetadata: {} });
    await bus.emit('CHAT_CHANGED', id); await settle();
    C.changeCognition(fill); await settle();
    view = d.createElement('div'); d.body.append(view);
    renderCognitionView(view); await settle();
};
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, sendDate: `2026-12-0${n + 1}` });
const few = (s) => {
    const mill = addRecord(s, 'event', { summary: 'Oswin and Maribel mended the wheel', participants: [osw, mar], place: 'The Old Mill', date: 'May 2', source: src(1) });
    addRecord(s, 'knowledge', { holder: osw, event_id: mill.id, method: 'participant', source: src(1) });
    addRecord(s, 'memory', { holder: osw, title: 'The wheel', summary: 'Oswin was proud', event_id: mill.id, source: src(1) });
    addRecord(s, 'moment', { from: osw, to: tam, text: 'Oswin waved at Tamsin', source: src(1) });
    addRecord(s, 'event', { summary: 'Oswin, Maribel and Tamsin ate', participants: [osw, tam, mar], place: 'The Inn', date: 'May 3', source: src(2) });
    addRecord(s, 'loop', { kind: 'promise', text: 'Oswin promised Maribel a lantern', owes: osw, to: mar, source: src(2) });
    addRecord(s, 'relationship', { from: osw, to: mar, status: 'Old friend', source: src(2) });
};
const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
const by = (sel, words) => q(sel).find(b => b.textContent.includes(words));
const scenes = () => q('.snpc-cog-scene').map(b => b.querySelector('b').textContent);
const sceneOn = () => view.querySelector('.snpc-cog-scene.is-on b')?.textContent;
const groups = () => q('.snpc-cog-page .snpc-cog-fold').map(b => `${b.querySelector('b').textContent} ${b.querySelector('.snpc-cog-fold-count').textContent}`);
const titles = () => q('.snpc-cog-page .snpc-cog-entry-title').map(x => x.textContent);
const mind = () => view.querySelector('.snpc-cog-who h4').textContent;
const into = async (name) => { await press(t.button(view.querySelector('.snpc-cog-who'), 'Change')); await press(by('.snpc-cog-tile, .snpc-cog-person', name)); };
const type = async (box, words) => { box.focus(); box.value = words; t.fire(box, 'input'); await settle(); };
const once = () => { for (const s of ['.snpc-cog-top', '.snpc-cog-tabs', '.snpc-cog-gear', '.snpc-cog-who', '.snpc-cog-spine', '.snpc-cog-page']) assert.equal(q(s).length, 1, `${s} once`); };

test('it opens on the newest scene with everyone in it, and there is no Everything tab', async () => {
    await start(few);
    once();
    assert.deepEqual(q('.snpc-cog-tabs button').map(b => b.textContent.trim()), ['Minds', 'Story record']);
    assert.deepEqual(scenes(), ['The Inn', 'The Old Mill']);
    assert.equal(sceneOn(), 'The Inn');
    assert.equal(mind(), 'Everyone there');
    assert.deepEqual(groups(), ['Oswin 2']);
    assert.ok(titles().includes('Oswin, Maribel and Tamsin ate'), 'what happened');
    assert.ok(titles().includes('Maribel: Old friend'));
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    assert.deepEqual(groups(), ['Oswin 3']);
});

test('one person\'s mind narrows the scenes, and another chat starts at everyone again', async () => {
    await start(few);
    await into('Tamsin');
    assert.equal(mind(), 'Tamsin');
    assert.deepEqual(scenes(), ['The Inn', 'The Old Mill'], 'where Tamsin took part, or somebody had a moment with Tamsin');
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    assert.ok(titles().includes('Oswin waved at Tamsin'));
    assert.ok(!titles().includes('The wheel'));
    await start(few);
    assert.equal(mind(), 'Everyone there');
});

test('two of one name stay two: each has its own row, with its group', async () => {
    const was = getSettings().characters;
    getSettings().characters = [...was, { id: 'c-Mar2', name: 'Maribel', aliases: [], images: [], category: 'Healers' }];
    await start((s) => { few(s); addRecord(s, 'memory', { holder: 'c-Mar2', title: 'A splinter', summary: 'Maribel pulled a splinter', place: 'The Inn', date: 'May 3', source: src(2) }); addRecord(s, 'memory', { holder: mar, title: 'Soup', summary: 'Maribel made soup', place: 'The Inn', date: 'May 3', source: src(2) }); });
    assert.deepEqual(groups().filter(x => x.startsWith('Maribel')).sort(), ['Maribel (Healers) 1', 'Maribel (Town) 1']);
    await into('Healers');
    assert.ok(titles().includes('A splinter')); assert.ok(!titles().includes('Soup'));
    getSettings().characters = was;
});

test('by character: who the entries are about, what several know in one line, and the way to the scene', async () => {
    await start((s) => { few(s); const e = s.events[0]; for (const id of [mar, tam]) addRecord(s, 'knowledge', { holder: id, event_id: e.id, method: 'told', source: src(1) }); });
    await press(by('.snpc-cog-seg button', 'Characters'));
    await press(by('.snpc-cog-person', 'Maribel'));
    assert.ok(titles().includes('Oswin: Old friend'), 'seen now as');
    const known = q('.snpc-cog-page .snpc-cog-entry').filter(x => x.textContent.includes('mended the wheel') && x.textContent.includes('Known to'));
    for (const f of q('.snpc-cog-page .snpc-cog-fold[aria-expanded="false"]')) await press(f.isConnected ? f : by('.snpc-cog-fold', f.textContent));
    assert.equal(q('.snpc-cog-page .snpc-cog-entry').filter(x => x.textContent.includes('Known to')).length, 1, String(known.length));
    await press(q('.snpc-cog-more-btn').filter(b => b.textContent === 'See the whole scene').at(-1));
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'The Old Mill');
});

test('the pencil and the bin act on the entry they stand on, also with several open', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await press(by('.snpc-cog-entry-head', 'The wheel'));
    await press(by('.snpc-cog-entry-head', 'waved at Tamsin'));
    const card = (words) => q('.snpc-cog-entry').find(x => x.querySelector('.snpc-cog-entry-title').textContent.includes(words));
    await press(card('The wheel').querySelector('.fa-pen').closest('button'));
    const title = view.querySelector('.snpc-cog-editing input.text_pole');
    title.value = 'The mill wheel'; t.fire(title, 'input');
    // A reply is read meanwhile: the form and what is typed stay.
    C.changeCognition(s => addRecord(s, 'event', { summary: 'Oswin sang', participants: [osw], place: 'The Bridge', date: 'May 4', source: src(3) })); await settle(800);
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'The Old Mill', 'what is read stays, whatever comes in');
    assert.equal(q('.snpc-cog-editing').length, 1);
    assert.equal(view.querySelector('.snpc-cog-editing input.text_pole').value, 'The mill wheel');
    await press(t.button(view.querySelector('.snpc-cog-editing'), 'Save'));
    assert.equal(C.cognitionStore().memories[0].title, 'The mill wheel');
    assert.equal(card('The mill wheel').querySelector('.snpc-cog-card-title').textContent, 'The mill wheel');
    await press(card('waved at Tamsin').querySelector('.fa-trash').closest('button'));
    assert.equal(C.cognitionStore().moments.length, 0);
    assert.equal(C.cognitionStore().memories.length, 1);
    once();
});

test('a long chat: days fold, a search opens what it finds, and the caret stays in the box', async () => {
    await start((s) => { for (let i = 0; i < 90; i++) addRecord(s, 'event', { summary: `Oswin nodded, time ${i}`, participants: [osw], place: `Room ${i}`, date: `May ${1 + (i % 6)}`, source: src(i % 6) }); });
    assert.equal(q('.snpc-cog-day').length, 6);
    assert.equal(q('.snpc-cog-scene').length, 15, 'only the newest day is open');
    await press(q('.snpc-cog-day')[2]);
    assert.equal(q('.snpc-cog-scene').length, 30);
    C.changeCognition(s => addRecord(s, 'event', { summary: 'Oswin sang', participants: [osw], place: 'Room 5', date: 'May 6', source: src(5) })); await settle(800);
    assert.equal(q('.snpc-cog-scene').length, 30, 'the folds stay');
    const box = view.querySelector('.snpc-cog-tools input');
    await type(box, 'time 77');
    assert.deepEqual(scenes(), ['Room 77']);
    assert.equal(d.activeElement, view.querySelector('.snpc-cog-tools input'));
    await type(view.querySelector('.snpc-cog-tools input'), 'nowhere');
    assert.match(view.querySelector('.snpc-cog-spine').textContent, /No scene fits/);
});

test('entries with no scene stand last and can be found', async () => {
    await start((s) => { few(s); addRecord(s, 'memory', { holder: osw, title: 'An old song', summary: 'Oswin always knew it', source: { type: 'hand' } }); });
    assert.equal(scenes().at(-1), 'Place and day not noted');
    await press(q('.snpc-cog-scene').at(-1));
    assert.ok(titles().includes('An old song'));
    await type(view.querySelector('.snpc-cog-tools input'), 'old song');
    assert.deepEqual(scenes(), ['Place and day not noted']);
});

test('the filter shows one kind, with its own order and choices', async () => {
    await start((s) => { few(s); addRecord(s, 'memory', { holder: mar, title: 'The storm', summary: 'Maribel was afraid', importance: 95, type: 'fear', place: 'The Hill', date: 'May 1', source: src(0) }); });
    await press(t.button(view.querySelector('.snpc-cog-spine'), 'Filter'));
    const pick = async (i, v) => { const s = q('.snpc-cog-filters select')[i]; s.value = v; assert.equal(s.value, v); t.fire(s, 'change'); await settle(); };
    await pick(0, 'memory');
    assert.deepEqual(scenes(), ['The Old Mill', 'The Hill']);
    await pick(1, 'important');
    assert.deepEqual(scenes(), ['The Hill', 'The Old Mill']);
    await pick(2, 'fear');
    assert.deepEqual(scenes(), ['The Hill']);
    await press(t.button(view.querySelector('.snpc-cog-filters'), 'Clear'));
    assert.equal(scenes().length, 3);
});

test('what is added for someone lands in the open scene and opens there', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await into('Oswin');
    await press(t.button(view.querySelector('.snpc-cog-who'), 'Add'));
    await press(t.button(view.querySelector('.snpc-cog-add'), 'A memory'));
    const [title] = q('.snpc-cog-editing input.text_pole');
    title.value = 'The river'; t.fire(title, 'input');
    await press(q('.snpc-cog-formbar button').find(b => b.textContent === 'Add'));
    const m = C.cognitionStore().memories.find(x => x.title === 'The river');
    assert.deepEqual([m.holder, m.place, m.date], [osw, 'The Old Mill', 'May 2']);
    assert.equal(q('.snpc-cog-editing').length, 0);
    assert.equal(sceneOn(), 'The Old Mill');
    assert.ok(q('.snpc-cog-entry').some(x => x.querySelector('.snpc-cog-card-title')?.textContent === 'The river'));
});

test('another part of WorldKit opens one record, or the scene of a message, for one person', async () => {
    await start(few);
    const m = C.cognitionStore().memories[0];
    showInCognition({ who: osw, kind: 'memory', id: m.id }); renderCognitionView(view); await settle();
    assert.equal(mind(), 'Oswin'); assert.equal(sceneOn(), 'The Old Mill');
    assert.equal(view.querySelector('.snpc-cog-page .snpc-cog-card-title').textContent, 'The wheel');
    showInCognition({ messageId: 2 }); renderCognitionView(view); await settle();
    assert.equal(mind(), 'Everyone there'); assert.equal(sceneOn(), 'The Inn');
});

test('a bond an activity changed stands with it, and its own undo takes back that alone', async () => {
    await start((s) => {
        few(s);
        const m = addRecord(s, 'moment', { from: osw, to: tam, text: 'Oswin shared a hunt with Tamsin', date: 'May 4', source: { type: 'activity', key: 'day-1' } });
        const key = `act:${m.id}`;
        const read = Object.assign(beginRead(s, { key, pass: 'activity' }), { label: 'Hollow hunt' });
        const { rel } = setRelationshipState(s, osw, tam, { status: 'Hunting partner' }, { source: { type: 'activity', key, label: 'Hollow hunt' } });
        noteAdded(read, 'relationship', rel.id);
        const next = beginRead(s, { key: '2:0', pass: 'check', messageId: 2, swipeId: 0, sendDate: '2026-12-03' });
        const { before } = setRelationshipState(s, osw, tam, { status: 'Dear friend' }, { source: { ...src(2), key: '2:0' } });
        noteChanged(next, rel.id, before);
    });
    await press(by('.snpc-cog-scene', 'Hollow hunt'));
    await press(by('.snpc-cog-entry-head', 'Tamsin: Dear friend'));
    await press(view.querySelector('.snpc-cog-from-activity button'));
    assert.equal(C.cognitionStore().relationships.find(r => r.to === tam).status, 'Dear friend');
    assert.ok(!by('.snpc-cog-entry-head', 'Tamsin: Dear friend')?.closest('.snpc-cog-entry').querySelector('.snpc-cog-from-activity'));
});

test('the two buttons of the bar open their panels, one at a time, and the settings are kept whole', async () => {
    await start(few);
    const [book, gear] = q('.snpc-cog-top-btn');
    const gearBox = view.querySelector('.snpc-cog-gear');
    assert.equal(gearBox.querySelectorAll('details.snpc-cog-settings').length, 6);
    await press(gear); assert.equal(gearBox.open, true);
    await press(book);
    assert.equal(gearBox.open, false);
    const panel = view.querySelector('.snpc-cog-overview');
    for (const words of ['Catch up', 'Whole chat', 'Read again', 'Export this chat', 'Import', 'Replace', 'Set known ties']) assert.ok(t.button(panel, words), words);
    await press(book); assert.equal(q('.snpc-cog-overview').length, 0);
});

test('on a phone the list and the scene are two pages', async () => {
    await start(few);
    const box = () => view.querySelector('.snpc-cog-scenes');
    assert.ok(!box().classList.contains('is-page'));
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    assert.ok(box().classList.contains('is-page'));
    await press(view.querySelector('.snpc-cog-back'));
    assert.ok(!box().classList.contains('is-page'));
});

test('drawn again and again, nothing is doubled and nothing is left running', async () => {
    await start(few);
    const before = await baseline(t);
    for (let i = 0; i < 4; i++) { for (const words of ['Characters', 'Activities']) await press(by('.snpc-cog-seg button', words)); renderCognitionView(view); await settle(); }
    once();
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
});
