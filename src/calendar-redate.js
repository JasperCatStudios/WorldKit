import { eventSource } from '../../../../events.js';
import { getContext } from '../../../../st-context.js';
import { DAY, META_KEY, clockOf, dayStart, headerParts, sameDay, stampOf } from './calendar-core.js';
import { changeCognition, cognitionStore } from './cognition.js';
import { listTalk } from './talk-store.js';
import { STORED_KINDS } from './talk-log.js';
import { correctTalk, VECTORS_CHANGED_EVENT } from './vectors.js';

/**
 * When you put the calendar right, what was recorded on the wrong day goes with it (fork): the fights, games, activities and Cognition
 * entries dated the day the calendar stood on until now. A step back by days is a correction, since a story does not run backwards.
 * Forward it may just as well be the next day, and far back an old memory being played, so there it is only offered.
 *
 * The replies keep the wrong date in their header, and Cognition reads it there, now or when a reply is read again or swiped back to. So
 * the day is also written down with the chat (worldkit_calendar.days, see calendar-core.js#rightDate).
 */

/** The furthest step back that is taken for a correction. */
const NEAR = 31 * DAY;
export const isCorrection = (from, to) => to < from && from - to <= NEAR;

/** Cognition's lists whose entries have a story date. */
const DATED = ['memories', 'events', 'moments', 'standing', 'reputation', 'deaths'];

const isOn = (date, t) => {
    const day = date ? headerParts({ dateText: date })?.day ?? null : null;
    return day !== null && sameDay(day, t);
};

/**
 * Whether a Cognition entry was read from a message the calendar dated on the day of `t`. One read from a message written before the
 * calendar was on, or on another day of the story, is on that day because the story really was: it stays when the calendar is put right.
 * An entry from no message (made by hand, or by an activity) goes by its date alone.
 */
export function writtenUnderClock(rec, chat, t) {
    const id = rec?.source?.messageId;
    if (rec?.source?.type !== 'chat' || !Number.isInteger(id)) return true;
    const stamp = stampOf(chat?.[id]);
    return Boolean(stamp) && sameDay(stamp.t, t);
}

/** What was recorded on the story day of `t`. A title for what is named; Cognition's are only counted. */
export function recordedOn(t) {
    const talk = STORED_KINDS.flatMap(kind => listTalk(kind).filter(e => isOn(e.date, t)).map(e => ({ kind, id: e.id, title: e.title, date: e.date })));
    const store = cognitionStore();
    const chat = getContext()?.chat || [];
    const here = (r) => writtenUnderClock(r, chat, t);
    const kept = store ? DATED.flatMap(list => (store[list] || []).filter(r => isOn(r.date, t) && here(r)).map(r => ({ list, id: r.id, date: r.date }))) : [];
    // When somebody learned something is not shown as an entry, but it is dated too.
    const learned = (store?.knowledge || []).filter(r => isOn(r.since?.date, t) && here(r)).map(r => ({ list: 'knowledge', id: r.id, date: r.since.date }));
    return [...talk, ...kept, ...learned];
}

/** What a list of entries is called in one line, or '' when there is nothing to name. */
export function namesOf(entries) {
    const titles = entries.filter(e => e.title).map(e => e.title);
    const n = entries.filter(e => e.list && e.list !== 'knowledge').length;
    const parts = titles.slice(0, 3);
    if (titles.length > 3) parts.push(`${titles.length - 3} more`);
    if (n) parts.push(`${n} Cognition ${n === 1 ? 'entry' : 'entries'}`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
}

/** Writes down (or, with no `to`, forgets) that the replies so far mean another day than the one of `from`. */
function noteDay(from, to) {
    const meta = getContext()?.chatMetadata?.[META_KEY];
    if (!meta) return;
    const was = dayStart(from);
    const days = Array.isArray(meta.days) ? meta.days : [];
    if (to === null) {
        const last = days.findLastIndex(d => d.was === was);
        meta.days = days.filter((_, i) => i !== last).map(({ prev, ...d }) => (prev ? { ...d, now: prev } : d));
    } else {
        const now = clockOf(to).dateText;
        // Replies whose day was put on this one before go on with it.
        meta.days = [...days.map(({ prev, ...d }) => (isOn(d.now, from) ? { ...d, now, prev: d.now } : d)), { was, now, at: Date.now() }].slice(-20);
    }
    if (!meta.days.length) delete meta.days;
    getContext().saveMetadataDebounced?.();
}

/**
 * Gives entries the day of `to`, or, without one, the date each had.
 * @param {object[]} entries of recordedOn(from)
 * @param {number} from the story time the calendar stood on
 */
export async function redate(entries, from, to = null) {
    const date = to === null ? '' : clockOf(to).dateText;
    noteDay(from, to);
    const kept = entries.filter(e => e.list);
    if (kept.length) {
        changeCognition((s) => {
            for (const e of kept) {
                const rec = s[e.list].find(r => r.id === e.id);
                if (!rec) continue;
                if (e.list === 'knowledge') rec.since = { ...rec.since, date: date || e.date };
                else rec.date = date || e.date;
            }
        });
        eventSource.emit(VECTORS_CHANGED_EVENT);
    }
    for (const e of entries) if (e.kind) await correctTalk(e.kind, e.id, { date: date || e.date });
}
