import { getSettings, saveSettings } from './settings.js';
import { getRegexScripts, runRegexScript } from '../../../regex/engine.js';
import { TRACKER_THEMES, THEMED_TRACKERS, THEME_PLAIN, THEME_CUSTOM, THEME_FONTS_URL, CUSTOM_REGEX_PREFIX_DEFAULT, applyThemeRegexes, dressDefault, customScripts, applyCustomScripts, dressNewLines } from './tracker-themes.js';

/**
 * Which look each tracker uses, kept in the settings as { states, vitals, inventory, cognition }.
 *
 * Choosing a look in one tracker's menu chooses it for all of them, so the blocks under a reply
 * always match; each can be changed back on its own afterwards.
 */

/** Sent when a Look is picked, so every tracker drawn under the replies can redraw itself in it. */
export const TRACKER_LOOK_CHANGED_EVENT = 'sillynpc-tracker-look-changed';

export function getTrackerTheme(tracker) {
    const themes = getSettings().trackerThemes || {};
    const known = (v) => Object.prototype.hasOwnProperty.call(TRACKER_THEMES, v);
    if (known(themes[tracker])) return themes[tracker];
    // A tracker added later (Cognition) follows the look already picked for the others until it is picked for it too.
    const other = THEMED_TRACKERS.map(t => themes[t]).find(known);
    return other || THEME_PLAIN;
}

/** Sets the look for every tracker. */
export function setAllTrackerThemes(theme) {
    const settings = getSettings();
    const pick = Object.prototype.hasOwnProperty.call(TRACKER_THEMES, theme) ? theme : THEME_PLAIN;
    settings.trackerThemes = Object.fromEntries(THEMED_TRACKERS.map(t => [t, pick]));
    saveSettings();
    if (pick !== THEME_PLAIN && pick !== THEME_CUSTOM) ensureThemeFonts();
}

let fontsAdded = false;
/** The looks use Anton, Crimson Pro, Inter and JetBrains Mono; they fall back to system fonts without them. */
export function ensureThemeFonts() {
    if (fontsAdded || typeof document === 'undefined') return;
    fontsAdded = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = THEME_FONTS_URL;
    document.head.append(link);
}

/** The custom look's scripts, found in SillyTavern's regex list by the name prefix in the settings. */
export function customRegexScripts() {
    let all = [];
    try { all = getRegexScripts(); } catch { /* regex extension not available */ }
    return customScripts(all, getSettings().customRegexPrefix || CUSTOM_REGEX_PREFIX_DEFAULT);
}

/**
 * Dresses a tracker block in its chosen look. `fallback` handles the plain look (SillyTavern's own
 * regexes), so a person who never picks one sees exactly what they saw before.
 *
 * @param {string} html
 * @param {'vitals'|'inventory'|'cognition'} tracker
 * @param {(html: string) => string} fallback
 */
export function dressWithTheme(html, tracker, fallback) {
    const theme = getTrackerTheme(tracker);
    if (theme === THEME_PLAIN) return dressDefault(html, tracker, fallback);
    // Custom: only the person's own scripts. SillyTavern's regexes (the Freaky Frankenstein set) and the built-in default stay out of it.
    if (theme === THEME_CUSTOM) return dressNewLines(applyCustomScripts(html, customRegexScripts(), runRegexScript), html, tracker);
    ensureThemeFonts();
    return applyThemeRegexes(html, tracker, theme);
}


