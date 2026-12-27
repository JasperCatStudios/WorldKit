import { DAY, clockOf, headerParts, sameDay } from './calendar-core.js';
import { listTalk } from './talk-store.js';
import { STORED_KINDS } from './talk-log.js';
import { correctTalk } from './vectors.js';

/**
 * When you put the calendar right, what was recorded on the wrong day goes with it (fork): the fights, games and activities dated the day
 * the calendar stood on until now. A step back by days is a correction, since a story does not run backwards. Forward it may just as well
 * be the next day, and far back an old memory being played, so there it is only offered.
 */

/** The furthest step back that is taken for a correction. */
const NEAR = 31 * DAY;
export const isCorrection = (from, to) => to < from && from - to <= NEAR;

/** What was recorded on the story day of `t`: { kind, id, title, date }. */
export function recordedOn(t) {
    return STORED_KINDS.flatMap(kind => listTalk(kind).filter((e) => {
        const day = e.date ? headerParts({ dateText: e.date })?.day ?? null : null;
        return day !== null && sameDay(day, t);
    }).map(e => ({ kind, id: e.id, title: e.title, date: e.date })));
}

/** Gives entries the day of `t`, or, without one, the date each had. */
export async function redate(entries, t = null) {
    const date = t === null ? '' : clockOf(t).dateText;
    for (const e of entries) await correctTalk(e.kind, e.id, { date: date || e.date });
}
