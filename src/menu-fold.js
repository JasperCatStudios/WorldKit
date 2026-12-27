/**
 * WorldKit: folding the WorldKit menu down to a bar (fork).
 *
 * Some things in the menu are for the page behind it: placing sprites by hand (Scene) and playing a
 * combat art picture (Combat Art). While the menu is open over the page they cannot be seen, and a
 * sprite cannot be dragged. Those ask for the menu to be folded: it shrinks to a small bar at the
 * top of the screen, the page can be seen and used, and the bar's button opens it again.
 *
 * Folding hides the menu; it never draws it again. Every tab, form and box stays the very same node
 * it was, so nothing can be left stale by it: what was half typed, picked, scrolled or open is there
 * when the menu opens again. The menu (ui-manage.js) registers how to fold; anything else only asks,
 * so a module need not import the menu. Pure DOM, no SillyTavern imports.
 */

let menu = null;
let nextId = 1;
let current = 0;

/**
 * The menu says how it folds and opens again. Called by ui-manage.js once.
 * @param {{ fold: (bar: { text: string, actions: { label: string, icon?: string, run: () => void }[], content?: HTMLElement|null, low?: boolean }) => boolean, unfold: () => void }} impl
 */
export function registerMenuFold(impl) {
    menu = impl && typeof impl.fold === 'function' ? impl : null;
}

/**
 * Folds the WorldKit menu to a bar, if it is open, saying why and offering `actions` beside
 * "Open the menu". Asking again while folded only changes what the bar says. `content` is an element
 * of the asker's own, shown on the bar (a size slider); `low` puts the bar at the bottom of the screen.
 * @returns {number} an id for unfoldMenu, or 0 when no menu is open to fold
 */
export function foldMenu({ text = '', actions = [], content = null, low = false } = {}) {
    if (!menu) return 0;
    if (!menu.fold({ text, actions, content, low })) return 0;
    current = nextId++;
    return current;
}

/**
 * Opens the menu again. With an id, only when that fold is still the one showing: a fold someone
 * else asked for since (a second picture played, or the sprites placed) is theirs to end.
 * @param {number} [id]
 */
export function unfoldMenu(id) {
    if (!menu || !current) return;
    if (id && id !== current) return;
    current = 0;
    menu.unfold();
}

/** Whether the menu is folded now; with an id, whether that fold is still the one showing. */
export function isMenuFolded(id) {
    return id === undefined ? current !== 0 : Boolean(id) && current === id;
}

/** For the menu: it was closed or opened again by its own means, so no fold stands. */
export function forgetFold() {
    current = 0;
}

const closeListeners = new Set();

/**
 * Something that should end when the menu closes (placing sprites by hand, which only the menu can stop).
 * @returns {() => void} to stop listening
 */
export function onMenuClosed(fn) {
    closeListeners.add(fn);
    return () => closeListeners.delete(fn);
}

const openListeners = new Set();

/**
 * Something on the page that should end when the menu opens over it (placing sprites from Who's showing).
 * @returns {() => void} to stop listening
 */
export function onMenuOpened(fn) {
    openListeners.add(fn);
    return () => openListeners.delete(fn);
}

/** For the menu: it is opening, from closed. */
export function menuOpened() {
    for (const fn of [...openListeners]) {
        try { fn(); } catch (err) { console.warn('[Worldkit] a menu-open listener failed', err); }
    }
}

/** For the menu: it closed. No fold stands, and whatever was waiting on the menu ends. */
export function menuClosed() {
    current = 0;
    for (const fn of [...closeListeners]) {
        try { fn(); } catch (err) { console.warn('[Worldkit] a menu-close listener failed', err); }
    }
}
