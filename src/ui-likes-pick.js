import { LIST_MAX, cleanName, isItemKind, itemNamed, pickOptions, searchOptions, categoryFor } from './likes-pick-core.js';
import { likeSources, addItemToDatabase } from './likes-sources.js';
import { normKey } from './likes-core.js';

/**
 * The searchable list of the Likes tab (fork): press the box to see what there is, type to narrow it down, choose with the mouse, a
 * finger or the arrow keys and Enter. What there is comes from the Item Database (or, for activities, from the world) each time the
 * list opens. A name that is not there is never taken on as it is: the list offers to add it to the Item Database, in a small
 * form under the box, and only the item that was added is picked.
 *
 * The list lies over the page in the browser's top layer, so no window or scrolling part of the menu can cut it off.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

let ids = 0;

const PLURAL = { tea: 'teas', food: 'foods', gift: 'gifts', meal: 'dishes or foods', activity: 'activities' };

/** What the list says when there is nothing to choose from. */
function emptyText(kind) {
    return isItemKind(kind)
        ? `There are no ${PLURAL[kind]} in the item database yet. Type a name to search all its items, or to add a new one.`
        : 'There are no activities to pick. They come from the Activities module: check that it has loaded, under Modules.';
}

/**
 * @param {{ kind: 'tea'|'food'|'gift'|'meal'|'activity', label: string, placeholder: string, picked: () => string[], onPick: (name: string) => void }} o
 *   picked: what is chosen already (shown with a tick); onPick is only ever given a name that is in the database or the world
 * @returns {{ element: HTMLElement, offer: (name: string, desc?: string, onAdded?: (name: string) => void) => void }}
 *   offer opens the "add it to the Item Database" form for a name
 */
export function likesPicker({ kind, label, placeholder, picked, onPick }) {
    const id = `snpc-likes-pick-${++ids}`;
    const wrap = el('div', 'snpc-likes-pick');
    const box = el('div', 'snpc-likes-pick-box');
    const input = el('input', 'text_pole');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = 60;
    input.placeholder = placeholder;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-label', label);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', id);
    const arrow = el('button', 'snpc-likes-pick-arrow');
    arrow.type = 'button';
    arrow.tabIndex = -1;
    arrow.setAttribute('aria-label', `Show the list: ${label}`);
    arrow.append(el('i', 'fa-solid fa-chevron-down'));
    const list = el('div', 'snpc-likes-pick-list');
    list.id = id;
    list.hidden = true;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label);
    box.append(input, arrow, list);
    const formHost = el('div');
    wrap.append(box, formHost);

    const topLayer = typeof list.showPopover === 'function';
    if (topLayer) list.setAttribute('popover', 'manual');

    let options = [];
    let rows = [];
    let active = -1;
    const isOpen = () => !list.hidden;

    /** Under the box, or over it when there is more room there; never past the edge of the screen or under a phone's keyboard. */
    const place = () => {
        if (!topLayer || !isOpen()) return;
        const r = box.getBoundingClientRect();
        const view = window.visualViewport;
        const top = view?.offsetTop || 0;
        const bottom = top + (view?.height || window.innerHeight);
        // Scrolled out of sight: the list does not hang about without its box.
        if (r.bottom < top || r.top > bottom) { close(); return; }
        const below = bottom - r.bottom - 8;
        const above = r.top - top - 8;
        const up = below < 180 && above > below;
        const width = Math.min(Math.max(r.width, 220), window.innerWidth - 16);
        Object.assign(list.style, {
            left: `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`, width: `${width}px`,
            maxHeight: `${Math.max(90, Math.min(320, up ? above : below))}px`,
            top: up ? 'auto' : `${r.bottom + 2}px`, bottom: up ? `${window.innerHeight - r.top + 2}px` : 'auto',
        });
    };
    const outside = (e) => { if (!wrap.isConnected || !box.contains(e.target)) close(); };
    const onScroll = (e) => { if (e.target !== list) place(); };
    const listen = (on) => {
        const f = on ? 'addEventListener' : 'removeEventListener';
        document[f]('pointerdown', outside, true);
        document[f]('focusin', outside, true);
        window[f]('scroll', onScroll, true);
        window[f]('resize', place);
        window.visualViewport?.[f]('resize', place);
    };
    function close() {
        if (!isOpen()) return;
        if (topLayer) { try { list.hidePopover(); } catch { /* gone from the page already */ } }
        list.hidden = true;
        active = -1;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        listen(false);
    }

    const mark = (scroll = true) => {
        rows.forEach((r, i) => { r.node.classList.toggle('is-active', i === active); });
        const now = rows[active]?.node;
        if (now) { input.setAttribute('aria-activedescendant', now.id); if (scroll) now.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
    };
    const addRow = (className, onChoose) => {
        const node = el('div', `snpc-likes-pick-row ${className}`);
        node.id = `${id}-${rows.length}`;
        node.setAttribute('role', 'option');
        node.setAttribute('aria-selected', 'false');
        // The box keeps the focus, so typing can go on.
        node.addEventListener('mousedown', (e) => e.preventDefault());
        node.addEventListener('click', onChoose);
        rows.push({ node, onChoose });
        list.append(node);
        return node;
    };

    const drawList = () => {
        const query = input.value.trim();
        const have = new Set(picked().map(normKey));
        const found = searchOptions(options, query);
        rows = [];
        list.replaceChildren();
        let group = null;
        for (const o of found) {
            if (!query && o.note && o.note !== group) { group = o.note; list.append(el('div', 'snpc-likes-pick-group', group)); }
            const is = have.has(normKey(o.name));
            const node = addRow(is ? 'is-picked' : '', () => choose(o));
            node.append(el('span', 'snpc-likes-pick-name', o.name));
            if (is) node.setAttribute('aria-selected', 'true');
            const note = is ? 'picked' : query || o.add ? [query ? o.note : '', o.add ? 'not in the database yet' : ''].filter(Boolean).join(', ') : '';
            if (note) node.append(el('small', '', note));
        }
        if (found.length >= LIST_MAX) list.append(el('div', 'snpc-likes-pick-note', `The first ${LIST_MAX} are shown. Type to find the rest.`));
        if (!found.length) list.append(el('div', 'snpc-likes-pick-note', query ? (isItemKind(kind) ? 'Nothing in the item database matches.' : 'No activity of this world matches.') : emptyText(kind)));
        const name = cleanName(query);
        // The whole database is asked, not what is on show: an item that is there but cannot be picked is no reason to add it again.
        if (isItemKind(kind) && normKey(name) && !options.some(o => normKey(o.name) === normKey(name)) && !itemNamed(likeSources().items, name)) {
            const node = addRow('is-add', () => { close(); offer(name); });
            node.append(el('i', 'fa-solid fa-plus'), el('span', 'snpc-likes-pick-name', `Add “${name}” to the item database...`));
        }
        active = query && rows.length ? 0 : -1;
        list.scrollTop = 0;
        mark(false);
    };
    const open = () => {
        if (isOpen()) return;
        options = pickOptions(kind, likeSources());
        list.hidden = false;
        if (topLayer) { try { list.showPopover(); } catch { /* not on the page */ } }
        input.setAttribute('aria-expanded', 'true');
        listen(true);
        drawList();
        place();
    };
    const choose = (o) => {
        if (picked().some(v => normKey(v) === normKey(o.name))) return;
        input.value = '';
        close();
        if (o.add) offer(o.name, o.desc); else onPick(o.name);
    };

    input.addEventListener('click', open);
    input.addEventListener('input', () => { if (isOpen()) { drawList(); place(); } else open(); });
    arrow.addEventListener('mousedown', (e) => e.preventDefault());
    arrow.addEventListener('click', () => { if (isOpen()) { close(); return; } open(); });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen()) { open(); if (active < 0 && rows.length) { active = 0; mark(); } return; }
            if (!rows.length) return;
            active = e.key === 'ArrowDown' ? (active + 1) % rows.length : (active <= 0 ? rows.length : active) - 1;
            mark();
        } else if (e.key === 'Enter') {
            if (e.isComposing) return;
            e.preventDefault();
            if (!isOpen()) open(); else rows[active]?.onChoose();
        } else if (e.key === 'Escape' && isOpen()) {
            // Closes the list, not the window it is in.
            e.preventDefault();
            e.stopPropagation();
            close();
        } else if (e.key === 'Tab') close();
    });

    /** "It is not in the item database. Add it?" */
    function offer(name, desc = '', onAdded = null) {
        const src = likeSources();
        const form = el('div', 'snpc-likes-add');
        form.setAttribute('role', 'group');
        form.setAttribute('aria-label', 'Add an item to the item database');
        form.append(el('div', 'snpc-likes-add-ask', `“${name}” is not in the item database. Add it?`));
        const field = (text, control) => { const l = el('label', 'snpc-likes-add-field'); l.append(el('span', '', text), control); form.append(l); return control; };
        const nameBox = field('Name', el('input', 'text_pole'));
        nameBox.type = 'text';
        nameBox.maxLength = 60;
        nameBox.value = name;
        const cat = field('Category', el('select', 'text_pole'));
        const fit = categoryFor(kind, src);
        const cats = [...new Set([fit, ...src.items.map(i => i.category)])].sort((a, b) => (b === fit) - (a === fit) || a.localeCompare(b));
        for (const c of cats) cat.append(new Option(c, c));
        cat.value = fit;
        const words = field('Description (optional)', el('input', 'text_pole'));
        words.type = 'text';
        words.maxLength = 400;
        words.value = desc;
        const say = el('small', 'notes');
        say.setAttribute('role', 'status');
        const yes = el('button', 'menu_button', 'Add and pick it');
        yes.type = 'button';
        const no = el('button', 'menu_button', 'Don\'t add it');
        no.type = 'button';
        const leave = () => {
            formHost.replaceChildren();
            input.value = '';
            // Back to the box for the next one; not on a phone, where that would bring up the keyboard.
            if (!window.matchMedia?.('(pointer: coarse)').matches) input.focus({ preventScroll: true });
        };
        const add = () => {
            const item = normKey(nameBox.value) ? addItemToDatabase({ name: cleanName(nameBox.value), category: cat.value, desc: words.value }) : null;
            if (!item) { say.textContent = 'Give it a name first.'; nameBox.focus(); return; }
            if (item.locked) { say.textContent = `${item.name} is in the database, but only an exam hands it out, so it cannot be picked.`; return; }
            leave();
            (onAdded || onPick)(item.name);
        };
        yes.addEventListener('click', add);
        no.addEventListener('click', leave);
        form.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing) { e.preventDefault(); add(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(); }
        });
        const row = el('div', 'snpc-likes-add-row');
        row.append(yes, no, say);
        form.append(row);
        formHost.replaceChildren(form);
        yes.focus({ preventScroll: true });
        form.scrollIntoView({ block: 'nearest' });
    }

    return { element: wrap, offer };
}
