import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, seeded } from '../src/activity-memory-core.js';
import { startVersus, versusFlip, partnerPick, versusOutcome, versusRewards, recallOf, forgetOf } from '../src/activity-memory-versus-core.js';

test('turns pass on a miss, a match goes again, and the game ends only when the board is clear', () => {
    const rng = seeded(3);
    const g = startVersus(newGame({ pairs: 4, rng }), { tier: 2 });
    const sym = g.tiles[0].symbol;
    const mate = g.tiles.findIndex((t, i) => i > 0 && t.symbol === sym);
    const other = g.tiles.findIndex(t => t.symbol !== sym);
    assert.equal(versusFlip(g, 0, 'partner', rng).ok, false, 'not their turn');
    versusFlip(g, 0, 'player', rng);
    const r = versusFlip(g, mate, 'player', rng);
    assert.equal(r.turnOver, false);
    assert.equal(g.versus.scores.player, 1);
    versusFlip(g, other, 'player', rng);
    const wrong = g.tiles.findIndex((t, i) => i !== other && t.state === 'down' && t.symbol !== g.tiles[other].symbol);
    const miss = versusFlip(g, wrong, 'player', rng);
    assert.equal(miss.turnOver, true);
    assert.equal(g.versus.turn, 'partner');
    // Play it out with the partner's own picks for both sides: it always finishes.
    for (let i = 0; i < 400 && !g.over; i++) versusFlip(g, partnerPick(g, rng), g.versus.turn, rng);
    assert.equal(g.over, true);
    assert.equal(g.cleared, true);
    assert.equal(g.versus.scores.player + g.versus.scores.partner, 4);
    const out = versusOutcome(g);
    assert.ok(['player', 'partner', 'draw'].includes(out.winner));
    assert.ok(versusRewards(g).knowledge >= out.player * 5);
});

test('a partner who remembers a pair flips it', () => {
    const rng = seeded(1);
    const g = startVersus(newGame({ pairs: 8, rng }), { tier: 4, first: 'partner' });
    const sym = g.tiles[3].symbol;
    const mate = g.tiles.findIndex((t, i) => i !== 3 && t.symbol === sym);
    g.versus.memory = { 3: sym, [mate]: sym };
    const a = partnerPick(g, rng);
    assert.ok([3, mate].includes(a));
    versusFlip(g, a, 'partner', rng);
    const b = partnerPick(g, rng);
    assert.equal(b, a === 3 ? mate : 3);
    assert.equal(versusFlip(g, b, 'partner', rng).events.some(e => e.type === 'match'), true);
    assert.ok(recallOf(4) > recallOf(0));
    assert.ok(forgetOf(4) < forgetOf(0));
});

test('a sharper partner wins more often', () => {
    const wins = (tier) => {
        let n = 0;
        for (let seed = 1; seed <= 60; seed++) {
            const rng = seeded(seed);
            const g = startVersus(newGame({ pairs: 8, rng }), { tier });
            // The player here plays at random.
            for (let i = 0; i < 800 && !g.over; i++) {
                const pick = g.versus.turn === 'partner' ? partnerPick(g, rng) : (() => { if (g.pending.length) { g.tiles.forEach((t, k) => { if (g.pending.includes(k)) t.state = 'down'; }); g.pending = []; } const down = g.tiles.map((t, k) => (t.state === 'down' ? k : -1)).filter(k => k >= 0); return down[Math.floor(rng() * down.length)]; })();
                versusFlip(g, pick, g.versus.turn, rng);
            }
            if (versusOutcome(g).winner === 'partner') n++;
        }
        return n;
    };
    assert.ok(wins(4) > wins(0), `tier 4 ${wins(4)}, tier 0 ${wins(0)}`);
});

test('meaning pairs: a rune with its meaning, only when chosen and when every rune has one', async () => {
    const { GENERIC_MEANINGS, flip } = await import('../src/activity-memory-core.js');
    const same = newGame({ pairs: 8, rng: seeded(2) });
    assert.equal(same.mode, 'same', 'the usual game by default');
    assert.equal(same.tiles.every(t => t.face === undefined), true);
    const g = newGame({ pairs: 8, meanings: GENERIC_MEANINGS, rng: seeded(2) });
    assert.equal(g.mode, 'meaning');
    assert.equal(g.tiles.filter(t => t.kind === 'meaning').length, 8);
    const glyph = g.tiles.findIndex(t => t.kind === 'glyph');
    const word = g.tiles.findIndex(t => t.kind === 'meaning' && t.symbol === g.tiles[glyph].symbol);
    assert.equal(g.tiles[word].face, GENERIC_MEANINGS[g.tiles[glyph].symbol]);
    flip(g, glyph, seeded(1));
    assert.equal(flip(g, word, seeded(1)).events.some(e => e.type === 'match'), true, 'a rune matches its meaning');
    const few = newGame({ pairs: 12, runes: ['鬼', '道'], meanings: { ...GENERIC_MEANINGS, '鬼': 'demon' }, rng: seeded(2) });
    assert.equal(few.mode, 'meaning', 'the generic runes fill up with their own meanings');
    assert.ok(few.tiles.some(t => t.symbol === '鬼'), 'a world rune with a meaning is used first');
    assert.ok(!few.tiles.some(t => t.symbol === '道'), 'a world rune without one is left out');
    const none = newGame({ pairs: 8, runes: ['鬼'], meanings: { '鬼': 'demon', 'ᚠ': '' }, rng: seeded(2) });
    assert.equal(none.mode, 'same', 'too few meanings: the usual game');
});
