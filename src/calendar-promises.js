import { cognitionStore, cognitionSettings } from './cognition.js';
import { calendarOn, calendarSettings } from './calendar-state.js';
import { isOpen, addDays, loopLabel } from './cognition-loops-core.js';
import { fromInputs } from './calendar-core.js';

/**
 * Cognition's open promises with a day of the story they run out on (fork), for the calendar to show. It finds none of its
 * own. Empty while the calendar's Cognition link, or Cognition, is off.
 * @returns {{ id: string, at: number, end: number, kind: 'promise', name: string, note: string }[]} id: the entry's own in Cognition
 */
export function calendarPromises() {
    try {
        if (!calendarOn() || !calendarSettings().links.cognition || !cognitionSettings().enabled) return [];
        return (cognitionStore()?.loops || []).filter(l => isOpen(l) && l.start_day && l.due_days !== null && (l.start_clock || 'scene') === 'scene').map((l) => {
            const at = fromInputs(addDays(l.start_day, l.due_days), '00:00');
            return at === null ? null : { id: l.id, at, end: at, kind: 'promise', name: l.text, note: l.due ? `${loopLabel(l.kind)}, due: ${l.due}` : loopLabel(l.kind) };
        }).filter(Boolean);
    } catch (err) { console.warn('[Worldkit] The calendar could not read the promises', err); return []; }
}
