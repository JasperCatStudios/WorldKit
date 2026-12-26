import { WASD } from '../../../src/action-button.js';
import { TOP, newBout, chartStandard, chartFromMusic, analyze, atSpeed, rhythmRewards, lastAt, songName } from '../../../src/activity-rhythm-core.js';
import { trainingPoints, runStatsOf } from '../../../src/activity-stat-core.js';
import { readWalkPictures, scenePicture, calm } from '../../../src/mission-walk.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, sfx, activitySettings, saveDrillBest, scoreNews, stopMusic } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard, chaseLine } from './board.js';
import { createCheer } from './cheer.js';
import { createRhythmStage } from './rhythm-stage.js';

/** The Rhythm Duel in the Activities window (fork): one bout with the partner, to its own beat or to a song of the player's. */
const el = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const PLACES = { fe: ['fe-stone', 'stone'], bleach: ['bleach-town', 'town'], bc: ['bc-stone', 'stone'], aot: ['aot-town', 'town'] };
let audio = null;
let heard = null;   // the song read last: { url, buffer, song }

/** The sound player; asked for from a tap, because a browser keeps it silent otherwise. Null when there is none. */
function player() {
    const Kind = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Kind) return null;
    audio ||= new Kind();
    audio.resume?.().catch?.(() => {});
    return audio;
}
/** Reads a song and finds its beats; the last one is kept, so playing again starts at once. */
async function hear(url, at) {
    if (heard?.url === url) return heard;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    const buffer = await at.decodeAudioData(await response.arrayBuffer());
    heard = { url, buffer, song: analyze(buffer) };
    return heard;
}

export const rhythmHow = () => pick('Tap the arrow button, or the side of the ring a strike comes from, just as it lands in its box. Leave the grey ones with a cross alone.', 'Press the arrow key (or W, A, S, D) of each strike just as it lands in its box, or click that side. Leave the grey ones with a cross alone. With one button: Space meets a strike from any side, but is Good at most.', WASD);

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId: string, label: string, icon?: string, style: object, difficulty: string, world: string, song?: { file: string, url: string } | null, speed?: string, seconds?: number,
 *           subject?: string, subjectLabel?: string, me?: object, bestKey: string, onLeave: () => void, onAgain: () => void, rng?: () => number }} ctx me: runnerOf()
 */
export async function runRhythm(win, ctx) {
    const { partner, label, style, onLeave, onAgain } = ctx;
    const s = activitySettings();
    const rng = ctx.rng || Math.random;
    let finished = false; let stage = null; let bout = null;
    // From the tap that started it.
    const at = ctx.song ? player() : null;
    stopMusic();
    win.resetTalk();
    win.setView('play');
    win.setTitle(label, ctx.icon || 'fa-music');
    win.setHelp([
        { title: 'The goal', text: `Strikes slide in from four sides. Press the way each one points, just as it lands in its box. The nearer to the moment, the more it scores, and ten in a row raise what each is worth, up to four times.` },
        { title: 'Feints', text: `Grey ones with a cross are ${style.feint}s: let them pass. Pressing one costs points and your streak.` },
        { title: 'Controls', text: rhythmHow() },
        { title: 'Music', text: 'Optional. Put songs of your own in the music folder (Modules, Activities, Music and sound) and pick one before you start: the strikes follow its beat. If they feel twice too fast or too slow, change the speed there. Without a song the bout keeps its own beat.' },
        { title: 'Your stats', text: 'Speed on your combat sheet and your rank in the skill make the moment to press a little longer.' },
        { title: 'What it trains', text: `${ctx.subjectLabel ? `Every bout trains ${ctx.subjectLabel}. ` : ''}${s.statTraining ? 'A good bout also trains speed; with enough training it rises by one, at most once a day.' : 'Training of stats is off in the Activities settings.'}` },
    ]);
    const job = partner ? `Parry ${partner}.` : 'Parry every strike.';
    const speak = talker(win, partner, label, () => (bout ? `${style.label.toLowerCase()} on the beat${ctx.song ? ` to ${songName(ctx.song.file)}` : ''}: the player has parried ${bout.perfect + bout.good} ${style.strike}s and missed ${bout.miss}, best streak ${bout.best}` : 'about to spar'));
    win.onSay((text) => { speak('chat', text); });
    const wrap = el('div', 'snpc-act-flight'); const guide = guideBox(); const place = el('div', 'snpc-fly-place');
    guide.set(ctx.song ? 'Listening for the beat…' : job, { how: rhythmHow() });
    wrap.append(guide.el, place);
    win.main.replaceChildren(wrap);
    const cheer = partner ? createCheer(partner) : null;
    const stop = () => { stage?.stop(); cheer?.stop(); };
    whenGone(wrap, () => { finished = true; stop(); });
    const here = () => !finished && wrap.isConnected && win.isOpen();

    let chart = null; let music = null; let note = '';
    if (ctx.song) {
        try {
            if (!at) throw new Error('this browser cannot play it here');
            // A moment for the words above to show: finding the beat keeps the page busy.
            await new Promise(done => { setTimeout(done, 40); });
            const got = await hear(ctx.song.url, at);
            const song = atSpeed(got.song, ctx.speed);
            chart = chartFromMusic(song, { difficulty: ctx.difficulty, rng, seconds: ctx.seconds || 0 });
            if (!chart) note = 'No clear beat was found in that song, so the bout keeps its own.';
            else { const end = lastAt(chart) + 600; music = { audio: at, buffer: got.buffer, volume: Math.max(0.05, s.musicVolume), endMs: ctx.seconds && end / 1000 < song.duration - 1 ? end : 0 }; note = `${songName(ctx.song.file)}, ${Math.round(song.bpm)} beats a minute.`; }
        } catch (err) { console.warn('[Worldkit] could not play the song', err); note = `That song could not be played (${err.message || err}), so the bout keeps its own beat.`; }
        if (!here()) return null;
    }
    chart ||= chartStandard({ difficulty: ctx.difficulty, rng });
    bout = newBout({ chart, difficulty: ctx.difficulty, assist: assistOn(s), me: ctx.me });

    const board = { board: ctx.bestKey, label: `${label} (${style.label.toLowerCase()})`, profs: style.profs, taste: `sparring ${label}`, top: TOP, partner };
    place.before(chaseLine(board, () => bout.points));

    let bad = 0;
    function onEvent(e) {
        const hit = e.type === 'perfect' || e.type === 'good' || e.type === 'early' || e.type === 'late';
        // To a song the strikes stay quiet, so its beat is not drowned.
        if (hit) { if (!music) sfx(e.type === 'perfect' || e.type === 'good' ? style.sound : 'shield_block'); buzz(12); bad = 0; }
        else if (e.type === 'feint') { sfx('activity_study_curse'); buzz(50); }
        else if (e.type === 'miss' && !music) sfx('punch');
        if (hit && bout.streak && bout.streak % 10 === 0) { if (bout.streak <= 30) sfx('activity_mech_streak'); cheer?.react(bout.streak >= 30 ? 'delighted' : 'pleased', ['Faster!', 'You are keeping up.', 'Good. Again!']); }
        else if (e.type === 'miss' && ++bad % 3 === 0) cheer?.react('uneasy', ['Watch my shoulders.', 'Too slow!', 'Eyes on me.']);
        else if (e.type === 'feint') cheer?.react('delighted', ['Fell for it!', 'That one was a trick.']);
    }
    function finish() {
        if (!here()) return;
        finished = true;
        stop();
        sfx('activity_order_bell');
        const rewards = rhythmRewards(bout, ctx.difficulty);
        speak('end', '', rewards.grade);
        const record = saveDrillBest(ctx.bestKey, bout);
        const stat = runStatsOf(activeCombatType()).speed; const worth = trainingPoints(rewards.grade, ctx.difficulty);
        const real = bout.perfect + bout.good + bout.miss;
        const lines = settleActivity({
            activityId: ctx.activityId, label, partner, subject: ctx.subject || '', lines: win.talk(), extra: scoreNews(board, record, bout.points),
            summary: `${label}, ${style.label.toLowerCase()}${partner ? ` with ${partner}` : ' alone'}${music ? ` to the music of ${songName(ctx.song.file)}` : ''}: ${bout.perfect + bout.good} of ${real} ${style.strike}s parried, best streak ${bout.best}, ${bout.points} points.`,
            rewards: { ...rewards, trainStat: stat && worth ? { stat: stat.id, points: worth, partner: true } : null },
        });
        const top = [`${bout.points.toLocaleString('en')} points: ${bout.perfect} perfect, ${bout.good} good, ${bout.miss} missed.`, `Best streak ${bout.best}. ${bout.read} ${style.feint}s let pass, ${bout.bit} pressed.`];
        if (note) top.push(note);
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({ title: { perfect: 'Not a scratch', good: 'Well fought', fair: 'A few bruises', poor: 'Back to the basics' }[rewards.grade], grade: rewards.grade, extra: record.isBest && bout.points ? 'new best' : '', lines: [...top, ...lines], again: 'Spar again', onAgain, onLeave, win });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }
    const back = await Promise.race([readWalkPictures().then(() => scenePicture(PLACES[ctx.world] || ['town'])), new Promise(done => { setTimeout(() => done(''), 1200); })]).catch(() => '');
    if (!here()) return null;
    guide.set(note || job, { how: 'Press each strike as it lands. Leave the grey ones with a cross.' });
    if (!music) sfx('activity_drill_whistle');
    stage = createRhythmStage({ bout, style, song: music, backdrop: back || '', calm: calm(), rival: partner || '', face: cheer?.el || null, isOpen: () => win.isOpen(), onEvent, onOver: finish });
    place.append(stage.el);
    stage.focus();
    speak('start');
    return { run: bout, now: stage.now, press: stage.press, stop: () => { finished = true; stop(); } };
}
