import { addStory } from './mission-story.js';
import {
    mixture, mixtureFit, slotAccepts, checkStart, difficultyScale, effectScale, effectForecasts, qualityScore, processScore, craftQuality, craftRewards,
    consumeFor, shelf, outputNamesOf, outputFor, autofillStarters, rollHelp, HELP_SCORE, reactionEffect,
} from '../../../src/craft/craft-core.js';
import { newTend, stepTend, tendParams, performance as tendPerformance, describeState as describeTend } from '../../../src/craft/tend-core.js';
import { newWork, stepWork, workParams, performance as workPerformance, describeState as describeWork, beatProgress } from '../../../src/craft/work-core.js';
import { settleActivity, sfx, activitySettings, craftDiscoveries, saveDiscovery } from '../activities-runtime.js';
import { knownRecipes, undiscovered, experiment, clueOf, EXPERIMENT_SLOTS } from '../../../src/craft/discovery-core.js';
import { actionKeyLabel } from '../../../src/activity-config-core.js';
import { createMeter, bigButton, talker } from './harvest-ui.js';
import { runMechSteps } from './mech/runner.js';
import { whenGone } from './gone.js';
import { guideBox, pick } from './guide.js';
import { createBench } from './bench/bench.js';
import { GIGAI } from './bench/gigai.js';
import { SEALING } from './bench/sealing.js';
import { SEWING } from './bench/sewing.js';
import { GADGETRY } from './bench/gadgetry.js';
import { touchDevice } from '../../../src/touch-ease.js';

/**
 * The crafting screen (fork): choose materials, then play the craft's stages (prep, tend, finish) and settle. The rules are in
 * src/craft/craft-core.js and src/craft/tend-core.js; a craft type is data (see src/activity-craft-data.js), so this one screen
 * plays alchemy, smithing or a talisman craft, using the craft's own words (terms) and, later, its art.
 *
 * Everything works with the action button or key (the action key setting), on a phone, with an assist setting for wider zones.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The crafts played on the workbench, by the craft's `play` (see BENCH_PLAYS in craft-core.js). */
const BENCHES = { gigai: GIGAI, sealing: SEALING, sewing: SEWING, gadgetry: GADGETRY };
/** The workbench's sounds, as tags of the sound map. */
const BENCH_SOUNDS = {
    tap: 'activity_mech_plate_pick', pick: 'activity_mech_plate_pick', place: 'activity_mech_plate_place', thud: 'activity_mech_sear_land', fall: 'activity_mech_ruin_comic', step: 'activity_mech_plate_pick', heart: 'activity_mech_heart',
    good: 'activity_mech_good', bad: 'activity_mech_miss', best: 'activity_mech_perfect', grind: 'activity_mech_trace_brush', brush: 'activity_mech_trace_brush', stamp: 'activity_mech_stamp_thud', spill: 'activity_mech_stir_splash',
    snip: 'activity_mech_slice_cut', steam: 'activity_mech_sear_sizzle', stitch: 'activity_mech_plate_pick', pull: 'activity_mech_trace_brush',
};
const APART = { grind: 230, brush: 260, steam: 700, snip: 170, stitch: 90, pull: 260, step: 180 };

const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor', failed: 'Failed' };

/** A material as a small chip: colour, shape and letter (so colour is never the only cue), name and a count. */
function chip(material, { count = null, selected = false } = {}) {
    const b = el('button', `snpc-act-chip${selected ? ' is-chosen' : ''}`);
    b.type = 'button';
    const mark = el('span', 'snpc-act-chip-mark', `${material.shape}${material.letter}`);
    mark.style.cssText = `background:${material.color}; color:#111; border-radius:6px; padding:0 6px; font-weight:bold; margin-right:6px;`;
    b.append(mark, el('span', '', material.name), el('small', '', ` ${'•'.repeat(material.tier)}${count === null ? (material.starter ? ' free' : '') : ` x${count}`}`));
    b.title = Object.entries(material.props).map(([k, v]) => `${k} ${v}`).join(', ');
    return b;
}

/**
 * @param {object} win the activity window
 * @param {{ partner: string, activityId?: string, label: string, craft: object, difficulty: string, assist: boolean, tier: number,
 *   pack: { name: string, qty: number }[] | null, onLeave: () => void, onAgain: () => void }} ctx
 *   `pack` is the player's inventory when the Inventory is on, null when it is off (then every material is free).
 */
export function runCraft(win, ctx) {
    const { partner, craft, difficulty, assist, tier, pack, onLeave, onAgain } = ctx;
    const label = ctx.label || craft.label;
    const terms = craft.terms || {};
    // Craft terms are kept with lower-case keys (normalizeCraft), so 'craftVerb' is found as 'craftverb' too.
    const say = (k, d) => terms[k] || terms[String(k).toLowerCase()] || d;
    const shelfRows = shelf(craft, pack, { outputNames: outputNamesOf(craft) });
    let recipe = null;
    let filled = {};
    let finished = false;
    let raf = 0;
    const cleanups = [];
    const alive = () => win.isOpen() && !finished && (!wrapRef || wrapRef.isConnected);
    let wrapRef = null;
    const stop = () => { cancelAnimationFrame(raf); while (cleanups.length) { try { cleanups.pop()(); } catch { /* gone */ } } };

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, craft.icon || 'fa-hammer');
    // Only the stages this craft has are explained.
    const game = BENCHES[craft.play] || null;
    // A craft on the workbench is played there from start to end, in place of its stages. A partner still lends a hand first.
    const stages = game ? [...(partner ? [{ stage: 'help', weight: 1 }] : []), { stage: 'bench', weight: 6 }] : craft.stages;
    const has = new Set(stages.map(st => st.stage));
    const hiddenCount = (craft.recipes || []).filter(r => r.hidden).length;
    win.setHelp([
        { title: 'The goal', text: `Make something good. Pick a recipe, choose materials that fit it, then ${game ? '' : `${say('prep', 'prepare')} them and `}do the work with your hands.` },
        { title: 'Choosing materials', text: 'Each material has properties. The bars show what your choice adds up to and the green band is what the recipe wants. Better materials reach the band more easily, and a perfect result needs materials that fit well.' },
        ...(has.has('prep') ? [{ title: 'Preparing', text: 'Tap the button when the marker is in the green zone, once for each material. A good tap makes the material a little stronger, a miss weakens it.' }] : []),
        ...(has.has('work') ? [{ title: 'Heat and strike', text: 'Hold the button to heat the work until it is ready, then tap on each beat. Each good strike shapes it. When the heat drops below the green band the work is cold: do not strike it (that cracks it), let that beat pass and heat it again. Too many cracks shatter it.' }] : []),
        ...(game ? [{ title: 'At the workbench', text: `${game.steps({ id: '', name: '', level: 1, materials: [], slots: [] }).map(x => `${x.title}: ${x.how.point}`).join(' ')} Every step waits for you before it starts.` }] : []),
        ...(has.has('help') ? [{ title: 'Your partner', text: `${partner} prepares one of the materials. Say what you think of it: praise, advice or a kind word.` }] : []),
        ...(has.has('mech') ? [{ title: 'Hands-on steps', text: 'Each recipe has steps you do with your hands: stirring in circles, pouring up to a line, drawing along a line, pressing as a ring closes, dragging parts into place, keeping a ring on a drifting light. Each step says what to do. Play them with the mouse or a finger, or switch a step to the action button under it.' }] : []),
        ...(has.has('tend') ? [{ title: 'Tending', text: `Hold the button (or your action key) to raise the gauge and let go to lower it. Keep it inside the band for the whole time. Holding too long past the top ruins ${say('tended', 'the work')}.` }] : []),
        ...(has.has('finish') ? [{ title: 'Finishing', text: 'One last tap in the green zone seals it. The grade comes from your materials, your hands and your skill.' }] : []),
        ...(hiddenCount ? [{ title: 'Experimenting', text: `${hiddenCount} recipe${hiddenCount === 1 ? ' is' : 's are'} hidden. Press Experiment, put up to ${EXPERIMENT_SLOTS} materials together and press Try it. If they make a hidden recipe, you find it: it goes in your recipe book for good and you can make it at once. An experiment uses nothing up. The recipe book has a clue for each recipe still to find.` }] : []),
        { title: 'Your action key', text: `The action key is ${actionKeyLabel(activitySettings().actionKey)} (Space works too). It presses the big button on the timing, heating and striking steps. You can change it in the Activities settings.` },
        { title: 'Materials', text: pack ? 'Materials come from your pack and are used up.' : 'The Inventory is off, so every material is free.' },
    ]);
    let found = craftDiscoveries(craft.id);
    let mode = 'recipe';          // 'recipe': make a recipe; 'experiment': put materials together to find a hidden one
    let trial = [];               // the materials of an experiment
    let notice = '';              // what the last experiment came to, kept across redraws

    const speak = talker(win, partner, label, () => (recipe ? `making ${recipe.name}` : 'choosing what to make'));
    win.onSay((text) => { speak('chat', text); });
    const wrap = el('div', 'snpc-act-craft');
    win.main.replaceChildren(wrap);
    // Every stage's clock and listener goes when this screen leaves the page.
    wrapRef = wrap;
    whenGone(wrap, () => stop());

    /* ------------------------------------------------------------------ select */

    function showSelect() {
        stop();
        wrap.replaceChildren();
        const place = say('workplace', 'The workshop');
        const guide = guideBox({ steps: ['Pick a recipe', 'Fill the slots', `${say('craftVerb', 'Start')} it`] });
        const verb = say('craftVerb', 'Start');
        const intro = el('p', 'snpc-act-note is-small snpc-craft-place', `${place[0].toUpperCase()}${place.slice(1)}.`);
        wrap.append(guide.el, intro);
        if (notice) { const n = el('p', 'snpc-act-note snpc-craft-notice', notice); n.setAttribute('role', 'status'); wrap.append(n); }

        // Recipes: the ones on the list and the hidden ones found, then Experiment when there is something still to find.
        const recipes = el('div', 'snpc-act-recipes');
        recipes.setAttribute('role', 'radiogroup');
        recipes.setAttribute('aria-label', 'Choose a recipe');
        for (const r of knownRecipes(craft, found)) {
            const b = el('button', `snpc-act-recipe${mode === 'recipe' && recipe?.id === r.id ? ' is-chosen' : ''}${r.hidden ? ' is-found' : ''}`);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(mode === 'recipe' && recipe?.id === r.id));
            b.append(el('strong', '', `${r.hidden ? '✦ ' : ''}${r.name}`), el('small', '', r.desc || ''), el('small', 'snpc-act-recipe-needs', `Level ${r.level}${r.level > tier + 2 ? ' (hard for you)' : ''}${r.hidden ? ', found by experimenting' : ''}`));
            b.addEventListener('click', () => { mode = 'recipe'; notice = ''; recipe = r; filled = autofillStarters(craft, r, {}); showSelect(); });
            recipes.append(b);
        }
        const hiddenLeft = undiscovered(craft, found);
        if ((craft.recipes || []).some(r => r.hidden)) {
            const b = el('button', `snpc-act-recipe snpc-craft-experiment${mode === 'experiment' ? ' is-chosen' : ''}`);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(mode === 'experiment'));
            b.append(el('strong', '', '⚗ Experiment'), el('small', '', `Put up to ${EXPERIMENT_SLOTS} materials together and see what they make.`), el('small', 'snpc-act-recipe-needs', hiddenLeft.length ? `${hiddenLeft.length} recipe${hiddenLeft.length === 1 ? '' : 's'} still to find` : 'Every hidden recipe found'));
            b.addEventListener('click', () => { mode = 'experiment'; notice = ''; recipe = null; trial = []; showSelect(); });
            recipes.append(b);
        }
        // In a low window only the chosen recipe stays (activities.css), so what comes next is in sight; this goes back to the list.
        wrap.classList.toggle('is-picked', mode === 'experiment' || Boolean(recipe));
        if (mode === 'experiment' || recipe) {
            const other = el('button', 'snpc-act-btn is-quiet snpc-craft-other', 'Choose another recipe');
            other.type = 'button';
            other.addEventListener('click', () => { mode = 'recipe'; recipe = null; filled = {}; notice = ''; showSelect(); });
            recipes.append(other);
        }
        wrap.append(recipes);
        wrap.append(recipeBook());
        if (mode === 'experiment') {
            guide.set(`Put up to ${EXPERIMENT_SLOTS} materials in the slots, then press Try it.`, { how: 'Tap a material on the shelf to put it in the next slot, and tap a slot to take it out. Nothing is used up by trying.', step: 1 });
            showExperiment();
            return;
        }
        if (!recipe) { guide.set('Pick a recipe from the list below.', { how: 'Each one says what it needs. The recipe book has clues to the hidden ones, which Experiment can find.', step: 0 }); return; }

        // Slots.
        const slotBox = el('div', 'snpc-act-slots');
        for (const slot of recipe.slots) {
            const row = el('div', 'snpc-act-row');
            row.append(el('strong', '', `${slot.label}${slot.optional ? ' (optional)' : ''}${slot.qty > 1 ? ` x${slot.qty}` : ''}:`));
            const m = filled[slot.id];
            if (m) {
                const c = chip(m, { selected: true });
                c.addEventListener('click', () => { delete filled[slot.id]; showSelect(); });
                c.title = 'Tap to take it out';
                row.append(c);
            } else row.append(el('small', '', 'empty'));
            slotBox.append(row);
        }
        wrap.append(slotBox);

        // The shelf: a material goes in the first empty slot that takes it (or replaces the first one that takes it).
        const used = (id) => recipe.slots.reduce((n, s) => n + (filled[s.id]?.id === id ? s.qty : 0), 0);
        const shelfBox = el('div', 'snpc-act-shelf');
        if (!shelfRows.length) shelfBox.append(el('p', 'snpc-act-note is-small', 'Nothing in your pack can be used for this. Gather some materials first.'));
        for (const { material, count } of shelfRows) {
            const fits = recipe.slots.some(s => slotAccepts(s, material));
            const left = count === null ? Infinity : count - used(material.id);
            const c = chip(material, { count: count === null ? null : Math.max(0, left) });
            c.disabled = !fits || left <= 0;
            // A low window shows only what fits a slot that is still empty.
            const empty = recipe.slots.filter(sl => !sl.optional && !filled[sl.id]);
            if (empty.length && !empty.some(sl => slotAccepts(sl, material))) c.classList.add('is-later');
            c.addEventListener('click', () => {
                const target = recipe.slots.find(s => !filled[s.id] && slotAccepts(s, material)) || recipe.slots.find(s => slotAccepts(s, material));
                if (!target) return;
                const had = filled[target.id];
                if (count !== null && (count - used(material.id) + (had?.id === material.id ? target.qty : 0)) < target.qty) return;
                filled[target.id] = material;
                sfx('activity_cook_chop');
                showSelect();
            });
            shelfBox.append(c);
        }
        shelfBox.prepend(el('strong', 'snpc-act-shelf-title', 'The shelf'));
        wrap.append(shelfBox);

        // What the choice adds up to.
        const check = checkStart(craft, recipe, filled, 'good');
        const bars = el('div', 'snpc-act-bars');
        for (const p of craft.properties) {
            const t = recipe.targets[p.id];
            const v = check.mix[p.id] || 0;
            const row = el('div');
            row.append(el('small', '', `${p.label}: ${Math.round(v * 10) / 10}${t ? `  (wants ${t.ideal[0]} to ${t.ideal[1]}, limits ${t.min} to ${t.max})` : ''}`));
            const track = el('div');
            track.style.cssText = 'position:relative; height:14px; border:1px solid #a4947d; border-radius:7px; overflow:hidden;';
            const pct = (n) => `${Math.max(0, Math.min(100, (n / p.max) * 100))}%`;
            if (t) {
                const limit = el('div');
                limit.style.cssText = `position:absolute; top:0; bottom:0; left:${pct(t.min)}; width:calc(${pct(t.max)} - ${pct(t.min)}); background:#6aa84f33;`;
                const ideal = el('div');
                ideal.style.cssText = `position:absolute; top:0; bottom:0; left:${pct(t.ideal[0])}; width:calc(${pct(t.ideal[1])} - ${pct(t.ideal[0])}); background:#6aa84f99;`;
                track.append(limit, ideal);
            }
            const fill = el('div');
            fill.style.cssText = `position:absolute; top:0; bottom:0; left:0; width:${pct(v)}; border-right:3px solid #c0504d;`;
            track.append(fill);
            track.setAttribute('role', 'img');
            track.setAttribute('aria-label', `${p.label} ${Math.round(v * 10) / 10}`);
            row.append(track);
            bars.append(row);
        }
        wrap.append(bars);
        for (const f of effectForecasts(craft, check.mix)) wrap.append(el('small', 'snpc-act-note is-small', f));

        const status = el('p', 'snpc-act-note is-small');
        status.setAttribute('role', 'status');
        status.textContent = check.ok ? `Ready. How well it fits: ${Math.round(check.fit * 100)}%.` : check.reasons.join(' ');
        const missing = recipe.slots.filter(sl => !sl.optional && !filled[sl.id]);
        // While something is missing, a low window opens on the page with the shelf (fit-screen.js).
        if (missing.length) shelfBox.dataset.fitStart = '1';
        if (missing.length) guide.set(`Fill the ${missing[0].label} slot: tap a material on the shelf.`, { how: 'A material goes into the first empty slot it fits (greyed-out ones do not fit). Tap a filled slot to take it out.', step: 1 });
        else if (!check.ok) guide.set(check.reasons[0] || 'This mix will not work yet.', { how: 'Swap in other materials from the shelf: the bars show what the recipe wants.', step: 1 });
        else guide.set(`Press ${verb} to begin.`, { how: 'Then play each step in turn: each one shows what to do before it starts.', step: 2 });
        const row = el('div', 'snpc-act-row snpc-act-stickyrow');
        const start = el('button', 'snpc-act-btn', say('craftVerb', 'Start'));
        start.type = 'button';
        start.disabled = !check.ok;
        start.addEventListener('click', () => begin());
        const back = el('button', 'snpc-act-btn is-quiet', 'Back');
        back.type = 'button';
        back.addEventListener('click', () => { stop(); onLeave(); });
        row.append(start, back);
        wrap.append(status, row);
    }

    /** The recipe book: every recipe known, and a clue for each one still to find. */
    function recipeBook() {
        const book = el('details', 'snpc-act-book snpc-craft-book');
        book.append(el('summary', '', 'Recipe book'));
        const ul = el('ul', 'snpc-act-book-list');
        for (const r of knownRecipes(craft, found)) {
            const li = el('li', 'is-known');
            li.append(el('strong', '', `${r.hidden ? '✦ ' : ''}${r.name}`), el('small', '', r.desc || ''), el('small', '', `Level ${r.level}: ${r.slots.filter(sl => !sl.optional).map(sl => sl.label).join(', ')}`));
            ul.append(li);
        }
        for (const r of undiscovered(craft, found)) {
            const li = el('li', 'is-unknown');
            li.append(el('strong', '', '??? Not found yet'), el('small', '', `Clue: ${clueOf(r)}.`));
            ul.append(li);
        }
        book.append(ul);
        return book;
    }

    /** Experiment: free slots, the whole shelf, and Try it. Nothing is used up by trying. */
    function showExperiment() {
        const slotBox = el('div', 'snpc-act-slots snpc-craft-trial');
        for (let i = 0; i < EXPERIMENT_SLOTS; i++) {
            const row = el('div', 'snpc-act-row');
            row.append(el('strong', '', `Slot ${i + 1}:`));
            const m = trial[i];
            if (m) {
                const c = chip(m, { selected: true });
                c.title = 'Tap to take it out';
                c.addEventListener('click', () => { trial.splice(i, 1); showSelect(); });
                row.append(c);
            } else row.append(el('small', '', 'empty'));
            slotBox.append(row);
        }
        wrap.append(slotBox);
        const shelfBox = el('div', 'snpc-act-shelf');
        for (const { material, count } of shelfRows) {
            const left = count === null ? Infinity : count - trial.filter(m => m.id === material.id).length;
            const c = chip(material, { count: count === null ? null : Math.max(0, left) });
            c.disabled = left <= 0 || trial.length >= EXPERIMENT_SLOTS;
            c.addEventListener('click', () => { if (trial.length < EXPERIMENT_SLOTS) { trial.push(material); sfx('activity_cook_chop'); showSelect(); } });
            shelfBox.append(c);
        }
        shelfBox.prepend(el('strong', 'snpc-act-shelf-title', 'The shelf'));
        if (!trial.length) shelfBox.dataset.fitStart = '1';
        wrap.append(shelfBox);
        const row = el('div', 'snpc-act-row snpc-act-stickyrow');
        const tryIt = el('button', 'snpc-act-btn', 'Try it');
        tryIt.type = 'button';
        tryIt.disabled = !trial.length;
        tryIt.addEventListener('click', () => {
            const out = experiment(craft, trial, found);
            if (!out.found) { notice = out.hint; sfx('activity_potion_fail'); speak('moment', '', '', 'an experiment came to nothing'); showSelect(); return; }
            if (out.isNew) {
                found = saveDiscovery(craft.id, out.recipe.id);
                notice = `You found a new recipe: ${out.recipe.name}! It is in your recipe book now. Press ${say('craftVerb', 'Start')} to make it.`;
                sfx('activity_exam_pass');
                speak('moment', '', '', `the player just discovered how to make ${out.recipe.name} by experimenting`);
            } else notice = `That mix makes ${out.recipe.name}, a recipe you know. Press ${say('craftVerb', 'Start')} to make it.`;
            mode = 'recipe';
            recipe = out.recipe;
            filled = out.filled;
            trial = [];
            showSelect();
        });
        const back = el('button', 'snpc-act-btn is-quiet', 'Back');
        back.type = 'button';
        back.addEventListener('click', () => { stop(); onLeave(); });
        row.append(tryIt, back);
        wrap.append(row);
    }

    /* ------------------------------------------------------------------ the stages */

    let results = [];
    let made = null;              // what came of the workbench: the score of each step, and a picture of the thing
    let prep = 'good';
    let ruined = false;
    let picks = [];
    let mix = {};

    function begin() {
        results = [];
        made = null;
        prep = 'good';
        ruined = false;
        picks = recipe.slots.filter(s => filled[s.id]).map(s => ({ material: filled[s.id], qty: s.qty }));
        mix = mixture(craft, picks, prep);
        sfx('activity_cook_sizzle');
        speak('start');
        runStages(0);
    }

    /** A stage's screen: its name, and the "what to do" box with the stage's instruction and the controls for the device in hand. */
    const stageBox = (title, sub, how = '') => {
        const guide = guideBox();
        guide.set(sub, { how });
        wrap.replaceChildren(el('h3', '', title), guide.el);
        const status = el('div', 'snpc-act-status');
        status.setAttribute('aria-live', 'polite');
        return status;
    };

    function runStages(at) {
        if (!alive()) return;
        const stage = stages[at];
        if (!stage) { settle(); return; }
        const next = () => runStages(at + 1);
        if (stage.stage === 'prep') stagePrep(stage, next);
        else if (stage.stage === 'tend') stageTend(stage, next);
        else if (stage.stage === 'work') stageWork(stage, next);
        else if (stage.stage === 'mech') stageMech(stage, next);
        else if (stage.stage === 'help') stageHelp(stage, next);
        else if (stage.stage === 'bench') stageBench(stage, next);
        else stageFinish(stage, next);
    }

    /**
     * One timing tap for each different material. With a partner, the last material is theirs: they get the task, it goes perfectly,
     * normally or badly (by their skill), and the player answers (praise, critique or empathize), which the story hears about.
     */
    /** On the workbench only the partner prepares something; the player's own work is all there. */
    const stageHelp = (stage, next) => stagePrep(stage, next, true);
    function stagePrep(stage, next, onlyHelp = false) {
        const all = [...new Map(picks.map(p => [p.material.id, p.material])).values()];
        const helper = partner && all.length >= 2 ? all[all.length - 1] : null;
        const mats = onlyHelp ? [] : helper ? all.slice(0, -1) : all;
        const scores = [];
        let i = 0;
        const scale = difficultyScale(recipe.level, tier);

        const finishPrep = () => {
            if (onlyHelp && !scores.length) { next(); return; }
            const avg = scores.reduce((n, v) => n + v, 0) / Math.max(1, scores.length);
            prep = avg >= 0.8 ? 'perfect' : avg >= 0.4 ? 'good' : 'miss';
            mix = mixture(craft, picks, prep);
            results.push({ stage: 'prep', weight: stage.weight, performance: avg });
            speak('moment', '', '', `the ${say('prep', 'preparing').toLowerCase()} was ${prep === 'perfect' ? 'perfect' : prep === 'good' ? 'fine' : 'clumsy'}`);
            next();
        };

        /** The partner's task, then the player's answer. */
        const partnerTask = () => {
            const status = stageBox(`${partner} lends a hand`, `${partner} takes ${helper.name}.`);
            wrap.append(status);
            setTimeout(() => {
                if (!alive()) return;
                const result = rollHelp(ctx.partnerTier || 0, Math.random);
                scores.push(HELP_SCORE[result]);
                sfx(result === 'fail' ? 'activity_potion_fail' : 'activity_cook_chop');
                const said = result === 'perfect' ? `${partner} did it perfectly.` : result === 'normal' ? `${partner} did a decent job.` : `${partner} botched it.`;
                status.textContent = said;
                const box = el('div', 'snpc-act-row');
                box.style.cssText = 'flex-wrap:wrap; gap:8px; margin-top:10px;';
                const choose = (choice) => {
                    const taste = (ctx.partnerFeedback || {})[choice] || '';
                    const fx = choice ? reactionEffect(result, choice, taste) : { amount: 0, verdict: '' };
                    const verb = { praise: 'praised', critique: 'critiqued', empathize: 'comforted', silence: 'left it to' }[choice] || 'said nothing to';
                    const feel = fx.verdict === 'disliked' ? ` ${partner} did not like that.` : fx.verdict === 'liked' ? ` ${partner} appreciated that.` : fx.amount > 0 ? ' It meant something.' : choice === 'silence' ? '' : ' It did not really land.';
                    status.textContent = `${said} You ${verb} ${partner}.${feel}`;
                    speak('moment', '', '', `${partner} prepared ${helper.name} and ${result === 'perfect' ? 'did it perfectly' : result === 'normal' ? 'did an ordinary job' : 'made a mess of it'}; the player ${verb} them${fx.verdict === 'disliked' ? ', which they disliked' : fx.verdict === 'liked' ? ', which they appreciated' : ''}`);
                    box.querySelectorAll('button').forEach(b => { b.disabled = true; });
                    setTimeout(finishPrep, 900);
                };
                for (const [choice, text, hint] of [
                    ['praise', 'Praise', 'Tell them they did well.'],
                    ['critique', 'Critique', 'Point out what to do better.'],
                    ['empathize', 'Empathize', 'Show understanding, whatever happened.'],
                    ['silence', 'Say nothing', 'Leave them to it.'],
                ]) {
                    const b = el('button', choice !== 'silence' ? 'snpc-act-btn' : 'snpc-act-btn is-quiet', text);
                    b.type = 'button';
                    b.title = hint;
                    b.addEventListener('click', () => choose(choice));
                    box.append(b);
                }
                wrap.append(box);
                (box.firstChild)?.focus();
            }, 900);
        };

        const one = () => {
            if (!alive()) return;
            if (i >= mats.length) {
                if (helper) partnerTask(); else finishPrep();
                return;
            }
            const m = mats[i];
            const status = stageBox(`${say('prep', 'Prepare')}: ${m.name}`, `Press when the marker is inside the green zone. ${i + 1} of ${mats.length}.${helper ? ` ${partner} will take ${helper.name}.` : ''}`, pick('Tap the big button. The middle of the zone is perfect.', `Click the big button, or press ${actionKeyLabel(activitySettings().actionKey)} or Space. The middle of the zone is perfect.`));
            const meter = createMeter({ difficulty, assist, scale });
            meter.setCenter(0.25 + Math.random() * 0.5);
            const press = bigButton(win, say('prep', 'Prepare'), () => {
                const q = meter.quality();
                meter.stop();
                press.destroy();
                scores.push(qualityScore(q));
                sfx('activity_cook_chop');
                status.textContent = q === 'perfect' ? 'Perfect!' : q === 'good' ? 'Good.' : 'Missed.';
                i += 1;
                setTimeout(one, 450);
            });
            cleanups.push(() => { meter.stop(); press.destroy(); });
            wrap.append(meter.el, press.button, status);
            meter.start();
        };
        one();
    }

    /** The gauge: hold to raise, let go to lower, keep it in the band. */
    function stageTend(stage, next) {
        const scale = difficultyScale(recipe.level, tier);
        const params = tendParams({
            base: stage.params, scale, assist,
            driftEffect: effectScale(craft, mix, 'tend', 'drift'), progressEffect: effectScale(craft, mix, 'tend', 'progress'),
        });
        const state = newTend(params, Math.random);
        const status = stageBox(say('tended', 'Tend the work'), 'Keep the level inside the green band until the time runs out.', pick('Hold the big button to raise it, let go to lower it.', `Hold the big button, ${actionKeyLabel(activitySettings().actionKey)} or Space to raise it, let go to lower it.`));
        const gauge = el('div', 'snpc-act-gauge');
        gauge.style.cssText = 'position:relative; width:46px; height:clamp(90px,calc(28dvh - 90px),200px); margin:8px auto; border:1px solid #a4947d; border-radius:10px; overflow:hidden;';
        const band = el('div');
        band.style.cssText = `position:absolute; left:0; right:0; bottom:${params.band[0] * 100}%; height:${(params.band[1] - params.band[0]) * 100}%; background:#6aa84f88;`;
        const fill = el('div');
        fill.style.cssText = 'position:absolute; left:0; right:0; bottom:0; background:#e69138; height:20%;';
        const line = el('div');
        line.style.cssText = 'position:absolute; left:0; right:0; height:3px; background:#c0504d; bottom:20%;';
        gauge.append(band, fill, line);
        gauge.setAttribute('role', 'img');
        gauge.setAttribute('aria-label', 'A gauge. Keep the level inside the green band.');
        const timer = el('div', 'snpc-act-counter');
        let held = false;
        const press = bigButton(win, 'Hold', () => { held = true; }, () => { held = false; });
        cleanups.push(() => press.destroy());
        wrap.append(gauge, timer, press.button, status);
        sfx('activity_cook_bubble');
        let last = performance.now();
        const frame = (now) => {
            if (!alive()) return;
            const dt = Math.min(100, now - last);
            last = now;
            stepTend(state, dt, { held }, Math.random);
            fill.style.height = `${state.gauge * 100}%`;
            line.style.bottom = `calc(${state.gauge * 100}% - 1px)`;
            timer.textContent = `${Math.max(0, Math.ceil((params.durationMs - state.t) / 1000))} s`;
            if (state.events.includes('scorching')) status.textContent = 'Too hot! Let go.';
            if (state.over) {
                press.destroy();
                ruined = state.ruined;
                results.push({ stage: 'tend', weight: stage.weight, performance: tendPerformance(state) });
                speak('moment', '', '', describeTend(state, { tended: say('tended', 'the work') }));
                sfx(ruined ? 'activity_potion_fail' : 'activity_cook_done');
                status.textContent = ruined ? `${say('tended', 'The work')} was ruined.` : 'Done.';
                setTimeout(() => (ruined ? settle() : next()), 700);
                return;
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
    }

    /**
     * Heat and strike: hold to heat the work until it is ready, then tap on the beat while it cools; heat it again when it goes
     * cold (striking cold work cracks it). The action button does both: holding heats, a tap strikes.
     */
    /**
     * Hands-on steps (draw, stamp, ...): the recipe's own script, played by the shared step runner. Materials steer it through the craft's
     * `effects` (stage 'mech'): param 'ease' widens tolerances, 'ink' makes the brush thirstier or not, 'drift' steadies or unsteadies a
     * moving target. The result is one performance for the stage, like any other.
     */
    function stageMech(stage, next) {
        const script = recipe.script;
        if (!script) { results.push({ stage: 'mech', weight: stage.weight, performance: 0.5 }); next(); return; }
        const easeEff = effectScale(craft, mix, 'mech', 'ease');
        const inkEff = effectScale(craft, mix, 'mech', 'ink');
        const driftEff = effectScale(craft, mix, 'mech', 'drift');
        const tweaked = {
            ...script,
            steps: script.steps.map(s => ({
                ...s,
                params: {
                    ...s.params,
                    ...(s.mech === 'trace' && typeof s.params.inkPerUnit === 'number' ? { inkPerUnit: s.params.inkPerUnit * inkEff } : {}),
                    ...(s.mech === 'tune' && typeof s.params.drift === 'number' ? { drift: s.params.drift * driftEff } : {}),
                },
            })),
        };
        const level = difficultyScale(recipe.level, tier);
        wrap.replaceChildren();
        const run = runMechSteps({
            win, container: wrap, script: tweaked, ctx: { tier, scale: level * easeEff, assist }, partner, speak, alive,
            onDone: (res) => {
                ruined = res.ruined;
                results.push({ stage: 'mech', weight: stage.weight, performance: res.P });
                sfx(ruined ? 'activity_potion_fail' : 'activity_cook_done');
                setTimeout(() => (ruined ? settle() : next()), 500);
            },
        });
        cleanups.push(() => run.stop());
    }

    /** The whole craft on one picture (bench/bench.js): each step gives 0 to 1, and together they are the performance. */
    function stageBench(stage, next) {
        const guide = guideBox();
        wrap.classList.add('snpc-act-flight', 'is-bench');
        const lately = {};
        const materials = picks.map(x => x.material);
        const bench = createBench({
            game, made: { id: recipe.id, name: recipe.name, level: recipe.level, slots: recipe.slots, materials }, difficulty, assist, touch: touchDevice(), calm: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches), isOpen: () => win.isOpen(),
            ease: difficultyScale(recipe.level, tier) ** 0.5 * effectScale(craft, mix, 'mech', 'ease'), drift: effectScale(craft, mix, 'mech', 'drift'), blot: effectScale(craft, mix, 'mech', 'ink'),
            onSay: (text, how) => guide.set(text, { how }),
            onSound: (name) => { const now = performance.now(); if (APART[name] && now - (lately[name] ?? -1e6) < APART[name]) return; lately[name] = now; if (BENCH_SOUNDS[name]) sfx(BENCH_SOUNDS[name]); },
            onBuzz: (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } },
            onScore: (v, step) => { if (v < 0.35 || v > 0.9) speak('moment', '', '', `"${step.title.toLowerCase()}" for the ${recipe.name} went ${v > 0.9 ? 'perfectly' : 'wrong in a funny way'}`); },
            onOver: (scores, steps, picture) => {
                if (!alive()) return;
                wrap.classList.remove('snpc-act-flight', 'is-bench');
                made = { scores, steps, picture: String(picture || '').trim() };
                const total = steps.reduce((n, x) => n + x.weight, 0);
                const performance = steps.reduce((n, x, i) => n + x.weight * (scores[i] || 0), 0) / total;
                // Good materials alone never save it: when hardly anything went right, it is a failure, and leaves what a failure leaves.
                ruined = performance < 0.15;
                results.push({ stage: 'bench', weight: stage.weight, performance });
                next();
            },
        });
        wrap.replaceChildren(guide.el, bench.el);
        cleanups.push(() => { bench.stop(); wrap.classList.remove('snpc-act-flight', 'is-bench'); });
        bench.focus();
        ctx.onBench?.(bench);
    }

    function stageWork(stage, next) {
        const scale = difficultyScale(recipe.level, tier);
        const params = workParams({
            base: stage.params, scale, assist,
            driftEffect: effectScale(craft, mix, 'work', 'drift'), progressEffect: effectScale(craft, mix, 'work', 'progress'),
        });
        const state = newWork(params);
        const worked = say('worked', 'the work');
        const status = stageBox(say('tended', 'Heat and strike'), 'Heat the work, then strike on each beat while it glows.', pick('Hold the big button to heat it. When it glows, tap on each beat. If it goes cold, let a beat pass and heat it again.', `Hold the big button, ${actionKeyLabel(activitySettings().actionKey)} or Space to heat it. When it glows, tap on each beat. If it goes cold, let a beat pass and heat it again.`));
        const banner = el('div', 'snpc-act-banner');
        banner.style.cssText = 'text-align:center; font-weight:bold; margin:4px 0;';
        const row = el('div');
        row.style.cssText = 'display:flex; gap:14px; justify-content:center; align-items:flex-end;';
        const gauge = el('div');
        gauge.style.cssText = 'position:relative; width:46px; height:clamp(90px,calc(28dvh - 90px),200px); border:1px solid #a4947d; border-radius:10px; overflow:hidden;';
        const band = el('div');
        band.style.cssText = `position:absolute; left:0; right:0; bottom:${params.band[0] * 100}%; height:${(params.band[1] - params.band[0]) * 100}%; background:#6aa84f88;`;
        const fill = el('div');
        fill.style.cssText = 'position:absolute; left:0; right:0; bottom:0; background:#e69138; height:20%;';
        gauge.append(band, fill);
        gauge.setAttribute('role', 'img');
        gauge.setAttribute('aria-label', 'The heat of the work. Keep it inside the green band.');
        const beat = el('div');
        beat.style.cssText = 'position:relative; width:46px; height:clamp(90px,calc(28dvh - 90px),200px); border:1px solid #a4947d; border-radius:10px; overflow:hidden; opacity:0.35;';
        const target = el('div');
        target.style.cssText = 'position:absolute; left:0; right:0; top:0; height:24px; background:#6aa84f99;';
        const ball = el('div');
        ball.style.cssText = 'position:absolute; left:12px; width:22px; height:22px; border-radius:50%; background:#c0504d; bottom:0;';
        beat.append(target, ball);
        beat.setAttribute('role', 'img');
        beat.setAttribute('aria-label', 'The beat. Tap when the red dot reaches the green zone at the top.');
        row.append(gauge, beat);
        const progress = el('div', 'snpc-act-counter');
        let held = false;
        let pressed = false;
        const press = bigButton(win, 'Heat / Strike', () => { held = true; pressed = true; }, () => { held = false; });
        cleanups.push(() => press.destroy());
        wrap.append(banner, row, progress, press.button, status);
        sfx('activity_cook_bubble');
        const NOTE = { 'strike-perfect': 'Perfect strike!', 'strike-good': 'Good strike.', 'strike-miss': 'Missed the beat.', cold: 'It is going cold! Let the next beat pass and heat it again.', crack: 'Crack! You struck it cold.', 'back-to-heat': 'Heat it again.', ready: 'Ready! Strike on the beat.', scorching: 'Too hot! Let go.' };
        let last = performance.now();
        const frame = (now) => {
            if (!alive()) return;
            const dt = Math.min(100, now - last);
            last = now;
            const was = state.phase;
            stepWork(state, dt, { held, press: pressed }, Math.random);
            pressed = false;
            fill.style.height = `${state.heat * 100}%`;
            const strike = state.phase === 'strike';
            banner.textContent = strike ? (state.coldPending ? 'COLD: let the beat pass' : 'STRIKE on the beat') : 'HEAT: hold the button';
            banner.style.color = strike ? (state.coldPending ? '#4f81bd' : '#6aa84f') : '#e69138';
            beat.style.opacity = strike ? '1' : '0.35';
            const bp = beatProgress(state);
            ball.style.bottom = bp === null ? '0' : `calc(${Math.min(1, bp) * 100}% - 22px)`;
            progress.textContent = `${worked}: ${Math.round(Math.min(1, state.progress / params.progress) * 100)}%${state.cracks ? `, ${state.cracks} crack${state.cracks === 1 ? '' : 's'}` : ''}`;
            for (const e of state.events) {
                if (NOTE[e]) status.textContent = NOTE[e];
                if (e === 'strike-perfect' || e === 'strike-good') sfx('activity_cook_chop');
                if (e === 'crack' || e === 'strike-miss') sfx('activity_potion_fail');
            }
            if (was !== state.phase && state.phase === 'strike') sfx('activity_cook_sizzle');
            if (state.over) {
                press.destroy();
                ruined = state.ruined;
                results.push({ stage: 'work', weight: stage.weight, performance: workPerformance(state) });
                speak('moment', '', '', describeWork(state, { worked }));
                sfx(ruined ? 'activity_potion_fail' : 'activity_cook_done');
                status.textContent = state.ruined ? `${worked} was ruined.` : state.unfinished ? 'Out of time.' : 'Finished.';
                setTimeout(() => (ruined ? settle() : next()), 800);
                return;
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
    }

    /** One last precise tap. */
    function stageFinish(stage, next) {
        const scale = difficultyScale(recipe.level, tier) * effectScale(craft, mix, 'finish', 'zone');
        const status = stageBox(say('finish', 'Finish'), 'One last press inside the green zone seals it.', pick('Tap the big button.', `Click the big button, or press ${actionKeyLabel(activitySettings().actionKey)} or Space.`));
        const meter = createMeter({ difficulty, assist, scale });
        meter.setCenter(0.25 + Math.random() * 0.5);
        const press = bigButton(win, say('finish', 'Finish'), () => {
            const q = meter.quality();
            meter.stop();
            press.destroy();
            results.push({ stage: 'finish', weight: stage.weight, performance: qualityScore(q) });
            sfx(q === 'miss' ? 'activity_potion_fail' : 'activity_potion_success');
            status.textContent = q === 'perfect' ? 'Perfect!' : q === 'good' ? 'Good.' : 'Missed.';
            setTimeout(next, 500);
        });
        cleanups.push(() => { meter.stop(); press.destroy(); });
        wrap.append(meter.el, press.button, status);
        meter.start();
    }

    /* ------------------------------------------------------------------ the result */

    function settle() {
        if (finished) return;
        finished = true;
        stop();
        const fit = mixtureFit(recipe, mix);
        const performance = processScore(results);
        const { q, grade } = craftQuality({ fit, performance, tier, materialWeight: craft.materialWeight, ruined });
        const consume = consumeFor(picks, pack, { outputNames: outputNamesOf(craft) });
        const rewards = craftRewards({ craft, recipe, grade, tier, difficulty, partner: Boolean(partner), consume });
        sfx(grade === 'failed' ? 'activity_potion_fail' : 'activity_potion_success');
        speak('end', '', grade === 'failed' ? 'poor' : grade);
        const out = outputFor(recipe, grade);
        const lines = settleActivity({
            activityId: ctx.activityId || craft.id, label, partner, subject: rewards.subject,
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${recipe.name}, ${GRADE_TEXT[grade].toLowerCase()}${ruined ? ` (${say('tended', 'the work')} was ruined)` : ''}.`,
            rewards: { grade, levelXp: rewards.levelXp, profXp: rewards.profXp, partnerProfXp: rewards.partnerProfXp, items: rewards.items, consume: rewards.consume },
        });
        const box = el('div', 'snpc-act-result');
        if (made?.picture) { const img = el('img', 'snpc-bench-made'); img.src = made.picture; img.alt = recipe.name; box.append(img); }
        box.append(el('h3', '', out ? `${out.name}` : 'Nothing was made'));
        box.append(el('p', 'snpc-act-grade', `${GRADE_TEXT[grade]}${out?.note ? `: ${out.note}` : ''}`));
        const list = el('ul');
        list.append(el('li', '', `Materials fit ${Math.round(fit * 100)}%, your work ${Math.round(performance * 100)}%.`));
        if (made) list.append(el('li', 'snpc-act-note is-small', `${made.steps.map((x, i) => `${x.title} ${Math.round((made.scores[i] || 0) * 100)}`).join(', ')}.`));
        if (out && rewards.items[0]?.qty > 1) list.append(el('li', '', `You made ${rewards.items[0].qty}.`));
        for (const l of lines) list.append(el('li', '', l));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        const again = el('button', 'snpc-act-btn', 'Craft again');
        again.type = 'button';
        again.addEventListener('click', onAgain);
        const leave = el('button', 'snpc-act-btn is-quiet', 'Back to the hub');
        leave.type = 'button';
        leave.addEventListener('click', onLeave);
        row.append(again, leave);
        box.append(row);
        addStory(box);
        wrap.replaceChildren(box);
        again.focus();
    }

    showSelect();
    speak('start');
    return { stop };
}
