/**
 * The calendar's rules (fork, Scene module): how real time becomes story time, what a break does, which header times are
 * followed, what happens on a day, and the words the story model gets. Pure: no DOM, no SillyTavern. The SillyTavern side
 * is calendar-state.js, the prompt calendar-inject.js, the drawing calendar-view.js.
 *
 * Story time is kept as milliseconds in UTC ("story ms"), so neither the device's time zone nor summer time can move it.
 * The older readers (scene-header.js) use local milliseconds; clockOf() translates.
 */

export const MINUTE = 60000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const MONTHS = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
export const WEEKDAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

const pad2 = (n) => String(n).padStart(2, '0');
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, lo, hi, d) => { const n = typeof v === 'string' && !v.trim() ? NaN : Number(v); return v !== null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const int = (v, lo, hi, d) => Math.round(num(v, lo, hi, d));

/* ---- dates ------------------------------------------------------------------------------------------------------ */

/** Story ms of a date. Years below 100 are meant as written. */
export function storyMs(year, month, day, hour = 0, minute = 0) {
    const d = new Date(Date.UTC(2000, month - 1, 1, hour, minute));
    d.setUTCFullYear(year, month - 1, day);
    return d.getTime();
}

/** @returns {{ year: number, month: number, day: number, hour: number, minute: number, weekday: number }} month 1 to 12 */
export function partsOf(t) {
    const d = new Date(t);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() };
}

export const dayStart = (t) => Math.floor(t / DAY) * DAY;
export const sameDay = (a, b) => dayStart(a) === dayStart(b);
export const daysIn = (year, month) => new Date(storyMs(year, month + 1, 0)).getUTCDate();

/** The furthest a story year can go either way: JavaScript's dates end a little after 275,000 years from 1970. */
export const MAX_YEAR = 200000;
const yearOk = (y) => Number.isInteger(y) && Math.abs(y) <= MAX_YEAR;

/**
 * A date as "YYYY-MM-DD", with the year as the story has it (850 is "0850", 12000 is "12000", 50 BC as year -49 is "-0049"),
 * or '' when there is no such day. What dateField and fromInputs hand each other.
 */
export function dateValue(year, month, day) {
    const [y, m, d] = [year, month, day].map(v => (typeof v === 'string' && !v.trim() ? NaN : Number(v)));
    if (!yearOk(y) || !Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(d) || d < 1 || d > daysIn(y, m)) return '';
    return `${y < 0 ? '-' : ''}${String(Math.abs(y)).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}
/** The year, month and day of such a date ("0850-03-30", "850-3-30"), or null when it is not one. */
export function dateParts(value) {
    const d = /^\s*(-?\d{1,6})-(\d{1,2})-(\d{1,2})\s*$/.exec(String(value ?? ''));
    if (!d) return null;
    const [year, month, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
    return dateValue(year, month, day) ? { year, month, day } : null;
}

/** Story ms of a date (dateValue's, or what an <input type="date"> holds) and a type="time", or null. Any story year. */
export function fromInputs(date, time = '08:00') {
    const d = dateParts(date);
    const h = /^(\d{1,2}):(\d{2})/.exec(String(time || '')) || [, 8, 0];
    if (!d || Number(h[1]) > 23 || Number(h[2]) > 59) return null;
    const t = storyMs(d.year, d.month, d.day, Number(h[1]), Number(h[2]));
    return Number.isFinite(t) ? t : null;
}
export function toInputs(t) {
    const p = partsOf(t);
    return { date: dateValue(p.year, p.month, p.day), time: `${pad2(p.hour)}:${pad2(p.minute)}` };
}

/** An hour and minute the way the scenes write them: 9:05 PM. */
export const clockText = (hour, minute) => `${hour % 12 || 12}:${pad2(minute)} ${hour < 12 ? 'AM' : 'PM'}`;
export function timeText(t) {
    const { hour, minute } = partsOf(t);
    return clockText(hour, minute);
}
export function dateText(t) {
    const p = partsOf(t);
    return `${WEEKDAYS[p.weekday]}, ${MONTHS[p.month - 1]} ${p.day}, ${p.year}`;
}
export const shortDate = (t) => { const p = partsOf(t); return `${MONTHS[p.month - 1]} ${p.day}`; };
export const fullText = (t) => `${dateText(t)}, ${timeText(t)}`;

/** The clock in the shape scene-header.js#parseSceneHeader answers with, so its readers need no change. */
export function clockOf(t) {
    const p = partsOf(t);
    const local = new Date(2000, p.month - 1, p.day, p.hour, p.minute);
    local.setFullYear(p.year);
    return {
        ms: local.getTime(), hour: p.hour, minute: p.minute, weekday: WEEKDAYS[p.weekday],
        dateText: `${WEEKDAYS[p.weekday]}, ${MONTHS[p.month - 1]} ${pad2(p.day)}, ${p.year}`,
        timeText: timeText(t).padStart(8, '0'),
    };
}

/** The date and time of a scene header (readSceneHeader's answer) as { day, minutes }, each null when it has none. */
export function headerParts(head) {
    if (!head) return null;
    const minutes = Number.isInteger(head.hour) ? head.hour * 60 + (head.minute || 0) : null;
    let day = null;
    const m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{1,4})\s*$/.exec(head.dateText || '');
    const month = m ? MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) + 1 : 0;
    if (month && Number(m[2]) >= 1 && Number(m[2]) <= daysIn(Number(m[3]), month)) day = storyMs(Number(m[3]), month, Number(m[2]));
    return day === null && minutes === null ? null : { day, minutes };
}

/**
 * A header's date, unless you put the calendar right after it was written: then the day you said (see calendar-redate.js).
 * Only a message the calendar itself dated on that wrong day goes along. One from before the calendar was on, or from another day
 * of the story, meant the date it has (a chat that was on the 20th long before, and is on the 30th now, keeps its 20th).
 * @param {string} dateText the date as the header has it
 * @param {object} message the message whose header it is
 * @param {{ was: number, now: string, at: number }[]} [days] worldkit_calendar.days of the chat
 */
export function rightDate(dateText, message, days) {
    const day = Array.isArray(days) && days.length ? headerParts({ dateText })?.day ?? null : null;
    if (day === null) return dateText;
    // A reply written after that (a new swipe too) means the date it has.
    const sent = realMs(message?.send_date);
    const stamp = message?.extra?.[STAMP_KEY];
    const dated = (was) => Number.isFinite(stamp?.t) && dayStart(stamp.t) === was;
    const fix = days.find(d => d.was === day && sent !== null && sent <= d.at && dated(d.was));
    return fix ? fix.now : dateText;
}

/** SillyTavern's send_date in real ms: a number, an ISO date, "June 19, 2023 2:20pm" or "2023-6-19 @14h 20m 33s 123ms". */
export function realMs(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const s = String(value ?? '').trim();
    if (!s) return null;
    if (/^\d{12,14}$/.test(s)) return Number(s);
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})\s*@?\s*(\d{1,2})h\s*(\d{1,2})m\s*(?:(\d{1,2})s)?/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    m = /^([A-Za-z]+) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2})\s*([ap]m)$/i.exec(s);
    if (m) {
        const month = MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase());
        if (month >= 0) return new Date(+m[3], month, +m[2], (+m[4] % 12) + (/pm/i.test(m[6]) ? 12 : 0), +m[5]).getTime();
    }
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A length of time in words: "10 minutes", "1 day and 8 hours", "4 weeks", "about 3 months". */
export function spanText(ms) {
    const min = Math.round(ms / MINUTE);
    if (min < 1) return 'no time';
    if (min < 60) return count(min, 'minute');
    if (min < 24 * 60) {
        const h = Math.floor(min / 60); const rest = min % 60;
        return h < 3 && rest ? `${count(h, 'hour')} and ${count(rest, 'minute')}` : count(Math.round(min / 60), 'hour');
    }
    const hours = Math.round(min / 60);
    const days = Math.floor(hours / 24); const rest = hours % 24;
    if (days < 14) return days < 3 && rest ? `${count(days, 'day')} and ${count(rest, 'hour')}` : count(Math.round(hours / 24), 'day');
    const whole = Math.round(hours / 24);
    if (whole % 7 === 0 && whole <= 84) return count(whole / 7, 'week');
    if (whole < 60) return count(whole, 'day');
    if (whole < 700) return `about ${count(Math.round(whole / 30.44), 'month')}`;
    return `about ${count(Math.round(whole / 365.25), 'year')}`;
}

/* ---- how fast time flows ---------------------------------------------------------------------------------------- */

/** While you are away: what one real week is in the story, as an amount and a unit. */
export const FLOW_UNITS = Object.freeze({ hours: HOUR, days: DAY, weeks: WEEK, months: 30 * DAY });
/** While you play: story minutes for one real minute. 0: the story model decides. */
export const PLAY_CHOICES = Object.freeze({
    off: { label: 'The model decides', rate: 0, text: 'The story model decides how long each scene takes. Your own time adds nothing.' },
    message: { label: 'Set time per message', rate: 0, text: '' },
    short: { label: 'Short', rate: 1, text: 'The story keeps pace with you. An evening of three hours is an evening there too.' },
    medium: { label: 'Medium', rate: 2, text: 'The story moves twice as fast. Play for three hours, and a morning has become an afternoon.' },
    long: { label: 'Long', rate: 4, text: 'The story moves four times as fast. Three hours of playing are half a day.' },
    custom: { label: 'My own', rate: null, text: '' },
});

/** With a speed, the most one message may add: a long think or a cup of tea is no half day in the story. */
export const PLAY_MOST = HOUR;

/**
 * With a set time per message: how much later than the clock a header may be before it counts as the scene skipping ahead.
 * Below that it is the story model adding minutes of its own, and the set time stands. 0: every later header is followed.
 */
export const skipFrom = (cfg) => (cfg?.play?.mode === 'message' ? Math.max(15, cfg.play.each) * MINUTE : 0);

export const flowRate = (flow) => (Number(flow?.n) * (FLOW_UNITS[flow?.unit] || WEEK)) / WEEK;
export const flowText = (flow) => {
    const unit = FLOW_UNITS[flow?.unit] ? flow.unit : 'weeks';
    return Number(flow?.n) === 1 ? `1 ${unit.slice(0, -1)}` : `${flow?.n} ${unit}`;
};

/** The presets that are always there. They set what a real week is; one you save also keeps your choice for playing. */
export const READY_PRESETS = Object.freeze([
    { id: 'slow', name: 'Slow', flow: { n: 1, unit: 'days' }, text: 'A week without you is a single day there.' },
    { id: 'short', name: 'Short', flow: { n: 1, unit: 'weeks' }, text: 'The same time passes there as here.' },
    { id: 'medium', name: 'Medium', flow: { n: 2, unit: 'weeks' }, text: 'Two weeks away are about a month.' },
    { id: 'long', name: 'Long', flow: { n: 4, unit: 'weeks' }, text: 'Two weeks away are about two months.' },
]);

const normFlow = (raw) => ({ n: Math.round(num(raw?.n, 0.1, 999, 1) * 100) / 100, unit: FLOW_UNITS[raw?.unit] ? raw.unit : 'weeks' });
const normPlay = (raw) => ({ mode: PLAY_CHOICES[raw?.mode] ? raw.mode : 'off', rate: num(raw?.rate, 0.1, 1440, 1), each: int(raw?.each, 1, 1440, 15) });

export const playRate = (play) => (play?.mode === 'custom' ? play.rate : PLAY_CHOICES[play?.mode]?.rate || 0);

/** The id of the preset the settings stand on now, or ''. */
export function presetNow(cfg) {
    const same = (p) => p.flow.n === cfg.away.flow.n && p.flow.unit === cfg.away.flow.unit;
    const mine = cfg.presets.find(p => same(p) && p.play.mode === cfg.play.mode && (p.play.mode !== 'custom' || p.play.rate === cfg.play.rate) && (p.play.mode !== 'message' || p.play.each === cfg.play.each));
    return mine?.id || READY_PRESETS.find(same)?.id || '';
}
/** Puts a preset into the settings (in place). Whether breaks count at all is not touched. */
export function usePreset(cfg, id) {
    const p = cfg.presets.find(x => x.id === id) || READY_PRESETS.find(x => x.id === id);
    if (!p) return false;
    cfg.away.flow = { ...p.flow };
    if (p.play) cfg.play = { ...p.play };
    return true;
}
/** Saves the settings of now under a name; the same name again replaces the old one. Returns its id, or ''. */
export function savePreset(cfg, name) {
    const label = text(name, 40);
    if (!label) return '';
    const old = cfg.presets.find(p => p.name.toLowerCase() === label.toLowerCase());
    let n = 1;
    while (cfg.presets.some(p => p.id === `mine-${n}`)) n++;
    const next = { id: old?.id || `mine-${n}`, name: label, flow: { ...cfg.away.flow }, play: { ...cfg.play } };
    if (old) Object.assign(old, next); else cfg.presets.push(next);
    return next.id;
}
export function removePreset(cfg, id) { cfg.presets = cfg.presets.filter(p => p.id !== id); }

/* ---- settings --------------------------------------------------------------------------------------------------- */

export const LINKS = Object.freeze(['phone', 'activities', 'cognition', 'explore']);

/** The words the story model gets. {{user}} is left for SillyTavern. */
export const DEFAULT_TEXTS = Object.freeze({
    free: 'Story time: {{now}}{{since}}. That is when the last message ended. Let time go on in this reply for as long as what happens in it takes: a few minutes for a talk, more for a meal or a walk, hours for travel or sleep. Never begin the reply earlier than {{now}}, and do not stay at {{now}} when the scene moves on.{{header}}',
    line: 'Story time: {{now}}{{since}}. Move further only if the scene does (travel, sleep).{{header}}',
    each: 'Story time: {{now}}.{{mine}} That time is counted already: this reply takes place at {{now}}, not at the time of the message before it. Add no minutes of your own. Go further only if the scene itself skips ahead (travel, sleep).{{header}}',
    hold: 'Story time: {{now}}. Time stands still in this scene: do not move it.{{header}}',
    short: 'Story time: {{now}}, {{span}} since the last message. Go on from there in the new time; do not tell what happened in between.{{header}}',
    day: 'TIME HAS PASSED. The last scene was {{then}}{{place}}. It is now {{now}}: {{span}} later.\n'
        + 'Begin with one sentence that says how the last scene ended and what time of day it is now. Then go on from {{user}}\'s newest message, in the present.\n'
        + 'Do not say what {{user}} did, felt or decided in that time.\n'
        + 'If that message plainly goes on in the same moment as before, stay in that moment instead{{stay}}.{{header}}',
    week: 'TIME HAS PASSED. The last scene was {{then}}{{place}}. It is now {{now}}: {{span}} later.\n'
        + 'Begin with two or three sentences: how the last scene ended, told as past, and what has changed for everyone since. Use only what follows from the story.\n'
        + 'Do not say what {{user}} did, felt or decided in that time. Then go on from {{user}}\'s newest message, in the present.\n'
        + 'If that message plainly goes on in the same moment as before, stay in that moment instead{{stay}}.{{header}}',
    long: 'TIME HAS PASSED. The last scene was {{then}}{{place}}. It is now {{now}}: {{span}} later.\n'
        + 'Write this reply in the new time:\n'
        + '- First let the last scene come to its natural end, in one or two sentences told as past. Do not leave it hanging, and do not play it out again.\n'
        + '- Then show in a few sentences what the time did: where everyone is now, what has healed, changed or been finished, and how it was between {{user}} and the others. Use only what follows from the story; invent no big event, death, romance or decision.\n'
        + '- Do not say what {{user}} did, felt or decided in that time. Leave room for them to tell it.\n'
        + '- Then go on from {{user}}\'s newest message, in the present.\n'
        + '- If that message plainly goes on in the same moment as before, stay in that moment instead{{stay}}.{{header}}',
});

/** Earlier words of ours that may still be saved as if they were your own: they are dropped, so the new ones are used. */
const OLD_TEXTS = Object.freeze({
    each: ['Story time: {{now}}{{since}}. That time is counted already, so this reply takes place at {{now}}, whatever time the messages before it show. Add no minutes of your own. Go further only if the scene itself skips ahead (travel, sleep).{{header}}'],
});

export const CALENDAR_DEFAULTS = Object.freeze({
    enabled: false,
    play: { mode: 'off', rate: 1, each: 15 },
    away: { on: false, flow: { n: 1, unit: 'weeks' }, ask: false, after: 30, maxDays: 92 },
    presets: [],
    tell: false,
    /** How many messages back the block goes in the story prompt; 0 is after the newest message. */
    depth: 0,
    links: { phone: false, activities: false, cognition: false, explore: false },
    texts: {},
    events: [],
    months: {},
});

/** The settings with every field in range. Events and presets that cannot be read are dropped. */
export function normalizeCalendar(raw) {
    const r = isObj(raw) ? raw : {};
    const away = isObj(r.away) ? r.away : {};
    const d = CALENDAR_DEFAULTS;
    const texts = {};
    for (const key of Object.keys(DEFAULT_TEXTS)) {
        const own = typeof r.texts?.[key] === 'string' ? r.texts[key].slice(0, 4000) : '';
        if (own.trim() && own !== DEFAULT_TEXTS[key] && !OLD_TEXTS[key]?.includes(own)) texts[key] = own;
    }
    const months = {};
    for (const [world, names] of Object.entries(isObj(r.months) ? r.months : {})) {
        if (Array.isArray(names) && names.some(n => text(n, 40))) months[world] = MONTHS.map((_, i) => text(names[i], 40));
    }
    const presets = [];
    for (const p of Array.isArray(r.presets) ? r.presets : []) {
        const name = text(p?.name, 40);
        if (!name || presets.some(x => x.id === p.id)) continue;
        presets.push({ id: text(p.id, 60) || `mine-${presets.length + 1}`, name, flow: normFlow(p.flow), play: normPlay(p.play) });
    }
    return {
        enabled: r.enabled === true,
        play: normPlay(r.play),
        away: {
            on: away.on === true, flow: normFlow(away.flow), ask: away.ask === true,
            after: int(away.after, 5, 1440, d.away.after), maxDays: int(away.maxDays, 1, 3660, d.away.maxDays),
        },
        presets,
        tell: r.tell === true,
        depth: Number.isInteger(r.depth) ? Math.max(0, Math.min(100, r.depth)) : 0,
        links: Object.fromEntries(LINKS.map(k => [k, r.links?.[k] === true])),
        texts,
        events: normalizeEvents(r.events),
        months,
    };
}

/* ---- the clock of a chat ---------------------------------------------------------------------------------------- */

/**
 * Each message keeps the story time it got, as extra.worldkit_time = { t, d, why, away? }: a branch goes on from the
 * message it branched at, and a deleted message takes its time with it. Between messages the chat's own data holds one
 * mark { i, t, why, seen, away? }: a break, a date set by hand, an activity. It counts while message i is the newest one.
 */
export const STAMP_KEY = 'worldkit_time';
export const META_KEY = 'worldkit_calendar';

const okTime = (t) => Number.isFinite(t) && Math.abs(t) < 8e15;
export const stampOf = (message) => { const s = message?.extra?.[STAMP_KEY]; return isObj(s) && okTime(s.t) ? s : null; };
export const markOf = (meta) => (isObj(meta?.mark) && okTime(meta.mark.t) && Number.isInteger(meta.mark.i) ? meta.mark : null);

/** The newest message of the chat that is not a system line, or -1. */
export function lastIndex(chat, before = Infinity) {
    for (let i = Math.min(chat?.length || 0, before) - 1; i >= 0; i--) if (chat[i] && !chat[i].is_system) return i;
    return -1;
}

/** The story time after message `upto` (the newest when left out), or null when this chat has no date yet. */
export function clockAt(chat, meta, upto = lastIndex(chat)) {
    const mark = markOf(meta);
    let first = null;
    for (let i = upto; i >= 0; i--) {
        const s = stampOf(chat[i]);
        if (s) { first = { i, t: s.t }; break; }
    }
    if (mark && mark.i <= upto && (!first || mark.i >= first.i)) return mark.t;
    return first ? first.t : null;
}

/** The mark that counts at the end of the chat, or null. */
export function liveMark(chat, meta) {
    const mark = markOf(meta);
    return mark && mark.i === lastIndex(chat) ? mark : null;
}

/** When you were last here, in real ms: the newest message, or the mark if that is later. */
export function lastSeen(chat, meta) {
    const i = lastIndex(chat);
    const sent = i >= 0 ? realMs(chat[i].send_date) : null;
    const mark = liveMark(chat, meta);
    const seen = mark ? Number(mark.seen) || null : null;
    return sent === null ? seen : seen === null ? sent : Math.max(sent, seen);
}

/** The longest real break a jump is worked out from is not limited, only the jump itself. */
export const jumpFor = (cfg, realGap) => Math.min(Math.round((realGap * flowRate(cfg.away.flow)) / MINUTE) * MINUTE, cfg.away.maxDays * DAY);
/** Eight in the morning that comes next after t. */
export function nextMorning(t) { const eight = dayStart(t) + 8 * HOUR; return eight > t ? eight : eight + DAY; }

/**
 * A break, noticed when you are back (the chat opens, the page is looked at again, or you write).
 * @returns {null|object} the new mark, or null when there is nothing to note
 */
export function noteBreak(chat, meta, cfg, now) {
    if (!cfg.enabled || !cfg.away.on || meta?.hold) return null;
    const t = clockAt(chat, meta);
    const seen = lastSeen(chat, meta);
    const i = lastIndex(chat);
    if (t === null || seen === null || i < 0) return null;
    const gap = now - seen;
    if (gap <= cfg.away.after * MINUTE) return null;
    const mark = liveMark(chat, meta);
    // A break inside a break (you looked in and left again) is one break. A date you set by hand starts anew.
    let old = mark?.away && mark.why === 'away' ? mark.away : null;
    // What was chosen for the earlier part stays; an automatic jump is worked out again from the whole break.
    const auto = !old || old.choice === 'auto' || old.choice === 'ask';
    // Asking first: an earlier part that was already answered keeps its answer, and only the new part is asked about.
    const answered = cfg.away.ask && old && !auto;
    const kept = answered ? old : null;
    if (answered) old = null;
    const real = gap + (old?.real || 0);
    const from = old ? old.from : t;
    const jump = cfg.away.ask ? 0 : auto ? jumpFor(cfg, real) : (t - from) + jumpFor(cfg, gap);
    const capped = cfg.away.maxDays * DAY;
    return { i, t: from + Math.min(jump, Math.max(capped, t - from)), why: 'away', seen: now, away: { from, real, choice: cfg.away.ask ? 'ask' : 'auto', bond: (old || kept)?.bond || '', note: (old || kept)?.note || '' } };
}

/** What each answer to a break would make of the clock. */
export function breakChoices(cfg, away) {
    return {
        pass: away.from + jumpFor(cfg, away.real),
        morning: nextMorning(away.from),
        none: away.from,
    };
}

/** Changes what a break did. choice: pass, morning, none or a story ms of your own. Works on a mark or on a stamp. */
export function chooseBreak(entry, cfg, choice, { bond, note } = {}) {
    if (!entry?.away) return entry;
    const own = typeof choice === 'number';
    const t = own ? Math.max(choice, entry.away.from) : breakChoices(cfg, entry.away)[choice];
    const away = { ...entry.away, choice: own ? 'own' : choice };
    if (bond !== undefined) away.bond = bond === 'together' || bond === 'apart' ? bond : '';
    if (note !== undefined) away.note = text(note, 300);
    return { ...entry, t: t ?? entry.t, away };
}

/** The stamp of a message you just wrote at index i. Null while the chat has no date. */
export function stampMine(chat, meta, cfg, i, now) {
    const before = chat.slice(0, i);
    const base = clockAt(before, meta);
    if (base === null) return null;
    if (meta?.hold) return { t: base, d: 0, why: 'hold' };
    const seen = lastSeen(before, meta);
    const mark = liveMark(before, meta);
    const stamp = { t: base, d: 0, why: 'play' };
    const since = seen === null ? 0 : now - seen;
    const limit = cfg.away.after * MINUTE;
    if (mark?.away) stamp.away = { ...mark.away };
    if (cfg.play.mode === 'message') {
        // Always the same, however long you took to write. A break that moved the clock is the time that passed.
        // Unless that is less than the set time: half an hour away at a slow flow is only a few minutes.
        const passed = stamp.away ? Math.max(0, base - stamp.away.from) : 0;
        const picked = passed > 0 && (stamp.away.choice === 'own' || stamp.away.choice === 'morning');
        stamp.d = picked ? 0 : Math.max(0, cfg.play.each * MINUTE - passed);
        stamp.t += stamp.d;
    } else if (since > 0 && since <= limit) {
        // The time the reply before took to arrive counts as playing too. Swiping again hours later does not.
        const last = lastIndex(before);
        const mine = mark ? -1 : lastIndex(before, last);
        const wait = mine >= 0 && !before[last].is_user && before[mine].is_user ? (realMs(before[last].send_date) ?? 0) - (realMs(before[mine].send_date) ?? Infinity) : 0;
        const real = since + (wait > 0 && wait <= limit ? wait : 0);
        stamp.d = Math.min(PLAY_MOST, Math.round((real * playRate(cfg.play)) / MINUTE) * MINUTE);
        stamp.t += stamp.d;
    }
    if (stamp.away) { stamp.why = 'away'; stamp.d = stamp.t - stamp.away.from; }
    return stamp;
}

/**
 * The story time the reply after message `upto` is written at. With a set time per message, every message takes that time: yours, and
 * the reply after it, so the reply comes that much later than your message and never at the same time. A message of yours that got no
 * time of its own (you sent it before the calendar was on, or before the chat had a date) happens on the date you set, and the reply
 * comes the set time after it. No time is added when a break moved the clock (the reply is the one in the new time), when the date was
 * set by hand after your message (the reply is at exactly that time), or while time is held.
 */
export function clockFor(chat, meta, cfg, upto = lastIndex(chat)) {
    const t = clockAt(chat, meta, upto);
    if (t === null || cfg?.play?.mode !== 'message' || meta?.hold || !chat[upto]?.is_user) return t;
    const mark = markOf(meta);
    const marked = mark?.i === upto;
    const stamp = stampOf(chat[upto]);
    // A date set by hand (or an activity) after your message counted: the reply is at exactly that time.
    if (stamp && marked && mark.why !== 'away' && mark.why !== 'seen') return t;
    if (!stamp && !marked) return t;
    const away = (marked && mark.away) || stamp?.away;
    return away && t > away.from ? t : t + cfg.play.each * MINUTE;
}

/** A year ahead is taken for a slip of the pen until you say otherwise. */
export const FAR = 366 * DAY;

/**
 * Which time a reply's header leads to.
 * @param {number} t the story time the reply was written at
 * @param {object|null} head readSceneHeader's answer
 * @param {{ from?: number|null, hold?: boolean, skip?: number }} [opts] from: where the last scene stood, for the one reply after a break;
 *   skip: a header that is later by no more than this is not followed (skipFrom)
 * @returns {{ t: number, how: 'none'|'same'|'later'|'earlier'|'stayed'|'set'|'far'|'hold', said?: number }}
 */
export function followHeader(t, head, { from = null, hold = false, skip = 0 } = {}) {
    const h = headerParts(head);
    if (!h) return { t, how: 'none' };
    const now = partsOf(t);
    const minuteNow = now.hour * 60 + now.minute;
    let said;
    if (h.day !== null) said = h.day + (h.minutes ?? minuteNow) * MINUTE;
    else {
        said = dayStart(t) + h.minutes * MINUTE;
        // Only a time of day: well before the time it was means the next day has come.
        if (said < t - 6 * HOUR) said += DAY;
    }
    if (hold) return { t, how: 'hold', said };
    if (Math.floor(said / MINUTE) === Math.floor(t / MINUTE)) return { t, how: 'same', said };
    if (said > t && said - t <= skip) return { t, how: 'set', said };
    if (said > t) return said - t > FAR ? { t, how: 'far', said } : { t: said, how: 'later', said };
    if (from !== null && said >= from - 5 * MINUTE) return { t: Math.max(said, from), how: 'stayed', said };
    return { t, how: 'earlier', said };
}

/** The stamp of the reply at index i, worked out again from the messages before it, so a swipe adds nothing twice. */
export function stampReply(chat, meta, i, head, cfg = null) {
    const prev = lastIndex(chat, i);
    const before = clockAt(chat, meta, prev);
    if (before === null) return null;
    const base = clockFor(chat, meta, cfg, prev);
    const asked = prev >= 0 ? stampOf(chat[prev]) : null;
    const from = chat[prev]?.is_user && asked?.away && asked.t > asked.away.from ? asked.away.from : null;
    const r = followHeader(base, head, { from, hold: meta?.hold === true, skip: skipFrom(cfg) });
    const stamp = { t: r.t, d: r.t - before, why: r.how };
    if (r.how === 'far') stamp.said = r.said;
    return stamp;
}

/* ---- birthdays, holidays, events -------------------------------------------------------------------------------- */

export const EVENT_KINDS = Object.freeze({ holiday: 'Holiday', festival: 'Festival', own: 'Event' });
export const REPEATS = Object.freeze({ year: 'Every year', week: 'Every week', once: 'Once' });

/** The equinoxes that Japan keeps as holidays, by the usual formula for 1980 to 2099. */
function equinox(year, spring) {
    const y = year - 1980;
    if (year < 1980 || year > 2099) return spring ? 20 : 23;
    return Math.floor((spring ? 20.8431 : 23.2488) + 0.242194 * y - Math.floor(y / 4));
}

export function normalizeEvent(raw, fallbackId = '') {
    if (!isObj(raw)) return null;
    const name = text(raw.name, 120);
    if (!name) return null;
    const repeat = REPEATS[raw.repeat] ? raw.repeat : 'year';
    const out = {
        id: text(raw.id, 80) || fallbackId, name, kind: EVENT_KINDS[raw.kind] ? raw.kind : 'own', repeat,
        world: text(raw.world, 80), days: int(raw.days, 1, 60, 1), what: text(raw.what, 600),
        placeId: text(raw.placeId, 80), faction: text(raw.faction, 80), sure: raw.sure !== false,
    };
    if (repeat === 'week') { out.weekday = int(raw.weekday, 0, 6, 1); return out; }
    out.month = int(raw.month, 1, 12, 1);
    out.day = int(raw.day, 1, daysIn(2000, out.month), 1);
    if (repeat === 'once') { const y = Number(raw.year); if (!Number.isFinite(y) || raw.year === null || raw.year === '') return null; out.year = Math.round(y); out.day = Math.min(out.day, daysIn(out.year, out.month)); }
    if (repeat === 'year' && isObj(raw.rule)) {
        const r = raw.rule;
        if (r.equinox === 'spring' || r.equinox === 'autumn') out.rule = { equinox: r.equinox };
        else if (Number.isInteger(r.nth) && r.nth >= 1 && r.nth <= 5 && Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6) out.rule = { nth: r.nth, weekday: r.weekday };
    }
    const from = Number(raw.since); if (repeat === 'year' && raw.since && Number.isInteger(from)) out.since = from;
    if (text(raw.from, 80)) out.from = text(raw.from, 80);
    return out;
}
export function normalizeEvents(list) {
    const out = []; const seen = new Set();
    for (const raw of Array.isArray(list) ? list : []) {
        let id = text(raw?.id, 80); let n = 1;
        while (!id || seen.has(id)) id = `event-${out.length + n++}`;
        const e = normalizeEvent({ ...raw, id });
        if (e) { seen.add(e.id); out.push(e); }
    }
    return out;
}

/** A birthday on a character: { month, day, year|null, knows: 'all'|'some'|'none', who: [card ids] }, or null. */
export function normalizeBirthday(raw) {
    if (!isObj(raw)) return null;
    const month = Number(raw.month); const day = Number(raw.day);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > daysIn(2000, month)) return null;
    const year = raw.year === null || raw.year === undefined || raw.year === '' ? null : Number(raw.year);
    const knows = raw.knows === 'some' || raw.knows === 'none' ? raw.knows : 'all';
    return {
        month, day, year: Number.isInteger(year) ? year : null, knows,
        who: knows === 'some' && Array.isArray(raw.who) ? [...new Set(raw.who.filter(x => typeof x === 'string' && x))] : [],
    };
}

/** The first day of an event in a year, in story ms, or null when it does not happen then. */
function startIn(e, year) {
    if (e.repeat === 'once' && e.year !== year) return null;
    if (e.since && year < e.since) return null;
    if (e.rule?.equinox) return storyMs(year, e.month, equinox(year, e.rule.equinox === 'spring'));
    if (e.rule?.nth) {
        const first = partsOf(storyMs(year, e.month, 1)).weekday;
        const day = 1 + ((e.rule.weekday - first + 7) % 7) + (e.rule.nth - 1) * 7;
        return day <= daysIn(year, e.month) ? storyMs(year, e.month, day) : null;
    }
    // February 29 is kept on the 28th in the years without one.
    return storyMs(year, e.month, Math.min(e.day, daysIn(year, e.month)));
}

/**
 * What is on between two days (both included), in order.
 * @param {object[]} events normalized events
 * @param {{ id: string, name: string, birthday: object }[]} people
 * @returns {{ at: number, end: number, kind: string, name: string, event?: object, person?: object, age?: number|null }[]}
 */
export function between(events, people, fromT, toT) {
    const a = dayStart(fromT); const b = dayStart(toT);
    if (b < a) return [];
    const out = [];
    const y1 = partsOf(a).year - 1; const y2 = partsOf(b).year;
    for (const e of events) {
        if (e.repeat === 'week') {
            for (let d = a - 6 * DAY + ((e.weekday - partsOf(a - 6 * DAY).weekday + 7) % 7) * DAY; d <= b; d += WEEK) {
                const end = d + (Math.min(e.days, 7) - 1) * DAY;
                if (end >= a) out.push({ at: d, end, kind: e.kind, name: e.name, event: e });
            }
            continue;
        }
        for (let y = y1; y <= y2; y++) {
            const at = startIn(e, y);
            if (at === null) continue;
            const end = at + (e.days - 1) * DAY;
            if (end >= a && at <= b) out.push({ at, end, kind: e.kind, name: e.name, event: e });
        }
    }
    for (const p of people) {
        const bday = p.birthday;
        if (!bday) continue;
        for (let y = y1 + 1; y <= y2; y++) {
            const at = storyMs(y, bday.month, Math.min(bday.day, daysIn(y, bday.month)));
            if (at < a || at > b || (bday.year !== null && y < bday.year)) continue;
            out.push({ at, end: at, kind: 'birthday', name: `${p.name}'s birthday`, person: p, age: bday.year === null ? null : y - bday.year });
        }
    }
    const rank = { birthday: 0, festival: 1, holiday: 2, own: 3 };
    return out.sort((x, y) => x.at - y.at || rank[x.kind] - rank[y.kind] || x.name.localeCompare(y.name));
}
export const onDay = (events, people, t) => between(events, people, t, t);

/** Only what belongs to a world (or to none). An empty world shows everything. */
export const inWorld = (events, world) => (world ? events.filter(e => !e.world || e.world.toLowerCase() === String(world).toLowerCase()) : events);

/**
 * What the story model should hear of: today, the next three days, and what a break went past. At most `max` things.
 * @param {(id: string) => boolean} near whether a person is in the scene or matters to somebody who is
 */
export function nearby(events, people, t, { from = null, days = 3, max = 3, near = () => true, present = null } = {}) {
    const day = dayStart(t);
    const fit = (x) => {
        if (x.kind !== 'birthday') return true;
        const b = x.person.birthday;
        if (b.knows === 'none' || !near(x.person.id)) return false;
        return b.knows !== 'some' || !present || b.who.some(id => present(id));
    };
    const today = onDay(events, people, t).filter(fit);
    const soon = between(events, people, day + DAY, day + days * DAY).filter(x => fit(x) && x.at > day);
    // Weekly things are not "missed": they come again. A long break is not a list of a year either.
    const missed = from !== null && day - dayStart(from) > DAY
        ? between(events, people, Math.max(dayStart(from) + DAY, day - 366 * DAY), day - DAY).filter(x => fit(x) && x.event?.repeat !== 'week' && x.at > dayStart(from) && x.end < day) : [];
    const score = (x) => (x.kind === 'birthday' ? 0 : x.kind === 'festival' ? 1 : x.kind === 'own' ? 1 : 2);
    const best = (list) => [...list].sort((a, b) => score(a) - score(b) || b.at - a.at);
    const out = { today: [], soon: [], missed: [] };
    let left = max;
    const take = (key, list) => { for (const x of list) if (left > 0) { out[key].push(x); left--; } };
    // A weekly market gives way to what a break went past.
    const weekly = (x) => x.event?.repeat === 'week';
    take('today', best(today.filter(x => !weekly(x))));
    take('missed', best(missed));
    take('today', today.filter(weekly));
    take('soon', soon);
    out.missed.sort((a, b) => a.at - b.at);
    return out;
}

/* ---- what the model is told ------------------------------------------------------------------------------------- */

/** Which of the texts fits the length of a jump. */
export const textFor = (jump) => (jump < 3 * HOUR ? 'short' : jump <= DAY ? 'day' : jump <= WEEK ? 'week' : 'long');

const eventWords = (x, { long = false, names = {} } = {}) => {
    const bits = [x.name];
    if (x.kind === 'birthday' && x.age !== null && x.age > 0) bits[0] += ` (turns ${x.age})`;
    if (x.kind === 'birthday' && x.person.birthday.knows === 'some') bits[0] += ` (only known to ${x.person.birthday.who.map(id => names[id]).filter(Boolean).join(', ') || 'a few'})`;
    if (long && x.event?.what) bits.push(x.event.what);
    return bits.join(': ');
};

/** The time of a message: only the time of day when it is the same day as `t`. */
const timeAgainst = (at, t) => (dayStart(at) === dayStart(t) ? timeText(at) : fullText(at));

/**
 * With a set time per message: that every message takes it, and when your message was, so the reply is plainly that much later.
 * s.mine: the story time of your message the reply answers, when the reply comes later than it.
 */
function mineText(cfg, s) {
    if (cfg.play?.mode !== 'message' || !cfg.play.each) return '';
    const step = spanText(cfg.play.each * MINUTE);
    if (!Number.isFinite(s.mine) || s.mine >= s.t) return ` Every message takes ${step} of story time.`;
    return ` Every message takes ${step} of story time: {{user}}'s message took place at ${timeAgainst(s.mine, s.t)}, so this reply comes ${spanText(s.t - s.mine)} after it.`;
}

/**
 * The block for the story model.
 * @param {{ t: number, since?: number, mine?: number, last?: number|null, away?: object|null, hold?: boolean, header?: boolean, place?: string,
 *   near?: { today: object[], soon: object[], missed: object[] }, long?: boolean, runsOut?: string[], names?: object }} s
 *   since: story ms since the last message; last: the story time of the reply before (a new day is said when this one is on a later day);
 *   long: today's festival may be described (once a story day)
 */
export function calendarBlock(cfg, s) {
    const jump = s.away ? s.t - s.away.from : 0;
    const mode = cfg.play?.mode;
    const key = s.hold ? 'hold' : jump > 0 ? textFor(jump) : mode === 'message' ? 'each' : mode === 'off' || !PLAY_CHOICES[mode] ? 'free' : 'line';
    const texts = { ...DEFAULT_TEXTS, ...cfg.texts };
    const stays = key === 'day' || key === 'week' || key === 'long';
    const fill = {
        now: fullText(s.t),
        then: s.away ? fullText(s.away.from) : '',
        span: spanText(jump),
        since: s.since >= MINUTE ? `, ${spanText(s.since)} since the last message` : '',
        place: s.place ? `, at ${s.place}` : '',
        stay: s.header && stays ? ' and keep the old date and time in the header' : '',
        header: !s.header ? '' : stays ? '\nWrite the new date and time in the scene header.' : key === 'free' ? ' Write the time this reply reaches in the scene header.' : ' Write this date and time in the scene header.',
        mine: mineText(cfg, s),
        step: cfg.play?.each ? spanText(cfg.play.each * MINUTE) : '',
    };
    let out = texts[key].replace(/\{\{(now|then|span|since|place|stay|header|mine|step)\}\}/g, (_, k) => fill[k]);
    // Past midnight the time moves on in the header, and the date stays behind: so the new day is said in words.
    if (s.header && !stays && key !== 'hold' && key !== 'free' && Number.isFinite(s.last) && dayStart(s.t) > dayStart(s.last)) {
        out = `${out.trim()}\nA new day has begun since the last reply: the date is now ${dateText(s.t)}. Write that date in the scene header, not the date of the day before.`;
    }
    if (s.away && jump > 0) {
        if (s.away.bond === 'together') out += '\nThey were together in that time.';
        if (s.away.bond === 'apart') out += '\n{{user}} was apart from the others in that time.';
        if (s.away.note) out += `\nIn that time: ${s.away.note}`;
    }
    const near = s.near || { today: [], soon: [], missed: [] };
    const opts = { long: s.long !== false, names: s.names || {} };
    const bits = [];
    if (near.missed.length) bits.push(`Missed meanwhile: ${near.missed.map(x => `${eventWords(x, { names: opts.names })} (${shortDate(x.at)})`).join('; ')}.`);
    if (near.today.length) bits.push(`Today: ${near.today.map(x => eventWords(x, opts)).join('; ').replace(/\.$/, '')}.`);
    if (near.soon.length) {
        const day = dayStart(s.t);
        bits.push(`Soon: ${near.soon.map(x => { const n = Math.round((x.at - day) / DAY); return `${eventWords(x, { names: opts.names })} ${n === 1 ? 'tomorrow' : `in ${n} days`}`; }).join('; ')}.`);
    }
    if (s.season) bits.push(`Season: ${seasonOf(partsOf(s.t).month)}.`);
    if (s.runsOut?.length) bits.push(`Runs out: ${s.runsOut.slice(0, 2).join('; ')}.`);
    return `[${out.trim()}${bits.length ? `\n${bits.join(' ')}` : ''}]`;
}

/** The season of a month, as the north has it. */
export const seasonOf = (month) => (month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn');

/** The weeks of a month as rows of seven days, for drawing. weekStart: 0 Sunday, 1 Monday. */
export function monthGrid(year, month, weekStart = 0) {
    const first = storyMs(year, month, 1);
    const lead = (partsOf(first).weekday - weekStart + 7) % 7;
    const weeks = Math.ceil((lead + daysIn(year, month)) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => { const t = first + (i - lead) * DAY; const p = partsOf(t); return { t, day: p.day, inside: p.month === month }; });
}
