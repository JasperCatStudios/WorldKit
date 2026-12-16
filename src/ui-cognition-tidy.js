import { cognitionSettings, cognitionStore, cognitionRoster, changeCognition } from './cognition.js';
import { requestOnConnection } from './connections.js';
import { suggestAll, applySuggestion, undoTidy, buildUnderstandingPrompt, understandingFrom } from './cognition-consolidate-core.js';
import { parseJsonReply, describeBadReply } from './cognition-extract-core.js';
import { normalizeTidy } from './cognition-store-core.js';

/**
 * WorldKit Cognition: the "Tidying up" box (fork). It lists what could be merged, marked out of
 * date or summed up, and changes nothing until a suggestion is applied. A summary is written by
 * the Cognition connection and shown as a draft first. The last change can be undone.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const say = (kind, text) => {
    try { globalThis.toastr?.[kind]?.(text); } catch { /* no toasts in this page */ }
};

function btn(icon, text, title, run) {
    const b = el('button', 'menu_button snpc-cog-btn');
    b.type = 'button';
    b.title = title;
    b.append(el('i', `fa-solid ${icon}`), el('span', '', text));
    b.addEventListener('click', async (e) => {
        e.preventDefault();
        b.disabled = true;
        try { await run(); } finally { b.disabled = false; }
    });
    return b;
}

const HOW = {
    merge: 'Merge into one memory: the words said, triggers and feelings of each are kept.',
    supersede: 'Mark out of date: the notes stay, but no longer go to the story.',
    understand: 'Write one lasting understanding from these memories, from this person\'s side. The memories stay.',
};

/** Asks the Cognition connection for an understanding and returns its draft, checked, or a reason. */
async function draftUnderstanding(sug) {
    const store = cognitionStore();
    const roster = cognitionRoster();
    const { system, user } = buildUnderstandingPrompt(store, roster, sug);
    const raw = await requestOnConnection('cognitionProfileId', system, user, cognitionSettings().maxTokens);
    const answer = parseJsonReply(raw);
    if (!answer) return { ok: false, why: describeBadReply(raw) };
    const made = understandingFrom(cognitionStore(), roster, sug, answer);
    return made.ok ? { ...made, answer } : made;
}

function suggestionRow(sug, redraw) {
    const row = el('div', 'snpc-cog-tidy-row');
    row.append(el('div', 'snpc-cog-tidy-label', sug.label), el('small', 'notes', HOW[sug.type]));
    if (sug.items?.length) {
        const list = el('ul', 'snpc-cog-tidy-items');
        for (const t of sug.items.slice(0, 6)) list.append(el('li', '', t));
        row.append(list);
    }
    const acts = el('div', 'snpc-cog-actions');
    const apply = (answer = null) => {
        const r = changeCognition(s => applySuggestion(s, cognitionRoster(), sug, { answer }));
        if (r?.ok) say('success', `Done: ${r.label}`);
        else say('warning', `Not changed: ${r?.why || 'no chat open'}.`);
        redraw();
    };
    if (sug.type === 'understand') {
        const draftHost = el('div', 'snpc-cog-tidy-draft');
        acts.append(btn('fa-pen', 'Write a draft', 'The Cognition connection writes it; nothing is kept until you apply it.', async () => {
            draftHost.replaceChildren(el('p', 'notes', 'Writing…'));
            try {
                const d = await draftUnderstanding(sug);
                draftHost.replaceChildren();
                if (!d.ok) { draftHost.append(el('p', 'notes', `No usable draft: ${d.why}.`)); return; }
                const m = d.memory;
                draftHost.append(el('div', 'snpc-cog-tidy-label', m.title), el('div', 'snpc-cog-text', m.summary));
                if (m.narrative) draftHost.append(el('div', 'snpc-cog-text', m.narrative));
                if (m.impact) draftHost.append(el('div', 'notes', `Still: ${m.impact}`));
                for (const q of m.quotes) draftHost.append(el('div', 'snpc-cog-quote', `${q.speaker ? `${q.speaker}: ` : ''}"${q.text}"`));
                const keep = el('div', 'snpc-cog-actions');
                keep.append(btn('fa-check', 'Apply this', 'Keep this understanding.', () => apply(d.answer)),
                    btn('fa-xmark', 'Discard', 'Throw this draft away.', () => draftHost.replaceChildren()));
                draftHost.append(keep);
            } catch (err) {
                draftHost.replaceChildren(el('p', 'notes', `Could not write it: ${err?.message || err}`));
            }
        }));
        row.append(acts, draftHost);
    } else {
        acts.append(btn('fa-check', 'Apply', HOW[sug.type], () => apply()));
        row.append(acts);
    }
    return row;
}

/** The box, closed by default. */
export function buildCognitionTidyBox() {
    const box = el('details', 'snpc-cog-settings');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Tidying up'));
    const body = el('div', 'snpc-cog-settings-body');
    body.append(el('p', 'notes', 'Finds memories of one person that tell the same thing, older notes that newer ones replace, and people with many memories of someone that could be summed up. Nothing changes until you apply a suggestion, and the last change can be undone. Different people\'s memories are never merged, and a rumor or a suspicion is never turned into fact.'));
    const list = el('div', 'snpc-cog-tidy-list');
    const draw = () => {
        list.replaceChildren();
        const store = cognitionStore();
        if (!store) { list.append(el('p', 'notes', 'Open a chat first.')); return; }
        const found = suggestAll(store, cognitionRoster());
        if (!found.length) list.append(el('p', 'notes', 'Nothing to tidy right now.'));
        for (const sug of found) list.append(suggestionRow(sug, draw));
        const last = normalizeTidy(store.tidy).at(-1);
        if (last) list.append(el('p', 'notes', `Last change: ${last.label}`));
    };
    const row = el('div', 'snpc-cog-actions');
    row.append(
        btn('fa-magnifying-glass', 'Find what to tidy', 'Looks through this chat\'s Cognition. Changes nothing.', draw),
        btn('fa-rotate-left', 'Undo the last change', 'Puts back what the last applied suggestion changed.', () => {
            const label = changeCognition(s => undoTidy(s));
            say('info', label ? `Undone: ${label}` : 'Nothing to undo.');
            if (list.childElementCount) draw();
        }),
    );
    body.append(row, list);
    box.append(body);
    return box;
}
