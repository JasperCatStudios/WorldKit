import { name1 } from '../../../../../script.js';
import { listRecords, addRecord, updateRecord, removeRecord } from './rivalry.js';
import {
    tally, tallyVsPlayer, tallyText, sideList, sideNames, sideOf, tookPart, knowsOf, peopleIn, sidesText, ranFrom,
} from './rivalry-core.js';

import { PRODUCT_NAME } from './constants.js';
import { whenNotPressed } from './ui-edit-guard.js';
import { TEMPLATES } from './vector-core.js';
import { listTalk } from './talk-store.js';
import { queueResult, armResult } from './result-runtime.js';
import { historyResultId, historyReportText } from './result-injection.js';
/**
 * The history window (fork): every fight, spar and game in this chat, editable.
 *
 * Each record has two sides of any number of people, so it can be the player against someone,
 * a team fight, or two other people entirely. Change who was on which side, who won, reword the
 * summary, add a note the characters will be told about, delete what did not happen, or add
 * something that did happen off screen.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const you = () => name1 || 'You';

let overlay = null;

function close() {
    overlay?.remove();
    overlay = null;
}

function dateText(ts) {
    const d = new Date(ts);
    return `${d.toLocaleDateString()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The names typed for a side, without the player (they are marked by "You were on"). */
const typedSide = (input) => sideList(input.value).filter(n => !same(n, you()));

/** A side's names for its input: everyone but the player. */
const sideValue = (r, side) => sideNames(r, side, '').filter(n => !(r.userSide && (same(n, r.player) || same(n, you())))).join(', ');

function userSideSelect(value) {
    const s = el('select', 'text_pole snpc-hist-mine');
    s.title = 'Which side you were on';
    const me = you();
    s.append(new Option(`${me}: side A`, 'A'), new Option(`${me}: side B`, 'B'), new Option(`${me}: not there`, ''));
    s.value = value;
    return s;
}

/** A side's box: its label, the player as a fixed tag when they were on it, and everyone else. */
function sideField(label, input, hasPlayer) {
    const box = el('label', 'snpc-hist-side');
    box.append(el('span', 'snpc-hist-label', label));
    const line = el('span', 'snpc-hist-sideline');
    if (hasPlayer) line.append(el('span', 'snpc-hist-you', you()));
    input.placeholder = hasPlayer ? 'Anyone with you, comma separated' : 'Names, comma separated';
    line.append(input);
    box.append(line);
    return box;
}

/** A labelled input for the summary and the note. */
function textField(label, input) {
    const box = el('label', 'snpc-hist-field');
    box.append(el('span', 'snpc-hist-label', label), input);
    return box;
}

const RESULT_WORDS = { won: 'won', lost: 'lost', fled: 'fled' };

/** The row's outcome in words, from the chosen person's side, else the player's. */
function resultText(r, person) {
    const res = rowResult(r, person);
    if (res === 'others') return 'Between others';
    if (res === 'draw') return 'Draw';
    return `${person || r.player || you()} ${RESULT_WORDS[res]}`;
}

function winnerSelect(labelA, labelB, value) {
    const s = el('select', 'text_pole');
    s.append(new Option(`${labelA} won`, 'A'), new Option(`${labelB} won`, 'B'), new Option('Draw', 'draw'));
    s.value = value;
    return s;
}

/** The sides as written into a record: the player's name goes on their side. */
function sidesPatch(aInput, bInput, userSide, player) {
    const a = typedSide(aInput);
    const b = typedSide(bInput);
    const me = player || you();
    if (userSide === 'A') a.unshift(me);
    if (userSide === 'B') b.unshift(me);
    return { sideA: a, sideB: b, userSide, player: userSide ? me : '' };
}

/** won / lost / draw / fled for the row's colour: from the chosen person's side, else the player's. */
function rowResult(r, person) {
    const side = person ? sideOf(r, person) : r.userSide;
    if (!side) return 'others';
    if (ranFrom(r, person || r.player)) return 'fled';
    if (r.winner === 'draw') return 'draw';
    return r.winner === side ? 'won' : 'lost';
}

function headTally(all, person) {
    if (!person) return tallyText(tally(all));
    const own = tallyText(tally(all, person));
    const vs = tallyVsPlayer(all, person);
    return vs.total ? `${person}: ${own} · you against them: ${tallyText(vs)}` : `${person}: ${own}`;
}

function draw(filter) {
    const panel = overlay.querySelector('.snpc-hist');
    panel.replaceChildren();

    const head = el('div', 'snpc-hist-head');
    head.append(el('span', '', 'History'));
    const x = el('button', 'snpc-hist-close', '×');
    x.type = 'button';
    x.addEventListener('click', close);
    head.append(x);
    panel.append(head);

    const all = listRecords();
    const names = peopleIn(all, you()).sort((a, b) => a.localeCompare(b));
    const bar = el('div', 'snpc-hist-bar');
    const who = el('select', 'text_pole');
    who.append(new Option('Everyone', ''));
    for (const n of names) who.append(new Option(n, n));
    if (filter && !names.some(n => same(n, filter))) who.append(new Option(filter, filter));
    who.value = names.find(n => same(n, filter)) || filter || '';
    who.addEventListener('change', () => draw(who.value));
    bar.append(who, el('span', 'snpc-hist-tally', headTally(all, who.value)));
    panel.append(bar);

    const list = el('div', 'snpc-hist-list');
    // A person's history is the records they took part in, on either side.
    const shown = all.filter(r => !who.value || knowsOf(r, who.value)).reverse();
    if (!shown.length) list.append(el('p', 'notes', 'Nothing here yet. Fights and games are added when they end.'));
    for (const r of shown) list.append(recordRow(r, who.value));
    panel.append(list);

    panel.append(el('div', 'snpc-hist-addtitle', 'Add one'), addForm(who.value));
}

function recordRow(r, filter) {
    // An edit is saved when its box is left, which is often the press of a button (×, Delete,
    // Send to story): the list is drawn again once that press has been handled, not under it.
    const shownIn = overlay;
    const redraw = () => whenNotPressed(() => { if (overlay && overlay === shownIn) draw(filter); });
    const res = rowResult(r, filter);
    const row = el('div', `snpc-hist-row is-${res}`);

    // The heading reads as one line of text that wraps normally; the outcome and date sit under it.
    const what = r.kind === 'game' ? (r.game || 'Game') : (r.game || 'Fight');
    const head = el('div', 'snpc-hist-rowhead');
    head.append(el('b', 'snpc-hist-title', `${what}: ${sidesText(r, you())}`));
    const meta = el('div', 'snpc-hist-meta');
    meta.append(
        el('span', `snpc-hist-badge is-${res}`, resultText(r, filter)),
    );
    const kindWord = r.kind === 'game' ? 'Game' : 'Fight';
    if (!same(what, kindWord)) meta.append(el('span', 'snpc-hist-kind', kindWord));
    meta.append(el('span', 'snpc-hist-date', dateText(r.at)));
    head.append(meta);

    const a = sideNames(r, 'A', you()).join(', ') || 'Side A';
    const b = sideNames(r, 'B', you()).join(', ') || 'Side B';
    const winner = winnerSelect(a, b, r.winner);
    winner.classList.add('snpc-hist-winner');
    winner.title = 'Who won';
    winner.addEventListener('change', () => { updateRecord(r.id, { winner: winner.value }); redraw(); });
    const send = el('button', 'menu_button snpc-hist-send');
    send.type = 'button';
    send.append(el('i', 'fa-solid fa-paper-plane'), el('span', '', 'Send to story'));
    send.title = 'The next story reply carries this result, whenever you like, even if sending results is off for this module.';
    send.addEventListener('click', () => sendToStory(r));
    const del = el('button', 'menu_button snpc-hist-del');
    del.type = 'button';
    del.append(el('i', 'fa-solid fa-trash-can'), el('span', '', 'Delete'));
    del.title = 'Delete this record';
    del.addEventListener('click', () => { removeRecord(r.id); redraw(); });
    const actions = el('div', 'snpc-hist-actions');
    actions.append(winner, send, del);

    // Who was on which side. The player shows as a tag on their side, so a side is never blank.
    const sideA = el('input', 'text_pole');
    sideA.value = sideValue(r, 'A');
    const sideB = el('input', 'text_pole');
    sideB.value = sideValue(r, 'B');
    const mine = userSideSelect(r.userSide);
    const saveSides = () => {
        const patch = sidesPatch(sideA, sideB, mine.value, r.player);
        if (!updateRecord(r.id, patch)) toastr.info('A record needs someone other than you in it.', PRODUCT_NAME);
        redraw();
    };
    sideA.addEventListener('change', saveSides);
    sideB.addEventListener('change', saveSides);
    mine.addEventListener('change', saveSides);
    const sides = el('div', 'snpc-hist-sides');
    sides.append(
        sideField('Side A', sideA, r.userSide === 'A'),
        el('span', 'snpc-hist-vs', 'vs'),
        sideField('Side B', sideB, r.userSide === 'B'),
        mine,
    );

    // Who ran from it (fork): names, comma separated. Each counts it as fled, not won or lost.
    const fled = el('input', 'text_pole snpc-hist-fled');
    fled.value = (r.fled || []).join(', ');
    fled.placeholder = 'Nobody';
    fled.title = 'People who ran from the fight. The winner is still the side that held the field.';
    fled.addEventListener('change', () => { updateRecord(r.id, { fled: sideList(fled.value) }); redraw(); });

    const summary = el('input', 'text_pole');
    summary.value = r.summary;
    summary.placeholder = 'What happened';
    summary.addEventListener('change', () => updateRecord(r.id, { summary: summary.value }));
    const note = el('input', 'text_pole');
    note.value = r.note;
    note.placeholder = 'Optional';
    note.addEventListener('change', () => updateRecord(r.id, { note: note.value }));
    row.append(
        head, actions, sides,
        ...(r.kind === 'combat' ? [textField('Who fled', fled)] : []),
        textField('What happened', summary),
        textField('Your note (they are told it)', note),
    );
    return row;
}

/** One record in a line: what it was, who was on which side, and when. */
export function recordTitle(r) {
    const what = r.kind === 'game' ? (r.game || 'Game') : (r.game || 'Fight');
    return `${what}: ${sidesText(r, you())}`;
}

export function recordWhen(r) {
    return dateText(r.at);
}

/**
 * Sends one record's result into the story with the next reply (fork), the way the fight and game
 * windows' own button does: as Combat, Games or Activities, with that module's instruction.
 */
export function sendToStory(record) {
    try {
        const current = listRecords().find(x => x.id === record.id) || record;
        const talk = [...listTalk('activities'), ...listTalk(current.kind === 'combat' ? 'combat' : 'games')];
        const id = historyResultId(current, listTalk('activities').map(e => e.id));
        const entry = current.event ? talk.find(e => e.id === current.event) : null;
        const text = historyReportText(TEMPLATES.rivalry(current, you()), entry?.result, { combat: 'Combat', games: 'Game', activities: 'Activity' }[id]);
        if (!text || !queueResult(id, text, { force: true })) {
            toastr.warning('Could not keep this result for the story.', PRODUCT_NAME);
            return;
        }
        armResult(id, true);
        const what = { combat: 'combat', games: 'game', activities: 'activity' }[id];
        toastr.info(`The next story reply will carry this ${what} result.`, PRODUCT_NAME);
    } catch (err) {
        console.error('[Worldkit] sending a history result failed', err);
        toastr.error(String(err?.message || err), PRODUCT_NAME);
    }
}

/** Something that happened off screen: any people, on two sides, with or without the player. */
function addForm(filter) {
    const add = el('div', 'snpc-hist-add');
    const kind = el('select', 'text_pole');
    kind.append(new Option('Fight', 'combat'), new Option('Game', 'game'));
    const game = el('input', 'text_pole');
    game.placeholder = 'Name (Spar, Chess…)';
    const sideA = el('input', 'text_pole');
    const sideB = el('input', 'text_pole');
    sideB.value = filter || '';
    const mine = userSideSelect('A');
    const winner = winnerSelect('Side A', 'Side B', 'A');
    const text = el('input', 'text_pole');
    text.placeholder = 'What happened';
    const go = el('button', 'menu_button', 'Add');
    go.type = 'button';
    go.addEventListener('click', () => {
        const patch = sidesPatch(sideA, sideB, mine.value, '');
        const others = [...patch.sideA, ...patch.sideB].filter(n => !(patch.userSide && same(n, patch.player)));
        if (!others.length) { toastr.info('Say who took part.', PRODUCT_NAME); return; }
        if (!patch.sideA.length || !patch.sideB.length) { toastr.info('Both sides need someone.', PRODUCT_NAME); return; }
        const label = game.value.trim() || (kind.value === 'game' ? 'Game' : 'Fight');
        addRecord({ kind: kind.value, game: label, ...patch, winner: winner.value, summary: text.value });
        draw(filter || others[0]);
    });
    const first = el('div', 'snpc-hist-sides');
    first.append(sideField('Side A', sideA, false), el('span', 'snpc-hist-vs', 'vs'), sideField('Side B', sideB, false), mine);
    add.append(kind, game, winner, text, go);
    const wrap = el('div', 'snpc-hist-addwrap');
    wrap.append(first, add);
    return wrap;
}

/** Opens the history window, optionally already narrowed to one person's records. */
export function openRivalryEditor(person = '') {
    close();
    overlay = el('div', 'snpc-hist-overlay');
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.append(el('div', 'snpc-hist'));
    document.body.append(overlay);
    draw(person);
}
