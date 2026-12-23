import { queueResult, armResult, resultStatus } from '../../../src/result-runtime.js';
import { difficultyOf } from '../../../src/mission-core.js';
import { missionLog, trophies, userName } from '../activities-runtime.js';

/** What stays of a mission (fork): the line about the story under a result, and the list of past missions. */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** Whether this report is among what waits for the next reply. */
const waits = (report) => { const s = resultStatus('activities'); return Boolean(report && s.pending?.text?.includes(report) && (s.armed || s.mode === 'always')); };

/** Puts a report with the next reply, whatever the setting is. */
function send(report) {
    const { pending } = resultStatus('activities');
    if (!pending?.text?.includes(report) && !queueResult('activities', report, { force: true, append: true })) return false;
    armResult('activities', true);
    return true;
}

/** "Goes to the story with your next reply", or the button that makes it go. Any past mission, as often as you like. */
export function storyRow(report, short = false) {
    const box = el('div', 'wk-mission-story');
    const draw = () => {
        const text = el('p', 'snpc-act-note', waits(report) ? 'The story hears about this with your next reply.' : 'Send this to the story: the next reply will know what happened.');
        text.setAttribute('role', 'status');
        box.replaceChildren(text);
        if (waits(report)) return;
        if (short) text.textContent = '';
        const b = el('button', 'snpc-act-btn is-quiet', 'Send to story');
        b.type = 'button';
        b.addEventListener('click', () => {
            if (send(report)) { draw(); return; }
            text.textContent = 'It could not be sent. Open a chat first.';
        });
        box.append(b);
    };
    draw();
    return box;
}

const OVER = { won: 'Complete', left: 'Turned back', fallen: 'Fell' };
/** Which are unfolded, for as long as the page is open: the menu is drawn again on every choice. */
const open = new Set();
const unfolds = (node, key) => { node.open = open.has(key); node.addEventListener('toggle', () => { if (node.open) open.add(key); else if (node.isConnected) open.delete(key); }); return node; };

/** The missions of this chat, newest first; null when there are none. */
export function pastMissions(words) {
    const log = [...missionLog()].reverse();
    if (!log.length) return null;
    const box = unfolds(el('details', 'wk-mission-past'), 'all');
    box.append(el('summary', '', `Past missions (${log.length})`));
    const list = el('div', 'wk-mission-pastlist');
    for (const m of log) {
        const one = unfolds(el('details', ''), `${m.at}`);
        const head = el('summary', '');
        head.append(el('b', '', m.name), el('span', 'wk-mission-pastgrade', words.ratings[m.grade] || m.grade),
            el('small', '', [OVER[m.over], `${difficultyOf(m.difficulty).label}${m.drawn ? ', drawn' : ''}`, m.with.length ? `with ${m.with.join(', ')}` : 'alone', m.date || new Date(m.at).toLocaleDateString()].filter(Boolean).join(' · ')));
        one.append(head);
        if (m.ranks) one.append(el('p', '', `Ranks: ${m.ranks}`));
        if (m.loot) one.append(el('p', '', `Found: ${m.loot}`));
        if (m.report) one.append(el('p', '', m.report.split('\n').filter(l => !/^\[/.test(l)).join(' ')));
        const entry = el('div', 'wk-mission-pastone');
        entry.append(one);
        if (m.report) entry.append(storyRow(m.report, true));
        list.append(entry);
    }
    box.append(list);
    return box;
}

/** The trophy shelf: rewards kept outside the inventory, newest first; null when it is empty. */
export function trophyShelf() {
    const all = [...trophies()].reverse();
    if (!all.length) return null;
    const box = unfolds(el('details', 'wk-mission-past'), 'shelf');
    box.append(el('summary', '', `Trophy shelf (${all.length})`));
    const list = el('div', 'wk-mission-pastlist');
    for (const t of all) {
        const one = el('div', 'wk-mission-pastone wk-mission-trophy');
        const text = el('div', '');
        text.append(el('b', '', t.qty > 1 ? `${t.qty} x ${t.name}` : t.name), el('small', '', [t.kind, t.note, t.from ? `from ${t.from}` : ''].filter(Boolean).join(' · ')));
        one.append(text, storyRow(`[Trophy] ${userName()} takes out something kept from a mission${t.from ? `, ${t.from}` : ''}: ${t.name}.${t.note ? ` ${t.note}` : ''}`, true));
        list.append(one);
    }
    box.append(list);
    return box;
}
