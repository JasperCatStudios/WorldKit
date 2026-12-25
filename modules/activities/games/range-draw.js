import { sharp, soft } from '../../../src/sharpness.js';
/**
 * Draws the shooting range of Moving Targets (fork) on a canvas. The rules are in src/activity-range-core.js; this file only paints
 * what they say, with the shots, sparks and split targets that follow a hit.
 *
 * Everything is drawn by code, so the range needs no art: the scenery, the targets and the shots of each world. A painting from the
 * Content Kit takes the scenery's place when there is one.
 */

const TAU = Math.PI * 2;
/** What each world shoots at, and with. The ids are the combat types'; any other world gets the plain range. */
export const RANGES = Object.freeze({
    fe: { shot: 'arrow', color: '#ffe9a8', wood: '#7a5532', mark: 'straw target', friend: 'blue shield', scene: ['fe-forest', 'forest'] },
    bleach: { shot: 'spirit', color: '#7fdcff', wood: '#4b2b24', mark: 'Hollow mask', friend: 'lost soul', scene: ['rukongai-lanterns', 'bleach-forest'] },
    aot: { shot: 'blade', color: '#f2f7ff', wood: '#6a4c30', mark: 'Titan dummy', friend: 'Scout dummy', scene: ['giant-trees', 'aot-forest'] },
    bc: { shot: 'fire', color: '#ff9a3d', wood: '#4e4a73', mark: 'mana seal', friend: 'green clover', scene: ['bc-stone', 'bc-forest'] },
});
export const rangeOf = (world) => (RANGES[world] ? world : 'fe');

/** Sky top, sky bottom, far row, near row, ground, sun. */
const PLAIN = {
    fe: ['#7fb8d8', '#dcebdc', '#6d9a7a', '#4d7d55', '#7a8a4a', '#fff3c4'],
    bleach: ['#3b2450', '#d9694f', '#5b2f49', '#38203a', '#7a4632', '#ffd9a0'],
    aot: ['#a9c6c0', '#e4ecd8', '#5f8a72', '#3c6650', '#55763f', '#fff8dc'],
    bc: ['#141b3c', '#4a5fa8', '#2a3568', '#1b2348', '#2c3a5e', '#cfe6ff'],
};
const LANE_Y = { far: 0.47, mid: 0.58, near: 0.73 };
const LANE_S = { far: 0.62, mid: 0.85, near: 1.12 };

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ world: string, backdrop?: string, calm?: boolean }} options backdrop: a painting's address
 */
export function createRangePainter(canvas, { world, backdrop = '', calm = false }) {
    const x = canvas.getContext('2d');
    const w = rangeOf(world);
    const R = Math.random;
    let cw = 0; let ch = 0; let u = 1;
    let parts = []; let shots = []; let stuck = [];
    let shake = 0; let flash = 0; let dots = 0;
    const painting = new Image();
    if (backdrop) painting.src = backdrop;

    /** Fits the drawing to the canvas on the page. Returns what the rules need to know: { aspect, unit }. */
    function size() {
        const r = canvas.getBoundingClientRect();
        const d = sharp(); dots = d;
        cw = r.width || 560; ch = r.height || 350;
        canvas.width = Math.round(cw * d); canvas.height = Math.round(ch * d);
        x?.setTransform(d, 0, 0, d, 0, 0);
        u = Math.min(cw / 900, ch / 560) * (cw < 600 ? 1.75 : 1);
        return { aspect: ch / cw, unit: (46 * u) / cw };
    }

    const circ = (r, fill) => { x.fillStyle = fill; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); };
    const poly = (points, fill) => { x.beginPath(); points.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = fill; x.fill(); };
    const rect = (fill, a, b, c, d) => { x.fillStyle = fill; x.fillRect(a, b, c, d); };
    const fade = (a, b, c, d, ...stops) => { const g = x.createLinearGradient(a, b, c, d); stops.forEach(([at, color]) => g.addColorStop(at, color)); return g; };

    /* ---- the targets, drawn around 0,0 with radius r ---- */
    const outline = (r, k = 0.06) => { x.lineWidth = r * k; x.strokeStyle = '#241a14'; x.stroke(); };
    const FRIENDS = {
        fe(r) {
            x.beginPath(); x.moveTo(-r * 0.7, -r * 0.8); x.lineTo(r * 0.7, -r * 0.8); x.lineTo(r * 0.7, 0);
            x.quadraticCurveTo(r * 0.6, r * 0.7, 0, r); x.quadraticCurveTo(-r * 0.6, r * 0.7, -r * 0.7, 0); x.closePath();
            x.fillStyle = '#3d6fb8'; x.fill(); outline(r, 0.1);
            rect('#f3ead2', -r * 0.1, -r * 0.6, r * 0.2, r * 1.2); rect('#f3ead2', -r * 0.45, -r * 0.25, r * 0.9, r * 0.2);
        },
        bleach(r) {
            x.beginPath(); x.arc(0, -r * 0.1, r * 0.75, Math.PI, 0); x.quadraticCurveTo(r * 0.7, r * 0.6, r * 0.25, r);
            x.quadraticCurveTo(0, r * 0.65, -r * 0.3, r); x.quadraticCurveTo(-r * 0.7, r * 0.6, -r * 0.75, -r * 0.1);
            x.fillStyle = '#bfe6ffd9'; x.fill(); outline(r);
            x.fillStyle = '#24405c';
            for (const s of [-1, 1]) { x.beginPath(); x.ellipse(s * r * 0.27, -r * 0.15, r * 0.09, r * 0.16, 0, 0, TAU); x.fill(); }
            x.strokeStyle = '#76808c'; x.lineWidth = r * 0.07;
            for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(0, r * (0.3 + i * 0.2), r * 0.07, r * 0.12, 0, 0, TAU); x.stroke(); }
        },
        aot(r) {
            x.beginPath(); x.moveTo(-r * 0.8, r); x.quadraticCurveTo(-r * 0.75, -r * 0.1, 0, -r * 0.95); x.quadraticCurveTo(r * 0.75, -r * 0.1, r * 0.8, r); x.closePath();
            x.fillStyle = '#3f7047'; x.fill(); outline(r);
            x.save(); x.translate(0, -r * 0.25); circ(r * 0.32, '#eec39a'); x.restore();
            poly([[-r * 0.3, r * 0.3], [0, r * 0.75], [0, r * 0.3]], '#f0f3f5'); poly([[r * 0.3, r * 0.3], [0, r * 0.75], [0, r * 0.3]], '#4d73ad');
        },
        bc(r) {
            for (let i = 0; i < 4; i++) {
                x.save(); x.rotate((i * Math.PI) / 2 + Math.PI / 4); x.beginPath(); x.moveTo(0, 0);
                x.bezierCurveTo(-r * 0.75, -r * 0.35, -r * 0.4, -r * 1.05, 0, -r * 0.75); x.bezierCurveTo(r * 0.4, -r * 1.05, r * 0.75, -r * 0.35, 0, 0);
                x.fillStyle = '#58b56a'; x.fill(); outline(r); x.restore();
            }
        },
    };
    const MARKS = {
        fe(r, gold) {
            circ(r, '#241a14');
            for (const [k, f] of [[0.95, gold ? '#e2b13c' : '#d9b46e'], [0.76, gold ? '#fff0b0' : '#f4ead4'], [0.58, gold ? '#e2b13c' : '#c2412f'], [0.42, gold ? '#fff0b0' : '#f4ead4'], [0.22, '#c2412f']]) circ(r * k, f);
            x.strokeStyle = '#0000001f'; x.lineWidth = r * 0.03;
            for (let i = 0; i < 14; i++) { x.beginPath(); x.moveTo(Math.cos(i * 0.45) * r * 0.77, Math.sin(i * 0.45) * r * 0.77); x.lineTo(Math.cos(i * 0.45 + 0.06) * r * 0.94, Math.sin(i * 0.45 + 0.06) * r * 0.94); x.stroke(); }
        },
        bleach(r, gold) {
            x.beginPath(); x.moveTo(0, -r); x.bezierCurveTo(r * 1.05, -r, r * 0.95, r * 0.25, r * 0.55, r * 0.85);
            x.quadraticCurveTo(0, r * 1.1, -r * 0.55, r * 0.85); x.bezierCurveTo(-r * 0.95, r * 0.25, -r * 1.05, -r, 0, -r);
            x.fillStyle = gold ? '#f4cf62' : '#f6f1e6'; x.fill(); outline(r, 0.08);
            for (const s of [-1, 1]) {
                poly([[s * r * 0.16, -r * 0.05], [s * r * 0.66, -r * 0.42], [s * r * 0.6, r * 0.02]], '#17100f');
                x.save(); x.translate(s * r * 0.45, -r * 0.12); circ(r * 0.07, '#ffd65a'); x.restore();
                poly([[s * r * 0.3, -r * 0.93], [s * r * 0.5, -r * 0.85], [s * r * 0.38, -r * 0.42]], '#b3262a');
            }
            rect('#17100f', -r * 0.52, r * 0.38, r * 1.04, r * 0.36);
            for (let i = 0; i < 6; i++) { rect('#f6f1e6', -r * 0.5 + i * r * 0.172, r * 0.4, r * 0.13, r * 0.15); rect('#f6f1e6', -r * 0.5 + i * r * 0.172, r * 0.58, r * 0.13, r * 0.14); }
        },
        aot(r, gold) {
            x.beginPath(); x.moveTo(-r * 0.95, r); x.quadraticCurveTo(-r * 0.9, r * 0.3, -r * 0.42, r * 0.22); x.lineTo(-r * 0.5, -r * 0.5);
            x.quadraticCurveTo(0, -r * 1.35, r * 0.5, -r * 0.5); x.lineTo(r * 0.42, r * 0.22); x.quadraticCurveTo(r * 0.9, r * 0.3, r * 0.95, r); x.closePath();
            x.fillStyle = gold ? '#e7bd4a' : '#d3a27a'; x.fill(); outline(r, 0.08);
            x.beginPath(); x.moveTo(-r * 0.56, -r * 0.3); x.quadraticCurveTo(-r * 0.6, -r * 1.25, 0, -r * 1.1); x.quadraticCurveTo(r * 0.6, -r * 1.25, r * 0.56, -r * 0.3);
            x.quadraticCurveTo(r * 0.3, -r * 0.12, 0, -r * 0.26); x.quadraticCurveTo(-r * 0.3, -r * 0.12, -r * 0.56, -r * 0.3); x.fillStyle = '#4a3022'; x.fill(); outline(r);
            x.beginPath(); x.ellipse(0, 0, r * 0.36, r * 0.15, 0, 0, TAU); x.fillStyle = '#c92f2a'; x.fill(); x.strokeStyle = '#fff3da'; x.lineWidth = r * 0.05; x.stroke();
            x.strokeStyle = '#6a452c66'; x.lineWidth = r * 0.04;
            for (const y of [0.45, 0.68]) { x.beginPath(); x.moveTo(-r * 0.7, r * y); x.lineTo(r * 0.7, r * (y + 0.04)); x.stroke(); }
        },
        bc(r, gold, at) {
            x.shadowColor = gold ? '#ffd65a' : '#c77dff'; x.shadowBlur = soft(18 * u); circ(r * 0.95, gold ? '#5a430f' : '#2b1450'); x.shadowBlur = 0;
            x.strokeStyle = gold ? '#ffd65a' : '#d9a4ff'; x.lineWidth = r * 0.07;
            for (const k of [0.93, 0.7]) { x.beginPath(); x.arc(0, 0, r * k, 0, TAU); x.stroke(); }
            x.save(); x.rotate((at / 1000) * 0.9);
            for (let i = 0; i < 5; i++) { const a = (i * TAU * 2) / 5 - Math.PI / 2; const b = ((i + 1) * TAU * 2) / 5 - Math.PI / 2; x.beginPath(); x.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7); x.lineTo(Math.cos(b) * r * 0.7, Math.sin(b) * r * 0.7); x.stroke(); }
            x.restore(); circ(r * 0.22, '#fff');
        },
    };
    const face = (t, r) => { x.lineJoin = 'round'; if (t.kind === 'friend') FRIENDS[w](r); else MARKS[w](r, t.gold, t.at); };

    function one(t, fence) {
        const px = t.x * cw; const py = t.y * ch; const r = t.r * cw; const s = LANE_S[t.lane];
        x.save();
        if (t.how === 'swing') { x.strokeStyle = '#3a2a1c'; x.lineWidth = 3 * u; x.beginPath(); x.moveTo(t.rope * cw, -5); x.lineTo(px, py); x.stroke(); }
        else if (t.how !== 'toss' && (w === 'fe' || w === 'aot')) rect('#3a2a1c', px - 4 * u * s, py, 8 * u * s, Math.max(0, fence + 24 * u - py));
        if (t.how === 'pop') { x.beginPath(); x.rect(0, 0, cw, fence + 24 * u * s); x.clip(); }
        x.translate(px, py); x.rotate(t.how === 'toss' ? t.turn : -t.turn * 0.6);
        if (t.gold) { x.shadowColor = '#ffd65a'; x.shadowBlur = soft(22 * u); }
        face(t, r);
        x.restore();
    }

    /** The scenery without a painting: sky, a sun or moon, two rows of hills, roofs, trunks or pines, and the ground. */
    function scenery(look) {
        const p = PLAIN[w];
        rect(fade(0, 0, 0, ch * 0.6, [0, p[0]], [1, p[1]]), -9, -9, cw + 18, ch + 18);
        x.save(); x.translate(cw * 0.76, ch * 0.18); x.shadowColor = p[5]; x.shadowBlur = soft(40 * u); circ(34 * u, p[5]); x.restore();
        for (const [row, y0, amp, step] of [[2, 0.4, 0.1, 150], [3, 0.52, 0.09, 105]]) {
            const move = look * 30 * (row - 1.4); const st = step * u;
            x.fillStyle = p[row]; x.beginPath(); x.moveTo(-60, ch);
            for (let i = -1, px = -st; px < cw + st * 2; i++, px += st) {
                const h = ch * (y0 - amp * (0.35 + 0.65 * Math.abs(Math.sin(i * 2.3 + row))));
                const to = (k, y) => x.lineTo(px + st * k - move, y);
                if (w === 'bleach') { to(0, ch * y0); to(0.12, h); to(0.88, h); to(1, ch * y0); }
                else if (w === 'aot') { to(0.25, ch * y0); to(0.3, -9); to(0.55, -9); to(0.6, ch * y0); }
                else if (w === 'bc') { to(0, ch * y0); to(0.3, ch * y0); to(0.5, h - ch * 0.08); to(0.7, ch * y0); }
                else x.quadraticCurveTo(px - st * 0.5 - move, h - ch * 0.06, px - move, ch * (y0 - 0.02));
            }
            x.lineTo(cw + 90, ch); x.closePath(); x.fill();
        }
        rect(fade(0, ch * 0.55, 0, ch, [0, p[4]], [1, p[3]]), -9, ch * 0.55, cw + 18, ch);
    }

    function bolt() {
        const s = RANGES[w].shot; const k = u;
        if (s === 'arrow') { rect('#6b4524', -44 * k, -2 * k, 42 * k, 4 * k); poly([[6 * k, 0], [-8 * k, -6 * k], [-8 * k, 6 * k]], '#dfe5ea'); rect('#c2412f', -46 * k, -6 * k, 12 * k, 4 * k); rect('#c2412f', -46 * k, 2 * k, 12 * k, 4 * k); }
        else if (s === 'blade') { poly([[12 * k, 0], [-34 * k, -6 * k], [-34 * k, 4 * k]], '#eef4f8'); rect('#5a4a3c', -48 * k, -5 * k, 15 * k, 9 * k); }
        else { x.shadowColor = RANGES[w].color; x.shadowBlur = soft(20 * k); x.fillStyle = s === 'fire' ? '#ffd06b' : '#e9fbff'; x.beginPath(); x.moveTo(12 * k, 0); x.quadraticCurveTo(-6 * k, -13 * k, -38 * k, 0); x.quadraticCurveTo(-6 * k, 13 * k, 12 * k, 0); x.fill(); }
    }
    function burst(px, py, n, color, v) {
        for (let i = 0; i < (calm ? n / 3 : n); i++) {
            const a = R() * TAU; const s = (60 + R() * 190) * v * u;
            parts.push({ color, x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, g: 260 * u, a: R() * 6, va: R() * 9, t: 0, life: 0.35 + R() * 0.45, z: (2 + R() * 4) * u });
        }
    }
    const words = (px, py, text, color) => parts.push({ text, color, x: Math.min(cw - 40, Math.max(40, px)), y: Math.max(24, py), vx: 0, vy: -46, g: 0, a: 0, va: 0, t: 0, life: 0.9 });

    /** What a shot did, shown when it lands. */
    function land({ x1, y1, x0, y0, event }) {
        const color = RANGES[w].color;
        if (!event || event.type === 'stray') { stuck.push({ x: x1, y: y1, t: 0, a: Math.atan2(y1 - y0, x1 - x0) }); burst(x1, y1, 5, '#b9a98c', 0.6); return; }
        const t = event.target; const px = t.px * cw; const py = t.py * ch; const r = t.r * cw;
        if (event.type === 'friend') { words(px, py - r, event.cost ? `-${event.cost}` : 'Oops!', '#ff8d78'); burst(px, py, 12, '#9fd0ff', 1); return; }
        const perfect = event.quality === 'perfect';
        words(px, py - r, `${perfect ? 'Perfect ' : ''}+${event.gained}`, perfect || t.gold ? '#ffd65a' : '#fff');
        burst(px, py, perfect ? 26 : 14, color, perfect ? 1.5 : 1);
        for (const half of [-1, 1]) parts.push({ half, of: t, r, x: px, y: py, vx: half * (70 + R() * 60) * u, vy: -120 * u, g: 520 * u, a: t.turn || 0, va: half * (2 + R() * 3), t: 0, life: 0.8 });
        if (perfect && !calm) { shake = 1; flash = 0.5; }
    }
    /** Sends a shot to a place (shares of the range). `event` is what the rules said it did, with the target it hit. */
    function shoot(ax, ay, event) { shots.push({ x0: cw * (0.5 + (ax - 0.5) * 0.35), y0: ch * 1.04, x1: ax * cw, y1: ay * ch, t: 0, event }); }

    function step(dt, slow) {
        const g = dt * (slow ? 0.32 : 1);
        shake = Math.max(0, shake - dt * 4); flash = Math.max(0, flash - dt * 5);
        for (const s of shots) { s.t += dt / 0.13; if (s.t >= 1) land(s); }
        shots = shots.filter(s => s.t < 1);
        for (const p of parts) { p.t += g; p.x += p.vx * g; p.y += p.vy * g; p.vy += p.g * g; p.a += p.va * g; }
        parts = parts.filter(p => p.t < p.life);
        for (const s of stuck) s.t += dt;
        stuck = stuck.filter(s => s.t < 2.5);
    }

    /** @param {object} v moveView of the run @param {{ x: number, y: number, on: boolean }} aim @param {number} dt seconds */
    function draw(v, aim, dt) {
        if (!x) return;
        if (sharp() !== dots) size();
        step(dt, v.slow > 0);
        x.save();
        if (shake && !calm) x.translate((R() - 0.5) * 7 * shake, (R() - 0.5) * 7 * shake);
        const look = aim.x - 0.5;
        if (painting.complete && painting.naturalWidth) {
            const k = Math.max((cw + 16) / painting.width, (ch + 16) / painting.height) * 1.06;
            x.drawImage(painting, (cw - painting.width * k) / 2 - look * Math.min(40, painting.width * k - cw), ch - painting.height * k, painting.width * k, painting.height * k);
        } else scenery(look);
        rect(fade(0, 0, 0, ch, [0, '#0000'], [0.75, '#0002'], [1, '#000a']), -9, -9, cw + 18, ch + 18);
        for (const l of ['far', 'mid', 'near']) {
            const y = LANE_Y[l] * ch; const s = LANE_S[l]; const top = y + 20 * u * s; const h = 17 * u * s;
            for (const t of v.targets) if (t.lane === l && t.how !== 'toss') one(t, y);
            // A fence hides the runners' posts and what is about to pop up.
            rect(fade(0, top, 0, top + h, [0, RANGES[w].wood], [1, '#1d1511']), -9, top, cw + 18, h); rect('#ffffff26', -9, top, cw + 18, 2 * u);
            for (let i = 0; i < cw; i += 88 * u * s) rect('#0005', i, top, 2 * u, h);
            rect('#0004', -9, top + h, cw + 18, 5 * u);
        }
        for (const t of v.targets) if (t.how === 'toss') one(t, 0);
        if (v.slow > 0) {
            rect('#10314a66', -9, -9, cw + 18, ch + 18);
            x.strokeStyle = '#9fe0ff'; x.lineWidth = 2.5 * u;
            for (const t of v.targets) if (t.kind === 'mark' && t.seen) { x.beginPath(); x.arc(t.x * cw, t.y * ch, t.r * cw * 1.14, 0, TAU); x.stroke(); }
        }
        for (const s of stuck) { x.save(); x.globalAlpha = Math.min(1, 2.5 - s.t); x.translate(s.x, s.y); x.rotate(s.a); x.scale(0.7, 0.7); bolt(); x.restore(); }
        for (const p of parts) {
            x.save(); x.globalAlpha = Math.max(0, Math.min(1, ((p.life - p.t) / p.life) * 1.6)); x.translate(p.x, p.y);
            if (p.text) { x.font = `700 ${23 * Math.max(u, 0.7)}px Georgia,serif`; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = '#000b'; x.strokeText(p.text, 0, 0); x.fillStyle = p.color; x.fillText(p.text, 0, 0); }
            else {
                x.rotate(p.a);
                if (p.half) {
                    const r = p.r; const h = p.half;
                    x.beginPath(); [[h * 0.05, -1.3], [-h * 0.12, -0.3], [h * 0.12, 0.2], [0, 1.3], [h * 1.4, 1.3], [h * 1.4, -1.3]].forEach(([a, b], i) => (i ? x.lineTo(a * r, b * r) : x.moveTo(a * r, b * r))); x.closePath(); x.clip();
                    face(p.of, r);
                } else rect(p.color, -p.z / 2, -p.z / 2, p.z, p.z * 1.7);
            }
            x.restore();
        }
        for (const s of shots) {
            const k = 1 - (1 - s.t) ** 2; const z = 1.7 - k;
            const px = s.x0 + (s.x1 - s.x0) * k; const py = s.y0 + (s.y1 - s.y0) * k - Math.sin(k * Math.PI) * 24 * u;
            x.strokeStyle = fade(s.x0, s.y0, px, py, [0, '#fff0'], [1, RANGES[w].color]); x.lineWidth = 5 * u * z; x.beginPath(); x.moveTo(s.x0, s.y0); x.lineTo(px, py); x.stroke();
            x.save(); x.translate(px, py); x.rotate(Math.atan2(s.y1 - s.y0, s.x1 - s.x0)); x.scale(z, z); bolt(); x.restore();
        }
        if (v.combo >= 5) { const g = x.createRadialGradient(cw / 2, ch / 2, ch * 0.42, cw / 2, ch / 2, ch * 0.95); g.addColorStop(0, '#ffb03a00'); g.addColorStop(1, '#ffb03a66'); rect(g, 0, 0, cw, ch); }
        if (flash) rect(`rgba(255,250,230,${flash * 0.35})`, 0, 0, cw, ch);
        if (aim.on) {
            x.translate(aim.x * cw, aim.y * ch);
            for (const [width, color] of [[5, '#000a'], [2, '#ffe7a0']]) {
                x.lineWidth = width; x.strokeStyle = color; x.beginPath(); x.arc(0, 0, 15, 0, TAU);
                for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(a * 9, b * 9); x.lineTo(a * 23, b * 23); }
                x.stroke();
            }
        }
        x.restore();
    }
    return { size, draw, shoot };
}
