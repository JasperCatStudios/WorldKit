import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline, leftovers, setup } from './harness.mjs';

/*
 * Scenes with no place in Minds (Jessica, Dec 30): what was kept before a reading took the scene header's place gets it when the chat
 * opens, and what is left is named on the scene's own page, a stretch of messages at a time, with its messages to read first.
 */
for (const device of ['desktop', 'phone']) {
    const t = await setup({ device });
    const d = t.document;
    const { getSettings } = await t.load('src/settings.js');
    const C = await t.load('src/cognition.js');
    const { addRecord, emptyStore } = await t.load('src/cognition-store-core.js');
    const { renderCognitionView } = await t.load('src/ui-cognition.js');
    const bus = globalThis.__eventSource;
    C.initCognition();
    Object.assign(getSettings(), { enabled: true });
    getSettings().characters = ['Oswin', 'Maribel'].map(name => ({ id: `c-${name}`, name, aliases: [], images: [], category: 'Town' }));
    const [osw, mar] = ['c-Oswin', 'c-Maribel'];
    Object.assign(C.cognitionSettings(), { enabled: true, familyTrees: false, circles: false });
    const settle = async (ms = 400) => { for (let i = 0; i < 8; i++) { for (let k = 0; k < 40; k++) await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(ms / 8 + 2); } };
    let view; let nth = 0;
    const q = (s) => [...view.querySelectorAll(s)];
    const DAY = 'Monday, May 02, 1182';
    const head = (place) => `[ 🕰️ Time 07:24 AM | 🗓️ ${DAY} | ${place ? `📍 ${place} | ` : ''}🌫️ Fog ]`;
    const src = (n) => ({ type: 'chat', messageId: n, swipeId: 0, sendDate: `2026-12-0${n + 1}` });
    /** A chat of six messages, each with its header (and the place given, if any), and a store kept before places were filled. */
    const start = async (places, fill) => {
        d.body.replaceChildren();
        const chat = Array.from({ length: 6 }, (_, i) => ({ name: i % 2 ? 'Maribel' : 'Oswin', is_user: false, mes: `${head(places[i])}\n\nOswin said line ${i}.`, send_date: `2026-12-0${i + 1}`, swipe_id: 0, extra: {} }));
        const store = emptyStore();
        fill(store);
        const id = `places ${device} ${++nth}`;
        Object.assign(globalThis.__ctx, { chatId: id, chat, chatMetadata: { worldkit_cognition: JSON.parse(JSON.stringify(store)) } });
        await bus.emit('CHAT_CHANGED', id); await settle();
        view = d.createElement('div'); d.body.append(view);
        renderCognitionView(view); await settle();
    };
    const old = (s) => {
        addRecord(s, 'event', { summary: 'Oswin and Maribel mended the wheel', participants: [osw, mar], place: 'The Old Mill', date: DAY, source: src(1) });
        addRecord(s, 'memory', { holder: osw, title: 'Tired hands', summary: 'Oswin was tired', date: DAY, source: src(2) });
        addRecord(s, 'moment', { from: mar, to: osw, text: 'Maribel thanked Oswin', date: DAY, source: src(3) });
        addRecord(s, 'event', { summary: 'Oswin sang', participants: [osw], place: 'The Inn', date: DAY, source: src(4) });
        addRecord(s, 'memory', { holder: mar, title: 'The song', summary: 'Maribel liked the song', date: DAY, source: src(5) });
    };
    const press = async (b) => { assert.ok(b?.isConnected, 'it is there'); t.tap(b); await settle(); };
    const by = (sel, words) => q(sel).find(b => b.textContent.includes(words));
    const scenes = () => q('.snpc-cog-scene').map(b => b.querySelector('b').textContent);
    const heading = () => view.querySelector('.snpc-cog-page-head h4')?.textContent;
    const runs = () => q('.snpc-cog-place-run');

    test(`${device}: what was kept with no place takes its header's place when the chat opens`, async () => {
        await start(['', 'The Old Mill', 'Mill Yard', 'Mill Yard', 'The Inn', 'The Inn'], old);
        const s = C.cognitionStore();
        assert.equal(s.placesFilled, true);
        assert.deepEqual(s.memories.map(m => m.place), ['Mill Yard', 'The Inn']);
        assert.equal(s.moments[0].place, 'Mill Yard');
        assert.ok(!scenes().includes('Place not noted'), scenes().join(', '));
        assert.ok(scenes().includes('Mill Yard'));
        assert.equal(q('.snpc-cog-place').length, 0, 'no box where every scene has its place');
    });

    test(`${device}: a scene whose headers name no place is named by hand, a stretch at a time, after reading its messages`, async () => {
        await start(['', '', '', '', '', ''], old);
        assert.ok(scenes().includes('Place not noted'));
        await press(by('.snpc-cog-scene', 'Place not noted'));
        assert.equal(heading(), 'Place not noted');
        assert.equal(q('.snpc-cog-place').length, 1);
        assert.deepEqual(runs().map(r => r.querySelector('.snpc-cog-place-head b').textContent), ['Messages 2 to 3', 'Message 5']);
        const [first] = runs();
        assert.deepEqual([...first.querySelectorAll('.snpc-cog-place-picks button')].map(b => b.textContent.trim()), ['The Old Mill', 'The Inn']);
        await press(t.button(first, 'Read the 2 messages'));
        assert.deepEqual(q('.snpc-cog-place-run')[0].querySelectorAll('.snpc-rec-quote').length, 2);
        assert.match(q('.snpc-cog-place-run')[0].textContent, /Oswin said line 3\./);
        // What is typed stays through a redraw: a reply is read meanwhile.
        const box = q('.snpc-cog-place-run')[1].querySelector('input');
        box.focus(); box.value = 'The Bridge'; t.fire(box, 'input');
        C.changeCognition(s => addRecord(s, 'event', { summary: 'Maribel waved', participants: [mar], place: 'The Square', date: DAY, source: src(0) })); await settle(800);
        assert.equal(q('.snpc-cog-place-run')[1].querySelector('input').value, 'The Bridge');
        await press(t.button(q('.snpc-cog-place-run')[0], 'The Old Mill'));
        const s = C.cognitionStore();
        assert.equal(s.memories[0].place, 'The Old Mill');
        assert.equal(s.moments[0].place, 'The Old Mill');
        assert.equal(heading(), 'Place not noted', 'one stretch is left');
        assert.equal(runs().length, 1);
        await press(t.button(runs()[0], 'Save'));
        assert.equal(C.cognitionStore().memories[1].place, 'The Bridge');
        assert.equal(heading(), 'The Bridge', 'the scene is gone, and its new one opens');
        assert.ok(!scenes().includes('Place not noted'));
        assert.equal(q('.snpc-cog-page').length, 1);
    });

    test(`${device}: drawn again and again, the box is there once and nothing is left running`, async () => {
        await start(['', '', '', '', '', ''], old);
        await press(by('.snpc-cog-scene', 'Place not noted'));
        const before = await baseline(t);
        for (let i = 0; i < 4; i++) { await press(t.button(runs()[0], i % 2 ? 'Hide the messages' : 'Read the 2 messages')); renderCognitionView(view); await settle(); }
        assert.equal(q('.snpc-cog-place').length, 1);
        const left = await leftovers(t, before);
        assert.deepEqual([left.timers, left.intervals, left.frames, left.listeners], [0, 0, 0, 0]);
    });
}
