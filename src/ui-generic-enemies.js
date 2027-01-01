import { getSettings } from './settings.js';
import { activeCombatType, genericClasses, saveGenericClassFor, addGenericClassFor, removeGenericClassFor, isCombatDisabled, personaRecordFor, enemyPortraitHolder } from './combat-access.js';
import { buildPortraitBlock } from './ui-portrait.js';
import { standInFace } from './combat-standin.js';
import { starterEnemies } from './combat-enemies.js';
import { bossTag } from './ui-unit-badge.js';
import { missingBosses, blankGenericClass, normalizeGenericClass, MAX_GENERIC_CLASSES } from './combat-generic.js';
import { ladderOf, project } from './combat-roles.js';
import { detectLegacy, legacyPreviewData } from './combat-migrate.js';
import { getPlayerCard } from './status-logic.js';
import { abilityList, MAX_ABILITIES } from './combat-abilities.js';
import { getTypeData, hasTypeData } from './combat-store.js';
import { PRODUCT_NAME } from './constants.js';
import { isMov } from './combat-mov.js';

/**
 * The Library's Enemies tab (fork): the classes of enemy a world has that need no character card.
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

/** How many old flat keys must match before a character counts as having a legacy sheet (as on the Roster). */
const LEGACY_MIN_MATCHES = 3;

/** The sheet a character fights with under this world: stored, else the legacy numbers the Roster shows, else none. */
function sheetOf(record, type) {
    if (hasTypeData(record, type.dataKey)) return getTypeData(record, type.dataKey);
    if (detectLegacy(record, type).matches.length >= LEGACY_MIN_MATCHES) return legacyPreviewData(record, type);
    return null;
}

/** Everyone whose numbers can be copied: your persona first, then the cast. */
function copySources(type) {
    const out = [];
    const seen = new Set();
    const add = (record, label) => {
        if (!record?.name || seen.has(record) || isCombatDisabled(record)) return;
        const sheet = sheetOf(record, type);
        if (!sheet) return;
        seen.add(record);
        out.push({ key: `${out.length}`, label: label || record.name, sheet });
    };
    try {
        const card = getPlayerCard();
        if (card?.name) add(personaRecordFor(card.name) || card, `${card.name} (you)`);
    } catch { /* no persona yet */ }
    for (const r of getSettings().characters || []) add(r);
    return out;
}

/**
 * A class from a character's sheet: every stat and detail as that character fights with it
 * (the world's defaults filled in where the sheet is silent), with their ranks, abilities and weapon.
 */
function classFromSheet(sheet, type, base) {
    const view = project({ ...sheet, pools: {} }, type);
    const stats = {};
    // A blank MOV stays blank, so it keeps following the class.
    for (const st of type.stats || []) if (Number.isFinite(Number(view.stats?.[st.id])) && !(isMov(st) && sheet.stats?.[st.id] === undefined)) stats[st.id] = Number(view.stats[st.id]);
    const meta = {};
    for (const m of type.meta || []) {
        const v = sheet.meta?.[m.id] ?? view.meta?.[m.id];
        if (v !== undefined && v !== null && v !== '') meta[m.id] = v;
    }
    return normalizeGenericClass({ ...base, stats, meta, profs: sheet.profs, abilities: sheet.abilities, weapon: sheet.weapon || base.weapon });
}

/** A list of characters to copy from, and the pick it holds. */
function sourcePicker(sources, first) {
    const pick = el('select', 'text_pole');
    pick.append(new Option(first, ''));
    for (const src of sources) pick.append(new Option(`Copy stats from ${src.label}`, src.key));
    return pick;
}

/** Which class is open for editing, so a redraw keeps it open. */
const openIds = new Set();
/** Opens one class, the next time the list is drawn, and brings it into sight. */
export function openEnemy(id) { openIds.add(id); showId = id; }
let showId = '';

/** Unsaved edits of each class, by world and class, with what was saved when they began. */
const drafts = new Map();

export function renderGenericEnemies(host, rerender) {
    const type = activeCombatType();
    if (!type) {
        host.append(el('p', 'notes', 'Pick world rules for this world, under World rules first. Each set of rules keeps its own enemies.'));
        return;
    }
    host.append(el('small', 'notes',
        `Enemies with no character card, for ${type.name}: a class with its own stats, like a Hollow or a Titan. In the fight window you choose how many of each to face, and you can mix classes. They are not saved after the fight: no XP or health is kept for them, and the history still names them.`));

    const classes = genericClasses(type.id);

    const addRow = el('div', 'sillynpc-actions snpc-generic-add');
    const nameBox = el('input', 'text_pole');
    nameBox.type = 'text';
    nameBox.placeholder = 'Name, e.g. Adjuchas';
    const sources = copySources(type);
    const copyFrom = sourcePicker(sources, "Start from the world's defaults");
    const add = el('button', 'menu_button', '+ New enemy');
    add.type = 'button';
    add.disabled = classes.length >= MAX_GENERIC_CLASSES;
    add.addEventListener('click', () => {
        const name = nameBox.value.trim() || 'New enemy';
        const source = sources.find(src => src.key === copyFrom.value);
        const cls = source ? classFromSheet(source.sheet, type, { name }) : blankGenericClass(type, name);
        const made = addGenericClassFor(type.id, cls);
        if (made) openIds.add(made.id);
        if (source) toastr.success(`${made?.name || name} made from ${source.label}'s numbers.`, PRODUCT_NAME);
        rerender();
    });
    addRow.append(nameBox, copyFrom, add);
    host.append(addRow);

    // A list somebody changed is theirs, so bosses that came later are offered, not put in.
    const bosses = missingBosses(classes, starterEnemies(type.id)).slice(0, MAX_GENERIC_CLASSES - classes.length);
    if (bosses.length) {
        const more = el('button', 'menu_button', `Add ${bosses.length} boss${bosses.length === 1 ? '' : 'es'}`);
        more.type = 'button';
        more.title = `Bosses that come with ${type.name}: ${bosses.map(b => b.name).join(', ')}. Your own classes stay as they are.`;
        more.addEventListener('click', () => { for (const b of bosses) saveGenericClassFor(type.id, b); rerender(); });
        const row = el('div', 'sillynpc-actions snpc-generic-add');
        row.append(more);
        host.append(row);
    }

    if (!classes.length) {
        host.append(el('p', 'notes', 'No enemies yet.'));
        return;
    }
    const list = el('div', 'snpc-generic-list');
    for (const cls of classes) list.append(classEditor(type, cls, rerender, sources));
    host.append(list);
    const at = classes.findIndex(c => c.id === showId);
    showId = '';
    if (at >= 0) setTimeout(() => list.children[at]?.scrollIntoView?.({ block: 'start' }), 0);
}

/** One class, folded: its name and a summary, and when opened every number it has. Save keeps the edits. */
function classEditor(type, saved, rerender, sources = []) {
    // Edits not saved yet stay while the list is drawn again (a portrait set, another class
    // added or filled), until Save. A class changed elsewhere since starts again from what is saved.
    const key = `${type.id}:${saved.id}`;
    const base = JSON.stringify(saved);
    let kept = drafts.get(key);
    if (!kept || kept.base !== base) { kept = { base, draft: structuredClone(saved) }; drafts.set(key, kept); }
    const draft = kept.draft;
    const box = el('details', 'snpc-generic-class');
    box.open = openIds.has(saved.id);
    box.addEventListener('toggle', () => { if (box.open) openIds.add(saved.id); else openIds.delete(saved.id); });
    const summary = el('summary', 'snpc-generic-summary');
    const shown = (type.stats || []).filter(s => draft.stats[s.id] !== undefined).slice(0, 4)
        .map(s => `${s.abbr || s.label} ${draft.stats[s.id]}`).join(', ');
    summary.append(el('b', '', saved.name), ...(saved.boss ? [bossTag()] : []), el('small', 'notes', shown ? ` ${shown}` : ' world defaults'));
    box.append(summary);

    // The class's portrait, worn by every enemy of the class in a fight. The same block a character has (Browse,
    // generate, the arrows, Remove, Find lost), saved at once and kept apart from the class's numbers, so Save below
    // never touches it (portraits-core.js, enemyPortraitKey).
    const holder = enemyPortraitHolder(type.id, saved);
    const portrait = el('div', 'snpc-generic-portrait');
    const block = buildPortraitBlock(holder, { onChange: rerender, standIn: standInFace([saved.name, saved.like, saved.meta?.class].filter(Boolean).join(' | '), 'foe') });
    portrait.append(block.preview, block.buttons);
    box.append(portrait);

    // Fill this class from a character: saved at once, so the numbers stay when you look away.
    if (sources.length) {
        const fill = sourcePicker(sources, 'Fill from a character...');
        fill.addEventListener('change', () => {
            const source = sources.find(src => src.key === fill.value);
            if (!source) return;
            const next = classFromSheet(source.sheet, type, { ...draft, id: saved.id });
            saveGenericClassFor(type.id, { ...next, id: saved.id, name: draft.name, note: draft.note });
            drafts.delete(key);
            openIds.add(saved.id);
            toastr.success(`${draft.name || 'The class'} now has ${source.label}'s numbers.`, PRODUCT_NAME);
            rerender();
        });
        box.append(field('Copy', fill, "Replaces this class's stats, details, ranks and abilities with that character's."));
    }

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

    const boss = el('input');
    boss.type = 'checkbox';
    boss.checked = Boolean(draft.boss);
    boss.addEventListener('change', () => { if (boss.checked) draft.boss = true; else delete draft.boss; });
    box.append(field('Boss', boss, 'Marked as a boss in the fight and in the report the story gets. Give it abilities below.'));

    // The world's stats, each with its default shown when left blank.
    const stats = el('div', 'snpc-generic-grid');
    for (const s of type.stats || []) {
        const input = el('input', 'text_pole');
        input.type = 'number';
        if (s.scale && Number.isFinite(Number(s.scale.min))) input.min = String(s.scale.min);
        if (s.scale && Number.isFinite(Number(s.scale.max))) input.max = String(s.scale.max);
        const fallback = isMov(s) ? 'by class' : s.defaultFrom ? `as ${(type.stats.find(x => x.id === s.defaultFrom) || {}).label || s.defaultFrom}` : String(s.default ?? s.scale?.min ?? 0);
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
        drafts.delete(key);
        toastr.success(`${draft.name || 'The class'} saved.`, PRODUCT_NAME);
        rerender();
    });
    const del = el('button', 'menu_button', 'Delete');
    del.type = 'button';
    del.addEventListener('click', () => {
        if (!window.confirm(`Delete the ${saved.name} class?`)) return;
        removeGenericClassFor(type.id, saved.id);
        drafts.delete(key);
        openIds.delete(saved.id);
        rerender();
    });
    row.append(save, del);
    box.append(row);
    return box;
}
