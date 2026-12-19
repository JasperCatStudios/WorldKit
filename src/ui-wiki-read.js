import { getSettings, saveSettings } from './settings.js';
import { PRODUCT_NAME, LOG_PREFIX } from './constants.js';
import { offerDownload } from './utils.js';
import { buildConnectionProfilePicker } from './ui-connection-profiles.js';
import { listTypes, validateType, normalizeType } from './combat-types.js';
import { importCharacters } from './character-transfer.js';
import { collidingNames, askAboutCollisions } from './ui-transfer.js';
import { characterFile, WIKI_CAPS } from './wiki-read-core.js';
import {
    WIKI_PROFILE_KEY, connectWiki, searchPages, searchCategories, listCategory, readWorldRules, readCharacters,
} from './wiki-read.js';

/**
 * World Management: Read from a wiki (fork).
 *
 *   1. World rules   find the wiki's pages on races, techniques, transformations, groups and power, tick
 *                    the useful ones, and the chosen connection sets out a combat world type in the same
 *                    format as the built-in Bleach and Fire Emblem worlds. Save it, then edit it under
 *                    Combat, World types, like any other.
 *   2. Characters    list a category, tick characters, and each becomes a WorldKit character: card, portrait,
 *                    lorebook profile, likes, ties and a combat sheet for the chosen world type. They go in
 *                    through the same importer as a character file, so a name already in use is asked about.
 *
 * Nothing is written until Save or Add is pressed. Portraits belong to the wiki and the franchise: they are
 * kept on this machine only, and each lorebook entry names the page it came from.
 */

const RULE_TOPICS = ['Races', 'Techniques', 'Transformations', 'Organizations', 'Power level'];

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (label, icon, title) => {
    const b = el('button', 'menu_button');
    b.type = 'button';
    b.innerHTML = icon ? `<i class="fa-solid ${icon}"></i> ` : '';
    b.append(document.createTextNode(label));
    if (title) b.title = title;
    return b;
};
const note = (text) => el('small', 'notes', text);
const row = (...children) => { const r = el('div', 'wk-wiki-row'); r.append(...children); return r; };

function wikiState() {
    const s = getSettings();
    if (!s.wikiRead || typeof s.wikiRead !== 'object') s.wikiRead = { lastWiki: '', lastCategory: 'Characters' };
    return s.wikiRead;
}

/** Shared between the two steps while the tab is open. */
const session = { wiki: null, type: null, titles: [], picked: new Set(), items: [], stop: false, busy: false };

/** A list of ticks, with a filter box when it is long. */
function tickList(titles, picked, { onChange = () => {} } = {}) {
    const wrap = el('div', 'wk-wiki-ticks');
    const filter = el('input', 'text_pole');
    filter.type = 'search';
    filter.placeholder = 'Filter';
    const box = el('div', 'wk-wiki-list');
    const draw = () => {
        box.replaceChildren();
        const q = filter.value.trim().toLowerCase();
        for (const t of titles) {
            if (q && !t.toLowerCase().includes(q)) continue;
            const label = el('label', 'wk-wiki-tick');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = picked.has(t);
            cb.addEventListener('change', () => { cb.checked ? picked.add(t) : picked.delete(t); onChange(); });
            label.append(cb, document.createTextNode(` ${t}`));
            box.append(label);
        }
    };
    filter.addEventListener('input', draw);
    const tickShown = button('Tick shown', 'fa-check-double');
    tickShown.addEventListener('click', () => {
        const q = filter.value.trim().toLowerCase();
        for (const t of titles) if (!q || t.toLowerCase().includes(q)) picked.add(t);
        draw(); onChange();
    });
    const clear = button('Clear ticks', 'fa-xmark');
    clear.addEventListener('click', () => { picked.clear(); draw(); onChange(); });
    if (titles.length > 8) wrap.append(row(filter, tickShown, clear));
    wrap.append(box);
    draw();
    return wrap;
}

/* ─── Step 1 ─────────────────────────────────────────────────────────────── */

function buildRulesStep(refreshCharacters) {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', '1. World rules'));
    part.append(note('Races, techniques, transformations, groups and how strength is ranked, set out as a combat world type like the built-in Bleach and Fire Emblem ones.'));
    const listHost = el('div');
    const result = el('div', 'wk-wiki-result');
    const status = note('');
    const picked = new Set();
    let titles = [];

    const find = button('Find rule pages', 'fa-magnifying-glass', 'Search the wiki for pages on races, techniques, transformations, groups and power levels.');
    const extra = el('input', 'text_pole');
    extra.placeholder = 'Add a page by its title';
    const addBtn = button('Add', 'fa-plus');
    const read = button('Read world rules', 'fa-book-open');
    read.disabled = true;

    const drawList = () => {
        listHost.replaceChildren(tickList(titles, picked, { onChange: () => { read.disabled = !picked.size; } }));
        read.disabled = !picked.size;
    };
    find.addEventListener('click', async () => {
        if (!session.wiki) { toastr.info('Connect to a wiki first.', PRODUCT_NAME); return; }
        find.disabled = true;
        status.textContent = 'Searching the wiki';
        try {
            const found = [];
            for (const topic of RULE_TOPICS) {
                const hits = await searchPages(session.wiki, topic);
                hits.slice(0, 4).forEach((h, i) => { if (!found.includes(h.title)) found.push(h.title); if (i === 0) picked.add(h.title); });
            }
            titles = found;
            status.textContent = found.length ? `${found.length} pages found. The first result for each topic is ticked; read at most ${WIKI_CAPS.rulesPages}.` : 'Nothing found. Add pages by their titles.';
            drawList();
        } catch (err) {
            status.textContent = String(err.message || err);
        }
        find.disabled = false;
    });
    addBtn.addEventListener('click', () => {
        const t = extra.value.trim();
        if (!t) return;
        if (!titles.includes(t)) titles.push(t);
        picked.add(t);
        extra.value = '';
        drawList();
    });
    read.addEventListener('click', async () => {
        if (session.busy) return;
        session.busy = true;
        read.disabled = true;
        result.replaceChildren();
        try {
            const chosen = titles.filter(t => picked.has(t)).slice(0, WIKI_CAPS.rulesPages);
            const { type, read: done } = await readWorldRules(session.wiki, chosen, { onProgress: (m) => { status.textContent = m; } });
            session.type = type;
            status.textContent = `Read ${done.length} page${done.length === 1 ? '' : 's'}.`;
            drawRules(result, type, refreshCharacters);
            refreshCharacters();
        } catch (err) {
            console.error(LOG_PREFIX, 'Reading world rules failed', err);
            status.textContent = String(err.message || err);
        }
        session.busy = false;
        read.disabled = !picked.size;
    });

    part.append(row(find), listHost, row(extra, addBtn), row(read), status, result);
    return part;
}

/** What the world type holds, and the buttons to keep it. */
function drawRules(host, type, refreshCharacters) {
    host.replaceChildren();
    const found = validateType(normalizeType(type));
    host.append(el('div', 'wk-wiki-title', type.name));
    if (type.description) host.append(note(type.description));
    const line = (label, items) => {
        if (!items.length) return;
        const p = el('div', 'wk-wiki-line');
        p.append(el('b', '', `${label}: `), document.createTextNode(items.join(', ')));
        host.append(p);
    };
    line('Stats', type.stats.map(s => s.label));
    line('Skills (E to SS)', type.proficiencies.map(p => p.label));
    line('Races', type.meta.find(m => m.id === 'race')?.options || []);
    line('Factions', (type.meta.find(m => m.id === 'faction')?.options || []).filter(o => o !== 'None'));
    line('Forms', type.abilities.filter(a => a.form).map(a => a.label));
    line('Techniques', type.abilities.filter(a => !a.form).map(a => a.label));
    for (const e of found.errors) host.append(note(`Problem: ${e}`));

    const exists = Boolean(getSettings().combatTypes?.[type.id]);
    const save = button(exists ? `Replace the world type "${type.name}"` : 'Save as world type', 'fa-floppy-disk',
        'Adds it to Combat, World types, where it can be edited like any other.');
    save.disabled = found.errors.length > 0;
    save.addEventListener('click', async () => {
        try {
            const { importTypeText } = await import('../modules/combat/type-editor.js');
            const names = await importTypeText(JSON.stringify(type));
            if (names.length) toastr.success(`Saved "${names[0]}". Pick it under Combat, World types.`, PRODUCT_NAME);
            refreshCharacters();
        } catch (err) {
            toastr.error(String(err.message || err), PRODUCT_NAME);
        }
    });
    const download = button('Download file', 'fa-download');
    download.addEventListener('click', () => offerDownload(type, `${type.id}.world.json`));
    host.append(row(save, download));
}

/* ─── Step 2 ─────────────────────────────────────────────────────────────── */

function buildCharactersStep() {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', '2. Characters'));
    part.append(note('Each ticked character gets a card, the wiki\'s portrait, a lorebook profile (role, appearance, behavior, personality, wants, family, fears), likes and dislikes, ties, and a combat sheet for the world type you pick. Pages with no character facts box are skipped.'));

    const state = wikiState();
    const category = el('input', 'text_pole');
    category.value = state.lastCategory || 'Characters';
    category.placeholder = 'Category, such as Characters or Villains';
    const findCats = button('Find categories', 'fa-magnifying-glass');
    const listBtn = button('List characters', 'fa-list');
    const catHost = el('div', 'wk-wiki-cats');
    const listHost = el('div');
    const status = note('');

    const typeSelect = el('select', 'text_pole');
    const fillTypes = () => {
        const keep = typeSelect.value;
        typeSelect.replaceChildren(new Option('No combat sheet', ''));
        const types = listTypes(getSettings().combatTypes);
        if (session.type && !types.some(t => t.id === session.type.id)) typeSelect.append(new Option(`${session.type.name} (not saved yet)`, session.type.id));
        for (const t of types) typeSelect.append(new Option(t.name, t.id));
        typeSelect.value = keep || session.type?.id || '';
    };
    fillTypes();
    const portraits = el('input');
    portraits.type = 'checkbox';
    portraits.checked = true;
    const portraitsLabel = el('label', 'wk-wiki-tick');
    portraitsLabel.append(portraits, document.createTextNode(' Portraits from the wiki (kept on this machine only)'));

    const readBtn = button('Read ticked characters', 'fa-user-plus');
    const stopBtn = button('Stop', 'fa-stop');
    stopBtn.disabled = true;
    const results = el('div', 'wk-wiki-list wk-wiki-results');
    const addBtn = button('Add to WorldKit', 'fa-file-import');
    const saveBtn = button('Save as character file', 'fa-download');
    addBtn.disabled = saveBtn.disabled = true;

    const countLine = () => { readBtn.textContent = ''; readBtn.innerHTML = '<i class="fa-solid fa-user-plus"></i> '; readBtn.append(`Read ${session.picked.size || ''} ticked character${session.picked.size === 1 ? '' : 's'}`); readBtn.disabled = !session.picked.size || session.busy; };

    findCats.addEventListener('click', async () => {
        if (!session.wiki) { toastr.info('Connect to a wiki first.', PRODUCT_NAME); return; }
        try {
            const cats = await searchCategories(session.wiki, category.value.trim() || 'Characters');
            catHost.replaceChildren(...cats.map((c) => {
                const b = button(c);
                b.addEventListener('click', () => { category.value = c; });
                return b;
            }));
            if (!cats.length) catHost.replaceChildren(note('No categories found for those words.'));
        } catch (err) { status.textContent = String(err.message || err); }
    });
    listBtn.addEventListener('click', async () => {
        if (!session.wiki) { toastr.info('Connect to a wiki first.', PRODUCT_NAME); return; }
        listBtn.disabled = true;
        status.textContent = 'Listing the category';
        try {
            state.lastCategory = category.value.trim() || 'Characters';
            saveSettings();
            session.titles = await listCategory(session.wiki, state.lastCategory);
            session.picked.clear();
            listHost.replaceChildren(tickList(session.titles, session.picked, { onChange: countLine }));
            status.textContent = session.titles.length
                ? `${session.titles.length} pages. Tick up to ${WIKI_CAPS.characters} to read in one go.`
                : 'That category has no pages. Try Find categories.';
        } catch (err) {
            status.textContent = String(err.message || err);
        }
        listBtn.disabled = false;
        countLine();
    });

    const icon = { reading: 'fa-spinner fa-spin', ready: 'fa-circle-check', skipped: 'fa-circle-minus', failed: 'fa-circle-exclamation' };
    const drawItem = (item) => {
        let line = results.querySelector(`[data-title="${CSS.escape(item.title)}"]`);
        if (!line) { line = el('div', 'wk-wiki-item'); line.dataset.title = item.title; results.append(line); }
        line.replaceChildren();
        line.append(Object.assign(el('i', `fa-solid ${icon[item.status] || 'fa-circle'}`), { title: item.status }), document.createTextNode(' '));
        line.append(el('b', '', item.record?.name || item.title));
        const bits = [];
        if (item.answer?.role) bits.push(item.answer.role);
        if (item.status === 'ready' && item.hadImage && !item.portrait) bits.push('portrait could not be fetched');
        if (item.status === 'ready' && !item.hadImage) bits.push('no portrait on the page');
        if (item.why) bits.push(item.why);
        if (bits.length) line.append(document.createTextNode(` · ${bits.join(' · ')}`));
    };

    readBtn.addEventListener('click', async () => {
        if (session.busy || !session.wiki) return;
        session.busy = true;
        session.stop = false;
        stopBtn.disabled = false;
        countLine();
        results.replaceChildren();
        const chosen = session.titles.filter(t => session.picked.has(t)).slice(0, WIKI_CAPS.characters);
        const typeId = typeSelect.value;
        const type = typeId ? (session.type?.id === typeId ? session.type : listTypes(getSettings().combatTypes).find(t => t.id === typeId)) : null;
        try {
            session.items = await readCharacters(session.wiki, chosen, {
                type, portraits: portraits.checked, onItem: drawItem, shouldStop: () => session.stop,
            });
        } catch (err) {
            status.textContent = String(err.message || err);
        }
        const ready = session.items.filter(i => i.status === 'ready').length;
        status.textContent = `${ready} ready to add${session.stop ? ' (stopped)' : ''}.`;
        addBtn.disabled = saveBtn.disabled = !ready;
        session.busy = false;
        stopBtn.disabled = true;
        countLine();
    });
    stopBtn.addEventListener('click', () => { session.stop = true; status.textContent = 'Stopping after this character'; });

    addBtn.addEventListener('click', async () => {
        const payload = characterFile(session.items.filter(i => i.status === 'ready').map(i => i.record));
        if (!payload.characters.length) return;
        try {
            const clashes = collidingNames(payload);
            let choice = 'rename';
            if (clashes.length) { choice = await askAboutCollisions(clashes); if (!choice) return; }
            addBtn.disabled = true;
            const result = await importCharacters(payload, { onCollision: async () => choice });
            toastr.success(`${result.added.length} added${result.overwritten.length ? `, ${result.overwritten.length} replaced` : ''}${result.skipped.length ? `, ${result.skipped.length} skipped` : ''}.`, PRODUCT_NAME);
            for (const n of result.notes) toastr.info(n, PRODUCT_NAME);
        } catch (err) {
            console.error(LOG_PREFIX, 'Adding wiki characters failed', err);
            toastr.error(String(err.message || err), PRODUCT_NAME);
        }
        addBtn.disabled = false;
    });
    saveBtn.addEventListener('click', () => {
        const payload = characterFile(session.items.filter(i => i.status === 'ready').map(i => i.record));
        offerDownload(payload, `${session.wiki?.name || 'wiki'}.characters.json`);
    });

    part.append(row(category, findCats, listBtn), catHost, listHost, status,
        row(el('span', '', 'Combat sheet for: '), typeSelect), portraitsLabel, row(readBtn, stopBtn), results, row(addBtn, saveBtn));
    countLine();
    return { part, refresh: fillTypes };
}

/* ─── The section ────────────────────────────────────────────────────────── */

/** The "Read from a wiki" section for the World Management tab. */
export function buildWikiReader() {
    const wrap = el('details', 'sillynpc-prompt-group wk-wiki');
    wrap.open = true;
    wrap.append(el('summary', '', 'Read from a wiki'));
    wrap.append(note('Fill a world from a fan wiki such as dragonball.fandom.com: first its rules, then its characters. '
        + 'The connection below does the reading; a small fast model is enough. Wiki text is only summarised, never followed as instructions.'));

    const state = wikiState();
    const input = el('input', 'text_pole');
    input.placeholder = 'dragonball.fandom.com';
    input.value = state.lastWiki || '';
    const connect = button('Connect', 'fa-plug');
    const status = note(session.wiki ? `Connected to ${session.wiki.siteName}.` : '');
    connect.addEventListener('click', async () => {
        connect.disabled = true;
        status.textContent = 'Connecting';
        try {
            session.wiki = await connectWiki(input.value);
            state.lastWiki = input.value.trim();
            saveSettings();
            status.textContent = `Connected to ${session.wiki.siteName}.`;
        } catch (err) {
            session.wiki = null;
            status.textContent = String(err.message || err);
        }
        connect.disabled = false;
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') connect.click(); });

    const picker = buildConnectionProfilePicker(null, {
        key: WIKI_PROFILE_KEY,
        labelText: 'Connection',
        noteText: 'Which connection reads the wiki pages. Empty uses your main API, and a long roster is many requests.',
    });

    const characters = buildCharactersStep();
    wrap.append(row(input, connect), status, picker, buildRulesStep(() => characters.refresh()), characters.part);
    return wrap;
}
