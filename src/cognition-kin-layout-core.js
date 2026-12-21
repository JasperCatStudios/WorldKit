/**
 * WorldKit Cognition: where things go on the Family tree and Circles tabs (fork).
 *
 * treeLayout places everyone in a world's family tree on a chart, a generation to a row: parents
 * above children, partners side by side on one row, and each family kept near its parents. It
 * returns boxes and lines in plain numbers; ui-cognition-family.js draws them.
 *
 * circleLayout sizes the Circles tab: a small circle shows each member's portrait around its name,
 * and a big one (more than SMALL_MAX people, or with circles inside it) is a thick ring holding its
 * smaller circles. Rings deeper than the view shows are left closed, with a count.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { rankedMembers } from './cognition-circles-core.js';

export const TREE = Object.freeze({ cardW: 150, cardH: 60, gapIn: 26, gapOut: 56, rowH: 130, pad: 30, familyGap: 120, familyLabel: 40 });

const SOLID_PARENT = new Set(['birth', 'adoptive']);
const SOLID_PARTNER = new Set(['spouse', 'partner', 'engaged']);

/** How a line looks: solid, dashed (step, guardian, former or late partner) or secret. */
export function lineStyle(link, partner = false) {
    if (link?.secret?.on) return 'secret';
    if (partner) return SOLID_PARTNER.has(link?.kind) ? 'solid' : 'dashed';
    return SOLID_PARENT.has(link?.kind) ? 'solid' : 'dashed';
}

/** The people a tree draws: everyone with at least one parent or partner link. */
export function treePeople(world) {
    const linked = new Set();
    for (const l of world.parents) { linked.add(l.parent); linked.add(l.child); }
    for (const l of world.partners) { linked.add(l.a); linked.add(l.b); }
    return world.people.filter(p => linked.has(p.key)).map(p => p.key);
}

/** A generation for each person: below every parent, level with every partner. */
function generations(world, keys) {
    const gen = new Map(keys.map(k => [k, 0]));
    const cap = Math.min(60, keys.length + 2);
    for (let round = 0; round < cap * 2; round++) {
        let moved = false;
        for (const l of world.parents) {
            if (!gen.has(l.parent) || !gen.has(l.child)) continue;
            const want = Math.min(cap, gen.get(l.parent) + 1);
            if (gen.get(l.child) < want) { gen.set(l.child, want); moved = true; }
        }
        for (const l of world.partners) {
            if (!gen.has(l.a) || !gen.has(l.b)) continue;
            const g = Math.max(gen.get(l.a), gen.get(l.b));
            if (gen.get(l.a) !== g || gen.get(l.b) !== g) { gen.set(l.a, g); gen.set(l.b, g); moved = true; }
        }
        if (!moved) break;
    }
    // A row nobody is in is closed up.
    const used = [...new Set(gen.values())].sort((a, b) => a - b);
    const squeeze = new Map(used.map((g, i) => [g, i]));
    for (const [k, g] of gen) gen.set(k, squeeze.get(g));
    return gen;
}

/**
 * Partners on one row as one unit, in an order that keeps each next to the one they are with:
 * the person with the most partners in the middle, the others either side.
 */
function units(world, keys, gen, nameOf) {
    const adj = new Map(keys.map(k => [k, []]));
    for (const l of world.partners) {
        if (adj.has(l.a) && adj.has(l.b) && gen.get(l.a) === gen.get(l.b)) { adj.get(l.a).push(l.b); adj.get(l.b).push(l.a); }
    }
    const seen = new Set();
    const out = [];
    const byName = (a, b) => nameOf(a).localeCompare(nameOf(b));
    for (const start of [...keys].sort(byName)) {
        if (seen.has(start)) continue;
        // The whole group of partners this person is in.
        const group = [];
        const stack = [start];
        seen.add(start);
        while (stack.length) {
            const k = stack.pop();
            group.push(k);
            for (const n of adj.get(k)) if (!seen.has(n)) { seen.add(n); stack.push(n); }
        }
        group.sort((a, b) => adj.get(b).length - adj.get(a).length || byName(a, b));
        const hub = group[0];
        const row = [hub];
        let left = true;
        const placed = new Set([hub]);
        // Former partners go to the left of the hub, current ones to the right, so the line
        // between current partners is the one their children hang from.
        const partnerKind = (a, b) => world.partners.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.kind || '';
        const near = [...adj.get(hub)].sort((a, b) => (SOLID_PARTNER.has(partnerKind(hub, a)) ? 1 : 0) - (SOLID_PARTNER.has(partnerKind(hub, b)) ? 1 : 0) || byName(a, b));
        for (const n of near) {
            if (placed.has(n)) continue;
            placed.add(n);
            if (SOLID_PARTNER.has(partnerKind(hub, n))) row.push(n);
            else if (left) row.unshift(n);
            else row.push(n);
            left = !left;
        }
        for (const k of group) if (!placed.has(k)) { placed.add(k); row.push(k); }
        out.push({ gen: gen.get(hub), keys: row });
    }
    return out;
}

/**
 * The chart of a whole world's tree.
 * @param {object} world A normalized family record.
 * @param {(key: string) => string} nameOf
 * @returns {{ width: number, height: number, rows: number,
 *   nodes: { key: string, gen: number, x: number, y: number }[],
 *   lines: { kind: 'partner'|'child', style: string, points: number[][], linkIds: string[] }[] }}
 */
function oneTreeLayout(world, nameOf = (k) => k, keys = treePeople(world)) {
    const T = TREE;
    if (!keys.length) return { width: 0, height: 0, rows: 0, nodes: [], lines: [] };
    const gen = generations(world, keys);
    const rows = Math.max(...gen.values()) + 1;
    const all = units(world, keys, gen, nameOf);
    const byGen = Array.from({ length: rows }, (_, g) => all.filter(u => u.gen === g));

    const unitW = (u) => u.keys.length * T.cardW + (u.keys.length - 1) * T.gapIn;
    const pos = new Map();
    const place = (g) => {
        let x = 0;
        for (const u of byGen[g]) {
            u.keys.forEach((k, i) => pos.set(k, x + i * (T.cardW + T.gapIn)));
            x += unitW(u) + T.gapOut;
        }
    };
    const centre = (k) => (pos.get(k) ?? 0) + T.cardW / 2;
    const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
    const parentsOf = (k) => world.parents.filter(l => l.child === k && gen.has(l.parent)).map(l => l.parent);
    const childrenOf = (k) => world.parents.filter(l => l.parent === k && gen.has(l.child)).map(l => l.child);
    const sortBy = (g, near) => {
        const list = byGen[g].map((u, i) => ({ u, i, at: mean(u.keys.flatMap(near).map(centre)) }));
        // A unit with nobody to sit near keeps its place among the rest.
        let last = -Infinity;
        for (const e of list) { if (e.at === null) e.at = last; else last = e.at; }
        list.sort((a, b) => a.at - b.at || a.i - b.i);
        byGen[g] = list.map(e => e.u);
    };
    for (let g = 0; g < rows; g++) place(g);
    // Each row is sorted under its parents, then each row above over its children, twice over.
    for (let pass = 0; pass < 2; pass++) {
        for (let g = 1; g < rows; g++) { sortBy(g, parentsOf); place(g); }
        for (let g = rows - 2; g >= 0; g--) { sortBy(g, childrenOf); place(g); }
    }
    for (let g = 1; g < rows; g++) { sortBy(g, parentsOf); place(g); }

    // Each row is centred on the widest.
    const widthOf = (g) => (byGen[g].length ? byGen[g].reduce((s, u) => s + unitW(u), 0) + (byGen[g].length - 1) * T.gapOut : 0);
    const widest = Math.max(...byGen.map((_, g) => widthOf(g)));
    for (let g = 0; g < rows; g++) {
        const shift = (widest - widthOf(g)) / 2;
        for (const u of byGen[g]) for (const k of u.keys) pos.set(k, pos.get(k) + shift);
    }

    const X = (k) => T.pad + pos.get(k);
    const Y = (k) => T.pad + gen.get(k) * T.rowH;
    const nodes = keys.map(k => ({ key: k, gen: gen.get(k), x: X(k), y: Y(k) }));
    const lines = [];
    const partnerLink = (a, b) => world.partners.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    for (const l of world.partners) {
        if (!gen.has(l.a) || !gen.has(l.b)) continue;
        const [a, b] = X(l.a) < X(l.b) ? [l.a, l.b] : [l.b, l.a];
        const y = Y(a) + T.cardH / 2;
        lines.push({ kind: 'partner', style: lineStyle(l, true), points: [[X(a) + T.cardW, y], [X(b), y]], linkIds: [l.id] });
    }
    for (const child of keys) {
        const links = world.parents.filter(l => l.child === child && gen.has(l.parent));
        const used = new Set();
        const cx = X(child) + T.cardW / 2;
        const top = Y(child);
        const elbow = (fromX, fromY, style, ids) => {
            const midY = top - (top - fromY) / 2;
            lines.push({ kind: 'child', style, points: [[fromX, fromY], [fromX, midY], [cx, midY], [cx, top]], linkIds: ids });
        };
        // Two parents who are partners, linked to this child the same way, share one line from
        // the middle of the line between them.
        for (const a of links) {
            if (used.has(a.id)) continue;
            const b = links.find(o => o !== a && !used.has(o.id) && partnerLink(a.parent, o.parent)
                && lineStyle(a) === lineStyle(o) && gen.get(a.parent) === gen.get(o.parent));
            if (b) {
                used.add(a.id); used.add(b.id);
                const x = (X(a.parent) + X(b.parent) + T.cardW) / 2;
                elbow(x, Y(a.parent) + T.cardH / 2, lineStyle(a), [a.id, b.id]);
            }
        }
        for (const a of links) {
            if (used.has(a.id)) continue;
            used.add(a.id);
            elbow(X(a.parent) + T.cardW / 2, Y(a.parent) + T.cardH, lineStyle(a), [a.id]);
        }
    }
    return {
        width: widest + T.pad * 2,
        height: (rows - 1) * T.rowH + T.cardH + T.pad * 2,
        rows, nodes, lines,
    };
}

/* ---- circles ------------------------------------------------------------------------------ */

export const CIRCLES = Object.freeze({
    smallMax: 8, portrait: 28, titleRoom: 36, smallMin: 128,
    ringBorder: 10, ringPad: 16, labelH: 34, gap: 14, depth: 2,
});

/**
 * How big a small circle with `n` portraits is: the portraits sit on a ring with room between
 * them, and the middle keeps `titleRoom` free all round for the name, so faces never cover it.
 */
export function smallCircleSize(n, C = CIRCLES) {
    const onRing = (Math.max(1, n) * (C.portrait + 6)) / (2 * Math.PI);
    const ring = Math.max(onRing, C.titleRoom + C.portrait / 2 + 4);
    return Math.max(C.smallMin, Math.ceil((ring + C.portrait / 2 + 3) * 2));
}

/**
 * The circles to draw inside one (or at the top, for ''), each sized:
 *   { circle, big, size, members, children, closed }
 * members: the people shown as portraits (a small circle's own members, in rank order when the
 * circle is ranked); closed: how many circles sit inside a ring drawn too deep to open.
 * A ring's label sits on the top of its border, and the ring keeps a band of `labelH` free just
 * inside it, so the label of a ring inside a ring never sits on its parent's; labelW is how wide
 * the label may be.
 * @param {object[]} circles
 * @param {string} focusId The circle the view is inside, or '' for every top circle.
 * @param {(id: string) => object[]} membersOf Everyone counted in a circle.
 */
export function circleLayout(circles, focusId, membersOf, { depth = CIRCLES.depth } = {}) {
    const C = CIRCLES;
    const kids = (id) => circles.filter(c => (c.parentId || '') === (id || '') && c.id !== id);
    const build = (c, level) => {
        const inner = kids(c.id);
        const everyone = membersOf(c.id);
        const big = inner.length > 0 || everyone.length > C.smallMax;
        if (!big) {
            return { circle: c, big: false, size: smallCircleSize(c.members.length), members: rankedMembers(c), children: [], closed: 0 };
        }
        if (level >= depth) {
            const size = C.smallMin + C.labelH;
            return { circle: c, big: true, size, members: [], children: [], closed: inner.length, count: everyone.length, labelW: bandWidth(size) };
        }
        const children = inner.map(x => build(x, level + 1));
        const { rows, width, height, reach } = packRows(children.map(x => x.size));
        const size = Math.ceil(reach * 2 + C.labelH + C.ringPad) + C.ringBorder * 2;
        let at = 0;
        const grouped = rows.map(n => children.slice(at, (at += n)));
        return { circle: c, big: true, size, members: [], children, rows: grouped, closed: 0, count: everyone.length, innerW: width, innerH: height, labelW: bandWidth(size) };
    };
    return kids(focusId).map(c => build(c, 0));
}

/** How wide a ring's label may be: a little narrower than the ring, and never very wide. */
function bandWidth(size) {
    return Math.max(90, Math.min(240, Math.floor(size * 0.85)));
}

/**
 * The whole board: the top circles in rows, wider than tall so it suits a screen, with the
 * width and height to scale it by.
 */
export function circleBoard(nodes, pad = 18) {
    const sizes = nodes.map(n => n.size);
    const cols = Math.max(1, Math.ceil(Math.sqrt(sizes.length * 1.8)));
    const { rows, width, height } = packRows(sizes, Math.round(CIRCLES.gap * 1.6), cols);
    let at = 0;
    return { rows: rows.map(n => nodes.slice(at, (at += n))), width: Math.ceil(width) + pad * 2, height: Math.ceil(height) + pad * 2, pad };
}

/**
 * Circles of the given sizes in rows, as near square as they go (or `cols` to a row), each row
 * centred: how many go in each row, the width and height of the whole, and how far from its
 * middle the farthest edge of any circle is (the radius a ring needs to hold them all).
 */
export function packRows(sizes, gap = CIRCLES.gap, cols = 0) {
    if (!sizes.length) return { rows: [], width: 0, height: 0, reach: 0 };
    cols = cols || Math.max(1, Math.ceil(Math.sqrt(sizes.length)));
    const rows = [];
    for (let i = 0; i < sizes.length; i += cols) rows.push(sizes.slice(i, i + cols));
    const rowW = rows.map(r => r.reduce((s, x) => s + x, 0) + (r.length - 1) * gap);
    const rowH = rows.map(r => Math.max(...r));
    const width = Math.max(...rowW);
    const height = rowH.reduce((s, x) => s + x, 0) + (rows.length - 1) * gap;
    let reach = 0;
    let y = -height / 2;
    rows.forEach((r, i) => {
        let x = -rowW[i] / 2;
        const cy = y + rowH[i] / 2;
        for (const d of r) {
            const cx = x + d / 2;
            reach = Math.max(reach, Math.hypot(cx, cy) + d / 2);
            x += d + gap;
        }
        y += rowH[i] + gap;
    });
    return { rows: rows.map(r => r.length), width, height, reach };
}

/**
 * Where each portrait sits around a small circle, as a share of the circle's size from its
 * top-left: { left, top } in pixels for a portrait of size `p` centred on the ring.
 */
export function portraitSpots(n, size, p = CIRCLES.portrait) {
    const r = size / 2 - p / 2 - 2;
    const turn = n === 2 ? -Math.PI / 4 : -Math.PI / 2;
    return Array.from({ length: n }, (_, i) => {
        const a = turn + (2 * Math.PI * i) / n;
        return { left: Math.round(size / 2 + r * Math.cos(a) - p / 2), top: Math.round(size / 2 + r * Math.sin(a) - p / 2) };
    });
}

/** Initials for a portrait with no picture. */
export function initials(name) {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** What removing a circle does, in words, for the warning. */
export function removeWarning(circles, id, membersOfCircle, nameOf, extra = '') {
    const c = circles.find(x => x.id === id);
    if (!c) return '';
    const parent = circles.find(x => x.id === c.parentId);
    const inner = circles.filter(x => x.parentId === id);
    const own = membersOfCircle(c).map(m => nameOf(m.key)).filter(Boolean);
    const bits = [];
    if (own.length) bits.push(own.length <= 4 ? `${listWords(own)} ${own.length === 1 ? 'leaves' : 'leave'} it.` : `Its ${own.length} members leave it.`);
    if (inner.length) {
        const names = listWords(inner.map(x => x.name));
        bits.push(`${names} ${inner.length === 1 ? 'sits' : 'sit'} inside it, so ${inner.length === 1 ? 'it moves' : 'they move'} up ${parent ? `into ${parent.name}` : 'to the top layer'}, with ${inner.length === 1 ? 'its' : 'their'} members still in ${inner.length === 1 ? 'it' : 'them'}.`);
    }
    if (extra) bits.push(extra);
    bits.push('Story changes in chats that already mention it stay as they are. This cannot be undone.');
    return bits.join(' ');
}

function listWords(list) {
    if (list.length <= 1) return list.join('');
    return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/* ---- separate families ------------------------------------------------------------------- */

/**
 * The families of a tree: each set of people joined to one another by parent or partner links,
 * with no link to anyone outside it. Each has a name: the family name picked for it (kept on its
 * people), else "the X family" from the last name most of its people share, else "Family 2".
 * @returns {{ id: string, keys: string[], name: string, picked: boolean }[]}
 */
export function familyGroups(world, nameOf = (k) => k) {
    const keys = treePeople(world);
    const adj = new Map(keys.map(k => [k, new Set()]));
    const join = (a, b) => { if (adj.has(a) && adj.has(b)) { adj.get(a).add(b); adj.get(b).add(a); } };
    for (const l of world.parents) join(l.parent, l.child);
    for (const l of world.partners) join(l.a, l.b);
    const seen = new Set();
    const groups = [];
    for (const start of keys) {
        if (seen.has(start)) continue;
        const group = [];
        const stack = [start];
        seen.add(start);
        while (stack.length) {
            const k = stack.pop();
            group.push(k);
            for (const n of adj.get(k)) if (!seen.has(n)) { seen.add(n); stack.push(n); }
        }
        groups.push(group.sort());
    }
    const person = (k) => world.people.find(p => p.key === k);
    const most = (list) => {
        const count = new Map();
        for (const x of list) if (x) count.set(x, (count.get(x) || 0) + 1);
        return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '';
    };
    // Bigger families first, so the main family sits on the left.
    groups.sort((a, b) => b.length - a.length || nameOf(a[0]).localeCompare(nameOf(b[0])));
    return groups.map((g, i) => {
        const picked = most(g.map(k => person(k)?.family));
        const surname = most(g.filter(k => !person(k)?.unknown).map(k => {
            const parts = String(nameOf(k) || '').trim().split(/\s+/);
            return parts.length >= 2 ? parts[parts.length - 1] : '';
        }));
        return { id: g[0], keys: g, name: picked || (surname ? `The ${surname} family` : `Family ${i + 1}`), picked: Boolean(picked) };
    });
}

/**
 * The chart of a whole tree, each family laid out on its own and set side by side with room
 * between them and a band above each for its name.
 * @returns {{ width: number, height: number, rows: number,
 *   nodes: { key: string, gen: number, x: number, y: number }[],
 *   lines: { kind: 'partner'|'child', style: string, points: number[][], linkIds: string[] }[],
 *   families: { id: string, name: string, picked: boolean, keys: string[], x: number, y: number, width: number, height: number }[] }}
 */
export function treeLayout(world, nameOf = (k) => k) {
    const T = TREE;
    const groups = familyGroups(world, nameOf);
    if (!groups.length) return { width: 0, height: 0, rows: 0, nodes: [], lines: [], families: [] };
    const nodes = [];
    const lines = [];
    const families = [];
    let x = 0;
    let height = 0;
    let rows = 0;
    for (const g of groups) {
        const L = oneTreeLayout(world, nameOf, g.keys);
        const dx = x;
        const dy = T.familyLabel;
        for (const n of L.nodes) nodes.push({ ...n, x: n.x + dx, y: n.y + dy });
        for (const l of L.lines) lines.push({ ...l, points: l.points.map(([px, py]) => [px + dx, py + dy]) });
        families.push({ id: g.id, name: g.name, picked: g.picked, keys: g.keys, x: dx + T.pad / 2, y: T.pad / 2, width: L.width - T.pad, height: L.height + dy - T.pad });
        x += L.width + T.familyGap - T.pad;
        height = Math.max(height, L.height + dy);
        rows = Math.max(rows, L.rows);
    }
    // A secret on everything between two people (stepsiblings who do not know it) has no link of
    // its own to draw, so it gets a dotted arc between the two, over their cards.
    const at = new Map(nodes.map(n => [n.key, n]));
    for (const sec of world.pairSecrets || []) {
        const a = at.get(sec.a);
        const b = at.get(sec.b);
        if (!a || !b) continue;
        const [p, q] = a.x <= b.x ? [a, b] : [b, a];
        const start = [p.x + T.cardW / 2, p.y];
        const end = [q.x + T.cardW / 2, q.y];
        const lift = Math.max(24, Math.min(70, Math.abs(end[0] - start[0]) / 4));
        const ctrl = [(start[0] + end[0]) / 2, Math.min(start[1], end[1]) - lift];
        const points = [];
        for (let i = 0; i <= 16; i++) {
            const t = i / 16;
            const u = 1 - t;
            points.push([Math.round(u * u * start[0] + 2 * u * t * ctrl[0] + t * t * end[0]), Math.round(u * u * start[1] + 2 * u * t * ctrl[1] + t * t * end[1])]);
        }
        lines.push({ kind: 'pair', style: 'secret', points, linkIds: [sec.id] });
    }
    return { width: x - T.familyGap + T.pad, height, rows, nodes, lines, families };
}
