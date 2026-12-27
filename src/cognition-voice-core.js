/**
 * WorldKit Cognition: the small block for a request that voices one person, or a few (fork).
 *
 * The phone, the activities and the fights write their own prompts. What they need from Cognition is not the story's block (that is
 * written for everyone in the last scene) but what the person speaking remembers, how they see the people there, and what they know.
 * This builds that, with cognition-recall-core.js doing the choosing.
 *
 * One voice gets its own secrets, with a line saying they are its own. Several voices in one request get none: one model writing
 * several people at once cannot keep their secrets apart (Jessie, Dec 21). The player is never a voice here: nobody in these
 * requests may know what the player keeps to themself.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { buildCognitionBlock, tokens } from './cognition-recall-core.js';
import { isPlayerId } from './cognition-store-core.js';
import { DEFAULT_WEIGHTS } from './cognition-settings-core.js';

/** Under a block for one voice. */
export const OWN_LINE = 'These are yours. Never say a secret to someone who does not know it.';

/**
 * Remembers the last blocks for a short while. A fight asks for the same person several times a turn, and each block may cost a
 * search. A block being built is shared too, so two lines asked for at once build it once. `revision` is Cognition's change counter:
 * when anything in Cognition changed, nothing kept before counts.
 */
export function createVoiceCache({ ttl = 60000, max = 24, now = Date.now, revision = () => 0 } = {}) {
    const kept = new Map();
    return {
        /** @param {string} key  @param {() => Promise<any>} build */
        get(key, build) {
            const rev = revision();
            const hit = kept.get(key);
            if (hit && hit.rev === rev && now() - hit.at < ttl) return hit.value;
            const value = Promise.resolve().then(build);
            const entry = { rev, at: now(), value };
            kept.delete(key);
            kept.set(key, entry);
            // A failed one is not kept, so the next line tries again.
            value.catch(() => { if (kept.get(key) === entry) kept.delete(key); });
            while (kept.size > max) kept.delete(kept.keys().next().value);
            return value;
        },
        clear() { kept.clear(); },
    };
}

const EMPTY = Object.freeze({ text: '', tokens: 0, people: [], voices: [], present: [] });

/** The block's first line, naming who it is for. */
export function voiceHeading(names) {
    const upper = names.map(n => String(n).toUpperCase());
    if (upper.length === 1) return `[WHAT ${upper[0]} REMEMBERS, AND HOW ${upper[0]} SEES THE OTHERS HERE]`;
    return `[WHAT ${upper.slice(0, -1).join(', ')} AND ${upper[upper.length - 1]} REMEMBER, AND HOW EACH SEES THE OTHERS HERE]`;
}

/** What one person may bring along here: much less than in the story, since these requests are short. */
export function voiceInject(budget, voices = 1, { weights = DEFAULT_WEIGHTS, causes = false } = {}) {
    return {
        budgetTokens: budget,
        reserveTokens: Math.floor((budget * 0.4) / Math.max(1, voices)),
        mostMemories: 0,
        perCharacter: 3,
        knowledgePerCharacter: 2,
        loopsPerCharacter: 1,
        boundaries: voices > 1,
        causes,
        weights,
    };
}

/** As many whole lines as fit in `max` tokens, with no heading left empty at the end; '' when not one line of content fits. */
function wholeLines(text, max) {
    if (tokens(text) <= max) return text;
    const kept = [];
    let size = 0;
    for (const line of text.split('\n')) {
        size += line.length + 1;
        if (size - 1 > max * 4) break;
        kept.push(line);
    }
    while (kept.length && !/^(- | {2})/.test(kept[kept.length - 1])) kept.pop();
    return kept.join('\n');
}

/** Most Family and Circles lines for one voice. */
export const VOICE_KIN = 2;

/**
 * The block for the people a request voices.
 *
 * @param {object} store
 * @param {object} roster makeRoster(...)
 * @param {{ voices: string[], present?: string[], recentText?: string, recentIds?: Set<number>|null, similarity?: Map<string, number>|null,
 *           kin?: Map|null, shared?: object[], feelings?: object|null, budget?: number, group?: boolean, threshold?: number, halfLife?: number,
 *           weights?: object, causes?: boolean }} opts
 *   voices and present: roster IDs. group: several people answer in one request (secrets are left out); by default, more than one voice.
 * @returns {{ text: string, tokens: number, people: object[], voices: string[], present: string[] }} never over `budget` tokens
 */
export function buildVoiceBlock(store, roster, {
    voices = [], present = [], recentText = '', recentIds = null, similarity = null, kin = null, shared = [], feelings = null, budget = 400, group = null,
    threshold = 0.25, halfLife = 40, weights = DEFAULT_WEIGHTS, causes = false, deaths = [],
} = {}) {
    if (!store || !roster) return EMPTY;
    const canon = roster.canon || ((id) => id);
    const known = (list) => [...new Set((list || []).filter(Boolean).map(canon))].filter(id => roster.has(id));
    const speaking = known(voices).filter(id => !isPlayerId(id));
    if (!speaking.length || !(budget > 0)) return EMPTY;
    const others = known(present).filter(id => !speaking.includes(id));
    const several = group === null ? speaking.length > 1 : Boolean(group);
    const names = speaking.map(id => roster.nameOf(id)).filter(Boolean);
    const last = several ? '' : OWN_LINE;
    const room = Math.max(0, budget - (last ? tokens(last) + 1 : 0));
    const block = buildCognitionBlock(store, roster, {
        scene: [...speaking, ...others], holders: speaking, heading: voiceHeading(names), secrets: !several,
        recentText, recentIds, similarity, kin, shared, feelings, threshold, halfLife, moments: 1, deaths,
        inject: voiceInject(room, speaking.length, { weights, causes }),
    });
    if (!block.text) return EMPTY;
    // How they see the player and their family lines always go in, so a very small budget can still be passed: whole lines come off the end.
    const body = wholeLines(block.text, room);
    if (!body) return EMPTY;
    const text = last ? `${body}\n${last}` : body;
    return { text, tokens: tokens(text), people: block.people, voices: speaking, present: others };
}
