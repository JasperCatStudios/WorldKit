/**
 * Moving the pictures the phone drew before the gallery existed (fork), the pure part.
 *
 * Those pictures sit in the browser's own storage, keyed from their message. With the user's yes, each one is
 * saved to disk in the WorldKit gallery of the character who sent it, the message is pointed at the file, and
 * the browser's copy is let go. A picture already kept in the gallery is not saved twice.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/**
 * The phone's pictures that may move: drawn pictures sent by a contact, still in the browser's storage,
 * not from the gallery and not already kept.
 *
 * @param {Record<string, object[]>} threads the phone's threads, by contact id
 * @param {Record<string, object[]>} phoneGallery the phone's own picture list, by contact id (for each picture's prompt)
 * @param {string} prefix the browser storage key prefix
 * @returns {{ contactId: string, msg: object, key: string, name: string, prompt: string, mode: string }[]}
 */
export function movablePictures(threads, phoneGallery, prefix) {
    const out = [];
    const seen = new Set();
    for (const [contactId, list] of Object.entries(threads || {})) {
        if (!Array.isArray(list)) continue;
        const listed = Array.isArray(phoneGallery?.[contactId]) ? phoneGallery[contactId] : [];
        for (const msg of list) {
            if (!msg || msg.who !== 'char' || msg.gal || msg.wkKept) continue;
            const key = typeof msg.gen === 'string' ? msg.gen : '';
            if (!key.startsWith(prefix) || seen.has(key)) continue;
            seen.add(key);
            const entry = listed.find(e => e && e.key === key);
            out.push({
                contactId,
                msg,
                key,
                name: String(msg.name || ''),
                prompt: String(entry?.prompt || ''),
                mode: String(msg.req?.mode || entry?.mode || 'character'),
            });
        }
    }
    return out;
}

/** A picture already in this gallery that the phone drew from the same prompt, or null. */
export function keptCopy(gallery, prompt) {
    const p = String(prompt || '').trim();
    if (!p) return null;
    return (Array.isArray(gallery) ? gallery : []).find(e => e && e.source === 'generated' && String(e.gen?.prompt || '').trim() === p) || null;
}

/** What the offer says, in plain words. */
export function moveOfferText(count, names) {
    const who = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
    const pics = count === 1 ? '1 picture' : `${count} pictures`;
    return `The phone has ${pics} it drew before WorldKit galleries existed (from ${who}). `
        + 'Move them into the gallery of the character who sent each one? They are saved to disk and taken out of the browser\'s storage, and the messages keep showing them. '
        + 'Pictures from contacts that are not WorldKit characters stay where they are.';
}
