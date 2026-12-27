import { matchPeople, exactPerson, unlistedValue, isUnlisted } from './cognition-pick-core.js';

/**
 * WorldKit Cognition: the pickers for people (fork). With hundreds of characters a list of
 * checkboxes is no use, so each picker is a search box: type part of a name or an alias and pick
 * from the best few. What is picked shows as a chip with a remove button. The chat's cast comes
 * first, so the usual picks are one click away before anything is typed.
 *
 * A single picker (who said it, who told them) can also take a name typed for someone with no
 * card: it is kept as an unlisted name and shown as typed, so a passing ferryman need not have a
 * card, and a real character is never kept as a misspelled name.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * @typedef {{ people: { id: string, name: string, aliases?: object[], player?: boolean }[], first?: string[], nameOf: (id: string) => string }} PickSource
 *   people: everyone a picker can offer (every character WorldKit knows and the player).
 *   first: the chat's cast, offered before anything is typed and ahead of the rest.
 */

const label = (p) => (p.player ? `${p.name} (you)` : p.name);

/** The search box and its list of matches. onPick(id) is called with the chosen ID, or an unlisted value. */
function searchBox(source, { exclude = () => [], onPick, allowUnlisted = false, placeholder = 'Type a name…' }) {
    const wrap = el('div', 'snpc-cog-search');
    const input = el('input', 'text_pole');
    input.type = 'search';
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    const list = el('div', 'snpc-cog-search-list');
    list.hidden = true;
    list.setAttribute('role', 'listbox');
    let active = -1;
    let items = [];

    const choose = (value) => {
        if (!value) return;
        onPick(value);
        input.value = '';
        close();
        input.focus();
    };
    const close = () => { list.hidden = true; active = -1; };
    const mark = () => items.forEach((it, i) => it.node.classList.toggle('is-active', i === active));
    const draw = () => {
        list.replaceChildren();
        const q = input.value.trim();
        const found = matchPeople(source.people, q, { first: source.first || [], exclude: exclude(), limit: q ? 12 : 8 });
        items = found.map(p => ({ value: p.id, text: label(p), note: p.via ? `also called ${p.via}` : '' }));
        if (allowUnlisted && q && !exactPerson(source.people, q)) {
            items.push({ value: unlistedValue(q), text: `“${q}”`, note: 'someone with no card (an unlisted name)' });
        }
        if (!items.length) {
            list.append(el('div', 'snpc-cog-search-none notes', q ? 'Nobody by that name.' : 'Type a name to search.'));
        }
        for (const it of items) {
            const row = el('div', 'snpc-cog-search-item');
            row.setAttribute('role', 'option');
            row.append(el('span', '', it.text));
            if (it.note) row.append(el('small', 'notes', ` ${it.note}`));
            row.addEventListener('mousedown', (e) => { e.preventDefault(); choose(it.value); });
            it.node = row;
            list.append(row);
        }
        active = items.length ? 0 : -1;
        mark();
        list.hidden = false;
    };
    input.addEventListener('focus', draw);
    input.addEventListener('input', draw);
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (list.hidden) draw();
            if (!items.length) return;
            active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
            mark();
            items[active].node.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (!list.hidden && items[active]) choose(items[active].value);
        } else if (e.key === 'Escape') {
            close();
        }
    });
    wrap.append(input, list);
    return { wrap, input };
}

function chip(text, onRemove, { unlisted = false } = {}) {
    const c = el('span', `snpc-cog-chip${unlisted ? ' is-unlisted' : ''}`);
    c.append(el('span', '', text));
    const x = el('button', 'snpc-cog-chip-x fa-solid fa-xmark');
    x.type = 'button';
    x.title = `Remove ${text}`;
    x.addEventListener('click', (e) => { e.preventDefault(); onRemove(); });
    c.append(x);
    return c;
}

const shownName = (source, v) => {
    const name = source.nameOf(v) || v;
    const p = source.people.find(x => x.id === v);
    return p ? label(p) : name;
};

/**
 * Many people: chips and a search box. el.value is the chosen IDs.
 * @param {PickSource} source
 * @param {string[]} value
 */
export function peoplePicker(source, value = [], { placeholder = 'Add someone: type a name…', onChange = null } = {}) {
    const box = el('div', 'snpc-cog-picker is-many');
    const chips = el('div', 'snpc-cog-chips');
    let chosen = [...new Set(value || [])];
    const draw = () => {
        chips.replaceChildren(...chosen.map(id => chip(shownName(source, id), () => { chosen = chosen.filter(x => x !== id); draw(); onChange?.([...chosen]); }, { unlisted: isUnlisted(id) })));
        chips.hidden = !chosen.length;
    };
    const { wrap } = searchBox(source, {
        placeholder,
        exclude: () => chosen,
        onPick: (id) => { if (!chosen.includes(id)) chosen.push(id); draw(); onChange?.([...chosen]); },
    });
    box.append(chips, wrap);
    draw();
    Object.defineProperty(box, 'value', { get: () => [...chosen] });
    return box;
}

/**
 * One person, or nobody: a chip once chosen, else a search box. With allowUnlisted a typed name
 * for someone with no card can be kept. el.value is the ID, the unlisted value, or ''.
 * @param {PickSource} source
 * @param {string} value
 */
export function personPicker(source, value = '', { allowUnlisted = false, blank = '(nobody)', placeholder = 'Type a name…', onChange = null, required = false } = {}) {
    const box = el('div', 'snpc-cog-picker is-one');
    let chosen = value || '';
    const slot = el('div', 'snpc-cog-chips');
    const { wrap, input } = searchBox(source, {
        placeholder, allowUnlisted,
        exclude: () => (chosen ? [chosen] : []),
        onPick: (id) => { chosen = id; draw(); onChange?.(id); },
    });
    const draw = () => {
        // A picker that must always name someone (whose mind is shown) swaps by searching, not by emptying.
        const remove = required ? null : () => { chosen = ''; draw(); onChange?.(''); setTimeout(() => input.focus(), 0); };
        slot.replaceChildren(chosen
            ? (remove ? chip(shownName(source, chosen), remove, { unlisted: isUnlisted(chosen) }) : el('span', 'snpc-cog-chip is-fixed', shownName(source, chosen)))
            : el('span', 'notes snpc-cog-chip-none', blank));
        wrap.hidden = Boolean(chosen) && !required;
    };
    box.append(slot, wrap);
    draw();
    Object.defineProperty(box, 'value', { get: () => chosen });
    return box;
}

/**
 * Quotes: one row per line said, each with who said it (picked, or a name typed for someone with
 * no card) and the words. Speakers are kept as names, as the story says them. el.value is the
 * quotes ({ speaker, text }), empty rows left out.
 * @param {PickSource} source
 * @param {{ speaker: string, text: string }[]} value
 */
export function quotesEditor(source, value = [], { max = 4 } = {}) {
    const box = el('div', 'snpc-cog-quotes');
    const rows = el('div', 'snpc-cog-quote-rows');
    const all = [];
    const toValue = (name) => {
        const p = exactPerson(source.people, name);
        return p ? p.id : name ? unlistedValue(name) : '';
    };
    const add = (q = { speaker: '', text: '' }) => {
        const row = el('div', 'snpc-cog-quote-row');
        const who = personPicker(source, toValue(q.speaker), { allowUnlisted: true, blank: '(nobody named)', placeholder: 'Who said it…' });
        const text = el('textarea', 'text_pole');
        text.rows = 2;
        text.placeholder = 'The words, as said';
        text.value = q.text || '';
        const x = el('button', 'menu_button snpc-cog-btn fa-solid fa-trash');
        x.type = 'button';
        x.title = 'Remove this line';
        const entry = { who, text };
        x.addEventListener('click', (e) => { e.preventDefault(); all.splice(all.indexOf(entry), 1); row.remove(); more.hidden = all.length >= max; });
        row.append(who, text, x);
        rows.append(row);
        all.push(entry);
        more.hidden = all.length >= max;
    };
    const more = el('button', 'menu_button snpc-cog-btn');
    more.type = 'button';
    more.append(el('i', 'fa-solid fa-plus'), el('span', '', 'Add a line said'));
    more.addEventListener('click', (e) => { e.preventDefault(); add(); });
    box.append(rows, more);
    for (const q of value || []) add(q);
    Object.defineProperty(box, 'value', {
        get: () => all.map(({ who, text }) => ({ speaker: source.nameOf(who.value) || '', text: text.value.trim() })).filter(q => q.text),
    });
    return box;
}
