/**
 * Moving between the WorldKit window's tabs from inside one of them (fork): Combat's "Change in World Management", the
 * Inventory's "Open the Item Database". The window registers how to switch; anything else only asks. Its own file, so a
 * module can ask without importing the window (which imports the modules).
 */

let navigator = null;

/** @param {(tab: string, view?: string) => void} fn */
export function registerNavigator(fn) {
    navigator = typeof fn === 'function' ? fn : null;
}

/**
 * Opens a tab of the WorldKit window, and a view inside it where the tab has views.
 * @param {string} tab e.g. 'systems' (World Management)
 * @param {string} [view] e.g. 'rules' or 'items', or on 'characters' the ID of the one to open
 * @returns {boolean} whether the window could do it
 */
export function goTo(tab, view) {
    if (!navigator) return false;
    navigator(tab, view);
    return true;
}
