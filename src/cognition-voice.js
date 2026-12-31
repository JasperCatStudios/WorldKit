import { getContext } from '../../../../st-context.js';
import { deathsForBlock } from './cognition-deaths.js';
import { getSettings } from './settings.js';
import { debugLog } from './constants.js';
import { cognitionSettings, storeWithBackstory, cognitionRoster, currentPlayerId } from './cognition.js';
import { cognitionRevision } from './cognition-rev.js';
import { recentWindow } from './cognition-recall-core.js';
import { buildVoiceBlock, createVoiceCache, VOICE_KIN } from './cognition-voice-core.js';
import { archivedCandidates, withMemories } from './cognition-archive-core.js';
import { archivedMemories } from './cognition-archive.js';
import { feelingsForRecall } from './cognition-emotion-core.js';
import { kinLinesForBlock } from './cognition-kin.js';
import { vectorSettings } from './vector-service.js';
import { searchCognition, moduleInUse } from './vectors.js';

/**
 * WorldKit Cognition outside the story (fork): the block for whoever speaks in a phone text, an activity or a fight.
 *
 * Those places write their own prompts. Each asks here for a block about the people it voices (cognition-voice-core.js builds it),
 * and leaves the story's own block out of what it copies from the story prompt (voiceSkips). The recall agent is not used here: it
 * costs a model call of its own.
 */

/** The story's block in the prompt slots (cognition-inject.js). */
const STORY_SLOT = 'worldkit_cognition';

const NOTHING = Object.freeze({ text: '', small: '', tokens: 0, searched: false, error: '' });

/** The last things said, for the search: enough to know what it is about. */
const QUERY_CHARS = 2000;

const cache = createVoiceCache({ revision: cognitionRevision });

/** Whether a place writes a Cognition block of its own. */
export function voiceOn(place) {
    try {
        const s = cognitionSettings();
        return Boolean(getSettings().enabled && s.enabled && s.minds !== false && s.places[place]?.on);
    } catch { return false; }
}

/** The story slots a place leaves out of its copy: the story's Cognition block, while the place has its own. */
export const voiceSkips = (place) => (voiceOn(place) ? [STORY_SLOT] : []);

/**
 * The block for the people a request voices. Never throws: a failure, like nothing to say, is an empty text.
 *
 * @param {'phone'|'activities'|'combat'} place
 * @param {{ voices: string[], present?: string[], said?: string, shown?: number|number[], group?: boolean, player?: boolean }} opts
 *   voices, present: names (or roster IDs); the player is added to those present unless `player` is false.
 *   said: what was last said there (the texts, the table talk, the fight's last lines).
 *   shown: how many of the story's last messages the request already carries (or which, by index), so memories of those are left out.
 *   group: several people answer in this one request; by default, more than one voice.
 * @returns {Promise<{ text: string, small: string, tokens: number, searched: boolean, error: string }>}
 *   small: the same at half the size, for a request that runs out of room
 */
export async function voiceBlock(place, { voices = [], present = [], said = '', shown = 0, group = null, player = true } = {}) {
    if (!voiceOn(place)) return NOTHING;
    try {
        const roster = cognitionRoster();
        const store = storeWithBackstory(roster);
        if (!store) return NOTHING;
        const settings = cognitionSettings();
        const mine = settings.places[place];
        const idsOf = (list) => [...new Set((list || []).map(n => (roster.has(n) ? n : roster.idOf(n))).filter(Boolean))];
        const me = currentPlayerId();
        const speaking = idsOf(voices).filter(id => id !== me);
        if (!speaking.length) return NOTHING;
        const others = idsOf(present).filter(id => id !== me && !speaking.includes(id));
        if (player) others.push(me);
        const several = group === null ? voices.length > 1 : Boolean(group);
        const chat = getContext()?.chat || [];
        const story = recentWindow(chat, { count: settings.inject.scanDepth });
        const talk = String(said || '').trim();
        const recentText = [story.text, talk].filter(Boolean).join('\n');
        const key = JSON.stringify([place, getContext()?.chatId, me, speaking, others, several, shown, mine, settings.inject.weights, recentText]);
        return await cache.get(key, () => build({ store, settings, mine, roster, speaking, others, several, chat, story, talk, recentText, shown }));
    } catch (err) {
        debugLog(`Cognition block for ${place} failed`, err);
        return { ...NOTHING, error: String(err?.message || err) };
    }
}

/** The text alone. */
export async function cognitionForVoice(place, opts) {
    return (await voiceBlock(place, opts)).text;
}

async function build({ store, settings, mine, roster, speaking, others, several, chat, story, talk, recentText, shown }) {
    const threshold = vectorSettings().threshold;
    let similarity = null;
    let error = '';
    if (mine.search && moduleInUse('cognition')) {
        const query = (talk ? `${story.text.slice(-QUERY_CHARS / 2)}\n${talk}` : story.text).slice(-QUERY_CHARS);
        const r = await searchCognition(query, { want: Math.max(vectorSettings().topK, 4 * speaking.length) });
        similarity = r.similarity;
        error = r.error;
    }
    let recallStore = store;
    if (store.archive?.index?.length) {
        const want = archivedCandidates(store, { holders: speaking, similarity, recentText, threshold, most: Math.min(24, 6 * speaking.length) });
        if (want.length) recallStore = withMemories(store, await archivedMemories(store, want));
    }
    const opts = {
        voices: speaking,
        present: others,
        group: several,
        recentText,
        recentIds: Array.isArray(shown) ? new Set(shown) : (shown > 0 ? recentWindow(chat, { count: shown }).ids : null),
        similarity,
        threshold,
        halfLife: settings.inject.halfLife,
        weights: settings.inject.weights,
        feelings: settings.emotions ? feelingsForRecall(store.feelings, roster.canon || ((id) => id)) : null,
        deaths: deathsForBlock(store, roster, recentText, 4),
        ...kinLinesForBlock({ scene: [...speaking, ...others], recentText, similarity, threshold, most: VOICE_KIN, secrets: !several, voices: speaking, short: true }),
    };
    if (!settings.loops) recallStore = { ...recallStore, loops: [] };
    const budget = several ? mine.groupBudget : mine.budget;
    const block = buildVoiceBlock(recallStore, roster, { ...opts, budget });
    const small = block.text ? buildVoiceBlock(recallStore, roster, { ...opts, budget: Math.floor(budget / 2) }).text : '';
    return { text: block.text, small, tokens: block.tokens, searched: similarity !== null, error };
}
