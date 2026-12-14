import { getSettings } from './settings.js';
import { activeCombatType, genericClasses, saveGenericClassFor, addGenericClassFor, removeGenericClassFor, isCombatDisabled } from './combat-access.js';
import { blankGenericClass, normalizeGenericClass, MAX_GENERIC_CLASSES } from './combat-generic.js';
import { ladderOf } from './combat-roles.js';
import { abilityList, MAX_ABILITIES } from './combat-abilities.js';
import { getTypeData, hasTypeData } from './combat-store.js';
import { PRODUCT_NAME } from './constants.js';

/**
 * Combat, Generic Enemies (fork): the classes of enemy a world has that need no character card.
 * Each class is a name and the world's own stats (and, if you like, ranks, a weapon and
 * abilities). In the fight window you pick how many of each to face.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const field = (label, input, hint) => {
    const wrap = el('label', 'snpc-generic-field');
    wrap.append(el('span', 'snpc-generic-label', label), input);
    if (hint) wrap.title = hint;
    return wrap;
};

/** Which class is open for editing, so a redraw keeps it open. */
const openIds = new Set();

export function renderGenericEnemies(host, rerender) {
    const type = activeCombatType();
    host.append(el('h4', 'sillynpc-combat-heading', 'Generic Enemies'));
    if (!type) {
        host.append(el('p', 'notes', 'Pick a world type under Settings first. Each world keeps its own enemies.'));
        return;
    }
    host.append(el('small', 'notes',
        `Enemies with no character card, for ${type.name}: a class with its own stats, like a Hollow or a Titan. In the fight window you choose how many of each to face, and you can mix classes. They are not saved after the fight: no XP or health is kept for them, and the history still names them.`));

    const classes = genericClasses(type.id);

    const addRow = el('div', 'sillynpc-actions snpc-generic-add');
    const nameBox = el('input', 'text_pole');
    nameBox.type = 'text';
    nameBox.placeholder = 'Class name, e.g. Adjuchas';
    const copyFrom = el('select', 'text_pole');
    copyFrom.append(new Option("Start from the world's defaults", ''));
    for (const r of (getSettings().characters || []).filter(r => r?.name && !isCombatDisabled(r) && hasTypeData(r, type.dataKey))) {
        copyFrom.append(new Option(`Copy stats from ${r.name}`, r.name));
    }
    const add = el('button', 'menu_button', 'Add a class');
    add.type = 'button';
    add.disabled = classes.length >= MAX_GENERIC_CLASSES;
    add.addEventListener('click', () => {
        const name = nameBox.value.trim() || 'New enemy';
        let cls = blankGenericClass(type, name);
        const source = (getSettings().characters || []).find(r => r?.name === copyFrom.value);
        if (source) {
            const d = getTypeData(source, type.dataKey);
            cls = normalizeGenericClass({ name, stats: d.stats, meta: d.meta, profs: d.profs, abilities: d.abilities, weapon: d.weapon });
        }
        const made = addGenericClassFor(type.id, cls);
        if (made) openIds.add(made.id);
        rerender();
    });
    addRow.append(nameBox, copyFrom, add);
    host.append(addRow);

    if (!classes.length) {
        host.append(el('p', 'notes', 'No classes yet.'));
        return;
    }
    const list = el('div', 'snpc-generic-list');
    for (const cls of classes) list.append(classEditor(type, cls, rerender));
    host.append(list);
}

/** One class, folded: its name and a summary, and when opened every number it has. Save keeps the edits. */
function classEditor(type, saved, rerender) {
    const draft = structuredClone(saved);
    const box = el('details', 'snpc-generic-class');
    box.open = openIds.has(saved.id);
    box.addEventListener('toggle', () => { if (box.open) openIds.add(saved.id); else openIds.delete(saved.id); });
    const summary = el('summary', 'snpc-generic-summary');
    const shown = (type.stats || []).filter(s => draft.stats[s.id] !== undefined).slice(0, 4)
        .map(s => `${s.abbr || s.label} ${draft.stats[s.id]}`).join(', ');
    summary.append(el('b', '', saved.name), el('small', 'notes', shown ? ` ${shown}` : ' world defaults'));
    box.append(summary);

    const name = el('input', 'text_pole');
    name.type = 'text';
    name.value = draft.name;
    name.addEventListener('input', () => { draft.name = name.value; });
    box.append(field('Name', name, 'Several in one fight are numbered: Hollow 1, Hollow 2.'));

    const note = el('textarea', 'text_pole');
    note.rows = 2;
    note.value = draft.note;
    note.placeholder = 'What they are, for you (optional)';
    note.addEventListener('input', () => { draft.note = note.value; });
    box.append(field('Note', note));

    // The world's stats, each with its default shown when left blank.
    const stats = el('div', 'snpc-generic-grid');
    for (const s of type.stats || []) {
        const input = el('input', 'text_pole');
        input.type = 'number';
        if (s.scale && Number.isFinite(Number(s.scale.min))) input.min = String(s.scale.min);
        if (s.scale && Number.isFinite(Number(s.scale.max))) input.max = String(s.scale.max);
        const fallback = s.defaultFrom ? `as ${(type.stats.find(x => x.id === s.defaultFrom) || {}).label || s.defaultFrom}` : String(s.default ?? s.scale?.min ?? 0);
        input.placeholder = fallback;
        input.value = draft.stats[s.id] ?? '';
        input.addEventListener('input', () => {
            if (input.value === '') delete draft.stats[s.id];
            else draft.stats[s.id] = Number(input.value);
        });
        stats.append(field(s.abbr || s.label, input, s.label));
    }
    box.append(el('div', 'snpc-generic-heading', 'Stats'), stats);

    if ((type.meta || []).length) {
        const meta = el('div', 'snpc-generic-grid');
        for (const m of type.meta) {
            let input;
            if (m.type === 'choice') {
                input = el('select', 'text_pole');
                input.append(new Option(m.default ? `- (${m.default})` : '-', ''));
                for (const o of m.options || []) input.append(new Option(o, o));
            } else {
                input = el('input', 'text_pole');
                input.type = m.type === 'number' ? 'number' : 'text';
                if (m.default !== undefined) input.placeholder = String(m.default);
            }
            input.value = draft.meta[m.id] ?? '';
            input.addEventListener(m.type === 'choice' ? 'change' : 'input', () => {
                if (input.value === '') delete draft.meta[m.id];
                else draft.meta[m.id] = m.type === 'number' ? Number(input.value) : input.value;
            });
            meta.append(field(m.label, input));
        }
        box.append(el('div', 'snpc-generic-heading', 'Details'), meta);
    }

    if ((type.proficiencies || []).length) {
        const profs = el('details', 'snpc-generic-more');
        profs.append(el('summary', '', `Ranks (${Object.keys(draft.profs).length} set)`));
        const grid = el('div', 'snpc-generic-grid');
        for (const p of type.proficiencies) {
            const ladder = ladderOf(type, p.ladder);
            if (!ladder) continue;
            const input = el('select', 'text_pole');
            input.append(new Option('-', ''));
            for (const rung of ladder.rungs) input.append(new Option(rung, rung));
            input.value = draft.profs[p.id]?.rank ?? '';
            input.addEventListener('change', () => {
                if (!input.value) delete draft.profs[p.id];
                else draft.profs[p.id] = { rank: input.value, xp: 0 };
            });
            grid.append(field(p.abbr || p.label, input, p.label));
        }
        profs.append(grid);
        box.append(profs);
    }

    // A weapon in words, the way an old-style sheet holds one: a name, the rank it uses and a bonus.
    const weapon = el('details', 'snpc-generic-more');
    weapon.append(el('summary', '', draft.weapon?.name ? `Weapon: ${draft.weapon.name}` : 'Weapon (optional)'));
    const wGrid = el('div', 'snpc-generic-grid');
    const wName = el('input', 'text_pole');
    wName.type = 'text';
    wName.placeholder = 'Claws, a Zanpakuto, a lance';
    wName.value = draft.weapon?.name || '';
    const wProf = el('select', 'text_pole');
    wProf.append(new Option('-', ''));
    for (const p of type.proficiencies || []) wProf.append(new Option(p.label, p.id));
    wProf.value = draft.weapon?.prof || '';
    const wPower = el('input', 'text_pole');
    wPower.type = 'number';
    wPower.placeholder = '0';
    wPower.value = draft.weapon?.power || '';
    const setWeapon = () => { draft.weapon = { name: wName.value, prof: wProf.value, power: Number(wPower.value) || 0 }; };
    wName.addEventListener('input', setWeapon);
    wProf.addEventListener('change', setWeapon);
    wPower.addEventListener('input', setWeapon);
    wGrid.append(field('Name', wName), field('Uses', wProf), field('Power', wPower));
    weapon.append(wGrid);
    box.append(weapon);

    const known = abilityList(type);
    if (known.length) {
        const abil = el('details', 'snpc-generic-more');
        abil.append(el('summary', '', `Abilities (${draft.abilities.length} of ${MAX_ABILITIES})`));
        const grid = el('div', 'snpc-generic-grid');
        const slots = [];
        const sync = () => { draft.abilities = [...new Set(slots.map(s => s.value).filter(Boolean))]; };
        for (let i = 0; i < MAX_ABILITIES; i++) {
            const pick = el('select', 'text_pole');
            pick.append(new Option('-', ''));
            for (const a of known) pick.append(new Option(a.label || a.name || a.id, a.id));
            pick.value = draft.abilities[i] || '';
            pick.addEventListener('change', sync);
            slots.push(pick);
            grid.append(field(`Slot ${i + 1}`, pick));
        }
        abil.append(grid);
        box.append(abil);
    }

    const row = el('div', 'sillynpc-actions');
    const save = el('button', 'menu_button', 'Save');
    save.type = 'button';
    save.addEventListener('click', () => {
        saveGenericClassFor(type.id, { ...draft, id: saved.id });
        toastr.success(`${draft.name || 'The class'} saved.`, PRODUCT_NAME);
        rerender();
    });
    const del = el('button', 'menu_button', 'Delete');
    del.type = 'button';
    del.addEventListener('click', () => {
        if (!window.confirm(`Delete the ${saved.name} class?`)) return;
        removeGenericClassFor(type.id, saved.id);
        openIds.delete(saved.id);
        rerender();
    });
    row.append(save, del);
    box.append(row);
    return box;
}
