/**
 * Runs `fn` once, as soon as `node` has left the page (another screen took its place, or the window was thrown away). Screens use it
 * to stop their clocks and let go of the key and mouse listeners they put on the page, so an old screen never keeps running or
 * answers a key meant for a new one. Returns a function that cancels the watch.
 */
export function whenGone(node, fn) {
    let done = false;
    let seen = node.isConnected;
    const fire = () => { if (done) return; done = true; try { observer?.disconnect(); } catch { /* gone */ } try { fn(); } catch (err) { console.warn('[Worldkit] cleanup failed', err); } };
    let observer = null;
    try {
        observer = new MutationObserver((records) => {
            if (node.isConnected) { seen = true; return; }
            // Gone once it has been on the page (a node made before it is shown is not "gone"), or when it was in what was just removed
            // (shown and replaced so quickly that the page never reported it shown).
            if (seen || records.some(r => [...r.removedNodes].some(n => n === node || n.contains?.(node)))) fire();
        });
        observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
    } catch { /* no MutationObserver: the screen's own checks still stop it */ }
    return () => { done = true; try { observer?.disconnect(); } catch { /* gone */ } };
}
