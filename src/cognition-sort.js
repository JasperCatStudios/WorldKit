import { cognitionSettings, cognitionStore, cognitionRoster, changeCognition } from './cognition.js';
import { requestOnConnection } from './connections.js';
import { parseJsonReply, describeBadReply } from './cognition-extract-core.js';
import { unsortedMemories, buildSortPrompt, applySort, SORT_BATCH } from './cognition-sort-core.js';

/**
 * WorldKit Cognition: the "Sort old memories" button, the SillyTavern side (fork). Asks the
 * Cognition connection a batch at a time; each batch is one entry in the tidy log. Every rule is
 * in cognition-sort-core.js.
 */

let running = null;

/** Whether a sort is running now. */
export const sorting = () => Boolean(running);

/** Stops the sort after the batch it is on. */
export function stopSorting() { if (running) running.stop = true; }

/**
 * Sorts this chat's older memories into the ten kinds.
 * @param {(done: number, left: number) => void} [onProgress]
 * @returns {Promise<{ sorted: number, left: number, why?: string }>}
 */
export async function sortOldMemories(onProgress = () => {}) {
    if (running) return { sorted: 0, left: 0, why: 'already sorting' };
    running = { stop: false };
    let sorted = 0;
    try {
        for (;;) {
            const store = cognitionStore();
            if (!store) return { sorted, left: 0, why: 'no chat open' };
            const todo = unsortedMemories(store);
            if (!todo.length || running.stop) return { sorted, left: todo.length };
            const batch = todo.slice(0, SORT_BATCH);
            const { system, user, refs } = buildSortPrompt(batch, cognitionRoster().nameOf);
            const raw = await requestOnConnection('cognitionProfileId', system, user, cognitionSettings().maxTokens);
            const answer = parseJsonReply(raw);
            if (!answer) return { sorted, left: todo.length, why: describeBadReply(raw) };
            const r = changeCognition(s => applySort(s, answer, refs));
            if (!r?.sorted) return { sorted, left: todo.length, why: 'the answer sorted none of them' };
            sorted += r.sorted;
            onProgress(sorted, todo.length - r.sorted);
        }
    } finally {
        running = null;
    }
}
