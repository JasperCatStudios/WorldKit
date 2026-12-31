import { getContext } from '../../../../st-context.js';
import { editByHand, settleLoopByHand, keepLoopOpen, cognitionSettings } from './cognition.js';
import { removeLoop } from './cognition-fix.js';
import { peopleChips, facts, card } from './ui-cognition-cards.js';
import { LOOP_KIND_LIST, LOOP_ENDS, LOOP_END_WORDS, loopLabel, everyoneKnows, isStaleLoop, loopSilence } from './cognition-loops-core.js';

/**
 * WorldKit Cognition: unfinished business on the Cognition screen (fork): promises, threats, debts, deadlines, plans and open questions,
 * each on a card where it can be settled, opened again, pinned or fixed by hand. What is listed is in ui-cognition-scenes.js.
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

/** One piece of unfinished business, whole, with its buttons. ctx: { roster, people, buildForm, button, swapIn, sourceWords }. */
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
        acts.append(button('Settle', () => { const s = settleRow(loop, button, () => s.remove()); row.append(s); }, { icon: 'fa-flag-checkered', title: 'Settle: kept, broken, dropped or ran out' }));
        acts.append(button(loop.pinned ? 'Unpin' : 'Pin', () => editByHand('loop', loop.id, { pinned: !loop.pinned }), { icon: 'fa-thumbtack', title: loop.pinned ? 'Unpin' : 'Pin: always send while open' }));
    } else {
        acts.append(button('Open again', () => settleLoopByHand(loop.id, 'open'), { icon: 'fa-rotate-left', title: 'Open it again' }));
    }
    acts.append(button('Edit', () => swapIn(row, back => buildForm(LOOP_FIELDS, loop, {
        people, onSave: (data) => editByHand('loop', loop.id, data), onCancel: back,
    })), { icon: 'fa-pen', title: 'Edit' }));
    if (loop.source.type === 'chat') acts.append(button('Take back', () => removeLoop(loop.id), { icon: 'fa-arrow-rotate-left', title: 'Undo: take back what the reader added' }));
    acts.append(button('Delete', () => removeLoop(loop.id), { icon: 'fa-trash', title: 'Delete this unfinished business', danger: true }));
    foot.append(acts);
    row.append(foot);
    return row;
}
