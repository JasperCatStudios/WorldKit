import { sharp, soft } from '../../../../src/sharpness.js';
import { withAction } from '../../../../src/action-button.js';

/**
 * The workbench (fork): what the crafts played by hand on one picture share (Gigai Workshop, Sealing Tags, Sewing, Gadgetry). It plays a list of
 * steps, one after another, and gives each 0 to 1. A craft brings its own steps and its own drawing (gigai.js, sealing.js, sewing.js, gadgetry.js).
 *
 * Everything is measured in the bench's own units: the work area is 100 by 100 in the middle of the picture, whatever its shape, and the
 * room around it is only scenery (view gives its edges). So a phone that is turned round, or a window that is resized, changes nothing.
 *
 * A step is { id, title, how: { point, key }, weight, make(b) }; make gives the step being played:
 *   tick(dt), paint(cx)     every frame; dt in seconds
 *   down(x, y), move(x, y, down), up(x, y)    a finger or the mouse
 *   press(), release()      the action button (Space, or the player's own key)
 *   next(), button          the button under the picture, and what it says
 *   so()                    what the step is worth if it is left now
 * Every step waits for a first press, so nobody is hurried while reading. stop() takes everything off the page again.
 */
const LEVEL = { easy: { pace: 0.82, tol: 1.3 }, normal: { pace: 1, tol: 1 }, hard: { pace: 1.2, tol: 0.8 } };
export const FONT = '"Segoe UI", system-ui, sans-serif';
export const GOLD = '#ffd65a';
export const MINT = '#7ddc9c';
export const BAD = '#ffb8a8';
export const TAU = Math.PI * 2;
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const mean = (list, none = 0) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : none);
/** 1 when the error is within `good`, falling to 0 at `bad`. */
export const near = (err, good, bad) => clamp(1 - (Math.abs(err) - good) / Math.max(1e-6, bad - good));
/** Two colours mixed: k = 0 is a, 1 is b. */
export function mix(a, b, k) {
    const f = (s) => { const n = parseInt(String(s).slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const p = f(a); const q = f(b);
    return `#${p.map((v, i) => Math.round(v + (q[i] - v) * clamp(k)).toString(16).padStart(2, '0')).join('')}`;
}
export const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;

/** Drawing helpers on one canvas. */
export function brush(cx) {
    const p = {
        oval(x, y, a, b, c, r = 0) { cx.fillStyle = c; cx.beginPath(); cx.ellipse(x, y, Math.max(0, a), Math.max(0, b), r, 0, TAU); cx.fill(); },
        box(x, y, w, h, r, c) { cx.fillStyle = c; cx.beginPath(); cx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); cx.fill(); },
        line(points, w, c, { close = false, dash = null } = {}) {
            if (points.length < 2) return;
            cx.strokeStyle = c; cx.lineWidth = w; cx.lineCap = 'round'; cx.lineJoin = 'round'; if (dash) { cx.setLineDash(dash); cx.lineCap = 'butt'; }
            cx.beginPath(); cx.moveTo(...points[0]); for (const q of points.slice(1)) cx.lineTo(...q); if (close) cx.closePath(); cx.stroke(); if (dash) cx.setLineDash([]);
        },
        shape(points, c) { cx.fillStyle = c; cx.beginPath(); cx.moveTo(...points[0]); for (const q of points.slice(1)) cx.lineTo(...q); cx.closePath(); cx.fill(); },
        ring(x, y, r, w, c, from = 0, to = TAU) { cx.strokeStyle = c; cx.lineWidth = w; cx.lineCap = 'round'; cx.beginPath(); cx.arc(x, y, Math.max(0, r), from, to); cx.stroke(); },
        words(t, x, y, px, c = '#fff', { align = 'center', weight = 600, font = FONT, halo = '#000c' } = {}) {
            cx.font = `${weight} ${px}px ${font}`; cx.textAlign = align; cx.textBaseline = 'middle';
            if (halo) { cx.lineJoin = 'round'; cx.strokeStyle = halo; cx.lineWidth = px * 0.26; cx.strokeText(t, x, y); }
            cx.fillStyle = c; cx.fillText(t, x, y);
        },
        glow(c, blur) { cx.shadowColor = c; cx.shadowBlur = soft(blur); },
        plain() { cx.shadowBlur = 0; cx.shadowColor = 'transparent'; },
        /** A gauge: the level 0 to 1, and the green part from a to z. */
        gauge(x, y, w, h, v, a, z, c = GOLD) {
            p.box(x - 0.6, y - 0.6, w + 1.2, h + 1.2, 1.6, '#000a'); p.box(x, y, w, h, 1.2, '#ffffff1c');
            const up = h > w;
            if (up) { p.box(x, y + h * (1 - z), w, h * (z - a), 0.6, '#58c884'); p.box(x, y + h * (1 - v), w, h * v, 1.2, `${c}66`); p.box(x - 1, y + h * (1 - v) - 0.6, w + 2, 1.2, 0.6, '#fff'); }
            else { p.box(x + w * a, y, w * (z - a), h, 0.6, '#58c884'); p.box(x, y, w * v, h, 1.2, `${c}66`); p.box(x + w * v - 0.6, y - 1, 1.2, h + 2, 0.6, '#fff'); }
        },
    };
    return p;
}

/**
 * @param {{ game: { name: string, steps: (made: object) => object[], finale: (b: object, t: number) => void }, made: object, difficulty?: string, ease?: number, drift?: number, blot?: number, assist?: boolean, touch?: boolean,
 *   calm?: boolean, rng?: () => number, isOpen?: () => boolean, onSay?: (text: string, how: string, step: object, at: number) => void, onSound?: (name: string) => void, onBuzz?: (ms: number) => void,
 *   onScore?: (score: number, step: object) => void, onOver?: (scores: number[], steps: object[], picture: string) => void }} o made: the recipe and materials; ease, drift, blot: what the materials do
 */
export function createBench({ game, made, difficulty = 'normal', ease = 1, drift = 1, blot = 1, assist = false, touch = false, calm = false, rng = Math.random, isOpen = () => true, onSay = () => {}, onSound = () => {}, onBuzz = () => {}, onScore = () => {}, onOver = () => {} }) {
    const make = (tag, className) => { const n = document.createElement(tag); n.className = className; return n; };
    const root = make('div', 'snpc-kitchen-box snpc-bench-box');
    const cv = make('canvas', 'snpc-kitchen snpc-bench');
    cv.tabIndex = 0; cv.dataset.action = 'Space'; cv.setAttribute('role', 'application'); cv.setAttribute('aria-label', `${game.name}: ${made.name}`);
    const nextB = make('button', 'snpc-act-btn'); nextB.type = 'button'; nextB.hidden = true;
    const bar = make('div', 'snpc-act-row snpc-kitchen-bar'); bar.append(nextB); root.append(cv, bar);
    const cx = cv.getContext?.('2d') || null; const p = cx ? brush(cx) : null;
    const lv = LEVEL[difficulty] || LEVEL.normal;
    const steps = game.steps(made);
    let W = 1; let H = 1; let unit = 1; let raf = 0; let last = 0; let clock = 0; let stopped = false; let paused = false; let broke = 0;
    let at = -1; let play = null; let gate = true; let gateFor = 0; let wait = 0; let since = 0; let ended = 0; let shown = false; let downNow = false; let heldNow = false; let picture = '';
    const scores = []; let pops = []; let bits = [];
    const b = {
        p, cx, made, touch, calm, view: { l: 0, r: 100, t: 0, b: 100 }, pace: lv.pace * (assist ? 0.88 : 1), tol: lv.tol * (assist ? 1.25 : 1) * clamp(ease, 0.6, 1.6), drift: clamp(drift, 0.5, 2), blot: clamp(blot, 0.5, 2), assist: assist || difficulty === 'easy',
        rnd: (lo = 0, hi = 1) => lo + rng() * (hi - lo), sound: onSound, buzz: onBuzz,
        /** Whether the action button is what is being played with, and whether it or a finger is down. */
        get keys() { return usingKeys; }, get held() { return heldNow; }, get down() { return downNow; }, get time() { return clock; },
        pop(x, y, text, c = '#fff') { pops = pops.filter(q => Math.hypot(q.x - x, q.y - y) > 8); pops.push({ x, y, text, c, t: 0 }); },
        bits(x, y, c, n = 8, up = 26) { for (let i = 0; i < (calm ? Math.min(n, 2) : n); i++) bits.push({ x, y, vx: b.rnd(-18, 18), vy: b.rnd(-up, -4), t: b.rnd(0.35, 0.8), c, r: b.rnd(0.3, 0.9) }); if (bits.length > 160) bits.splice(0, bits.length - 160); },
        say(text, how = '') { onSay(text, how, steps[at], at); },
        /** Ends the step. Said twice, the first counts. */
        done(v, word = '') {
            if (wait > 0 || ended) return;
            const s = clamp(Number(v) || 0); scores.push(s); wait = 1.3; heldNow = false; downNow = false; button('');
            b.pop(50, 26, word || (s > 0.88 ? 'Perfect!' : s > 0.68 ? 'Nicely done' : s > 0.42 ? 'It will do' : 'Oh dear...'), s > 0.88 ? GOLD : s > 0.42 ? '#fff' : BAD);
            onSound(s > 0.88 ? 'best' : s > 0.42 ? 'good' : 'bad'); onBuzz(25); onScore(s, steps[at]);
        },
    };
    let usingKeys = false;
    const button = (text) => { nextB.hidden = !text; if (text && nextB.textContent !== text) nextB.textContent = text; };
    const how = () => { const s = steps[at]; return touch ? s.how.point.replace(/\bclick\b/g, 'tap').replace(/\bClick\b/g, 'Tap') : `${s.how.point} ${withAction(`Or Space: ${s.how.key}`)}`; };
    function begin() {
        at += 1; wait = 0; since = 0;
        if (at >= steps.length) { ended = 1e-6; play = null; button(''); onSay(`${made.name}: finished!`, '', null, at); return; }
        play = steps[at].make(b); gate = true; gateFor = 0;
        onSay(steps[at].say || steps[at].title, how(), steps[at], at);
    }
    const live = () => !stopped && !paused && !ended && wait <= 0 && play;
    /** The first press of a step only starts it. */
    function opened() { if (!gate) return false; if (gateFor > 0.35) { gate = false; onSound('tap'); play.start?.(); } return true; }

    /* ---------------------------------------------------------------- hands */
    const place = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) - r.width / 2) / unit + 50, ((e.clientY - r.top) - r.height / 2) / unit + 50]; };
    let pointer = null;
    cv.addEventListener('pointerdown', (e) => {
        if (e.button > 0 || pointer !== null) return;
        e.preventDefault(); cv.focus({ preventScroll: true });
        if (!live()) return;
        usingKeys = false;
        if (opened()) return;
        pointer = e.pointerId ?? 1; try { cv.setPointerCapture?.(e.pointerId); } catch { /* a made-up pointer */ }
        downNow = true; play.down?.(...place(e));
    });
    cv.addEventListener('pointermove', (e) => { if (!live() || gate || (pointer !== null && e.pointerId !== pointer)) return; if (pointer === null && e.pointerType === 'touch') return; play.move?.(...place(e), downNow); });
    const lift = (e) => { if (pointer === null || (e.pointerId ?? 1) !== pointer) return; pointer = null; if (!downNow) return; downNow = false; if (live() && !gate) play.up?.(...place(e)); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(type, lift);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    function letGo() {
        pointer = null; keyDown = false;
        if (heldNow) { heldNow = false; if (live() && !gate) play.release?.(); }
        if (downNow) { downNow = false; if (live() && !gate) play.up?.(play.x ?? 50, play.y ?? 50); }
    }
    let keyDown = false;
    const onKey = (e) => {
        if (e.code !== 'Space') return;
        if (e.type === 'keyup') { if (!keyDown) return; keyDown = false; if (heldNow) { heldNow = false; if (live() && !gate) play.release?.(); } return; }
        if (!cv.isConnected || !isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || e.target?.closest?.('button, a, summary')) return;
        e.preventDefault();
        if (e.repeat || keyDown || !live()) return;
        keyDown = true; usingKeys = true;
        if (opened()) return;
        heldNow = true; play.press?.();
    };
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKey); window.addEventListener('blur', letGo);
    nextB.addEventListener('click', () => { if (live() && !gate) { if (nextB.dataset.leave) b.done(Math.min(0.5, play.so?.() ?? 0.3), 'Good enough'); else play.next?.(); } cv.focus({ preventScroll: true }); });

    /* ---------------------------------------------------------------- the clock */
    function fit() {
        const r = cv.getBoundingClientRect(); const w = r.width || 640; const h = r.height || 400; const k = sharp();
        if (w === W && h === H && cv.width === Math.round(w * k)) return;
        W = w; H = h; unit = Math.min(W, H) / 100; cv.width = Math.round(W * k); cv.height = Math.round(H * k);
        b.view = { l: 50 - W / unit / 2, r: 50 + W / unit / 2, t: 50 - H / unit / 2, b: 50 + H / unit / 2 };
    }
    function tick(dt) {
        clock += dt;
        for (const q of pops) q.t += dt; pops = pops.filter(q => q.t < 1.2);
        for (const q of bits) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 60 * dt; } bits = bits.filter(q => q.t > 0);
        if (ended) { ended += dt; if (ended > 2.4 && !shown) { shown = true; stop(); onOver(scores, steps, picture); } return; }
        if (wait > 0) { play?.rest?.(dt); wait -= dt; if (wait <= 0) begin(); return; }
        if (gate) { gateFor += dt; return; }
        since += dt; play.tick?.(dt);
        if (wait > 0) return;
        const leave = since > 50 && !play.button;
        if (leave) nextB.dataset.leave = '1'; else delete nextB.dataset.leave;
        button(play.button || (leave ? 'Good enough, go on' : ''));
    }
    function paint() {
        const k = cv.width / W * unit;
        cx.setTransform(k, 0, 0, k, cv.width / 2 - 50 * k, cv.height / 2 - 50 * k);
        cx.save();
        if (ended) game.finale(b, ended); else play?.paint(cx);
        cx.restore(); cx.globalAlpha = 1; p.plain(); cx.setLineDash([]);
        for (const q of bits) { cx.globalAlpha = clamp(q.t * 2); p.oval(q.x, q.y, q.r, q.r, q.c); }
        cx.globalAlpha = 1;
        const v = b.view;
        for (const q of pops) { cx.globalAlpha = clamp((1.2 - q.t) * 2.5); p.words(q.text, clamp(q.x, v.l + 16, v.r - 16), clamp(q.y - q.t * 5, v.t + 5, v.b - 5), 5.4, q.c, { weight: 800 }); }
        cx.globalAlpha = 1;
        if (ended) return;
        // Which step this is: a row of beads in the corner.
        steps.forEach((s, i) => { p.oval(v.l + 5 + i * 5, v.t + 5, 1.7, 1.7, '#000a'); p.oval(v.l + 5 + i * 5, v.t + 5, 1.2, 1.2, i < at ? (scores[i] > 0.88 ? GOLD : scores[i] > 0.42 ? MINT : BAD) : i === at ? '#fff' : '#ffffff40'); });
        if (gate && wait <= 0) {
            // What to do is written here too, never smaller than can be read: a low window has no room for it above the picture.
            const big = Math.max(6.4, 19 / unit); const small = Math.max(3.8, 14 / unit); const lines = wrapped(how(), small, (v.r - v.l) * 0.88); const high = big * 1.5 + lines.length * small * 1.35 + small * 2.4; let y = 50 - high / 2;
            p.box(v.l, y, v.r - v.l, high, 0, '#000c'); y += big * 0.95; p.words(steps[at].title, 50, y, big, '#fff', { weight: 800, halo: '' }); y += big * 0.6 + small * 0.6;
            for (const l of lines) { p.words(l, 50, y, small, '#eee7da', { weight: 400, halo: '' }); y += small * 1.35; }
            if (gateFor > 0.35) p.words(touch ? 'Tap to begin' : 'Click or press Space to begin', 50, y + small * 0.5, small, GOLD, { weight: 700, halo: '' });
        }
    }
    function wrapped(text, px, wide) {
        cx.font = `400 ${px}px ${FONT}`; const out = ['']; for (const word of text.split(' ')) { const next = `${out[out.length - 1]} ${word}`.trim(); if (cx.measureText(next).width > wide && out[out.length - 1]) out.push(word); else out[out.length - 1] = next; } return out;
    }
    function frame(time) {
        if (stopped) return;
        if (!root.isConnected && last) { stop(); return; }
        const dt = last ? Math.min(0.05, Math.max(0, (time - last) / 1000)) : 0; last = time;
        const hold = !isOpen() || document.hidden || typing(document.activeElement);
        if (hold && !paused) letGo();
        paused = hold;
        if (!paused) {
            fit(); tick(dt);
            // A fault in the drawing never stops the craft: it is said once and the next picture is tried.
            if (cx && !stopped) { try { paint(); if (ended > 1.6 && !picture) picture = snap(); } catch (err) { if (!broke++) console.warn('[Worldkit] a picture of the workbench failed', err); cx.restore(); } }
        }
        if (!stopped) raf = requestAnimationFrame(frame);
    }
    /** What was made, as a small picture for the result card. */
    function snap() {
        try {
            const side = Math.min(cv.width, cv.height); const out = document.createElement('canvas'); out.width = 240; out.height = 240;
            out.getContext('2d').drawImage(cv, (cv.width - side) / 2, (cv.height - side) / 2, side, side, 0, 0, 240, 240); return out.toDataURL('image/jpeg', 0.85);
        } catch { return ' '; }
    }
    function stop() {
        if (stopped) return;
        stopped = true; cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey); window.removeEventListener('blur', letGo);
    }
    begin(); raf = requestAnimationFrame(frame);
    return {
        el: root, focus: () => cv.focus({ preventScroll: true }), stop, scores, ids: steps.map(s => s.id),
        state: { b, get play() { return play; }, get at() { return at; }, get gate() { return gate; }, get wait() { return wait; }, get ended() { return ended; }, get stopped() { return stopped; }, get unit() { return unit; }, size: () => [W, H] },
        /** Moves the bench on by hand, for tests. */
        run(ms) { for (let t = 0; t < ms && !stopped; t += 16) tick(0.016); }, paint: () => { if (cx) { fit(); paint(); } },
    };
}

/* ------------------------------------------------------------------ following a line by hand */

/** A line made smooth: the points in order with a curve through them (Catmull-Rom), about `gap` apart. `sharpAt` keeps corners. */
export function smooth(points, gap = 1) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
        const [a, q, r, s] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
        const n = Math.max(1, Math.round(Math.hypot(r[0] - q[0], r[1] - q[1]) / gap));
        for (let j = 0; j < n; j++) { const t = j / n; const f = (k) => 0.5 * (2 * q[k] + (r[k] - a[k]) * t + (2 * a[k] - 5 * q[k] + 4 * r[k] - s[k]) * t * t + (3 * q[k] - a[k] - 3 * r[k] + s[k]) * t * t * t); out.push([f(0), f(1)]); }
    }
    out.push(points[points.length - 1]);
    return out;
}
/** The same, with straight sides. */
export function straight(points, gap = 1) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) { const [q, r] = [points[i], points[i + 1]]; const n = Math.max(1, Math.round(Math.hypot(r[0] - q[0], r[1] - q[1]) / gap)); for (let j = 0; j < n; j++) out.push([q[0] + (r[0] - q[0]) * j / n, q[1] + (r[1] - q[1]) * j / n]); }
    out.push(points[points.length - 1]);
    return out;
}
/** A line that can be measured: its length, a point on it, and the nearest place on it to a point (looking only a little way along from `from`). */
export function track(points) {
    const len = [0]; for (let i = 1; i < points.length; i++) len.push(len[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const total = len[len.length - 1];
    const seg = (d) => { let lo = 0; let hi = len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m; } return lo; };
    return {
        points, total,
        at(d) { const i = seg(clamp(d, 0, total)); const j = Math.min(points.length - 1, i + 1); const k = clamp((clamp(d, 0, total) - len[i]) / Math.max(1e-6, len[j] - len[i])); return [points[i][0] + (points[j][0] - points[i][0]) * k, points[i][1] + (points[j][1] - points[i][1]) * k]; },
        dir(d) { const a = this.at(d - 0.8); const z = this.at(d + 0.8); return Math.atan2(z[1] - a[1], z[0] - a[0]); },
        near(x, y, from = 0, reach = total) { let best = from; let off = Infinity; for (let d = Math.max(0, from); d <= Math.min(total, from + reach) + 1e-6; d += 0.5) { const q = this.at(d); const e = Math.hypot(q[0] - x, q[1] - y); if (e < off) { off = e; best = d; } } return { d: best, off }; },
        part(a, z) { const out = [this.at(a)]; for (let i = 0; i < len.length; i++) if (len[i] > a && len[i] < z) out.push(points[i]); out.push(this.at(z)); return out; },
    };
}
