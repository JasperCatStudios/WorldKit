import { Popup, POPUP_TYPE, POPUP_RESULT } from '../../../../popup.js';

/**
 * The category picker for a sound library in the Content Kit: "All", or any of its categories.
 *
 * @param {string} title
 * @param {{ name: string, count: number }[]} categories
 * @param {string[]} [chosen] what is already imported; everything is ticked the first time
 * @returns {Promise<string[]|null>} the ticked category names, or null when cancelled
 */
export async function chooseSoundCategories(title, categories, chosen) {
    const wrap = document.createElement('div');
    wrap.style.textAlign = 'left';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const note = document.createElement('p');
    note.textContent = 'Pick the categories to add. Every sound name is sent to the story model with each reply, so more categories cost more tokens.';
    wrap.append(heading, note);

    const row = (text, checked) => {
        const label = document.createElement('label');
        label.className = 'checkbox_label';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = checked;
        const span = document.createElement('span');
        span.textContent = text;
        label.append(box, span);
        wrap.append(label);
        return box;
    };

    const all = row(\`All (\${categories.reduce((n, c) => n + c.count, 0)} sounds)\`, false);
    const boxes = categories.map(c => row(\`\${c.name} (\${c.count})\`, !chosen || chosen.includes(c.name)));
    const syncAll = () => {
        all.checked = boxes.every(b => b.checked);
        all.indeterminate = !all.checked && boxes.some(b => b.checked);
    };
    all.addEventListener('change', () => boxes.forEach(b => { b.checked = all.checked; }));
    boxes.forEach(b => b.addEventListener('change', syncAll));
    syncAll();

    const popup = new Popup(wrap, POPUP_TYPE.CONFIRM, '', { okButton: 'Import', cancelButton: 'Cancel', allowVerticalScrolling: true });
    if (await popup.show() !== POPUP_RESULT.AFFIRMATIVE) return null;
    return categories.filter((c, i) => boxes[i].checked).map(c => c.name);
}
