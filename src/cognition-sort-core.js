/**
 * WorldKit Cognition: sorting older memories into the ten kinds (fork). Memories kept before the
 * kinds had a rough type (a moment, a fact, a habit) and were given the nearest kind; the Sort
 * button asks the Cognition connection to pick the right one for each, a batch at a time. Only
 * the kind changes. Each batch goes in the tidy log, so "Undo the last change" puts it back.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { MEMORY_KINDS, memoryKind, getRecord, normalizeTidy, TIDY_LOG } from './cognition-store-core.js';

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** How many memories one request sorts. */
export const SORT_BATCH = 20;

/** The ten kinds in words, for the prompt and the screen. */
export const MEMORY_KIND_WORDS = Object.freeze({
    experience: ['Experience', 'something that happened to them'],
    bond: ['Bond', 'a moment that brought two people closer'],
    conflict: ['Conflict', 'a fight, a betrayal or a falling out'],
    revelation: ['Revelation', 'finding out something that changes how they see things'],
    loss: ['Loss', 'a death, a parting or something taken away'],
    achievement: ['Achievement', 'a win, a skill learned or a goal reached'],
    routine: ['Routine', 'a habit or something that happens again and again'],
    belief: ['Belief', 'something they now hold true'],
    goal: ['Goal', 'something they want and mean to get'],
    fear: ['Fear', 'something they dread or now avoid'],
    scene: ['Scene', 'a whole scene, kept as one memory'],
    understanding: ['Understanding', 'what they have come to understand about someone, from many memories'],
});
export const kindLabel = (type) => MEMORY_KIND_WORDS[type]?.[0] || 'Experience';

/** The memories still to sort, oldest first. A scene or an understanding is a shape, not a kind, and stays. */
export function unsortedMemories(store) {
    return (store.memories || []).filter(m => m.unsorted && m.type !== 'scene' && m.type !== 'understanding')
        .sort((a, b) => a.story_order - b.story_order);
}

export const SORT_SYSTEM = [
    'You sort a roleplay character\'s memories into kinds.',
    'Reply with ONE JSON object and nothing else.',
    '',
    'Kinds:',
    ...MEMORY_KINDS.map(k => `- ${k}: ${MEMORY_KIND_WORDS[k][1]}`),
    '',
    'Rules:',
    '- One kind for each memory, from the list only. When none fits better, experience.',
    '- Go by what the memory is about for the one who holds it.',
    '',
    'Shape: {"kinds":[{"ref":"M1","kind":"bond"}]}',
].join('\n');

/**
 * The prompt for one batch, and the refs to memory IDs.
 * @param {object[]} memories At most SORT_BATCH.
 * @param {(id: string) => string} nameOf
 */
export function buildSortPrompt(memories, nameOf) {
    const refs = new Map();
    const lines = memories.map((m, i) => {
        const ref = `M${i + 1}`;
        refs.set(ref, m.id);
        return `${ref}. ${nameOf(m.holder) || 'Someone'} remembers: ${clip(m.title ? `${m.title}. ${m.summary}` : m.summary, 300)}${m.impact ? ` Still: ${clip(m.impact, 120)}` : ''}`;
    });
    return { system: SORT_SYSTEM, user: `### MEMORIES\n${lines.join('\n')}\n\n### TASK\nPick the kind of each memory. Return the JSON.`, refs };
}

/**
 * Applies one batch's answer: sets each memory's kind and logs the batch so it can be undone.
 * A memory the answer leaves out stays unsorted.
 * @returns {{ sorted: number, label: string }}
 */
export function applySort(store, answer, refs, { now = Date.now() } = {}) {
    const list = isObj(answer) && Array.isArray(answer.kinds) ? answer.kinds.filter(isObj) : [];
    const changed = [];
    for (const x of list) {
        const id = refs.get(String(x.ref ?? ''));
        const m = id ? getRecord(store, 'memory', id) : null;
        if (!m || !m.unsorted) continue;
        const kind = memoryKind(x.kind);
        if (!MEMORY_KINDS.includes(kind)) continue;
        changed.push({ kind: 'memory', before: JSON.parse(JSON.stringify(m)) });
        m.type = kind;
        m.unsorted = false;
        m.updated_at = now;
    }
    const label = `Sorted ${changed.length} ${changed.length === 1 ? 'memory' : 'memories'} into kinds`;
    if (changed.length) {
        store.tidy = normalizeTidy(store.tidy);
        store.tidy.push({ at: now, label, removed: [], changed, added: [] });
        if (store.tidy.length > TIDY_LOG) store.tidy.splice(0, store.tidy.length - TIDY_LOG);
    }
    return { sorted: changed.length, label };
}
