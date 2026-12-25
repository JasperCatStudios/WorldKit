/**
 * Turns the picture of a sign into lines that can be traced. Pure: takes the opacity of each pixel, gives strokes in a box from -1 to 1,
 * as crests.js has them. The picture is made larger, thinned to the middle of its lines, and walked from end to end, straight on
 * where lines cross.
 */
const UP = 4;
/** Opacity (0 to 255, row by row) as a larger picture of on and off, with an empty edge. */
function enlarge(alpha, w, h) {
    const W = w * UP + 2, H = h * UP + 2, on = new Uint8Array(W * H), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const u = (x - 0.5) / UP - 0.5, v = (y - 0.5) / UP - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
        const q = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
        if (q > 92) on[y * W + x] = 1;
    }
    return { on, W, H };
}
/** Zhang and Suen: takes the edge away, round by round, until only the middle line is left. */
function thin({ on, W, H }) {
    const N = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
    for (let more = true, guard = 0; more && guard < 200; guard++) {
        more = false;
        for (const turn of [0, 1]) {
            const gone = [];
            for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                const p = y * W + x; if (!on[p]) continue;
                const q = N.map(d => on[p + d]); const n = q.reduce((a, b) => a + b, 0); if (n < 2 || n > 6) continue;
                let steps = 0; for (let k = 0; k < 8; k++) if (!q[k] && q[(k + 1) % 8]) steps++; if (steps !== 1) continue;
                if (turn ? (q[0] && q[2] && q[6]) || (q[0] && q[4] && q[6]) : (q[0] && q[2] && q[4]) || (q[2] && q[4] && q[6])) continue;
                gone.push(p);
            }
            for (const p of gone) on[p] = 0; if (gone.length) more = true;
        }
    }
    return { on, W, H, N };
}
const lenOf = (l) => l.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** The lines between ends and crossings. Pixels of one crossing count as one place. */
function pieces({ on, W, H, N }) {
    const near = (p) => N.map(d => p + d).filter(q => on[q]);
    const turns = (p) => { let n = 0; for (let k = 0; k < 8; k++) if (!on[p + N[k]] && on[p + N[(k + 1) % 8]]) n++; return n; };
    const spot = new Map(), places = [], xy = (p) => [p % W, Math.floor(p / W)];
    for (let p = W; p < W * H - W; p++) if (on[p] && turns(p) > 2 && !spot.has(p)) {
        const all = [p]; spot.set(p, places.length); for (let i = 0; i < all.length; i++) for (const q of near(all[i])) if (turns(q) > 2 && !spot.has(q)) { spot.set(q, places.length); all.push(q); }
        const c = all.map(xy); places.push([c.reduce((a, b) => a + b[0], 0) / c.length, c.reduce((a, b) => a + b[1], 0) / c.length]);
    }
    const used = new Set(), out = [];
    const walk = (from, first) => {
        const l = [spot.has(from) ? places[spot.get(from)] : xy(from)]; let before = from, p = first;
        for (;;) {
            if (spot.has(p)) { l.push(places[spot.get(p)]); return { l, a: spot.get(from), b: spot.get(p) }; }
            used.add(p); l.push(xy(p));
            const next = near(p).filter(q => q !== before && !used.has(q)).sort((a, b) => Number(spot.has(b)) - Number(spot.has(a)) || Math.abs(a - p) % W - Math.abs(b - p) % W);
            const go = next.find(q => !(spot.has(q) && spot.get(q) === spot.get(from) && l.length < 4)); if (go === undefined) return { l, a: spot.get(from), b: undefined }; before = p; p = go;
        }
    };
    for (const p of spot.keys()) for (const q of near(p)) if (!spot.has(q) && !used.has(q)) out.push(walk(p, q));
    for (let p = 0; p < W * H; p++) if (on[p] && !spot.has(p) && !used.has(p) && near(p).length === 1) { used.add(p); out.push(walk(p, near(p)[0])); }
    for (let p = 0; p < W * H; p++) if (on[p] && !spot.has(p) && !used.has(p) && near(p).length) { used.add(p); const r = walk(p, near(p)[0]); r.l.push(r.l[0]); out.push(r); }
    return out;
}
/** Which way a line leaves its end (0) or its other end (1). */
const heading = (l, end) => { const a = end ? l[l.length - 1] : l[0], b = end ? l[Math.max(0, l.length - 12)] : l[Math.min(l.length - 1, 11)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
/** Joins what runs straight on through a crossing, the straightest first. */
function join(list) {
    for (;;) {
        let best = null;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (const [m, at] of [[0, list[i].a], [1, list[i].b]]) for (const [n, to] of [[0, list[j].a], [1, list[j].b]]) {
            if (at === undefined || at !== to) continue; const d = Math.abs(heading(list[i].l, m) - heading(list[j].l, n)), off = Math.abs(Math.PI - Math.min(d, 2 * Math.PI - d)); if (off < 0.75 && (!best || off < best.off)) best = { off, i, j, m, n };
        }
        if (!best) return list;
        const A = list[best.i], B = list[best.j], one = best.m ? A : { l: [...A.l].reverse(), a: A.b, b: A.a }, two = best.n ? { l: [...B.l].reverse(), a: B.b, b: B.a } : B;
        list = list.filter((_, k) => k !== best.i && k !== best.j); list.push({ l: [...one.l, ...two.l.slice(1)], a: one.a, b: two.b });
    }
}
/** Without the small steps of pixels, a point every so often. */
function calm(l) {
    const shut = Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 2, n = l.length, R = 5;
    const soft = l.map((p, i) => { if (!shut && (i === 0 || i === n - 1)) return p; const r = shut ? R : Math.min(R, i, n - 1 - i); let x = 0, y = 0; for (let k = -r; k <= r; k++) { const q = l[shut ? (i + k + n - 1) % (n - 1) : i + k]; x += q[0]; y += q[1]; } return [x / (2 * r + 1), y / (2 * r + 1)]; });
    const m = Math.max(1, Math.round(lenOf(soft) / 7)); return Array.from({ length: m + 1 }, (_, i) => soft[Math.round(i * (n - 1) / m)]);
}
/**
 * @param {ArrayLike<number>} alpha opacity by pixel, 0 to 255
 * @returns {number[][][]} strokes, longest first from the outside in, or [] when the picture is no sign of lines
 */
export function linesOf(alpha, w, h) {
    const bare = thin(enlarge(alpha, w, h)); let list = pieces(bare); const size = Math.max(w, h) * UP;
    // Short stubs that hang on a crossing are the corners of thick lines.
    list = join(list.filter(q => !((q.a === undefined) !== (q.b === undefined) && lenOf(q.l) < size * 0.035))); list = list.filter(q => lenOf(q.l) > size * 0.055); if (!list.length) return [];
    const all = list.flatMap(q => q.l), lo = [0, 1].map(k => Math.min(...all.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...all.map(p => p[k]))), half = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2; if (half < size * 0.1) return [];
    const out = list.map(q => calm(q.l).map(([x, y]) => [(x - (lo[0] + hi[0]) / 2) / half, (y - (lo[1] + hi[1]) / 2) / half])).sort((a, b) => lenOf(b) - lenOf(a));
    return out.slice(0, 26).map(l => (l[0][1] > l[l.length - 1][1] + 0.1 ? [...l].reverse() : l));
}
