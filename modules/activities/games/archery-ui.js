import { newArchery, WEAPONS, archeryRewards, archeryOutcome, archeryResults, describeArchery, topArchery, SHOTS, FULL } from '../../../src/activity-archery-core.js';
import { trainingPoints, runStatsOf } from '../../../src/activity-stat-core.js';
import { readWalkPictures, scenePicture, calm } from '../../../src/mission-walk.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, sfx, activitySettings, saveDrillBest, scoreNews } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard, chaseLine } from './board.js';
import { createCheer } from './cheer.js';
import { createArcheryStage } from './archery-stage.js';
import { LANES } from './archery-draw.js';

/** The Archery Range in the Activities window (fork): one round of ten shots against the partner, from the first aim to the result. */
const el = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const SOUNDS = { bow: 'activity_bow_loose', fire: 'activity_cast_fire', gun: 'sniper_rifle_shot' };

/** How to aim, in a line or two for the device in hand. */
export function archeryHow(aim, help) {
    const how = {
        point: pick('Hold a finger anywhere and slide it to move the sight: it never has to cover the target. It draws by itself while you hold; let go to shoot. A quick tap does nothing.', 'Point with the mouse, hold the button to draw, let go to shoot. Or aim with the arrow keys, hold Space and let go.'),
        pull: pick('Press on the target and pull back (down) to draw; the aim stays where you pressed. Let go to shoot.', 'Press on the target and drag back (down) to draw; the aim stays where you pressed. Let go to shoot. Or aim with the arrow keys, hold Space and let go.'),
        taps: pick('A line moves across: tap to stop it. A second one moves up and down: tap to shoot.', 'A line moves across: click or press Space to stop it. A second one moves up and down: once more to shoot.'),
    }[aim];
    return `${how} ${help || aim === 'taps' ? 'The shot lands where you point. In wind, put the yellow dot on the middle instead.' : 'The marks under the sight show the drop at 15, 25 and 35 m; lean against the wind.'}`;
}

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId: string, label: string, icon?: string, weapon: string, aim: string, help: boolean, difficulty: string, subject?: string, subjectLabel?: string,
 *           me?: object, them?: object, bestKey: string, onLeave: () => void, onAgain: () => void, rng?: () => number }} ctx me, them: runnerOf()
 */
export function runArchery(win, ctx) {
    const { partner, label, onLeave, onAgain } = ctx;
    const s = activitySettings();
    const weapon = WEAPONS[ctx.weapon];
    const rival = partner;
    const round = newArchery({ weapon: ctx.weapon, aim: ctx.aim, help: ctx.help, difficulty: ctx.difficulty, assist: assistOn(s), me: ctx.me, them: ctx.them || ctx.me, rng: ctx.rng || Math.random });
    let finished = false; let stage = null;
    if (!ctx.keepTalk) win.resetTalk();
    win.setView('play');
    win.setTitle(label, ctx.icon || 'fa-bullseye');
    win.setHelp([
        { title: 'The goal', text: `Ten shots, nearest the middle counts most: 10 for a bullseye, 1 at the rim. The last one, at 40 m, counts three times. ${partner ? `${partner} shoots after each of yours.` : 'The line over the range says whose score is next to beat.'}` },
        { title: 'How to aim', text: archeryHow(round.aim, round.help) },
        { title: 'Wind', text: 'The flag and the arrow at the top show the wind. It pushes a slow shot more than a fast one. On the hard setting there is no yellow dot.' },
        { title: 'Your stats', text: 'Your combat sheet counts: handling keeps your hand steadier, speed draws faster, and the third stat lets you hold a full draw for longer. Your rank in the skill is a little forgiving at the rings. Your partner shoots as well as their own sheet says.' },
        { title: 'What it trains', text: `${ctx.subjectLabel ? `Every round trains ${ctx.subjectLabel}. ` : ''}${s.statTraining ? 'A good round also trains a stat; with enough training it rises by one, at most once a day.' : 'Training of stats is off in the Activities settings.'}` },
    ]);
    const speak = talker(win, partner, label, () => describeArchery(round, rival));
    win.onSay((text) => { speak('chat', text); });
    const wrap = el('div', 'snpc-act-flight'); const guide = guideBox(); const place = el('div', 'snpc-fly-place');
    guide.set(partner ? `Ten shots against ${partner}.` : 'Ten shots. Nearest the middle counts most.', { how: archeryHow(round.aim, round.help) });
    const board = { board: ctx.bestKey, label: `${label} (${weapon.label.toLowerCase()})`, profs: weapon.profs, taste: label, top: topArchery(), partner };
    // Alone, the scores of others are what there is to beat; a partner is beaten shot by shot.
    wrap.append(guide.el, ...(partner || ctx.onFinish ? [] : [chaseLine(board, () => round.points)]), place);
    win.main.replaceChildren(wrap);
    const cheer = partner ? createCheer(partner) : null;
    const stop = () => { stage?.stop(); cheer?.stop(); };
    whenGone(wrap, () => { finished = true; stop(); });

    function onEvent(e) {
        if (e.type === 'shot') { sfx(SOUNDS[weapon.look]); buzz(18); }
        else if (e.type === 'full') { sfx('activity_armor_strain'); buzz(10); }
        else if (e.type === 'hit') {
            sfx('activity_bow_hit'); if (e.ring >= 9) sfx('activity_mech_perfect'); buzz(28);
            if (e.ring === 10) cheer?.react('delighted', ['Dead centre!', 'Show-off.', 'Beautiful.']); else if (e.ring >= 7) cheer?.react('pleased', ['Clean shot.', 'Good. Again.']); else cheer?.react('neutral', ['It counts.', 'Nearer the middle.']);
        } else if (e.type === 'miss') { sfx('activity_bow_miss'); cheer?.react('uneasy', ['The wind took it.', 'Breathe out, then let go.']); }
        else if (e.type === 'round' && round.round === 3) speak('moment', '', '', `the last, long shot is next: the player has ${archeryOutcome(round).mine}${partner ? `, ${partner} has ${archeryOutcome(round).theirs}` : ''}`);
    }
    function finish() {
        if (finished || !win.isOpen() || !wrap.isConnected) return;
        finished = true;
        stop();
        // Inside an exam: the shots go back to it, and nothing is settled here.
        if (ctx.onFinish) { ctx.onFinish(Object.assign(round, { results: archeryResults(round) })); return; }
        const rewards = archeryRewards(round); const out = archeryOutcome(round);
        speak('end', '', rewards.grade);
        const record = saveDrillBest(ctx.bestKey, round);
        const type = activeCombatType();
        const stat = (type?.stats || []).find(x => x.id === weapon.stat) || runStatsOf(type).handling;
        const points = trainingPoints(rewards.grade, round.difficulty);
        const told = !partner ? { perfect: 'A master\'s round', good: 'Well shot', fair: 'A fair round', poor: 'The wind won' }[rewards.grade] : out.winner === 'player' ? `You beat ${rival}` : out.winner === 'draw' ? `A draw with ${rival}` : `${rival} won`;
        const lines = settleActivity({
            activityId: ctx.activityId, label, partner, subject: ctx.subject || '', lines: win.talk(), extra: scoreNews(board, record, round.points),
            winners: partner ? (out.winner === 'player' ? [win.userName] : out.winner === 'rival' ? [partner] : []) : [],
            summary: `${label}, ${weapon.label.toLowerCase()}${partner ? ` with ${partner}` : ' alone'}: ${partner ? `${out.mine} to ${out.theirs}, ${out.winner === 'player' ? `${win.userName} won` : out.winner === 'draw' ? 'a draw' : `${partner} won`}` : `${out.mine} of ${FULL}`}, ${round.points} points.`,
            rewards: { ...rewards, trainStat: stat && points ? { stat: stat.id, points, partner: true } : null },
        });
        const top = [partner ? `You ${out.mine} of ${FULL}, ${partner} ${out.theirs}.` : `${out.mine} of ${FULL} on the rings.`, `${round.points} points, ${round.hits.filter(h => h > 0).length} of ${SHOTS} on the target, best chain ${round.bestChain}.`];
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({ title: told, grade: rewards.grade, extra: record.isBest ? 'new best' : '', lines: [...top, ...lines], again: 'Shoot again', onAgain, onLeave, win });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }
    function start(backdrop) {
        if (finished || !wrap.isConnected) return;
        stage = createArcheryStage({ round, rival, backdrop, calm: calm(), corner: cheer?.el || null, isOpen: () => win.isOpen(), onEvent, onOver: finish });
        place.replaceChildren(stage.el);
        stage.el.focus({ preventScroll: true });
        speak('start');
    }
    // The painted backdrop is optional; the game does not wait long for it.
    Promise.race([readWalkPictures().then(() => scenePicture(LANES[weapon.scene].back)), new Promise(done => { setTimeout(() => done(''), 1500); })]).catch(() => '').then(found => start(found || ''));
    return { run: round, stop: () => { finished = true; stop(); } };
}
