import test from 'node:test';
import assert from 'node:assert/strict';
import { packPages, largestFit } from '../src/fit-screen.js';

const size = (n) => (n.kids ? n.kids.reduce((a, k) => a + size(k), 0) : n.h);
const how = (room) => { const c = { tries: 0 }; return { c, fits: (p) => { c.tries++; return p.reduce((a, n) => a + size(n), 0) <= room; }, parts: n => n.kids || [], isTitle: n => Boolean(n.title) }; };
const leaves = (pages) => pages.flat().flatMap(n => n.kids || [n]);

test('every part is on exactly one page, in order, and every page fits', () => {
    const list = Array.from({ length: 113 }, (_, i) => ({ id: i, h: 10 + (i * 7) % 30 }));
    const h = how(200); const pages = packPages([{ kids: list }], h);
    assert.deepEqual(leaves(pages).map(n => n.id), list.map(n => n.id));
    for (const p of pages) assert.ok(h.fits(p));
    assert.ok(h.c.tries < 260, `a long list is sorted quickly (${h.c.tries} tries)`);
});
test('a group that fits a page is not cut in two', () => {
    const group = { kids: [{ h: 40 }, { h: 40 }] };
    assert.deepEqual(packPages([{ h: 50 }, group], how(100)).map(p => p.length), [1, 1]);
});
test('a list of choices begins on the page it is asked on, and goes on on the next', () => {
    const cards = { kids: [{ h: 40 }, { h: 40 }, { h: 40 }] };
    const pages = packPages([{ h: 50 }, cards, { h: 10 }], { ...how(130), loose: n => n === cards });
    assert.deepEqual(pages.map(p => p.map(n => n.h)), [[50, 40, 40], [40, 10]]);
    const one = [{ h: 50 }, cards];
    assert.equal(packPages(one, { ...how(170), loose: n => n === cards }).length, 1);
});
test('a heading goes with what it is the heading of', () => {
    const title = { h: 10, title: true };
    const pages = packPages([{ h: 85 }, title, { h: 60 }], how(100));
    assert.equal(pages[1][0], title);
});
test('one thing larger than a page still gets a page', () => assert.equal(packPages([{ h: 20 }, { h: 500 }, { h: 20 }], how(100)).length, 3));
test('the largest size that fits', () => {
    assert.equal(largestFit(z => z <= 1.234, 0.4, 1.8).toFixed(1), '1.2');
    assert.equal(largestFit(() => true, 0.4, 1.8), 1.8);
    assert.equal(largestFit(() => false, 0.4, 1.8), 0.4);
});
