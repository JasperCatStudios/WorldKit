import { sharp } from '../../../src/sharpness.js';
import { touchDevice } from '../../../src/touch-ease.js';

/**
 * What the arcade games share (fork): Spell Chain, Survival Dodge and Quest Run. A picture that fits its box and stays sharp, a clock that
 * stands still while the window is closed or hidden, held keys and held buttons, the counts in the corners and floating words. Each game
 * brings its own rules and its own drawing. stop() takes everything off the page again.
 */
export const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const FONT = 'system-ui, sans-serif';
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;

/**
 * @param {{ className: string, label: string, keys: Object<string, string>, pads?: [string, string, string?][], face?: HTMLElement|null, isOpen: () => boolean, update: (dt: number) => void, draw: (cx: CanvasRenderingContext2D, w: number, h: number, time: number) => void,
 *           onDown?: (name: string) => void, onPoint?: (kind: string, x: number, y: number, e: PointerEvent) => void }} o keys: e.code to the name of what it does; pads: [name, words, class], shown on a phone;
 *           action, steer: what the action button is here (action-button.js)
 */
export function createShell({ className, label, keys, pads = [], face = null, isOpen, update, draw, onDown = () => {}, onPoint = null, action = 'Space', steer = '' }) {
    const box = el('div', 'snpc-fishing-box');
    const root = el('div', `snpc-fly ${className}`);
    root.tabIndex = 0; root.dataset.action = action; root.dataset.steer = steer; root.setAttribute('role', 'application'); root.setAttribute('aria-label', label);
    const canvas = el('canvas', 'snpc-fly-view'); canvas.setAttribute('aria-hidden', 'true');
    const left = el('div', 'snpc-fly-count'); const right = el('div', 'snpc-fly-points'); const says = el('div', 'snpc-arcade-says'); says.setAttribute('role', 'status');
    root.append(canvas, left, right, says); if (face) root.append(face);
    const row = el('div', 'snpc-pads'); row.hidden = !touchDevice() || !pads.length;
    const held = new Set(); const fresh = new Set(); const by = {};   // what is held, and how often (a key and a button may both hold it)
    const down = (name) => { by[name] = (by[name] || 0) + 1; if (by[name] === 1) { held.add(name); fresh.add(name); if (!paused && !done) onDown(name); } };
    const up = (name) => { by[name] = Math.max(0, (by[name] || 0) - 1); if (!by[name] && !fresh.has(name)) held.delete(name); };
    // A tap so quick that it ended before the game looked still counts for one look.
    const seen = () => { for (const name of fresh) if (!by[name]) held.delete(name); fresh.clear(); };
    const letGo = () => { for (const k of Object.keys(by)) by[k] = 0; held.clear(); fresh.clear(); pressed.clear(); row.querySelectorAll('.is-down').forEach(b => b.classList.remove('is-down')); };
    for (const [name, words, more = ''] of pads) {
        const b = el('button', `snpc-pad ${more}`.trim(), words); b.type = 'button'; b.dataset.does = name;
        let on = false; const off = () => { if (on) { on = false; b.classList.remove('is-down'); up(name); } };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (on) return; try { b.setPointerCapture?.(e.pointerId); } catch { /* a made-up pointer */ } on = true; b.classList.add('is-down'); down(name); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
        b.addEventListener('contextmenu', e => e.preventDefault());
        row.append(b);
    }
    box.append(root, row);
    const cx = canvas.getContext?.('2d') || null;

    const pressed = new Set();
    const onKey = (e) => {
        if (!box.isConnected) { stop(); return; }
        const name = keys[e.code];
        if (!name) return;
        if (e.type === 'keyup') { if (pressed.delete(e.code)) up(name); return; }
        if (!isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (!pressed.has(e.code)) { pressed.add(e.code); down(name); }
    };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    if (onPoint) for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(kind, (e) => { if (e.button > 0) return; const at = canvas.getBoundingClientRect(); if (kind === 'pointerdown') { e.preventDefault(); root.focus({ preventScroll: true }); } onPoint(kind, e.clientX - at.left, e.clientY - at.top, e); });
    else root.addEventListener('pointerdown', () => root.focus({ preventScroll: true }));
    root.addEventListener('contextmenu', e => e.preventDefault());

    let w = 0; let h = 0;
    function fit() {
        const k = sharp(); const cw = root.clientWidth || 640; const ch = root.clientHeight || 400;
        if (cw === w && ch === h && canvas.width === Math.round(w * k)) return;
        w = cw; h = ch; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); cx?.setTransform(k, 0, 0, k, 0, 0);
    }
    let raf = 0; let last = 0; let done = false; let paused = false; let broke = 0; let clock = 0;
    function frame(time) {
        if (done) return;
        if (!box.isConnected) { if (last) { stop(); return; } }
        const dt = last ? Math.min(0.1, (time - last) / 1000) : 0; last = time;
        const hold = !isOpen() || document.hidden;
        if (hold !== paused) { paused = hold; if (hold) letGo(); }
        if (!paused) {
            clock += dt; fit(); update(dt); if (dt) seen();
            // A fault in the drawing never stops the game: it is said once and the next picture is tried.
            if (!done && cx) { try { cx.save(); draw(cx, w, h, clock); } catch (err) { if (!broke++) console.warn('[Worldkit] a picture of the game failed', err); } finally { cx.restore(); cx.globalAlpha = 1; cx.setLineDash([]); cx.shadowBlur = 0; } }
        }
        if (!done) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    function stop() {
        if (done) return;
        done = true; cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); window.removeEventListener('blur', letGo);
    }
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    return { el: box, root, row, held, focus: () => root.focus({ preventScroll: true }), stop, size: () => { fit(); return [w, h]; }, counts: (a, b) => { put(left, a); put(right, b); }, say: (text) => put(says, text), get time() { return clock; } };
}

/** Words and rings that rise and fade. add(x, y, words, color); draw(cx, time, place) where place turns the game's measure into the picture's. */
export function createSparks(calm) {
    let list = [];
    return {
        add(x, y, text, color = '#fff', time = 0, ring = 0) { list.push({ x, y, text, color, born: time, ring }); if (list.length > 40) list.shift(); },
        draw(cx, time, place = (x, y) => [x, y], w = 1e9) {
            list = list.filter(s => time - s.born < 0.9);
            for (const s of list) {
                const a = Math.max(0, (time - s.born) / 0.9); const [x, y] = place(s.x, s.y);
                if (s.ring && !calm) { cx.globalAlpha = 1 - a; cx.strokeStyle = s.color; cx.lineWidth = 3; cx.beginPath(); cx.arc(x, y, s.ring * (0.4 + a), 0, Math.PI * 2); cx.stroke(); }
                if (!s.text) continue;
                cx.globalAlpha = 1 - a * a; cx.font = `700 15px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; const half = cx.measureText(s.text).width / 2 + 6; const at = clamp(x, half, Math.max(half, w - half));
                cx.lineWidth = 4; cx.strokeStyle = '#000c'; cx.strokeText(s.text, at, Math.max(48, y - 26 * a)); cx.fillStyle = s.color; cx.fillText(s.text, at, Math.max(48, y - 26 * a));
            }
            cx.globalAlpha = 1;
        },
    };
}
export const hearts = (n, of = 3) => '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, of - n));
export function round(cx, x, y, w, h, r) { cx.beginPath(); if (cx.roundRect) cx.roundRect(x, y, w, h, r); else cx.rect(x, y, w, h); }
export function cover(cx, img, w, h, alpha = 1, shift = 0.5) { if (!img?.complete || !img.naturalWidth) return false; const k = Math.max(w / img.naturalWidth, h / img.naturalHeight); cx.globalAlpha = alpha; cx.drawImage(img, (w - img.naturalWidth * k) * shift, (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k); cx.globalAlpha = 1; return true; }
/** A ground that stays the same is painted once, at the picture's own sharpness, and laid down whole after that. `id` says what is on it. */
export function createBackdrop() {
    let kept = null; let had = '';
    return (cx, w, h, id, paint) => {
        const k = cx.getTransform?.().a || 1; const now = `${w}x${h}x${k}:${id}`;
        if (now !== had || !kept) {
            kept ||= document.createElement('canvas'); kept.width = Math.max(1, Math.round(w * k)); kept.height = Math.max(1, Math.round(h * k));
            const on = kept.getContext('2d'); if (!on) { paint(cx, w, h); return; }
            on.setTransform(k, 0, 0, k, 0, 0); paint(on, w, h); had = now;
        }
        cx.drawImage(kept, 0, 0, w, h);
    };
}
/** How far a line from (x, y) along (ux, uy) goes before it is off a picture of w by h; 0 when it never comes onto it. */
export function reachOf(x, y, ux, uy, w, h) {
    const out = (at, u, end) => (Math.abs(u) < 1e-6 ? (at < 0 || at > end ? 0 : Infinity) : Math.max(0, ((u > 0 ? end : 0) - at) / u));
    return Math.min(out(x, ux, w), out(y, uy, h));
}
