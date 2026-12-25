import {
    chatWorld, canonWorld, cardsOf, chatStandings, changeStandingByHand, undoStanding, saveStandingToWorld,
    chatReputations, changeReputationByHand, undoReputation, saveReputationToWorld, reputationWho,
} from './cognition-kin.js';
import { cognitionStore, cognitionRoster } from './cognition.js';
import { circleById } from './cognition-circles-core.js';
import { conflictBetween, CONFLICT_KIND_LABELS } from './cognition-conflicts-core.js';
import { standingBetween, standingKey, standingStart, setStandingStart, conflictSuggestion, STANDING_SIZES } from './cognition-standing-core.js';
import { reputationStart, setReputationStart, reputationKey, reputationBand } from './cognition-reputation-core.js';
import { changeCanon } from './ui-cognition-kin.js';

/**
 * WorldKit Cognition: how a circle stands with the others, on the Circles tab (fork). One row for each circle it has a standing
 * with: the band in words, a bar, whether it got better or worse lately, Raise and Lower, and a fold with where the pair starts and
 * every change with its undo. The numbers are for this screen only; the story gets words. Every rule is in
 * cognition-standing-core.js.
 *
 * Under it, what the circle thinks of people (cognition-reputation-core.js), in the same rows.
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
function historyFold(entry, how, { redraw, open }) {
    const fold = el('details', 'snpc-cr-details snpc-cr-stand-history');
    // Every row has a fold of the same name: this tells them apart when the screen keeps what was open.
    fold.dataset.fold = `standing ${entry.key}`;
    fold.open = folds.has(entry.key);
    fold.addEventListener('toggle', () => { if (fold.open) folds.add(entry.key); else folds.delete(entry.key); });
    fold.append(el('summary', '', entry.changes.length ? `History (${entry.changes.length})` : 'History'));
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
    else if (known) {
        fold.append(button('fa-globe', 'Save to world', 'Makes where they stand now the place every story starts from. The changes then leave this chat\'s list.', () => { how.save(); redraw(); }));
    }
    return fold;
}

/** The band, the trend, the bar, and Raise and Lower: what a standing's row and a reputation's share. */
function fillRow(row, e, name, how, { redraw, open }) {
    const head = el('div', 'snpc-cr-stand-head');
    head.append(name, el('span', `snpc-cr-band is-${e.band.id}`, e.band.label));
    if (e.trend) {
        const t = el('span', `snpc-cr-trend is-${e.trend}`, TREND_LABELS[e.trend]);
        t.prepend(el('i', `fa-solid ${e.trend === 'better' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}`));
        if (e.why) t.title = e.why;
        head.append(t);
    }
    row.append(head, bar(e));
    if (form?.key === e.key && open) row.append(changeForm(how.change, redraw));
    else if (open) {
        const tools = el('div', 'snpc-cog-bar');
        const start = (way) => () => { form = { key: e.key, way, size: 'small', why: '' }; redraw(); };
        tools.append(button('fa-arrow-up', 'Raise', how.raiseHelp, start(1)), button('fa-arrow-down', 'Lower', how.lowerHelp, start(-1)));
        row.append(tools);
    }
}

/** The Standing part of a circle's panel. `show(id)` opens another circle's panel. */
export function standingBox(c, { redraw, show }) {
    const box = el('div', 'snpc-cr-standing');
    const { world } = chatWorld('');
    const canon = canonWorld('');
    const open = Boolean(cognitionStore());
    const all = chatStandings(world);
    const rows = [...all].filter(([, e]) => e.a === c.id || e.b === c.id).map(([key, e]) => ({ ...e, key }));
    for (const key of extra) {
        if (all.has(key) || !key.split('|').includes(c.id)) continue;
        const [a, b] = key.split('|');
        if (circleById(world.circles, a) && circleById(world.circles, b)) rows.push({ ...standingBetween(world, null, a, b), key });
    }
    const otherOf = (e) => circleById(world.circles, e.a === c.id ? e.b : e.a);
    rows.sort((x, y) => Math.abs(y.score) - Math.abs(x.score) || otherOf(x).name.localeCompare(otherOf(y).name));
    const title = el('div', 'snpc-kin-gen-title', rows.length ? `Standing (${rows.length})` : 'Standing');
    title.title = 'How this circle gets on with the others. The story is told in words, never the number.';
    box.append(title);

    for (const e of rows) {
        const other = otherOf(e);
        const row = el('div', 'snpc-cr-stand');
        row.dataset.with = other.id;
        const name = el('button', 'snpc-cr-stand-name', other.name);
        name.type = 'button';
        name.title = `Show ${other.name}`;
        name.addEventListener('click', () => show(other.id));
        const how = {
            known: circleById(canon.circles, e.a) && circleById(canon.circles, e.b),
            had: standingStart(canon, e.a, e.b),
            set: (what) => changeCanon('', (r) => setStandingStart(r, e.a, e.b, what)),
            change: (what) => changeStandingByHand(c.name, other.name, what),
            undo: undoStanding,
            save: () => saveStandingToWorld(e.a, e.b),
            raiseHelp: 'They get on better, in this chat',
            lowerHelp: 'They get on worse, in this chat',
            startHelp: 'Where the two stand when a story begins, from -100 (hostile) to 100 (close). This is part of the world, like the circles.',
        };
        fillRow(row, e, name, how, { redraw, open });
        const conflict = conflictBetween(world.conflicts, e.a, e.b);
        const hint = conflictSuggestion(e, conflict);
        if (hint) {
            const say = el('div', 'snpc-cr-stand-hint');
            say.append(el('span', '', hint.text));
            if (conflictBetween(canon.conflicts, e.a, e.b)) {
                say.append(button('', `Change to ${CONFLICT_KIND_LABELS[hint.kind].toLowerCase()}`, 'Changes the conflict between them. Nothing changes until you press this.', () => {
                    changeCanon('', (r) => { const x = conflictBetween(r.conflicts, e.a, e.b); if (!x) return false; x.kind = hint.kind; return true; });
                    redraw();
                }));
            }
            row.append(say);
        }
        row.append(historyFold(e, how, { redraw, open }));
        box.append(row);
    }
    if (!rows.length) box.append(el('p', 'notes', 'Neutral with every circle. It changes when the story shows their members act toward each other, or by hand.'));

    const rest = world.circles.filter(o => o.id !== c.id && !rows.some(e => otherOf(e).id === o.id)).sort((a, b) => a.name.localeCompare(b.name));
    if (rest.length) {
        const pick = el('select', 'text_pole snpc-cr-stand-add');
        pick.setAttribute('aria-label', 'Set how it stands with another circle');
        pick.append(new Option('With another circle…', ''));
        for (const o of rest) pick.append(new Option(o.name, o.id));
        pick.addEventListener('change', () => {
            if (!pick.value) return;
            const key = standingKey(c.id, pick.value);
            extra.add(key);
            folds.add(key);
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
    const title = el('div', 'snpc-kin-gen-title', rows.length ? `Reputation (${rows.length})` : 'Reputation');
    title.title = 'What this circle, as a group, thinks of someone. The story is told in words, never the number.';
    box.append(title);

    for (const e of rows) {
        const row = el('div', 'snpc-cr-stand');
        row.dataset.who = e.whoKey;
        const name = el('span', 'snpc-cr-stand-name', mine(e) ? `${e.who} (you)` : e.who);
        const how = {
            known: circleById(canon.circles, c.id),
            had: reputationStart(canon, e.who, c.id, reputationWho),
            set: (what) => changeCanon('', (r) => setReputationStart(r, e.who, c.id, what, reputationWho)),
            change: (what) => changeReputationByHand(e.who, c.name, what),
            undo: undoReputation,
            save: () => saveReputationToWorld(e.who, c.id),
            raiseHelp: 'They think better of them, in this chat',
            lowerHelp: 'They think worse of them, in this chat',
            startHelp: 'What they think when a story begins, from -100 (hated) to 100 (honored). This is part of the world, like the circles.',
        };
        fillRow(row, e, name, how, { redraw, open });
        row.append(historyFold(e, how, { redraw, open }));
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
