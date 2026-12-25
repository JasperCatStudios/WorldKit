import { normalizeBoards } from './activity-board-core.js';
import { normalizeStreaks } from './activity-streak-core.js';
import { normalizeGarden } from './activity-garden-core.js';
import { normalizeBests } from './activity-drill-moves-core.js';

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

/** The mission being played, or null. Whether it still fits its mission is asked when it is opened (runFits in mission-core.js). */
export function normalizeMissionRun(raw) {
    const r = obj(raw);
    return r.v === 2 && r.missionId && r.at && Array.isArray(r.party) && r.party.length ? r : null;
}

/** A drawn mission that was given in the story and waits to be played: { typeId, missionId, giver, run, at }, or null. */
export function normalizeMissionOffer(raw) {
    const r = obj(raw);
    const run = obj(r.run);
    return r.typeId && r.missionId && run.id && run.missionId === r.missionId && Array.isArray(run.squad) && run.squad.length && Array.isArray(run.foes) && !run.over ? { typeId: text(r.typeId, 80), missionId: text(r.missionId, 80), giver: text(r.giver, 80), run, at: Number(r.at) || 0 } : null;
}

/** How many kinds of thing the trophy shelf holds. */
export const TROPHIES_MAX = 80;

/** Rewards of missions kept outside the inventory, oldest first: { name, qty, kind, note, from, at }. The same thing is one entry. */
export function normalizeTrophies(raw) {
    const out = [];
    for (const t of (Array.isArray(raw) ? raw : []).map(obj)) {
        const name = text(t.name, 60);
        if (!name) continue;
        const qty = Math.min(9999, Math.max(1, Math.round(Number(t.qty)) || 1));
        const had = out.find(x => x.name === name);
        if (had) had.qty = Math.min(9999, had.qty + qty);
        else out.push({ name, qty, kind: text(t.kind, 24), note: text(t.note, 120), from: text(t.from, 60), at: Number(t.at) || 0 });
    }
    return out.slice(-TROPHIES_MAX);
}

/** Who died on a mission, by the player's word: { id, name, from, at }, one entry a person. They are not asked along again. */
export function normalizeMissionDead(raw) {
    const out = new Map();
    for (const p of (Array.isArray(raw) ? raw : []).map(obj)) if (text(p.id, 80) && text(p.name, 80)) out.set(text(p.id, 80), { id: text(p.id, 80), name: text(p.name, 80), from: text(p.from, 60), at: Number(p.at) || 0, ...(p.noted ? { noted: true } : {}) });
    return [...out.values()].slice(-200);
}

/** The best of each mission at each difficulty: { 'world/mission/hard': { grade, score, times } }. */
export function normalizeMissionBest(raw) {
    const out = {};
    for (const [k, v] of Object.entries(obj(raw)).slice(0, 400)) {
        const grade = text(obj(v).grade, 1);
        if (k && /^[SABCD]$/.test(grade)) out[text(k, 160)] = { grade, score: Math.max(0, Math.min(100, Math.round(Number(v.score)) || 0)), times: Math.max(1, Math.floor(Number(v.times)) || 1) };
    }
    return out;
}

/** How many finished missions a chat remembers. */
export const MISSION_LOG_MAX = 40;

/** The missions finished in this chat, oldest first: { at, date, name, difficulty, drawn, over, grade, score, with, ranks, died, loot, report }. */
export function normalizeMissionLog(raw) {
    return (Array.isArray(raw) ? raw : []).map(obj).filter(m => text(m.name, 120) && /^[SABCD]$/.test(m.grade)).slice(-MISSION_LOG_MAX).map(m => ({
        at: Math.max(0, Number(m.at) || 0), date: text(m.date, 80), name: text(m.name, 120), difficulty: text(m.difficulty, 12), drawn: m.drawn === true,
        over: ['won', 'left', 'fallen', 'quit'].includes(m.over) ? m.over : 'left', grade: m.grade, score: Math.max(0, Math.min(100, Math.round(Number(m.score)) || 0)),
        with: (Array.isArray(m.with) ? m.with : []).map(n => text(n, 80)).filter(Boolean).slice(0, 3), ranks: text(m.ranks, 300), died: text(m.died, 200), loot: text(m.loot, 300), report: String(m.report ?? '').trim().slice(0, 1500),
    }));
}

/** The chat's activity record, repaired: { version, streaks, garden, exams, bests, journal, discoveries, open, mission, missionOffer, missionBest, missionLog, trophies, missionDead }. */
export function normalizeActivityStore(raw) {
    const r = obj(raw);
    // How many days in a row each activity has been done (see activity-streak-core.js).
    return {
        // Whose card each name in here is ({ name, id }), so a renamed card or faction keeps its streaks (who.js).
        who: (Array.isArray(r.who) ? r.who : []).filter(w => w?.name).slice(-200).map(w => ({ name: text(w.name, 80), ...(w.id ? { id: text(w.id, 80) } : {}) })),
        version: STORE_VERSION, streaks: normalizeStreaks(r.streaks), garden: normalizeGarden(r.garden), exams: normalizeExamAttempts(r.exams),
        // The best drill scores (activity-drill-moves-core.js), the fish journal and the recipes found by experimenting.
        bests: normalizeBests(r.bests), journal: normalizeJournal(r.journal), discoveries: normalizeDiscoveries(r.discoveries),
        open: null,
        // The leaderboards the player is on, who beat them there, and the day that was last decided (activity-board-core.js).
        boards: normalizeBoards(r.boards), rivalDay: text(r.rivalDay, 80), ordersDay: text(r.ordersDay, 80),
        mission: normalizeMissionRun(r.mission), missionOffer: normalizeMissionOffer(r.missionOffer), trophies: normalizeTrophies(r.trophies), missionDead: normalizeMissionDead(r.missionDead), missionBest: normalizeMissionBest(r.missionBest), missionLog: normalizeMissionLog(r.missionLog),
    };
}

/** The fish journal: { [fish name]: { count, best, first } }, best being the heaviest weight landed. */
export function normalizeJournal(raw) {
    const out = {};
    for (const [k, v] of Object.entries(obj(raw)).slice(-200)) {
        const name = text(k, 60);
        const count = Math.max(0, Math.min(99999, Math.floor(Number(obj(v).count)) || 0));
        if (!name || !count) continue;
        const best = Math.max(0, Math.min(9999, Math.round((Number(obj(v).best) || 0) * 10) / 10));
        out[name] = { count, best, first: text(obj(v).first, 80) };
    }
    return out;
}

/** The recipes found by experimenting, by craft: { [craftId]: [recipeId, ...] }. */
export function normalizeDiscoveries(raw) {
    const out = {};
    for (const [k, v] of Object.entries(obj(raw)).slice(-40)) {
        const craft = String(k).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
        const ids = [...new Set((Array.isArray(v) ? v : []).map(x => String(x ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30)).filter(Boolean))].slice(0, 60);
        if (craft && ids.length) out[craft] = ids;
    }
    return out;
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
