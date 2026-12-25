import { getContext } from '../../../../st-context.js';
import { debugLog } from './constants.js';
import { slotTextOf, readSearchAnswer } from './vectfox-compare-core.js';

/**
 * What VectFox would send, for the compare view (fork, phase R3). It asks VectFox's own search when VectFox offers
 * one for this chat; otherwise it shows what VectFox put in the prompt for the last reply. Reads only: VectFox's
 * search puts nothing in the prompt, though it runs its usual steps (its Agent Mode planner included).
 */

const SEARCH_TIMEOUT_MS = 30_000;

/**
 * @param {string} message the message to test; '' asks for what the next reply would search with
 * @returns {Promise<{ source: 'search'|'last'|'none', text: string, events: number, why: string }>}
 *   source: 'search' is VectFox's answer for this message, 'last' what it sent with the last reply
 */
export async function vectfoxSide(message) {
    // VectFox is another extension: whatever goes wrong inside it, this never throws, so Cognition's side still shows.
    try {
        return await vectfoxSideOf(message);
    } catch (err) {
        debugLog('VectFox compare: VectFox failed', err);
        return { source: 'none', text: '', events: 0, why: `VectFox failed: ${err?.message || err}` };
    }
}

async function vectfoxSideOf(message) {
    let api = null;
    try { api = globalThis.VectFox; } catch { api = null; }
    const last = () => {
        let text = '';
        try { text = slotTextOf(getContext()?.extensionPrompts); } catch { text = ''; }
        return text;
    };
    if (!api || typeof api !== 'object') {
        return { source: 'none', text: '', events: 0, why: 'VectFox is not installed or not turned on.' };
    }
    let why = '';
    if (typeof api.eventBase?.search === 'function') {
        try {
            if (typeof api.isReady === 'function' && !api.isReady() && typeof api.whenReady === 'function') {
                await Promise.race([api.whenReady(), new Promise(r => setTimeout(r, 5000))]);
            }
            const answer = await Promise.race([
                api.eventBase.search(message ? { text: message } : undefined),
                new Promise((_, no) => setTimeout(() => no(new Error('timeout')), SEARCH_TIMEOUT_MS)),
            ]);
            const r = readSearchAnswer(answer);
            if (r.ok) return { source: 'search', ...r };
            why = r.why;
        } catch (err) {
            debugLog('VectFox compare: its search failed', err);
            why = err?.message === 'timeout' ? 'VectFox\'s search took longer than 30 seconds.' : `VectFox's search failed: ${err?.message || err}.`;
        }
    } else {
        why = 'This VectFox version has no search for other extensions.';
    }
    const text = last();
    return text ? { source: 'last', text, events: 0, why } : { source: 'none', text: '', events: 0, why: `${why} It has nothing in the prompt from the last reply either.`.trim() };
}
