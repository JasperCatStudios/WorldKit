import { eventSource, event_types } from '../../../../events.js';
import { deathsForBlock } from './cognition-deaths.js';
import { getContext } from '../../../../st-context.js';
import { chatWithNewest } from './story-chat.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { debugLog } from './constants.js';
import { sceneNames } from './scene-cast.js';
import { forStory } from './who.js';
import { charactersMentionedIn } from './mentions.js';
import { cognitionSettings, storeWithBackstory, cognitionRoster, castCharacters, playerName } from './cognition.js';
import { buildCognitionBlock, pickScene, recentWindow } from './cognition-recall-core.js';
import { vectorSettings } from './vector-service.js';
import { buildQueryText } from './vector-core.js';
import { searchCognition, moduleInUse } from './vectors.js';
import { kinLinesForBlock, syncKinKnowledge } from './cognition-kin.js';
import { runRecallAgent } from './cognition-agent.js';
import { bestOf } from './cognition-agent-core.js';
import { archivedCandidates, withMemories } from './cognition-archive-core.js';
import { buildStoryRecord, storyItems } from './cognition-story-core.js';
import { importantRecords } from './cognition-scenes-core.js';
import { wordScores, meaningSearches } from './cognition-search-core.js';
import { sentInFull, soFarDetails, soFarSent } from './cognition-sofar.js';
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

/** Most names the recall agent is told. */
const PEOPLE_MOST = 40;
/** Who the story's events are about, most often first. */
function peopleInStory(store, roster) {
    const times = new Map();
    for (const e of store.events || []) for (const id of e.participants || []) times.set(String(id), (times.get(String(id)) || 0) + 1);
    return [...new Set([...times].sort((a, b) => b[1] - a[1]).map(([id]) => roster.nameOf(id)).filter(Boolean))].slice(0, PEOPLE_MOST);
}

/** The last block that was set, for the preview and for "what was sent". */
let lastSent = null;
export const lastCognitionSent = () => lastSent;
/** What the recall agent looked for before this reply, for the lore entries' own search (lore-entries.js). */
let lastSearches = [];
export const agentSearches = () => lastSearches;

/**
 * The block as it would be sent now.
 *
 * @param {{ type?: string, search?: boolean, testMessage?: string, chat?: object[] }} [opts] search: false skips the vector search;
 *   chat: the chat with the message being sent, which SillyTavern has not put in it yet (story-chat.js);
 *   live: a reply waits for this, so Stop ends the recall agent's work (cognition-agent.js);
 *   testMessage: built as if the player had just sent this message, nothing is set
 * @returns {Promise<{ text: string, tokens: number, people: object[], scene: string[], searched: boolean, error: string,
 *                     agent: object|null }>}
 *   agent: what the recall agent did (cognition-agent.js), with `added` naming which memories it put in
 */
export async function buildCurrentCognition({ type = 'normal', search = true, testMessage = '', chat: heardChat = null, live = false } = {}) {
    const none = { text: '', tokens: 0, people: [], scene: [], searched: false, error: '', agent: null };
    // A circle or family secret edited since the last reply counts from this one on.
    syncKinKnowledge();
    const roster = cognitionRoster();
    // With what people remember from before the story, which is kept on their cards.
    const store = storeWithBackstory(roster);
    if (!store) return none;
    const settings = cognitionSettings();
    const inject = settings.inject;
    const said = String(testMessage || '').trim();
    const chat = [...(heardChat || getContext()?.chat || [])];
    if (said) chat.push({ is_user: true, is_system: false, name: playerName(), mes: said });
    const skipLastReply = !said && (type === 'regenerate' || type === 'swipe');
    const recent = recentWindow(chat, { count: inject.scanDepth, skipLastReply });

    const known = getSettings().characters || [];
    let mentionedIds = [];
    try { mentionedIds = charactersMentionedIn(recent.text, known).map(c => String(c.id)); } catch { /* nobody named */ }
    let names = [];
    try { names = sceneNames(); } catch { /* no scene yet */ }
    const inScene = pickScene({
        who: inject.who, sceneNames: names, mentionedIds, castIds: castCharacters().map(c => String(c.id)), roster,
    });
    // Whoever the message being answered names is wanted too, though nobody heard them lately: at most four, without their secrets.
    const heard = [...chat].filter(m => m && !m.is_system);
    if (skipLastReply && heard.length && !heard[heard.length - 1].is_user) heard.pop();
    const newest = String(heard[heard.length - 1]?.mes || '');
    let named = [];
    if (inject.named && inject.who === 'scene') {
        try {
            named = [...new Set(charactersMentionedIn(newest, known).map(c => (roster.canon || (id => id))(String(c.id))))]
                .filter(id => roster.has(id) && !inScene.includes(id) && id !== roster.player?.id).slice(0, 4);
        } catch { /* nobody named */ }
    }
    // Minds off (Jessica, Dec 31): no one's memories or the events record, only what the story record's short lines left out.
    if (settings.minds === false) {
        const words = buildQueryText([{ mes: newest }], { count: 1, maxChars: 8000 });
        const details = await soFarDetails({ words: [words], meaning: search ? meaningSearches(words) : [] });
        return { ...none, text: details, tokens: Math.ceil(details.length / 4) };
    }
    const scene = [...inScene, ...named];
    const holders = scene.filter(id => id !== roster.player?.id);
    if (!holders.length) return { ...none, scene };
    // How each person feels now (cognition-emotion.js), leaving out the reply being swiped or regenerated.
    const feelings = settings.emotions
        ? feelingsForRecall(store.feelings, roster.canon || ((id) => id), skipLastReply ? chat.length - 1 : -1)
        : null;

    const plain = buildQueryText([{ mes: newest }], { count: 1, maxChars: 8000 });
    const asked = meaningSearches(plain);
    let similarity = null;
    let error = '';
    let searched = false;
    let agent = null;
    const docs = [...store.memories, ...(store.archive?.index || []), ...storyItems(store, roster).filter(x => x.event).map(x => ({ id: x.id, summary: x.search }))];
    if (search) {
        const v = vectorSettings();
        const text = buildQueryText(chat, { count: v.queryMessages, skipLastReply });
        // The recall agent runs beside the normal search, on its own connection (cognition-agent.js).
        const agentRun = runRecallAgent({
            chat, skipLastReply, scene: scene.map(id => roster.nameOf(id)).filter(Boolean), threshold: v.threshold,
            docs, people: peopleInStory(store, roster), live,
            feelings: feelings ? feelingLines(feelings, scene, (id) => roster.nameOf(id)) : [],
        });
        // The newest message is searched on its own too: behind two long messages its meaning is lost.
        const want = Math.max(v.topK, inject.perCharacter * holders.length) + (inject.storyTokens ? 20 : 0);
        const found = moduleInUse('cognition') ? await Promise.all([text, ...asked].map(q => searchCognition(q, { want }))) : [];
        similarity = found.reduce((all, r) => bestOf(all, r.similarity), null);
        error = found.find(r => r.error)?.error || '';
        searched = similarity !== null;
        agent = await agentRun;
    }
    // The newest message's own words count most: a question about one thing must not drown in the long replies before it.
    // With no vector search the words stand in for it, and nothing is held back for scoring low.
    const byWords = wordScores(docs, newest);
    const wide = similarity || new Map([...wordScores(docs, recent.text)].map(([id, x]) => [id, x / 2]));
    similarity = bestOf(wide, byWords);
    const threshold = searched ? vectorSettings().threshold : 0;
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
    // Scenes marked important go first, or always, as the setting says (Jessica, Jan 1); off, they only look different.
    const important = inject.important && inject.important !== 'off' ? importantRecords(recallStore) : null;
    const block = buildCognitionBlock(recallStore, roster, {
        scene,
        important,
        recentText: recent.text,
        recentIds: recent.ids,
        similarity,
        inject: settings.loops ? inject : { ...inject, loopsPerCharacter: 0 },
        threshold,
        halfLife: inject.halfLife,
        // The recall agent's searches can find a circle's note or a family fact too: they count with the normal search's.
        ...kinLinesForBlock({ scene, named, recentText: recent.text, similarity: agent?.ran ? bestOf(similarity, agent.kin) : similarity, threshold: vectorSettings().threshold }),
        deaths: deathsForBlock(store, roster, recent.text),
        agent: agent?.ran ? { lists: agent.lists, extra: agent.extra } : null,
        feelings,
        named,
    });
    const kept = new Set((block.people || []).flatMap(p => p.kept));
    const record = buildStoryRecord(recallStore, roster, {
        scene: scene.filter(id => !named.includes(id)), newest, recentText: recent.text,
        // With older messages left out, whatever is still sent in full needs no line here: the room goes to what is not.
        recentIds: new Set([...recent.ids, ...(sentInFull() || [])]),
        latest: !soFarSent(),
        similarity: searched ? similarity : null,
        searches: agent?.ran ? agent.searches : [], budget: inject.storyTokens, important, mode: inject.important || 'off',
        skip: new Set([...kept, ...recallStore.memories.filter(m => kept.has(m.id) && m.event_id).map(m => m.event_id)]),
    });
    const sought = agent?.ran ? agent.searches : [];
    // A long message that asks nothing is searched whole only when the agent found nothing in it to look for: the lump finds little and takes the room.
    const own = sought.length && asked.length === 1 && asked[0].length > 600 ? [] : asked;
    const details = await soFarDetails({ words: [plain, ...sought], meaning: search ? [...sought, ...own] : [] });
    block.text = [details, record.text, block.text].filter(Boolean).join('\n\n');
    block.tokens += record.tokens + Math.ceil(details.length / 4);
    block.story = record.kept;
    return { ...block, scene, searched, error, agent: agent ? { ...agent, added: block.agent || [] } : null };
}

function clear() {
    setExtensionPrompt(INJECT_KEY, '', extension_prompt_types.IN_PROMPT, 0, false);
}

/** Sets or clears the block. Never throws: a failure clears it. */
export async function applyCognitionPrompt(type = 'normal', options = {}) {
    lastSearches = [];
    try {
        const settings = cognitionSettings();
        if (!getSettings().enabled || !settings.enabled || !settings.inject.enabled) {
            lastSent = null;
            clear();
            return;
        }
        const block = await buildCurrentCognition({ type, chat: chatWithNewest(type, options), live: true });
        lastSearches = block.agent?.ran ? block.agent.searches : [];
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
    eventSource.on(event_types.GENERATION_STARTED, async (type, options, dryRun) => {
        // A dry run only counts tokens; a quiet request is never a story reply. Both leave the
        // block as the last story reply set it.
        if (dryRun || type === 'quiet') return;
        await applyCognitionPrompt(type, options);
    });
    eventSource.on(event_types.CHAT_CHANGED, () => {
        lastSent = null;
        lastSearches = [];
        clear();
    });
}
