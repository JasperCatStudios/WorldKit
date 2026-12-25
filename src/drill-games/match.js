import { H, clamp, lerp, base, tell, speak, gain, slip } from './kit.js';
/* ---- Clear away what ails them, three in a row ------------------------------------------- */
const FC = 7, FR = 6;
/** ails: the names of the six ailments. words: { row, all, next, first, four }. */
export const makeMatch = (id, ails, words) => {
const faith = {
    make(o) {
        const s = base(id, o), wide = s.W > 760, cell = wide ? 76 : Math.min(62, (s.W - 24) / FC); Object.assign(s, { kinds: s.level === 'hard' ? 6 : 5, wide, cell, left: wide ? s.W - FC * cell - 24 : (s.W - FC * cell) / 2, top: H - FR * cell - (wide ? 14 : 8), grid: [], phase: 'idle', pt: 0, chain: 0, sel: -1, ways: [], pick: 0, pickAt: 0, who: -1, rest: 0.4, pops: [], total: 6 });
        const r = s.rng; s.sick = Array.from({ length: 6 }, (_, n) => { const bag = [...Array(s.kinds).keys()].sort(() => r() - 0.5), many = n < 2 ? 1 : n < 5 ? 2 : 3; return { need: bag.slice(0, many).map(k => ({ k, n: n < 2 ? 6 + n * 2 : [0, 0, 6, 6, 7, 6][n], done: 0 })), moves: Math.round([7, 8, 10, 10, 11, 14][n] * (s.level === 'relaxed' ? 1.7 : s.level === 'hard' ? 1.05 : 1.25)) }; });
        do s.grid = Array.from({ length: FC * FR }, () => faith.tile(s)); while (faith.lines(s).length || !faith.moves(s).length); faith.think(s); return s;
    },
    tile: (s, dy = 0) => ({ k: Math.floor(s.rng() * s.kinds), sp: 0, dx: 0, dy }),
    spot: (s, n) => ({ x: s.left + (n % FC + 0.5) * s.cell, y: s.top + (Math.floor(n / FC) + 0.5) * s.cell }),
    at: (s, x, y) => { const c = Math.floor((x - s.left) / s.cell), r = Math.floor((y - s.top) / s.cell); return c < 0 || r < 0 || c >= FC || r >= FR ? -1 : r * FC + c; },
    beside: (a, b) => (Math.abs(a - b) === FC) || (Math.abs(a - b) === 1 && Math.floor(a / FC) === Math.floor(b / FC)),
    /** Every run of three or more. */
    lines(s) { const L = [], G = s.grid; const run = (start, step, len) => { let from = 0; for (let i = 1; i <= len; i++) if (i === len || G[start + i * step].k !== G[start + from * step].k) { if (i - from > 2) L.push(Array.from({ length: i - from }, (_, q) => start + (from + q) * step)); from = i; } }; for (let r = 0; r < FR; r++) run(r * FC, 1, FC); for (let c = 0; c < FC; c++) run(c, FC, FR); return L; },
    swap(s, a, b) { [s.grid[a], s.grid[b]] = [s.grid[b], s.grid[a]]; },
    /** Every swap that makes a line, the most useful first. */
    moves(s) { const out = [], need = new Set((s.sick[s.who]?.need || []).filter(q => q.done < q.n).map(q => q.k)); for (let a = 0; a < FC * FR; a++) for (const b of [a + 1, a + FC]) { if (b >= FC * FR || !faith.beside(a, b)) continue; faith.swap(s, a, b); const L = faith.lines(s); faith.swap(s, a, b); if (L.length) out.push({ a, b, worth: L.reduce((q, l) => q + l.length * (need.has(s.grid[a].k === s.grid[b].k ? -1 : faith.kindAfter(s, a, b, l[0])) ? 3 : 1) + (l.length > 3 ? 3 : 0), 0) }); } return out.sort((p, q) => q.worth - p.worth); },
    kindAfter: (s, a, b, n) => s.grid[n === a ? b : n === b ? a : n].k,
    think(s) { s.ways = faith.moves(s); let n = 0; while (!s.ways.length && n++ < 60) { do s.grid = s.grid.map(() => faith.tile(s, -0.6)); while (faith.lines(s).length); s.ways = faith.moves(s); s.mixed = s.t; } s.pick = Math.floor(s.rng() * Math.min(4, s.ways.length)); s.pickAt = s.t; },
    go(s, a, b) { faith.swap(s, a, b); const dc = a % FC - b % FC, dr = Math.floor(a / FC) - Math.floor(b / FC); Object.assign(s.grid[b], { dx: dc, dy: dr }); Object.assign(s.grid[a], { dx: -dc, dy: -dr }); s.last = [a, b]; s.sel = -1; s.from = null; s.chain = 0; s.phase = 'swap'; s.pt = 0; tell(s, 'move'); },
    clear(s, L) {
        const gone = new Set(L.flat()), G = s.grid, make = []; for (const l of L) if (l.length > 3) make.push([l.find(n => s.last?.includes(n)) ?? l[1], l.length > 4 ? 2 : 1, G[l[0]].k]); const todo = [...gone].filter(n => G[n].sp), used = new Set(); s.beams = [];
        while (todo.length) { const n = todo.pop(); if (used.has(n)) continue; used.add(n); const hit = G[n].sp === 2 ? G.map((q, m) => (q.k === G[n].k ? m : -1)).filter(m => m >= 0) : G.map((_, m) => m).filter(m => m % FC === n % FC || Math.floor(m / FC) === Math.floor(n / FC)); s.beams.push({ n, sp: G[n].sp }); for (const m of hit) { gone.add(m); if (G[m].sp) todo.push(m); } tell(s, 'made', faith.spot(s, n)); speak(s, G[n].sp === 2 ? 'Fortify! Every one of them, gone.' : 'Physic! A whole row and column.'); }
        const P = s.sick[s.who]; for (const n of gone) { G[n].gone = true; const q = P?.need.find(q => q.k === G[n].k); if (q && q.done < q.n) { q.done++; s.score += 6 * s.chain; } else s.score += 2; } const m = faith.spot(s, L[0][1]); tell(s, s.chain > 1 ? 'perfect' : 'strike', { x: m.x, y: m.y, n: gone.size * 5 * s.chain }); s.score += gone.size * 3 * s.chain; if (s.chain === 3) speak(s, 'The light keeps flowing. Wonderful!');
        for (const [n, sp, k] of make) if (!s.beams.length) Object.assign(G[n], { gone: false, sp, k, born: s.t }); s.phase = 'clear'; s.pt = 0;
    },
    fall(s) { for (let c = 0; c < FC; c++) { let w = FR - 1; for (let r = FR - 1; r >= 0; r--) { const q = s.grid[r * FC + c]; if (q.gone) continue; if (w !== r) { q.dy = r - w; s.grid[w * FC + c] = q; } w--; } const fresh = w + 1; for (; w >= 0; w--) s.grid[w * FC + c] = faith.tile(s, -fresh); } s.phase = 'fall'; s.pt = 0; },
    settle(s) {
        const L = faith.lines(s); if (L.length) { s.chain++; faith.clear(s, L); return; } s.phase = 'idle'; s.last = null; const P = s.sick[s.who]; if (P && !P.end) { if (P.need.every(q => q.done >= q.n)) { P.end = 'well'; s.score += P.moves * 5; tell(s, 'counter', { x: s.wide ? 150 : 70, y: s.wide ? 300 : 80, n: gain(s, 50) }); s.rest = 1.3; s.said = s.t; } else if (P.moves <= 0) { P.end = 'rest'; tell(s, 'hurt', { x: s.wide ? 150 : 70, y: s.wide ? 300 : 80 }); slip(s, 'Off to the infirmary with this one. Clear the ailments in the list first.'); s.rest = 1.3; } } faith.think(s);
    },
    step(s, dt, i) {
        s.pt += dt; let moving = false; for (const q of s.grid) { const v = (s.phase === 'fall' ? 11 : 7) * dt; for (const k of ['dx', 'dy']) if (q[k]) { q[k] = Math.abs(q[k]) <= v ? 0 : q[k] - Math.sign(q[k]) * v; moving = true; } }
        if (s.phase === 'swap' && !moving) { if (faith.lines(s).length) { s.sick[s.who].moves--; faith.settle(s); } else { const [a, b] = s.last; faith.go(s, a, b); s.phase = 'back'; tell(s, 'miss'); } } else if (s.phase === 'back' && !moving) { s.phase = 'idle'; s.last = null; } else if (s.phase === 'clear' && s.pt > 0.3) faith.fall(s); else if (s.phase === 'fall' && !moving) { s.last = null; faith.settle(s); }
        const P = s.sick[s.who]; if (s.phase !== 'idle') return; if (!P || P.end) { s.rest -= dt; if (s.rest <= 0) { s.who++; if (s.who >= s.sick.length) { s.who = s.sick.length - 1; s.over = 'done'; return; } tell(s, 'portal'); if (s.who === 0) speak(s, 'Swap two neighbours to put three of the same ailment in a row.'); if (s.who === 2) speak(s, 'Two ailments at once. Four in a row makes a Physic, five a Fortify.'); faith.think(s); } return; }
        if (s.t - s.pickAt > 1.1 / s.lv.pace && s.ways.length) { s.pickAt = s.t; s.pick = (s.pick + 1) % Math.min(4, s.ways.length); }
        if (i.press && s.ways.length) { const w = s.ways[s.pick]; faith.go(s, w.a, w.b); return; }
        if (i.hit) { const n = faith.at(s, i.x, i.y); if (n < 0) s.sel = -1; else if (s.sel >= 0 && faith.beside(s.sel, n)) { faith.go(s, s.sel, n); return; } else { s.sel = n; s.from = { n, x: i.x, y: i.y }; tell(s, 'knot'); } }
        else if (i.down && s.from) { const dx = i.x - s.from.x, dy = i.y - s.from.y; if (Math.max(Math.abs(dx), Math.abs(dy)) > s.cell * 0.45) { const n = s.from.n, to = Math.abs(dx) > Math.abs(dy) ? n + Math.sign(dx) : n + Math.sign(dy) * FC; s.from = null; if (to >= 0 && to < FC * FR && faith.beside(n, to)) faith.go(s, n, to); } } else if (!i.down) s.from = null;
    },
    progress: (s) => clamp((s.good + s.slips) / s.total, 0, 1),
};
    return faith;
};
