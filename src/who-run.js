import { eventSource, event_types } from '../../../../events.js';
import { setExtensionPrompt, extension_prompt_types, extension_prompt_roles } from '../../../../../script.js';
import { getSettings } from './settings.js';
import { triggerReprocess } from './reprocess.js';
import { debugLog } from './constants.js';
import { WHO_CHOSEN_EVENT, currentVersionsPrompt } from './who.js';
import { initWhoBox } from './who-box.js';

/**
 * Same-named characters at run time (fork): the line that asks the story model to write the faction, sent only while
 * two versions of one name are around, and the question box. The finder itself is who.js.
 */

const KEY = 'worldkit_who';

function place() {
    let text = '';
    try { text = getSettings().enabled ? currentVersionsPrompt() : ''; } catch (err) { debugLog('Same names: no prompt', err); }
    if (text) setExtensionPrompt(KEY, text, extension_prompt_types.IN_CHAT, 1, false, extension_prompt_roles.SYSTEM);
    else setExtensionPrompt(KEY, '', extension_prompt_types.IN_PROMPT, 0, false);
}

export function initWho() {
    initWhoBox();
    eventSource.on(event_types.GENERATION_STARTED, (_type, _options, dryRun) => { if (!dryRun) place(); });
    eventSource.on(WHO_CHOSEN_EVENT, () => triggerReprocess());
}
