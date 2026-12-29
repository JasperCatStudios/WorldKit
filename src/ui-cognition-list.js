import { byCharacter, byHeading, peopleIn, shortNames } from './cognition-group-core.js';

/**
 * WorldKit Cognition: the list-and-detail layout every Cognition tab uses (fork). A short list on
 * the left, with search, sort and filters above it; the record picked shown whole on the right.
 * On a narrow screen the two stack, list first.
 *
 * A list can stand in groups (by character, by activity, by kind: cognition-group-core.js). Each group folds, and in a long list only the
 * first is open: the rows of a folded group are not made until it is opened or a search finds something in it.
 *
 * What is picked, typed, sorted and filtered is kept per tab and per person for as long as the
 * page is open, so a redraw (a reply read, an edit saved) leaves the reader where they were.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const views = new Map();

/** The kept choices of one list. */
function viewOf(id, sorts) {
    if (!views.has(id)) views.set(id, { sort: sorts[0]?.id || '', filters: {}, query: '', picked: '', only: '', folds: {}, scroll: 0 });
    const v = views.get(id);
    if (!v.sort) v.sort = sorts[0]?.id || '';
    return v;
}

/** Picks a record in a list before it is drawn, with nothing filtered away. `id` is the list's (its tab and person). */
export function pickInList(id, key) {
    Object.assign(viewOf(id, []), { picked: key, query: '', filters: {}, only: '', folds: {}, scroll: 0 });
}

/** Whether an item's search text holds every word typed. */
export function matchesQuery(text, query) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const hay = String(text || '').toLowerCase();
    return words.every(w => hay.includes(w));
}

/**
 * The items left after the filters, in the chosen order (no search: that hides rows in place).
 * @param {object[]} items
 * @param {{ sorts: object[], filters: object[], view: object }} o
 */
export function arrange(items, { sorts = [], filters = [], view }) {
    let list = items.filter(it => filters.every(f => {
        const v = view.filters[f.id] ?? '';
        return !v || f.test(it, v);
    }));
    const sort = sorts.find(s => s.id === view.sort) || sorts[0];
    if (sort) list = [...list].sort(sort.compare);
    return list;
}

/**
 * Draws a tab's list and its picked record into `body`.
 *
 * @param {HTMLElement} body
 * @param {object} o
 * @param {string} o.id which list (tab and person), for the kept choices
 * @param {{ key: string, title: string, badge?: string, badgeClass?: string, meta?: string, text?: string, dim?: boolean }[]} o.items
 * @param {{ id: string, label: string, compare: Function }[]} o.sorts
 * @param {{ id: string, label: string, options: [string, string][], test: Function }[]} o.filters
 *   the first option of each is "every", with the value ''
 *   An item with `onlyBy` is there in that grouping alone.
 * @param {(item: object) => HTMLElement} o.detail draws one item whole
 * @param {string} o.empty the words when there is nothing at all
 * @param {string} [o.placeholder] the search box's hint
 * @param {object} [o.groups] from listGroups: how the list stands in groups
 */
export function listDetail(body, { id, items, sorts = [], filters = [], detail, empty, placeholder = 'Search: a name, a place, a word…', groups = null }) {
    const every = items;
    const here = () => every.filter(it => !it.onlyBy || it.onlyBy === groups?.by());
    items = every.filter(it => !it.onlyBy);
    if (!items.length) { body.append(el('p', 'notes', empty)); return; }
    const view = viewOf(id, sorts);
    const split = el('div', 'snpc-cog-split');
    const side = el('aside', 'snpc-cog-list');
    const pane = el('section', 'snpc-cog-detail');
    pane.setAttribute('aria-live', 'polite');

    const controls = el('div', 'snpc-cog-list-controls');
    const search = el('input', 'text_pole');
    search.type = 'search';
    search.placeholder = placeholder;
    search.setAttribute('aria-label', 'Search this list');
    search.value = view.query;
    controls.append(search);
    const selects = el('div', 'snpc-cog-list-selects');
    const whom = groups ? peopleIn(items, groups.people, groups.nameOf) : [];
    if (view.only && !whom.some(p => p.id === view.only)) view.only = '';
    let person = null;
    if (groups) {
        selects.append(groups.picker(() => { view.folds = {}; drawList(); }, groups.kindOf ? undefined : 'One list, no groups'));
        if (whom.length) { person = groups.filter(whom, items.length, view.only, (id) => { view.only = id; view.folds = {}; drawList(); }); selects.append(person); }
    }
    if (sorts.length > 1) {
        const s = el('select', 'text_pole');
        s.setAttribute('aria-label', 'Sort');
        for (const o of sorts) s.append(new Option(o.label, o.id));
        s.value = view.sort;
        s.addEventListener('change', () => { view.sort = s.value; drawList(); });
        selects.append(s);
    }
    for (const f of filters) {
        const s = el('select', 'text_pole');
        s.setAttribute('aria-label', f.label);
        for (const [value, label] of f.options) {
            const n = value ? items.filter(it => f.test(it, value)).length : items.length;
            if (value && !n && view.filters[f.id] !== value) continue;
            s.append(new Option(`${label} (${n})`, value));
        }
        s.value = view.filters[f.id] ?? '';
        s.addEventListener('change', () => { view.filters[f.id] = s.value; drawList(); });
        selects.append(s);
    }
    if (selects.childNodes.length) controls.append(selects);
    const count = el('small', 'notes snpc-cog-list-count');
    controls.append(count);
    const list = el('div', 'snpc-cog-list-items');
    side.append(controls, list);

    let shown = [];
    let parts = [];
    let paneKey = null;
    const showDetail = () => {
        const it = shown.find(x => x.key === view.picked && x.visible) || shown.find(x => x.visible);
        for (const x of shown) {
            if (!x.node) continue;
            const on = x === it;
            x.node.classList.toggle('is-picked', on);
            x.node.setAttribute('aria-current', on ? 'true' : 'false');
        }
        // The same record stays as it is, so a form open on it is not lost while typing a search.
        if ((it?.key ?? '') === paneKey) return;
        paneKey = it?.key ?? '';
        pane.replaceChildren();
        if (!it) { pane.append(el('p', 'notes', 'Nothing matches. Clear the search or the filters.')); return; }
        try { pane.append(detail(it.item)); } catch (err) {
            console.error('[Worldkit] Cognition detail failed', err);
            pane.append(el('p', 'notes', 'This record could not be drawn.'));
        }
    };
    const makeRow = (x) => {
        const { item } = x;
        const b = el('button', `snpc-cog-list-item${item.dim ? ' is-dim' : ''}`);
        b.type = 'button';
        b.dataset.key = item.key;
        // A title longer than three lines is cut in the list; the whole of it shows on hover and on the right.
        b.title = item.title || '';
        b.setAttribute('role', 'listitem');
        const top = el('span', 'snpc-cog-list-top');
        top.append(el('span', 'snpc-cog-list-title', item.title || '(untitled)'));
        if (item.badge) top.append(el('span', `snpc-cog-badge ${item.badgeClass || ''}`.trim(), item.badge));
        b.append(top);
        if (item.meta) b.append(el('span', 'snpc-cog-list-meta', item.meta));
        b.addEventListener('click', () => { view.picked = item.key; showDetail(); });
        x.node = b;
        return b;
    };
    /** Brings one group in line with the search and with its fold, making its rows the first time they are to be seen. */
    const showGroup = (g) => {
        const found = g.rows.filter(x => x.visible).length;
        const open = !g.head || Boolean(view.query) || (view.folds[g.id] ?? g.open);
        if (g.head) {
            g.head.hidden = !found && (Boolean(view.query) || g.rows.length > 0);
            g.head.setAttribute('aria-expanded', String(open));
            g.head.querySelector('i').className = `fa-solid ${open ? 'fa-chevron-down' : 'fa-chevron-right'}`;
            g.head.querySelector('.snpc-cog-list-group-count').textContent = String(view.query ? found : g.count);
        }
        if (open && !g.box.childNodes.length) g.box.append(...g.rows.map(makeRow));
        for (const x of g.rows) if (x.node) x.node.hidden = !x.visible;
        g.box.hidden = !open;
        if (g.more) g.more.hidden = !open || Boolean(view.query);
    };
    const applyQuery = () => {
        let n = 0;
        const total = here().length;
        for (const x of shown) {
            x.visible = matchesQuery(x.hay ??= `${x.item.title} ${x.item.meta || ''} ${x.item.text || ''}`, view.query);
            if (x.visible) n += 1;
        }
        parts.forEach(showGroup);
        count.textContent = n === total ? `${n} in all` : `${n} of ${total} shown`;
    };
    /** The groups of what is left after the filters, in the chosen order; one with no title is a plain list. */
    const grouped = (left) => {
        const by = groups ? groups.by() : 'kind';
        const mine = groups && view.only ? left.filter(it => groups.people(it).includes(view.only)) : left;
        if (by === 'character') return byCharacter(mine, { people: groups.people, nameOf: groups.nameOf, only: view.only });
        if (by === 'activity') return byHeading(mine, groups.sceneOf);
        if (groups?.kindOf) return byHeading(mine, (it) => ({ key: groups.kindOf(it), title: groups.kindOf(it) }));
        return [{ id: '', title: '', items: mine }];
    };
    function drawList() {
        const made = grouped(arrange(here(), { sorts, filters, view }));
        const total = made.reduce((n, g) => n + g.items.length, 0);
        const nodes = [];
        shown = [];
        parts = made.map((g, i) => {
            const rows = g.items.map(item => ({ key: item.key, item, node: null, visible: true }));
            shown.push(...rows);
            const box = el('div', 'snpc-cog-list-group-items');
            box.setAttribute('role', 'list');
            const part = { id: g.id, rows, box, count: g.count, head: null, more: null, open: total <= 40 || i === 0 || rows.some(x => x.key === view.picked) };
            if (g.title) {
                const head = el('button', 'snpc-cog-list-group');
                head.type = 'button';
                const caret = el('i', '');
                caret.setAttribute('aria-hidden', 'true');
                head.append(caret, el('span', 'snpc-cog-list-group-title', g.title), el('span', 'snpc-cog-list-group-count', String(g.count)));
                head.addEventListener('click', () => { if (view.query) return; view.folds[g.id] = !(view.folds[g.id] ?? part.open); showGroup(part); });
                part.head = head;
                nodes.push(head);
            }
            nodes.push(box);
            if (g.also) {
                const more = el('button', 'snpc-cog-list-also', `${rows.length ? `${g.also.count} more` : g.also.count === 1 ? '1 entry' : `${g.also.count} entries`} with ${g.title}, under ${shortNames(g.also.under)}`);
                more.type = 'button';
                more.title = `Show everything about ${g.title}`;
                more.addEventListener('click', () => { view.only = g.id; view.folds = {}; if (person) person.value = g.id; list.scrollTop = 0; drawList(); });
                part.more = more;
                nodes.push(more);
            }
            return part;
        });
        list.replaceChildren(...nodes);
        applyQuery();
        showDetail();
    }
    search.addEventListener('input', () => { view.query = search.value; applyQuery(); showDetail(); });
    drawList();
    split.append(side, pane);
    body.append(split);
    // The list scrolls by itself, and a redraw (a delete, a pin, a reply read) makes a new one:
    // put it back where it was once it is on the page, instead of at the top.
    list.addEventListener('scroll', () => { view.scroll = list.scrollTop; }, { passive: true });
    if (view.scroll) {
        const put = () => { if (list.isConnected && !list.scrollTop) list.scrollTop = view.scroll; };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(put); else setTimeout(put, 0);
    }
}
