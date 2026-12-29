import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { Popup } from '../../../../popup.js';
import { getSettings } from './settings.js';
import { cognitionStore, cognitionRoster, cognitionSettings, saveBackstory, leaveBackstoryOut, COGNITION_CHANGED_EVENT } from './cognition.js';
import { BACKSTORY_MOST, aboutName, backstoryId, memoryDays, normalizeBackstory, strongestOf } from './cognition-backstory-core.js';
import { groupIndex, namesOf, personName, shortNames } from './cognition-group-core.js';
import { isPlayerId, newId, UNLISTED_PREFIX } from './cognition-store-core.js';
import { buildForm, pickSource } from './ui-cognition-form.js';
import { unlistedValue } from './cognition-pick-core.js';
import { applyFactionTheme, safeWorld } from './ui-faction.js';
import { activeCombatType } from './combat-access.js';
import { portraitOf } from './who-box.js';
import { redrawWhenIdle } from './ui-edit-guard.js';

/**
 * The Memories page of a character, beside Profile and Edit (fork): what they remember, one story day at a time, and in front of
 * the days their backstory.
 *
 * The days are the open chat's, read from Cognition and only to read: putting one right is the Cognition menu's job, and each scene
 * has a way there. Backstory is written here, on the card, so every chat has it.
 *
 * One day is on the page at a time, its weightiest memories first, so somebody with hundreds opens as fast as somebody with three.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const icon = (name) => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
const link = (text, run, title = '') => {
    const b = el('button', 'snpc-mem-link', text);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', run);
    return b;
};
const press = (text, iconName, run) => {
    const b = el('button', 'menu_button snpc-cog-btn');
    b.type = 'button';
    if (iconName) b.append(icon(iconName));
    b.append(el('span', '', text));
    b.addEventListener('click', run);
    return b;
};
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

/** The day that means the backstory, and how many memories of a day show before the button for the rest. */
const BEFORE = 'before';
export const DAY_MOST = 8;

/** The day each character was last on, per chat, for the session. */
const lastDay = new Map();
/** The page on screen: { char, container, options, editing }. editing is '' , 'new' or a piece's ID. */
let page = null;
let listening = false;

const plainName = (char) => String(char?.name || '').trim().toLowerCase();
/** The names, in lower case, that more than one card has. */
export function sharedNames() {
    const seen = new Set();
    const twice = new Set();
    for (const c of getSettings().characters || []) { const n = plainName(c); if (n && seen.has(n)) twice.add(n); seen.add(n); }
    return { has: (char) => twice.has(plainName(char)) };
}

/**
 * Draws the page into `container`.
 * @param {object} char
 * @param {HTMLElement} container
 * @param {{ openCognition?: (target: object) => void }} [options] the target is showInCognition's (ui-cognition.js)
 */
export function renderMemoriesPage(char, container, options = {}) {
    if (!char || !container) return;
    page = { char, container, options, editing: '', whole: '' };
    if (!listening) {
        listening = true;
        eventSource.on(COGNITION_CHANGED_EVENT, later);
        eventSource.on(event_types.CHAT_CHANGED, later);
        // The card you play keeps no memories, and the one you played does again.
        eventSource.on(event_types.PERSONA_CHANGED, later);
    }
    draw();
}

/** Something changed elsewhere: draws again, but never over a form that is open or while something is typed. */
function later() {
    const mine = page;
    if (!mine?.container.isConnected || mine.editing) return;
    redrawWhenIdle(mine.container, () => { if (page === mine && mine.container.isConnected && !mine.editing) draw(); });
}

function draw() {
    const { char, container } = page;
    const strip = container.querySelector('.snpc-mem-days')?.scrollLeft || 0;
    container.replaceChildren();
    container.className = 'sillynpc-charview snpc-mem';
    try { applyFactionTheme(container, char.category, safeWorld(activeCombatType)); } catch { /* the plain look is all that is left */ }

    const id = String(char.id);
    const store = cognitionStore();
    const roster = cognitionRoster();
    const you = Boolean(roster.get(id)?.player);
    container.append(lead(char, store, you));
    if (you) {
        const say = el('p', 'snpc-mem-none', `You play ${char.name || 'this character'}, so nothing is remembered for you. What ${char.name || 'they'} remembers is up to you.`);
        container.append(say);
        if (store && page.options.openCognition) container.append(link(`What others remember about ${char.name}`, () => page.options.openCognition({ about: roster.player.id })));
        return;
    }
    if (!cognitionSettings().enabled) container.append(el('p', 'notes', 'Cognition is off, so nothing new is remembered and none of this goes to the story.'));

    const index = store ? groupIndex(store) : null;
    const { days } = store ? memoryDays(store, id, index, { canon: roster.canon }) : { days: [] };
    const slot = `${getContext()?.chatId || ''}|${id}`;
    const asked = lastDay.get(slot);
    const day = asked === BEFORE ? null : days.find(d => d.key === asked) || days[0] || null;
    const go = (key) => { lastDay.set(slot, key); page.editing = ''; page.whole = ''; draw(); };

    if (!store) container.append(el('p', 'snpc-mem-none', 'Memories from the story belong to the chat they happened in. Open a chat to see them here.'));
    else if (!days.length) container.append(el('p', 'snpc-mem-none', `${char.name || 'This character'} has no memories in this chat yet. They appear here as the story goes.`));

    const pieces = normalizeBackstory(char.backstory);
    const row = el('div', 'snpc-mem-days');
    const chip = (key, title, sub, on) => {
        const b = el('button', `snpc-mem-day${on ? ' is-on' : ''}`);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(on));
        b.append(el('span', '', title), el('small', '', sub));
        b.addEventListener('click', () => go(key));
        row.append(b);
        return b;
    };
    chip(BEFORE, 'Before the story', `${pieces.length} written by you`, !day);
    for (const d of days) chip(d.key, d.label || 'No day noted', many(d.count, 'memory', 'memories'), d === day);
    container.append(row);
    // Set once the page is whole: measuring a half-drawn one would send the reader back to its top.
    queueMicrotask(() => { row.scrollLeft = strip || Math.max(0, (row.querySelector('.is-on')?.offsetLeft || 0) - row.offsetLeft - 160); });

    if (!day) { container.append(backstory(char, pieces, store, roster)); return; }
    const nameOf = namesOf(roster, store);
    const shown = strongestOf(day, page.whole === day.key ? Infinity : DAY_MOST);
    for (const s of shown.scenes) container.append(scene(s, id, nameOf, char));
    if (shown.left) container.append(press(`Show the day's other ${shown.left}`, '', () => { page.whole = day.key; draw(); }));
}

/** Whose memories, and which chat's. */
function lead(char, store, you) {
    const box = el('div', 'snpc-mem-lead');
    const face = el('img', 'snpc-mem-face');
    face.alt = '';
    face.src = portraitOf(char);
    const words = el('div');
    words.append(el('h3', '', `What ${char.name || '(unnamed)'} remembers`));
    // Two cards of one name are told apart by their faction.
    if (sharedNames().has(char)) words.append(el('div', 'snpc-mem-who', char.category || 'No faction'));
    if (!you) {
        const at = el('div', 'snpc-mem-chat');
        at.append(icon(store ? 'fa-comments' : 'fa-comment-slash'), el('span', '', store ? `From your open chat, ${getContext()?.chatId || 'unnamed'}` : 'No chat open'));
        words.append(at);
    }
    box.append(face, words);
    return box;
}

/** One scene of the day: where it was, what stayed with them, and whom they see differently since. */
function scene(s, id, nameOf, char) {
    const box = el('section', 'snpc-mem-scene');
    box.append(el('h4', '', s.place || 'No place noted'));
    for (const { m, with: others } of s.memories) {
        const row = el('div', 'snpc-mem-row');
        if (m.title && m.summary) row.append(el('b', '', m.title));
        row.append(el('p', '', m.summary || m.title || 'A memory'));
        if (others.length) row.append(el('small', '', `With ${shortNames(others.map(o => personName(o, nameOf)), 4)}`));
        box.append(row);
    }
    for (const v of s.views) {
        const row = el('div', 'snpc-mem-view');
        const card = (getSettings().characters || []).find(c => String(c.id) === v.to);
        if (card) { const f = el('img', 'snpc-mem-small'); f.alt = ''; f.src = portraitOf(card); row.append(f); }
        const say = el('span', '', `${char.name} came to see ${personName(v.to, nameOf)} as: `);
        say.append(el('b', '', v.status));
        row.append(say);
        box.append(row);
    }
    const { openCognition } = page.options;
    if (openCognition) box.append(link('Open this scene in Cognition', () => openCognition({ who: id, scene: s.key, ...(s.memories.length ? { kind: 'memory', id: s.memories[0].m.id } : {}) }), 'To correct, undo or delete something, and to see what the others took from it.'));
    return box;
}

/* ---- before the story ---------------------------------------------------------------------- */

const fields = (name) => [
    { key: 'text', kind: 'textarea', rows: 3, label: `What does ${name} remember?`, hint: 'With names, as Cognition writes everything.' },
    { key: 'when', kind: 'text', label: 'When, in your own words', placeholder: 'Three summers ago', noPronounCheck: true },
    { key: 'about', kind: 'person', unlisted: true, label: 'Who it is about', blank: '(nobody in particular)', hint: 'Naming them in the story brings it back. Someone with no card can be typed in by name.' },
    { key: 'big', kind: 'check', label: `Matters a lot to ${name}` },
];

function form(char, piece, pieces, store, roster) {
    const name = char.name || 'this character';
    const source = pickSource(store, roster);
    source.people = source.people.filter(p => p.id !== String(char.id));
    source.first = source.first.filter(p => p !== String(char.id));
    const values = piece ? { ...piece, about: roster.has(piece.about.to) ? piece.about.to : piece.about.name ? roster.idOf(piece.about.name) || unlistedValue(piece.about.name) : '' } : {};
    const close = () => { page.editing = ''; draw(); };
    const node = buildForm(fields(name), values, {
        people: source,
        onCancel: close,
        onSave: (d) => {
            if (!d.text) throw new Error('Write what is remembered first.');
            const to = String(d.about || '');
            const about = !to ? { to: '', name: '' }
                : to.startsWith(UNLISTED_PREFIX) ? { to: '', name: to.slice(UNLISTED_PREFIX.length) }
                    // The player's ID is one persona's: by name it is whoever goes by it.
                    : { to: isPlayerId(to) ? '' : to, name: roster.nameOf(to) };
            const next = { id: piece?.id || newId('bs'), text: d.text, when: d.when, about, big: d.big };
            // What is on the card now, not what was there when the form opened.
            const now = normalizeBackstory(char.backstory);
            saveBackstory(char, now.some(p => p.id === next.id) ? now.map(p => (p.id === next.id ? next : p)) : [...now, next]);
        },
    });
    node.classList.add('snpc-mem-form');
    const box = node.querySelector('textarea');
    if (box) box.maxLength = 600;
    return node;
}

function backstory(char, pieces, store, roster) {
    const name = char.name || 'This character';
    const box = el('section', 'snpc-mem-scene is-before');
    box.append(el('h4', '', 'Before the story'));
    box.append(el('p', 'snpc-mem-note', `Written by you. ${name} brings these into every chat, and nobody else knows them. One goes to the story when it fits, like any other memory.`));
    const off = new Set(store?.backstoryOff || []);
    for (const p of pieces) {
        if (page.editing === p.id) { box.append(form(char, p, pieces, store, roster)); continue; }
        const key = backstoryId(String(char.id), p.id);
        const out = off.has(key);
        const row = el('div', `snpc-mem-row${out ? ' is-out' : ''}`);
        const about = aboutName(p, roster);
        row.append(el('p', '', p.text));
        const facts = [p.when, about ? `about ${about}` : '', p.big ? 'matters a lot' : '', out ? 'left out of this chat' : ''].filter(Boolean).join(' · ');
        if (facts) row.append(el('small', '', facts));
        const acts = el('div', 'snpc-mem-acts');
        acts.append(link('Edit', () => { page.editing = p.id; draw(); }));
        if (store) acts.append(link(out ? 'Use in this chat again' : 'Leave out of this chat', () => { leaveBackstoryOut(key, !out); draw(); }));
        acts.append(link('Delete', async () => {
            if (!await Popup.show.confirm('Delete this memory?', `${name} forgets it in every chat.`)) return;
            saveBackstory(char, normalizeBackstory(char.backstory).filter(x => x.id !== p.id));
            draw();
        }));
        row.append(acts);
        box.append(row);
    }
    if (!pieces.length && page.editing !== 'new') box.append(el('p', 'snpc-mem-none', `Nothing written yet. Add something ${name} already remembers when a story starts.`));
    if (page.editing === 'new') box.append(form(char, null, pieces, store, roster));
    else if (pieces.length < BACKSTORY_MOST) box.append(press('Add a memory', 'fa-plus', () => { page.editing = 'new'; draw(); }));
    return box;
}
