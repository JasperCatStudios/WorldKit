import { name1 } from '../../../../../script.js';
import { getContext } from '../../../../st-context.js';
import { correctTalk } from './vectors.js';
import { listTalk } from './talk-store.js';
import { listRecords, updateRecord } from './rivalry.js';
import { sideNames } from './rivalry-core.js';
import { buildForm } from './ui-cognition-form.js';
import { entryForm } from './ui-cognition-fix.js';

/**
 * The form that puts an entry of the Vectors lists right (fork). It changes the entry's own record in the chat, so the list, the words it
 * is found by and what the story is told all follow. (The words alone are changed with the magnifier, in ui-vectors.js.)
 */

const GONE = 'This entry was removed meanwhile, or another chat is open, so nothing was saved.';
const own = (fields) => fields.map(f => ({ ...f, noPronounCheck: true }));
const changedOnly = (data, values) => Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== (values[k] ?? '')));

/** A game or a fight: what it was, when, how it ended. */
function talkForm(kind, id) {
    const e = listTalk(kind).find(x => x.id === id);
    if (!e) return null;
    const n = e.lines.length;
    return {
        fields: own([
            { key: 'date', kind: 'text', label: 'Story date', placeholder: 'Sunday, December 27, 1192', hint: 'Written the way the story writes it.' },
            { key: 'title', kind: 'text', label: 'What it was' },
            { key: 'result', kind: 'text', label: 'How it ended', hint: 'Who won or lost is counted in History (Combat > Story results), which has its own record of this.' },
        ]),
        values: e,
        note: n ? `The ${n === 1 ? 'line' : `${n} lines`} said in it ${n === 1 ? 'stays as it is' : 'stay as they are'}.` : '',
        save: async (data) => { const res = await correctTalk(kind, id, changedOnly(data, e)); if (res.error) throw new Error(res.error); },
    };
}

/** A record of the shared history. */
function rivalryForm(id) {
    const r = listRecords().find(x => x.id === id);
    if (!r) return null;
    const side = (s) => sideNames(r, s, name1 || 'You').join(', ') || `Side ${s}`;
    return {
        fields: own([
            { key: 'game', kind: 'text', label: 'What it was' },
            { key: 'winner', kind: 'select', label: 'Who won', options: [['A', side('A')], ['B', side('B')], ['draw', 'A draw']] },
            { key: 'summary', kind: 'textarea', label: 'What happened', rows: 3 },
            { key: 'note', kind: 'textarea', label: 'Your note (they are told it)' },
        ]),
        values: r,
        note: 'Who was on which side, and who fled, is changed in History (Combat > Story results).',
        save: (data) => { const patch = changedOnly(data, r); if (Object.keys(patch).length && !updateRecord(id, patch)) throw new Error(GONE); },
    };
}

/**
 * @param {string} moduleId
 * @param {{ id: string, fixAs?: string }} row a row of panelData
 * @param {{ onClose: () => void }} opts called once it is saved or cancelled
 * @returns {HTMLElement|null} null when the entry is gone, or has no record that can be changed from here
 */
export function correctionForm(moduleId, row, { onClose }) {
    const host = document.createElement('div');
    host.className = 'snpc-cog-editing snpc-vec-correct';
    if (moduleId === 'cognition') {
        const form = row.fixAs && entryForm(row.fixAs, row.id, { onClose });
        if (!form) return null;
        host.append(form);
        return host;
    }
    const spec = moduleId === 'rivalry' ? rivalryForm(row.id) : talkForm(moduleId, row.id);
    if (!spec) return null;
    const chatId = getContext()?.chatId;
    if (spec.note) host.append(Object.assign(document.createElement('p'), { className: 'notes', textContent: spec.note }));
    host.append(buildForm(spec.fields, spec.values, {
        saveLabel: 'Save',
        onSave: (data) => { if (getContext()?.chatId !== chatId) throw new Error(GONE); return spec.save(data); },
        onCancel: onClose,
    }));
    return host;
}
