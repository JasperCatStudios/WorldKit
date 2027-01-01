import { getSettings, saveSettings } from '../../src/settings.js';
import { PRODUCT_NAME } from '../../src/constants.js';
import { worldsUsingTypes } from '../../src/combat-types.js';
import {
    combatPrefs, allTypes, setActiveCombatType, pendingTypeDraft, keepTypeDraft, dropTypeDraft,
} from '../../src/combat-access.js';
import { goTo } from '../../src/ui-nav.js';
import { renderCombatButton } from './combat-window.js';
import {
    renderTypeEditor, startDraft, deleteCustomType, importTypeFile, exportTypeFile, exportTemplateFile,
} from './type-editor.js';

/**
 * The World rules page (fork): the one library of combat world types, built-in and yours, and the
 * guided way to make one. A world (a System) uses one set of rules; several worlds can share them. The Combat tab
 * only shows which rules are in use and links here.
 *
 * Three views, remembered for the session: the list, "where should they start?", and the editor. The editor always
 * works on the kept draft (settings.combatTypeDraft), so leaving it, closing the window or reloading never loses work.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function button(label, onClick, { title = '', primary = false, disabled = false } = {}) {
    const b = el('button', `menu_button${primary ? ' snpc-idb-primary' : ''}`, label);
    b.type = 'button';
    b.title = title;
    b.disabled = disabled;
    b.addEventListener('click', onClick);
    return b;
}

const badge = (text, kind) => el('span', `sillynpc-combat-badge is-${kind}`, text);

const memory = { view: 'list', start: 'blank', copyFrom: '', name: '' };

/** Your own changes to a set of rules made on the Combat tab (techniques, weapon rules, the Armoury). */
function hasOwnChanges(id) {
    const s = getSettings();
    return Boolean(s.combatAbilities?.[id]) || Boolean(s.combatGear?.[id]);
}

function resetOwnChanges(id) {
    const s = getSettings();
    if (s.combatAbilities) delete s.combatAbilities[id];
    if (s.combatGear) delete s.combatGear[id];
    saveSettings();
}

/** Opens the editor on a fresh start: the start is kept straight away, so it survives a redraw before anything is typed. */
function openEditor(draft, editing) {
    keepTypeDraft(draft, editing);
    memory.view = 'edit';
}

/**
 * @param {HTMLElement} host
 * @param {() => void} rerender redraws the screen this sits in
 */
export function renderRulesLibrary(host, rerender) {
    const wrap = el('div', 'snpc-rules');
    host.append(wrap);
    const redraw = () => { wrap.remove(); renderRulesLibrary(host, rerender); };
    const pending = pendingTypeDraft();

    if (memory.view === 'edit' && pending) {
        renderTypeEditor(wrap, {
            start: pending.draft,
            editing: pending.editing,
            onDone: () => { memory.view = 'list'; redraw(); },
            onLeave: () => { memory.view = 'list'; redraw(); },
        });
        return;
    }
    if (memory.view === 'edit') memory.view = 'list';

    wrap.append(el('h3', 'sillynpc-section-title', 'World rules'));
    wrap.append(el('p', 'notes sillynpc-tab-intro',
        'The rules a world\'s characters are made of: stats, races, factions, ranks, techniques, forms, weapons and how a fight is rolled. '
        + 'Each world uses one set; several worlds can share it. Built-in rules never change, and your changes to them can be undone.'));

    if (memory.view === 'start') { renderStart(wrap, redraw); return; }

    if (pending) {
        const banner = el('div', 'snpc-rules-banner');
        banner.append(el('span', '', `Not saved yet: ${pending.draft.name || 'new world rules'}. Kept as you left it.`));
        banner.append(button('Continue', () => { memory.view = 'edit'; redraw(); }, { primary: true }));
        banner.append(button('Discard', () => {
            if (!window.confirm('Throw away these unsaved world rules?')) return;
            dropTypeDraft();
            redraw();
        }));
        wrap.append(banner);
    }

    const bar = el('div', 'snpc-idb-bar');
    bar.append(
        button('+ New world rules', () => {
            if (pending && !window.confirm('You have unsaved world rules. Start new ones anyway? The unsaved ones are thrown away.')) return;
            memory.view = 'start';
            redraw();
        }, { primary: true }),
        button('Import a file', () => importTypeFile(redraw), { title: 'Add world rules someone shared with you (a .json file)' }),
    );
    wrap.append(bar);
    const lib = el('p', 'notes', 'Changing one technique, weapon or enemy? They are in the ');
    const toLib = el('button', 'snpc-linkish', 'Library');
    toLib.type = 'button';
    toLib.addEventListener('click', () => goTo('library'));
    lib.append(toLib, '.');
    wrap.append(lib);

    const settings = getSettings();
    const prefs = combatPrefs();
    const using = worldsUsingTypes(settings.statusTracker?.presets, settings.activeSystem, prefs.activeType);
    const list = el('div', 'snpc-rules-list');
    for (const { type: t, errors, warnings } of allTypes()) {
        const card = el('div', 'snpc-idb-card');
        const head = el('div', 'snpc-idb-card-head');
        head.append(el('b', '', t.name));
        head.append(badge(t.builtin ? 'built in' : 'yours', t.builtin ? 'muted' : 'info'));
        if (errors.length) head.append(badge(`${errors.length} problem${errors.length === 1 ? '' : 's'}`, 'bad'));
        if (prefs.activeType === t.id) head.append(badge('in use in this world', 'good'));
        card.append(head);
        if (t.description) card.append(el('small', 'notes', t.description));
        const counts = [`${t.stats.length} stats`, `${t.proficiencies.length} skills`, `${(t.abilities || []).length} techniques`, `${t.channels.map(c => c.label).join(' / ')} damage`];
        card.append(el('div', 'snpc-idb-card-items', counts.join(' · ')));
        const users = using[t.id] || [];
        card.append(el('small', 'notes', users.length ? `Used by: ${users.join(', ')}` : 'Not used by a world yet.'));
        for (const message of [...errors, ...warnings]) card.append(el('small', errors.includes(message) ? 'sillynpc-combat-problem' : 'notes', message));

        const row = el('div', 'snpc-idb-actions');
        if (prefs.activeType !== t.id) {
            row.append(button('Use in this world', () => {
                setActiveCombatType(t.id);
                renderCombatButton();
                toastr.success(`This world now uses ${t.name}.`, PRODUCT_NAME);
                redraw();
            }, { disabled: errors.length > 0, title: errors.length ? 'Fix its problems first.' : 'The Combat tab and every character sheet follow it.' }));
        }
        if (!t.builtin) row.append(button('Edit', () => { openEditor(startDraft(t.id), true); redraw(); }));
        row.append(button('Copy', () => { openEditor(startDraft(t.id), false); redraw(); }, { title: 'Make a copy of your own to change' }));
        if (!t.builtin) row.append(button('Export', () => exportTypeFile(t), { title: 'Save as a file to share' }));
        else row.append(button('Export template', () => exportTemplateFile(t.id), { title: 'A file to edit in a text editor and import back as rules of your own' }));
        if (hasOwnChanges(t.id)) {
            row.append(button('Undo my changes', () => {
                if (!window.confirm(`Undo your changes to ${t.name}'s techniques and weapons? The rules go back to how they came.`)) return;
                resetOwnChanges(t.id);
                redraw();
            }, { title: 'Your techniques and weapons for these rules, made in the Library.' }));
        }
        if (!t.builtin) {
            row.append(button('Delete', () => {
                if (!window.confirm(`Delete ${t.name}? Characters keep their numbers for it in case it comes back.`)) return;
                deleteCustomType(t.id);
                if (combatPrefs().activeType === t.id) setActiveCombatType('');
                renderCombatButton();
                redraw();
            }));
        }
        card.append(row);
        list.append(card);
    }
    wrap.append(list);
}

/** "New world rules: where should they start?" */
function renderStart(wrap, redraw) {
    wrap.append(el('h4', 'sillynpc-subsection-title', 'New world rules: where should they start?'));
    const types = allTypes().map(t => t.type);
    if (!memory.copyFrom || !types.some(t => t.id === memory.copyFrom)) memory.copyFrom = types[0]?.id || '';
    const choices = [
        ['blank', 'Blank starter', 'Five stats, two kinds of damage and a d20 roll, to build up from.'],
        ['copy', 'A copy of rules you have', 'Everything they hold, your own changes included, to change as you like.'],
        ['wiki', 'Make from a wiki', 'Races, techniques, forms and ranks read from a fandom wiki, on the Make from a wiki page.'],
        ['file', 'Import a file', 'Rules someone shared with you as a .json file.'],
    ];
    const grid = el('div', 'snpc-rules-starts');
    for (const [id, title, note] of choices) {
        const card = el('label', `snpc-rules-start${memory.start === id ? ' is-picked' : ''}`);
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'snpc-rules-start';
        radio.checked = memory.start === id;
        radio.addEventListener('change', () => { memory.start = id; redraw(); });
        const text = el('span', '');
        text.append(el('b', '', title), el('br'), el('small', 'notes', note));
        card.append(radio, text);
        grid.append(card);
    }
    wrap.append(grid);

    if (memory.start === 'copy') {
        const pick = el('select', 'text_pole');
        pick.setAttribute('aria-label', 'Rules to copy');
        for (const t of types) pick.append(new Option(`${t.name}${t.builtin ? ' (built in)' : ''}`, t.id));
        pick.value = memory.copyFrom;
        pick.addEventListener('change', () => { memory.copyFrom = pick.value; });
        const row = el('label', 'snpc-idb-field');
        row.append(el('span', '', 'Copy'), pick);
        wrap.append(row);
    }

    const actions = el('div', 'snpc-idb-actions');
    if (memory.start === 'blank' || memory.start === 'copy') {
        const nameRow = el('label', 'snpc-idb-field');
        nameRow.append(el('span', '', 'Name'));
        const name = el('input', 'text_pole');
        name.placeholder = 'e.g. Lantern Coast';
        name.value = memory.name;
        name.addEventListener('input', () => { memory.name = name.value; });
        nameRow.append(name, el('small', 'notes', 'You can change it later.'));
        wrap.append(nameRow);
        actions.append(button('Start editing', () => {
            const draft = startDraft(memory.start === 'copy' ? memory.copyFrom : '');
            if (memory.name.trim()) draft.name = memory.name.trim();
            memory.name = '';
            openEditor(draft, false);
            redraw();
        }, { primary: true }));
    } else if (memory.start === 'wiki') {
        actions.append(button('Go to Make from a wiki', () => { memory.view = 'list'; if (!goTo('wiki')) redraw(); }, { primary: true }));
    } else {
        actions.append(button('Choose a file', () => importTypeFile(() => { memory.view = 'list'; redraw(); }), { primary: true }));
        actions.append(button('Download a blank template', () => exportTemplateFile(''), { title: 'A file to fill in with a text editor and import back' }));
    }
    actions.append(button('Back', () => { memory.view = 'list'; redraw(); }));
    wrap.append(actions);
}
