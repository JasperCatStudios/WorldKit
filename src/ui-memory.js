import { redrawWhenIdle } from './ui-edit-guard.js';
import { eventSource } from '../../../../events.js';
import { Popup } from '../../../../popup.js';
import { buildSettingToggle, buildSettingSelect, buildSettingNumber } from './ui-shared.js';
import {
    memorySettings, saveMemorySettings, memoryStore, editMemoryPerson, addMemoryByHand, editMemoryEntry,
    removeMemoryEntry, forgetMemoryPerson, importFromBonds, pullLatest, currentMemoryInjection,
    redrawAllMemorySections, MEMORY_CHANGED_EVENT, exportMemoryFile, importMemoryFile,
} from './memory.js';
import {
    MEMORY_DEFAULTS, MEMORY_TIMINGS, MEMORY_INJECT_POSITIONS, MEMORY_INJECT_ROLES, MEMORY_INJECT_TRIGGERS,
    MEMORY_SOURCES, FREEFORM_TYPE,
} from './memory-core.js';
import { DEFAULT_MILESTONES, missingMilestoneDefaults, newId } from './bonds-core.js';
import { PRODUCT_NAME } from './constants.js';
import { registerModulePane } from './module-panes.js';
import { getActiveCharacters } from './characters.js';

/**
 * The Memory tab (fork): the module's switches, the memories of the open chat, the milestone
 * list it shares its vocabulary with the Bond Tracker on, and how memories reach the story.
 * It borrows the Bonds tab's look (bonds.css), which is always loaded.
 */

let currentView = null;
let listening = false;
let localEditAt = 0;
const expanded = new Set();
let filter = '';
let focusOn = '';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, icon, title, onClick) => {
    const b = el('button', 'menu_button snpc-bond-btn');
    b.type = 'button';
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (label) b.append(el('span', '', label));
    if (title) b.title = title;
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(e); });
    return b;
};

const iconButton = (icon, title, onClick, extra = '') => {
    const b = el('div', `menu_button menu_button_icon snpc-bond-icon fa-solid ${icon} ${extra}`.trim());
    b.title = title;
    b.tabIndex = 0;
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(e); });
    return b;
};

function input(type, value, onCommit, { placeholder = '', min, max } = {}) {
    const i = el('input', 'text_pole');
    i.type = type;
    i.value = value ?? '';
    if (placeholder) i.placeholder = placeholder;
    if (min !== undefined) i.min = String(min);
    if (max !== undefined) i.max = String(max);
    i.addEventListener('change', () => onCommit(type === 'number' ? Number(i.value) : i.value));
    return i;
}

function select(table, value, onChange) {
    const s = el('select', 'text_pole');
    for (const [k, v] of Object.entries(table)) s.append(new Option(v, k));
    s.value = value;
    s.addEventListener('change', () => onChange(s.value));
    return s;
}

function card(label, control, help) {
    const wrap = el('div', 'sillynpc-setting');
    const row = el('div', 'sillynpc-setting-row');
    row.append(el('label', 'sillynpc-setting-label', label), control);
    wrap.append(row);
    if (help) wrap.append(el('small', 'notes', help));
    return wrap;
}

function chip(label, on, title, onToggle) {
    const b = el('button', `snpc-bond-chip${on ? ' is-on' : ''}`);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-pressed', String(on));
    b.append(el('i', `fa-solid ${on ? 'fa-check' : 'fa-xmark'}`), el('span', '', label));
    b.addEventListener('click', (e) => { e.preventDefault(); onToggle(!on); });
    return b;
}

const STORE = { get: () => memorySettings(), save: () => saveMemorySettings(), defaults: MEMORY_DEFAULTS };
function namespaced(node) {
    if (node?.dataset?.setting) node.dataset.setting = `memory.${node.dataset.setting}`;
    return node;
}

function updateSettings(change, redraw) {
    const s = memorySettings();
    change(s);
    saveMemorySettings();
    redrawAllMemorySections();
    if (redraw) redraw();
}

function section(view, title, render, open = false) {
    const det = el('details', 'snpc-bond-fold');
    det.open = open;
    det.append(el('summary', 'snpc-bond-fold-summary', title));
    render(det);
    view.append(det);
}

/* ---- the tab ------------------------------------------------------------------------- */

/** How a view was drawn: as a pane of the Modules tab (with its switch in the pane's head) or on its own. */
const paneCtx = new WeakMap();

/** Memory's pane in the Modules tab: the master switch sits in the pane's head, like Combat's. */
export function renderMemoryPane(pane, ctx = {}) {
    paneCtx.set(pane, ctx);
    const { head, makeSwitch } = ctx;
    if (head && typeof makeSwitch === 'function') {
        head.append(makeSwitch(memorySettings().enabled, (on) => {
            memorySettings().enabled = on;
            saveMemorySettings();
            redrawAllMemorySections();
            const body = pane.querySelector(':scope > .snpc-memory-body');
            if (body) renderMemoryView(body);
        }));
    }
    const body = el('div', 'snpc-memory-body');
    pane.append(body);
    paneCtx.set(body, { inPane: true });
    renderMemoryView(body);
}

registerModulePane('memory', renderMemoryPane);

export function renderMemoryView(view) {
    if (!view) return;
    const inPane = Boolean(paneCtx.get(view)?.inPane);
    if (view.isConnected || !currentView?.isConnected) currentView = view;
    if (!listening) {
        listening = true;
        eventSource.on(MEMORY_CHANGED_EVENT, () => {
            if (Date.now() - localEditAt < 800) return;
            if (currentView?.isConnected) redrawWhenIdle(currentView, () => renderMemoryView(currentView));
        });
    }
    const scroll = view.closest('.sillynpc-tab-panel')?.scrollTop ?? 0;
    view.replaceChildren();
    view.classList.add('snpc-bonds', 'snpc-memory');
    const rerender = () => renderMemoryView(view);

    if (!inPane) view.append(el('h3', 'sillynpc-section-title', 'Memory'));
    view.append(el('p', 'notes sillynpc-tab-intro',
        'What each character remembers about their time with you: the milestones the Bond Tracker records (a first meeting, a first kiss, '
        + 'a betrayal) and any other moment worth keeping. Memories are kept per chat. The Memory connection reads each reply, or any message '
        + 'you pick with the brain button in its toolbar, and the memories that fit the scene are sent to the story.'));

    renderGeneral(view, rerender, inPane);
    if (!memorySettings().enabled) {
        view.append(el('p', 'notes snpc-bond-off', 'Memory is off: nothing is read or sent to the story. Memories already kept stay.'));
    }
    section(view, 'Memories In This Chat', (d) => renderPeople(d, rerender), true);
    section(view, 'Milestones', (d) => renderMilestones(d, rerender));
    section(view, 'In The Story Prompt', (d) => renderInjection(d, rerender));

    const panel = view.closest('.sillynpc-tab-panel');
    if (panel) panel.scrollTop = scroll;
}

function renderGeneral(view, rerender, inPane = false) {
    // In the Modules tab the switch at the top of the pane is the master switch.
    if (!inPane) view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'enabled', label: 'Keep Memories',
        help: 'The master switch. Off: no requests and nothing in the story prompt. Pick the connection in Connections, under Memory.',
        onChange: () => { redrawAllMemorySections(); rerender(); },
    })));
    view.append(namespaced(buildSettingSelect({
        store: STORE, key: 'timing', label: 'When Memories Are Read',
        help: 'After Every Reply: the Memory connection reads each new reply. Only When I Ask: nothing happens on its own; '
            + 'use the brain button on a message, or Pull From The Newest Reply below.',
        options: Object.entries(MEMORY_TIMINGS).map(([value, label]) => ({ value, label })),
        onChange: rerender,
    })));
    view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'pullButton', label: 'Brain Button On Messages',
        help: 'A button in every message\'s toolbar, yours included, that asks the Memory connection to pull memories from that message.',
        onChange: () => redrawAllMemorySections(),
    })));
    view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'showSection', label: 'Show Memories Under Messages',
        help: 'A short list under each message of what was remembered from it.',
        onChange: () => redrawAllMemorySections(),
    })));
    view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'freeform', label: 'Remember Other Moments Too',
        help: 'On: anything worth remembering is kept, not only the milestones listed below. Off: milestones only, like the Bond Tracker.',
    })));
    view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'addKnown', label: 'Start Memories For Known Characters',
        help: 'A character Worldkit knows (a card, or someone in the scene) gets their first memory without being added by hand. '
            + 'Names the model makes up are never added.',
    })));
    view.append(namespaced(buildSettingNumber({ store: STORE, key: 'maxPerRead', label: 'Most Memories Per Message', suffix: 'memories' })));
    view.append(namespaced(buildSettingNumber({ store: STORE, key: 'maxTokens', label: 'Reply Budget', suffix: 'tokens', help: 'The reply is a small JSON object; 800 is plenty.' })));
    view.append(namespaced(buildSettingNumber({
        store: STORE, key: 'contextMessages', label: 'Earlier Messages Read', suffix: 'messages', advanced: true,
        help: 'How many messages before the one being read the reader is shown, for context.',
    })));

    const actions = el('div', 'snpc-bond-actions');
    actions.append(
        button('Pull From The Newest Reply', 'fa-brain', 'Ask the Memory connection to read the newest reply now', async () => {
            if (!memorySettings().enabled) { toastr.info('Turn Keep Memories on first.', PRODUCT_NAME); return; }
            await pullLatest();
        }),
        button('Bring Over Bond Milestones', 'fa-file-import', 'Copy the Bond Tracker milestones of this chat into its memories. The bonds stay as they are.', () => {
            try {
                const { people, memories } = importFromBonds();
                if (memories) toastr.success(`${memories} milestones brought over${people ? ` for ${people} new people` : ''}.`, PRODUCT_NAME);
                else toastr.info('There are no Bond milestones in this chat that are not here already.', PRODUCT_NAME);
                rerender();
            } catch (err) {
                toastr.error(String(err?.message || err), PRODUCT_NAME);
            }
        }),
    );
    const wrap = card('Actions', actions, '');
    wrap.dataset.setting = 'memory.actions';
    view.append(wrap);

    // Each chat keeps its own memories, per character. A file carries them to another chat.
    const files = el('div', 'snpc-bond-actions');
    files.append(
        button('Export Memories', 'fa-file-export', "Save everyone's memories in this chat to a file", () => exportNow(null)),
        button('Import Memories', 'fa-file-import', 'Add the memories in a file to this chat. Ones already here are skipped.', () => importNow(null, rerender)),
    );
    const filesWrap = card('Between Chats', files,
        'Each chat keeps its own memories for each character. Export saves them to a file; Import adds a file\'s memories to the chat that is open, '
        + 'joining each character\'s own (anything already here is skipped). The buttons on a character do the same for that character alone.');
    filesWrap.dataset.setting = 'memory.files';
    view.append(filesWrap);
}

function exportNow(names) {
    try {
        const count = exportMemoryFile(names);
        if (count) toastr.success(`Exported ${count} ${count === 1 ? 'memory' : 'memories'}.`, PRODUCT_NAME);
        else toastr.info('There are no memories to export in this chat.', PRODUCT_NAME);
    } catch (err) {
        toastr.error(String(err?.message || err), PRODUCT_NAME);
    }
}

async function importNow(names, rerender) {
    try {
        const result = await importMemoryFile(names);
        if (!result) return;
        if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
        if (result.added) {
            toastr.success(`Imported ${result.added} ${result.added === 1 ? 'memory' : 'memories'} for ${result.people.join(', ')}${result.skipped ? ` (${result.skipped} already here)` : ''}.`, PRODUCT_NAME);
            for (const n of result.people) expanded.add(n.toLowerCase());
        } else {
            toastr.info(result.skipped ? 'Everything in that file is already in this chat.' : `That file has no memories${names ? ` for ${names[0]}` : ''}.`, PRODUCT_NAME);
        }
        rerender();
    } catch (err) {
        toastr.error(String(err?.message || err), PRODUCT_NAME);
    }
}

/* ---- the people ---------------------------------------------------------------------- */

function renderPeople(view, rerender) {
    const store = memoryStore();
    if (!store) { view.append(el('p', 'notes', 'Open a chat to see its memories.')); return; }
    const settings = memorySettings();

    const bar = el('div', 'snpc-bond-toolbar');
    const search = input('search', filter, () => {}, { placeholder: 'Find a character' });
    search.addEventListener('input', () => { filter = search.value; for (const c of view.querySelectorAll('.snpc-memory-person')) c.hidden = !c.dataset.name.includes(filter.trim().toLowerCase()); });
    bar.append(search);
    view.append(bar);

    // The world's characters, so a memory can be started for anyone in this chat's cast, not only
    // someone the story has already mentioned. A name typed by hand still works for anyone else.
    const pick = el('div', 'snpc-bond-toolbar snpc-memory-pick');
    const counts = new Map(store.people.map(p => [p.name.toLowerCase(), p.memories.length]));
    const cast = [...new Set(getActiveCharacters().map(c => String(c?.name || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));
    const who = el('select', 'text_pole snpc-memory-who');
    who.append(new Option(cast.length ? 'Pick a character from this world' : 'No characters in this world yet', ''));
    for (const n of cast) {
        const count = counts.get(n.toLowerCase()) || 0;
        who.append(new Option(count ? `${n} (${count})` : n, n));
    }
    const name = input('text', '', () => {}, { placeholder: 'Or type a name' });
    who.addEventListener('change', () => { if (who.value) name.value = ''; });
    name.addEventListener('input', () => { if (name.value.trim()) who.value = ''; });
    pick.append(who, name, button('Write a memory', 'fa-pen', 'Open this character so you can write a memory for them, like the first time you met', () => {
        const n = (who.value || name.value).trim();
        if (!n) { toastr.info('Pick a character or type a name.', PRODUCT_NAME); return; }
        expanded.add(n.toLowerCase());
        focusOn = n.toLowerCase();
        if (filter.trim() && !n.toLowerCase().includes(filter.trim().toLowerCase())) filter = '';
        editMemoryPerson(n, () => {});
        rerender();
    }));
    view.append(pick);

    if (!store.people.length) {
        view.append(el('p', 'notes', 'Nobody remembers anything yet in this chat.'));
        return;
    }
    const people = [...store.people].sort((a, b) => a.name.localeCompare(b.name));
    for (const person of people) {
        const key = person.name.toLowerCase();
        const box = el('div', 'snpc-bond-person snpc-memory-person');
        box.dataset.name = key;
        box.hidden = Boolean(filter.trim()) && !key.includes(filter.trim().toLowerCase());
        const head = el('div', 'snpc-bond-toolbar');
        const open = expanded.has(key);
        head.append(
            iconButton(open ? 'fa-chevron-down' : 'fa-chevron-right', open ? 'Hide memories' : 'Show memories', () => {
                if (open) expanded.delete(key); else expanded.add(key);
                rerender();
            }),
            el('b', '', person.name),
            el('span', 'notes snpc-bond-count', `${person.memories.length} ${person.memories.length === 1 ? 'memory' : 'memories'}`
                + `${person.memories.some(m => m.tone === 'negative') ? `, ${person.memories.filter(m => m.tone === 'negative').length} hurtful` : ''}`
                + `${person.tracked ? '' : ' · not sent'}`),
            el('span', 'snpc-bond-spacer'),
            chip('Inject', person.tracked, person.tracked
                ? `On: ${person.name}'s memories are injected into the chat when they fit the scene. Click to stop sending them.`
                : `Off: ${person.name}'s memories stay in memory storage but are not sent to the chat. Click to send them again.`, (on) => {
                editMemoryPerson(person.name, (p) => { p.tracked = on; });
                rerender();
            }),
            iconButton('fa-file-export', `Export ${person.name}'s memories to a file, to import into another chat`, () => exportNow([person.name])),
            iconButton('fa-file-import', `Import ${person.name}'s memories from a file (only theirs are taken from it)`, () => importNow([person.name], rerender)),
            iconButton('fa-trash-can', 'Forget everything this character remembers in this chat', async () => {
                const ok = await Popup.show.confirm(`Forget ${person.name}?`, 'All of their memories in this chat are deleted.');
                if (ok && forgetMemoryPerson(person.name)) rerender();
            }, 'snpc-bond-danger'),
        );
        box.append(head);
        if (open) box.append(personBody(person, settings, rerender));
        view.append(box);
        if (open && focusOn === key) {
            focusOn = '';
            const first = box.querySelector('.snpc-memory-new textarea');
            setTimeout(() => { box.scrollIntoView?.({ block: 'nearest' }); first?.focus?.(); }, 0);
        }
    }
}

/** What is being written, per character, so a redraw or a tap elsewhere never loses it. */
const drafts = new Map();
const draftOf = (name) => {
    const key = String(name).toLowerCase();
    if (!drafts.has(key)) drafts.set(key, { kind: FREEFORM_TYPE, label: '', when: '', what: '', hurt: null });
    return drafts.get(key);
};

/** Edits to a kept memory are saved as they are typed, a moment after the last key. */
const pending = new Map();
function saveSoon(name, id, patch) {
    localEditAt = Date.now();
    const key = `${name}\u0000${id}`;
    const next = { ...(pending.get(key)?.patch || {}), ...patch };
    clearTimeout(pending.get(key)?.timer);
    const timer = setTimeout(() => flush(name, id), 600);
    pending.set(key, { patch: next, timer });
}
function flush(name, id) {
    const key = `${name}\u0000${id}`;
    const job = pending.get(key);
    if (!job) return false;
    clearTimeout(job.timer);
    pending.delete(key);
    localEditAt = Date.now();
    if ('label' in job.patch && !String(job.patch.label).trim()) delete job.patch.label;
    return editMemoryEntry(name, id, job.patch);
}

const HURT_ON = 'Hurtful: they remember this as something that hurt them (a betrayal, a fight, a loss). Click to mark it as not hurtful.';
const HURT_OFF = 'Not hurtful. Click to mark it as a memory that hurt them (a betrayal, a fight, a loss).';

/** A labelled Hurtful switch: a red broken heart and the word, not just a mark. */
function hurtToggle(on, onToggle) {
    const b = el('button', `snpc-memory-hurt${on ? ' is-on' : ''}`);
    b.type = 'button';
    b.title = on ? HURT_ON : HURT_OFF;
    b.setAttribute('aria-pressed', String(on));
    b.append(el('i', `fa-solid ${on ? 'fa-heart-crack' : 'fa-heart'}`), el('span', '', on ? 'Hurtful' : 'Not hurtful'));
    b.addEventListener('click', (e) => { e.preventDefault(); onToggle(!on); });
    return b;
}

function personBody(person, settings, rerender) {
    const body = el('div', 'snpc-memory-body');
    const list = el('div', 'snpc-bond-table');
    for (const m of [...person.memories].reverse()) {
        const hurt = m.tone === 'negative';
        const row = el('div', `snpc-memory-row${hurt ? ' is-negative' : ''}`);
        const top = el('div', 'snpc-bond-toolbar');
        const label = input('text', m.label, () => flush(person.name, m.id));
        label.addEventListener('input', () => saveSoon(person.name, m.id, { label: label.value }));
        const date = input('text', m.date, () => flush(person.name, m.id), { placeholder: 'When' });
        date.addEventListener('input', () => saveSoon(person.name, m.id, { date: date.value }));
        date.classList.add('snpc-memory-date');
        const note = el('textarea', 'text_pole');
        note.rows = 2;
        note.value = m.note;
        note.placeholder = 'What happened, from their side';
        note.addEventListener('input', () => saveSoon(person.name, m.id, { note: note.value }));
        note.addEventListener('change', () => flush(person.name, m.id));
        top.append(
            label, date,
            hurtToggle(hurt, (on) => { flush(person.name, m.id); editMemoryEntry(person.name, m.id, { tone: on ? 'negative' : 'positive' }); rerender(); }),
            iconButton('fa-trash-can', 'Forget this memory', () => { pending.delete(`${person.name}\u0000${m.id}`); if (removeMemoryEntry(person.name, m.id)) rerender(); }, 'snpc-bond-danger'),
        );
        const preset = settings.milestones.find(p => p.id === m.type);
        const where = [preset ? 'Milestone' : (m.type === FREEFORM_TYPE ? 'Moment' : m.type), MEMORY_SOURCES[m.source]];
        if (Number.isInteger(m.messageId)) where.push(`message #${m.messageId}`);
        const foot = el('div', 'snpc-memory-foot');
        foot.append(el('small', 'notes', where.join(' · ')), button('Save', 'fa-floppy-disk', 'Save your changes to this memory now (they also save as you type)', () => {
            pending.delete(`${person.name}\u0000${m.id}`);
            localEditAt = Date.now();
            const patch = { date: date.value, note: note.value };
            if (label.value.trim()) patch.label = label.value;
            editMemoryEntry(person.name, m.id, patch);
            toastr.success('Memory saved.', PRODUCT_NAME);
        }));
        row.append(top, note, foot);
        list.append(row);
    }
    body.append(list);

    // Writing a memory by hand: the kind, a title, when it happened, what happened and whether it
    // hurt, in one go. The draft is kept while you write, so a tap elsewhere does not lose it.
    const draft = draftOf(person.name);
    const add = el('div', 'snpc-memory-new');
    add.append(el('b', '', `Write a memory for ${person.name}`));
    const kinds = { [FREEFORM_TYPE]: 'A moment of my own' };
    for (const p of settings.milestones) kinds[p.id] = p.label;
    if (!(draft.kind in kinds)) draft.kind = FREEFORM_TYPE;
    const presetHurt = () => settings.milestones.find(p => p.id === draft.kind)?.tone === 'negative';
    const kind = select(kinds, draft.kind, (v) => { draft.kind = v; if (draft.hurt === null) rerender(); });
    const label = input('text', draft.label, () => {}, { placeholder: 'Title, like "First meeting"' });
    label.addEventListener('input', () => { draft.label = label.value; });
    const when = input('text', draft.when, () => {}, { placeholder: 'When (empty: the story date now)' });
    when.addEventListener('input', () => { draft.when = when.value; });
    when.classList.add('snpc-memory-date');
    const what = el('textarea', 'text_pole');
    what.rows = 3;
    what.value = draft.what;
    what.placeholder = `What happened, from ${person.name}'s side`;
    what.addEventListener('input', () => { draft.what = what.value; });
    const hurt = () => (draft.hurt === null ? presetHurt() : draft.hurt);
    const row = el('div', 'snpc-bond-toolbar');
    row.append(kind, label, when);
    const save = el('div', 'snpc-bond-toolbar');
    add.append(row, what, save);
    save.append(
        hurtToggle(hurt(), (on) => { draft.hurt = on; rerender(); }),
        button('Save memory', 'fa-floppy-disk', 'Save this memory for this character in this chat', () => {
            const preset = settings.milestones.find(p => p.id === kind.value);
            if (!preset && !label.value.trim()) { toastr.info('Give the moment a title.', PRODUCT_NAME); return; }
            const entry = { type: kind.value, label: label.value.trim() || preset?.label, note: what.value.trim(), tone: hurt() ? 'negative' : 'positive' };
            if (when.value.trim()) Object.assign(entry, { date: when.value.trim(), dateSource: 'manual' });
            addMemoryByHand(person.name, entry);
            drafts.delete(String(person.name).toLowerCase());
            toastr.success(`Saved to ${person.name}'s memories.`, PRODUCT_NAME);
            rerender();
        }),
    );
    if (draft.label || draft.what || draft.when) add.append(el('small', 'notes', 'Not saved yet. Your writing is kept here until you save it.'));
    body.append(add);
    return body;
}

/* ---- the milestone list -------------------------------------------------------------- */

function renderMilestones(view, rerender) {
    const s = memorySettings();
    view.append(el('small', 'notes', 'The milestones the reader looks for, the same list the Bond Tracker starts with. Auto lets the reader record one '
        + 'when it clearly happens; Once means it can happen only once per person; Bad marks a hurtful one.'));
    const table = el('div', 'snpc-bond-table snpc-bond-presets');
    const header = el('div', 'snpc-bond-tr snpc-bond-th');
    header.append(el('span', '', 'Milestone'), el('span', '', 'When to record it'), el('span', 'snpc-bond-center', 'Auto'), el('span', 'snpc-bond-center', 'Once'), el('span', 'snpc-bond-center', 'Bad'), el('span', '', ''));
    table.append(header);
    for (const preset of s.milestones) {
        const tr = el('div', `snpc-bond-tr${preset.tone === 'negative' ? ' is-negative' : ''}`);
        const set = (patch, redraw) => updateSettings(x => { const p = x.milestones.find(y => y.id === preset.id); if (p) Object.assign(p, patch); }, redraw);
        const solo = (c) => { c.classList.add('snpc-bond-chip-solo'); return c; };
        tr.append(
            input('text', preset.label, (v) => { if (v.trim()) set({ label: v }); }),
            input('text', preset.hint, (v) => set({ hint: v }), { placeholder: 'What counts' }),
            solo(chip('', preset.auto, 'Recorded automatically when it happens', (on) => set({ auto: on }, rerender))),
            solo(chip('', preset.once, 'Only once per person', (on) => set({ once: on }, rerender))),
            solo(chip('', preset.tone === 'negative', 'A hurtful moment', (on) => set({ tone: on ? 'negative' : 'positive' }, rerender))),
            iconButton('fa-trash-can', 'Delete this milestone type (recorded ones are kept)', () => updateSettings(x => { x.milestones = x.milestones.filter(y => y.id !== preset.id); }, rerender), 'snpc-bond-danger'),
        );
        table.append(tr);
    }
    view.append(table);
    const bar = el('div', 'snpc-bond-toolbar');
    bar.append(
        button('Add milestone', 'fa-plus', 'Add your own milestone type', () => updateSettings(x => {
            x.milestones.push({ id: newId('p'), label: 'New milestone', hint: '', auto: true, once: true, tone: 'positive' });
        }, rerender)),
        button('Add new examples', 'fa-circle-plus', 'Add the built-in milestone types this list does not have yet', () => {
            const more = missingMilestoneDefaults(memorySettings().milestones);
            if (!more.length) { toastr.info('You already have every built-in milestone.', PRODUCT_NAME); return; }
            updateSettings(x => { x.milestones.push(...more); }, rerender);
        }),
        el('span', 'snpc-bond-spacer'),
        button('Restore defaults', 'fa-rotate-left', 'Put back the built-in milestone types', async () => {
            const ok = await Popup.show.confirm('Restore the default milestones?', 'Your milestone types will be replaced. Memories already kept stay.');
            if (ok) updateSettings(x => { x.milestones = structuredClone(DEFAULT_MILESTONES); }, rerender);
        }),
    );
    view.append(bar);
}

/* ---- the story prompt ---------------------------------------------------------------- */

function renderInjection(view, rerender) {
    const o = memorySettings().inject;
    const set = (patch, redraw = false) => updateSettings(x => { Object.assign(x.inject, patch); }, redraw ? rerender : null);
    view.append(namespaced(buildSettingToggle({
        store: STORE, key: 'inject.enabled', label: 'Send Memories To The Story',
        help: 'Adds what the characters in the scene remember to the prompt the main model sees. With Memories vectors on (Vectors tab), '
            + 'the memories that fit the scene are sent; otherwise the newest.',
        onChange: rerender,
    })));
    if (!o.enabled) return;
    view.append(card('Where', select(MEMORY_INJECT_POSITIONS, o.position, v => set({ position: v }, true))));
    if (o.position === 'chat') view.append(card('Messages back', input('number', o.depth, v => set({ depth: v }), { min: 0, max: 100 }), '0 is right after the newest message.'));
    view.append(card('Role', select(MEMORY_INJECT_ROLES, o.role, v => set({ role: v }))));
    view.append(card('Who', select(MEMORY_INJECT_TRIGGERS, o.trigger, v => set({ trigger: v }, true))));
    if (o.trigger !== 'always') view.append(card('Look back', input('number', o.scanDepth, v => set({ scanDepth: v }), { min: 1, max: 50 }), 'How many recent messages are read for names.'));
    view.append(card('Most people at once', input('number', o.maxPeople, v => set({ maxPeople: v }), { min: 1, max: 20 })));
    view.append(card('Memories per person', input('number', o.perPerson, v => set({ perPerson: v }), { min: 0, max: 50 })));
    const text = el('textarea', 'text_pole sillynpc-setting-textarea');
    text.rows = 3;
    text.value = o.instruction;
    text.addEventListener('change', () => set({ instruction: text.value }));
    const instruction = el('div', 'sillynpc-setting');
    instruction.append(el('label', 'sillynpc-setting-row', 'Instruction'), text, el('small', 'notes', 'Sent after the memories. {{user}} is replaced with your name.'));
    view.append(instruction);
    const previewWrap = el('div', 'sillynpc-setting');
    const preview = el('pre', 'snpc-bond-preview');
    previewWrap.append(button('Preview', 'fa-eye', 'What would be sent, for everyone with memories', () => {
        preview.textContent = currentMemoryInjection({ everyone: true }) || 'Nothing: Memory is off, sending is off, or nobody in this chat remembers anything yet.';
    }), preview);
    view.append(previewWrap);
}
