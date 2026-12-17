import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { debugLog } from './constants.js';
import { sceneNames } from './scene-cast.js';
import { charactersMentionedIn } from './mentions.js';
import { cognitionSettings, cognitionStore, cognitionRoster, castCharacters } from './cognition.js';
import { buildCognitionBlock, pickScene, recentWindow } from './cognition-recall-core.js';
import { vectorSettings } from './vector-service.js';
import { buildQueryText } from './vector-core.js';
import { searchCognition, moduleInUse } from './vectors.js';
import { kinLinesForBlock } from './cognition-kin.js';

/**
 * WorldKit Cognition: putting the block in the story prompt (fork).
 *
 * Before each story reply: who is in the scene, what the last messages say, and (with the
 * Cognition vectors on) how close each memory is in meaning. cognition-recall-core.js does the
 * choosing; this file fetches what it needs and sets the prompt. With Cognition off, or nothing
 * to say, the block is cleared, so nothing of an earlier chat or an earlier turn stays behind.
 */

const INJECT_KEY = 'worldkit_cognition';

const POSITIONS = {
    before: extension_prompt_types.BEFORE_PROMPT,
    prompt: extension_prompt_types.IN_PROMPT,
    chat: extension_prompt_types.IN_CHAT,
};
const ROLES = {
    system: extension_prompt_roles.SYSTEM,
    user: extension_prompt_roles.USER,
    assistant: extension_prompt_roles.ASSISTANT,
};

/** The last block that was set, for the preview and for "what was sent". */
let lastSent = null;
export const lastCognitionSent = () => lastSent;

/**
 * The block as it would be sent now.
 *
 * @param {{ type?: string, search?: boolean }} [opts] search: false skips the vector search
 * @returns {Promise<{ text: string, tokens: number, people: object[], scene: string[], searched: boolean, error: string }>}
 */
export async function buildCurrentCognition({ type = 'normal', search = true } = {}) {
    const none = { text: '', tokens: 0, people: [], scene: [], searched: false, error: '' };
    const store = cognitionStore();
    if (!store) return none;
    const settings = cognitionSettings();
    const inject = settings.inject;
    const roster = cognitionRoster();
    const chat = getContext()?.chat || [];
    const skipLastReply = type === 'regenerate' || type === 'swipe';
    const recent = recentWindow(chat, { count: inject.scanDepth, skipLastReply });

    const known = getSettings().characters || [];
    let mentionedIds = [];
    try { mentionedIds = charactersMentionedIn(recent.text, known).map(c => String(c.id)); } catch { /* nobody named */ }
    let names = [];
    try { names = sceneNames(); } catch { /* no scene yet */ }
    const scene = pickScene({
        who: inject.who, sceneNames: names, mentionedIds, castIds: castCharacters().map(c => String(c.id)), roster,
    });
    const holders = scene.filter(id => id !== roster.player?.id);
    if (!holders.length) return { ...none, scene };

    let similarity = null;
    let error = '';
    let searched = false;
    if (search && moduleInUse('cognition')) {
        const v = vectorSettings();
        const text = buildQueryText(chat, { count: v.queryMessages, skipLastReply });
        const r = await searchCognition(text, { want: Math.max(v.topK, inject.perCharacter * holders.length) });
        similarity = r.similarity;
        error = r.error;
        searched = similarity !== null;
    }
    const block = buildCognitionBlock(store, roster, {
        scene,
        recentText: recent.text,
        recentIds: recent.ids,
        similarity,
        inject: settings.loops ? inject : { ...inject, loopsPerCharacter: 0 },
        threshold: vectorSettings().threshold,
        halfLife: inject.halfLife,
        kin: kinLinesForBlock({ scene, recentText: recent.text, similarity, threshold: vectorSettings().threshold }),
    });
    return { ...block, scene, searched, error };
}

function clear() {
    setExtensionPrompt(INJECT_KEY, '', extension_prompt_types.IN_PROMPT, 0, false);
}

/** Sets or clears the block. Never throws: a failure clears it. */
export async function applyCognitionPrompt(type = 'normal') {
    try {
        const settings = cognitionSettings();
        if (!getSettings().enabled || !settings.enabled || !settings.inject.enabled) {
            lastSent = null;
            clear();
            return;
        }
        const block = await buildCurrentCognition({ type });
        lastSent = block.text ? { ...block, at: Date.now() } : null;
        if (!block.text) { clear(); return; }
        const inject = settings.inject;
        setExtensionPrompt(INJECT_KEY, block.text, POSITIONS[inject.position], inject.depth, false, ROLES[inject.role]);
    } catch (err) {
        lastSent = null;
        clear();
        debugLog('Cognition block failed', err);
    }
}

export function initCognitionInject() {
    eventSource.on(event_types.GENERATION_STARTED, async (type, _options, dryRun) => {
        // A dry run only counts tokens; a quiet request is never a story reply. Both leave the
        // block as the last story reply set it.
        if (dryRun || type === 'quiet') return;
        await applyCognitionPrompt(type);
    });
    eventSource.on(event_types.CHAT_CHANGED, () => {
        lastSent = null;
        clear();
    });
}
