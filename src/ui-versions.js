import { getSettings } from './settings.js';
import { Popup, POPUP_TYPE } from '../../../../popup.js';
import { deleteCharacter } from './characters.js';
import { profileText } from './profile-text.js';
import { triggerReprocess } from './reprocess.js';
import { getContext } from '../../../../st-context.js';
import { fold, NO_FACTION } from './who-core.js';
import { chooseVersion, chosenVersions, finder, keyOf } from './who.js';
import { portraitOf } from './who-box.js';

/**
 * Same-named characters in the Characters menu (fork): which of them a plain name means in the open chat, and two cards
 * with the same name in the same faction side by side, before one of them is removed. Nothing shows while every name is
 * one card's.
 */

const el = (tag, cls = '', text = '') => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};

function face(card) {
    const img = el('img', 'worldkit-version-face');
    img.src = portraitOf(card);
    img.alt = '';
    return img;
}

/** What is on a card, in a few lines, so two of them can be told apart. */
export function cardFacts(card) {
    const count = (n, one, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : '');
    return [
        ['Faction', String(card.category || '') || NO_FACTION],
        ['Also called', (card.aliases || []).map(a => a?.pattern).filter(Boolean).join(', ')],
        ['Pictures', [count((card.images || []).length || (card.imageUrl ? 1 : 0), 'portrait'), count((card.gallery || []).length, 'gallery picture')].filter(Boolean).join(', ')],
        ['Lorebook entry', card.lorebook?.world ? `in "${card.lorebook.world}"` : ''],
        ['Combat sheet', card.combat && Object.keys(card.combat.types || card.combat).length ? 'yes' : ''],
        ['Voice', card.ttsVoice ? 'yes' : ''],
        ['Relationships', count((card.ties || []).length, 'known tie')],
        ['Backstory', count((card.backstory || []).length, 'memory', 'memories')],
        ['Knives', count((card.knives || []).length, 'knife', 'knives')],
    ].map(([k, v]) => [k, v || 'none']);
}

/** Two or more cards with the same name in the same faction, side by side. Removing one asks once more. */
export async function compareTwins(cards, redraw) {
    const wrap = el('div', 'worldkit-twins');
    wrap.append(el('h3', '', `${cards[0].name}, ${cards.length} times in ${cards[0].category || NO_FACTION}`));
    wrap.append(el('p', 'notes', 'These are probably one character added twice. If they are two people, put one of them in another faction: the faction is what tells them apart in the story.'));
    const row = el('div', 'worldkit-twins-row');
    const popup = new Popup(wrap, POPUP_TYPE.DISPLAY, '', { wide: true, allowVerticalScrolling: true });
    for (const card of cards) {
        const col = el('div', 'worldkit-twin');
        col.append(face(card), el('b', '', keyOf(card)));
        const facts = el('dl', 'worldkit-twin-facts');
        for (const [k, v] of cardFacts(card)) facts.append(el('dt', '', k), el('dd', '', v));
        col.append(facts);
        let about = '';
        try { about = String(profileText(card) || '').trim(); } catch { /* no profile */ }
        col.append(el('div', 'worldkit-twin-about', about.slice(0, 1200) || 'No profile text.'));
        const remove = el('button', 'menu_button redWarningBG', 'Delete this one');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
            const sure = await Popup.show.confirm(`Delete this ${card.name}?`, 'The card goes, with its settings, relationships and combat sheet. Its picture files stay on disk. What the story kept about this one is not moved to the other.');
            if (!sure) return;
            deleteCharacter(card.id);
            triggerReprocess();
            await popup.completeCancelled?.();
            redraw?.();
        });
        col.append(remove);
        row.append(col);
    }
    wrap.append(row);
    await popup.show();
}

let open = false;

/** The panel at the top of the Characters menu, or null while no two cards share a name. */
export function buildVersionsPanel(redraw) {
    const f = finder();
    if (!f.groups.length) return null;
    const inChat = Boolean(getContext()?.chatId);
    const twins = f.twins();
    const panel = el('details', 'sillynpc-chat-scope-details worldkit-versions');
    panel.open = open;
    panel.addEventListener('toggle', () => { open = panel.open; });
    panel.append(el('summary', '', `Characters with the same name: ${f.groups.length}${twins.length ? `, ${twins.length} probably added twice` : ''}`));
    panel.append(el('small', 'notes', 'The faction tells them apart. WorldKit goes by the faction written with the name, then by who is in the scene and in this chat\'s factions. '
        + 'Pick who the name alone means in this chat when that is not enough.'));
    const chosen = chosenVersions();
    for (const group of f.groups) {
        const name = String(group[0].name).trim();
        const row = el('div', 'worldkit-version-row');
        for (const card of group) {
            const label = el('label', 'worldkit-version');
            const radio = el('input');
            radio.type = 'radio';
            radio.name = `worldkit-version-${fold(name)}`;
            radio.disabled = !inChat;
            radio.checked = chosen[fold(name)] === String(card.id);
            radio.addEventListener('change', () => { chooseVersion(name, card.id); redraw?.(); });
            label.append(radio, face(card), el('span', '', keyOf(card)));
            row.append(label);
        }
        if (inChat && chosen[fold(name)]) {
            const none = el('button', 'menu_button', 'Ask me again');
            none.type = 'button';
            none.addEventListener('click', () => { chooseVersion(name, ''); redraw?.(); });
            row.append(none);
        }
        panel.append(row);
    }
    for (const pair of twins) {
        const b = el('button', 'menu_button', `Compare ${pair[0].name} (${pair[0].category || NO_FACTION}) side by side`);
        b.type = 'button';
        b.addEventListener('click', () => compareTwins(pair.filter(c => (getSettings().characters || []).includes(c)), redraw));
        panel.append(b);
    }
    return panel;
}
