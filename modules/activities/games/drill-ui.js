import { WASD } from '../../../src/action-button.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { isSpar } from '../../../src/drill-presets.js';
import { drillRewards } from '../../../src/activity-drill-core.js';
import {
    newMoveRun, stepMoveRun, actMoveRun, moveView, swipeDir, keyDir, combineDirs, laneOfKey, cellOfKey, sparOutcome, describeMoveRun, topScore, TWIST_TEXT,
} from '../../../src/activity-drill-moves-core.js';
import { FOCUS_FULL, sizeRange } from '../../../src/activity-range-core.js';
import { readWalkPictures, scenePicture, calm } from '../../../src/mission-walk.js';
import { actionKeyLabel, normalizeActionKey } from '../../../src/activity-config-core.js';
import { settleActivity, sfx, activitySettings, drillBest, saveDrillBest, scoreNews, worldId } from '../activities-runtime.js';
import { bigButton, talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { createRangePainter, rangeOf, RANGES } from './range-draw.js';
import { boardCard, chaseLine } from './board.js';
import { createCheer } from './cheer.js';

/**
 * The skill drill screen (fork). The rules are in src/activity-drill-moves-core.js; the drill itself is data (a preset's `drills`),
 * so this screen has no world words: what the mark is called comes from the drill's own terms.
 *
 * Each drill plays one of six moves, drawn on one stage:
 *   target  a lane and the big button (or the action key, or Space): press when the mark is in the ring.
 *   popup   a 3 by 3 field of cells: tap the mark (on a keyboard: the number keys, 1 2 3 on the top row).
 *   swipe   swipe on the stage the way the arrow points (on a keyboard: the arrow keys or WASD; two at once for a diagonal).
 *   sigil   draw through the numbered points in order (or tap them, or press their numbers).
 *   beat    tap the lane as the note reaches the line (on a keyboard: left and right, or A and D, with down or S for a middle lane).
 *   track   a shooting range on a canvas (range-draw.js): tap, click, or steer the crosshair with the arrow keys and shoot with Space;
 *           F or the button uses Focus. The partner watches from the corner (cheer.js).
 *
 * Every move has a combo meter (a hit in a row adds to it and quickens the drill), points, the best score kept for this chat, and
 * with a partner the last three rounds are a spar against them. A phone buzzes softly on a hit where it can.
 *
 * Redraws: the stage and its parts are made once and only their styles change each frame; the parts of a round (sigil points, notes)
 * are made when the round starts and removed when it ends. Every listener on the page is removed when the drill ends, and removes
 * itself if its screen is gone, so an old drill never answers a key meant for a new one.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const QUALITY_TEXT = { perfect: 'Perfect!', good: 'Hit', miss: 'Missed' };
const ARROW = { up: '↑', down: '↓', left: '←', right: '→', 'up-right': '↗', 'down-right': '↘', 'down-left': '↙', 'up-left': '↖' };
const MOVE_ICON = { target: 'fa-bullseye', popup: 'fa-crosshairs', swipe: 'fa-khanda', sigil: 'fa-wand-sparkles', beat: 'fa-shoe-prints', track: 'fa-crosshairs' };
/** How fast the keyboard's crosshair moves, in ranges a second. */
const AIM_SPEED = 0.8;
const REVEAL_MS = 650;
const typing = (t) => { const tag = (t?.tagName || '').toLowerCase(); return tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable === true; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* no vibration */ } };

/** The "what to do" line for each move, and how to do it on the device in hand, shown above the stage all through the drill. */
function moveGuide(mech, mark, lanes, twist, friend, hit = 'Hit') {
    const key = actionKeyLabel(activitySettings().actionKey);
    const laneKeys = lanes === 3 ? 'Left, Down or Right (or A, S or D)' : 'Left or Right (or A or D)';
    const g = {
        target: [`Press when the ${mark} is inside the green ring.`, pick('Tap the big button. The middle of the ring scores most.', `Press the big button, ${key} or Space. The middle of the ring scores most.`)],
        popup: [`${hit} each ${mark} as it pops up, before it fades.`, pick('Tap it with your finger. Tapping an empty square breaks your combo.', 'Click it, or press its number: 1 2 3 is the top row, 7 8 9 the bottom (or use the number pad). Or choose a square with the arrow keys and press Space.')],
        swipe: ['Strike the way the arrow points, just as the ring closes on it.', pick('Swipe across the picture that way, or tap the arrow buttons under it.', 'Press that arrow key (or W A S D), or click the arrow buttons. With one button: Space strikes the right way, but is Good at most.')],
        sigil: ['Join the numbered points in order: 1, then 2, then 3, before the bar runs out.', pick('Drag your finger through them, or tap them one by one. Leave a crossed-out point alone.', 'Drag the mouse through them, click them one by one, or press their numbers. Or choose one with the arrow keys and press Space. Leave a crossed-out point alone.')],
        beat: ['Hit each lane as its mark reaches the line at the bottom.', pick('Tap the lane, or the buttons under it.', `Press ${laneKeys}, or click the buttons under the lanes. With one button: Space hits any lane, but is Good at most.`, WASD)],
        track: [`Hit each ${mark}. Leave the ${friend} alone.`, pick('Tap it. The middle scores most, and small ones far away are worth more. Five hits fill Focus, which slows time.', 'Click it, or aim with the arrow keys or W A S D and press Space. The middle scores most, and small ones far away are worth more. Five hits fill Focus (press F), which slows time.')],
    }[mech] || ['', ''];
    return [g[0], `${g[1]}${twist ? ` ${TWIST_TEXT[twist]}` : ''}`];
}

/** How to play each move, for the How to play tab. */
function moveHelp(mech, mark, action, lanes, friend) {
    const key = actionKeyLabel(activitySettings().actionKey);
    return {
        target: `A ${mark} crosses the lane. Press the big button (or ${key} or Space) when it is inside the green ring. Dead centre is worth the most.`,
        popup: `A ${mark} pops up on the field and fades. Tap it before it is gone: a quick tap is perfect. On a keyboard the number keys are the field (1 2 3 is the top row, or the number pad as it is laid out). Tapping an empty cell breaks your combo.`,
        swipe: `An arrow shows on the ${mark} and a ring closes in. Swipe on the stage the way the arrow points (or press that arrow key, or W A S D) just as the ring closes. The wrong way is a miss. On hard, arrows can point on the diagonal: swipe that way, or press two arrow keys together.`,
        sigil: `Numbered points appear. Draw through them in order, 1 first, before the bar runs out (or tap them one by one, or press their numbers). One wrong point is forgiven; two fail the round.`,
        track: `Each ${mark} runs along a rail, pops up, swings on a rope or flies past. Hit it before it gets away: tap it, or click it with the mouse. On a keyboard, move the crosshair with the arrow keys (or W A S D) and press Space to shoot. The middle is perfect; small ones far away are worth more, and gold ones three times as much. A shot that hits nothing breaks your combo, and hitting a ${friend} costs 50 points. Five hits fill Focus: press it (or F) to slow time for a few seconds. The last targets pop up together.`,
        beat: `Marks slide down ${lanes === 3 ? 'three' : 'two'} lanes. Tap a lane (or press ${lanes === 3 ? 'left, down or right, or A, S or D' : 'left or right, or A or D'}) as its mark reaches the line. Tapping a lane with nothing near breaks your combo.`,
    }[mech] || '';
}

/**
 * @param {object} win the activity window
 * @param {{ partner: string, label: string, activityId?: string, drill: object, difficulty: string, subject?: string,
 *           subjectLabel?: string, onLeave: () => void, onAgain: () => void, onFinish?: (run: object) => void, keepTalk?: boolean,
 *           mechanic?: string, twist?: string, partnerTier?: number, rng?: () => number }} ctx
 * `onFinish` is for an exam: the run is handed back unsettled instead of paying out and showing a result card. `mechanic` and
 * `twist` let the exam change the move and add a twist.
 */
export function runDrill(win, ctx) {
    const { partner, label, drill, onLeave, onAgain } = ctx;
    const assist = assistOn(activitySettings());
    const exam = Boolean(ctx.onFinish);
    const spar = !exam && partner ? { tier: ctx.partnerTier || 0 } : null;
    const run = newMoveRun(drill, { difficulty: ctx.difficulty, assist, twist: ctx.twist || '', mechanic: ctx.mechanic || '', spar, rng: ctx.rng || Math.random });
    const mech = run.mechanic;
    const fight = isSpar(drill);
    const range = mech === 'track' ? RANGES[rangeOf(worldId())] : null;
    const own = drill.terms?.mark || 'target';
    const mark = range && own === 'target' ? range.mark : own;
    const best = exam ? null : drillBest(ctx.bestKey || ctx.activityId || drill.id);
    let raf = 0;
    let last = 0;
    let finished = false;
    const cleanups = [];
    const wrap = el('div', `snpc-act-drill is-${mech}`);
    const alive = () => win.isOpen() && !finished && wrap.isConnected;

    if (!ctx.keepTalk) win.resetTalk();
    win.setView('play');
    win.setTitle(label, MOVE_ICON[mech] || 'fa-bullseye');
    const lanesNow = mech === 'beat' ? moveView(run).lanes || (run.difficulty === 'hard' ? 3 : 2) : 0;
    win.setHelp([
        { title: 'The goal', text: `${run.rounds} rounds. ${ctx.subjectLabel ? `Each good round trains ${ctx.subjectLabel}.` : 'Hit as many as you can.'}` },
        { title: 'How it works', text: moveHelp(mech, mark, drill.terms?.action || 'Tap', lanesNow, range?.friend) },
        { title: 'Combo and points', text: 'Every hit in a row adds to your combo, and a longer combo makes each hit worth more points. The drill also speeds up a little with each hit. A miss ends the combo. Your best score is kept.' },
        ...(spar ? [!fight ? { title: 'Side by side', text: `For the last three rounds ${partner} works beside you, and they come quicker. See which of you gets more done.` } : { title: 'The spar', text: `The last three rounds are a spar against ${partner}: they come quicker, and ${partner} scores too. Beat their points to win the spar.` }] : []),
        ...(ctx.twist ? [{ title: 'The twist', text: TWIST_TEXT[ctx.twist] }] : []),
        { title: 'The result', text: 'Your hits decide the grade. A better grade trains the skill more. A drill can be done again and again.' },
        { title: 'Settings', text: assist ? 'Timing is easier on a touch screen, or with "Easier timing" on.' : '"Easier timing" in the Activities settings makes every move more forgiving.' },
    ]);

    const speak = talker(win, partner, label, () => describeMoveRun(run, mark, fight));
    win.onSay((text) => { speak('chat', text); });

    /* ------------------------------------------------------------------ the frame of the screen */

    const hud = el('div', 'snpc-drill-hud');
    const counter = el('span', 'snpc-drill-round');
    const comboBox = el('span', 'snpc-drill-combo');
    const comboText = el('b', '', '');
    const comboBar = el('span', 'snpc-drill-combobar');
    const comboFill = el('span', 'snpc-drill-combofill');
    comboBar.append(comboFill);
    comboBox.append(comboText, comboBar);
    const pointsText = el('span', 'snpc-drill-points');
    hud.append(counter, comboBox, pointsText);
    const sparBanner = el('div', 'snpc-drill-spar');
    sparBanner.hidden = true;
    const stage = el('div', 'snpc-drill-stage');
    stage.setAttribute('role', 'application');
    const popup = el('div', 'snpc-drill-pop');
    popup.setAttribute('aria-hidden', 'true');
    const status = el('div', 'snpc-act-status');
    status.setAttribute('aria-live', 'polite');
    const controls = el('div', 'snpc-drill-controls');
    const bestLine = el('small', 'snpc-act-note is-small snpc-drill-best', best ? `Your best here: ${best.points} points (combo ${best.combo}).` : '');
    bestLine.hidden = !best;
    const guide = guideBox();
    const board = { board: ctx.bestKey || ctx.activityId || drill.id, label, profs: [ctx.subject || drill.prof].filter(Boolean), top: topScore(run.rounds, mech), partner };
    const lastBit = fight ? 'the spar against the player begins' : `the last rounds begin, and now you work beside the player`;
    const lastTold = fight ? `${partner} squares up for the spar!` : `${partner} joins in beside you!`;
    wrap.append(hud, guide.el, ...(exam ? [] : [chaseLine(board, () => run.points, () => !sparBanner.hidden)]), sparBanner, stage, status, controls, bestLine);
    win.main.replaceChildren(wrap);

    let popTimer = 0;
    const pop = (text, kind) => {
        popup.textContent = text;
        popup.className = `snpc-drill-pop is-on is-${kind}`;
        clearTimeout(popTimer);
        popTimer = setTimeout(() => { popup.className = 'snpc-drill-pop'; }, REVEAL_MS);
    };
    cleanups.push(() => clearTimeout(popTimer));

    /* ------------------------------------------------------------------ the parts of each move */

    const act = (action) => {
        if (!alive()) return;
        handle(actMoveRun(run, action));
        draw();
    };

    const parts = {};
    if (mech === 'target') {
        const lane = el('div', 'snpc-act-meter');
        lane.setAttribute('role', 'img');
        lane.setAttribute('aria-label', `A ${mark} crosses the lane. Press when it is inside the green ring.`);
        const ring = el('div', 'snpc-act-meter-zone');
        const dot = el('div', 'snpc-act-meter-marker');
        lane.append(ring, dot);
        stage.append(lane);
        const press = bigButton(win, drill.terms?.action || 'Tap', () => { if (drill.sound) sfx(drill.sound); act({ type: 'press' }); });
        controls.append(press.button);
        cleanups.push(() => press.destroy());
        parts.target = { ring, dot, press };
    } else if (mech === 'popup') {
        const field = el('div', 'snpc-drill-field');
        field.setAttribute('role', 'group');
        field.setAttribute('aria-label', 'The field: tap the target');
        const cells = Array.from({ length: 9 }, (_, i) => {
            const b = el('button', 'snpc-drill-cell');
            b.type = 'button';
            b.dataset.cell = String(i);
            b.setAttribute('aria-label', `Cell ${i + 1}`);
            b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (drill.sound) sfx(drill.sound); act({ type: 'cell', cell: i }); });
            // A keyboard press of a focused cell (Enter or Space) counts too; a pointer press already counted above.
            b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); act({ type: 'cell', cell: i }); } });
            const ringEl = el('span', `snpc-drill-cellring${drill.terms?.icon ? ' has-icon' : ''}`);
            if (drill.terms?.icon) { const i = el('i', `fa-solid ${drill.terms.icon}`); i.setAttribute('aria-hidden', 'true'); ringEl.append(i); }
            b.append(ringEl);
            field.append(b);
            return { b, ringEl };
        });
        stage.append(field);
        parts.popup = { cells };
    } else if (mech === 'swipe') {
        const post = el('div', 'snpc-drill-post');
        const arrow = el('div', 'snpc-drill-arrow');
        const ringEl = el('div', 'snpc-drill-closering');
        const timer = el('div', 'snpc-drill-timer');
        const timerFill = el('div', 'snpc-drill-timerfill');
        timer.append(timerFill);
        post.append(ringEl, arrow);
        stage.append(post, timer);
        stage.setAttribute('aria-label', `Swipe the way the arrow points as the ring closes.`);
        let start = null;
        const onDown = (e) => { if (!alive()) return; e.preventDefault(); try { stage.setPointerCapture(e.pointerId); } catch { /* fine */ } start = point(e); };
        const onUp = (e) => {
            if (!start || !alive()) return;
            const end = point(e);
            const dir = swipeDir(end[0] - start[0], (end[1] - start[1]) * 0.625, { eight: run.difficulty === 'hard', min: 0.05 });
            start = null;
            if (dir) { if (drill.sound) sfx(drill.sound); act({ type: 'dir', dir }); }
        };
        stage.addEventListener('pointerdown', onDown);
        stage.addEventListener('pointerup', onUp);
        stage.addEventListener('pointercancel', () => { start = null; });
        // A pad of arrows under the stage, for a mouse without dragging or a tap instead of a swipe.
        const pad = el('div', 'snpc-drill-pad');
        const dirs = run.difficulty === 'hard' ? ['up-left', 'up', 'up-right', 'left', '', 'right', 'down-left', 'down', 'down-right'] : ['', 'up', '', 'left', '', 'right', '', 'down', ''];
        for (const d of dirs) {
            if (!d) { pad.append(el('span')); continue; }
            const b = el('button', 'snpc-drill-padbtn', ARROW[d]);
            b.type = 'button';
            b.setAttribute('aria-label', `Strike ${d.replace('-', ' and ')}`);
            b.addEventListener('click', () => { if (drill.sound) sfx(drill.sound); act({ type: 'dir', dir: d }); });
            pad.append(b);
        }
        controls.append(pad);
        parts.swipe = { arrow, ringEl, timerFill, post };
    } else if (mech === 'sigil') {
        const board = el('div', 'snpc-drill-sigil');
        const timer = el('div', 'snpc-drill-timer');
        const timerFill = el('div', 'snpc-drill-timerfill');
        timer.append(timerFill);
        stage.append(board, timer);
        stage.setAttribute('aria-label', 'Draw through the numbered points in order.');
        let drawing = false;
        const touchAt = (e) => {
            const [x, y] = point(e);
            const v = moveView(run);
            if (!v.points) return;
            // A point is reached when the finger or mouse comes within its circle (a bit bigger on a phone).
            const reach = touchDevice() ? 0.085 : 0.065;
            v.points.forEach((p, i) => { if (!p.hit && Math.hypot(p.x - x, (p.y - y) * 0.625) <= reach) act({ type: 'point', index: i }); });
        };
        stage.addEventListener('pointerdown', (e) => { if (!alive()) return; e.preventDefault(); drawing = true; try { stage.setPointerCapture(e.pointerId); } catch { /* fine */ } touchAt(e); });
        stage.addEventListener('pointermove', (e) => { if (drawing) touchAt(e); });
        for (const ev of ['pointerup', 'pointercancel']) stage.addEventListener(ev, () => { drawing = false; });
        parts.sigil = { board, timerFill, nodes: [] };
    } else if (mech === 'track') {
        const canvas = document.createElement('canvas');
        canvas.className = 'snpc-drill-range';
        canvas.setAttribute('aria-hidden', 'true');
        const pips = el('div', 'snpc-drill-pips');
        pips.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < run.rounds; i++) pips.append(el('i'));
        const focus = el('button', 'snpc-drill-focus', 'Focus');
        focus.type = 'button';
        focus.addEventListener('pointerdown', (e) => e.stopPropagation());
        focus.addEventListener('click', () => act({ type: 'focus' }));
        const cheer = partner ? createCheer(partner) : null;
        stage.append(canvas, pips, focus, ...(cheer ? [cheer.el] : []));
        stage.setAttribute('aria-label', `The range: hit each ${mark}. Arrow keys move the crosshair, Space shoots, F is Focus.`);
        let painter = createRangePainter(canvas, { world: worldId(), calm: calm() });
        const fit = () => sizeRange(run, painter.size());
        fit();
        // A painting of the world's own takes the place of the drawn scenery, when the Content Kit has one.
        readWalkPictures().then(() => {
            const backdrop = scenePicture(range.scene);
            if (backdrop && alive()) { painter = createRangePainter(canvas, { world: worldId(), backdrop, calm: calm() }); fit(); }
        });
        window.addEventListener('resize', fit);
        const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
        watch?.observe(stage);
        cleanups.push(() => { window.removeEventListener('resize', fit); watch?.disconnect(); cheer?.stop(); });
        const shoot = (x, y, reach) => {
            if (!alive()) return;
            if (drill.sound) sfx(drill.sound);
            const events = actMoveRun(run, { type: 'shot', x, y, reach });
            painter.shoot(x, y, events[0]);
            handle(events);
            draw();
        };
        stage.addEventListener('pointerdown', (e) => {
            if (!alive()) return;
            e.preventDefault();
            const [x, y] = point(e);
            aim.x = x; aim.y = y; aim.on = e.pointerType !== 'touch';
            // A fingertip covers more than a mouse pointer, so a tap reaches a little further.
            shoot(x, y, e.pointerType === 'touch' ? 1.25 : 1);
        });
        stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const [x, y] = point(e); aim.x = x; aim.y = y; aim.on = true; });
        parts.track = { draw: (v, dt) => painter.draw(v, aim, dt), pips, focus, cheer, shoot };
    } else if (mech === 'beat') {
        const lanes = lanesNow;
        const road = el('div', 'snpc-drill-lanes');
        road.style.setProperty('--lanes', String(lanes));
        const laneEls = Array.from({ length: lanes }, (_, i) => {
            const lane = el('div', 'snpc-drill-lane');
            lane.dataset.lane = String(i);
            lane.addEventListener('pointerdown', (e) => { e.preventDefault(); if (drill.sound) sfx(drill.sound); flash(i); act({ type: 'lane', lane: i }); });
            road.append(lane);
            return lane;
        });
        const line = el('div', 'snpc-drill-hitline');
        road.append(line);
        stage.append(road);
        stage.setAttribute('aria-label', `Tap a lane as its ${mark} reaches the line.`);
        const flash = (i) => { const lane = laneEls[i]; lane.classList.remove('is-hit'); void lane.offsetWidth; lane.classList.add('is-hit'); };
        // Lane buttons under the stage, for a keyboard user who tabs to them, or a big thumb.
        const row = el('div', 'snpc-drill-lanebtns');
        const names = lanes === 3 ? ['Left', 'Middle', 'Right'] : ['Left', 'Right'];
        names.forEach((n, i) => {
            const b = el('button', 'snpc-act-btn', n);
            b.type = 'button';
            b.addEventListener('click', () => { if (drill.sound) sfx(drill.sound); flash(i); act({ type: 'lane', lane: i }); });
            row.append(b);
        });
        controls.append(row);
        parts.beat = { road, laneEls, notes: new Map(), flash };
    }
    stage.append(popup);

    /** A pointer event as stage units (0 to 1 across and down). */
    function point(e) {
        const r = stage.getBoundingClientRect();
        return [Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))), Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height)))];
    }

    /* ------------------------------------------------------------------ the action button */

    if (mech !== 'target') {
        stage.dataset.action = mech === 'track' ? 'Space' : 'event';
        if (['track', 'swipe', 'beat'].includes(mech)) stage.dataset.steer = WASD;
        // Squares and points are chosen with the arrow keys; an arrow or a lane is met by its timing alone.
        const spots = () => (mech === 'popup' ? parts.popup.cells.map(c => c.b) : mech === 'sigil' ? parts.sigil.nodes.filter(n => !n.classList.contains('is-hit')) : []);
        stage.addEventListener('wk-action', () => {
            if (mech === 'swipe') act({ type: 'dir', any: true });
            else if (mech === 'beat') { if (drill.sound) sfx(drill.sound); act({ type: 'lane', any: true }); }
            else { const at = document.activeElement; if (!spots().includes(at)) spots()[0]?.focus({ preventScroll: true }); else if (mech === 'popup') act({ type: 'cell', cell: Number(at.dataset.cell) }); else at.click(); }
        });
        if (mech === 'popup' || mech === 'sigil') stage.addEventListener('keydown', (e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: mech === 'popup' ? -3 : -1, ArrowDown: mech === 'popup' ? 3 : 1 }[e.code]; const all = spots();
            if (!step || !all.length) return;
            e.preventDefault(); const at = all.indexOf(document.activeElement); const to = at < 0 ? 0 : mech === 'popup' ? at + step : (at + step + all.length) % all.length;
            if (all[to] && !(Math.abs(step) === 1 && mech === 'popup' && Math.floor(to / 3) !== Math.floor(at / 3))) all[to].focus({ preventScroll: true });
        });
    }

    /* ------------------------------------------------------------------ keys (heard on the page while the drill is on screen) */

    let pendingDir = '';
    let dirTimer = 0;
    const aim = { x: 0.5, y: 0.5, on: false };
    const aimHeld = new Set();
    const onKey = (e) => {
        if (!wrap.isConnected || finished) { removeKeys(); return; }
        if (!win.isOpen() || e.repeat || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        if (mech === 'popup') {
            const cell = cellOfKey(e.code);
            if (cell >= 0) { e.preventDefault(); act({ type: 'cell', cell }); }
        } else if (mech === 'swipe') {
            const dir = keyDir(e.code);
            if (!dir) return;
            e.preventDefault();
            // On a hard drill two arrow keys pressed together make a diagonal, so a key waits a moment for its partner.
            if (run.difficulty !== 'hard') { act({ type: 'dir', dir }); return; }
            if (pendingDir) { clearTimeout(dirTimer); const both = combineDirs(pendingDir, dir); pendingDir = ''; act({ type: 'dir', dir: both }); return; }
            pendingDir = dir;
            dirTimer = setTimeout(() => { const d = pendingDir; pendingDir = ''; if (d) act({ type: 'dir', dir: d }); }, 70);
        } else if (mech === 'sigil') {
            const n = /^(Digit|Numpad)([1-9])$/.exec(e.code);
            if (!n) return;
            const v = moveView(run);
            const at = (v.points || []).findIndex(p => p.n === Number(n[2]) && !p.decoy);
            if (at >= 0) { e.preventDefault(); act({ type: 'point', index: at }); }
        } else if (mech === 'track') {
            const dir = keyDir(e.code);
            if (dir && !e.code.startsWith('Numpad')) { e.preventDefault(); aimHeld.add(dir); aim.on = true; return; }
            // A keyboard aim gets a slightly bigger target, since steering a crosshair with keys is harder than pointing.
            if (e.code === 'KeyF') { e.preventDefault(); act({ type: 'focus' }); return; }
            if (e.code === 'Space' || (e.code === 'Enter' && e.target !== parts.track.focus)) { e.preventDefault(); aim.on = true; parts.track.shoot(aim.x, aim.y, 1.25); }
        } else if (mech === 'beat') {
            const lane = laneOfKey(e.code, lanesNow);
            if (lane < 0) return;
            e.preventDefault();
            if (drill.sound) sfx(drill.sound);
            parts.beat.flash(lane);
            act({ type: 'lane', lane });
        }
    };
    const onKeyUp = (e) => { if (!wrap.isConnected || finished) { removeKeys(); return; } const dir = keyDir(e.code); if (dir) aimHeld.delete(dir); };
    const removeKeys = () => { document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); clearTimeout(dirTimer); };
    if (mech !== 'target') { document.addEventListener('keydown', onKey); cleanups.push(removeKeys); }
    if (mech === 'track') document.addEventListener('keyup', onKeyUp);
    /** Moves the keyboard's crosshair by the arrow keys held. */
    function steer(dt) {
        if (!aimHeld.size) return;
        let dx = 0; let dy = 0;
        for (const d of aimHeld) { dx += d.includes('right') ? 1 : d.includes('left') ? -1 : 0; dy += d.includes('down') ? 1 : d.includes('up') ? -1 : 0; }
        const len = Math.hypot(dx, dy) || 1;
        const step = (AIM_SPEED * dt) / 1000;
        aim.x = Math.min(1, Math.max(0, aim.x + (dx / len) * step));
        aim.y = Math.min(1, Math.max(0, aim.y + ((dy / len) * step) / run.range.aspect));
    }

    /* ------------------------------------------------------------------ drawing */

    let roundParts = -1;      // the round whose sigil points are drawn
    let sinceDrawn = 0;       // for the range, whose shots and sparks move by themselves
    function draw() {
        const v = moveView(run);
        counter.textContent = run.over ? 'Drill done' : `${mark[0].toUpperCase()}${mark.slice(1)} ${v.round} of ${run.rounds}`;
        win.setSub(counter.textContent);
        comboText.textContent = run.combo >= 2 ? `Combo x${run.combo}` : 'Combo';
        comboFill.style.width = `${Math.min(10, run.combo) * 10}%`;
        comboBox.classList.toggle('is-hot', run.combo >= 5);
        pointsText.textContent = `${run.points} pts`;
        sparBanner.hidden = !v.spar;
        if (v.spar && run.spar) sparBanner.textContent = `${fight ? 'Spar' : 'Side by side'} with ${partner}: you ${run.spar.mine}, ${partner} ${run.spar.theirs}`;

        if (mech === 'target') {
            const t = parts.target;
            if (v.live) {
                t.ring.style.left = `${(v.center - v.width / 2) * 100}%`;
                t.ring.style.width = `${v.width * 100}%`;
                t.dot.style.left = `${v.mark * 100}%`;
            }
        } else if (mech === 'popup') {
            const shown = new Map((v.cells || []).map(c => [c.cell, c]));
            parts.popup.cells.forEach(({ b, ringEl }, i) => {
                const c = shown.get(i);
                b.classList.toggle('is-mark', c?.kind === 'mark');
                b.classList.toggle('is-decoy', c?.kind === 'decoy');
                b.setAttribute('aria-label', `Cell ${i + 1}${c ? (c.kind === 'mark' ? `, the ${mark}` : ', a decoy') : ''}`);
                ringEl.style.transform = `scale(${c ? 0.35 + 0.65 * c.left : 0})`;
            });
        } else if (mech === 'swipe') {
            const s = parts.swipe;
            s.post.classList.toggle('is-live', Boolean(v.live));
            s.arrow.textContent = v.live ? ARROW[v.dir] : '';
            s.arrow.classList.toggle('is-feint', Boolean(v.feinted));
            s.post.setAttribute('aria-label', v.live ? `Strike ${v.dir.replace('-', ' and ')}` : 'Get ready');
            s.ringEl.style.transform = `scale(${v.live ? 0.55 + 1.2 * v.ring : 0})`;
            s.ringEl.classList.toggle('is-closed', v.live && v.ring <= 0.02);
            s.timerFill.style.width = `${(v.live ? v.left : 0) * 100}%`;
        } else if (mech === 'sigil') {
            const s = parts.sigil;
            if (!v.live) { if (roundParts !== -1) { s.board.replaceChildren(); s.nodes = []; roundParts = -1; } }
            else {
                if (roundParts !== run.results.length) {
                    roundParts = run.results.length;
                    s.board.replaceChildren();
                    s.nodes = v.points.map((p, i) => {
                        const b = el('button', `snpc-drill-point${p.decoy ? ' is-decoy' : ''}`, p.decoy ? '✕' : String(p.n));
                        b.type = 'button';
                        b.style.left = `${p.x * 100}%`;
                        b.style.top = `${p.y * 100}%`;
                        b.setAttribute('aria-label', p.decoy ? 'A false point: leave it' : `Point ${p.n}`);
                        // A tap on a point counts; the stage's own listener sees a drag that passes over it.
                        b.addEventListener('click', () => act({ type: 'point', index: i }));
                        b.addEventListener('pointerdown', (e) => e.stopPropagation());
                        s.board.append(b);
                        return b;
                    });
                }
                v.points.forEach((p, i) => { s.nodes[i]?.classList.toggle('is-hit', p.hit); s.nodes[i]?.classList.toggle('is-next', !p.decoy && p.n === v.next); });
            }
            s.timerFill.style.width = `${(v.live ? v.left : 0) * 100}%`;
        } else if (mech === 'track') {
            const k = parts.track;
            run.results.forEach((q, i) => { if (!k.pips.children[i].className) k.pips.children[i].className = `is-${q}`; });
            k.focus.style.setProperty('--full', `${(v.focus / FOCUS_FULL) * 100}%`);
            k.focus.classList.toggle('is-ready', v.focus >= FOCUS_FULL);
            k.focus.classList.toggle('is-on', v.slow > 0);
            k.focus.setAttribute('aria-label', v.slow > 0 ? 'Focus is on' : v.focus >= FOCUS_FULL ? 'Focus is ready' : `Focus: ${v.focus} of ${FOCUS_FULL} hits`);
            k.draw(v, sinceDrawn / 1000);
            sinceDrawn = 0;
        } else if (mech === 'beat') {
            const b = parts.beat;
            const seen = new Set();
            for (const n of v.notes || []) {
                seen.add(n.id);
                let node = b.notes.get(n.id);
                if (!node) {
                    node = el('div', `snpc-drill-note${n.ghost ? ' is-ghost' : ''}`);
                    b.laneEls[n.lane].append(node);
                    b.notes.set(n.id, node);
                }
                node.style.top = `${Math.min(1.1, n.y) * 86}%`;
                node.classList.toggle('is-done', Boolean(n.judged));
            }
            for (const [id, node] of b.notes) if (!seen.has(id)) { node.remove(); b.notes.delete(id); }
        }
    }

    /* ------------------------------------------------------------------ what happened */

    function handle(events) {
        for (const e of events) {
            const cheer = parts.track?.cheer;
            if (e.type === 'stray') { if (!parts.track) pop('Off!', 'miss'); else status.textContent = 'Off the mark.'; buzz(25); continue; }
            if (e.type === 'friend') { sfx('activity_drill_miss'); buzz(45); status.textContent = `That was a ${range.friend}!${e.cost ? ` -${e.cost}` : ''}`; cheer?.react('displeased', ['Hey! Not that one!']); continue; }
            if (e.type === 'focus') { sfx('activity_mech_good'); status.textContent = 'Focus: everything slows down.'; cheer?.react('neutral', ['Everything slows down. Use it.']); continue; }
            if (e.type === 'rush') { status.textContent = e.spar || run.spar ? lastTold : 'Here they all come!'; cheer?.react('uneasy', ['Here they all come!']); if (run.spar) speak('moment', '', '', lastBit); continue; }
            if (e.type === 'progress') { sfx('activity_mech_good'); continue; }
            if (e.type === 'appear') { if (status.textContent === 'Get ready...') status.textContent = 'Go!'; if (e.spar && e.index === run.spar?.from && run.mechanic !== 'beat' && !parts.track) { status.textContent = lastTold; speak('moment', '', '', lastBit); } continue; }
            if (e.type !== 'round') continue;
            sfx(e.quality === 'miss' ? 'activity_drill_miss' : 'activity_drill_hit');
            buzz(e.quality === 'miss' ? 45 : 12);
            const comboWord = e.combo >= 3 ? ` x${e.combo}` : '';
            if (!parts.track) pop(`${QUALITY_TEXT[e.quality]}${e.quality !== 'miss' ? comboWord : ''}`, e.quality);
            if (cheer) {
                if (e.combo === 5) cheer.react('delighted', ['You are on fire!']);
                else if (e.quality === 'miss') cheer.react('uneasy', ['Too slow.', 'Breathe, then shoot.']);
                else if (e.quality === 'perfect') cheer.react('delighted', ['Dead centre.', 'Now that was a shot.', 'Clean.']);
                else if (e.combo % 2) cheer.react('pleased', ['Not bad.', 'That counts.']);
            }
            status.textContent = e.spar && e.roll
                ? `${QUALITY_TEXT[e.quality]} ${partner} ${e.roll === 'miss' ? 'missed' : e.roll === 'perfect' ? 'answered perfectly' : 'answered'}.`
                : e.quality === 'miss' ? (e.late ? 'Too slow.' : 'Missed.') : `${QUALITY_TEXT[e.quality]} +${e.gained}`;
            if (e.combo === 5 || e.combo === 10) speak('moment', '', '', `the player is on a combo of ${e.combo}`);
        }
        if (run.over && !finished) setTimeout(finish, REVEAL_MS);
    }

    function frame(now) {
        // The window was closed or another screen took this one's place: stop the clock and let go of every listener.
        if (!alive()) { stop(); return; }
        const dt = Math.min(100, now - last);
        last = now;
        if (mech === 'track') steer(dt);
        sinceDrawn += dt;
        handle(stepMoveRun(run, dt));
        draw();
        if (!run.over) raf = requestAnimationFrame(frame);
    }

    function stop() {
        cancelAnimationFrame(raf);
        while (cleanups.length) { try { cleanups.pop()(); } catch { /* gone */ } }
    }

    function finish() {
        if (finished || !win.isOpen() || !wrap.isConnected) { if (!finished) { finished = true; stop(); } return; }
        finished = true;
        stop();
        // Run inside an exam: hand the run back and let the exam judge it (nothing is settled here).
        if (ctx.onFinish) { ctx.onFinish(run); return; }
        const rewards = drillRewards(run);
        speak('end', '', rewards.grade);
        const hits = run.results.filter(q => q !== 'miss').length;
        const sparOut = sparOutcome(run);
        const record = saveDrillBest(ctx.bestKey || ctx.activityId || drill.id, run);
        const sparText = !sparOut ? '' : !fight ? (sparOut.winner === 'draw' ? `You and ${partner} kept pace, ${sparOut.mine} points each.` : `Side by side, ${sparOut.winner === 'player' ? `you got more done than ${partner}` : `${partner} got more done than you`}, ${Math.max(sparOut.mine, sparOut.theirs)} points to ${Math.min(sparOut.mine, sparOut.theirs)}.`) : sparOut.winner === 'player' ? `You won the spar against ${partner}, ${sparOut.mine} to ${sparOut.theirs}.`
            : sparOut.winner === 'partner' ? `${partner} won the spar, ${sparOut.theirs} to ${sparOut.mine}.` : `The spar with ${partner} was a draw, ${sparOut.mine} each.`;
        const lines = settleActivity({
            extra: scoreNews(board, record, run.points),
            activityId: ctx.activityId || drill.id, label, partner, subject: ctx.subject || '', lines: win.talk(),
            winners: sparOut && fight ? (sparOut.winner === 'player' ? [win.userName] : sparOut.winner === 'partner' ? [partner] : []) : [],
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${hits} of ${run.rounds} hit, ${run.points} points${sparText ? `; ${sparText.replace(/\.$/, '')}` : ''}.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, profXp: rewards.profXp, partnerProfXp: rewards.partnerProfXp },
        });
        const top = [`${run.points} points, best combo ${run.bestCombo}.`];
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        if (sparText) top.push(sparText);
        resultCard({
            title: `${hits} of ${run.rounds} hit`, grade: rewards.grade, extra: record.isBest ? 'new best' : `${run.results.filter(q => q === 'perfect').length} perfect`,
            lines: [...top, ...lines], again: 'Drill again', onAgain, onLeave, win,
        });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }

    draw();
    speak('start');
    { const [line, how] = moveGuide(mech, mark, lanesNow, ctx.twist || '', range?.friend, drill.terms?.hit); guide.set(line, { how }); }
    status.textContent = 'Get ready...';
    last = performance.now();
    raf = requestAnimationFrame(frame);
    if (mech === 'target') setTimeout(() => { if (alive()) parts.target.press.button.focus({ preventScroll: true }); }, 0);
    else if (mech === 'popup') setTimeout(() => { if (alive()) parts.popup.cells[4].b.focus({ preventScroll: true }); }, 0);
    return { run, stop: () => { finished = true; stop(); } };
}

export { normalizeActionKey };
