import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * The Vectors lists: the pencil puts an entry's own record right (a fight, a game, a rivalry record, a Cognition memory), and what is
 * being typed there stays while other things redraw the list and the menu around it.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
const errors = [];
console.warn = console.error = (...a) => { errors.push(a.map(String).join(' ')); };
// Ollama and SillyTavern's vector storage: everything asked of them works.
let asked = [];
globalThis.fetch = t.window.fetch = async (url, init) => { asked.push({ url: String(url), body: String(init?.body || '') }); return { ok: true, status: 200, json: async () => ({ hashes: [], metadata: [] }), text: async () => '' }; };
const { getSettings } = await t.load('src/settings.js');
const V = await t.load('src/vectors.js');
const { vectorSettings } = await t.load('src/vector-service.js');
const { mountVectorPanel, renderVectorsView } = await t.load('src/ui-vectors.js');
const talk = await t.load('src/talk-store.js');
const { talkRecallItem, talkEmbedText } = await t.load('src/talk-log.js');
const R = await t.load('src/rivalry.js');
const C = await t.load('src/cognition.js');
const { VECTORS_CHANGED_EVENT } = V;
const bus = globalThis.__eventSource;
V.initVectors();
getSettings().enabled = true;
getSettings().characters = ['Felix', 'Dimitri'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Lions' }));
C.cognitionSettings().enabled = true;
Object.assign(vectorSettings(), { enabled: true, autoVectorize: true });
for (const m of Object.values(vectorSettings().modules)) m.enabled = true;

const [WRONG, RIGHT] = ['Monday, December 28, 1192', 'Sunday, December 27, 1192'];
const spar = (more = {}) => ({ id: 't1', at: 5, title: 'Spar vs Dimitri', with: ['Dimitri'], sideA: ['Felix'], sideB: ['Dimitri'], date: WRONG, lines: [{ who: 'Felix', text: 'Again.' }], result: 'Dimitri won after 3 rounds', ...more });
const settle = async (ms = 2600) => { for (let i = 0; i < 12; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 12); } };
let n = 0;
let host;
async function start(device, kind, entry) {
    t.setDevice(device); errors.length = 0; asked = [];
    d.activeElement?.blur?.(); d.body.replaceChildren();
    Object.assign(globalThis.__ctx, { chatId: `chat ${++n}`, chatMetadata: {}, chat: [] });
    if (entry) talk.recordTalk(kind, entry);
    host = d.body.appendChild(d.createElement('div'));
    mountVectorPanel(host, kind, { embedded: true });
    await settle();
}
const row = () => host.querySelector('.snpc-vec-row');
const act = (title) => [...row().querySelectorAll('[role=button]')].find(b => b.title.startsWith(title));
const field = (label) => [...row().querySelectorAll('.snpc-cog-field')].find(f => f.querySelector('.snpc-cog-field-label').textContent === label)?.querySelector('input, select, textarea');
const type = (input, words) => { input.focus(); input.value = words; t.fire(input, 'input'); };
const fight = () => talk.listTalk('combat')[0];

for (const device of ['desktop', 'phone']) {
    for (const kind of ['combat', 'games']) {
        test(`${device}: ${kind}: the pencil corrects the date itself: the list, the search words and the story follow, the lines stay`, async () => {
            await start(device, kind, spar());
            assert.match(row().textContent, /Remembered.*December 28/);
            t.tap(act('Correct it')); await settle(100);
            assert.match(row().textContent, /The line said in it stays/);
            asked = [];
            type(field('Story date'), RIGHT);
            t.tap(t.button(row(), 'Save')); await settle();
            const e = talk.listTalk(kind)[0];
            assert.equal(row().querySelector('.snpc-vec-sub').textContent, `${RIGHT} · Dimitri won after 3 rounds`);
            assert.equal(field('Story date'), undefined, 'the form is closed');
            assert.match(row().textContent, /Remembered/, 'and it is remembered again with the new date');
            assert.ok(asked.some(a => /insert/.test(a.url) && a.body.includes(RIGHT) && !a.body.includes(WRONG)));
            for (const text of [talkRecallItem(e), talkEmbedText(e, kind)]) { assert.ok(text.includes(RIGHT) && !text.includes(WRONG)); assert.match(text, /Felix: Again\./); }
            assert.deepEqual(errors, []);
        });
    }

    test(`${device}: a date corrected before in the search words only is offered for the fight itself`, async () => {
        await start(device, 'combat', spar());
        await V.setEntry('combat', '', 't1', { text: talkEmbedText(spar({ date: RIGHT }), 'combat') }); await settle();
        assert.match(row().textContent, /You corrected only the words this fight is found by.*still says "Monday, December 28, 1192"/);
        t.tap(t.button(row(), `Change it to "${RIGHT}"`)); await settle();
        assert.equal(fight().date, RIGHT);
        assert.match(row().querySelector('.snpc-vec-sub').textContent, /December 27/);
        assert.doesNotMatch(row().textContent, /own search words|You corrected only/);
        assert.deepEqual(errors, []);
    });

    test(`${device}: what is typed stays while the list and the whole menu are redrawn`, async () => {
        await start(device, 'combat', spar());
        t.tap(act('Correct it')); await settle(100);
        const input = field('Story date');
        type(input, 'Sunday, Dec');
        talk.recordTalk('combat', spar({ id: 't0', at: 1, title: 'Older' })); await bus.emit(VECTORS_CHANGED_EVENT); await settle();
        assert.equal(d.activeElement, input); assert.equal(input.isConnected, true); assert.equal(input.value, 'Sunday, Dec');
        input.blur(); await settle(200);
        assert.equal(host.querySelectorAll('.snpc-vec-row').length, 2, 'the redraw that waited came');
        assert.equal(field('Story date'), input); assert.equal(input.value, 'Sunday, Dec');
        mountVectorPanel(host, 'combat', { embedded: true }); await settle(100);
        assert.equal(field('Story date'), input, 'also when the panel is made anew');
        assert.equal(host.querySelectorAll('.snpc-vec-correct').length, 1);
        t.tap(act('Correct it')); await settle(100);
        assert.equal(host.querySelectorAll('.snpc-vec-correct').length, 1, 'the pencil pressed again opens no second form');
        t.tap(t.button(row(), 'Cancel')); await settle(100);
        assert.equal(field('Story date'), undefined); assert.equal(fight().date, WRONG);
        assert.deepEqual(errors, []);
    });

    test(`${device}: a form left open does not reach another chat`, async () => {
        await start(device, 'combat', spar());
        t.tap(act('Correct it')); await settle(100);
        const input = field('Story date'); const save = t.button(row(), 'Save'); const warn = input.closest('.snpc-cog-form').querySelector('.snpc-cog-warn');
        Object.assign(globalThis.__ctx, { chatId: `other ${n}`, chatMetadata: {} });
        talk.recordTalk('combat', spar());
        type(input, RIGHT); t.tap(save); await settle(200);
        assert.equal(fight().date, WRONG); assert.match(warn.textContent, /nothing was saved/);
    });

    test(`${device}: a rivalry record is corrected itself`, async () => {
        await start(device, 'rivalry');
        R.addRecord({ kind: 'combat', game: 'Spar', sideA: ['You'], sideB: ['Dimitri'], userSide: 'A', player: 'You', winner: 'A', summary: 'You beat Dimitri.' }); await settle();
        t.tap(act('Correct it')); await settle(100);
        field('Who won').value = 'B'; type(field('What happened'), 'Dimitri beat You.');
        t.tap(t.button(row(), 'Save')); await settle();
        const r = R.listRecords()[0];
        assert.equal(r.winner, 'B'); assert.equal(r.summary, 'Dimitri beat You.');
        t.tap(act('Show the text')); await settle(100);
        assert.match(row().querySelector('.snpc-vec-text').textContent, /Dimitri beat You\./);
        assert.deepEqual(errors, []);
    });

    test(`${device}: a Cognition memory and what happened are corrected themselves`, async () => {
        await start(device, 'cognition');
        C.addByHand('memory', { holder: 'c-Felix', title: 'The spar', summary: 'Felix lost to Dimitri.', date: WRONG }); await settle();
        t.tap(act('Correct it')); await settle(100);
        type(field('Story date'), RIGHT);
        t.tap(t.button(row(), 'Save')); await settle();
        assert.equal(C.cognitionStore().memories[0].date, RIGHT); assert.match(row().querySelector('.snpc-vec-sub').textContent, /December 27/);
        C.changeCognition((s) => { s.memories = []; });
        C.addByHand('event', { summary: 'Felix sparred with Dimitri.', participants: ['c-Felix'], date: WRONG }); await settle();
        t.tap(act('Correct it')); await settle(100);
        type(field('Story date'), RIGHT);
        t.tap(t.button(row(), 'Save')); await settle();
        assert.equal(C.cognitionStore().events[0].date, RIGHT); assert.match(row().querySelector('.snpc-vec-sub').textContent, /December 27/);
        assert.deepEqual(errors, []);
    });

    test(`${device}: the Vectors menu draws with a form open, and leaves nothing running`, async () => {
        await start(device, 'combat', spar());
        host.remove();
        const before = await baseline(t);
        const view = d.body.appendChild(d.createElement('div'));
        renderVectorsView(view); t.tap([...view.querySelectorAll('[role=button], button')].find(b => b.dataset.view === 'combat')); await settle(200);
        host = view;
        t.tap(act('Correct it')); await settle(100);
        const input = field('Story date'); type(input, 'Sun'); input.blur();
        await bus.emit(VECTORS_CHANGED_EVENT); await settle(200);
        assert.equal(field('Story date'), input); assert.equal(input.value, 'Sun');
        t.tap(t.button(row(), 'Cancel')); view.remove(); await settle(200);
        const left = await leftovers(t, before);
        assert.equal(left.timers, 0); assert.equal(left.intervals, 0); assert.equal(left.listeners, 0);
        assert.deepEqual(errors, []);
    });
}
