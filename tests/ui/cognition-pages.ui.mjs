import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * Cognition as pages of the menu and tabs of a character: each view keeps its own page, secrets are found and changed in one place, a
 * character's Relationships tab says both sides with before and now, and groups are read there and changed on their own page.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const { getSettings } = await t.load('src/settings.js');
const C = await t.load('src/cognition.js');
const K = await t.load('src/cognition-kin.js');
const { addRecord } = await t.load('src/cognition-store-core.js');
const { renderCognitionView, showInCognition, openFamilyPage } = await t.load('src/ui-cognition.js');
const bus = globalThis.__eventSource;
C.initCognition();
const [ilsa, corvin, sable] = ['c-Ilsa', 'c-Corvin', 'c-Sable'];
Object.assign(getSettings(), { enabled: true });
Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: true, circles: true });
const settle = async (ms = 400) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
let nth = 0;
const person = (name, ties = []) => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Harbour', ties });
const start = async (fill = () => {}) => {
    d.body.replaceChildren();
    getSettings().characters = [person('Ilsa', [{ to: corvin, name: 'Corvin', label: 'brother', note: '' }]), person('Corvin'), person('Sable')];
    K.saveDefaultWorld({
        people: [{ key: `c:${ilsa}`, id: ilsa, name: 'Ilsa' }],
        circles: [{ id: 'a', name: 'Night Boats', members: [{ key: `c:${ilsa}`, role: 'captain' }] }, { id: 'b', name: 'Harbour Watch', members: [] }, { id: 'e', name: 'Bakers', members: [{ key: `c:${ilsa}`, role: 'member' }] }],
        conflicts: [{ id: 'x', a: 'a', b: 'b', kind: 'war', about: 'the quay' }], standing: [{ a: 'a', b: 'b', score: -80 }],
    });
    const id = `pages ${++nth}`;
    Object.assign(globalThis.__ctx, { chatId: id, chat: Array.from({ length: 4 }, (_, i) => ({ name: 'Ilsa', mes: 'x', send_date: `2026-12-0${i + 1}`, swipe_id: 0, extra: {} })), chatMetadata: {} });
    await bus.emit('CHAT_CHANGED', id); await settle();
    C.changeCognition(fill); await settle();
};
const page = async (what) => { const v = d.createElement('div'); d.body.append(v); renderCognitionView(v, what); await settle(); return v; };
const person1 = (part) => page({ page: 'person', part, char: getSettings().characters[0] });
const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
const type = async (box, words) => { box.focus(); box.value = words; t.fire(box, 'input'); await settle(); };
const by = (v, sel, words) => [...v.querySelectorAll(sel)].find(b => b.textContent.includes(words));
const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, sendDate: `2026-12-0${n + 1}` });
const secrets = (s) => {
    const a = addRecord(s, 'event', { summary: 'Ilsa sank the ferry', participants: [ilsa, sable], secret: { owners: [ilsa] }, place: 'The Quay', source: src(1) });
    addRecord(s, 'knowledge', { holder: ilsa, event_id: a.id, source: src(1) });
    addRecord(s, 'knowledge', { holder: corvin, event_id: a.id, source: src(1) });
    addRecord(s, 'event', { summary: 'Sable forged the ledger', participants: [sable], secret: { owners: [sable] }, source: src(2) });
    addRecord(s, 'event', { summary: 'Everyone ate supper', participants: [ilsa, sable], source: src(2) });
};
const rows = (v) => [...v.querySelectorAll('.snpc-sec-row')].map(r => r.querySelector('.snpc-cog-entry-title').textContent);

test('each view keeps its own page through a change of the record', async () => {
    await start(secrets);
    const views = { timeline: await page({ page: 'timeline' }), secrets: await page({ page: 'secrets' }), family: await page({ page: 'family' }), settings: await page({ page: 'settings' }) };
    for (let i = 0; i < 3; i++) { C.addByHand('event', { summary: `More ${i}` }); for (const v of Object.values(views)) renderCognitionView(v); await settle(); }
    for (const [k, v] of Object.entries(views)) { assert.equal(v.dataset.page, k); assert.equal(v.querySelectorAll('.snpc-cog-top').length, 1, k); assert.equal(v.querySelectorAll('.snpc-cog-live').length, 1, k); }
    assert.ok(views.timeline.querySelector('.snpc-cog-spine'));
    assert.ok(!views.secrets.querySelector('.snpc-cog-spine'));
    assert.equal(rows(views.secrets).length, 2);
    assert.ok(by(views.family, '.snpc-cog-tabs button', 'Groups'));
});

test('a tab pressed on one page leaves the other pages where they were', async () => {
    await start(secrets);
    const family = await page({ page: 'family' });
    const time = await page({ page: 'timeline' });
    await press(by(family, '.snpc-cog-tabs button', 'Groups'));
    assert.ok(family.querySelector('.snpc-gr-list'));
    renderCognitionView(time); await settle();
    assert.ok(time.querySelector('.snpc-cog-spine'));
    await press(by(time, '.snpc-cog-tabs button', 'Story record'));
    renderCognitionView(family); await settle();
    assert.ok(family.querySelector('.snpc-gr-list'));
    await press(by(time, '.snpc-cog-tabs button', 'Scenes'));
});

test('secrets: newest first, found by a word or a name, by who keeps them, and nothing else is listed', async () => {
    await start(secrets);
    const v = await page({ page: 'secrets' });
    assert.deepEqual(rows(v), ['Sable forged the ledger', 'Ilsa sank the ferry']);
    assert.match(v.querySelectorAll('.snpc-sec-row')[1].textContent, /Kept by Ilsa.*known to Corvin/);
    await type(v.querySelector('.snpc-sec-find'), 'corvin');
    assert.deepEqual(rows(v), ['Ilsa sank the ferry']);
    assert.equal(d.activeElement, v.querySelector('.snpc-sec-find'), 'the search keeps the caret');
    await type(v.querySelector('.snpc-sec-find'), '');
    const whose = v.querySelector('[aria-label="Whose secrets"]');
    whose.value = sable; t.fire(whose, 'change'); await settle();
    assert.deepEqual(rows(v), ['Sable forged the ledger']);
});

test('a secret is added there, its keeper knows it, and an open one stays open when the story adds more', async () => {
    await start(secrets);
    const v = await page({ page: 'secrets' });
    const head = () => by(v, '.snpc-sec-row .snpc-cog-entry-head', 'sank the ferry');
    await press(head());
    assert.ok(t.button(v, 'Who knew'));
    C.addByHand('event', { summary: 'Corvin burned the map', secret: { owners: [corvin] } }); await settle();
    assert.equal(rows(v).length, 3);
    assert.ok(t.button(v, 'Who knew'), 'still open');
    const mine = await person1('secrets');
    await press(t.button(mine, 'Add a secret'));
    const words = () => [...mine.querySelectorAll('.snpc-cog-editing .snpc-cog-field')].find(f => /^(What happened|Summary)/.test(f.textContent)).querySelector('input, textarea');
    const box = words();
    box.value = 'Ilsa hid the key'; t.fire(box, 'input');
    C.addByHand('event', { summary: 'Something else' }); await settle();
    assert.equal(words().value, 'Ilsa hid the key', 'what is typed stays through a change');
    await press([...mine.querySelectorAll('.snpc-cog-editing button')].find(b => b.textContent.trim() === 'Add'));
    const ev = C.cognitionStore().events.find(e => e.summary === 'Ilsa hid the key');
    assert.deepEqual(ev.secret.owners, [ilsa]);
    assert.ok(C.cognitionStore().knowledge.some(k => k.event_id === ev.id && k.holder === ilsa));
    assert.equal(mine.querySelectorAll('.snpc-cog-editing').length, 0);
});

test('a character\'s secrets: kept, known and kept from them, each in its own list', async () => {
    await start(secrets);
    const text = async (i) => (await page({ page: 'person', part: 'secrets', char: getSettings().characters[i] })).textContent;
    assert.match(await text(0), /Kept by Ilsa/);
    assert.match(await text(1), /Others' secrets Corvin knows/);
    const s = await text(2);
    assert.match(s, /Kept by Sable/); assert.match(s, /About Sable, kept from them/);
});

test('relationships: before and now on one card, both changed in one form', async () => {
    await start(s => addRecord(s, 'relationship', { from: corvin, to: ilsa, status: 'Worried for her', source: src(1) }));
    const v = await person1('ties');
    await press(by(v, '.snpc-cog-orbit button', 'Corvin'));
    const sides = [...v.querySelectorAll('.snpc-cog-side')];
    assert.equal(sides.length, 2);
    assert.match(sides[0].textContent, /Ilsa about Corvin.*Ilsa's brother/);
    assert.match(sides[1].textContent, /Corvin about Ilsa.*Not written.*Worried for her/);
    await press(t.button(sides[0], 'Edit'));
    const first = v.querySelector('.snpc-per-pair .snpc-cog-field-text input');
    assert.equal(first.value, 'brother');
    first.value = 'twin brother'; t.fire(first, 'input');
    await press(t.button(v.querySelector('.snpc-per-pair'), 'Save'));
    assert.equal(getSettings().characters[0].ties[0].label, 'twin brother');
    assert.match(v.querySelector('.snpc-cog-side').textContent, /Ilsa's twin brother/);
});

test('groups on a character are read, with how each is doing, and the name opens the group to change it', async () => {
    await start();
    const v = await person1('ties');
    const groups = [...v.querySelectorAll('.snpc-per-group')];
    assert.equal(groups.length, 2);
    const boats = groups.find(g => /Night Boats/.test(g.textContent));
    assert.match(boats.querySelector('.snpc-per-group-ties').textContent, /At war with Harbour Watch/i);
    assert.match(groups.find(g => /Bakers/.test(g.textContent)).textContent, /No conflicts/);
    for (const g of groups) assert.equal(g.querySelectorAll('select, input, textarea').length, 0, 'read only');
    K.setGroupTieByHand('a', 'b', 'neutral'); renderCognitionView(v); await settle();
    assert.match([...v.querySelectorAll('.snpc-per-group')].find(g => /Night Boats/.test(g.textContent)).textContent, /No conflicts/);
    const family = await page({ page: 'family' });
    await press(by(v, '.snpc-gr-link', 'Night Boats'));
    renderCognitionView(family); await settle();
    assert.equal(family.querySelector('.snpc-gr-title')?.textContent, 'Night Boats');
    openFamilyPage('circles', ''); renderCognitionView(family); await settle();
    assert.equal(family.querySelectorAll('.snpc-gr-title').length, 0);
    assert.ok(family.querySelectorAll('.snpc-gr-card').length >= 3);
});

test('with groups and families switched off, neither is on a character or the family page', async () => {
    await start();
    Object.assign(C.cognitionSettings(), { familyTrees: false, circles: false });
    const v = await person1('ties');
    assert.ok(!/Family|Groups/.test([...v.querySelectorAll('h4')].map(h => h.textContent).join()));
    assert.match((await page({ page: 'family' })).textContent, /both switched off/);
    Object.assign(C.cognitionSettings(), { familyTrees: true, circles: true });
});

test('with no chat open each page says so, and the card\'s own ties can still be changed', async () => {
    await start();
    Object.assign(globalThis.__ctx, { chatId: '', chat: [], chatMetadata: {} }); await bus.emit('CHAT_CHANGED', ''); await settle();
    assert.match((await page({ page: 'timeline' })).textContent, /Open a chat to see its timeline/);
    assert.match((await page({ page: 'secrets' })).textContent, /Open a chat to see its secrets/);
    const v = await person1('ties');
    assert.match(v.textContent, /Before the story/);
    assert.match(v.textContent, /Night Boats/);
});

test('from elsewhere, a scene opens on the timeline', async () => {
    await start(secrets);
    const time = await page({ page: 'timeline' });
    await press(by(time, '.snpc-cog-tabs button', 'Story record'));
    showInCognition({ messageId: 1 }); renderCognitionView(time); await settle();
    assert.ok(time.querySelector('.snpc-cog-spine'));
});
