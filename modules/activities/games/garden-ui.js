import { assistOn, touchDevice } from '../../../src/touch-ease.js';
import { plantSeed, tendPlot, harvestPlot, plotState, plotText, gardenRewards, MAX_PLOTS } from '../../../src/activity-harvest-core.js';
import {
    plotNeed, companionsOf, companionText, newBed, stepBed, touchCell, finishBed, bedResult, bedView, describeBed, cellAt,
    BED_COLS, BED_ROWS, NEED_TEXT, NEED_ICON, GARDEN_COLS,
} from '../../../src/activity-garden-bed-core.js';
import { term } from '../../../src/activity-terms.js';
import { settleActivity, sfx, activitySettings, availableSeeds, gardenState, saveGarden, giveItemsNow, takeItemNow, currentDay } from '../activities-runtime.js';
import { talker, resultCard } from './harvest-ui.js';

/**
 * The garden (fork): six beds in a 3 by 2 layout that grow by being tended on different days. The rules of growing are in
 * src/activity-harvest-core.js and the rules of a tending session in src/activity-garden-bed-core.js.
 *
 * Tending a plot is hands on: its bed of soil cells opens, and for a few seconds the player waters the dry cells with the can (hold it
 * over them), and with their hands pulls weeds, shoos pests, snips brown leaves and sweeps off fallen leaves. Each plot has a need of
 * its own each day (water, sun or pruning) shown on its card, and its neighbours help it or crowd it. Meeting the need and a helpful
 * neighbour add care, and care gives a bigger harvest.
 *
 * Controls: a pointer (finger or mouse) on the bed; on a keyboard the arrow keys move a cursor, Space waters or acts (hold it with
 * the can), 1 and 2 (or Q) pick the can or the hands, and Enter finishes. State is saved as you go, so closing loses nothing.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const QUALITY_TEXT = { perfect: 'Perfect care!', good: 'Well tended.', miss: 'A rushed job.' };
const typing = (t) => { const tag = (t?.tagName || '').toLowerCase(); return tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable === true; };
const buzz = (ms) => { try { if (touchDevice()) navigator.vibrate?.(ms); } catch { /* no vibration */ } };

/**
 * @param {object} win
 * @param {{ partner: string, label: string, preset: object, onLeave: () => void, rng?: () => number }} ctx
 * @returns {{ session: () => object | null }} the bed being tended now, for the screen's own tests
 */
export function runGarden(win, ctx) {
    const { partner, label, preset, onLeave } = ctx;
    const rng = ctx.rng || Math.random;
    const gardenPlace = term(preset, 'gardenPlace');
    const assist = assistOn(activitySettings());
    const day = currentDay();
    let garden = gardenState();
    const acts = [];
    const harvested = [];
    let planting = -1;            // the empty bed being planted
    let session = null;           // the bed being tended: { plot, bed, ... }
    let finished = false;
    const wrap = el('div', 'snpc-act-garden');
    const alive = () => win.isOpen() && !finished && wrap.isConnected;

    win.resetTalk();
    win.setView('play');
    win.setTitle(label, 'fa-seedling');
    win.setHelp([
        { title: 'The goal', text: 'Grow food and flowers. Plant a seed, then tend it on different days until it is ready to harvest.' },
        { title: 'Planting', text: `Choose "Plant something" on an empty bed and pick a seed. A free bag of seeds is always on hand; other seeds come from your pack and are used up. ${gardenPlace[0].toUpperCase()}${gardenPlace.slice(1)} has room for ${MAX_PLOTS} plots.` },
        { title: 'Tending', text: 'Press Tend on a plot and its bed opens for a few seconds. Hold the watering can over dry (pale) soil until it darkens, but not so long that it floods. With your hands, tap weeds to pull them, tap pests to shoo them, tap brown leaves to snip them (leave the green ones), and sweep fallen leaves off. A plot counts a day of growth once per story day, and the day you plant it does not count.' },
        { title: 'What each plant needs', text: 'Each plot has a need of its own today, shown on its card: water, sun (sweep off the fallen leaves that shade it) or pruning. Meeting the need counts as extra care.' },
        { title: 'Neighbours', text: 'A vegetable next to a flower or herb is helped: fewer pests and extra care. Two beds of the same plant side by side are crowded, and pests like that.' },
        { title: 'Keyboard', text: 'The arrow keys move the cursor on the bed. Space waters (hold it) or uses your hands. 1 picks the can, 2 your hands, Q switches. Enter finishes tending.' },
        { title: 'Harvest', text: 'When a plot says it is ready, press Harvest. Well cared for plots give more. The produce goes in your pack: vegetables to cook with, flowers for gifts.' },
        { title: 'Finishing', text: 'Press Finish when you are done. Your garden is saved as you go, so nothing is lost if you close the window. A partner helps and chats; alone, you just work.' },
    ]);

    const note = el('p', 'snpc-act-note', 'Tend each plot once a day. The day you plant does not count toward growth.');
    const grid = el('div', 'snpc-act-plots snpc-garden-beds');
    grid.style.setProperty('--cols', String(GARDEN_COLS));
    const panel = el('div', 'snpc-garden-panel');
    panel.hidden = true;
    const status = el('div', 'snpc-act-status');
    status.setAttribute('aria-live', 'polite');
    const row = el('div', 'snpc-act-row');
    const done = el('button', 'snpc-act-btn', 'Finish');
    done.type = 'button';
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', () => { stopSession(); finished = true; onLeave(); });
    row.append(done, back);
    wrap.append(note, grid, panel, status, row);
    win.main.replaceChildren(wrap);

    const speak = talker(win, partner, label, () => (session ? describeBed(session.bed, session.plot.produce) : `${garden.plots.length} plots, ${acts.length} things done this visit`));
    win.onSay((text) => { speak('chat', text); });

    const save = (g) => { garden = g; saveGarden(g); };

    /* ------------------------------------------------------------------ a tending session */

    function startSession(plot) {
        if (session || !alive()) return;
        const need = plotNeed(plot, day);
        const near = companionsOf(garden, plot);
        const bed = newBed({ need, difficulty: activitySettings().difficulty, assist, helped: near.helped.length > 0, crowded: near.crowded.length > 0 }, rng);
        session = { plot, bed, need, near, tool: need === 'water' ? 'can' : 'hand', cursor: 7, held: false, pointerHeld: false, pointerCell: -1, touched: [], raf: 0, last: performance.now(), cleanups: [] };
        sfx('activity_garden_dig');
        drawPanel();
        grid.hidden = true;
        row.hidden = true;
        panel.hidden = false;
        status.textContent = `${plot.produce} is ${NEED_TEXT[need]}.`;
        speak('moment', '', '', `tending the ${plot.produce}, which is ${NEED_TEXT[need].split(':')[0]} today`);
        session.raf = requestAnimationFrame(frame);
    }

    function stopSession() {
        if (!session) return;
        cancelAnimationFrame(session.raf);
        while (session.cleanups.length) { try { session.cleanups.pop()(); } catch { /* gone */ } }
    }

    /** Builds the session panel once: the need, the tools, the bed of cells, a timer and Done. Only styles change after this. */
    function drawPanel() {
        const s = session;
        panel.replaceChildren();
        const head = el('div', 'snpc-garden-need');
        head.append(el('i', `fa-solid ${NEED_ICON[s.need]}`), el('strong', '', s.plot.produce), el('span', '', ` is ${NEED_TEXT[s.need]}.`));
        const near = companionText(s.near);
        if (near) head.append(el('small', 'snpc-act-note is-small', ` ${near[0].toUpperCase()}${near.slice(1)}.`));
        const tools = el('div', 'snpc-garden-tools');
        tools.setAttribute('role', 'radiogroup');
        tools.setAttribute('aria-label', 'Tool');
        const can = el('button', 'snpc-act-btn snpc-garden-tool', '');
        can.append(el('i', 'fa-solid fa-droplet'), document.createTextNode(' Watering can'));
        const hand = el('button', 'snpc-act-btn snpc-garden-tool', '');
        hand.append(el('i', 'fa-solid fa-hand'), document.createTextNode(' Hands'));
        for (const [b, tool] of [[can, 'can'], [hand, 'hand']]) {
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.addEventListener('click', () => { s.tool = tool; paint(); });
            tools.append(b);
        }
        const bedEl = el('div', 'snpc-garden-bed');
        bedEl.style.setProperty('--cols', String(BED_COLS));
        bedEl.style.setProperty('--rows', String(BED_ROWS));
        bedEl.setAttribute('role', 'grid');
        bedEl.setAttribute('aria-label', 'The bed. Arrow keys move the cursor, Space waters or uses your hands.');
        bedEl.tabIndex = 0;
        const cells = [];
        for (let i = 0; i < BED_COLS * BED_ROWS; i++) {
            const c = el('div', 'snpc-garden-cell');
            c.dataset.cell = String(i);
            const thing = el('i', 'snpc-garden-thing');
            c.append(thing);
            bedEl.append(c);
            cells.push({ c, thing });
        }
        const timer = el('div', 'snpc-drill-timer snpc-garden-timer');
        const timerFill = el('div', 'snpc-drill-timerfill');
        timer.append(timerFill);
        const todo = el('small', 'snpc-act-note is-small snpc-garden-todo');
        const end = el('button', 'snpc-act-btn', 'Done tending');
        end.type = 'button';
        end.addEventListener('click', () => { finishBed(s.bed); endSession(); });
        panel.append(head, tools, bedEl, timer, todo, end);
        s.ui = { can, hand, bedEl, cells, timerFill, todo };

        // The pointer: where it is on the bed decides the cell; the can waters while it is held, the hands touch every cell they pass.
        const cellOf = (e) => {
            const r = bedEl.getBoundingClientRect();
            return cellAt((e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
        };
        bedEl.addEventListener('pointerdown', (e) => {
            if (!alive() || s.bed.over) return;
            e.preventDefault();
            try { bedEl.setPointerCapture(e.pointerId); } catch { /* fine */ }
            s.pointerHeld = true;
            s.pointerCell = cellOf(e);
            if (s.tool === 'hand' && s.pointerCell >= 0) s.touched.push(s.pointerCell);
        });
        bedEl.addEventListener('pointermove', (e) => {
            if (!s.pointerHeld) return;
            const cell = cellOf(e);
            if (cell !== s.pointerCell && s.tool === 'hand' && cell >= 0) s.touched.push(cell);
            s.pointerCell = cell;
        });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) bedEl.addEventListener(ev, () => { s.pointerHeld = false; });

        // Keys: heard on the page while this bed is on screen, and let go when it ends.
        const onKey = (e) => {
            if (!panel.isConnected || !session || session !== s) { removeKeys(); return; }
            if (!win.isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
            const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -BED_COLS, ArrowDown: BED_COLS }[e.code];
            if (move !== undefined && e.type === 'keydown') {
                e.preventDefault();
                const next = s.cursor + move;
                const sameRow = Math.floor(next / BED_COLS) === Math.floor(s.cursor / BED_COLS);
                if (next >= 0 && next < BED_COLS * BED_ROWS && (Math.abs(move) === BED_COLS || sameRow)) s.cursor = next;
                if (s.held && s.tool === 'hand') s.touched.push(s.cursor);
                paint();
                return;
            }
            if (e.code === 'Space') {
                e.preventDefault();
                if (e.type === 'keydown' && !e.repeat) { s.held = true; if (s.tool === 'hand') s.touched.push(s.cursor); }
                if (e.type === 'keyup') s.held = false;
                return;
            }
            if (e.type !== 'keydown' || e.repeat) return;
            if (e.code === 'Digit1') { s.tool = 'can'; paint(); } else if (e.code === 'Digit2') { s.tool = 'hand'; paint(); } else if (e.code === 'KeyQ') { s.tool = s.tool === 'can' ? 'hand' : 'can'; paint(); } else if (e.code === 'Enter' && e.target === document.body) { finishBed(s.bed); endSession(); }
        };
        const removeKeys = () => { document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); };
        document.addEventListener('keydown', onKey);
        document.addEventListener('keyup', onKey);
        s.cleanups.push(removeKeys);
        paint();
        setTimeout(() => { if (session === s && alive()) bedEl.focus({ preventScroll: true }); }, 0);
    }

    /** Updates the panel from the bed's state (no node is made or thrown away here). */
    function paint() {
        const s = session;
        if (!s?.ui) return;
        const v = bedView(s.bed);
        s.ui.can.classList.toggle('is-chosen', s.tool === 'can');
        s.ui.hand.classList.toggle('is-chosen', s.tool === 'hand');
        s.ui.can.setAttribute('aria-checked', String(s.tool === 'can'));
        s.ui.hand.setAttribute('aria-checked', String(s.tool === 'hand'));
        s.ui.bedEl.dataset.tool = s.tool;
        v.cells.forEach((cell, i) => {
            const { c, thing } = s.ui.cells[i];
            c.className = `snpc-garden-cell is-${cell.soil}${i === s.cursor ? ' is-cursor' : ''}${s.pointerHeld && i === s.pointerCell ? ' is-under' : ''}`;
            const what = cell.pest ? 'pest' : cell.weed ? 'weed' : cell.leaf === 'brown' ? 'brown' : cell.leaf === 'green' ? 'green' : cell.debris ? 'debris' : '';
            thing.className = `snpc-garden-thing fa-solid ${{ pest: 'fa-bug', weed: 'fa-spa', brown: 'fa-leaf', green: 'fa-leaf', debris: 'fa-wind' }[what] || ''} is-${what || 'none'}`;
            c.setAttribute('aria-label', `${cell.soil} soil${what ? `, ${{ pest: 'a pest', weed: 'a weed', brown: 'a brown leaf', green: 'a green leaf', debris: 'fallen leaves' }[what]}` : ''}`);
        });
        s.ui.timerFill.style.width = `${v.left * 100}%`;
        const t = v.todo;
        const bits = [t.dry && `${t.dry} dry`, t.weeds && `${t.weeds} weed${t.weeds === 1 ? '' : 's'}`, t.pests && `${t.pests} pest${t.pests === 1 ? '' : 's'}`, t.brown && `${t.brown} brown leaf${t.brown === 1 ? '' : 'ves'}`, t.debris && `${t.debris} patch${t.debris === 1 ? '' : 'es'} of fallen leaves`].filter(Boolean);
        s.ui.todo.textContent = bits.length ? `Still to do: ${bits.join(', ')}.` : 'All done here.';
    }

    function frame(now) {
        const s = session;
        if (!s) return;
        if (!alive()) { stopSession(); return; }
        const dt = Math.min(100, now - s.last);
        s.last = now;
        const pointerCell = s.pointerHeld ? s.pointerCell : -1;
        const input = { tool: s.tool, cell: pointerCell >= 0 ? pointerCell : s.cursor, held: s.pointerHeld || (s.held && s.tool === 'can'), touched: s.touched.splice(0) };
        const events = stepBed(s.bed, dt, input, rng);
        for (const e of events) {
            if (e.type === 'pull' || e.type === 'snip' || e.type === 'shoo' || e.type === 'sweep') { sfx('activity_garden_dig'); buzz(10); }
            else if (e.type === 'cut-green') { status.textContent = 'Oops, that was a green leaf.'; sfx('activity_mech_miss'); buzz(40); }
            else if (e.type === 'flood') { status.textContent = 'Too much water: that patch is flooded.'; buzz(30); }
            else if (e.type === 'damp') sfx('activity_garden_water');
            else if (e.type === 'bite') status.textContent = 'A pest is nibbling the leaves!';
        }
        paint();
        if (s.bed.over) { endSession(); return; }
        s.raf = requestAnimationFrame(frame);
    }

    function endSession() {
        const s = session;
        if (!s) return;
        stopSession();
        session = null;
        const r = bedResult(s.bed);
        const bonus = (r.needMet ? 1 : 0) + (s.near.helped.length ? 1 : 0);
        const res = tendPlot(garden, s.plot.id, day, r.quality, { bonus });
        panel.hidden = true;
        panel.replaceChildren();
        grid.hidden = false;
        row.hidden = false;
        if (res.ok && res.counted) {
            save(res.garden);
            acts.push({ quality: r.quality });
            sfx('activity_garden_water');
            status.textContent = `${s.plot.produce}: ${QUALITY_TEXT[r.quality]}${r.needMet ? ` Its need for ${s.need === 'prune' ? 'pruning' : s.need} was met.` : ''}${s.near.helped.length ? ' Its neighbour helped.' : ''}${res.grew === false ? ' It was only just planted, so it starts growing tomorrow.' : ''}${res.ready ? ' It is ready to harvest!' : ''}`;
            speak('moment', '', '', `the ${s.plot.produce} was just tended ${{ perfect: 'beautifully', good: 'well', miss: 'in a hurry' }[r.quality]}${res.ready ? ' and is now ready to harvest' : ''}`);
        } else status.textContent = res.reason || 'Nothing happened.';
        render();
    }

    /* ------------------------------------------------------------------ the beds */

    function harvest(plot) {
        const res = harvestPlot(garden, plot.id);
        if (!res.ok) { status.textContent = res.reason; return; }
        save(res.garden);
        giveItemsNow([res.item]);
        harvested.push(res.item);
        speak('moment', '', '', `${res.qty} ${res.item.name} were just harvested`);
        acts.push({ quality: 'good' });
        sfx('activity_garden_harvest');
        status.textContent = `Harvested ${res.qty} x ${res.item.name} (${res.item.note}).`;
        render();
    }

    function plant(entry, bed) {
        const res = plantSeed(garden, entry.seed, day, bed);
        if (!res.ok) { status.textContent = res.reason; return; }
        if (entry.qty !== null) takeItemNow(entry.seed.name, 1);
        save(res.garden);
        speak('moment', '', '', `${entry.seed.name} were just planted`);
        acts.push({ quality: 'good' });
        planting = -1;
        sfx('activity_garden_dig');
        const near = companionText(companionsOf(res.garden, res.plot));
        status.textContent = `Planted ${entry.seed.name}. It needs ${entry.seed.needs} day${entry.seed.needs === 1 ? '' : 's'} of tending.${near ? ` It is ${near}.` : ''}`;
        render();
    }

    /** Draws the six beds whole (a cheap list of cards, drawn again after every change so nothing stale is left on screen). */
    function render() {
        grid.replaceChildren();
        const byBed = new Map(garden.plots.map(p => [p.bed, p]));
        for (let b = 0; b < MAX_PLOTS; b++) {
            const plot = byBed.get(b);
            if (plot) {
                const st = plotState(plot, day);
                const need = plotNeed(plot, day);
                const card = el('div', `snpc-act-plot${st.ready ? ' is-ready' : ''}`);
                card.dataset.bed = String(b);
                card.append(el('i', `fa-solid ${st.ready ? 'fa-basket-shopping' : 'fa-seedling'}`), el('strong', '', plot.produce), el('small', '', plotText(plot, day)));
                const near = companionText(companionsOf(garden, plot));
                if (!st.ready && !st.tendedToday) {
                    const needLine = el('small', 'snpc-garden-needline');
                    needLine.append(el('i', `fa-solid ${NEED_ICON[need]}`), document.createTextNode(` Today: ${NEED_TEXT[need].split(':')[0]}`));
                    card.append(needLine);
                }
                if (near) card.append(el('small', 'snpc-garden-near', near[0].toUpperCase() + near.slice(1)));
                if (st.ready) {
                    const btn = el('button', 'snpc-act-btn', 'Harvest');
                    btn.type = 'button';
                    btn.addEventListener('click', () => harvest(plot));
                    card.append(btn);
                } else if (st.tendedToday) {
                    card.append(el('small', 'snpc-act-plot-done', 'Tended today'));
                } else {
                    const btn = el('button', 'snpc-act-btn', 'Tend');
                    btn.type = 'button';
                    btn.addEventListener('click', () => startSession(plot));
                    card.append(btn);
                }
                grid.append(card);
                continue;
            }
            const empty = el('div', 'snpc-act-plot is-empty');
            empty.dataset.bed = String(b);
            empty.append(el('i', 'fa-solid fa-plus'), el('strong', '', 'Empty bed'));
            if (planting === b) {
                const seeds = availableSeeds(preset);
                if (!seeds.length) empty.append(el('small', '', 'No seeds in your pack.'));
                for (const entry of seeds) {
                    const btn = el('button', 'snpc-act-btn is-quiet', `${entry.seed.name}${entry.qty === null ? ' (free)' : ` (x${entry.qty})`}, ${entry.seed.needs} day${entry.seed.needs === 1 ? '' : 's'}`);
                    btn.type = 'button';
                    btn.addEventListener('click', () => plant(entry, b));
                    empty.append(btn);
                }
                const cancel = el('button', 'snpc-act-btn is-quiet', 'Cancel');
                cancel.type = 'button';
                cancel.addEventListener('click', () => { planting = -1; render(); });
                empty.append(cancel);
            } else {
                const btn = el('button', 'snpc-act-btn', 'Plant something');
                btn.type = 'button';
                btn.addEventListener('click', () => { planting = b; render(); });
                empty.append(btn);
            }
            grid.append(empty);
        }
    }

    done.addEventListener('click', () => {
        if (!alive() || session) return;
        finished = true;
        if (!acts.length) { onLeave(); return; }
        const rewards = gardenRewards(acts, []);
        speak('end', '', rewards.grade);
        const lines = settleActivity({
            activityId: ctx.activityId || 'garden', label, partner, lines: win.talk(),
            summary: `${label}${partner ? ` with ${partner}` : ' alone'}: ${acts.length} things done, ${harvested.length} harvested.`,
            rewards: { grade: rewards.grade, levelXp: rewards.levelXp },
        });
        for (const it of harvested) lines.unshift(`You harvested ${it.qty} x ${it.name} (${it.note}).`);
        resultCard({ title: 'A good day in the garden', grade: rewards.grade, extra: `${acts.length} thing${acts.length === 1 ? '' : 's'} done`, lines, onLeave, win });
    });

    render();
    speak('start');
    return { session: () => session, touch: (cell) => session && touchCell(session.bed, cell) };
}
