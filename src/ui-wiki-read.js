import { getSettings, saveSettings } from './settings.js';
import { PRODUCT_NAME, LOG_PREFIX } from './constants.js';
import { offerDownload } from './utils.js';
import { buildConnectionProfilePicker } from './ui-connection-profiles.js';
import { listTypes, validateType, normalizeType, typeToFile } from './combat-types.js';
import { withUserGear, withUserAbilities } from './combat-access.js';
import { importCharacters } from './character-transfer.js';
import { categoryFor, missingLikes, withKnownLikes } from './likes-pick-core.js';
import { addItemToDatabase, likeSources } from './likes-sources.js';
import { collidingNames, askAboutCollisions } from './ui-transfer.js';
import { characterFile, assembleGear, withGear, itemFile, copyWorldType, WIKI_CAPS } from './wiki-read-core.js';
import {
    WIKI_PROFILE_KEY, connectWiki, searchPages, searchCategories, listCategory, readWorldRules, readGear, readCharacters,
} from './wiki-read.js';

/**
 * Make from a wiki (fork).
 *
 *   1. World rules   find the wiki's pages on races, techniques, transformations, groups and power, tick
 *                    the useful ones, and the chosen connection sets out a combat world type in the same
 *                    format as the built-in Bleach and Fire Emblem worlds. Save it, then edit it under
 *                    World rules, like any other.
 *   2. Equipment     weapon kinds, named weapons and fight tools for the Combat tab, and an Item Database file,
 *                    each entry ticked before anything is added.
 *   3. Characters    list a category, tick characters, and each becomes a WorldKit character: card, portrait,
 *                    lorebook profile, likes, ties and a combat sheet for the chosen world rules. They go in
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
const session = { wiki: null, type: null, mode: 'use', worldId: '', titles: [], picked: new Set(), items: [], stop: false, busy: false };

/**
 * The steps keep their work in `session`, so it outlives a redraw of the tab; what draws it is the
 * copy of the step on screen now. Each build adds its hooks here, and a call goes to the copies on
 * the page (or, before any is on the page, to the newest): the settings search draws the tab
 * offscreen too, and a read that finishes after a redraw must show in the new copy, not the old.
 */
const hooks = { rules: [], chars: [] };
function addHooks(kind, entry) { hooks[kind].push(entry); }
function forLive(kind, fn) {
    const all = hooks[kind];
    const live = all.filter(h => h.part.isConnected);
    hooks[kind] = live.length ? live : all.slice(-1);
    for (const h of hooks[kind]) fn(h);
}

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

/* ─── Finding pages ──────────────────────────────────────────────────────── */

/**
 * Search the wiki for some topics and tick pages to read: the first result for each topic is ticked,
 * and any page can be added by its title. Shared by the world rules and the equipment steps.
 */
function pagePicker(topics, findLabel, findTitle) {
    const host = el('div');
    const listHost = el('div');
    const status = note('');
    const picked = new Set();
    let titles = [];
    let onChange = () => {};
    const draw = () => { listHost.replaceChildren(tickList(titles, picked, { onChange: () => onChange() })); onChange(); };

    const find = button(findLabel, 'fa-magnifying-glass', findTitle);
    find.addEventListener('click', async () => {
        if (!session.wiki) { toastr.info('Connect to a wiki first.', PRODUCT_NAME); return; }
        find.disabled = true;
        status.textContent = 'Searching the wiki';
        try {
            for (const topic of topics) {
                const hits = await searchPages(session.wiki, topic);
                hits.slice(0, 4).forEach((h, i) => { if (!titles.includes(h.title)) titles.push(h.title); if (i === 0) picked.add(h.title); });
            }
            status.textContent = titles.length ? `${titles.length} pages found. The first result for each topic is ticked; at most ${WIKI_CAPS.rulesPages} are read.` : 'Nothing found. Add pages by their titles.';
            draw();
        } catch (err) {
            status.textContent = String(err.message || err);
        }
        find.disabled = false;
    });
    const extra = el('input', 'text_pole');
    extra.placeholder = 'Add a page by its title';
    const addBtn = button('Add', 'fa-plus');
    addBtn.addEventListener('click', () => {
        const t = extra.value.trim();
        if (!t) return;
        if (!titles.includes(t)) titles.push(t);
        picked.add(t);
        extra.value = '';
        draw();
    });
    extra.addEventListener('keydown', (e) => { if (e.key === 'Enter') addBtn.click(); });
    host.append(row(find), listHost, row(extra, addBtn), status);
    return {
        element: host,
        chosen: () => titles.filter(t => picked.has(t)).slice(0, WIKI_CAPS.rulesPages),
        onChange: (fn) => { onChange = fn; },
    };
}

/**
 * Which world's rules the wiki is read into, shared by every step. Three ways to have one:
 *   use     a world type you already have, built-in or yours, as it is (your own Combat changes included)
 *   copy    a new world of yours, copied from one you have, to change under World rules
 *   new     read new world rules from the wiki (step 1), then save them
 * Characters need a saved world type: their combat sheets are written for it.
 */
function savedTypes() { return listTypes(getSettings().combatTypes); }

/** The world chosen, as { type, saved }, or null. Saved worlds come with your own changes applied. */
function currentWorld() {
    if (session.mode === 'new') {
        if (!session.type) return null;
        const saved = savedTypes().find(t => t.id === session.type.id && !t.builtin);
        return { type: session.type, saved: Boolean(saved) };
    }
    const found = savedTypes().find(t => t.id === session.worldId);
    return found ? { type: withUserGear(withUserAbilities(found)), saved: true } : null;
}

function buildWorldChooser(onChange) {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', 'World rules'));
    part.append(note('The rules the characters and equipment are read into. Use world rules you already have, copy a set to change, or read new rules from the wiki.'));
    const state = wikiState();
    const mode = el('select', 'text_pole');
    mode.append(new Option('Use world rules I have', 'use'), new Option('Copy world rules I have', 'copy'), new Option('Read new world rules from this wiki', 'new'));
    mode.value = ['use', 'copy', 'new'].includes(state.mode) ? state.mode : 'use';
    const worlds = el('select', 'text_pole');
    const copyName = el('input', 'text_pole');
    copyName.placeholder = 'Name for the copy';
    const makeCopy = button('Make the copy', 'fa-copy', 'Saves a copy as world rules of your own; change them under World rules.');
    const status = note('');

    const fillWorlds = () => {
        const keep = worlds.value || state.worldId || '';
        worlds.replaceChildren(new Option('Choose world rules', ''));
        for (const t of savedTypes()) worlds.append(new Option(`${t.name}${t.builtin ? ' (built-in)' : ''}`, t.id));
        worlds.value = [...worlds.options].some(o => o.value === keep) ? keep : '';
    };
    const sync = () => {
        session.mode = mode.value;
        session.worldId = mode.value === 'use' ? worlds.value : '';
        state.mode = mode.value;
        state.worldId = worlds.value;
        saveSettings();
        worlds.style.display = mode.value === 'new' ? 'none' : '';
        copyName.style.display = makeCopy.style.display = mode.value === 'copy' ? '' : 'none';
        forLive('rules', h => h.show(mode.value === 'new'));
        const world = currentWorld();
        status.textContent = mode.value === 'copy' ? 'Pick the world to copy, name the copy, and make it.'
            : mode.value === 'new' ? (world ? (world.saved ? `Using "${world.type.name}".` : `"${world.type.name}" is not saved yet: save it below before adding characters.`) : 'Read the world rules below, then save them.')
                : world ? `Using "${world.type.name}".` : 'Choose world rules.';
        onChange();
    };
    mode.addEventListener('change', sync);
    worlds.addEventListener('change', sync);
    makeCopy.addEventListener('click', async () => {
        const source = savedTypes().find(t => t.id === worlds.value);
        if (!source) { toastr.info('Pick the world rules to copy.', PRODUCT_NAME); return; }
        const effective = withUserGear(withUserAbilities(source));
        const copy = copyWorldType(typeToFile(effective), copyName.value, savedTypes().map(t => t.id));
        const { importTypeText } = await import('../modules/combat/type-editor.js');
        const names = await importTypeText(JSON.stringify(copy));
        if (!names.length) return;
        toastr.success(`Saved "${copy.name}". Change it under World rules.`, PRODUCT_NAME);
        copyName.value = '';
        fillWorlds();
        worlds.value = copy.id;
        mode.value = 'use';
        sync();
    });
    fillWorlds();
    part.append(row(mode, worlds), row(copyName, makeCopy), status);
    return { part, refresh: () => { fillWorlds(); sync(); }, sync };
}

/* ─── Step 1 ─────────────────────────────────────────────────────────────── */

function buildRulesStep(refreshOthers) {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', 'Read new world rules'));
    part.append(note('Races, techniques, transformations, groups and how strength is ranked, set out as world rules like the built-in Bleach and Fire Emblem ones.'));
    const pages = pagePicker(RULE_TOPICS, 'Find rule pages', 'Search the wiki for pages on races, techniques, transformations, groups and power levels.');
    const result = el('div', 'wk-wiki-result');
    const status = note('');
    const read = button('Read world rules', 'fa-book-open');
    read.disabled = true;
    pages.onChange(() => { read.disabled = !pages.chosen().length || session.busy; });

    read.addEventListener('click', async () => {
        if (session.busy) return;
        session.busy = true;
        read.disabled = true;
        result.replaceChildren();
        try {
            const { type, read: done } = await readWorldRules(session.wiki, pages.chosen(), { onProgress: (m) => { status.textContent = m; } });
            session.type = type;
            status.textContent = `Read ${done.length} page${done.length === 1 ? '' : 's'}.`;
            drawRules(result, type, refreshOthers);
            refreshOthers();
        } catch (err) {
            console.error(LOG_PREFIX, 'Reading world rules failed', err);
            status.textContent = String(err.message || err);
        }
        session.busy = false;
        read.disabled = !pages.chosen().length;
    });
    part.append(pages.element, row(read), status, result);
    addHooks('rules', {
        part,
        redraw: () => { if (session.type) drawRules(result, session.type, refreshOthers); },
        show: (show) => { part.style.display = show ? '' : 'none'; },
    });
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
    line('Weapon kinds', (type.gear?.kinds || []).map(k => k.label));
    line('Named weapons', (type.gear?.catalogue || []).map(i => i.name));
    line('Fight tools', (type.gear?.tools || []).map(t => t.label));
    for (const e of found.errors) host.append(note(`Problem: ${e}`));

    const exists = Boolean(getSettings().combatTypes?.[type.id]);
    const save = button(exists ? `Replace the world rules "${type.name}"` : 'Save as world rules', 'fa-floppy-disk',
        'Adds it to World rules, where it can be edited like any other.');
    save.disabled = found.errors.length > 0;
    save.addEventListener('click', async () => {
        try {
            const { importTypeText } = await import('../modules/combat/type-editor.js');
            const names = await importTypeText(JSON.stringify(type));
            if (names.length) toastr.success(`Saved "${names[0]}". It is in World rules now.`, PRODUCT_NAME);
            refreshCharacters();
        } catch (err) {
            toastr.error(String(err.message || err), PRODUCT_NAME);
        }
    });
    const download = button('Download file', 'fa-download');
    download.addEventListener('click', () => offerDownload(type, `${type.id}.world.json`));
    host.append(row(save, download));
}

/* ─── Equipment and items ────────────────────────────────────────────────── */

const GEAR_TOPICS = ['Equipment', 'Items', 'Weapons', 'Armor', 'Food'];

function buildGearStep(refreshOthers) {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', 'Equipment and items'));
    part.append(note('Weapon kinds, named weapons and fight tools for fights, and everything else a character could carry. It all goes into the Library: tick what to keep here, and add it in the last step.'));
    const pages = pagePicker(GEAR_TOPICS, 'Find equipment pages', 'Search the wiki for pages on equipment, items, weapons, armour and food.');
    const status = note('');
    const preview = el('div', 'wk-wiki-result');
    const read = button('Read equipment and items', 'fa-box-open');
    read.disabled = true;
    pages.onChange(() => { read.disabled = !pages.chosen().length || session.busy; });
    let draft = null;
    const add = el('div', 'wk-wiki-step');

    const group = (title, rows, label, detail) => {
        if (!rows.length) return;
        preview.append(el('div', 'wk-wiki-title', title));
        const box = el('div', 'wk-wiki-list');
        for (const r of rows) {
            const tick = el('label', 'wk-wiki-tick');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = r.ticked !== false;
            cb.addEventListener('change', () => { r.ticked = cb.checked; });
            const extra = detail(r);
            tick.append(cb, document.createTextNode(` ${label(r)}${extra ? ` · ${extra}` : ''}`));
            box.append(tick);
        }
        preview.append(box);
    };

    const drawPreview = () => {
        preview.replaceChildren();
        add.replaceChildren(el('h4', '', 'Equipment and items'));
        if (!draft) { add.append(note('None read. Go back to Items to read some.')); return; }
        group('Weapon kinds', draft.weaponKinds, r => r.label, r => `${r.hands === 2 ? 'two hands' : 'one hand'}, ${r.range}${r.skill ? `, ${r.skill}` : ''}`);
        group('Named weapons', draft.weapons, r => r.name, r => [r.kind, r.quality !== 'common' ? r.quality : '', r.owner].filter(Boolean).join(', '));
        group('Fight tools (used during a fight)', draft.tools, r => r.label, r => `${r.effect}, ${r.uses} use${r.uses === 1 ? '' : 's'}`);
        group('Items', draft.items, r => r.name, r => [r.category, r.stats].filter(Boolean).join(', '));

        const addGear = button('Add equipment to the world rules', 'fa-shield-halved',
            'Adds the ticked weapon kinds, named weapons and fight tools to the world rules picked above.');
        addGear.disabled = !(draft.weaponKinds.length || draft.weapons.length || draft.tools.length);
        addGear.addEventListener('click', () => addEquipment());
        const addItems = button('Add ticked items to the Library', 'fa-boxes-stacked');
        addItems.disabled = !draft.items.length;
        addItems.addEventListener('click', () => addToDatabase());
        const dlItems = button('Download items file', 'fa-download');
        dlItems.addEventListener('click', () => offerDownload(itemFile(draft, { wikiName: session.wiki?.siteName }), `${session.wiki?.name || 'wiki'}.items.json`));
        add.append(row(addGear, addItems, dlItems));
    };

    const addEquipment = async () => {
        const pick = currentWorld();
        if (!pick?.type) { toastr.info('Choose the world rules the equipment is for, in step 2, Rules.', PRODUCT_NAME); return; }
        const gear = assembleGear(draft, pick.type);
        const armed = withGear(pick.type, gear);
        const problems = validateType(normalizeType(armed)).errors;
        if (problems.length) { toastr.error(problems.join(' '), PRODUCT_NAME); return; }
        if (!pick.saved) {
            session.type = armed;
            forLive('rules', h => h.redraw());
            toastr.success(`Added to "${armed.name}". Save the world rules in step 2, Rules, to keep them.`, PRODUCT_NAME);
            return;
        }
        // A saved world, built-in or yours: the same place your own changes on the Combat tab go, so they can be edited or reset there.
        const access = await import('./combat-access.js');
        for (const k of gear.kinds) access.saveUserKind(pick.type.id, k);
        for (const t of gear.tools) access.saveUserTool(pick.type.id, t);
        for (const i of gear.catalogue) access.saveArmouryItem(pick.type.id, { ...i, id: '' });
        toastr.success(`Added ${gear.kinds.length} weapon kinds, ${gear.catalogue.length} named weapons and ${gear.tools.length} fight tools to "${pick.type.name}".`, PRODUCT_NAME);
    };

    const addToDatabase = async () => {
        const file = itemFile(draft, { wikiName: session.wiki?.siteName });
        if (!file.items.length) { toastr.info('No items are ticked.', PRODUCT_NAME); return; }
        try {
            const { mergeItemFile } = await import('./item-database.js');
            const { saveItemDatabase } = await import('./inventory.js');
            const { database, added, replaced } = mergeItemFile(getSettings().itemDatabase, file);
            getSettings().itemDatabase = database;
            saveItemDatabase();
            toastr.success(`${added} added, ${replaced} updated. Find them in the Library, under Items.`, PRODUCT_NAME);
        } catch (err) {
            toastr.error(String(err.message || err), PRODUCT_NAME);
        }
    };

    read.addEventListener('click', async () => {
        if (session.busy) return;
        session.busy = true;
        read.disabled = true;
        draft = null;
        drawPreview();
        try {
            const result = await readGear(session.wiki, pages.chosen(), { type: currentWorld()?.type || null, onProgress: (m) => { status.textContent = m; } });
            draft = result.draft;
            status.textContent = `Read ${result.read.length} page${result.read.length === 1 ? '' : 's'}. Untick anything you do not want.`;
            drawPreview();
        } catch (err) {
            console.error(LOG_PREFIX, 'Reading equipment failed', err);
            status.textContent = String(err.message || err);
        }
        session.busy = false;
        read.disabled = !pages.chosen().length;
    });

    part.append(pages.element, row(read), status, preview);
    drawPreview();
    return { part, add, refresh: () => {} };
}

/* ─── Step 2 ─────────────────────────────────────────────────────────────── */

function buildCharactersStep() {
    const part = el('div', 'wk-wiki-step');
    part.append(el('h4', '', 'Characters'));
    part.append(note('Each ticked character gets a card, the wiki\'s portrait, a lorebook profile (role, appearance, behavior, personality, wants, family, fears), likes and dislikes, ties, and a combat sheet for the chosen world type. Pages with no character facts box are skipped.'));
    const lock = note('');
    lock.className = 'notes wk-wiki-lock';

    const state = wikiState();
    const category = el('input', 'text_pole');
    category.value = state.lastCategory || 'Characters';
    category.placeholder = 'Category, such as Characters or Villains';
    const findCats = button('Find categories', 'fa-magnifying-glass');
    const listBtn = button('List characters', 'fa-list');
    const catHost = el('div', 'wk-wiki-cats');
    const listHost = el('div');
    const status = note('');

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

    // Likes are picked from the Item Database, so what a page names that it lacks is offered here first: nothing is added by itself.
    const likesHost = el('div');
    const addNote = note('');
    session.newItems ||= new Set();
    const readyRecords = () => session.items.filter(i => i.status === 'ready').map(i => i.record);
    const wanted = () => missingLikes(readyRecords(), likeSources()).filter(m => session.newItems.has(m.key));
    const drawLikes = () => {
        likesHost.replaceChildren();
        const missing = missingLikes(readyRecords(), likeSources());
        if (!missing.length) return;
        likesHost.append(note('These likes and dislikes are not in the Library. Tick the ones to add to it; the others are left off the characters.'));
        const box = el('div', 'wk-wiki-list');
        const boxes = [];
        for (const m of missing) {
            const tick = el('label', 'wk-wiki-tick');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = session.newItems.has(m.key);
            cb.addEventListener('change', () => { if (cb.checked) session.newItems.add(m.key); else session.newItems.delete(m.key); });
            tick.append(cb, document.createTextNode(` ${m.value} · ${m.kind}, ${m.who.join(', ')}`));
            boxes.push([m, cb]);
            box.append(tick);
        }
        const all = button('Tick all', 'fa-check-double');
        all.addEventListener('click', () => { for (const [m, cb] of boxes) { cb.checked = true; session.newItems.add(m.key); } });
        likesHost.append(box, row(all));
    };

    const countLine = () => {
        readBtn.textContent = '';
        readBtn.innerHTML = '<i class="fa-solid fa-user-plus"></i> ';
        readBtn.append(`Read ${session.picked.size || ''} ticked character${session.picked.size === 1 ? '' : 's'}`);
        // A world type must exist before characters are added: their combat sheets are written for it.
        const world = currentWorld();
        const ready = Boolean(world?.saved);
        lock.textContent = ready ? `Combat sheets are written for "${world.type.name}".`
            : world ? `Save "${world.type.name}" in step 2, Rules, before reading characters.`
                : 'Choose or save world rules in step 2, Rules, before reading characters.';
        readBtn.disabled = !ready || !session.picked.size || session.busy;
        const read = readyRecords();
        addNote.textContent = read.length ? `Ready to add: ${read.map(r => r.name).join(', ')}.` : 'None read. Go back to Characters to read some.';
        addBtn.disabled = saveBtn.disabled = !ready || !session.items.some(i => i.status === 'ready') || session.busy;
    };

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
        const world = currentWorld();
        if (!world?.saved) { session.busy = false; stopBtn.disabled = true; countLine(); return; }
        const type = world.type;
        session.items = [];
        session.newItems.clear();
        drawLikes();
        let said = '';
        try {
            session.items = await readCharacters(session.wiki, chosen, {
                type, portraits: portraits.checked,
                onItem: (item) => forLive('chars', h => h.drawItem(item)),
                shouldStop: () => session.stop,
            });
        } catch (err) {
            said = String(err.message || err);
        }
        const ready = session.items.filter(i => i.status === 'ready').length;
        session.busy = false;
        // To the copy on screen now, which may not be the one whose button started the read.
        forLive('chars', h => h.finish(said || `${ready} ready to add${session.stop ? ' (stopped)' : ''}.`));
    });
    stopBtn.addEventListener('click', () => { session.stop = true; status.textContent = 'Stopping after this character'; });

    addBtn.addEventListener('click', async () => {
        const payload = characterFile(withKnownLikes(readyRecords(), likeSources(), wanted().map(m => m.value)));
        if (!payload.characters.length) return;
        try {
            const clashes = collidingNames(payload);
            let choice = 'rename';
            if (clashes.length) { choice = await askAboutCollisions(clashes); if (!choice) return; }
            addBtn.disabled = true;
            const adding = wanted();
            const result = await importCharacters(payload, { onCollision: async () => choice });
            for (const m of adding) addItemToDatabase({ name: m.value, category: categoryFor(m.kind, likeSources()) });
            toastr.success(`${result.added.length} added${result.overwritten.length ? `, ${result.overwritten.length} replaced` : ''}${result.skipped.length ? `, ${result.skipped.length} skipped` : ''}.`, PRODUCT_NAME);
            for (const n of result.notes) toastr.info(n, PRODUCT_NAME);
            if (adding.length) toastr.success(`${adding.length} item${adding.length === 1 ? '' : 's'} added to the Library.`, PRODUCT_NAME);
            drawLikes();
        } catch (err) {
            console.error(LOG_PREFIX, 'Adding wiki characters failed', err);
            toastr.error(String(err.message || err), PRODUCT_NAME);
        }
        addBtn.disabled = false;
    });
    saveBtn.addEventListener('click', () => {
        const payload = characterFile(withKnownLikes(readyRecords(), likeSources(), wanted().map(m => m.value)));
        offerDownload(payload, `${session.wiki?.name || 'wiki'}.characters.json`);
    });

    part.append(row(category, findCats, listBtn), catHost, listHost, status,
        lock, portraitsLabel, row(readBtn, stopBtn), results);
    const add = el('div', 'wk-wiki-step');
    add.append(el('h4', '', 'Characters'), addNote, likesHost, row(addBtn, saveBtn));
    // What was listed, ticked and read before the tab was drawn again is shown again: the ticks
    // were kept and counted, but the list they were in had gone.
    if (session.titles.length) listHost.replaceChildren(tickList(session.titles, session.picked, { onChange: countLine }));
    for (const item of session.items) drawItem(item);
    drawLikes();
    stopBtn.disabled = !session.busy;
    if (session.busy) status.textContent = 'Reading';
    addHooks('chars', {
        part,
        drawItem,
        finish: (text) => { status.textContent = text; stopBtn.disabled = true; drawLikes(); countLine(); },
    });
    countLine();
    return { part, add, refresh: countLine };
}

/* ─── The section ────────────────────────────────────────────────────────── */

/** The Make from a wiki page: five steps, one at a time. What was read is kept while you go back and forth. */
export function buildWikiReader() {
    const wrap = el('div', 'wk-wiki');
    wrap.append(el('h3', 'sillynpc-section-title', 'Make from a wiki'));
    wrap.append(note('Fill a world from a fan wiki such as dragonball.fandom.com, one step at a time. Nothing is added until you press an Add or Save button. Wiki text is only summarised, never followed as instructions.'));

    const state = wikiState();
    const input = el('input', 'text_pole');
    input.placeholder = 'dragonball.fandom.com';
    input.value = state.lastWiki || '';
    const connect = button('Connect', 'fa-plug');
    let connected = () => {};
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
        connected();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') connect.click(); });

    const picker = buildConnectionProfilePicker(null, {
        key: WIKI_PROFILE_KEY,
        labelText: 'Connection',
        noteText: 'Which connection reads the wiki pages. Empty uses your main API, and a long roster is many requests.',
    });

    const characters = buildCharactersStep();
    const gear = buildGearStep(() => characters.refresh());
    const chooser = buildWorldChooser(() => { characters.refresh(); gear.refresh(); });
    const rules = buildRulesStep(() => chooser.refresh());
    const wikiStep = el('div', 'wk-wiki-step');
    wikiStep.append(row(input, connect), status, picker);
    const steps = [['Wiki', [wikiStep]], ['Rules', [chooser.part, rules]], ['Items', [gear.part]], ['Characters', [characters.part]], ['Add', [gear.add, characters.add]]];
    const bar = el('div', 'wk-wiki-steps');
    const foot = el('div', 'wk-wiki-nav');
    const back = button('Back', 'fa-arrow-left');
    const next = button('Next', 'fa-arrow-right');
    foot.append(back, next);
    const holders = steps.map(([, parts]) => { const h = el('div'); h.append(...parts); return h; });
    const go = (at) => {
        // Every step after the first reads from the wiki, so there has to be one.
        session.step = session.wiki ? Math.max(0, Math.min(steps.length - 1, at)) : 0;
        holders.forEach((h, i) => { h.style.display = i === session.step ? '' : 'none'; });
        bar.replaceChildren(...steps.map(([name], i) => {
            const b = el('button', '', `${i + 1}. ${name}`);
            b.type = 'button';
            b.disabled = i > 0 && !session.wiki;
            if (i === session.step) b.setAttribute('aria-current', 'step');
            b.addEventListener('click', () => go(i));
            return b;
        }));
        back.style.visibility = session.step ? '' : 'hidden';
        next.style.visibility = session.step < steps.length - 1 ? '' : 'hidden';
        next.disabled = !session.wiki;
    };
    back.addEventListener('click', () => go(session.step - 1));
    next.addEventListener('click', () => go(session.step + 1));
    connected = () => go(session.step);
    wrap.append(bar, ...holders, foot);
    chooser.sync();
    go(session.step || 0);
    return wrap;
}
