import { activeCombatType, armoury, genericClasses, combatPrefs } from './combat-access.js';
import { databaseItems } from './inventory.js';
import { kindOf, gearRules } from './combat-gear.js';
import { renderAbilityEditor, openAbility } from './ui-abilities.js';
import { renderArmoury, openWeapon } from './ui-armoury.js';
import { renderItemDatabase, openItem } from './ui-item-database.js';
import { renderGenericEnemies, openEnemy } from './ui-generic-enemies.js';
import { searchLibrary } from './library-core.js';
import { goTo } from './ui-nav.js';

/**
 * The Library (fork): every technique, weapon, item and enemy of this world in one place, with one search over all of them. Each tab is
 * the screen that always made them (Techniques, Equipment and Enemies were tabs of Combat, the Item Database one of World Management);
 * this page only finds and opens. Techniques, weapons and enemies follow the world rules in use.
 */

const TABS = [
    { id: 'techniques', label: 'Techniques', one: 'Technique', rules: true, render: renderAbilityEditor, open: openAbility, hint: 'What characters can do in a fight.' },
    { id: 'weapons', label: 'Weapons', one: 'Weapon', rules: true, render: renderArmoury, open: openWeapon, hint: 'Named weapons, and how weapons work in this world.' },
    { id: 'items', label: 'Items', one: 'Item', render: renderItemDatabase, open: openItem, hint: 'Things to carry, and bundles of them.' },
    { id: 'enemies', label: 'Enemies', one: 'Enemy', rules: true, render: renderGenericEnemies, open: openEnemy, hint: 'Enemies with no character card.' },
];
let tab = 'techniques';
let query = '';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** Opens the Library on one list, the next time it is drawn, and one thing of it when `id` is given. */
export function openLibrary(list, id = '') {
    const t = TABS.find(x => x.id === list);
    if (!t) return;
    tab = t.id;
    query = '';
    if (id) t.open(id);
}

/** Everything there is to find. */
function entries() {
    const type = activeCombatType();
    const out = databaseItems().map(i => ({ kind: 'items', id: i.id, name: i.name, words: [i.category, i.desc, i.owner].filter(Boolean).join('. ') }));
    if (!type) return out;
    const rules = gearRules(type);
    for (const a of type.abilities || []) out.push({ kind: 'techniques', id: a.id, name: a.label, words: [a.category, a.desc].filter(Boolean).join('. ') });
    for (const w of armoury(type.id)) out.push({ kind: 'weapons', id: w.id, name: w.name, words: [kindOf(rules, w.kind)?.label || w.kind, w.desc].filter(Boolean).join('. ') });
    for (const c of genericClasses(type.id)) out.push({ kind: 'enemies', id: c.id, name: c.name, words: [c.boss ? 'Boss' : '', c.note].filter(Boolean).join('. ') });
    return out;
}

/** @param {HTMLElement} view */
export function renderLibraryView(view) {
    view.replaceChildren();
    const type = activeCombatType();
    view.append(el('h3', 'sillynpc-section-title', 'Library'));
    const intro = el('p', 'notes sillynpc-tab-intro', 'Every technique, weapon, item and enemy of this world. ');
    if (type) intro.append(`Techniques, weapons and enemies belong to the world rules in use: ${type.name}.`);
    view.append(intro);

    const find = el('input', 'text_pole snpc-lib-find');
    find.type = 'search';
    find.placeholder = 'Search everything in the Library';
    find.setAttribute('aria-label', find.placeholder);
    find.value = query;
    const bar = el('div', 'sillynpc-charview-tabs');
    const body = el('div', 'snpc-lib-body');
    view.append(find, bar, body);

    for (const t of TABS) {
        const b = el('button', `sillynpc-charview-tab${t.id === tab ? ' active' : ''}`, t.label);
        b.type = 'button';
        b.dataset.view = t.id;
        b.title = t.hint;
        b.addEventListener('click', () => { if (tab === t.id && !query) return; tab = t.id; query = ''; renderLibraryView(view); });
        bar.append(b);
    }
    const results = () => {
        body.replaceChildren();
        bar.style.display = 'none';
        const hits = searchLibrary(entries(), query);
        body.append(el('p', 'notes', hits.length ? `${hits.length} found` : 'Nothing by that name in the Library.'));
        const list = el('div', 'snpc-lib-results');
        for (const h of hits.slice(0, 60)) {
            const row = el('button', 'snpc-lib-result');
            row.type = 'button';
            const words = el('span', 'snpc-lib-result-words');
            words.append(el('b', '', h.name), el('small', 'notes', h.words));
            row.append(words, el('span', 'snpc-idb-tag', TABS.find(t => t.id === h.kind).one));
            row.addEventListener('click', () => { openLibrary(h.kind, h.id); renderLibraryView(view); });
            list.append(row);
        }
        body.append(list);
        if (hits.length > 60) body.append(el('p', 'notes', `Showing 60 of ${hits.length}. Type more to narrow it down.`));
    };
    const screen = () => {
        body.replaceChildren();
        bar.style.display = '';
        const t = TABS.find(x => x.id === tab);
        if (t.rules && !type) {
            const go = el('button', 'menu_button', 'Pick world rules');
            go.type = 'button';
            go.addEventListener('click', () => goTo('rules'));
            body.append(el('p', 'notes', `${t.label} belong to a set of world rules, and this world has none picked yet.`), go);
            return;
        }
        if (t.rules && !combatPrefs().enabled) body.append(el('p', 'notes', 'Combat is switched off, so these are not used until you turn it on under Combat.'));
        t.render(body, () => renderLibraryView(view));
    };
    find.addEventListener('input', () => { query = find.value; if (query.trim()) results(); else screen(); });
    if (query.trim()) results(); else screen();
}

/** For the settings search, which draws each list of this page off screen. */
export const LIBRARY_LISTS = TABS.map(t => ({ sub: t.label, hint: t.hint, render: (v) => { if (!t.rules || activeCombatType()) t.render(v, () => {}); } }));
