import { WASD } from '../../../src/action-button.js';
import { sharp, soft } from '../../../src/sharpness.js';
import { touchDevice } from '../../../src/touch-ease.js';
import { DIRS, judge, passed, multiplier, lastAt } from '../../../src/activity-rhythm-core.js';

/**
 * The screen of the Rhythm Duel (fork): four lanes around the partner, the strikes sliding in, the arrow buttons and the keys. It plays
 * one bout and says what happens; the sounds, the talk, the pay and the result card are rhythm-ui.js's. Everything is drawn here.
 * stop() takes everything off the page again, and the song with it.
 */
const el = (tag, className, text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const VEC = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
const ARROW = { up: '▲', right: '▶', down: '▼', left: '◀' };
const COLOR = { up: '#4aa8ff', right: '#ff6b6b', down: '#4fd17a', left: '#ffcc33' };
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left' };
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
const FONT = 'system-ui, sans-serif';

/**
 * @param {{ bout: object, style: object, song?: { buffer: AudioBuffer, audio: AudioContext, volume: number, endMs?: number } | null, backdrop?: string, calm?: boolean, rival?: string, face?: HTMLElement|null,
 *           isOpen?: () => boolean, onEvent?: (e: object) => void, onOver?: () => void }} o endMs: where a song that is cut short fades out
 */
export function createRhythmStage({ bout: b, style, song = null, backdrop = '', calm = false, rival = '', face = null, isOpen = () => true, onEvent = () => {}, onOver = () => {} }) {
    const box = el('div', 'snpc-fishing-box');
    const root = el('div', 'snpc-fly snpc-rhythm');
    root.tabIndex = 0;
    root.setAttribute('role', 'application');
    root.dataset.action = 'event'; root.dataset.steer = WASD; root.addEventListener('wk-action', () => press('any'));
    root.setAttribute('aria-label', 'Rhythm duel: press the arrow key of each strike as it lands in its box.');
    const canvas = el('canvas', 'snpc-fly-view'); canvas.setAttribute('aria-hidden', 'true');
    const count = el('div', 'snpc-fly-count'); const points = el('div', 'snpc-fly-points');
    const middle = el('div', 'snpc-rhythm-face'); if (face) middle.append(face); else middle.append(el('span', '', [...rival][0]?.toUpperCase() || '✦'));
    root.append(canvas, middle, count, points);
    const pads = el('div', 'snpc-pads is-cross');
    const pad = {};
    for (const d of DIRS) { const p = el('button', `snpc-pad way-${d}`, ARROW[d]); p.type = 'button'; p.setAttribute('aria-label', d); p.style.setProperty('--way', COLOR[d]); pad[d] = p; pads.append(p); }
    // A keyboard needs no buttons, and the picture has the room.
    pads.hidden = !touchDevice();
    box.append(root, pads);
    const cx = canvas.getContext?.('2d');
    const scene = backdrop ? new Image() : null; if (scene) scene.src = backdrop;

    /* ---- the clock: the song's own when there is one, so the strikes stay on its beat ---- */
    let source = null; let songAt = 0; let clock = 0; let paused = false; let late = 0;
    if (song) {
        const { audio, buffer } = song;
        const lead = Math.max(0, b.travel(0) - b.cues[0].at) / 1000 + 0.6;
        const gain = audio.createGain(); gain.gain.value = song.volume;
        source = audio.createBufferSource(); source.buffer = buffer; source.connect(gain).connect(audio.destination);
        songAt = audio.currentTime + lead; source.start(songAt);
        if (song.endMs) { const end = songAt + song.endMs / 1000; gain.gain.setValueAtTime(song.volume, end); gain.gain.linearRampToValueAtTime(0, end + 0.9); source.stop(end + 1); }
        late = (audio.outputLatency || audio.baseLatency || 0) * 1000;
    }
    const now = () => (song ? (song.audio.currentTime - songAt) * 1000 - late : clock);
    /** A window that is hidden or closed for a moment stops the bout, and the song with it. */
    function hold(on) { if (on === paused) return; paused = on; if (song) { if (on) song.audio.suspend?.(); else song.audio.resume?.(); } }

    /* ---- the controls ---- */
    const flash = {}; let fx = [];
    const spot = (g, d, more = 0) => ({ x: g.x + VEC[d][0] * (g.slot + more), y: g.y + VEC[d][1] * (g.slot + more) });
    const pop = (d, text, color, more = 0, spark = '') => { const at = spot(geo(), d, more); fx.push({ ...at, text, color, spark, born: performance.now() }); };
    function press(d) {
        if (done || paused || !isOpen()) return;
        const e = judge(b, d, now()); d = e.dir;
        flash[d] = performance.now();
        pop(d, { perfect: 'Perfect', good: 'Good', early: 'Early', late: 'Late', feint: `A ${style.feint}! Let ✕ pass`, air: 'Too early' }[e.type], e.type === 'perfect' ? COLOR[d] : e.type === 'air' ? '#bbb' : e.type === 'feint' ? '#ffb0a0' : '#fff', 0, e.cue && e.type !== 'feint' ? COLOR[d] : '');
        onEvent(e);
    }
    for (const d of DIRS) {
        pad[d].addEventListener('pointerdown', (e) => { e.preventDefault(); pad[d].classList.add('is-down'); press(d); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) pad[d].addEventListener(ev, () => pad[d].classList.remove('is-down'));
        pad[d].addEventListener('contextmenu', e => e.preventDefault());
    }
    root.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        e.preventDefault(); root.focus({ preventScroll: true });
        const at = root.getBoundingClientRect(); const dx = e.clientX - at.left - at.width / 2; const dy = e.clientY - at.top - at.height / 2;
        press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    });
    root.addEventListener('contextmenu', e => e.preventDefault());
    const onKey = (e) => {
        if (!box.isConnected) { stop(); return; }
        const d = KEYS[e.code];
        if (!d || !isOpen() || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (!e.repeat) press(d);
    };
    document.addEventListener('keydown', onKey);

    /* ---- the picture ---- */
    let w = 0; let h = 0;
    function fit() {
        const k = sharp(); const cw = root.clientWidth || 420; const ch = root.clientHeight || 420;
        if (cw === w && ch === h && canvas.width === Math.round(w * k)) return;
        w = cw; h = ch; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); cx.setTransform(k, 0, 0, k, 0, 0);
        const g = geo(); middle.style.width = middle.style.height = `${Math.round(g.r * 2 - 4)}px`;
    }
    const geo = () => { const m = Math.min(w || 420, h || 420); const s = Math.max(15, m * 0.052); const r = m * 0.135; return { x: (w || 420) / 2, y: (h || 420) / 2, r, s, slot: r + s * 1.4, far: { x: Math.min((w || 420) / 2 - s * 1.3, m * 0.8), y: (h || 420) / 2 - s * 1.3 } }; };
    const reach = (g, d) => (d === 'up' || d === 'down' ? g.far.y : g.far.x);
    function cap(x, y, s, d, look) {
        cx.save(); cx.translate(x, y); cx.beginPath(); cx.roundRect?.(-s, -s, s * 2, s * 2, s * 0.35); if (!cx.roundRect) cx.rect(-s, -s, s * 2, s * 2);
        cx.textAlign = 'center'; cx.textBaseline = 'middle';
        if (look === 'feint') {
            cx.fillStyle = '#5558'; cx.fill(); cx.setLineDash([5, 4]); cx.strokeStyle = '#ddd'; cx.lineWidth = 2.5; cx.stroke(); cx.setLineDash([]);
            cx.fillStyle = '#eee'; cx.font = `700 ${Math.round(s * 1.1)}px ${FONT}`; cx.fillText('✕', 0, 1);
        } else if (look === 'slot') {
            cx.fillStyle = '#000a'; cx.fill(); cx.strokeStyle = COLOR[d]; cx.lineWidth = 3; cx.stroke(); cx.fillStyle = `${COLOR[d]}99`; cx.font = `700 ${Math.round(s)}px ${FONT}`; cx.fillText(ARROW[d], 0, 1);
        } else {
            cx.fillStyle = COLOR[d]; cx.shadowColor = COLOR[d]; cx.shadowBlur = soft(look === 'lit' ? 26 : 10); cx.fill(); cx.shadowBlur = 0; cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.stroke();
            cx.fillStyle = '#111'; cx.font = `800 ${Math.round(s * 1.05)}px ${FONT}`; cx.fillText(ARROW[d], 0, 1);
        }
        cx.restore();
    }
    function draw(at) {
        if (!cx) return;
        fit();
        const g = geo(); const t = performance.now(); const lit = d => flash[d] && t - flash[d] < 120;
        cx.clearRect(0, 0, w, h);
        const glow = cx.createRadialGradient(g.x, g.y, g.r, g.x, g.y, Math.max(w, h) * 0.7); glow.addColorStop(0, '#3a3444'); glow.addColorStop(1, '#15131b'); cx.fillStyle = glow; cx.fillRect(0, 0, w, h);
        if (scene?.complete && scene.naturalWidth) { const k = Math.max(w / scene.naturalWidth, h / scene.naturalHeight); cx.globalAlpha = 0.45; cx.drawImage(scene, (w - scene.naturalWidth * k) / 2, (h - scene.naturalHeight * k) / 2, scene.naturalWidth * k, scene.naturalHeight * k); cx.globalAlpha = 1; }
        // The training ring on the floor.
        cx.strokeStyle = '#ffffff1c'; cx.lineWidth = 2; for (const k of [0.62, 0.92]) { cx.beginPath(); cx.arc(g.x, g.y, Math.min(w, h) / 2 * k, 0, Math.PI * 2); cx.stroke(); }
        cx.lineCap = 'round';
        for (const d of DIRS) { const [vx, vy] = VEC[d]; const far = reach(g, d); cx.strokeStyle = COLOR[d] + (lit(d) ? 'aa' : '2c'); cx.lineWidth = g.s * 2.4; cx.beginPath(); cx.moveTo(g.x + vx * g.slot, g.y + vy * g.slot); cx.lineTo(g.x + vx * far, g.y + vy * far); cx.stroke(); }
        cx.lineCap = 'butt';
        const beat = calm ? 0 : Math.min(1, b.streak / 40) * 4; cx.strokeStyle = b.streak >= 10 ? '#ffd65a' : '#ffffff88'; cx.lineWidth = 3 + beat; cx.beginPath(); cx.arc(g.x, g.y, g.r, 0, Math.PI * 2); cx.stroke();
        for (const d of DIRS) { const p = spot(g, d); cap(p.x, p.y, g.s * 1.08, d, lit(d) ? 'lit' : 'slot'); }
        for (let i = b.cues.length - 1; i >= 0; i--) {
            const q = b.cues[i]; if (q.judged) continue;
            const left = (q.at - at) / b.travel(q.at); if (left > 1.02 || left < -0.2) continue;
            const far = g.slot + (reach(g, q.dir) - g.slot) * Math.max(-0.15, left);
            cx.globalAlpha = left < 0 ? Math.max(0, 1 + left * 5) : 1; cap(g.x + VEC[q.dir][0] * far, g.y + VEC[q.dir][1] * far, g.s, q.dir, q.feint ? 'feint' : 'strike'); cx.globalAlpha = 1;
        }
        fx = fx.filter(f => t - f.born < 700);
        for (const f of fx) {
            const a = (t - f.born) / 700;
            if (f.spark && !calm) { cx.strokeStyle = f.spark; cx.globalAlpha = 1 - a; cx.lineWidth = 3; cx.beginPath(); cx.arc(f.x, f.y, 12 + 30 * a, 0, Math.PI * 2); cx.stroke(); }
            cx.globalAlpha = 1 - a * a; cx.font = `700 16px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; const half = cx.measureText(f.text).width / 2 + 6; const x = clamp(f.x, half, w - half); const y = f.y > g.y + 1 ? Math.min(h - 12, f.y + g.s * 1.5 + 14 + 10 * a) : Math.max(20, f.y - g.s * 1.4 - 14 * a);
            cx.lineWidth = 4; cx.strokeStyle = '#000c'; cx.strokeText(f.text, x, y); cx.fillStyle = f.color; cx.fillText(f.text, x, y);
        }
        cx.globalAlpha = 1; cx.fillStyle = '#ffffff22'; cx.fillRect(0, h - 5, w, 5); cx.fillStyle = '#6fd6ae'; cx.fillRect(0, h - 5, w * clamp(at / lastAt(b), 0, 1), 5);
    }
    const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    function words() { put(count, `Streak ${b.streak} · x${multiplier(b)}`); put(points, `${b.points.toLocaleString('en')} points`); }

    let raf = 0; let last = 0; let done = false;
    function frame(time) {
        if (done) return;
        if (!box.isConnected) { if (last) { stop(); return; } }
        const dt = last ? Math.min(100, time - last) : 0;
        last = time;
        hold(!isOpen() || document.hidden);
        if (!paused) {
            clock += dt;
            const at = now();
            for (const e of passed(b, at)) { pop(e.dir, e.type === 'read' ? 'Let it pass +50' : 'Missed', e.type === 'read' ? '#ddd' : '#ff9d9d', 34); onEvent(e); }
            draw(at); words();
            if (b.over) { stop(); onOver(); return; }
        }
        raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    function stop() {
        if (done) return;
        done = true; cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKey);
        try { source?.stop(); } catch { /* already over */ }
    }
    return { el: box, focus: () => root.focus({ preventScroll: true }), now, press, stop };
}
