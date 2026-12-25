import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';
import { play } from '../drill-bots/robots.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runDrillGame } = await t.load('modules/activities/games/drill-game-ui.js');
const { runExam } = await t.load('modules/activities/games/exam-ui.js');
const { normalizeDrill } = await t.load('src/activity-drill-core.js');
const { WORLD_DRILLS } = await t.load('src/drill-presets.js');
const { DRILLS, worldOfGame } = await t.load('src/drill-games/index.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
await t.load('modules/combat/combat-window.js');   // listens to the page once, for good
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });
const main = () => win.main;
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(done => setImmediate(done)); t.advance(20); await new Promise(done => setImmediate(done)); };
/** The game is ready once its cast has been read. */
async function ready(h) { for (let i = 0; i < 200 && !h.stage; i++) await settle(); assert.ok(h.stage, 'the game is ready'); return h; }
function start(game, extra = {}) {
    const calls = { again: 0, leave: 0 };
    const h = runDrillGame(win, { partner: 'Mira', label: 'Drill', drill: normalizeDrill({ id: `g-${game}`, game }), difficulty: 'easy', subject: 'swords', subjectLabel: 'Swords', rng: seeded(5), onLeave: () => calls.leave++, onAgain: () => calls.again++, ...extra });
    return { h, calls };
}
/** Plays with the action button alone, through the page's own keys. */
function playOut(h, care = 1, limit = 60 * 200) {
    let held = false;
    for (let n = 0; n < limit && !h.run.over; n++) {
        const i = play(h.run.state, 'key', care);
        if (Boolean(i.hold) !== held) { held = Boolean(i.hold); t.fire(t.document.body, held ? 'keydown' : 'keyup', { code: 'Space', key: ' ' }); }
        t.advance(16);
    }
    if (held) t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' });
}
const clear = () => { main().replaceChildren(document.createElement('div')); t.advance(300); };

for (const device of ['desktop', 'phone']) {
    test(`${device}: every drill game opens with its words, waits for Start, runs, and leaves nothing behind`, async () => {
        t.setDevice(device);
        const before = await baseline(t);
        for (const id of Object.keys(DRILLS)) {
            const { h } = start(id); await ready(h);
            assert.equal(main().querySelectorAll('.snpc-dgame').length, 1); assert.equal(main().querySelectorAll('.snpc-dgame-view canvas').length, 1, id);
            assert.doesNotMatch(main().textContent, /\{teacher\}|undefined/, id);
            t.advance(1000); assert.equal(h.run.state.t, 0, `${id} waits for Start`);
            main().querySelector('.snpc-dgame-card button').click(); t.advance(1200);
            assert.ok(h.run.state.t > 0.5, `${id} runs`); assert.equal(main().querySelector('.snpc-dgame-card'), null);
            clear();
        }
        const left = await leftovers(t, before);
        assert.equal(left.frames, 0); assert.equal(left.listeners, 0, JSON.stringify(left.by)); assert.equal(left.intervals || 0, 0);
    });
}

for (const id of ['sword', 'faith', 'hakuda', 'skin', 'training']) {
    test(`${id} (${worldOfGame(id)}): played to the end with Space alone, with stars, points and one Drill again`, async () => {
        t.setDevice('desktop');
        const { h, calls } = start(id); await ready(h);
        main().querySelector('.snpc-dgame-card button').click();
        playOut(h); assert.equal(h.run.over, true); t.advance(1200);
        const card = main().querySelector('.snpc-act-result'); assert.ok(card);
        assert.match(card.textContent, /★/); assert.match(card.textContent, new RegExp(`${h.run.points} points`)); assert.ok(h.run.results.length === 10);
        t.button(card, 'Drill again').click(); assert.equal(calls.again, 1);
        clear();
    });
}

test('the game waits while somebody types, and goes on afterwards', async () => {
    const { h } = start('guard'); await ready(h);
    main().querySelector('.snpc-dgame-card button').click(); t.advance(800);
    const box = document.createElement('input'); win.root.append(box); box.focus(); t.advance(400);
    const at = h.run.state.t; t.advance(2000); assert.equal(h.run.state.t, at, 'it stands still');
    box.remove(); t.document.body.focus(); t.advance(800); assert.ok(h.run.state.t > at, 'it goes on');
    clear();
});

test('an exam of drill games: one game, harder each time, judged by its stars, with the examiner as teacher', async () => {
    const drills = { lance: normalizeDrill(WORLD_DRILLS.fe.lance) };
    const plan = [{ drill: 'lance', difficulty: 'easy', need: 0.55, game: 'dance' }, { drill: 'lance', difficulty: 'normal', need: 0.55, game: 'dance' }];
    const exam = runExam(win, { examiner: 'Mira', label: 'Exam', subject: 'swords', subjectLabel: 'Lance', fromRung: 'E', toRung: 'D', credentialName: 'Seal', plan, drills, words: { exam: 'Exam', examiner: 'Examiner', credential: 'Seal' }, rng: seeded(3), onLeave() {}, onAgain() {} });
    assert.match(main().textContent, /Dance of Distance/); assert.doesNotMatch(main().textContent, /twist/i);
    t.button(main(), 'Begin').click(); await ready(exam.drill());
    main().querySelector('.snpc-dgame-card button').click(); playOut(exam.drill()); t.advance(1200);
    assert.match(main().textContent, /Test 1 passed/);
    t.button(main(), 'Next test').click(); t.button(main(), 'Begin').click(); await ready(exam.drill());
    main().querySelector('.snpc-dgame-card button').click(); t.advance(60000); 
    assert.match(main().textContent, /not passed/, 'doing nothing fails it');
    clear();
});

test('an exam with the bow is shot at the Archery Range', async () => {
    const drills = { bow: normalizeDrill(WORLD_DRILLS.fe.bow) };
    const exam = runExam(win, { examiner: 'Mira', label: 'Exam', subject: 'bow', subjectLabel: 'Bow', fromRung: 'E', toRung: 'D', credentialName: 'Seal', plan: [{ drill: 'bow', difficulty: 'easy', need: 0.5, range: 'longbow' }], drills, words: { exam: 'Exam', examiner: 'Examiner', credential: 'Seal' }, rng: seeded(3), onLeave() {}, onAgain() {} });
    t.button(main(), 'Begin').click(); for (let i = 0; i < 20; i++) { await settle(); t.advance(200); }
    assert.ok(main().querySelector('.snpc-archery'), 'the range opens'); assert.equal(exam.drill().run.weapon.id, 'longbow');
    clear();
});
