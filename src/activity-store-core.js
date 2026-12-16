import { normalizeStreaks } from './activity-streak-core.js';
import { normalizeGarden } from './activity-harvest-core.js';

/**
 * The chat's activity record (fork): the streaks, the garden, the exam attempts, and the key for "today".
 * (It also kept a once-a-day record of bond nudges, until the Bond Tracker was removed; that record is dropped.)
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const STORE_VERSION = 1;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Exam attempts: { [skill]: { day, n } }, the attempts made on that day (a new day starts again from none). */
export function normalizeExamAttempts(raw) {
    const out = {};
    for (const [k, v] of Object.entries(obj(raw)).slice(-60)) {
        const key = text(k, 40);
        const day = text(obj(v).day, 80);
        const n = Math.max(0, Math.min(99, Math.floor(Number(obj(v).n)) || 0));
        if (key && day && n) out[key] = { day, n };
    }
    return out;
}

/** How many exam attempts this skill has had on this day. */
export function examAttemptsToday(store, prof, day) {
    const e = obj(obj(store).exams)[prof];
    return e && e.day === day ? e.n : 0;
}

/** Counts one more attempt for this skill today. Returns the store. */
export function noteExamAttempt(store, prof, day) {
    const exams = { ...obj(obj(store).exams) };
    exams[prof] = { day, n: examAttemptsToday(store, prof, day) + 1 };
    return { ...obj(store), exams };
}

/** The chat's activity record, repaired: { version, streaks, garden, exams, open }. */
export function normalizeActivityStore(raw) {
    const r = obj(raw);
    // How many days in a row each activity has been done (see activity-streak-core.js).
    return { version: STORE_VERSION, streaks: normalizeStreaks(r.streaks), garden: normalizeGarden(r.garden), exams: normalizeExamAttempts(r.exams), open: null };
}

/**
 * The key for "today": the story's date when one is known, else the device date (so a chat with no scene header
 * still has a day that changes).
 * @param {string} [storyDate] the scene module's date text, if any
 */
export function dayKey(storyDate, now = new Date()) {
    const story = text(storyDate, 80);
    if (story) return `story:${story}`;
    const pad = (n) => String(n).padStart(2, '0');
    return `device:${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
