import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Cognition screen's lists in groups: Everything about one person, by character, by activity and by kind. Each entry once, its buttons
 * act on it, folds and the choice stay through a redraw, and a long list makes only the rows that are open.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const { addRecord, beginRead, noteAdded, noteChanged, setRelationshipState } = await t.load('src/cognition-store-core.js');
const { renderCognitionView } = await t.load('src/ui-cognition.js');
const bus = globalThis.__eventSource;
C.initCognition();
Object.assign(getSettings(), { enabled: true });
getSettings().characters = ['Oswin', 'Maribel', 'Tamsin'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));
const [osw, mar, tam] = ['c-Oswin', 'c-Maribel', 'c-Tamsin'];
Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: false, circles: false });
const settle = async (ms = 400) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
let view; let nth = 0;
const q = (s) => [...view.querySelectorAll(s)];
const start = async (fill, by = 'character') => {
    d.body.replaceChildren();
    const chat = Array.from({ length: 6 }, (_, i) => ({ name: 'Oswin', is_user: false, mes: 'x', send_date: `2026-12-0${i + 1}`, swipe_id: 0, extra: {} }));
    const id = `groups ${++nth}`;
    Object.assign(globalThis.__ctx, { chatId: id, chat, chatMetadata: {} });
    await bus.emit('CHAT_CHANGED', id); await settle();
    C.cognitionSettings().groupBy = by;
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
const rows = () => q('.snpc-cog-list-item').filter(b => !b.hidden && !b.parentElement.hidden);
const titles = () => rows().map(b => b.querySelector('.snpc-cog-list-title').textContent);
const heads = () => q('.snpc-cog-list-group').filter(b => !b.hidden).map(b => `${b.querySelector('.snpc-cog-list-group-title').textContent} ${b.querySelector('.snpc-cog-list-group-count').textContent}`);
const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
const pick = async (i, v) => { const s = q('.snpc-cog-list-selects select')[i]; s.value = v; assert.equal(s.value, v); t.fire(s, 'change'); await settle(); };

test('everything about one person, each entry once, in all three groupings', async () => {
    await start(few);
    assert.equal(q('.snpc-cog-pick').length, 1);
    const all = titles().sort();
    assert.equal(all.length, 6, 'what Oswin knows of the wheel stands for the event');
    assert.deepEqual(heads(), ['Maribel 5', 'Tamsin 2']);
    await pick(0, 'activity');
    assert.deepEqual(heads(), ['The Inn · May 3 3', 'The Old Mill · May 2 3']);
    assert.deepEqual(titles().sort(), all);
    assert.equal(C.cognitionSettings().groupBy, 'activity');
    await pick(0, 'kind');
    assert.ok(heads().includes('Remembers 1'));
    assert.deepEqual(titles().sort(), all);
});

test('one person only, from the dropdown or from the line under them', async () => {
    await start(few);
    const more = q('.snpc-cog-list-also').find(b => b.textContent.includes('with Maribel'));
    assert.match(more.textContent, /1 more with Maribel, under Tamsin/);
    await press(more);
    assert.equal(q('.snpc-cog-list-selects select')[1].value, mar);
    assert.equal(rows().length, 5);
    await pick(1, '');
    assert.equal(rows().length, 6);
});

test('the pencil and the bin act on the entry shown, and the list follows', async () => {
    await start(few);
    await press(rows().find(b => b.textContent.includes('The wheel')));
    await press(view.querySelector('.snpc-cog-detail .fa-pen').closest('button'));
    const title = view.querySelector('.snpc-cog-editing input.text_pole');
    title.value = 'The mill wheel'; t.fire(title, 'input');
    await press(t.button(view.querySelector('.snpc-cog-editing'), 'Save'));
    assert.equal(C.cognitionStore().memories[0].title, 'The mill wheel');
    assert.ok(titles().includes('The mill wheel'));
    await press(rows().find(b => b.textContent.includes('waved at Tamsin')));
    await press(view.querySelector('.snpc-cog-detail .fa-pen').closest('button'));
    const words = view.querySelector('.snpc-cog-editing textarea');
    words.value = 'Oswin bowed to Tamsin'; t.fire(words, 'input');
    await press(t.button(view.querySelector('.snpc-cog-editing'), 'Save'));
    assert.equal(C.cognitionStore().moments[0].text, 'Oswin bowed to Tamsin');
    await press(rows().find(b => b.textContent.includes('bowed to Tamsin')));
    await press(view.querySelector('.snpc-cog-detail .fa-trash').closest('button'));
    assert.equal(C.cognitionStore().moments.length, 0);
    assert.equal(rows().length, 5);
});

test('a long list opens its first group only, keeps its folds through a redraw, and a search finds what is folded', async () => {
    await start((s) => { for (let i = 0; i < 400; i++) addRecord(s, 'event', { summary: `Oswin nodded, time ${i}`, participants: [osw, [mar, tam][i % 2]], source: src(1) }); });
    assert.equal(q('.snpc-cog-list-item').length, 200, 'the rows of the folded group are not made');
    const [first, second] = q('.snpc-cog-list-group');
    await press(first); await press(second);
    assert.deepEqual(q('.snpc-cog-list-group').map(g => g.getAttribute('aria-expanded')), ['false', 'true']);
    C.changeCognition((s) => addRecord(s, 'event', { summary: 'Oswin sang', participants: [osw, mar], source: src(2) })); await settle(800);
    assert.deepEqual(q('.snpc-cog-list-group').map(g => g.getAttribute('aria-expanded')), ['false', 'true']);
    const find = view.querySelector('.snpc-cog-list-controls input');
    find.value = 'sang'; t.fire(find, 'input'); await settle();
    assert.deepEqual(titles(), ['Oswin sang']);
    assert.deepEqual(heads(), ['Maribel 1']);
    find.value = ''; t.fire(find, 'input'); await settle();
});

test('a bond an activity changed stands with it, says so by character, and its own undo takes back that alone', async () => {
    const played = (later) => (s) => {
        few(s);
        const m = addRecord(s, 'moment', { from: osw, to: tam, text: 'Oswin shared a hunt with Tamsin', date: 'May 4', source: { type: 'activity', key: 'day-1' } });
        const key = `act:${m.id}`;
        const read = Object.assign(beginRead(s, { key, pass: 'activity' }), { label: 'Hollow hunt' });
        const { rel } = setRelationshipState(s, osw, tam, { status: 'Hunting partner' }, { source: { type: 'activity', key, label: 'Hollow hunt' } });
        noteAdded(read, 'relationship', rel.id);
        if (!later) return;
        const next = beginRead(s, { key: '2:0', pass: 'check', messageId: 2, swipeId: 0, sendDate: '2026-12-03' });
        const { before } = setRelationshipState(s, osw, tam, { status: 'Dear friend' }, { source: { ...src(2), key: '2:0' } });
        noteChanged(next, rel.id, before);
    };
    await start(played(false), 'activity');
    assert.ok(heads().some(h => h.startsWith('Hollow hunt (activity) · May 4')), heads().join(' / '));
    await pick(0, 'character');
    assert.ok(rows().some(b => b.textContent.includes('changed by the activity Hollow hunt')), rows().map(b => b.textContent).join(' / '));
    await start(played(true), 'activity');
    assert.ok(titles().includes('Changed how Oswin sees Tamsin'), 'also once the story has changed it since');
    await pick(0, 'character');
    assert.ok(!titles().includes('Changed how Oswin sees Tamsin'), 'one entry for the pair');
    await press(rows().find(b => b.textContent.includes('Oswin and Tamsin') && b.textContent.includes('relationship')));
    await press(view.querySelector('.snpc-cog-from-activity button'));
    assert.equal(C.cognitionStore().relationships.find(r => r.to === tam).status, 'Dear friend');
    assert.ok(!rows().some(b => b.textContent.includes('changed by the activity')));
});

test('sorted again and again, nothing is left running', async () => {
    await start(few);
    const before = await baseline(t);
    for (const by of ['activity', 'kind', 'character', 'activity', 'character']) await pick(0, by);
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
});
