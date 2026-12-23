import { saveSettingsDebounced, setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { extension_settings } from '../../../../extensions.js';
import { placeWritingPrompt } from './prompt-slot.js';
import { getSettings } from './settings.js';
import { mergeRegexScripts } from './content-kit.js';
import { CONTEXT_SAVERS, findSaver, cleanDepth, setSaverOn, setSaverDepth } from './context-savers.js';
import { withTrackerSavers } from './saver-scripts.js';
import { KNOWN_TAG_NAMES } from './eleven-tags.js';
import { buildDeliveryPrompt, deliveryScripts, deliveryNames, normalizeDeliveryInject, DELIVERY_SCRIPT_IDS } from './delivery-core.js';
import { deliveryCss, fontsUrl } from './delivery-style.js';
import { toneTable, toneInline, offeredToneTable } from './alltalk.js';
import { debugLog } from './constants.js';

/**
 * Delivery tags at run time (fork): the instruction sent to the story model, and the two regex scripts
 * kept in SillyTavern's Regex list to match the switch and the tag names. See delivery-core.js.
 * The saver's own switch and depth are settings here (deliverySaverOn, deliverySaverDepth), so
 * turning the feature off and on again does not forget them.
 */

export const DELIVERY_KEY = 'sillynpc-delivery-tags';

export function deliveryEnabled() {
    const settings = getSettings();
    return settings.enabled !== false && settings.deliveryTagsEnabled === true;
}

/** The instruction text: the owner's if they have written their own, else built from the tag names. */
export function deliveryPromptText() {
    const offered = offeredToneTable();
    const names = Object.keys(offered);
    if (!names.length) return '';
    const own = String(getSettings().deliveryTagsPrompt ?? '').trim();
    if (!own) return buildDeliveryPrompt(offered, getSettings().deliveryMeanings, { inline: toneInline() });
    // Their own wording may name tags the voice engine cannot act on.
    return names.length === Object.keys(toneTable()).length ? own : `${own}\n- Use only these delivery tags, whatever is listed above: ${names.map(n => `[${n}]`).join(', ')}.`;
}

const POSITIONS = {
    before: extension_prompt_types.BEFORE_PROMPT,
    prompt: extension_prompt_types.IN_PROMPT,
    chat: extension_prompt_types.IN_CHAT,
};
const ROLES = {
    system: extension_prompt_roles.SYSTEM,
    user: extension_prompt_roles.USER,
    assistant: extension_prompt_roles.ASSISTANT,
};

/** The injection settings (position, depth, role, order, prompt list), always in range. */
export function deliveryInject() {
    const settings = getSettings();
    settings.deliveryInject = normalizeDeliveryInject(settings.deliveryInject);
    return settings.deliveryInject;
}

/** Puts the instruction in front of the model, or takes it away. */
export function applyDeliveryPrompt() {
    const o = deliveryInject();
    const text = deliveryEnabled() ? deliveryPromptText() : '';
    const name = 'Worldkit - Delivery Tags';
    if (o.inList) {
        placeWritingPrompt(DELIVERY_KEY, text, { inList: true, depth: o.depth, name, order: o.order });
        return;
    }
    // Not in the list: clear any list entry from an earlier choice, then inject it directly.
    placeWritingPrompt(DELIVERY_KEY, '', { inList: false });
    if (!text.trim()) return;
    setExtensionPrompt(DELIVERY_KEY, text, POSITIONS[o.position], o.depth, false, ROLES[o.role]);
}

/** Switches one of the delivery display scripts on or off in the Regex list (the checker's button). */
export function setDeliveryScriptOn(id, on) {
    const script = (Array.isArray(extension_settings.regex) ? extension_settings.regex : []).find(s => s?.id === id);
    if (!script) return false;
    script.disabled = !on;
    saveSettingsDebounced();
    return true;
}

/**
 * While Delivery Tags is on, the display and inline scripts must be on. SillyTavern's own Regex presets (one can be bound to a
 * connection profile) switch off every script that is not in the preset, which is how these two kept going off when a profile
 * was loaded. Called after such a change; returns true when it had to switch something back on.
 */
export function ensureDeliveryScriptsOn() {
    if (!deliveryEnabled() || !Array.isArray(extension_settings.regex)) return false;
    let changed = false;
    for (const id of [DELIVERY_SCRIPT_IDS.display, DELIVERY_SCRIPT_IDS.inline]) {
        const script = extension_settings.regex.find(s => s?.id === id);
        if (script && script.disabled === true) { script.disabled = false; changed = true; }
    }
    if (changed) saveSettingsDebounced();
    return changed;
}

/** What is installed and what would be sent, for the settings page. */
export function deliveryStatus() {
    const list = Array.isArray(extension_settings.regex) ? extension_settings.regex : [];
    const find = (id) => list.find(s => s?.id === id) || null;
    const display = find(DELIVERY_SCRIPT_IDS.display);
    const saver = find(DELIVERY_SCRIPT_IDS.saver);
    const inline = find(DELIVERY_SCRIPT_IDS.inline);
    return {
        enabled: deliveryEnabled(),
        display: { script: display, installed: !!display, on: !!display && display.disabled !== true },
        inline: { script: inline, installed: !!inline, on: !!inline && inline.disabled !== true },
        saver: { script: saver, installed: !!saver, on: !!saver && saver.disabled !== true },
        text: deliveryPromptText(),
        inject: deliveryInject(),
    };
}

/**
 * Writes the three regex scripts (display, saver, inline display) into SillyTavern's list for the current tag names and switch. The
 * context saver keeps whatever on/off and depth the owner gave it; it starts on.
 */
export function syncDeliveryScripts({ force = false } = {}) {
    const list = Array.isArray(extension_settings.regex) ? extension_settings.regex : [];
    const settings = getSettings();
    const scripts = deliveryScripts(toneTable(), {
        enabled: deliveryEnabled(),
        saverOn: settings.deliverySaverOn === true,
        saverDepth: settings.deliverySaverDepth ?? 2,
        inline: toneInline(settings),
        extraNames: KNOWN_TAG_NAMES,
    });
    // While the feature has never been on, only the saver is written (it also hides [sfx:] tags); the display scripts wait.
    const neverOn = !deliveryEnabled() && !list.some(s => s?.id === DELIVERY_SCRIPT_IDS.display);
    // Once: earlier versions left the display scripts switched off while Delivery Tags was on. Switch them on a single time.
    if (!force && deliveryEnabled() && settings.deliveryScriptsRepaired !== true) {
        force = true;
        settings.deliveryScriptsRepaired = true;
    }
    const toWrite = (neverOn ? scripts.filter(s => s.id === DELIVERY_SCRIPT_IDS.saver) : scripts).map(s => {
        // The two display scripts keep the on/off the owner gave them (in the Regex list or here). Only the Delivery Tags
        // switch itself (force) sets them; otherwise every start-up, which on a phone happens between messages, switched
        // them off again whenever that setting was off.
        if (force || s.id === DELIVERY_SCRIPT_IDS.saver) return s;
        const there = list.find(x => x?.id === s.id);
        return there && typeof there.disabled === 'boolean' ? { ...s, disabled: there.disabled } : s;
    });
    extension_settings.regex = mergeRegexScripts(list, toWrite).merged;
    syncContextSavers();
    saveSettingsDebounced();
    debugLog('Delivery tag regex scripts brought up to date');
}

/** Puts the current styles on the page: one <style> for the looks and, when a font needs loading, one <link>. */
export function applyDeliveryStyle() {
    if (typeof document === 'undefined') return;
    const settings = getSettings();
    const names = deliveryNames(toneTable());
    let style = document.getElementById('wk-delivery-style');
    if (!style) {
        style = document.createElement('style');
        style.id = 'wk-delivery-style';
        document.head.append(style);
    }
    style.textContent = deliveryCss(settings.deliveryStyles, names);

    const url = fontsUrl(settings.deliveryStyles, names);
    let link = document.getElementById('wk-delivery-fonts');
    if (!url) { link?.remove(); return; }
    if (!link) {
        link = document.createElement('link');
        link.id = 'wk-delivery-fonts';
        link.rel = 'stylesheet';
        document.head.append(link);
    }
    if (link.getAttribute('href') !== url) link.setAttribute('href', url);
}

/** Both at once: what the toggle and a change to the tag table call. */
export function applyDelivery({ force = false } = {}) {
    applyDeliveryPrompt();
    syncDeliveryScripts({ force });
}

/** Reapply Worldkit saver preferences after SillyTavern loads a regex preset. */
export function syncContextSavers() {
    const { list, added, updated } = withTrackerSavers(extension_settings.regex);
    const settings = getSettings();
    let changed = added > 0 || updated > 0;
    const apply = (script, on, depth) => {
        if (!script) return;
        if (script.disabled !== !on) {
            setSaverOn(script, on);
            changed = true;
        }
        if (depth !== undefined && script.minDepth !== cleanDepth(depth)) {
            setSaverDepth(script, depth);
            changed = true;
        }
    };
    for (const saver of CONTEXT_SAVERS) {
        const preference = settings.contextSaverOptions?.[saver.key];
        apply(findSaver(list, saver), preference?.on !== false, preference?.depth);
    }
    apply(list.find(script => script?.id === DELIVERY_SCRIPT_IDS.saver),
        settings.deliverySaverOn !== false, settings.deliverySaverDepth ?? 2);
    if (added || updated) extension_settings.regex = list;
    if (changed) saveSettingsDebounced();
}
