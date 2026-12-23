import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';
import { makePlayer } from './players.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runExam } = await t.load('modules/activities/games/exam-ui.js');
const { normalizeDrill } = await t.load('src/activity-drill-core.js');
const { examPlan } = await t.load('src/activity-exam-core.js');
const { moveView } = await t.load('src/activity-drill-moves-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const { untilLive, playRound } = makePlayer(t, win, moveView);

const drills = { sword: normalizeDrill({ id: 'sword', label: 'Sword', mechanic: 'swipe', rounds: 5, terms: { mark: 'post', action: 'Strike' } }) };
const plan = examPlan({ exam: { testsMin: 3 } }, { tier: 0 }, ['sword'], drills);
const main = () => win.main;

function sit(extra = {}) {
    const calls = { leave: 0, again: 0 };
    const exam = runExam(win, {
        examiner: 'Mira', label: 'Exam', subject: 'swords', subjectLabel: 'Swordplay', fromRung: 'E', toRung: 'D', credentialName: 'Officer Writ',
        plan, drills, words: { exam: 'Exam', examiner: 'Examiner', credential: 'Writ' }, rng: seeded(3),
        onLeave: () => calls.leave++, onAgain: () => calls.again++, ...extra,
    });
    return { exam, calls };
}
const press = (text) => { const b = t.button(main(), text); assert.ok(b, `a "${text}" button (have: ${t.buttons(main()).join(' | ')})`); b.click(); };
const playTest = (exam, well = true) => {
    const run = exam.drill().run;
    for (let i = 0; i < 800 && !run.over; i++) { if (well) playRound(run); else t.advance(50); }
    t.advance(1000);
};

for (const device of ['desktop', 'phone']) {
    test(`${device}: a gauntlet of different moves, stamped on the scorecard, with a second chance after a perfect test`, async () => {
        t.setDevice(device);
        const { exam } = sit();
        assert.equal(main().querySelectorAll('.snpc-exam-row').length, 3, 'three rows on the scorecard');
        assert.equal(main().querySelector('.snpc-exam-row.is-now') !== null, true);
        press('Begin');
        assert.equal(exam.drill().run.mechanic, 'swipe');
        playTest(exam);
        assert.match(main().textContent, /Test 1 passed/);
        assert.ok(main().querySelector('.snpc-exam-stamp.is-passed.is-new'), 'the new stamp shows');
        assert.match(main().textContent, /second chance/i);
        press('Next test');
        press('Begin');
        const second = exam.drill().run;
        assert.notEqual(second.mechanic, 'swipe', 'the second test is another move');
        assert.ok(second.twist, 'with a twist');
        // Fail it on purpose: the held second chance is offered.
        playTest(exam, false);
        assert.match(main().textContent, /Test 2 not passed/);
        press('Use the second chance');
        press('Begin');
        playTest(exam);
        assert.match(main().textContent, /Test 2 passed/);
        press('Next test');
        press('Begin');
        playTest(exam);
        press('See the exam result');
        assert.match(main().textContent, /Exam: passed/);
        assert.equal(main().querySelectorAll('.snpc-exam-stamp.is-passed').length, 3, 'the scorecard stays on the result with three stamps');
        assert.equal(main().querySelectorAll('.snpc-exam-sheet').length, 1, 'one scorecard, not two');
    });
}

test('without a second chance the first failed test ends the exam', async () => {
    t.setDevice('desktop');
    const { exam } = sit();
    press('Begin');
    playTest(exam, false);
    assert.match(main().textContent, /Test 1 not passed/);
    assert.equal(t.button(main(), 'Use the second chance'), undefined);
    press('See the exam result');
    assert.match(main().textContent, /not passed/);
});

test('redraw: a card button answers once, and closing the window mid-test leaves nothing running', async () => {
    const before = await baseline(t);
    const { exam } = sit();
    const begin = t.button(main(), 'Begin');
    begin.click();
    begin.click();
    assert.equal(main().querySelectorAll('.snpc-act-drill').length, 1, 'a double press of Begin starts one drill');
    untilLive(exam.drill().run);
    win.close();
    t.advance(500);
    main().replaceChildren();
    const left = (await leftovers(t, before));
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
    win.open();
    win.setView('play');
});
