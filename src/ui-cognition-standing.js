import {
    chatWorld, canonWorld, cardsOf, chatStandings, changeStandingByHand, undoStanding,
    chatReputations, changeReputationByHand, undoReputation, saveReputationToWorld, reputationWho,
    setGroupTieByHand, setConflictDetails, saveGroupTieToWorld, chatTieChanges, setReputationBandByHand, removeStoryChange,
} from './cognition-kin.js';
import { cognitionStore, cognitionRoster } from './cognition.js';
import { circleById } from './cognition-circles-core.js';
import { conflictBetween, HEATS, HEAT_LABELS } from './cognition-conflicts-core.js';
import { kinChangeLine } from './cognition-kin-story-core.js';
import { TIE_CHOICES, OUTSIDER_CHOICES, REPUTATION_CHOICES, tieChoice, tiesOfGroup, toldOfTie } from './cognition-group-tie-core.js';
import { standingBetween, standingKey, standingStart, setStandingStart, STANDING_SIZES } from './cognition-standing-core.js';
import { reputationStart, setReputationStart, reputationKey, reputationBand, reputationLine } from './cognition-reputation-core.js';
import { changeCanon } from './ui-cognition-kin.js';

/**
 * WorldKit Cognition: a group's "Friends and enemies" and "What they think of people", on the Groups tab (fork).
 *
 * Each row is one menu with a word for how the two are, and what the story is told under it. A conflict and a standing used to be two
 * lists that could say opposite things; here they are one choice (cognition-group-tie-core.js, Jan 1). Under Details: the bar, whether it
 * got better or worse lately, Raise and Lower, what a conflict is about, and every change with its undo. The numbers are for this
 * screen only; the story gets words.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function button(icon, text, title, run, extra = '') {
    const b = el('button', `menu_button snpc-cog-btn${extra ? ` ${extra}` : ''}`);
    b.type = 'button';
    if (title) { b.title = title; if (!text) b.setAttribute('aria-label', title); }
    if (icon) b.append(el('i', `fa-solid ${icon}`));
    if (text) b.append(el('span', '', text));
    b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        try { run(); } catch (err) { globalThis.toastr?.error(String(err?.message || err), 'WorldKit'); }
    });
    return b;
}

const SIZE_LABELS = { small: 'A little', big: 'A lot', huge: 'Hugely' };
const TREND_LABELS = { better: 'better lately', worse: 'worse lately' };
const signed = (n) => (n > 0 ? `+${n}` : String(n));

/** What is open, kept while the tab draws itself again: folds by pair, and the one Raise or Lower form. */
const folds = new Set();
let form = null;       // { key, way, size, why }
let extra = new Set(); // pairs shown by hand although nothing is known of them yet
let extraWho = new Map(); // the same for people: reputation key to name
let typed = ''; // the name being typed for a new reputation

/** Where a change came from, in words. */
function cameFrom(x) {
    if (x.by === 'hand') return 'by hand';
    if (x.by === 'import' || x.source?.type === 'import') return 'from a file';
    const from = { fight: 'after a fight', truce: 'they made peace', war: 'they went to war' }[x.by];
    const at = Number.isInteger(x.source?.messageId) ? `message ${x.source.messageId}` : '';
    return [from || (at ? '' : 'read from the story'), at].filter(Boolean).join(', ');
}

/** A bar from -100 to 100 with neutral in the middle. */
function bar(entry) {
    const b = el('div', `snpc-cr-standbar is-${entry.band.id}`);
    b.setAttribute('role', 'img');
    b.setAttribute('aria-label', `${entry.band.label}, ${entry.score} on a scale from -100 to 100`);
    b.title = `${signed(entry.score)} (from -100 to 100)`;
    const fill = el('i');
    fill.style.left = `${entry.score < 0 ? 50 + entry.score / 2 : 50}%`;
    fill.style.width = `${Math.abs(entry.score) / 2}%`;
    b.append(fill);
    return b;
}

/** `change({ way, size, why })` keeps it. */
function changeForm(change, redraw) {
    const f = el('div', 'snpc-cr-stand-form');
    const size = el('select', 'text_pole');
    size.setAttribute('aria-label', 'How much');
    for (const s of Object.keys(STANDING_SIZES)) size.append(new Option(`${SIZE_LABELS[s]} (${signed(form.way * STANDING_SIZES[s])})`, s));
    size.value = form.size;
    size.addEventListener('change', () => { form.size = size.value; });
    const why = el('input', 'text_pole');
    why.placeholder = 'Why, in a few words (optional)';
    why.maxLength = 200;
    why.value = form.why;
    why.addEventListener('input', () => { form.why = why.value; });
    const go = () => {
        const { way, size: s } = form;
        const reason = why.value.trim();
        form = null;
        change({ way, size: s, why: reason });
        redraw();
    };
    why.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    const tools = el('div', 'snpc-cog-bar');
    tools.append(button(form.way > 0 ? 'fa-arrow-up' : 'fa-arrow-down', form.way > 0 ? 'Raise it' : 'Lower it', '', go, 'is-primary'),
        button('', 'Cancel', '', () => { form = null; redraw(); }));
    f.append(size, why, tools);
    return f;
}

/**
 * Where the pair starts, and what has changed it in this chat.
 * how: { known, had, set({ score, note }), undo(id), save(), startHelp }: a standing's or a reputation's own ways.
 */
function detailsFold(entry, how, { redraw, open }) {
    const fold = el('details', 'snpc-cr-details snpc-cr-stand-history');
    // Every row has a fold of the same name: this tells them apart when the screen keeps what was open.
    fold.dataset.fold = `standing ${entry.key}`;
    fold.open = folds.has(entry.key);
    fold.addEventListener('toggle', () => { if (fold.open) folds.add(entry.key); else folds.delete(entry.key); });
    const count = entry.changes.length + (how.story?.length || 0);
    fold.append(el('summary', '', count ? `Details (${count} ${count === 1 ? 'change' : 'changes'})` : 'Details'));
    if (how.conflict) fold.append(how.conflict());
    for (const c of how.story || []) {
        const row = el('div', 'snpc-cr-stand-change');
        row.append(el('span', 'snpc-cr-stand-why', kinChangeLine(c)), button('fa-rotate-left', '', 'Undo: takes this change out of this chat', () => { removeStoryChange(c.id); redraw(); }));
        fold.append(row);
    }
    if (how.noScore) return fold;
    const now = el('div', 'snpc-cr-stand-now');
    now.append(el('span', `snpc-cr-band is-${entry.band.id}`, entry.band.label), bar(entry));
    fold.append(now);
    if (form?.key === entry.key && open) fold.append(changeForm(how.change, redraw));
    else if (open) {
        const tools = el('div', 'snpc-cog-bar');
        const start = (way) => () => { form = { key: entry.key, way, size: 'small', why: '' }; redraw(); };
        tools.append(button('fa-arrow-up', 'Raise', how.raiseHelp, start(1)), button('fa-arrow-down', 'Lower', how.lowerHelp, start(-1)));
        fold.append(tools);
    }
    const { known, had, set } = how;
    if (known) {
        const row = el('div', 'snpc-cr-stand-start');
        const score = el('input', 'text_pole');
        score.type = 'number';
        score.min = '-100';
        score.max = '100';
        score.step = '5';
        score.value = String(had?.score || 0);
        score.setAttribute('aria-label', 'Where every story starts, from -100 to 100');
        const note = el('input', 'text_pole');
        note.placeholder = 'Why (optional)';
        note.value = had?.note || '';
        note.setAttribute('aria-label', 'Why they start there');
        score.addEventListener('change', () => set({ score: score.value }));
        note.addEventListener('change', () => set({ note: note.value.trim() }));
        const label = el('span', 'notes', 'Starts at');
        label.title = how.startHelp;
        row.append(label, score, note);
        fold.append(row);
    }
    for (const x of entry.changes) {
        const row = el('div', 'snpc-cr-stand-change');
        const words = el('span', 'snpc-cr-stand-why', x.why || (x.delta > 0 ? 'Better' : 'Worse'));
        words.append(el('small', 'notes', [x.date, cameFrom(x)].filter(Boolean).join(' · ')));
        row.append(el('b', `snpc-cr-stand-delta ${x.delta > 0 ? 'is-up' : 'is-down'}`, signed(x.delta)), words,
            button('fa-rotate-left', '', 'Undo: takes this change out of this chat', () => { how.undo(x.id); redraw(); }));
        fold.append(row);
    }
    const older = entry.sum - entry.changes.reduce((n, x) => n + x.delta, 0);
    if (older) fold.append(el('p', 'notes', `Older changes add up to ${signed(older)}.`));
    if (!entry.changes.length && !older) fold.append(el('p', 'notes', open ? 'Nothing has changed it in this chat.' : 'Open a chat to see what changed it there.'));
    return fold;
}

/** One row: a name, one menu with how it is, what the story is told, and the button that keeps it for every story. */
function fillRow(row, e, name, how, { redraw }) {
    const head = el('div', 'snpc-cr-stand-head');
    const pick = el('select', 'text_pole snpc-cr-stand-pick');
    for (const [id, label] of how.choices) pick.append(new Option(label, id));
    pick.value = how.choice;
    pick.setAttribute('aria-label', how.pickLabel);
    pick.addEventListener('change', () => { how.pick(pick.value); pick.blur(); redraw(); });
    head.append(name, pick);
    row.append(head);
    const told = el('p', 'notes snpc-cr-stand-told', how.told ? `The story is told: ${how.told}` : 'Nothing between them, so the story is told nothing.');
    if (e?.trend) {
        const t = el('span', `snpc-cr-trend is-${e.trend}`, TREND_LABELS[e.trend]);
        t.prepend(el('i', `fa-solid ${e.trend === 'better' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}`));
        if (e.why) t.title = e.why;
        told.append(' ', t);
    }
    row.append(told);
    if (how.unsaved) {
        const keep = el('div', 'snpc-cr-stand-keep');
        keep.append(el('small', 'notes', 'Only in this chat so far.'), button('fa-globe', 'Save to world', 'Makes this how every story starts. The changes then leave this chat\'s list.', () => { how.save(); redraw(); }));
        row.append(keep);
    }
}

/** "Friends and enemies" in short, for its heading: "At war with Harbour Watch, and 2 more". */
export function tiesInShort(c) {
    const { world } = chatWorld('');
    const list = tiesOfGroup(world, chatStandings(world), c.id);
    return !list.length ? 'None' : list.length === 1 ? list[0].words : `${list[0].words}, and ${list.length - 1} more`;
}

/** What a conflict is about, how heated it is, and whether it is secret. */
function conflictFields(c, other, conflict, canon, redraw) {
    const box = el('div', 'snpc-cr-conflict-fields');
    const about = el('input', 'text_pole');
    about.value = conflict.about;
    about.placeholder = 'What it is about, in a few words (optional)';
    about.setAttribute('aria-label', 'What it is about');
    about.addEventListener('change', () => { setConflictDetails(c.id, other, { about: about.value.trim() }); });
    const heat = el('select', 'text_pole');
    for (const h of HEATS) heat.append(new Option(HEAT_LABELS[h], h));
    heat.value = conflict.heat;
    heat.setAttribute('aria-label', 'How heated it is');
    heat.addEventListener('change', () => { setConflictDetails(c.id, other, { heat: heat.value }); redraw(); });
    box.append(about, heat);
    // Who knows of it is the world's to say: a conflict that only this chat has is public until it is saved.
    if (conflictBetween(canon.conflicts, c.id, other)) {
        const label = el('label', 'snpc-cog-field-check');
        const secret = el('input');
        secret.type = 'checkbox';
        secret.checked = conflict.secret;
        secret.addEventListener('change', () => changeCanon('', (r) => { const x = conflictBetween(r.conflicts, c.id, other); if (!x) return false; x.secret = secret.checked; return true; }));
        label.append(secret, el('span', '', 'Secret (only the members know of it)'));
        box.append(label);
    }
    return box;
}

/** "Friends and enemies": how a group gets on with each other group, and with everyone outside it. `show(id)` opens another group. */
export function friendsBox(c, { redraw, show }) {
    const box = el('div', 'snpc-cr-standing');
    const { world } = chatWorld('');
    const canon = canonWorld('');
    const open = Boolean(cognitionStore());
    const all = chatStandings(world);
    const keyOf = (other) => (other ? standingKey(c.id, other) : `${c.id}|`);
    const shown = new Map(tiesOfGroup(world, all, c.id).map(t => [t.other, t]));
    // A pair with a history stays in the list when it is neutral again, and so does one picked to be set.
    const quiet = [...all.values()].filter(e => (e.a === c.id || e.b === c.id) && (e.changes.length || e.sum)).map(e => (e.a === c.id ? e.b : e.a));
    for (const key of extra) if (key.split('|').includes(c.id)) quiet.push(key.split('|').find(x => x !== c.id) ?? '');
    for (const other of quiet) if (!shown.has(other) && (!other || circleById(world.circles, other))) shown.set(other, { other, conflict: null });

    for (const { other } of shown.values()) {
        const o = other ? circleById(world.circles, other) : null;
        const key = keyOf(other);
        const conflict = conflictBetween(world.conflicts, c.id, other);
        const e = { ...(o ? all.get(key) || standingBetween(world, null, c.id, other) : { score: 0, changes: [], sum: 0 }), key };
        const row = el('div', 'snpc-cr-stand');
        row.dataset.with = other;
        const name = el(o ? 'button' : 'span', 'snpc-cr-stand-name', o ? o.name : 'Everyone outside it');
        if (o) {
            name.type = 'button';
            name.title = `Open ${o.name}`;
            name.addEventListener('click', () => show(other));
        }
        const mine = open ? chatTieChanges(c.id, other) : { conflicts: [], standing: 0 };
        const how = {
            choices: o ? TIE_CHOICES : OUTSIDER_CHOICES,
            choice: tieChoice(conflict, e.score),
            pickLabel: `How ${c.name} gets on with ${o ? o.name : 'everyone outside it'}`,
            pick: (v) => { extra.add(key); setGroupTieByHand(c.id, other, v); },
            told: toldOfTie(world, conflict, o ? e : null),
            unsaved: Boolean(mine.conflicts.length || mine.standing),
            story: mine.conflicts,
            conflict: conflict ? () => conflictFields(c, other, conflict, canon, redraw) : null,
            noScore: !o,
            known: o && circleById(canon.circles, c.id) && circleById(canon.circles, other),
            had: o ? standingStart(canon, c.id, other) : null,
            set: (what) => changeCanon('', (r) => setStandingStart(r, c.id, other, what)),
            change: (what) => changeStandingByHand(c.name, o.name, what),
            undo: undoStanding,
            save: () => saveGroupTieToWorld(c.id, other),
            raiseHelp: 'They get on better, in this chat',
            lowerHelp: 'They get on worse, in this chat',
            startHelp: 'Where the two stand when a story begins, from -100 (hostile) to 100 (close). This is part of the world, like the groups.',
        };
        fillRow(row, e, name, how, { redraw });
        if (o || conflict || how.story.length) row.append(detailsFold(e, how, { redraw, open }));
        box.append(row);
    }
    if (!shown.size) box.append(el('p', 'notes', 'No friends or enemies yet. The story adds them as it goes, or pick a group below.'));

    const rest = world.circles.filter(o => o.id !== c.id && !shown.has(o.id)).sort((a, b) => a.name.localeCompare(b.name));
    if (rest.length || !shown.has('')) {
        const pick = el('select', 'text_pole snpc-cr-stand-add');
        pick.setAttribute('aria-label', 'Set how it gets on with another group');
        pick.append(new Option('Add another group…', '?'));
        if (!shown.has('')) pick.append(new Option('Everyone outside it', ''));
        for (const o of rest) pick.append(new Option(o.name, o.id));
        pick.addEventListener('change', () => {
            if (pick.value === '?') return;
            extra.add(keyOf(pick.value));
            pick.blur();
            redraw();
        });
        box.append(pick);
    }
    return box;
}

/** The Reputation part of a circle's panel: what it thinks of people, the player first. */
export function reputationBox(c, { redraw }) {
    const box = el('div', 'snpc-cr-reputation');
    const { world } = chatWorld('');
    const canon = canonWorld('');
    const open = Boolean(cognitionStore());
    const roster = cognitionRoster();
    const player = roster.player;
    const all = chatReputations(world);
    const rows = [...all].filter(([, e]) => e.circle === c.id).map(([key, e]) => ({ ...e, key }));
    for (const [key, who] of extraWho) {
        if (all.has(key) || !key.startsWith(`${c.id}|`)) continue;
        rows.push({ who, whoKey: key.slice(c.id.length + 1), circle: c.id, start: 0, sum: 0, note: '', changes: [], score: 0, band: reputationBand(0), trend: '', why: '', key });
    }
    const mine = (e) => Number(e.whoKey === player?.id);
    rows.sort((x, y) => mine(y) - mine(x) || Math.abs(y.score) - Math.abs(x.score) || x.who.localeCompare(y.who));

    for (const e of rows) {
        const row = el('div', 'snpc-cr-stand');
        row.dataset.who = e.whoKey;
        const name = el('span', 'snpc-cr-stand-name', mine(e) ? `${e.who} (you)` : e.who);
        const how = {
            choices: REPUTATION_CHOICES,
            choice: e.band.id,
            pickLabel: `What ${c.name} thinks of ${e.who}`,
            pick: (v) => { extraWho.set(e.key, e.who); setReputationBandByHand(e.who, c.id, v); },
            told: reputationLine(e, world.circles),
            unsaved: open && Boolean(e.sum),
            known: circleById(canon.circles, c.id),
            had: reputationStart(canon, e.who, c.id, reputationWho),
            set: (what) => changeCanon('', (r) => setReputationStart(r, e.who, c.id, what, reputationWho)),
            change: (what) => changeReputationByHand(e.who, c.name, what),
            undo: undoReputation,
            save: () => saveReputationToWorld(e.who, c.id),
            raiseHelp: 'They think better of them, in this chat',
            lowerHelp: 'They think worse of them, in this chat',
            startHelp: 'What they think when a story begins, from -100 (hated) to 100 (honored). This is part of the world, like the groups.',
        };
        fillRow(row, e, name, how, { redraw });
        row.append(detailsFold(e, how, { redraw, open }));
        box.append(row);
    }
    if (!rows.length) box.append(el('p', 'notes', 'They think nothing much of anyone yet. It changes when the story shows someone win or lose their respect, or by hand.'));

    const add = el('div', 'snpc-cog-bar snpc-cr-rep-add');
    const who = el('input', 'text_pole');
    who.placeholder = 'Whose reputation? Type a name…';
    who.maxLength = 80;
    who.value = typed;
    who.setAttribute('aria-label', `Someone ${c.name} thinks something of`);
    who.addEventListener('input', () => { typed = who.value; });
    const list = el('datalist');
    list.id = 'snpc-cr-rep-names';
    who.setAttribute('list', list.id);
    const there = new Set(rows.map(e => e.whoKey));
    for (const n of new Set([player?.name, ...cardsOf('').map(x => x.name)].filter(Boolean))) if (!there.has(reputationWho(n))) list.append(new Option(n));
    const go = () => {
        const name = who.value.replace(/\s+/g, ' ').trim();
        if (!name) { who.focus(); return; }
        const id = roster.idOf(name);
        const key = reputationKey(c.id, reputationWho(name));
        typed = '';
        if (!there.has(key.slice(c.id.length + 1))) extraWho.set(key, id ? roster.nameOf(id) : name);
        folds.add(key);
        who.blur();
        redraw();
    };
    who.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    add.append(who, list, button('fa-plus', 'Add', 'Shows a row for them, neutral until you change it.', go));
    box.append(add);
    return box;
}

/** For tests: forget what was open. */
export function resetStandingBox() { folds.clear(); form = null; extra = new Set(); extraWho = new Map(); typed = ''; }
