import { WASD } from '../../../src/action-button.js';
import { newFlight, goalOf, raceOutcome, timeOf, flightRewards, describeFlight, topFlight, MOUNTS } from '../../../src/activity-flight-core.js';
import { trainingPoints, runStatsOf } from '../../../src/activity-stat-core.js';
import { readWalkPictures, scenePicture, calm } from '../../../src/mission-walk.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, sfx, activitySettings, saveDrillBest, scoreNews, cardOf } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard, chaseLine } from './board.js';
import { createCheer } from './cheer.js';
import { createFlightStage, clock } from './flight-stage.js';
import { HORIZONS } from './flight-draw.js';

/**
 * Ring Flight in the Activities window (fork): one run, from the countdown to the result. The rules are in src/activity-flight-core.js,
 * what the combat sheets do in src/activity-stat-core.js, the picture and the controls in flight-stage.js and flight-draw.js.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };

/** What to do on this mount, in one line for the device in hand. */
export function flightHow(mount) {
    const steer = pick('Drag anywhere on the picture to steer.', 'Steer with the arrow keys or W A S D, or drag with the mouse.');
    const b = pick(`Hold ${mount.button}`, `Hold ${mount.button} (Space)`, WASD);
    return `${steer} ${{
        fly: `${b} to go faster while the bar lasts.`,
        step: `${pick('Tap', 'Press')} ${mount.button}${pick('', ' (Space)', WASD)} to vanish forward: three steps, and they come back.`,
        odm: `${b} to be pulled up and on, let go to fall and swing. Rings refill the gas.`,
        ride: `${pick('Tap', 'Press')} ${mount.button}${pick('', ' (Space)', WASD)} for the fences, and hold ${mount.button2}${pick('', ' (Shift)')} to go faster.`,
    }[mount.move]}`;
}

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId: string, label: string, mount: string, game: string, difficulty: string, subject?: string, subjectLabel?: string,
 *           me?: object, them?: object, bestKey: string, onLeave: () => void, onAgain: () => void, rng?: () => number }} ctx me, them: runnerOf()
 */
export function runFlight(win, ctx) {
    const { partner, label, onLeave, onAgain } = ctx;
    const s = activitySettings();
    const race = ctx.game === 'race';
    const mount = MOUNTS[ctx.mount];
    const rival = partner;
    const run = newFlight({ mount: ctx.mount, game: ctx.game, difficulty: ctx.difficulty, assist: assistOn(s), me: ctx.me, them: ctx.them || ctx.me, alone: !partner, rng: ctx.rng || Math.random });
    let finished = false;
    let stage = null;
    let cheer = null;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, ctx.icon || 'fa-wind');
    win.setHelp([
        { title: 'The goal', text: race ? `Two laps through the gates, in order, ${partner ? `before ${partner}` : 'as fast as you can'}. A gate you leave out costs 2 seconds.` : 'Go through as many rings as you can before the time is up, in any order. Gold rings lie off the way: they are worth three times as much and give 5 seconds.' },
        { title: 'How to steer', text: `${flightHow(mount)} An arrow at the edge shows where the next ring is.` },
        { title: 'Chains', text: 'Each ring soon after the last one makes the chain longer and the next ring worth more. A bump ends it.' },
        { title: 'Your stats', text: 'Your combat sheet counts: speed makes you faster, handling lets you turn sharper, and the third stat lets you hurry for longer. Your rank in the skill gives you a little more reach. In a race your partner\'s own sheet decides how fast they are.' },
        { title: 'What it trains', text: `${ctx.subjectLabel ? `Every run trains ${ctx.subjectLabel}. ` : ''}${s.statTraining ? `A good ${race ? 'race trains your speed' : 'ring run trains your handling'}; with enough training the stat rises by one, at most once a day.` : 'Training of stats is off in the Activities settings.'}` },
    ]);
    const speak = talker(win, partner, label, () => describeFlight(run, rival));
    win.onSay((text) => { speak('chat', text); });

    const wrap = el('div', 'snpc-act-flight');
    const guide = guideBox();
    guide.set(race ? `${partner ? `Beat ${partner}` : 'Against the clock'}: two laps through the gates.` : `Get the ${goalOf(run)} rings before the time is up.`, { how: flightHow(mount) });
    const place = el('div', 'snpc-fly-place');
    const board = { board: ctx.bestKey, label: `${label} (${mount.label.toLowerCase()}, ${race ? 'race' : 'rings'})`, profs: mount.profs, taste: label, top: topFlight(mount.id, ctx.game, ctx.difficulty), partner };
    wrap.append(guide.el, ...(race && partner ? [] : [chaseLine(board, () => run.points)]), place);
    win.main.replaceChildren(wrap);

    cheer = partner && !race ? createCheer(partner) : null;
    const stop = () => { stage?.stop(); cheer?.stop(); };
    whenGone(wrap, () => { finished = true; stop(); });

    let lastTold = 0;
    function onEvent(e) {
        if (e.type === 'ring' || e.type === 'gate') {
            sfx('activity_ring_pass'); buzz(e.gold ? 25 : 10);
            if (e.gold) cheer?.react('delighted', ['Gold!', 'You found it.', 'Look at that.']);
            else if (e.chain % 6 === 0) cheer?.react('pleased', ['Keep going!', 'What a chain.', 'Beautiful.']);
        } else if (e.type === 'dash' || e.type === 'hook') sfx(mount.sound);
        else if (e.type === 'jump') sfx('activity_horse_jump');
        else if (e.type === 'go') sfx(mount.sound);
        else if (e.type === 'bump') { sfx('activity_mech_miss'); buzz(45); cheer?.react('uneasy', ['Careful!', 'Watch out!', 'Ouch.']); } else if (e.type === 'missed') buzz(30);
        else if (e.type === 'lap') speak('moment', '', '', `the last lap begins${partner ? `; the player is ${describeFlight(run, rival).includes('ahead') ? 'in front' : 'behind'}` : ''}`);
        if (e.type === 'ring' && !race && run.got === Math.ceil(goalOf(run) / 2) && !lastTold) { lastTold = 1; speak('moment', '', '', `the player has half of the rings with ${Math.round(run.timeLeft)} seconds left`); }
    }

    function finish() {
        if (finished || !win.isOpen() || !wrap.isConnected) return;
        finished = true;
        stop();
        const rewards = flightRewards(run);
        speak('end', '', rewards.grade);
        const out = raceOutcome(run);
        const record = saveDrillBest(ctx.bestKey, run);
        const stat = runStatsOf(activeCombatType())[race ? 'speed' : 'handling'];
        const points = trainingPoints(rewards.grade, run.difficulty);
        const told = out ? (out.winner === 'player' ? `You beat ${rival}` : out.winner === 'draw' ? `A draw with ${rival}` : `${rival} won`) : race ? (run.finishedAt ? `Home in ${clock(timeOf(run))}` : 'Not home in time') : `${run.got} of ${goalOf(run)} rings`;
        const lines = settleActivity({
            extra: scoreNews(board, record, run.points),
            activityId: ctx.activityId, label, partner, subject: ctx.subject || '', lines: win.talk(),
            winners: out && partner ? (out.winner === 'player' ? [win.userName] : out.winner === 'rival' ? [partner] : []) : [],
            summary: `${label}, ${mount.label.toLowerCase()} ${race ? 'race' : 'ring run'}${partner ? ` with ${partner}` : ' alone'}: ${out && partner ? (out.winner === 'player' ? `${win.userName} won` : out.winner === 'draw' ? 'a draw' : `${partner} won`) : told}, ${run.points} points.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, profXp: rewards.profXp, partnerProfXp: rewards.partnerProfXp, trainStat: stat && points ? { stat: stat.id, points, partner: race } : null },
        });
        const top = out ? [`You: ${out.mine ? clock(out.mine) : 'not home in time'}. ${rival}: ${out.theirs ? clock(out.theirs) : 'still on the way'}.`] : [];
        if (run.penalty) top.push(`${run.penalty / 2} gate${run.penalty === 2 ? '' : 's'} left out: ${run.penalty} seconds added.`);
        top.push(`${run.points} points, best chain ${run.bestChain}.`);
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({ title: told, grade: rewards.grade, extra: record.isBest ? 'new best' : '', lines: [...top, ...lines], again: 'Go again', onAgain, onLeave, win });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }

    const theirs = partner ? cardOf(partner) : null;
    const face = String(theirs?.imageUrl || theirs?.teaPortrait || '');
    function start(backdrop) {
        if (finished || !wrap.isConnected) return;
        stage = createFlightStage({ run, rival, backdrop, calm: calm(), small: touchDevice(), invert: s.flightInvert, corner: cheer?.el || null, face, mate: partner, isOpen: () => win.isOpen(), onEvent, onOver: finish });
        if (!stage.ok) {
            guide.set('This browser cannot draw it.', { how: 'Ring Flight needs WebGL. Turn on hardware acceleration in the browser\'s settings, or try another browser.' });
            const back = el('button', 'snpc-act-btn', 'Back to the hub');
            back.type = 'button';
            back.addEventListener('click', onLeave);
            place.replaceChildren(back);
            finished = true;
            return;
        }
        place.replaceChildren(stage.el);
        stage.el.focus({ preventScroll: true });
        speak('start');
    }
    // The painted horizon is optional; the game does not wait long for it.
    Promise.race([readWalkPictures().then(() => scenePicture(HORIZONS[run.course.scene])), new Promise(done => { setTimeout(() => done(''), 1500); })]).catch(() => '').then(found => start(found || ''));
    return { run, stop: () => { finished = true; stop(); } };
}
