import { Popup } from '../../../../popup.js';
import { buildSettingToggle, buildSettingNumber } from './ui-shared.js';
import { eventSource } from '../../../../events.js';
import { cognitionSettings, saveCognitionSettings } from './cognition.js';
import { COGNITION_DEFAULTS } from './cognition-settings-core.js';
import { soFarStatus, soFarWriting, clearSoFar, SOFAR_CHANGED_EVENT } from './cognition-sofar.js';

/** WorldKit Cognition: the Story record settings box on the Cognition screen (fork). The record itself is a tab: ui-cognition-record.js. */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The box, closed by default. openRecord: shows the Story record tab. */
export function buildCognitionSoFarBox({ openRecord }) {
    const STORE = { get: () => cognitionSettings(), save: () => { saveCognitionSettings(); eventSource.emit(SOFAR_CHANGED_EVENT); }, defaults: COGNITION_DEFAULTS };
    const box = el('details', 'snpc-cog-settings snpc-cog-sofar-box');
    box.append(el('summary', 'snpc-cog-settings-summary', 'Story record settings'));
    const body = el('div', 'snpc-cog-settings-body');
    const button = (icon, text, title, run) => {
        const b = el('button', 'menu_button snpc-cog-btn');
        b.type = 'button';
        b.title = title;
        b.append(el('i', `fa-solid ${icon}`), el('span', '', text));
        b.addEventListener('click', (e) => { e.preventDefault(); run(); });
        return b;
    };
    const row = el('div', 'snpc-cog-actions');
    row.append(
        button('fa-book', 'Read and fix the record', 'Opens the Story record tab.', openRecord),
        button('fa-trash', 'Erase the whole record', 'Takes every scene of this chat out of the record. The chat itself stays as it is.', async () => {
            if (soFarWriting()) { toastr.info('It is being written right now. Stop it first.'); return; }
            const n = soFarStatus()?.covered || 0;
            if (!n) { toastr.info('Nothing is written for this chat.'); return; }
            const ok = await Popup.show.confirm('Erase the whole record of this chat?', `Everything it tells of ${n} messages goes, your fixes too, and this cannot be undone. The chat itself stays as it is, and Catch up writes the record again.`);
            if (ok) clearSoFar();
        }),
    );
    body.append(
        el('p', 'notes', 'One running account of the whole chat, sent at its start in place of the older messages, so a long story fits. It is written as the story goes, from the messages themselves, and does the work of a summary extension. The memories go with it.'),
        buildSettingToggle({ store: STORE, key: 'soFar.on', label: 'Write And Send It', help: 'About one extra request every seven or eight messages, on its own connection (Connections, Cognition story so far). An old chat is caught up with the Catch up button on the Story record tab. Off: nothing is written or sent, and what is written stays.' }),
        buildSettingToggle({ store: STORE, key: 'soFar.leaveOut', label: 'Leave Out Older Messages', help: 'The messages in the record are not sent any more. Your chat is not changed and nothing is hidden: switch this off and they are all sent again.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.keepTokens', label: 'Newest Messages Kept Whole', suffix: 'tokens', help: 'About this much of the newest chat always goes word for word. 2000 to 1000000.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.budgetTokens', label: 'Room For The Record', suffix: 'tokens', help: 'Past this the oldest scenes are sent as a short version. The full scenes are kept. More room keeps more small details. 1000 to 100000.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.detailTokens', label: 'Room For Older Details', suffix: 'tokens', help: 'When your newest message touches on something a short version left out, those sentences come back beside the memories. 0 sends none.' }),
        buildSettingNumber({ store: STORE, key: 'soFar.partTokens', label: 'Chat In One Scene', suffix: 'tokens', help: 'At most about this much of the chat is told in one go. Less is more exact and costs more requests. 1000 to 50000.' }),
        row,
    );
    box.append(body);
    return box;
}
