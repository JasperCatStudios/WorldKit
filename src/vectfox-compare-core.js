/**
 * Comparing Cognition's recall with VectFox's (fork, phase R3 of the VectFox plan), the pure part.
 *
 * VectFox can answer a search on request through its public API (VectFox.eventBase.search), but only on its Qdrant
 * backend. Otherwise the only thing to compare with is what it put in the prompt for the last reply: its prompt
 * slots, whose keys start with 3_vectfox. This file reads both kinds of answer and words what was found.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** VectFox's prompt slots all start with this. */
export const VECTFOX_SLOT = '3_vectfox';

/** Approx tokens: characters / 4, as Cognition counts them. */
const tokens = (text) => Math.ceil(String(text ?? '').length / 4);

/** What VectFox's slots hold now, joined in key order, or ''. `prompts` is SillyTavern's extensionPrompts. */
export function slotTextOf(prompts, prefix = VECTFOX_SLOT) {
    const slots = prompts && typeof prompts === 'object' ? prompts : {};
    return Object.keys(slots).filter(k => k.startsWith(prefix)).sort()
        .map(k => String(slots[k]?.value ?? '').trim()).filter(Boolean).join('\n\n');
}

const REASONS = {
    'not-ready': 'VectFox has not finished starting.',
    'no-chat': 'No chat is open.',
    'no-collection': 'VectFox has no memories for this chat yet.',
    'backend-unsupported': 'VectFox answers a search on request only with its Qdrant backend.',
    'read-failed': 'VectFox\'s search failed. Its console lines say why.',
};

/** A refusal reason in plain words. */
export function reasonText(reason) {
    return REASONS[String(reason || '')] || `VectFox did not answer (${String(reason || 'no reason given').slice(0, 60)}).`;
}

/**
 * VectFox's answer to a search, read: its text and how many events, or why there is none.
 * @returns {{ ok: boolean, text: string, events: number, why: string }}
 */
export function readSearchAnswer(answer) {
    if (!answer || typeof answer !== 'object') return { ok: false, text: '', events: 0, why: reasonText('') };
    if (answer.ok !== true) return { ok: false, text: '', events: 0, why: reasonText(answer.reason) };
    const text = String(answer.injectionText ?? '').trim();
    return { ok: true, text, events: Array.isArray(answer.events) ? answer.events.length : 0, why: '' };
}

/**
 * One line on the two sides: their sizes, and which names in the scene each one brings up.
 * @param {{ cognition: string, vectfox: string, names?: string[] }} input
 */
export function compareSummary({ cognition, vectfox, names = [] }) {
    const has = (text, name) => new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu').test(text);
    const parts = [`Cognition about ${tokens(cognition)} tokens, VectFox about ${tokens(vectfox)} tokens.`];
    const real = [...new Set(names.map(n => String(n || '').trim()).filter(Boolean))];
    const onlyC = real.filter(n => has(cognition, n) && !has(vectfox, n));
    const onlyV = real.filter(n => has(vectfox, n) && !has(cognition, n));
    if (onlyC.length) parts.push(`Only Cognition names ${onlyC.join(', ')}.`);
    if (onlyV.length) parts.push(`Only VectFox names ${onlyV.join(', ')}.`);
    return parts.join(' ');
}
