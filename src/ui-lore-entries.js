import { eventSource } from '../../../../events.js';
import { Popup } from '../../../../popup.js';
import { getContext } from '../../../../st-context.js';
import { saveSettings } from './settings.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { buildSettingNumber, buildSettingSlider, buildSettingToggle } from './ui-shared.js';
import { VECTOR_DEFAULTS, tokensToPercent } from './vector-core.js';
import { currentContextSize, vectorSettings } from './vector-service.js';
import { VECTORS_CHANGED_EVENT } from './vectors.js';
import { addLore, changeLore, chatOpen, moveLore, removeLore } from './lore-entries-store.js';
import { entryTokens, roomFor, titleFrom } from './lore-entries-core.js';
import { LORE_CHANGED_EVENT, lastLoreSent, loreBusy, loreRows, lorebookEntries, lorebookNames, makeLoreReady, refreshLinks, tryLore } from './lore-entries.js';

/**
 * The Lore & Scenes page (fork): whole texts, pasted or picked from a lorebook, that come back when the story touches on them.
 *
 * One list and two ways in. Everything typed is kept in `ui` as it is typed, so a redraw never loses it.
 */

const freshDraft = () => ({ title: '', text: '', scope: '' });
const ui = {
    /** '', 'paste' or 'book': which way in is open. */
    adding: '',
    draft: freshDraft(),
    /** The entry being changed: { id, scope, title, text }. */
    edit: null,
    book: { world: '', list: null, error: '', find: '', picked: new Set(), scope: '' },
    open: new Set(),
    find: '',
    try: { words: '', busy: false, result: null },
    advanced: false,
    /** The chat the page was drawn for. */
    chat: '',
};
const chatNow = () => String(getContext()?.chatId ?? '');

const announce = () => { try { eventSource.emit(VECTORS_CHANGED_EVENT); } catch { /* not ready */ } };
const STORE = { get: () => vectorSettings(), save: () => { saveSettings(); announce(); }, defaults: VECTOR_DEFAULTS };
const count = (n) => Math.round(n).toLocaleString('en-US');
const many = (n, one, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`;
const say = (kind, text) => { try { toastr[kind](text, 'Lore & Scenes'); } catch { /* no toasts */ } };

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (label, icon, onClick, { title = '', extra = '', off = false } = {}) => {
    const b = el('button', `menu_button snpc-lore-btn ${extra}`.trim());
    b.type = 'button';
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    b.append(el('span', '', label));
    if (title) b.title = title;
    b.disabled = off;
    b.addEventListener('click', (e) => { e.preventDefault(); onClick(e); });
    return b;
};

let page = null;
let listening = false;
const redraw = () => { if (page?.isConnected) renderLoreEntriesView(page); };

/** After any change to a list: what is new is read, and what is gone is forgotten. */
async function follow() {
    // What "Try it" said was for the list as it was.
    ui.try.result = null;
    redraw();
    const error = await makeLoreReady();
    if (error) say('warning', error);
}

/* ---- the top: is it working ------------------------------------------------------------------------ */

function status(rows) {
    const s = vectorSettings();
    const box = el('div', 'snpc-lore-status');
    const line = (kind, text, ...more) => { box.classList.add(`is-${kind}`); box.append(el('span', '', text), ...more); };
    const on = rows.filter(r => r.on);
    const ready = on.filter(r => r.state === 'ready').length;
    const failed = on.find(r => r.state === 'failed');
    if (!s.enabled) {
        line('warn', 'Vectors are off, so nothing here reaches the story yet. What you add is kept.', button('Turn Vectors on', 'fa-power-off', () => {
            vectorSettings().enabled = true;
            saveSettings();
            announce();
            follow();
        }, { title: 'The master switch on the Vectors page. Other kinds you ticked there start too.' }));
    } else if (!s.modules.lore.enabled) {
        line('warn', 'This page is switched off, so nothing here reaches the story. What you add is kept.', button('Turn it on', 'fa-power-off', () => {
            vectorSettings().modules.lore.enabled = true;
            saveSettings();
            announce();
            follow();
        }));
    } else if (!on.length) {
        line('plain', rows.length ? 'Everything on the list is switched off.' : 'Nothing added yet.');
    } else if (loreBusy()) {
        line('plain', `Reading: ${ready} of ${on.length} ready.`);
    } else if (failed) {
        line('bad', `${ready} of ${on.length} ready. The others can only be found by their exact words for now. ${failed.error}`, button('Try again', 'fa-rotate', follow));
    } else if (ready < on.length) {
        line('warn', `${ready} of ${on.length} ready. The others can only be found by their exact words until they are read.`, button('Read them now', 'fa-play', follow));
    } else line('ok', `${ready === 1 ? 'It is' : `All ${ready} are`} ready to be found.`);
    return box;
}

/** What the last story reply was given. */
function lastReply() {
    const r = lastLoreSent();
    if (!r) return null;
    const box = el('div', 'snpc-lore-last');
    const names = (list) => list.map(e => e.title).join(', ');
    box.append(el('div', '', r.sent.length ? `Last reply was given, whole: ${names(r.sent)} (about ${count(r.tokens)} tokens).` : 'Last reply: nothing here fitted the scene.'));
    for (const e of r.left) box.append(el('div', 'is-left', `Left out, not enough room: ${e.title} needs about ${count(e.tokens)} tokens and ${count(e.free)} were free. Nothing is ever cut, so it was not sent at all.`));
    if (r.already.length) box.append(el('div', '', `Not sent twice: ${names(r.already)} (your lorebook had sent it already).`));
    if (r.how === 'words') box.append(el('div', '', `Found by exact words only this time.${r.error ? ` ${r.error}` : ''}`));
    return box;
}

/* ---- the two ways in -------------------------------------------------------------------------------- */

/** This chat or every chat. A list box, so it reads the same on a phone. */
function whereBox(state, onChange = () => {}) {
    const lab = el('label', 'snpc-lore-field');
    const sel = el('select', 'text_pole');
    if (chatOpen()) sel.append(new Option('This chat only', 'chat'));
    sel.append(new Option('Every chat', 'all'));
    // With no chat open there is only every chat, but that is not what was chosen: a chat opened next gets the choice back.
    const shown = () => { state.goes = sel.value; };
    sel.value = state.scope === 'all' || !chatOpen() ? 'all' : 'chat';
    shown();
    sel.addEventListener('change', () => { state.scope = sel.value; shown(); onChange(); });
    lab.append(el('span', '', 'Use it in'), sel);
    return lab;
}

const sizeLine = (text) => {
    if (!text.trim()) return 'Every character is kept. There is no length limit.';
    const tokens = entryTokens({ title: titleFrom(text), text });
    return `${many(text.length, 'character')}, about ${count(tokens)} tokens each time it is sent.`;
};

/** The title and text boxes, for a new entry and for changing one. */
function textForm(state, { save, saveLabel, cancel, where }) {
    const form = el('div', 'snpc-lore-form');
    const text = el('textarea', 'text_pole snpc-lore-text');
    text.value = state.text;
    text.dataset.place = `text|${state.id || ''}`;
    text.rows = 12;
    text.placeholder = 'Paste the whole thing here: a scene, a place, a history. Headings and bullets are fine.';
    text.setAttribute('aria-label', 'The text');
    const title = el('input', 'text_pole');
    title.type = 'text';
    title.value = state.title;
    const size = el('small', 'notes');
    const show = () => { size.textContent = sizeLine(text.value); title.placeholder = titleFrom(text.value) || 'Taken from its first heading'; go.disabled = !text.value.trim(); };
    const go = button(saveLabel, 'fa-check', save);
    text.addEventListener('input', () => { state.text = text.value; show(); });
    title.addEventListener('input', () => { state.title = title.value; });
    const name = el('label', 'snpc-lore-field');
    name.append(el('span', '', 'Title'), title);
    const bar = el('div', 'snpc-lore-bar');
    if (where) bar.append(where);
    bar.append(go, button('Cancel', 'fa-xmark', cancel));
    form.append(text, size, name, bar);
    show();
    return form;
}

function pasteForm() {
    return textForm(ui.draft, {
        saveLabel: 'Add',
        where: whereBox(ui.draft),
        cancel: () => { ui.adding = ''; ui.draft = freshDraft(); redraw(); },
        save: async () => {
            const { title, text, goes: scope } = ui.draft;
            if (scope === 'chat' && !chatOpen()) { say('warning', 'No chat is open. Open one, or choose Every chat.'); return; }
            const { added, had } = await addLore(scope, [{ title, text }]);
            if (had.length) { say('info', `That text is already on the list, as "${had[0].title}".`); return; }
            if (!added.length) return;
            ui.draft = freshDraft();
            ui.adding = '';
            await follow();
        },
    });
}

async function openBook(world) {
    const b = ui.book;
    Object.assign(b, { world, list: null, error: '', find: '', picked: new Set() });
    redraw();
    if (!world) return;
    let list = null;
    let error = '';
    try { list = await lorebookEntries(world); } catch (err) { error = String(err?.message || err); }
    // Another book was chosen while this one loaded.
    if (ui.book.world !== world) return;
    Object.assign(b, { list, error });
    // Something else on the page may be typed in by now.
    if (page) redrawWhenIdle(page, redraw);
}

function bookForm() {
    const b = ui.book;
    const form = el('div', 'snpc-lore-form');
    const names = lorebookNames();
    const sel = el('select', 'text_pole');
    sel.append(new Option(names.length ? 'Choose a lorebook' : 'You have no lorebooks', ''));
    for (const n of names) sel.append(new Option(n, n));
    sel.value = names.includes(b.world) ? b.world : '';
    sel.addEventListener('change', () => { sel.blur(); openBook(sel.value); });
    const field = el('label', 'snpc-lore-field');
    field.append(el('span', '', 'Lorebook'), sel);
    form.append(field);
    if (b.error) form.append(el('p', 'snpc-lore-status is-bad', b.error));
    else if (b.world && !b.list) form.append(el('p', 'notes', 'Opening…'));

    const go = button('Add', 'fa-check', async () => {
        const chosen = (b.list || []).filter(e => b.picked.has(e.uid));
        if (b.goes === 'chat' && !chatOpen()) { say('warning', 'No chat is open. Open one, or choose Every chat.'); return; }
        const { added, had } = await addLore(b.goes, chosen.map(e => ({ title: e.title, text: e.text, link: { world: b.world, uid: e.uid } })));
        if (had.length) say('info', `${many(had.length, 'entry was', 'entries were')} on the list already.`);
        b.picked = new Set();
        if (added.length) ui.adding = '';
        await follow();
    });
    const label = () => { go.querySelector('span').textContent = b.picked.size ? `Add ${b.picked.size}` : 'Add'; go.disabled = !b.picked.size; };
    if (b.list) {
        const have = new Set(loreRows().filter(r => r.link?.world === b.world).map(r => r.link.uid));
        const find = el('input', 'text_pole');
        find.type = 'search';
        find.placeholder = `Find among ${many(b.list.length, 'entry', 'entries')}`;
        find.setAttribute('aria-label', 'Find an entry in this lorebook');
        find.value = b.find;
        const list = el('div', 'snpc-lore-picks');
        list.dataset.place = `book|${b.world}`;
        const rows = b.list.map((e) => {
            const lab = el('label', 'checkbox_label snpc-lore-pick');
            const box = el('input');
            box.type = 'checkbox';
            box.checked = have.has(e.uid) || b.picked.has(e.uid);
            box.disabled = have.has(e.uid);
            box.addEventListener('change', () => { if (box.checked) b.picked.add(e.uid); else b.picked.delete(e.uid); label(); });
            lab.append(box, el('span', 'snpc-lore-pick-name', e.title), el('small', 'snpc-lore-dim', have.has(e.uid) ? 'on the list' : `about ${count(entryTokens(e))} tokens`));
            list.append(lab);
            return { e, lab, box };
        });
        const shown = () => rows.filter(r => !r.lab.hidden && !r.box.disabled);
        const filter = () => { const f = b.find.trim().toLowerCase(); for (const r of rows) r.lab.hidden = Boolean(f) && !`${r.e.title}\n${r.e.text}`.toLowerCase().includes(f); };
        find.addEventListener('input', () => { b.find = find.value; filter(); });
        filter();
        const tick = (v) => () => { for (const r of shown()) { r.box.checked = v; if (v) b.picked.add(r.e.uid); else b.picked.delete(r.e.uid); } label(); };
        const bar = el('div', 'snpc-lore-bar');
        bar.append(find, button('Tick all shown', '', tick(true)), button('Untick', '', tick(false)));
        form.append(bar, list, el('small', 'notes', 'Your lorebook is only read, never changed. Edit an entry there and the change is followed here.'));
    }
    label();
    const bar = el('div', 'snpc-lore-bar');
    bar.append(whereBox(b), go, button('Cancel', 'fa-xmark', () => { ui.adding = ''; b.picked = new Set(); redraw(); }));
    form.append(bar);
    return form;
}

function adding() {
    const box = el('div', 'snpc-lore-add');
    if (ui.adding === 'paste') box.append(el('h4', '', 'Paste a text'), pasteForm());
    else if (ui.adding === 'book') box.append(el('h4', '', 'Pick from a lorebook'), bookForm());
    else {
        const bar = el('div', 'snpc-lore-bar');
        bar.append(
            button('Paste a text', 'fa-paste', () => { ui.adding = 'paste'; redraw(); page?.querySelector('.snpc-lore-text')?.focus?.(); }, { extra: 'is-main' }),
            button('Pick from a lorebook', 'fa-book-open', () => { ui.adding = 'book'; ui.book.error = ''; if (ui.book.world) openBook(ui.book.world); else redraw(); }, { extra: 'is-main' }),
        );
        box.append(bar);
    }
    return box;
}

/* ---- the list --------------------------------------------------------------------------------------- */

const STATES = {
    ready: ['Ready to be found', 'fa-circle-check'],
    waiting: ['Not read yet', 'fa-hourglass-half'],
    failed: ['Could not be read', 'fa-triangle-exclamation'],
    off: ['Off', 'fa-ban'],
};

function entryRow(e) {
    const s = vectorSettings();
    const idle = !s.enabled || !s.modules.lore.enabled;
    const row = el('div', `snpc-lore-row is-${e.state}`);
    row.dataset.id = e.id;
    if (ui.edit?.id === e.id) {
        row.append(textForm(ui.edit, {
            saveLabel: 'Save',
            cancel: () => { ui.edit = null; redraw(); },
            save: async () => {
                const { id, scope, title, text, was } = ui.edit;
                // The box turns Windows line breaks into plain ones, so an untouched text is left as it was.
                const patch = { title: title.trim() || titleFrom(text) || 'Untitled entry', ...(text === was ? {} : { text }) };
                if (!await changeLore(scope, id, patch)) { say('warning', 'That entry is not in the chat that is open now, so nothing was saved.'); return; }
                ui.edit = null;
                await follow();
            },
        }));
        return row;
    }
    const top = el('label', 'checkbox_label snpc-lore-top');
    const on = el('input');
    on.type = 'checkbox';
    on.checked = e.on;
    on.title = e.on ? 'Switch it off: kept, but not used' : 'Switch it on';
    on.addEventListener('change', async () => { await changeLore(e.scope, e.id, { on: on.checked }); await follow(); });
    top.append(on, el('span', 'snpc-lore-name', e.title));

    const state = e.on && idle ? ['Waiting for Vectors', 'fa-hourglass-half'] : e.state === 'waiting' && loreBusy() ? ['Reading…', 'fa-hourglass-half'] : STATES[e.state];
    const facts = el('div', 'snpc-lore-facts');
    const chip = el('span', `snpc-lore-state is-${e.on && idle ? 'waiting' : e.state}`);
    chip.append(el('i', `fa-solid ${state[1]}`), el('span', '', state[0]));
    if (e.error) chip.title = e.error;
    facts.append(chip, el('span', 'snpc-lore-dim', [`about ${count(entryTokens(e))} tokens`, e.scope === 'all' ? 'every chat' : 'this chat', e.link ? `from ${e.link.world}` : 'pasted'].join(' · ')));
    row.append(top, facts);
    if (e.gone) row.append(el('div', 'snpc-lore-warn', `It is no longer in the lorebook ${e.link.world}, so the copy kept here is used.`));
    if (e.on && roomFor(e) > s.modules.lore.room) {
        const need = Math.ceil(roomFor(e) / 500) * 500;
        const warn = el('div', 'snpc-lore-warn');
        warn.append(el('span', '', `Too big for the room you give (${count(s.modules.lore.room)} tokens), so it is never sent.`), button(`Give ${count(need)} tokens`, '', () => {
            vectorSettings().modules.lore.room = need;
            saveSettings();
            announce();
            redraw();
        }));
        row.append(warn);
    }
    const bar = el('div', 'snpc-lore-bar');
    const open = ui.open.has(e.id);
    bar.append(button(open ? 'Hide' : 'Read', open ? 'fa-eye-slash' : 'fa-eye', () => { if (open) ui.open.delete(e.id); else ui.open.add(e.id); redraw(); }));
    if (!e.link) bar.append(button('Edit', 'fa-pen', () => { ui.edit = { id: e.id, scope: e.scope, title: e.title, text: e.text.replace(/\r\n?/g, '\n'), was: e.text.replace(/\r\n?/g, '\n') }; redraw(); }));
    if (e.scope === 'chat') bar.append(button('Use in every chat', 'fa-globe', async () => { await moveLore(e.id, 'chat', 'all'); await follow(); }));
    else if (chatOpen()) bar.append(button('Only this chat', 'fa-comment', async () => { await moveLore(e.id, 'all', 'chat'); await follow(); }));
    bar.append(button('Remove', 'fa-trash', async () => {
        const ok = await Popup.show.confirm(`Remove "${e.title}"?`, e.link ? 'It is taken off this list. Your lorebook keeps it.' : 'The text is only kept here, so it is deleted for good.');
        if (!ok) return;
        await removeLore(e.scope, e.id);
        ui.open.delete(e.id);
        await follow();
    }, { extra: 'is-danger' }));
    row.append(bar);
    if (open) { const read = el('pre', 'snpc-lore-read', e.text); read.dataset.place = `read|${e.id}`; row.append(read); }
    return row;
}

function list(rows) {
    const box = el('div', 'snpc-lore-list');
    if (!rows.length) return box;
    if (rows.length > 8) {
        const find = el('input', 'text_pole snpc-lore-find');
        find.type = 'search';
        find.placeholder = `Find among ${rows.length}`;
        find.setAttribute('aria-label', 'Find on this list');
        find.value = ui.find;
        find.addEventListener('input', () => { ui.find = find.value; filter(); });
        box.append(find);
    } else ui.find = '';
    const drawn = rows.map(r => { const node = entryRow(r); box.append(node); return [r, node]; });
    const filter = () => { const f = ui.find.trim().toLowerCase(); for (const [r, node] of drawn) node.hidden = Boolean(f) && ui.edit?.id !== r.id && !`${r.title}\n${r.text}`.toLowerCase().includes(f); };
    filter();
    return box;
}

/* ---- try it, and the few settings ------------------------------------------------------------------- */

function tryBox() {
    const box = el('div', 'snpc-lore-try');
    const t = ui.try;
    const input = el('input', 'text_pole');
    input.type = 'text';
    input.placeholder = 'Something you might say in the story';
    input.setAttribute('aria-label', 'Try it');
    input.value = t.words;
    const run = async () => {
        if (!t.words.trim() || t.busy) return;
        t.busy = true;
        t.show();
        let result;
        try { result = await tryLore(t.words); } catch (err) { result = { failed: String(err?.message || err) }; }
        // Another chat was opened, and this answer is not about its texts.
        if (ui.try !== t) return;
        Object.assign(t, { busy: false, result });
        // The page may have been drawn again meanwhile: the answer goes under the box that is there now.
        t.show();
    };
    input.addEventListener('input', () => { t.words = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    const out = el('div', 'snpc-lore-try-out');
    const show = () => {
        const r = t.result;
        out.replaceChildren();
        if (t.busy) out.append(el('div', '', 'Looking…'));
        else if (r?.failed) out.append(el('div', 'is-left', r.failed));
        else if (r) {
            out.append(el('div', '', r.sent.length ? `Would be sent whole: ${r.sent.map(e => e.title).join(', ')} (about ${count(r.tokens)} tokens).` : r.left.length ? 'Something fits, but there is not enough room for it:' : 'Nothing here fits that closely enough.'));
            for (const e of r.left) out.append(el('div', 'is-left', `Not enough room: ${e.title} needs about ${count(e.tokens)} tokens and ${count(e.free)} were free.`));
            if (r.how === 'words') out.append(el('div', 'snpc-lore-dim', 'Searched by exact words only.'));
        }
    };
    t.show = show;
    const bar = el('div', 'snpc-lore-bar');
    bar.append(input, button('Try it', 'fa-magnifying-glass', run));
    box.append(el('h4', '', 'Try it'), bar, out);
    show();
    return box;
}

function settings() {
    const s = vectorSettings();
    const box = el('div', 'snpc-lore-settings');
    const ctx = currentContextSize();
    box.append(el('h4', '', 'Room'),
        buildSettingNumber({ store: STORE, key: 'modules.lore.room', label: 'Room For These Texts', suffix: 'tokens',
            help: `At most this much of each story prompt${ctx.known ? `, now about ${tokensToPercent(s.modules.lore.room, ctx)}% of your context` : ''}. A text goes in whole or not at all. A long scene of 9,000 characters is about 2,300 tokens.`, onChange: redraw }));
    const more = el('details', 'snpc-lore-more');
    more.open = ui.advanced;
    more.addEventListener('toggle', () => { ui.advanced = more.open; });
    more.append(el('summary', '', 'More settings'),
        buildSettingToggle({ store: STORE, key: 'modules.lore.enabled', label: 'Use Lore & Scenes', help: 'Off: nothing on this page is searched or sent. The list stays.', onChange: () => { follow(); } }),
        buildSettingNumber({ store: STORE, key: 'modules.lore.recall', label: 'Most Texts At Once', suffix: 'texts', help: '1 to 20 in one reply, while they fit the room.', onChange: redraw }),
        buildSettingSlider({ store: STORE, key: 'modules.lore.threshold', label: 'How Close The Meaning Must Be', min: 0, max: 1, step: 0.05, help: 'Higher: only what clearly fits comes back. Lower: more comes back, and more of it is beside the point.' }),
        el('p', 'notes', 'Where they go in the prompt, the Ollama address and its model are on the Vectors page.'));
    box.append(more);
    return box;
}

/** The Lore & Scenes page of the WorldKit menu. */
export function renderLoreEntriesView(view) {
    if (!view) return;
    // Drawn off screen for the settings search: that must not take over from the real page.
    if (view.isConnected || !page?.isConnected) page = view;
    if (!listening) {
        listening = true;
        const wake = () => { if (page?.isConnected) redrawWhenIdle(page, redraw); };
        eventSource.on(LORE_CHANGED_EVENT, wake);
        if (typeof queueMicrotask === 'function') queueMicrotask(() => { refreshLinks(); });
    }
    if (ui.chat !== chatNow()) {
        ui.chat = chatNow();
        ui.try = { words: ui.try.words, busy: false, result: null };
    }
    const rows = loreRows();
    // Entries of a chat no longer open cannot be edited: the words typed are kept where they can be added again.
    if (ui.edit && !rows.some(r => r.id === ui.edit.id)) {
        if (ui.edit.text !== ui.edit.was) { ui.draft = { title: ui.edit.title, text: ui.edit.text, scope: '' }; ui.adding = 'paste'; }
        ui.edit = null;
    }
    // The page, and each long list or text in it, stays where it was scrolled to.
    const panel = view.closest('.sillynpc-tab-panel') || view;
    const top = panel.scrollTop;
    const places = new Map([...view.querySelectorAll('[data-place]')].map(x => [x.dataset.place, x.scrollTop]));
    view.replaceChildren();
    view.classList.add('snpc-lore');
    view.append(
        el('h3', 'sillynpc-section-title', 'Lore & Scenes'),
        el('p', 'notes sillynpc-tab-intro', 'Whole texts that come back when the story touches on them: a scene you kept, a place, a history. Paste your own or pick entries from a lorebook. Any line in a text can bring it back, and the story then gets all of it, never a shortened one.'),
        status(rows));
    const sent = lastReply();
    if (sent) view.append(sent);
    view.append(adding(), list(rows));
    if (rows.length) view.append(tryBox());
    view.append(settings());
    for (const x of view.querySelectorAll('[data-place]')) if (places.get(x.dataset.place)) x.scrollTop = places.get(x.dataset.place);
    panel.scrollTop = top;
}

/** For tests: the page as it was when first opened. */
export function resetLoreView() {
    Object.assign(ui, { adding: '', draft: freshDraft(), edit: null, book: { world: '', list: null, error: '', find: '', picked: new Set(), scope: '' }, open: new Set(), find: '', try: { words: '', busy: false, result: null }, advanced: false, chat: '' });
}
