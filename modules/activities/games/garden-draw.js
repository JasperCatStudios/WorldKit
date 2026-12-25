import { sharp, soft } from '../../../src/sharpness.js';
import { STREAK, isReady, lookOf, qualityOf } from '../../../src/activity-garden-core.js';

/**
 * The picture of the garden (fork): six beds drawn by code on a canvas, with plants that droop when they are dry, weeds, beetles, brown
 * leaves and the bee. A painted backdrop of the Content Kit goes behind the fence when there is one. The places of things on the picture
 * are worked out here too, for the hand that touches them.
 */
export const GARDENS = Object.freeze({
    fe: { sky: ['#8fc3de', '#e9f1dc'], soil: '#6b4a33', land: '#7da35a', back: ['fe-forest'] },
    bleach: { sky: ['#9db8d8', '#f6e3d0'], soil: '#5f4a3c', land: '#a7a184', back: ['bleach-town'] },
    bc: { sky: ['#33509f', '#e8cfe0'], soil: '#463a55', land: '#4f8660', back: ['bc-forest'] },
    aot: { sky: ['#9ab7c6', '#ece6cf'], soil: '#6d5138', land: '#8c9860', back: ['aot-town'] },
});
export const gardenOf = (world) => GARDENS[world] || GARDENS.fe;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const shade = (c, k) => { const n = parseInt(c.slice(1), 16); const f = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

/* ---- where things are, in pixels of a picture W by H; s is the size of a bed */
export const colsOf = (W, H) => (H > W ? 2 : 3);
export function bedAt(b, W, H) { const c = colsOf(W, H); const r = 6 / c; const cw = W / c; const top = H * (H > W ? 0.2 : 0.27); const rh = (H - top) / r; return { x: cw * ((b % c) + 0.5), y: top + rh * (Math.floor(b / c) + (H > W ? 0.6 : 0.62)), s: Math.min(cw * 0.4, rh * 0.46) }; }
export const weedAt = (a, w) => ({ x: a.x + w.x * a.s, y: a.y });
export const bugAt = (a, b, grow) => ({ x: a.x + Math.cos(b.a) * a.s * b.r * 1.3, y: a.y - a.s * (0.25 + grow * 0.8) + Math.sin(b.a * 1.7) * a.s * b.r * 0.6 });
export const deadAt = (a, d, grow) => ({ x: a.x + d.s * a.s * 0.42, y: a.y - a.s * (0.12 + grow * 1.1 * d.h) });
export const beeAt = (a, bee, grow) => ({ x: a.x + Math.cos(bee.a) * a.s * 0.7, y: a.y - a.s * (1 + grow * 0.4) + Math.sin(bee.a * 2) * a.s * 0.2 });

/** A painter, or null when the browser has no canvas. draw() takes: { t, dt, beds: [{ plot, pot, grow, jump, lift } or null], sel, keys, can, night, caring } */
export function createGardenPainter(canvas, world, { backdrop = '', calm = false } = {}) {
    const g = canvas.getContext('2d');
    if (!g) return null;
    const w = gardenOf(world); let W = 1; let H = 1; let t = 0;
    let bg = null; if (backdrop) { bg = new Image(); bg.src = backdrop; }
    let bits = []; let pops = []; let drops = [];
    const oval = (x, y, a, b, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, Math.max(0, a), Math.max(0, b), r, 0, 7); g.fill(); };
    function leaf(x, y, len, ang, c, wide = 0.38) {
        g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * wide, len, 0); g.quadraticCurveTo(len * 0.5, len * wide, 0, 0); g.fill();
        g.strokeStyle = '#0002'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.85, 0); g.stroke(); g.restore();
    }
    function plant(b, x, y, s) {
        const look = lookOf(b.plot); const k = b.grow; const wet = b.pot ? b.pot.wet : 0.8; const dry = wet < 0.4 ? 1 - wet / 0.4 : 0; const sad = dry * 0.5 + (wet > 1 ? 0.25 : 0);
        const sw = calm ? 0 : Math.sin(t * 1.4 + b.plot.bed * 1.7) * 0.04; const gr = dry > 0.4 ? '#8f9a55' : '#4f8f46'; const own = (c) => (dry > 0.4 ? '#9a9f5c' : c);
        const h = s * (0.25 + k * 1.25) * (1 - sad * 0.18) * (1 + 0.12 * Math.sin(b.jump * 9) * b.jump); const ripe = clamp((k - 0.45) / 0.4, 0, 1);
        const top = { x: x + h * (sw + sad * 0.35), y: y - h }; const along = (u) => ({ x: x + (top.x - x) * u * u, y: y - h * u });
        const stem = (c, wd) => { g.strokeStyle = c; g.lineWidth = Math.max(2, s * wd); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * 0.6, top.x, top.y); g.stroke(); };
        if (look.kind === 'flower') {
            stem('#4b7d3e', 0.05);
            for (let i = 0; i < 4; i++) { const q = along(0.2 + i * 0.17); leaf(q.x, q.y, s * (0.24 + k * 0.2), (i % 2 ? Math.PI + 0.5 : -0.5) + (i % 2 ? -1 : 1) * sad * 1.1, gr); }
            const r = s * (0.08 + 0.24 * ripe);
            if (ripe > 0) { for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + ring * 0.45; oval(top.x + Math.cos(a) * r * (0.62 - ring * 0.25), top.y + Math.sin(a) * r * (0.62 - ring * 0.25), r * 0.5, r * 0.34, shade(look.col, ring ? 0.12 : -0.12), a); } oval(top.x, top.y, r * 0.24, r * 0.24, '#f3d469'); } else oval(top.x, top.y, s * 0.06, s * 0.1, shade(look.col, -0.1));
        } else if (look.kind === 'leafy') for (let i = 0; i < 9; i++) leaf(x, y - s * 0.03, h * (0.95 - Math.abs(i - 4) * 0.07), -Math.PI / 2 + (i - 4) * 0.33 * (1 + sad * 0.7) + sw, shade(dry > 0.4 ? '#8f9a55' : look.col, ((i % 3) - 1) * 0.12), 0.24);
        else if (look.kind === 'cabbage') {
            const r = s * (0.16 + k * 0.42); const c = dry > 0.4 ? '#a5a668' : look.col;
            for (let i = 0; i < 7; i++) leaf(x, y, r * 1.5 * (1 - sad * 0.2), -Math.PI * (0.06 + (i / 6) * 0.88), shade(c, -0.18), 0.42);
            for (let i = 0; i < 4; i++) oval(x + (i - 1.5) * r * 0.14, y - r * 0.5, r * (0.72 - i * 0.12), r * (0.62 - i * 0.1), shade(c, i * 0.1 - 0.05));
        } else if (look.kind === 'mushroom') for (const [dx, m] of [[-0.34, 0.55], [0.36, 0.68], [0, 1]]) {
            const hh = h * 0.75 * m; const xx = x + dx * s; const cr = s * (0.12 + 0.3 * k) * m; if (k > 0.4) { g.shadowColor = look.col; g.shadowBlur = soft(16); }
            g.fillStyle = '#eadfd0'; g.beginPath(); g.moveTo(xx - cr * 0.26, y); g.lineTo(xx - cr * 0.17, y - hh); g.lineTo(xx + cr * 0.17, y - hh); g.lineTo(xx + cr * 0.26, y); g.fill();
            g.fillStyle = dry > 0.4 ? shade(look.col, -0.3) : look.col; g.beginPath(); g.ellipse(xx, y - hh, cr, cr * 0.75, sad * 0.4, Math.PI, 0); g.fill(); g.shadowBlur = 0; for (const q of [-0.5, 0, 0.45]) oval(xx + q * cr, y - hh - cr * 0.32, cr * 0.1, cr * 0.1, '#ffffffb0');
        } else {
            const tree = look.kind === 'tree'; stem(tree ? '#6a4a32' : '#5b7a3e', tree ? 0.11 : 0.06); const n = tree ? 5 : 6;
            for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; const r = s * (0.14 + 0.24 * k); oval(top.x + Math.cos(a) * r * (tree ? 1.15 : 0.85), top.y + r * 0.5 + Math.sin(a) * r * 0.55 + sad * s * 0.1, r * 0.75, r * 0.75, shade(own(tree ? look.col : '#4f8f46'), ((i % 3) - 1) * 0.1)); }
            if (ripe > (tree ? 0.6 : 0)) for (let i = 0; i < 7; i++) { const a = i * 2.4; const r = s * 0.4 * Math.sqrt((i + 1) / 8); const fx = top.x + Math.cos(a) * r; const fy = top.y + s * 0.12 + Math.sin(a) * r * 0.7; oval(fx, fy, s * 0.065 * (tree ? 1 : ripe), s * 0.065 * (tree ? 1 : ripe), tree ? '#f6c3d2' : look.col); oval(fx - s * 0.02, fy - s * 0.02, s * 0.018, s * 0.018, '#fff9'); }
        }
        if (isReady(b.plot) && qualityOf(b.plot).id === 'golden') for (let i = 0; i < 5; i++) { const u = calm ? i / 5 : (t * 0.5 + i * 0.2) % 1; oval(x + Math.sin(i * 2.6) * s * 0.5, y - h * u * 1.2, 3, 3, `rgba(255,226,122,${1 - u})`); }
    }
    function bed(b, i, o) {
        const { x, y, s } = bedAt(i, W, H); const p = b?.pot; const wet = p ? clamp(p.wet, 0, 1) : b ? 0.75 : 0.2;
        if (o.keys && o.sel === i) { g.strokeStyle = '#ffd65a'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y + s * 0.1, s * 1.18, s * 0.4, 0, 0, 7); g.stroke(); }
        oval(x, y + s * 0.16, s * 1.1, s * 0.33, '#0003'); oval(x, y + s * 0.08, s * 1.04, s * 0.3, shade(w.soil, 0.1)); oval(x, y + s * 0.03, s * 0.96, s * 0.25, shade(w.soil, 0.22 - wet * 0.55));
        if (!b) { if (!o.caring) { g.strokeStyle = '#ffffff90'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(x, y - s * 0.35, s * 0.24, 0, 7); g.stroke(); g.setLineDash([]); g.beginPath(); g.moveTo(x - s * 0.1, y - s * 0.35); g.lineTo(x + s * 0.1, y - s * 0.35); g.moveTo(x, y - s * 0.45); g.lineTo(x, y - s * 0.25); g.stroke(); } return; }
        if (p && p.wet < 0.3) { g.strokeStyle = '#0003'; g.lineWidth = 1.5; for (let q = -2; q <= 2; q++) { g.beginPath(); g.moveTo(x + q * s * 0.3, y - s * 0.05); g.lineTo(x + q * s * 0.3 + s * 0.08, y + s * 0.06); g.lineTo(x + q * s * 0.3 - s * 0.04, y + s * 0.16); g.stroke(); } }
        if (p && p.wet > 1) oval(x + s * 0.2, y + s * 0.08, s * 0.55, s * 0.12, '#8cc4ea90');
        const a = { x, y, s };
        for (const d of p?.dead || []) { const q = deadAt(a, d, b.grow); leaf(x + (q.x - x) * 0.15, q.y + s * 0.06, s * 0.5, d.s > 0 ? 0.45 : Math.PI - 0.45, '#b98a3e', 0.36); }
        plant(b, x, y - (b.lift || 0) * s * 0.3, s);
        for (const q of p?.weeds || []) { const u = q.pull || 0; for (let k = -2; k <= 2; k++) leaf(x + q.x * s, y + s * 0.06 - u * s * 0.12, s * (0.24 + u * 0.16) * q.s, -Math.PI / 2 + k * 0.42 * (1 - u * 0.6), k % 2 ? '#7f9c2e' : '#97b43c', 0.2); }
        for (const d of p?.bugs || []) { const q = bugAt(a, d, b.grow); g.fillStyle = '#23301f'; for (let k = -1; k <= 1; k++) g.fillRect(q.x - s * 0.11, q.y + k * s * 0.045 - 1, s * 0.22, 2); oval(q.x, q.y, s * 0.075, s * 0.095, '#c33a2c'); oval(q.x, q.y - s * 0.09, s * 0.045, s * 0.045, '#23301f'); g.fillRect(q.x - 1, q.y - s * 0.09, 2, s * 0.18); }
        if (p?.bee) { const q = beeAt(a, p.bee, b.grow); const f = calm ? 0 : Math.sin(t * 50) * s * 0.02; for (const m of [-1, 1]) oval(q.x + m * s * 0.05, q.y - s * 0.07 + f, s * 0.05, s * 0.07, '#ffffffb0', m * 0.5); oval(q.x, q.y, s * 0.1, s * 0.065, '#f3b929'); g.fillStyle = '#2a2118'; g.fillRect(q.x - s * 0.03, q.y - s * 0.06, s * 0.025, s * 0.12); g.fillRect(q.x + s * 0.02, q.y - s * 0.055, s * 0.025, s * 0.11); }
        if (p) { // How wet the soil is, with the good part marked.
            const bx = x + s * 1.02; const by = y - s * 0.02; const bh = s * 0.75; g.fillStyle = '#0007'; g.fillRect(bx - 5, by - bh, 10, bh); g.fillStyle = '#7ddc9c90'; g.fillRect(bx - 5, by - bh, 10, bh * 0.5); g.fillStyle = p.wet > 1 ? '#ff8a78' : '#6bb8f2'; g.fillRect(bx - 3, by - bh * wet, 6, bh * wet);
        }
    }
    /** The names go over everything, so a tall plant never hides the one behind it. */
    function names(b, i, o) {
        const { x, y, s } = bedAt(i, W, H); const p = b?.pot;
        const label = (text, dy, c = '#fff', px = clamp(s * 0.17, 12, 15)) => { g.font = `600 ${px}px system-ui`; g.textAlign = 'center'; g.fillStyle = c; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillText(text, x, y + s * dy); g.shadowBlur = 0; };
        if (!b) { if (!o.caring) label('Plant a seed', 0.46); return; }
        const hearts = '♥'.repeat(b.plot.streak) + '♡'.repeat(STREAK - b.plot.streak);
        label(b.plot.produce, 0.46); label(isReady(b.plot) ? (o.caring ? '♥♥♥' : 'Pull it up!') : hearts, 0.46 + 17 / s, p?.done || isReady(b.plot) ? '#ffd65a' : '#ffc4cc', isReady(b.plot) ? 13 : 17);
    }
    return {
        size() {
            const r = canvas.getBoundingClientRect(); const q = sharp();
            if (r.width && (canvas.width !== Math.round(r.width * q) || canvas.height !== Math.round(r.height * q))) { canvas.width = Math.round(r.width * q); canvas.height = Math.round(r.height * q); }
            W = r.width || 1; H = r.height || 1; g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
        },
        draw(o) {
            t += o.dt; this.size();
            const hz = H * (H > W ? 0.2 : 0.3); const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, w.sky[0]); sky.addColorStop(1, w.sky[1]); g.fillStyle = sky; g.fillRect(0, 0, W, hz + 2);
            if (bg?.complete && bg.naturalWidth) { const bw = Math.max(W, (hz * 1.5 * bg.naturalWidth) / bg.naturalHeight); const bh = (bw * bg.naturalHeight) / bg.naturalWidth; g.save(); g.beginPath(); g.rect(0, 0, W, hz); g.clip(); g.drawImage(bg, W / 2 - bw / 2, hz - bh * 0.72, bw, bh); g.restore(); } else for (let i = 0; i < 9; i++) { const r = H * (0.09 + 0.035 * Math.sin(i * 2.3)); oval((i * W) / 8, hz + H * 0.03, r, r, '#4a6a5a66'); }
            const l = g.createLinearGradient(0, hz, 0, H); l.addColorStop(0, shade(w.land, 0.12)); l.addColorStop(1, shade(w.land, -0.22)); g.fillStyle = l; g.fillRect(0, hz, W, H);
            for (let i = 0; i <= W / 34; i++) { g.fillStyle = i % 2 ? '#8a6a49' : '#7d5f41'; g.fillRect(i * 34 + 3, hz - H * 0.045, 26, H * 0.07); }
            o.beds.forEach((b, i) => bed(b, i, o)); o.beds.forEach((b, i) => names(b, i, o));
            if (o.can && !calm && Math.random() < o.dt * 40) drops.push({ x: o.can.x + (Math.random() - 0.5) * 28, y: o.can.y, end: o.can.end });
            g.strokeStyle = '#9fd4f8'; g.lineWidth = 2; for (const d of drops) { d.y += o.dt * 330; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x, d.y + 9); g.stroke(); } drops = drops.filter(d => d.y < d.end);
            for (const b of bits) { b.t -= o.dt; b.x += b.vx * o.dt; b.y += b.vy * o.dt; b.vy += 260 * o.dt; g.globalAlpha = clamp(b.t * 3, 0, 1); oval(b.x, b.y, b.r, b.r, b.c); } bits = bits.filter(b => b.t > 0); g.globalAlpha = 1;
            if (o.can) { g.save(); g.translate(o.can.x + 26, o.can.y - 26); g.rotate(-0.45); g.fillStyle = '#8fa9b8'; g.fillRect(-4, -16, 38, 30); g.strokeStyle = '#8fa9b8'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 4); g.lineTo(-26, -12); g.stroke(); g.lineWidth = 4; g.beginPath(); g.arc(34, -2, 13, -1.5, 1.5); g.stroke(); oval(-28, -13, 5, 10, '#6f8896', -0.6); g.restore(); }
            if (o.night > 0) { const k = Math.sin(clamp(o.night, 0, 1) * Math.PI); g.fillStyle = `rgba(12,18,52,${k * 0.66})`; g.fillRect(0, 0, W, H); for (let i = 0; i < 34; i++) oval((i * 137.5) % W, (i * 61.3) % (H * 0.3), 1 + (i % 2), 1 + (i % 2), `rgba(255,255,230,${k})`); oval(W * (0.1 + 0.8 * o.night), H * (0.2 - 0.1 * Math.sin(o.night * 3.1)), H * 0.035, H * 0.035, `rgba(255,255,230,${k})`); }
            g.shadowColor = '#000'; g.shadowBlur = 5; for (const p of pops) { p.t += o.dt; g.globalAlpha = clamp((1.3 - p.t) * 2, 0, 1); g.fillStyle = p.c; g.font = '700 19px Georgia'; g.textAlign = 'center'; g.fillText(p.text, clamp(p.x, 80, W - 80), Math.max(52, p.y - p.t * 30)); } pops = pops.filter(p => p.t < 1.3); g.globalAlpha = 1; g.shadowBlur = 0;
        },
        pop(x, y, text, c = '#fff') { pops.push({ x, y, t: 0, text, c }); },
        bits(x, y, c, n = 8) { if (!calm) for (let i = 0; i < n; i++) bits.push({ x, y, vx: Math.random() * 140 - 70, vy: -20 - Math.random() * 90, c, t: 0.4 + Math.random() * 0.4, r: 1.5 + Math.random() * 2.5 }); },
        soil: w.soil,
        stop() { if (bg) bg.src = ''; bg = null; bits = []; pops = []; drops = []; },
    };
}
