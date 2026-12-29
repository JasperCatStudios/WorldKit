/**
 * WorldKit Cognition: rewriting a reading's stray pronouns with names (fork).
 *
 * Saved texts name everyone (cognition-names-core.js). Models often write "Seraphina stands her ground"
 * anyway, and a text WorldKit cannot rewrite for sure is dropped, with whatever it held. So before a
 * reading is kept, its texts with a pronoun go back to the same model in one short request, with
 * the message for context, to be written with names. Only a rewrite with no pronoun left is used;
 * the rest stay as they were, for the usual check.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { findPronouns } from './cognition-names-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** The fields of a reading that are saved as text, list by list. */
const FIELDS = Object.freeze({
    events: ['summary'],
    memories: ['summary', 'title', 'narrative', 'impact'],
    moments: ['text'],
    learned: ['what', 'believes'],
    loops: ['text', 'due'],
    settled: ['why'],
    // The relationship check's answer.
    pairs: ['summary', 'reason'],
});

/**
 * Every saved text of the readings that has a pronoun outside quotation marks.
 * @param {object[]} readings one reading or several (a batch)
 * @returns {{ r: number, list: string, i: number, field: string, j?: number, text: string }[]}
 */
export function pronounJobs(readings) {
    const out = [];
    (Array.isArray(readings) ? readings : [readings]).forEach((a, r) => {
        if (!isObj(a)) return;
        for (const [list, fields] of Object.entries(FIELDS)) {
            const items = Array.isArray(a[list]) ? a[list] : [];
            items.forEach((item, i) => {
                if (!isObj(item)) return;
                for (const field of fields) {
                    const text = typeof item[field] === 'string' ? item[field] : '';
                    if (text && findPronouns(text).length) out.push({ r, list, i, field, text });
                }
                if (list === 'events' && Array.isArray(item.witnesses)) {
                    item.witnesses.forEach((w, j) => {
                        const text = isObj(w) && typeof w.part === 'string' ? w.part : '';
                        if (text && findPronouns(text).length) out.push({ r, list, i, field: 'part', j, text });
                    });
                }
            });
        }
    });
    return out;
}

const SYSTEM = [
    'You fix short notes about a roleplay so that each person is named, never a pronoun.',
    'Rewrite each numbered text with the right person\'s name in place of he, she, him, her, his, hers, they, them, their, I, me, my, we, us, our, you and your. Use the message for who is meant.',
    'Change nothing else: same meaning, same facts, about the same length. Words inside quotation marks stay exactly as they are.',
    'Use the names as PEOPLE gives them. If a pronoun means a group, name everyone in it.',
    'Reply with ONE JSON object and nothing else: {"1":"rewritten text 1","2":"rewritten text 2"}, one entry for every text.',
].join('\n');

/**
 * The rewrite request.
 * @param {{ people: string[], context: string, jobs: { text: string }[] }} ctx people: one name a line
 */
export function buildRewritePrompt({ people = [], context = '', jobs = [] }) {
    const user = [
        people.length ? `### PEOPLE\n${people.join('\n')}` : '',
        context ? `### MESSAGE (for who is meant)\n${context}` : '',
        `### TEXTS\n${jobs.map((j, n) => `[${n + 1}] ${j.text}`).join('\n')}`,
        `### TASK\nReturn the JSON with ${jobs.length} rewritten texts.`,
    ].filter(Boolean).join('\n\n');
    return { system: SYSTEM, user };
}

/**
 * Puts the rewrites into the readings, in place. A rewrite is used only when it has no pronoun
 * left and is not empty or far longer than the text it replaces.
 * @returns {number} how many texts were rewritten
 */
export function applyRewrites(readings, jobs, reply) {
    if (!isObj(reply)) return 0;
    const list = Array.isArray(readings) ? readings : [readings];
    let n = 0;
    jobs.forEach((job, k) => {
        const next = reply[String(k + 1)] ?? reply[k + 1];
        if (typeof next !== 'string') return;
        const text = next.trim();
        if (!text || text.length > job.text.length * 3 + 80 || findPronouns(text).length) return;
        const item = list[job.r]?.[job.list]?.[job.i];
        if (!isObj(item)) return;
        if (job.field === 'part') {
            const w = item.witnesses?.[job.j];
            if (!isObj(w) || w.part !== job.text) return;
            w.part = text;
        } else {
            if (item[job.field] !== job.text) return;
            item[job.field] = text;
        }
        n++;
    });
    return n;
}

/** The reply budget of a rewrite: about what the texts take, with room. */
export const rewriteBudget = (jobs) => Math.min(4000, 200 + Math.ceil(jobs.reduce((t, j) => t + j.text.length, 0) / 3.5 * 1.6));
