import { POPUP_TYPE, POPUP_RESULT, Popup } from '../../../../popup.js';
import { saveSettings, getSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { cardHaystack } from './ui-grid-filter.js';
import { sceneNames } from './scene-cast.js';
import { saveSceneSettings } from './scene-state.js';
import {
    spriteSettings, syncSceneSprites, scheduleDraw, spriteReport, onSpriteStatus, isPlacing, setPlacing,
    forgetSpriteFolders, describeFolder, readFolderNow, uploadSprite, deleteSprite,
    customExpressions, offeredLabels, addCustomExpression, removeCustomExpression,
    sceneSpriteList, setHiddenInChat, showEveryone, spritesActive,
} from './scene-sprites.js';
import {
    SPRITE_FILE_TYPES, folderFor, cleanFolder, repairPlacement, isDefaultPlacement, moveInOrder,
    expressionSlots, planUploads, spriteNameFor, sharingFolder, extensionOf, MAX_SHOWN_DEFAULT, MAX_SHOWN_PHONE,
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
        const answer = await ask(`Delete ${file}?`, [
            `This deletes ${file} from the sprite folder "${folder}" for good. It cannot be undone from WorldKit.`,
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
 */
function whoIsShowingList() {
    const box = el('div', 'sillynpc-sprite-who');
    const list = el('div', 'sillynpc-sprite-who-list');
    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;';
    const all = button('Show everyone', 'Switches every sprite in this chat back on.', 'fa-eye');
    const none = button('Switch everyone off', 'Then switch on just the ones you want.', 'fa-eye-slash');
    tools.append(all, none);
    box.append(list, tools);
    const draw = () => {
        const people = sceneSpriteList();
        list.replaceChildren();
        all.disabled = !people.some(p => p.off);
        none.disabled = !people.some(p => !p.off);
        if (!people.length) { list.append(el('small', 'notes', 'Nobody with a card is in the scene right now.')); return; }
        for (const p of people) {
            const row = el('label', 'sillynpc-sprite-who-row checkbox_label');
            const tick = el('input');
            tick.type = 'checkbox';
            tick.checked = !p.off;
            tick.addEventListener('change', () => { setHiddenInChat(p.id, !tick.checked); draw(); });
            row.append(tick, el('span', '', p.name), el('small', 'notes', p.off ? 'off in this chat' : ''));
            list.append(row);
        }
    };
    all.addEventListener('click', () => { showEveryone(); draw(); });
    none.addEventListener('click', () => { for (const p of sceneSpriteList()) setHiddenInChat(p.id, true); draw(); });
    draw();
    const stop = onSpriteStatus(() => {
        if (!box.isConnected) { stop(); return; }
        if (!box.contains(document.activeElement)) draw();
    });
    return box;
}

/** The quick list on its own, from the wand menu beside the chat box. */
export async function openWhoIsShowing() {
    const body = el('div');
    body.append(el('h3', '', 'Who\'s showing'));
    if (!spritesActive()) {
        body.append(el('p', '', 'Expression sprites are off. Switch them on in WorldKit, Modules, Scene, Expression sprites (the Scene module needs to be on too).'));
    } else {
        body.append(el('small', 'notes', 'Untick someone to take their sprite off. This is kept for this chat only; new people who join the scene show.'));
        body.append(whoIsShowingList());
    }
    await new Popup(body, POPUP_TYPE.TEXT, '', { okButton: 'Done', cancelButton: false }).show();
}

export function renderSpriteSection(pane, { makeSwitch }) {
    const s = spriteSettings();
    const change = () => { saveSceneSettings(); scheduleDraw(0); };

    pane.append(el('h4', 'sillynpc-combat-heading', 'Expression sprites'));
    pane.append(el('small', 'notes',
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

    pane.append(opt('Show expression sprites for everyone in the scene', s.enabled, (on) => {
        s.enabled = on; saveSceneSettings(); syncSceneSprites(); drawCast();
    }));

    const status = el('div', 'notes sillynpc-sprite-status');
    status.style.cssText = 'margin: 6px 0; white-space: pre-line;';
    pane.append(status);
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
    pane.append(el('b', '', 'Who\'s showing in this scene'));
    pane.append(el('small', 'notes', 'Untick someone to take their sprite off, for this chat only. The same list opens from '
        + '"Who\'s showing" in the wand menu beside the chat box, handy on a phone.'));
    pane.append(whoIsShowingList());

    /* ---- where the row goes ---- */
    pane.append(el('b', '', 'Where they stand'));
    const placeRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    placeRow.append(el('label', '', 'Side'), select([
        ['left', 'Left of the chat'], ['right', 'Right of the chat'], ['screen', 'The whole width, behind the chat'],
    ], s.area, (v) => { s.area = v; change(); }));
    placeRow.append(el('label', '', 'Line up'), select([
        ['center', 'In the middle'], ['start', 'From the left edge'], ['end', 'From the right edge'],
    ], s.align, (v) => { s.align = v; change(); }));
    pane.append(placeRow);

    const sliders = [
        slider('Height', { min: 15, max: 100, value: s.heightPct, unit: '%', hint: 'How tall each sprite is, as a share of the screen\'s height.' }, (v) => { s.heightPct = v; change(); }),
        slider('Spacing', { min: -600, max: 600, step: 5, value: s.spacing, unit: 'px', hint: 'The gap between sprites. Below zero they overlap. A row too wide for its side is squeezed to fit.' }, (v) => { s.spacing = v; change(); }),
        slider('Move the row sideways', { min: -1500, max: 1500, step: 5, value: s.offsetX, unit: 'px' }, (v) => { s.offsetX = v; change(); }),
        slider('Raise the row', { min: -600, max: 1000, step: 5, value: s.offsetY, unit: 'px' }, (v) => { s.offsetY = v; change(); }),
        slider('Most shown at once', { min: 1, max: 12, value: s.maxShown, hint: 'With more people in the scene, whoever spoke most recently is shown.' }, (v) => { s.maxShown = v; s.maxShownSet = true; change(); }),
    ];
    for (const sl of sliders) pane.append(sl.row);
    pane.append(el('small', 'notes', `Most shown at once: ${MAX_SHOWN_DEFAULT} by default, and ${MAX_SHOWN_PHONE} is recommended on a phone, `
        + 'where more get too narrow to make out. With more people in the scene, whoever spoke most recently shows; '
        + 'Who\'s showing above picks them by hand.'));

    const orderRow = el('div', 'sillynpc-setting-row sillynpc-scene-row');
    orderRow.append(el('label', '', 'Order, left to right'), select([
        ['joined', 'As they joined the scene'], ['name', 'By name'], ['custom', 'My own order (the arrows below)'],
    ], s.order, (v) => { s.order = v; change(); drawCast(); }));
    pane.append(orderRow);

    /* ---- the expression ---- */
    pane.append(el('b', '', 'Which expression'));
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
    pane.append(sourceRow);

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
    pane.append(customBox);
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
    pane.append(el('small', 'notes',
        'The classifier is the one Character Expressions is set to use (Local, Extras, LLM or WebLLM). With Cognition\'s Check '
        + 'Emotions on, its label for each speaker is used, so nothing is asked twice. With an LLM classifier each label is '
        + 'one more request, so at most three speakers per reply are asked.'));

    pane.append(opt('Brighten whoever spoke last, dim the others', s.focusLatest, (on) => { s.focusLatest = on; change(); }));
    const dim = slider('Dim the others by', { min: 0, max: 90, value: s.dim, unit: '%' }, (v) => { s.dim = v; change(); });
    pane.append(dim.row);
    pane.append(opt('Hide SillyTavern\'s own expression sprite while these show', s.hideSillyTavern, (on) => { s.hideSillyTavern = on; change(); },
        'So the card you chat with is not drawn twice when Character Expressions is on too.'));

    /* ---- by hand ---- */
    const tools = el('div', 'sillynpc-scene-toolbar');
    tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px;';
    const placeBtn = button(isPlacing() ? 'Done placing' : 'Place them by hand',
        'Drag a sprite on the page to move it, and turn the mouse wheel over it to make it bigger or smaller. Each person keeps their own place.',
        'fa-up-down-left-right');
    placeBtn.addEventListener('click', () => {
        setPlacing(!isPlacing());
        placeBtn.lastChild.textContent = isPlacing() ? 'Done placing' : 'Place them by hand';
    });
    const rereadBtn = button('Read the sprite folders again', 'After adding or removing sprites in Character Expressions.', 'fa-rotate');
    rereadBtn.addEventListener('click', () => { forgetSpriteFolders(); drawCast(); });
    const resetBtn = button('Reset everyone\'s place', 'Every person\'s own move, size and mirror go back to none. The row settings above stay.', 'fa-arrow-rotate-left');
    resetBtn.addEventListener('click', () => { s.place = {}; change(); drawCast(); });
    tools.append(placeBtn, rereadBtn, resetBtn);
    pane.append(tools);

    /* ---- each person ---- */
    pane.append(el('b', '', 'Each person'));
    pane.append(el('small', 'notes',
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
    pane.append(find, findCount, cast);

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
        if (key === lastShown || busy || pane.contains(document.activeElement)) return;
        lastShown = key;
        drawCast();
    });
}
