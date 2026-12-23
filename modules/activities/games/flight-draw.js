import { sharp } from '../../../src/sharpness.js';
import { groundOf, targetOf, MOUNTS, RING_RADIUS, EDGE } from '../../../src/activity-flight-core.js';

/**
 * Draws Ring Flight (fork): a small three-dimensional country, made entirely by code, so the game needs no art. The rules are in
 * src/activity-flight-core.js. A painting from the Content Kit, when there is one, becomes the far horizon.
 *
 * Everything is flat-shaded triangles with a colour at each corner. What stands still is one mesh; what moves (rings, the riders, their
 * wings and legs) is a few small meshes drawn again with a matrix of their own.
 */

const TAU = Math.PI * 2;
/** Sky at the top, sky at the horizon (also the haze), light, ground low, ground high, far ground, sun. */
const LOOKS = {
    valley: { top: '#3d8fd6', low: '#bcdcf0', light: 0.97, grass: ['#4f8a44', '#6fa04f', '#a39a78'], sun: '#fff6cf', sea: '#4aa3d0', trees: ['#3f8a45', '#57a24c', '#74b356'], wall: '#d9cfb8', roof: '#5b7fb5' },
    kingdom: { top: '#2b4fa8', low: '#f3d6e4', light: 0.98, grass: ['#4a8460', '#6a9f68', '#918da6'], sun: '#fff0d6', sea: '#5b8fd8', trees: ['#2f7d6b', '#4d9a78', '#7a6bb0'], wall: '#e4dccb', roof: '#a54b52' },
    seireitei: { top: '#3f7fd0', low: '#fbe3c0', light: 1.02, grass: ['#cfc6b2', '#ddd5c2', '#c2b8a2'], sun: '#fff3d0', sea: '#9fc3d8', trees: ['#4f8f4a', '#5f9e55', '#e59ab4'], wall: '#f4f0e6', roof: '#b4613c' },
    city: { top: '#5c9fd6', low: '#e9edda', light: 1, grass: ['#a89f8c', '#b5ac98', '#99907c'], sun: '#fff8dc', sea: '#8fb0b8', trees: ['#4f7f4a', '#5f8f55', '#6f9a58'], wall: '#e8dcc0', roof: '#a5523a' },
    meadow: { top: '#4a98d8', low: '#cfe4ea', light: 1, grass: ['#6c9a48', '#8aac52', '#b5a868'], sun: '#fff6cf', sea: '#62add0', trees: ['#4a8c3e', '#62a34a', '#86b850'], wall: '#e6d9bd', roof: '#a5603a' },
};
/** The painting that suits each country, by the names of the backdrops. */
export const HORIZONS = Object.freeze({ valley: ['fe-forest'], meadow: ['fe-forest'], kingdom: ['bc-forest'], seireitei: ['bleach-forest'], city: ['aot-forest'] });

const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* ---- matrices, as 16 numbers by column ---- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
/** Placed at x, y, z, turned by yaw (0 looks along +z), then pitch (up is positive), then roll, then sized. */
function pose(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx) {
    const cy = Math.cos(yaw), py = Math.sin(yaw), cx = Math.cos(-pitch), px = Math.sin(-pitch), cz = Math.cos(roll), pz = Math.sin(roll);
    return new Float32Array([
        (cy * cz + py * px * pz) * sx, cx * pz * sx, (-py * cz + cy * px * pz) * sx, 0,
        (-cy * pz + py * px * cz) * sy, cx * cz * sy, (py * pz + cy * px * cz) * sy, 0,
        py * cx * sz, -px * sz, cy * cx * sz, 0, x, y, z, 1]);
}
/** Mirrored sideways on purpose: in the rules +x lies to the right of someone who looks along +z. */
function lens(fov, aspect, near, far) { const f = 1 / Math.tan(fov / 2); return new Float32Array([-f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]); }
function lookAt(e, t, roll) {
    const n = (v) => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const z = n([e[0] - t[0], e[1] - t[1], e[2] - t[2]]);
    let x = n(cross([0, 1, 0], z)); let y = cross(z, x);
    const c = Math.cos(roll), s = Math.sin(roll);
    [x, y] = [x.map((v, i) => v * c + y[i] * s), y.map((v, i) => v * c - x[i] * s)];
    const d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
}

/* ---- building shapes ---- */
/** A heap of triangles: at (x y z), n (x y z), color (r g b), nine numbers a corner. */
function heap() {
    const data = [];
    let m = null;
    const place = (p) => (m ? [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]] : p);
    const tri = (a, b, c, color, c2 = color, c3 = c2) => {
        const [p, q, r] = [place(a), place(b), place(c)];
        const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1; n = n.map(k => k / l);
        data.push(...p, ...n, ...color, ...q, ...n, ...c2, ...r, ...n, ...c3);
    };
    const quad = (a, b, c, d, color, top = color) => { tri(a, b, c, color, color, top); tri(a, c, d, color, top, top); };
    const self = {
        data, tri, quad,
        at(matrix, fn) { const was = m; m = was ? mul(was, matrix) : matrix; fn(); m = was; return self; },
        /** A box standing on y. `k` narrows its top. */
        box(x, y, z, w, h, d, color, top = color, k = 1) {
            const a = w / 2, b = d / 2, A = a * k, B = b * k, Y = y + h;
            const lo = [[x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b]], hi = [[x - A, Y, z - B], [x + A, Y, z - B], [x + A, Y, z + B], [x - A, Y, z + B]];
            for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(lo[j], lo[i], hi[i], hi[j], color); }
            quad(hi[3], hi[2], hi[1], hi[0], top); quad(lo[0], lo[1], lo[2], lo[3], color);
            return self;
        },
        /** A cone or a tube standing on y, with `n` sides. */
        cone(x, y, z, r, h, color, n = 7, r2 = 0, cap = color) {
            for (let i = 0; i < n; i++) {
                const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
                const p = [x + Math.sin(a) * r, y, z + Math.cos(a) * r], q = [x + Math.sin(b) * r, y, z + Math.cos(b) * r];
                if (!r2) { tri(p, q, [x, y + h, z], color); } else {
                    const P = [x + Math.sin(a) * r2, y + h, z + Math.cos(a) * r2], Q = [x + Math.sin(b) * r2, y + h, z + Math.cos(b) * r2];
                    quad(p, q, Q, P, color); tri(P, Q, [x, y + h, z], cap);
                }
                tri(q, p, [x, y, z], color);
            }
            return self;
        },
        /** A ball with few sides. */
        ball(x, y, z, rx, ry, rz, color, dark = color, n = 7, m2 = 4) {
            const p = (i, j) => { const a = (i / n) * TAU, b = (j / m2) * Math.PI; return [x + Math.sin(a) * Math.sin(b) * rx, y - Math.cos(b) * ry, z + Math.cos(a) * Math.sin(b) * rz]; };
            for (let j = 0; j < m2; j++) for (let i = 0; i < n; i++) { const c = mixed(dark, color, (j + 0.5) / m2); if (j) tri(p(i, j), p(i + 1, j), p(i + 1, j + 1), c); if (j < m2 - 1 || !j) tri(p(i, j), p(i + 1, j + 1), p(i, j + 1), c); else tri(p(i, j), p(i + 1, j), p(i, j + 1), c); }
            return self;
        },
        /** A roof with a ridge along x or z. */
        roof(x, y, z, w, h, d, color, end = color) {
            const a = w / 2, b = d / 2;
            if (w > d) { quad([x - a, y, z + b], [x + a, y, z + b], [x + a, y + h, z], [x - a, y + h, z], color); quad([x + a, y, z - b], [x - a, y, z - b], [x - a, y + h, z], [x + a, y + h, z], color); tri([x + a, y, z + b], [x + a, y, z - b], [x + a, y + h, z], end); tri([x - a, y, z - b], [x - a, y, z + b], [x - a, y + h, z], end); } else { quad([x + a, y, z + b], [x + a, y, z - b], [x, y + h, z - b], [x, y + h, z + b], color); quad([x - a, y, z - b], [x - a, y, z + b], [x, y + h, z + b], [x, y + h, z - b], color); tri([x - a, y, z + b], [x + a, y, z + b], [x, y + h, z + b], end); tri([x + a, y, z - b], [x - a, y, z - b], [x, y + h, z - b], end); }
            return self;
        },
    };
    return self;
}

const HEX = (h) => rgb(h);
const pick = (list, t) => list[Math.min(list.length - 1, Math.floor(t * list.length))];

/** The country and all that stands in it, as one mesh. */
function buildCountry(course) {
    const g = heap();
    const L = LOOKS[course.scene];
    const ground = groundOf(course.scene);
    const town = course.scene === 'city' || course.scene === 'seireitei';
    const colors = L.grass.map(HEX);
    const N = 56, S = (EDGE + 120) / N * 2;
    const spot = (i, j) => { const x = (i - N / 2) * S, z = (j - N / 2) * S; return [x, ground(x, z) - 0.05, z]; };
    const shade = (p) => { const k = Math.sin(p[0] * 0.13) * Math.cos(p[2] * 0.11) * 0.5 + 0.5; return p[1] > 13 ? mixed(colors[1], colors[2], Math.min(1, (p[1] - 13) / 14)) : mixed(colors[0], colors[1], town ? k : Math.min(1, Math.max(0, p[1] / 14 + k * 0.4))); };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const a = spot(i, j), b = spot(i + 1, j), c = spot(i + 1, j + 1), d = spot(i, j + 1);
        const c1 = shade([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, a[2]]), c2 = shade([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, c[2]]);
        g.tri(a, c, b, c1); g.tri(a, d, c, c2);
    }
    const wood = HEX('#6d4c33'), stone = HEX('#9a9a94'), dark = HEX('#5d5a55'), wall = HEX(L.wall), roof = HEX(L.roof), beam = HEX('#6a4a30'), glass = HEX('#3d5560'), warm = HEX('#ffe3a0');
    for (const o of course.things) {
        const { x, y, z, w, d, h, tone: t } = o;
        if (o.kind === 'tree') {
            const leaf = HEX(pick(L.trees, t)), deep = leaf.map(v => v * 0.72);
            g.cone(x, y - 0.4, z, 0.55, h * 0.5, wood, 5, 0.35); g.ball(x, y + h * 0.68, z, h * 0.34, h * 0.34, h * 0.34, leaf, deep, 6, 4);
            g.ball(x + h * 0.17, y + h * 0.5, z + h * 0.1, h * 0.22, h * 0.2, h * 0.22, leaf, deep, 5, 3);
        } else if (o.kind === 'pine') {
            const leaf = HEX(pick(L.trees, t)); g.cone(x, y - 0.4, z, 0.45, h * 0.35, wood, 5, 0.35);
            for (const [k, r] of [[0.2, 0.32], [0.42, 0.25], [0.64, 0.17]]) g.cone(x, y + h * k, z, h * r, h * 0.42, leaf.map(v => v * (0.8 + k * 0.4)), 6);
        } else if (o.kind === 'rock') g.ball(x, y + h * 0.2, z, o.r * 1.1, h * 0.8, o.r, stone, dark, 6, 3);
        else if (o.kind === 'house' || o.kind === 'cottage' || o.kind === 'barn') {
            const c = o.kind === 'barn' ? HEX('#a8503c') : wall.map(v => v * (0.86 + t * 0.16)); const tile = roof.map(v => v * (0.78 + t * 0.34)); const wallH = h * (o.kind === 'house' ? 0.68 : 0.6);
            g.box(x, y - 1, z, w, wallH + 1, d, c); g.roof(x, y + wallH, z, w + 1.4, h - wallH, d + 1.4, tile, c);
            if (o.kind === 'house') {
                for (const k of [0.36, 0.7]) for (const s of [-1, 1]) { g.box(x, y + wallH * k, z + s * (d / 2 + 0.03), w, 0.4, 0.12, beam); g.box(x + s * (w / 2 + 0.03), y + wallH * k, z, 0.12, 0.4, d, beam); }
                for (const s of [-1, 1]) for (const a of [-0.3, 0, 0.3]) { g.box(x + a * w, y + wallH * 0.44, z + s * (d / 2 + 0.05), 1.3, wallH * 0.18, 0.14, t > 0.7 ? warm : glass); g.box(x + s * (w / 2 + 0.05), y + wallH * 0.76, z + a * d, 0.14, wallH * 0.16, 1.3, glass); }
                if (t > 0.5) g.box(x + w * 0.25, y + wallH + 1, z + d * 0.15, 1.2, (h - wallH) * 0.9, 1.2, dark);
            } else { g.box(x, y, z + d / 2 + 0.05, 1.4, 2.4, 0.14, beam); for (const a of [-0.32, 0.32]) g.box(x + a * w, y + wallH * 0.4, z + d / 2 + 0.05, 1.2, 1.2, 0.14, glass); }
        } else if (o.kind === 'hall') {
            // A white hall of the Seireitei with a wide tiled roof.
            const tile = roof.map(v => v * (0.75 + t * 0.4)); g.box(x, y, z, w, h * 0.62, d, wall); g.box(x, y, z, w + 0.4, 0.8, d + 0.4, stone);
            for (const s of [-1, 1]) { g.box(x, y + h * 0.3, z + s * (d / 2 + 0.04), w * 0.7, h * 0.2, 0.12, beam); g.box(x + s * (w / 2 + 0.04), y + h * 0.3, z, 0.12, h * 0.2, d * 0.6, beam); }
            g.box(x, y + h * 0.62, z, w + 3, h * 0.2, d + 3, tile, tile, 0.72); g.roof(x, y + h * 0.82, z, (w + 3) * 0.72, h * 0.18, (d + 3) * 0.72, tile.map(v => v * 0.88));
        } else if (o.kind === 'tower') { g.box(x, y, z, w, h * 0.86, d, wall, wall, 0.8); for (const k of [0.3, 0.58]) g.box(x, y + h * k, z, w * 1.05, 0.7, d * 1.05, roof); g.box(x, y + h * 0.86, z, w * 1.15, h * 0.14, d * 1.15, roof, roof, 0.2); } else if (o.kind === 'mesa') {
            // The hill of the Seireitei: cliffs, a green top and the white tower.
            g.cone(x, y - 1, z, o.r, h * 0.55, HEX('#b39b7d'), 14, o.r * 0.86); g.cone(x, y + h * 0.5, z, o.r * 0.84, h * 0.5, HEX('#a58d70'), 14, o.r * 0.7, HEX('#7fa860'));
            g.cone(x, y + h, z, 7, 34, wall, 10, 5, wall); g.cone(x, y + h + 34, z, 8, 7, roof, 10);
            for (const a of [0, 1.6, 3.2, 4.8]) { g.box(x + Math.sin(a) * 15, y + h, z + Math.cos(a) * 15, 8, 5, 8, wall); g.box(x + Math.sin(a) * 15, y + h + 5, z + Math.cos(a) * 15, 10, 2.4, 10, roof, roof, 0.4); }
        } else if (o.kind === 'spire') {
            const tile = roof.map(v => v * (0.8 + t * 0.4)); g.cone(x, y - 1, z, w * 0.5, h * 0.7, wall, 8, w * 0.42); g.cone(x, y + h * 0.68, z, w * 0.56, 1.2, stone, 8, w * 0.56); g.cone(x, y + h * 0.7, z, w * 0.54, h * 0.3 + 5, tile, 8);
            for (let k = 0; k < 4; k++) g.box(x + Math.sin(k * 1.57) * w * 0.45, y + h * 0.45, z + Math.cos(k * 1.57) * w * 0.45, 1.2, 3, 1.2, warm);
        } else if (o.kind === 'castle') {
            g.cone(x, y - 2, z, o.r, 9, HEX('#8f8a78'), 12, o.r * 0.9, HEX('#8fae66'));
            g.box(x, y + 7, z, 26, 13, 20, wall); g.roof(x, y + 20, z, 28, 8, 22, roof); g.box(x, y + 7, z + 11, 5, 7, 1, beam);
            for (const [a, b] of [[-15, -12], [15, -12], [-15, 12], [15, 12]]) { g.cone(x + a, y + 6, z + b, 4, 21, wall, 8, 3.7); g.cone(x + a, y + 27, z + b, 5, 9, roof, 8); }
            g.cone(x, y + 20, z - 4, 4.6, 16, wall, 8, 4); g.cone(x, y + 36, z - 4, 5.6, 12, roof, 8);
        } else if (o.kind === 'island') { g.ball(x, y, z, w * 0.5, h, w * 0.5, HEX('#8c7f8f'), HEX('#4f4960'), 8, 4); g.cone(x, y + h * 0.55, z, w * 0.46, h * 0.35, HEX(L.trees[0]), 8, w * 0.34, HEX(L.grass[1])); g.cone(x, y + h * 0.9, z, 2.2, 7, HEX(L.trees[1]), 6); }
    }
    for (const f of course.fences) g.at(pose(f.x, f.y, f.z, f.turn), () => { for (const a of [-4.4, 0, 4.4]) g.box(a, 0, 0, 0.35, 1.7, 0.35, beam); for (const y of [0.55, 1.2]) g.box(0, y, 0, f.w, 0.28, 0.18, HEX('#e8dcc0')); });
    if (course.scene === 'city' || course.scene === 'seireitei') {
        // The great wall round the town.
        const c = course.scene === 'city' ? HEX('#c9c0a8') : HEX('#fbf5e6'); const cap = course.scene === 'city' ? c : HEX(L.roof);
        for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, b = ((i + 1) / 40) * TAU, r = EDGE + 22, H = 34; const p = [Math.sin(a) * r, Math.cos(a) * r], q = [Math.sin(b) * r, Math.cos(b) * r]; const band = (r1, r2, y1, y2, k) => { const s1 = r1 / r, s2 = r2 / r; g.quad([q[0] * s1, y1, q[1] * s1], [p[0] * s1, y1, p[1] * s1], [p[0] * s2, y2, p[1] * s2], [q[0] * s2, y2, q[1] * s2], k); }; band(r, r, -1, H, c.map(v => v * (i % 2 ? 0.94 : 1))); band(r - 1.5, r - 1.5, H * 0.3, H * 0.34, c.map(v => v * 0.82)); band(r - 1.5, r - 1.5, H * 0.64, H * 0.68, c.map(v => v * 0.82)); band(r - 5, r, H - 1, H + 5, cap); g.quad([p[0], H, p[1]], [p[0] * 1.05, H, p[1] * 1.05], [q[0] * 1.05, H, q[1] * 1.05], [q[0], H, q[1]], cap); }
    }
    return g.data;
}

function torus(r, tube, color, n = 26, m = 7) {
    const g = heap();
    const p = (i, j) => { const a = (i / n) * TAU, b = (j / m) * TAU, k = r + Math.cos(b) * tube; return [Math.cos(a) * k, Math.sin(a) * k, Math.sin(b) * tube]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) g.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), color);
    return g.data;
}

/* ---- the riders ---- */
/** A hooded person around 0,0,0 (the hips), looking along +z, so they can be anybody. Clothes: coat, legs, and a cape or '' (then the hood is the coat's). */
function person(g, { coat, legs, cape = '', sit = false, run = false }) {
    const c = HEX(coat), l = HEX(legs), h = HEX(cape || coat), deep = h.map(v => v * 0.7);
    g.box(0, 0, 0, 0.62, 0.8, 0.36, c, c, 1.12); g.ball(0, 1.14, -0.02, 0.32, 0.34, 0.33, h, deep, 8, 5); g.ball(0, 1.11, 0.17, 0.2, 0.23, 0.17, HEX('#17151a'), HEX('#17151a'), 7, 4);
    g.at(pose(0, 1.2, -0.2, 0, -2.1), () => g.cone(0, 0, 0, 0.2, 0.34, deep, 6)); g.cone(0, 0.72, -0.02, 0.4, 0.26, h, 8, 0.2);
    if (cape) g.at(pose(0, 0.8, -0.2, 0, run ? -0.75 : -0.5), () => { const k = HEX(cape); g.box(0, -1.25, 0, 0.95, 1.3, 0.07, k, k, 0.62); });
    if (sit) for (const s of [-1, 1]) { g.at(pose(s * 0.3, 0.05, 0.1, 0, 0.3), () => g.box(0, -0.75, 0, 0.24, 0.8, 0.26, l)); g.at(pose(s * 0.36, 0.62, 0.1, 0, 0.95), () => g.box(0, -0.6, 0, 0.17, 0.62, 0.17, c)); } else if (!run) for (const s of [-1, 1]) g.at(pose(s * 0.42, 0.72, 0, 0, -0.7, s * 0.5), () => g.box(0, -0.65, 0, 0.17, 0.68, 0.17, c));
}
const leg = (color, foot, w = 0.22, len = 0.95) => { const g = heap(); g.box(0, -len, 0, w, len, w, HEX(color)); g.box(0, -len - 0.1, 0.06, w * 1.1, 0.16, w * 1.5, HEX(foot)); return g.data; };
function horseBody(color, mane) {
    const g = heap(); const c = HEX(color), k = c.map(v => v * 0.86), m = HEX(mane);
    g.ball(0, 0, 0, 0.52, 0.56, 1.25, c, k, 8, 5);
    g.at(pose(0, 0.3, 0.95, 0, 0.75), () => g.box(0, -0.1, 0, 0.36, 0.42, 1.25, c, c, 0.9));
    g.at(pose(0, 1.2, 1.75, 0, -0.45), () => { g.box(0, -0.2, 0.2, 0.32, 0.4, 0.85, c, c, 0.8); for (const s of [-1, 1]) g.cone(s * 0.11, 0.18, -0.12, 0.07, 0.24, c, 4); });
    g.at(pose(0, 0.62, 0.78, 0, 0.75), () => g.box(0, 0.1, 0, 0.12, 0.34, 1.2, m));
    g.at(pose(0, 0.2, -1.15, 0, 0.9), () => g.box(0, -0.12, -0.55, 0.2, 0.22, 1, m)); g.box(0, 0.42, -0.1, 0.62, 0.2, 0.7, HEX('#7a3b2e'));
    return g.data;
}
/** One wing (the right one), hinged at 0,0,0 and spread along +x. */
function wing(kind) {
    const g = heap();
    if (kind === 'feather') {
        const a = HEX('#ffffff'), b = HEX('#d5e2ef');
        for (let i = 0; i < 6; i++) { const x = i * 0.52, L = 1.5 - Math.abs(i - 2) * 0.16; g.quad([x, 0, 0.3 - i * 0.05], [x + 0.62, 0.02, 0.24 - i * 0.05], [x + 0.75, -0.06, -L], [x + 0.12, -0.06, -L + 0.1], i % 2 ? a : b); g.quad([x + 0.12, -0.07, -L + 0.1], [x + 0.75, -0.07, -L], [x + 0.62, 0.01, 0.24 - i * 0.05], [x, -0.01, 0.3 - i * 0.05], b); }
    } else {
        const a = HEX('#7f3f4a'), b = HEX('#5c2c38'), bone = HEX('#3d5a46'); const tips = [[1.4, 0.7], [3.1, 0.1], [2.7, -1.2], [1.6, -1.6], [0.3, -1.5]];
        for (let i = 0; i < tips.length - 1; i++) { const p = [tips[i][0], 0, tips[i][1]], q = [tips[i + 1][0], -0.04, tips[i + 1][1]]; g.tri([0, 0, 0.1], p, q, i % 2 ? a : b); g.tri([0, -0.02, 0.1], q, p, b); }
        for (const [x, z] of tips.slice(0, 4)) g.at(pose(0, 0, 0.1, Math.atan2(x, z - 0.1)), () => g.box(0, -0.05, Math.hypot(x, z) / 2, 0.1, 0.1, Math.hypot(x, z), bone));
    }
    return g.data;
}
/** What a rider is made of: { body, parts: [{ mesh, at(time, run) }] }, by mount. `mine` is the player; the rival wears other colours. */
function riderShapes(id, mine) {
    const coat = mine ? { pegasus: '#c94f4f', wyvern: '#4a5fa8', broom: '#2f2b3a', flashstep: '#1d1c22', odm: '#c9a876', glider: '#c9824f', horse: '#a8503c' }[id] : { pegasus: '#3f7fb8', wyvern: '#8a4fa8', broom: '#7a2f3a', flashstep: '#1d1c22', odm: '#c9a876', glider: '#3f9a86', horse: '#3f6fa8' }[id];
    const cape = { broom: mine ? '#1f1f28' : '#d8b84a', flashstep: mine ? '' : '#f2efe6', odm: '#3f7047', horse: mine ? '#c9a24a' : '#6a4a8a', pegasus: mine ? '#f0e6d0' : '#2f4f78', wyvern: '#33304a', glider: '' }[id];
    const look = { coat, legs: { flashstep: '#1d1c22', odm: '#f0ece0' }[id] || '#4a4038', cape };
    const body = heap(); const parts = [];
    const both = (mesh, fn) => { for (const s of [-1, 1]) parts.push({ mesh, at: (t, r) => fn(s, t, r) }); };
    if (id === 'pegasus' || id === 'horse') {
        const flying = id === 'pegasus';
        const coatH = flying ? (mine ? '#f7f5f0' : '#cfd6e4') : (mine ? '#8a5a3a' : '#4a4340');
        const horse = horseBody(coatH, flying ? '#e9d9a8' : '#2f241d');
        const up = flying ? 0 : 1.35;
        parts.push({ mesh: horse, at: () => pose(0, up, 0) });
        body.at(pose(0, up + 0.55, -0.1), () => person(body, { ...look, sit: true }));
        const legMesh = leg(coatH, '#3a322b', 0.2, flying ? 0.85 : 1.2);
        for (const [x, z, k] of [[-0.26, 0.75, 0], [0.26, 0.75, 0.5], [-0.26, -0.75, 2.6], [0.26, -0.75, 3.1]]) parts.push({ mesh: legMesh, at: (t, r) => pose(x, up - 0.2, z, 0, flying ? (z > 0 ? 0.9 : -0.7) + Math.sin(t * 3 + k) * 0.15 : r.grounded ? Math.sin(t * r.speed * 0.72 + k) * 0.85 : z > 0 ? 1.1 : -0.9) });
        if (flying) both(wing('feather'), (s, t, r) => pose(s * 0.35, 0.35, 0.3, 0, 0, s * (Math.sin(t * (r.hurry ? 13 : 7)) * 0.65 + 0.12), s, 1, 1));
    } else if (id === 'wyvern') {
        const c = HEX(mine ? '#4f7d5a' : '#6d5a86'), k = c.map(v => v * 0.7);
        body.ball(0, 0, 0, 0.6, 0.55, 1.35, c, HEX('#c9b98a'), 8, 5); body.at(pose(0, 0.15, 1.1, 0, 0.45), () => body.box(0, -0.15, 0.1, 0.36, 0.4, 1.3, c, c, 0.85)); body.at(pose(0, 0.72, 2.1, 0, -0.2), () => { body.box(0, -0.2, 0, 0.44, 0.42, 1, c, k, 0.75); for (const s of [-1, 1]) body.at(pose(s * 0.16, 0.12, -0.35, 0, 0.9), () => body.cone(0, 0, 0, 0.08, 0.6, HEX('#e8dcc0'), 4)); });
        for (let i = 0; i < 4; i++) body.box(0, -0.1 - i * 0.03, -1.35 - i * 0.62, 0.42 - i * 0.09, 0.34 - i * 0.07, 0.66, i % 2 ? c : k); body.cone(0, -0.15, -3.9, 0.3, 0.4, k, 4);
        body.at(pose(0, 0.5, 0), () => person(body, { ...look, sit: true })); both(wing('skin'), (s, t, r) => pose(s * 0.4, 0.3, 0.35, 0, 0, s * (Math.sin(t * (r.hurry ? 9 : 4.6)) * 0.55 + 0.15), s * 1.25, 1, 1.25));
    } else if (id === 'broom') {
        body.box(0, -0.12, 0.35, 0.1, 0.1, 2.6, HEX('#8a5f38')); body.at(pose(0, -0.07, -1.1, 0, Math.PI / 2), () => body.cone(0, -0.1, 0, 0.34, 1.1, HEX('#d8b565'), 7, 0.12)); body.box(0, -0.2, -1.05, 0.28, 0.26, 0.14, HEX('#a5423a'));
        body.at(pose(0, 0, 0, 0, -0.22), () => person(body, { ...look, sit: true }));
    } else if (id === 'glider') {
        body.at(pose(0, 0, 0, 0, -1.1), () => person(body, look)); const c = HEX(mine ? '#e6b84a' : '#62b0a0');
        body.tri([0, 1.5, 1.5], [-3.4, 1.35, -1], [0, 1.6, -0.8], c); body.tri([0, 1.5, 1.5], [0, 1.6, -0.8], [3.4, 1.35, -1], c.map(v => v * 0.85)); body.tri([0, 1.48, 1.5], [0, 1.58, -0.8], [-3.4, 1.33, -1], c); body.tri([0, 1.48, 1.5], [3.4, 1.33, -1], [0, 1.58, -0.8], c);
        for (const s of [-1, 1]) body.box(s * 0.4, 0.5, 0.4, 0.05, 1, 0.05, HEX('#5b4a3a'));
    } else {
        // On their own feet: flash step and the gear.
        const up = 0.95; body.at(pose(0, up, 0, 0, -0.28), () => person(body, { ...look, run: true }));
        const legMesh = leg(look.legs, id === 'odm' ? '#5b3f2a' : '#efe9dc', 0.23, 0.82); const armMesh = leg(coat, '#efc7a2', 0.16, 0.6);
        both(legMesh, (s, t, r) => pose(s * 0.17, up, 0, 0, r.running ? Math.sin(t * 15 + s * 1.57) * 0.95 : s > 0 ? 0.55 : -0.75));
        both(armMesh, (s, t, r) => pose(s * 0.42, up + 0.72, 0.12, 0, id === 'odm' ? 1.0 + s * 0.12 : r.running ? -Math.sin(t * 15 + s * 1.57) * 0.8 - 0.4 : -1.2, s * 0.15));
        if (id === 'odm') { for (const s of [-1, 1]) body.at(pose(s * 0.46, up - 0.15, -0.1, 0, -0.1), () => { body.box(0, -0.2, -0.1, 0.2, 0.3, 1, HEX('#8d959c')); body.box(0, 0.05, -0.1, 0.14, 0.14, 0.9, HEX('#5b636a')); }); both((() => { const b = heap(); b.box(0, -0.05, 0.75, 0.05, 0.12, 1.5, HEX('#e8eef2')); return b.data; })(), (s) => pose(s * 0.52, up + 0.45, 0.55, s * 0.35, 0.25)); }
        if (id === 'flashstep') body.at(pose(-0.3, up + 0.2, -0.15, 0.5, 0.35), () => body.box(0, 0, -0.35, 0.07, 0.08, 1.5, HEX('#3f3a4a')));
    }
    parts.unshift({ mesh: body.data, at: () => null });
    return parts;
}

const VERTEX = `attribute vec3 p,n,c;uniform mat4 vp,m;uniform vec3 eye;varying vec3 v;varying float f;uniform vec4 tint;uniform float glow,lit;
void main(){vec4 w=m*vec4(p,1.);vec3 q=normalize(mat3(m[0].xyz,m[1].xyz,m[2].xyz)*n);float sun=max(0.,dot(q,normalize(vec3(.45,.8,.35))));
vec3 a=mix(vec3(.50,.50,.60),vec3(.72,.76,.84),q.y*.5+.5)+sun*vec3(.50,.46,.36);v=mix(mix(c,tint.rgb,tint.a)*mix(a,vec3(1.),glow),vec3(1.),0.)*lit;
f=clamp((distance(w.xyz,eye)-90.)/300.,0.,1.);gl_Position=vp*w;}`;
const FRAGMENT = 'precision mediump float;varying vec3 v;varying float f;uniform vec3 haze;uniform float alpha;void main(){gl_FragColor=vec4(mix(v,haze,f*f*.92),alpha);}';
const FACE_V = 'attribute vec2 p;uniform mat4 vp;uniform vec3 at,right,up;uniform float r;varying vec2 q;void main(){q=p;gl_Position=vp*vec4(at+right*p.x*r+up*p.y*r,1.);}';
const FACE_F = 'precision mediump float;varying vec2 q;uniform sampler2D art;uniform vec3 edge;void main(){float d=length(q);if(d>1.)discard;vec3 c=texture2D(art,vec2(q.x*.5+.5,.5-q.y*.5)).rgb;gl_FragColor=vec4(d>.9?edge:c,1.);}';
const SKY_V = 'attribute vec2 p;varying vec2 s;void main(){s=p;gl_Position=vec4(p,.9999,1.);}';
const SKY_F = `precision highp float;varying vec2 s;uniform vec3 top,low,sun,sea;uniform vec4 cam;uniform vec2 fov;uniform sampler2D art;uniform float has,t;
float h(vec2 q){return fract(sin(dot(q,vec2(12.9,78.2)))*43758.5);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float c=cos(cam.z),d=sin(cam.z);vec2 r=vec2(s.x*fov.x,s.y*fov.y);r=vec2(r.x*c-r.y*d,r.x*d+r.y*c);float cp=cos(cam.y),sp=sin(cam.y);vec3 k=vec3(r.x,r.y*cp+sp,cp-r.y*sp);float cy=cos(cam.x),sy=sin(cam.x);k=normalize(vec3(-k.x*cy+k.z*sy,k.y,k.x*sy+k.z*cy));
float e=k.y;vec3 o=mix(low,top,pow(clamp(e*1.5,0.,1.),.6));vec2 q=k.xz/(max(e,.02)+.12)*1.4+t*.012;float w=smoothstep(.52,.8,n(q)*.6+n(q*2.3)*.3+n(q*5.)*.1)*smoothstep(.02,.22,e);o=mix(o,vec3(1.),w*.75);
float a=dot(k,normalize(vec3(.45,.42,.55)));o+=sun*(smoothstep(.9985,.9992,a)+pow(max(a,0.),60.)*.35);
if(has>.5){float u=atan(k.x,k.z)/6.28318*3.;float y=(e+.045)/.36;if(y<1.){vec3 g=texture2D(art,vec2(u,1.-clamp(y,.02,.98))).rgb;o=mix(g,o,smoothstep(.55,1.,y));o=mix(o,low,.28);}}
else{float a2=atan(k.x,k.z);float m1=.035+.03*sin(a2*5.)*sin(a2*3.+1.)+.018*sin(a2*13.),m2=.02+.02*sin(a2*7.+2.)+.012*sin(a2*17.);o=mix(o,mix(low,top,.42),step(e,m1)*.8);o=mix(o,mix(low,sea,.45),step(e,m2)*.8);}
gl_FragColor=vec4(o,1.);}`;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} s the run (newFlight)
 * @param {{ backdrop?: string, calm?: boolean, small?: boolean, mate?: object|null, face?: string }} options backdrop: a painting's address;
 *   small: fewer pixels (a phone); mate: somebody who rides along, { x, y, z, yaw, bank, speed, grounded }; face: the address of a portrait
 *   to put on the head of the rival or the mate (without one, or when it cannot be read, they keep their hood)
 */
export function createFlightPainter(canvas, s, { backdrop = '', calm = false, small = false, mate = null, face = '' } = {}) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const L = LOOKS[s.course.scene];
    const make = (vs, fs) => {
        const p = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); gl.attachShader(p, o); }
        gl.linkProgram(p);
        const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
        return { p, u, a: (name) => gl.getAttribLocation(p, name) };
    };
    const main = make(VERTEX, FRAGMENT); const sky = make(SKY_V, SKY_F); const head = make(FACE_V, FACE_F); const headAt = head.a('p');
    const at = [main.a('p'), main.a('n'), main.a('c')]; const skyAt = sky.a('p');
    const mesh = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); return { b, n: data.length / 9 }; };
    const full = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, full); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const country = mesh(buildCountry(s.course));
    const ring = mesh(torus(RING_RADIUS * 0.82, 0.42, [1, 1, 1]));
    const halo = mesh(torus(RING_RADIUS * 0.82, 0.8, [1, 1, 1], 26, 5));
    const blob = mesh((() => { const g = heap(); for (let i = 0; i < 14; i++) g.tri([0, 0, 0], [Math.sin((i / 14) * TAU), 0, Math.cos((i / 14) * TAU)], [Math.sin(((i + 1) / 14) * TAU), 0, Math.cos(((i + 1) / 14) * TAU)], [0, 0, 0]); return g.data; })());
    const cube = mesh(heap().box(0, -0.5, 0, 1, 1, 1, [1, 1, 1]).data);
    const riders = [riderShapes(s.mount.id, true), s.rival || mate ? riderShapes(s.mount.id, false) : null].map(list => list?.map(p => ({ ...p, mesh: mesh(p.mesh) })));
    const card = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, card); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    let portrait = null;
    if (face) {
        const img = new Image();
        img.addEventListener('load', () => {
            try {
                // A square with the face in it: near the top of a tall picture.
                const side = Math.min(img.naturalWidth, img.naturalHeight); const tall = img.naturalHeight > img.naturalWidth * 1.15; const cut = side * (tall ? 0.86 : 0.8);
                const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#3a3540'; g.fillRect(0, 0, 256, 256);
                g.drawImage(img, (img.naturalWidth - cut) / 2, (img.naturalHeight - cut) * (tall ? 0.05 : 0.08), cut, cut, 0, 0, 256, 256);
                const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); portrait = t;
            } catch { /* a picture from elsewhere that may not be read: the hood stays */ }
        });
        img.src = face;
    }
    let art = null;
    if (backdrop) {
        const img = new Image();
        img.addEventListener('load', () => {
            // Made a size that repeats sideways on every graphics card.
            const c = document.createElement('canvas'); c.width = 1024; c.height = 512; c.getContext('2d').drawImage(img, 0, img.height * 0.02, img.width, img.height * 0.96, 0, 0, 1024, 512);
            art = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, art); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        });
        img.src = backdrop;
    }
    let w = 1; let h = 1; let time = 0; let shake = 0; let wide = 0;
    let sparks = []; let ghosts = []; let ghostIn = 0;
    const eye = [0, 0, 0]; let camYaw = s.yaw; let camY = s.y; let vp = null;
    const size = () => { const r = canvas.getBoundingClientRect(); const d = sharp(small ? 1.5 : 2); w = Math.max(1, Math.round((r.width || 560) * d)); h = Math.max(1, Math.round((r.height || 350) * d)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } };
    const show = (m, matrix, { tint = null, glow = 0, alpha = 1, lit = 1 } = {}) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, m.b); at.forEach((a, i) => gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, i * 12));
        gl.uniformMatrix4fv(main.u.m, false, matrix); gl.uniform4f(main.u.tint, ...(tint || [0, 0, 0]), tint ? 1 : 0); gl.uniform1f(main.u.glow, glow); gl.uniform1f(main.u.alpha, alpha); gl.uniform1f(main.u.lit, lit);
        gl.drawArrays(gl.TRIANGLES, 0, m.n);
    };
    const showRider = (parts, base, state, opts) => { for (const p of parts) { const m = p.at(time, state); show(p.mesh, m ? mul(base, m) : base, opts); } };

    /** Shows what happened: sparks from a ring, a shake for a bump. */
    function happen(e) {
        if (e.type === 'ring' || e.type === 'gate') for (let i = 0; i < (calm ? 8 : 26); i++) { const a = Math.random() * TAU; const v = 5 + Math.random() * 9; sparks.push({ x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * v * Math.cos(s.yaw) + Math.sin(s.yaw) * s.speed * 0.7, vy: Math.sin(a) * v, vz: -Math.cos(a) * v * Math.sin(s.yaw) + Math.cos(s.yaw) * s.speed * 0.7, t: 0, life: 0.5 + Math.random() * 0.5, color: e.gold ? [1, 0.84, 0.3] : i % 2 ? [1, 0.93, 0.6] : [0.55, 0.93, 1] }); }
        if (e.type === 'bump' && !calm) shake = 1;
        if (e.type === 'dash' && s.mount.move === 'step') ghostIn = 0;
    }

    /** @param {number} dt seconds since the last picture */
    function draw(dt) {
        size(); time += dt;
        const m = s.mount; const ride = m.move === 'ride'; const fast = Math.max(0, s.speed / m.speed - 1);
        shake = Math.max(0, shake - dt * 3); wide += ((calm ? 0 : Math.min(1, fast * 1.3)) - wide) * Math.min(1, dt * 5);
        /* the eye follows behind, a little late in the turns */
        let d = s.yaw - camYaw; camYaw += d * Math.min(1, dt * 5); camY += (s.y - camY) * Math.min(1, dt * 7);
        const tall = h > w; const back = (ride ? 9 : 9.5) + (tall ? 3.5 : 0) + wide * 1.5; const up = (ride ? 4.4 : 3.6) - s.pitch * 1.6;
        const jolt = shake * shake * 0.5;
        eye[0] = s.x - Math.sin(camYaw) * back + (Math.random() - 0.5) * jolt; eye[2] = s.z - Math.cos(camYaw) * back; eye[1] = Math.max(camY + up + (Math.random() - 0.5) * jolt, s.course.ground(eye[0], eye[2]) + 1.6);
        // The eye does not go into a house: it comes closer instead.
        for (const o of s.course.things) { const r = o.r || Math.max(o.w, o.d) / 2 + 0.6; if (o.floats || o.r < 2 || eye[1] > o.y + o.h || Math.hypot(eye[0] - o.x, eye[2] - o.z) > r) continue; eye[0] += (s.x - eye[0]) * 0.55; eye[2] += (s.z - eye[2]) * 0.55; eye[1] += 1.2; }
        const look = [s.x + Math.sin(s.yaw) * 9, camY + (ride ? 1.9 : 1.2) + s.pitch * 3, s.z + Math.cos(s.yaw) * 9];
        const roll = calm ? 0 : s.bank * 0.1; const fov = (tall ? 1.28 : 1.02) + wide * 0.2;
        const project = lens(fov, w / h, 0.4, 720); const view = lookAt(eye, look, roll); vp = mul(project, view);
        gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
        const top = rgb(L.top), low = rgb(L.low);
        gl.useProgram(sky.p); gl.depthMask(false); gl.bindBuffer(gl.ARRAY_BUFFER, full); for (const a of at) if (a !== skyAt) gl.disableVertexAttribArray(a); gl.enableVertexAttribArray(skyAt); gl.vertexAttribPointer(skyAt, 2, gl.FLOAT, false, 0, 0);
        const dir = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]];
        gl.uniform3f(sky.u.top, ...top); gl.uniform3f(sky.u.low, ...low); gl.uniform3f(sky.u.sun, ...rgb(L.sun)); if (sky.u.sea) gl.uniform3f(sky.u.sea, ...rgb(L.sea));
        gl.uniform4f(sky.u.cam, Math.atan2(dir[0], dir[2]), Math.atan2(dir[1], Math.hypot(dir[0], dir[2])), roll, 0); gl.uniform2f(sky.u.fov, -Math.tan(fov / 2) * (w / h), Math.tan(fov / 2)); gl.uniform1f(sky.u.has, art ? 1 : 0); gl.uniform1f(sky.u.t, calm ? 0 : time);
        if (art) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, art); gl.uniform1i(sky.u.art, 0); }
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
        gl.useProgram(main.p); for (const a of at) gl.enableVertexAttribArray(a);
        gl.uniformMatrix4fv(main.u.vp, false, vp); gl.uniform3f(main.u.eye, ...eye); gl.uniform3f(main.u.haze, ...low);
        show(country, pose(), { lit: L.light });

        /* the rings: the next one is bright and turns, gold ones are gold, those that are got are gone */
        const next = targetOf(s); const race = s.game === 'race';
        s.course.rings.forEach((r, i) => {
            if (r.got || r.missed) return;
            const soon = race && i > s.next + 2; const is = r === next; const color = r.gold ? [1, 0.78, 0.2] : is ? [1, 0.93, 0.5] : race ? [0.6, 0.82, 1] : [0.45, 0.88, 1];
            show(ring, pose(r.x, r.y, r.z, r.turn + (r.gold && !calm ? time * 1.4 : 0), 0, calm ? 0 : time * 0.7, is ? 1.06 : 1), { tint: color, glow: 0.7, lit: soon ? 0.75 : 1.05 });
        });

        /* the riders */
        const mine = { speed: s.speed, grounded: s.grounded, running: m.move === 'step' || s.grounded, hurry: fast > 0.12 };
        const at0 = pose(s.x, s.y, s.z, s.yaw, ride ? 0 : s.pitch * 0.55 + (m.move === 'odm' && s.hooked ? 0.25 : 0), -s.bank * (ride ? 0.16 : 0.62), 1.15);
        const blink = m.move === 'step' && s.dashLeft > 0;
        showRider(riders[0], at0, mine, blink ? { tint: [0.75, 0.9, 1], glow: 1, alpha: 1 } : {});
        const r = s.rival || mate;
        if (r && Math.hypot(r.x - eye[0], r.z - eye[2]) > 4) {
            const base = pose(r.x, r.y, r.z, r.yaw, 0, -r.bank * 0.45, 1.15);
            showRider(riders[1], base, { speed: r.pace || r.speed, grounded: !ride || r.y - s.course.ground(r.x, r.z) < 0.3, running: m.move === 'step', hurry: false }, {});
            if (portrait) {
                // On their head, always turned to the eye.
                const [hy, hz] = { pegasus: [1.72, -0.05], horse: [3.05, -0.05], wyvern: [1.68, 0], broom: [1.2, 0.25], glider: [0.55, 1.05] }[m.id] || [2.15, 0.35];
                const size = 0.62; const to = [base[4] * hy + base[8] * hz + base[12], base[5] * hy + base[9] * hz + base[13], base[6] * hy + base[10] * hz + base[14]];
                const back2 = [eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]; const len = Math.hypot(...back2) || 1; for (let i = 0; i < 3; i++) to[i] += (back2[i] / len) * 0.75;
                gl.useProgram(head.p); for (const a of at) if (a !== headAt) gl.disableVertexAttribArray(a);
                gl.enableVertexAttribArray(headAt); gl.bindBuffer(gl.ARRAY_BUFFER, card); gl.vertexAttribPointer(headAt, 2, gl.FLOAT, false, 0, 0);
                gl.uniformMatrix4fv(head.u.vp, false, vp); gl.uniform3f(head.u.at, ...to); gl.uniform1f(head.u.r, size); gl.uniform3f(head.u.edge, 1, 0.95, 0.8);
                // The picture is mirrored sideways by the lens, so its right is the view's left.
                gl.uniform3f(head.u.right, -view[0], -view[4], -view[8]); gl.uniform3f(head.u.up, view[1], view[5], view[9]);
                gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, portrait); gl.uniform1i(head.u.art, 0); gl.drawArrays(gl.TRIANGLES, 0, 6);
                gl.useProgram(main.p); for (const a of at) gl.enableVertexAttribArray(a);
            }
        }

        /* what can be seen through: shadows, wires, trails, sparks, the glow of the next ring */
        gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        for (const q of [s, r]) if (q) { const y = s.course.ground(q.x, q.z); const k = Math.max(0.25, 1 - (q.y - y) / 60); show(blob, pose(q.x, y + 0.14, q.z, 0, 0, 0, 1.35 * (1.3 - k * 0.3)), { alpha: 0.34 * k }); }
        if (s.hooked) for (const side of [-1, 1]) { const a = [s.x + Math.cos(s.yaw) * side * 0.5, s.y + 1.1, s.z - Math.sin(s.yaw) * side * 0.5]; const b = [s.hooked.x + side * 1.5, s.hooked.y, s.hooked.z]; const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const len = Math.hypot(...v); show(cube, pose((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(v[0], v[2]), Math.asin(v[1] / (len || 1)), 0, 0.07, 0.07, len), { tint: [0.2, 0.2, 0.22], glow: 1, alpha: 0.9 }); }
        ghostIn -= dt;
        if (!calm && (blink || (fast > 0.3 && m.move !== 'ride')) && ghostIn <= 0) { ghosts.push({ base: at0, t: 0, state: { ...mine } }); ghostIn = blink ? 0.035 : 0.09; }
        ghosts = ghosts.filter(g => (g.t += dt) < 0.4);
        for (const g of ghosts) showRider(riders[0].slice(0, blink || m.move === 'step' ? 9 : 1), g.base, g.state, { tint: m.move === 'step' ? [0.5, 0.75, 1] : [1, 1, 1], glow: 1, alpha: (m.move === 'step' ? 0.32 : 0.12) * (1 - g.t / 0.4) });
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        if (next) show(halo, pose(next.x, next.y, next.z, next.turn, 0, 0, 1.04 + (calm ? 0 : Math.sin(time * 5) * 0.03)), { tint: next.gold ? [1, 0.7, 0.2] : [1, 0.85, 0.4], glow: 1, alpha: 0.3 });
        sparks = sparks.filter(p => (p.t += dt) < p.life);
        for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 9 * dt; show(cube, pose(p.x, p.y, p.z, p.t * 9, p.t * 7, 0, 0.26), { tint: p.color, glow: 1, alpha: 1 - p.t / p.life }); }
        gl.depthMask(true); gl.disable(gl.BLEND);
    }
    /** Where a place is on the canvas: { x, y } in shares, 0 to 1, and whether it lies in front. */
    function screen(p) {
        if (!vp) return { x: 0.5, y: 0.5, front: true };
        const q = [0, 1, 2, 3].map(i => vp[i] * p.x + vp[4 + i] * p.y + vp[8 + i] * p.z + vp[12 + i]);
        return { x: (q[0] / Math.abs(q[3]) + 1) / 2, y: (1 - q[1] / Math.abs(q[3])) / 2, front: q[3] > 0 };
    }
    return { draw, happen, screen, stop: () => gl.getExtension('WEBGL_lose_context')?.loseContext() };
}
