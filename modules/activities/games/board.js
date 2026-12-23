import { boardFor } from '../activities-runtime.js';

/**
 * The leaderboard under a training game (fork): the best of this world, and where the player stands.
 * @param {{ board: string, profs: string[], top: number, partner?: string }} o
 * @returns {HTMLElement|null} null when there is nobody to compare with
 */
export function boardCard(o) {
    const b = boardFor(o);
    if (!b || b.count < 2) return null;
    const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
    const box = make('section', 'snpc-board');
    box.append(make('h4', '', 'Leaderboard'));
    const list = make('ol', '');
    let last = 0;
    for (const r of b.rows) {
        if (r.place > last + 1) { const gap = make('li', 'is-gap', '···'); gap.setAttribute('aria-hidden', 'true'); list.append(gap); }
        last = r.place;
        const li = make('li', `${r.me ? 'is-me' : ''}${r.place <= 3 ? ` is-top${r.place}` : ''}`.trim());
        li.append(make('span', 'snpc-board-place', String(r.place)), make('span', 'snpc-board-name', r.me ? `${r.name} (you)` : r.name), make('span', 'snpc-board-points', r.points.toLocaleString('en')));
        list.append(li);
    }
    box.append(list, make('p', 'snpc-act-note is-small', !b.place ? `No score of yours yet: ${b.count} people are on this board.`
        : b.next ? `You are ${b.place} of ${b.count}. Next: ${b.next.name}, ${(b.next.points - b.rows.find(r => r.me).points + 1).toLocaleString('en')} points away.` : `You are first of ${b.count}!`));
    if (b.rival) box.append(make('p', 'snpc-act-note is-small', `${b.rival} beat your score. Win your place back!`));
    return box;
}
