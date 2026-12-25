import { attachPages } from '../../../src/fit-screen.js';
import { withAction } from '../../../src/action-button.js';
import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import {
    MAX_PLOTS, STREAK, DAMP, plantSeed, harvestPlot, isReady, isDue, plotText, growthOf, companionsOf, companionText, laterText, newVisit, addPot, startVisit, stepVisit, endVisit, settleVisit,
    potOf, jobsOf, clearJob, shooBee, waterPot, gardenRewards, describeGarden, normalizeGarden,
} from '../../../src/activity-garden-core.js';
import { term } from '../../../src/activity-terms.js';
import { readWalkPictures, scenePicture, calm } from '../../../src/mission-walk.js';
import { activeCombatType } from '../../../src/combat-access.js';
import { settleActivity, sfx, activitySettings, availableSeeds, gardenState, saveGarden, giveItemsNow, takeItemNow, currentDay } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';
import { guideBox, pick } from './guide.js';
import { whenGone } from './gone.js';
import { createGardenPainter, gardenOf, colsOf, bedAt, weedAt, bugAt, deadAt, beeAt } from './garden-draw.js';

/**
 * The garden (fork): six beds that you look after by hand. There are no tools to choose: holding on a plant waters it, weeds are pulled
 * up, beetles and brown leaves are tapped. A visit cares for every plant that wants it, then they rest until later (the next story day or
 * three hours). Three good visits in a row and a plant can be pulled up. The rules are in src/activity-garden-core.js; the garden is
 * saved in the chat as you go, so closing the window loses nothing but an unfinished visit.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* fine */ } };
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Space: 'act' };
const near = (q, x, y, r) => Math.hypot(q.x - x, q.y - y) < r;
const plants = (n) => `${n} plant${n === 1 ? '' : 's'}`;

/** @param {object} win @param {{ partner: string, activityId?: string, label: string, preset: object, onLeave: () => void, rng?: () => number, nowMs?: () => number }} ctx */
export function runGarden(win, ctx) {
    const { partner, label, preset, onLeave } = ctx;
    const rng = ctx.rng || Math.random; const nowMs = ctx.nowMs || Date.now;
    const place = term(preset, 'gardenPlace');
    const s = activitySettings();
    const day = currentDay();
    let garden = normalizeGarden(gardenState());
    let visit = null; let growing = null; let hold = null; let watering = false; let choosing = false; let finished = false; let painter = null; let raf = 0; let last = 0; let sinceDrip = 0;
    let sel = 0; let keys = false; const jump = Array(MAX_PLOTS).fill(0);
    const acts = []; const harvested = [];
    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-seedling');
    win.setHelp([
        { title: 'The goal', text: `Keep each plant happy ${STREAK} visits in a row, then pull it up. The hearts under a plant are its streak.` },
        { title: 'Planting', text: `Choose an empty bed and pick a seed. A free bag of seeds is always on hand; other seeds come from your pack and are used up. ${place[0].toUpperCase()}${place.slice(1)} has room for ${MAX_PLOTS} plants.` },
        { title: 'Caring', text: 'Press Care and the clock starts. Hold on a plant to water it and stop in the green part of its bar. Pull weeds up (or tap them twice). Tap beetles and brown leaves. Leave the bee alone: it helps.' },
        { title: 'Coming back', text: 'After a visit the plants rest. They want care again on the next day of your story, or after three hours, whichever comes first.' },
        { title: 'The streak', text: 'A plant that is not happy when a visit ends loses its streak and starts again. It does not shrink. One that never lost it is golden and gives two more.' },
        { title: 'Neighbours', text: 'Food next to a flower or herb gets fewer beetles. Two of the same plant side by side get more.' },
        { title: 'Keyboard', text: 'The arrow keys choose a bed. Space does what it needs: pull, shoo, snip, plant or harvest; hold Space to water.' },
    ]);
    const speak = talker(win, partner, label, () => describeGarden(garden, visit, day, nowMs()));
    win.onSay((text) => { speak('chat', text); });

    const wrap = el('div', 'snpc-act-flight snpc-act-garden');
    const guide = guideBox({ steps: ['Plant', 'Care', 'Come back later', 'Harvest'] });
    const root = el('div', 'snpc-fly snpc-garden');
    root.tabIndex = 0; root.setAttribute('role', 'application'); root.dataset.action = 'Space'; root.setAttribute('aria-label', withAction('The garden. Arrow keys choose a bed, Space cares for it; hold Space to water.'));
    const canvas = el('canvas', 'snpc-fly-view'); canvas.setAttribute('aria-hidden', 'true');
    const count = el('div', 'snpc-fly-count'); const clock = el('div', 'snpc-fly-time');
    root.append(canvas, count, clock);
    const status = el('div', 'snpc-act-status'); status.setAttribute('aria-live', 'polite');
    const seeds = el('div', 'snpc-garden-seeds'); const list = el('ul', 'snpc-garden-list');
    const row = el('div', 'snpc-act-row');
    const button = (text, cls, on) => { const b = el('button', `snpc-act-btn${cls}`, text); b.type = 'button'; b.addEventListener('click', on); return b; };
    const care = button('Care', '', () => begin()); const stopCare = button('Done', '', () => { if (visit) { endVisit(visit); closeVisit(); } });
    const pullAll = button('Harvest', '', () => { const p = garden.plots.find(isReady); if (p) harvest(p); });
    const done = button('Finish', ' is-quiet', () => finish()); const back = button('Back', ' is-quiet', () => { finished = true; stop(); onLeave(); });
    row.append(care, stopCare, pullAll, done, back);
    wrap.append(guide.el, root, status, row, seeds, list);
    win.main.replaceChildren(wrap);
    attachPages(seeds, { key: () => `${choosing}:${sel}` });
    whenGone(wrap, () => { finished = true; stop(); });
    const alive = () => !finished && win.isOpen() && wrap.isConnected;
    const caring = () => Boolean(visit?.started && !visit.over);

    /* ---- places */
    const dims = () => { const r = root.getBoundingClientRect(); return [r.width || 1, r.height || 1]; };
    const spot = (bed) => bedAt(bed, ...dims());
    const plotIn = (bed) => garden.plots.find(p => p.bed === bed);
    const bedUnder = (x, y) => Array.from({ length: MAX_PLOTS }, (_, b) => b).find(b => { const a = spot(b); return Math.abs(x - a.x) < a.s * 1.15 && y > a.y - a.s * 1.9 && y < a.y + a.s * 0.75; }) ?? -1;
    const pop = (bed, text, c) => { const a = spot(bed); painter?.pop(a.x, a.y - a.s * 1.4, text, c); };

    /* ---- what the hands do */
    function clear(pot, kind, k, by = '') {
        const a = spot(pot.bed); const thing = pot[kind][k];
        if (!by && !clearJob(visit, pot, kind, k)) return;
        const grow = growthOf(plotIn(pot.bed));
        if (thing) { const q = kind === 'weeds' ? weedAt(a, thing) : kind === 'bugs' ? bugAt(a, thing, grow) : deadAt(a, thing, grow); painter?.bits(q.x, q.y, kind === 'weeds' ? painter.soil : kind === 'bugs' ? '#2c3a2a' : '#b98a3e'); }
        sfx('activity_garden_dig'); if (!by) buzz(14);
    }
    /** What is under the finger: a beetle, a brown leaf, a weed or the bee. */
    function touch(x, y, start, e) {
        for (const pot of visit.pots) {
            const a = spot(pot.bed); const r = Math.max(20, a.s * 0.24); const grow = growthOf(plotIn(pot.bed));
            for (const [k, b] of pot.bugs.entries()) if (near(bugAt(a, b, grow), x, y, r * 1.15)) { clear(pot, 'bugs', k); return true; }
            for (const [k, d] of pot.dead.entries()) if (near(deadAt(a, d, grow), x, y, r)) { clear(pot, 'dead', k); return true; }
            if (start) for (const w of pot.weeds) if (near(weedAt(a, w), x, y - 6, r * 1.2)) { hold = { kind: 'weed', id: e.pointerId, pot, w, y0: y, x, y }; return true; }
            if (start && pot.bee && near(beeAt(a, pot.bee, grow), x, y, r * 0.8)) { shooBee(pot); pop(pot.bed, 'Poor bee!', '#ffb8a8'); sfx('activity_mech_miss'); return true; }
        }
        return false;
    }
    const at = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    root.addEventListener('pointerdown', (e) => {
        if (e.button > 0 || hold || growing || !alive()) return;
        e.preventDefault(); root.focus({ preventScroll: true }); keys = false;
        try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
        const [x, y] = at(e);
        if (caring()) { if (touch(x, y, true, e)) { hold ||= { kind: 'swipe', id: e.pointerId, x, y }; } else hold = { kind: 'water', id: e.pointerId, t: 0, x, y }; return; }
        const bed = bedUnder(x, y);
        if (bed < 0) return;
        sel = bed;
        const plot = plotIn(bed);
        if (plot && isReady(plot)) hold = { kind: 'pull', id: e.pointerId, plot, y0: y, x, y };
        else if (!plot) { choosing = true; render(); } else say(`${plot.produce}: ${plotText(plot, day, nowMs())}.`);
    });
    root.addEventListener('pointermove', (e) => {
        if (hold?.id !== e.pointerId) return;
        [hold.x, hold.y] = at(e); const up = hold.y0 - hold.y;
        if (hold.kind === 'weed') { hold.w.pull = Math.min(1, Math.max(0, up / 46)); if (up > 46) { const { pot, w, x, y } = hold; hold = { kind: 'swipe', id: e.pointerId, x, y }; clear(pot, 'weeds', pot.weeds.indexOf(w)); } }
        else if (hold.kind === 'pull') { if (up > 60) { const { plot } = hold; hold = null; harvest(plot); } }
        else if (caring() && (hold.kind === 'swipe' || hold.t < 0.12)) touch(hold.x, hold.y, false, e);
    });
    const letGo = (e) => {
        if (hold?.id !== e.pointerId) return;
        const h = hold; hold = null;
        if (h.kind === 'weed') { h.w.pull = 0; h.w.taps += 1; const k = h.pot.weeds.indexOf(h.w); if (h.w.taps >= 2 && k >= 0) clear(h.pot, 'weeds', k); else if (k >= 0) say('Pull it upward, or tap it twice.'); }
        if (h.kind === 'pull') { h.plot.taps = (h.plot.taps || 0) + 1; if (h.plot.taps >= 2) harvest(h.plot); else say('Pull it upward, or tap it once more.'); }
    };
    root.addEventListener('pointerup', letGo);
    for (const ev of ['pointercancel', 'lostpointercapture']) root.addEventListener(ev, (e) => { if (hold?.id === e.pointerId) { if (hold.w) hold.w.pull = 0; hold = null; } });
    root.addEventListener('contextmenu', e => e.preventDefault());
    const onKey = (e) => {
        const k = KEYS[e.code];
        if (!wrap.isConnected) { stop(); return; }
        if (!k || !alive() || growing || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || (e.target?.closest?.('button') && !root.contains(e.target))) return;
        e.preventDefault(); keys = true;
        const c = colsOf(...dims());
        if (k !== 'act') { const n = sel + { left: -1, right: 1, up: -c, down: c }[k]; if (n >= 0 && n < MAX_PLOTS) sel = n; watering = false; const p = plotIn(sel); if (!caring()) say(p ? `${p.produce}: ${plotText(p, day, nowMs())}.` : `Bed ${sel + 1} is empty.`); return; }
        if (e.repeat) return;
        const plot = plotIn(sel);
        if (caring()) { const pot = plot && potOf(visit, plot.id); if (!pot) return; const kind = ['weeds', 'bugs', 'dead'].find(x => pot[x].length); if (kind) clear(pot, kind, 0); else watering = true; return; }
        if (!plot) { choosing = true; render(); seeds.querySelector('button')?.focus(); } else if (isReady(plot)) harvest(plot); else if (visit.pots.length) begin();
    };
    const onKeyUp = (e) => { if (e.code === 'Space') watering = false; };
    const onBlur = () => { watering = false; hold = null; };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);

    /* ---- the garden */
    const say = (text) => { if (status.textContent !== text) status.textContent = text; };
    const save = (g) => { garden = g; saveGarden(g); };
    function readyVisit() { visit = newVisit(garden, { day, nowMs: nowMs(), difficulty: s.difficulty, assist: assistOn(s), helper: Boolean(partner), rng }); }
    function begin() {
        if (!alive() || caring() || growing || !visit.pots.length) return;
        choosing = false; startVisit(visit); hold = null;
        const first = visit.pots.reduce((a, p) => (p.bed < a ? p.bed : a), MAX_PLOTS); if (!potOf(visit, plotIn(sel)?.id)) sel = first;
        say(`${plants(visit.pots.length)} to care for. Dry ones droop.`);
        render(); root.focus({ preventScroll: true });
    }
    /** The visit is over: the streaks change and the plants grow while the light goes and comes back. */
    function closeVisit() {
        const from = Object.fromEntries(garden.plots.map(p => [p.id, growthOf(p)]));
        const out = settleVisit(garden, visit, { day, nowMs: nowMs() });
        save(out.garden);
        for (const p of out.happy) acts.push(1);
        for (const p of out.unhappy) acts.push(0);
        hold = null; watering = false; growing = { t: 0, from }; visit = { pots: [], started: false };
        sfx(out.unhappy.length ? 'activity_mech_good' : 'activity_mech_perfect');
        const names = (l) => l.map(p => p.produce).join(', ');
        const rest = garden.plots.find(p => !isReady(p));
        say(`${out.happy.length} of ${out.happy.length + out.unhappy.length} are happy.${out.lost.length ? ` Streak lost: ${names(out.lost)}.` : ''}${out.ready.length ? ` Ready to harvest: ${names(out.ready)}!` : ''}${rest ? ` They want care again ${laterText({ last: { at: nowMs() } }, nowMs())}.` : ''}`);
        speak('moment', '', '', `the plants were just cared for: ${out.happy.length} happy${out.unhappy.length ? `, ${names(out.unhappy)} not` : ''}${out.ready.length ? `; ${names(out.ready)} can be harvested` : ''}`);
        render();
    }
    function harvest(plot) {
        const a = spot(plot.bed); const res = harvestPlot(garden, plot.id);
        if (!res.ok) { say(res.reason); return; }
        save(res.garden); giveItemsNow([res.item]); harvested.push(res.item); acts.push(res.quality === 'golden' ? 1 : 0.8);
        painter?.bits(a.x, a.y, painter.soil, 14); if (res.quality === 'golden') painter?.bits(a.x, a.y - a.s * 0.8, '#ffe27a', 18);
        painter?.pop(a.x, a.y - a.s * 1.2, `${res.quality === 'golden' ? 'Golden! ' : ''}${res.qty} x ${res.item.name}`, res.quality === 'golden' ? '#ffd65a' : '#fff');
        sfx('activity_garden_harvest'); buzz(30);
        say(`Harvested ${res.qty} x ${res.item.name} (${res.item.note}).`);
        speak('moment', '', '', `${res.qty} ${res.item.name} were just harvested`);
        render();
    }
    function plant(entry) {
        const res = plantSeed(garden, entry.seed, day, plotIn(sel) ? -1 : sel);
        if (!res.ok) { say(res.reason); return; }
        if (entry.qty !== null) takeItemNow(entry.seed.name, 1);
        save(res.garden); acts.push(0.7); addPot(visit, garden, res.plot);
        sfx('activity_garden_dig'); pop(res.plot.bed, 'Planted!');
        const next = companionText(companionsOf(garden, res.plot));
        say(`Planted ${entry.seed.name}.${next ? ` It is ${next}.` : ''}`);
        speak('moment', '', '', `${entry.seed.name} were just planted`);
        const free = Array.from({ length: MAX_PLOTS }, (_, b) => b).find(b => !plotIn(b));
        if (free === undefined) choosing = false; else sel = free;
        render();
    }
    /** The words and buttons round the picture. */
    function render() {
        const now = caring(); const due = visit.pots.length; const ready = garden.plots.filter(isReady); const room = garden.plots.length < MAX_PLOTS;
        care.hidden = now || !due || Boolean(growing); care.textContent = `Care for ${plants(due)}`;
        stopCare.hidden = !now; pullAll.hidden = now || !ready.length || Boolean(growing); pullAll.textContent = ready.length ? `Harvest the ${ready[0].produce}` : 'Harvest';
        done.hidden = back.hidden = now; done.classList.toggle('is-quiet', Boolean(due || ready.length));
        count.textContent = now ? '' : `${garden.plots.length} of ${MAX_PLOTS} beds`; if (!now) clock.textContent = '';
        list.replaceChildren(...(now ? [] : garden.plots.map(p => { const li = el('li', ''); li.append(el('strong', '', p.produce), ` ${'♥'.repeat(p.streak)}${'♡'.repeat(STREAK - p.streak)} ${plotText(p, day, nowMs())}`); return li; })));
        seeds.replaceChildren();
        if (choosing && !now && room) {
            const all = availableSeeds(preset);
            const ask = el('p', 'snpc-act-note', all.length ? `What to plant in bed ${sel + 1}?` : 'No seeds in your pack.');
            ask.dataset.fitKeep = '1';
            seeds.append(ask);
            for (const entry of all) seeds.append(button(`${entry.seed.name}${entry.qty === null ? ' (free)' : ` (x${entry.qty})`}`, ' is-quiet', () => plant(entry)));
            seeds.append(button('Close', ' is-quiet', () => { choosing = false; render(); }));
        }
        if (now) guide.set('Make every plant happy before the time is up.', { step: 1, how: pick('Hold on a plant to water it, and stop in the green. Pull weeds up. Tap beetles and brown leaves. Leave the bee alone.', 'Hold the mouse on a plant to water it, and stop in the green. Drag weeds up. Click beetles and brown leaves. Leave the bee alone. Or: arrow keys and Space.') });
        else if (choosing && room) guide.set('Pick a seed for this bed.', { step: 0, how: 'Free seeds are always there; others come from your pack.' });
        else if (growing) guide.set('The day goes by.', { step: 2, how: 'They are growing.' });
        else if (ready.length) guide.set(`The ${ready[0].produce} is ready. Pull it up!`, { step: 3, how: pick('Swipe it upward, or tap it twice. Or press Harvest.', 'Drag it upward, or press Harvest.') });
        else if (due) guide.set(`${plants(due)[0].toUpperCase()}${plants(due).slice(1)} want${due === 1 ? 's' : ''} care.`, { step: 1, how: `The clock starts when you press Care. ${STREAK} good visits in a row and it can be harvested.` });
        else if (!garden.plots.length) guide.set('Choose an empty bed and plant a seed.', { step: 0, how: pick('Tap a bed.', 'Click a bed, or choose one with the arrow keys and press Space.') });
        else guide.set('Everyone is cared for. Come back later.', { step: 2, how: `They want care again ${laterText(garden.plots.find(p => p.last) || {}, nowMs())}.${room ? ' There is still room to plant.' : ''}` });
    }

    /* ---- the clock */
    function frame(now) {
        if (!alive() && last) { if (!wrap.isConnected || finished) { stop(); return; } }
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
        if (alive() && !document.hidden) {
            let can = null;
            if (caring()) {
                let pot = null;
                if (hold?.kind === 'water') { hold.t += dt; if (hold.t > 0.12) { const b = bedUnder(hold.x, hold.y); pot = b >= 0 && plotIn(b) ? potOf(visit, plotIn(b).id) : null; can = { x: hold.x, y: hold.y, end: b >= 0 ? spot(b).y : hold.y + 60 }; } }
                else if (watering) { pot = plotIn(sel) && potOf(visit, plotIn(sel).id); const a = spot(sel); can = { x: a.x, y: a.y - a.s * 1.4, end: a.y }; }
                if (pot) { waterPot(visit, pot, dt); if ((sinceDrip -= dt) < 0) { sinceDrip = 0.5; sfx('activity_garden_water'); } }
                for (const e of stepVisit(visit, dt)) {
                    if (e.type === 'happy') { jump[e.pot.bed] = 1; pop(e.pot.bed, 'Happy!', '#ffd65a'); sfx('activity_mech_good'); buzz(20); }
                    else if (e.type === 'puddle') { pop(e.pot.bed, 'Too much!', '#ffb8a8'); say(`${e.pot.name} is standing in a puddle. Let it drain a little.`); sfx('activity_mech_miss'); }
                    else if (e.type === 'help') { pop(e.pot.bed, `${partner} helps`, '#b9e8ff'); clear(e.pot, e.kind, -1, 'partner'); }
                    else { closeVisit(); break; }
                }
                if (visit.started) { const text = `☀ ${Math.ceil(visit.left)}`; if (clock.textContent !== text) clock.textContent = text; clock.classList.toggle('is-low', visit.left < 8); const n = `${visit.pots.filter(p => p.done).length} of ${visit.pots.length} happy`; if (count.textContent !== n) count.textContent = n; }
            }
            if (growing && (growing.t += dt / (calm() ? 0.6 : 2.4)) >= 1) { growing = null; readyVisit(); render(); }
            for (let i = 0; i < MAX_PLOTS; i++) jump[i] = Math.max(0, jump[i] - dt * 1.6);
            painter?.draw({ dt, sel, keys, can, caring: caring(), night: growing?.t || 0, beds: Array.from({ length: MAX_PLOTS }, (_, b) => {
                const plot = plotIn(b); if (!plot) return null;
                const to = growthOf(plot); const from = growing?.from[plot.id] ?? to; const k = growing ? Math.min(1, Math.max(0, (growing.t - 0.2) / 0.6)) : 1;
                return { plot, pot: potOf(visit, plot.id), grow: from + (to - from) * k * k * (3 - 2 * k), jump: jump[b], lift: hold?.kind === 'pull' && hold.plot.id === plot.id ? Math.min(1, Math.max(0, (hold.y0 - hold.y) / 60)) : 0 };
            }) });
        }
        raf = requestAnimationFrame(frame);
    }
    function stop() {
        cancelAnimationFrame(raf); raf = 0;
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
        painter?.stop(); painter = null;
    }
    function finish() {
        if (!alive() || caring()) return;
        finished = true; stop();
        if (!acts.length) { onLeave(); return; }
        const rewards = gardenRewards(acts);
        speak('end', '', rewards.grade);
        const lines = settleActivity({
            activityId: ctx.activityId || 'garden', label, partner, lines: win.talk(),
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${plants(garden.plots.length)} growing${harvested.length ? `, harvested ${harvested.map(i => `${i.qty} x ${i.name}`).join(', ')}` : ''}.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp },
        });
        for (const it of harvested) lines.unshift(`You harvested ${it.qty} x ${it.name} (${it.note}).`);
        const next = garden.plots.find(p => !isReady(p) && !isDue(p, day, nowMs()));
        if (next) lines.push(`The plants want care again ${laterText(next, nowMs())}.`);
        resultCard({ title: 'A good day in the garden', grade: rewards.grade, extra: harvested.length ? `${harvested.length} harvested` : '', lines, onLeave, win });
    }

    readyVisit();
    if (!garden.plots.length) choosing = true;
    render();
    const world = activeCombatType()?.id || '';
    const show = (backdrop) => { if (alive() && !painter) painter = createGardenPainter(canvas, world, { backdrop: backdrop || '', calm: calm() }); };
    // The painted backdrop is optional, and the garden does not wait long for it.
    Promise.race([readWalkPictures().then(() => scenePicture(gardenOf(world).back)), new Promise(d => { setTimeout(() => d(''), 1200); })]).catch(() => '').then(show);
    raf = requestAnimationFrame(frame);
    speak('start');
    return { visit: () => visit, garden: () => garden, spot, jobs: jobsOf, damp: DAMP };
}
