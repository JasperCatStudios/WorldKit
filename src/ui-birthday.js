import { getSettings, saveSettings } from './settings.js';
import { sceneSettings } from './scene-state.js';
import { keyOf } from './who.js';
import { MONTHS, daysIn, normalizeBirthday } from './calendar-core.js';
import { el, btn, picker } from './calendar-view.js';

/**
 * The Birthday tab of a character's page (fork): day, month, the year if you know it, and who knows. It is kept on the card
 * (char.birthday), so two people with one name each have their own. Saved as it is typed; nothing is written until there
 * is a day and a month.
 */
export function buildBirthdayCard(char) {
    const root = el('div', 'wkc is-plain wkc-form');
    const b = { month: '', day: '', year: '', knows: 'all', who: [], ...(normalizeBirthday(char.birthday) || {}) };
    if (b.year === null) b.year = '';
    const note = el('p', 'wkc-hint'); note.setAttribute('role', 'status');
    const whoHost = el('div');
    const commit = () => {
        const clean = normalizeBirthday(b);
        if (clean) char.birthday = clean; else delete char.birthday;
        saveSettings();
        const half = !clean && (b.day !== '' || b.month !== '');
        let on = false;
        try { const s = sceneSettings(); on = s.enabled && s.calendar?.enabled === true; } catch { /* the Scene module is not there */ }
        note.textContent = half ? (b.day === '' || b.month === '' ? 'Pick a day and a month.' : `${MONTHS[b.month - 1]} has no day ${b.day}.`)
            : clean && !on ? 'Saved. Switch on the Calendar in the Scene module to use it in the story.' : '';
    };
    const number = (value, label, min, max, width, on) => {
        const i = el('input', 'text_pole wkc-input'); i.type = 'number'; i.value = value; i.min = min; i.max = max; i.style.width = width; i.placeholder = label; i.setAttribute('aria-label', label);
        i.addEventListener('input', () => { on(i.value === '' ? '' : Math.round(Number(i.value))); commit(); });
        return i;
    };
    const when = el('div', 'wkc-when');
    const month = picker({ '': 'Month', ...Object.fromEntries(MONTHS.map((m, i) => [i + 1, m])) }, String(b.month), (v) => { b.month = v ? Number(v) : ''; day.max = v ? daysIn(2000, Number(v)) : 31; commit(); }, 'Month');
    const day = number(b.day, 'Day', 1, 31, '5em', (v) => { b.day = v; });
    when.append(month, day, number(b.year, 'Year, if known', -9999, 9999, '9em', (v) => { b.year = v; }));
    const drawWho = () => {
        whoHost.replaceChildren();
        if (b.knows !== 'some') return;
        const chips = el('div', 'wkc-chips');
        const others = (getSettings().characters || []).filter(c => c.id && c.id !== char.id && c.name);
        for (const id of b.who) {
            const c = others.find(x => x.id === id);
            if (c) chips.append(btn(keyOf(c) || c.name, () => { b.who = b.who.filter(x => x !== id); commit(); drawWho(); }, { icon: 'fa-xmark', title: `${c.name} does not know it` }));
        }
        const left = others.filter(c => !b.who.includes(c.id)).sort((x, y) => x.name.localeCompare(y.name));
        const add = picker({ '': 'Add somebody who knows', ...Object.fromEntries(left.map(c => [c.id, keyOf(c) || c.name])) }, '', (v) => { if (v) { b.who = [...b.who, v]; commit(); drawWho(); } }, 'Add somebody who knows');
        add.dataset.chars = '1';
        whoHost.append(chips, add);
    };
    const row = (label, ...x) => { const f = el('div', 'wkc-field'); f.append(el('span', 'wkc-label', label), ...x); return f; };
    root.append(row('Birthday', when), row('Who knows it', picker({ all: 'Everybody', some: 'Only some', none: 'Nobody' }, b.knows, (v) => { b.knows = v; commit(); drawWho(); }, 'Who knows it')), whoHost, note);
    drawWho();
    return root;
}
