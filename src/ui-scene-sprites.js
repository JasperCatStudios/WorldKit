import { saveSettings } from './settings.js';
import { getActiveCharacters } from './characters.js';
import { sceneNames } from './scene-cast.js';
import { saveSceneSettings } from './scene-state.js';
import {
    spriteSettings, syncSceneSprites, scheduleDraw, spriteReport, onSpriteStatus, isPlacing, setPlacing,
    forgetSpriteFolders, describeFolder,
} from './scene-sprites.js';
import { SPRITE_LABELS, folderFor, cleanFolder, repairPlacement, isDefaultPlacement, moveInOrder } from './scene-sprites-core.js';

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
export function renderSpriteSection(pane, { makeSwitch }) {
    const s = spriteSettings();
    const change = () => { saveSceneSettings(); scheduleDraw(0); };

    pane.append(el('h4', 'sillynpc-combat-heading', 'Expression sprites'));
    pane.append(el('small', 'notes',
        'Shows an expression sprite outside the chat for everyone WorldKit has in the scene, the way SillyTavern\'s Character '
        + 'Expressions shows the sprite of the card you chat with. Who is in the scene comes from the speaker tags (⟦Name⟧) in '
        + 'the replies; someone who has not spoken for a few messages steps off. The pictures are SillyTavern\'s own sprite '
        + 'folders, so add sprites with Character Expressions; WorldKit only reads them and never changes or deletes a file. '
        + 'Any number of characters can use the same folder. Off by default, and it needs the Scene module on.'));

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
        slider('Most shown at once', { min: 1, max: 12, value: s.maxShown, hint: 'With more people in the scene, whoever spoke most recently is shown.' }, (v) => { s.maxShown = v; change(); }),
    ];
    for (const sl of sliders) pane.append(sl.row);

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
    sourceRow.append(el('label', '', 'Fallback'), select(SPRITE_LABELS.map(l => [l, l]), s.fallback, (v) => { s.fallback = v; change(); }));
    pane.append(sourceRow);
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
    const cast = el('div', 'sillynpc-sprite-cast');
    pane.append(cast);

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
            row.append(size.row, nx.row, ny.row, flip, reset);
            cast.append(row);
            countFor();
        }
    }
    drawCast();

    // A drag on the page changes a person's place: the sliders follow once the page is left alone.
    let lastShown = '';
    const stopCast = onSpriteStatus((report) => {
        if (!pane.isConnected) { stopCast(); return; }
        const key = JSON.stringify(Object.keys(s.place).sort().map(k => [k, s.place[k]])) + report.shown.map(x => x.id).join(',');
        if (key === lastShown || pane.contains(document.activeElement)) return;
        lastShown = key;
        drawCast();
    });
}
