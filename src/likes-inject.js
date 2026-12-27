import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { chatToAnswer } from './story-chat.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles, name1 } from '../../../../../script.js';
import { getSettings, saveSettings } from './settings.js';
import { likesCardLine, likesStoryBlock, normalizeLikesSettings } from './likes-core.js';
import { LIKES_KEY } from './likes-slot.js';
import { sceneNames } from './scene-cast.js';
import { cardNamed, forStory, keyedCards } from './who.js';
import { charactersMentionedIn } from './mentions.js';
import { debugLog } from './constants.js';

/**
 * Likes and dislikes in the main story, in phone texts and on Buzz (fork). The story is told about whoever is in the scene; the
 * phone and Buzz about whoever writes. Somebody with nothing set adds nothing, and with nobody to tell about there is no block at
 * all. Activities send a character's likes themselves (askPartner) and never copy this one (context-blocks.js).
 *
 * The switches are under Writing Rules, Likes and Dislikes, and on every character's Likes tab.
 */

const POSITIONS = { before: extension_prompt_types.BEFORE_PROMPT, prompt: extension_prompt_types.IN_PROMPT, chat: extension_prompt_types.IN_CHAT };
const ROLES = { system: extension_prompt_roles.SYSTEM, user: extension_prompt_roles.USER, assistant: extension_prompt_roles.ASSISTANT };
/** How many of the last messages are searched for names while nobody is noted in the scene yet. */
const LOOK_BACK = 4;

/** The saved settings, repaired in place so the object a screen holds is the saved one. */
export function likesSettings() {
    const settings = getSettings();
    if (!settings.likes || typeof settings.likes !== 'object' || Array.isArray(settings.likes)) settings.likes = {};
    return Object.assign(settings.likes, normalizeLikesSettings(settings.likes));
}

export function saveLikesSettings(patch = {}) {
    Object.assign(likesSettings(), patch);
    likesSettings();
    saveSettings();
}

/** Whether likes are sent to 'story', 'phone' or 'buzz'. */
export function likesSentTo(place) {
    const s = likesSettings();
    return Boolean(getSettings().enabled) && s.enabled && s[place] === true;
}

/** Who the story is told about: the cards of everybody in the scene, never the player. */
function peopleHere(chat) {
    const me = String(name1 || '').trim().toLowerCase();
    const cards = keyedCards().filter(c => c?.name && String(c.name).trim().toLowerCase() !== me);
    const here = new Set(sceneNames().map(n => String(n).trim().toLowerCase()));
    if (here.size) return cards.filter(c => here.has(String(c.name).trim().toLowerCase()));
    // A chat that has only begun has no scene yet: whoever the last messages name.
    const text = chat.filter(m => m && !m.is_system).slice(-LOOK_BACK).map(m => `${m.name}: ${m.mes || ''}`).join('\n');
    const named = new Set(charactersMentionedIn(text).map(c => String(c.id)));
    return cards.filter(c => named.has(String(c.id)));
}

/** What the story is told right now, whether or not it is switched on (for the preview). */
export const currentLikesText = (chat = getContext()?.chat || []) => forStory(likesStoryBlock(peopleHere(chat)));

/** Sets the block for the reply being written, or takes it away. */
export function applyLikesPrompt({ blank = false, type, options } = {}) {
    const s = likesSettings();
    const text = !blank && likesSentTo('story') ? currentLikesText(chatToAnswer(type, options)) : '';
    if (text) setExtensionPrompt(LIKES_KEY, text, POSITIONS[s.position], s.position === 'chat' ? s.depth : 0, false, ROLES[s.role]);
    else setExtensionPrompt(LIKES_KEY, '', extension_prompt_types.IN_PROMPT, 0, false);
    return text;
}

/** The line that goes with somebody's description in a phone text or a Buzz post, or ''. */
export function likesLineFor(name, place) {
    try {
        if (!likesSentTo(place)) return '';
        const card = keyedCards().find(c => c?.name === name) || cardNamed(name);
        return card ? likesCardLine(name, card.prefs) : '';
    } catch (err) {
        debugLog('Likes left out', err);
        return '';
    }
}

export function initLikesPrompt() {
    eventSource.on(event_types.GENERATION_STARTED, (type, options, dryRun) => {
        if (dryRun) return;
        // A background request, or your own line being written for you, is not a character's reply.
        try { applyLikesPrompt({ blank: type === 'quiet' || type === 'impersonate', type, options }); } catch (err) { debugLog('Likes not placed', err); }
    });
    // Nothing of the last chat's people stays for whatever is asked next.
    eventSource.on(event_types.CHAT_CHANGED, () => { try { applyLikesPrompt({ blank: true }); } catch { /* nothing to take away */ } });
}
