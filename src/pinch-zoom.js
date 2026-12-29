/**
 * WorldKit: two fingers to zoom a scrolling board (the Family tree and Circles), as on a map.
 *
 * Pinching zooms about the fingers, and moving both fingers moves the board with them. One finger is
 * left to the browser, so it scrolls the board once it is bigger than its box, and the page past
 * its edge, as before. A press on a card still works, and the lift at the end of a pinch does not
 * count as one. Mouse, wheel and the zoom buttons are not touched.
 *
 * Nothing here comes from SillyTavern, so the tests can drive it with a stand-in board.
 */

/** Distance between two points. */
export function spread(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

/** The point halfway between two points. */
export function middle(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * What a pinch starts from: the zoom, and the spot on the board (in unzoomed board units) under
 * the middle of the fingers. `a` and `b` are finger points inside the board's box.
 */
export function pinchStart(a, b, zoom, scroll) {
    const mid = middle(a, b);
    return {
        zoom,
        spread: Math.max(1, spread(a, b)),
        anchor: { x: (scroll.left + mid.x) / zoom, y: (scroll.top + mid.y) / zoom },
    };
}

/** The zoom the fingers ask for now, kept between `min` and `max`. */
export function pinchZoom(start, a, b, min = 0.2, max = 2) {
    const z = start.zoom * (spread(a, b) / start.spread);
    return Math.max(min, Math.min(max, z));
}

/**
 * Where to scroll so the spot that was under the fingers at the start is under their middle now,
 * at zoom `zoom` (the one the board really took, after rounding and limits).
 */
export function pinchScroll(start, a, b, zoom) {
    const mid = middle(a, b);
    return { left: start.anchor.x * zoom - mid.x, top: start.anchor.y * zoom - mid.y };
}

/** A touch's point inside the board's box (past its border, before its scroll). */
function inBox(viewport, t) {
    const r = viewport.getBoundingClientRect();
    return { x: t.clientX - r.left - (viewport.clientLeft || 0), y: t.clientY - r.top - (viewport.clientTop || 0) };
}

/**
 * Lets two fingers zoom `viewport`, a box that scrolls a zoomed board.
 * `zoom()` gives the zoom now; `setZoom(z)` sets it and sizes the board (it may round it or keep it
 * in bounds, and may scroll as it likes: the scroll is set again after). `min` and `max` are the
 * bounds `setZoom` keeps to. Returns a function that takes the listeners off again.
 */
export function pinchToZoom(viewport, { zoom, setZoom, min = 0.2, max = 2 }) {
    let start = null;
    let endedAt = 0;
    let want = null;
    let frame = 0;
    const later = globalThis.requestAnimationFrame?.bind(globalThis);
    const cancel = globalThis.cancelAnimationFrame?.bind(globalThis);

    const apply = () => {
        frame = 0;
        if (!want || !start) return;
        const { a, b } = want;
        want = null;
        setZoom(pinchZoom(start, a, b, min, max));
        const to = pinchScroll(start, a, b, zoom());
        viewport.scrollLeft = to.left;
        viewport.scrollTop = to.top;
    };
    const two = (e) => {
        const t = e.touches;
        return t && t.length >= 2 ? [inBox(viewport, t[0]), inBox(viewport, t[1])] : null;
    };
    const begin = (e) => {
        const p = two(e);
        if (!p) return false;
        start = pinchStart(p[0], p[1], zoom(), { left: viewport.scrollLeft, top: viewport.scrollTop });
        return true;
    };

    const onStart = (e) => {
        // A second finger down: this is a pinch, so the browser neither scrolls nor zooms the page for it.
        if (begin(e) && e.cancelable) e.preventDefault();
    };
    const onMove = (e) => {
        const p = two(e);
        if (!p) return;
        if (!start) begin(e);
        if (e.cancelable) e.preventDefault();
        want = { a: p[0], b: p[1] };
        if (later) { if (!frame) frame = later(apply); } else apply();
    };
    const onEnd = (e) => {
        if (!start) return;
        if (e.touches && e.touches.length >= 2) { begin(e); return; }
        if (frame && cancel) cancel(frame);
        frame = 0;
        apply();
        start = null;
        want = null;
        endedAt = Date.now();
    };
    // The lift that ends a pinch lands on whatever was under a finger: it is not a press.
    const onClick = (e) => {
        if (Date.now() - endedAt < 400) { e.stopPropagation(); e.preventDefault(); }
    };
    // Safari zooms the whole page on its own gesture events.
    const onGesture = (e) => { if (e.cancelable) e.preventDefault(); };

    viewport.classList?.add('is-pinchable');
    viewport.addEventListener('touchstart', onStart, { passive: false });
    viewport.addEventListener('touchmove', onMove, { passive: false });
    viewport.addEventListener('touchend', onEnd);
    viewport.addEventListener('touchcancel', onEnd);
    viewport.addEventListener('click', onClick, true);
    viewport.addEventListener('gesturestart', onGesture, { passive: false });
    viewport.addEventListener('gesturechange', onGesture, { passive: false });

    return () => {
        if (frame && cancel) cancel(frame);
        viewport.classList?.remove('is-pinchable');
        viewport.removeEventListener('touchstart', onStart, { passive: false });
        viewport.removeEventListener('touchmove', onMove, { passive: false });
        viewport.removeEventListener('touchend', onEnd);
        viewport.removeEventListener('touchcancel', onEnd);
        viewport.removeEventListener('click', onClick, true);
        viewport.removeEventListener('gesturestart', onGesture, { passive: false });
        viewport.removeEventListener('gesturechange', onGesture, { passive: false });
    };
}
