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
/** Design B (Dec 31): a face of who was here, else "Someone else" and a name. */
const into = async (name) => {
    const here = q('.snpc-cog-here .snpc-cog-tile').find(b => !/is-(add|other|all)/.test(b.className) && b.textContent.includes(name));
    if (here) return press(here);
    await press(by('.snpc-cog-here .snpc-cog-tile', 'Someone else'));
    await press(by('.snpc-cog-picker-page .snpc-cog-tile, .snpc-cog-picker-page .snpc-cog-person', name));
};
const type = async (box, words) => { box.focus(); box.value = words; t.fire(box, 'input'); await settle(); };
const once = () => { for (const s of ['.snpc-cog-top', '.snpc-cog-tabs', '.snpc-cog-who', '.snpc-cog-spine', '.snpc-cog-page']) assert.equal(q(s).length, 1, `${s} once`); };

test('it opens on the newest scene with everyone in it, and there is no Everything tab', async () => {
    await start(few);
    once();
    assert.deepEqual(q('.snpc-cog-tabs button').map(b => b.textContent.trim()), ['Scenes', 'Story record']);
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
    await press(by('.snpc-cog-seg button', 'People'));
    await press(by('.snpc-cog-person', 'Maribel'));
    assert.ok(titles().includes('Oswin: Old friend'), 'seen now as');
    const known = q('.snpc-cog-page .snpc-cog-entry').filter(x => x.textContent.includes('mended the wheel') && x.textContent.includes('Known to'));
    for (const f of q('.snpc-cog-page .snpc-cog-fold[aria-expanded="false"]')) await press(f.isConnected ? f : by('.snpc-cog-fold', f.textContent));
    assert.equal(q('.snpc-cog-page .snpc-cog-entry').filter(x => x.textContent.includes('Known to')).length, 1, String(known.length));
    await press(q('.snpc-cog-more-btn').filter(b => b.textContent === 'See the whole scene').at(-1));
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'The Old Mill');
});

/* Jessica, Dec 31: in Grimmjow's mind, by character, Uryu's page read as if it were Uryu's own, and Isshin's cover story
   (the family tree's) said "In truth" the same lie. Its bin asks first, and takes it from that one person for good. */
test('by character in one mind: the page says whose mind it is, a cover story shows the truth, and the bin asks first', async () => {
    const cover = (s) => {
        few(s);
        const secret = addRecord(s, 'event', { kind: 'background', summary: 'Tamsin is Oswin\'s daughter.', participants: [osw, tam], truth: 'true', secret: { owners: [osw, tam] }, source: { type: 'kin', key: 'kin:p::l1' } });
        const lie = addRecord(s, 'event', { kind: 'claim', summary: 'Tamsin is a foundling.', by: osw, about: secret.id, participants: [osw, mar], truth: 'false', source: { type: 'kin', key: 'kin:cover::l1' } });
        addRecord(s, 'knowledge', { holder: mar, event_id: lie.id, method: 'told', source_char: osw, believed_version: 'Tamsin is a foundling.', source: { type: 'kin', key: 'kin:cover::l1' } });
    };
    await start(cover);
    await into('Maribel');
    await press(by('.snpc-cog-seg button', 'People'));
    assert.ok(view.querySelector('.snpc-cog-about-note').textContent.includes('Maribel'), 'the list says whose entries these are');
    await press(by('.snpc-cog-spine .snpc-cog-person', 'Tamsin'));
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'Tamsin, in Maribel\'s mind');
    for (const f of q('.snpc-cog-page .snpc-cog-fold[aria-expanded="false"]')) await press(f.isConnected ? f : by('.snpc-cog-fold', f.textContent));
    const row = () => q('.snpc-cog-page .snpc-cog-entry').find(x => x.textContent.includes('Tamsin is a foundling.'));
    assert.match(row().querySelector('.snpc-cog-entry-meta').textContent, /In truth: Tamsin is Oswin's daughter\./);
    await press(row().querySelector('.snpc-cog-entry-head'));
    assert.match(row().textContent, /cover story of a secret/, 'the card says where it came from');
    const asked = [];
    const { Popup } = await t.load('../../../popup.js');
    const confirm = Popup.show.confirm;
    Popup.show.confirm = async (title, text) => { asked.push(`${title} ${text}`); return asked.length > 1; };
    await press(row().querySelector('.fa-trash').closest('button'));
    assert.equal(asked.length, 1, 'it asks first');
    assert.match(asked[0], /Take this from Maribel\?.*family tree will not give it back/);
    assert.ok(row(), 'a no keeps it');
    await press(row().querySelector('.fa-trash').closest('button'));
    assert.ok(!row(), 'a yes takes it');
    const store = C.cognitionStore();
    assert.ok(!store.knowledge.some(k => k.holder === mar && k.believed_version), 'gone from the store');
    assert.deepEqual(store.kinOff, [`kin:cover::l1|${mar}`], 'and the family tree leaves Maribel out from now on');
    assert.ok(!store.events.find(e => e.kind === 'claim').participants.includes(mar));
    Popup.show.confirm = confirm;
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
    assert.match(view.querySelector('.snpc-cog-add .snpc-cog-panel-title').textContent, /Write into Oswin's mind for The Old Mill/);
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

test('the bar\'s button opens the reading panel, and the settings are a page of their own, kept whole', async () => {
    await start(few);
    const [book] = q('.snpc-cog-top-btn');
    await press(book);
    const words = ['Catch up', 'Whole chat', 'Read again', 'Export this chat', 'Import', 'Replace', 'Set known ties'];
    for (const w of words) assert.ok(t.button(view.querySelector('.snpc-cog-overview'), w), w);
    await press(book); assert.equal(q('.snpc-cog-overview').length, 0);
    const page = d.createElement('div'); d.body.append(page);
    renderCognitionView(page, { page: 'settings' }); await settle();
    const gear = page.querySelector('.snpc-cog-gear');
    assert.equal(gear.open, true);
    assert.equal(gear.querySelectorAll('details.snpc-cog-settings').length, 6);
    for (const w of words) assert.ok(t.button(page.querySelector('.snpc-cog-overview'), w), w);
    const box = gear.querySelector('details.snpc-cog-settings'); box.open = true;
    C.addByHand('event', { summary: 'Something else happened' }); await settle();
    assert.equal(page.querySelector('details.snpc-cog-settings'), box);
    assert.equal(box.open, true, 'a box stays open through a change');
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

/* Adding someone to a scene (Jessica, Dec 30): the + among the faces of who was here (design B, Dec 31), one form, and their side of it. */
const hereTiles = () => q('.snpc-cog-here .snpc-cog-tile');
const openJoin = async (scene) => {
    await press(by('.snpc-cog-scene', scene));
    const tiles = hereTiles();
    assert.ok(tiles.at(-2).classList.contains('is-add'), 'the + is next to last, before Someone else');
    await press(tiles.at(-2));
};
const pickPerson = async (name) => {
    const input = view.querySelector('.snpc-cog-join input.text_pole');
    input.focus(); input.value = name; t.fire(input, 'input'); await settle();
    const row = q('.snpc-cog-join .snpc-cog-search-item').find(i => i.textContent.includes(name));
    assert.ok(row, `${name} is offered`);
    t.fire(row, 'mousedown'); await settle();
};
const choice = (words) => q('.snpc-cog-join .snpc-cog-choice').find(b => b.textContent === words);
const lens = () => view.querySelector('.snpc-cog-lens').textContent;

test('who was here is on the scene: a face shows their side, someone else is found by name, and the list says whose it follows', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    assert.equal(view.querySelector('.snpc-cog-here .snpc-cog-panel-title').textContent, 'Who was here');
    assert.deepEqual(hereTiles().map(b => b.querySelector('b').textContent), ['Everyone', 'Oswin', 'Maribel', 'Add someone', 'Someone else']);
    assert.match(lens(), /Seeing The Old Mill through the eyes of.*Everyone there/);
    await press(by('.snpc-cog-here .snpc-cog-tile', 'Oswin'));
    assert.equal(mind(), 'Oswin');
    assert.match(lens(), /Only what Oswin remembers and knows of it\. Nothing in the story changes\./);
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'The Old Mill', 'the scene stays');
    assert.ok(titles().includes('The wheel'));
    assert.ok(q('.snpc-cog-entry').length, 'entries are there');
    assert.match(view.querySelector('.snpc-cog-mind-note').textContent, /Only scenes with something of Oswin's/);
    await press(t.button(view.querySelector('.snpc-cog-mind-note'), 'Show everyone'));
    assert.equal(mind(), 'Everyone there');
    await press(by('.snpc-cog-here .snpc-cog-tile', 'Someone else'));
    await type(view.querySelector('.snpc-cog-picker-page input'), 'Tams');
    assert.equal(d.activeElement, view.querySelector('.snpc-cog-picker-page input'), 'the caret stays in the box');
    await press(by('.snpc-cog-picker-page .snpc-cog-person', 'Tamsin'));
    assert.equal(mind(), 'Tamsin');
    assert.equal(q('.snpc-cog-picker-page').length, 0);
    once();
});

/* Found in a real browser (WebKit), Dec 31: with the caret in the box, a name typed under Someone else changed nothing, and the list of
   names under Add someone covered its Cancel, so a press there picked someone. */
test('a name typed under Someone else finds people while the caret stays in the box', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await press(by('.snpc-cog-here .snpc-cog-tile', 'Someone else'));
    assert.ok(q('.snpc-cog-picker-page .snpc-cog-person').some(b => b.textContent.includes('Tamsin')), 'offered before anything is typed');
    await type(view.querySelector('.snpc-cog-picker-page input'), 'Zebedee');
    assert.equal(d.activeElement, view.querySelector('.snpc-cog-picker-page input'), 'the caret is still in the box');
    assert.match(view.querySelector('.snpc-cog-picker-page').textContent, /Nobody by that name or in that group/);
    assert.ok(!q('.snpc-cog-picker-page .snpc-cog-person').some(b => b.textContent.includes('Tamsin')));
    await type(view.querySelector('.snpc-cog-picker-page input'), 'Tams');
    assert.deepEqual(q('.snpc-cog-picker-page .snpc-cog-person').map(b => b.querySelector('b').textContent), ['Tamsin']);
});

test('Add someone\'s Cancel stands by its title, above the list of names, and closes the form', async () => {
    await start(few);
    await openJoin('The Old Mill');
    const cancel = t.button(view.querySelector('.snpc-cog-join-head'), 'Cancel');
    assert.ok(cancel, 'beside the title');
    assert.ok(cancel.compareDocumentPosition(view.querySelector('.snpc-cog-join input.text_pole')) & 4, 'above the name box and its list');
    await press(cancel);
    assert.equal(q('.snpc-cog-join').length, 0);
    once();
});

test('a scene is deleted from its actions, after a box that says what goes and what stays', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    assert.ok(t.button(view.querySelector('.snpc-cog-scene-acts'), 'Read or fix the story record'));
    await press(t.button(view.querySelector('.snpc-cog-scene-acts'), 'Delete this scene'));
    const box = () => view.querySelector('.snpc-cog-delete-scene');
    assert.equal(box().querySelector('.snpc-cog-panel-title').textContent, 'Delete The Old Mill?');
    assert.match(box().querySelector('.snpc-cog-delete-goes').textContent, /1 event, 1 memory, 1 thing known, 1 moment/);
    assert.match(box().querySelector('.snpc-cog-delete-stays').textContent, /Message 1 in the chat/);
    assert.match(box().textContent, /can't be undone/);
    await press(t.button(box(), 'Keep it'));
    assert.equal(q('.snpc-cog-delete-scene').length, 0);
    assert.equal(C.cognitionStore().events.length, 2, 'nothing went');
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    await press(t.button(view.querySelector('.snpc-cog-scene-acts'), 'Delete this scene'));
    await press(t.button(box(), 'Delete the scene and its 4 entries'));
    assert.deepEqual(scenes(), ['The Inn']);
    const st = C.cognitionStore();
    assert.deepEqual([st.events.length, st.memories.length, st.knowledge.length, st.moments.length, st.relationships.length, st.loops.length], [1, 0, 0, 0, 1, 1]);
    once();
});

test('people: the page says whose mind it shows and who it is about, and the way back to everyone', async () => {
    await start(few);
    await press(by('.snpc-cog-seg button', 'People'));
    await press(by('.snpc-cog-person', 'Maribel'));
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'Everything kept about Maribel');
    const heading = () => view.querySelector('.snpc-cog-about-scenes h5')?.textContent;
    assert.equal(heading(), 'Scenes with Maribel', 'the scenes have a heading of their own, under how she is seen now');
    assert.match(view.querySelector('.snpc-cog-about-scenes .notes').textContent, /^\d+ scenes · \d+ kept · newest first$/);
    assert.ok(view.querySelector('.snpc-cog-happened').compareDocumentPosition(view.querySelector('.snpc-cog-about-scenes')) & 4);
    const holders = view.querySelector('.snpc-cog-page .snpc-cog-here');
    // Jessica, Jan 1: who is close to her, round her, in place of the row of faces.
    assert.equal(holders.querySelector('.snpc-cog-panel-title').textContent, 'Who is close to Maribel');
    const osFace = () => by('.snpc-cog-page .snpc-cog-orbit .snpc-cog-orbit-face', 'Oswin');
    assert.match(osFace().getAttribute('aria-label'), /^Oswin: Old friend$/, 'a face says how they see her');
    assert.ok(osFace().style.left.endsWith('%') && osFace().style.getPropertyValue('--tie'), 'placed by warmth, coloured by the kind of tie');
    await press(osFace());
    assert.equal(mind(), 'Oswin');
    assert.match(lens(), /These are Oswin's memories and beliefs, not Maribel's\. Removing one takes it out of Oswin's mind only\./);
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'Maribel, in Oswin\'s mind', 'still about Maribel, and the heading says whose mind');
    assert.equal(heading(), "Scenes in Oswin's mind about Maribel");
    assert.match(view.querySelector('.snpc-cog-mind-note').textContent, /Only who Oswin's entries are about/);
    const card = view.querySelector('.snpc-cog-orbit-card');
    assert.equal(card.querySelector('.snpc-cog-orbit-status').textContent, 'Old friend');
    assert.equal(card.querySelector('.snpc-cog-orbit-badge').textContent, 'Friend');
    assert.match(card.querySelector('.snpc-cog-orbit-warm-words').textContent, /guessed from the words/);
    await press(by('.snpc-cog-page .snpc-cog-here .snpc-cog-tile', 'Everyone'));
    assert.equal(mind(), 'Everyone');
    once();
});

test('the buttons on an entry say what they do, and whose mind loses it', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await press(by('.snpc-cog-entry-head', 'The wheel'));
    const card = q('.snpc-cog-entry').find(x => x.querySelector('.snpc-cog-entry-title').textContent.includes('The wheel'));
    const words = [...card.querySelectorAll('.snpc-cog-acts button')].map(b => b.textContent.trim());
    assert.ok(words.includes('Edit') && words.includes('Save as file') && words.includes("Remove from Oswin's mind"), words.join(' | '));
    await press(t.button(card, "Remove from Oswin's mind"));
    assert.equal(C.cognitionStore().memories.length, 0);
    assert.deepEqual(q('.snpc-cog-top-btn').map(b => b.textContent.trim()), ['Read & export', 'Settings']);
});

test('the + adds someone told later, and their side is written by hand there', async () => {
    await start(few);
    await openJoin('The Old Mill');
    assert.equal(view.querySelector('.snpc-cog-join .snpc-cog-panel-title').textContent, 'Add someone to The Old Mill');
    const input = view.querySelector('.snpc-cog-join input.text_pole');
    input.focus(); input.value = 'Oswin'; t.fire(input, 'input'); await settle();
    assert.ok(!q('.snpc-cog-join .snpc-cog-search-item').some(i => i.textContent.includes('Oswin')), 'someone already here is not offered');
    await pickPerson('Tamsin');
    assert.equal(choice('Took part').getAttribute('aria-pressed'), 'true');
    assert.equal(choice('Cognition reads the scene for them').getAttribute('aria-pressed'), 'true');
    await press(choice('Was told later'));
    const from = view.querySelector('.snpc-cog-join select');
    from.value = osw; t.fire(from, 'change');
    await press(choice('I\'ll write it'));
    assert.ok(!view.querySelector('.snpc-cog-join').textContent.includes('Cognition reads message'), 'no reading when it is written by hand');
    await press(t.button(view.querySelector('.snpc-cog-join'), 'Add Tamsin to the scene'));
    const st = C.cognitionStore();
    const k = st.knowledge.find(x => x.holder === tam && x.status === 'current');
    assert.deepEqual([k.method, k.source_char, k.event_id], ['told', osw, st.events[0].id]);
    assert.equal(mind(), 'Tamsin');
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'The Old Mill');
    assert.equal(q('.snpc-cog-picker-page').length, 0);
    assert.equal(view.querySelector('.snpc-cog-side .snpc-cog-panel-title').textContent, 'Write Tamsin\'s side of The Old Mill');
    const [title] = q('.snpc-cog-side input.text_pole');
    title.value = 'Hearing of the wheel'; t.fire(title, 'input');
    await press(q('.snpc-cog-side .snpc-cog-formbar button').find(b => b.textContent === 'Add'));
    const m = C.cognitionStore().memories.find(x => x.title === 'Hearing of the wheel');
    assert.deepEqual([m.holder, m.place, m.date, m.event_id], [tam, 'The Old Mill', 'May 2', st.events[0].id]);
    assert.equal(q('.snpc-cog-side').length, 0);
    assert.ok(q('.snpc-cog-entry').some(x => x.querySelector('.snpc-cog-card-title')?.textContent === 'Hearing of the wheel'), 'it opens in the scene');
    once();
    // Tamsin is among the faces of the scene now.
    assert.ok(hereTiles().some(b => b.textContent.includes('Tamsin')));
});

test('Cognition reads the scene for the one person added, and the page says so until it is done', async () => {
    await start(few);
    globalThis.__ctx.chat[1].mes = 'Oswin and Maribel heave the wheel back onto its axle while Tamsin watches from the door.';
    let asked = null; let answer;
    const wait = new Promise(r => { answer = r; });
    globalThis.__ctx.generateRawData = async ({ prompt, systemPrompt }) => { asked = { prompt, systemPrompt }; return wait; };
    try {
        await openJoin('The Old Mill');
        await pickPerson('Tamsin');
        await press(choice('Saw or heard part'));
        const part = view.querySelector('.snpc-cog-join input[aria-label="Which part they saw or heard"]');
        part.value = 'watched from the door'; t.fire(part, 'input');
        assert.match(view.querySelector('.snpc-cog-join').textContent, /Cognition reads message 1 for Tamsin alone/);
        await press(t.button(view.querySelector('.snpc-cog-join'), 'Add Tamsin to the scene'));
        assert.match(asked.prompt, /Person: Tamsin/);
        assert.match(asked.prompt, /saw or heard part of it: watched from the door/);
        assert.match(asked.prompt, /E1: Oswin and Maribel mended the wheel/);
        assert.match(asked.prompt, /heave the wheel back onto its axle/);
        assert.match(view.querySelector('.snpc-cog-reading').textContent, /reading this scene for Tamsin/);
        answer(JSON.stringify({ memories: [{ event: 'E1', title: 'The wheel from the door', summary: 'Tamsin watched Oswin and Maribel fix the wheel.', kind: 'experience', importance: 40 }], beliefs: [] }));
        await settle(800);
        const m = C.cognitionStore().memories.find(x => x.holder === tam);
        assert.deepEqual([m.title, m.event_id], ['The wheel from the door', C.cognitionStore().events[0].id]);
        assert.equal(q('.snpc-cog-reading').length, 0);
        assert.ok(titles().includes('The wheel from the door'));
        assert.equal(C.cognitionStore().events[0].witnesses.find(w => w.id === tam).part, 'watched from the door');
        once();
    } finally { delete globalThis.__ctx.generateRawData; }
});

test('drawn again and again, nothing is doubled and nothing is left running', async () => {
    await start(few);
    const before = await baseline(t);
    for (let i = 0; i < 4; i++) { for (const words of ['People', 'Scenes']) await press(by('.snpc-cog-seg button', words)); renderCognitionView(view); await settle(); }
    once();
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
});

test('a scene shows what was said and its details, and one mind only what it heard', async () => {
    await start((s) => {
        const mill = addRecord(s, 'event', { summary: 'Oswin and Maribel mended the wheel', narrative: 'Maribel paid Oswin two coppers for the axle.', participants: [osw, mar], place: 'The Old Mill', date: 'May 2', source: src(1), quotes: [{ speaker: 'Maribel', text: 'Two coppers, and not one more.' }] });
        addRecord(s, 'knowledge', { holder: osw, event_id: mill.id, method: 'participant', source: src(1) });
        addRecord(s, 'event', { summary: 'Oswin hid the spare axle', participants: [osw], unaware: [mar], place: 'The Old Mill', date: 'May 2', source: src(1), quotes: [{ speaker: 'Oswin', text: 'She will never look under the floor.' }] });
        addRecord(s, 'memory', { holder: tam, title: 'Tamsin at the mill', summary: 'Tamsin came by the mill', place: 'The Old Mill', date: 'May 2', source: src(1), quotes: [{ speaker: 'Tamsin', text: 'Is the wheel turning yet?' }] });
    });
    const said = () => q('.snpc-cog-said-line').map(p => p.textContent);
    assert.equal(view.querySelector('.snpc-cog-said .snpc-cog-panel-title').textContent, 'What was said');
    assert.deepEqual(said(), ['Maribel said: “Two coppers, and not one more.”', 'Oswin said: “She will never look under the floor.”', 'Tamsin said: “Is the wheel turning yet?”']);
    assert.match(view.querySelector('.snpc-cog-said').textContent, /Thoughts are never kept here/);
    assert.deepEqual(q('.snpc-cog-note-line').map(p => p.textContent), ['Maribel paid Oswin two coppers for the axle.']);
    await into('Maribel');
    assert.equal(view.querySelector('.snpc-cog-said .snpc-cog-panel-title').textContent, 'What Maribel heard said');
    assert.deepEqual(said(), ['Maribel said: “Two coppers, and not one more.”'], 'not what was said while Maribel was kept out of it');
    assert.equal(view.querySelector('.snpc-cog-notes .snpc-cog-panel-title').textContent, 'Details Maribel knows');
    for (let i = 0; i < 3; i++) { renderCognitionView(view); await settle(); }
    assert.equal(q('.snpc-cog-said').length, 1, 'once, through redraws');
    once();
});

test('a scene can be cleared from one person\'s mind, with a warning that the story record keeps it, and the box closes for anyone else', async () => {
    await start(few);
    await press(by('.snpc-cog-scene', 'The Old Mill'));
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    assert.ok(!t.button(view.querySelector('.snpc-cog-scene-acts'), /Clear this scene/), 'only with one mind shown');
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    await into('Oswin');
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    await press(t.button(view.querySelector('.snpc-cog-scene-acts'), "Clear this scene from Oswin's mind"));
    const box = () => view.querySelector('.snpc-cog-forget');
    assert.equal(box().querySelector('.snpc-cog-panel-title').textContent, "Clear The Old Mill from Oswin's mind?");
    assert.match(box().querySelector('.snpc-cog-delete-goes').textContent, /1 memory, 1 thing known and 1 moment\. Oswin stops recalling it\./);
    assert.match(box().querySelector('.snpc-cog-delete-stays').textContent, /The story record keeps this scene/);
    assert.match(box().textContent, /only removes it from being recalled/);
    await into('Maribel');
    assert.equal(q('.snpc-cog-forget').length, 0, 'another mind picked: the box for Oswin is gone');
    await into('Oswin');
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Scene actions'));
    await press(t.button(view.querySelector('.snpc-cog-scene-acts'), "Clear this scene from Oswin's mind"));
    await press(t.button(box(), "Clear it from Oswin's mind"));
    const st = C.cognitionStore();
    assert.deepEqual([st.events.length, st.memories.length, st.knowledge.length, st.moments.length, st.relationships.length, st.loops.length], [2, 0, 0, 0, 1, 1], 'what happened, relationships and unfinished business stay');
    assert.equal(q('.snpc-cog-forget').length, 0);
    once();
});

/* Jessica, Dec 31: she picked the timeline for a person's scenes. Days down a line, a dot sized by what is kept, each scene opening where
   it is, and a way to clear what one mind, or everyone, keeps about that person from one scene. */
test('a person\'s scenes are a timeline by day, and what is kept about them can be cleared from one scene', async () => {
    await start((s) => { few(s); const e = s.events[0]; for (const id of [mar, tam]) addRecord(s, 'knowledge', { holder: id, event_id: e.id, method: 'told', source: src(1) }); });
    await press(by('.snpc-cog-seg button', 'People'));
    await press(by('.snpc-cog-person', 'Maribel'));
    const days = () => q('.snpc-cog-tl-day');
    assert.ok(days().length >= 1, 'scenes sit under their day');
    assert.ok(days()[0].querySelector('.snpc-cog-tl-when b').textContent.length, 'the day is named beside its scenes');
    const rows = () => q('.snpc-cog-tl-scene');
    assert.ok(rows().length >= 2);
    for (const r of rows()) {
        assert.ok(r.querySelector('.snpc-cog-tl-node'), 'a dot on the line');
        assert.match(r.style.getPropertyValue('--tl-dot'), /^\d+px$/, 'sized by what is kept');
        assert.ok(r.querySelector('.snpc-cog-tl-bar .snpc-cog-tl-part'), 'a bar of the kinds kept');
        assert.ok(r.querySelector('.snpc-cog-tl-faces .snpc-cog-face'), 'the faces of who keeps it');
    }
    assert.ok(rows()[0].classList.contains('is-open'), 'the newest opens by itself');
    const row = (words) => rows().find(r => r.querySelector('.snpc-cog-fold b').textContent.includes(words));
    const mill = () => row('Old Mill');
    if (!mill().classList.contains('is-open')) await press(mill().querySelector('.snpc-cog-fold'));
    assert.ok(mill().querySelector('.snpc-cog-entry'), 'its entries open where it is');
    const clear = () => t.button(mill(), /Clear what everyone keeps about Maribel here/);
    await press(clear());
    const box = () => mill().querySelector('.snpc-cog-forget');
    assert.match(box().querySelector('.snpc-cog-panel-title').textContent, /^Clear what everyone keeps about Maribel from The Old Mill\?$/);
    assert.match(box().querySelector('.snpc-cog-delete-stays').textContent, /The story record keeps this scene/);
    await press(t.button(box(), 'Keep them'));
    assert.ok(!box(), 'Keep them closes it, nothing gone');
    const events = C.cognitionStore().events.length;
    const mill0 = C.cognitionStore().events.find(e => e.place === 'The Old Mill').id;
    await into('Oswin');
    assert.equal(view.querySelector('.snpc-cog-about-scenes h5').textContent, "Scenes in Oswin's mind about Maribel");
    if (mill() && !mill().classList.contains('is-open')) await press(mill().querySelector('.snpc-cog-fold'));
    await press(t.button(mill(), /Clear what Oswin keeps about Maribel here/));
    assert.match(box().querySelector('.snpc-cog-delete-goes').textContent, /for Oswin only/);
    await press(t.button(box(), /^Clear /));
    const st = C.cognitionStore();
    assert.ok(!st.knowledge.some(k => k.holder === osw && k.event_id === mill0), 'Oswin no longer knows it');
    assert.ok(!st.memories.some(m => m.title === 'The wheel'), 'nor remembers it');
    assert.ok(st.knowledge.some(k => k.holder === tam && k.event_id === mill0), 'Tamsin still does: only Oswin\'s mind was cleared');
    assert.equal(st.events.length, events, 'what happened stays');
    assert.equal(st.relationships.length, 1, 'how Oswin sees her stays');
    once();
});

/* Jessica, Dec 31: adding a secret or something known was only on a scene with one face pressed. "Add your own" sits at the top of the
   list: what it is, whose mind, which scene, then the form. */
test('Add your own: what it is, whose mind and which scene, then the form, and it lands where it went', async () => {
    await start(few);
    const add = () => t.button(view.querySelector('.snpc-cog-spine'), 'Add your own');
    await press(add());
    assert.equal(view.querySelector('.snpc-cog-page-head h4').textContent, 'Add your own');
    assert.equal(q('.snpc-cog-add-step').length, 1, 'one step at a time: first what it is');
    assert.deepEqual(q('.snpc-cog-add-kind b').map(b => b.textContent), ['A memory', 'Something they know', 'A secret', 'How they see someone', 'Unfinished business']);
    await press(by('.snpc-cog-add-kind', 'A secret'));
    assert.match(q('.snpc-cog-add-step')[1].querySelector('.snpc-cog-panel-title').textContent, /Who keeps it\?/);
    const search = () => view.querySelector('.snpc-cog-add-who input[type="search"]');
    assert.ok(search(), 'a search bar, for a cast of hundreds');
    await type(search(), 'Mari');
    assert.equal(d.activeElement, search(), 'still typing in it after the list redraws');
    assert.deepEqual(q('.snpc-cog-add-who .snpc-cog-person b').map(b => b.textContent), ['Maribel'], 'only who fits');
    await press(by('.snpc-cog-add-who .snpc-cog-person', 'Maribel'));
    assert.ok(!search(), 'once picked, one line');
    assert.ok(t.button(view.querySelector('.snpc-cog-add-picked'), 'Change'));
    const pick = view.querySelector('.snpc-cog-add-step select[data-focus="add scene"]');
    assert.equal(pick.options[0].textContent.startsWith('No scene'), true);
    pick.value = [...pick.options].find(o => o.textContent.includes('The Old Mill')).value; t.fire(pick, 'change'); await settle();
    const [what] = q('.snpc-cog-add-step .snpc-cog-editing textarea, .snpc-cog-add-step .snpc-cog-editing input.text_pole');
    what.value = 'Maribel hid the mill key'; t.fire(what, 'input');
    await press(q('.snpc-cog-add-step .snpc-cog-formbar button').find(b => b.textContent === 'Add'));
    const ev = C.cognitionStore().events.find(e => e.summary === 'Maribel hid the mill key');
    assert.ok(ev?.secret, 'kept as a secret');
    assert.deepEqual([ev.secret.owners, ev.place, ev.date], [[mar], 'The Old Mill', 'May 2'], 'kept by Maribel, in the scene picked');
    assert.ok(C.cognitionStore().knowledge.some(k => k.holder === mar && k.event_id === ev.id), 'whoever keeps a secret knows it');
    assert.equal(q('.snpc-cog-add-step').length, 0, 'the page closes');
    assert.equal(sceneOn(), 'The Old Mill');
    assert.equal(mind(), 'Maribel', 'shown in her mind');
    once();
});

test('Add your own: something known with no scene, Cancel, and your own character is not offered a memory', async () => {
    await start(few);
    await press(t.button(view.querySelector('.snpc-cog-spine'), 'Add your own'));
    await press(by('.snpc-cog-add-kind', 'A memory'));
    assert.ok(!q('.snpc-cog-add-who .snpc-cog-person').some(b => /Your character/.test(b.textContent)), 'your character keeps no memories here');
    await press(t.button(view.querySelector('.snpc-cog-page-top'), 'Cancel'));
    assert.equal(q('.snpc-cog-add-step').length, 0);
    await press(t.button(view.querySelector('.snpc-cog-spine'), 'Add your own'));
    await press(by('.snpc-cog-add-kind', 'Something they know'));
    await press(by('.snpc-cog-add-who .snpc-cog-person', 'Oswin'));
    const pick = () => view.querySelector('.snpc-cog-add-step select[data-focus="add scene"]');
    assert.equal(pick().selectedOptions[0].textContent, 'The Inn · May 3', 'the scene on show is offered first');
    pick().value = ''; t.fire(pick(), 'change'); await settle();
    assert.equal(pick().value, '');
    const box = q('.snpc-cog-add-step .snpc-cog-editing textarea, .snpc-cog-add-step .snpc-cog-editing input.text_pole')[0];
    box.value = 'The mill was built by Oswin\'s grandfather'; t.fire(box, 'input');
    await press(q('.snpc-cog-add-step .snpc-cog-formbar button').find(b => b.textContent === 'Add'));
    const st = C.cognitionStore();
    const ev = st.events.find(e => e.summary === 'The mill was built by Oswin\'s grandfather');
    assert.ok(ev && !ev.place, 'no place, so no scene');
    assert.ok(st.knowledge.some(k => k.holder === osw && k.event_id === ev.id));
    assert.equal(sceneOn(), 'Place and day not noted', 'it is found with the entries of no scene');
    once();
});

/* Jessica, Jan 1: "add a secret section to each character's mind page with collapsible sections", and "secrets also can be edited or
   deleted there". */
test('a person\'s page has a Secrets section, its sections fold, and a secret is edited and deleted there', async () => {
    await start((s) => {
        few(s);
        addRecord(s, 'event', { kind: 'background', summary: 'Maribel owes the miller money', participants: [mar], secret: { owners: [mar] }, source: { type: 'hand' } });
        addRecord(s, 'event', { kind: 'background', summary: 'Oswin read Maribel\'s letters', participants: [osw, mar], secret: { owners: [osw] }, source: { type: 'kin', key: 'kin:s::x1' } });
    });
    await press(by('.snpc-cog-seg button', 'People'));
    await press(by('.snpc-cog-person', 'Maribel'));
    const sec = () => view.querySelector('.snpc-cog-page .snpc-cog-secrets');
    assert.equal(sec().querySelector('.snpc-cog-section-head .snpc-cog-panel-title').textContent, 'Secrets');
    assert.equal(sec().querySelector('.snpc-cog-section-head .snpc-cog-fold-count').textContent, '2');
    assert.deepEqual([...sec().querySelectorAll('.snpc-cog-sub-title')].map(h => h.textContent), ['Kept by Maribel', 'About Maribel, kept by others']);
    const rows = () => [...sec().querySelectorAll('.snpc-cog-entry')];
    assert.match(rows()[0].textContent, /Maribel owes the miller money.*kept by Maribel.*no scene.*written by you/);
    assert.match(rows()[1].textContent, /Oswin read Maribel's letters.*kept by Oswin.*from the Family tree/);
    // Every part of the page folds.
    const heads = () => q('.snpc-cog-page .snpc-cog-section-head').map(h => h.querySelector('.snpc-cog-section-words > :first-child').textContent);
    assert.deepEqual(heads(), ['Who is close to Maribel', 'Seen now as', 'Secrets', 'Scenes with Maribel']);
    await press(sec().querySelector('.snpc-cog-section-head'));
    assert.equal(sec().querySelector('.snpc-cog-section-head').getAttribute('aria-expanded'), 'false');
    assert.equal(rows().length, 0, 'folded');
    await press(sec().querySelector('.snpc-cog-section-head'));
    // Edit one where it is.
    await press(rows()[0].querySelector('.snpc-cog-entry-head'));
    await press(t.button(rows()[0], 'Edit'));
    const words = rows()[0].querySelector('.snpc-cog-editing textarea, .snpc-cog-editing input.text_pole');
    words.value = 'Maribel owes the miller ten silver'; t.fire(words, 'input');
    await press([...rows()[0].querySelectorAll('.snpc-cog-formbar button')].find(b => /Save/.test(b.textContent)));
    assert.ok(C.cognitionStore().events.some(e => e.summary === 'Maribel owes the miller ten silver'));
    // Delete the Family tree's one there: it asks first, and it is not written again.
    const { Popup } = await t.load('../../../popup.js');
    const confirm = Popup.show.confirm;
    const asked = [];
    Popup.show.confirm = async (title, text) => { asked.push(`${title} ${text}`); return true; };
    const tree = () => rows().find(r => r.textContent.includes('Oswin read'));
    await press(tree().querySelector('.snpc-cog-entry-head'));
    await press(t.button(tree(), 'Delete secret'));
    Popup.show.confirm = confirm;
    assert.match(asked[0], /Family tree does not write them again here/);
    const st = C.cognitionStore();
    assert.ok(!st.events.some(e => e.summary === 'Oswin read Maribel\'s letters'));
    assert.ok(st.kinOff.includes('kin:s::x1|*'), 'kept out of the next sync');
    assert.equal(sec().querySelector('.snpc-cog-section-head .snpc-cog-fold-count').textContent, '1');
    once();
});

/* Jessica, Jan 1: an important scene and a first meeting stand out on the timeline, and where the story has no first meeting of two
   people it can be written, if she wants. Other scenes keep their day's colour. */
test('a scene on the timeline is marked important, a first meeting stands out, and one the story lacks can be added', async () => {
    await start(few);
    await press(by('.snpc-cog-seg button', 'People'));
    await press(by('.snpc-cog-person', 'Maribel'));
    const rows = () => q('.snpc-cog-tl-scene');
    const row = (words) => rows().find(r => r.querySelector('.snpc-cog-fold b')?.textContent.includes(words));
    assert.ok(!rows().some(r => /is-(important|meeting)/.test(r.className)), 'nothing stands out until it is marked');
    assert.ok(!q('.snpc-cog-tl-scene.is-to-add').length, 'no meeting to add while no one mind is picked');
    if (!row('Old Mill').classList.contains('is-open')) await press(row('Old Mill').querySelector('.snpc-cog-fold'));
    await press(t.button(row('Old Mill'), 'Mark important'));
    assert.ok(row('Old Mill').classList.contains('is-important'));
    assert.equal(row('Old Mill').querySelector('.snpc-cog-tl-mark').textContent, 'Important');
    assert.equal(C.cognitionStore().important.length, 1);
    assert.ok(!row('The Inn')?.classList.contains('is-important'), 'only that one');
    await press(t.button(row('Old Mill'), /take the mark off/));
    assert.ok(!row('Old Mill').classList.contains('is-important'));
    assert.deepEqual(C.cognitionStore().important, []);
    // In Oswin's mind: the story has no first meeting of the two, so it can be written.
    await into('Oswin');
    const add = () => view.querySelector('.snpc-cog-tl-scene.is-to-add');
    assert.match(add().textContent, /No first meeting of Oswin and Maribel in the story/);
    await press(t.button(add(), 'Add how they first met'));
    const field = (label) => [...add().querySelectorAll('.snpc-cog-field')].find(f => f.textContent.includes(label)).querySelector('input, textarea');
    for (const [label, words] of [['Where they met', 'The Well'], ['What happened', 'Oswin met Maribel at the well and carried the bucket home.']]) { field(label).value = words; t.fire(field(label), 'input'); }
    await press([...add().querySelectorAll('.snpc-cog-formbar button')].find(b => /Add/.test(b.textContent)));
    const st = C.cognitionStore();
    const ev = st.events.find(e => e.place === 'The Well');
    assert.ok(ev, `added: ${add()?.querySelector('.snpc-cog-form')?.textContent}`);
    assert.equal(ev.story_order, 0, 'first in the story');
    assert.equal(st.meetings.length, 1);
    assert.ok(!add(), 'nothing left to add');
    const well = row('The Well');
    assert.ok(well.classList.contains('is-meeting'));
    assert.match(well.querySelector('.snpc-cog-tl-mark.is-meeting').textContent, /First meeting · Maribel and Oswin/);
    assert.ok(well.querySelector('.snpc-cog-tl-rings circle.is-one'), 'two joined rings');
    assert.ok(well.style.getPropertyValue('--tl-c1') && well.style.getPropertyValue('--tl-c2'), 'in the two people\'s colours');
    // The mark can go on another scene of theirs instead.
    if (!row('Old Mill').classList.contains('is-open')) await press(row('Old Mill').querySelector('.snpc-cog-fold'));
    await press(t.button(row('Old Mill'), 'Where Oswin and Maribel first met'));
    assert.ok(row('Old Mill').classList.contains('is-meeting'));
    assert.ok(!row('The Well').classList.contains('is-meeting'), 'a pair has one first meeting');
    once();
});
