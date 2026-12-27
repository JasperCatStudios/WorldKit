import { is_send_press } from '../../../../../script.js';
import { getContext } from '../../../../st-context.js';

/**
 * The chat a story reply is about to answer, for whoever chooses what to send when a reply starts (fork).
 *
 * SillyTavern says GENERATION_STARTED before it takes your message out of the message box, so on a normal send the chat still ends
 * with the message before it. Who searches or looks for names then must add what is in the box, but only when it is about to be sent:
 * a swipe, a regenerate, an impersonation and a background request leave it in the box, and a slash command is never a message.
 */

/** Whether SillyTavern sends what is in the message box with this generation (Generate in its script.js). */
function sendsTheBox(type, options, chat) {
    if (type && type !== 'normal' && type !== 'continue') return false;
    // A group that talks on its own leaves it alone.
    if (options?.automatic_trigger) return false;
    // A tool was used: the same reply goes on, and what you typed meanwhile is for the next one.
    if (is_send_press === true && type !== 'continue' && Array.isArray(chat[chat.length - 1]?.extra?.tool_invocations)) return false;
    return true;
}

/** Your message that this generation will put in the chat, as it will stand there; null when there is none. */
export function messageBeingSent(type, options) {
    const context = getContext();
    if (!sendsTheBox(type, options, context?.chat || [])) return null;
    let typed = '';
    try { typed = String(document.getElementById('send_textarea')?.value ?? ''); } catch { /* no page */ }
    if (!typed.trim() || typed.trim().startsWith('/')) return null;
    // Only the names: other macros can roll dice or set variables, and SillyTavern runs those once, when it sends.
    const mes = typed.replace(/\{\{user\}\}/gi, () => context.name1 || '{{user}}').replace(/\{\{char\}\}/gi, () => context.name2 || '{{char}}');
    return { is_user: true, is_system: false, name: context.name1 || '', mes, extra: {} };
}

/** A copy of the chat with your message being sent last. A reply that is being replaced is still in it. */
export function chatWithNewest(type, options) {
    const mine = messageBeingSent(type, options);
    return [...(getContext()?.chat || []), ...(mine ? [mine] : [])];
}

/** The same without the reply a swipe or a regenerate replaces: what the reply being written answers. */
export function chatToAnswer(type, options) {
    const chat = chatWithNewest(type, options);
    const last = chat[chat.length - 1];
    if ((type === 'swipe' || type === 'regenerate') && last && !last.is_user && !last.is_system) chat.pop();
    return chat;
}
