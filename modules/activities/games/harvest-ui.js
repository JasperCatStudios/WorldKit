import { addStory } from './mission-story.js';
import { assistOn } from '../../../src/touch-ease.js';
import {
    zoneWidth, sweepMs, markerAt, hitQuality, newCook, tapStep, cookRewards, COOK_STEPS,
    newCast, advanceWait, tapCast, stepReel, pickFish, rivalCasts, contestWinner, totalWeight, fishRewards, catchItem,
    goodDish,
} from '../../../src/activity-harvest-core.js';
import { normalizeActionKey, actionKeyLabel } from '../../../src/activity-config-core.js';
import { whenGone } from './gone.js';
import { guideBox, pick } from './guide.js';
import { SPOTS, LURES, spotOf, chargePower, pullPower, fishFor, biteDelayFor } from '../../../src/activity-fishing-core.js';
import {
    askPartner, settleActivity, sfx, inventoryActive, activitySettings, cardOf, packItems, talkAllowed, saveFishJournal,
} from '../activities-runtime.js';

/**
 * Cooking, fishing and gardening screens (fork). The rules are in src/activity-harvest-core.js; this file is the screens, the
 * sounds and what is kept at the end. Everything is tap-based and works on a phone: one big button, an assist setting for a wider
 * zone and a slower marker, a stepped marker when the system asks for reduced motion, and the keyboard (Space) for every tap.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor', failed: 'Failed' };
const QUALITY_TEXT = { perfect: 'Perfect!', good: 'Good', miss: 'Missed' };

/** Whether the system asks for less motion. */
const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/**
 * The timing bar: a zone somewhere along a bar and a marker that sweeps across and back. `pos()` is where the marker is right now.
 * With reduced motion the marker moves in steps instead of gliding.
 */
export function createMeter({ difficulty, assist, scale = 1 }) {
    const wrap = el('div', 'snpc-act-meter');
    wrap.setAttribute('role', 'img');
    const zone = el('div', 'snpc-act-meter-zone');
    const marker = el('div', 'snpc-act-meter-marker');
    wrap.append(zone, marker);
    // scale: 1 is normal; a craft passes a number above 1 for an easier zone and below 1 for a harder one.
    const width = Math.min(0.9, zoneWidth(difficulty, assist) * Math.min(1.6, Math.max(0.5, scale)));
    const sweep = sweepMs(difficulty, assist);
    const stepped = reducedMotion();
    let center = 0.5;
    let t0 = 0;
    let raf = 0;
    let running = false;
    let shown = 0;
    const now = () => {
        const p = markerAt(performance.now() - t0, sweep);
        return stepped ? Math.round(p * 8) / 8 : p;
    };
    const frame = () => {
        if (!running) return;
        // A meter whose screen is gone stops by itself (the window was closed or another screen took its place).
        if (!wrap.isConnected) { running = false; return; }
        shown = now();
        marker.style.left = `${shown * 100}%`;
        raf = requestAnimationFrame(frame);
    };
    const api = {
        el: wrap,
        setCenter(c) {
            center = c;
            zone.style.left = `${(center - width / 2) * 100}%`;
            zone.style.width = `${width * 100}%`;
            wrap.setAttribute('aria-label', 'A marker sweeps along the bar. Tap when it is inside the green zone.');
        },
        start() { running = true; t0 = performance.now(); raf = requestAnimationFrame(frame); },
        stop() { running = false; cancelAnimationFrame(raf); },
        pos: () => (running ? now() : shown),
        quality: () => hitQuality(api.pos(), center, width),
    };
    api.setCenter(0.5);
    return api;
}

/** The big tap button; it also answers the Space key while the activity window is open. Returns { button, destroy }. */
export function bigButton(win, label, onPress, onRelease) {
    const button = el('button', 'snpc-act-bigtap', label);
    button.type = 'button';
    const down = (e) => { e.preventDefault(); try { button.setPointerCapture(e.pointerId); } catch { /* no capture: a slide off lets go */ } onPress?.(); };
    const up = () => onRelease?.();
    button.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(ev, up);
    // A keyboard click (Enter) acts as a quick press and release.
    button.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onPress?.(); } });
    button.addEventListener('keyup', (e) => { if (e.key === 'Enter') onRelease?.(); });
    const bound = normalizeActionKey(activitySettings().actionKey);
    const isMouse = bound.startsWith('Mouse');
    // The keys are heard on the whole page while the window is open (not only when something inside it has focus, which a fresh
    // screen does not), except while typing in a text box. A listener whose button has left the screen removes itself, so an old
    // game can never answer a key meant for a new one.
    const typing = (t) => { const tag = (t?.tagName || '').toLowerCase(); return tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable === true; };
    const key = (e) => {
        if (!button.isConnected) { destroy(); return; }
        if ((e.code !== 'Space' && (isMouse || e.code !== bound)) || e.repeat || !win.isOpen() || typing(e.target)) return;
        e.preventDefault();
        if (e.type === 'keydown') onPress?.(); else onRelease?.();
    };
    // A bound mouse button works anywhere in the window except on other controls (the big button already answers its own clicks).
    const mouseKey = (e) => {
        if (!button.isConnected) { destroy(); return; }
        if (!isMouse || e.button !== Number(bound.slice(5)) || !win.isOpen() || !win.root.contains(e.target)) return;
        if (e.target?.closest?.('button, input, select, textarea, a')) return;
        e.preventDefault();
        if (e.type === 'mousedown') onPress?.(); else onRelease?.();
    };
    const noMenu = (e) => { if (bound === 'Mouse2' && win.isOpen() && win.root.contains(e.target)) e.preventDefault(); };
    function destroy() {
        document.removeEventListener('keydown', key); document.removeEventListener('keyup', key);
        document.removeEventListener('mousedown', mouseKey); document.removeEventListener('mouseup', mouseKey);
        document.removeEventListener('contextmenu', noMenu);
    }
    document.addEventListener('keydown', key);
    document.addEventListener('keyup', key);
    document.addEventListener('mousedown', mouseKey);
    document.addEventListener('mouseup', mouseKey);
    document.addEventListener('contextmenu', noMenu);
    // The listeners also go as soon as the button leaves the page, not only at the next key press.
    whenGone(button, destroy);
    return { button, destroy };
}

/** The partner says something short (never blocks). */
export function talker(win, partner, label, stateText) {
    return async (beat, playerText = '', outcome = '', event = '') => {
        if (!partner || !talkAllowed(beat)) return;
        win.addLine(partner, '...', 'typing');
        const out = await askPartner({ partner, label, beat, stateText: stateText(), playerText, talkSoFar: win.talk(), outcome, event });
        win.removeTyping();
        if (win.isOpen() && out.text) win.addLine(partner, out.text, 'bot');
    };
}

/** A result card with lines and two buttons. */
export function resultCard({ title, grade, extra, lines, again, onAgain, onLeave, win, share = null, note = '' }) {
    const box = el('div', 'snpc-act-result');
    box.append(el('h3', '', title));
    if (grade) box.append(el('p', 'snpc-act-grade', `${GRADE_TEXT[grade] || grade}${extra ? `: ${extra}` : ''}`));
    const list = el('ul');
    for (const l of lines || []) list.append(el('li', '', l));
    box.append(list);
    if (note) box.append(el('p', 'snpc-act-note is-small snpc-act-result-note', note));
    const row = el('div', 'snpc-act-row');
    if (share) {
        const b = el('button', 'snpc-act-btn', share.label);
        b.type = 'button';
        b.addEventListener('click', share.onClick);
        row.append(b);
    }
    if (onAgain) {
        const a = el('button', 'snpc-act-btn', again || 'Again');
        a.type = 'button';
        a.addEventListener('click', onAgain);
        row.append(a);
    }
    const leave = el('button', 'snpc-act-btn is-quiet', 'Back to the hub');
    leave.type = 'button';
    leave.addEventListener('click', onLeave);
    row.append(leave);
    box.append(row);
    addStory(box);
    win.main.replaceChildren(box);
    (row.firstChild)?.focus();
}

/* ------------------------------------------------------------------ cooking */

/** Why a cooked dish cannot be shared (Share a Meal follows cooking with a partner), or ''. */
export function shareNote(partner, failed) {
    if (!partner) return 'To share a meal, cook with someone: pick a partner at the top of the hub before you start cooking.';
    if (failed) return 'A burnt dish cannot be served. Cook it again to share a meal.';
    return '';
}

/**
 * @param {object} win
 * @param {{ partner: string, label: string, recipe: object, difficulty: string, onLeave: () => void, onAgain: () => void }} ctx
 */
export function runCook(win, ctx) {
    const { partner, label, recipe, onLeave, onAgain } = ctx;
    const assist = assistOn(activitySettings());
    const state = newCook({ recipe, difficulty: ctx.difficulty });
    const prefs = partner ? cardOf(partner)?.prefs : undefined;
    let busy = false;
    let finished = false;
    const alive = () => win.isOpen() && !finished;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-utensils');
    win.setHelp([
        { title: 'The goal', text: `Cook ${recipe.name}. Three steps: chop, heat and season. Each one is a timing test.` },
        { title: 'How a step works', text: 'A marker sweeps back and forth along a bar. A green zone sits somewhere on the bar. Tap the big button (or press Space) when the marker is inside the zone. The middle of the zone is a perfect hit.' },
        { title: 'The dish', text: 'Two points for a perfect step, one for a good one. Five or six points is a perfect dish and doubles the portion, three or four is good, two is fair, one is poor, and none is a burnt mess. The ingredients are used up either way.' },
        { title: 'Serving', text: 'Share a good dish with a partner and they enjoy it, all the more if it is a food they like. Played alone, you just keep the food.' },
        { title: 'Settings', text: `The harder settings make the zone narrower and the marker faster. "Easier timing" in the Activities settings widens the zone and slows the marker. ${assist ? 'It is on now.' : 'It is off now.'}` },
    ]);

    const wrap = el('div', 'snpc-act-cook');
    const steps = el('ol', 'snpc-act-cooksteps');
    const meter = createMeter({ difficulty: state.difficulty, assist });
    const status = el('div', 'snpc-act-status');
    status.setAttribute('aria-live', 'polite');
    const speak = talker(win, partner, label, () => `cooking ${recipe.name}, ${state.index} of ${state.steps.length} steps done`);
    win.onSay((text) => { speak('chat', text); });
    const press = bigButton(win, 'Tap', () => onTap());
    wrap.append(el('h3', 'snpc-act-cookname', recipe.name), steps, meter.el, press.button, status);
    win.main.replaceChildren(wrap);

    const drawSteps = () => {
        steps.replaceChildren();
        state.steps.forEach((st, i) => {
            const li = el('li', `snpc-act-cookstep${i === state.index && !state.over ? ' is-now' : ''}${st.quality ? ` is-${st.quality}` : ''}`);
            li.append(el('strong', '', COOK_STEPS[i].label), el('small', '', st.quality ? QUALITY_TEXT[st.quality] : (i === state.index ? 'Now' : 'Next')));
            steps.append(li);
        });
    };
    const arm = () => {
        drawSteps();
        meter.setCenter(state.steps[state.index].center);
        meter.start();
        status.textContent = `${COOK_STEPS[state.index].label}: tap when the marker is in the green zone.`;
    };

    function onTap() {
        if (busy || !alive() || state.over) return;
        const pos = meter.pos();
        meter.stop();
        const q = tapStep(state, pos, assist);
        sfx(['activity_cook_chop', 'activity_cook_sizzle', 'activity_cook_bubble'][state.index - 1] || 'activity_cook_chop');
        status.textContent = `${COOK_STEPS[state.index - 1].label}: ${QUALITY_TEXT[q]}`;
        speak('moment', '', '', `the ${COOK_STEPS[state.index - 1].label.toLowerCase()} step of the ${recipe.name} went ${{ perfect: 'perfectly', good: 'well', miss: 'badly' }[q]}`);
        drawSteps();
        busy = true;
        setTimeout(() => {
            busy = false;
            if (!alive()) return;
            if (state.over) finish(); else arm();
        }, 650);
    }

    function finish() {
        finished = true;
        press.destroy();
        const tracked = inventoryActive();
        const rewards = cookRewards(state, { prefs, partner: Boolean(partner), pack: tracked ? packItems() : [] });
        if (!tracked) rewards.consume = [];
        sfx(rewards.grade === 'failed' ? 'activity_potion_fail' : 'activity_cook_done');
        speak('end', '', rewards.grade === 'failed' ? 'poor' : rewards.grade);
        const lines = settleActivity({
            activityId: ctx.activityId || 'cook', label, partner, lines: win.talk(),
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${recipe.name}, ${GRADE_TEXT[rewards.grade].toLowerCase()}.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, item: rewards.item, consume: rewards.consume, recipeId: rewards.grade === 'failed' ? '' : recipe.id },
        });
        if (rewards.favorite && goodDish(rewards.grade)) lines.push(`${recipe.name} is ${partner}'s favourite meal, and it shows.`);
        else if (rewards.liked && goodDish(rewards.grade)) lines.push(`${partner} loved the ${recipe.name}.`);
        setTimeout(() => resultCard({
            title: rewards.grade === 'failed' ? 'It burnt' : `${recipe.name} is ready`, grade: rewards.grade, extra: `${state.steps.filter(s => s.quality === 'perfect').length} perfect steps`,
            lines, again: 'Cook again', onAgain, onLeave, win,
            share: ctx.onShare && partner && rewards.grade !== 'failed' ? { label: `Share it with ${partner}`, onClick: () => ctx.onShare({ recipe, grade: rewards.grade }) } : null,
            note: shareNote(partner, rewards.grade === 'failed'),
        }), 800);
    }

    arm();
    speak('start');
}

/* ------------------------------------------------------------------ fishing */

const CASTS = 3;
/** A press shorter than this is a tap: it casts at once instead of charging. */
const QUICK_TAP_MS = 220;

/**
 * @param {object} win
 * @param {{ partner: string, label: string, difficulty: string, contest: boolean, table: object[], onLeave: () => void, onAgain: () => void }} ctx
 */
export function runFish(win, ctx) {
    const { partner, label, table, onLeave, onAgain } = ctx;
    const rng = ctx.rng || Math.random;
    const contest = Boolean(ctx.contest && partner);
    const assist = assistOn(activitySettings());
    const results = [];
    let cast = null;
    let mode = 'idle';           // idle: ready to cast; cast: a line is out; done: all casts made
    let holding = false;
    let raf = 0;
    let last = 0;
    let finished = false;
    const alive = () => win.isOpen() && !finished && (!wrapNode || wrapNode.isConnected);
    let wrapNode = null;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-fish');
    win.setHelp([
        { title: 'The goal', text: `Land ${CASTS} fish. You cast ${CASTS} times, and each cast is a wait, a hook and a reel.` },
        { title: 'Aiming the cast', text: 'Pick a lure, then cast. A quick tap of the big button (or your action key, or Space) casts straight away, to the reeds the first time and then wherever your last cast went. To aim, hold the button or key and let go when the power is where you want it, or pull back on the pond and let go (further back casts further). Close in are the shallows (small fish, quick bites), then the reeds, then the deep water (big, rare fish that take their time).' },
        { title: 'Lures', text: 'A worm gets quick bites from small fish. A spinner draws the middling ones. A feather fly is for the big, rare fish.' },
        { title: 'Waiting', text: 'Once the line is out, wait, and do not press: tapping early scares the fish away.' },
        { title: 'The journal', text: 'Every kind of fish you land goes in your fish journal for this story, with the heaviest you have caught.' },
        { title: 'The bite', text: 'When the line twitches the button says "Hook it!". Tap straight away, you have about a second and a half or it escapes.' },
        { title: 'Reeling', text: `A tall bar shows the fish and a cursor. Hold the button, or your action key (${actionKeyLabel(activitySettings().actionKey)} or Space), to raise the cursor and let go to lower it. Keep the cursor on the fish: the catch bar fills while you are on it and drains while you are not. Fill it and the fish is yours; empty it and it gets away.` },
        { title: 'The result', text: `Every fish you land goes in your pack. Landing all of them well is a perfect day. ${contest ? 'In the contest your partner fishes too, and the heavier catch wins (a bigger fish, landed well, weighs more).' : ''}` },
        { title: 'Settings', text: `Harder settings make the cursor band narrower. "Easier timing" in the Activities settings widens it. ${assist ? 'It is on now.' : 'It is off now.'}` },
    ]);

    const wrap = el('div', 'snpc-act-fish');
    wrapNode = wrap;
    const counter = el('div', 'snpc-act-fishcount');
    const pond = el('div', 'snpc-act-pond');
    const reel = el('div', 'snpc-act-reel');
    reel.hidden = true;
    const track = el('div', 'snpc-act-reel-track');
    const bandEl = el('div', 'snpc-act-reel-band');
    const fishEl = el('div', 'snpc-act-reel-fish');
    fishEl.append(el('i', 'fa-solid fa-fish'));
    const cursorEl = el('div', 'snpc-act-reel-cursor');
    track.append(bandEl, fishEl, cursorEl);
    const progress = el('div', 'snpc-act-reel-progress');
    const progressFill = el('div', 'snpc-act-reel-fill');
    progress.append(progressFill);
    reel.append(track, progress);
    pond.append(el('div', 'snpc-act-pond-note', 'The line is quiet.'), reel);
    const note = pond.firstChild;
    const log = el('ol', 'snpc-act-fishlog');
    const status = el('div', 'snpc-act-status');
    status.setAttribute('aria-live', 'polite');
    const guide = guideBox({ steps: ['Cast', 'Wait for a bite', 'Hook it', 'Reel it in'] });
    const boundKey = normalizeActionKey(activitySettings().actionKey);
    const keyName = boundKey === 'Space' ? 'Space' : `${actionKeyLabel(boundKey)} or Space`;
    /** The "what to do" box for the phase the cast is in, in the words of the device in hand. */
    const drawGuide = () => {
        const btn = pick('the big button', `the big button (or ${keyName})`);
        if (mode === 'done') return guide.set('All casts made. Press See the result.', { how: '', step: 3 });
        if (mode === 'idle') return guide.set(charging ? 'Let go to cast.' : `Tap ${btn} to cast.`, { how: charging ? 'The longer you hold, the further it goes: the bar on the pond shows where it will land.' : pick('Hold it instead to aim further out, or pull back on the pond and let go. Pick a lure first if you like.', 'Hold it instead to aim further out, or pull back on the pond with the mouse and let go. Pick a lure first if you like.'), step: 0 });
        if (!cast) return;
        if (cast.phase === 'wait') return guide.set('Wait. Do not press anything yet.', { how: 'Pressing before the line twitches scares the fish away.', step: 1 });
        if (cast.phase === 'bite') return guide.set(`A bite! Press ${btn} now!`, { how: 'You have about a second and a half.', step: 2 });
        if (cast.phase === 'reel') return guide.set('Keep the white cursor on the fish.', { how: pick('Hold the big button to raise the cursor; let go to lower it.', `Hold the big button, ${keyName} to raise the cursor; let go to lower it.`), step: 3 });
    };
    const speak = talker(win, partner, label, () => `${results.filter(r => r.caught).length} of ${results.length} fish landed so far`);
    win.onSay((text) => { speak('chat', text); });
    // The lure for the next cast, and the cast's aim: a power bar over the pond's three spots.
    let lure = LURES[0];
    const lures = el('div', 'snpc-fish-lures');
    lures.setAttribute('role', 'radiogroup');
    lures.setAttribute('aria-label', 'Lure');
    const lureBtns = LURES.map(l => {
        const b = el('button', 'snpc-act-chip snpc-fish-lure');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.append(el('i', `fa-solid ${l.icon}`), el('span', '', ` ${l.label}`));
        b.title = l.blurb;
        b.addEventListener('click', () => { if (mode !== 'idle' || charging) return; lure = l; drawAim(); });
        lures.append(b);
        return b;
    });
    const zones = el('div', 'snpc-fish-zones');
    for (const sp of [...SPOTS].reverse()) { const z = el('div', `snpc-fish-zone is-${sp.id}`, sp.label[4].toUpperCase() + sp.label.slice(5)); z.style.flex = String(sp.to - sp.from); zones.append(z); }
    const power = el('div', 'snpc-fish-power');
    const powerFill = el('div', 'snpc-fish-powerfill');
    power.append(powerFill);
    power.setAttribute('role', 'meter');
    power.setAttribute('aria-label', 'Cast power');
    const bob = el('div', 'snpc-fish-bob');
    bob.hidden = true;
    pond.append(zones, power, bob);
    let charging = false;
    let chargeAt = 0;
    let pull = null;
    let castRaf = 0;
    const spotName = (sp) => sp.label;
    function drawAim(p = null) {
        lureBtns.forEach((b, i) => { const on = LURES[i] === lure; b.classList.toggle('is-chosen', on); b.setAttribute('aria-checked', String(on)); b.disabled = mode !== 'idle'; });
        lures.hidden = mode !== 'idle';
        zones.hidden = power.hidden = mode !== 'idle';
        const v = p ?? 0;
        powerFill.style.height = `${v * 100}%`;
        power.setAttribute('aria-valuenow', String(Math.round(v * 100)));
        if (p !== null) status.textContent = `Power ${Math.round(v * 100)}%: ${spotName(spotOf(v))}.`;
    }
    const chargeFrame = (now) => {
        if (!charging || !alive()) return;
        drawAim(chargePower(now - chargeAt));
        castRaf = requestAnimationFrame(chargeFrame);
    };
    // Pull back on the pond and let go: the further back, the further the cast.
    pond.addEventListener('pointerdown', (e) => {
        if (mode !== 'idle' || !alive() || e.target.closest('button')) return;
        // Only a finger or the main mouse button aims. Any other button (and the main one when it is the action key) is left alone,
        // so the action key still works over the pond: stopping this press would stop the mouse button's own events too.
        if (e.button > 0 || (e.pointerType === 'mouse' && boundKey === `Mouse${e.button}`)) return;
        e.preventDefault();
        try { pond.setPointerCapture(e.pointerId); } catch { /* fine */ }
        pull = { y0: e.clientY };
    });
    pond.addEventListener('pointermove', (e) => {
        if (!pull || mode !== 'idle') return;
        const h = pond.getBoundingClientRect().height || 1;
        drawAim(pullPower((e.clientY - pull.y0) / h));
    });
    pond.addEventListener('pointerup', (e) => {
        if (!pull || mode !== 'idle') { pull = null; return; }
        const h = pond.getBoundingClientRect().height || 1;
        const p = pullPower((e.clientY - pull.y0) / h);
        pull = null;
        if (p >= 0.05) castAt(p);
        else status.textContent = 'Pull back further on the pond, then let go to cast.';
    });

    const press = bigButton(win, 'Tap to cast', () => onPress(), () => onRelease());
    wrap.append(counter, guide.el, lures, pond, press.button, status, log);
    win.main.replaceChildren(wrap);
    whenGone(wrap, () => { cancelAnimationFrame(raf); cancelAnimationFrame(castRaf); charging = false; });

    const drawCount = () => { counter.textContent = mode === 'done' ? 'All casts made' : `Cast ${Math.min(CASTS, results.length + 1)} of ${CASTS}`; win.setSub(counter.textContent); };
    const drawLog = () => {
        log.replaceChildren();
        results.forEach((r, i) => {
            const li = el('li', r.caught ? 'is-caught' : 'is-lost');
            li.textContent = `Cast ${i + 1}: ${r.caught ? `${r.fish.name} (${catchItem(r).note})` : ({ scared: 'scared it away', escaped: 'it got away', lost: 'the line went slack' }[r.why] || 'nothing')}`;
            log.append(li);
        });
    };
    const drawReel = () => {
        const r = cast?.reel;
        if (!r) return;
        const band = Math.min(0.7, r.band * (assist ? 1.45 : 1));
        fishEl.style.bottom = `${r.fish * 100}%`;
        bandEl.style.bottom = `${Math.max(0, r.fish - band / 2) * 100}%`;
        bandEl.style.height = `${band * 100}%`;
        cursorEl.style.bottom = `${r.cursor * 100}%`;
        cursorEl.classList.toggle('is-on', Math.abs(r.cursor - r.fish) <= band / 2);
        progressFill.style.height = `${Math.max(0, Math.min(1, r.progress)) * 100}%`;
    };

    function endCast() {
        cancelAnimationFrame(raf);
        const result = cast.result;
        results.push(result);
        cast = null;
        holding = false;
        reel.hidden = true;
        if (result.caught) sfx('activity_fish_catch'); else sfx('activity_fish_lost');
        speak('moment', '', '', result.caught ? `a ${result.fish.name} was just landed` : ({ scared: 'the fish was just scared away by a tap that came too soon', escaped: 'a fish took the bait and got away', lost: 'the fish just got away' }[result.why] || 'the cast came to nothing'));
        note.textContent = result.caught ? `You landed a ${result.fish.name}!` : ({ scared: 'You moved too soon and scared it away.', escaped: 'It took the bait and got away.', lost: 'The fish got away.' }[result.why] || 'Nothing.');
        status.textContent = note.textContent;
        mode = results.length >= CASTS ? 'done' : 'idle';
        press.button.textContent = mode === 'done' ? 'See the result' : 'Tap to cast';
        bob.hidden = true;
        drawAim();
        drawGuide();
        drawLog();
        drawCount();
    }

    const frame = (now) => {
        if (!cast || !alive()) return;
        const dt = Math.min(100, now - last);
        last = now;
        if (cast.phase === 'wait' || cast.phase === 'bite') {
            const ev = advanceWait(cast, dt, assist);
            if (ev === 'bite') { speak('moment', '', '', 'a fish just took the bait'); status.textContent = 'A bite! Tap now!'; note.textContent = 'The line twitches!'; press.button.textContent = 'Hook it!'; sfx('activity_fish_bite'); drawGuide(); }
            if (ev === 'escaped') { endCast(); return; }
        } else if (cast.phase === 'reel') {
            const ev = stepReel(cast, dt, holding, rng, assist);
            drawReel();
            if (ev) { endCast(); return; }
        }
        raf = requestAnimationFrame(frame);
    };

    let castTime = 0;
    let spot = SPOTS[0];
    let lastPower = 0.55;
    /** Casts at a power: the spot it lands on and the lure decide which fish bites and how soon. */
    function castAt(p) {
        if (!alive() || mode !== 'idle') return;
        spot = spotOf(p);
        lastPower = p;
        cast = newCast({ fish: fishFor(table, spot, lure, rng) || pickFish(table, rng), difficulty: ctx.difficulty, rng });
        cast.delay = biteDelayFor(spot, lure, rng);
        cast.spot = spot.id;
        cast.lure = lure.id;
        mode = 'cast';
        castTime = performance.now();
        sfx('activity_fish_cast');
        bob.hidden = false;
        bob.style.bottom = `${8 + p * 78}%`;
        note.textContent = `The ${lure.label.toLowerCase()} lands in ${spotName(spot)}. Wait for a bite...`;
        status.textContent = 'Wait for the line to twitch. Do not tap yet.';
        press.button.textContent = 'Wait...';
        drawAim();
        drawGuide();
        last = performance.now();
        raf = requestAnimationFrame(frame);
    }
    function onRelease() {
        holding = false;
        if (!charging) return;
        charging = false;
        cancelAnimationFrame(castRaf);
        const held = performance.now() - chargeAt;
        // A quick tap casts straight away (as fishing always did): to the reeds the first time, then where the last cast went.
        castAt(held < QUICK_TAP_MS ? lastPower : Math.max(0.05, chargePower(held)));
    }
    function onPress() {
        if (!alive()) return;
        // A double-tap right after the cast must not count as a tap that scares the fish.
        if (cast && cast.phase === 'wait' && performance.now() - castTime < 400) return;
        if (mode === 'done') { finish(); return; }
        if (mode === 'idle') {
            // Hold to charge the cast; it goes when the button (or key) is let go.
            charging = true;
            chargeAt = performance.now();
            press.button.textContent = 'Let go to cast';
            drawGuide();
            castRaf = requestAnimationFrame(chargeFrame);
            return;
        }
        if (!cast) return;
        if (cast.phase === 'wait' || cast.phase === 'bite') {
            const ev = tapCast(cast);
            if (ev === 'scared') { endCast(); return; }
            if (ev === 'hooked') {
                note.textContent = 'Hooked! Keep the cursor on the fish.';
                status.textContent = 'Hold the button to raise the cursor, let go to lower it.';
                press.button.textContent = 'Hold to reel';
                reel.hidden = false;
                holding = true;
                drawReel();
                drawGuide();
            }
            return;
        }
        if (cast.phase === 'reel') holding = true;
    }

    function finish() {
        finished = true;
        press.destroy();
        cancelAnimationFrame(raf);
        cancelAnimationFrame(castRaf);
        const rewards = fishRewards(results);
        const journal = saveFishJournal(results);
        let winners = [];
        let contestText = '';
        let rival = [];
        if (contest) {
            rival = rivalCasts(table, CASTS);
            const out = contestWinner(results, rival);
            winners = out.winner === 'A' ? [win.userName] : out.winner === 'B' ? [partner] : [];
            contestText = out.winner === 'A' ? `You won the contest, ${out.mine} to ${out.theirs}.` : out.winner === 'B' ? `${partner} won the contest, ${out.theirs} to ${out.mine}.` : `A draw, ${out.mine} each.`;
        }
        speak('end', '', rewards.grade);
        const caught = results.filter(r => r.caught).length;
        const lines = settleActivity({
            activityId: ctx.activityId || 'fish', label, partner, lines: win.talk(), winners,
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${caught} of ${CASTS} landed${contest ? `, ${contestText}` : ''}.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp, items: rewards.items },
        });
        if (contest) lines.unshift(contestText, `Your catch weighed ${totalWeight(results)}; ${partner}'s weighed ${totalWeight(rival)}.`);
        for (const r of journal.records) lines.unshift(`A new record ${r.name}: ${r.weight}.`);
        if (journal.newKinds.length) lines.unshift(`New in your fish journal: ${journal.newKinds.join(', ')}!`);
        setTimeout(() => resultCard({
            title: caught ? `${caught} fish landed` : 'No luck today', grade: rewards.grade, extra: `${caught} of ${CASTS}`,
            lines, again: 'Fish again', onAgain, onLeave, win,
        }), 500);
    }

    drawCount();
    drawAim();
    drawGuide();
    speak('start');
    return { cast: () => cast, mode: () => mode };
}

/* Gardening has its own screen: garden-ui.js. */

export { GRADE_TEXT };
