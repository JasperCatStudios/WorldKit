import { eventSource } from '../../../../events.js';
import { cognitionSettings, saveCognitionSettings } from './cognition.js';
import { GROUP_BY } from './cognition-group-core.js';

/** WorldKit Cognition: how entries are sorted, under a reply (fork): the choice, kept in settings, and its two dropdowns. */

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
