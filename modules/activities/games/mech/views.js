import { artUrls } from '../../activities-runtime.js';
import { PLATE, toStage as plateToStage } from '../../../../src/mech/plate-core.js';

/**
 * The views of the hands-on mechanics (fork): each draws the mechanic's state on a 160 x 100 stage (stage units x 160 and y 100).
 * Every piece is first a plain SVG shape, so every game is playable with NO art. When a picture for a piece is found (see
 * docs/ASSETS-README.md: the 'mech.*' keys, in your world folder, the shared folder, the preset's art or the Content Kit) it is drawn
 * over the shape, and the shape is hidden. A missing picture changes nothing.
 *
 * Pictures are placed by where the thing in them is: the inside of the saucepan, the middle of the pan, the plate. ART below says
 * where each sits in its own picture (as fractions of the picture), measured from the generated art, so the contents of the game
 * line up with the pictures. A replacement picture should keep those spots (see the notes in ASSETS-README).
 */

const NS = 'http://www.w3.org/2000/svg';
const S = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (parent) parent.append(n);
    return n;
};
const set = (n, attrs) => { for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); };
const X = (x) => x * 160;
const Y = (y) => y * 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Where the round part of each picture is: its size in pixels, the middle of the round part and its half-size, as picture fractions. */
export const ART = Object.freeze({
    saucepan: { w: 270, h: 268, cx: 0.37, cy: 0.5, rx: 0.235, ry: 0.145 },       // the inside of the pan, an ellipse seen from slightly above
    pan: { w: 300, h: 268, cx: 0.46, cy: 0.6, rx: 0.27, ry: 0.23 },             // the inside of the frying pan
    stove: { w: 242, h: 268, cx: 0.49, cy: 0.5, rx: 0.385, ry: 0.35 },          // the burner ring
    plate: { w: 260, h: 268, cx: 0.42, cy: 0.5, rx: 0.37, ry: 0.37 },
    board: { w: 270, h: 268, cx: 0.565, cy: 0.575, rx: 0.4, ry: 0.36 },
    fish: { w: 270, h: 270, cx: 0.585, cy: 0.465 },                             // the middle of the fillet
});

/** The box { x, y, width, height } that puts a picture's anchor at (atX, atY) when drawn at `scale` stage units per pixel. */
export function place(key, atX, atY, scale) {
    const a = ART[key];
    const width = a.w * scale;
    const height = a.h * scale;
    return { x: atX - a.cx * width, y: atY - a.cy * height, width, height };
}

/* ------------------------------------------------------------------ pictures */

const found = new Map();                   // key + vars -> url | null (settled)
const pending = new Map();                 // key + vars -> Promise

/** The first address for a manifest key that really loads, or null. Settled answers are remembered for the session. */
export function firstArt(key, vars = {}) {
    return firstOf(`${key}|${JSON.stringify(vars)}`, () => artUrls(key, vars));
}

/** The first address that really loads from a list a function makes (cached under `id`), or null. */
function firstOf(id, makeUrls) {
    if (found.has(id)) return Promise.resolve(found.get(id));
    if (pending.has(id)) return pending.get(id);
    const urls = makeUrls();
    const p = new Promise((resolve) => {
        let at = 0;
        const next = () => {
            if (at >= urls.length) { found.set(id, null); resolve(null); return; }
            const probe = new Image();
            probe.onload = () => { found.set(id, urls[at]); resolve(urls[at]); };
            probe.onerror = () => { at += 1; next(); };
            probe.src = urls[at];
        };
        next();
    }).finally(() => pending.delete(id));
    pending.set(id, p);
    return p;
}

/**
 * Adds an SVG <image> for a manifest key, invisible until its picture loads. `onLoad` runs then (hide the plain shape there).
 * Returns { el, loaded }.
 */
function artImage(parent, key, vars, attrs, onLoad) {
    const el = S('image', { ...attrs, opacity: 0, 'pointer-events': 'none' }, parent);
    const handle = { el, loaded: false };
    firstArt(key, vars).then((url) => {
        if (!url || !el.isConnected) return;
        el.setAttribute('href', url);
        el.setAttribute('opacity', attrs.opacity ?? 1);
        handle.loaded = true;
        onLoad?.();
    });
    return handle;
}

const prop = (part, parent, attrs, onLoad) => artImage(parent, 'mech.prop', { set: 'kitchen', part }, { preserveAspectRatio: 'xMidYMid meet', ...attrs }, onLoad);
const food = (item, parent, attrs, onLoad) => artImage(parent, 'mech.item', { item }, { preserveAspectRatio: 'xMidYMid meet', ...attrs }, onLoad);

/** A plain colour for a food by its picture name, used when there is no picture of it. */
export function itemColor(item) {
    const n = String(item || '');
    if (/fish|trout|salmon|carp/.test(n)) return '#e58f7a';
    if (/veg|carrot|onion|potato|tomato|cabbage/.test(n)) return '#e08a3a';
    if (/fruit|berr|plum|apple/.test(n)) return '#b0407a';
    if (/bread|grain|oat|rice|dough/.test(n)) return '#d9b061';
    return '#6aa84f';
}

const COLORS = { board: '#a8794a', herb: '#6aa84f', cut: '#3b2a1a', pot: '#3a3f4a', pan: '#2a2a2e', dish: '#f4efe6', hand: '#e8b4a0' };

/* ------------------------------------------------------------------ slice */

function sliceView(svg, step) {
    const item = step?.art?.item || 'herbs';
    const g = S('g', {}, svg);
    // A plain cutting board (a picture of one is diagonal and does not frame a cutting area, so none is used here).
    S('rect', { x: 40, y: 12, width: 116, height: 82, rx: 8, fill: '#8a5f36' }, g);
    S('rect', { x: 43, y: 15, width: 110, height: 76, rx: 6, fill: COLORS.board }, g);
    for (const y of [28, 44, 60, 76]) S('line', { x1: 48, x2: 148, y1: y, y2: y + 1.5, stroke: '#94683a', 'stroke-width': 0.6, opacity: 0.6 }, g);
    const hand = S('g', { opacity: 0 }, g);
    S('rect', { x: 6, y: 28, width: 28, height: 44, rx: 12, fill: COLORS.hand, opacity: 0.85 }, hand);
    const handLabel = S('text', { x: 20, y: 52, 'text-anchor': 'middle', 'font-size': 5, fill: '#5a3a2a' }, hand);
    handLabel.textContent = 'hold here';
    let ingredient = null;
    let lines = [];
    // The knife: it drops on the line each time a cut is made (tip at the bottom of the cutting area), then fades.
    const knifeG = S('g', { opacity: 0 }, svg);
    const knifeShape = S('rect', { x: -1, y: -26, width: 2, height: 26, fill: '#cfd4da' }, knifeG);
    prop('knife', knifeG, { x: -1.2, y: -28.8, width: 30, height: 32, preserveAspectRatio: 'none' }, () => set(knifeShape, { opacity: 0 }));
    let cutCount = 0;
    let knifeT = 1;
    return {
        update(v, dt = 16) {
            const nowCut = v.lines.filter(l => l.cut).length;
            if (nowCut > cutCount) { const last = v.lines.filter(l => l.cut).pop(); knifeG.dataset.x = String(last?.x ?? 0.5); knifeT = 0; }
            cutCount = nowCut;
            if (knifeT < 1) {
                knifeT = Math.min(1, knifeT + dt / 380);
                const ease = 1 - (1 - Math.min(1, knifeT * 2.2)) ** 3;
                set(knifeG, { opacity: knifeT < 0.7 ? 1 : 1 - (knifeT - 0.7) / 0.3, transform: `translate(${X(Number(knifeG.dataset.x))} ${34 + 40 * ease}) rotate(-45)` });
            } else set(knifeG, { opacity: 0 });
            if (!ingredient) {
                const b = v.board;
                const w = X(b.x1 - b.x0);
                const h = Y(b.y1 - b.y0);
                ingredient = S('rect', { x: X(b.x0), y: Y(b.y0), width: w, height: h, rx: 5, fill: itemColor(item) }, g);
                // The food is a row of pieces tiled across the cutting area, so the cut lines are on the food.
                const id = `herbs-${Math.random().toString(36).slice(2, 7)}`;
                const defs = S('defs', {}, g);
                const pat = S('pattern', { id, patternUnits: 'userSpaceOnUse', x: X(b.x0), y: Y(b.y0), width: h, height: h }, defs);
                food(item, pat, { x: 1, y: 1, width: h - 2, height: h - 2 }, () => set(ingredient, { fill: `url(#${id})` }));
                lines = v.lines.map(() => S('line', { stroke: '#fff', 'stroke-dasharray': '2 2', 'stroke-width': 0.8, y1: Y(b.y0) - 2, y2: Y(b.y1) + 2 }, g));
                if (v.controls === 'button') {
                    S('rect', { x: X(b.knifeX) - 1, y: 6, width: 2, height: 88, fill: '#cfd4da' }, g);
                    S('rect', { x: X(b.knifeX) - 4, y: 4, width: 8, height: 6, rx: 2, fill: '#555' }, g);
                }
            }
            v.lines.forEach((l, i) => {
                set(lines[i], { x1: X(l.x), x2: X(l.x), stroke: l.cut ? COLORS.cut : l.half ? '#e69138' : '#fff', 'stroke-width': l.cut ? 2.4 : l.half ? 1.6 : 0.8, 'stroke-dasharray': l.cut ? '' : '2 2' });
            });
            set(hand, { opacity: v.guard ? 1 : 0, transform: v.flinch ? 'translate(-2 0)' : '' });
        },
    };
}

/* ------------------------------------------------------------------ stir */

const POT_AT = { x: 80, y: 52 };       // the middle of the inside of the pan, on the stage
const POT_SCALE = 0.52;                // stage units per picture pixel

function stirView(svg) {
    const g = S('g', {}, svg);
    const cx = POT_AT.x;
    const cy = POT_AT.y;
    const r = 34;
    const ring = S('circle', { cx, cy, r: r + 4, fill: '#8d8d94' }, g);
    const pot = S('circle', { cx, cy, r, fill: COLORS.pot }, g);
    // The contents live in a group squashed to the pan's elliptical inside, centred where the picture's inside is.
    const inner = ART.saucepan;
    const rx = inner.rx * inner.w * POT_SCALE;
    const ry = inner.ry * inner.h * POT_SCALE;
    const contents = S('g', { transform: `translate(${cx} ${cy}) scale(1 ${ry / rx})` });
    const content = S('circle', { cx: 0, cy: 0, r: rx * 0.92, fill: COLORS.pot, opacity: 0 }, contents);
    const scorch = S('circle', { cx: rx * 0.5, cy: rx * 0.3, r: 2, fill: '#120d08', opacity: 0 }, contents);
    const dots = Array.from({ length: 7 }, (_, i) => S('circle', { r: 3.2, fill: ['#e06666', '#f1c232', '#6aa84f', '#4fa3d1', '#b4a7d6', '#f6b26b', '#76a5af'][i] }, contents));
    let withArt = false;
    prop('saucepan', g, place('saucepan', cx, cy, POT_SCALE), () => {
        withArt = true;
        set(ring, { opacity: 0 });
        set(pot, { opacity: 0 });
        content.setAttribute('opacity', 0.55);
        g.append(contents);                 // over the picture
    });
    g.append(contents);
    // The spoon: its bowl rides in the pot with the stirring, its handle sticks out to the upper right.
    const spoonG = S('g', {}, g);
    const spoonShape = S('rect', { x: -2, y: -34, width: 4, height: 38, rx: 2, fill: '#b9814a', transform: 'rotate(40)' }, spoonG);
    prop('spoon', spoonG, { x: -4, y: -33.5, width: 40, height: 43 }, () => set(spoonShape, { opacity: 0 }));
    let angle = 0;
    const meter = S('g', {}, svg);
    S('rect', { x: 30, y: 94, width: 100, height: 4, rx: 2, fill: '#555' }, meter);
    const band = S('rect', { y: 94, height: 4, rx: 2, fill: '#6aa84f' }, meter);
    const needle = S('rect', { y: 92, width: 2, height: 8, fill: '#fff' }, meter);
    const cue = S('text', { x: 80, y: 8, 'text-anchor': 'middle', 'font-size': 7, fill: '#e69138', opacity: 0, 'font-weight': 'bold' }, svg);
    cue.textContent = 'Other way!';
    return {
        update(v, dt) {
            angle += v.speed * 360 * (dt / 1000) * (v.dir || 1);
            const blend = v.progress;
            const reach = rx * 0.78;
            dots.forEach((d, i) => {
                const a = (angle + (i * 360) / dots.length) * (Math.PI / 180);
                const rad = reach * (1 - 0.7 * blend) * (0.55 + 0.45 * ((i % 3) / 2));
                set(d, { cx: Math.cos(a) * rad, cy: Math.sin(a) * rad });
            });
            { const a2 = (angle - 20) * (Math.PI / 180); set(spoonG, { transform: `translate(${cx + Math.cos(a2) * reach * 0.5} ${cy + Math.sin(a2) * reach * 0.34 * (ry / rx) * 1.6})` }); }
            const tone = v.thick ? '#4a3f33' : COLORS.pot;
            set(pot, { fill: tone });
            set(content, { fill: tone });
            set(scorch, { r: 2 + v.scorch * 12, opacity: v.scorch > 0.02 ? 0.4 + v.scorch * 0.5 : 0 });
            const max = 3;
            set(band, { x: 30 + (v.band[0] / max) * 100, width: ((v.band[1] - v.band[0]) / max) * 100 });
            set(needle, { x: 30 + Math.min(1, v.speed / max) * 100 - 1 });
            set(cue, { opacity: v.cue ? 1 : 0 });
            void withArt;
        },
    };
}

/* ------------------------------------------------------------------ sprinkle */

const CELL = { bare: '#f4efe6', some: '#ead9b8', good: '#cdb27a', over: '#b45a3c' };
const PLATE_SCALE = 0.344;

function sprinkleView(svg, step) {
    const g = S('g', {}, svg);
    let cells = [];
    let shaker = null;
    let made = false;
    return {
        update(v) {
            if (!made) {
                made = true;
                const d = v.dish;
                const mx = X((d.x0 + d.x1) / 2);
                const my = Y((d.y0 + d.y1) / 2);
                const rim = S('ellipse', { cx: mx, cy: my, rx: X((d.x1 - d.x0) / 2) + 3, ry: Y((d.y1 - d.y0) / 2) + 3, fill: '#d8d2c6' }, g);
                // The plate picture is centred on the dish, so the grid of cells sits on the plate.
                prop('plate', g, place('plate', mx, my, PLATE_SCALE), () => set(rim, { opacity: 0 }));
                // The food being seasoned is on the plate (the step's item; a plain shape when there is no picture of it).
                const dish = S('g', {}, g);
                const plain = S('rect', { x: mx - 22, y: my - 11, width: 44, height: 22, rx: 11, fill: '#d9b061' }, dish);
                const item = step?.art?.item;
                const itemBox = place('fish', mx, my, 0.2);
                if (item) food(`${item}-cooked`, dish, itemBox, () => set(plain, { opacity: 0 })); else set(plain, { opacity: 0.9 });
                const w = X(d.x1 - d.x0) / v.grid;
                const h = Y(d.y1 - d.y0) / v.grid;
                cells = v.cells.map(c => (c.in ? S('rect', { x: X(d.x0) + c.i * w + 0.5, y: Y(d.y0) + c.j * h + 0.5, width: w - 1, height: h - 1, rx: 3, fill: CELL.bare, opacity: 0.85 }, g) : null));
                shaker = S('g', {}, g);
                const a = S('rect', { x: -4, y: -8, width: 8, height: 12, rx: 2, fill: '#cfd4da' }, shaker);
                const b = S('rect', { x: -5, y: -10, width: 10, height: 3, rx: 1, fill: '#555' }, shaker);
                prop('shaker', shaker, { x: -8, y: -16, width: 16, height: 20 }, () => { set(a, { opacity: 0 }); set(b, { opacity: 0 }); });
            }
            v.cells.forEach((c, i) => {
                if (!cells[i]) return;
                const show = c.state !== 'bare' || v.heatmap;
                set(cells[i], { fill: CELL[c.state] || CELL.bare, opacity: c.state === 'bare' ? (v.heatmap ? 0.45 : 0.1) : 0.8, 'stroke-dasharray': c.state === 'over' ? '1 1' : '', stroke: c.state === 'over' ? '#5a2a1a' : show && c.state === 'good' ? '#8b6b2a' : 'none' });
            });
            set(shaker, { transform: `translate(${X(v.shaker.x)} ${Y(v.shaker.y) - 10})` });
        },
    };
}

/* ------------------------------------------------------------------ pour */

// The measuring glass picture is 257 x 256 and drawn in this box; its inside is a trapezoid given as picture fractions.
const GL = { x: 44, y: 30, w: 62, h: 62 };
const GLASS_IN = { topY: 0.36, botY: 0.82, topL: 0.2, topR: 0.7, botL: 0.3, botR: 0.62 };
const LIQUID = '#6fb7e0';
const gx = (f) => GL.x + f * GL.w;
const gy = (f) => GL.y + f * GL.h;
const SPOUT = { x: 78, y: 16 };           // where the jug's spout hangs over the glass

function pourView(svg) {
    const g = S('g', {}, svg);
    const inner = (level) => {
        const y = GLASS_IN.botY - level * (GLASS_IN.botY - GLASS_IN.topY);
        const t = level;
        const l = GLASS_IN.botL + (GLASS_IN.topL - GLASS_IN.botL) * t;
        const r = GLASS_IN.botR + (GLASS_IN.topR - GLASS_IN.botR) * t;
        return { y, l, r };
    };
    const outline = S('path', { d: `M${gx(GLASS_IN.topL)} ${gy(GLASS_IN.topY)} L${gx(GLASS_IN.botL)} ${gy(GLASS_IN.botY)} L${gx(GLASS_IN.botR)} ${gy(GLASS_IN.botY)} L${gx(GLASS_IN.topR)} ${gy(GLASS_IN.topY)}`, fill: 'rgba(255,255,255,0.12)', stroke: '#e8eef2', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, g);
    const liquid = S('polygon', { fill: LIQUID, opacity: 0.85 }, g);
    prop('glass', g, { x: GL.x, y: GL.y, width: GL.w, height: GL.h }, () => set(outline, { opacity: 0 }));
    const band = S('rect', { x: gx(0.1), width: GL.w * 0.8, fill: '#6aa84f', opacity: 0.28 }, g);
    const line = S('line', { x1: gx(0.08), x2: gx(0.84), stroke: '#9fe08a', 'stroke-width': 0.9, 'stroke-dasharray': '3 2' }, g);
    const puddle = S('ellipse', { cx: gx(0.46), cy: gy(0.9), rx: 0, ry: 2, fill: LIQUID, opacity: 0.8 }, g);
    const stream = S('rect', { width: 1, fill: LIQUID, opacity: 0 }, g);
    // The jug hangs by its spout and tips counter-clockwise over the glass.
    const jug = S('g', {}, g);
    const jugShape = S('path', { d: 'M0 0 L4 -3 L30 -3 L30 28 Q30 31 27 31 L5 31 Q2 31 2 28 Z', fill: '#c9b79c', stroke: '#6b5a44', 'stroke-width': 1 }, jug);
    prop('jug', jug, { x: -4, y: -8, width: 42, height: 42 }, () => set(jugShape, { opacity: 0 }));
    const hint = S('text', { x: 80, y: 8, 'text-anchor': 'middle', 'font-size': 5.5, fill: '#fff' }, svg);
    const pct = S('text', { x: gx(0.82), y: gy(0.7), 'font-size': 5, fill: '#fff', opacity: 0.9 }, svg);
    return {
        update(v) {
            const w = inner(Math.min(1, v.level));
            set(liquid, { points: v.level <= 0.001 ? '0,0' : `${gx(w.l)},${gy(w.y)} ${gx(w.r)},${gy(w.y)} ${gx(inner(0).r)},${gy(GLASS_IN.botY)} ${gx(inner(0).l)},${gy(GLASS_IN.botY)}` });
            const tw = inner(v.target);
            const tolH = v.tol * (GLASS_IN.botY - GLASS_IN.topY) * GL.h;
            set(line, { y1: gy(tw.y), y2: gy(tw.y) });
            set(band, { y: gy(tw.y) - tolH, height: tolH * 2 });
            set(jug, { transform: `translate(${SPOUT.x} ${SPOUT.y + v.tilt * 6}) rotate(${-v.tilt * 62})` });
            const surfaceY = gy(w.y);
            const sw = 0.8 + v.flow * 14;
            set(stream, { x: SPOUT.x - 3 - sw / 2, y: SPOUT.y + 4 + v.tilt * 6, width: sw, height: Math.max(0, surfaceY - (SPOUT.y + 4 + v.tilt * 6)), opacity: v.pouring ? 0.85 : 0 });
            set(puddle, { rx: v.spilled ? 24 : 0 });
            set(pct, { opacity: v.over ? 0 : 0.9 });
            pct.textContent = v.over ? '' : `${Math.round(v.level * 100)}%`;
            hint.textContent = v.over ? (v.spilled ? 'It overflowed!' : v.grade === 'perfect' ? 'Just right!' : '') : v.controls === 'button' ? 'Hold the button to pour. Let go a little before the line.' : 'Press and drag down to tip. Let go a little before the line.';
        },
    };
}

/* ------------------------------------------------------------------ plate */

const PLATE_LOOK = [
    { fill: '#d9b061', size: 30, draw: (p, g) => S('rect', { x: -9, y: -4.5, width: 18, height: 9, rx: 4.5, fill: p.fill, stroke: '#8b6b2a', 'stroke-width': 0.6 }, g) },
    { fill: '#6aa84f', size: 17, draw: (p, g) => { for (const [dx, dy] of [[-3, -1], [2, -2], [0, 2.5]]) S('circle', { cx: dx, cy: dy, r: 2.6, fill: p.fill, stroke: '#3b6b2a', 'stroke-width': 0.5 }, g); } },
    { fill: '#9a4b32', size: 22, draw: (p, g) => S('ellipse', { cx: 0, cy: 0, rx: 5, ry: 3.2, fill: p.fill, stroke: '#5a2a1a', 'stroke-width': 0.5 }, g) },
    { fill: '#e6c34a', size: 16, draw: (p, g) => S('circle', { cx: 0, cy: 0, r: 3.4, fill: p.fill, stroke: '#8b7a1a', 'stroke-width': 0.5 }, g) },
    { fill: '#d98aa0', size: 16, draw: (p, g) => S('circle', { cx: 0, cy: 0, r: 3, fill: p.fill, stroke: '#8b3a50', 'stroke-width': 0.5 }, g) },
];
const GRADE_RING = { perfect: '#9fe08a', good: '#f1c232', miss: '#e06666' };

function plateView(svg) {
    const g = S('g', {}, svg);
    const dishAt = plateToStage(0, 0);
    const rim = S('ellipse', { cx: X(dishAt.x), cy: Y(dishAt.y), rx: X(PLATE.rx) + 2, ry: Y(PLATE.ry) + 2, fill: '#d8d2c6' }, g);
    prop('plate', g, place('plate', X(dishAt.x), Y(dishAt.y), 0.344), () => set(rim, { opacity: 0 }));
    S('rect', { x: 4, y: 36, width: 28, height: 28, rx: 6, fill: 'rgba(0,0,0,0.25)', stroke: 'rgba(255,255,255,0.35)', 'stroke-dasharray': '2 2' }, g);
    const ghosts = [];
    const pieces = [];
    const labels = [];
    let made = false;
    const cross = S('g', { opacity: 0 }, svg);
    const vline = S('line', { y1: 8, y2: 92, stroke: '#fff', 'stroke-width': 0.8, opacity: 0.9 }, cross);
    const hline = S('line', { x1: 40, x2: 120, stroke: '#fff', 'stroke-width': 0.8, opacity: 0.9 }, cross);
    const hint = S('text', { x: 80, y: 8, 'text-anchor': 'middle', 'font-size': 5.5, fill: '#fff' }, svg);
    const name = (id) => String(id).replace(/[-_]+/g, ' ');
    // One item: its picture when it has one (by its `art` name), else a plain shape; both centred on the item's position.
    const drawItem = (parent, it, look, ghost) => {
        const shape = S('g', {}, parent);
        look.draw(ghost ? { fill: 'rgba(0,0,0,0.1)' } : look, shape);
        if (ghost) shape.querySelectorAll('*').forEach(n => { n.setAttribute('fill', 'rgba(0,0,0,0.1)'); n.setAttribute('stroke', '#5a4a36'); n.setAttribute('stroke-dasharray', '1.5 1.5'); });
        if (it.art) {
            const sz = look.size;
            const im = food(it.art, parent, { x: -sz / 2, y: -sz / 2, width: sz, height: sz }, () => set(shape, { opacity: 0 }));
            if (ghost) im.el.style.filter = 'brightness(0)';
        }
        return shape;
    };
    return {
        update(v) {
            if (!made) {
                made = true;
                v.items.forEach((it, i) => {
                    const at = plateToStage(it.spot.u, it.spot.v);
                    const look = PLATE_LOOK[i % PLATE_LOOK.length];
                    const gh = S('g', { transform: `translate(${X(at.x)} ${Y(at.y)})`, opacity: 0.4 }, g);
                    gh.dataset.ghost = '1';
                    drawItem(gh, it, look, true);
                    ghosts.push(gh);
                    const lab = S('text', { x: X(at.x), y: Y(at.y) + 11, 'text-anchor': 'middle', 'font-size': 3.6, fill: '#3a3128', opacity: 0.8 }, g);
                    lab.textContent = name(it.id);
                    labels.push(lab);
                    const piece = S('g', {}, g);
                    drawItem(piece, it, look, false);
                    pieces.push(piece);
                });
            }
            v.items.forEach((it, i) => {
                const placed = Boolean(it.at);
                const current = i === v.index && !v.over;
                let px = 18;
                let py = 50;
                if (placed) { const at = plateToStage(it.at.u, it.at.v); px = X(at.x); py = Y(at.y); }
                else if (current && (v.carrying || v.controls === 'button')) { const at = plateToStage(v.pos.u, v.pos.v); px = X(at.x); py = Y(at.y); }
                set(pieces[i], { transform: `translate(${px} ${py})`, opacity: placed || current ? 1 : 0 });
                set(ghosts[i], { opacity: placed ? 0.1 : current ? 0.6 : 0.3 });
                ghosts[i].dataset.current = current ? '1' : '0';
                set(labels[i], { opacity: placed ? 0 : current ? 0.95 : 0.5, 'font-weight': current ? 'bold' : 'normal' });
                const ring = GRADE_RING[it.grade];
                pieces[i].style.filter = ring ? `drop-shadow(0 0 1.6px ${ring})` : '';
            });
            const showCross = v.controls === 'button' && !v.over && v.index < v.items.length;
            set(cross, { opacity: showCross ? 1 : 0 });
            if (showCross) {
                const at = plateToStage(v.phase === 'x' ? v.pos.u : v.lockU, v.pos.v);
                set(vline, { x1: X(at.x), x2: X(at.x) });
                set(hline, { y1: Y(at.y), y2: Y(at.y), opacity: v.phase === 'y' ? 0.9 : 0 });
            }
            const cur = v.items[v.index];
            hint.textContent = v.over ? 'Presented!' : cur ? (v.controls === 'button' ? `Stop the marker ${v.phase === 'x' ? 'across' : 'down'} for the ${name(cur.id)}.` : `Drag the ${name(cur.id)} to its faint spot.`) : '';
        },
    };
}

/** A view is `(svg, step) => { update(view, dtMs) }`; `step` is the script step (its art names the food or tool). */
export const VIEWS = Object.freeze({ slice: sliceView, stir: stirView, sprinkle: sprinkleView, pour: pourView, plate: plateView });
