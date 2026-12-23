import { editByHand } from './cognition.js';
import { noteDeaths, noteReturn, removeDeath, sceneAt } from './cognition-deaths.js';
import { deadNow, whoKey } from './cognition-deaths-core.js';
import { facts, card } from './ui-cognition-cards.js';

/**
 * WorldKit Cognition: the Who died tab (fork). It is only there once somebody has died in this chat, or while a death is being
 * written down by hand.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const FIELDS = [
    { key: 'how', kind: 'text', label: 'How', hint: 'In a few words, with names: "stabbed by Monica".' },
    { key: 'place', kind: 'text', label: 'Where', noPronounCheck: true },
    { key: 'date', kind: 'text', label: 'Story date', noPronounCheck: true },
    { key: 'time', kind: 'text', label: 'Story time', noPronounCheck: true },
];
const WHO = { key: 'who', kind: 'person', label: 'Who died', blank: '(nobody yet)', unlisted: true };

/** Whether the tab has something to show. */
export const anyDeaths = (store) => Boolean(store?.deaths?.length || store?.kinChanges?.some(c => c.op === 'death'));

/** The form for a death noted by hand. onDone is called after saving and on cancel. */
function addForm({ people, roster, buildForm }, onDone) {
    const host = el('div', 'snpc-cog-editing');
    host.append(buildForm([WHO, ...FIELDS], sceneAt(), {
        people,
        saveLabel: 'Add',
        onSave: ({ who, how, ...scene }) => {
            const name = roster.nameOf(who);
            if (!name) throw new Error('Say who died first.');
            if (!noteDeaths([name], { how, scene })) throw new Error(`${name} is already on the list.`);
            onDone();
        },
        onCancel: onDone,
    }));
    return host;
}

const FROM = { read: 'read from the story', hand: 'set by hand', battle: 'a battle', mission: 'a mission', import: 'imported' };

export function renderDeaths(body, { store, roster, people, buildForm, button, swapIn, adding, setAdding }) {
    const key = whoKey(roster);
    const dead = deadNow(store, key);
    const top = el('div', 'snpc-cog-bar');
    if (adding) body.append(addForm({ people, roster, buildForm }, () => setAdding(false)));
    else top.append(button('Add a death', () => setAdding(true), { icon: 'fa-plus' }));
    body.append(top);
    if (dead.length) body.append(el('p', 'notes', 'Everyone who has died in this chat. The story is told, so nobody brings them back by mistake.'));

    const row = (d, now) => {
        const box = card(now ? 'snpc-cog-death' : 'snpc-cog-death is-settled');
        const head = el('div', 'snpc-cog-row-head');
        head.append(el('b', 'snpc-cog-card-title', d.who), el('span', `snpc-cog-badge ${d.back ? 'is-end-kept' : 'is-death'}`, d.back ? 'Alive again' : now ? 'Died' : 'Had died'));
        box.append(head);
        if (d.how) box.append(el('div', 'snpc-cog-text', d.how));
        const grid = facts([['Where', d.place], ['Story date', d.date], ['Story time', d.time], ['In', d.from]]);
        if (grid) box.append(grid);
        const foot = el('div', 'snpc-cog-row-foot');
        const from = d.by === 'read' && Number.isInteger(d.source?.messageId) ? `read from message ${d.source.messageId}` : FROM[d.by] || '';
        foot.append(el('small', 'notes', from));
        const acts = el('span', 'snpc-cog-acts');
        if (now) acts.append(button('Alive again', () => noteReturn(d.who), { icon: 'fa-heart-pulse', title: 'They were brought back, or never died. The death stays in the list below.' }));
        if (!d.kin) acts.append(button('', () => swapIn(box, back => buildForm(FIELDS, d, { people, onSave: (data) => editByHand('death', d.id, data), onCancel: back })), { icon: 'fa-pen', title: 'Edit' }));
        acts.append(button('', () => removeDeath(d), { icon: 'fa-trash', title: 'Remove: it never happened', danger: true }));
        foot.append(acts);
        box.append(foot);
        return box;
    };
    for (const d of dead) body.append(row(d, true));
    const past = [...(store.deaths || [])].filter(d => !dead.some(x => x.id === d.id)).sort((a, b) => b.story_order - a.story_order);
    if (past.length) body.append(el('h4', 'snpc-cog-sub', 'Earlier'), ...past.map(d => row(d, false)));
}

