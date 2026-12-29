import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The family tree's Secret relationship panel while other things redraw the page: what is picked and typed stays, nothing is there
 * twice, a press counts once, and a chat with a tree of its own never gets, or shows, what belongs to another one.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const K = await t.load('src/cognition-kin.js');
const core = await t.load('src/cognition-kin-core.js');
const { allSecrets, secretBetween } = await t.load('src/cognition-kin-secret-core.js');
const { renderCognitionView } = await t.load('src/ui-cognition.js');
const { closeSecret } = await t.load('src/ui-cognition-secret.js');
const { Popup } = await t.load('../../../popup.js');
const bus = globalThis.__eventSource;
C.initCognition();
const S = getSettings();
S.enabled = true;
S.characters = ['Oswin', 'Maribel', 'Notos', 'Tamsin', 'Bram', 'Yula'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [] }));
Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: true, circles: true });

const settle = async (ms = 0) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
const world = () => core.worldFromFile({ people: [], parents: [{ parent: 'Oswin', child: 'Notos', kind: 'birth' }, { parent: 'Tamsin', child: 'Yula', kind: 'birth' }], partners: [{ a: 'Oswin', b: 'Maribel', kind: 'spouse' }] }, K.cardsOf(''));
const chats = {};
const openChat = async (id) => { chats[id] ||= {}; Object.assign(globalThis.__ctx, { chatId: id, chat: [], chatMetadata: chats[id] }); await bus.emit('CHAT_CHANGED', id); await settle(400); };
let view, panel;
let nth = 0;
const press = async (el) => { assert.ok(el, 'the button is there'); assert.ok(el.isConnected && !el.disabled, 'and can be pressed'); el.focus?.(); t.tap(el); await settle(); };
const tabOf = (words) => [...view.querySelectorAll('.snpc-cog-tabs button')].find(b => b.textContent.includes(words));
const start = async () => {
    d.activeElement?.blur?.();
    d.body.replaceChildren();
    closeSecret();
    await openChat(`tree ${++nth}`);
    K.saveDefaultWorld(world());
    panel = d.createElement('div'); panel.className = 'sillynpc-tab-panel';
    view = d.createElement('div');
    panel.append(view); d.body.append(panel);
    renderCognitionView(view);
    if (tabOf('Memories')) await press(tabOf('Memories'));
    await press(tabOf('Family tree'));
    const x = view.querySelector('.snpc-ft-side-head button'); if (x) await press(x);
};
const side = () => view.querySelector('.snpc-ft-side');
const box = () => view.querySelector('.snpc-ft-secret-panel');
const card = (name) => [...view.querySelectorAll('.snpc-ft-card')].find(c => c.querySelector('.snpc-ft-card-name').textContent === name);
const choice = (name) => [...box().querySelectorAll('.snpc-ft-choice')].filter(c => c.textContent === name).pop();
const cover = () => box().querySelector('[aria-label="Cover story"]');
const type = (el, words) => { el.focus(); el.value = words; t.fire(el, 'input'); };
const openPanel = () => press(view.querySelector('.snpc-ft-secret-open'));
/** The tree changed somewhere else, or a reply was read. */
const elsewhere = async () => { await bus.emit(C.COGNITION_CHANGED_EVENT); await settle(400); };
const once = () => { for (const s of ['.snpc-ft', '.snpc-ft-side', '.snpc-cog-tabs', '.snpc-ft-viewport']) assert.equal(view.querySelectorAll(s).length, 1, `${s} once`); assert.ok(view.querySelectorAll('.snpc-ft-secret-panel').length <= 1); const names = [...view.querySelectorAll('.snpc-ft-card-name')].map(n => n.textContent); assert.equal(new Set(names).size, names.length, 'everybody once'); };
const secrets = () => allSecrets(K.canonWorld('')).map(s => [s.a, s.b].map(k => core.kinNames(K.canonWorld(''), K.cardsOf('')).nameOf(k)).sort().join(' and '));

test('picked in the tree, with redraws in between: everything stays, and one press saves it once', async () => {
    await start();
    await openPanel();
    await press(card('Oswin')); await elsewhere();
    await press(card('Tamsin')); await elsewhere();
    await press(choice('partner')); await elsewhere();
    assert.equal(choice('partner').getAttribute('aria-pressed'), 'true');
    await press(choice('Yula')); await elsewhere();
    assert.equal(choice('Yula').getAttribute('aria-pressed'), 'true');
    once();
    await press(t.button(box(), 'Keep it secret'));
    assert.deepEqual(secrets(), ['Oswin and Tamsin']);
    assert.match(side().textContent, /Only Oswin, Tamsin and Yula know/);
    await elsewhere();
    assert.equal(box(), null, 'and it stays closed');
    once();
});

test('a cover story being typed keeps its box and caret, and its words after', async () => {
    await start();
    await openPanel(); await press(card('Maribel')); await press(card('Yula')); await press(choice('parent'));
    const at = cover();
    type(at, 'Yula is a pupil.');
    at.setSelectionRange(4, 4);
    await elsewhere();
    assert.equal(cover(), at);
    assert.equal(d.activeElement, at);
    assert.equal(at.selectionStart, 4);
    at.blur(); await settle(400);
    assert.notEqual(cover(), at);
    assert.equal(cover().value, 'Yula is a pupil.');
    await press(t.button(box(), 'Keep it secret'));
    const [one] = allSecrets(K.canonWorld(''));
    assert.equal(secretBetween(K.canonWorld(''), one.a, one.b).secret.cover, 'Yula is a pupil.');
});

test('a name half typed in a search is still there after a redraw', async () => {
    await start();
    await openPanel(); await press(card('Oswin'));
    const find = () => box().querySelector('input[type=search]');
    type(find(), 'Bra');
    await elsewhere();
    assert.equal(d.activeElement, find());
    find().blur(); await settle(600);
    assert.equal(find().value, 'Bra');
    find().focus(); await settle();
    t.key('Enter', { target: find() }); await settle();
    assert.ok(choice('Bram'), 'and picks');
    assert.equal(find()?.value || '', '', 'then it is empty for the next one');
    once();
});

test('another chat with a tree of its own: the panel goes by that tree, and nothing is saved from the old one', async () => {
    await start();
    // This chat's own tree has a secret the other one lacks.
    K.makeChatCopy(); await settle(400);
    await openPanel(); await press(card('Oswin')); await press(card('Tamsin')); await press(choice('partner')); await press(t.button(box(), 'Keep it secret'));
    const lock = [...view.querySelectorAll('.snpc-ft-rel-line')].find(l => /Tamsin/.test(l.textContent)).querySelector('.snpc-ft-pair-lock');
    await press(lock);
    assert.match(box().textContent, /Change this secret/);
    type(cover(), 'Old friends.'); cover().blur();
    await openChat(`tree ${nth} b`);
    assert.doesNotMatch(box()?.textContent || '', /Change this secret/, 'here they have none');
    assert.ok(!box() || !cover() || cover().value === '');
    assert.ok(!box() || !choice('partner') || choice('partner').getAttribute('aria-pressed') !== 'true');
    assert.deepEqual(secrets(), []);
    once();
});

test('a panel still open from another chat\'s own tree cannot be saved into this one', async () => {
    await start();
    K.makeChatCopy(); await settle(400);
    await openPanel(); await press(card('Oswin')); await press(card('Tamsin')); await press(choice('partner'));
    const at = cover(); type(at, 'Old friends.');
    const save = t.button(box(), 'Keep it secret');
    // The page waits while the cover story is typed in, so the old panel is still the one on the screen.
    await openChat(`tree ${nth} c`);
    assert.ok(save.isConnected);
    save.click(); await settle(600);
    assert.deepEqual(secrets(), []);
});

test('changing the chat keeps what is picked when both use the one tree', async () => {
    await start();
    await openPanel(); await press(card('Oswin')); await press(card('Tamsin')); await press(choice('partner'));
    type(cover(), 'Old friends.'); cover().blur();
    await openChat(`tree ${nth} d`);
    assert.equal(choice('partner').getAttribute('aria-pressed'), 'true');
    assert.equal(cover().value, 'Old friends.');
});

test('removing one asks once, and the list of secrets follows', async () => {
    await start();
    await openPanel(); await press(card('Oswin')); await press(card('Tamsin')); await press(choice('partner')); await press(t.button(box(), 'Keep it secret'));
    await press(view.querySelector('.snpc-ft-side-head button')); await elsewhere();
    const listed = () => [...view.querySelectorAll('.snpc-ft-rel.is-secret')];
    assert.equal(listed().length, 1);
    await press(listed()[0]); await elsewhere();
    let asked = 0; const was = Popup.show.confirm; Popup.show.confirm = async () => { asked++; return true; };
    await press(t.button(box(), 'Remove'));
    Popup.show.confirm = was;
    assert.equal(asked, 1);
    assert.deepEqual(secrets(), []);
    assert.ok(!view.querySelector('.is-secret.snpc-ft-rel'));
    once();
});

test('the tree keeps its zoom and place, and the page its scroll, through a redraw', async () => {
    await start();
    await press(view.querySelector('.snpc-ft-tools .fa-plus').closest('button'));
    const v = view.querySelector('.snpc-ft-viewport'); v.scrollLeft = 60; v.scrollTop = 40; t.fire(v, 'scroll');
    panel.scrollTop = 300;
    const zoom = view.querySelector('.snpc-ft-zoom').textContent;
    await elsewhere();
    const now = view.querySelector('.snpc-ft-viewport');
    assert.notEqual(now, v);
    assert.deepEqual([view.querySelector('.snpc-ft-zoom').textContent, panel.scrollTop], [zoom, 300]);
});

test('left: no timers, frames or listeners stay, and no watcher of the size is left on a tree that is gone', async () => {
    const watching = new Set(); const was = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe() { watching.add(this); } disconnect() { watching.delete(this); } unobserve() {} };
    await start(); await openPanel(); await press(card('Oswin'));
    const before = await baseline(t);
    for (let i = 0; i < 5; i++) await elsewhere();
    d.body.replaceChildren();
    // A browser tells every watcher once when what it watches leaves the page.
    for (const w of [...watching]) w.fn([]);
    await elsewhere();
    const left = await leftovers(t, before);
    globalThis.ResizeObserver = was;
    assert.equal(watching.size, 0);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
});

test('on a phone the same, by touch', async () => {
    t.setDevice('phone');
    await start();
    await openPanel(); await press(card('Maribel')); await elsewhere(); await press(card('Tamsin')); await press(choice('partner')); await elsewhere();
    await press(t.button(box(), 'Keep it secret'));
    assert.deepEqual(secrets(), ['Maribel and Tamsin']);
    once();
    t.setDevice('desktop');
});

test('a view an activity changed says so, once through a redraw, and its undo takes back that alone', async () => {
    const St = await t.load('src/cognition-store-core.js');
    await start();
    C.changeCognition((s) => {
        St.setRelationshipState(s, 'c-Oswin', 'c-Maribel', { status: 'Old friend' });
        const source = { type: 'activity', key: 'act:1', label: 'Tea time' };
        const read = Object.assign(St.beginRead(s, { key: 'act:1', pass: 'activity' }), { label: 'Tea time' });
        const { rel, before } = St.setRelationshipState(s, 'c-Oswin', 'c-Maribel', { status: 'Dear friend' }, { source });
        St.noteChanged(read, rel.id, before);
    });
    await elsewhere();
    await press(tabOf('Relationships'));
    const rows = () => [...view.querySelectorAll('.snpc-cog-from-activity')];
    if (!rows().length) for (const b of [...view.querySelectorAll('button')].filter(x => /Oswin|Maribel/.test(x.textContent))) { await press(b.isConnected ? b : null); if (rows().length) break; }
    await elsewhere();
    assert.equal(rows().length, 1);
    assert.match(rows()[0].textContent, /Changed by the activity Tea time/);
    await press(rows()[0].querySelector('button')); await elsewhere();
    assert.equal(rows().length, 0);
    assert.equal(C.cognitionStore().relationships.find(r => r.from === 'c-Oswin').status, 'Old friend');
});
