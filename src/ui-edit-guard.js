/**
 * Never redraw a form while somebody is using it (fork).
 *
 * Replacing the nodes under a control that has focus (or rebuilding its options while its list is open) throws away what
 * the person was doing: the picked option falls back to "(none)", typed text is lost, the caret jumps. Three screens had
 * that bug (the Combat and Games result settings, and the world type editor's dropdowns). Anything that redraws on its
 * own, without a click on a button that asks for it, goes through this.
 *
 * Pure DOM, no SillyTavern imports.
 */

const ENTRY = 'input, select, textarea, [contenteditable="true"], [contenteditable=""]';

/**
 * Whether the focus is in a control inside `root` that takes input (a text box, a list, a text area; not a button).
 * @param {Element|null|undefined} root
 */
export function isEditingIn(root) {
    const active = document.activeElement;
    if (!root || !active || active === document.body || !root.contains(active)) return false;
    if (active.matches?.(ENTRY)) {
        const type = String(active.getAttribute?.('type') || '').toLowerCase();
        // A tick box or a radio is a click, not typing: once it has changed, nothing is lost by a
        // redraw. (Treating them as typing kept a redraw waiting until the next click, which then
        // landed on a node the redraw had just replaced.)
        return !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(type);
    }
    return false;
}

/* While a mouse button or a finger is down, a redraw would swap the node under it, and the click
   that ends the press would land on nothing. So a redraw asked for then waits for the press to end
   and its click to be handled. */
let pressed = false;
let pressedOn = null;
const afterPress = [];
let watching = false;
function watchPresses() {
    if (watching || typeof document === 'undefined' || !document.addEventListener) return;
    watching = true;
    document.addEventListener('pointerdown', (e) => { pressed = true; pressedOn = e.target; }, true);
    const up = () => {
        if (!pressed) return;
        pressed = false; pressedOn = null;
        // The click comes right after the press ends, in the same task: run once it has.
        setTimeout(() => { for (const f of afterPress.splice(0)) f(); }, 0);
    };
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
}
watchPresses();

/**
 * Runs `fn` now, or once the press in progress (mouse button or finger down) has ended and its
 * click has been handled. Returns whether it ran now.
 * @param {() => void} fn
 */
export function whenNotPressed(fn) {
    watchPresses();
    if (!pressed) { fn(); return true; }
    afterPress.push(fn);
    return false;
}

let held = new WeakSet();
/**
 * For a redraw that swaps the nodes inside `root`: whether it must wait, because the press in progress is on one of them. It then runs once
 * after the press, however often it was asked for. A press anywhere else holds nothing up.
 * @param {Element} root
 * @param {() => void} redraw
 */
export function waitsForPress(root, redraw) {
    if (!pressed || !root || pressedOn === root || !root.contains(pressedOn)) return false;
    if (!held.has(root)) { held.add(root); afterPress.push(() => { held.delete(root); redraw(); }); }
    return true;
}

/** For tests: forget a press that never ended. */
export function resetPresses() { pressed = false; pressedOn = null; held = new WeakSet(); afterPress.length = 0; }

const waiting = new WeakMap();

/**
 * Runs `redraw` now, or, if `root` is being edited, once after the person has left the control, and never in the
 * middle of a press. Several requests while they are still typing become one redraw. Returns whether it ran at once.
 * @param {Element|null|undefined} root
 * @param {() => void} redraw
 */
export function redrawWhenIdle(root, redraw) {
    if (!root) return false;
    if (!isEditingIn(root)) return whenNotPressed(() => { if (!isEditingIn(root)) redraw(); else redrawWhenIdle(root, redraw); });
    if (waiting.has(root)) return false;
    const run = () => {
        // focusout fires before the focus has moved (often on the press of a button elsewhere),
        // so wait a tick, and for the press to end, and check again
        setTimeout(() => whenNotPressed(() => {
            if (isEditingIn(root)) return;     // moved to another control inside: stay deferred
            root.removeEventListener('focusout', run);
            waiting.delete(root);
            if (root.isConnected) redraw();
        }), 0);
    };
    waiting.set(root, run);
    root.addEventListener('focusout', run);
    return false;
}
