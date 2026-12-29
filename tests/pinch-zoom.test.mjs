import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spread, middle, pinchStart, pinchZoom, pinchScroll, pinchToZoom } from '../src/pinch-zoom.js';

/** A stand-in for the board's scrolling box: 10,20 on the page, with a 1px border. */
function fakeViewport() {
    const on = new Map();
    const v = {
        scrollLeft: 0, scrollTop: 0, clientLeft: 1, clientTop: 1,
        classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); } },
        getBoundingClientRect: () => ({ left: 10, top: 20 }),
        addEventListener(type, fn) { on.set(type, [...(on.get(type) || []), fn]); },
        removeEventListener(type, fn) { on.set(type, (on.get(type) || []).filter(f => f !== fn)); },
        fire(type, e) {
            const ev = { cancelable: true, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...e };
            for (const fn of on.get(type) || []) fn(ev);
            return ev;
        },
        count: () => [...on.values()].reduce((n, l) => n + l.length, 0),
    };
    return v;
}
/** Fingers as the browser gives them, in page coordinates. */
const fingers = (...pts) => ({ touches: pts.map(([clientX, clientY]) => ({ clientX, clientY })) });

/** A board like the Family tree's: rounds to 0.01, keeps 0.2 to 2, and scrolls to its own middle. */
function board(v, z = 1) {
    const b = { z, sets: 0 };
    b.zoom = () => b.z;
    b.setZoom = (n) => { b.sets++; b.z = Math.max(0.2, Math.min(2, Math.round(n * 100) / 100)); v.scrollLeft = 12345; v.scrollTop = 6789; };
    return b;
}

test('the sums: spread, middle, and the spot under the fingers staying put', () => {
    assert.equal(spread({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    assert.deepEqual(middle({ x: 0, y: 10 }, { x: 4, y: 20 }), { x: 2, y: 15 });
    const s = pinchStart({ x: 100, y: 50 }, { x: 200, y: 50 }, 1, { left: 30, top: 40 });
    assert.deepEqual(s.anchor, { x: 180, y: 90 }, 'board spot under the middle, in unzoomed units');
    assert.equal(pinchZoom(s, { x: 50, y: 50 }, { x: 250, y: 50 }), 2, 'fingers twice as far apart: twice the zoom');
    assert.equal(pinchZoom(s, { x: 50, y: 50 }, { x: 450, y: 50 }), 2, 'never past the top');
    assert.equal(pinchZoom(s, { x: 149, y: 50 }, { x: 151, y: 50 }, 0.3), 0.3, 'never under the bottom');
    const to = pinchScroll(s, { x: 50, y: 50 }, { x: 250, y: 50 }, 2);
    assert.equal((to.left + 150) / 2, 180, 'the same spot is under the middle at the new zoom');
    assert.equal((to.top + 50) / 2, 90);
    const moved = pinchScroll(s, { x: 120, y: 70 }, { x: 220, y: 70 }, 1);
    assert.deepEqual(moved, { left: 10, top: 20 }, 'both fingers moving right and down drag the board with them');
    assert.equal(pinchStart({ x: 5, y: 5 }, { x: 5, y: 5 }, 1, { left: 0, top: 0 }).spread, 1, 'two fingers on one spot divide by nothing');
});

test('two fingers zoom the board about them, and the browser is kept out of it', () => {
    const v = fakeViewport();
    v.scrollLeft = 30; v.scrollTop = 40;
    const b = board(v);
    pinchToZoom(v, { zoom: b.zoom, setZoom: b.setZoom });
    assert.ok(v.classList.set.has('is-pinchable'));

    // One finger is the browser's: it scrolls the board or the page as before.
    assert.equal(v.fire('touchstart', fingers([111, 71])).prevented, false);
    assert.equal(v.fire('touchmove', fingers([115, 80])).prevented, false);
    assert.equal(b.sets, 0);

    // In the box the fingers are at 100,50 and 200,50 (page minus 10,20, minus the border).
    assert.equal(v.fire('touchstart', fingers([111, 71], [211, 71])).prevented, true, 'a second finger: no page zoom or scroll');
    const move = v.fire('touchmove', fingers([61, 71], [261, 71]));
    assert.equal(move.prevented, true);
    assert.equal(b.z, 2);
    assert.equal((v.scrollLeft + 150) / 2, 180, 'what was under the fingers is still under them, not the middle of the box');
    assert.equal((v.scrollTop + 50) / 2, 90);

    v.fire('touchend', fingers([61, 71]));
    const tap = v.fire('click', {});
    assert.equal(tap.stopped && tap.prevented, true, 'lifting the fingers is not a press on a card');
});

test('a pinch can zoom out, stays in bounds, and a finger can be swapped mid-pinch', () => {
    const v = fakeViewport();
    const b = board(v, 1);
    pinchToZoom(v, { zoom: b.zoom, setZoom: b.setZoom, min: 0.2, max: 2 });
    v.fire('touchstart', fingers([11, 21], [411, 21]));
    v.fire('touchmove', fingers([161, 21], [261, 21]));
    assert.equal(b.z, 0.25);
    v.fire('touchmove', fingers([210, 21], [212, 21]));
    assert.equal(b.z, 0.2, 'no smaller than the board allows');
    assert.ok(v.scrollLeft !== 12345, 'the scroll is set after the board sizes itself');

    // A third finger lifts: the two left carry on from where they are.
    v.fire('touchend', fingers([210, 21], [212, 21]));
    const z = b.z;
    v.fire('touchmove', fingers([210, 21], [212, 21]));
    assert.equal(b.z, z, 'no jump when the pinch carries on');
});

test('a tap that was never a pinch still presses, and a later one too', () => {
    const v = fakeViewport();
    const b = board(v);
    pinchToZoom(v, { zoom: b.zoom, setZoom: b.setZoom });
    v.fire('touchstart', fingers([50, 50]));
    v.fire('touchend', fingers());
    assert.equal(v.fire('click', {}).prevented, false);
});

test('moves come one frame at a time where the page has frames', () => {
    const frames = [];
    globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
    globalThis.cancelAnimationFrame = () => {};
    try {
        const v = fakeViewport();
        const b = board(v);
        pinchToZoom(v, { zoom: b.zoom, setZoom: b.setZoom });
        v.fire('touchstart', fingers([111, 71], [211, 71]));
        v.fire('touchmove', fingers([101, 71], [221, 71]));
        v.fire('touchmove', fingers([61, 71], [261, 71]));
        assert.equal(frames.length, 1, 'two moves, one frame');
        assert.equal(b.sets, 0);
        frames.shift()();
        assert.equal(b.sets, 1);
        assert.equal(b.z, 2, 'the newest fingers win');
        v.fire('touchmove', fingers([61, 71], [261, 71]));
        v.fire('touchend', fingers([61, 71]));
        assert.equal(b.sets, 2, 'lifting puts the last move in place at once');
    } finally {
        delete globalThis.requestAnimationFrame;
        delete globalThis.cancelAnimationFrame;
    }
});

test('the listeners come off again', () => {
    const v = fakeViewport();
    const b = board(v);
    const off = pinchToZoom(v, { zoom: b.zoom, setZoom: b.setZoom });
    assert.ok(v.count() > 0);
    off();
    assert.equal(v.count(), 0);
    assert.equal(v.classList.set.has('is-pinchable'), false);
});

test('the Family tree and Circles boards pinch, and leave a finger to the browser', () => {
    const src = readFileSync(new URL('../src/ui-cognition-family.js', import.meta.url), 'utf8');
    assert.match(src, /pinchToZoom\(viewport, \{ zoom: \(\) => famZoom, setZoom: byHand/, 'the tree: a pinch is zoom by hand, so Fit stops refitting it');
    assert.match(src, /pinchToZoom\(viewport, \{ zoom, setZoom, min: 0\.3/, 'the circles board');
    assert.match(src, /if \(e\.pointerType === 'touch'\) return;/, 'press and drag is for the mouse and pen; a finger scrolls natively');
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /\.snpc-ft-viewport\.is-pinchable \{ touch-action: pan-x pan-y; \}/);
});
