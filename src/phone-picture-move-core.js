/**
 * Moving the pictures the phone drew before the gallery existed (fork), the pure part.
 *
 * Those pictures sit in the browser's own storage, keyed from their message. With the user's yes, each one is
 * saved to disk in the WorldKit gallery of the character who sent it, the message is pointed at the file, and
 * the browser's copy is let go, but only after the file is checked to load and the gallery lists it. The bytes
 * are in the storage of the browser that drew the picture, so another browser leaves them untouched.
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

/**
 * Moves the pictures, one at a time, and lets go of a browser copy only once the gallery copy is checked.
 * Every step is handed in, so this runs the same in the phone and in tests.
 *
 * @param {object[]} list from movablePictures, each with its `char`
 * @param {{ read: (key: string) => Promise<any>, save: (p: object, data: any) => Promise<string>,
 *   verify: (p: object, file: string) => Promise<boolean>, point: (p: object, file: string) => void,
 *   drop: (keys: string[]) => void, discard?: (p: object, file: string) => Promise<void> }} steps
 *   read: the browser's copy, or null when this browser does not have it; save: the gallery file's path, or '';
 *   verify: the file loads and the gallery lists it; point: the message now shows the file; drop: the browser's copies go
 * @returns {Promise<{ moved: number, failed: number, elsewhere: number }>} elsewhere: in another browser's storage, untouched
 */
export async function movePictures(list, steps) {
    let moved = 0, failed = 0, elsewhere = 0;
    const done = [];
    for (const p of list) {
        try {
            if (p.msg.gen !== p.key) continue;                  // the message changed meanwhile
            const data = await steps.read(p.key);
            if (!data) { elsewhere++; continue; }
            const file = await steps.save(p, data);
            if (!file || p.msg.gen !== p.key || !(await steps.verify(p, file))) {
                // A copy that did not check out is taken back, or every retry would add another.
                if (file) { try { await steps.discard?.(p, file); } catch { /* left as it is */ } }
                failed++;
                continue;
            }
            steps.point(p, file);
            done.push(p.key);
            moved++;
        } catch {
            failed++;
        }
    }
    if (done.length) steps.drop(done);
    return { moved, failed, elsewhere };
}

/** What the offer says, in plain words. */
export function moveOfferText(count, names) {
    const who = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
    const pics = count === 1 ? '1 picture' : `${count} pictures`;
    return `The phone has ${pics} it drew before WorldKit galleries existed (from ${who}). `
        + 'Move them into the gallery of the character who sent each one? They are saved to disk and taken out of the browser\'s storage, and the messages keep showing them. '
        + 'Pictures from contacts that are not WorldKit characters stay where they are.';
}

/** The settings note for pictures kept in another browser. */
export function elsewhereText(count) {
    const pics = count === 1 ? '1 older picture is' : `${count} older pictures are`;
    return `${pics} kept in the storage of another browser, the one that drew them. Open SillyTavern in that browser to move them.`;
}
