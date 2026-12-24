import { WASD } from '../../../src/action-button.js';
import { stepDodge, LASTS, LIVES, DOT, STEP } from '../../../src/activity-dodge-core.js';
import { createShell, createSparks, createBackdrop, reachOf, hearts, cover, clamp } from './arcade-shell.js';

/** Survival Dodge on the screen (fork): keys, the mouse (go where it points) or a finger (drag anywhere; the hand stays out of the way). */
export function createDodgeStage({ game: s, calm = false, face = null, art = null, isOpen, onEvent, onOver }) {
    const sparks = createSparks(calm); const ground = createBackdrop(); let to = null; let from = null; let ended = 0; let dash = false; let trail = []; let shake = 0; let hold = 1.2; let k = 1; let ox = 0; let oy = 0;
    const shell = createShell({
        className: 'snpc-dodge', label: `${s.skin.title}: stay out of everything`, face, isOpen, update, draw,
        keys: { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'dash' },
        steer: WASD, pads: [['dash', 'Quick step', 'is-act']],
        onDown: (name) => { if (name === 'dash') dash = true; else to = null; },
        onPoint: (kind, x, y, e) => {
            if (e.pointerType === 'mouse') { if (kind === 'pointerdown') dash = true; if (kind === 'pointerleave') to = null; else if (kind === 'pointermove' || kind === 'pointerdown') to = [(x - ox) / k, (y - oy) / k]; return; }
            if (kind === 'pointerdown') { from = [x, y, s.x, s.y, e.pointerId]; try { e.currentTarget?.setPointerCapture?.(e.pointerId); } catch { /* fine */ } } else if (kind === 'pointermove' && from && from[4] === e.pointerId) to = [from[2] + (x - from[0]) / k * 1.25, from[3] + (y - from[1]) / k * 1.25];
            else if (kind !== 'pointermove' && from?.[4] === e.pointerId) { from = null; to = null; }
        },
    });
    function update(dt) {
        if (ended) { if (shell.time > ended) { shell.stop(); onOver(); } return; }
        if (hold > 0) { hold -= dt; shell.say(hold > 0 ? 'Get ready' : ''); if (hold > 0) return; }
        const has = (n) => (shell.held.has(n) ? 1 : 0); const x = has('right') - has('left'); const y = has('down') - has('up');
        shake = Math.max(0, shake - dt * 2.5);
        const quick = dash; dash = false; if (s.dash) trail.push([s.x, s.y, shell.time]); trail = trail.filter(t => shell.time - t[2] < 0.3);
        for (const e of stepDodge(s, { ...(x || y || !to ? { x, y } : { to }), dash: quick }, dt)) {
            if (e.type === 'hit') { shake = 1; sparks.add(e.x, e.y - 0.6, `Hit by ${e.why}`, '#ffd0c4', shell.time, 40); if (from) from = [from[0], from[1], from[2], from[3], from[4]]; }
            if (e.type === 'thing') sparks.add(e.x, e.y - 0.4, '+250', '#ffe680', shell.time, 24);
            onEvent(e); if (e.type === 'won' || e.type === 'over') ended = shell.time + 1;
        }
        shell.counts(`${hearts(s.lives, LIVES)} ${Math.max(0, Math.ceil(LASTS - s.clock))} s left`, `${s.points.toLocaleString('en')} pts`);
    }
    function draw(cx, w, h, time) {
        k = Math.min(w / s.w, h / s.h); ox = (w - s.w * k) / 2; oy = (h - s.h * k) / 2; const p = (x, y) => [ox + x * k, oy + y * k];
        ground(cx, w, h, art?.complete && art.naturalWidth ? 'art' : 'sky', (on) => {
            const g = on.createLinearGradient(0, 0, 0, h); g.addColorStop(0, s.skin.sky[0]); g.addColorStop(1, s.skin.sky[1]); on.fillStyle = g; on.fillRect(0, 0, w, h); cover(on, art, w, h, 0.28);
            on.globalAlpha = 1; on.fillStyle = '#0003'; on.fillRect(0, 0, w, h);
        });
        if (shake && !calm) cx.translate((Math.random() - 0.5) * 9 * shake, (Math.random() - 0.5) * 9 * shake);
        for (const t of s.things) { const [x, y] = p(t.x, t.y); if (t.until - s.clock < 2 && !calm && Math.floor(time * 6) % 2) continue; cx.save(); cx.translate(x, y); cx.rotate(Math.PI / 4); cx.fillStyle = '#ffe680'; cx.strokeStyle = '#1a1420'; cx.lineWidth = 2; const r = k * 0.28; cx.fillRect(-r, -r, r * 2, r * 2); cx.strokeRect(-r, -r, r * 2, r * 2); cx.restore(); }
        for (const t of s.threats) {
            const c = s.skin[t.type].color; const age = s.clock - t.born; const soon = clamp(age / t.warn, 0, 1);
            if (age < t.warn) {
                // Announced: yellow with a dark edge, filling up until it comes.
                cx.setLineDash([8, 6]); cx.lineWidth = 2.5; cx.strokeStyle = '#ffd84d'; cx.fillStyle = '#ffd84d';
                if (t.type === 'dart') { const [x, y] = p(t.x, t.y); const d = Math.hypot(t.vx, t.vy); const ux = t.vx / d; const uy = t.vy / d; cx.globalAlpha = 0.35 + 0.5 * soon; cx.setLineDash([]); const far = Math.min(k * 30, reachOf(x, y, ux, uy, w, h));
                    // Dashes as bars: a long slanted line costs a phone twenty times as much.
                    cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(uy, ux)); for (let i = 0; i < far; i += 16) cx.fillRect(i, -1.25, 9, 2.5); cx.restore(); const [ex, ey] = [clamp(x, 16, w - 16), clamp(y, 16, h - 16)]; cx.beginPath(); cx.arc(ex, ey, 11, 0, 7); cx.fill(); cx.fillStyle = '#221a08'; cx.font = '800 15px system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.globalAlpha = 1; cx.fillText('!', ex, ey + 1); }
                else if (t.type === 'blast') { const [x, y] = p(t.x, t.y); cx.beginPath(); cx.arc(x, y, t.r * k, 0, 7); cx.stroke(); cx.globalAlpha = 0.3; cx.beginPath(); cx.arc(x, y, t.r * k * soon, 0, 7); cx.fill(); }
                else { const [x, y] = t.flat ? [0, oy + (t.at - t.r) * k] : [ox + (t.at - t.r) * k, 0]; const [bw, bh] = t.flat ? [w, t.r * 2 * k] : [t.r * 2 * k, h]; cx.strokeRect(x, y, bw, bh); cx.globalAlpha = 0.3; if (t.flat) cx.fillRect(x, y + bh * (1 - soon) / 2, bw, bh * soon); else cx.fillRect(x + bw * (1 - soon) / 2, y, bw * soon, bh); }
                cx.globalAlpha = 1; cx.setLineDash([]); continue;
            }
            cx.fillStyle = c; cx.strokeStyle = '#1a1420'; cx.lineWidth = 2;
            if (t.type === 'dart') { const [x, y] = p(t.x, t.y); cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(t.vy, t.vx)); cx.globalAlpha = 0.35; cx.fillRect(-k * 1.3, -k * 0.1, k * 1.2, k * 0.2); cx.globalAlpha = 1; cx.beginPath(); cx.ellipse(0, 0, k * 0.36, k * t.r, 0, 0, 7); cx.fill(); cx.stroke(); cx.restore(); }
            else if (t.type === 'blast') { const [x, y] = p(t.x, t.y); cx.beginPath(); cx.arc(x, y, t.r * k, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#fff9'; cx.beginPath(); cx.arc(x, y, t.r * k * 0.5, 0, 7); cx.fill(); }
            else { const a = (t.at - t.r) * k; const b = t.r * 2 * k; if (t.flat) { cx.fillRect(0, oy + a, w, b); cx.fillStyle = '#fff9'; cx.fillRect(0, oy + a + b * 0.3, w, b * 0.4); } else { cx.fillRect(ox + a, 0, b, h); cx.fillStyle = '#fff9'; cx.fillRect(ox + a + b * 0.3, 0, b * 0.4, h); } }
        }
        const [x, y] = p(s.x, s.y); if (s.safe && Math.floor(time * 10) % 2 && !calm) cx.globalAlpha = 0.45;
        // The quick step: what is left behind, and a ring under the player that fills until the next one.
        for (const t of trail) { const [tx, ty] = p(t[0], t[1]); cx.save(); cx.globalAlpha = 0.45 * (1 - (shell.time - t[2]) / 0.3); cx.fillStyle = s.skin.me; cx.beginPath(); cx.arc(tx, ty, k * 0.36, 0, 7); cx.fill(); cx.restore(); }
        cx.strokeStyle = s.rest ? '#ffffff66' : '#ffffffcc'; cx.lineWidth = 3; cx.beginPath(); cx.arc(x, y, k * 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - s.rest / STEP.wait)); cx.stroke();
        cx.fillStyle = s.skin.me; cx.strokeStyle = '#fff'; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(x, y, k * 0.42, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#ff4d5e'; cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(x, y, Math.max(3, k * DOT), 0, 7); cx.fill(); cx.stroke();
        if (s.safe) { cx.globalAlpha = 1; cx.strokeStyle = '#9fe0ff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, k * 0.62, 0, 7); cx.stroke(); }
        cx.globalAlpha = 1; sparks.draw(cx, shell.time, p, w);
    }
    return { el: shell.el, focus: shell.focus, stop: shell.stop };
}
