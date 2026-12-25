import { folderFor } from './image-folders.js';
import { getRequestHeaders } from '../../../../../script.js';
import { MOVING_MAX_BYTES, readMovingPack } from './moving-portrait-core.js';
import { createMovingPortrait, loadMovingPack } from './moving-portrait.js';
import { saveBase64AsFile } from '../../../../utils.js';
import { getSettings, saveSettings } from './settings.js';
import { pickAndProcessImage } from './utils.js';
import { canonicalPortraitPath, ownerKey } from './portraits-core.js';
import { galleryOf } from './gallery.js';
import { hostPortraitFocus, hostPortraitOf, HOST_PORTRAIT_SIZE } from './host-portrait-core.js';

/**
 * The Tea Time and Share a Meal portrait, at the top of the Gallery tab (fork): upload one, take one of the character's own
 * pictures, or give an address. Without one those screens use the ordinary portrait. Kept on the card as `teaPortrait`.
 * A moving portrait (one file, see moving-portrait-core.js) can be added too; it takes the picture's place and is kept as `teaMoving`.
 */

/** Uploads have a folder of their own, so the portrait tools (Find lost, Delete all) never take them for portraits. */
export const HOST_PORTRAIT_FOLDER = 'world-kit-tea';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, icon, title, onClick) => {
    const b = el('button', 'menu_button');
    b.type = 'button';
    b.title = title;
    b.append(el('i', `fa-solid ${icon}`), document.createTextNode(` ${label}`));
    b.addEventListener('click', onClick);
    return b;
};

/** Writes a picked picture to disk and gives its path. Throws when it cannot be saved. */
async function saveHostPortrait(char, dataUri) {
    const match = /^data:image\/([a-z0-9+.-]+);base64,(.+)$/i.exec(dataUri);
    if (!match) throw new Error('That file is not a picture.');
    const format = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase().replace(/\+.*$/, '');
    const path = canonicalPortraitPath(await saveBase64AsFile(match[2], folderFor(char, HOST_PORTRAIT_FOLDER), `${ownerKey(char)}_tea_${Date.now()}`, format));
    if (!path) throw new Error('SillyTavern did not say where it saved the picture.');
    return path;
}

/** Writes a moving portrait file to disk and gives its path. */
async function saveMoving(char, text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const response = await fetch('/api/files/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: `worldkit-moving-${ownerKey(char).replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}.json`, data: btoa(binary) }),
    });
    if (!response.ok) throw new Error(`SillyTavern refused the file (HTTP ${response.status}).`);
    const { path } = await response.json();
    if (!path) throw new Error('SillyTavern did not say where it saved the file.');
    return String(path).startsWith('/') ? path : `/${path}`;
}

/** The moving portrait: add a file, see it move, or take it off. */
function buildMovingRow(char) {
    const row = el('div', 'wk-hostportrait-moving');
    const view = el('div', 'wk-hostportrait-movingview');
    const status = el('small', 'notes');
    status.setAttribute('role', 'status');
    const input = el('input');
    input.type = 'file';
    input.hidden = true;
    input.setAttribute('aria-label', 'Moving portrait file');
    const add = button('Add a moving portrait', 'fa-wand-magic-sparkles', 'Choose a moving portrait file from this device.', () => input.click());
    const remove = button('Remove it', 'fa-xmark', 'Go back to the still picture. The file is kept.', () => { delete char.teaMoving; saveSettings(); show(); });
    let shown = 0;
    const show = async () => {
        const mine = ++shown;
        remove.hidden = !char.teaMoving;
        view.hidden = !char.teaMoving;
        view.replaceChildren();
        status.textContent = char.teaMoving ? 'It takes the picture\u2019s place on those two screens, and stands beside the chat when expression sprites are on.' : 'One file that makes the guest breathe, blink and talk at the table. The Expression Animator makes one from ordinary expression pictures: Content Kit, Tools.';
        if (!char.teaMoving) return;
        try {
            const made = await createMovingPortrait(await loadMovingPack(char.teaMoving), { label: `${char.name || 'The character'}, moving` });
            if (mine !== shown || !view.isConnected) { made.stop(); return; }
            view.replaceChildren(made.el);
            made.start();
        } catch (err) {
            console.warn('[Worldkit] The moving portrait could not be shown', err);
            if (mine !== shown) return;
            view.hidden = true;
            status.textContent = `It could not be shown, so the picture is used: ${err?.message || err}`;
        }
    };
    input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        add.disabled = true;
        try {
            if (file.size > MOVING_MAX_BYTES) throw new Error('That file is too large.');
            const text = await file.text();
            let raw;
            try { raw = JSON.parse(text); } catch { throw new Error('That file is not a WorldKit moving portrait.'); }
            readMovingPack(raw);
            char.teaMoving = await saveMoving(char, text);
            saveSettings();
            await show();
        } catch (err) {
            console.error('[Worldkit] Moving portrait upload failed', err);
            toastr.error(String(err?.message || err), 'Worldkit');
        } finally {
            add.disabled = false;
        }
    });
    const side = el('div', 'wk-hostportrait-side');
    const buttons = el('div', 'wk-hostportrait-buttons');
    buttons.append(add, remove, input);
    side.append(buttons, status);
    row.append(view, side);
    // Drawn once the page it belongs to is up.
    requestAnimationFrame(() => show());
    return row;
}

/** @returns {HTMLElement | null} Null for the player's own page: the guest is always a character. */
export function buildHostPortraitCard(char) {
    if (!(getSettings().characters || []).includes(char)) return null;
    const card = el('div', 'wk-hostportrait');
    card.append(el('strong', '', 'Tea Time and Share a Meal portrait'));

    const views = el('div', 'wk-hostportrait-views');
    const frames = [['computer', 'On a computer'], ['phone', 'On a phone']].map(([id, label]) => {
        const box = el('figure', `wk-hostportrait-view is-${id}`);
        const img = el('img');
        img.alt = `${char.name || 'The character'}, as shown ${label.toLowerCase()}`;
        img.addEventListener('load', () => { img.style.objectPosition = hostPortraitFocus(img.naturalWidth, img.naturalHeight)[id]; });
        img.addEventListener('error', () => { img.hidden = true; });
        box.append(img, el('figcaption', 'notes', label));
        views.append(box);
        return img;
    });

    const status = el('small', 'notes');
    status.setAttribute('role', 'status');
    const address = el('input', 'text_pole');
    address.type = 'text';
    address.maxLength = 300;
    address.placeholder = 'Or a picture address';
    address.setAttribute('aria-label', 'Tea Time and Share a Meal portrait address');

    const choices = el('div', 'wk-hostportrait-choices');
    choices.hidden = true;

    const show = () => {
        const url = hostPortraitOf(char);
        for (const img of frames) { img.hidden = !url; if (url && img.getAttribute('src') !== url) img.src = url; }
        clear.disabled = !char.teaPortrait;
        status.textContent = char.teaPortrait ? 'This picture is used only on those two screens.' : url ? 'Using the ordinary portrait.' : 'No picture yet.';
    };
    const set = (path) => {
        const v = String(path || '').trim().slice(0, 300);
        if (v) char.teaPortrait = v; else delete char.teaPortrait;
        saveSettings();
        show();
    };

    const upload = button('Upload', 'fa-upload', 'Choose a picture from this device.', async () => {
        upload.disabled = true;
        try {
            const picked = await pickAndProcessImage({ fullSize: true });
            if (!picked) return;
            set(await saveHostPortrait(char, picked));
            address.value = char.teaPortrait;
            choices.hidden = true;
        } catch (err) {
            console.error('[Worldkit] Tea Time portrait upload failed', err);
            toastr.error(`The picture could not be saved: ${err?.message || err}`, 'Worldkit');
        } finally {
            upload.disabled = false;
        }
    });
    const choose = button('Choose from their pictures', 'fa-images', 'Use a portrait or gallery picture this character already has.', () => {
        choices.hidden = !choices.hidden;
        if (choices.hidden) return;
        choices.replaceChildren();
        const own = [...new Set([...(char.images || []), char.imageUrl, ...galleryOf(char).filter(e => !e.nsfw).map(e => e.file)].filter(p => p && !String(p).startsWith('data:')))];
        if (!own.length) choices.append(el('small', 'notes', 'They have no pictures yet.'));
        for (const path of own) {
            const pick = el('button', 'wk-hostportrait-choice');
            pick.type = 'button';
            pick.title = 'Use this picture';
            pick.setAttribute('aria-label', `Use picture ${choices.children.length + 1}`);
            const img = el('img');
            img.alt = '';
            img.loading = 'lazy';
            img.src = path;
            pick.append(img);
            pick.addEventListener('click', () => { set(path); address.value = path; choices.hidden = true; });
            choices.append(pick);
        }
    });
    const clear = button('Use the ordinary portrait', 'fa-rotate-left', 'Stop using a separate picture on those screens. The file is kept.', () => { address.value = ''; set(''); });
    // Saved as typed; the box itself is never redrawn from here.
    address.value = char.teaPortrait || '';
    address.addEventListener('input', () => set(address.value));

    const buttons = el('div', 'wk-hostportrait-buttons');
    buttons.append(upload, choose, clear);
    const side = el('div', 'wk-hostportrait-side');
    side.append(buttons, address, status, el('small', 'notes', `Best size: ${HOST_PORTRAIT_SIZE.width} x ${HOST_PORTRAIT_SIZE.height}, upright, with the head and shoulders in the upper part and the face in the middle.`));
    const row = el('div', 'wk-hostportrait-row');
    row.append(views, side);
    card.append(row, choices);
    card.append(buildMovingRow(char));
    show();
    return card;
}
