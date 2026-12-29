import { getContext } from '../../../../st-context.js';
import { getSettings } from './settings.js';
import { debugLog, PRODUCT_NAME } from './constants.js';
import { warnOnce } from './vector-service.js';
import { searchCognition } from './vectors.js';
import { wordScores } from './cognition-search-core.js';
import { holdStop } from './recall-stop.js';
import { normalizeRecallAgent, plannerPrompt, parsePlan, hitsOf, kinHitsOf } from './cognition-agent-core.js';

/**
 * WorldKit Cognition: the recall agent, the browser side (fork). The rules are in
 * cognition-agent-core.js.
 *
 * It runs on its own connection profile (Connections, Cognition recall) and never on the main
 * API, so it never waits on the story model. With the Cognition vectors off its searches go by words
 * alone. With no profile chosen or the switch off, it does nothing and the normal search goes on alone. It never throws:
 * a failure, a time-out or an answer with no usable searches leaves the normal pick as it is.
 */

const PROFILE_KEY = 'cognitionRecallProfileId';

/** The agent's settings, from the Cognition settings. */
export function recallAgentSettings() {
    return normalizeRecallAgent(getSettings().cognition?.recall);
}

/** Whether the agent would run now, and if not, why, in plain words. */
export function recallAgentReady() {
    const s = recallAgentSettings();
    if (!s.enabled) return { ok: false, why: 'The recall agent is off.' };
    if (!getSettings()[PROFILE_KEY]) return { ok: false, why: 'The recall agent has no connection profile yet. Choose one under Connections, Cognition recall.' };
    if (!getContext()?.ConnectionManagerRequestService) return { ok: false, why: 'SillyTavern\'s Connection Manager is not available, so the recall agent cannot run.' };
    return { ok: true, why: '' };
}

/** The newest message and the turns before it, as the agent reads them. */
function readTurns(chat, count, skipLastReply) {
    const list = (chat || []).filter(m => m && !m.is_system);
    if (skipLastReply && list.length && !list[list.length - 1].is_user) list.pop();
    const take = list.slice(-(count + 1));
    const newest = take.pop();
    return {
        message: String(newest?.mes || ''),
        turns: take.map(m => ({ name: String(m.name || (m.is_user ? 'User' : 'Character')), text: String(m.mes || '') })),
    };
}

/** Rejects after `ms`, aborting `controller`. */
function deadline(ms, controller, label) {
    let timer = null;
    const promise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            controller?.abort();
            reject(new Error(`${label} took longer than ${Math.round(ms / 100) / 10} seconds.`));
        }, ms);
    });
    return { promise, stop: () => clearTimeout(timer) };
}

async function askPlanner(profileId, system, user, maxTokens, signal) {
    const result = await getContext().ConnectionManagerRequestService.sendRequest(
        profileId,
        [{ role: 'system', content: system }, { role: 'user', content: user }],
        maxTokens,
        { extractData: true, includePreset: false, signal },
    );
    return (typeof result === 'string' ? result : (result?.content ?? '')) || '';
}

/**
 * Plans and runs the agent's searches. Never throws.
 *
 * @param {{ chat: object[], skipLastReply?: boolean, scene: string[], threshold?: number }} input
 *   live: a reply waits for this, so SillyTavern's Stop button shows and ends it (recall-stop.js);
 *   scene: the names of who is in the scene; docs: the memories, searched by words when the vectors are off
 * @returns {Promise<{ ran: boolean, searches: string[], reason: string, lists: { id: string, score: number }[][],
 *                     kin: Map<string, number>|null, extra: number, error: string, ms: number, why: string }>}
 *   kin: the family and circle facts the searches found, for the Family and Circles lines.
 */
export async function runRecallAgent({ chat, skipLastReply = false, scene = [], threshold = 0.25, feelings = [], docs = [], people = [], live = false }) {
    const started = Date.now();
    const s = recallAgentSettings();
    const none = { ran: false, searches: [], reason: '', lists: [], kin: null, extra: s.extra, error: '', ms: 0, why: '' };
    const ready = recallAgentReady();
    if (!ready.ok) return { ...none, why: ready.why };
    if (!s.extra) return { ...none, why: 'The recall agent may add no memories (More memories is 0).' };
    const { message, turns } = readTurns(chat, s.turns, skipLastReply);
    if (!message.trim()) return { ...none, why: 'There is no message for the recall agent to read yet.' };

    const controller = new AbortController();
    const limit = deadline(s.waitMs, controller, 'The recall agent');
    let stopped = false;
    let release = () => {};
    const stop = new Promise((_, reject) => {
        if (live) release = holdStop(() => { stopped = true; controller.abort(); reject(new Error('Stopped.')); });
    });
    try {
        const work = (async () => {
            const { system, user } = plannerPrompt({ message, turns, scene, max: s.searches, feelings, people });
            const raw = await askPlanner(getSettings()[PROFILE_KEY], system, user, s.maxTokens, controller.signal);
            const plan = parsePlan(raw, s.searches);
            if (!plan) throw new Error('The recall agent\'s answer held no searches it could read.');
            const found = await Promise.all(plan.searches.map(async (q) => {
                const one = deadline(s.searchTimeoutMs, null, 'One recall search');
                try {
                    const r = await Promise.race([searchCognition(q, { want: Math.max(6, s.extra * 3) }), one.promise]);
                    const similarity = r?.similarity ?? wordScores(docs, q);
                    return { hits: hitsOf(similarity, { threshold }), similarity };
                } catch (err) {
                    debugLog('Cognition recall agent: a search failed', err);
                    return { hits: [], similarity: null };
                } finally {
                    one.stop();
                }
            }));
            return { plan, lists: found.map(f => f.hits), kin: kinHitsOf(found.map(f => f.similarity), { threshold }) };
        })();
        const { plan, lists, kin } = await Promise.race([work, limit.promise, stop]);
        return { ...none, ran: true, searches: plan.searches, reason: plan.reason, lists, kin, ms: Date.now() - started };
    } catch (err) {
        if (stopped) {
            try { toastr.info('Recall stopped. The reply goes on without it. Press Stop again to stop the reply.', PRODUCT_NAME); } catch { /* no toastr in tests */ }
            return { ...none, why: 'You stopped the recall agent for this reply.', ms: Date.now() - started };
        }
        const error = String(err?.message || err);
        warnOnce('recall-agent', `The recall agent did not help this time, so the normal search was used alone. ${error}`);
        debugLog('Cognition recall agent failed', err);
        return { ...none, error, ms: Date.now() - started };
    } finally {
        limit.stop();
        release();
    }
}
