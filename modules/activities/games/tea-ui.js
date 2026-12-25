import { addStory } from './mission-story.js';
import { hostPortraitOf } from '../../../src/host-portrait-core.js';
import { assistOn } from '../../../src/touch-ease.js';
import { pick } from './guide.js';
import { mealRestore, gradedRestore } from '../../../src/activity-hunger-core.js';
import { teaSprite, snackSprite, knownLine } from '../../../src/activity-tea-core.js';
import {
    STEEP_DEFAULTS, newSteep, stepSteep, steepPerformance, steepWord, hostSession, offerReaction, cannedReaction, hostRewards, describeHost,
} from '../../../src/activity-host-core.js';
import { normalizeActionKey, actionKeyLabel } from '../../../src/activity-config-core.js';
import { term } from '../../../src/activity-terms.js';
import { activitySettings, cardOf, settleActivity, useOneUp, rememberTaste, sfx, startMusic, stopMusic } from '../activities-runtime.js';
import { talker } from './harvest-ui.js';
import { createHostTable } from './host-table.js';
import { whenGone } from './gone.js';
import { newPour, stepPour, endPour, pourScore, pourWord, needsWhisk, newWhisk, whiskStroke, stepWhisk, whiskRate, whiskWord } from '../../../src/activity-tea-pour-core.js';

/**
 * Tea Time (fork): you are the host. Choose a tea tin, make the tea (the pot steeps; pour it when the strength looks right), choose
 * something to eat, and offer it. Talk to your guest in the chat while you sip. How well it suits them and how well it was made give
 * the grade; there are no topics to pick. The rules are in src/activity-host-core.js and the screen is host-table.js (shared with
 * Share a Meal).
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor' };

/**
 * @param {object} win the activity window handle
 * @param {{ partner: string, label: string, preset: object, activityId?: string,
 *   teas: { name: string, mark: string|null }[], snacks: { name: string, mark: string|null }[], bringItems: { name: string, qty: number, spent?: boolean }[],
 *   deal?: () => { teas: object[], snacks: object[] }, onLeave: () => void, onAgain: () => void }} ctx
 */
export function runTea(win, ctx) {
    const { partner, label, preset, onLeave, onAgain } = ctx;
    const settings = activitySettings();
    const card = cardOf(partner);
    const prefs = card?.prefs;
    const teaWord = term(preset, 'tea');
    let spread = { teas: ctx.teas || [], snacks: ctx.snacks || [] };
    let stage = 'tin';                 // tin -> steeping -> pouring (-> whisking for matcha) -> made -> offered -> done
    let pour = null;
    let whisk = null;
    let chosenTea = '';
    let chosenFood = '';
    let steep = null;
    let perf = 0;
    let brewWord = '';
    let said = 0;
    let finished = false;
    let raf = 0;
    const alive = () => win.isOpen() && !finished;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-mug-hot');
    const key = actionKeyLabel(settings.actionKey);
    win.setHelp([
        { title: 'The goal', text: `Be a good host. Make ${partner} a ${teaWord} they will like, put out something nice to eat, offer it, and talk with them while you sip. How well it suits them and how well you made it decide the grade.` },
        { title: 'The table', text: `Click a tea tin to choose the ${teaWord}. Click the tea set to start steeping, then click it again (or press ${key} or Space) when the strength bar is in the green. Click a plate to put it out, or bring something from your pack (one of it is used up when you finish). Then press "Offer it".` },
        { title: 'Their tastes', text: 'You are not told what they like. A heart on a tin or a plate means you already know. Watch their face and what they say: what they reveal is kept for next time.' },
        { title: 'Making the tea', text: 'Too early and the tea is weak, too late and it is bitter. Stopping inside the green gives the best brew.' },
        { title: 'Pouring', text: `Then pour it: hold the button (or ${key} or Space), or drag down over the cup to tip the pot further. Stop at the line. Past the brim, it spills.` },
        { title: 'Matcha', text: 'Matcha is whisked after it is poured: back and forth across the bowl, by dragging, with the arrow keys or with the two buttons. A brisk, steady pace makes it frothy; too fast splashes it.' },
        { title: 'Talking', text: 'Use the chat while you sip. Talking at least twice while you host is worth a point. There are no topics: say what you like.' },
        { title: 'The result', text: 'You get a grade and a little XP. What you learn about their tastes is written down.' },
    ]);

    const speak = talker(win, partner, label, () => describeHost(hostSession({ guest: partner, drink: chosenTea, food: chosenFood ? { name: chosenFood } : null, perf, brewWord, prefs }), { drinkWord: teaWord, stage: stage === 'offered' ? 'offered' : 'before' }));
    const table = createHostTable({
        partner, portraitUrl: hostPortraitOf(card), backupUrl: card?.imageUrl || '', movingUrl: card?.teaMoving || '',
        groups: [{ id: 'tins', cols: 3, label: `${teaWord} tins` }, { id: 'set', cols: 1, label: 'The tea set' }, { id: 'plates', cols: 2, label: 'Things to eat' }],
    });
    win.main.replaceChildren(table.el);

    const tinSpots = new Map();
    const plateSpots = new Map();
    let setSpot = null;
    let cupDecor = null;
    let offerBtn = null;
    let finishBtn = null;
    let spreadBtn = null;
    let bringSelect = null;
    let bringNote = null;      // says that it will be used up, for as long as it is on the table

    /* ------------------------------------------------------------------ the table */

    const buildSpread = () => {
        for (const g of ['tins', 'plates']) table.group(g).replaceChildren();
        tinSpots.clear();
        plateSpots.clear();
        for (const t of spread.teas) {
            const spot = table.addSpot('tins', {
                id: t.name, label: t.name, mark: t.mark, icon: 'fa-mug-hot',
                layers: [{ key: 'tea.tin', vars: { sprite: teaSprite(t.name) } }],
                onClick: () => chooseTea(t.name),
            });
            tinSpots.set(t.name, spot);
        }
        for (const sn of spread.snacks) {
            const spot = table.addSpot('plates', {
                id: sn.name, label: sn.name, mark: sn.mark, icon: 'fa-cookie-bite',
                layers: [{ key: 'mech.prop', vars: { set: 'kitchen', part: 'plate' } }, { key: 'tea.food', vars: { sprite: snackSprite(sn.name) }, cls: 'is-onplate' }],
                onClick: () => chooseFood(sn.name),
            });
            plateSpots.set(sn.name, spot);
        }
        paintChoices();
    };

    function paintChoices() {
        for (const [name, spot] of tinSpots) { spot.setChosen(name === chosenTea); spot.setDisabled(stage !== 'tin'); }
        for (const [name, spot] of plateSpots) { spot.setChosen(name === chosenFood); spot.setDisabled(stage === 'steeping' || stage === 'done'); }
        setSpot?.setDisabled(!chosenTea || (stage !== 'tin' && stage !== 'steeping'));
        if (offerBtn) offerBtn.disabled = stage !== 'made';
        if (finishBtn) finishBtn.hidden = stage !== 'offered';
        if (offerBtn) offerBtn.hidden = stage === 'offered' || stage === 'done';
        if (spreadBtn) spreadBtn.hidden = stage !== 'tin' || !ctx.deal;
        if (bringSelect) { bringSelect.hidden = stage === 'offered' || stage === 'done'; bringSelect.disabled = stage === 'steeping'; }
        if (bringNote) {
            const it = ctx.bringItems.find(i => i.name === bringSelect.value);
            bringNote.hidden = !it?.spent || stage === 'done';
            bringNote.textContent = it?.spent ? `1 ${it.name} will be used up when you press Finish.` : '';
        }
    }

    function chooseTea(name) {
        if (stage !== 'tin') return;
        chosenTea = name;
        sfx('activity_tea_cup');
        table.setHint(`${name}. Now start the tea steeping.`, pick('Tap the tea set.', 'Click the tea set.'));
        paintChoices();
    }

    function chooseFood(name) {
        if (stage === 'steeping' || stage === 'offered' || stage === 'done') return;
        chosenFood = chosenFood === name ? '' : name;
        if (chosenFood && bringSelect) bringSelect.value = '';
        sfx('activity_tea_cup');
        paintChoices();
        if (stage === 'made') table.setHint(chosenFood ? `${chosenFood} is on the table. Press "Offer it" when you are ready.` : 'Choose something to eat if you like, then press "Offer it".');
    }

    /* ------------------------------------------------------------------ making the tea */

    const meter = el('div', 'snpc-act-steepmeter');
    meter.hidden = true;
    meter.setAttribute('role', 'img');
    const band = el('span', 'snpc-act-steepband');
    const level = el('span', 'snpc-act-steeplevel');
    const needle = el('span', 'snpc-act-steepneedle');
    meter.append(level, band, needle);
    table.slot.append(meter);
    // A big button to pour: easier than hitting the tea set on a phone (the tea set and the key still work).
    const pourBtn = el('button', 'snpc-act-bigtap', 'Pour now');
    pourBtn.type = 'button';
    pourBtn.hidden = true;
    pourBtn.addEventListener('click', () => pourTea());
    table.slot.append(pourBtn);

    function startSteep() {
        if (stage !== 'tin' || !chosenTea) return;
        stage = 'steeping';
        steep = newSteep({ ease: assistOn(settings) ? 1.4 : 1, seconds: assistOn(settings) ? STEEP_DEFAULTS.seconds * 1.4 : STEEP_DEFAULTS.seconds });
        band.style.left = `${steep.band[0] * 100}%`;
        band.style.width = `${(steep.band[1] - steep.band[0]) * 100}%`;
        meter.hidden = false;
        pourBtn.hidden = false;
        sfx('activity_tea_pour');
        table.setHint(`Steeping ${chosenTea}... stop it when the strength is in the green.`, pick('Tap the tea set when the bar is in the green.', `Click the tea set, or press ${key} or Space, when the bar is in the green.`));
        paintChoices();
        let last = performance.now();
        const frame = (now) => {
            if (!alive() || stage !== 'steeping') return;
            stepSteep(steep, now - last, false);
            last = now;
            level.style.width = `${steep.level * 100}%`;
            needle.style.left = `${steep.level * 100}%`;
            meter.setAttribute('aria-label', `Strength ${Math.round(steep.level * 100)} percent`);
            if (steep.over) { pourTea(); return; }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
    }

    /** The steeping stops: now the cup is poured by hand. */
    function pourTea() {
        if (stage !== 'steeping') return;
        cancelAnimationFrame(raf);
        if (!steep.over) stepSteep(steep, 0, true);
        perf = steepPerformance(steep);
        brewWord = steepWord(perf, steep.pouredAt);
        meter.hidden = true;
        pourBtn.hidden = true;
        startPour();
    }

    /* ---- pouring: tilt the pot (drag down on the cup, or hold the button) and fill to the line ---- */
    const pourBox = el('div', 'snpc-tea-pour');
    pourBox.hidden = true;
    const cup = el('div', 'snpc-tea-cup');
    cup.setAttribute('role', 'img');
    const cupFill = el('div', 'snpc-tea-cupfill');
    const cupLine = el('div', 'snpc-tea-cupline');
    const pot = el('i', 'fa-solid fa-mug-hot snpc-tea-pot');
    cup.append(cupFill, cupLine);
    const tiltRow = el('div', 'snpc-act-row');
    const holdBtn = el('button', 'snpc-act-bigtap', 'Hold to pour');
    holdBtn.type = 'button';
    const doneBtn = el('button', 'snpc-act-btn', 'That is enough');
    doneBtn.type = 'button';
    tiltRow.append(holdBtn, doneBtn);
    pourBox.append(pot, cup, tiltRow);
    table.slot.append(pourBox);
    let tilt = 0;
    let held = false;
    let drag = null;
    const holdOn = (e) => { e?.preventDefault?.(); held = true; };
    const holdOff = () => { held = false; };
    holdBtn.addEventListener('pointerdown', holdOn);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) holdBtn.addEventListener(ev, holdOff);
    holdBtn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); held = true; } });
    holdBtn.addEventListener('keyup', (e) => { if (e.key === 'Enter') held = false; });
    // Drag down over the cup to tip the pot further, up to tip it back.
    cup.addEventListener('pointerdown', (e) => { if (stage !== 'pouring') return; e.preventDefault(); try { cup.setPointerCapture(e.pointerId); } catch { /* fine */ } drag = { y0: e.clientY }; });
    cup.addEventListener('pointermove', (e) => { if (!drag) return; const h = cup.getBoundingClientRect().height || 1; tilt = Math.max(0, Math.min(1, (e.clientY - drag.y0) / (h * 0.8))); });
    for (const ev of ['pointerup', 'pointercancel']) cup.addEventListener(ev, () => { drag = null; tilt = 0; });
    doneBtn.addEventListener('click', () => { if (stage === 'pouring' && pour) { endPour(pour); afterPour(); } });

    function startPour() {
        stage = 'pouring';
        const ease = assistOn(settings) ? 1.4 : 1;
        pour = newPour({ ease });
        cupLine.style.bottom = `${pour.target * 100}%`;
        cupLine.style.height = `${pour.tol * 2 * 100}%`;
        cupLine.style.marginBottom = `${-pour.tol * 100}%`;
        pourBox.hidden = false;
        tilt = 0; held = false;
        table.setHint(`Pour the ${teaWord} and stop at the line on the cup.`, pick('Hold the Hold to pour button, or drag down over the cup to tip the pot. Let go at the line.', `Hold the Hold to pour button, ${key} or Space, or drag down over the cup to tip the pot. Let go at the line.`));
        paintChoices();
        let last = performance.now();
        const frame = (now) => {
            if (!alive() || stage !== 'pouring') return;
            const dt = Math.min(100, now - last);
            last = now;
            for (const e of stepPour(pour, dt, held ? 0.75 : tilt)) {
                if (e.type === 'start') sfx('activity_tea_pour');
                if (e.type === 'line') table.setHint('That is the line: stop now.');
                if (e.type === 'spill') { table.setHint('Too much: it spills over the brim.'); sfx('activity_mech_miss'); }
            }
            cupFill.style.height = `${pour.level * 100}%`;
            pot.style.transform = `rotate(${-(held ? 0.75 : tilt) * 70}deg)`;
            cup.setAttribute('aria-label', `The cup is ${Math.round(pour.level * 100)} percent full; the line is at ${Math.round(pour.target * 100)}`);
            if (pour.over) { afterPour(); return; }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        setTimeout(() => { if (stage === 'pouring') holdBtn.focus({ preventScroll: true }); }, 0);
    }

    function afterPour() {
        if (stage !== 'pouring') return;
        cancelAnimationFrame(raf);
        held = false;
        const score = pourScore(pour);
        perf = perf * 0.7 + score * 0.3;
        brewWord = `${brewWord}, ${pourWord(pour)}`;
        pourBox.hidden = true;
        if (needsWhisk(chosenTea)) startWhisk(); else madeTea();
    }

    /* ---- whisking matcha: strokes back and forth at a steady pace ---- */
    const whiskBox = el('div', 'snpc-tea-whisk');
    whiskBox.hidden = true;
    const bowl = el('div', 'snpc-tea-bowl');
    bowl.setAttribute('role', 'img');
    const froth = el('div', 'snpc-tea-froth');
    const whiskEl = el('i', 'fa-solid fa-broom snpc-tea-whiskicon');
    bowl.append(froth, whiskEl);
    const paceText = el('small', 'snpc-act-note is-small', '');
    const whiskRow = el('div', 'snpc-act-row');
    const leftBtn = el('button', 'snpc-act-btn', '← Whisk');
    const rightBtn = el('button', 'snpc-act-btn', 'Whisk →');
    for (const [b, d] of [[leftBtn, -1], [rightBtn, 1]]) { b.type = 'button'; b.addEventListener('click', () => stroke(d)); }
    whiskRow.append(leftBtn, rightBtn);
    whiskBox.append(bowl, paceText, whiskRow);
    table.slot.append(whiskBox);
    let lastX = null;
    bowl.addEventListener('pointerdown', (e) => { if (stage !== 'whisking') return; e.preventDefault(); try { bowl.setPointerCapture(e.pointerId); } catch { /* fine */ } lastX = e.clientX; });
    bowl.addEventListener('pointermove', (e) => {
        if (lastX === null || stage !== 'whisking') return;
        const dx = e.clientX - lastX;
        const w = bowl.getBoundingClientRect().width || 1;
        if (Math.abs(dx) >= w * 0.12) { stroke(Math.sign(dx)); lastX = e.clientX; }
    });
    for (const ev of ['pointerup', 'pointercancel']) bowl.addEventListener(ev, () => { lastX = null; });
    function stroke(dir) {
        if (stage !== 'whisking' || !whisk) return;
        const out = whiskStroke(whisk, dir);
        if (out === 'splash') table.setHint('Too fast: it splashes. Steady now.');
        else if (out === 'froth') sfx('activity_mech_stir_splash');
        whiskEl.style.transform = `translateX(${dir * 30}%) rotate(${dir * 18}deg)`;
    }
    function startWhisk() {
        stage = 'whisking';
        whisk = newWhisk({ ease: assistOn(settings) ? 1.3 : 1 });
        whiskBox.hidden = false;
        table.setHint('Whisk the matcha to a froth: back and forth, brisk and steady.', pick('Drag your finger side to side across the bowl, or tap the two Whisk buttons in turn.', 'Drag side to side across the bowl, press the Left and Right arrow keys (or A and D) in turn, or click the two Whisk buttons.'));
        let last = performance.now();
        const frame = (now) => {
            if (!alive() || stage !== 'whisking') return;
            const dt = Math.min(100, now - last);
            last = now;
            const done = stepWhisk(whisk, dt).some(e => e.type === 'done');
            froth.style.height = `${whisk.froth * 100}%`;
            const rate = whiskRate(whisk);
            paceText.textContent = rate > whisk.band[1] ? 'Too fast' : rate >= whisk.band[0] ? 'A good pace' : rate ? 'Faster' : 'Start whisking';
            bowl.setAttribute('aria-label', `Froth ${Math.round(whisk.froth * 100)} percent`);
            if (done) {
                perf = perf * 0.75 + whisk.froth * 0.25;
                brewWord = `${brewWord}, ${whiskWord(whisk)}`;
                whiskBox.hidden = true;
                madeTea();
                return;
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
    }

    /** The cup is made: it goes on the table, ready to offer. */
    function madeTea() {
        stage = 'made';
        sfx(perf >= 0.55 ? 'activity_tea_good' : 'activity_tea_cup');
        cupDecor = table.addDecor('set', { layers: [{ key: 'tea.cup', vars: { sprite: teaSprite(chosenTea) } }], label: `A cup of ${chosenTea}` });
        table.setHint(`The ${teaWord} is ${brewWord}. Choose something to eat if you like, then press "Offer it".`);
        paintChoices();
    }

    const onKey = (e) => {
        if (!table.el.isConnected) { removeKeys(); return; }
        // A window closed with Esc or × stays on the page, hidden: its key must not still pour.
        if (!alive() || !['steeping', 'pouring', 'whisking'].includes(stage)) return;
        const t = e.target;
        if (t && ['input', 'textarea', 'select'].includes((t.tagName || '').toLowerCase())) return;
        if (stage === 'whisking') {
            const dir = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code];
            if (dir && e.type === 'keydown' && !e.repeat) { e.preventDefault(); stroke(dir); }
            return;
        }
        const bound = normalizeActionKey(settings.actionKey);
        if (e.code !== 'Space' && (bound.startsWith('Mouse') || e.code !== bound)) return;
        e.preventDefault();
        if (stage === 'steeping') { if (e.type === 'keydown' && !e.repeat) pourTea(); return; }
        // Pouring: the key is held to tip the pot. The key that stopped the steeping is let go first, so it does not pour.
        if (e.type === 'keydown' && !e.repeat) held = true;
        if (e.type === 'keyup') held = false;
    };
    const removeKeys = () => { document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); cancelAnimationFrame(raf); };
    table.el.dataset.action = 'own';
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    whenGone(table.el, removeKeys);

    /* ------------------------------------------------------------------ offering it, talking, and the result */

    const foodNow = () => {
        if (chosenFood) return { kind: 'food', name: chosenFood };
        if (bringSelect?.value) return { name: bringSelect.value };
        return null;
    };
    const sessionNow = () => hostSession({ guest: partner, drink: chosenTea, food: foodNow(), perf, said, brewWord, prefs });

    function offer() {
        if (stage !== 'made') return;
        stage = 'offered';
        const session = sessionNow();
        const reaction = offerReaction(session);
        table.setReaction(reaction);
        sfx(reaction === 'uneasy' || reaction === 'displeased' ? 'activity_tea_bad' : 'activity_tea_good');
        table.setHint(`${partner} takes the ${teaWord}. Talk with them in the chat while you sip, then press "Finish".`);
        paintChoices();
        const line = cannedReaction(reaction);
        if (!win.talk().length) win.addLine(partner, line, 'bot');
        speak('moment', '', reaction, `${describeHost(session, { drinkWord: teaWord })}. Their first reaction: ${reaction}.`);
    }

    win.onSay((text, { regen = false } = {}) => {
        if (stage === 'done') return;
        if (stage === 'offered' && !regen) said += 1;
        speak('chat', text);
    });

    function finish() {
        if (stage !== 'offered') return;
        finished = true;
        stage = 'done';
        removeKeys();
        const session = sessionNow();
        const rewards = hostRewards(session);
        const grade = rewards.grade;
        const learned = rememberTaste(partner, session.known) || [];
        sfx(grade === 'poor' ? 'activity_tea_bad' : 'activity_tea_good');
        speak('end', '', grade === 'poor' ? 'poor' : grade);
        const lines = settleActivity({
            activityId: ctx.activityId || 'tea', label, partner,
            summary: `${label} with ${partner}: ${describeHost(session, { drinkWord: teaWord })}, ${GRADE_TEXT[grade].toLowerCase()}.`, lines: win.talk(),
            rewards: { grade, levelXp: rewards.levelXp, restore: { hunger: gradedRestore(mealRestore({ drink: chosenTea, food: session.food?.name || '', recipes: preset.harvest?.recipes, defaults: preset.tea?.restore }), grade) } },
        });
        const used = chosenFood ? '' : useOneUp(session.food ? bringSelect?.value : '');
        if (used) lines.push(used);
        const box = el('div', 'snpc-act-result');
        box.append(el('h3', '', `${GRADE_TEXT[grade]} cup`));
        box.append(el('p', 'snpc-act-grade', `${GRADE_TEXT[grade]}: ${chosenTea}${session.food ? ` with ${session.food.name}` : ''}, ${brewWord}${session.talk ? ', and good company' : ''}`));
        const list = el('ul');
        if (learned.length) list.append(el('li', '', `You learned: ${knownLine(learned)}.`));
        const before = (session.known || []).filter(k => !learned.some(l => l.cat === k.cat && String(l.value).toLowerCase() === String(k.value).toLowerCase()));
        if (before.length) list.append(el('li', '', `As you knew: ${knownLine(before)}.`));
        for (const l of lines) list.append(el('li', '', l));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        const again = el('button', 'snpc-act-btn', 'Another cup');
        again.type = 'button';
        again.addEventListener('click', () => { stopMusic(); onAgain(); });
        const leave = el('button', 'snpc-act-btn is-quiet', 'Back to the hub');
        leave.type = 'button';
        leave.addEventListener('click', () => { stopMusic(); onLeave(); });
        row.append(again, leave);
        box.append(row);
        addStory(box);
        win.main.replaceChildren(box);
        again.focus();
    }

    /* ------------------------------------------------------------------ begin */

    setSpot = table.addSpot('set', {
        id: 'teaset', label: 'Tea set', icon: 'fa-mug-hot', title: `Click to start steeping, and again to pour (or press ${key})`,
        layers: [{ key: 'tea.set', vars: { part: 'tray' } }],
        onClick: () => { if (stage === 'tin') startSteep(); else if (stage === 'steeping') pourTea(); },
    });
    setSpot.setDisabled(true);

    if (ctx.bringItems?.length) {
        bringSelect = el('select', 'snpc-act-select');
        bringSelect.setAttribute('aria-label', 'Bring something from your pack');
        bringSelect.append(new Option('Nothing from my pack', ''));
        for (const it of ctx.bringItems) bringSelect.append(new Option(it.qty > 1 ? `${it.name} (x${it.qty})` : it.name, it.name));
        bringSelect.addEventListener('change', () => { if (bringSelect.value) chosenFood = ''; paintChoices(); });
        bringNote = el('p', 'snpc-act-note is-small');
        bringNote.hidden = true;
        bringNote.setAttribute('aria-live', 'polite');
    }
    offerBtn = table.button('Offer it', offer, { primary: true });
    finishBtn = table.button('Finish', finish, { primary: true });
    spreadBtn = table.button('Lay out a different spread', () => { if (ctx.deal) { spread = ctx.deal(); chosenTea = ''; chosenFood = ''; buildSpread(); table.setHint(`Choose a ${teaWord} tin.`); } }, { quiet: true });
    if (bringSelect) { table.buttons.append(bringSelect); table.slot.append(bringNote); }
    buildSpread();
    paintChoices();
    table.setHint(`${partner ? `Welcome ${partner}. ` : ''}Choose a ${teaWord} tin to begin.`, 'Click a tin on the table to pick that tea.');
    sfx('activity_tea_cup');
    startMusic(preset.tea?.music);
    speak('start');
}
