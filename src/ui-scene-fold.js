/**
 * The folding parts of the Scene pane, the Writing Rules page and the Content Kit page (fork). Which ones are open is kept for the session, so a menu that is drawn
 * again, closed or folded away comes back the way it was left. Everything starts closed.
 */

const open = new Set();

/** A switch, as a labelled checkbox. */
export function makeSwitch(checked, onChange) {
    const label = document.createElement('label');
    label.className = 'sillynpc-switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    const slider = document.createElement('span');
    slider.className = 'sillynpc-switch-slider';
    label.append(input, slider);
    return label;
}

/**
 * @param {string} key names it for remembering, such as 'weather' or 'weather/try'
 * @param {string} title
 * @param {{ inner?: boolean, line?: string, main?: { on: boolean, set: (on: boolean) => void, makeSwitch: Function } }} [opts]
 *   inner: a smaller fold inside a section; line: what it does, in a sentence, always readable; main: the part's own
 *   switch, first in its header. Switching it on opens the part, switching it off folds its settings away (they can still
 *   be opened).
 * @returns {{ box: HTMLDetailsElement, body: HTMLElement, say: (text: string) => void }} say puts a short word beside
 *   the title (On, Off), readable while it is closed
 */
export function sceneFold(key, title, { inner = false, line = '', main = null } = {}) {
    const box = document.createElement('details');
    box.className = `sillynpc-scene-fold${inner ? ' sillynpc-scene-fold-inner' : ''}`;
    box.dataset.fold = key;
    box.open = open.has(key);
    const head = document.createElement('summary');
    const name = document.createElement('span');
    name.className = 'sillynpc-scene-fold-title';
    name.textContent = title;
    const word = document.createElement('small');
    word.className = 'sillynpc-scene-fold-word';
    if (main && typeof main.makeSwitch === 'function') {
        const sw = main.makeSwitch(main.on, (on) => { box.open = on; main.set(on); });
        sw.classList.add('sillynpc-scene-fold-switch');
        sw.querySelector('input')?.setAttribute('aria-label', title);
        // A press on the switch is not a press on the header.
        sw.addEventListener('click', (e) => e.stopPropagation());
        head.append(sw);
    }
    if (line) { const words = document.createElement('span'); words.className = 'sillynpc-scene-fold-words'; const small = document.createElement('small'); small.className = 'sillynpc-scene-fold-line'; small.textContent = line; words.append(name, small); head.append(words, word); } else head.append(name, word);
    const body = document.createElement('div');
    body.className = 'sillynpc-scene-fold-body';
    box.append(head, body);
    box.addEventListener('toggle', () => {
        if (!box.isConnected) return;
        if (!box.open) { open.delete(key); return; }
        open.add(key);
        // On a phone one part is open at a time, so the page stays short.
        if (!inner && window.matchMedia?.('(max-width: 700px)').matches) {
            const others = [...(box.closest('.sillynpc-scene-parts, .sillynpc-fold-page')?.querySelectorAll('.sillynpc-scene-fold[open]:not(.sillynpc-scene-fold-inner)') || [])].filter(o => o !== box);
            if (!others.length) return;
            // A long part closing above this one would pull the header that was just tapped off the screen: it stays where it is.
            const was = head.getBoundingClientRect().top;
            for (const other of others) other.open = false;
            const moved = head.getBoundingClientRect().top - was;
            if (moved) { const roll = scrollerOf(box); if (roll) roll.scrollTop += moved; }
        }
    });
    return { box, body, say: (text) => { word.textContent = text; } };
}

/** The nearest box around an element that scrolls. */
export function scrollerOf(node) {
    for (let e = node.parentElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
    return null;
}

/** The line inside a card whose switch is off: what that means for the settings under it. */
export function offLine(text) {
    const line = document.createElement('p');
    line.className = 'notes sillynpc-fold-off';
    line.textContent = text;
    return line;
}
