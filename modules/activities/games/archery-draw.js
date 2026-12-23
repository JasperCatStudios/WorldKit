import { sharp, soft } from '../../../src/sharpness.js';
import { targetAt, sightOf, driftOf, dropOf, helped, tired, EYE } from '../../../src/activity-archery-core.js';

/**
 * The picture of the Archery Range (fork): the lane, the targets, the weapon in your hands and the shots, drawn on a canvas. Everything
 * is drawn by code; a painted backdrop of the Content Kit goes behind the lane when there is one.
 */
export const LANES = Object.freeze({
    forest: { sky: ['#5fa8dd', '#d5ecf5'], land: ['#6c9a48', '#4d7a3a'], back: ['fe-forest'] },
    woods: { sky: ['#6a88c8', '#f3dcc8'], land: ['#a89a80', '#857a66'], back: ['bleach-forest'] },
    kingdom: { sky: ['#33509f', '#e8cfe0'], land: ['#5a9468', '#3f7455'], back: ['bc-forest'] },
    walls: { sky: ['#7fb2d0', '#e6ead8'], land: ['#93a06a', '#6f7f4e'], back: ['aot-forest'] },
});
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** @param {HTMLCanvasElement} canvas @param {object} s the round (activity-archery-core.js) @param {{ backdrop?: string, calm?: boolean }} o */
export function createArcheryPainter(canvas, s, { backdrop = '', calm = false } = {}) {
    const g = canvas.getContext('2d');
    if (!g) return null;
    const w = s.weapon; const lane = LANES[w.scene] || LANES.forest;
    const wood = w.wood || '#8a5a34'; const glow = w.glow || (w.look === 'fire' ? '#ff5a2e' : '');
    let W = 1; let H = 1; let zoom = 1; const cam = { x: 0, y: 0 }; let puffs = [];
    let bg = null;
    if (backdrop) { bg = new Image(); bg.src = backdrop; }

    const F = () => H * (H > W ? 1.95 : 2.5) * zoom;
    const level = () => H * 0.46;
    const put = (x, y, z) => { const f = F(); return { x: W / 2 + (f * x) / z + cam.x, y: level() - (f * (y - EYE)) / z + cam.y, k: f / z }; };
    const sight = (a) => ({ x: W / 2 + F() * a.x + cam.x, y: level() - F() * a.y + cam.y });
    const line = (a, b) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };
    const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fill(); };

    function size() {
        const r = canvas.getBoundingClientRect(); const q = sharp();
        if (r.width && (canvas.width !== Math.round(r.width * q) || canvas.height !== Math.round(r.height * q))) { canvas.width = Math.round(r.width * q); canvas.height = Math.round(r.height * q); }
        // The box on the screen may be scaled by the page; the layout size is what pointers are measured against.
        W = r.width || 1; H = r.height || 1;
        g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    }
    /** A bright ball of fire. */
    function ball(x, y, r) {
        const q = r * 2.2 * (calm ? 1 : 1 + 0.08 * Math.sin(s.t * 40)); const f = g.createRadialGradient(x, y, 0, x, y, q);
        for (const [at, c] of [[0, '#fff6d8'], [0.25, '#ffc163'], [0.5, '#ff5a2ee0'], [1, '#d6201000']]) f.addColorStop(at, c);
        g.fillStyle = f; disc(x, y, q);
    }
    /** Flames that lick up from a burnt place, and a little smoke. */
    function flames(x, y, r, k) {
        const t = calm ? s.t * 0.3 : s.t;
        for (let i = 0; i < 4; i++) { const u = (t * 0.7 + i * 0.25) % 1; g.fillStyle = `rgba(70,62,60,${0.32 * (1 - u) * k})`; disc(x + Math.sin(t * 2 + i * 2) * r * 0.5, y - r * (1 + u * 3.4), r * (0.3 + u * 0.7)); }
        for (const [c, m] of [['#e8361cd0', 1], ['#ff9a3ae0', 0.68], ['#ffe9a0', 0.38]]) for (let i = -2; i <= 2; i++) {
            const h = r * (1.9 - Math.abs(i) * 0.42) * m * k * (0.8 + 0.3 * Math.sin(t * 13 + i * 2.3)); const b = r * 0.36 * m; const q = x + i * b;
            g.fillStyle = c; g.beginPath(); g.moveTo(q - b, y + r * 0.25);
            g.quadraticCurveTo(q - b * 0.9, y - h * 0.4, q + Math.sin(t * 9 + i) * b * 0.6, y - h);
            g.quadraticCurveTo(q + b * 0.9, y - h * 0.4, q + b, y + r * 0.25); g.fill();
        }
    }
    function background(hz) {
        const sky = g.createLinearGradient(0, 0, 0, Math.max(10, hz)); sky.addColorStop(0, lane.sky[0]); sky.addColorStop(1, lane.sky[1]);
        g.fillStyle = sky; g.fillRect(0, 0, W, H);
        if (bg?.complete && bg.naturalWidth) {
            const h = H * 0.62 * zoom; const b = Math.max(W * zoom * 1.05, (h * bg.naturalWidth) / (bg.naturalHeight * 0.72));
            g.drawImage(bg, 0, bg.naturalHeight * 0.03, bg.naturalWidth, bg.naturalHeight * 0.72, W / 2 - b / 2 + cam.x * 0.5, hz - h * 0.93, b, h);
        } else {
            for (const [a, high, c] of [[0.25, 0.2, 0.22], [0.5, 0.12, 0.36]]) {
                g.fillStyle = `rgba(40,70,80,${c})`; g.beginPath(); g.moveTo(0, hz + 2);
                for (let i = 0; i <= 24; i++) g.lineTo((i / 24) * W, hz - H * high * zoom * (0.45 + 0.55 * Math.abs(Math.sin(i * a * 2.1 + a * 9))));
                g.lineTo(W, hz + 2); g.fill();
            }
            for (let i = 0; i < 15; i++) { const p = put((i - 7) * 5.4 + Math.sin(i * 7) * 1.5, 0, 48); g.fillStyle = '#3b5b36'; g.beginPath(); g.moveTo(p.x - p.k * 1.8, p.y + 3); g.lineTo(p.x, p.y - p.k * (5 + Math.sin(i * 5) * 1.2)); g.lineTo(p.x + p.k * 1.8, p.y + 3); g.fill(); }
        }
        const land = g.createLinearGradient(0, hz, 0, H); land.addColorStop(0, lane.land[0]); land.addColorStop(1, lane.land[1]);
        g.fillStyle = land; g.fillRect(0, hz, W, H);
        g.fillStyle = 'rgba(255,255,255,.045)';
        for (let z = 6; z < 60; z += 4) { const a = put(0, 0, z); const b = put(0, 0, z + 2); g.fillRect(0, b.y, W, a.y - b.y); }
        g.strokeStyle = 'rgba(255,250,225,.5)'; g.lineWidth = 2;
        for (const x of [-3.4, 3.4]) line(put(x, 0, 2.5), put(x, 0, 46));
        for (const z of [10, 20, 30, 40]) for (const x of [-3.4, 3.4]) {
            const a = put(x, 0, z); const b = put(x, 0.7, z); g.strokeStyle = '#efe3c4'; g.lineWidth = Math.max(2, a.k * 0.07); line(a, b);
            if (x > 0) { g.fillStyle = '#fff'; g.font = `600 ${clamp(a.k * 0.42, 10, 22)}px system-ui`; g.textAlign = 'left'; g.fillText(`${z} m`, b.x + 6, b.y + 4); }
        }
        // The flag shows the wind.
        const a = put(-3.4, 0, 9); const b = put(-3.4, 2.7, 9); g.strokeStyle = '#5b4632'; g.lineWidth = 3; line(a, b);
        const side = Math.sign(s.wind) || 1; const long = a.k * 0.24 * Math.min(5, Math.abs(s.wind)); const hang = a.k * 0.75 * Math.max(0, 1 - Math.abs(s.wind) / 2); const wave = (i) => (calm ? 0 : Math.sin(s.t * 7 - i * 0.8) * a.k * 0.05 * (i / 8));
        g.fillStyle = '#d6493c'; g.beginPath(); g.moveTo(b.x, b.y);
        for (let i = 0; i <= 8; i++) g.lineTo(b.x + (side * (long + 4) * i) / 8, b.y + wave(i) + (hang * i) / 8);
        for (let i = 8; i >= 0; i--) g.lineTo(b.x + (side * (long + 4) * i) / 8, b.y + a.k * 0.42 * (1 - i / 16) + wave(i) + (hang * i) / 8);
        g.fill();
    }
    function target() {
        const T = s.target; const p = targetAt(T); const c = put(p.x, p.y, T.z); const R = T.r * c.k; const foot = put(p.x, 0, T.z);
        if (T.move === 'swing') { g.strokeStyle = '#5b4632'; g.lineWidth = 2; line(put(0, 5, T.z), c); } else {
            g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(foot.x, foot.y, R, R * 0.22, 0, 0, 7); g.fill();
            g.strokeStyle = '#6b4d30'; g.lineWidth = Math.max(2, R * 0.13); for (const q of [-0.6, 0.6]) line({ x: c.x + q * R * 0.3, y: c.y }, { x: foot.x + q * R * 1.2, y: foot.y });
        }
        for (const [k, col] of T.gold ? [[1, '#7a5a1c'], [0.94, '#e7b93a'], [0.7, '#fff0b0'], [0.45, '#d99a1e'], [0.2, '#fff']] : [[1, '#6b5335'], [0.94, '#f2ead6'], [0.76, '#2f3136'], [0.56, '#3f86c4'], [0.36, '#d6493c'], [0.17, '#ffd84a']]) { g.fillStyle = col; disc(c.x, c.y, R * k); }
        for (const q of s.stuck) {
            const a = put(p.x + q.dx, p.y + q.dy, T.z);
            if (w.look === 'fire') {
                const r = R * 0.3; const f = g.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 1.5);
                for (const [at, col] of [[0, '#120a08'], [0.55, '#2a1812e8'], [0.8, '#5a2a1690'], [1, '#5a2a1600']]) f.addColorStop(at, col);
                g.fillStyle = f; disc(a.x, a.y, r * 1.5);
                g.strokeStyle = `rgba(255,120,50,${0.5 + (calm ? 0 : 0.3 * Math.sin(s.t * 8))})`; g.lineWidth = 2; g.beginPath(); g.arc(a.x, a.y, r * 0.95, 0, 7); g.stroke();
                flames(a.x, a.y, r, clamp(1.25 - s.burn * 0.45, 0.35, 1));
            } else if (w.look === 'gun') { g.fillStyle = '#15120f'; disc(a.x, a.y, Math.max(2.5, R * 0.06)); } else {
                const l = Math.max(9, R * 0.5); g.strokeStyle = glow || '#4a3322'; g.lineWidth = Math.max(2, R * 0.05); line(a, { x: a.x + l * 0.35, y: a.y - l * 0.25 });
                g.fillStyle = glow || '#c94f3f'; disc(a.x + l * 0.35, a.y - l * 0.25, Math.max(2.5, R * 0.07));
            }
        }
        if (T.move === 'bob') {
            const a = put(-1.9, 0.95, T.z - 0.3); const b = put(1.9, 0, T.z - 0.3); const bw = (b.x - a.x) / 6; const bh = (b.y - a.y) / 2; g.strokeStyle = '#8a6f38'; g.lineWidth = 1.5;
            for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { g.fillStyle = (i + r) % 2 ? '#b99a55' : '#c9ab63'; g.beginPath(); g.roundRect(a.x + i * bw + (r ? 0 : bw * 0.12), a.y + r * bh, Math.max(1, bw - 2), Math.max(1, bh - 2), 5); g.fill(); g.stroke(); }
        }
        if (!s.shots.length) { g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 14px system-ui'; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillText(`${T.z} m`, c.x, c.y - R - 8); g.shadowBlur = 0; }
    }
    function shots() {
        for (const a of s.shots) if (!a.done) {
            g.strokeStyle = glow ? `${glow}66` : 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); a.trail.forEach((q, i) => { const p = put(...q); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.stroke();
            const p = put(a.x, a.y, a.z);
            if (w.look === 'fire') { ball(p.x, p.y, Math.max(5, p.k * 0.16)); continue; }
            const l = Math.hypot(a.vx, a.vy, a.vz) || 1; const b = put(a.x - (a.vx / l) * 1.1, a.y - (a.vy / l) * 1.1, Math.max(0.5, a.z - (a.vz / l) * 1.1));
            if (glow) { g.shadowColor = glow; g.shadowBlur = soft(14); } g.lineCap = 'round'; g.strokeStyle = glow || (w.look === 'gun' ? '#ffe2a0' : '#5b4028'); g.lineWidth = clamp(b.k * 0.035, 1.6, 14); line(p, b); g.shadowBlur = 0;
        }
    }
    function sights() {
        const { x, y } = sight(sightOf(s)); const d = Math.min(1, s.draw); const col = tired(s) ? '#ff9a80' : d >= 1 ? '#8dffc0' : '#fff'; const r = 30 - 12 * d;
        g.save(); g.shadowColor = '#000'; g.shadowBlur = 4; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); disc(x, y, 2.6);
        if (!helped(s)) { g.font = '600 11px system-ui'; g.textAlign = 'left'; g.globalAlpha = 0.4 + 0.6 * d; for (const z of [15, 25, 35]) { const m = y + F() * dropOf(s, z); if (m - y < 4) continue; line({ x: x - 9, y: m }, { x: x + 9, y: m }); g.fillText(String(z), x + 13, m + 4); } g.globalAlpha = 1; }
        if (s.aim === 'taps' && s.wait <= 0) { g.lineWidth = 3; g.globalAlpha = 0.9; if (s.sweep.stage === 'x') line({ x, y: H * 0.14 }, { x, y: H * 0.85 }); else { line({ x, y: H * 0.2 }, { x, y: H * 0.75 }); line({ x: x - H * 0.25, y }, { x: x + H * 0.25, y }); } g.globalAlpha = 1; }
        if (helped(s) && Math.abs(s.wind) > 0.4 && s.difficulty !== 'hard') { const q = F() * driftOf(s); g.setLineDash([4, 4]); line({ x, y }, { x: x + q, y }); g.setLineDash([]); g.fillStyle = '#ffd65a'; disc(x + q, y, 5); }
        if (d > 0) { g.lineWidth = 5; g.strokeStyle = '#0007'; g.beginPath(); g.arc(x, y, r + 9, -1.57, 4.71); g.stroke(); g.strokeStyle = col; g.beginPath(); g.arc(x, y, r + 9, -1.57, -1.57 + 6.28 * d); g.stroke(); }
        g.restore();
    }
    function hands() {
        const a = sight(sightOf(s)); const d = Math.min(1, s.draw); const S = Math.min(W * 1.1, H) * 0.42;
        const x = W * 0.5 + (a.x - W / 2) * 0.3; const y = H * 1.02 - S * 0.12 + (a.y - H * 0.45) * 0.12;
        g.save(); g.translate(x, y); g.rotate(Math.atan2(a.x - x, y - a.y)); g.lineCap = 'round';
        if (w.look === 'fire') {
            const skin = '#e9bd98'; g.fillStyle = '#17161a'; g.beginPath(); g.moveTo(-S * 0.13, S * 0.4); g.lineTo(-S * 0.1, -S * 0.06); g.lineTo(S * 0.1, -S * 0.06); g.lineTo(S * 0.13, S * 0.4); g.fill();
            g.fillStyle = '#f2efe8'; g.fillRect(-S * 0.1, -S * 0.085, S * 0.2, S * 0.03);
            for (const [t, c] of [[0.062, '#a87552'], [0.05, skin]]) { g.strokeStyle = c; g.lineWidth = S * t; for (const [p, q, r] of [[-0.065, -0.085, -0.4], [-0.022, -0.028, -0.44], [0.022, 0.03, -0.435], [0.063, 0.086, -0.385]]) line({ x: S * p, y: -S * 0.2 }, { x: S * q, y: S * r }); line({ x: -S * 0.07, y: -S * 0.12 }, { x: -S * 0.17, y: -S * 0.24 }); }
            g.fillStyle = skin; g.beginPath(); g.roundRect(-S * 0.09, -S * 0.25, S * 0.18, S * 0.19, S * 0.05); g.fill();
            if (!s.shots.length && d > 0) ball(0, -S * 0.5, S * (0.03 + 0.09 * d));
        } else if (w.look === 'gun') {
            g.fillStyle = '#3e4248'; g.fillRect(-S * 0.035, -S * 0.95, S * 0.07, S * 0.8); g.fillStyle = '#6a4a30'; g.beginPath(); g.moveTo(-S * 0.07, -S * 0.55); g.lineTo(S * 0.07, -S * 0.55); g.lineTo(S * 0.12, S * 0.3); g.lineTo(-S * 0.12, S * 0.3); g.fill();
        } else {
            if (glow) { g.shadowColor = glow; g.shadowBlur = soft(16); }
            const b = S * (0.82 - 0.12 * d); const tip = -S * 0.3 + S * (0.03 + 0.16 * d); const nock = tip + S * 0.42 * d;
            g.strokeStyle = wood; g.lineWidth = S * 0.045; g.beginPath(); g.moveTo(-b, tip); g.quadraticCurveTo(-b * 0.5, -S * 0.52, 0, -S * 0.47); g.quadraticCurveTo(b * 0.5, -S * 0.52, b, tip); g.stroke();
            if (!glow) { g.strokeStyle = '#2d2018'; g.lineWidth = S * 0.06; line({ x: -S * 0.07, y: -S * 0.475 }, { x: S * 0.07, y: -S * 0.475 }); }
            g.strokeStyle = glow ? '#fff' : '#efe6d2'; g.lineWidth = 2; g.beginPath(); g.moveTo(-b, tip); g.lineTo(0, nock); g.lineTo(b, tip); g.stroke();
            if (!s.shots.length) {
                g.strokeStyle = glow || '#c9a071'; g.lineWidth = S * 0.02; line({ x: 0, y: nock }, { x: 0, y: nock - S * 0.78 });
                g.fillStyle = glow || '#8d959c'; g.beginPath(); g.moveTo(-S * 0.025, nock - S * 0.77); g.lineTo(0, nock - S * 0.86); g.lineTo(S * 0.025, nock - S * 0.77); g.fill();
                if (!glow) { g.fillStyle = '#c94f3f'; g.fillRect(-S * 0.03, nock - S * 0.12, S * 0.022, S * 0.1); g.fillRect(S * 0.008, nock - S * 0.12, S * 0.022, S * 0.1); }
            }
        }
        g.restore();
    }
    return {
        draw(dt) {
            size();
            // While a shot flies the eye goes to the target.
            const away = s.shots.length > 0; const T = s.target; const k = Math.min(1, dt * (calm ? 60 : 5)); let to = { x: 0, y: 0 };
            zoom += ((away ? (calm ? 1.25 : 1.6) : 1) - zoom) * k;
            if (away) { const p = targetAt(T); const f = F() / T.z; to = { x: -f * p.x * 0.85, y: f * (p.y - EYE) * 0.85 }; }
            cam.x += (to.x - cam.x) * k; cam.y += (to.y - cam.y) * k;
            background(level() + cam.y); target();
            for (const p of puffs) { p.t += dt; const a = put(p.x, 0, p.z); g.fillStyle = `rgba(225,210,170,${0.7 * Math.max(0, 1 - p.t / 0.8)})`; for (let i = 0; i < 5; i++) disc(a.x + (i - 2) * a.k * 0.2 * (1 + p.t * 2), a.y - a.k * p.t * 0.6 * (1 + (i % 2)), a.k * 0.16 * (1 + p.t * 2)); }
            puffs = puffs.filter(p => p.t < 0.8);
            shots(); if (!away && !s.over) sights(); if (!away || s.shots[0].z < 4) hands();
        },
        puff(x, z) { puffs.push({ x, z, t: 0 }); },
        /** The aim for a point of the picture, 0 to 1 across and down, and the other way round. */
        aimOf: (u, v) => ({ x: (u * W - W / 2 - cam.x) / F(), y: (level() + cam.y - v * H) / F() }),
        whereIs: (a) => { const p = sight(a); return { x: p.x / W, y: p.y / H }; },
        /** How much the aim changes for a movement of so many pixels. */
        turn: (dx, dy) => ({ x: dx / F(), y: -dy / F() }),
        stop() { if (bg) bg.src = ''; bg = null; puffs = []; },
    };
}
