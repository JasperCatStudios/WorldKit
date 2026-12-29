/**
 * Putting the result of a fight or a game in front of the story model (fork), the way the phone puts its texts
 * there: a block in the prompt that is never shown in the chat. Before this, both modules posted their report
 * as a visible system message. This is the decision and the wording; result-runtime.js is the SillyTavern side.
 *
 * A finished fight or game leaves one report. What happens to it depends on the mode:
 *   off     - nothing is kept or sent, except a result you ask for with the button in the fight or game window.
 *   always  - the report goes into the next reply.
 *   random  - after that, each reply has a chance (with a cooldown) to carry it.
 *   manual  - it waits until you ask (a button, or the in-window button), then goes into the next reply.
 * Once a reply has carried it, it is cleared: a result is told to the story once.
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

import { DEFAULT_KNIVES_INSTRUCTION } from './knives-core.js';

export const RESULT_MODES = Object.freeze(['off', 'always', 'random', 'manual']);
export const RESULT_ROLES = Object.freeze(['system', 'user', 'assistant']);

export const DEFAULT_RESULT_INSTRUCTIONS = Object.freeze({
    combat: 'Tell how the fight went: how it began, the moments that turned it, and how it ended. Pick the telling blows; do not list them all. Then what comes after it: wounds, breath, words, and what it changed between those who were there.',
    levelup: 'The characters named above have grown from what they have been through. Show it only through the story itself, if it fits: a new steadiness, skill, confidence or ease in how they move and fight, and they or the others may notice it or reflect on how far they have come. Never mention levels, ranks, points, experience numbers or game mechanics, and never say they "levelled up". <<user>> may notice it too.',
    knives: DEFAULT_KNIVES_INSTRUCTION,
    activities: 'Tell how they spent that time: how it began, a moment or two that stood out, and how it ended, with what they made, learned or went through. If the report says how long it took, that much story time has passed: move the hour, the light and the date on to match.',
    spark: 'This is news from their phones, and true in the story now. Keep to the place and the time. A date that is agreed has not begun: do not skip ahead to it. Until the story gets there, those who know may think of it, get ready for it or bring it up, and when the time comes it happens as agreed, unless <<user>> decides otherwise. A date that is off does not happen. Nobody else knows unless they were told.',
    games: 'Tell how the game went: how they sat down to it, a moment or two that stood out, and who won. Use what was said at the table. Then how they take it.',
});

/**
 * What goes around the report of something the player played themselves: a fight, a game, an activity, a mission. Without it
 * the story model reads its own last message, sees that nothing had begun, and has it happen again or only talks about it.
 * So it is told who decides what: the engine settles it, the story tells it. Always sent; the instruction is only about how to tell it.
 */
export const PLAYED_BEFORE = `[Played out by <<user>>]
Fights, games, activities and missions in this story are played by <<user>> in a separate game engine, outside this chat. The engine decides what happens. Your part is to turn its result into the story.
<<user>> chose to play the one below, and it is finished. It happened after the last message, so nothing in the chat shows it yet. That is expected: the report is what happened, even where the chat had not come to it, or was heading somewhere else.`;
export const PLAYED_AFTER = `Write it into this reply as something that happens now, in scene, starting from where the last message left everybody. Do not ask whether to begin, do not set it up for later, and do not have it happen a second time. Keep to the report: who took part, who won, who was hurt, how it ended. You may add how it looked, sounded and felt, but nothing that changes the outcome. If <<user>>'s newest message already speaks of it as over, tell it briefly and go on from there. If the story has already told this very thing earlier, it is a memory now: let it come up again instead.
Never mention the engine, the report, rounds, percentages, scores or any other game words.`;
/** For news that nobody has to act out: something found, a rumor, a fight of long ago. */
export const TOLD_AFTER = 'This is true in the story now. Let it come up where it fits, in the story\'s own words, without game words.';
const PLAYED = /^\[(Combat|Game|Activity) report\b/m;
/** Orders for the reply itself bring their own directions. */
const ORDERS = /^\[Mission orders\].*$/gm;

export const RESULT_DEFAULTS = Object.freeze({
    mode: 'off',            // 'off' | 'always' | 'random' | 'manual'
    chance: 100,            // random mode: percent of replies that carry the waiting result. 100 = the next reply
    cooldown: 0,            // random mode: at least this many replies between two times (not used at 100%)
    depth: 0,               // how far back in the chat the block sits (0: with the latest message)
    role: 'system',
    order: 510,             // injection order in SillyTavern's prompt list (same-depth blocks go by it)
    inList: true,           // placed through the prompt list (Chat Completion), so it can be moved there
    notify: false,          // a small notice when it happens (the block itself is never shown)
    instruction: '',        // empty: the default for the module
});

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };

/** The settings, repaired: unknown values fall back to the defaults. */
export function normalizeResultInjection(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const d = RESULT_DEFAULTS;
    return {
        mode: RESULT_MODES.includes(r.mode) ? r.mode : d.mode,
        chance: clamp(r.chance, 0, 100, d.chance),
        cooldown: clamp(r.cooldown, 0, 50, d.cooldown),
        depth: clamp(r.depth, 0, 20, d.depth),
        role: RESULT_ROLES.includes(r.role) ? r.role : d.role,
        order: clamp(r.order, 0, 1000, d.order),
        inList: r.inList === undefined ? d.inList : Boolean(r.inList),
        notify: Boolean(r.notify),
        instruction: typeof r.instruction === 'string' ? r.instruction.slice(0, 800) : d.instruction,
    };
}

/** A report with another length of story time in it: the line about it is changed, put in or (at 0) taken out. */
export function withTime(report, said) {
    const lines = String(report ?? '').split('\n').filter(l => !/^About .+ of story time passed\.$/.test(l));
    if (said) lines.splice(1, 0, `About ${said} of story time passed.`);
    return lines.join('\n');
}

/** The most characters a waiting report may have: a fight of some twenty rounds. */
export const MAX_REPORT = 24000;

/** A report that is too long loses lines from its middle, never its beginning (who and how it ended) or its end, and says so. */
export function fitReport(text, max = MAX_REPORT) {
    if (text.length <= max) return text;
    const gap = '\n(Some of the middle is left out here.)\n';
    const room = max - gap.length;
    const head = text.slice(0, Math.ceil(room / 2));
    const tail = text.slice(-Math.floor(room / 2));
    const [h, t] = [head.lastIndexOf('\n'), tail.indexOf('\n')];
    return `${h > 0 ? head.slice(0, h) : head}${gap}${t >= 0 && t < tail.length - 1 ? tail.slice(t + 1) : tail}`;
}

/** What waits for delivery: the report, or null. */
export function normalizePending(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const text = String(raw.text ?? '').trim();
    if (!text) return null;
    return { text: fitReport(text), at: Number.isFinite(Number(raw.at)) ? Number(raw.at) : 0 };
}

/**
 * Whether this reply carries the waiting result.
 * @param {object} p
 * @param {object} p.cfg normalized settings
 * @param {{ text: string } | null} p.pending the report waiting, if any
 * @param {boolean} [p.armed] the player has asked for it this time
 * @param {number} [p.since] replies since it last went (random mode's cooldown)
 * @param {() => number} [p.rng]
 * @returns {{ fire: boolean, reason: string }}
 */
export function chooseResult({ cfg, pending, armed = false, since = Infinity, rng = Math.random }) {
    const c = normalizeResultInjection(cfg);
    if (!pending || !pending.text) return { fire: false, reason: c.mode === 'off' && !armed ? 'off' : 'no result is waiting' };
    // Asked for with a button: it goes with the next reply in every mode, even off (on the default placement).
    if (armed) return { fire: true, reason: 'asked for' };
    if (c.mode === 'off') return { fire: false, reason: 'off' };
    if (c.mode === 'manual') return { fire: false, reason: 'not asked for' };
    if (c.mode === 'always') return { fire: true, reason: 'always' };
    // random
    if (c.chance < 100 && since < c.cooldown) return { fire: false, reason: 'cooling down' };
    if (!(rng() * 100 < c.chance)) return { fire: false, reason: 'not this time' };
    return { fire: true, reason: 'random' };
}

/** The block that goes to the story model: what the report is, the report, and how to tell it (with <<user>>). */
export function resultBlockText({ id, report, user = 'the player', instruction = '' }) {
    const body = String(report ?? '').trim();
    if (!body) return '';
    const how = String(instruction || '').trim() || DEFAULT_RESULT_INSTRUCTIONS[id] || '';
    const orders = body.match(ORDERS) || [];
    const rest = body.replace(ORDERS, '').trim();
    const parts = !['combat', 'games', 'activities'].includes(id) ? [body, how]
        : [...(!rest ? [] : PLAYED.test(rest) ? [PLAYED_BEFORE, rest, `[How to tell it]\n${how}\n${PLAYED_AFTER}`] : [rest, TOLD_AFTER]), ...orders];
    return parts.join(id === 'levelup' || id === 'knives' ? '\n' : '\n\n').replace(/<<user>>/gi, () => user).trim();
}

/**
 * Which result a history record goes out as when you send it from the history window (fork): a fight
 * as Combat, a game as Games, and a game an activity wrote (its event is the id of an activities talk
 * entry) as Activities, so each uses its own instruction and placement.
 * @param {{ event?: string, kind?: string }} record
 * @param {string[]} activityIds ids of this chat's activities talk entries
 */
export function historyResultId(record, activityIds = []) {
    if (record?.kind === 'combat') return 'combat';
    return record?.event && activityIds.includes(record.event) ? 'activities' : 'games';
}

/**
 * The report a history record sends to the story: the record as one sentence, then what its talk
 * entry kept as the result, when that says more. Pipes and macros are defused, as every report is.
 */
export function historyReportText(sentence, result = '', kind = 'Game') {
    const said = String(sentence ?? '').trim();
    // Headed as every report is, so the story is told it was played (PLAYED_BEFORE).
    const head = said ? `[${kind} report]\n${said}` : '';
    const tail = String(result ?? '').trim();
    const text = tail && !head.includes(tail) ? `${head} ${tail}` : head;
    return text.replace(/\|/g, '/').replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }');
}
