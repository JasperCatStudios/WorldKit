/**
 * SillyTavern swipes the last reply on every ← and → it hears, whatever is on the screen, and edits a message on ↑. While
 * one of WorldKit's windows is open those keys belong to it. SillyTavern listens on the document through jQuery, like the
 * games do natively, so stopping the event would stop the games too: only jQuery's document listeners are skipped.
 */
export const WINDOWS = '.snpc-act.is-open, #snpc-fight.is-open, .rph-gal';
const SIDEWAYS = ['ArrowLeft', 'ArrowRight'], UPDOWN = ['ArrowUp', 'ArrowDown'];
const shown = (n) => !n.getClientRects || n.getClientRects().length > 0;

/** True when the chat must not hear this key press. */
export function keyIsOurs(event, doc = globalThis.document) {
    if (!SIDEWAYS.includes(event?.key) && !UPDOWN.includes(event?.key)) return false;
    if (event.defaultPrevented) return true;
    // The map stands beside a chat that stays in use: the keys are its own only while something in it has the focus.
    if (event.target?.closest?.('#worldkit-explore-dock')) return true;
    if (![...doc.querySelectorAll(WINDOWS)].some(shown)) return false;
    // In the message box, up still edits the last message. Left and right would swipe from there too.
    return SIDEWAYS.includes(event.key) || event.target?.id !== 'send_textarea';
}

export function initChatKeys($ = globalThis.jQuery, doc = globalThis.document) {
    const special = $?.event?.special;
    if (!special) return;
    const own = special.keydown || {}, before = own.preDispatch;
    special.keydown = { ...own, preDispatch(e) {
        if (this === doc && keyIsOurs(e.originalEvent, doc)) return false;
        return before?.call(this, e);
    } };
}
