/**
 * A tracker's block that is also in the reply's own text (fork).
 *
 * Trackers are drawn in their own labelled section under a reply. A reply can still carry a block in its text: the story model
 * wrote one, the chat is from before the trackers had sections, or a block was pasted in while editing. Then the same tracker
 * showed twice. The copy in the text is hidden while the section is there. Only what is drawn changes, never the message.
 */

const HIDDEN = 'sillynpc-text-copy';
const letters = (text) => String(text ?? '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

/** Whether a summary line is the title of this tracker's block ("\u{1F3AC} INTERNAL STATES (Turn: 3)"), and not a sentence with the word in it. */
export function isTrackerTitle(text, word) {
    const rest = String(text ?? '').replace(/^[^\p{L}]+/u, '').toUpperCase();
    return rest.startsWith(word) && !/^\p{L}/u.test(rest.slice(word.length)) && rest.length <= word.length + 40;
}

/** Shows every hidden copy of one tracker again (its section is gone, or the story model is meant to write it). */
export function showTextCopy(mesEl, word) {
    mesEl?.querySelectorAll?.(`.mes_text .${HIDDEN}[data-tracker="${word}"]`).forEach((node) => {
        node.classList.remove(HIDDEN);
        delete node.dataset.tracker;
    });
}

/**
 * Hides the copy of one tracker in a reply's text.
 *
 * @param {Element} mesEl
 * @param {string} word The title of the block, in capitals: 'INTERNAL STATES', 'VITALS', 'INVENTORY'.
 * @param {string} [block] The whole block as text. Markdown can break a long block apart, so pieces of it that landed beside the
 *   titled part are hidden too, when all they say is in the block.
 */
export function hideTextCopy(mesEl, word, block = '') {
    showTextCopy(mesEl, word);
    const root = mesEl?.querySelector?.('.mes_text');
    if (!root) return;
    const hide = (node) => { node.classList.add(HIDDEN); node.dataset.tracker = word; };
    const all = letters(block);
    for (const summary of root.querySelectorAll('details > summary')) {
        if (summary.closest(`.${HIDDEN}`) || !isTrackerTitle(summary.textContent, word)) continue;
        const own = summary.parentElement;
        hide(own);
        if (!all) continue;
        for (let next = own.nextElementSibling; next; next = next.nextElementSibling) {
            const said = letters(next.textContent);
            if (said && !all.includes(said)) break;
            if (said) hide(next);
        }
    }
}
