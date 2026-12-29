import { keepClear } from './message-box-room.js';
import { eventSource, event_types } from '../../../../events.js';
import { getSettings } from './settings.js';
import { WHO_ASK_EVENT, chooseVersion, keyOf } from './who.js';
import { faceFor } from './default-portraits.js';
import { BUILT_IN_DEFAULT_AVATAR } from './constants.js';

/**
 * "Which Kisuke is in this story?" (fork): the small box that asks which of several characters with the same name is meant. It
 * stands beside the chat and blocks nothing: the story can go on, and what waits for the answer is done once it comes.
 */

const BOX_ID = 'worldkit-who-box';
/** Questions waiting, the first one is showing: [{ name, ids, text, onPick }]. */
let waiting = [];

const el = (tag, cls = '', text = '') => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
};

export function portraitOf(card) {
    let face = '';
    try { face = faceFor({ char: card, name: keyOf(card) }); } catch { /* no pool */ }
    return card.imageUrl || face || BUILT_IN_DEFAULT_AVATAR;
}

function close() {
    document.getElementById(BOX_ID)?.remove();
}

function next() {
    waiting.shift();
    draw();
}

function draw() {
    close();
    const now = waiting[0];
    if (!now) { keepClear('question', false); return; }
    const cards = (getSettings().characters || []).filter(c => now.ids.includes(String(c.id)));
    // One was deleted meanwhile: nothing is left to ask.
    if (cards.length < (now.onPick ? 1 : 2)) { next(); return; }

    const box = el('div', 'worldkit-who');
    box.id = BOX_ID;
    box.setAttribute('role', 'dialog');
    // With onPick it is about something else than this chat's story: the phone's texts, for one.
    const title = now.onPick ? `Which ${now.name} is this?` : `Which ${now.name} is in this story?`;
    box.setAttribute('aria-label', title);
    box.append(el('b', 'worldkit-who-title', title));
    box.append(el('p', 'worldkit-who-text', now.text ? now.text.replaceAll('{name}', now.name)
        : `${cards.length} characters share this name. You can carry on writing meanwhile.`));
    const row = el('div', 'worldkit-who-row');
    for (const card of cards) {
        const b = el('button', 'worldkit-who-pick menu_button');
        b.type = 'button';
        const img = el('img');
        img.src = portraitOf(card);
        img.alt = '';
        img.addEventListener('error', () => { img.src = BUILT_IN_DEFAULT_AVATAR; }, { once: true });
        b.append(img, el('span', 'worldkit-who-name', String(card.name)), el('small', 'worldkit-who-faction', keyOf(card).slice(String(card.name).trim().length).replace(/^ \(|\)$/g, '') || 'You'));
        b.addEventListener('click', () => {
            if (now.onPick) now.onPick(card.id); else chooseVersion(now.name, card.id);
            next();
        });
        row.append(b);
    }
    box.append(row);
    const later = el('button', 'worldkit-who-later menu_button', 'Not now');
    later.type = 'button';
    if (!now.onPick) later.title = 'Click the portrait beside the name to be asked again';
    later.addEventListener('click', next);
    box.append(later);
    document.body.append(box);
    keepClear('question', true);
}

export function initWhoBox() {
    eventSource.on(WHO_ASK_EVENT, ({ name, cards, text = '', onPick = null }) => {
        const key = String(name).toLowerCase();
        if (waiting.some(w => w.name.toLowerCase() === key && w.text === text)) return;
        waiting.push({ name, ids: cards.map(c => String(c.id)), text, onPick });
        if (waiting.length === 1) draw();
    });
    eventSource.on(event_types.CHAT_CHANGED, () => { waiting = waiting.filter(w => w.onPick); draw(); });
}
