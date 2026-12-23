/**
 * The folding parts of the Scene pane (fork). Which ones are open is kept for the session, so a menu that is drawn
 * again, closed or folded away comes back the way it was left. Everything starts closed.
 */

const open = new Set();

/**
 * @param {string} key names it for remembering, such as 'weather' or 'weather/try'
 * @param {string} title
 * @param {{ inner?: boolean }} [opts] inner: a smaller fold inside a section
 * @returns {{ box: HTMLDetailsElement, body: HTMLElement, say: (text: string) => void }} say puts a short word beside
 *   the title (On, Off), readable while it is closed
 */
export function sceneFold(key, title, { inner = false } = {}) {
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
    head.append(name, word);
    const body = document.createElement('div');
    body.className = 'sillynpc-scene-fold-body';
    box.append(head, body);
    box.addEventListener('toggle', () => { if (box.isConnected) { if (box.open) open.add(key); else open.delete(key); } });
    return { box, body, say: (text) => { word.textContent = text; } };
}
