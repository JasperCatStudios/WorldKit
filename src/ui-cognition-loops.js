import { getContext } from '../../../../st-context.js';
import { addByHand, editByHand, settleLoopByHand, keepLoopOpen, cognitionSettings } from './cognition.js';
import { removeLoop } from './cognition-fix.js';
import { peopleChips, facts, card } from './ui-cognition-cards.js';
import { listDetail } from './ui-cognition-list.js';
import { listGroups } from './ui-cognition-group.js';
import { LOOP_KIND_LIST, LOOP_ENDS, LOOP_END_WORDS, loopLabel, knowsLoop, everyoneKnows, loopScore, isStaleLoop, loopSilence } from './cognition-loops-core.js';

/**
 * WorldKit Cognition: the Unfinished business tab (fork). What one person knows of that is not settled:
 * promises, threats, debts, deadlines, plans and open questions, best first, then how the last
 * few settled ones ended. Each can be added, settled, opened again, pinned or fixed by hand.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

export const LOOP_FIELDS = [
    { key: 'kind', kind: 'select', label: 'Kind', options: LOOP_KIND_LIST.map(k => [k.id, `${k.label}: ${k.hint}`]) },
    { key: 'text', kind: 'textarea', label: 'What is left open', hint: 'One line, with names: "Jeralt promised Byleth to be back before the full moon."' },
    { key: 'quote', kind: 'text', label: 'Words said', noPronounCheck: true, hint: 'Optional: the words it was said in, as said.' },
    { key: 'owes', kind: 'person', label: 'Made by', blank: '(nobody in particular)', unlisted: true, hint: 'Who promised, threatens, owes, plans or asks.' },
    { key: 'to', kind: 'person', label: 'Toward', blank: '(nobody in particular)', unlisted: true },
    { key: 'aware', kind: 'people', label: 'Who else knows of it', hint: 'Whoever made it and whoever it is toward always know.' },
    { key: 'everyone', kind: 'check', label: 'Everyone in the scene knows of it' },
    { key: 'due', kind: 'text', label: 'Due', placeholder: 'Before the full moon' },
    { key: 'pinned', kind: 'check', label: 'Always send while open (never trimmed)' },
];

export const HOW_HINT = { kept: 'It was done, paid or answered.', broken: 'It was not done, or was turned against.', dropped: 'Let go: nobody holds anyone to it now.', expired: 'Its time ran out.' };

function settleRow(loop, button, onDone) {
    const row = el('div', 'snpc-cog-settle');
    const how = el('select', 'text_pole');
    for (const e of LOOP_ENDS) how.append(new Option(`${LOOP_END_WORDS[e][0].toUpperCase()}${LOOP_END_WORDS[e].slice(1)}: ${HOW_HINT[e]}`, e));
    const why = el('input', 'text_pole');
    why.placeholder = 'How it ended, with names (optional)';
    row.append(how, why,
        button('Settle', () => { settleLoopByHand(loop.id, how.value, why.value); onDone(); }, { icon: 'fa-check' }),
        button('', onDone, { icon: 'fa-xmark', title: 'Cancel' }));
    return row;
}

const lastMessageId = () => Math.max(0, (getContext()?.chat?.length || 1) - 1);
const stale = (l) => isStaleLoop(l, lastMessageId(), cognitionSettings().loopsStaleAfter);

/** One piece of unfinished business, whole, with its buttons. ctx is renderLoops's. */
export function loopCard({ roster, people, buildForm, button, swapIn, sourceWords }, loop) {
    const lastMessage = lastMessageId();
    const row = card(`${loop.pinned ? 'is-pinned' : ''}${loop.status !== 'open' ? ' is-settled' : ''}`.trim());
    const head = el('div', 'snpc-cog-row-head');
    head.append(el('span', `snpc-cog-badge is-loop-${loop.kind}`, loopLabel(loop.kind)));
    head.append(el('b', 'snpc-cog-card-title', loop.text || '(no words)'));
    if (loop.status !== 'open') head.append(el('span', `snpc-cog-badge is-end-${loop.status}`, LOOP_END_WORDS[loop.status]));
    const quiet = stale(loop) ? loopSilence(loop, lastMessage) : null;
    if (quiet !== null) head.append(el('span', 'snpc-cog-badge is-stale', 'Maybe stale'));
    row.append(head);
    if (quiet !== null) {
        const note = el('div', 'snpc-cog-stale notes', `Nobody has talked about this for ${quiet} messages. `);
        note.append(button('Close it', () => settleLoopByHand(loop.id, 'dropped', `Let go: nobody talked about it for ${quiet} messages.`), { icon: 'fa-check', title: 'Settle it as dropped. You can open it again.' }),
            button('Keep it', () => keepLoopOpen(loop.id, lastMessage), { icon: 'fa-hand', title: 'Keep it open, and count again from now' }));
        row.append(note);
    }
    if (loop.quote) row.append(el('div', 'snpc-cog-quote', `“${loop.quote}”`));
    const grid = facts([
        ['Made by', loop.owes ? roster.nameOf(loop.owes) || 'someone' : ''],
        ['Toward', loop.to ? roster.nameOf(loop.to) || 'someone' : ''],
        ['About', loop.about],
        ['Due', loop.due],
    ]);
    if (grid) row.append(grid);
    if (everyoneKnows(loop)) row.append(peopleChips('Known to', [{ name: 'everyone in the scene', words: '', stand: 'knows' }]));
    else {
        const aware = [...new Set(loop.aware)].map(id => ({ name: roster.nameOf(id), stand: 'knows', words: '' })).filter(p => p.name);
        if (aware.length) row.append(peopleChips('Known to', aware));
    }
    if (loop.why) row.append(el('div', 'snpc-cog-text', loop.status === 'open' ? loop.why : `How it ended: ${loop.why}`));
    const foot = el('div', 'snpc-cog-row-foot');
    foot.append(el('small', 'notes', sourceWords(loop)));
    const acts = el('span', 'snpc-cog-acts');
    if (loop.status === 'open') {
        acts.append(button('', () => { const s = settleRow(loop, button, () => s.remove()); row.append(s); }, { icon: 'fa-flag-checkered', title: 'Settle: kept, broken, dropped or ran out' }));
        acts.append(button('', () => editByHand('loop', loop.id, { pinned: !loop.pinned }), { icon: 'fa-thumbtack', title: loop.pinned ? 'Unpin' : 'Pin: always send while open' }));
    } else {
        acts.append(button('', () => settleLoopByHand(loop.id, 'open'), { icon: 'fa-rotate-left', title: 'Open it again' }));
    }
    acts.append(button('', () => swapIn(row, back => buildForm(LOOP_FIELDS, loop, {
        people, onSave: (data) => editByHand('loop', loop.id, data), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit' }));
    if (loop.source.type === 'chat') acts.append(button('', () => removeLoop(loop.id), { icon: 'fa-arrow-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('', () => removeLoop(loop.id), { icon: 'fa-trash', title: 'Delete', danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}

/**
 * @param {HTMLElement} body
 * @param {{ store: object, roster: object, people: object, who: string, name: string, buildForm: Function, button: Function, swapIn: Function, sourceWords: Function }} ctx
 */
export function renderLoops(body, { store, roster, people, who, name, buildForm, button, swapIn, sourceWords, redraw }) {
    const latest = store.order || 0;
    const staleNow = new Set((store.loops || []).filter(stale).map(l => l.id));
    const mine = (store.loops || []).filter(l => knowsLoop(l, who));
    const open = mine.filter(l => l.status === 'open').sort((a, b) => loopScore(b, latest) - loopScore(a, latest) || b.story_order - a.story_order);
    const settled = mine.filter(l => l.status !== 'open').sort((a, b) => b.closed_order - a.closed_order);

    const top = el('div', 'snpc-cog-bar');
    top.append(button('Add unfinished business', () => {
        const host = el('div', 'snpc-cog-editing');
        host.append(buildForm(LOOP_FIELDS, { kind: 'promise', owes: who }, {
            people,
            saveLabel: 'Add',
            onSave: (data) => {
                if (!data.text) throw new Error('Write what is left open first.');
                addByHand('loop', { ...data, aware: [...data.aware, who].filter(id => id) });
            },
            onCancel: () => { host.remove(); redraw?.(); },
        }));
        top.after(host);
    }, { icon: 'fa-plus' }));
    body.append(top);
    body.append(el('p', 'notes', `Only what ${name} knows of shows here, and only that goes to the story under ${name}'s name. One everyone knows of goes once for the whole scene.`));

    const byId = new Map(mine.map((l, i) => [l.id, i]));
    const rank = new Map([...open, ...settled].map((l, i) => [l.id, i]));
    listDetail(body, {
        id: `loops:${who}`,
        empty: `Nothing ${name} knows of is left open in this chat.`,
        items: mine.map(l => ({
            key: l.id, l,
            title: l.text || '(no words)',
            badge: l.status === 'open' ? (staleNow.has(l.id) ? 'maybe stale' : loopLabel(l.kind)) : LOOP_END_WORDS[l.status],
            badgeClass: l.status === 'open' ? (staleNow.has(l.id) ? 'is-stale' : `is-loop-${l.kind}`) : `is-end-${l.status}`,
            dim: l.status !== 'open',
            meta: [l.status === 'open' ? '' : loopLabel(l.kind), l.owes ? `by ${roster.nameOf(l.owes) || 'someone'}` : '', l.to ? `to ${roster.nameOf(l.to) || 'someone'}` : '', l.due ? `due ${l.due}` : '', l.pinned ? 'pinned' : ''].filter(Boolean).join(' · '),
            text: [l.quote, l.about, l.why, l.aware.map(id => roster.nameOf(id)).join(' ')].join(' '),
        })),
        sorts: [
            { id: 'best', label: 'Most pressing first', compare: (a, b) => rank.get(a.l.id) - rank.get(b.l.id) },
            { id: 'new', label: 'Newest first', compare: (a, b) => b.l.story_order - a.l.story_order },
            { id: 'old', label: 'Oldest first', compare: (a, b) => a.l.story_order - b.l.story_order || byId.get(a.l.id) - byId.get(b.l.id) },
        ],
        filters: [
            { id: 'status', label: 'Open or settled', options: [['', 'Open and settled'], ['open', 'Still open'], ['settled', 'Settled'], ['stale', 'Maybe stale']],
                test: (it, v) => (v === 'open' ? it.l.status === 'open' : v === 'settled' ? it.l.status !== 'open' : it.l.status === 'open' && staleNow.has(it.l.id)) },
            { id: 'kind', label: 'Kind', options: [['', 'Every kind'], ...LOOP_KIND_LIST.map(k => [k.id, k.label])], test: (it, v) => it.l.kind === v },
        ],
        groups: listGroups({ store, roster, who }, it => ['loop', it.l]),
        detail: (it) => loopCard({ roster, people, buildForm, button, swapIn, sourceWords }, it.l),
    });
}
