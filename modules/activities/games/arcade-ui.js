import { WASD, actionWords } from '../../../src/action-button.js';
import { newChain, chainOf, chainRewards, chainTold, topChain } from '../../../src/activity-chain-core.js';
import { newDodge, dodgeOf, dodgeRewards, dodgeTold, topDodge, LASTS } from '../../../src/activity-dodge-core.js';
import { newQuest, questOf, questRewards, questTold, topQuest } from '../../../src/activity-quest-core.js';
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
import { createChainStage } from './chain-stage.js';
import { createDodgeStage } from './dodge-stage.js';
import { createQuestStage } from './quest-stage.js';

/** The keys that act in a run: the player's own button first, unless that letter steers or jumps here. */
const actKeys = () => { const w = actionWords(`${WASD} KeyJ`); return w === 'Space' ? 'J or Shift' : `${w.replace(/ or Space$/, '')}, J or Shift`; };

/** The three arcade games in the Activities window (fork): Spell Chain, Survival Dodge and Quest Run share one runner, and each says here what is its own. */
const QUEST_HOW = {
    rescue: { tip: 'hits brigands and barricades', act: 'strikes what is in front of you: brigands and barricades', rule: 'Every house has a time by which it burns. The people you reach walk behind you; when you are hit the last one runs off, and you can fetch them again. What counts is how many reach the gate with you.' },
    souls: { tip: 'crosses the air and cuts down Hollows', act: 'is a flash step: it crosses the air, passes over glass and cuts down a Hollow on the way (once in the air, until you land or cut something down)', rule: 'Stand beside a soul for a moment to send it on. When its chain runs out it becomes a Hollow and comes after you.' },
    relic: { tip: 'breaks crystal and guardians. Hold the jump in the air to ride the broom', act: 'casts a spell that breaks crystal and guardians', rule: 'Hold the jump in the air to ride the broom while your mana lasts; it comes back on the ground. Find the three keystones, take the relic at the far end, and run all the way back: the dungeon falls in behind you.' },
    relay: { tip: 'swings from the ring that glows yellow while you hold it', act: 'fires the gear at the hook with the yellow ring: hold it to swing, let go to fly on', rule: 'Gas runs down while you swing and comes back on the ground, from canisters and at every post. A Titan shows where its hand will close before it does; swing past its head to cut the nape.' },
};
export const ARCADE = {
    chain: {
        skin: chainOf, create: newChain, stage: createChainStage, rewards: chainRewards, told: chainTold, top: (w, d) => topChain(d), part: 'power', taste: 'study', again: 'Another chain', places: ['temple', 'library', 'stone'],
        how: () => pick('Watch the signs light up, then tap them in the same order.', 'Watch the signs light up, then click them in the same order, or press their numbers. Or choose one with the arrow keys and press Space.'),
        job: (k) => `Repeat the chain of ${k.many}. Every time it comes back one ${k.one} longer.`,
        help: (k) => [{ title: 'The goal', text: `A chain of ${k.many} lights up. When it says Your turn, repeat it in the same order. It then comes back one ${k.one} longer, up to twelve chains.` }, { title: 'Mistakes', text: 'A wrong one, or waiting until the bar is empty, costs a heart, and the same chain is shown again. Three mistakes end it.' }, { title: 'Points', text: 'Longer chains are worth more, and quick answers a little extra.' }],
        extra: 'Your rank in the skill gives you a little longer for each sign.',
        titles: { perfect: 'Word perfect', good: 'Well remembered', fair: 'A good start', poor: 'It slipped away' }, sounds: { turn: 'activity_order_bell', show: 'activity_study_flip', right: 'activity_study_match', wrong: 'activity_study_miss', slow: 'activity_study_miss', clear: 'activity_study_clear', won: 'activity_mech_streak', over: 'activity_study_curse' },
        lines: (g) => [`${g.points.toLocaleString('en')} points. ${chainTold(g)}`], state: (g) => `repeating a growing chain of ${g.skin.many}: ${g.cleared} chains done, ${g.lives} chances left`,
    },
    dodge: {
        skin: dodgeOf, create: newDodge, stage: createDodgeStage, rewards: dodgeRewards, told: dodgeTold, top: (w, d) => topDodge(d), part: 'speed', taste: 'sparring', again: 'Once more', places: ['forest', 'stone', 'town'],
        how: () => pick('Drag anywhere to move. Quick step is a short dash the way you are going. Only the red dot can be hit.', 'Move with the mouse, the arrow keys or W A S D. Click or press Space for a quick step the way you are going. Only the red dot can be hit.'),
        job: (k) => `${k.job} Hold out for ${LASTS} seconds.`,
        help: (k) => [{ title: 'The goal', text: `Hold out for ${LASTS} seconds. Three hits end it.` }, { title: 'Yellow comes first', text: `Everything is shown in yellow before it is there. A dotted line: ${k.dart.label}. A circle: ${k.blast.label}. A band across the field: ${k.sweep.label}.` }, { title: 'Points', text: `Every second counts, and ${k.thing[1]} (the yellow diamonds) are worth 250 each. Hearts you keep are worth 500.` }],
        extra: 'Speed on your combat sheet makes you move a little faster.',
        titles: { perfect: 'Untouchable', good: 'Still standing', fair: 'A good try', poor: 'Caught early' }, sounds: { hit: 'punch', thing: 'activity_ring_pass', won: 'activity_mech_streak', over: 'activity_drill_miss' },
        lines: (g) => [`${g.points.toLocaleString('en')} points. ${dodgeTold(g)}`, `${g.got} ${g.got === 1 ? g.skin.thing[0] : g.skin.thing[1]} picked up; the longest time without a hit was ${Math.round(g.best)} seconds.`], state: (g) => `dodging everything that comes, ${Math.floor(g.clock)} seconds in, ${g.lives} chances left`,
    },
    quest: {
        skin: questOf, create: newQuest, stage: createQuestStage, rewards: questRewards, told: questTold, top: topQuest, part: 'speed', taste: 'sparring', again: 'Run again', places: ['town', 'forest', 'stone'],
        how: (k) => `${pick(`◀ ▶ run. ${k.act}`, `Arrow keys or A and D run, Space jumps. ${k.act} (${actKeys()})`)} ${QUEST_HOW[k.kind].tip}.`,
        job: (k) => k.job,
        help: (k) => [{ title: 'The job', text: `${k.job} The end is at ${k.goal}.` }, { title: 'How it goes', text: QUEST_HOW[k.kind].rule }, { title: k.act, text: `${k.act} ${QUEST_HOW[k.kind].act}.` }, { title: 'Hearts', text: `You have three. ${k.kind === 'relay' ? `Falls, ${k.spike} and Titans' hands` : `Falls, ${k.spike} and ${k.foe[1]}`} cost one each. After a fall you start again at the last flag.` }],
        extra: 'Speed on your combat sheet makes you run a little faster, and your rank in the skill gives a little more time.',
        titles: { perfect: 'Nobody left behind', good: 'Well done', fair: 'It could have been worse', poor: 'A hard day' }, sounds: { jump: 'activity_wind_gust', strike: 'sword_clash', dash: 'activity_wing_flap', spell: 'activity_cast_fire', hook: 'activity_bow_loose', hurt: 'punch', mark: 'activity_order_bell', lost: 'activity_study_curse', slay: 'activity_drill_hit', smash: 'activity_axe_swing', thing: 'activity_ring_pass', gas: 'activity_mech_good', flag: 'activity_mech_step_done', open: 'activity_mech_streak', relic: 'activity_armor_strain', won: 'activity_mech_streak', failed: 'activity_drill_miss' },
        lines: (g) => [`${g.points.toLocaleString('en')} points. ${questTold(g)}`, `${g.felled} ${g.felled === 1 ? g.skin.foe[0] : g.skin.foe[1]} beaten, ${g.got} ${g.got === 1 ? g.skin.thing[0] : g.skin.thing[1]} picked up, ${Math.round(g.clock)} seconds.`], state: (g) => `on a run with a job (${g.skin.job}): ${g.kind === 'rescue' ? g.line.length : g.saved} of ${g.marks.length} ${g.skin.mark[1]} so far, ${g.hearts} hearts left`,
    },
};
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const GOOD = new Set(['clear', 'mark', 'relic']); const BAD = new Set(['wrong', 'slow', 'hit', 'hurt', 'lost']);

/** What the window calls it: a tile that kept its plain name takes the name this world has for it. */
export const arcadeName = (activity, world) => (['Signs in a Row', 'Survival Dodge', 'Quest Run'].includes(activity.label) ? ARCADE[activity.kind].skin(world).title : activity.label);

/**
 * @param {object} win the activity window
 * @param {{ kind: 'chain'|'dodge'|'quest', partner: string, activityId: string, label: string, icon?: string, difficulty: string, world: string, subject?: string, subjectLabel?: string, me?: object, bestKey: string,
 *           onLeave: () => void, onAgain: () => void, rng?: () => number }} ctx me: runnerOf()
 */
export async function runArcade(win, ctx) {
    const { partner, label, onLeave, onAgain } = ctx; const A = ARCADE[ctx.kind]; const skin = A.skin(ctx.world); const s = activitySettings();
    let finished = false; let stage = null; let game = null;
    stopMusic(); win.resetTalk(); win.setView('play'); win.setTitle(label, ctx.icon || 'fa-gamepad');
    win.setHelp([...A.help(skin), { title: 'Controls', text: A.how(skin) }, { title: 'Your stats', text: A.extra }, { title: 'What it trains', text: `${ctx.subjectLabel ? `Every run trains ${ctx.subjectLabel}. ` : ''}${s.statTraining ? `A good run also trains ${A.part === 'power' ? 'magic or power' : 'speed'}; with enough training it rises by one, at most once a day.` : 'Training of stats is off in the Activities settings.'}` }]);
    const speak = talker(win, partner, label, () => (game ? A.state(game) : `about to begin: ${A.job(skin)}`));
    win.onSay((text) => { speak('chat', text); });
    const wrap = document.createElement('div'); wrap.className = 'snpc-act-flight'; const place = document.createElement('div'); place.className = 'snpc-fly-place'; const guide = guideBox();
    guide.set(A.job(skin), { how: A.how(skin) }); const head = document.createElement('div'); head.className = 'snpc-arcade-head'; head.append(guide.el); wrap.classList.add('is-arcade'); wrap.append(head, place); win.main.replaceChildren(wrap);
    // They watch from beside the field, never in front of something that is coming.
    const cheer = partner ? createCheer(partner) : null; if (cheer) head.append(cheer.el); const stop = () => { stage?.stop(); cheer?.stop(); };
    whenGone(wrap, () => { finished = true; stop(); });
    const here = () => !finished && wrap.isConnected && win.isOpen();
    const board = { board: ctx.bestKey, label: `${label} (${ctx.difficulty})`, profs: skin.profs, taste: `${A.taste} ${label}`, top: A.top(ctx.world, ctx.difficulty), partner };
    let bad = 0; let last = 0;
    function onEvent(e) {
        const sound = A.sounds[e.type]; const now = Date.now(); if (sound && !(e.type === 'jump' && now - last < 250)) { sfx(sound); if (e.type === 'jump') last = now; }
        if (BAD.has(e.type)) { buzz(50); if (++bad % 2) cheer?.react('uneasy', ['Careful!', 'Keep your eyes open.', 'You can still do it.']); } else if (GOOD.has(e.type)) { buzz(12); cheer?.react('pleased', ['Good!', 'Just like that.', 'Keep going!']); } else if (e.type === 'won') cheer?.react('delighted', ['You did it!', 'That was something to see.']);
    }
    function finish() {
        if (!here()) return;
        finished = true; stop();
        const rewards = A.rewards(game); speak('end', '', rewards.grade);
        game.points ??= game.score; if (ctx.kind === 'quest') game.bestCombo = game.saved;
        const record = saveDrillBest(ctx.bestKey, game); const stat = runStatsOf(activeCombatType())[A.part]; const worth = trainingPoints(rewards.grade, ctx.difficulty);
        const lines = settleActivity({
            activityId: ctx.activityId, label, partner, subject: ctx.subject || '', lines: win.talk(), extra: scoreNews(board, record, game.points),
            summary: `${label}${label === skin.title ? '' : `, ${skin.title}`}${partner ? ` with ${partner}` : ' alone'}: ${A.told(game)} ${game.points} points.`,
            rewards: { ...rewards, trainStat: stat && worth ? { stat: stat.id, points: worth, partner: true } : null },
        });
        const top = A.lines(game);
        if (record.isBest && game.points) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.'); else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({ title: A.titles[rewards.grade], grade: rewards.grade, extra: record.isBest && game.points ? 'new best' : '', lines: [...top, ...lines], again: A.again, onAgain, onLeave, win });
        const card = boardCard(board); if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }
    const pre = { fe: 'fe', bleach: 'bleach', bc: 'bc', aot: 'aot' }[ctx.world]; const names = [...(pre ? A.places.map(p => `${pre}-${p}`) : []), ...A.places];
    const back = await Promise.race([readWalkPictures().then(() => scenePicture(names)), new Promise(done => { setTimeout(() => done(''), 1200); })]).catch(() => '');
    if (!here()) return null;
    let art = null; if (back) { art = new Image(); art.src = back; }
    const box = place.getBoundingClientRect(); const tall = globalThis.matchMedia?.('(max-width: 600px)')?.matches;
    game = A.create({ world: ctx.world, difficulty: ctx.difficulty, rng: ctx.rng || Math.random, me: ctx.me, assist: assistOn(s), aspect: tall ? 4 / 5 : box.width > 300 ? 16 / 9.4 : 1.6 });
    stage = A.stage({ game, calm: calm(), art, isOpen: () => win.isOpen(), onEvent, onOver: finish });
    // The job was told before the start; on a small screen only the controls stay.
    if (tall) guide.set(A.how(skin));
    place.before(chaseLine(board, () => game.points ?? game.score));
    place.append(stage.el); stage.focus(); sfx('activity_drill_whistle'); speak('start');
    return { run: game, stage, stop: () => { finished = true; stop(); } };
}
