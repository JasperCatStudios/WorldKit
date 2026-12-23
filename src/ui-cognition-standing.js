import { chatWorld, canonWorld, chatStandings, changeStandingByHand, undoStanding, saveStandingToWorld } from './cognition-kin.js';
import { cognitionStore } from './cognition.js';
import { circleById } from './cognition-circles-core.js';
import { conflictBetween, CONFLICT_KIND_LABELS } from './cognition-conflicts-core.js';
import { standingBetween, standingKey, standingStart, setStandingStart, conflictSuggestion, STANDING_SIZES } from './cognition-standing-core.js';
import { changeCanon } from './ui-cognition-kin.js';

/**
 * WorldKit Cognition: how a circle stands with the others, on the Circles tab (fork). One row for each circle it has a standing
 * with: the band in words, a bar, whether it got better or worse lately, Raise and Lower, and a fold with where the pair starts and
 * every change with its undo. The numbers are for this screen only; the story gets words. Every rule is in
 * cognition-standing-core.js.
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

function changeForm(names, redraw) {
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
        changeStandingByHand(names[0], names[1], { way, size: s, why: reason });
        redraw();
    };
    why.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    const tools = el('div', 'snpc-cog-bar');
    tools.append(button(form.way > 0 ? 'fa-arrow-up' : 'fa-arrow-down', form.way > 0 ? 'Raise it' : 'Lower it', '', go, 'is-primary'),
        button('', 'Cancel', '', () => { form = null; redraw(); }));
    f.append(size, why, tools);
    return f;
}

/** Where the pair starts, and what has changed it in this chat. */
function historyFold(entry, a, b, { redraw, canon, open }) {
    const fold = el('details', 'snpc-cr-details snpc-cr-stand-history');
    // Every row has a fold of the same name: this tells them apart when the screen keeps what was open.
    fold.dataset.fold = `standing ${entry.key}`;
    fold.open = folds.has(entry.key);
    fold.addEventListener('toggle', () => { if (fold.open) folds.add(entry.key); else folds.delete(entry.key); });
    fold.append(el('summary', '', entry.changes.length ? `History (${entry.changes.length})` : 'History'));
    const had = standingStart(canon, a, b);
    const known = circleById(canon.circles, a) && circleById(canon.circles, b);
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
        const set = (what) => changeCanon('', (r) => setStandingStart(r, a, b, what));
        score.addEventListener('change', () => set({ score: score.value }));
        note.addEventListener('change', () => set({ note: note.value.trim() }));
        const label = el('span', 'notes', 'Starts at');
        label.title = 'Where the two stand when a story begins, from -100 (hostile) to 100 (close). This is part of the world, like the circles.';
        row.append(label, score, note);
        fold.append(row);
    }
    for (const x of entry.changes) {
        const row = el('div', 'snpc-cr-stand-change');
        const words = el('span', 'snpc-cr-stand-why', x.why || (x.delta > 0 ? 'Better' : 'Worse'));
        words.append(el('small', 'notes', [x.date, cameFrom(x)].filter(Boolean).join(' · ')));
        row.append(el('b', `snpc-cr-stand-delta ${x.delta > 0 ? 'is-up' : 'is-down'}`, signed(x.delta)), words,
            button('fa-rotate-left', '', 'Undo: takes this change out of this chat', () => { undoStanding(x.id); redraw(); }));
        fold.append(row);
    }
    const older = entry.sum - entry.changes.reduce((n, x) => n + x.delta, 0);
    if (older) fold.append(el('p', 'notes', `Older changes add up to ${signed(older)}.`));
    if (!entry.changes.length && !older) fold.append(el('p', 'notes', open ? 'Nothing has changed it in this chat.' : 'Open a chat to see what changed it there.'));
    else if (known) {
        fold.append(button('fa-globe', 'Save to world', 'Makes where they stand now the place every story starts from. The changes then leave this chat\'s list.', () => { saveStandingToWorld(a, b); redraw(); }));
    }
    return fold;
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
        const head = el('div', 'snpc-cr-stand-head');
        const name = el('button', 'snpc-cr-stand-name', other.name);
        name.type = 'button';
        name.title = `Show ${other.name}`;
        name.addEventListener('click', () => show(other.id));
        head.append(name, el('span', `snpc-cr-band is-${e.band.id}`, e.band.label));
        if (e.trend) {
            const t = el('span', `snpc-cr-trend is-${e.trend}`, TREND_LABELS[e.trend]);
            t.prepend(el('i', `fa-solid ${e.trend === 'better' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}`));
            if (e.why) t.title = e.why;
            head.append(t);
        }
        row.append(head, bar(e));
        if (form?.key === e.key && open) row.append(changeForm([c.name, other.name], redraw));
        else if (open) {
            const tools = el('div', 'snpc-cog-bar');
            const start = (way) => () => { form = { key: e.key, way, size: 'small', why: '' }; redraw(); };
            tools.append(button('fa-arrow-up', 'Raise', `They get on better, in this chat`, start(1)), button('fa-arrow-down', 'Lower', `They get on worse, in this chat`, start(-1)));
            row.append(tools);
        }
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
        row.append(historyFold(e, e.a, e.b, { redraw, canon, open }));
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

/** For tests: forget what was open. */
export function resetStandingBox() { folds.clear(); form = null; extra = new Set(); }
