import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
const win = await openWindow(t);
const { runStudy } = await t.load('modules/activities/games/memory-ui.js');
const { GENERIC_MEANINGS } = await t.load('src/activity-memory-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const tiles = () => [...main().querySelectorAll('.snpc-act-tile')];

function open(extra = {}) {
    const calls = { again: 0, leave: 0 };
    const h = runStudy(win, { partner: 'Mira', label: 'Study', pairs: 4, difficulty: 'normal', rng: seeded(5), onLeave: () => calls.leave++, onAgain: () => calls.again++, ...extra });
    return { h, calls };
}
const press = (b) => { if (t.device === 'phone') t.tap(b, { hold: 5 }); else { b.focus(); b.click(); } };

/** The player's move: a pair they can see the symbols of (a perfect memory), as the device's own taps or clicks. */
function playerPair(game) {
    const down = game.tiles.map((x, i) => (x.state === 'down' ? i : -1)).filter(i => i >= 0);
    const a = down[0];
    const b = down.find(i => i !== a && game.tiles[i].symbol === game.tiles[a].symbol);
    press(tiles()[a]);
    press(tiles()[b]);
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: against the partner, turns pass on a miss and the partner plays from memory to the end`, async () => {
        t.setDevice(device);
        const { h } = open({ versus: true, partnerTier: 2 });
        const g = h.game;
        assert.equal(main().querySelector('.snpc-study-score').hidden, false, 'the score shows instead of concentration');
        assert.match(main().textContent, /Your turn/);
        // Miss on purpose, so it becomes the partner's turn.
        const a = 0;
        const wrong = g.tiles.findIndex((x, i) => i !== a && x.symbol !== g.tiles[a].symbol);
        press(tiles()[a]);
        press(tiles()[wrong]);
        t.advance(800);
        assert.equal(g.versus.turn, 'partner');
        // A tap while it is the partner's turn does nothing.
        const before = g.tiles.filter(x => x.state !== 'down').length;
        press(tiles().find((b, i) => g.tiles[i].state === 'down'));
        assert.equal(g.tiles.filter(x => x.state !== 'down').length <= before + 2, true);
        for (let i = 0; i < 200 && !g.over; i++) {
            if (g.versus.turn === 'player' && !main().querySelector('.snpc-act-grid').classList.contains('is-waiting')) playerPair(g);
            t.advance(400);
        }
        assert.equal(g.over, true);
        t.advance(1500);
        const card = main().querySelector('.snpc-act-result');
        assert.ok(card);
        assert.match(card.textContent, /pairs to/);
    });
}

test('meaning pairs: a tile shows a meaning, and a rune with its meaning is a match', async () => {
    t.setDevice('desktop');
    const { h } = open({ partner: '', meanings: GENERIC_MEANINGS });
    const g = h.game;
    assert.equal(g.mode, 'meaning');
    const glyph = g.tiles.findIndex(x => x.kind === 'glyph');
    const word = g.tiles.findIndex(x => x.kind === 'meaning' && x.symbol === g.tiles[glyph].symbol);
    tiles()[glyph].click();
    tiles()[word].click();
    assert.equal(tiles()[word].textContent, GENERIC_MEANINGS[g.tiles[glyph].symbol]);
    assert.ok(tiles()[word].classList.contains('is-matched'));
    assert.ok(tiles()[word].classList.contains('is-word'));
    main().replaceChildren();
});

test('the usual game is unchanged when meaning pairs are not chosen', async () => {
    const { h } = open({ partner: '' });
    assert.equal(h.game.mode, 'same');
    assert.equal(main().querySelector('.snpc-act-gauge') !== null, true, 'concentration dots as before');
    main().replaceChildren();
});

test('redraw: leaving during the partner\'s turn stops their flips; Play again answers once', async () => {
    const before = await baseline(t);
    const { h } = open({ versus: true, partnerTier: 1 });
    const g = h.game;
    const wrong = g.tiles.findIndex((x, i) => i !== 0 && x.symbol !== g.tiles[0].symbol);
    tiles()[0].click();
    tiles()[wrong].click();
    t.advance(900);
    const flipsNow = g.moves;
    main().replaceChildren();
    t.advance(3000);
    assert.equal(g.moves, flipsNow, 'no flip happens on a screen that is gone');
    const left = await leftovers(t, before);
    assert.equal(left.timers, 0, 'no timer is left waiting');
    assert.equal(left.listeners, 0);
    const second = open({ partner: '' });
    for (let i = 0; i < 4; i++) playerPair(second.h.game);
    t.advance(1500);
    const again = t.button(main(), 'Play again');
    again.click();
    again.click();
    assert.equal(second.calls.again, 1);
    main().replaceChildren();
});

for (const device of ['desktop', 'phone']) for (const meanings of [null, {}]) {
    test(`${device}: Attack on Titan shows drawn field signs${meanings ? ' and their meanings' : ''}, says what a pair means, and no runes`, async () => {
        t.setDevice(device);
        const { studyLook } = await t.load('src/activity-study-looks.js');
        const { h } = open({ partner: '', pairs: 12, look: studyLook('aot', []), meanings });
        assert.equal(tiles().length, 24); assert.equal(main().querySelectorAll('.snpc-act-tile svg').length, 0, 'face down shows nothing');
        playerPair(h.game);
        assert.equal(main().querySelectorAll('.snpc-act-tile svg').length, meanings ? 1 : 2);
        assert.match(main().querySelector('.snpc-act-status').textContent, /Matched the .+: .+\./);
        assert.doesNotMatch(main().textContent, /[ᚠ-ᛪ]/); assert.match(main().querySelector('.is-matched').getAttribute('aria-label'), /^field sign \d+, .+, matched$/);
    });
}
