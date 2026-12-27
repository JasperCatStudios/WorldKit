import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, ensurePerson, kinNames, normalizeParentLink, normalizePartnerLink, normalizePairSecret, parentProblem, addUnknownPerson } from '../src/cognition-kin-core.js';
import { treeLayout, TREE } from '../src/cognition-kin-layout-core.js';

/** What is wrong with a chart: lines over cards, cards over cards, two lines running along each other. */
export function faults(L) {
    const out = [];
    const N = L.nodes;
    for (let i = 0; i < N.length; i++) for (let j = 0; j < i; j++) {
        if (N[i].x < N[j].x + N[j].w + 8 && N[j].x < N[i].x + N[i].w + 8 && N[i].y < N[j].y + N[j].h && N[j].y < N[i].y + N[i].h) out.push(`cards ${N[i].key} / ${N[j].key}`);
    }
    const segs = [];
    L.lines.forEach((l, li) => l.points.slice(1).forEach((q, i) => {
        const p = l.points[i];
        const s = { l, li, x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) };
        assert.ok(s.x0 === s.x1 || s.y0 === s.y1, 'lines go straight across or down');
        if (s.x0 !== s.x1 || s.y0 !== s.y1) segs.push(s);
    }));
    for (const s of segs) for (const n of N) {
        if (s.x1 > n.x + 1 && s.x0 < n.x + n.w - 1 && s.y1 > n.y + 1 && s.y0 < n.y + n.h - 1) out.push(`line ${s.l.linkIds} over ${n.key}`);
        if (s.x0 < 0 || s.x1 > L.width || s.y0 < 0 || s.y1 > L.height) out.push('off the chart');
    }
    for (const a of segs) for (const b of segs) {
        if (a.li >= b.li || (a.l.points[0].join() === b.l.points[0].join() && a.l.style === b.l.style)) continue;
        const across = a.y0 === a.y1 && b.y0 === b.y1 && Math.abs(a.y0 - b.y0) < 4 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0;
        const down = a.x0 === a.x1 && b.x0 === b.x1 && Math.abs(a.x0 - b.x0) < 4 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0;
        if (across || down) out.push(`${across ? 'across' : 'down'} ${a.l.linkIds} along ${b.l.linkIds}`);
    }
    return [...new Set(out)];
}

const build = (parents, partners, { secret = [], unknown = [], pairs = [] } = {}) => {
    const w = normalizeWorld({});
    const k = (n) => { const p = ensurePerson(w, { name: n }); if (unknown.includes(n)) p.unknown = true; return p.key; };
    for (const [p, c] of parents) w.parents.push(normalizeParentLink({ parent: k(p), child: k(c), kind: 'birth', secret: secret.includes(`${p}>${c}`) }));
    for (const [a, b, kind] of partners) w.partners.push(normalizePartnerLink({ a: k(a), b: k(b), kind }));
    for (const [a, b] of pairs) w.pairSecrets.push(normalizePairSecret({ a: k(a), b: k(b), knownBy: [] }));
    return normalizeWorld(w);
};

/** A family the shape of the one Jessie sent a picture of. */
export const crowded = () => build([
    ['Old Soren', 'Rolf'], ['Old Soren', 'Mara'], ['Rolf', 'Uri'], ['Kestrel', 'Uri'],
    ['U1', 'U2'], ['U1', 'U3'], ['U2', 'U4'], ['U2', 'U5'], ['U4', 'Saskia'], ['U5', 'Mara'],
    ['Emil', 'Rhea'], ['Saskia', 'Rhea'], ['Mara', 'Ivo'], ['Isaac', 'Ivo'], ['Mara', 'Karin'], ['Isaac', 'Karin'], ['Mara', 'Yula'], ['Isaac', 'Yula'],
], [['Rolf', 'Kestrel', 'widowed'], ['Emil', 'Saskia', 'widowed'], ['Mara', 'Isaac', 'widowed']], { secret: ['Old Soren>Mara'], unknown: ['U1', 'U2', 'U3', 'U4', 'U5'] });

test('a crowded family: no line runs over a card or along another line', () => {
    const w = crowded();
    const L = treeLayout(w, kinNames(w, []).nameOf);
    assert.deepEqual(faults(L), []);
    const at = (n) => L.nodes.find(x => x.key === ensurePerson(w, { name: n }).key);
    assert.equal(at('Rolf').gen, at('Mara').gen, 'half-siblings share a row');
    assert.ok(at('U4').w < at('Mara').w, 'an unknown person takes less room');
});

test('more room across is used, never more than there is', () => {
    const w = crowded();
    const name = kinNames(w, []).nameOf;
    const close = treeLayout(w, name);
    const wide = treeLayout(w, name, { room: 1500 });
    assert.ok(wide.width > close.width && wide.width <= 1500, `${close.width} ${wide.width}`);
    assert.deepEqual(faults(wide), []);
    assert.equal(treeLayout(w, name, { room: 300 }).width, close.width);
});

test('partners who are also family, several partners, and secrets along a row', () => {
    const w = build([['Ann', 'Bea'], ['Cal', 'Bea'], ['Ann', 'Dov'], ['Eli', 'Dov'], ['Ann', 'Fay'], ['Gus', 'Fay'], ['Bea', 'Hal'], ['Fay', 'Ida']],
        [['Ann', 'Cal', 'ex'], ['Ann', 'Eli', 'spouse'], ['Ann', 'Gus', 'partner'], ['Ann', 'Hal', 'partner'], ['Bea', 'Fay', 'partner']], { pairs: [['Bea', 'Fay'], ['Bea', 'Dov'], ['Dov', 'Hal']] });
    const L = treeLayout(w, kinNames(w, []).nameOf);
    assert.deepEqual(faults(L), []);
    assert.equal(L.lines.filter(l => l.kind === 'pair').length, 3);
});

test('two hundred made-up families keep every line clear of every card', () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const bad = [];
    for (let t = 0; t < 200; t++) {
        const w = normalizeWorld({});
        const n = 6 + rnd(t < 190 ? 22 : 70);
        for (let i = 0; i < n; i++) { if (rnd(5)) ensurePerson(w, { name: `P${i}` }); else addUnknownPerson(w, 'parent', `P${i}`); }
        const key = (i) => w.people[i].key;
        for (let i = 1; i < n; i++) {
            const p = rnd(i);
            const secret = !rnd(6);
            if (!parentProblem(w, key(p), key(i), 'birth', '', secret)) w.parents.push(normalizeParentLink({ parent: key(p), child: key(i), kind: 'birth', secret }));
            if (!rnd(3)) {
                const q = rnd(n);
                if (q !== p && !w.partners.some(l => (l.a === key(p) && l.b === key(q)) || (l.a === key(q) && l.b === key(p)))) w.partners.push(normalizePartnerLink({ a: key(p), b: key(q), kind: rnd(3) ? 'spouse' : 'ex', secret: !rnd(5) }));
                if (rnd(4) && !parentProblem(w, key(q), key(i), 'birth')) w.parents.push(normalizeParentLink({ parent: key(q), child: key(i), kind: 'birth' }));
            }
            if (!rnd(12)) { const q = rnd(i); w.pairSecrets.push(normalizePairSecret({ a: key(q), b: key(i), knownBy: [] })); }
        }
        const world = normalizeWorld(w);
        const f = faults(treeLayout(world, kinNames(world, []).nameOf));
        if (f.length) bad.push(`${t}: ${f.slice(0, 3).join('; ')}`);
    }
    assert.deepEqual(bad, []);
});

test('a very large family is laid out in good time', () => {
    const parents = [];
    const partners = [];
    for (let i = 1; i < 450; i++) parents.push([`P${Math.floor((i - 1) / 3)}`, `P${i}`]);
    for (let i = 0; i < 40; i++) partners.push([`P${i}`, `S${i}`, 'spouse']);
    const w = build(parents, partners);
    const from = performance.now();
    const L = treeLayout(w, kinNames(w, []).nameOf);
    assert.ok(performance.now() - from < 4000, `${Math.round(performance.now() - from)} ms`);
    assert.deepEqual(faults(L), []);
    assert.ok(TREE.gapKin > 0);
});
