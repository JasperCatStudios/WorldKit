import { getContext } from '../../../../st-context.js';
import { changeCognition, cognitionStore } from './cognition.js';
import { soFarMessages } from './cognition-sofar.js';
import { layOut } from './cognition-scenes-core.js';
import { lacksPlace, placeRuns, setPlaceAt } from './cognition-place-core.js';
import { placeOfMessage } from './scene-header.js';
import { button } from './ui-cognition-form.js';

/**
 * WorldKit Cognition: naming the place of a scene that has none, on its page in Minds (fork). Most scenes take their place from the
 * scene header by themselves (cognition-place-core.js). What is left, a chat whose headers name no place, is put right here: its
 * messages in stretches, each with places to pick from those just before and after it, a box to type one, and the messages
 * themselves to read first (Jessica, Dec 30).
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const say = (kind, text) => { try { globalThis.toastr?.[kind]?.(text); } catch { /* no toasts in this page */ } };

/** What is read and typed, by chat, scene and stretch, so a redraw leaves it as it was. */
const kept = new Map();
const slot = (key) => {
    const k = `${getContext()?.chatId || ''} ${key}`;
    if (!kept.has(k)) kept.set(k, { reading: false, typed: '' });
    return kept.get(k);
};

const words = (run) => (run.from === run.until ? `Message ${run.from}` : `Messages ${run.from} to ${run.until}`);

/** The scene the entries of a message went to once it has a place. */
function landedIn(c, ids) {
    const store = cognitionStore();
    if (!store) return '';
    const want = new Set(ids);
    for (const s of layOut(store, c.roster).scenes.values()) {
        if (!s.key || lacksPlace(s)) continue;
        if ([...s.events, ...s.entries.map(e => e.r)].some(r => r?.source?.type === 'chat' && want.has(r.source.messageId))) return s.key;
    }
    return '';
}

/**
 * The box on the page of a scene with no place, or null for any other scene.
 * @param {object} c the Minds page's helpers: laid, roster, redraw, openRecord
 * @param {object} scene
 * @param {{ goTo: (key: string) => void }} o goTo: shows another scene, once this one is gone
 */
export function placeBox(c, scene, { goTo }) {
    if (!lacksPlace(scene)) return null;
    const chat = getContext()?.chat || [];
    const runs = placeRuns(c.laid, scene.key, (id) => { try { return placeOfMessage(chat, id); } catch { return ''; } });
    if (!runs.length) return null;
    const box = el('div', 'snpc-cog-happened snpc-cog-place');
    box.append(el('b', 'snpc-cog-panel-title', 'Where was this?'),
        el('p', 'notes', runs.length === 1 ? 'Its messages name no place. Read them, then pick or type where it was.' : `Its messages name no place. They are in ${runs.length} parts of the story: read each, then pick or type where it was.`));
    for (const run of runs) {
        const key = `${scene.key} ${run.from}`;
        const st = slot(key);
        const part = el('div', 'snpc-cog-place-run');
        part.dataset.run = String(run.from);
        part.append(el('div', 'snpc-cog-place-head'));
        part.lastChild.append(el('b', '', words(run)), el('small', '', `${run.count} ${run.count === 1 ? 'entry' : 'entries'}`));
        const keep = (place) => {
            const where = String(place || '').trim();
            if (!where) { say('info', 'Type a place first.'); return; }
            const n = changeCognition(s => setPlaceAt(s, run.ids, where)) || 0;
            st.typed = '';
            if (!n) { say('info', 'Nothing there was without a place.'); return; }
            say('success', `${words(run)}: ${where}.`);
            // The page waits to redraw while a box in it has the focus (ui-edit-guard.js), and this one has done its work.
            if (box.contains(document.activeElement)) document.activeElement.blur();
            const still = layOut(cognitionStore(), c.roster).scenes.get(scene.key);
            if (!still) goTo(landedIn(c, run.ids));
            c.redraw();
        };
        if (run.suggest.length) {
            const picks = el('div', 'snpc-cog-place-picks');
            for (const place of run.suggest) {
                const b = button(place, () => keep(place), { title: `Set ${words(run).toLowerCase()} at ${place}` });
                b.dataset.focus = `place ${key} ${place}`;
                picks.append(b);
            }
            part.append(picks);
        }
        const row = el('div', 'snpc-cog-place-row');
        const input = el('input', 'text_pole');
        input.type = 'text';
        input.placeholder = 'Or type a place';
        input.setAttribute('aria-label', `Place of ${words(run).toLowerCase()}`);
        input.dataset.focus = `place box ${key}`;
        input.value = st.typed;
        input.addEventListener('input', () => { st.typed = input.value; });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); keep(input.value); } });
        const save = button('Save', () => keep(input.value), { icon: 'fa-location-dot', title: `Keep this place for ${words(run).toLowerCase()}` });
        save.dataset.focus = `place save ${key}`;
        row.append(input, save);
        part.append(row);
        const acts = el('div', 'snpc-cog-place-row');
        const read = button(st.reading ? 'Hide the messages' : (run.ids.length === 1 ? 'Read the message' : `Read the ${run.ids.length} messages`), () => { st.reading = !st.reading; c.redraw(); }, { icon: 'fa-comments' });
        read.dataset.focus = `place read ${key}`;
        read.setAttribute('aria-expanded', String(st.reading));
        acts.append(read);
        if (c.openRecord) {
            const rec = button('In the story record', () => c.openRecord(run.from, run.until), { icon: 'fa-book', title: 'Opens these messages\' part of the Story record' });
            rec.dataset.focus = `place record ${key}`;
            acts.append(rec);
        }
        part.append(acts);
        if (st.reading) {
            const list = el('div', 'snpc-rec-messages');
            for (const m of soFarMessages(run.ids)) {
                const q = el('div', 'snpc-rec-quote');
                q.append(el('small', '', `Message ${m.id}, ${m.speaker}`), el('div', 'snpc-rec-message', m.text));
                list.append(q);
            }
            if (!list.children.length) list.append(el('p', 'notes', 'These messages are no longer in the chat.'));
            part.append(list);
        }
        box.append(part);
    }
    return box;
}
