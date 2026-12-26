import { CASTS, TOP, watersOf, partnerCast, tensionRewards, scoreOf, weightOf, castText, rodName, lineName, RODS, LINES, unlocked } from '../../../src/activity-tension-core.js';
import { trainingPoints, runStatsOf } from '../../../src/activity-stat-core.js';
import { abilityOf } from '../../../src/activity-board-core.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { calm } from '../../../src/mission-walk.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, sfx, loopSfx, activitySettings, saveActivitySettings, saveDrillBest, scoreNews, saveFishJournal } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard } from './board.js';
import { createCheer } from './cheer.js';
import { createFishingStage } from './fishing-stage.js';

/** Tension Fishing in the Activities window (fork): five casts, from the first throw to the result. The partner fishes beside the player. */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const SOUNDS = {
    cast: 'activity_fish_cast', splash: 'splash', nibble: 'activity_mech_sprinkle_shake', bite: 'activity_fish_bite', hooked: 'activity_mech_good', twitch: 'activity_mech_stir_splash', spooked: 'activity_mech_miss',
    scared: 'activity_mech_stir_splash', missed: 'activity_mech_miss', warn: 'activity_mech_sear_warn', creak: 'activity_armor_strain', caught: 'activity_fish_catch', lost: 'activity_fish_lost', empty: 'activity_mech_step_done',
};
const BUZZ = { nibble: 12, bite: 90, hooked: 60, warn: 30, creak: 20, lost: [40, 40, 40] };

/** What to do in each part of a cast, for the device in hand. */
const STEPS = {
    aim: () => ['Cast near a shadow.', pick('Touch the water where you want to aim, hold until the power is right, then let go. Or use the buttons.', 'Aim with the arrow keys, hold Space until the power is right, then let go. Or hold the mouse on the water.')],
    fly: () => ['The line flies out.', ''],
    wait: () => ['Wait for the float to go right under, then strike.', 'Small dips are only nibbles: do nothing. A quick tap while nothing bites twitches the lure and draws fish in.'],
    fight: () => ['Keep the tension in the green.', pick('Hold Reel to pull it in, let go when it is too tight. When it runs to one side, pull the other way.', 'Hold Space to pull it in, let go when it is too tight. When it runs to one side, pull the other way with the arrow keys.')],
    show: () => ['', ''],
};

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId: string, label: string, icon?: string, difficulty: string, contest: boolean, table: object[], world: string, rodId: string, lineId: string,
 *           me?: object, them?: object, bestKey: string, taste?: string, onLeave: () => void, onAgain: () => void, rng?: () => number }} ctx me, them: runnerOf()
 */
export function runFishing(win, ctx) {
    const { partner, label, onLeave, onAgain } = ctx;
    const s = activitySettings();
    const rng = ctx.rng || Math.random;
    const waters = watersOf(ctx.table, ctx.world);
    const contest = Boolean(ctx.contest && partner);
    const rival = [];
    let finished = false; let stage = null; let guideAt = '';
    win.resetTalk();
    win.setView('play');
    win.setTitle(label, ctx.icon || 'fa-fish');
    win.setHelp([
        { title: 'The goal', text: `${CASTS} casts. Each fish scores by its kind, its weight and how much of the fight you kept in the green. Every fish you land goes in your pack.` },
        { title: 'Casting', text: 'Bigger shadows are bigger fish, and they swim further out. Land the lure near a fish, not on top of it. Hold Reel to bring the line in empty; that uses the cast.' },
        { title: 'The bite', text: 'Small dips are nibbles: do nothing. When the float goes right under, press at once. Too many twitches scare the fish away.' },
        { title: 'Tension', text: 'Reeling pulls the fish in and tightens the line. In the red the line snaps, in the grey the hook comes loose. A flashing ! means a lunge is coming, so let go.' },
        { title: 'Runs', text: 'When the fish runs to one side, pull the rod the other way: it eases the line and tires the fish faster. A tired fish stops fighting.' },
        { title: 'Gear', text: 'A rod that gives soaks up lunges, a stiff one reels faster. A strong line holds more, but big fish see it. What you catch adds up to better gear.' },
        { title: 'Your stats', text: `Good handling on your combat sheet makes pulling against a run work better and keeps the hook in longer.${partner ? ` ${partner} fishes as well as their own sheet says.` : ''}` },
    ]);
    const told = () => (stage ? `fishing, cast ${Math.min(CASTS, stage.state.results.length + 1)} of ${CASTS}; so far: ${stage.state.results.map(castText).join('; ') || 'nothing yet'}` : 'about to fish');
    const speak = talker(win, partner, label, told);
    win.onSay((text) => { speak('chat', text); });
    const wrap = el('div', 'snpc-act-flight'); const guide = guideBox(); const place = el('div', 'snpc-fly-place'); const log = el('ul', 'snpc-act-fishlog');
    wrap.append(guide.el, place, log);
    win.main.replaceChildren(wrap);
    const cheer = partner ? createCheer(partner) : null;
    const stop = () => { stage?.stop(); cheer?.stop(); loopSfx(''); };
    whenGone(wrap, () => { finished = true; stop(); });

    function onEvent(e) {
        if (e.type === 'reel') { loopSfx(e.on ? 'activity_fish_reel' : ''); return; }
        if (e.type === 'phase') {
            if (e.phase !== 'fight') loopSfx('');
            const [text, how] = STEPS[e.phase]?.() || ['', ''];
            if (text && guideAt !== e.phase) guide.set(text, { how });
            guideAt = e.phase;
            return;
        }
        if (SOUNDS[e.type]) sfx(SOUNDS[e.type]);
        if (BUZZ[e.type]) buzz(BUZZ[e.type]);
        if (e.type === 'caught' && (e.result.fish.cls === 'large' || e.result.fish.cls === 'legend')) sfx('activity_mech_perfect');
        if (e.type === 'hooked' && e.fish.cls === 'legend') { cheer?.react('delighted', ['Is that what I think it is?', 'Do not let go!']); speak('moment', '', '', `the player has hooked ${e.fish.name}, a fish people only tell stories about`); }
        if (e.type !== 'caught' && e.type !== 'lost' && e.type !== 'empty') return;
        const li = el('li', e.result.caught ? 'is-caught' : 'is-lost', `You: ${castText(e.result)}`);
        if (e.type === 'caught') cheer?.react(e.result.fish.cls === 'small' ? 'pleased' : 'delighted', ['Nice one.', 'Look at that!', 'Dinner is sorted.']);
        else if (e.type === 'lost') cheer?.react('uneasy', ['So close.', 'It was a big one, honest.', 'Next time.']);
        if (contest) { const cast = partnerCast(waters, abilityOf({ rank: ctx.them?.skill || 0, speed: ctx.them?.speed || 0, handling: ctx.them?.handling || 0 }), rng); rival.push(cast); li.append(` · ${partner}: ${castText(cast)}`); }
        log.append(li);
        if (e.n === 3 && e.result.caught) speak('moment', '', '', told());
    }
    function finish(results) {
        if (finished || !win.isOpen() || !wrap.isConnected) return;
        finished = true;
        stop();
        const points = scoreOf(results); const caught = results.filter(x => x.caught);
        const rewards = tensionRewards(results);
        const mine = weightOf(results); const theirs = weightOf(rival);
        const winner = !contest || mine === theirs ? '' : mine > theirs ? win.userName : partner;
        speak('end', '', rewards.grade);
        const record = saveDrillBest(ctx.bestKey, { points, bestCombo: caught.length });
        const journal = saveFishJournal(results);
        const before = s.fishPoints || 0;
        s.fishPoints = before + points; saveActivitySettings();
        const opened = [...RODS.map(g => [g, rodName]), ...LINES.map(g => [g, lineName])].filter(([g]) => !unlocked(g, before) && unlocked(g, s.fishPoints)).map(([g, name]) => name(ctx.world, g.id));
        const board = { board: ctx.bestKey, label, profs: [], taste: `${ctx.taste || 'fishing'} ${label}`, top: TOP, partner };
        const legend = caught.find(x => x.fish.cls === 'legend');
        const trains = runStatsOf(activeCombatType()).handling;
        const worth = trainingPoints(rewards.grade, ctx.difficulty);
        const outcome = contest ? (winner ? `${winner} had the heavier catch, ${Math.max(mine, theirs)} kg to ${Math.min(mine, theirs)} kg` : `a draw at ${mine} kg each`) : `${mine} kg in all`;
        const lines = settleActivity({
            activityId: ctx.activityId, label, partner, lines: win.talk(), winners: winner ? [winner] : [],
            extra: [...(legend ? [`${win.userName} landed ${legend.fish.name} (${legend.kg} kg), a fish people here only tell stories about.`] : []), ...scoreNews(board, record, points)],
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${caught.length} of ${CASTS} casts landed a fish${caught.length ? ` (${caught.map(castText).join('; ')})` : ''}, ${outcome}, ${points} points.`,
            rewards: { ...rewards, trainStat: trains && worth ? { stat: trains.id, points: worth, partner: contest } : null },
        });
        const best = [...caught].sort((a, b) => b.pts - a.pts)[0];
        const top = [`${points.toLocaleString('en')} points, ${caught.length} of ${CASTS} casts landed a fish.`];
        if (best) top.push(`Best: ${castText(best)}.`);
        if (contest) top.push(`You ${mine} kg, ${partner} ${theirs} kg.`);
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        if (journal.newKinds.length) top.push(`New in your fish journal: ${journal.newKinds.join(', ')}!`);
        for (const x of journal.records) top.push(`Your heaviest ${x.name} yet: ${x.weight} kg.`);
        if (opened.length) top.push(`New gear: ${opened.join(' and ')}!`);
        const title = contest ? (winner === win.userName ? `You beat ${partner}` : winner ? `${partner} won` : `A draw with ${partner}`) : caught.length ? `${caught.length} fish landed` : 'No luck today';
        resultCard({ title, grade: rewards.grade, extra: record.isBest && points ? 'new best' : '', lines: [...top, ...lines], again: 'Fish again', onAgain, onLeave, win });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }

    stage = createFishingStage({ waters, rodId: ctx.rodId, lineId: ctx.lineId, world: ctx.world, difficulty: ctx.difficulty, assist: assistOn(s), touch: ctx.me?.handling || 0, calm: calm(), corner: cheer?.el || null, rng, isOpen: () => win.isOpen(), onEvent, onOver: finish });
    place.append(stage.el);
    guide.set(...((a) => [a[0], { how: a[1] }])(STEPS.aim()));
    stage.focus();
    speak('start');
    return { run: stage.state, step: stage.step, stop: () => { finished = true; stop(); } };
}
