import { addStory } from './mission-story.js';
import { hostPortraitOf } from '../../../src/host-portrait-core.js';
import { mealRestore, gradedRestore } from '../../../src/activity-hunger-core.js';
import { pick } from './guide.js';
import { knownLine } from '../../../src/activity-tea-core.js';
import { hostSession, offerReaction, cannedReaction, hostRewards, describeHost, hostGradeOf } from '../../../src/activity-host-core.js';
import { PLACES, newSetting, placeItem, takeBack, placeAt, settingScore, newMeal, stepMeal, refill, talked, moodBonus, moodWord } from '../../../src/activity-meal-table-core.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { cardOf, settleActivity, useOneUp, rememberTaste, sfx, startMusic, stopMusic, activitySettings } from '../activities-runtime.js';
import { talker } from './harvest-ui.js';
import { createHostTable, REACTION_ICON } from './host-table.js';
import { whenGone } from './gone.js';

/**
 * Share a Meal (fork): an activity of its own, and an optional step after cooking, on the same table as Tea Time (the guest on top, the table, the bar with what to
 * do next, and the chat beside it). The rules of the living table are in src/activity-meal-table-core.js.
 *
 * First the table is laid: the dish, a drink, the cutlery, the napkin and a candle wait on a tray, and each is dragged to its spot on
 * the mat (or tapped, then its spot tapped: that also works with the keyboard). Then the meal: the guest eats and drinks while you
 * talk; their glass empties, and topping it up when it is low pleases them (a full one spills). A mood meter shows how it is going,
 * and the mood at the end counts toward the grade. Hunger is restored from the recipe's value.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const GRADE_TEXT = { perfect: 'Perfect', good: 'Good', fair: 'Fair', poor: 'Poor' };
/** How well a cooking grade counts as a made dish (feeds the same 0 to 2 points the steeping gives Tea Time). */
const DISH_QUALITY = { perfect: 1, good: 0.86, fair: 0.6, poor: 0.2 };
const ITEMS = [
    { id: 'dish', label: 'The dish', icon: 'fa-bowl-food' },
    { id: 'water', label: 'Water', icon: 'fa-glass-water', drink: 'Water' },
    { id: 'tea', label: 'Tea', icon: 'fa-mug-hot', drink: 'Tea' },
    { id: 'cutlery', label: 'Cutlery', icon: 'fa-utensils' },
    { id: 'napkin', label: 'Napkin', icon: 'fa-scroll' },
    { id: 'candle', label: 'Candle', icon: 'fa-fire' },
];
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* no vibration */ } };

/**
 * @param {object} win the activity window handle
 * @param {{ partner: string, label: string, preset: object, activityId?: string, recipe: object, grade: string, uses?: string, onLeave: () => void, onAgain: () => void }} ctx
 * @returns {{ setting: object, meal: () => object | null }} for the screen's own tests
 */
export function runMeal(win, ctx) {
    const { partner, label, preset, recipe, grade: madeGrade, onLeave, onAgain } = ctx;
    const card = cardOf(partner);
    const prefs = card?.prefs;
    const assist = assistOn(activitySettings());
    let stage = 'set';                 // set -> served -> done
    let said = 0;
    let picked = '';                   // the tray item picked by a tap, waiting for its spot
    const setting = newSetting();
    let meal = null;
    let raf = 0;
    let last = 0;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-utensils');
    win.setHelp([
        { title: 'The goal', text: `Share the ${recipe.name}${ctx.bought ? '' : ' you made'} with ${partner}. Lay the table, serve it, and keep them happy while you eat.` },
        { title: 'Laying the table', text: 'Drag each thing from the tray to its spot on the mat: the dish in the middle, a drink at the top right, the cutlery on the right, the napkin on the left and the candle at the top. Or tap a thing and then its spot. A thing on the wrong spot goes back to the tray. The dish must be out to serve; the more you lay, the better it looks.' },
        ...(ctx.uses ? [{ title: 'Your dish', text: `The ${recipe.name} comes from your pack: one is used up when the meal is over. Leave before that and you keep it.` }] : []),
        { title: 'During the meal', text: `${partner}'s glass empties as they drink. Top it up when it runs low (a full glass spills). Talk with them in the chat: it warms the mood. Left with an empty glass, the mood cools.` },
        { title: 'Their tastes', text: 'You are not told what they like. Watch their face and what they say: what they reveal is kept for next time.' },
        { title: 'The result', text: 'How well the dish turned out, how it suits them, the table, the talk and the mood at the end decide the grade. Eating also restores hunger when vitals are on.' },
    ]);

    const sessionNow = () => {
        const sc = settingScore(setting);
        const drink = ITEMS.find(i => i.id === sc.drink)?.drink || '';
        return hostSession({ guest: partner, drink, food: { name: recipe.name }, perf: DISH_QUALITY[madeGrade] ?? 0.6, said, brewWord: `${GRADE_TEXT[madeGrade]?.toLowerCase() || 'decent'} meal`, extra: sc.laid ? 1 : 0, prefs });
    };
    const speak = talker(win, partner, label, () => `${describeHost(sessionNow(), { drinkWord: 'drink', stage: stage === 'set' ? 'before' : 'offered' })}${meal ? `. ${partner} seems ${moodWord(meal.mood)}` : ''}`);
    const table = createHostTable({ partner, portraitUrl: hostPortraitOf(card), backupUrl: card?.imageUrl || '', movingUrl: card?.teaMoving || '', groups: [] });
    win.main.replaceChildren(table.el);

    /* ------------------------------------------------------------------ the mat and the tray */

    const mat = el('div', 'snpc-meal-mat');
    mat.setAttribute('role', 'group');
    mat.setAttribute('aria-label', 'The table: drop each thing on its spot');
    const spots = new Map();
    for (const p of PLACES) {
        const b = el('button', 'snpc-meal-spot');
        b.type = 'button';
        b.dataset.place = p.id;
        b.style.left = `${p.x * 100}%`;
        b.style.top = `${p.y * 100}%`;
        b.addEventListener('click', () => { if (picked) put(picked, p.id); });
        mat.append(b);
        spots.set(p.id, b);
    }
    const tray = el('div', 'snpc-meal-tray');
    tray.setAttribute('role', 'group');
    tray.setAttribute('aria-label', 'The tray');
    const trayItems = new Map();
    for (const it of ITEMS) {
        const b = el('button', 'snpc-meal-item');
        b.type = 'button';
        b.dataset.item = it.id;
        b.append(el('i', `fa-solid ${it.icon}`), el('span', '', it.id === 'dish' ? recipe.name : it.label));
        b.addEventListener('click', () => { if (stage !== 'set') return; picked = picked === it.id ? '' : it.id; paintSetting(); });
        b.addEventListener('pointerdown', (e) => startDrag(e, it.id));
        tray.append(b);
        trayItems.set(it.id, b);
    }
    table.table.append(mat);
    table.slot.append(tray);

    // Dragging: a copy of the thing follows the pointer over the mat; let go over a spot to put it there.
    let drag = null;
    function startDrag(e, item) {
        if (stage !== 'set' || e.button > 0) return;
        drag = { item, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
        try { e.target.setPointerCapture?.(e.pointerId); } catch { /* fine */ }
    }
    const onMove = (e) => {
        if (!drag) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
        drag.moved = true;
        if (!drag.ghost) {
            drag.ghost = el('div', 'snpc-meal-ghost');
            drag.ghost.append(el('i', `fa-solid ${ITEMS.find(i => i.id === drag.item).icon}`));
            mat.append(drag.ghost);
        }
        const r = mat.getBoundingClientRect();
        drag.ghost.style.left = `${((e.clientX - r.left) / Math.max(1, r.width)) * 100}%`;
        drag.ghost.style.top = `${((e.clientY - r.top) / Math.max(1, r.height)) * 100}%`;
    };
    const onUp = (e) => {
        if (!drag) return;
        const d = drag;
        drag = null;
        d.ghost?.remove();
        if (!d.moved) return;           // a tap: the click handler picks it
        const r = mat.getBoundingClientRect();
        const place = placeAt((e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
        if (place) put(d.item, place.id);
        else table.setHint('Drop it on one of the spots on the table.');
        // The click that follows a drag must not pick the item up again.
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
    };
    let suppressClick = false;
    tray.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); suppressClick = false; } }, true);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    const removePage = () => { document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); cancelAnimationFrame(raf); };
    whenGone(table.el, removePage);

    function put(item, placeId) {
        if (stage !== 'set') return;
        const out = placeItem(setting, item, placeId);
        picked = '';
        if (out === 'wrong') { table.setHint(`That does not go there. ${ITEMS.find(i => i.id === item).label} has a spot of its own.`); sfx('activity_mech_miss'); buzz(30); }
        else if (out === 'taken') table.setHint('Something is already there.');
        else { sfx('activity_tea_cup'); buzz(8); table.setHint(nextHint(), placeHow()); }
        paintSetting();
    }

    /** How to move a thing from the tray to the table, for the device in hand. */
    const placeHow = () => pick('Drag it from the tray onto its spot, or tap it and then tap the spot.', 'Drag it from the tray onto its spot, or click it and then click the spot.');
    function nextHint() {
        const sc = settingScore(setting);
        if (!sc.dish) return `Put your ${recipe.name} on the plate's spot in the middle.`;
        if (!sc.drink) return 'Pour a drink: put the water or the tea on the glass spot.';
        if (sc.extras < 3) return 'Lay the rest if you like (cutlery, napkin, candle), then press "Serve it".';
        return 'The table looks lovely. Press "Serve it".';
    }

    function paintSetting() {
        const onTable = new Map(Object.entries(setting.placed).map(([place, item]) => [item, place]));
        for (const [id, b] of trayItems) {
            const placed = onTable.has(id);
            b.classList.toggle('is-placed', placed);
            b.classList.toggle('is-picked', picked === id);
            b.disabled = stage !== 'set';
            b.setAttribute('aria-pressed', String(picked === id));
            b.setAttribute('aria-label', `${b.textContent}${placed ? ', on the table: tap to take it back' : ''}`);
        }
        for (const [placeId, b] of spots) {
            const item = setting.placed[placeId];
            b.replaceChildren(...(item ? [el('i', `fa-solid ${ITEMS.find(i => i.id === item).icon}`)] : []));
            b.classList.toggle('is-filled', Boolean(item));
            b.classList.toggle('is-target', Boolean(picked) && PLACES.find(p => p.id === placeId).takes.includes(picked));
            const place = PLACES.find(p => p.id === placeId);
            b.setAttribute('aria-label', `${place.label}${item ? `: ${ITEMS.find(i => i.id === item).label}` : ', empty'}`);
            b.disabled = stage !== 'set';
        }
        serveBtn.disabled = !settingScore(setting).dish;
        serveBtn.hidden = stage !== 'set';
        finishBtn.hidden = stage !== 'served';
    }
    // A tap on something already on the table puts it back on the tray.
    for (const [id, b] of trayItems) b.addEventListener('dblclick', () => { if (stage === 'set') { takeBack(setting, id); paintSetting(); } });

    /* ------------------------------------------------------------------ the meal */

    const meters = el('div', 'snpc-meal-meters');
    meters.hidden = true;
    const moodBox = el('div', 'snpc-meal-mood');
    const moodFace = el('i', 'fa-solid fa-face-smile');
    const moodTrack = el('div', 'snpc-meal-track');
    const moodFill = el('div', 'snpc-meal-fill is-mood');
    moodTrack.append(moodFill);
    const moodText = el('small', '', '');
    moodBox.append(moodFace, moodTrack, moodText);
    const glassBox = el('div', 'snpc-meal-glass');
    const glassBtn = el('button', 'snpc-act-btn', '');
    glassBtn.type = 'button';
    glassBtn.append(el('i', 'fa-solid fa-jug-detergent'), document.createTextNode(' Top up the glass'));
    const glassTrack = el('div', 'snpc-meal-track is-glass');
    const glassFill = el('div', 'snpc-meal-fill is-glass');
    glassTrack.append(glassFill);
    glassBox.append(glassTrack, glassBtn);
    const plateText = el('small', 'snpc-act-note is-small', '');
    meters.append(moodBox, glassBox, plateText);
    table.slot.append(meters);
    glassBtn.addEventListener('click', () => {
        if (!meal || stage !== 'served') return;
        const out = refill(meal);
        sfx(out === 'spill' ? 'activity_mech_miss' : 'activity_potion_pour');
        buzz(out === 'spill' ? 35 : 10);
        table.setHint({ good: `${partner} smiles: just in time.`, spill: 'It was nearly full: a little spills.', late: `${partner} had been waiting with an empty glass.`, ok: 'Topped up.' }[out] || '');
        if (out === 'spill' || out === 'late') speak('moment', '', '', out === 'spill' ? 'the host overfilled the glass and it spilled' : 'the host finally refilled the empty glass');
        paintMeal();
    });

    function paintMeal() {
        if (!meal) return;
        moodFill.style.width = `${meal.mood}%`;
        const word = moodWord(meal.mood);
        moodText.textContent = `${partner} is ${word}`;
        const face = meal.mood >= 80 ? 'delighted' : meal.mood >= 62 ? 'pleased' : meal.mood >= 45 ? 'neutral' : meal.mood >= 30 ? 'uneasy' : 'displeased';
        moodFace.className = `fa-solid ${REACTION_ICON[face]}`;
        moodTrack.setAttribute('role', 'meter');
        moodTrack.setAttribute('aria-valuenow', String(Math.round(meal.mood)));
        moodTrack.setAttribute('aria-label', `Mood: ${word}`);
        glassFill.style.width = `${meal.glass * 100}%`;
        glassTrack.classList.toggle('is-low', meal.glass <= 0.35);
        glassTrack.setAttribute('aria-label', `Their glass is ${meal.glass <= 0 ? 'empty' : meal.glass <= 0.35 ? 'running low' : 'full enough'}`);
        plateText.textContent = meal.plate > 0 ? `${Math.round((1 - meal.plate) * 100)}% of the ${recipe.name} eaten` : 'The plates are empty.';
    }

    function frame(now) {
        if (stage !== 'served' || !meal || !table.el.isConnected || !win.isOpen()) { cancelAnimationFrame(raf); return; }
        const dt = Math.min(100, now - last);
        last = now;
        for (const e of stepMeal(meal, dt)) {
            if (e.type === 'low') table.setHint(`${partner}'s glass is running low.`);
            if (e.type === 'empty') { table.setHint(`${partner}'s glass is empty.`); speak('moment', '', '', `the guest's glass is empty`); }
            if (e.type === 'cooling') table.setHint(`${partner} glances at their empty glass.`);
            if (e.type === 'done') { paintMeal(); finish(); return; }
        }
        paintMeal();
        raf = requestAnimationFrame(frame);
    }

    function serve() {
        if (stage !== 'set' || !settingScore(setting).dish) return;
        stage = 'served';
        picked = '';
        const session = sessionNow();
        const reaction = offerReaction(session);
        meal = newMeal({ reaction, neat: settingScore(setting).neat, assist });
        table.setReaction(reaction);
        sfx(reaction === 'uneasy' || reaction === 'displeased' ? 'activity_tea_bad' : 'activity_tea_good');
        table.setHint(`${partner} tucks in. Talk with them, and keep their glass topped up.`, 'Type in the chat to talk. When the glass meter runs low, press "Top up the glass". Finish when you are both done.');
        tray.hidden = true;
        meters.hidden = false;
        paintSetting();
        paintMeal();
        if (!win.talk().length) win.addLine(partner, cannedReaction(reaction), 'bot');
        speak('moment', '', reaction, `${describeHost(session, { drinkWord: 'drink' })}. Their first reaction: ${reaction}.`);
        last = performance.now();
        raf = requestAnimationFrame(frame);
    }

    win.onSay((text, { regen = false } = {}) => {
        if (stage === 'done') return;
        if (stage === 'served' && !regen) { said += 1; if (meal) { talked(meal); paintMeal(); } }
        speak('chat', text);
    });

    function finish() {
        if (stage !== 'served') return;
        stage = 'done';
        cancelAnimationFrame(raf);
        const session = sessionNow();
        const bonus = moodBonus(meal?.mood ?? 50);
        const gradeNow = hostGradeOf(session.total + bonus);
        const base = hostRewards(session);
        const levelXp = Math.max(1, base.levelXp + bonus * 2);
        const learned = rememberTaste(partner, session.known) || [];
        sfx(gradeNow === 'poor' ? 'activity_tea_bad' : 'activity_tea_good');
        speak('end', '', gradeNow === 'poor' ? 'poor' : gradeNow);
        const lines = settleActivity({
            activityId: ctx.activityId || 'meal', label, partner,
            summary: `${label} with ${partner}: ${recipe.name}, ${GRADE_TEXT[gradeNow].toLowerCase()}; ${partner} ended the meal ${moodWord(meal?.mood ?? 50)}.`, lines: win.talk(),
            rewards: { grade: gradeNow, levelXp, restore: { hunger: gradedRestore(mealRestore({ drink: session.drink, food: recipe.name, recipes: preset.harvest?.recipes, defaults: preset.tea?.restore }), gradeNow) } },
        });
        const used = useOneUp(ctx.uses);   // the dish from the pack, once, now that it was eaten
        if (used) lines.push(used);
        const box = el('div', 'snpc-act-result');
        box.append(el('h3', '', `${GRADE_TEXT[gradeNow]} meal`));
        box.append(el('p', 'snpc-act-grade', `${GRADE_TEXT[gradeNow]}: ${recipe.name}${session.drink ? ` with ${session.drink.toLowerCase()}` : ''}${session.setting ? ', nicely laid' : ''}${session.talk ? ', and good company' : ''}`));
        const list = el('ul');
        list.append(el('li', '', `${partner} ended the meal ${moodWord(meal?.mood ?? 50)}${meal?.refills.good ? `, and you kept their glass topped up ${meal.refills.good} time${meal.refills.good === 1 ? '' : 's'}` : ''}.`));
        if (learned.length) list.append(el('li', '', `You learned: ${knownLine(learned)}.`));
        const before = (session.known || []).filter(k => !learned.some(l => l.cat === k.cat && String(l.value).toLowerCase() === String(k.value).toLowerCase()));
        if (before.length) list.append(el('li', '', `As you knew: ${knownLine(before)}.`));
        for (const l of lines) list.append(el('li', '', l));
        box.append(list);
        const row = el('div', 'snpc-act-row');
        const again = el('button', 'snpc-act-btn', ctx.again || 'Back to cooking');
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

    const serveBtn = table.button('Serve it', serve, { primary: true });
    const finishBtn = table.button('Finish', finish, { primary: true });
    paintSetting();
    table.setHint(nextHint(), placeHow());
    sfx('activity_tea_cup');
    startMusic(preset.tea?.music);
    speak('start');
    return { setting, meal: () => meal };
}
