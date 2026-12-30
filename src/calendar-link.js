/**
 * The one small door between the calendar and everybody else (fork). A module that can use the calendar asks here, and
 * gets null when the calendar or that module's link is off, when the chat has no date, or when the calendar failed.
 * Nothing here imports the calendar, so nobody needs it to start; the calendar puts its answers in when it is switched on
 * and takes them out when it is switched off.
 */
let answers = null;

/** @param {null|{ clock: Function, days: Function, gap?: Function, add: Function }} fns */
export function connectCalendar(fns) { answers = fns || null; }

const ask = (what, ...args) => {
    if (!answers) return null;
    try { return answers[what]?.(...args) ?? null; } catch (err) { console.warn('[Worldkit] The calendar failed and counts as off', err); return null; }
};

/** The story's clock (the shape of scene-header.js#parseSceneHeader) for 'phone', 'activities', 'cognition' or 'explore'. */
export const calendarClock = (link, chat) => ask('clock', link, chat);
/** The story date the calendar gave one message (its dateText, as a header writes it), or null when it has none or the link is off. */
export const calendarDateOf = (link, message) => ask('dateOf', link, message);
/** What is on today, soon, and was lately: { today, soon, past } lists of plain { name, kind, inDays, personId?, what? }. */
export const calendarDays = (link) => ask('days', link);
/** Story ms since the newest message of the chat that passes `test`, or null when none does. */
export const calendarSeen = (link, test) => ask('seen', link, test);
/** The activity took this many story minutes and this much real time. */
export const calendarAdd = (link, minutes, realMs = 0) => ask('add', link, minutes, realMs);
