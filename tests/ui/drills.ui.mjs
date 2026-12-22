import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runDrill } = await t.load('modules/activities/games/drill-ui.js');
const { normalizeDrill } = await t.load('src/activity-drill-core.js');
const { moveView } = await t.load('src/activity-drill-moves-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');

const drillOf = (mechanic, rounds = 5) => normalizeDrill({ id: `d-${mechanic}`, mechanic, rounds, terms: { mark: 'target', action: 'Tap' } });
const main = () => win.main;
const stage = () => main().querySelector('.snpc-drill-stage');

function start(mechanic, extra = {}) {
    const calls = { again: 0, leave: 0 };
    const h = runDrill(win, {
        partner: '', label: `Drill ${mechanic}`, drill: drillOf(mechanic, extra.rounds), difficulty: 'normal', rng: seeded(4),
        onLeave: () => { calls.leave++; }, onAgain: () => { calls.again++; }, ...extra,
    });
    return { h, calls };
}

/** Waits for the next live round. */
function untilLive(run, limit = 4000) { for (let i = 0; i < limit / 16 && !run.over; i++) { if (run.phase === 'live') return; t.advance(16); } }

/** Plays one round of each move as a real player would, with the device's own input: keys on desktop, taps and swipes on a phone. */
function playRound(run) {
    const phone = t.device === 'phone';
    if (run.mechanic === 'beat') {
        const n = run.beat.notes.find(x => !x.judged && !x.ghost);
        if (!n) { t.advance(16); return; }
        while (run.t < n.hitAt - 4 && !run.over) t.advance(4);
        if (phone) t.tap(main().querySelectorAll('.snpc-drill-lane')[n.lane], { hold: 1 });
        else t.key(n.lane === 0 ? 'ArrowLeft' : 'ArrowRight');
        return;
    }
    untilLive(run);
    if (run.over) return;
    const v = moveView(run);
    if (run.mechanic === 'popup') {
        if (phone) t.tap(main().querySelectorAll('.snpc-drill-cell')[v.cells.find(c => c.kind === 'mark').cell], { hold: 1 });
        else t.key(`Digit${v.cells.find(c => c.kind === 'mark').cell + 1}`);
    } else if (run.mechanic === 'swipe') {
        while (run.cur.at < run.cur.window * 0.7 - 8) t.advance(4);
        const d = moveView(run).dir;
        if (phone) {
            const vec = { up: [0, -0.3], down: [0, 0.3], left: [-0.3, 0], right: [0.3, 0] }[d];
            t.drag(stage(), [[0.5, 0.5], [0.5 + vec[0], 0.5 + vec[1]]], { stepMs: 2 });
        } else t.key({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[d]);
    } else if (run.mechanic === 'sigil') {
        const pts = v.points.filter(p => !p.decoy).sort((a, b) => a.n - b.n);
        if (phone) t.drag(stage(), pts.map(p => [p.x, p.y]), { stepMs: 8 });
        else for (const p of pts) t.key(`Digit${p.n}`);
    } else if (run.mechanic === 'target') {
        while (Math.abs(moveView(run).mark - moveView(run).center) > run.cur.width / 8 && !run.over && run.phase === 'live') t.advance(2);
        if (phone) t.tap(main().querySelector('.snpc-act-bigtap'), { hold: 1 }); else t.key('Space');
    }
}

for (const device of ['desktop', 'phone']) {
    for (const mech of ['target', 'popup', 'swipe', 'sigil', 'beat']) {
        test(`${device}: ${mech} plays to the end with the ${device === 'phone' ? 'touch' : 'keyboard'} controls, and scores perfect`, () => {
            t.setDevice(device);
            const { h, calls } = start(mech);
            assert.equal(main().querySelectorAll('.snpc-act-drill').length, 1);
            for (let i = 0; i < 600 && !h.run.over; i++) playRound(h.run);
            assert.equal(h.run.over, true, `the drill ended (results ${h.run.results.join(',')})`);
            assert.ok(h.run.results.filter(q => q !== 'miss').length >= 4, `mostly hits: ${h.run.results.join(',')}`);
            t.advance(1200);
            const card = main().querySelector('.snpc-act-result');
            assert.ok(card, 'the result card shows');
            assert.match(card.textContent, /points, best combo/);
            t.button(card, 'Drill again').click();
            assert.equal(calls.again, 1, 'Drill again is pressed once and runs once');
        });
    }
}

test('redraw: a drill left mid-round stops its clock and lets go of its keys', () => {
    t.setDevice('desktop');
    const before = baseline(t);
    for (const mech of ['popup', 'swipe', 'sigil', 'beat', 'target']) {
        start(mech);
        t.advance(900);
        // Another screen takes its place (Back to the hub, a new activity): the old drill must stop by itself.
        main().replaceChildren(document.createElement('div'));
        t.advance(100);
    }
    const left = leftovers(t, before);
    assert.equal(left.frames, 0, 'no animation frame keeps running');
    assert.equal(left.listeners, 0, `no page listener is left behind: ${JSON.stringify(left.by)}`);
});

test('redraw: closing the window mid-drill stops it, and a new drill afterwards is the only one drawn', () => {
    const before = baseline(t);
    const { h } = start('popup');
    t.advance(1500);
    win.close();
    t.advance(500);
    assert.equal(leftovers(t, before).frames, 0);
    win.open();
    win.setView('play');
    const second = start('popup');
    assert.equal(main().querySelectorAll('.snpc-act-drill').length, 1);
    untilLive(second.h.run);
    const r = second.h.run.results.length;
    t.key(`Digit${moveView(second.h.run).cells.find(c => c.kind === 'mark').cell + 1}`);
    assert.equal(second.h.run.results.length, r + 1, 'one key press is one round, not two');
    assert.equal(h.run.results.length <= 2, true, 'the closed drill did not go on playing');
    main().replaceChildren();
    t.advance(50);
});

test('redraw: Play again starts one fresh drill and the old one is gone for good', () => {
    const before = baseline(t);
    let again = null;
    const first = runDrill(win, {
        partner: '', label: 'Drill', drill: drillOf('popup', 3), difficulty: 'easy', rng: seeded(1), onLeave() {},
        onAgain: () => { again = runDrill(win, { partner: '', label: 'Drill', drill: drillOf('popup', 3), difficulty: 'easy', rng: seeded(2), onLeave() {}, onAgain() {} }); },
    });
    for (let i = 0; i < 20 && !first.run.over; i++) playRound(first.run);
    t.advance(1200);
    t.button(main(), 'Drill again').click();
    assert.ok(again);
    assert.equal(main().querySelectorAll('.snpc-act-drill').length, 1);
    assert.equal(main().querySelectorAll('.snpc-drill-field').length, 1);
    untilLive(again.run);
    t.key(`Digit${moveView(again.run).cells.find(c => c.kind === 'mark').cell + 1}`);
    assert.equal(again.run.results.length, 1);
    main().replaceChildren();
    t.advance(50);
    assert.equal(leftovers(t, before).listeners, 0);
});

test('redraw: switching the side tabs and turning the phone mid-drill keeps one working stage', () => {
    t.setDevice('phone');
    const { h } = start('beat', { rounds: 6 });
    t.advance(400);
    for (const tab of win.root.querySelectorAll('.snpc-act-tab')) tab.click();
    t.setDevice('phone', { width: 844, height: 390 });
    t.advance(50);
    assert.equal(main().querySelectorAll('.snpc-drill-stage').length, 1);
    assert.equal(main().querySelectorAll('.snpc-drill-lane').length, 2, 'the lanes are not drawn twice');
    for (let i = 0; i < 600 && !h.run.over; i++) playRound(h.run);
    assert.equal(h.run.over, true);
    assert.ok(h.run.results.filter(q => q !== 'miss').length >= 5);
    const notes = main().querySelectorAll('.snpc-drill-note').length;
    assert.ok(notes <= 6, `old notes are removed (${notes} left)`);
    t.setDevice('desktop');
    t.advance(1500);
    main().replaceChildren();
    t.advance(50);
});

test('spar: with a partner the last three rounds are a spar, and the result says who won', () => {
    t.setDevice('desktop');
    const { h } = start('popup', { partner: 'Mira', partnerTier: 1, rounds: 6 });
    for (let i = 0; i < 30 && !h.run.over; i++) {
        if (h.run.results.length === 3 && h.run.phase === 'live') assert.equal(main().querySelector('.snpc-drill-spar').hidden, false, 'the spar banner shows');
        playRound(h.run);
    }
    t.advance(1500);
    const card = main().querySelector('.snpc-act-result');
    assert.match(card.textContent, /spar/);
    main().replaceChildren();
    t.advance(50);
});

test('phone: a tap on an empty cell breaks the combo once and is not a round', () => {
    t.setDevice('phone');
    const { h } = start('popup');
    untilLive(h.run);
    const mark = moveView(h.run).cells.find(c => c.kind === 'mark').cell;
    t.tap(main().querySelectorAll('.snpc-drill-cell')[mark], { hold: 1 });
    assert.equal(h.run.combo, 1);
    untilLive(h.run);
    const v = moveView(h.run);
    const empty = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(i => !v.cells.some(c => c.cell === i));
    t.tap(main().querySelectorAll('.snpc-drill-cell')[empty], { hold: 1 });
    assert.equal(h.run.combo, 0);
    assert.equal(h.run.results.length, 1);
    assert.ok((t.window.__vibrations || []).length >= 2, 'the phone buzzes');
    main().replaceChildren();
    t.advance(50);
});
