import { actionKeyLabel, normalizeActionKey } from './activity-config-core.js';

/**
 * The action button (fork): the one key or mouse button the player chose in the Activities settings, in every activity. A game says on its
 * own element what the button does there, and hears it as the key it already knows:
 *
 *   data-action="Space"    the button is that key for this element (any e.code)
 *   data-action="event"    the element gets a 'wk-action' event instead (Space does the same, except on a button inside it)
 *   data-action="own"      the game listens for the button by itself
 *   data-steer="KeyW KeyA" letters this game steers with: if the chosen key is one of them it goes on steering, and Space acts
 *
 * On a screen with none of these the button presses the button that has the focus, so menus and result cards work with it too.
 */
export const WASD = 'KeyW KeyA KeyS KeyD';
const OWN = '.snpc-act-bigtap, [data-action="own"]';
const typing = (t) => /^(input|textarea|select)$/i.test(t?.tagName || '') || t?.isContentEditable === true;
let getKey = () => 'KeyA';
let taken = null;   // the element the button is held on

export const actionKey = () => normalizeActionKey(getKey());
/** How the button is called in the controls: "F or Space", or just "Space" when the chosen letter steers in this game. */
export function actionWords(steer = '') {
    const key = actionKey();
    return key === 'Space' || steer.split(' ').includes(key) ? 'Space' : `${actionKeyLabel(key)} or Space`;
}
/** Puts the chosen button in a line about the controls that speaks of Space. The letters a line names for steering stay the game's. */
export function withAction(text, steer = '') {
    const line = String(text ?? '');
    if (/Space jumps|\bor Space\b(?!\))/.test(line)) return line;
    const words = actionWords(steer || (/W A S D|A and D|A or D/.test(line) ? WASD : ''));
    if (words === 'Space' || line.includes(words)) return line;
    const short = words.replace(/ or Space$/, ''); let first = true;
    return line.replace(/\bSpace\b/g, () => { const w = first ? words : short; first = false; return w; });
}

/** The element of the open activity that takes the button, and what it wants. Null when no activity is open. */
function goal(doc) {
    const main = doc.querySelector('.snpc-act.is-open .snpc-act-main');
    if (!main) return null;
    if (main.querySelector(OWN)) return null;
    const el = main.querySelector('[data-action]');
    return { main, el, does: el?.dataset.action || '' };
}

/** Hears the button before everybody else. Called once; a second call only changes where the key is read. */
let started = false;
const sent = new WeakSet();   // the keys this file sends itself
export function initActionButton(read, win = globalThis.window) {
    if (read) getKey = read;
    if (started || !win?.addEventListener) return;
    started = true; const doc = win.document;
    const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const send = (el, type, code, repeat = false) => { const e = new win.KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true, repeat }); sent.add(e); el.dispatchEvent(e); };
    function press(e, repeat) {
        const g = goal(doc); if (!g) return false;
        const space = e.code === 'Space';
        if (g.el) {
            if (g.el.dataset.steer?.split(' ').includes(e.code)) return false;
            if (g.does === 'event') {
                if (space && e.target?.closest?.('button, a')) return false;
                swallow(e); if (!repeat) g.el.dispatchEvent(new win.CustomEvent('wk-action')); return true;
            }
            if (space || e.code === g.does) return false;
            swallow(e); taken = { el: g.el, code: g.does }; send(g.el, 'keydown', g.does, repeat); return true;
        }
        if (space || e.type !== 'keydown') return false;
        const at = doc.activeElement; swallow(e); if (repeat) return true;
        if (at?.matches?.('button') && g.main.contains(at)) at.click(); else g.main.querySelector('button:not([disabled])')?.focus();
        return true;
    }
    function release(e) { if (!taken) return; const t = taken; taken = null; swallow(e); send(t.el, 'keyup', t.code); }
    const mine = (e) => e.code === actionKey();
    win.addEventListener('keydown', (e) => { if ((mine(e) || e.code === 'Space') && !sent.has(e) && !typing(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) press(e, e.repeat); }, true);
    win.addEventListener('keyup', (e) => { if (mine(e) && !sent.has(e)) release(e); }, true);
    win.addEventListener('blur', () => { taken = null; });
    // A mouse button. The left one is always the mouse's own way to play, so it is never turned into a key.
    const extra = (e) => e.button > 0 && actionKey() === `Mouse${e.button}` && Boolean(e.target?.closest?.('.snpc-act.is-open'));
    win.addEventListener('mousedown', (e) => { if (extra(e) && !typing(e.target)) press(e, false); }, true);
    win.addEventListener('mouseup', (e) => { if (extra(e)) release(e); }, true);
    // The rest of what that press would do is held back only where the button was given to a game.
    // A pointerdown is only kept from the game: cancelling it would also cancel the mousedown that counts here.
    for (const kind of ['pointerdown', 'contextmenu', 'auxclick']) win.addEventListener(kind, (e) => { if (extra(kind === 'contextmenu' ? { button: 2, target: e.target } : e) && goal(doc)?.el) { e.stopImmediatePropagation(); if (kind !== 'pointerdown') e.preventDefault(); } }, true);
}
