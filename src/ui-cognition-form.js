import { Popup } from '../../../../popup.js';
import { castCharacters, currentPlayerId } from './cognition.js';
import { findPronouns } from './cognition-names-core.js';
import { AWARENESS, METHODS, TRUTHS, EVENT_KINDS, MEMORY_KINDS } from './cognition-store-core.js';
import { MEMORY_KIND_WORDS } from './cognition-sort-core.js';
import { AWARE_STATES, awarenessOf, peopleOfEvent } from './cognition-knowledge-core.js';
import { personPicker, peoplePicker, quotesEditor } from './ui-cognition-pick.js';

/**
 * WorldKit Cognition: the forms its records are edited in (fork), shared by the Cognition screen (ui-cognition.js) and the tracker
 * under a reply (ui-cognition-fix.js), so both ask for the same things and save them by the same rules.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

export const button = (label, onClick, { icon = '', title = '', danger = false } = {}) => {
    const b = el('button', `menu_button snpc-cog-btn${danger ? ' is-danger' : ''}`);
    b.type = 'button';
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (label) b.append(el('span', '', label));
    if (title) b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(); });
    return b;
};

const tagsToText = (tags) => (tags || []).join(', ');
const textToTags = (text) => String(text || '').split(',').map(t => t.trim()).filter(Boolean);

/**
 * What the pickers search: every character WorldKit knows and the player. Offered first, before
 * anything is typed: the player, this chat's cast, then anyone else who already has records here.
 */
export function pickSource(store, roster) {
    const first = [currentPlayerId(), ...castCharacters().map(c => c.id)];
    if (store) {
        for (const r of [...store.memories, ...store.knowledge]) first.push(r.holder);
        for (const r of [...store.relationships, ...store.moments]) first.push(r.from, r.to);
        for (const e of store.events) first.push(...(e.secret?.owners || []));
    }
    return { people: roster.people, first: [...new Set(first)].filter(id => roster.has(id)), nameOf: roster.nameOf };
}

/* ------------------------------------------------------------------ the form builder */

/**
 * A small form: fields of a few kinds, a Save and a Cancel. Text a person wrote is checked for
 * pronouns before it is saved; the first Save shows what was found, the second saves anyway.
 * Quotes are words said in the story, so they are left as written.
 *
 * Field kinds: text, textarea, number, select, check, tags, quotes, person, people. The last three
 * are pickers that search `people` (pickSource). A person field with `unlisted` also takes a name
 * typed for someone with no card. `own` builds a control of its own, whose value comes from its `value`.
 *
 * A person field with a `source` of its own offers those people. A field marked `more` goes under a fold. onSave may answer with a promise: the form closes once it is kept, and stays, with
 * what was typed, when it fails or answers false.
 */
export function buildForm(fields, values, { onSave, onCancel, saveLabel = 'Save', people = [] }) {
    const form = el('div', 'snpc-cog-form');
    const inputs = new Map();
    let fold = null;
    for (const f of fields) {
        // A picker holds its own search box and buttons, which a label would focus on every click.
        const wrap = el(['person', 'people', 'quotes', 'own'].includes(f.kind) ? 'div' : 'label', `snpc-cog-field snpc-cog-field-${f.kind}`);
        const v = values?.[f.key];
        let input;
        if (f.kind === 'own') {
            input = f.make(v);
        } else if (f.kind === 'quotes') {
            input = quotesEditor(people, v || []);
        } else if (f.kind === 'textarea') {
            input = el('textarea', 'text_pole');
            input.rows = f.rows || 2;
            input.value = v ?? '';
        } else if (f.kind === 'number') {
            input = el('input', 'text_pole');
            input.type = 'number';
            input.min = String(f.min ?? 0);
            input.max = String(f.max ?? 100);
            input.value = String(v ?? f.fallback ?? 50);
        } else if (f.kind === 'select') {
            input = el('select', 'text_pole');
            for (const [k, label] of f.options) input.append(new Option(label, k));
            input.value = v ?? f.options[0]?.[0] ?? '';
        } else if (f.kind === 'check') {
            input = el('input');
            input.type = 'checkbox';
            input.checked = Boolean(v);
        } else if (f.kind === 'person') {
            input = personPicker(f.source || people, v, { blank: f.blank || '(nobody)', allowUnlisted: Boolean(f.unlisted) });
        } else if (f.kind === 'people') {
            input = peoplePicker(people, v || []);
        } else {
            input = el('input', 'text_pole');
            input.type = 'text';
            input.value = f.kind === 'tags' ? tagsToText(v) : (v ?? '');
        }
        if (f.placeholder && 'placeholder' in input) input.placeholder = f.placeholder;
        const head = el('span', 'snpc-cog-field-label', f.label);
        if (f.hint) head.title = f.hint;
        if (f.kind === 'check') wrap.append(input, head);
        else wrap.append(head, input);
        if (f.hint && f.kind !== 'check') wrap.append(el('small', 'notes', f.hint));
        if (f.more && !fold) {
            fold = el('details', 'snpc-cog-more');
            fold.append(el('summary', '', 'More'));
            form.append(fold);
        }
        (f.more ? fold : form).append(wrap);
        inputs.set(f.key, { f, input });
    }

    const read = () => {
        const out = {};
        for (const [key, { f, input }] of inputs) {
            if (f.kind === 'number') out[key] = Number(input.value);
            else if (f.kind === 'check') out[key] = input.checked;
            else if (f.kind === 'tags') out[key] = textToTags(input.value);
            else if (['quotes', 'people', 'person', 'own'].includes(f.kind)) out[key] = input.value;
            else out[key] = input.value.trim();
        }
        return out;
    };

    const warn = el('div', 'snpc-cog-warn');
    warn.hidden = true;
    let warned = '';
    const bar = el('div', 'snpc-cog-formbar');
    const save = button(saveLabel, () => {
        const data = read();
        const words = [];
        for (const [key, { f }] of inputs) {
            if (!['text', 'textarea', 'tags'].includes(f.kind) || f.noPronounCheck) continue;
            const text = Array.isArray(data[key]) ? data[key].join(', ') : data[key];
            for (const w of findPronouns(text)) if (!words.includes(w)) words.push(w);
        }
        const sig = words.join(',');
        if (words.length && warned !== sig) {
            warned = sig;
            warn.hidden = false;
            warn.textContent = `These words read like pronouns: ${words.join(', ')}. Cognition keeps names in place of he, she and they, so the model never mixes people up. `
                + 'Write the names in, or press Save anyway.';
            save.querySelector('span').textContent = 'Save anyway';
            return;
        }
        const failed = (err) => { warn.hidden = false; warn.textContent = String(err?.message || err); };
        try {
            const done = onSave(data);
            // A saved form closes: an open form is kept through a redraw, so it would stay over the list.
            if (typeof done?.then !== 'function') { onCancel?.(); return; }
            save.disabled = true;
            done.then((kept) => { if (kept !== false) onCancel?.(); }, failed).finally(() => { save.disabled = false; });
        } catch (err) { failed(err); }
    }, { icon: 'fa-check' });
    bar.append(save);
    if (onCancel) bar.append(button('Cancel', onCancel, { icon: 'fa-xmark' }));
    form.append(warn, bar);
    return form;
}

/** Shows `form` in place of `row` until it is saved or cancelled. */
export function swapIn(row, makeForm) {
    const host = el('div', 'snpc-cog-editing');
    const back = () => host.replaceWith(row);
    host.append(makeForm(back));
    row.replaceWith(host);
}

/* ------------------------------------------------------------------ what each record asks for */

export const MEMORY_FIELDS = [
    { key: 'title', kind: 'text', label: 'Title', placeholder: 'Jeralt finds Byleth by the river' },
    { key: 'type', kind: 'select', label: 'Kind', options: [...MEMORY_KINDS, 'scene', 'understanding'].map(k => [k, `${MEMORY_KIND_WORDS[k][0]}: ${MEMORY_KIND_WORDS[k][1]}`]) },
    { key: 'summary', kind: 'textarea', label: 'Summary', hint: 'One or two sentences, from the holder\'s side, with names.' },
    { key: 'narrative', kind: 'textarea', label: 'Full account', rows: 3, hint: 'Optional: what happened in more detail, from the holder\'s side, in the third person and with names. The exact words said go under Words said.' },
    { key: 'quotes', kind: 'quotes', label: 'Words said', hint: 'Pick who said it, then the words, kept as said. Someone with no card can be typed in by name.' },
    { key: 'impact', kind: 'text', label: 'Still affects them', hint: 'How it changes them now.' },
    { key: 'cause', kind: 'text', label: 'What led to it' },
    { key: 'result', kind: 'text', label: 'What came of it' },
    { key: 'importance', kind: 'number', label: 'Importance (0 to 100)' },
    { key: 'emotional_intensity', kind: 'number', label: 'Feeling (0 to 100)', fallback: 30 },
    { key: 'emotions', kind: 'tags', label: 'Emotions', placeholder: 'relief, fear' },
    { key: 'triggers', kind: 'tags', label: 'Brought back by', placeholder: 'river, the old sword', hint: 'Words that bring the memory back when the story mentions them. With vectors on, they only lift a memory that is already close in meaning.' },
    { key: 'place', kind: 'text', label: 'Place' },
    { key: 'date', kind: 'text', label: 'Story date', hint: 'When it happened in the story.' },
    { key: 'pinned', kind: 'check', label: 'Always keep (never trimmed)' },
];

const options = (list, words = {}) => list.map(v => [v, words[v] || v]);

export const EVENT_FIELDS = [
    { key: 'summary', kind: 'textarea', label: 'What happened', hint: 'With names: "Jeralt left the Church of Seiros after Byleth was born."' },
    { key: 'kind', kind: 'select', label: 'Kind', options: options(EVENT_KINDS, { event: 'Something that happened', claim: 'Something someone said', background: 'Background', activity: 'An activity' }) },
    { key: 'truth', kind: 'select', label: 'True?', options: options(TRUTHS, { true: 'True', false: 'False (a lie or a mistake)', unknown: 'Unknown' }) },
    { key: 'by', kind: 'person', unlisted: true, label: 'Said by', blank: '(not something someone said)', hint: 'For something someone said: who said it. The others under Who took part heard it. Someone with no card can be typed in by name.' },
    { key: 'narrative', kind: 'textarea', label: 'More detail', rows: 3 },
    { key: 'quotes', kind: 'quotes', label: 'Words said', hint: 'Pick who said it, then the words, kept as said.' },
    { key: 'participants', kind: 'people', label: 'Who took part', hint: 'Type part of a name or an alias and pick. This chat\'s cast is offered first.' },
    { key: 'place', kind: 'text', label: 'Place' },
    { key: 'date', kind: 'text', label: 'Story date', hint: 'When it happened in the story.' },
];

export const SECRET_FIELDS = [
    ...EVENT_FIELDS,
    { key: 'owners', kind: 'people', label: 'Whose secret', hint: 'The people who keep it hidden. Anyone else who knows shows under Knowledge.' },
];

export const KNOWLEDGE_FIELDS = [
    { key: 'awareness', kind: 'select', label: 'How much they know', options: options(AWARENESS, { full: 'All of it', partial: 'Part of it', suspicion: 'A suspicion', rumor: 'A rumour' }) },
    { key: 'method', kind: 'select', label: 'How they know', options: options(METHODS, { participant: 'Was there, took part', witness: 'Saw it', told: 'Was told', inference: 'Worked it out', document: 'Read it', rumor: 'Heard a rumour', background: 'Background (always knew)', creator: 'Set by the author' }) },
    { key: 'source_char', kind: 'person', unlisted: true, label: 'Told by', blank: '(nobody in particular)', hint: 'Someone with no card can be typed in by name.' },
    { key: 'believed_version', kind: 'textarea', label: 'What they believe, if different', hint: 'Leave empty when they believe what happened.' },
    { key: 'confidence', kind: 'number', label: 'How sure (0 to 100)', fallback: 80 },
    { key: 'explanation', kind: 'text', label: 'Note' },
];

export const SIDE_FIELDS = [
    { key: 'status', kind: 'text', label: 'Status', placeholder: 'Protective father', hint: 'A few words for where this side stands.' },
    { key: 'stance_tags', kind: 'tags', label: 'Feelings', placeholder: 'fond, guarded' },
    { key: 'summary', kind: 'textarea', label: 'In a sentence or two', hint: 'With names, from this side.' },
    { key: 'warmth', kind: 'number', label: 'Warmth, -100 to 100', min: -100, max: 100, fallback: 0, hint: 'How warm this side feels: -100 hostile, 0 neutral, 100 devoted. It places them on the orbit of who is close.' },
    { key: 'moment', kind: 'textarea', label: 'Keep as a moment (optional)', hint: 'What happened that changed it. Kept in this side\'s history.' },
];

/* ------------------------------------------------------------------ who knew */

/**
 * Who knew of one event: a row per person it touches, each with how they stand to it (took part and knows, was there but did not
 * know, saw part, was told, does not know), and a row to add someone. Each change goes to setEventAwareness.
 * @returns {{ nodes: HTMLElement[], changes: () => { id: string, state: string, part: string, from: string }[] }}
 */
export function whoKnewRows(ev, { store, roster, people }) {
    const rows = [];
    const list = el('div');
    const addRow = (id, stand = null) => {
        if (!id || rows.some(r => r.id === id)) return;
        const now = stand || awarenessOf(store, ev, id);
        const line = el('div', 'snpc-cog-bar');
        const pick = el('select', 'text_pole');
        pick.setAttribute('aria-label', `What ${roster.nameOf(id) || 'this person'} knew of it`);
        for (const st of AWARE_STATES) pick.append(new Option(st.label, st.id));
        pick.value = now.state;
        const part = el('input', 'text_pole');
        part.placeholder = 'Which part';
        part.value = now.part;
        const from = el('select', 'text_pole');
        from.append(new Option('(told by nobody in particular)', ''));
        for (const p of people?.people || []) if (p.id !== id) from.append(new Option(`told by ${p.name}`, p.id));
        from.value = now.from;
        const show = () => { part.style.display = pick.value === 'saw_part' ? '' : 'none'; from.style.display = pick.value === 'told' ? '' : 'none'; };
        pick.addEventListener('change', show);
        show();
        line.append(el('span', 'snpc-cog-field-label', roster.nameOf(id) || id), pick, part, from);
        list.append(line);
        rows.push({ id, start: now, pick, part, from });
    };
    // A persona card that is the player is listed once, as the player.
    const canon = roster.canon || ((x) => x);
    const merged = [...(roster.merged || [])].reduce((m, [card, to]) => m.set(to, [...(m.get(to) || []), card]), new Map());
    const standOf = (id) => {
        const own = awarenessOf(store, ev, id);
        if (own.state !== 'none') return own;
        for (const card of merged.get(id) || []) { const a = awarenessOf(store, ev, card); if (a.state !== 'none') return a; }
        return own;
    };
    for (const id of [...new Set(peopleOfEvent(store, ev).map(canon))]) addRow(id, standOf(id));
    const more = el('select', 'text_pole');
    more.setAttribute('aria-label', 'Add someone');
    more.append(new Option('Add someone…', ''));
    for (const p of people?.people || []) more.append(new Option(p.name, p.id));
    more.addEventListener('change', () => { addRow(more.value); more.value = ''; });
    return {
        nodes: [list, more],
        changes: () => rows.map(r => ({ id: r.id, state: r.pick.value, part: r.part.value.trim(), from: r.from.value }))
            .filter((c, i) => c.state !== rows[i].start.state || c.part !== rows[i].start.part || c.from !== rows[i].start.from),
    };
}

/**
 * Someone who did not know of an event has no true memory of it: asks whether theirs go too.
 * @returns {Promise<boolean>} whether to delete them; false when there are none
 */
export async function askDropMemories(ev, changes, { store, roster }) {
    const canon = roster.canon || ((x) => x);
    const lost = changes.filter(c => c.state === 'unaware' || c.state === 'none')
        .flatMap(c => store.memories.filter(m => canon(m.holder) === c.id && m.event_id === ev.id));
    if (!lost.length) return false;
    return Boolean(await Popup.show.confirm(
        `Also delete ${lost.length} ${lost.length === 1 ? 'memory' : 'memories'} of it?`,
        `${[...new Set(lost.map(m => roster.nameOf(m.holder)))].join(', ')} did not know it happened, so a memory of it is wrong. Cancel keeps the memories and still saves who knew.`,
    ));
}
