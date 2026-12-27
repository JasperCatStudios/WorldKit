import { POPUP_TYPE, POPUP_RESULT, Popup } from '../../../../popup.js';
import { saveSettings, getSettings } from './settings.js';
import { redrawWhenIdle } from './ui-edit-guard.js';
import { sceneFold } from './ui-scene-fold.js';
import { foldMenu, unfoldMenu, isMenuFolded, onMenuOpened } from './menu-fold.js';
import { getActiveCharacters } from './characters.js';
import { cardHaystack } from './ui-grid-filter.js';
import { sceneNames } from './scene-cast.js';
import { saveSceneSettings } from './scene-state.js';
import {
    spriteSettings, syncSceneSprites, scheduleDraw, spriteReport, onSpriteStatus, isPlacing, setPlacing,
    pickedSprite, pickSprite, setSpriteScale, resetSpritePlace, isVisualNovel,
    forgetSpriteFolders, describeFolder, readFolderNow, uploadSprite, deleteSprite,
    customExpressions, offeredLabels, addCustomExpression, removeCustomExpression,
    sceneSpriteList, setHiddenInChat, showEveryone, spritesActive, overlayFolderSprites,
} from './scene-sprites.js';
import {
    SPRITE_FILE_TYPES, folderFor, cleanFolder, repairPlacement, isDefaultPlacement, moveInOrder,
    expressionSlots, planUploads, spriteNameFor, sharingFolder, extensionOf, MAX_SHOWN_DEFAULT, MAX_SHOWN_PHONE,
    OVERLAY_KINDS, OVERLAYS, BUILTIN_OVERLAYS, normLabel,
} from './scene-sprites-core.js';

/**
 * The Expression sprites section of the Scene pane (fork). Draws only: the rules are in scene-sprites-core.js, the
 * page side in scene-sprites.js. Sliders and typing save as they move and redraw the sprites, never this section.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const button = (label, title, icon) => {
    const b = el('button', 'menu_button');
    b.type = 'button';
    if (icon) b.innerHTML = `<i class="fa-solid ${icon}"></i> `;
    b.append(document.createTextNode(label));
    if (title) b.title = title;
    return b;
};


/** The bar fold asked for while placing by hand (menu-fold.js), 0 when none. */
let placingFold = 0;
/** Whether the menu was a bar already when that fold was asked for: it is left a bar, not opened, at the end. */
let wasFolded = false;
/** The bar shown instead while placing with no menu open (from Who's showing), and how to take it away. */
let placingBar = null;

/**
 * Every "Place them by hand" button on the page says what pressing it does now. The pane can be
 * drawn again while placing (a Modules redraw), and placing can end from the folded menu's bar, so
 * a button's own label would go stale.
 */
// Placing can end without a press here (the menu closed, Escape, the sprites switched off): every button follows.
onSpriteStatus(() => {
    syncPlaceButtons();
    if (isPlacing()) return;
    placingBar?.remove();
    if (!placingFold) return;
    const id = placingFold;
    placingFold = 0;
    if (!wasFolded) unfoldMenu(id);
    else if (isMenuFolded(id)) foldMenu();
});
// The menu opening over the page covers the sprites and the bar.
onMenuOpened(() => { if (placingBar) setPlacing(false); });

const PLACING_TEXT = 'Drag a sprite to move it, tap it to change its size.';

/**
 * Lets the sprites be dragged and resized on the page. An open WorldKit menu folds to a bar for it, and opens again at
 * the end; with no menu open the same controls get a bar of their own. Either bar has Done placing.
 * @param {string} [id] whose size the bar starts on, '' for everyone; left out, whoever was picked last
 */
function startPlacing(id) {
    if (id !== undefined) pickSprite(id);
    if (isPlacing() && (placingBar || isMenuFolded(placingFold))) return;
    setPlacing(true);
    const spec = {
        text: PLACING_TEXT,
        content: placingControls(),
        // In Visual Novel mode the sprites stand above the chat, so the bar goes over the chat.
        low: isVisualNovel(),
        actions: [{ label: 'Done placing', icon: 'fa-check', run: () => setPlacing(false) }],
    };
    wasFolded = isMenuFolded();
    placingFold = foldMenu(spec);
    if (!placingFold) placingBar = showPlacingBar(spec.content);
}

/** The bar for placing with no menu open: the folded menu's bar in looks, on the page itself. */
function showPlacingBar(content) {
    const box = el('div', 'sillynpc-placing-bar');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Placing sprites');
    const bar = el('div', 'sillynpc-fold-bar');
    const done = button('Done placing', 'The sprites stay where you put them.', 'fa-check');
    done.addEventListener('click', () => setPlacing(false));
    bar.append(el('span', 'sillynpc-fold-text', PLACING_TEXT), content, done);
    box.append(bar);
    // Measured from the top, as the folded menu is: a phone's page is 0 high, so `bottom` has nothing to hold on to.
    const seat = () => { box.style.top = `${isVisualNovel() ? Math.max(44, window.innerHeight - box.offsetHeight - 12) : 44}px`; };
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(seat) : null;
    const stop = onSpriteStatus(seat);
    window.addEventListener('resize', seat);
    document.body.append(box);
    watch?.observe(bar);
    seat();
    // Off the message box, where a phone would keep its keyboard up over the sprites.
    done.focus({ preventScroll: true });
    return {
        remove() {
            placingBar = null;
            stop();
            watch?.disconnect();
            window.removeEventListener('resize', seat);
            box.remove();
        },
    };
}

function syncPlaceButtons() {
    for (const b of document.querySelectorAll('[data-place-toggle]')) {
        if (b.lastChild) b.lastChild.textContent = isPlacing() ? 'Done placing' : 'Place them by hand';
    }
}

function select(options, value, onChange) {
    const s = el('select', 'text_pole');
    for (const [v, label] of options) s.append(new Option(label, v));
    s.value = value;
    s.addEventListener('change', () => onChange(s.value));
    return s;
}

function slider(label, { min, max, step = 1, value, unit = '', hint = '' }, onInput) {
    const row = el('div', 'sillynpc-sprite-slider');
    const l = el('label', '', label);
    if (hint) row.title = hint;
    const input = el('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const out = el('output', '', `${value}${unit}`);
    input.addEventListener('input', () => { out.textContent = `${input.value}${unit}`; onInput(Number(input.value)); });
    row.append(l, input, out);
    return { row, input, out, set: (v) => { input.value = String(v); out.textContent = `${v}${unit}`; } };
}

/**
 * The size controls on the folded menu's bar while sprites are placed by hand: whose size, and a slider with a
 * smaller and a bigger button (a phone has no mouse wheel). Tapping a sprite on the page picks that person.
 */
function placingControls() {
    const box = el('div', 'sillynpc-placing-size');
    const s = spriteSettings();
    const who = el('select', 'text_pole');
    who.title = 'Whose size to change. Tapping a sprite picks that person.';
    const tall = () => (isVisualNovel() ? s.vn : s);
    const read = () => (pickedSprite() ? repairPlacement(s.place[pickedSprite()]).scale : tall().heightPct);
    const write = (v) => {
        const id = pickedSprite();
        if (id) { setSpriteScale(id, v); return; }
        tall().heightPct = Math.min(100, Math.max(15, v));
        saveSceneSettings();
        scheduleDraw(0);
    };
    const size = slider('Size', { min: 20, max: 300, step: 5, value: 100, unit: '%' }, write);
    size.input.setAttribute('aria-label', 'Size');
    const smaller = button('', 'Smaller', 'fa-minus');
    const bigger = button('', 'Bigger', 'fa-plus');
    smaller.addEventListener('click', () => write(read() - 5));
    bigger.addEventListener('click', () => write(read() + 5));
    size.input.before(smaller);
    size.input.after(bigger);
    const reset = button('Reset', 'This person\'s move, size and mirror go back to none.', 'fa-arrow-rotate-left');
    reset.addEventListener('click', () => { if (pickedSprite()) resetSpritePlace(pickedSprite()); });
    const note = el('small', 'notes');
    box.append(who, size.row, reset, note);

    let listed = null;
    const follow = (report) => {
        const shown = report?.shown || [];
        // Someone who left the scene cannot stay picked.
        if (pickedSprite() && !shown.some(x => x.id === pickedSprite())) { pickSprite(''); return; }
        const key = JSON.stringify(shown.map(x => [x.id, x.name]));
        if (key !== listed) {
            listed = key;
            who.replaceChildren(new Option('Everyone', ''), ...shown.map(x => new Option(x.name, x.id)));
        }
        who.value = pickedSprite();
        const one = Boolean(pickedSprite());
        reset.style.display = one ? '' : 'none';
        reset.disabled = !one || isDefaultPlacement(repairPlacement(s.place[pickedSprite()]));
        size.input.min = one ? '20' : '15';
        size.input.max = one ? '300' : '100';
        size.set(read());
        note.textContent = !shown.length ? 'Nobody is shown right now.'
            : !one && shown.some(x => x.shrink < 1) ? 'Already as big as fits side by side. Pick one person to go bigger.' : '';
    };
    who.addEventListener('change', () => pickSprite(who.value));
    const shown = spriteReport().shown || [];
    if (!shown.some(x => x.id === pickedSprite())) pickSprite(shown.length === 1 ? shown[0].id : '');
    follow(spriteReport());
    const stop = onSpriteStatus((report) => { if (isPlacing()) follow(report); else stop(); });
    return box;
}

/**
 * @param {HTMLElement} pane
 * @param {{ makeSwitch: (checked: boolean, onChange: (on: boolean) => void) => HTMLElement }} ctx
 */
/** What the Each person list is filtered to: kept across redraws, so the list never forgets it while you work in it. */
let castFilter = '';

/** Which people's sprite panels are open, kept across redraws for the session. */
const openPanels = new Set();
/** True while pictures are being sent, so a redraw does not take the progress line away. */
let busy = false;

/** Asks with a few buttons; Cancel (or closing) answers ''. */
async function ask(title, lines, choices) {
    const body = el('div');
    body.append(el('h3', '', title));
    for (const line of lines) if (line) body.append(el('p', '', line));
    let answer = '';
    const popup = new Popup(body, POPUP_TYPE.TEXT, '', {
        okButton: false,
        cancelButton: false,
        customButtons: [
            ...choices.map(([value, text]) => ({ text, result: POPUP_RESULT.AFFIRMATIVE, action: () => { answer = value; } })),
            { text: 'Cancel', result: POPUP_RESULT.NEGATIVE, action: () => { answer = ''; } },
        ],
    });
    await popup.show();
    return answer;
}

/** Opens the device's file picker (on a phone, the photo library or files) and gives back what was picked. */
function pickFiles({ multiple = false } = {}) {
    return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = ['image/*', ...SPRITE_FILE_TYPES].join(',');
        input.multiple = multiple;
        input.style.display = 'none';
        document.body.append(input);
        input.addEventListener('change', () => { resolve([...(input.files || [])]); input.remove(); }, { once: true });
        input.addEventListener('cancel', () => { resolve([]); input.remove(); }, { once: true });
        input.click();
    });
}

const whoElse = (names) => (names.length ? `${names.join(', ')} ${names.length === 1 ? 'uses' : 'use'} this folder too, so ${names.length === 1 ? 'they see' : 'they all see'} the change.` : '');

/**
 * One person's sprites: the 28 expressions as tiles, each with its picture or an empty slot. Tap a tile to add or
 * replace that expression's picture, or Upload several to send many at once (each named after its expression).
 */
function spritePanel(c, { onFolderChange }) {
    const panel = el('div', 'sillynpc-sprite-panel');
    const folder = folderFor(c);
    const others = sharingFolder(getSettings().characters || [], folder, c.id);
    const line = el('div', 'notes sillynpc-sprite-panel-status');

    const intro = el('small', 'notes');
    intro.textContent = `Pictures go into the SillyTavern sprite folder "${folder}", the same place Character Expressions puts them. `
        + 'Tap an expression to add its picture or replace it; your custom expressions come after the 28. '
        + 'Nothing is replaced or deleted without asking first.';
    panel.append(intro);
    if (others.length) {
        const shared = el('div', 'notes sillynpc-sprite-shared');
        shared.append(document.createTextNode(`${others.join(', ')} ${others.length === 1 ? 'uses' : 'use'} "${folder}" too: a picture added here shows for ${others.length === 1 ? 'them' : 'all of them'} as well. `));
        const own = button(`Give ${c.name} a folder of their own`, `Sets ${c.name}'s sprite folder to "${c.name}". The pictures in "${folder}" stay as they are.`, 'fa-folder-plus');
        own.addEventListener('click', () => {
            c.spriteFolder = cleanFolder(c.name);
            saveSettings();
            onFolderChange();
        });
        shared.append(own);
        panel.append(shared);
    }

    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;';
    const many = button('Upload several', 'Pick many pictures at once. Each goes to the expression its file is named after: joy.png to joy, smug.png to a custom smug.', 'fa-images');
    tools.append(many);
    panel.append(tools, line);
    const grid = el('div', 'sillynpc-sprite-grid');
    panel.append(grid);

    const say = (text) => { line.textContent = text; };

    async function drawGrid() {
        const list = await readFolderNow(folder);
        grid.replaceChildren();
        for (const slot of expressionSlots(list, customExpressions())) {
            const tile = el('div', `sillynpc-sprite-tile${slot.path ? '' : ' sillynpc-sprite-tile-empty'}${slot.custom ? ' sillynpc-sprite-tile-custom' : ''}`);
            const pick = el('button', 'sillynpc-sprite-tile-pick');
            pick.type = 'button';
            pick.title = slot.path ? `Replace ${slot.label}, or add another picture for it` : `Add a picture for ${slot.label}`;
            if (slot.path) {
                const img = el('img');
                img.src = slot.path;
                img.alt = slot.label;
                img.loading = 'lazy';
                pick.append(img);
            } else {
                pick.append(el('i', 'fa-solid fa-plus'));
            }
            pick.append(el('span', 'sillynpc-sprite-tile-label', slot.count > 1 ? `${slot.label} (${slot.count})` : slot.label));
            pick.addEventListener('click', () => addOne(slot.label));
            tile.append(pick);
            if (slot.path) {
                const del = el('button', 'sillynpc-sprite-tile-delete');
                del.type = 'button';
                del.title = `Delete the ${slot.label} picture`;
                del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
                del.addEventListener('click', () => removeOne(slot.label, slot.path));
                tile.append(del);
            }
            grid.append(tile);
        }
    }

    async function addOne(label) {
        if (busy) return;
        const [file] = await pickFiles();
        if (!file) return;
        if (!SPRITE_FILE_TYPES.includes(extensionOf(file.name))) { say(`${file.name} is not a picture SillyTavern takes (${SPRITE_FILE_TYPES.join(', ')}).`); return; }
        busy = true;
        try {
            const now = await readFolderNow(folder);
            const existing = now.filter(x => String(x.label).toLowerCase() === label);
            let mode = 'replace';
            if (existing.length) {
                mode = await ask(`${label} already has a picture`, [
                    `"${folder}" already has a picture for ${label}. Replacing it deletes the old picture; adding keeps both, and the old one stays the one shown.`,
                    whoElse(others),
                ], [['replace', `Replace ${label}`], ['add', 'Add as another']]);
                if (!mode) { say('Nothing was changed.'); return; }
            }
            const name = spriteNameFor(label, now.map(x => x.path), mode);
            say(`Sending ${file.name}…`);
            await uploadSprite(folder, label, file, name);
            say(mode === 'add' && existing.length ? `Added another ${label} picture (${name}).` : existing.length ? `Replaced the ${label} picture.` : `Added the ${label} picture.`);
        } catch (err) {
            say(`The picture was not added: ${err?.message || err}`);
        } finally {
            busy = false;
            drawGrid();
        }
    }

    async function removeOne(label, path) {
        if (busy) return;
        const file = String(path).split('?')[0].split('/').pop();
        const twins = await sameNameFiles(folder, file);
        const answer = await ask(`Delete ${file}?`, [
            `This deletes ${file} from the sprite folder "${folder}" for good. It cannot be undone from WorldKit.`,
            ...(twins.length ? [`SillyTavern deletes by name, so ${twins.join(', ')} ${twins.length === 1 ? 'goes' : 'go'} too.`] : []),
            whoElse(others),
        ], [['delete', 'Delete permanently']]);
        if (answer !== 'delete') { say('Nothing was deleted.'); return; }
        busy = true;
        try {
            await deleteSprite(folder, label, file.replace(/\.[^.]+$/, ''));
            say(`Deleted ${file}.`);
        } catch (err) {
            say(`Nothing was deleted: ${err?.message || err}`);
        } finally {
            busy = false;
            drawGrid();
        }
    }

    many.addEventListener('click', async () => {
        if (busy) return;
        const files = await pickFiles({ multiple: true });
        if (!files.length) return;
        busy = true;
        try {
            const now = await readFolderNow(folder);
            const plan = planUploads(files, now, offeredLabels());
            const skippedLines = plan.skipped.map(x => `Left out: ${x.name}, ${x.reason}.`);
            if (!plan.uploads.length) { say(skippedLines.join(' ') || 'Nothing to send.'); return; }
            let replace = true;
            if (plan.replacing.length) {
                const fresh = plan.uploads.length - plan.replacing.length;
                const answer = await ask(`Replace ${plan.replacing.length} ${plan.replacing.length === 1 ? 'picture' : 'pictures'}?`, [
                    `"${folder}" already has pictures for: ${plan.replacing.join(', ')}. Replacing deletes those old pictures.`,
                    fresh ? `${fresh} other ${fresh === 1 ? 'expression is' : 'expressions are'} new and ${fresh === 1 ? 'is' : 'are'} added either way.` : '',
                    whoElse(others),
                    ...skippedLines,
                ], [['replace', 'Replace them'], ...(fresh ? [['skip', 'Only add the new ones']] : [])]);
                if (!answer) { say('Nothing was changed.'); return; }
                replace = answer === 'replace';
            }
            const todo = plan.uploads.filter(u => replace || !plan.replacing.includes(u.label));
            let done = 0;
            const failed = [];
            for (const u of todo) {
                say(`Sending ${done + 1} of ${todo.length}: ${u.name}…`);
                try { await uploadSprite(folder, u.label, files[u.index], u.label); done++; } catch { failed.push(u.name); }
            }
            const kept = replace ? [] : plan.replacing;
            say([`Added or replaced ${done} of ${todo.length}.`, kept.length ? `Kept the old pictures for: ${kept.join(', ')}.` : '',
                failed.length ? `Not sent: ${failed.join(', ')}.` : '', ...skippedLines].filter(Boolean).join(' '));
        } catch (err) {
            say(`The pictures were not sent: ${err?.message || err}`);
        } finally {
            busy = false;
            drawGrid();
        }
    });

    drawGrid();
    return panel;
}

/**
 * Who's showing: everyone in the scene with a switch each. A switch takes effect at once and is kept with this chat,
 * since who crowds one scene says nothing about another story. Show everyone puts them all back.
 * With `onPlace` (the list opened from the chat) it can also start placing, everyone or one person, and reset places.
 * @param {{ onPlace?: (id: string) => void }} [opts]
 */
function whoIsShowingList({ onPlace } = {}) {
    const box = el('div', 'sillynpc-sprite-who');
    const list = el('div', 'sillynpc-sprite-who-list');
    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;';
    const all = button('Show everyone', 'Switches every sprite in this chat back on.', 'fa-eye');
    const none = button('Switch everyone off', 'Then switch on just the ones you want.', 'fa-eye-slash');
    tools.append(all, none);
    const place = button('Move and resize the sprites', 'Drag them on the page; a bar has their size and Done placing.', 'fa-up-down-left-right');
    const nobody = el('small', 'notes sillynpc-sprite-who-nobody');
    const resetAll = button('Reset everyone\'s place', 'Every person\'s own move, size and mirror go back to none, in every chat.', 'fa-arrow-rotate-left');
    if (onPlace) {
        place.classList.add('sillynpc-sprite-who-place');
        place.addEventListener('click', () => onPlace(''));
        resetAll.addEventListener('click', () => { resetSpritePlace(); draw(); });
        tools.append(resetAll);
        box.append(place, nobody);
    }
    box.append(list, tools);
    const draw = () => {
        const people = sceneSpriteList();
        list.replaceChildren();
        all.disabled = !people.some(p => p.off);
        none.disabled = !people.some(p => !p.off);
        place.disabled = !people.some(p => p.shown);
        nobody.textContent = place.disabled ? 'Nobody\'s sprite is on the page right now, so there is nothing to move.' : '';
        resetAll.disabled = !Object.keys(spriteSettings().place).length;
        if (!people.length) { list.append(el('small', 'notes', 'Nobody with a card is in the scene right now.')); return; }
        for (const p of people) {
            const row = el('label', 'sillynpc-sprite-who-row checkbox_label');
            const tick = el('input');
            tick.type = 'checkbox';
            tick.checked = !p.off;
            tick.addEventListener('change', () => { setHiddenInChat(p.id, !tick.checked); draw(); });
            row.append(tick, el('span', '', p.name), el('small', 'notes', p.why));
            if (!onPlace) { list.append(row); continue; }
            const line = el('div', 'sillynpc-sprite-who-line');
            line.append(row);
            if (p.moved) {
                const back = button('', `Reset ${p.name}'s place, size and mirror`, 'fa-arrow-rotate-left');
                back.setAttribute('aria-label', back.title);
                back.addEventListener('click', () => { resetSpritePlace(p.id); draw(); });
                line.append(back);
            }
            const move = button('Move', p.shown ? `Move or resize ${p.name}` : `${p.name}'s sprite is not on the page`, 'fa-up-down-left-right');
            move.setAttribute('aria-label', `Move ${p.name}`);
            move.disabled = !p.shown;
            move.addEventListener('click', () => onPlace(p.id));
            line.append(move);
            list.append(line);
        }
    };
    all.addEventListener('click', () => { showEveryone(); draw(); });
    none.addEventListener('click', () => { for (const p of sceneSpriteList()) setHiddenInChat(p.id, true); draw(); });
    draw();
    const stop = onSpriteStatus(() => {
        if (!box.isConnected) { stop(); return; }
        // A focused button (Show everyone) is no reason to skip it: only typing waits, and then
        // the list is drawn once the cursor leaves instead of never.
        redrawWhenIdle(box, draw);
    });
    return box;
}

/**
 * The marks above the head: one tile per kind, showing your own picture from the overlay folder or the built-in one.
 * Tap to use your own; the bin takes yours away so the built-in one shows again. A picture named after a feeling
 * (smug.png) is used for that feeling alone.
 */
function overlayPanel(fx) {
    const panel = el('div', 'sillynpc-sprite-panel');
    const line = el('div', 'notes sillynpc-sprite-panel-status');
    const grid = el('div', 'sillynpc-sprite-grid');
    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;';
    const many = button('Upload several', 'Each picture is used for the mark or the feeling its file is named after: heart.png, tear.png, smug.png.', 'fa-images');
    tools.append(many);
    panel.append(el('small', 'notes', `Your own marks go into the SillyTavern sprite folder "${fx.overlayFolder}". Use transparent pictures `
        + '(PNG or WebP). A mark you have not replaced is the built-in one. A picture named after a feeling (smug.png) is used '
        + 'for that feeling only, ahead of its kind.'), tools, line, grid);
    const say = (t) => { line.textContent = t; };
    const folder = fx.overlayFolder;

    async function drawGrid() {
        const own = await overlayFolderSprites();
        grid.replaceChildren();
        const names = [...OVERLAY_KINDS, ...[...new Set(own.map(x => String(x.label).toLowerCase()))].filter(l => !OVERLAY_KINDS.includes(l)).sort()];
        for (const kind of names) {
            const mine = own.find(x => String(x.label).toLowerCase() === kind);
            const tile = el('div', `sillynpc-sprite-tile${mine ? '' : ' sillynpc-sprite-tile-builtin'}`);
            const pick = el('button', 'sillynpc-sprite-tile-pick');
            pick.type = 'button';
            pick.title = OVERLAYS[kind] ? `${kind}: for ${OVERLAYS[kind].join(', ')}. Tap to use your own picture.` : `For the feeling ${kind}. Tap to replace it.`;
            const img = el('img');
            img.src = mine?.path || BUILTIN_OVERLAYS[kind] || '';
            img.alt = kind;
            pick.append(img, el('span', 'sillynpc-sprite-tile-label', mine ? kind : `${kind} (built in)`));
            pick.addEventListener('click', () => addOwn(kind, Boolean(mine)));
            tile.append(pick);
            if (mine) {
                const del = el('button', 'sillynpc-sprite-tile-delete');
                del.type = 'button';
                del.title = OVERLAYS[kind] ? `Delete your ${kind} picture; the built-in one shows again` : `Delete the ${kind} picture`;
                del.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
                del.addEventListener('click', () => removeOwn(kind, mine.path));
                tile.append(del);
            }
            grid.append(tile);
        }
    }
    async function addOwn(kind, has) {
        if (busy) return;
        const [file] = await pickFiles();
        if (!file) return;
        if (!SPRITE_FILE_TYPES.includes(extensionOf(file.name))) { say(`${file.name} is not a picture SillyTavern takes.`); return; }
        if (has) {
            const answer = await ask(`Replace your ${kind} mark?`, [`Replacing deletes the ${kind} picture you have in "${folder}".`], [['replace', `Replace ${kind}`]]);
            if (answer !== 'replace') { say('Nothing was changed.'); return; }
        }
        busy = true;
        try { await uploadSprite(folder, kind, file, kind); say(`Your ${kind} mark is in.`); } catch (err) { say(`Not added: ${err?.message || err}`); }
        finally { busy = false; drawGrid(); }
    }
    async function removeOwn(kind, path) {
        if (busy) return;
        const file = String(path).split('?')[0].split('/').pop();
        const twins = await sameNameFiles(folder, file);
        const answer = await ask(`Delete ${file}?`, [`This deletes ${file} from "${folder}" for good.${OVERLAYS[kind] ? ' The built-in mark shows again.' : ''}`,
            ...(twins.length ? [`SillyTavern deletes by name, so ${twins.join(', ')} ${twins.length === 1 ? 'goes' : 'go'} too.`] : [])], [['delete', 'Delete permanently']]);
        if (answer !== 'delete') { say('Nothing was deleted.'); return; }
        busy = true;
        try { await deleteSprite(folder, kind, file.replace(/\.[^.]+$/, '')); say(`Deleted ${file}.`); } catch (err) { say(`Nothing was deleted: ${err?.message || err}`); }
        finally { busy = false; drawGrid(); }
    }
    many.addEventListener('click', async () => {
        if (busy) return;
        const files = await pickFiles({ multiple: true });
        if (!files.length) return;
        busy = true;
        try {
            const own = await overlayFolderSprites();
            const have = new Set(own.map(x => String(x.label).toLowerCase()));
            const plan = [];
            const skipped = [];
            for (const f of files) {
                const name = normLabel(String(f.name).replace(/\.[^.]+$/, '').split(/[-.]/)[0]);
                if (!SPRITE_FILE_TYPES.includes(extensionOf(f.name)) || !name) { skipped.push(f.name); continue; }
                if (plan.some(x => x.name === name)) { skipped.push(f.name); continue; }
                plan.push({ name, f });
            }
            const replacing = plan.filter(x => have.has(x.name)).map(x => x.name);
            let replace = true;
            if (replacing.length) {
                const answer = await ask(`Replace ${replacing.length} of your marks?`, [`"${folder}" already has: ${replacing.join(', ')}. Replacing deletes those pictures.`],
                    [['replace', 'Replace them'], ...(plan.length > replacing.length ? [['skip', 'Only add the new ones']] : [])]);
                if (!answer) { say('Nothing was changed.'); return; }
                replace = answer === 'replace';
            }
            let done = 0;
            for (const x of plan.filter(x => replace || !replacing.includes(x.name))) {
                say(`Sending ${x.f.name}…`);
                try { await uploadSprite(folder, x.name, x.f, x.name); done++; } catch { skipped.push(x.f.name); }
            }
            say(`Added or replaced ${done}.${skipped.length ? ` Left out: ${skipped.join(', ')}.` : ''}`);
        } finally { busy = false; drawGrid(); }
    });
    drawGrid();
    return panel;
}

/** Other files in the folder with the same name but another extension (joy.webp beside joy.png): deleting one by name takes them all. */
async function sameNameFiles(folder, file) {
    try {
        const stem = String(file).replace(/\.[^.]+$/, '').toLowerCase();
        const list = await readFolderNow(folder);
        return [...new Set(list.map(x => String(x.path).split('?')[0].split('/').pop()))]
            .filter(f => f !== file && f.replace(/\.[^.]+$/, '').toLowerCase() === stem);
    } catch { return []; }
}

/** The quick list on its own, from the wand menu beside the chat box. Moving the sprites closes it, so the page is free. */
export async function openWhoIsShowing() {
    const body = el('div');
    let placeId = null;
    const popup = new Popup(body, POPUP_TYPE.TEXT, '', { okButton: 'Done', cancelButton: false });
    body.append(el('h3', '', 'Who\'s showing'));
    if (!spritesActive()) {
        body.append(el('p', '', 'Expression sprites are off. Switch them on in WorldKit, Modules, Scene, Expression sprites (the Scene module needs to be on too).'));
    } else {
        body.append(el('small', 'notes', 'Untick someone to take their sprite off. This is kept for this chat only; new people who join the scene show.'));
        body.append(whoIsShowingList({ onPlace: (id) => { placeId = id; popup.completeAffirmative(); } }));
    }
    await popup.show();
    if (placeId !== null && spritesActive()) startPlacing(placeId);
}

export function renderSpriteSection(pane, { makeSwitch }) {
    const s = spriteSettings();
    const change = () => { saveSceneSettings(); scheduleDraw(0); };

    const section = sceneFold('sprites', 'Expression sprites', {
        line: 'A sprite outside the chat for everyone in the scene.',
        main: { on: s.enabled, makeSwitch, set: (on) => { s.enabled = on; saveSceneSettings(); syncSceneSprites(); drawCast(); } },
    });
    pane.append(section.box);
    let at = section.body;
    /** The next part goes in a fold of its own. */
    const part = (key, title) => { const f = sceneFold(`sprites/${key}`, title, { inner: true }); section.body.append(f.box); at = f.body; };
    at.append(el('small', 'notes',
        'Shows an expression sprite outside the chat for everyone WorldKit has in the scene, the way SillyTavern\'s Character '
        + 'Expressions shows the sprite of the card you chat with. Who is in the scene comes from the speaker tags (⟦Name⟧) in '
        + 'the replies; someone who has not spoken for a few messages steps off. The pictures are SillyTavern\'s own sprite '
        + 'folders, the ones Character Expressions uses, and any number of characters can use the same folder. Add pictures '
        + 'here under each person\'s Sprites, or in Character Expressions. Nothing is replaced or deleted without asking first. '
        + 'Off by default, and it needs the Scene module on.'));

    const opt = (label, checked, onChange, hint) => {
        const row = el('label', 'sillynpc-pane-opt sillynpc-scene-opt');
        row.append(makeSwitch(checked, onChange), el('span', '', label));
        if (hint) row.title = hint;
        return row;
    };

    const status = el('div', 'notes sillynpc-sprite-status');
    status.style.cssText = 'margin: 6px 0; white-space: pre-line;';
    at.append(status);
    const drawStatus = (report = spriteReport()) => {
        if (!s.enabled) { status.textContent = 'Sprites are off.'; return; }
        status.textContent = report.lines.length ? report.lines.join('\n') : 'Nothing drawn yet: open a chat, or wait for the next reply.';
    };
    drawStatus();
    const stopListening = onSpriteStatus((r) => {
        if (!pane.isConnected) { stopListening(); return; }
        drawStatus(r);
    });

    /* ---- who is showing, in this chat ---- */
    part('who', 'Who\'s showing in this scene');
    at.append(el('small', 'notes', 'Untick someone to take their sprite off, for this chat only. The same list opens from '
        + '"Who\'s showing" in the wand menu beside the chat box, where you can move and resize the sprites too.'));
    at.append(whoIsShowingList());

    /* ---- where the row goes ---- */
    part('where', 'Where they stand and how big');
    /* ---- by hand ---- */
    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px;';
    const placeBtn = button(isPlacing() ? 'Done placing' : 'Place them by hand',
        'Drag a sprite on the page to move it (a finger works on a phone), and turn the mouse wheel over it to make it bigger or smaller (or use Size on the bar). Each person keeps their own place. Closing the menu or pressing Escape ends placing.',
        'fa-up-down-left-right');
    placeBtn.dataset.placeToggle = '';
    placeBtn.addEventListener('click', () => {
        // The sprites are on the page behind the menu, and the open menu stops the page being used:
        // it folds to a bar while they are placed, and Done placing on the bar opens it again.
        if (isPlacing()) setPlacing(false); else startPlacing();
    });
    const resetBtn = button('Reset everyone\'s place', 'Every person\'s own move, size and mirror go back to none. The settings for the whole row stay.', 'fa-arrow-rotate-left');
    resetBtn.addEventListener('click', () => { s.place = {}; change(); drawCast(); });
    tools.append(placeBtn, resetBtn);
    at.append(tools);

    const placeRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    placeRow.append(el('label', '', 'Side'), select([
        ['left', 'Left of the chat'], ['right', 'Right of the chat'], ['screen', 'The whole width, behind the chat'],
    ], s.area, (v) => { s.area = v; change(); }));
    placeRow.append(el('label', '', 'Line up'), select([
        ['center', 'In the middle'], ['start', 'From the left edge'], ['end', 'From the right edge'],
    ], s.align, (v) => { s.align = v; change(); }));
    at.append(placeRow);

    const sliders = [
        slider('Height', { min: 15, max: 100, value: s.heightPct, unit: '%', hint: 'How tall each sprite is, as a share of the screen\'s height.' }, (v) => { s.heightPct = v; change(); }),
        slider('Spacing', { min: -600, max: 600, step: 5, value: s.spacing, unit: 'px', hint: 'The gap between sprites. Below zero they overlap. A row too wide for its side is squeezed to fit.' }, (v) => { s.spacing = v; change(); }),
        slider('Move the row sideways', { min: -1500, max: 1500, step: 5, value: s.offsetX, unit: 'px' }, (v) => { s.offsetX = v; change(); }),
        slider('Raise the row', { min: -600, max: 1000, step: 5, value: s.offsetY, unit: 'px' }, (v) => { s.offsetY = v; change(); }),
        slider('Most shown at once', { min: 1, max: 12, value: s.maxShown, hint: 'With more people in the scene, whoever spoke most recently is shown.' }, (v) => { s.maxShown = v; s.maxShownSet = true; change(); }),
    ];
    for (const sl of sliders) at.append(sl.row);
    at.append(el('small', 'notes', `Most shown at once: ${MAX_SHOWN_DEFAULT} by default, and ${MAX_SHOWN_PHONE} is recommended on a phone, `
        + 'where more get too narrow to make out. With more people in the scene, whoever spoke most recently shows; '
        + 'Who\'s showing in this scene picks them by hand.'));

    /* ---- Visual Novel mode ---- */
    at.append(el('b', '', 'In Visual Novel mode'));
    at.append(el('small', 'notes', 'SillyTavern\'s Visual Novel mode (User Settings) moves the chat into a strip along the bottom, on a '
        + 'phone too. There the row spans the whole width, in the middle, whatever Side says above, and these two settings '
        + 'replace Height.'));
    const vnRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    vnRow.append(el('label', '', 'Stand'), select([
        ['above', 'On top of the chat strip, seen whole (best on a phone)'],
        ['behind', 'Behind the chat strip, tall, like SillyTavern\'s own'],
    ], s.vn.stand, (v) => { s.vn.stand = v; change(); }));
    at.append(vnRow);
    at.append(slider('Height in Visual Novel mode', { min: 15, max: 100, value: s.vn.heightPct, unit: '%',
        hint: 'On top of the chat: a share of the room above it. Behind it: a share of the screen.' }, (v) => { s.vn.heightPct = v; change(); }).row);

    const orderRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    orderRow.append(el('label', '', 'Order, left to right'), select([
        ['joined', 'As they joined the scene'], ['name', 'By name'], ['custom', 'My own order (the arrows under Each person)'],
    ], s.order, (v) => { s.order = v; change(); drawCast(); }));
    at.append(orderRow);

    /* ---- the expression ---- */
    part('expression', 'Which expression shows');
    const sourceRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    sourceRow.append(el('label', '', 'Read it from'), select([
        ['classifier', 'Each person\'s own lines, by SillyTavern\'s classifier, and their delivery tags'],
        ['tags', 'Delivery tags only ([excited], [cry]): no classifier requests'],
        ['none', 'Always the fallback'],
    ], s.source, (v) => { s.source = v; change(); }));
    const fallbackHost = el('span');
    const drawFallback = () => {
        const labels = offeredLabels();
        if (!labels.includes(s.fallback)) labels.push(s.fallback);
        fallbackHost.replaceChildren(select(labels.map(l => [l, l]), s.fallback, (v) => { s.fallback = v; change(); }));
    };
    drawFallback();
    sourceRow.append(el('label', '', 'Fallback'), fallbackHost);
    at.append(sourceRow);

    /* ---- custom expressions: Character Expressions' own list ---- */
    const customBox = el('div', 'sillynpc-sprite-custom');
    customBox.append(el('small', 'notes',
        'Custom expressions are Character Expressions\' own list, shared with it: a custom expression added here shows there '
        + 'too (after SillyTavern next redraws its settings). Each one gets a tile in every person\'s Sprites, a tag such as '
        + '[smug] picks it, and an LLM classifier is offered it the way Character Expressions offers it. '
        + 'The Local classifier only knows the 28.'));
    const chips = el('div', 'sillynpc-sprite-custom-list');
    const addRow = el('div', 'sillynpc-sprite-custom-add');
    const nameBox = el('input', 'text_pole');
    nameBox.type = 'text';
    nameBox.placeholder = 'New custom expression, such as smug';
    nameBox.autocomplete = 'off';
    const addBtn = button('Add', 'Adds it to Character Expressions\' custom expressions.', 'fa-plus');
    const customLine = el('small', 'notes sillynpc-sprite-custom-status');
    addRow.append(nameBox, addBtn);
    customBox.append(chips, addRow, customLine);
    at.append(customBox);
    const drawCustom = () => {
        chips.replaceChildren();
        const list = customExpressions();
        if (!list.length) chips.append(el('small', 'notes', 'No custom expressions yet.'));
        for (const name of list) {
            const chip = el('span', 'sillynpc-sprite-chip', name);
            const x = el('button', 'sillynpc-sprite-chip-remove');
            x.type = 'button';
            x.title = `Remove the custom expression ${name}`;
            x.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            x.addEventListener('click', async () => {
                const answer = await ask(`Remove the custom expression ${name}?`, [
                    `${name} stops being an expression that Character Expressions and WorldKit offer. Its pictures stay in every sprite folder, so adding ${name} again brings them back.`,
                    s.fallback === name ? `It is the fallback now, which goes back to neutral.` : '',
                ], [['remove', `Remove ${name}`]]);
                if (answer !== 'remove') { customLine.textContent = 'Nothing was removed.'; return; }
                removeCustomExpression(name);
                customLine.textContent = `Removed ${name}.`;
                drawCustom(); drawFallback(); drawCast();
            });
            chip.append(x);
            chips.append(chip);
        }
    };
    const addCustom = () => {
        const r = addCustomExpression(nameBox.value);
        customLine.textContent = r.ok ? `Added ${r.name}.` : r.reason;
        if (!r.ok) return;
        nameBox.value = '';
        drawCustom(); drawFallback(); drawCast();
    };
    addBtn.addEventListener('click', addCustom);
    nameBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } });
    drawCustom();
    at.append(el('small', 'notes',
        'The classifier is the one Character Expressions is set to use (Local, Extras, LLM or WebLLM). With Cognition\'s Check '
        + 'Emotions on, its label for each speaker is used, so nothing is asked twice. With an LLM classifier each label is '
        + 'one more request, so at most three speakers per reply are asked.'));

    part('look', 'Brightness, moves and marks');
    at.append(opt('Moving portraits for those who have one', s.moving, (on) => { s.moving = on; change(); drawCast(); },
        'They breathe, blink, change face and talk instead of a still sprite. Add one on the character\'s Gallery tab. Switch this off on a slow device.'));
    at.append(opt('Brighten whoever spoke last, dim the others', s.focusLatest, (on) => { s.focusLatest = on; change(); }));
    const dim = slider('Dim the others by', { min: 0, max: 90, value: s.dim, unit: '%' }, (v) => { s.dim = v; change(); });
    at.append(dim.row);
    at.append(opt('Hide SillyTavern\'s own expression sprite while these show', s.hideSillyTavern, (on) => { s.hideSillyTavern = on; change(); },
        'So the card you chat with is not drawn twice when Character Expressions is on too.'));

    /* ---- effects ---- */
    const fx = s.fx;
    at.append(el('small', 'notes', 'Moves and marks are light (no loops; a move plays once when an expression '
        + 'changes), and with reduced motion on, on the device or in SillyTavern, only fades are kept.'));
    at.append(opt('A small move when the expression changes', fx.moves, (on) => { fx.moves = on; change(); },
        'A hop for joy and excitement, a shake for anger, a slow sink for sadness and grief, a lean for admiration and love, a jolt for surprise and fear.'));
    at.append(opt('A mark beside the head for the feeling', fx.overlays, (on) => { fx.overlays = on; change(); },
        'A heart for love, sparkles for joy, a sweat drop for nerves, an anger mark, a question mark, an exclamation mark, a tear.'));
    at.append(opt('Keep the marks showing (otherwise they fade after a few seconds)', fx.overlayStay, (on) => { fx.overlayStay = on; change(); }));
    for (const sl of [
        slider('Mark size', { min: 6, max: 40, value: fx.overlaySize, unit: '%' }, (v) => { fx.overlaySize = v; change(); }),
        slider('Mark height', { min: -20, max: 80, value: fx.overlayY, unit: '%', hint: 'From the top of the sprite: raise or lower it to sit above the head.' }, (v) => { fx.overlayY = v; change(); }),
        slider('Mark sideways', { min: 0, max: 100, value: fx.overlayX, unit: '%', hint: 'Across the sprite: 50 is the middle, over the face on most pictures; higher is to the right of the head.' }, (v) => { fx.overlayX = v; change(); }),
    ]) at.append(sl.row);
    const markRow = el('div', 'sillynpc-sprite-row-head');
    const markFolder = el('input', 'text_pole');
    markFolder.type = 'text';
    markFolder.value = fx.overlayFolder;
    markFolder.title = 'The SillyTavern sprite folder your own marks are kept in. One set for every character.';
    const markBtn = button('Marks: use my own pictures', 'See the marks and swap in your own.', 'fa-icons');
    let markPanel = null;
    markBtn.addEventListener('click', () => {
        if (markPanel) { markPanel.remove(); markPanel = null; return; }
        markPanel = overlayPanel(fx);
        markRow.after(markPanel);
    });
    markFolder.addEventListener('change', () => {
        fx.overlayFolder = cleanFolder(markFolder.value) || 'WorldKit overlays';
        markFolder.value = fx.overlayFolder;
        change();
        if (markPanel) { markPanel.remove(); markPanel = overlayPanel(fx); markRow.after(markPanel); }
    });
    markRow.append(el('span', '', 'Marks folder'), markFolder, markBtn);
    at.append(markRow);


    /* ---- each person ---- */
    part('people', 'Each person: pictures, size and place');
    at.append(el('small', 'notes',
        'The people in this chat\'s cast, the ones in the scene first. A sprite folder is the name of a folder SillyTavern '
        + 'keeps sprites in (Character Expressions shows it as the character\'s name). Left empty, the folder named after '
        + 'the character is used. "Seraphina" uses SillyTavern\'s own Seraphina sprites.'));
    const find = el('input', 'text_pole sillynpc-sprite-find');
    find.type = 'search';
    find.placeholder = 'Find someone by name, other name or category';
    find.setAttribute('aria-label', 'Find someone in the list');
    find.autocomplete = 'off';
    find.value = castFilter;
    const findCount = el('small', 'notes sillynpc-sprite-find-count');
    const cast = el('div', 'sillynpc-sprite-cast');
    const rereadBtn = button('Read the sprite folders again', 'After adding or removing sprites in Character Expressions.', 'fa-rotate');
    rereadBtn.addEventListener('click', () => { forgetSpriteFolders(); drawCast(); });
    at.append(find, findCount, rereadBtn, cast);

    /** Hides the rows that do not answer the search, rather than redrawing, so typing never loses the box. */
    function applyCastFilter() {
        const needle = castFilter.trim().toLowerCase();
        const byId = new Map((getSettings().characters || []).map(c => [c.id, c]));
        const rows = [...cast.querySelectorAll('.sillynpc-sprite-row')];
        let shown = 0;
        for (const row of rows) {
            const c = byId.get(row.dataset.id);
            const match = !needle || (c && cardHaystack(c).includes(needle));
            row.style.display = match ? '' : 'none';
            if (match) shown++;
        }
        findCount.textContent = needle ? (shown ? `${shown} of ${rows.length} shown` : `Nobody in this chat's cast matches "${castFilter.trim()}".`) : '';
    }
    find.addEventListener('input', () => { castFilter = find.value; applyCastFilter(); });

    function drawCast() {
        const here = new Set(sceneNames().map(n => String(n).toLowerCase()));
        const people = getActiveCharacters().filter(c => c?.id && c.name)
            .map((c, i) => ({ c, i, here: here.has(c.name.toLowerCase()) }))
            .sort((a, b) => Number(b.here) - Number(a.here) || a.i - b.i);
        cast.replaceChildren();
        if (!people.length) { cast.append(el('small', 'notes', 'This chat has no characters in its cast yet.')); return; }
        const ids = people.map(p => p.c.id);
        for (const { c, here: inScene } of people) {
            const row = el('div', 'sillynpc-sprite-row');
            row.dataset.id = c.id;
            const head = el('div', 'sillynpc-sprite-row-head');
            head.append(el('b', '', c.name), el('span', 'notes', inScene ? 'in the scene' : 'not in the scene'));
            const folder = el('input', 'text_pole');
            folder.type = 'text';
            folder.placeholder = c.name;
            folder.value = String(c.spriteFolder || '');
            folder.title = 'The SillyTavern sprite folder this person\'s sprites come from.';
            const count = el('small', 'notes');
            const countFor = () => {
                const f = folderFor(c);
                if (s.moving && c.teaMoving) { count.textContent = 'uses their moving portrait'; return; }
                count.textContent = '…';
                describeFolder(f).then(({ count: n }) => {
                    count.textContent = n ? `"${f}": ${n} sprites` : `"${f}" has no sprites`;
                }).catch(() => { count.textContent = ''; });
            };
            folder.addEventListener('change', () => {
                const v = cleanFolder(folder.value);
                folder.value = v;
                if (v) c.spriteFolder = v; else delete c.spriteFolder;
                saveSettings();
                countFor();
                scheduleDraw(0);
                if (openPanels.has(c.id)) drawCast();
            });
            head.append(el('span', '', 'Sprite folder'), folder, count);

            if (s.order === 'custom') {
                const left = button('', 'Further left', 'fa-arrow-left');
                const right = button('', 'Further right', 'fa-arrow-right');
                left.addEventListener('click', () => { s.customOrder = moveInOrder(s.customOrder, ids, c.id, -1); change(); });
                right.addEventListener('click', () => { s.customOrder = moveInOrder(s.customOrder, ids, c.id, +1); change(); });
                head.append(left, right);
            }
            row.append(head);

            const p = repairPlacement(s.place[c.id]);
            const keep = (next) => {
                const fixed = repairPlacement(next);
                if (isDefaultPlacement(fixed)) delete s.place[c.id]; else s.place[c.id] = fixed;
                change();
            };
            const size = slider('Size', { min: 20, max: 300, step: 5, value: p.scale, unit: '%' }, (v) => keep({ ...repairPlacement(s.place[c.id]), scale: v }));
            const nx = slider('Move sideways', { min: -1500, max: 1500, step: 5, value: p.x, unit: 'px' }, (v) => keep({ ...repairPlacement(s.place[c.id]), x: v }));
            const ny = slider('Move up', { min: -600, max: 1000, step: 5, value: p.y, unit: 'px' }, (v) => keep({ ...repairPlacement(s.place[c.id]), y: v }));
            const flip = el('label', 'checkbox_label');
            const flipBox = el('input');
            flipBox.type = 'checkbox';
            flipBox.checked = p.flip;
            flipBox.addEventListener('change', () => keep({ ...repairPlacement(s.place[c.id]), flip: flipBox.checked }));
            flip.append(flipBox, el('span', '', 'Mirror (face the other way)'));
            const reset = button('Reset', 'This person\'s move, size and mirror go back to none.', 'fa-arrow-rotate-left');
            reset.addEventListener('click', () => {
                delete s.place[c.id]; change();
                size.set(100); nx.set(0); ny.set(0); flipBox.checked = false;
            });
            const spritesBtn = button(openPanels.has(c.id) ? 'Hide the sprites' : 'Sprites: add or change pictures',
                'See this person\'s 28 expressions and upload pictures for them from this device.', 'fa-image');
            row.append(size.row, nx.row, ny.row, flip, reset, spritesBtn);
            let panel = null;
            const showPanel = () => {
                panel?.remove();
                panel = spritePanel(c, { onFolderChange: () => { folder.value = String(c.spriteFolder || ''); countFor(); scheduleDraw(0); showPanel(); } });
                row.append(panel);
            };
            if (openPanels.has(c.id)) showPanel();
            spritesBtn.addEventListener('click', () => {
                if (openPanels.has(c.id)) { openPanels.delete(c.id); panel?.remove(); panel = null; }
                else { openPanels.add(c.id); showPanel(); }
                spritesBtn.lastChild.textContent = openPanels.has(c.id) ? 'Hide the sprites' : 'Sprites: add or change pictures';
            });
            cast.append(row);
            countFor();
        }
        applyCastFilter();
    }
    drawCast();

    // A drag on the page changes a person's place: the sliders follow once the page is left alone.
    let lastShown = '';
    const stopCast = onSpriteStatus((report) => {
        if (!pane.isConnected) { stopCast(); return; }
        const key = JSON.stringify(Object.keys(s.place).sort().map(k => [k, s.place[k]])) + report.shown.map(x => x.id).join(',');
        if (key === lastShown || busy) return;
        // Waits while a slider or box is in use, then draws: skipping it whenever any button in the
        // pane had the focus (Place them by hand keeps it) left the sliders on the old values.
        redrawWhenIdle(pane, () => {
            if (busy || !pane.isConnected) return;
            lastShown = key;
            drawCast();
        });
    });
}
