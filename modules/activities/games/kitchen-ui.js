import { kitchenPlan, kitchenGrade, kitchenPoints, KITCHEN_TOP, MECHANICS } from '../../../src/activity-kitchen-core.js';
import { cookRewardsForGrade, takeIngredients, goodDish } from '../../../src/activity-harvest-core.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { trainingPoints, runStatsOf } from '../../../src/activity-stat-core.js';
import { calm } from '../../../src/mission-walk.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { settleActivity, sfx, activitySettings, saveDrillBest, scoreNews, stopMusic } from '../activities-runtime.js';
import { talker, resultCard, shareNote } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { boardCard } from './board.js';
import { createCheer } from './cheer.js';
import { createKitchenStage } from './kitchen-stage.js';

/** The Busy Kitchen in the Activities window (fork): one dish, from the first step to the result. The rules and the steps are in src/activity-kitchen-core.js. */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const SOUNDS = {
    chop: 'activity_mech_slice_cut', snip: 'activity_mech_slice_guard', sizzle: 'activity_mech_sear_sizzle', loose: 'activity_mech_sear_flip', thud: 'activity_mech_sear_land', water: 'activity_mech_stir_splash', shake: 'activity_mech_sprinkle_shake',
    grate: 'activity_mech_trace_brush', roll: 'activity_mech_plate_pick', boil: 'activity_cook_bubble', fire: 'activity_cast_fire', pop: 'activity_mech_plate_place', good: 'activity_mech_good', bad: 'activity_mech_miss', bell: 'activity_mech_perfect',
};
/** Sounds that come many times a second are thinned out, so they never pile up. */
const APART = { sizzle: 900, water: 420, shake: 160, grate: 230, boil: 2600, fire: 300 };
const GRADE_TEXT = { perfect: 'perfect', good: 'good', fair: 'fair', poor: 'poor', failed: 'failed' };
const VERDICT = { perfect: 'I could eat this every day', good: 'This is really good', fair: 'Not bad at all', poor: 'It is warm, at least' };

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId: string, label: string, icon?: string, recipe: object, difficulty: string, tier: number, world: string, pack: object[] | null, prefs?: object, bestKey: string,
 *           onLeave: () => void, onAgain: () => void, onShare?: (made: { recipe: object, grade: string }) => void, rng?: () => number }} ctx pack: null when the Inventory is off
 */
export function runKitchen(win, ctx) {
    const { partner, recipe, label, difficulty, tier, pack, onLeave, onAgain } = ctx;
    const s = activitySettings();
    // The very things that will be used up, so the fish you caught is the fish on the board.
    const plan = kitchenPlan(recipe, { used: pack ? takeIngredients(recipe, pack) : [] });
    let finished = false; let stage = null; let at = 0;
    const scores = [];
    stopMusic();
    win.resetTalk();
    win.setView('play');
    win.setTitle(label, ctx.icon || 'fa-utensils');
    win.setHelp([
        { title: 'The goal', text: `Cook ${recipe.name}: ${plan.steps.map(x => x.title.toLowerCase()).join(', ')}. The line above the picture says what to do at each step.` },
        ...[...new Map(plan.steps.map(x => [x.do, x])).values()].map(x => ({ title: x.title, text: `You ${MECHANICS[x.do].does}.` })),
        { title: 'Controls', text: pick('Everything works with one finger.', 'The mouse, or the keys: the arrows, Space, and Enter for the button under the picture. Click the picture first.') },
        { title: 'Pause', text: 'The kitchen waits while you type to your partner.' },
        { title: 'Your skill', text: 'Your cooking rank gives every step a little more room for error. Harder settings are faster and stricter, and pay more.' },
        { title: 'The ingredients', text: 'They are used up either way. A perfect dish is a double portion.' },
    ]);
    const told = () => `cooking ${recipe.name}, step ${Math.min(plan.steps.length, at + 1)} of ${plan.steps.length} (${plan.steps[at]?.title.toLowerCase()})${scores.length ? `; so far ${scores.map((v, i) => `${plan.steps[i].title.toLowerCase()} ${v > 0.85 ? 'perfect' : v > 0.6 ? 'good' : v > 0.35 ? 'so-so' : 'went wrong'}`).join(', ')}` : ''}`;
    const speak = talker(win, partner, label, told);
    win.onSay((text) => { speak('chat', text); });
    const wrap = el('div', 'snpc-act-flight'); const guide = guideBox(); const place = el('div', 'snpc-kitchen-place');
    wrap.append(guide.el, place);
    win.main.replaceChildren(wrap);
    const cheer = partner ? createCheer(partner) : null;
    const stop = () => { stage?.stop(); cheer?.stop(); };
    whenGone(wrap, () => { finished = true; stop(); });

    const lately = {};
    function onSound(name) {
        const now = performance.now();
        if (APART[name] && now - (lately[name] || -1e6) < APART[name]) return;
        lately[name] = now;
        if (SOUNDS[name]) sfx(SOUNDS[name]);
    }
    function onScore(v, step) {
        scores.push(v);
        if (v > 0.85) cheer?.react('delighted', ['That smells good.', 'You have done this before.', 'Perfect!']);
        else if (v > 0.45) cheer?.react('pleased', ['Looking good.', 'Is it ready yet?', 'I am getting hungry.']);
        else { cheer?.react('uneasy', ['Was that meant to happen?', 'I saw nothing.', 'It is only a little mess.']); speak('moment', '', '', `the step "${step.title.toLowerCase()}" of the ${recipe.name} went wrong in a funny way`); }
        if (scores.length === Math.ceil(plan.steps.length / 2) && v > 0.85) speak('moment', '', '', told());
    }
    function finish() {
        if (finished || !win.isOpen() || !wrap.isConnected) return;
        finished = true;
        stop();
        const grade = kitchenGrade(scores); const failed = grade === 'failed'; const points = kitchenPoints(scores, difficulty);
        const rewards = cookRewardsForGrade(recipe, grade, { prefs: ctx.prefs, partner: Boolean(partner), pack: pack || [], difficulty, tier });
        if (!pack) rewards.consume = [];
        sfx(failed ? 'activity_mech_ruin_comic' : 'activity_mech_serve');
        speak('end', '', failed ? 'poor' : grade);
        const record = saveDrillBest(ctx.bestKey, { points, bestCombo: scores.filter(v => v > 0.85).length });
        const board = { board: ctx.bestKey, label, profs: ['cooking'], taste: `cooking ${label}`, top: KITCHEN_TOP, partner };
        const stat = runStatsOf(activeCombatType()).handling; const worth = trainingPoints(grade, difficulty);
        const lines = settleActivity({
            activityId: ctx.activityId || 'cook', label, partner, subject: rewards.subject, lines: win.talk(), extra: scoreNews(board, record, points),
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${recipe.name}, ${GRADE_TEXT[grade]} (${plan.steps.map((x, i) => `${x.title.toLowerCase()} ${Math.round((scores[i] || 0) * 100)}`).join(', ')}).`,
            rewards: {
                grade, levelXp: rewards.levelXp, profXp: rewards.profXp, partnerProfXp: rewards.partnerProfXp, item: rewards.item, consume: rewards.consume, recipeId: failed ? '' : recipe.id,
                trainStat: stat && worth ? { stat: stat.id, points: worth, partner: false } : null,
            },
        });
        if (rewards.favorite && goodDish(grade)) lines.push(`${recipe.name} is ${partner}'s favourite meal, and it shows.`);
        else if (rewards.liked && goodDish(grade)) lines.push(`${partner} loved the ${recipe.name}.`);
        const top = [`${points.toLocaleString('en')} points: ${plan.steps.map((x, i) => `${x.title} ${Math.round((scores[i] || 0) * 100)}`).join(', ')}.`];
        if (partner && VERDICT[grade]) top.unshift(`The verdict: ${VERDICT[grade]}.`);
        if (record.isBest) top.push(record.previous ? `A new best! Your old best was ${record.previous.points}.` : 'Your first score here, and your best so far.');
        else if (record.previous) top.push(`Your best here is ${record.previous.points}.`);
        resultCard({
            title: failed ? 'A bit of a mess' : `${recipe.name} is ready`, grade, extra: record.isBest && points ? 'new best' : '', lines: [...top, ...lines], again: 'Cook again', onAgain, onLeave, win,
            share: ctx.onShare && partner && !failed ? { label: `Share it with ${partner}`, onClick: () => ctx.onShare({ recipe, grade }) } : null, note: shareNote(partner, failed) || (ctx.onShare && pack ? `Sharing uses up 1 ${recipe.name}.` : ''),
        });
        const card = boardCard(board);
        if (card) win.main.querySelector('.snpc-act-result')?.append(card);
    }

    stage = createKitchenStage({
        plan, difficulty, assist: assistOn(s), skill: Math.min(1, (Number(tier) || 0) / 4), touch: touchDevice(), world: ctx.world || 'any', guest: partner || '', calm: calm(), rng: ctx.rng || Math.random, isOpen: () => win.isOpen(),
        onSay: (text) => { const cut = text.search(/[.:!]\s/); const how = cut > 0 ? text.slice(cut + 2) : ''; guide.set(cut > 0 ? text.slice(0, cut + 1).replace(/:$/, '.') : text, { how: how.charAt(0).toUpperCase() + how.slice(1) }); }, onSound, onBuzz: buzz, onStep: (_, i) => { at = i; }, onScore, onOver: finish,
    });
    place.append(stage.el);
    if (cheer) place.append(cheer.el);
    stage.focus();
    speak('start');
    return { stage, stop: () => { finished = true; stop(); } };
}
