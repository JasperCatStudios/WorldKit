import { eventSource, event_types } from '../../../../events.js';
import { deathsForBlock } from './cognition-deaths.js';
import { getContext } from '../../../../st-context.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { debugLog } from './constants.js';
import { sceneNames } from './scene-cast.js';
import { forStory } from './who.js';
import { charactersMentionedIn } from './mentions.js';
import { cognitionSettings, cognitionStore, cognitionRoster, castCharacters, playerName } from './cognition.js';
import { buildCognitionBlock, pickScene, recentWindow } from './cognition-recall-core.js';
import { vectorSettings } from './vector-service.js';
import { buildQueryText } from './vector-core.js';
import { searchCognition, moduleInUse } from './vectors.js';
import { kinLinesForBlock } from './cognition-kin.js';
import { runRecallAgent } from './cognition-agent.js';
import { bestOf } from './cognition-agent-core.js';
import { archivedCandidates, withMemories } from './cognition-archive-core.js';
import { archivedMemories } from './cognition-archive.js';
import { feelingsForRecall, feelingLines } from './cognition-emotion-core.js';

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
 * @param {{ type?: string, search?: boolean, testMessage?: string }} [opts] search: false skips the vector search;
 *   testMessage: built as if the player had just sent this message (the compare view), nothing is set
 * @returns {Promise<{ text: string, tokens: number, people: object[], scene: string[], searched: boolean, error: string,
 *                     agent: object|null }>}
 *   agent: what the recall agent did (cognition-agent.js), with `added` naming which memories it put in
 */
export async function buildCurrentCognition({ type = 'normal', search = true, testMessage = '' } = {}) {
    const none = { text: '', tokens: 0, people: [], scene: [], searched: false, error: '', agent: null };
    const store = cognitionStore();
    if (!store) return none;
    const settings = cognitionSettings();
    const inject = settings.inject;
    const roster = cognitionRoster();
    const said = String(testMessage || '').trim();
    const chat = [...(getContext()?.chat || [])];
    if (said) chat.push({ is_user: true, is_system: false, name: playerName(), mes: said });
    const skipLastReply = !said && (type === 'regenerate' || type === 'swipe');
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
    // How each person feels now (cognition-emotion.js), leaving out the reply being swiped or regenerated.
    const feelings = settings.emotions
        ? feelingsForRecall(store.feelings, roster.canon || ((id) => id), skipLastReply ? chat.length - 1 : -1)
        : null;

    let similarity = null;
    let error = '';
    let searched = false;
    let agent = null;
    if (search && moduleInUse('cognition')) {
        const v = vectorSettings();
        const text = buildQueryText(chat, { count: v.queryMessages, skipLastReply });
        // The recall agent runs beside the normal search, on its own connection (cognition-agent.js).
        const agentRun = runRecallAgent({
            chat, skipLastReply, scene: scene.map(id => roster.nameOf(id)).filter(Boolean), threshold: v.threshold,
            feelings: feelings ? feelingLines(feelings, scene, (id) => roster.nameOf(id)) : [],
        });
        const r = await searchCognition(text, { want: Math.max(v.topK, inject.perCharacter * holders.length) });
        similarity = r.similarity;
        error = r.error;
        searched = similarity !== null;
        agent = await agentRun;
    }
    // A long chat's older memories wait in its memory file: the ones this turn's searches or trigger
    // words found are read whole and ranked with the rest, under the same rules.
    let recallStore = store;
    if (store.archive?.index?.length) {
        const want = archivedCandidates(store, {
            holders, similarity, recentText: recent.text, threshold: vectorSettings().threshold,
            agentIds: agent?.ran ? agent.lists.flat().map(h => h.id) : [],
            most: Math.min(40, Math.max(8, (inject.perCharacter || 4) * holders.length * 2)),
        });
        if (want.length) recallStore = withMemories(store, await archivedMemories(store, want));
    }
    const block = buildCognitionBlock(recallStore, roster, {
        scene,
        recentText: recent.text,
        recentIds: recent.ids,
        similarity,
        inject: settings.loops ? inject : { ...inject, loopsPerCharacter: 0 },
        threshold: vectorSettings().threshold,
        halfLife: inject.halfLife,
        // The recall agent's searches can find a circle's note or a family fact too: they count with the normal search's.
        kin: kinLinesForBlock({ scene, recentText: recent.text, similarity: agent?.ran ? bestOf(similarity, agent.kin) : similarity, threshold: vectorSettings().threshold }),
        deaths: deathsForBlock(store, roster, recent.text),
        agent: agent?.ran ? { lists: agent.lists, extra: agent.extra } : null,
        feelings,
    });
    return { ...block, scene, searched, error, agent: agent ? { ...agent, added: block.agent || [] } : null };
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
        setExtensionPrompt(INJECT_KEY, forStory(block.text), POSITIONS[inject.position], inject.depth, false, ROLES[inject.role]);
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
