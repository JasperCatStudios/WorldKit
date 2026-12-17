import { getSettings } from './settings.js';
import { normalizeNsfwSwitches } from './gallery-core.js';

/**
 * The NSFW switch for each character, in the phone settings (fork). Off for everyone by default.
 * A character with it on may have NSFW gallery pictures sent and used; a group picture needs it on
 * for its owner and for everyone tagged in it (gallery-core.js nsfwAllowed).
 *
 * The phone owns its settings object and its save, so both are handed in: writing to the saved
 * copy directly would be undone by the phone's next save.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * @param {HTMLElement} host an empty box in the phone settings
 * @param {object} phone the phone's live settings object
 * @param {() => void} save the phone's saveSettings
 */
export function mountNsfwSwitches(host, phone, save) {
    if (!host) return;
    phone.nsfw = normalizeNsfwSwitches(phone.nsfw);

    const draw = () => {
        host.replaceChildren();
        host.append(el('div', 'rph-boxhead', 'NSFW pictures, per character'));
        host.append(el('small', 'notes', 'Off for everyone until you turn it on here. Only characters listed here can have NSFW gallery pictures sent or used. A group picture needs every character tagged in it listed.'));

        const known = (getSettings().characters || []).filter(c => c && c.id && c.name);
        const nameOf = (id) => known.find(c => String(c.id) === id)?.name || '';
        const on = Object.keys(phone.nsfw).filter(id => nameOf(id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

        const list = el('div', 'wk-nsfw-list');
        if (!on.length) list.append(el('small', 'notes', 'No one yet.'));
        for (const id of on) {
            const chip = el('span', 'wk-nsfw-chip');
            chip.append(el('span', '', nameOf(id)));
            const off = el('button', 'menu_button');
            off.type = 'button';
            off.title = `Turn NSFW off for ${nameOf(id)}`;
            off.setAttribute('aria-label', off.title);
            off.append(el('i', 'fa-solid fa-xmark'));
            off.addEventListener('click', () => {
                delete phone.nsfw[id];
                save();
                draw();
            });
            chip.append(off);
            list.append(chip);
        }
        host.append(list);

        const rest = known.filter(c => !phone.nsfw[String(c.id)]).sort((a, b) => a.name.localeCompare(b.name));
        if (rest.length) {
            const input = el('input', 'text_pole');
            input.type = 'search';
            input.placeholder = 'Turn on for: type a name';
            const options = el('datalist');
            options.id = 'wk-nsfw-names';
            for (const c of rest) options.append(new Option(c.name, c.name));
            input.setAttribute('list', options.id);
            const take = () => {
                const typed = input.value.trim().toLowerCase();
                if (!typed) return;
                const hit = rest.filter(c => c.name.toLowerCase() === typed);
                if (hit.length !== 1) {
                    input.setCustomValidity(hit.length ? 'More than one character has that name, so it cannot be picked by name here.' : 'No character by that name.');
                    input.reportValidity();
                    return;
                }
                phone.nsfw[String(hit[0].id)] = true;
                save();
                draw();
            };
            input.addEventListener('input', () => input.setCustomValidity(''));
            input.addEventListener('change', take);
            input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); take(); } });
            host.append(input, options);
        }
    };
    draw();
}
