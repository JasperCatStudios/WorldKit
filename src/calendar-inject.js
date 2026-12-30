import { eventSource, event_types } from '../../../../events.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { forStory } from './who.js';
import { debugLog } from './constants.js';
import { sceneHeaderSettings } from './scene-header-inject.js';
import { readSceneHeader } from './scene-header.js';
import { getScene } from './scene-state.js';
import { calendarBlock, clockAt, clockFor, dayStart, lastIndex, liveMark, stampMine, stampOf } from './calendar-core.js';
import { calendarPromises } from './calendar-promises.js';
import { calendarOn, calendarSettings, calendarNear, calendarPeople, calendarPromptState, onCalendar } from './calendar-state.js';

/**
 * The calendar's block for the story model (fork): what time it is, how long a break was, and what is near. It goes where
 * the Scene Header instruction goes by default (right after the newest message) and is left out of background requests the
 * same way. It never touches the Scene Header instruction. While the calendar or its "Tell the story model" switch is off
 * the block is never placed, so the prompt is what it was. One exception: with a set time per message and a time header in the
 * replies the line with the time goes along in any case, because otherwise the story model counts minutes of its own there.
 */
const KEY = 'sillynpc_calendar';
let placed = false;

/** The words for the next reply, or ''. For a swipe or a regenerate, the reply that is written again does not count. */
export function calendarText(type = '') {
    if (!calendarOn()) return '';
    const { tell, play } = calendarSettings();
    const set = play.mode === 'message';
    if (!tell && !set) return '';
    const st = calendarPromptState();
    if (!st) return '';
    const { chat, meta } = st;
    const cfg = calendarSettings();
    const newest = lastIndex(chat);
    const again = (type === 'swipe' || type === 'regenerate') && newest >= 0 && !chat[newest].is_user;
    const upto = again ? lastIndex(chat, newest) : newest;
    const t = clockFor(chat, meta, cfg, upto);
    if (t === null) return '';
    const at = clockAt(chat, meta, upto);
    const owed = t - at;
    // With a set time per message: when your message took place, so the reply is told it comes later than that.
    const mine = chat[upto]?.is_user && owed > 0 ? at : null;
    const mark = again ? null : liveMark(chat, meta);
    const stamp = chat[upto]?.is_user ? stampOf(chat[upto]) : null;
    const away = (mark ? mark.away : stamp?.away) || null;
    const gone = away && away.choice !== 'ask' && t > away.from ? away : null;
    // The header is asked for when Scene Header is on, or when the replies carry one anyway (a preset asks for it).
    let header = false;
    try { header = sceneHeaderSettings().enabled; } catch { /* counts as off */ }
    let before = null;
    for (let i = upto, n = 0; i >= 0 && n < 6; i--) if (chat[i] && !chat[i].is_system && !chat[i].is_user) { n++; before ??= stampOf(chat[i]); if (!header && readSceneHeader(chat[i].mes)?.dateText) header = true; }
    // The time of the reply before: a reply on a later day than that one is told the day has changed.
    let last = null;
    for (let i = upto; i >= 0; i--) if (chat[i] && !chat[i].is_system && !chat[i].is_user) { last = clockAt(chat, meta, i); break; }
    if (!tell) return header ? calendarBlock(cfg, { t, mine, last, hold: meta?.hold === true, header, since: gone ? 0 : stamp?.d || owed }) : '';
    const near = calendarNear(t, gone ? gone.from : null);
    const names = Object.fromEntries(calendarPeople().map(p => [p.id, p.name]));
    // A promise whose day the break went past, or that runs out today (Cognition, when it is linked).
    const runsOut = calendarPromises().filter(x => x.at <= t && x.at >= dayStart(gone ? gone.from : t)).map(x => x.name.replace(/\.$/, ''));
    return calendarBlock(cfg, {
        runsOut, season: cfg.links.explore,
        t, mine, last, away: gone, hold: meta?.hold === true, header, since: gone ? 0 : stamp?.d || owed, place: getScene()?.place || '', near, names,
        // A festival is described once a story day; after that only its name goes along.
        long: !before || dayStart(before.t) !== dayStart(t),
    });
}

/**
 * Your own next message, written by the story model (Impersonate). Only with a set time per message, and only when your messages
 * carry a time header anyway: the time it will have once you send it, so its header does not run on by a few minutes instead.
 */
function ownText() {
    if (!calendarOn() || calendarSettings().play.mode !== 'message') return '';
    const st = calendarPromptState();
    const mine = st?.chat.findLast(m => m?.is_user && !m.is_system);
    if (!mine || !readSceneHeader(mine.mes)?.dateText) return '';
    const next = stampMine(st.chat, st.meta, calendarSettings(), st.chat.length, Date.now());
    return next ? calendarBlock(calendarSettings(), { t: next.t, hold: st.meta?.hold === true, header: true }) : '';
}

export function applyCalendarPrompt({ blank = false, type = '' } = {}) {
    try {
        const text = type === 'impersonate' ? ownText() : blank ? '' : calendarText(type);
        if (!text && !placed) return '';
        setExtensionPrompt(KEY, text ? forStory(text) : '', extension_prompt_types.IN_CHAT, calendarSettings().depth, false, extension_prompt_roles.SYSTEM);
        placed = true;
        return text;
    } catch (err) {
        debugLog('Calendar block not placed', err);
        try { if (placed) setExtensionPrompt(KEY, '', extension_prompt_types.IN_CHAT, 0); } catch { /* nothing to take away */ }
        return '';
    }
}

let running = null;
const onStart = (type) => {
    running = { type: String(type || ''), blank: type === 'quiet' || type === 'impersonate' };
    applyCalendarPrompt(running);
};
const onEnd = () => { running = { type: '', blank: false }; };

/** Listens only while the calendar is on, and takes the block away when it is switched off. */
function follow() {
    const on = calendarOn();
    if (on && !running) {
        running = { type: '', blank: false };
        eventSource.on(event_types.GENERATION_STARTED, onStart);
        eventSource.on(event_types.GENERATION_ENDED, onEnd);
    } else if (!on && running) {
        running = null;
        eventSource.removeListener(event_types.GENERATION_STARTED, onStart);
        eventSource.removeListener(event_types.GENERATION_ENDED, onEnd);
    }
    // Your message is written after GENERATION_STARTED, so its time and the break are put in once it is there.
    applyCalendarPrompt(running || { blank: true });
}
export function initCalendarPrompt() { onCalendar(follow); }
