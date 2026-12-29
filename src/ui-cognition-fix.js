import { getContext } from '../../../../st-context.js';
import { changeCognition, cognitionRoster, cognitionStore, editByHand } from './cognition.js';
import { chatWorld, changeStandingByHand, changeReputationByHand } from './cognition-kin.js';
import { recordOf, traceOf, fixKind, fixEntry } from './cognition-fix-core.js';
import { saveFix, replyOf } from './cognition-fix.js';
import { LOOP_ENDS, LOOP_END_WORDS, addDays, daysBetween } from './cognition-loops-core.js';
import { dateField } from './calendar-view.js';
import { STANDING_SIZES } from './cognition-standing-core.js';
import { CONFLICT_KIND_LABELS, HEAT_LABELS } from './cognition-conflicts-core.js';
import { unlistedValue } from './cognition-pick-core.js';
import { LOOP_FIELDS, HOW_HINT } from './ui-cognition-loops.js';
import { buildForm, pickSource, whoKnewRows, askDropMemories, MEMORY_FIELDS, EVENT_FIELDS, KNOWLEDGE_FIELDS, SIDE_FIELDS } from './ui-cognition-form.js';

/**
 * WorldKit Cognition: the form that opens under a line of a reply's tracker, to put it right there (fork). What each kind asks for is
 * here; how a fix is saved and kept is in cognition-fix-core.js. The fields are the Cognition screen's own, the ones the reader gets
 * wrong first, the rest under More.
 *
 * An open form is one node that every redraw of the tracker puts back as it was, so nothing typed is lost.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The named fields of a list, in that order, each changed as said; what is not named goes under More, or is left out. */
function pick(fields, first, { without = [] } = {}) {
    const named = Object.entries(first).map(([key, change]) => ({ ...fields.find(f => f.key === key), key, ...change }));
    return [...named, ...fields.filter(f => !(f.key in first) && !without.includes(f.key)).map(f => ({ ...f, more: true }))];
}

const SIZE_LABELS = { small: 'A little', big: 'A lot', huge: 'Hugely' };
const COUPLE = { spouse: 'Got married', partner: 'Became partners', engaged: 'Got engaged', ex: 'Separated', widowed: 'Were widowed' };

/** Which way a standing or a reputation went, how much and why, and back again. */
const changeFields = (up, down) => [
    { key: 'way', kind: 'select', label: 'Which way', options: [['1', up], ['-1', down]] },
    { key: 'size', kind: 'select', label: 'How much', options: Object.keys(STANDING_SIZES).map(s => [s, SIZE_LABELS[s]]) },
    { key: 'why', kind: 'text', label: 'Why', hint: 'In a few words, with names.' },
];
const changeValues = (r) => ({ way: r.delta < 0 ? '-1' : '1', size: r.size, why: r.why });
const changePatch = ({ way, size, why }) => ({ delta: Number(way) * STANDING_SIZES[size], size, why });

/**
 * What the form of one entry asks for.
 * @returns {{ fields: object[], values: object, change: (data: object) => object, note?: string }|null} change: what saveFix takes.
 */
function formOf(kind, r, { store, roster, people }) {
    const plain = (fields, values = r) => ({ fields, values, change: (data) => ({ patch: data }) });
    // Pickers hand out IDs; family, circle and death entries keep names.
    const idOf = (name) => (name ? roster.idOf(name) || unlistedValue(name) : '');
    const named = (data, keys) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, keys.includes(k) ? roster.nameOf(v) : v]));
    const circleField = (key, label, now, blank = '') => {
        const names = [...new Set([...chatWorld('').world.circles.map(c => c.name), now].filter(Boolean))].sort((a, b) => a.localeCompare(b));
        return { key, kind: 'select', label, options: [...(blank ? [['', blank]] : []), ...names.map(n => [n, n])] };
    };
    const person = (key, label) => ({ key, kind: 'person', label, unlisted: true, blank: '(nobody yet)' });

    switch (kind) {
        case 'memory':
            return plain([{ key: 'holder', kind: 'person', label: 'Who remembers it', blank: '(nobody yet)', people: 'characters' },
                ...pick(MEMORY_FIELDS, { title: {}, summary: { label: 'What they remember', rows: 3 } })]);
        case 'event': {
            const values = { ...r, owners: r.secret?.owners || [] };
            const secret = ({ owners, ...rest }) => ({ ...rest, secret: owners.length ? { owners } : null });
            const owners = { key: 'owners', kind: 'people', label: 'Whose secret', hint: 'Only for something kept hidden: who keeps it. Empty means it is no secret.' };
            if (r.kind === 'claim') {
                return {
                    fields: [...pick(EVENT_FIELDS, {
                        summary: { label: 'What was said', hint: '', rows: 3 }, by: { hint: '', blank: '(nobody yet)' },
                        heard: { kind: 'people', label: 'Who heard it' }, truth: {},
                    }, { without: ['kind', 'participants'] }), { ...owners, more: true }],
                    values: { ...values, heard: r.participants.filter(id => id !== r.by) },
                    change: ({ heard, ...data }) => ({ patch: secret(data), heard }),
                };
            }
            const who = whoKnewRows(r, { store, roster, people });
            const box = el('div', 'snpc-cog-whoknew');
            box.append(...who.nodes);
            Object.defineProperty(box, 'value', { get: who.changes });
            return {
                fields: [...pick(EVENT_FIELDS, {
                    summary: { hint: '', rows: 3 },
                    people: { kind: 'own', label: 'Who was there, and who knows', make: () => box },
                }, { without: ['kind', 'by', 'participants'] }), { ...owners, more: true }],
                values,
                change: ({ people: stands, ...data }) => ({ patch: secret(data), people: stands }),
            };
        }
        case 'knowledge': {
            const ev = store.events.find(e => e.id === r.event_id);
            return {
                ...plain([{ key: 'holder', kind: 'person', label: 'Who learned it', blank: '(nobody yet)', people: 'characters' },
                    ...pick(KNOWLEDGE_FIELDS, {
                        explanation: { kind: 'textarea', label: 'What they learned' }, believed_version: { label: 'What they believe, if it is not what happened' }, source_char: { hint: '' }, awareness: {},
                    })]),
                note: ev?.summary ? `About: ${ev.summary}` : '',
            };
        }
        case 'moment':
            return plain([
                { key: 'text', kind: 'textarea', label: 'What happened between them', rows: 3 },
                { key: 'from', kind: 'person', label: 'Who it matters to', blank: '(nobody yet)' }, { key: 'to', kind: 'person', label: 'About whom', blank: '(nobody yet)' },
                { key: 'stance_tags', kind: 'tags', label: 'Feelings', placeholder: 'fond, guarded' }, { key: 'date', kind: 'text', label: 'Story date', noPronounCheck: true, more: true },
            ]);
        case 'view': {
            const [status, tags, summary] = ['status', 'stance_tags', 'summary'].map(k => SIDE_FIELDS.find(f => f.key === k));
            return {
                ...plain([{ key: 'from', kind: 'person', label: 'Who sees', blank: '(nobody yet)' }, { key: 'to', kind: 'person', label: 'Whom', blank: '(nobody yet)' }, { ...status, label: 'How they see them', hint: '' }, tags, summary]),
                note: 'If it is about two other people, pick them: these two then go back to how they were.',
            };
        }
        case 'loop':
            return plain(pick(LOOP_FIELDS, { text: { rows: 3, hint: '' }, kind: {}, owes: { hint: '' }, to: {}, aware: { hint: '' }, due: {} }));
        case 'closed':
            return plain([
                { key: 'status', kind: 'select', label: 'How it ended', options: LOOP_ENDS.map(e => [e, `${LOOP_END_WORDS[e][0].toUpperCase()}${LOOP_END_WORDS[e].slice(1)}: ${HOW_HINT[e]}`]) },
                { key: 'why', kind: 'textarea', label: 'What ended it' },
            ]);
        case 'standing':
            return {
                fields: [circleField('a', 'Circle', r.a), circleField('b', 'With', r.b), ...changeFields('They get on better', 'They get on worse')],
                values: { a: r.a, b: r.b, ...changeValues(r) },
                change: ({ a, b, ...data }) => ({ patch: { a, b, ...changePatch(data) } }),
            };
        case 'reputation':
            return {
                fields: [person('who', 'Whose reputation'), circleField('circle', 'With', r.circle), ...changeFields('They think better of them', 'They think worse of them')],
                values: { who: idOf(r.who), circle: r.circle, ...changeValues(r) },
                change: ({ who, circle, ...data }) => ({ patch: { who: roster.nameOf(who), circle, ...changePatch(data) } }),
            };
        case 'death':
            return {
                fields: [person('who', r.back ? 'Who is alive again' : 'Who died'), { key: 'how', kind: 'text', label: 'How', hint: 'In a few words, with names.' },
                    { key: 'place', kind: 'text', label: 'Where', noPronounCheck: true }, { key: 'date', kind: 'text', label: 'Story date', noPronounCheck: true }, { key: 'time', kind: 'text', label: 'Story time', noPronounCheck: true }],
                values: { ...r, who: idOf(r.who) },
                change: (data) => ({ patch: named(data, ['who']) }),
            };
        case 'kinChange': return kinForm(r, { person, circleField, idOf, named });
        default: return null;
    }
}

/** A story change asks only for what its kind of change has. */
function kinForm(r, { person, circleField, idOf, named }) {
    const values = { ...r, who: idOf(r.who), with: idOf(r.with) };
    const out = (fields, change = {}) => ({ fields, values: { ...values, ...change.values }, change: (data) => ({ patch: named(change.patch ? change.patch(data) : data, ['who', 'with']) }) });
    if (r.op === 'partner') return out([{ key: 'kind', kind: 'select', label: 'What happened', options: Object.entries(COUPLE) }, person('who', 'Who'), person('with', 'And')], { values: { kind: COUPLE[r.kind] ? r.kind : 'partner' } });
    if (r.op === 'join' || r.op === 'leave') {
        return out([{ key: 'op', kind: 'select', label: 'What happened', options: [['join', 'Joined'], ['leave', 'Left']] }, person('who', 'Who'), circleField('circle', 'Circle', r.circle), { key: 'role', kind: 'text', label: 'Their role', hint: 'Only when they joined, and only if it was said.', noPronounCheck: true }]);
    }
    if (r.op === 'birth' || r.op === 'adopted') {
        return out([{ key: 'name', kind: 'text', label: 'The child\'s name', noPronounCheck: true }, person('who', r.op === 'birth' ? 'A parent' : 'Who adopted them'), ...(r.op === 'birth' ? [person('with', 'The other parent')] : [])]);
    }
    if (r.op === 'death') return out([person('who', 'Who died')]);
    return {
        fields: [{ key: 'what', kind: 'select', label: 'What happened', options: [...Object.entries(CONFLICT_KIND_LABELS), ['truce', 'Made peace']] },
            circleField('circle', 'Circle', r.circle), circleField('against', 'And', r.with, 'Everyone outside it'),
            { key: 'heat', kind: 'select', label: 'How heated', options: [['', 'Not said'], ...Object.entries(HEAT_LABELS)] }, { key: 'note', kind: 'text', label: 'What it is about' }],
        values: { what: r.op === 'truce' ? 'truce' : r.kind || 'rivals', circle: r.circle, against: r.with, heat: r.heat, note: r.note },
        change: ({ what, circle, against, heat, note }) => ({ patch: { op: what === 'truce' ? 'truce' : 'conflict', kind: what === 'truce' ? '' : what, circle, with: against, heat, note } }),
    };
}

/* ---- the open forms ------------------------------------------------------------------------ */

/** Every open form, by the reply and the entry it is on. */
const open = new Map();
const OPEN_MOST = 20;

const whereOf = (message, messageId) => ({ chatId: String(getContext()?.chatId ?? ''), messageId, sendDate: String(message.send_date ?? ''), swipeId: message.swipe_id ?? 0 });
const isAt = (form, w) => form.where.chatId === w.chatId && form.where.swipeId === w.swipeId && form.where.sendDate === w.sendDate && (Boolean(w.sendDate) || form.where.messageId === w.messageId);

/** An entry's own key: where things stand has no record, so it goes by its pair. */
const entryKey = (item) => (item.kind === 'now' ? `now|${item.stand.who}` : `${kindOf(item)}|${item.record.id}`);
/** A death kept by an earlier version is a story change. */
const kindOf = (item) => (item.kind === 'dead' && item.record.kin ? 'kinChange' : fixKind(item.kind));

/** The forms open on a message, as the open chat and its swipe have it. */
export const formsOn = (message, messageId) => { const w = whereOf(message, messageId); return [...open.values()].filter(f => isAt(f, w)); };
/** Whether one of these forms is for this row. */
export const formFor = (forms, item) => forms.find(f => f.entry === entryKey(item)) || null;

/** What a standing that is only a sum can take: one more change, by hand. */
function nowForm({ stand }) {
    const { entry } = stand;
    const { circles } = chatWorld('').world;
    const circle = (id) => circles.find(c => c.id === id)?.name || '';
    const person = entry.circle !== undefined;
    return {
        fields: changeFields(person ? 'They think better of them' : 'They get on better', person ? 'They think worse of them' : 'They get on worse'),
        values: { way: '1', size: 'small', why: '' },
        note: 'This is what all the changes so far add up to. Raise or lower it here. To put one change right, use the reply it came from, or the Circles tab.',
        save: ({ way, size, why }) => {
            const what = { way: Number(way), size, why };
            if (person) changeReputationByHand(entry.who, circle(entry.circle), what);
            else changeStandingByHand(circle(entry.a), circle(entry.b), what);
        },
    };
}

/** Someone who did not know of an event has no memory of it: when theirs should go too, the change says whose. */
async function askWithout(change, eventId, roster) {
    if (!change.people?.length) return;
    const now = cognitionStore();
    const ev = now && recordOf(now, 'event', eventId);
    if (ev && await askDropMemories(ev, change.people, { store: now, roster })) change.without = change.people.filter(c => c.state === 'unaware' || c.state === 'none').map(c => c.id);
}

/** Every character but the player, for a field that asks who holds something. */
function withCharacters(fields, people, roster) {
    const source = { ...people, people: people.people.filter(p => !p.player), first: people.first.filter(x => !roster.get(x)?.player) };
    return fields.map(f => (f.people === 'characters' ? { ...f, source } : f));
}

/**
 * Opens the form of one row.
 * @param {object} item The tracker's row.
 * @param {object} message
 * @param {number} messageId
 * @param {() => void} redraw Draws the message's tracker again.
 */
export function openForm(item, message, messageId, redraw) {
    const store = cognitionStore();
    const where = whereOf(message, messageId);
    const entry = entryKey(item);
    if (!store || formFor(formsOn(message, messageId), item)) return;
    const roster = cognitionRoster(messageId);
    const people = pickSource(store, roster);
    const kind = item.kind === 'now' ? 'now' : kindOf(item);
    const record = kind === 'now' ? null : recordOf(store, kind, item.record.id);
    const spec = kind === 'now' ? nowForm(item) : record && formOf(kind, record, { store, roster, people });
    if (!spec) return;
    const trace = record && traceOf(store, kind, record.id);
    const host = el('div', 'snpc-cog-editing snpc-cog-fix');
    // SillyTavern listens for clicks and swipes on the whole message.
    for (const e of ['click', 'touchstart', 'touchmove', 'touchend']) host.addEventListener(e, (ev) => ev.stopPropagation(), { passive: true });
    const id = `${where.chatId}|${where.messageId}|${where.sendDate}|${where.swipeId}|${entry}`;
    const close = () => { open.delete(id); host.remove(); redraw(); };
    const save = async (data) => {
        if (String(getContext()?.chatId ?? '') !== where.chatId) throw new Error('Another chat is open now. Go back to the chat this entry is from, then save.');
        if (spec.save) { spec.save(data); return; }
        const change = spec.change(data);
        await askWithout(change, trace.id, roster);
        saveFix(where, trace, item.pass, change);
    };
    if (spec.note) host.append(el('p', 'notes', spec.note));
    host.append(buildForm(withCharacters(spec.fields, people, roster), spec.values, { people, saveLabel: 'Save', onSave: save, onCancel: close }));
    open.set(id, { where, entry, host });
    for (const old of [...open.keys()].slice(0, Math.max(0, open.size - OPEN_MOST))) open.delete(old);
    redraw();
    host.scrollIntoView?.({ block: 'nearest' });
    // On a phone the keyboard would cover the form before it is read.
    if (!globalThis.matchMedia?.('(pointer: coarse)').matches) host.querySelector('textarea, input.text_pole')?.focus({ preventScroll: true });
}

/**
 * The form of one unfinished business for another screen (the calendar), with a day to pick when it has one. It is saved on the reply it
 * came from like any line put right there, or as an edit by hand when no reply holds it.
 * @returns {HTMLElement|null} null when it is gone
 */
export function loopForm(id, { onClose }) {
    const store = cognitionStore();
    const record = store && recordOf(store, 'loop', id);
    if (!record) return null;
    const roster = cognitionRoster();
    const people = pickSource(store, roster);
    const [where, trace, spec] = [replyOf('loop', id), traceOf(store, 'loop', id), formOf('loop', record, { store, roster, people })];
    // Month, day and year boxes, not the browser's date box, so a story year like 850 can be picked.
    const day = dateField(addDays(record.start_day, record.due_days), 'The day it runs out', { className: 'text_pole' });
    const dated = { key: 'due_days', kind: 'own', label: 'The day it runs out', hint: `It was made on ${record.start_day}, so the day cannot be before that.`, make: () => day };
    const at = spec.fields.findIndex(f => f.key === 'due');
    const fields = record.start_day && record.due_days !== null ? spec.fields.toSpliced(at + 1, 0, dated) : spec.fields;
    const save = ({ due_days: picked, ...patch }) => {
        if (picked !== undefined) {
            patch.due_days = picked ? daysBetween(record.start_day, picked) : -1;
            if (patch.due_days < 0) throw new Error(`Pick a day on or after ${record.start_day}, the day it was made.`);
        }
        if (where) { saveFix(where, trace, 'light', { patch }); return; }
        if (!patch.text) throw new Error('Write what is left open.');
        if (!editByHand('loop', id, patch)) throw new Error('This entry was removed meanwhile, so there is nothing to change.');
    };
    const host = el('div', 'snpc-cog-editing snpc-cog-fix');
    host.append(buildForm(fields, record, { people, saveLabel: 'Save', onSave: save, onCancel: onClose }));
    return host;
}

/**
 * The form of a memory or something that happened, for another screen (the Vectors lists). Saved on the reply it came from like any line
 * put right there, or by hand when no reply on the screen holds it.
 * @returns {HTMLElement|null} null when it is not in this chat's record itself (gone, or kept in the chat's memory file)
 */
export function entryForm(kind, id, { onClose }) {
    const store = cognitionStore();
    const record = store && recordOf(store, kind, id);
    if (!record) return null;
    const roster = cognitionRoster();
    const people = pickSource(store, roster);
    const chatId = String(getContext()?.chatId ?? '');
    const [trace, spec] = [traceOf(store, kind, id), formOf(kind, record, { store, roster, people })];
    const save = async (data) => {
        const change = spec.change(data);
        await askWithout(change, id, roster);
        if (String(getContext()?.chatId ?? '') !== chatId) throw new Error('Another chat is open now. Go back to the chat this entry is from, then save.');
        const where = replyOf(kind, id);
        if (where) { saveFix(where, trace, 'light', change); return; }
        changeCognition((s) => {
            if (!recordOf(s, kind, id)) throw new Error('This entry was removed meanwhile, so there is nothing to change.');
            return fixEntry(s, { ...change, kind, id }, { read: null, fixes: [], nameOf: roster.nameOf });
        });
    };
    return buildForm(withCharacters(spec.fields, people, roster), spec.values, { people, saveLabel: 'Save', onSave: save, onCancel: onClose });
}

/** For tests: forget every open form. */
export function resetForms() { open.clear(); }
