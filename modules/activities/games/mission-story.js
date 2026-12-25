import { queueResult, armResult, resultStatus, replaceResult } from '../../../src/result-runtime.js';
import { difficultyOf } from '../../../src/mission-core.js';
import { paintFace } from '../../../src/portrait-face.js';
import { TIME_CHOICES, missionMinutes } from '../../../src/mission-orders.js';
import { timeWords } from '../../../src/activity-record.js';
import { missionLog, trophies, missionDead, bringBack, userName, takeReport, activitySettings, saveActivitySettings, retimeMission } from '../activities-runtime.js';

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
export function send(report) {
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

/** The orders for a mission that wait for the next reply are taken back, or have been overtaken by the mission itself. */
export function dropOrders() {
    const line = /^\[Mission orders\].*$/m.exec(resultStatus('activities').pending?.text || '')?.[0];
    return line ? replaceResult('activities', line) : false;
}

/**
 * Under the result of a mission: how much story time it took, which can be changed, and the line about the story. What is chosen
 * is kept for the next missions; "As long as it should" goes by the mission itself.
 */
export function missionStory(report, about) {
    const box = el('div', 'wk-mission-told');
    let now = report;
    const usual = missionMinutes(...about);
    const label = el('label', 'wk-mission-time', 'Story time it took');
    const select = el('select', 'snpc-act-select');
    select.append(new Option(`As long as it should (${timeWords(usual)})`, 'auto'), ...TIME_CHOICES.map(n => new Option(n ? timeWords(n) : 'Say nothing about it', String(n))));
    select.value = String(activitySettings().missionTime);
    label.append(select);
    const row = el('div');
    row.append(storyRow(now));
    select.addEventListener('change', () => {
        activitySettings().missionTime = select.value === 'auto' ? 'auto' : Number(select.value);
        saveActivitySettings();
        now = retimeMission(now, select.value === 'auto' ? usual : Number(select.value));
        row.replaceChildren(storyRow(now));
    });
    box.append(label, row);
    return box;
}

/** The same line under the result of any activity that was just settled. */
export function addStory(box) {
    const report = takeReport();
    if (report) box.append(storyRow(report));
}

/**
 * Asked before the result, when somebody was still down at the end: do they recover, or did they die? Nobody dies unless it is
 * said here. The answer goes in the report, the history and the memories of the others.
 * @param {object} win the activity window
 * @param {{ title: string, people: { id: string, name: string, picture?: string }[], dead?: string[], onChange?: (ids: string[]) => void, onDone: (ids: string[]) => void }} o
 */
export function askFallen(win, { title, people, dead = [], onChange = () => {}, onDone }) {
    const died = new Set(dead);
    win.setView('hub');
    win.setTitle(title, 'fa-dungeon');
    const box = el('div', 'snpc-act-result wk-mission-result wk-fallen');
    box.append(el('h3', '', 'Who survived?'), el('p', '', 'They were down when it ended. They recover, unless you say they died. The story hears it the way you leave it here.'));
    for (const p of people) {
        const row = el('div', 'wk-fallen-row');
        const face = el('span', 'wk-mission-face');
        paintFace(face, { portrait: p.picture || '', words: ' ' });
        const pick = el('div', 'wk-fallen-pick');
        pick.setAttribute('role', 'radiogroup');
        pick.setAttribute('aria-label', p.name);
        const options = [['Recovers', false], ['Died', true]].map(([label, value]) => {
            const b = el('button', `snpc-act-btn is-quiet${value ? ' is-death' : ''}`, label);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.addEventListener('click', () => { if (value) died.add(p.id); else died.delete(p.id); paint(); onChange([...died]); });
            pick.append(b);
            return [b, value];
        });
        const paint = () => { for (const [b, value] of options) { const on = died.has(p.id) === value; b.classList.toggle('is-chosen', on); b.setAttribute('aria-checked', String(on)); } row.classList.toggle('is-dead', died.has(p.id)); };
        paint();
        row.append(face, el('b', '', p.name), pick);
        box.append(row);
    }
    const foot = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', 'Continue');
    go.type = 'button';
    go.addEventListener('click', () => onDone([...died]), { once: true });
    foot.append(go);
    box.append(foot);
    win.main.replaceChildren(box);
    win.main.scrollTop = 0;
}

/** Who died on earlier missions, each with a way back; null when nobody did. */
export function theDead(onBack) {
    const list = missionDead();
    if (!list.length) return null;
    const box = unfolds(el('details', 'wk-mission-past wk-mission-dead'), 'dead');
    box.append(el('summary', '', `In memory (${list.length})`));
    for (const p of list) {
        const row = el('div', 'wk-fallen-row');
        const b = el('button', 'snpc-act-btn is-quiet', 'Bring back');
        b.type = 'button';
        b.title = 'They can come along on missions again';
        b.addEventListener('click', () => { bringBack(p.id); onBack(); });
        row.append(el('b', '', p.name), el('small', '', p.from ? `Died in ${p.from}` : 'Died on a mission'), b);
        box.append(row);
    }
    return box;
}

const OVER = { won: 'Complete', left: 'Turned back', fallen: 'Fell', quit: 'Given up' };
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
        if (m.died) one.append(el('p', '', `Died: ${m.died}`));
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
