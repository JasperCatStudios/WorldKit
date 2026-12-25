/**
 * Who is in the scene, the rules (fork). Pure: no SillyTavern imports, so node can test it. scene-cast.js keeps the
 * store in the chat and calls this for each message.
 *
 * Each message that names a speaker puts them in the scene, and somebody who has not appeared for `grace` messages
 * leaves it. Calling it again for the same message adds to the same moment instead of advancing the clock.
 */

/** The store as kept in chat metadata, repaired: { tick, messageId, seen, present: [{ name, id?, lastSeenTick }] }. */
export function normalizeCastStore(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return {
        tick: Number.isFinite(s.tick) ? s.tick : 0,
        messageId: s.messageId ?? null,
        seen: Array.isArray(s.seen) ? s.seen.filter(n => typeof n === 'string') : [],
        present: Array.isArray(s.present)
            ? s.present.filter(p => p && typeof p.name === 'string').map(p => ({ name: p.name, ...(p.id ? { id: String(p.id) } : {}), lastSeenTick: Number.isFinite(p.lastSeenTick) ? p.lastSeenTick : 0 }))
            : [],
    };
}

/**
 * One message's speakers, applied to the store in place.
 *
 * @param {object} s the store (normalizeCastStore)
 * @param {string[]} names the message's speakers, already resolved to their card names and allowed in the scene
 * @param {string|number} messageId
 * @param {number} [grace=3] how many messages somebody may be absent before they leave
 * @returns {{ changed: boolean, left: string[] }}
 */
export function stepCast(s, names, messageId, grace = 3) {
    const incoming = [];
    for (const raw of names || []) {
        const name = String(raw ?? '').trim();
        if (name && !incoming.some(n => n.toLowerCase() === name.toLowerCase())) incoming.push(name);
    }
    const key = String(messageId);
    let changed = false;
    if (s.messageId !== key) {
        s.tick += 1;
        s.messageId = key;
        s.seen = [];
        changed = true;
    }
    for (const name of incoming) {
        if (!s.seen.some(n => n.toLowerCase() === name.toLowerCase())) { s.seen.push(name); changed = true; }
    }
    const g = Math.max(0, Number(grace ?? 3));
    const seenLower = new Set(s.seen.map(n => n.toLowerCase()));
    for (const name of s.seen) {
        const have = s.present.find(p => p.name.toLowerCase() === name.toLowerCase());
        if (have) {
            if (have.lastSeenTick !== s.tick) { have.lastSeenTick = s.tick; changed = true; }
        } else {
            s.present.push({ name, lastSeenTick: s.tick });
            changed = true;
        }
    }
    const kept = s.present.filter(p => seenLower.has(p.name.toLowerCase()) || (s.tick - p.lastSeenTick) < g);
    const left = s.present.filter(p => !kept.includes(p)).map(p => p.name);
    if (left.length) { s.present = kept; changed = true; }
    return { changed, left };
}
