import { withAction } from '../../../src/action-button.js';
import { stepArchery, aimAt, hold, pullTo, letDown, loose, tap, scoreOf, SHOTS, ROUNDS } from '../../../src/activity-archery-core.js';
import { createArcheryPainter } from './archery-draw.js';

/**
 * The screen of the Archery Range (fork): the picture, what is written over it, and the three ways to aim. It plays one round and says
 * what happens; the talk, the pay and the result card are archery-ui.js's. stop() takes everything off the page again.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'shoot' };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;

/** @param {{ round: object, rival?: string, backdrop?: string, calm?: boolean, corner?: HTMLElement|null, isOpen?: () => boolean, onEvent?: (e: object) => void, onOver?: () => void }} o */
export function createArcheryStage({ round: s, rival = '', backdrop = '', calm = false, corner = null, isOpen = () => true, onEvent = () => {}, onOver = () => {} }) {
    const root = el('div', 'snpc-fly snpc-archery');
    root.tabIndex = 0;
    root.setAttribute('role', 'application');
    root.dataset.action = 'Space';
    root.setAttribute('aria-label', withAction(s.aim === 'taps' ? `${s.weapon.label}: press Space to stop the line, and again to shoot.` : `${s.weapon.label}: aim with the arrow keys, hold Space to draw, let go to shoot.`));
    const canvas = el('canvas', 'snpc-fly-view'); canvas.setAttribute('aria-hidden', 'true');
    const count = el('div', 'snpc-fly-count'); const wind = el('div', 'snpc-fly-wind'); const points = el('div', 'snpc-fly-points');
    const big = el('div', 'snpc-fly-big'); big.setAttribute('aria-live', 'assertive');
    const pops = el('div', 'snpc-fly-pops'); pops.setAttribute('aria-live', 'polite');
    root.append(canvas, count, wind, points, pops, big, ...(corner ? [corner] : []));
    const painter = createArcheryPainter(canvas, s, { backdrop, calm });
    if (!painter) return { el: root, ok: false, stop() {} };

    const shout = (text) => { big.textContent = text; big.className = 'snpc-fly-big is-on is-words'; clearTimeout(shout.timer); shout.timer = setTimeout(() => { big.className = 'snpc-fly-big'; big.textContent = ''; }, 1500); };
    const say = (text, kind) => { const p = el('span', kind, text); pops.append(p); while (pops.children.length > 2) pops.firstChild.remove(); setTimeout(() => p.remove(), 1500); };
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    function words() {
        const o = scoreOf(s); const w = Math.abs(s.wind);
        put(count, `Shot ${Math.min(SHOTS, s.n + 1)} of ${SHOTS}`);
        put(points, rival ? `You ${o.mine} · ${rival} ${o.theirs}` : `${s.points} points`);
        put(wind, w < 0.4 ? 'No wind' : `${s.wind < 0 ? '◀ ' : ''}Wind ${w < 2 ? 'light' : w < 4 ? 'fresh' : 'strong'}${s.wind > 0 ? ' ▶' : ''}`);
    }

    /* ---- the controls ---- */
    const held = new Set();
    let grip = null;
    const at = (e) => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
    const point = (p) => { const a = painter.aimOf(p.x / p.w, p.y / p.h); aimAt(s, a.x, a.y); };
    const shootNow = () => { if (loose(s)) onEvent({ type: 'shot' }); };
    const tapNow = () => { const what = tap(s); if (what) onEvent({ type: what }); };
    const onDown = (e) => {
        if (e.button > 0 || grip) return;
        e.preventDefault(); root.focus({ preventScroll: true });
        if (s.aim === 'taps') { tapNow(); return; }
        if (s.shots.length || s.wait > 0 || s.over) return;
        try { root.setPointerCapture(e.pointerId); } catch { /* fine */ }
        const p = at(e);
        grip = { id: e.pointerId, x: p.x, y: p.y, ax: s.at.x, ay: s.at.y };
        if (s.aim === 'pull') { point(p); grip.ax = s.at.x; grip.ay = s.at.y; return; }
        if (e.pointerType === 'mouse') point(p);
        hold(s);
    };
    const onMove = (e) => {
        if (s.over || s.shots.length || s.aim === 'taps') return;
        const p = at(e);
        if (s.aim === 'point') {
            if (e.pointerType === 'mouse') point(p);
            // A finger moves the sight without having to be on it, a little slower than itself.
            else if (grip?.id === e.pointerId) { const d = painter.turn((p.x - grip.x) * 0.7, (p.y - grip.y) * 0.7); aimAt(s, grip.ax + d.x, grip.ay + d.y); }
            return;
        }
        if (grip?.id !== e.pointerId) return;
        // Pulled back: the aim stays, and past a full draw a further pull or a move to the side corrects it.
        const full = Math.min(120, p.h * 0.24); const dx = p.x - grip.x; const dy = Math.max(0, p.y - grip.y);
        if (pullTo(s, dy / full)) onEvent({ type: 'full' });
        const d = painter.turn(-Math.sign(dx) * Math.max(0, Math.abs(dx) - 14) * 0.3, -Math.max(0, dy - full - 14) * 0.3);
        aimAt(s, grip.ax + d.x, grip.ay + d.y);
    };
    const onUp = (e) => { if (grip?.id === e.pointerId) { grip = null; shootNow(); } };
    const onLost = (e) => { if (grip?.id === e.pointerId) { grip = null; letDown(s); } };
    root.addEventListener('pointerdown', onDown); root.addEventListener('pointermove', onMove); root.addEventListener('pointerup', onUp);
    for (const ev of ['pointercancel', 'lostpointercapture']) root.addEventListener(ev, onLost);
    root.addEventListener('contextmenu', e => e.preventDefault());
    const onKey = (e) => {
        if (!root.isConnected) { stop(); return; }
        const k = KEYS[e.code];
        if (!k || !isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        // Space on a button of the window presses that button.
        if (k === 'shoot' && e.target?.closest?.('button') && !root.contains(e.target)) return;
        e.preventDefault();
        if (e.repeat && k === 'shoot') return;
        held.add(k);
        if (k === 'shoot') { if (s.aim === 'taps') tapNow(); else hold(s); }
    };
    const onKeyUp = (e) => { const k = KEYS[e.code]; if (k && held.delete(k) && k === 'shoot' && s.aim !== 'taps') shootNow(); };
    const letGo = () => { held.clear(); grip = null; letDown(s); };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp); window.addEventListener('blur', letGo);

    function tell(e) {
        if (e.type === 'hit') { say(`${e.ring === 10 ? 'Bullseye! ' : ''}+${e.got}`, e.ring >= 9 ? 'is-gold' : ''); if (rival) say(`${rival}: ${e.rival}`, 'is-rival'); }
        else if (e.type === 'miss') { say('Missed', 'is-bad'); if (rival) say(`${rival}: ${e.rival}`, 'is-rival'); }
        else if (e.type === 'ground') painter.puff(e.x, e.z);
        else if (e.type === 'round') shout(e.title);
        onEvent(e);
    }
    let raf = 0; let last = 0; let done = false;
    function frame(now) {
        if (done) return;
        if (!root.isConnected) { if (last) { stop(); return; } }
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        if (isOpen() && !document.hidden) {
            const m = dt * (held.has('shoot') ? 0.055 : 0.12);
            if (s.aim !== 'taps' && !s.shots.length && held.size) aimAt(s, s.at.x + m * ((held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0)), s.at.y + m * ((held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0)));
            for (const e of stepArchery(s, dt)) { if (e.type === 'over') { painter.draw(dt); words(); stop(); onOver(); return; } tell(e); if (done) return; }
            painter.draw(dt); words();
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
    shout(ROUNDS[0].title);
    raf = requestAnimationFrame(frame);
    return { el: root, ok: true, stop, whereIs: painter.whereIs };
}
