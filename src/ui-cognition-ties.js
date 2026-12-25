import { getSettings, saveSettings } from './settings.js';
import { normalizeTies, isFamilyLabel } from './cognition-relations-core.js';
import { playerName, applyTiesToCast, cognitionStore } from './cognition.js';

/**
 * The profile's Ties tab (fork): who this character already is to others before the story starts.
 * "Byleth: son" on Jeralt's card means Byleth is Jeralt's son, so the first time the two meet in a
 * chat Jeralt starts as Byleth's father rather than a stranger. A family word (son, sister, aunt)
 * also sets the family lock, so nothing romantic is sent between them.
 *
 * A tie keeps the other person's name beside their card's ID, so it survives a card transfer, and so
 * it can point at the player, who has no card: a tie whose name is your persona's is a tie to you.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const PLAYER = '__player__';

export function buildTiesCard(char) {
    const card = el('div', 'snpc-cog-ties');
    const body = el('div');
    card.append(body);

    const save = (ties, { redraw = true } = {}) => {
        char.ties = normalizeTies(ties);
        saveSettings();
        if (redraw) draw();
    };

    const draw = () => {
        body.replaceChildren();
        const name = char.name || 'This character';
        body.append(el('p', 'notes',
            `Who ${name} already is to others when the story starts. A tie sets where the pair begins the first time they share a chat, `
            + `so family and old friends are never read as strangers. Write what the other person is to ${name}: son, sister, old friend, rival. `
            + 'A family word also stops anything romantic between them. The story can change the relationship from there.'));

        const everyone = (getSettings().characters || []).filter(c => c.id && c.name && c.id !== char.id).sort((a, b) => a.name.localeCompare(b.name));
        const me = playerName();
        const ties = normalizeTies(char.ties);

        const list = el('div', 'snpc-cog-tie-list');
        ties.forEach((tie, i) => {
            const row = el('div', 'snpc-cog-tie');
            const who = el('select', 'text_pole');
            who.append(new Option(`${me} (you)`, PLAYER));
            for (const c of everyone) who.append(new Option(c.name, c.id));
            // A tie brought in from a file has only a name: it is a card of that name, else you.
            const cardId = (tie.to && everyone.some(c => c.id === tie.to)) ? tie.to
                : (everyone.find(c => tie.name && c.name.toLowerCase() === tie.name.toLowerCase())?.id || '');
            const isPlayer = !cardId && !tie.to;
            if (!cardId && tie.to) who.append(new Option(`${tie.name || 'Unknown'} (card not found)`, tie.to));
            who.value = isPlayer ? PLAYER : (cardId || tie.to);
            who.title = isPlayer && tie.name && tie.name.toLowerCase() !== me.toLowerCase()
                ? `Saved as a tie to ${tie.name}, which is not your current persona's name.` : '';
            const label = el('input', 'text_pole');
            label.placeholder = 'son';
            label.value = tie.label;
            const note = el('input', 'text_pole');
            note.placeholder = 'A note (optional)';
            note.value = tie.note;
            const family = el('span', 'snpc-cog-badge', 'family');
            family.hidden = !isFamilyLabel(tie.label);
            // Typing in the label or note saves without a redraw, so moving to the next box keeps its focus.
            const commit = (redraw = true) => {
                const next = [...ties];
                const picked = who.value === PLAYER ? { to: '', name: isPlayer && tie.name ? tie.name : me } : { to: who.value, name: everyone.find(c => c.id === who.value)?.name || tie.name };
                next[i] = { ...picked, label: label.value, note: note.value };
                if (!label.value.trim()) return;
                ties[i] = next[i];
                family.hidden = !isFamilyLabel(label.value);
                save(next, { redraw });
            };
            who.addEventListener('change', () => commit(true));
            label.addEventListener('change', () => commit(false));
            note.addEventListener('change', () => commit(false));
            const remove = el('button', 'menu_button');
            remove.type = 'button';
            remove.title = 'Remove this tie';
            remove.append(el('i', 'fa-solid fa-trash'));
            remove.addEventListener('click', () => save(ties.filter((_, j) => j !== i)));
            row.append(who, el('span', 'notes', `is ${name}'s`), label, family, note, remove);
            list.append(row);
        });
        if (!ties.length) list.append(el('p', 'notes', 'No ties yet.'));
        body.append(list);

        // A new tie is only saved once it has a label, so the row being added lives outside the list.
        const add = el('div', 'snpc-cog-tie is-new');
        const who = el('select', 'text_pole');
        who.append(new Option('Pick someone…', ''));
        who.append(new Option(`${me} (you)`, PLAYER));
        for (const c of everyone) who.append(new Option(c.name, c.id));
        const label = el('input', 'text_pole');
        label.placeholder = 'son, sister, old friend';
        const go = el('button', 'menu_button');
        go.type = 'button';
        go.append(el('i', 'fa-solid fa-plus'), el('span', '', 'Add'));
        go.addEventListener('click', () => {
            if (!who.value || !label.value.trim()) { label.focus(); return; }
            const picked = who.value === PLAYER ? { to: '', name: me } : { to: who.value, name: everyone.find(c => c.id === who.value)?.name || '' };
            save([...ties, { ...picked, label: label.value, note: '' }]);
        });
        add.append(who, el('span', 'notes', `is ${name}'s`), label, go);
        body.append(add);

        if (ties.length && cognitionStore()) {
            const apply = el('button', 'menu_button');
            apply.type = 'button';
            apply.append(el('i', 'fa-solid fa-link'), el('span', '', 'Set ties in this chat now'));
            apply.title = 'Start these relationships in the open chat for everyone in its cast. A pair already in the chat is left alone.';
            const said = el('small', 'notes');
            apply.addEventListener('click', () => {
                const done = applyTiesToCast();
                said.textContent = done.length ? ` Started ${done.length} relationship sides.` : ' Nothing new: those pairs are already set, or not both in this chat\'s cast.';
            });
            body.append(apply, said);
        }
    };
    draw();
    return card;
}
