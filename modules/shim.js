import { getSettings, saveSettings } from '../src/settings.js';
import { getActiveCharacters, getAllCategories } from '../src/characters.js';
import { charactersMentionedIn } from '../src/mentions.js';
import { parseMarkedLines } from '../src/speaker-marker.js';
import { primeLore, profileText } from '../src/profile-text.js';
import { sceneSet } from '../src/scene-cast.js';
import { cardNamed, finder, keyOf, whoIs } from '../src/who.js';
import { sceneClockFrom, parseSceneHeader } from '../src/scene-header.js';
import { calendarClock } from '../src/calendar-link.js';
import { getContext } from '../../../../st-context.js';
import { world_names, loadWorldInfo } from '../../../../world-info.js';

/**
 * Presents Worldkit's characters as the character cards the phone was written against, and
 * gives the phone the few things it needs to know about the story that cards never held.
 *
 * The phone reads `characters` - a list of cards with a name, an avatar file, and a
 * description, personality and scenario. Here those come from Worldkit instead: the
 * people who exist in this story, with their portrait and their profile, rather than
 * whichever single card SillyTavern happens to have open.
 *
 * Rebuilt on every access, so a character created or renamed a moment ago is there
 * without anything having to tell the phone.
 */

/* ---- who somebody is ----------------------------------------------------------- */

/** A portrait path as something a browser can load. */
function portraitUrl(path) {
    const p = String(path || '').trim();
    if (!p) return '';
    if (/^(data:|https?:|\/)/i.test(p)) return p;
    return `/${p}`;
}

/* Who somebody is, as text, is Worldkit's own business: see src/profile-text.js. */
export { primeLore };

/** One Worldkit character, in the shape of a card. */
function asCard(char, name = keyOf(char)) {
    return {
        id: char.id,
        // The phone keeps its threads by name: one of several cards with the same name goes by its name and faction.
        name: name,
        avatar: portraitUrl(char.imageUrl),
        description: profileText(char),
        personality: '',
        scenario: '',
        color: String(char.color || ''),
        imagePrompt: String(char.imagePrompt || ''),
        imageNegative: String(char.imageNegative || ''),
        _char: char,
    };
}

/** Everyone, in this chat's characters first. */
function allCards() {
    const active = getActiveCharacters();
    const seen = new Set(active.map(c => c.id));
    const rest = (getSettings().characters || []).filter(c => c && !seen.has(c.id));
    const f = finder();
    return [...active, ...rest].filter(c => c.name).map(c => asCard(c, f.keyOf(c)));
}

/** An array that is always current. Anything an Array has, it answers from a fresh copy. */
export const phoneCharacters = new Proxy([], {
    get(_target, prop) {
        const cards = allCards();
        const value = cards[prop];
        return typeof value === 'function' ? value.bind(cards) : value;
    },
    has(_target, prop) {
        return prop in allCards();
    },
});

/* ---- the story ------------------------------------------------------------------ */

/** Whether somebody is one of the characters in the open chat. */
export function isInChat(name) {
    const card = cardNamed(name);
    return Boolean(card) && getActiveCharacters().some(c => c.id === card.id);
}

/** The faction (category) a character belongs to, or an empty string. */
export function factionOf(name) {
    const c = cardNamed(name);
    return String(c?.category || '');
}

/** The factions in the order the Characters menu lists them, uncategorised first. */
export function factionOrder() {
    return ['', ...getAllCategories()];
}

/** The player. Never a contact: the phone is how everyone else reaches them. */
export function isUserName(name) {
    const user = String(getContext().name1 || '').trim().toLowerCase();
    return !!user && String(name || '').trim().toLowerCase() === user;
}

/**
 * Who is in the scene right now (src/scene-cast.js). Empty when there is no chat or nothing yet - which makes everybody "away", the only answer that is not a guess.
 *
 * @returns {Set<string>} Lowercased names.
 */
export function sceneNames() {
    return sceneSet();
}

/** Whether a line of the main story names this person, by name or alias. */
export function messageInvolves(name, text) {
    const char = cardNamed(name);
    return !!char && charactersMentionedIn(String(text || ''), [char]).length > 0;
}

/* ---- what the phone's editor changes ------------------------------------------------ */

/** The real record behind a contact, to be edited. */
export function recordOf(name) {
    return cardNamed(name);
}

export function save() {
    saveSettings();
}

/** Lorebook names, for the picker. */
export function worldList() {
    return Array.isArray(world_names) ? [...world_names] : [];
}

/** The entries of one lorebook, as { uid, label }. */
export async function worldEntries(world) {
    try {
        const data = await loadWorldInfo(world);
        const entries = Array.isArray(data?.entries) ? data.entries : Object.values(data?.entries || {});
        return entries.map(e => ({
            uid: e.uid,
            label: String(e.comment || (Array.isArray(e.key) ? e.key.join(', ') : '') || `Entry ${e.uid}`).slice(0, 80),
        }));
    } catch {
        return [];
    }
}

/* ---- helpers for the games ---------------------------------------------------------- */

/** The characters in this chat, never the player. */
export function activeCharacterNames() {
    return getActiveCharacters().map(c => keyOf(c)).filter(n => n && !isUserName(n));
}

/**
 * Who spoke last in the main story, as a card: the last speaker tag in the newest message
 * that has one naming somebody Worldkit knows. Null when nobody can be told.
 */
export function lastTaggedSpeaker(chat) {
    const cards = allCards();
    for (let i = (chat?.length || 0) - 1; i >= 0; i--) {
        const message = chat[i];
        if (!message || message.is_user || message.is_system) continue;
        const lines = parseMarkedLines(message.mes);
        for (let k = lines.length - 1; k >= 0; k--) {
            const { card, how } = whoIs(lines[k].speaker, { messageId: chat === getContext()?.chat ? i : null });
            const hit = how === 'alias' ? null : cards.find(c => c.id === card?.id);
            if (hit && !isUserName(hit.name)) return hit;
        }
    }
    return null;
}

/* ---- the scene's clock ---------------------------------------------------------------- */

/**
 * What time it is in the story: the header of the newest message from you that has one, else
 * of any message that does. Null when nothing in the chat carries a clock, which is the cue
 * for callers to fall back to the real one.
 *
 * The header reader lives in src/scene-header.js (shared with the Scene module); its answers
 * are pinned to the old ones by tests/scene-header.test.mjs.
 *
 * `link` names who asks ('phone', 'activities', 'cognition', 'explore'): with the calendar on and linked to them, its time
 * is the answer, with the place and weather of the header. Off, or with nobody named, this is the header's answer alone.
 */
export function sceneClock(chat = getContext()?.chat, link = '') {
    let clock = sceneClockFrom(chat);
    const told = link ? calendarClock(link, chat) : null;
    if (told) {
        // The newest header knows the place; your own older one would not.
        let head = null;
        for (let i = chat.length - 1; i >= 0 && !head; i--) if (chat[i] && !chat[i].is_system) head = parseSceneHeader(chat[i].mes);
        clock = { place: '', weather: '', ...(head || clock), ...told };
    }
    // Which chat the clock is read from: story times of two chats cannot be compared.
    return clock ? { ...clock, chat: String(getContext()?.chatId ?? '') } : clock;
}
