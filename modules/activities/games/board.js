import { boardFor } from '../activities-runtime.js';
import { toBeat } from '../../../src/activity-board-core.js';
import { whenGone } from './gone.js';

/**
 * A line over a running game: whose score is next to beat, and the one after it once that is passed.
 * @param {{ board: string, profs: string[], top: number, partner?: string, taste?: string }} o as for boardCard
 * @param {() => number} now the points of this run
 * @param {() => boolean} [away] true while something else says who is being played against
 * @returns {HTMLElement}
 */
export function chaseLine(o, now, away = () => false) {
    const box = document.createElement('p');
    box.className = 'snpc-chase'; box.setAttribute('aria-live', 'polite');
    const all = boardFor(o)?.all || [];
    let last = null; let praise = 0;
    const show = () => {
        const points = Math.round(now() || 0);
        const next = toBeat({ all, now: points, partner: o.partner });
        if (last?.name && last.name !== next.name && points > last.points) { praise = 8; box.dataset.passed = last.name; }
        last = next;
        const passed = praise > 0 ? `You passed ${box.dataset.passed}! ` : '';
        if (praise) praise--;
        const text = passed + (next.name ? `To beat: ${next.name}, ${next.points.toLocaleString('en')} points` : points > next.best && points > 0 ? 'A new record!' : next.best ? `To beat: your own record, ${next.best.toLocaleString('en')} points` : '');
        if (box.textContent !== text) box.textContent = text;
        box.classList.toggle('is-passed', Boolean(passed));
        box.hidden = !text || away();
    };
    show();
    const timer = setInterval(show, 250);
    whenGone(box, () => clearInterval(timer));
    return box;
}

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
