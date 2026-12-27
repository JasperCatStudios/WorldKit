/**
 * WorldKit Cognition: where everyone goes on the Family tree chart (fork).
 *
 * A generation to a row, parents above children, partners side by side. The chart makes its own
 * room each time it is drawn:
 *
 *   1. Rows. Partners share a row, and a branch with room to move sits next to the generation it
 *      joins instead of hanging from the top.
 *   2. Order. People are ordered along each row so that as few lines cross as can be. A line that
 *      goes past a row has a place of its own in it, so it never runs through a card.
 *   3. Across. Everyone is drawn toward the people they are joined to, and never closer to the next
 *      card than the gap.
 *   4. Lines. Between two rows, lines that would run over each other get a lane each, and the space
 *      between the rows grows with the lanes. Two lines to one card end side by side.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const TREE = Object.freeze({
    cardW: 150, cardH: 60, smallW: 118, smallH: 46, gapIn: 36, gapKin: 40, gapOut: 60, lineRoom: 22,
    channel: 60, laneIn: 22, lane: 14, port: 14, pad: 30, familyGap: 90, familyLabel: 40,
});

const SOLID_PARENT = new Set(['birth', 'adoptive']);
const SOLID_PARTNER = new Set(['spouse', 'partner', 'engaged']);

/** How a line looks: solid, dashed (step, guardian, former or late partner) or secret. */
export function lineStyle(link, partner = false) {
    if (link?.secret?.on) return 'secret';
    if (partner) return SOLID_PARTNER.has(link?.kind) ? 'solid' : 'dashed';
    return SOLID_PARENT.has(link?.kind) ? 'solid' : 'dashed';
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/* ---- rows ---- */

/** A row for each person: below every parent, level with every partner unless one is the other's descendant. */
function rowsOf(keys, parents, partners) {
    const top = new Map(keys.map(k => [k, k]));
    const find = (k) => { let r = k; while (top.get(r) !== r) r = top.get(r); while (top.get(k) !== r) { const n = top.get(k); top.set(k, r); k = n; } return r; };
    const reaches = (from, to) => {
        const down = new Map();
        for (const l of parents) { const p = find(l.parent); (down.get(p) || down.set(p, []).get(p)).push(find(l.child)); }
        const seen = new Set([from]);
        const stack = [from];
        while (stack.length) for (const n of down.get(stack.pop()) || []) { if (n === to) return true; if (!seen.has(n)) { seen.add(n); stack.push(n); } }
        return false;
    };
    for (const l of [...partners].sort((a, b) => Number(a.secret.on) - Number(b.secret.on))) {
        const [a, b] = [find(l.a), find(l.b)];
        if (a !== b && !reaches(a, b) && !reaches(b, a)) top.set(a, b);
    }
    const groups = [...new Set(keys.map(find))];
    const edges = parents.map(l => [find(l.parent), find(l.child)]);
    const row = new Map(groups.map(g => [g, 0]));
    for (let i = 0, moved = true; moved && i <= groups.length; i++) {
        moved = false;
        for (const [p, c] of edges) if (row.get(c) < row.get(p) + 1) { row.set(c, row.get(p) + 1); moved = true; }
    }
    // A branch held to the rest only by long lines moves down until one of them is short.
    for (let i = 0, moved = true; moved && i < 40; i++) {
        moved = false;
        for (const [p, c] of edges) {
            if (row.get(c) - row.get(p) < 2) continue;
            const branch = new Set([p]);
            for (let n = 0; n !== branch.size;) {
                n = branch.size;
                for (const [x, y] of edges) if (row.get(y) - row.get(x) === 1 && (branch.has(x) || branch.has(y))) { branch.add(x); branch.add(y); }
            }
            if (branch.has(c)) continue;
            const out = edges.filter(([x, y]) => branch.has(x) && !branch.has(y));
            const into = edges.filter(([x, y]) => !branch.has(x) && branch.has(y));
            if (out.length <= into.length) continue;
            const by = Math.min(...out.map(([x, y]) => row.get(y) - row.get(x) - 1));
            for (const g of branch) row.set(g, row.get(g) + by);
            moved = true;
        }
    }
    const used = [...new Set(row.values())].sort((a, b) => a - b);
    return new Map(keys.map(k => [k, used.indexOf(row.get(find(k)))]));
}

/* ---- partners side by side ---- */

/**
 * Partners on one row as one unit: the person with the most partners in the middle, former ones to
 * the left and current ones to the right.
 */
function unitsOf(keys, partners, row, nameOf) {
    const adj = new Map(keys.map(k => [k, []]));
    const byName = (a, b) => nameOf(a).localeCompare(nameOf(b));
    for (const l of partners) if (row.get(l.a) === row.get(l.b)) { adj.get(l.a).push(l.b); adj.get(l.b).push(l.a); }
    const together = (a, b) => SOLID_PARTNER.has(partners.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.kind);
    const seen = new Set();
    const out = [];
    for (const start of [...keys].sort(byName)) {
        if (seen.has(start)) continue;
        const group = [];
        const stack = [start];
        seen.add(start);
        while (stack.length) {
            const k = stack.pop();
            group.push(k);
            for (const n of adj.get(k)) if (!seen.has(n)) { seen.add(n); stack.push(n); }
        }
        group.sort((a, b) => adj.get(b).length - adj.get(a).length || byName(a, b));
        const line = [group[0]];
        const left = new Set(group.slice(1));
        // Each end of the line is carried on with a partner of whoever is there.
        const grow = (end, add, want) => {
            for (let at = end; ;) {
                const next = adj.get(at).filter(n => left.has(n)).sort((a, b) => Number(together(at, b) === want) - Number(together(at, a) === want) || byName(a, b))[0];
                if (!next) return;
                left.delete(next);
                add(next);
                at = next;
            }
        };
        const hub = group[0];
        const former = adj.get(hub).filter(n => !together(hub, n)).sort(byName);
        const current = adj.get(hub).filter(n => together(hub, n)).sort(byName);
        const lefts = former.length ? former : current.slice(1);
        const rights = current.length ? current : former.slice(1);
        for (const n of rights.slice(0, 1)) if (left.delete(n)) { line.push(n); grow(n, x => line.push(x), true); }
        for (const n of lefts.slice(0, 1)) if (left.delete(n)) { line.unshift(n); grow(n, x => line.unshift(x), false); }
        for (const k of group) if (left.delete(k)) { line.push(k); grow(k, x => line.push(x), true); }
        out.push({ keys: line, row: row.get(hub) });
    }
    return out;
}

/* ---- the chart ---- */

/** Places as near to `want` as the room between them lets (weighted least squares, in order). */
function settle(items, want, weight, room) {
    const blocks = [];
    let at = 0;
    items.forEach((it, i) => {
        if (i) at += room(items[i - 1], it);
        blocks.push({ sum: (want[i] - at) * weight[i], w: weight[i], n: 1 });
        while (blocks.length > 1) {
            const b = blocks[blocks.length - 1];
            const a = blocks[blocks.length - 2];
            if (a.sum / a.w <= b.sum / b.w) break;
            a.sum += b.sum; a.w += b.w; a.n += b.n;
            blocks.pop();
        }
    });
    at = 0;
    let i = 0;
    for (const b of blocks) for (let n = 0; n < b.n; n++, i++) { if (i) at += room(items[i - 1], items[i]); items[i].x = b.sum / b.w + at; }
}

/** How many pairs of lines cross between two rows: `lines` is [[from, to]] in places along each. */
function crossings(lines) {
    let n = 0;
    for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) if ((lines[i][0] - lines[j][0]) * (lines[i][1] - lines[j][1]) < 0) n++;
    return n;
}

/**
 * The chart of one family.
 * @param {object} world A normalized family record.
 * @param {(key: string) => string} nameOf
 * @param {string[]} keys Whom to draw.
 * @param {{ spread?: number }} [opts] spread: how far apart to set people who are not partners (1 is close).
 */
export function familyChart(world, nameOf, keys, { spread = 1 } = {}) {
    const T = TREE;
    if (!keys.length) return { width: 0, height: 0, rows: 0, nodes: [], lines: [] };
    const inside = new Set(keys);
    const parents = world.parents.filter(l => inside.has(l.parent) && inside.has(l.child));
    const partners = world.partners.filter(l => inside.has(l.a) && inside.has(l.b));
    const row = rowsOf(keys, parents, partners);
    const rows = Math.max(...row.values()) + 1;
    const units = unitsOf(keys, partners, row, nameOf);
    const small = new Set(world.people.filter(p => p.unknown).map(p => p.key));
    const W = (k) => (small.has(k) ? T.smallW : T.cardW);
    const H = (k) => (small.has(k) ? T.smallH : T.cardH);
    const unitOf = new Map();
    const measure = (u) => {
        let x = 0;
        u.at = new Map();
        for (const k of u.keys) { u.at.set(k, x + W(k) / 2); x += W(k) + T.gapIn; }
        u.w = x - T.gapIn;
        for (const [k, c] of u.at) u.at.set(k, c - u.w / 2);
    };
    for (const u of units) { u.x = 0; measure(u); for (const k of u.keys) unitOf.set(k, u); }
    const beside = (a, b) => unitOf.get(a) === unitOf.get(b) && Math.abs(unitOf.get(a).keys.indexOf(a) - unitOf.get(b).keys.indexOf(b)) === 1;

    /* What is drawn between rows. A run goes from one person, or a couple, down to everyone at its ends. */
    const runs = new Map();
    const runTo = (from, kind, style, key, linkIds) => {
        const id = `${[...from].sort().join('+')}|${kind === 'child' ? style : linkIds[0]}`;
        const r = runs.get(id) || runs.set(id, { id, from, kind, style, row: row.get(from[0]), ends: [], holds: [] }).get(id);
        r.ends.push({ key, linkIds });
    };
    const flat = [];   // Partners side by side.
    const loops = [];  // Two people on one row joined around whoever sits between them.
    const between = (l, a, b, kind, style) => {
        if (row.get(a) === row.get(b)) loops.push({ id: l.id, a, b, kind, style, over: kind === 'pair' });
        else { const [hi, lo] = row.get(a) < row.get(b) ? [a, b] : [b, a]; runTo([hi], kind, style, lo, [l.id]); }
    };
    for (const l of partners) {
        if (beside(l.a, l.b)) flat.push(l);
        else between(l, l.a, l.b, 'partner', lineStyle(l, true));
    }
    for (const s of world.pairSecrets || []) if (inside.has(s.a) && inside.has(s.b)) between(s, s.a, s.b, 'pair', 'secret');
    for (const child of keys) {
        const links = parents.filter(l => l.child === child);
        const used = new Set();
        // Two parents who are partners, linked to this child the same way, share one line.
        for (const a of links) {
            if (used.has(a)) continue;
            const b = links.find(o => o !== a && !used.has(o) && lineStyle(a) === lineStyle(o) && beside(a.parent, o.parent)
                && partners.some(l => (l.a === a.parent && l.b === o.parent) || (l.a === o.parent && l.b === a.parent)));
            if (!b) continue;
            used.add(a); used.add(b);
            runTo([a.parent, b.parent], 'child', lineStyle(a), child, [a.id, b.id]);
        }
        for (const a of links) if (!used.has(a)) runTo([a.parent], 'child', lineStyle(a), child, [a.id]);
    }
    // A place in every row a run goes past.
    const items = Array.from({ length: rows }, (_, g) => units.filter(u => u.row === g));
    for (const r of runs.values()) {
        const last = Math.max(...r.ends.map(e => row.get(e.key)));
        for (let g = r.row + 1; g < last; g++) { const hold = { hold: true, run: r, w: 0, x: 0, row: g }; r.holds[g] = hold; items[g].push(hold); }
    }

    /* Which places are joined, row to row: from and to are { item, off() }. */
    const spot = (ks) => ({ item: unitOf.get(ks[0]), off: () => mean(ks.map(k => unitOf.get(ks[0]).at.get(k))) });
    const held = (h) => ({ item: h, off: () => 0 });
    const joins = Array.from({ length: rows }, () => []);   // joins[g]: between row g-1 and g.
    for (const r of runs.values()) {
        const start = (g) => (g === r.row ? spot(r.from) : held(r.holds[g]));
        for (const e of r.ends) { const g = row.get(e.key); joins[g].push({ from: start(g - 1), to: spot([e.key]), w: r.kind === 'child' ? 1 : 0.3 }); }
        for (let g = r.row + 1; g < rows; g++) if (r.holds[g]) joins[g].push({ from: start(g - 1), to: held(r.holds[g]), w: g - 1 === r.row ? 2 : 5 });
    }

    /* The order along each row. */
    const number = (g) => items[g].forEach((it, i) => { it.i = i; });
    const place = (s) => s.item.i + (s.item.w ? s.off() / (s.item.w + 1) : 0);
    const count = (g) => (g > 0 && g < rows ? crossings(joins[g].map(j => [place(j.from), place(j.to)])) : 0);
    const total = () => items.reduce((n, _, g) => n + count(g), 0);
    const sortRow = (g, side) => {
        const near = new Map();
        for (const j of side === 'up' ? joins[g] : joins[g + 1] || []) {
            const [me, them] = side === 'up' ? [j.to, j.from] : [j.from, j.to];
            (near.get(me.item) || near.set(me.item, []).get(me.item)).push(place(them));
        }
        const at = new Map(items[g].map((it, i) => [it, near.has(it) ? mean(near.get(it)) : null]));
        // Someone joined to nobody on that side keeps their place among the rest.
        const free = items[g].filter(it => at.get(it) !== null).sort((a, b) => at.get(a) - at.get(b) || a.i - b.i);
        items[g] = items[g].map(it => (at.get(it) === null ? it : free.shift()));
        number(g);
    };
    const flip = (u) => { u.keys.reverse(); measure(u); };
    const save = () => ({ n: total(), order: items.map(r => [...r]), keys: units.map(u => [...u.keys]) });
    const back = (s) => { s.order.forEach((r, g) => { items[g] = [...r]; number(g); }); units.forEach((u, i) => { u.keys = [...s.keys[i]]; measure(u); }); };
    for (let g = 0; g < rows; g++) number(g);
    const lots = keys.length > 160;
    const better = () => {
        for (let round = 0, moved = true; moved && round < (lots ? 1 : 6); round++) {
            moved = false;
            for (let g = 0; g < rows; g++) {
                const here = () => count(g) + count(g + 1);
                for (const u of items[g]) {
                    if (u.hold || u.keys.length < 2) continue;
                    const was = here();
                    flip(u);
                    if (here() < was) moved = true; else flip(u);
                }
                for (let i = 1; i < items[g].length; i++) {
                    const was = here();
                    const swap = () => { [items[g][i - 1], items[g][i]] = [items[g][i], items[g][i - 1]]; number(g); };
                    swap();
                    if (here() < was) moved = true; else swap();
                }
            }
        }
    };
    let best = save();
    for (let pass = 0; pass < (lots ? 4 : 10) && best.n; pass++) {
        for (let g = 1; g < rows; g++) sortRow(g, 'up');
        better();
        let s = save();
        if (s.n < best.n) best = s;
        for (let g = rows - 2; g >= 0; g--) sortRow(g, 'down');
        better();
        s = save();
        if (s.n < best.n) best = s;
    }
    back(best);

    /* Where along the row. Brothers and sisters sit a little closer than people who are not. */
    const family = new Map(units.map(u => [u, new Set(u.keys.flatMap(k => parents.filter(l => l.child === k).map(l => l.parent)))]));
    const room = (a, b) => {
        if (a.hold || b.hold) return a.w / 2 + b.w / 2 + T.lineRoom * (a.hold && b.hold ? 0.8 : 1);
        const kin = [...family.get(a)].some(p => family.get(b).has(p));
        return a.w / 2 + b.w / 2 + (kin ? T.gapKin : T.gapOut) * spread;
    };
    for (const r of items) { let x = 0; r.forEach((it, i) => { if (i) x += room(r[i - 1], it); it.x = x; }); }
    const pull = (g, up, down) => {
        const sum = new Map(items[g].map(it => [it, [0, 0]]));
        const add = (me, them, w) => { const s = sum.get(me.item); s[0] += (them.item.x + them.off() - me.off()) * w; s[1] += w; };
        if (up) for (const j of joins[g]) add(j.to, j.from, j.w);
        if (down) for (const j of joins[g + 1] || []) add(j.from, j.to, j.w);
        const s = items[g].map(it => sum.get(it));
        settle(items[g], items[g].map((it, i) => (s[i][1] ? s[i][0] / s[i][1] : it.x)), s.map(x => x[1] || 0.05), room);
    };
    for (let i = 0; i < (lots ? 12 : 40); i++) {
        for (let g = 1; g < rows; g++) pull(g, true, i > 5);
        for (let g = rows - 2; g >= 0; g--) pull(g, i > 5, true);
    }
    const leftmost = Math.min(...items.flat().map(it => it.x - it.w / 2));
    for (const it of items.flat()) it.x = Math.round(it.x - leftmost + T.pad);
    const width = Math.max(...items.flat().map(it => it.x + it.w / 2)) + T.pad;
    const X = (k) => Math.round(unitOf.get(k).x + unitOf.get(k).at.get(k));

    /* Lines that meet one side of a card end side by side. */
    const ports = new Map();
    const port = (key, side, owner, toward) => { const id = `${side}|${key}`; (ports.get(id) || ports.set(id, []).get(id)).push({ owner, toward }); };
    for (const r of runs.values()) {
        const target = mean(r.ends.map(e => X(e.key)));
        port(r.from.length > 1 ? [...r.from].sort().join('+') : r.from[0], 'down', r.id, target);
        for (const e of r.ends) port(e.key, 'up', r.id, mean(r.from.map(X)));
    }
    for (const l of loops) for (const [me, them] of [[l.a, l.b], [l.b, l.a]]) port(me, l.over ? 'up' : 'down', l.id, X(them));
    for (const list of ports.values()) list.sort((a, b) => a.toward - b.toward);
    const portX = (key, side, owner, base, step = T.port) => {
        const list = ports.get(`${side}|${key}`);
        return Math.round(base + (list.findIndex(p => p.owner === owner) - (list.length - 1) / 2) * Math.min(step, 100 / list.length));
    };
    const startX = (r) => {
        const base = r.from.length > 1 ? r.from.map(k => X(k) + (X(k) < mean(r.from.map(X)) ? W(k) / 2 : -W(k) / 2)) : [X(r.from[0])];
        return portX(r.from.length > 1 ? [...r.from].sort().join('+') : r.from[0], 'down', r.id, mean(base), r.from.length > 1 ? 12 : T.port);
    };
    const runX = (r, g) => (g === r.row ? startX(r) : r.holds[g].x);
    /** Where a run ends on a card: its middle, or a little off it when that saves a small step in the line. */
    const endX = (r, key) => {
        const x = portX(key, 'up', r.id, X(key));
        const from = runX(r, row.get(key) - 1);
        return ports.get(`up|${key}`).length === 1 && Math.abs(from - x) <= T.port * 2 ? from : x;
    };

    /* The lanes between rows: gap g is above row g. */
    const gaps = Array.from({ length: rows + 1 }, () => []);
    for (const r of runs.values()) {
        for (let g = r.row + 1; g < rows; g++) {
            const outs = r.ends.filter(e => row.get(e.key) === g).map(e => endX(r, e.key));
            if (r.holds[g]) outs.push(r.holds[g].x);
            if (outs.length) gaps[g].push({ id: r.id, tops: [runX(r, g - 1)], bottoms: outs });
        }
    }
    for (const l of loops) {
        const xs = [l.a, l.b].map(k => portX(k, l.over ? 'up' : 'down', l.id, X(k)));
        gaps[row.get(l.a) + (l.over ? 0 : 1)].push({ id: l.id, tops: l.over ? [] : xs, bottoms: l.over ? xs : [], loop: true });
    }
    const near = (a, b) => a.some(x => b.some(y => Math.abs(x - y) < 6));
    const lanes = gaps.map((nets) => {
        for (const n of nets) { const all = [...n.tops, ...n.bottoms]; n.lo = Math.min(...all); n.hi = Math.max(...all); n.lane = n.hi === n.lo ? -1 : null; }
        const wait = nets.filter(n => n.lane === null).sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo) || a.lo - b.lo);
        const done = [];
        while (wait.length) {
            // A line that comes down where another goes on down must turn first.
            let i = wait.findIndex(n => !wait.some(o => o !== n && near(o.tops, n.bottoms)));
            if (i < 0) i = 0;
            const [n] = wait.splice(i, 1);
            let lane = 0;
            for (const o of done) if (near(o.tops, n.bottoms)) lane = Math.max(lane, o.lane + 1);
            while (done.some(o => o.lane === lane && o.lo < n.hi + 10 && n.lo < o.hi + 10)) lane++;
            n.lane = lane;
            done.push(n);
        }
        return done.length ? Math.max(...done.map(n => n.lane)) + 1 : 0;
    });
    const rowY = [];
    let y = T.pad + (lanes[0] ? T.laneIn + lanes[0] * T.lane : 0);
    for (let g = 0; g < rows; g++) {
        rowY.push(y);
        y += T.cardH + (g < rows - 1 || lanes[g + 1] ? Math.max(g < rows - 1 ? T.channel : 0, T.laneIn * 2 + (lanes[g + 1] - 1) * T.lane) : 0);
    }
    const height = y + T.pad;
    const top = (k) => rowY[row.get(k)] + (T.cardH - H(k)) / 2;
    const laneY = (g, id) => {
        const n = gaps[g].find(o => o.id === id);
        if (n.lane < 0) return null;
        const from = g ? rowY[g - 1] + T.cardH : rowY[0] - T.laneIn - lanes[0] * T.lane;
        const height = g < rows ? rowY[g] - from : T.laneIn * 2 + (lanes[g] - 1) * T.lane;
        return Math.round(from + height / 2 + (n.lane - (lanes[g] - 1) / 2) * T.lane);
    };

    const nodes = keys.map(k => ({ key: k, gen: row.get(k), x: X(k) - W(k) / 2, y: top(k), w: W(k), h: H(k) }));
    const lines = [];
    for (const l of flat) {
        const [a, b] = X(l.a) < X(l.b) ? [l.a, l.b] : [l.b, l.a];
        const mid = rowY[row.get(a)] + T.cardH / 2;
        lines.push({ kind: 'partner', style: lineStyle(l, true), points: [[X(a) + W(a) / 2, mid], [X(b) - W(b) / 2, mid]], linkIds: [l.id] });
    }
    for (const l of loops) {
        const at = laneY(row.get(l.a) + (l.over ? 0 : 1), l.id);
        const end = (k) => [portX(k, l.over ? 'up' : 'down', l.id, X(k)), top(k) + (l.over ? 0 : H(k))];
        const [p, q] = [end(l.a), end(l.b)];
        lines.push({ kind: l.kind, style: l.style, points: [p, [p[0], at], [q[0], at], q], linkIds: [l.id] });
    }
    for (const r of runs.values()) {
        const x0 = startX(r);
        const y0 = r.from.length > 1 ? rowY[r.row] + T.cardH / 2 : top(r.from[0]) + H(r.from[0]);
        for (const e of r.ends) {
            const points = [[x0, y0]];
            const to = row.get(e.key);
            for (let g = r.row + 1; g <= to; g++) {
                const x = g === to ? endX(r, e.key) : r.holds[g].x;
                const at = laneY(g, r.id);
                if (at !== null) points.push([points[points.length - 1][0], at], [x, at]);
            }
            points.push([points[points.length - 1][0], top(e.key)]);
            lines.push({ kind: r.kind, style: r.style, points, linkIds: e.linkIds });
        }
    }
    return { width, height, rows, nodes, lines };
}
