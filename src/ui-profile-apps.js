import { saveSettings } from './settings.js';
import { PHONE_APPS, appOn, setAppOn } from './character-apps-core.js';

/**
 * The Apps tab of a character's page (fork): an on and off switch for each phone app they use, Spark and Buzz so far.
 * It took the place of the adult tick Spark used to ask for in the Gallery and on its own screens, so every app is
 * switched in one place. The rules are in character-apps-core.js.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

export function buildAppsCard(char, options = {}) {
    const root = el('div', 'wk-apps');
    const mine = char.isPlayer === true;
    root.append(el('p', 'notes wk-apps-lead', mine
        ? 'The phone apps you use. Buzz is always on your phone; Spark needs you to be an adult, 18 or over, in this story.'
        : `The phone apps ${char.name || 'this character'} uses. Somebody switched off for an app never shows or posts there.`));
    // Your own phone always has Buzz on it, so only the switches that do something for you are shown.
    for (const app of PHONE_APPS.filter(a => !mine || a.forPlayer)) {
        const row = el('label', 'checkbox_label wk-apps-row');
        row.dataset.app = app.id;
        const box = el('input');
        box.type = 'checkbox';
        box.checked = appOn(char, app.id);
        box.addEventListener('change', () => { setAppOn(char, app.id, box.checked); saveSettings(); options.onChange?.(); });
        const text = el('span', 'wk-apps-text');
        const name = el('strong', '', app.label);
        name.prepend(el('i', `fa-solid ${app.icon}`), document.createTextNode(' '));
        const hint = el('small', 'wk-apps-hint', app.hint);
        text.append(name, hint);
        row.append(box, text);
        root.append(row);
    }
    return root;
}
