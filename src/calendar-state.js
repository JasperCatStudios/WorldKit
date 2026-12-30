import { eventSource, event_types } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { getSettings, saveSettings } from './settings.js';
import { LOG_PREFIX, debugLog } from './constants.js';
import { sceneSettings, getScene, SCENE_CHANGED_EVENT } from './scene-state.js';
import { readSceneHeader } from './scene-header.js';
import { sceneNames } from './scene-cast.js';
import { cardNamed, keyOf } from './who.js';
import { playerRecord } from './ui-starter-sheet.js';
import { connectCalendar } from './calendar-link.js';
import {
    DAY, MINUTE, META_KEY, STAMP_KEY, dateText, normalizeCalendar, normalizeBirthday, normalizeEvents, clockAt, clockOf, lastIndex, liveMark, stampOf, noteBreak, chooseBreak,
    stampMine, stampReply, followHeader, headerParts, between, dayStart, inWorld, nearby, seasonOf, partsOf, skipFrom,
} from './calendar-core.js';

/**
 * The calendar, SillyTavern side (fork, Scene module): the clock of the open chat. Off by default, and off means off: no
 * listener, no question answered, nothing written and nothing sent. The rules are in calendar-core.js.
 *
 * Written while it is on: extra.worldkit_time on a message (its story time) and worldkit_calendar in the chat's own data
 * (a break, a date set by hand, held time, this chat's own events). The text of a message is never changed. Switching the
 * calendar off leaves both where they are, and nobody reads them.
 */

export const CALENDAR_CHANGED_EVENT = 'worldkit-calendar-changed';

let attached = false;
const listeners = new Set();
/** Called when the time, a break or the events change. Returns an unsubscribe. */
export function onCalendar(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** The saved settings, repaired in place (a reference taken earlier is still the live one). */
export function calendarSettings() {
    const s = sceneSettings();
    if (!s.calendar || typeof s.calendar !== 'object' || Array.isArray(s.calendar)) s.calendar = {};
    return Object.assign(s.calendar, normalizeCalendar(s.calendar));
}

export function calendarOn() {
    try { const s = sceneSettings(); return getSettings().enabled !== false && s.enabled && s.calendar?.enabled === true; } catch { return false; }
}

const guard = (what, fn) => (...args) => { try { return fn(...args); } catch (err) { console.warn(LOG_PREFIX, `Calendar: ${what} failed`, err); return undefined; } };

function here() {
    const ctx = getContext();
    return ctx?.chatId && Array.isArray(ctx.chat) && ctx.chatMetadata ? ctx : null;
}
/** This chat's calendar data, made when it is first written to. */
function meta(make = false) {
    const ctx = here();
    if (!ctx) return null;
    const had = ctx.chatMetadata[META_KEY];
    if (had && typeof had === 'object' && !Array.isArray(had)) return had;
    if (!make) return {};
    ctx.chatMetadata[META_KEY] = {};
    return ctx.chatMetadata[META_KEY];
}
const saveMeta = () => getContext()?.saveMetadataDebounced?.();

function changed({ quiet = false } = {}) {
    for (const fn of [...listeners]) guard('a listener', fn)();
    if (quiet || !calendarSettings().links.explore) return;
    // The weather, the maps and the sprites read the time through the scene.
    guard('telling the scene', () => { const scene = getScene(); if (scene) eventSource.emit(SCENE_CHANGED_EVENT, { before: scene, after: scene, changed: ['time'] }); })();
}

/* ---- reading ---------------------------------------------------------------------------------------------------- */

/** The story time of the open chat in story ms, or null while the calendar is off or the chat has no date. */
export function calendarNow() {
    const ctx = here();
    return ctx && calendarOn() ? clockAt(ctx.chat, meta()) : null;
}
export const calendarChatOpen = () => Boolean(here());
export const calendarHeld = () => meta()?.hold === true;

/** The world whose events count: the one the Scene matches places of, else the world of the place the story is in. */
export function calendarWorld() {
    const s = sceneSettings();
    if (s.matchWorld) return s.matchWorld;
    const id = getScene()?.location?.id;
    return (id && s.locations.find(e => e.id === id)?.world) || '';
}
/** The events that count here: this world's and this chat's own. */
export function calendarEvents() {
    return [...inWorld(calendarSettings().events, calendarWorld()), ...normalizeEvents(meta()?.events).map(e => ({ ...e, chat: true }))];
}
/** Everybody with a birthday: { id, name, birthday, color, image, category }. */
export function calendarPeople() {
    const me = playerRecord();
    const own = normalizeBirthday(me?.birthday);
    const player = own ? [{ id: 'player', name: getContext()?.name1 || 'You', birthday: own, color: me.color || '', image: me.imageUrl || '', category: '' }] : [];
    return player.concat((getSettings().characters || []).map((c) => {
        const birthday = c && c !== me ? normalizeBirthday(c.birthday) : null;
        return birthday ? { id: c.id, name: keyOf(c) || c.name, birthday, color: c.color || '', image: c.imageUrl || '', category: c.category || '' } : null;
    }).filter(Boolean));
}

/** Who is in the scene, by card id, and who matters to somebody who is (a tie between their cards, either way). */
export function scenePeople() {
    const names = new Set(sceneNames().map(n => String(n).toLowerCase()));
    const cards = getSettings().characters || [];
    const present = new Set(cards.filter(c => names.has(String(keyOf(c) || c.name).toLowerCase())).map(c => c.id));
    // You are always in your own scene.
    present.add('player');
    const near = new Set(present);
    for (const c of cards) for (const t of Array.isArray(c?.ties) ? c.ties : []) {
        const other = t?.to || (t?.name ? cardNamed(t.name)?.id : null);
        if (!other) continue;
        if (present.has(c.id)) near.add(other);
        if (present.has(other)) near.add(c.id);
    }
    return { present, near };
}

/** The break that the next reply is written after, or null: { away, t, how, sent }. sent: your message is already written. */
export function calendarBreak() {
    const ctx = here();
    if (!ctx || !calendarOn()) return null;
    const chat = ctx.chat; const m = meta();
    const mark = liveMark(chat, m);
    if (mark?.away) return { away: mark.away, t: mark.t, how: '', sent: false };
    const last = lastIndex(chat);
    const at = chat[last]?.is_user ? last : lastIndex(chat, last);
    const s = chat[at]?.is_user ? stampOf(chat[at]) : null;
    if (!s?.away) return null;
    const how = at !== last ? stampOf(chat[last])?.why || '' : '';
    return { away: s.away, t: clockAt(chat, m) ?? s.t, how: how === 'stayed' ? 'stayed' : '', sent: true };
}
const breakKey = (b) => (b ? `${b.away.from}|${b.away.real}|${b.how}` : '');
export const breakShown = () => { const b = calendarBreak(); return b && meta()?.shut !== breakKey(b) ? b : null; };
export function shutBreak() { const b = calendarBreak(); if (!b) return; meta(true).shut = breakKey(b); saveMeta(); changed({ quiet: true }); }

/** A header the calendar did not follow because it is more than a year ahead, or null. */
export function calendarFar() {
    const ctx = here(); if (!ctx || !calendarOn()) return null;
    const s = stampOf(ctx.chat[lastIndex(ctx.chat)]);
    return s?.why === 'far' && !liveMark(ctx.chat, meta()) ? s.said : null;
}

/* ---- writing ---------------------------------------------------------------------------------------------------- */

const setMark = (mark) => { const m = meta(true); if (m) { m.mark = mark; saveMeta(); } };
function setStamp(message, stamp) {
    if (!message || !stamp) return;
    if (!message.extra || typeof message.extra !== 'object') message.extra = {};
    message.extra[STAMP_KEY] = stamp;
}
/** A mark at or after a message that is only being written now belongs to something that is gone. */
function dropMark(i) { const m = meta(); if (m?.mark && m.mark.i >= i) { delete m.mark; saveMeta(); } }

/** You set the date: it counts from here on. */
export function setCalendarDate(t) {
    const ctx = here();
    if (!ctx || !Number.isFinite(t)) return false;
    setMark({ i: lastIndex(ctx.chat), t, why: 'set', seen: Date.now() });
    changed();
    return true;
}
export function holdTime(on) { const m = meta(true); if (!m) return; if (on) m.hold = true; else { delete m.hold; if (calendarNow() !== null) seenNow(); } saveMeta(); changed({ quiet: true }); }
/** The break that is running ends here without adding anything (time was held, or breaks were just switched on). */
function seenNow() {
    const ctx = here(); const t = calendarNow();
    if (!ctx || t === null) return;
    const mark = liveMark(ctx.chat, meta());
    setMark(mark ? { ...mark, seen: Date.now() } : { i: lastIndex(ctx.chat), t, why: 'seen', seen: Date.now() });
}
/** Breaks count from the moment they are switched on, not from the last message of months ago. */
export const startBreaks = guard('starting breaks', () => { if (calendarOn()) seenNow(); });

/** Changes what the break did: 'pass', 'morning', 'none', or a story time of your own; and what is told about it. */
export function chooseCalendarBreak(choice, extra) {
    const ctx = here(); const b = calendarBreak();
    if (!ctx || !b) return;
    const cfg = calendarSettings(); const chat = ctx.chat;
    const mark = liveMark(chat, meta());
    if (mark?.away) setMark(chooseBreak(mark, cfg, choice, extra));
    else {
        const last = lastIndex(chat); const at = chat[last]?.is_user ? last : lastIndex(chat, last);
        const next = chooseBreak(stampOf(chat[at]), cfg, choice, extra);
        setStamp(chat[at], next);
        // The reply is there already: the clock follows the choice now, and a swipe writes it anew in that time.
        if (at !== last) setStamp(chat[last], { t: next.t, d: 0, why: 'chosen' });
        void ctx.saveChat?.();
    }
    changed();
}
/** What is told about the break (together, apart, a line of your own), without a redraw while you type. */
export function tellCalendarBreak(extra) {
    const ctx = here(); if (!ctx) return;
    const mark = liveMark(ctx.chat, meta());
    const keep = (entry) => ({ ...chooseBreak(entry, calendarSettings(), entry.t, extra), t: entry.t, away: { ...chooseBreak(entry, calendarSettings(), entry.t, extra).away, choice: entry.away.choice } });
    if (mark?.away) { setMark(keep(mark)); return; }
    const last = lastIndex(ctx.chat); const at = ctx.chat[last]?.is_user ? last : lastIndex(ctx.chat, last);
    const s = stampOf(ctx.chat[at]);
    if (s?.away) { setStamp(ctx.chat[at], keep(s)); ctx.saveMetadataDebounced?.(); }
}
/** The settings changed while a break is on the screen: an automatic one is worked out again. */
export const refreshBreak = guard('the break', () => { const ctx = here(); const mark = ctx && liveMark(ctx.chat, meta()); if (mark?.away?.choice === 'auto') { setMark({ ...chooseBreak(mark, calendarSettings(), 'pass'), away: mark.away }); } changed(); });

/** Events. `chat`: only in this chat. */
export function saveCalendarEvent(event, { chat = false } = {}) {
    const [clean] = normalizeEvents([event]);
    if (!clean) return null;
    removeCalendarEvent(clean.id, { quiet: true });
    if (chat && here()) { const m = meta(true); m.events = [...normalizeEvents(m.events), clean]; saveMeta(); }
    else { const s = calendarSettings(); s.events = [...s.events, clean]; saveSettings(); }
    changed({ quiet: true });
    return clean;
}
export function removeCalendarEvent(id, { quiet = false } = {}) {
    const s = calendarSettings();
    if (s.events.some(e => e.id === id)) { s.events = s.events.filter(e => e.id !== id); saveSettings(); }
    const m = meta();
    if (Array.isArray(m?.events) && m.events.some(e => e.id === id)) { m.events = m.events.filter(e => e.id !== id); saveMeta(); }
    if (!quiet) changed({ quiet: true });
}
export const newEventId = () => `event-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---- following the chat ----------------------------------------------------------------------------------------- */

const headOf = (message) => readSceneHeader(message?.mes);

/** Messages without a time (written while the calendar was off, or another swipe of a branch) get one from the ones before. */
function catchUp() {
    const ctx = here(); if (!ctx) return;
    const chat = ctx.chat; const m = meta();
    const last = lastIndex(chat);
    if (last < 0) return;
    if (clockAt(chat, m) === null) {
        // The first time in this chat: the newest header with a date is where the story stands.
        for (let i = last; i >= 0; i--) {
            const h = chat[i]?.is_system ? null : headerParts(headOf(chat[i]));
            if (h?.day === null || !h) continue;
            // Seen now: a break counts from when the calendar began, not from a message of last spring.
            setMark({ i: last, t: h.day + (h.minutes ?? 8 * 60) * MINUTE, why: 'start', seen: Date.now() });
            return;
        }
        return;
    }
    let from = last;
    while (from >= 0 && !stampOf(chat[from]) && !(m.mark && m.mark.i === from)) from--;
    if (from === last || from < 0) return;
    const still = { ...calendarSettings(), play: { mode: 'off', rate: 1 } };
    for (let i = from + 1; i <= last; i++) {
        if (!chat[i] || chat[i].is_system) continue;
        setStamp(chat[i], chat[i].is_user ? stampMine(chat, m, still, i, Date.parse(chat[i].send_date) || Date.now()) : stampReply(chat, m, i, headOf(chat[i])));
    }
}

const look = guard('looking for a break', () => {
    if (!calendarOn()) return;
    const ctx = here(); if (!ctx) return;
    catchUp();
    const mark = noteBreak(ctx.chat, meta(), calendarSettings(), Date.now());
    if (mark) { setMark(mark); debugLog('Calendar: a break', mark); }
    changed();
});

const onSent = guard('your message', (id) => {
    const ctx = here(); const i = Number(id); const message = ctx?.chat[i];
    if (!message?.is_user) return;
    const before = ctx.chat.slice(0, i); const cfg = calendarSettings(); const now = Date.now();
    const mark = noteBreak(before, meta(), cfg, now);
    if (mark) setMark(mark);
    const stamp = stampMine(ctx.chat, meta(), cfg, i, now);
    // A header of your own that is later is followed like one of the story's.
    const own = stamp && followHeader(stamp.t, headOf(message), { hold: meta()?.hold === true, skip: skipFrom(cfg) });
    if (own?.how === 'later') { stamp.d += own.t - stamp.t; stamp.t = own.t; }
    dropMark(i);
    setStamp(message, stamp);
    changed();
});
const onReply = guard('a reply', (id, type) => {
    const ctx = here(); const i = Number(id); const message = ctx?.chat[i];
    if (!message || message.is_user || message.is_system || !message.mes) return;
    if (type !== 'swipe' && type !== 'regenerate' && type !== 'continue' && type !== 'append' && type !== 'first_message') dropMark(i);
    const m = meta();
    if (clockAt(ctx.chat, m) === null) catchUp();
    else setStamp(message, stampReply(ctx.chat, m, i, headOf(message), calendarSettings()));
    changed();
});
/** A swipe or an edit of the newest reply: its time is worked out again from the message before it. */
const onRewrite = guard('a changed reply', (id) => {
    const ctx = here(); const i = Number(id); const message = ctx?.chat[i];
    // Another greeting at the start of a chat: the story starts when that one says.
    if (message && i === lastIndex(ctx.chat) && meta()?.mark?.why === 'start' && clockAt(ctx.chat, meta(), lastIndex(ctx.chat, i)) === null) { dropMark(i); catchUp(); }
    else if (message && i === lastIndex(ctx.chat) && !message.is_user && message.mes && clockAt(ctx.chat, meta(), lastIndex(ctx.chat, i)) !== null) setStamp(message, stampReply(ctx.chat, meta(), i, headOf(message), calendarSettings()));
    changed();
});
let chatTimer = 0;
const onChat = () => { clearTimeout(chatTimer); chatTimer = setTimeout(look, 300); changed({ quiet: true }); };
const onBack = () => { if (document.visibilityState !== 'hidden') look(); };

const HANDLERS = [
    [event_types.MESSAGE_SENT, onSent], [event_types.MESSAGE_RECEIVED, onReply], [event_types.MESSAGE_SWIPED, onRewrite],
    [event_types.MESSAGE_EDITED, onRewrite], [event_types.MESSAGE_UPDATED, onRewrite], [event_types.MESSAGE_DELETED, guard('a deleted message', () => changed())],
    [event_types.CHAT_CHANGED, onChat],
];

/* ---- what the other modules may ask ------------------------------------------------------------------------------ */

const linked = (link) => calendarOn() && calendarSettings().links[link] === true;

const answers = {
    clock(link, chat) {
        if (!linked(link)) return null;
        const ctx = here();
        if (!ctx || (chat && chat !== ctx.chat)) return null;
        const t = clockAt(ctx.chat, meta());
        return t === null ? null : clockOf(t);
    },
    dateOf(link, message) {
        if (!linked(link)) return null;
        const s = stampOf(message);
        return s ? dateText(s.t) : null;
    },
    days(link) {
        const t = linked(link) ? calendarNow() : null;
        if (t === null) return null;
        const day = dayStart(t);
        const plain = (x) => ({ name: x.name, kind: x.kind, inDays: Math.round((x.at - day) / DAY), personId: x.person?.id || '', knows: x.person?.birthday.knows || 'all', who: x.person?.birthday.who || [], age: x.age ?? null, what: x.event?.what || '' });
        const all = between(calendarEvents(), calendarPeople(), day - 7 * DAY, day + 7 * DAY);
        return {
            today: all.filter(x => x.at <= day && x.end >= day).map(plain), soon: all.filter(x => x.at > day).map(plain),
            past: all.filter(x => x.end < day && x.event?.repeat !== 'week').map(plain), season: seasonOf(partsOf(t).month),
        };
    },
    seen(link, test) {
        const ctx = linked(link) ? here() : null; const t = ctx ? clockAt(ctx.chat, meta()) : null;
        if (t === null) return null;
        for (let i = lastIndex(ctx.chat); i >= 0; i--) {
            const m = ctx.chat[i]; const s = m && !m.is_system && !m.is_user ? stampOf(m) : null;
            if (s && test(m)) return Math.max(0, t - s.t);
        }
        return null;
    },
    add(link, minutes, realMs) {
        const ctx = here(); const n = Number(minutes);
        // Less than nothing: a length of time that was counted already is put right (a mission given another length).
        if (!linked(link) || !ctx || meta()?.hold || !n || (n < 0 && !liveMark(ctx.chat, meta())?.counted)) return null;
        const now = Date.now(); const cfg = calendarSettings();
        const broke = noteBreak(ctx.chat, meta(), cfg, now - Math.max(0, Number(realMs) || 0));
        if (broke) setMark(broke);
        const t = clockAt(ctx.chat, meta());
        if (t === null) return null;
        const mark = liveMark(ctx.chat, meta());
        // The real time it took is not counted on top: "seen" is now.
        setMark({ ...(mark || {}), i: lastIndex(ctx.chat), t: t + Math.round(n) * MINUTE, why: mark?.away ? 'away' : 'activity', seen: now, counted: true });
        changed();
        return true;
    },
};

/** What the next reply hears of the days around it (calendar-inject.js). */
export function calendarNear(t, from) {
    const { present, near } = scenePeople();
    return nearby(calendarEvents(), calendarPeople(), t, { from, near: (id) => near.has(id), present: (id) => present.has(id) });
}
export const calendarPromptState = () => { const ctx = here(); return ctx ? { chat: ctx.chat, meta: meta() } : null; };

/* ---- switching on and off ---------------------------------------------------------------------------------------- */

export function syncCalendar() {
    const on = calendarOn();
    if (on && !attached) {
        attached = true;
        for (const [name, fn] of HANDLERS) if (name) eventSource.on(name, fn);
        document.addEventListener('visibilitychange', onBack);
        window.addEventListener('focus', onBack);
        connectCalendar(answers);
        look();
    } else if (!on && attached) {
        attached = false;
        for (const [name, fn] of HANDLERS) if (name) eventSource.removeListener(name, fn);
        document.removeEventListener('visibilitychange', onBack);
        window.removeEventListener('focus', onBack);
        clearTimeout(chatTimer);
        connectCalendar(null);
        for (const fn of [...listeners]) guard('a listener', fn)();
        guard('telling the scene', () => { const scene = getScene(); if (scene) eventSource.emit(SCENE_CHANGED_EVENT, { before: scene, after: scene, changed: ['time'] }); })();
    } else if (on) changed();
}
export function setCalendarEnabled(on) {
    calendarSettings().enabled = Boolean(on);
    saveSettings();
    syncCalendar();
}
