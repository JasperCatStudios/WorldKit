import { user_avatar, name1 } from '../../../../../script.js';
import { power_user } from '../../../../power-user.js';
import { getContext } from '../../../../st-context.js';
import { Popup } from '../../../../popup.js';
import { getSettings, saveSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { pickAndProcessImages } from './utils.js';
import { openLightbox } from './ui-portrait.js';
import { galleryOf, addGalleryPicture, saveGalleryEntry, removeGalleryPicture } from './gallery.js';
import { buildHostPortraitCard } from './ui-host-portrait.js';
import { isNsfwOn, describeReady, describePicture } from './gallery-phone.js';
import { cardNamed } from './who.js';
import { appOn } from './character-apps-core.js';
import {
    GALLERY_CATEGORIES, GALLERY_CATEGORY_LABELS, DESCRIPTION_MAX, PEOPLE_MAX, PLAYER_PREFIX,
    canBeNsfw, withCategory, withNsfw, withPerson, withoutPerson, withBox, boxFromPoints,
    describeForAI, filterGallery, appearancesOf, nsfwAllowed,
    withDating,
} from './gallery-core.js';

/**
 * The Gallery tab on a character's profile (fork): pictures that are not portraits, each with a category, an NSFW
 * badge (Selfie and Group only), who is in it and a short description.
 *
 * Who is where: in Tag mode the editor shows the picture with a box over each tagged person, and dragging over a
 * person marks them. The boxes are saved with the picture's details, never drawn on the file, and shown nowhere but
 * Tag mode. The AI reads them as words (see "What the AI reads" in the editor).
 *
 * Phase 2 adds Describe, which writes the description through the phone's connection profile (shown to keep or
 * drop, never saved by itself), and shows whether the NSFW switches in the phone settings let a picture go out.
 */

/** A checkbox with its words. `act(on)` runs when it changes. */
function tick(text, on, title, act) {
    const label = el('label', 'checkbox_label');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = on;
    box.addEventListener('change', () => act(box.checked));
    label.title = title;
    label.append(box, el('span', '', text));
    return label;
}

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, { icon, title, cls = '' } = {}) => {
    const b = el('button', `menu_button ${cls}`.trim());
    b.type = 'button';
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (label) b.append(document.createTextNode(icon ? ` ${label}` : label));
    if (title) b.title = title;
    return b;
};

/* ---- who can be in a picture ------------------------------------------------------- */

function personaKey() {
    return String(getContext()?.user_avatar || user_avatar || 'default_user.png');
}

function personaName(key = personaKey()) {
    return String(power_user?.personas?.[key] || (key === personaKey() ? (getContext()?.name1 || name1) : '') || 'the player');
}

/** The name for an id in a picture, or '' when it is no one known. */
export function galleryNameOf(id) {
    const key = String(id || '');
    if (key.startsWith(PLAYER_PREFIX)) return personaName(key.slice(PLAYER_PREFIX.length));
    return String((getSettings().characters || []).find(c => c.id === key)?.name || '');
}

/**
 * Who the drop-down offers: the open chat's cast, or with no chat open the owner's own world (their category), and
 * the player under the persona's name. Anyone already in the picture is kept on the list.
 */
function candidates(owner, entry) {
    const all = (getSettings().characters || []).filter(c => c?.id && c.name);
    const chatOpen = Boolean(getContext()?.chatId);
    let world = chatOpen ? getActiveCharacters() : (owner?.category ? all.filter(c => c.category === owner.category) : all);
    if (!world.length) world = all;
    const out = new Map();
    for (const c of world) out.set(c.id, c.name);
    out.set(`${PLAYER_PREFIX}${personaKey()}`, `${personaName()} (you)`);
    for (const p of entry?.people || []) if (!out.has(p.id)) out.set(p.id, galleryNameOf(p.id) || 'Someone removed');
    return [...out].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---- the tab ------------------------------------------------------------------------ */

/** Pictures shown unblurred this session, by id. */
const revealed = new Set();

/**
 * @param {object} char the card (character or the player's), mutated in place and saved
 * @returns {HTMLElement}
 */
export function buildGalleryCard(char) {
    const card = el('div', 'wk-gallery');
    const hosting = buildHostPortraitCard(char);
    if (hosting) card.append(hosting);
    card.append(el('p', 'notes',
        'Pictures of this character that are not portraits. Each one can have a category, who is in it and where, and a short description. '
        + 'Portraits stay on the portrait, and a portrait is never a gallery picture.'));

    const status = el('small', 'notes wk-gallery-status');
    status.setAttribute('role', 'status');
    const say = (text) => { status.textContent = text; };

    const state = { category: 'all', nsfw: 'show', editing: null };
    const body = el('div', 'wk-gallery-body');

    const toolbar = el('div', 'wk-gallery-toolbar');
    const upload = button('Add pictures', { icon: 'fa-upload', title: 'Upload one or more pictures into this gallery.' });
    upload.addEventListener('click', async () => {
        upload.disabled = true;
        try {
            const picked = await pickAndProcessImages({ fullSize: true });
            if (!picked.length) return;
            let added = 0;
            let first = null;
            for (const uri of picked) {
                try {
                    const entry = await addGalleryPicture(char, uri);
                    added++;
                    if (!first) first = entry;
                } catch (err) {
                    console.error('[Worldkit] gallery upload failed', err);
                }
            }
            say(added === picked.length ? `Added ${added} picture${added === 1 ? '' : 's'}.` : `Added ${added} of ${picked.length}. The rest could not be saved.`);
            // A new picture opens in the editor, Selfie picked, so it gets its details straight away.
            if (first) state.editing = first.id;
            draw();
        } finally {
            upload.disabled = false;
        }
    });

    const catSelect = el('select', 'text_pole wk-gallery-filter');
    catSelect.title = 'Show one category, or pictures of this character in other galleries.';
    for (const id of ['all', ...GALLERY_CATEGORIES, 'dating', 'appears']) {
        catSelect.append(new Option(id === 'all' ? 'All' : id === 'dating' ? 'Dating app photos' : id === 'appears' ? 'Appears in' : GALLERY_CATEGORY_LABELS[id], id));
    }
    catSelect.addEventListener('change', () => { state.category = catSelect.value; draw(); });

    const nsfwSelect = el('select', 'text_pole wk-gallery-filter');
    nsfwSelect.title = 'NSFW pictures: show them, hide them, or show only them.';
    for (const [id, label] of [['show', 'NSFW: show'], ['hide', 'NSFW: hide'], ['only', 'NSFW only']]) nsfwSelect.append(new Option(label, id));
    nsfwSelect.addEventListener('change', () => { state.nsfw = nsfwSelect.value; draw(); });

    const blurLabel = el('label', 'checkbox_label wk-gallery-blur');
    const blur = el('input');
    blur.type = 'checkbox';
    blur.checked = getSettings().galleryBlurNsfw !== false;
    blur.addEventListener('change', () => { getSettings().galleryBlurNsfw = blur.checked; saveSettings(); draw(); });
    blurLabel.title = 'Blur NSFW pictures in every gallery until you tap one.';
    blurLabel.append(blur, el('span', '', 'Blur NSFW'));

    toolbar.append(upload, catSelect, nsfwSelect, blurLabel);
    card.append(toolbar, status, body);

    const draw = () => {
        body.replaceChildren();
        const editing = state.editing && galleryOf(char).find(e => e.id === state.editing);
        if (editing) {
            toolbar.style.display = 'none';
            body.append(buildEditor(char, editing, {
                say,
                onClose: () => { state.editing = null; toolbar.style.display = ''; draw(); },
            }));
            return;
        }
        state.editing = null;
        toolbar.style.display = '';
        body.append(buildGrid(char, state, {
            onOpen: (id) => { state.editing = id; draw(); },
        }));
    };
    draw();
    return card;
}

function buildGrid(char, state, { onOpen }) {
    const appears = state.category === 'appears' && char.id ? appearancesOf(char.id, getSettings().characters) : [];
    const items = filterGallery(galleryOf(char), { category: state.category, nsfw: state.nsfw, appears });
    const grid = el('div', 'wk-gallery-grid');
    if (!items.length) {
        grid.append(el('small', 'notes', state.category === 'appears'
            ? 'No picture in another gallery has this character in it yet.'
            : galleryOf(char).length ? 'No pictures match these filters.' : 'No pictures yet. Press Add pictures to upload some.'));
        return grid;
    }
    const blurOn = getSettings().galleryBlurNsfw !== false;
    for (const { entry, owner, own } of items) {
        const tile = el('button', 'wk-gallery-tile');
        tile.type = 'button';
        const hidden = entry.nsfw && blurOn && !revealed.has(entry.id);
        const img = el('img');
        img.src = entry.file;
        img.alt = entry.description || GALLERY_CATEGORY_LABELS[entry.category];
        img.loading = 'lazy';
        if (hidden) img.classList.add('wk-gallery-blurred');
        tile.append(img);
        const badges = el('span', 'wk-gallery-badges');
        badges.append(el('span', 'wk-gallery-badge', GALLERY_CATEGORY_LABELS[entry.category]));
        if (entry.nsfw) badges.append(el('span', 'wk-gallery-badge wk-gallery-badge-nsfw', 'NSFW'));
        if (entry.dating) badges.append(el('span', 'wk-gallery-badge', 'Dating app'));
        if (!own && owner?.name) badges.append(el('span', 'wk-gallery-badge', `In ${owner.name}'s`));
        tile.append(badges);
        tile.title = hidden ? 'NSFW: tap to show' : own ? 'Open in the editor' : `In ${owner?.name || 'another'}'s gallery: tap to view`;
        tile.addEventListener('click', () => {
            if (hidden) { revealed.add(entry.id); img.classList.remove('wk-gallery-blurred'); tile.title = own ? 'Open in the editor' : 'Tap to view'; return; }
            if (own) onOpen(entry.id); else openLightbox(entry.file);
        });
        grid.append(tile);
    }
    return grid;
}

/* ---- the editor ---------------------------------------------------------------------- */

function buildEditor(char, start, { say, onClose }) {
    let entry = start;
    let tagMode = false;
    let tagging = '';
    const wrap = el('div', 'wk-gallery-editor');

    // Shared by every drawing of the fields, which a tick, a category or Tag mode redraws: a
    // description still waiting to be saved, and the Describe answer (it used to land in a
    // drawing already gone, and typed words were put back to the old text).
    let descTimer = null;
    let descPending = null;
    let describing = false;
    const suggestion = el('div', 'wk-gallery-suggestion');

    const commit = (next) => {
        clearTimeout(descTimer);
        if (descPending !== null && next.description === entry.description) next = { ...next, description: descPending, describedBy: 'hand' };
        descPending = null;
        const saved = saveGalleryEntry(char, next);
        if (saved) entry = saved;
        redraw();
    };

    const head = el('div', 'wk-gallery-editor-head');
    const back = button('Back to gallery', { icon: 'fa-arrow-left' });
    back.addEventListener('click', onClose);
    const tagToggle = button('Tag mode', { icon: 'fa-vector-square', title: 'Show the boxes, and drag over a person to mark where they are. Only you see the boxes, and only here.' });
    tagToggle.addEventListener('click', () => { tagMode = !tagMode; redraw(); });
    head.append(back, tagToggle);

    const stage = el('div', 'wk-gallery-stage');
    const img = el('img', 'wk-gallery-stage-img');
    img.src = entry.file;
    img.alt = entry.description || 'Gallery picture';
    img.draggable = false;
    const overlay = el('div', 'wk-gallery-overlay');
    stage.append(img, overlay);
    if (entry.nsfw && getSettings().galleryBlurNsfw !== false && !revealed.has(entry.id)) {
        img.classList.add('wk-gallery-blurred');
        img.title = 'NSFW: tap to show';
        img.addEventListener('click', () => { revealed.add(entry.id); img.classList.remove('wk-gallery-blurred'); img.title = ''; }, { once: true });
    }

    const tagBar = el('div', 'wk-gallery-tagbar');
    const fields = el('div', 'wk-gallery-fields');
    const preview = el('div', 'wk-gallery-preview');

    /* Drawing a box. Points are parts of the picture's shown size, so the box fits the picture at any size. */
    let drag = null;
    let ghost = null;
    const pointAt = (ev) => {
        const r = img.getBoundingClientRect();
        return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
    };
    const place = (node, box) => {
        node.style.left = `${box.x * 100}%`;
        node.style.top = `${box.y * 100}%`;
        node.style.width = `${box.w * 100}%`;
        node.style.height = `${box.h * 100}%`;
    };
    overlay.addEventListener('pointerdown', (ev) => {
        if (!tagMode || ev.button > 0) return;
        if (ev.target.closest?.('.wk-gallery-box-label')) return;
        if (!tagging) { say('Pick who you are tagging first, then drag over them.'); return; }
        ev.preventDefault();
        overlay.setPointerCapture?.(ev.pointerId);
        drag = pointAt(ev);
        ghost = el('div', 'wk-gallery-box wk-gallery-box-ghost');
        place(ghost, { ...drag, w: 0, h: 0 });
        overlay.append(ghost);
    });
    overlay.addEventListener('pointermove', (ev) => {
        if (!drag || !ghost) return;
        const p = pointAt(ev);
        place(ghost, { x: Math.min(drag.x, p.x), y: Math.min(drag.y, p.y), w: Math.abs(p.x - drag.x), h: Math.abs(p.y - drag.y) });
    });
    const finish = (ev) => {
        if (!drag) return;
        const box = boxFromPoints(drag, pointAt(ev));
        drag = null;
        ghost?.remove();
        ghost = null;
        if (!box) { say('That box was too small. Drag across the person.'); return; }
        commit(withBox(entry, tagging, box));
        say(`Marked ${galleryNameOf(tagging) || 'them'}.`);
    };
    overlay.addEventListener('pointerup', finish);
    overlay.addEventListener('pointercancel', () => { drag = null; ghost?.remove(); ghost = null; });

    const drawBoxes = () => {
        overlay.replaceChildren();
        overlay.classList.toggle('wk-gallery-overlay-on', tagMode);
        if (!tagMode) return;
        for (const p of entry.people) {
            if (!p.box) continue;
            const node = el('div', `wk-gallery-box${p.id === tagging ? ' wk-gallery-box-active' : ''}`);
            place(node, p.box);
            const label = el('button', 'wk-gallery-box-label', galleryNameOf(p.id) || 'Someone removed');
            label.type = 'button';
            label.title = 'Tag this person again';
            label.addEventListener('click', () => { tagging = p.id; redraw(); });
            node.append(label);
            overlay.append(node);
        }
    };

    const drawTagBar = () => {
        tagBar.replaceChildren();
        tagToggle.classList.toggle('active', tagMode);
        if (!tagMode) return;
        const label = el('label', 'wk-gallery-taglabel', 'Tagging');
        const pick = el('select', 'text_pole');
        pick.append(new Option('Pick who…', ''));
        for (const c of candidates(char, entry)) pick.append(new Option(c.name, c.id));
        pick.value = tagging;
        pick.addEventListener('change', () => { tagging = pick.value; drawBoxes(); });
        label.append(pick);
        tagBar.append(label, el('small', 'notes', 'Drag over the person to mark them. Drag again to move the box.'));
    };

    const drawFields = () => {
        fields.replaceChildren();

        // Category, and the NSFW badge where the category can carry it.
        const row = el('div', 'wk-gallery-row');
        const cat = el('select', 'text_pole');
        for (const id of GALLERY_CATEGORIES) cat.append(new Option(GALLERY_CATEGORY_LABELS[id], id));
        cat.value = entry.category;
        cat.addEventListener('change', () => commit(withCategory(entry, cat.value)));
        const catLabel = el('label', 'wk-gallery-field', 'Category');
        catLabel.append(cat);
        row.append(catLabel);
        if (canBeNsfw(entry.category)) {
            const nsfwLabel = el('label', 'checkbox_label');
            const box = el('input');
            box.type = 'checkbox';
            box.checked = entry.nsfw;
            box.addEventListener('change', () => commit(withNsfw(entry, box.checked)));
            nsfwLabel.title = 'Only Selfie and Group pictures can be marked NSFW.';
            nsfwLabel.append(box, el('span', '', 'NSFW'));
            row.append(nsfwLabel);
        }
        if (!entry.nsfw) row.append(tick('Dating app photo', entry.dating === true, 'Shows on Spark, the phone\'s dating app, on this character\'s swipe page.', (on) => commit(withDating(entry, on))));
        fields.append(row);
        // Spark shows nobody it is switched off for in their Apps tab, so a marked picture says so where it is marked.
        if (entry.dating && !char.isPlayer && (getSettings().characters || []).includes(char) && !appOn(char, 'spark')) {
            fields.append(el('small', 'notes wk-gallery-spark-note', `Spark is off for ${char.name}, so this picture is not shown there yet. Spark is switched on in their Apps tab, only for an adult, 18 or over.`));
        }
        if (entry.nsfw) {
            const blocked = [char.id, ...entry.people.map(p => p.id)]
                .filter((id, i, all) => id && !String(id).startsWith(PLAYER_PREFIX) && all.indexOf(id) === i && !isNsfwOn(id));
            fields.append(el('small', 'notes wk-gallery-nsfw-note', nsfwAllowed(entry, char.id, isNsfwOn)
                ? 'NSFW is on in the phone settings for everyone in this picture, so it may be sent and used.'
                : `This picture is never sent or used until NSFW is turned on in the phone settings for: ${blocked.map(id => galleryNameOf(id) || 'someone removed').join(', ')}.`));
        }

        // Who is in it.
        const who = el('div', 'wk-gallery-people');
        who.append(el('strong', '', 'In this picture'));
        const list = el('div', 'wk-gallery-people-list');
        if (!entry.people.length) list.append(el('small', 'notes', 'No one tagged yet.'));
        for (const p of entry.people) {
            const chip = el('span', 'wk-gallery-person');
            chip.append(el('span', '', galleryNameOf(p.id) || 'Someone removed'));
            chip.append(el('small', 'notes', p.box ? ' · marked' : ' · not marked'));
            if (p.box) {
                const clear = button('', { icon: 'fa-eraser', title: 'Clear where they are, keep them in the picture' });
                clear.setAttribute('aria-label', `Clear the box for ${galleryNameOf(p.id)}`);
                clear.addEventListener('click', () => commit(withBox(entry, p.id, null)));
                chip.append(clear);
            } else {
                const mark = button('', { icon: 'fa-vector-square', title: 'Mark where they are, in Tag mode' });
                mark.setAttribute('aria-label', `Mark where ${galleryNameOf(p.id)} is`);
                mark.addEventListener('click', () => { tagMode = true; tagging = p.id; redraw(); });
                chip.append(mark);
            }
            const x = button('', { icon: 'fa-xmark', title: 'Take them out of this picture' });
            x.setAttribute('aria-label', `Take ${galleryNameOf(p.id)} out of this picture`);
            x.addEventListener('click', () => commit(withoutPerson(entry, p.id)));
            chip.append(x);
            list.append(chip);
        }
        who.append(list);
        if (entry.people.length < PEOPLE_MAX) {
            const add = el('div', 'wk-gallery-row');
            const input = el('input', 'text_pole');
            input.type = 'search';
            input.placeholder = 'Add someone: type a name';
            const listId = `wk-gallery-people-${entry.id}`;
            const options = el('datalist');
            options.id = listId;
            const people = candidates(char, entry).filter(c => !entry.people.some(p => p.id === c.id));
            for (const c of people) options.append(new Option(c.name, c.name));
            input.setAttribute('list', listId);
            const take = () => {
                const typed = input.value.trim().toLowerCase();
                const hit = people.find(c => c.name.toLowerCase() === typed);
                if (!hit) { if (typed) say('No one by that name in this world.'); return; }
                commit(withPerson(entry, hit.id));
            };
            input.addEventListener('change', take);
            input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); take(); } });
            add.append(input, options);
            who.append(add);
        }
        fields.append(who);

        // The description, saved as it is typed.
        const descLabel = el('label', 'wk-gallery-field wk-gallery-desc', 'Description');
        const desc = el('textarea', 'text_pole');
        desc.rows = 3;
        desc.maxLength = DESCRIPTION_MAX;
        desc.placeholder = 'A short description, with names: what is in the picture.';
        desc.value = descPending ?? entry.description;
        desc.addEventListener('input', () => {
            clearTimeout(descTimer);
            descPending = desc.value;
            descTimer = setTimeout(() => {
                if (descPending === null) return;
                const saved = saveGalleryEntry(char, { ...entry, description: descPending, describedBy: 'hand' });
                descPending = null;
                if (saved) entry = saved;
                drawPreview();
            }, 400);
        });
        descLabel.append(desc);
        fields.append(descLabel);

        // Describe: the phone's connection writes one. It is shown to keep or drop, and only Keep saves it.
        const describeRow = el('div', 'wk-gallery-row');
        const describe = button('Describe', { icon: 'fa-wand-magic-sparkles', title: 'Write a description through the phone\'s connection profile. You see it before it is kept.' });
        const ready = describeReady();
        if (!ready.ok) describe.title = ready.why;
        describe.disabled = describing;
        describe.addEventListener('click', async () => {
            const now = describeReady();
            if (!now.ok) { say(now.why); return; }
            if (describing) return;
            describing = true;
            describe.disabled = true;
            suggestion.replaceChildren(el('small', 'notes', 'Asking the phone\'s model…'));
            try {
                const text = await describePicture(entry, galleryNameOf);
                suggestion.replaceChildren();
                suggestion.append(el('strong', '', 'Suggested description'));
                suggestion.append(el('div', 'wk-gallery-preview-text', text));
                const keep = button('Keep', { icon: 'fa-check', title: 'Use this description. You can still edit it.' });
                keep.addEventListener('click', () => {
                    clearTimeout(descTimer);
                    descPending = null;
                    suggestion.replaceChildren();
                    commit({ ...entry, description: text, describedBy: 'phone' });
                });
                const drop = button('Drop', { icon: 'fa-xmark', title: 'Keep the description as it was.' });
                drop.addEventListener('click', () => suggestion.replaceChildren());
                const bar = el('div', 'wk-gallery-row');
                bar.append(keep, drop);
                suggestion.append(bar);
            } catch (err) {
                suggestion.replaceChildren(el('small', 'notes', String(err?.message || err)));
            } finally {
                describing = false;
                // The button of the drawing now on screen, which may not be this one.
                for (const b of wrap.querySelectorAll('.wk-gallery-describe')) b.disabled = false;
                describe.disabled = false;
            }
        });
        describe.classList.add('wk-gallery-describe');
        describeRow.append(describe);
        if (entry.describedBy === 'phone' && entry.description) describeRow.append(el('small', 'notes', 'Written by the phone\'s model.'));
        fields.append(describeRow, suggestion);

        // How a drawn picture was made.
        if (entry.gen) {
            const made = el('details', 'wk-gallery-gen');
            const api = { comfy: 'ComfyUI', openai: 'OpenAI-style', openrouter: 'OpenRouter', sd: 'SillyTavern image generation' }[entry.gen.api] || entry.gen.api;
            made.append(el('summary', '', `Drawn by the phone with ${api}${entry.gen.workflow ? `, ${entry.gen.workflow}` : ''}`));
            if (entry.gen.prompt) {
                made.append(el('pre', 'wk-gallery-gen-prompt', entry.gen.prompt));
                const copy = button('Copy prompt', { icon: 'fa-copy' });
                copy.addEventListener('click', async () => {
                    try { await navigator.clipboard.writeText(entry.gen.prompt); say('Prompt copied.'); } catch { say('The browser did not allow copying.'); }
                });
                made.append(copy);
            }
            fields.append(made);
        }

        // Actions.
        const actions = el('div', 'wk-gallery-row');
        const view = button('Full size', { icon: 'fa-expand' });
        view.addEventListener('click', () => openLightbox(entry.file));
        const remove = button('Remove', { icon: 'fa-folder-minus', title: 'Take it out of this gallery and keep the file on disk.' });
        remove.addEventListener('click', async () => {
            await removeGalleryPicture(char, entry.id, { deleteFile: false });
            say('Taken out of the gallery. The file is still on disk.');
            onClose();
        });
        const erase = button('Delete', { icon: 'fa-trash', cls: 'redWarningBG', title: 'Take it out of this gallery and erase the file.' });
        erase.addEventListener('click', async () => {
            const ok = await Popup.show.confirm('Delete this picture?', 'It is taken out of this gallery and the file is erased. This cannot be undone.');
            if (!ok) return;
            const { deletedFile } = await removeGalleryPicture(char, entry.id, { deleteFile: true });
            say(deletedFile ? 'Deleted.' : 'Taken out of the gallery. The file is still on disk, because something else uses it or it could not be erased.');
            onClose();
        });
        actions.append(view, remove, erase);
        fields.append(actions);
    };

    const drawPreview = () => {
        preview.replaceChildren();
        preview.append(el('strong', '', 'What the AI reads'));
        preview.append(el('div', 'wk-gallery-preview-text', describeForAI(entry, galleryNameOf)));
        preview.append(el('small', 'notes', 'The AI gets these words with the picture. The boxes are never drawn on it.'));
    };

    const redraw = () => { drawBoxes(); drawTagBar(); drawFields(); drawPreview(); };

    wrap.append(head, tagBar, stage, fields, preview);
    redraw();
    return wrap;
}

/**
 * The phone's Pictures page shows the same gallery (fork, phase 2): the gallery card of the one
 * WorldKit character with this contact's name, mounted in `host`. Returns that character, or null
 * when no single character has the name (the phone then shows only its own pictures).
 */
export function mountGalleryForName(host, name) {
    if (!host) return null;
    const char = cardNamed(name);
    host.replaceChildren();
    if (!char) return null;
    host.append(buildGalleryCard(char));
    return char;
}
