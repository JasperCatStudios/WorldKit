import { eventSource } from '../../../../events.js';
import { cognitionSettings, saveCognitionSettings } from './cognition.js';
import { GROUP_BY, groupIndex, namesOf, peopleOf, sceneOf } from './cognition-group-core.js';

/** WorldKit Cognition: how entries are sorted, the choice and its lists (fork). One choice for the tracker and the screen, kept in settings. */

export const COGNITION_GROUP_EVENT = 'worldkit-cognition-group-changed';

export const groupBy = () => cognitionSettings().groupBy;
export function setGroupBy(value) {
    if (value === groupBy()) return;
    cognitionSettings().groupBy = value;
    saveCognitionSettings();
    eventSource.emit(COGNITION_GROUP_EVENT);
}

/** A dropdown: options are [value, label]. It lets go of the focus once something is picked, so a redraw need not wait for it. */
export function pickList(label, options, value, onPick) {
    const s = document.createElement('select');
    s.className = 'text_pole';
    s.title = label;
    s.setAttribute('aria-label', label);
    for (const [v, words] of options) s.append(new Option(words, v));
    s.value = value;
    s.addEventListener('change', () => { const v = s.value; s.blur(); onPick(v); });
    return s;
}

/** The dropdown that picks how entries are sorted. `kind`: the words for sorting them by kind here. */
export const groupPicker = (onPick, kind = GROUP_BY.kind) => pickList('Sort into groups', Object.entries({ ...GROUP_BY, kind }), groupBy(), (v) => { setGroupBy(v); onPick?.(v); });

/** The dropdown that shows one person's entries only: people from peopleIn, value '' for everyone. */
export const personFilter = (people, total, value, onPick) => pickList('Show only entries about', [['', `Everyone (${total})`], ...people.map(p => [p.id, `${p.name} (${p.count})`])], value, onPick);

/**
 * What listDetail needs to sort a person's list into groups.
 * @param {{ store: object, roster: object, who: string }} ctx who: the person whose list it is, so nobody is told it is about them
 * @param {(item: object) => [string, object]} entry an item's kind and record, as peopleOf takes them
 * @param {(item: object) => string} [kindOf] the heading of its kind; without it the list has one kind, so "By kind" is one plain list
 */
export function listGroups({ store, roster, who }, entry, kindOf = null) {
    const index = groupIndex(store);
    const canon = roster.canon || ((id) => id);
    const me = canon(who) || who;
    const cache = new Map();
    return {
        people(it) {
            if (!cache.has(it)) cache.set(it, peopleOf(...entry(it), { events: index.events, canon, idOf: roster.idOf }).filter(id => id !== me));
            return cache.get(it);
        },
        nameOf: namesOf(roster, store),
        // An item can bring its own heading: what one activity changed in a view that the story has changed since.
        sceneOf: (it) => it.heading || sceneOf(...entry(it), index),
        kindOf,
        by: groupBy, picker: groupPicker, filter: personFilter,
    };
}
