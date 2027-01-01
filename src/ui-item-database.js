import { PRODUCT_NAME } from './constants.js';
import { getSettings } from './settings.js';
import { goTo } from './ui-nav.js';
import { holdersBox } from './ui-library-holders.js';
import { carriersOf } from './library-core.js';
import {
    inventoryStore, playerName, itemDatabase, saveItemDatabase, databaseItems, databasePresets, giveDbItemFor, givePresetFor, takeItemFor,
} from './inventory.js';
import {
    normalizeDbItem, normalizePreset, saveDbItem, removeDbItem, savePreset, removePreset, editsBuiltIn, freeItemId, freePresetId, allPresets,
    filterDbItems, itemCategories,
} from './item-database.js';

/**
 * The Item Database screen (fork), the Library's Items tab: every item this world knows and the presets (bundles of items
 * and money), as a list beside an editor. It is part of the world, not of the Inventory tracker, so it can be read and
 * changed whether the tracker is on or off. The example items are built in; editing one keeps your version in its place,
 * and "Undo my edit" brings the original back. "Give to me" writes to the open chat's inventory, the same store the
 * tracker and the slash commands use, so a chat has to be open for that one button.
 *
 * What you are typing lives in `memory`, not in the boxes, so a redraw (giving an item redraws the Inventory screen) never
 * throws it away.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

// Kept across redraws.
/** Opens one item, the next time the screen is drawn. */
export function openItem(id) {
    const item = databaseItems().find(i => i.id === id);
    if (!item) return;
    memory.category = '';
    memory.selected = id;
    memory.draft = draftOf(item);
}

const memory = { category: '', selected: '', draft: null, preset: '', presetDraft: null };

const NO_CHAT = 'Open a chat first: an inventory belongs to a chat.';
const hasChat = () => Boolean(inventoryStore());

function button(label, onClick, { title = '', disabled = false, primary = false } = {}) {
    const b = el('button', `menu_button${primary ? ' snpc-idb-primary' : ''}`, label);
    b.type = 'button';
    b.title = title;
    b.disabled = disabled;
    b.addEventListener('click', onClick);
    return b;
}

/** A labelled box bound to one key of an object, saved into it as it is typed. */
function field(label, obj, key, { type = 'text', placeholder = '', min, list, wide = false, note = '' } = {}) {
    const wrap = el('label', `snpc-idb-field${wide ? ' is-wide' : ''}`);
    wrap.append(el('span', '', label));
    const input = el('input', 'text_pole');
    input.type = type;
    input.placeholder = placeholder;
    if (min !== undefined) input.min = String(min);
    if (list) input.setAttribute('list', list);
    input.value = obj[key] ?? '';
    input.addEventListener('input', () => { obj[key] = input.value; });
    wrap.append(input);
    if (note) wrap.append(el('small', 'notes', note));
    return wrap;
}

function tick(label, obj, key, note) {
    const wrap = el('label', 'snpc-idb-tick');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = obj[key] === true;
    input.addEventListener('change', () => { obj[key] = input.checked; });
    const text = el('span', '');
    text.append(el('b', '', label), document.createTextNode(` ${note}`));
    wrap.append(input, text);
    return wrap;
}

/** "Vulnerary x3" or "Vulnerary, 3" or just "Vulnerary", one per line. */
export function parsePresetLines(text) {
    return String(text ?? '').split('\n').map((l) => {
        const m = /^(.*?)(?:\s*(?:[x×,]|\bx\b)\s*(\d+))?\s*$/i.exec(l.trim());
        return m && m[1].trim() ? { ref: m[1].trim(), qty: m[2] ? Number(m[2]) : 1 } : null;
    }).filter(Boolean);
}

const presetLines = (preset) => preset.items.map(i => `${i.ref} x${i.qty}`).join('\n');

function itemFacts(item) {
    const bits = [];
    if (item.price !== undefined) bits.push(`${item.price} gold`);
    if (item.uses !== undefined) bits.push(`${item.uses} uses`);
    if (item.locked) bits.push('awarded only');
    if (item.illegal) bits.push('illegal');
    return bits.join(' · ');
}

const tagFor = (item) => (item.builtIn ? 'built in' : editsBuiltIn(item.id) ? 'edited' : 'yours');

/** The form's working copy of an item: plain strings, so half-typed numbers survive. */
function draftOf(item) {
    const d = { id: item?.id || '', name: item?.name || '', category: item?.category || '', desc: item?.desc || '', stats: item?.stats || '', owner: item?.owner || '',
        locked: item?.locked === true, illegal: item?.illegal === true, isNew: !item };
    for (const k of ['price', 'sell', 'uses', 'grade']) d[k] = item?.[k] === undefined ? '' : String(item[k]);
    return d;
}

/**
 * @param {HTMLElement} host
 * @param {() => void} rerender redraws the screen it sits in after a change
 */
export function renderItemDatabase(host, rerender) {
    const wrap = el('div', 'snpc-idb');
    host.append(wrap);
    const redraw = () => { wrap.remove(); renderItemDatabase(host, rerender); };

    wrap.append(el('p', 'notes sillynpc-tab-intro', 'The items and bundles this world knows. Give them from a character\'s Inventory tab, or with /inventory-add and /inventory-preset. '
        + 'You can read and change them here whether inventory tracking is on or off. Bigger lists can be imported from the Content Kit or read from a wiki.'));

    /* ---------------------------------------------------------------- items */
    const all = databaseItems();
    const cats = itemCategories(all);
    if (memory.category && !cats.some(c => c.name === memory.category)) memory.category = '';

    wrap.append(el('h4', 'sillynpc-subsection-title', `Items (${all.length})`));
    const bar = el('div', 'snpc-idb-bar');
    const cat = el('select', 'text_pole');
    cat.setAttribute('aria-label', 'Category');
    cat.append(new Option(`Every category (${all.length})`, ''));
    for (const c of cats) cat.append(new Option(`${c.name} (${c.count})`, c.name));
    cat.value = memory.category;
    const add = button('+ New item', () => { memory.selected = ''; memory.draft = draftOf(null); if (memory.category) memory.draft.category = memory.category; redraw(); }, { primary: true });
    bar.append(cat, add);
    wrap.append(bar);

    const datalist = el('datalist');
    datalist.id = 'snpc-idb-categories';
    for (const c of cats) datalist.append(new Option(c.name));
    wrap.append(datalist);

    const cols = el('div', 'snpc-idb-cols');
    const list = el('div', 'snpc-idb-list');
    list.setAttribute('role', 'list');
    const detail = el('div', 'snpc-idb-detail');
    cols.append(list, detail);
    wrap.append(cols);

    const drawList = () => {
        list.replaceChildren();
        const shown = filterDbItems(all, { category: memory.category });
        if (!shown.length) { list.append(el('p', 'notes', 'Nothing matches.')); return; }
        let group = '';
        for (const item of shown.slice(0, 400)) {
            if (item.category !== group) { group = item.category; list.append(el('div', 'snpc-idb-group', group)); }
            const row = el('button', `snpc-idb-row${item.id === memory.selected ? ' is-selected' : ''}`);
            row.type = 'button';
            row.append(el('span', 'snpc-idb-name', item.name), el('span', 'snpc-idb-tag', tagFor(item)));
            const facts = itemFacts(item);
            if (facts) row.append(el('small', 'snpc-idb-facts', facts));
            row.addEventListener('click', () => { memory.selected = item.id; memory.draft = draftOf(item); drawList(); drawDetail(); });
            list.append(row);
        }
        if (shown.length > 400) list.append(el('p', 'notes', `Showing 400 of ${shown.length}. Pick a category, or search the Library, to narrow it down.`));
    };

    const drawDetail = () => {
        detail.replaceChildren();
        const d = memory.draft;
        const current = d && !d.isNew ? all.find(i => i.id === d.id) : null;
        if (!d || (!d.isNew && !current)) {
            memory.draft = null;
            detail.append(el('p', 'notes', 'Pick an item to see and change it, or make a new one.'));
            return;
        }
        detail.append(el('div', 'snpc-idb-detail-title', d.isNew ? 'New item' : `${current.name}`));
        if (current?.builtIn) detail.append(el('small', 'notes', 'Built in. Saving keeps your version in its place; you can undo that later.'));
        const grid = el('div', 'snpc-idb-grid');
        grid.append(
            field('Name', d, 'name', { placeholder: 'e.g. Healing Potion', wide: true }),
            field('Category', d, 'category', { placeholder: 'Weapon, Potion, Food...', list: 'snpc-idb-categories' }),
            field('Belongs to', d, 'owner', { placeholder: 'Optional' }),
            field('Price', d, 'price', { type: 'number', min: 0, placeholder: 'gold' }),
            field('Sells for', d, 'sell', { type: 'number', min: 0, placeholder: 'gold' }),
            field('Uses', d, 'uses', { type: 'number', min: 1, placeholder: 'unlimited' }),
            field('Grade', d, 'grade', { type: 'number', min: 0, placeholder: '0 to 9' }),
            field('Stats', d, 'stats', { placeholder: 'e.g. Mt 5, Hit 90', wide: true }),
        );
        const descWrap = el('label', 'snpc-idb-field is-wide');
        descWrap.append(el('span', '', 'Description'));
        const desc = el('textarea', 'text_pole');
        desc.rows = 3;
        desc.placeholder = 'What it is and what it does, in a line or two.';
        desc.value = d.desc;
        desc.addEventListener('input', () => { d.desc = desc.value; });
        descWrap.append(desc);
        grid.append(descWrap);
        detail.append(grid);
        detail.append(tick('Locked:', d, 'locked', 'only an activity (a certification exam) hands it out; it cannot be given or taken by hand.'));
        detail.append(tick('Illegal:', d, 'illegal', 'contraband in the story. The story sees the label; nothing stops anyone holding it.'));

        const actions = el('div', 'snpc-idb-actions');
        actions.append(button(d.isNew ? 'Add to the database' : 'Save item', () => {
            const id = d.isNew ? freeItemId(all, d.name) : d.id;
            const made = normalizeDbItem({ ...d, id });
            if (!made) { toastr.info('Give the item a name first.', PRODUCT_NAME); return; }
            const db = itemDatabase();
            Object.assign(db, saveDbItem(db, made));
            memory.selected = made.id;
            memory.draft = null;
            saveItemDatabase();
            toastr.success(`Saved ${made.name}.`, PRODUCT_NAME);
            redraw();
        }, { primary: true }));
        if (current) {
            actions.append(button('Give to me', () => {
                if (giveDbItemFor(playerName(), current, 1)) toastr.success(`${current.name} added.`, PRODUCT_NAME);
            }, {
                title: current.locked ? 'Awarded by an activity: it cannot be given by hand.' : (hasChat() ? `Gives one ${current.name} to ${playerName()} in this chat.` : NO_CHAT),
                disabled: !hasChat() || current.locked === true,
            }));
            if (!current.builtIn) {
                const edited = editsBuiltIn(current.id);
                actions.append(button(edited ? 'Undo my edit' : 'Delete', () => {
                    if (!edited && !window.confirm(`Delete ${current.name} from the database? Packs that hold one keep it.`)) return;
                    const db = itemDatabase();
                    Object.assign(db, removeDbItem(db, current.id));
                    memory.draft = null;
                    if (!edited) memory.selected = '';
                    saveItemDatabase();
                    redraw();
                }, { title: edited ? 'Brings back the built-in version.' : 'Packs that already hold one keep it.' }));
            }
        }
        actions.append(button('Close', () => { memory.draft = null; memory.selected = ''; drawList(); drawDetail(); }));
        detail.append(actions);
        if (current && hasChat()) {
            const who = el('div');
            const drawWho = () => {
                const people = inventoryStore()?.people || [];
                const has = carriersOf(people, current.name);
                const free = [...new Set([playerName(), ...(getSettings().characters || []).map(c => c.name)].filter(Boolean))].filter(n => !has.some(h => h.name.toLowerCase() === n.toLowerCase()));
                const card = (n) => (getSettings().characters || []).find(c => String(c.name).toLowerCase() === n.toLowerCase());
                who.replaceChildren(holdersBox({
                    holders: has.map(h => ({ id: h.name, name: h.name, note: h.qty > 1 ? `×${h.qty}` : '', page: Boolean(card(h.name)) })), none: 'Nobody in this chat yet.',
                    others: current.locked ? [] : free.map(n => ({ id: n, name: n })), redraw: drawWho, focus: 'library give item',
                    open: (n) => goTo('characters', card(n)?.id),
                    give: (n) => ({ ok: Boolean(giveDbItemFor(n, current, 1)) }),
                    take: (n) => { takeItemFor(n, current.name, 9999); return { ok: true }; },
                }));
            };
            drawWho();
            detail.append(who);
        }
    };

    cat.addEventListener('change', () => { memory.category = cat.value; drawList(); });
    drawList();
    drawDetail();

    /* -------------------------------------------------------------- presets */
    const presets = databasePresets();
    wrap.append(el('h4', 'sillynpc-subsection-title', `Presets (${presets.length})`));
    wrap.append(el('p', 'notes', 'Bundles of items and money handed over in one go. List them in a chat with /inventory-presets.'));
    const pbar = el('div', 'snpc-idb-bar');
    pbar.append(button('+ New preset', () => { memory.preset = 'new'; memory.presetDraft = { name: '', desc: '', gold: '', lines: '' }; redraw(); }, { primary: true }));
    wrap.append(pbar);
    const grid = el('div', 'snpc-idb-presets');
    wrap.append(grid);

    const presetForm = (existing) => {
        const d = memory.presetDraft;
        const form = el('div', 'snpc-idb-card is-editing');
        form.append(field('Name', d, 'name', { placeholder: 'e.g. Traveller\'s Pack', wide: true }));
        form.append(field('A line about it', d, 'desc', { placeholder: 'Optional', wide: true }));
        form.append(field('Money it includes', d, 'gold', { type: 'number', min: 0, placeholder: '0' }));
        const linesWrap = el('label', 'snpc-idb-field is-wide');
        linesWrap.append(el('span', '', 'Items, one per line'));
        const lines = el('textarea', 'text_pole');
        lines.rows = 5;
        lines.placeholder = 'Healing Potion x3\nRope';
        lines.value = d.lines;
        lines.addEventListener('input', () => { d.lines = lines.value; });
        linesWrap.append(lines, el('small', 'notes', 'Names from the database are filled in with their category and description.'));
        form.append(linesWrap);
        const row = el('div', 'snpc-idb-actions');
        row.append(button(existing ? 'Save preset' : 'Add preset', () => {
            const made = normalizePreset({ id: existing?.id || (d.name ? freePresetId(allPresets(itemDatabase()), d.name) : undefined), name: d.name, desc: d.desc, gold: d.gold, items: parsePresetLines(d.lines) });
            if (!made) { toastr.info('Give the preset a name first.', PRODUCT_NAME); return; }
            const db = itemDatabase();
            Object.assign(db, savePreset(db, made));
            memory.preset = '';
            memory.presetDraft = null;
            saveItemDatabase();
            redraw();
        }, { primary: true }));
        row.append(button('Cancel', () => { memory.preset = ''; memory.presetDraft = null; redraw(); }));
        form.append(row);
        return form;
    };

    if (memory.preset === 'new' && memory.presetDraft) grid.append(presetForm(null));
    for (const preset of presets) {
        if (memory.preset === preset.id && memory.presetDraft) { grid.append(presetForm(preset)); continue; }
        const card = el('div', 'snpc-idb-card');
        const head = el('div', 'snpc-idb-card-head');
        head.append(el('b', '', preset.name), el('span', 'snpc-idb-tag', tagFor(preset)));
        card.append(head);
        if (preset.desc) card.append(el('small', 'notes', preset.desc));
        const what = preset.items.map(i => `${i.ref}${i.qty > 1 ? ` x${i.qty}` : ''}`).join(', ');
        card.append(el('div', 'snpc-idb-card-items', `${what || 'No items'}${preset.gold ? `; ${preset.gold} gold` : ''}`));
        const row = el('div', 'snpc-idb-actions');
        row.append(button('Give to me', () => {
            const result = givePresetFor(playerName(), preset, 1);
            if (result) toastr.success(`${preset.name}: ${result.count} item${result.count === 1 ? '' : 's'} added.`, PRODUCT_NAME);
        }, { title: hasChat() ? `Gives ${preset.name} to ${playerName()} in this chat.` : NO_CHAT, disabled: !hasChat() }));
        row.append(button('Edit', () => {
            memory.preset = preset.id;
            memory.presetDraft = { name: preset.name, desc: preset.desc, gold: preset.gold ? String(preset.gold) : '', lines: presetLines(preset) };
            redraw();
        }));
        if (!preset.builtIn) {
            const edited = editsBuiltIn(preset.id);
            row.append(button(edited ? 'Undo my edit' : 'Delete', () => {
                if (!edited && !window.confirm(`Delete the preset ${preset.name}?`)) return;
                const db = itemDatabase();
                Object.assign(db, removePreset(db, preset.id));
                saveItemDatabase();
                redraw();
            }));
        }
        card.append(row);
        grid.append(card);
    }
}
