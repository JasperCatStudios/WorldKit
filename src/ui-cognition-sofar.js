import { eventSource } from '../../../../events.js';
import { buildSettingToggle, buildSettingNumber } from './ui-shared.js';
import { cognitionSettings, saveCognitionSettings, COGNITION_CHANGED_EVENT } from './cognition.js';
import { COGNITION_DEFAULTS } from './cognition-settings-core.js';
import { roughTokens } from './cognition-sofar-core.js';
import {
    soFarStatus, soFarWriting, stopSoFar, writeSoFar, editSoFarPart, removeSoFarPart, clearSoFar, otherSummary, soFarOn, SOFAR_CHANGED_EVENT,
} from './cognition-sofar.js';

/** WorldKit Cognition: the Story so far box on the Cognition screen (fork): its settings, what is written, and the buttons. */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function button(icon, text, title, run) {
    const btn = el('button', 'menu_button snpc-cog-btn');
    btn.type = 'button';
    btn.title = title;
    btn.append(el('i', `fa-solid ${icon}`), el('span', '', text));
    btn.addEventListener('click', (e) => { e.preventDefault(); run(btn); });
    return btn;
}

const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

function partRow(part, done) {
    const row = el('details', 'snpc-cog-sofar-part');
    const when = part.until && part.until !== part.date ? `${part.date} to ${part.until}` : part.date;
    row.append(el('summary', '', `Messages ${part.from} to ${part.to}${when ? `, ${when}` : ''}${part.level ? ', folded' : ''}${part.hand ? ', changed by you' : ''} (${roughTokens(part.text)} tokens)`));
    const text = el('textarea', 'text_pole snpc-cog-sofar-text');
    text.rows = 8;
    text.value = part.text;
    text.setAttribute('aria-label', `What happened in messages ${part.from} to ${part.to}`);
    const actions = el('div', 'snpc-cog-actions');
    actions.append(
        button('fa-check', 'Save', 'Keeps your words for this part.', () => { if (editSoFarPart(part.id, text.value)) toastr.success('Kept.'); }),
        button('fa-trash', part.level ? 'Unfold' : 'Remove', part.level ? 'Puts back the parts this was made from. They are folded again when the account is over its room.' : 'Takes this part away. Its messages are sent again until Write makes a new one.', () => { removeSoFarPart(part.id); done(); }),
    );
    row.append(text, actions);
    return row;
}

/** The box, closed by default. */
export function buildCognitionSoFarBox() {
    const STORE = { get: () => cognitionSettings(), save: () => { saveCognitionSettings(); draw(); }, defaults: COGNITION_DEFAULTS };
    const box = el('details', 'snpc-cog-settings');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Story so far'));
    const body = el('div', 'snpc-cog-settings-body');
    const status = el('p', 'notes');
    const warn = el('p', 'notes snpc-cog-sofar-warn');
    const list = el('div', 'snpc-cog-sofar-list');
    let run = '';

    const write = button('fa-pen-nib', 'Write', 'Writes the parts of the story that are due, oldest first. Stop keeps what is written.', async () => {
        if (soFarWriting()) { stopSoFar(); run = 'Stopping after this part…'; draw(); return; }
        const s = soFarStatus();
        if (s?.conn.ok && s.conn.remote && s.due > 5
            && !window.confirm(`This writes about ${s.due} parts on ${s.conn.name}, one request each, and some more to fold the oldest. On an online API that can cost money and count toward its limits. Go on?`)) return;
        const r = await writeSoFar({ onProgress: (done, total) => { run = `Writing: ${done} of about ${total} parts.`; draw(); } });
        run = r.why ? `Wrote ${r.written}; ${r.why === 'stopped' ? 'stopped' : `stopped: ${r.why}`}.` : r.written || r.folded ? `Wrote ${r.written}${r.folded ? ` and folded ${r.folded}` : ''}.` : 'Nothing is due: the rest is still among the newest messages.';
        draw();
    });
    const wipe = button('fa-trash', 'Start over', 'Takes the whole account of this chat away. The chat itself stays as it is.', () => {
        if (!window.confirm('Take the whole story so far of this chat away? The chat itself stays as it is.')) return;
        clearSoFar();
        run = '';
        draw();
    });

    let shown = '';
    const draw = () => {
        const s = soFarStatus();
        const busy = Boolean(soFarWriting());
        write.querySelector('span').textContent = busy ? 'Stop' : 'Write';
        write.classList.toggle('disabled', !soFarOn() && !busy);
        wipe.classList.toggle('disabled', busy || !s?.parts.length);
        const other = cognitionSettings().soFar.on ? otherSummary() : '';
        warn.textContent = other ? `${other} sends its own summary of this chat too, so the story goes twice. Switch one of them off.` : '';
        warn.hidden = !other;
        if (!s) { status.textContent = 'Open a chat first.'; list.replaceChildren(); shown = ''; return; }
        status.textContent = [
            s.parts.length ? `${s.covered} of ${s.messages} messages are covered, in ${s.parts.length} parts of about ${s.tokens} tokens${cognitionSettings().soFar.leaveOut && s.spared ? `, in place of about ${k(s.spared)} tokens of chat` : ''}.` : 'Nothing is written for this chat yet.',
            s.due ? `About ${s.due} ${s.due === 1 ? 'part is' : 'parts are'} due.` : '',
            s.conn.ok ? `Written on ${s.conn.name}.` : s.conn.why,
            run || (busy ? 'Writing…' : s.why ? `The last time it stopped: ${s.why}.` : ''),
        ].filter(Boolean).join(' ');
        // Drawn again only when the parts changed, so an open one with your cursor in it stays.
        const now = s.parts.map(p => p.id + p.text.length + p.from).join();
        if (now === shown) return;
        shown = now;
        list.replaceChildren(...s.parts.map(p => partRow(p, draw)));
    };

    const row = el('div', 'snpc-cog-actions');
    row.append(write, wipe);
    body.append(
        el('p', 'notes', 'One running account of the whole chat, sent at its start in place of the older messages, so a long story fits. It is written as the story goes, from the messages themselves, and does the work of a summary extension. The memories above go with it.'),
        buildSettingToggle({ store: STORE, key: 'soFar.on', label: 'Write And Send It', help: 'About one extra request every seven or eight messages, on its own connection (Connections, Cognition story so far). An old chat is caught up with the Write button. Off: nothing is written or sent, and what is written stays.' }),
        buildSettingToggle({ store: STORE, key: 'soFar.leaveOut', label: 'Leave Out Older Messages', help: 'The messages it covers are not sent any more. Your chat is not changed and nothing is hidden: switch this off and they are all sent again.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.keepTokens', label: 'Newest Messages Kept Whole', suffix: 'tokens', help: 'About this much of the newest chat always goes word for word. 2000 to 1000000.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.budgetTokens', label: 'Room For The Account', suffix: 'tokens', help: 'Past this the oldest parts are folded into shorter ones. More room keeps more small details. 1000 to 100000.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.detailTokens', label: 'Room For Folded Details', suffix: 'tokens', help: 'When your newest message touches on something folding left out, those sentences come back beside the memories. 0 sends none.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.partTokens', label: 'Chat In One Part', suffix: 'tokens', help: 'About this much of the chat is told in one part. Less is more exact and costs more requests. 1000 to 50000.' }),
        warn, status, row, list,
    );
    box.append(body);
    box.addEventListener('toggle', () => { if (box.open) draw(); });
    const live = () => { if (box.open && box.isConnected) draw(); };
    eventSource.on(SOFAR_CHANGED_EVENT, live);
    eventSource.on(COGNITION_CHANGED_EVENT, live);
    return box;
}
