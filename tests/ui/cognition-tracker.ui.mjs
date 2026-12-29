import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Cognition tracker under a reply, with a line put right in it: every kind, in every look, on a computer and a phone, while replies
 * are read, others land and chats change. What is typed stays, a form is there once, and a save goes to its own entry in its own chat.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const K = await t.load('src/cognition-kin.js');
const core = await t.load('src/cognition-kin-core.js');
const X = await t.load('src/cognition-extract.js');
const St = await t.load('src/cognition-store-core.js');
const { fixesOf } = await t.load('src/cognition-fix.js');
const { resetForms } = await t.load('src/ui-cognition-fix.js');
const { Popup } = await t.load('../../../popup.js');
const bus = globalThis.__eventSource;
C.initCognition(); X.initCognitionExtract();
const S = getSettings();
Object.assign(S, { enabled: true, cognitionProfileId: 'p1' });
S.characters = ['Oswin', 'Maribel', 'Tamsin'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));
const [osw, mar, tam] = ['c-Oswin', 'c-Maribel', 'c-Tamsin'];
Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: true, circles: true, deaths: true, checkEvery: 0, sendStates: false, fixPronouns: false, emotions: false, showSection: true });

/** What the stand-in model reads in a reply. */
let answer = {};
globalThis.__ctx.ConnectionManagerRequestService = { getProfile: () => ({ id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' }), async sendRequest() { return { content: JSON.stringify(answer) }; } };
globalThis.__ctx.extensionSettings.connectionManager = { profiles: [{ id: 'p1', name: 'Mock', api: 'custom', mode: 'cc', 'api-url': 'http://127.0.0.1:1/v1', model: 'mock' }] };
globalThis.__ctx.saveChat = async () => {};

const settle = async (ms = 0) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
const chats = {};
const mesOf = (id) => d.querySelector(`#chat .mes[mesid="${id}"]`);
const sec = (id = 1) => mesOf(id)?.querySelector('.snpc-cog-section');
function drawChat() {
    let box = d.getElementById('chat');
    if (!box) { box = d.createElement('div'); box.id = 'chat'; d.body.append(box); }
    box.replaceChildren(...globalThis.__ctx.chat.map((m, i) => {
        const mes = d.createElement('div'); mes.className = 'mes'; mes.setAttribute('mesid', String(i));
        const text = d.createElement('div'); text.className = 'mes_text'; text.textContent = m.mes; mes.append(text);
        return mes;
    }));
    for (const m of box.children) X.drawSection(m);
}
const message = (i, user = false) => ({ name: user ? 'You' : 'Oswin', is_user: user, is_system: false, mes: 'Oswin sat with Maribel and Tamsin by the mill.', send_date: `2026-12-0${i + 1}`, swipe_id: 0, extra: {} });
const openChat = async (id) => {
    chats[id] ||= { chat: [message(0, true), message(1)], meta: {} };
    Object.assign(globalThis.__ctx, { chatId: id, chat: chats[id].chat, chatMetadata: chats[id].meta });
    await bus.emit('CHAT_CHANGED', id);
    drawChat();
    await settle(400);
};
const source = { type: 'chat', messageId: 1, swipeId: 0, key: '1:0', sendDate: '2026-12-02' };
/** One entry of every kind, as reading message 1 and checking after it would keep them. */
function fill() {
    C.changeCognition((s) => {
        const add = (read, kind, raw) => { const r = St.addRecord(s, kind, { ...raw, source }); St.noteAdded(read, kind, r.id); return r; };
        const old = St.addRecord(s, 'loop', { kind: 'promise', text: 'Oswin promised to mend the wheel', owes: osw, to: mar });
        const light = St.beginRead(s, { key: '1:0', pass: 'light', messageId: 1, swipeId: 0, sendDate: '2026-12-02' });
        const ev = add(light, 'event', { summary: 'Oswin hid the brass ring', participants: [osw] });
        St.addRecord(s, 'knowledge', { holder: osw, event_id: ev.id, method: 'participant', source });
        add(light, 'memory', { holder: osw, title: 'The brass ring', summary: 'Oswin hid the brass ring in the mill', event_id: ev.id });
        add(light, 'moment', { from: osw, to: mar, text: 'Oswin shared bread with Maribel' });
        add(light, 'event', { kind: 'claim', summary: 'The bridge is out', by: tam, participants: [tam, osw], truth: 'unknown' });
        add(light, 'knowledge', { holder: mar, event_id: ev.id, method: 'told', source_char: tam, explanation: 'Maribel learned from Tamsin: the ring is hidden' });
        add(light, 'death', { who: 'Bram', how: 'fell from the roof', by: 'read' });
        add(light, 'kinChange', { op: 'partner', kind: 'spouse', who: 'Oswin', with: 'Maribel' });
        add(light, 'standing', { a: 'Millers', b: 'Rooks', delta: -5, size: 'small', why: 'a quarrel at the well', by: 'read' });
        add(light, 'reputation', { who: 'Oswin', circle: 'Rooks', delta: 5, size: 'small', why: 'fed the birds', by: 'read' });
        add(light, 'loop', { kind: 'debt', text: 'Tamsin owes Oswin a lantern', owes: tam, to: osw });
        St.noteClosed(s, light, old.id, 'broken', 'Oswin forgot');
        const check = St.beginRead(s, { key: '1:0', pass: 'check', messageId: 1, swipeId: 0, sendDate: '2026-12-02' });
        St.setRelationshipState(s, osw, mar, { status: 'Old friend' });
        const { rel, before } = St.setRelationshipState(s, osw, mar, { status: 'Wary friend' }, { source });
        St.noteChanged(check, rel.id, before);
    });
}
let nth = 0;
const start = async (device = 'desktop') => {
    d.activeElement?.blur?.();
    d.body.replaceChildren(); resetForms();
    t.setDevice(device);
    S.trackerThemes = {}; answer = {};
    await openChat(`mill ${++nth}`);
    K.saveDefaultWorld(core.normalizeWorld({ circles: [{ id: 'k1', name: 'Millers' }, { id: 'k2', name: 'Rooks' }, { id: 'k3', name: 'Weavers' }] }));
    fill(); await settle(400);
};
const press = async (el) => { assert.ok(el, 'it is there'); assert.ok(el.isConnected && !el.disabled, 'and can be pressed'); el.focus?.(); t.tap(el); await settle(); };
/** The row whose line holds these words, by its edit button. */
const pen = (words, id = 1) => [...sec(id).querySelectorAll('.snpc-cog-edit-btn')].find(b => b.parentElement.parentElement.textContent.includes(words));
const undo = (words, id = 1) => pen(words, id)?.parentElement.querySelector('.snpc-cog-undo-btn');
const forms = () => [...d.querySelectorAll('.snpc-cog-fix')];
const form = () => { assert.equal(forms().length, 1, 'one form'); return forms()[0]; };
const field = (label) => [...form().querySelectorAll('.snpc-cog-field')].find(f => f.querySelector('.snpc-cog-field-label').textContent === label);
const box = (label) => field(label).querySelector('textarea, select, input');
const type = (el, words) => { el.focus(); el.value = words; t.fire(el, 'input'); };
const choose = (el, v) => { el.value = v; assert.equal(el.value, v); t.fire(el, 'change'); };
const save = () => press(t.button(form(), 'Save'));
const pickPerson = async (label, name) => {
    const x = field(label).querySelector('.snpc-cog-chip-x'); if (x) await press(x);
    const find = field(label).querySelector('input[type=search]');
    type(find, name); await settle();
    t.fire([...field(label).querySelectorAll('.snpc-cog-search-item')].find(i => i.textContent.includes(name)), 'mousedown'); await settle(200);
};
const store = () => C.cognitionStore();
const elsewhere = async () => { C.addByHand('memory', { holder: mar, title: 'The bell', summary: 'Maribel heard a bell' }); await settle(600); };
const once = () => { assert.equal(mesOf(1).querySelectorAll('.snpc-cog-section').length, 1); assert.ok(forms().length <= 1); };

/** For each line: words it holds, what is changed in the form, and what the store then says. */
const LINES = [
    ['The brass ring', async () => { type(box('Title'), 'The silver ring'); await pickPerson('Who remembers it', 'Tamsin'); }, s => [s.memories[0].title, s.memories[0].holder], ['The silver ring', tam], 'The silver ring'],
    ['Oswin hid the brass ring', async () => { type(box('What happened'), 'Oswin hid the silver ring'); }, s => s.events[0].summary, 'Oswin hid the silver ring', 'the silver ring'],
    ['The bridge is out', async () => { type(box('What was said'), 'The bridge is open'); choose(box('True?'), 'false'); }, s => [s.events[1].summary, s.events[1].truth], ['The bridge is open', 'false'], 'The bridge is open'],
    ['Oswin shared bread', async () => { type(box('What happened between them'), 'Oswin shared soup with Maribel'); }, s => s.moments[0].text, 'Oswin shared soup with Maribel', 'shared soup'],
    ['Maribel learned from', async () => { await pickPerson('Who learned it', 'Tamsin'); await pickPerson('Told by', 'Oswin'); }, s => s.knowledge.find(k => k.explanation).explanation, 'Tamsin learned from Oswin: the ring is hidden', 'Tamsin learned from Oswin'],
    ['fell from the roof', async () => { type(box('How'), 'drowned in the mill pond'); }, s => s.deaths[0].how, 'drowned in the mill pond', 'mill pond'],
    ['Oswin and Maribel married', async () => { choose(box('What happened'), 'engaged'); }, s => s.kinChanges[0].kind, 'engaged', 'got engaged'],
    ['a quarrel at the well', async () => { choose(box('Which way'), '1'); choose(box('How much'), 'big'); choose(box('With'), 'Weavers'); }, s => [s.standing[0].delta, s.standing[0].b], [15, 'Weavers'], 'Up a lot'],
    ['fed the birds', async () => { choose(box('Which way'), '-1'); choose(box('How much'), 'huge'); }, s => [s.reputation[0].delta, s.reputation[0].who], [-30, 'Oswin'], 'Down hugely'],
    ['owes Oswin a lantern', async () => { choose(box('Kind'), 'promise'); type(box('What is left open'), 'Tamsin promised Oswin a lantern'); }, s => [s.loops[1].kind, s.loops[1].text], ['promise', 'Tamsin promised Oswin a lantern'], 'promised Oswin a lantern'],
    ['promised to mend the wheel', async () => { choose(box('How it ended'), 'kept'); type(box('What ended it'), 'Oswin mended it at dawn'); }, s => [s.loops[0].status, s.loops[0].why], ['kept', 'Oswin mended it at dawn'], 'at dawn'],
    ['Wary friend', async () => { type(box('How they see them'), 'Fond friend'); }, s => [s.relationships[0].status, s.relationships[0].history.length], ['Fond friend', 1], 'Fond friend'],
];

for (const [device, look, by] of [['desktop', '', 'kind'], ['phone', 'parchment', 'character'], ['desktop', 'persona', 'activity'], ['phone', 'tactical', 'kind'], ['desktop', '', 'character'], ['phone', '', 'activity']]) {
    test(`every line can be put right in place (${look || 'the default look'}, ${device}, by ${by})`, async () => {
        C.cognitionSettings().groupBy = by;
        await start(device);
        if (look) { S.trackerThemes = { cognition: look }; await bus.emit('sillynpc-tracker-look-changed'); await settle(); }
        assert.doesNotMatch(sec().textContent, /COGROW|COGNOTE|REF:/);
        for (const [words, change, now, want, line] of LINES) {
            await press(pen(words));
            const row = form().previousElementSibling;
            assert.ok(row.textContent.includes(words), `the form is under its line: ${words}`);
            assert.equal(row.querySelector('.mes_button'), null);
            await change();
            await save();
            assert.equal(forms().length, 0, `saved: ${words}`);
            assert.deepEqual(now(store()), want);
            assert.ok(sec().textContent.includes(line), `the line says it: ${line}`);
            once();
        }
        assert.equal(fixesOf(globalThis.__ctx.chat[1]).length, LINES.length);
    });
}

const picker = (i) => sec().querySelectorAll('.snpc-cog-by select')[i];
const headings = () => [...sec().querySelectorAll('.snpc-cog-body summary ~ div')].map(x => x.textContent);

test('sorted by character: each entry once, whoever it is about, with a line that leads to the rest', async () => {
    C.cognitionSettings().groupBy = 'kind';
    await start();
    const kinds = [...sec().querySelectorAll('.snpc-cog-edit-btn')].length;
    choose(picker(0), 'character'); await settle();
    assert.equal(C.cognitionSettings().groupBy, 'character', 'remembered');
    assert.equal(sec().querySelectorAll('.snpc-cog-edit-btn').length, kinds, 'nothing twice, nothing lost');
    assert.ok(headings().some(h => /^Oswin/.test(h)));
    const also = [...sec().querySelectorAll('.snpc-cog-also-btn')].find(b => b.title.includes('Maribel'));
    assert.match(also.parentElement.textContent, /with Maribel, under Oswin/);
    await press(also);
    assert.equal(picker(1).value, mar);
    assert.match(sec().textContent, /shared bread/);
    assert.doesNotMatch(sec().textContent, /lantern/);
    choose(picker(1), ''); await settle();
    assert.match(sec().textContent, /lantern/);
});

test('sorted by activity: what came of an event stands under it, and the heading has its own buttons', async () => {
    C.cognitionSettings().groupBy = 'activity';
    await start();
    const at = (words) => headings().findIndex(h => h.includes(words));
    assert.ok(at('Oswin hid the brass ring') < at('Oswin remembers'));
    assert.ok(at('Oswin remembers') < at('Also from this reply'));
    assert.ok(at('Also from this reply') < at('Oswin shared bread'), 'nobody was at an event with both of them');
    await press(undo('Oswin hid the brass ring'));
    assert.equal(store().events.length, 1);
    assert.match(sec().textContent, /Oswin remembers/, 'the memory stays');
});

test('a form open on a line stays while the sorting changes, also when its line is not shown', async () => {
    C.cognitionSettings().groupBy = 'character';
    await start();
    await press(pen('The brass ring'));
    type(box('Title'), 'The tin ring'); d.activeElement.blur(); await settle();
    choose(picker(0), 'activity'); await settle();
    assert.equal(box('Title').value, 'The tin ring');
    choose(picker(1), tam); await settle();
    assert.equal(box('Title').value, 'The tin ring');
    await save();
    assert.equal(store().memories[0].title, 'The tin ring');
    C.cognitionSettings().groupBy = 'character';
});

test('where things stand can be raised, as one more change by hand', async () => {
    await start();
    C.changeCognition(s => { for (const x of [[mar, 'Maribel'], [mar, 'Maribel']]) St.addRecord(s, 'reputation', { who: x[1], circle: 'Weavers', delta: 30, size: 'huge', why: 'wove the flag', by: 'read' }); });
    await settle(400);
    await press(pen('Maribel with Weavers'));
    choose(box('Which way'), '-1'); choose(box('How much'), 'big'); type(box('Why'), 'tore the flag');
    await save();
    const last = store().reputation.at(-1);
    assert.deepEqual([last.who, last.circle, last.delta, last.why, last.by], ['Maribel', 'Weavers', -15, 'tore the flag', 'hand']);
});

test('what is typed stays, with the caret, while a reply is read and another lands', async () => {
    await start();
    await press(pen('The brass ring'));
    const title = box('Title');
    type(title, 'The iron');
    title.setSelectionRange(3, 3);
    for (let i = 0; i < 3; i++) await elsewhere();
    assert.equal(d.activeElement, title); assert.equal(title.selectionStart, 3); assert.equal(title.value, 'The iron');
    globalThis.__ctx.chat.push(message(2));
    const mes = d.createElement('div'); mes.className = 'mes'; mes.setAttribute('mesid', '2'); mes.innerHTML = '<div class="mes_text"></div>'; d.getElementById('chat').append(mes);
    X.drawSection(mes); await elsewhere();
    assert.equal(d.activeElement, title);
    title.blur(); await settle(400); await elsewhere();
    assert.equal(box('Title').value, 'The iron', 'still open under the older reply');
    once();
    await save();
    assert.equal(store().memories.find(m => m.source.key).title, 'The iron');
    assert.ok(pen('The iron'), 'and that reply stays unfolded, so the new line can be seen');
});

test('folding the tracker, or drawing the message again, keeps the open form', async () => {
    await start();
    await press(pen('Wary friend'));
    type(box('How they see them'), 'Kind friend'); d.activeElement.blur(); await settle();
    const head = () => sec().querySelector('.snpc-cog-head');
    await press(head()); assert.equal(forms().length, 0);
    await press(head()); assert.equal(box('How they see them').value, 'Kind friend');
    sec().remove(); X.drawSection(mesOf(1));
    assert.equal(box('How they see them').value, 'Kind friend');
    await press(t.button(form(), 'Cancel'));
    assert.equal(forms().length, 0); assert.equal(store().relationships[0].status, 'Wary friend');
});

test('another chat never shows the form, nor gets what it saves; coming back finds it as it was', async () => {
    await start();
    const home = globalThis.__ctx.chatId;
    await press(pen('The brass ring'));
    type(box('Title'), 'Only here');
    const button = t.button(form(), 'Save');
    await openChat(`other ${nth}`);
    assert.equal(forms().length, 0);
    fill(); await settle(400);
    assert.equal(forms().length, 0);
    button.click(); await settle();
    assert.equal(store().memories[0].title, 'The brass ring');
    await openChat(home);
    assert.equal(box('Title').value, 'Only here');
    await save();
    assert.equal(store().memories[0].title, 'Only here');
});

test('the reply read again while a form is open: what was typed is still there, and saves once', async () => {
    await start();
    answer = { memories: [{ holder: 'Oswin', title: 'A ring', summary: 'Oswin hid the brass ring inside the mill' }] };
    await press(pen('The brass ring'));
    type(box('Title'), 'The copper ring'); type(box('What they remember'), 'Oswin hid the copper ring'); d.activeElement.blur();
    const run = X.runLightPass(1, { pulled: true, force: true });
    await settle(8000); await run; await settle(400);
    assert.equal(store().memories[0].title, 'A ring');
    assert.equal(box('Title').value, 'The copper ring');
    await save();
    assert.deepEqual(store().memories.map(m => [m.title, m.summary]), [['The copper ring', 'Oswin hid the copper ring']]);
    const more = X.runLightPass(1, { pulled: true, force: true });
    await settle(8000); await more; await settle(400);
    assert.deepEqual(store().memories.map(m => m.title), ['The copper ring'], 'and the next reading brings no wrong one');
});

test('who knew: someone who was not there loses the memory of it when you say so, and it is asked', async () => {
    await start();
    let asked = 0;
    Popup.show.confirm = async () => { asked++; return true; };
    await press(pen('Oswin hid the brass ring'));
    const who = field('Who was there, and who knows').querySelector('select');
    choose(who, 'unaware');
    await save(); await settle();
    assert.equal(asked, 1); assert.equal(forms().length, 0);
    assert.deepEqual(store().events[0].unaware, [osw]);
    assert.equal(store().memories.length, 0);
    assert.ok(!store().knowledge.some(k => k.holder === osw));
});

test('a mistake is said in the form, which stays; pronouns are pointed out once', async () => {
    await start();
    await press(pen('The brass ring'));
    await press(field('Who remembers it').querySelector('.snpc-cog-chip-x'));
    await save();
    assert.match(form().textContent, /Pick who remembers it/);
    await pickPerson('Who remembers it', 'Maribel');
    type(box('What they remember'), 'She hid it');
    await save();
    assert.match(form().textContent, /read like pronouns: she/i);
    await press(t.button(form(), 'Save anyway'));
    assert.equal(store().memories[0].summary, 'She hid it');
});

test('the undo beside a fixed line still takes it back, and only it', async () => {
    await start();
    await press(pen('Wary friend')); type(box('How they see them'), 'Fond friend'); await save();
    await press(undo('Fond friend'));
    assert.equal(store().relationships[0].status, 'Old friend');
    await press(pen('The brass ring')); type(box('Title'), 'Gone soon'); await save();
    await press(undo('Gone soon'));
    assert.equal(store().memories.length, 0);
    assert.equal(fixesOf(globalThis.__ctx.chat[1]).length, 0);
    assert.equal(store().moments.length, 1);
});

test('opened, saved and closed many times, nothing is left running', async () => {
    await start();
    const before = await baseline(t);
    for (let i = 0; i < 5; i++) { await press(pen('ring')); type(box('Title') || box('What happened'), `ring ${i}`); await save(); }
    await press(pen('Wary friend')); await press(t.button(form(), 'Cancel'));
    const left = await leftovers(t, before);
    assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
});
