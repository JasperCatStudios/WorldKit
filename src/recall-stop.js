import { eventSource, event_types } from '../../../../events.js';
import { is_send_press, setSendButtonState } from '../../../../../script.js';
import { workBeforeReply } from './after-reply.js';

/**
 * SillyTavern's Stop button while a reply waits for the recall agent (fork).
 *
 * SillyTavern shows Stop, and marks itself as sending, only once everything that waits on GENERATION_STARTED is done. So for as long as
 * the agent works there was nothing to press, and Send could be pressed again, for a second reply beside the first. This shows both states
 * early, and puts back only what it changed: from there the generation sets them itself, or ends without a reply (a slash command, no
 * connection) and would leave them on.
 */

/**
 * @param {() => void} onStop called once, when Stop is pressed (or Escape, or anything else that stops a generation)
 * @returns {() => void} ends it; safe to call twice
 */
export function holdStop(onStop) {
    const workDone = workBeforeReply();
    const button = document.getElementById('mes_stop');
    const showed = Boolean(button?.style) && getComputedStyle(button).display === 'none';
    if (showed) button.style.display = 'flex';
    const body = document.body?.dataset;
    const marked = Boolean(body) && !body.generating;
    if (marked) body.generating = 'true';
    const sending = is_send_press !== true;
    if (sending) setSendButtonState(true);

    let over = false;
    const stopped = () => { if (!over) { release(); onStop(); } };
    function release() {
        if (over) return;
        over = true;
        eventSource.removeListener(event_types.GENERATION_STOPPED, stopped);
        // Hidden here and not by SillyTavern's own function, which would say that a reply has ended.
        if (showed) button.style.display = 'none';
        if (marked) delete body.generating;
        if (sending) setSendButtonState(false);
        workDone();
    }
    eventSource.on(event_types.GENERATION_STOPPED, stopped);
    return release;
}
