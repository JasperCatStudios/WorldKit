import { lookWord, lookMeanings } from '../../../src/activity-study-looks.js';
import { DEFAULT_TERMS } from '../../../src/activity-terms.js';
import { addStory } from './mission-story.js';
import { newGame, flip, hideMiss, canFlip, rewardsOf, describeState, knowledgeOf, GRADES } from '../../../src/activity-memory-core.js';
import { guideBox, pick } from './guide.js';
import { startVersus, versusFlip, partnerPick, versusOutcome, versusRewards, describeVersus } from '../../../src/activity-memory-versus-core.js';
import { askPartner, settleStudy, sfx, talkAllowed, activePreset } from '../activities-runtime.js';
import { term } from '../../../src/activity-terms.js';
import { whenGone } from './gone.js';

/**
 * The Study board (fork): draws the rune memory game into the activity window and runs it. The rules are in
 * src/activity-memory-core.js (and src/activity-memory-versus-core.js for a game against the partner); this file is only the screen,
 * the sounds and the partner's talk.
 *
 * Tiles are buttons with labels, a match is announced through the window's live chat line, and the arrow keys
 * move between tiles. A missed pair turns back by itself after a moment (or at the next flip).
 *
 * Against the partner: you take turns. A match scores and goes again, a miss passes the turn, and the partner flips from what they
 * remember. Whoever finds more pairs wins. The tiles wait while it is the partner's turn.
 *
 * In "meaning" pairs a tile shows a rune or a meaning, and a pair is a rune with its meaning (the tile's `face` is what it shows).
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The signs in a new order each time, so a small board does not always teach the same four. */
const shuffledSigns = (look, rng) => Object.keys(look.signs).map(id => [rng(), id]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor' };
const MISS_MS = 750;
const PARTNER_FLIP_MS = 650;

/**
 * @param {object} win the activity window handle
 * @param {{ partner: string, label: string, pairs: number, difficulty: string, runes?: string[], subject?: string, subjectLabel?: string,
 *           look?: object|null (activity-study-looks.js: drawn signs instead of letters),
 *           versus?: boolean, partnerTier?: number, meanings?: Record<string, string>, rng?: () => number,
 *           onLeave: () => void, onAgain: () => void }} ctx
 * @returns {{ game: object }} for the screen's own tests
 */
export function runStudy(win, ctx) {
    const { partner, label, subject, onLeave, onAgain } = ctx;
    const rng = ctx.rng || Math.random;
    const preset = activePreset();
    const look = ctx.look || null;
    const tile = lookWord(look, 'tile', term(preset, 'tile'), DEFAULT_TERMS.tile);
    const cursed = lookWord(look, 'cursedTile', term(preset, 'cursedTile'), DEFAULT_TERMS.cursedTile);
    const nameOf = (symbol) => look?.signs[symbol]?.name || symbol;
    const know = term(preset, 'knowledge');
    const cls = term(preset, 'classWord').toLowerCase();
    const game = newGame({ pairs: ctx.pairs, difficulty: ctx.difficulty, runes: look ? shuffledSigns(look, rng) : ctx.runes, meanings: look && ctx.meanings ? lookMeanings(look) : ctx.meanings, rng });
    const versus = Boolean(ctx.versus && partner);
    if (versus) startVersus(game, { tier: ctx.partnerTier || 0 });
    const meaning = game.mode === 'meaning';
    const cols = game.pairs === 12 ? 6 : 4;
    const rows = Math.ceil(game.tiles.length / cols);
    let busy = false;
    let halfSaid = false;
    let curseSaid = false;
    let finished = false;
    const timers = new Set();
    const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
    const wrap = el('div', 'snpc-act-study');
    const alive = () => win.isOpen() && !finished && wrap.isConnected;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-book-open');
    win.setHelp([
        { title: 'The goal', text: versus ? `Find more pairs of ${tile}s than ${partner}. You take turns.` : `Find every pair of matching ${tile}s before your concentration runs out.` },
        { title: 'How a turn works', text: versus
            ? `Tap two tiles to turn them over. A match is yours, and you go again. A miss turns them back and it is ${partner}'s turn. ${partner} plays from memory: what either of you turns over, they may remember.`
            : `Tap two tiles to turn them over. If the ${tile}s match, they stay open. If not, they turn back and you lose one point of concentration (the dots above the board).` },
        ...(meaning ? [{ title: 'Meaning pairs', text: `Each pair is a ${tile} and its meaning: one tile shows the ${tile}, the other what it means. Match each ${tile} with its meaning.` }] : []),
        { title: `Cursed ${tile}s`, text: `On the medium and large boards one or two ${tile}s are cursed. When one turns up it is marked in purple with a ${look ? 'cross' : 'skull'}. If you miss while a ${cursed} is one of the two tiles, every tile that is not matched yet is shuffled, so what you remembered is lost.${versus ? '' : ' Matching the cursed pair lifts the curse and gives a point of concentration back.'}` },
        { title: 'When it ends', text: versus ? 'The board is cleared. Whoever found more pairs wins.' : 'The board is cleared (you win), or concentration reaches zero (the session ends early, and you keep credit for the pairs you found).' },
        { title: 'What you gain', text: `${know} for a ${cls} change, skill XP in the subject you chose, and a little level XP. ${versus ? 'Winning, and winning by more, earns the best grade.' : 'A cleared board with plenty of concentration left earns the best grade.'} Your partner talks along the way, and you can chat with them in the Chat tab.` },
        { title: 'Keyboard', text: 'Arrow keys move between tiles. Space turns one over (Enter does too). Escape closes the window.' },
    ]);

    const status = el('div', 'snpc-act-status');
    status.setAttribute('aria-live', 'polite');
    const gauge = el('div', 'snpc-act-gauge');
    const score = el('div', 'snpc-study-score');
    score.hidden = !versus;
    const grid = el('div', `snpc-act-grid${meaning ? ' is-meaning' : ''}${look ? ` is-look is-${look.id}` : ''}`);
    if (look) grid.style.setProperty('--curse', `"${look.curseMark}"`);
    grid.style.setProperty('--cols', String(cols));
    grid.style.setProperty('--rows', String(rows));
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', `${tile} tiles`);
    const guide = guideBox();
    wrap.append(guide.el, versus ? score : gauge, grid, status);
    win.main.replaceChildren(wrap);
    whenGone(wrap, () => { for (const id of timers) clearTimeout(id); timers.clear(); });

    const say = (text) => { status.textContent = text; };
    const stateText = () => (versus ? describeVersus(game) : describeState(game, { cursedTile: cursed }));

    /** The partner speaks: a typing line, then the reply (or a canned line). Never blocks the game. */
    const speak = async (beat, playerText = '', event = '') => {
        if (!partner || !talkAllowed(beat)) return;      // played alone, or nothing would be said
        const round = win.talkNo?.();
        win.addLine(partner, '...', 'typing');
        const out = await askPartner({
            partner, label, beat, stateText: stateText(), playerText, talkSoFar: win.talk(), event,
            outcome: beat === 'end' ? (versus ? versusOutcome(game).grade : rewardsOf(game).grade) : '',
        });
        if (win.talkNo?.() !== round) return;   // a new round has begun: this belonged to the last one
        win.removeTyping();
        if (win.isOpen() && out.text) win.addLine(partner, out.text, 'bot');
    };
    win.onSay((text) => { speak('chat', text); });

    grid.dataset.action = 'event';
    grid.addEventListener('wk-action', () => { const at = tiles.indexOf(document.activeElement); if (at < 0) tiles[0]?.focus(); else onTile(at); });
    const faceOf = (t) => t.face ?? t.symbol;
    const tiles = game.tiles.map((_, i) => {
        const b = el('button', 'snpc-act-tile');
        b.type = 'button';
        b.dataset.index = String(i);
        b.addEventListener('click', () => onTile(i));
        b.addEventListener('keydown', (e) => {
            const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = tiles[i + step];
            if (next) next.focus();
        });
        grid.append(b);
        return b;
    });

    const partnersTurn = () => versus && game.versus.turn === 'partner';
    /** The "what to do" line: whose turn it is, and what makes a pair. */
    const drawGuide = () => {
        const pair = meaning ? 'a symbol and its meaning' : `two ${tile}s that match`;
        const how = pick('Tap a tile, then another.', 'Click a tile, then another, or move with the arrow keys and press Space.');
        if (game.over) { guide.set(game.cleared || versus ? 'All pairs found.' : 'Your concentration is gone.', { how: '' }); return; }
        if (versus && partnersTurn()) { guide.set(`Wait: it is ${partner}'s turn.`, { how: `Watch what ${partner} turns over: it helps you remember where things are.` }); return; }
        guide.set(versus ? `Your turn: find ${pair}.` : `Find ${pair}: turn two tiles over.`, { how: versus ? `${how} A pair scores and you go again; a miss passes the turn to ${partner}.` : `${how} A miss turns them back and costs one dot of concentration.` });
    };
    const draw = () => {
        drawGuide();
        game.tiles.forEach((t, i) => {
            const b = tiles[i];
            const open = t.state !== 'down';
            b.className = `snpc-act-tile${t.state === 'up' ? ' is-up' : ''}${t.state === 'matched' ? ' is-matched' : ''}${meaning && t.kind === 'meaning' ? ' is-word' : ''}`
                + `${open && game.cursed.includes(t.symbol) && game.known.includes(t.symbol) ? ' is-cursed' : ''}`;
            const sign = open && t.kind !== 'meaning' ? look?.signs[t.symbol] : null;
            if (sign) b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${sign.svg}</svg>`; else b.textContent = open ? faceOf(t) : '';
            b.disabled = t.state === 'matched' || game.over;
            b.setAttribute('aria-disabled', String(partnersTurn()));
            b.setAttribute('aria-label', open ? `${tile} ${i + 1}, ${t.kind === 'meaning' ? t.face : nameOf(t.symbol)}${t.state === 'matched' ? ', matched' : ''}` : `${tile} ${i + 1}, face down`);
        });
        grid.classList.toggle('is-waiting', partnersTurn());
        if (versus) {
            const { player, partner: theirs } = game.versus.scores;
            score.replaceChildren(
                el('span', `snpc-study-side${game.versus.turn === 'player' ? ' is-turn' : ''}`, `You ${player}`),
                el('span', 'snpc-study-turn', game.over ? 'Done' : game.versus.turn === 'player' ? 'Your turn' : `${partner}'s turn`),
                el('span', `snpc-study-side${game.versus.turn === 'partner' ? ' is-turn' : ''}`, `${partner} ${theirs}`),
            );
            win.setSub(`You ${player}, ${partner} ${theirs}`);
            return;
        }
        gauge.replaceChildren();
        for (let i = 0; i < game.startConcentration; i++) gauge.append(el('span', `snpc-act-pip${i < game.concentration ? ' is-on' : ''}`));
        gauge.setAttribute('role', 'img');
        gauge.setAttribute('aria-label', `Concentration ${Math.max(0, game.concentration)} of ${game.startConcentration}`);
        win.setSub(`${game.found} of ${game.pairs} pairs`);
    };

    function finish() {
        if (finished) return;
        finished = true;
        for (const id of timers) clearTimeout(id);
        timers.clear();
        const rewards = versus ? versusRewards(game) : rewardsOf(game);
        const out = versus ? versusOutcome(game) : null;
        sfx(versus ? (out.winner === 'player' ? 'activity_study_clear' : 'activity_study_miss') : game.cleared ? 'activity_study_clear' : 'activity_study_miss');
        speak('end');
        // The end talk is awaited by a short delay so its line can be part of what is kept.
        setTimeout(() => {
            const kept = win.talk();
            const summary = versus ? `${label} against ${partner}: ${out.winner === 'player' ? `won, ${out.player} pairs to ${out.partner}` : out.winner === 'partner' ? `${partner} won, ${out.partner} pairs to ${out.player}` : `a draw, ${out.player} pairs each`}.` : '';
            const lines = settleStudy({
                partner, label, subject, game, rewards, lines: kept, activityId: ctx.activityId || undefined, summary,
                winners: versus ? (out.winner === 'player' ? [win.userName] : out.winner === 'partner' ? [partner] : []) : [],
            });
            showResult(rewards, lines, out);
        }, 900);
    }

    function showResult(rewards, lines, out) {
        if (!win.isOpen() || !wrap.isConnected) return;
        const box = el('div', 'snpc-act-result');
        box.append(el('h3', '', out ? (out.winner === 'player' ? `You beat ${partner}` : out.winner === 'partner' ? `${partner} won this one` : 'A draw') : game.cleared ? 'The board is cleared' : 'Out of concentration'));
        box.append(el('p', 'snpc-act-grade', out ? `${GRADE_TEXT[rewards.grade]}: ${out.player} pairs to ${out.partner}` : `${GRADE_TEXT[rewards.grade]}: ${game.found} of ${game.pairs} pairs found`));
        const list = el('ul');
        for (const l of lines) list.append(el('li', '', l));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        const again = el('button', 'snpc-act-btn', 'Play again');
        again.type = 'button';
        again.addEventListener('click', onAgain, { once: true });
        const leave = el('button', 'snpc-act-btn is-quiet', 'Back to the hub');
        leave.type = 'button';
        leave.addEventListener('click', onLeave, { once: true });
        row.append(again, leave);
        box.append(row);
        addStory(box);
        win.main.replaceChildren(box);
        again.focus();
    }

    /** What a flip's events mean on screen; returns how long to wait before the board can be touched again. */
    function show(events, who = 'player') {
        let announce = '';
        let wait = 0;
        for (const e of events) {
            if (e.type === 'match') { sfx('activity_study_match'); const what = look?.signs[e.symbol] ? `the ${nameOf(e.symbol)}: ${look.signs[e.symbol].word}` : e.symbol; announce = who === 'partner' ? `${partner} matched ${what}.` : `Matched ${what}.`; }
            else if (e.type === 'miss') { announce = who === 'partner' ? `${partner} missed.` : 'No match.'; wait = MISS_MS; }
            else if (e.type === 'curse-seen') { win.addLine('', `A ${cursed} turned up (${nameOf(e.symbol)}).`, 'system'); announce = `A ${cursed}: ${nameOf(e.symbol)}.`; }
            else if (e.type === 'curse-lifted') { win.addLine('', 'The curse was lifted.', 'system'); announce = versus ? 'The curse is lifted.' : 'The curse is lifted. Concentration restored a little.'; }
            else if (e.type === 'shuffle') { sfx('activity_study_curse'); win.addLine('', `The ${cursed} shuffled the board.`, 'system'); announce = 'The tiles shuffled.'; wait = 500; grid.classList.add('is-shuffled'); }
        }
        if (events.some(e => e.type === 'miss') && !events.some(e => e.type === 'shuffle')) sfx('activity_study_miss');
        if (announce) say(announce);
        draw();
        if (events.some(e => e.type === 'shuffle') && !curseSaid) { curseSaid = true; speak('curse'); }
        if (!halfSaid && game.found * 2 >= game.pairs && !game.over) { halfSaid = true; speak('halfway'); }
        return wait;
    }

    function onTile(i) {
        if (busy || !alive() || !canFlip(game, i) || partnersTurn()) return;
        const res = versus ? versusFlip(game, i, 'player', rng) : flip(game, i, rng);
        if (!res.ok) return;
        sfx('activity_study_flip');
        const wait = show(res.events);
        if (game.over) { finish(); return; }
        if (versus && res.turnOver) {
            busy = true;
            later(() => { busy = false; grid.classList.remove('is-shuffled'); if (game.pending.length) hideMiss(game); if (alive()) { draw(); partnerTurn(); } }, Math.max(wait, MISS_MS));
            return;
        }
        if (wait) {
            busy = true;
            later(() => {
                busy = false;
                grid.classList.remove('is-shuffled');
                if (game.pending.length) hideMiss(game);
                if (alive()) draw();
            }, wait);
        }
    }

    /** The partner's turn: two flips a moment apart, again after a match, and back to the player after a miss. */
    function partnerTurn() {
        if (!alive() || !partnersTurn() || game.over) return;
        busy = true;
        say(`${partner} is thinking...`);
        const one = () => {
            if (!alive() || game.over) return;
            const pick = partnerPick(game, rng);
            if (pick < 0) { busy = false; return; }
            const res = versusFlip(game, pick, 'partner', rng);
            sfx('activity_study_flip');
            const wait = show(res.events, 'partner');
            if (game.over) { busy = false; finish(); return; }
            if (res.turnOver) {
                later(() => { grid.classList.remove('is-shuffled'); if (game.pending.length) hideMiss(game); busy = false; if (alive()) { draw(); say('Your turn.'); tiles.find((b, k) => game.tiles[k].state === 'down')?.focus({ preventScroll: true }); } }, Math.max(wait, MISS_MS));
                return;
            }
            // Mid-pair (one tile up) or a match: the partner goes on.
            if (res.events.some(e => e.type === 'match')) speak('moment', '', `${partner} just found a pair`);
            later(one, PARTNER_FLIP_MS);
        };
        later(one, PARTNER_FLIP_MS);
    }

    draw();
    say(versus ? 'Your turn: flip two tiles to find a pair.' : 'Flip two tiles to find a pair.');
    speak('start');
    setTimeout(() => tiles[0]?.focus({ preventScroll: true }), 0);
    return { game };
}

export { GRADES, knowledgeOf };
