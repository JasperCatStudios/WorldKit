import { getSettings, saveSettings } from './settings.js';
import { genericClasses, personaRecordFor } from './combat-access.js';
import { getPlayerCard } from './status-logic.js';
import { getContext } from '../../../../st-context.js';
import { genericSheet, isGeneric } from './combat-generic.js';
import { getTypeData, hasTypeData } from './combat-store.js';
import { giveWeapons } from './combat-starting-weapon.js';
import { profileText } from './profile-text.js';
import { buildsFor, weaponsFor, starterSheet, giveSheet, starterLevel } from './combat-starter.js';

/** "Combat sheets first" (fork): shown where a fight or a dungeon would start, until everybody in it has a sheet. */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The player's own record: their persona's character card, else their player card. The same one Combat uses. */
export function playerRecord() {
    let card = null;
    try { card = getPlayerCard(); } catch { /* no persona yet */ }
    const names = [getContext()?.name1, card?.name].filter(Boolean);
    return names.map(personaRecordFor).find(Boolean) || card;
}

/** Who of these has no sheet for this world. Generic enemies bring their own. */
export const withoutSheet = (type, records) => [...new Set(records)].filter(r => r && !isGeneric(r) && !hasTypeData(r, type.dataKey));

/**
 * A starting weapon, by their background, for everybody here who carries none (combat-starting-weapon.js). It goes on the
 * sheet, where it can be changed. Asked for as a fight or a mission begins. Returns lines such as "Hannes: Knife".
 */
export function armPeople(type, records) {
    const others = getSettings().characters || [];
    const given = [];
    for (const r of new Set(records)) {
        if (!r || isGeneric(r) || !hasTypeData(r, type.dataKey)) continue;
        const names = giveWeapons(type, r, { others, about: profileText(r) });
        if (names.length) given.push(`${r.name || 'You'}: ${names.join(' and ')}`);
    }
    if (given.length) {
        saveSettings();
        globalThis.toastr?.info(given.join(', '), 'Starting weapons, on their sheets');
    }
    return given;
}

/** What was picked for whom, kept while the menu is drawn again. */
const picks = new WeakMap();

/**
 * @param {object} type the world's rules
 * @param {object[]} records everybody who would take part
 * @param {{ level?: number, onDone: () => void }} opts
 * @returns {HTMLElement|null} null when everybody has a sheet
 */
export function sheetGate(type, records, { level = 1, onDone }) {
    const missing = withoutSheet(type, records);
    if (!missing.length) return null;
    const start = starterLevel(type, records, level);
    const factions = (type.meta || []).find(m => m.id === 'faction');
    const box = el('section', 'snpc-starter');
    box.setAttribute('aria-label', 'Combat sheets first');
    box.append(el('h4', '', missing.length === 1 ? `${missing[0].name || 'You'} needs a combat sheet first` : `${missing.length} people need a combat sheet first`),
        el('p', 'notes', 'Automatic gives balanced stats, about equal to the other characters of that level. Strong hits hard, Swift is fast and accurate, Guardian is hard to bring down, Magic strikes with power. Everything can be changed later on their profile, under Combat.'));
    for (const r of missing) {
        const pick = picks.get(r) || {};
        picks.set(r, pick);
        const row = el('div', 'snpc-starter-row');
        row.append(el('b', '', r.name || 'You'));
        const field = (text, input, key, fallback) => {
            input.classList.add('text_pole');
            input.value = pick[key] ?? fallback;
            if (input.tagName === 'SELECT' && input.selectedIndex < 0) input.value = fallback;
            input.addEventListener('change', () => { pick[key] = input.value; });
            const label = el('label', '', text);
            label.append(input);
            row.append(label);
            return input;
        };
        const build = el('select');
        for (const b of buildsFor(type)) build.append(new Option(b.label, b.id));
        field('Stats', build, 'build', 'auto');
        const arms = el('select');
        const fill = () => {
            const own = weaponsFor(type, pick.faction || factions?.default || '');
            arms.replaceChildren(new Option('Automatic', ''), ...own.map(p => new Option(p.label, p.id)));
            arms.value = own.some(p => p.id === pick.prof) ? pick.prof : '';
            pick.prof = arms.value;
        };
        if (factions) {
            const f = el('select');
            for (const o of factions.options || []) f.append(new Option(o, o));
            field(factions.label, f, 'faction', factions.default || factions.options?.[0] || '');
            pick.faction = f.value;
            f.addEventListener('change', fill);
        }
        fill();
        field('Fights with', arms, 'prof', '');
        const lv = el('input');
        Object.assign(lv, { type: 'number', min: '1', max: '99' });
        field('Level', lv, 'level', String(start));
        box.append(row);
    }
    const go = el('button', 'menu_button snpc-starter-go', missing.length === 1 ? 'Make the sheet' : `Make ${missing.length} sheets`);
    go.type = 'button';
    go.addEventListener('click', () => {
        const cards = (getSettings().characters || []).filter(c => hasTypeData(c, type.dataKey)).map(c => getTypeData(c, type.dataKey));
        const enemies = genericClasses(type.id).filter(c => !c.boss).map(genericSheet);
        for (const r of missing) {
            const p = picks.get(r) || {};
            giveSheet(r, type, starterSheet(type, { cards, enemies, level: p.level || start, build: p.build, prof: p.prof, faction: p.faction || '' }));
            picks.delete(r);
        }
        armPeople(type, missing);
        saveSettings();
        onDone();
    });
    box.append(go);
    return box;
}
