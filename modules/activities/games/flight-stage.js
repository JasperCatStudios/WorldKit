import { WASD, withAction } from '../../../src/action-button.js';
import { stepFlight, targetOf, goalOf, ahead, LAPS } from '../../../src/activity-flight-core.js';
import { createFlightPainter } from './flight-draw.js';

/**
 * The screen of Ring Flight (fork): the picture, what is written over it, and the controls. It plays one run and says what happens;
 * the talk, the pay and the result card are flight-ui.js's.
 *
 * Steering: drag anywhere on the picture (a finger or the mouse), or the arrow keys or W A S D. Space is the main button, Shift the
 * second one. Everything it puts on the page is taken off again by stop().
 */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'action', ShiftLeft: 'boost', ShiftRight: 'boost' };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
export const clock = (sec) => { const t = Math.max(0, sec); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`; };

/**
 * @param {{ run: object, rival?: string, backdrop?: string, calm?: boolean, small?: boolean, invert?: boolean, corner?: HTMLElement|null, face?: string, mate?: string,
 *           isOpen?: () => boolean, onEvent?: (e: object) => void, onOver?: () => void }} o
 *   face: a portrait for the head of the rival or the mate; mate: the name of somebody who rides along in a ring run
 *   invert: pushing up goes down, as in a plane; corner: something to show at the lower left (the partner)
 * @returns {{ el: HTMLElement, stop: () => void, ok: boolean, where?: (p: object) => object }} ok is false when this browser cannot draw it;
 *   where tells the place on the picture of a place in the world (for tests)
 */
export function createFlightStage({ run, rival = '', backdrop = '', calm = false, small = false, invert = false, corner = null, face = '', mate = '', isOpen = () => true, onEvent = () => {}, onOver = () => {} }) {
    const root = el('div', `snpc-fly is-${run.mount.move}`);
    root.tabIndex = 0;
    root.setAttribute('role', 'application');
    root.dataset.action = 'Space'; root.dataset.steer = WASD;
    root.setAttribute('aria-label', withAction(`${run.mount.label}: steer with the arrow keys, ${run.mount.button} with Space${run.mount.button2 ? `, ${run.mount.button2} with Shift` : ''}.`, WASD));
    const canvas = el('canvas', 'snpc-fly-view');
    canvas.setAttribute('aria-hidden', 'true');
    const time = el('div', 'snpc-fly-time'); const count = el('div', 'snpc-fly-count'); const points = el('div', 'snpc-fly-points');
    const arrow = el('div', 'snpc-fly-arrow'); arrow.append(el('i', 'fa-solid fa-caret-up'));
    const big = el('div', 'snpc-fly-big'); const pops = el('div', 'snpc-fly-pops');
    const name = el('div', 'snpc-fly-name', run.rival ? rival : mate); name.hidden = true;
    const stick = el('div', 'snpc-fly-stick'); stick.append(el('i', '')); stick.hidden = true;
    for (const n of [arrow, pops, name, stick]) n.setAttribute('aria-hidden', 'true');
    big.setAttribute('aria-live', 'assertive');
    const buttons = el('div', 'snpc-fly-buttons');
    const held = new Set(); const tapped = new Set();   // tapped: a press so quick that it ended before the game looked; it still counts once
    const hold = (label, what) => {
        const b = el('button', `snpc-fly-button is-${what}`, label);
        b.type = 'button';
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } held.add(what); tapped.add(what); b.classList.add('is-down'); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { held.delete(what); b.classList.remove('is-down'); });
        b.addEventListener('contextmenu', e => e.preventDefault());
        buttons.append(b);
        return b;
    };
    const second = run.mount.button2 ? hold(run.mount.button2, 'boost') : null;
    const first = hold(run.mount.button, 'action');
    root.append(canvas, time, count, points, name, arrow, pops, stick, big, ...(corner ? [corner] : []), buttons);

    // Somebody who rides along: beside you and a little ahead, late in the turns. Only to be seen; they touch nothing.
    const along = mate && !run.rival ? { x: 0, y: run.y, z: 0, yaw: run.yaw, bank: 0, speed: run.speed } : null;
    const besideMe = () => { const up = run.mount.move === 'ride' ? 0 : 1.2; const x = run.x + Math.cos(run.yaw) * 4 + Math.sin(run.yaw) * 10; const z = run.z - Math.sin(run.yaw) * 4 + Math.cos(run.yaw) * 10; return { x, z, y: run.mount.move === 'ride' ? run.course.ground(x, z) + Math.max(0, run.y - run.course.ground(run.x, run.z)) : Math.max(run.y + up + Math.sin(run.t * 1.6) * 0.5, run.course.ground(x, z) + 2) }; };
    if (along) Object.assign(along, besideMe());
    const keepUp = (dt) => { const to = besideMe(); const k = 1 - Math.exp(-dt * 4.5); for (const a of ['x', 'y', 'z']) along[a] += (to[a] - along[a]) * k; let d = (run.yaw - along.yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; along.yaw += d * k; along.bank += (run.bank - along.bank) * k; along.speed = run.speed; };
    let painter = null;
    try { painter = createFlightPainter(canvas, run, { backdrop, calm, small, mate: along, face }); } catch (err) { console.warn('[Worldkit] Ring Flight cannot be drawn here', err); }
    if (!painter) return { el: root, ok: false, stop() {} };

    /* ---- the controls ---- */
    let pull = null;
    const reach = 62;
    const onDown = (e) => {
        if (e.button > 0 || pull) return;
        e.preventDefault(); root.focus({ preventScroll: true });
        try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
        const r = root.getBoundingClientRect();
        pull = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
        stick.hidden = false; stick.style.left = `${e.clientX - r.left}px`; stick.style.top = `${e.clientY - r.top}px`; stick.firstChild.style.transform = '';
    };
    const onMove = (e) => {
        if (!pull || e.pointerId !== pull.id) return;
        const dx = e.clientX - pull.x0; const dy = e.clientY - pull.y0; const d = Math.max(1, Math.hypot(dx, dy) / reach);
        pull.x = dx / reach / d; pull.y = -dy / reach / d;
        stick.firstChild.style.transform = `translate(${pull.x * reach * 0.6}px, ${-pull.y * reach * 0.6}px)`;
    };
    const onUp = (e) => { if (pull && e.pointerId === pull.id) { pull = null; stick.hidden = true; } };
    root.addEventListener('pointerdown', onDown); root.addEventListener('pointermove', onMove);
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(ev, onUp);
    const onKey = (e) => {
        if (!root.isConnected) { stop(); return; }
        const k = KEYS[e.code];
        if (!k || !isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        // Space on another button of the window presses that button.
        if (k === 'action' && e.target?.closest?.('button') && !root.contains(e.target)) return;
        e.preventDefault(); held.add(k); if (!e.repeat) tapped.add(k);
    };
    const onKeyUp = (e) => { const k = KEYS[e.code]; if (k) held.delete(k); };
    const letGo = () => { held.clear(); tapped.clear(); pull = null; stick.hidden = true; };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp); window.addEventListener('blur', letGo);
    const input = () => {
        const x = pull ? pull.x : (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
        const y = pull ? pull.y : (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
        return { x, y: invert ? -y : y, action: held.has('action') || tapped.has('action'), boost: held.has('boost') };
    };

    /* ---- what is written over the picture ---- */
    const shout = (text, kind = '') => { big.textContent = text; big.className = `snpc-fly-big is-on ${kind}`; clearTimeout(shout.timer); shout.timer = setTimeout(() => { big.className = 'snpc-fly-big'; big.textContent = ''; }, 900); };
    const say = (text, gold) => { const p = el('span', gold ? 'is-gold' : '', text); pops.append(p); while (pops.children.length > 3) pops.firstChild.remove(); setTimeout(() => p.remove(), 900); };
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    let counted = 0;
    function words() {
        const race = run.game === 'race';
        put(time, race ? clock(run.t) : clock(run.timeLeft));
        time.classList.toggle('is-low', !race && run.timeLeft < 10 && run.t > 0);
        put(count, race ? `${!run.rival ? '' : ahead(run) ? '1st · ' : '2nd · '}lap ${run.lap}/${LAPS} · gate ${Math.min(run.next + 1, run.course.rings.length)}/${run.course.rings.length}` : `Rings ${run.got} of ${goalOf(run)}`);
        put(points, `${run.points} pts${run.chain > 1 ? ` · chain ${run.chain}` : ''}`);
        const step = run.mount.move === 'step';
        (second || first).style.setProperty('--full', `${(step ? run.power / 3 : run.power) * 100}%`);
        if (step) put(first, `${run.mount.button} ${'●'.repeat(Math.floor(run.power))}${'○'.repeat(3 - Math.floor(run.power))}`);
        if (run.t < 0) { const n = Math.ceil(-run.t); if (n !== counted) { counted = n; shout(String(n)); } }
        // An arrow at the edge for a ring that is out of sight, and the rival's name over them.
        const goal = targetOf(run);
        const p = goal && painter.screen(goal);
        const away = p && (!p.front || p.x < 0.04 || p.x > 0.96 || p.y < 0.06 || p.y > 0.94);
        arrow.hidden = !away || run.t < 0;
        if (away) { let dx = p.x - 0.5; let dy = p.y - 0.5; if (!p.front) dy = Math.abs(dy) * 0.3; const k = 0.4 / Math.max(Math.abs(dx), Math.abs(dy), 0.001); dx *= k; dy *= k; arrow.style.left = `${(0.5 + dx) * 100}%`; arrow.style.top = `${(0.5 + dy) * 100}%`; arrow.firstChild.style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`; }
        const who = run.rival || along;
        if (who) { const q = painter.screen({ x: who.x, y: who.y + (run.mount.id === 'horse' ? 4.7 : 3.4), z: who.z }); name.hidden = !q.front || q.x < 0.02 || q.x > 0.98 || q.y < 0.02 || q.y > 0.98; name.style.left = `${q.x * 100}%`; name.style.top = `${q.y * 100}%`; }
    }
    function tell(e) {
        painter.happen(e);
        if (e.type === 'go') shout('Go!');
        else if (e.type === 'ring' || e.type === 'gate') say(`+${e.gained}${e.gold ? ' and 5 seconds' : ''}`, e.gold || e.chain >= 5);
        else if (e.type === 'missed') shout(`Missed ${e.count > 1 ? `${e.count} gates` : 'a gate'}: +${e.count * 2} s`, 'is-bad');
        else if (e.type === 'lap') shout('Last lap!');
        else if (e.type === 'over') shout(run.game === 'race' ? (run.finishedAt ? 'Finish!' : run.rival ? 'They are home!' : 'Time!') : run.got === goalOf(run) ? 'Every ring!' : 'Time!');
        onEvent(e);
    }

    let raf = 0; let last = 0; let done = false; let overFor = 0;
    function frame(now) {
        if (done) return;
        if (!root.isConnected) { if (last) { stop(); return; } }
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        // A window put away, or a page in the background, holds the clock.
        if (isOpen() && !document.hidden) {
            const was = run.t; const said = stepFlight(run, dt, input()); if (run.t !== was) tapped.clear();
            for (const e of said) tell(e);
            if (done) return;
            if (along) keepUp(dt);
            painter.draw(dt); words();
            if (run.over && (overFor += dt) > 1.3) { stop(); onOver(); return; }
        }
        raf = requestAnimationFrame(frame);
    }
    function stop() {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf); clearTimeout(shout.timer);
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', letGo);
        painter.stop();
    }
    raf = requestAnimationFrame(frame);
    return { el: root, stop, ok: true, where: (p) => painter.screen(p) };
}
