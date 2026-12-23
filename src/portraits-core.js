/**
 * Portraits, the rules (fork). Pure: no DOM and no SillyTavern imports, so node can test it. The browser side is
 * portraits.js, and api.js writes the files.
 *
 * One way to keep a portrait, for every path that adds one (Browse, generating, importing, the startup repair):
 *
 *   - the file is written to user/images/<portrait folder>/<character id>_portrait_<time>.<ext>. The character's id,
 *     never its name: a name changes with every keystroke in the editor and two characters can share one, so a file
 *     named after it could be handed to the wrong card. The id never changes.
 *   - the card lists it in `images` (oldest first), and `imageUrl` names the one in use. Paths are always written the
 *     same way (canonicalPortraitPath), so one file is never listed twice under two spellings.
 *   - taking a portrait off a card records it in `droppedImages`, with the file kept or deleted. That is what lets two
 *     copies of the list (two open tabs, a phone and a computer) be merged without bringing a removed portrait back.
 *   - `portraitsAt` is when the card's portraits last changed (one added, removed or chosen), so a merge can tell
 *     which copy is newer.
 *
 * Older portraits stay where they are and stay listed: nothing here moves, renames or deletes a file.
 */

/** How many removed portraits a card remembers. Older ones fall off. */
export const DROPPED_KEEP = 300;

/** What sits between the owner and the time in a portrait's file name. */
export const PORTRAIT_TAG = 'portrait';

const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

/** The part of a file name that says who a picture belongs to: the card's id, or for a card with none, its name. */
export function ownerKey(owner) {
    let raw;
    if (owner && typeof owner === 'object') raw = owner.id ? str(owner.id) : `player-${str(owner.name) || 'player'}`;
    else raw = str(owner) || 'character';
    return raw.replace(/[^\w-]+/g, '_').slice(0, 80) || 'character';
}

/** The file name (without extension) a new portrait is written under. */
export function portraitFileName(owner, now = Date.now()) {
    if (owner && typeof owner === 'object') return `${ownerKey(owner)}_${PORTRAIT_TAG}_${now}`;
    // A plain string is the old naming, kept for the face pool ("default_<time>").
    return `${characterImagePrefix(str(owner))}${now}`;
}

/** The start every portrait file of this card has. */
export function ownPortraitPrefix(owner) {
    return `${ownerKey(owner)}_${PORTRAIT_TAG}_`;
}

/**
 * The prefix portraits were named with before they were keyed to the id: the name with everything but [\w.-] turned
 * into "_". Still used for the face pool, and to suggest which old loose files may be a character's.
 */
export function characterImagePrefix(name) {
    return `${(name || 'character').replace(/[^\w.-]+/g, '_')}_`;
}

/** The file name at the end of a path. */
export function baseName(path) {
    const s = str(path);
    return s.slice(s.lastIndexOf('/') + 1);
}

/**
 * A portrait path written the one way it is stored: "/user/images/<folder>/<file>", with no "%20"-style escapes and
 * forward slashes. Data URIs and web addresses are left as they are. SillyTavern hands paths back with and without
 * the leading slash, and a browser hands them back escaped; read naively, each spelling was a second portrait.
 */
export function canonicalPortraitPath(path) {
    let s = str(path).trim();
    if (!s) return '';
    if (/^(data:|blob:|https?:)/i.test(s)) return s;
    s = s.replace(/\\/g, '/').replace(/^\.\//, '');
    if (/%[0-9a-f]{2}/i.test(s)) {
        s = s.split('/').map((part) => { try { return decodeURIComponent(part); } catch { return part; } }).join('/');
    }
    if (/^user\/images\//i.test(s)) s = `/${s}`;
    return s;
}

function uniquePaths(list) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(list) ? list : []) {
        const p = canonicalPortraitPath(item);
        if (!p || seen.has(p)) continue;
        seen.add(p);
        out.push(p);
    }
    return out;
}

/**
 * Puts a card's portrait fields in order: one spelling per file, each file once, the one in use listed, removed ones
 * left out (the one in use always wins over a removal). Safe to run any number of times.
 *
 * @returns {boolean} whether anything changed
 */
export function normalizePortraits(card) {
    if (!card || typeof card !== 'object') return false;
    const before = JSON.stringify([card.imageUrl, card.images, card.droppedImages, card.portraitsAt]);

    const url = canonicalPortraitPath(card.imageUrl);
    let dropped = uniquePaths(card.droppedImages).filter(p => p !== url);
    if (dropped.length > DROPPED_KEEP) dropped = dropped.slice(-DROPPED_KEEP);
    const gone = new Set(dropped);
    const images = uniquePaths(card.images).filter(p => !gone.has(p));
    if (url && !images.includes(url)) images.push(url);

    card.imageUrl = url;
    card.images = images;
    if (dropped.length) card.droppedImages = dropped; else delete card.droppedImages;
    if (card.portraitsAt !== undefined && !Number.isFinite(Number(card.portraitsAt))) delete card.portraitsAt;

    return JSON.stringify([card.imageUrl, card.images, card.droppedImages, card.portraitsAt]) !== before;
}

/** Makes a portrait the one in use ('' for none) and notes when the portraits changed. */
export function setCurrentPortrait(card, path, now = Date.now()) {
    const p = canonicalPortraitPath(path);
    card.imageUrl = p;
    card.portraitsAt = now;
    if (p) {
        if (!Array.isArray(card.images)) card.images = [];
        if (!card.images.map(canonicalPortraitPath).includes(p)) card.images.push(p);
        if (Array.isArray(card.droppedImages)) card.droppedImages = card.droppedImages.filter(d => canonicalPortraitPath(d) !== p);
    }
    normalizePortraits(card);
}

/**
 * Lists a portrait on the card (once), and with `use` makes it the one in use. Adding a portrait that was removed
 * earlier brings it back.
 *
 * @returns {string} the path as stored
 */
export function addPortrait(card, path, { use = true, now = Date.now() } = {}) {
    const p = canonicalPortraitPath(path);
    if (!p) return '';
    if (Array.isArray(card.droppedImages)) card.droppedImages = card.droppedImages.filter(d => canonicalPortraitPath(d) !== p);
    if (!Array.isArray(card.images)) card.images = [];
    card.images.push(p);
    card.portraitsAt = now;
    if (use) setCurrentPortrait(card, p, now);
    else normalizePortraits(card);
    return p;
}

/**
 * Takes a portrait off the card and remembers that it was taken off. When it was the one in use, the card steps to
 * the portrait that took its place in the list (or the last one), the same as before.
 *
 * @returns {{ removed: boolean }}
 */
export function dropPortrait(card, path, now = Date.now()) {
    const p = canonicalPortraitPath(path);
    if (!p) return { removed: false };
    normalizePortraits(card);
    const at = card.images.indexOf(p);
    if (at >= 0) card.images.splice(at, 1);
    card.droppedImages = [...(card.droppedImages || []), p];
    if (card.imageUrl === p) card.imageUrl = card.images[Math.min(Math.max(at, 0), card.images.length - 1)] || '';
    card.portraitsAt = now;
    normalizePortraits(card);
    return { removed: at >= 0 };
}

/**
 * Merges another copy of the same card's portraits into this one. Where the two copies disagree about a portrait
 * (one lists it, the other removed it), the copy that changed its portraits last is right; a portrait only one copy
 * knows about is kept, and the portrait in use is the newer copy's. Only the portrait fields are touched.
 *
 * @param {object} mine  changed in place
 * @param {object} theirs read only
 * @returns {boolean} whether `mine` changed
 */
export function mergePortraits(mine, theirs) {
    if (!mine || !theirs) return false;
    const before = JSON.stringify([mine.imageUrl, mine.images, mine.droppedImages, mine.portraitsAt, mine.defaultPortrait]);

    // The face from the strangers' pool a card wears while it has no portrait is drawn once and kept for good; a copy
    // that never drew one must not wipe the other's, or the card would draw a different face.
    if (!mine.defaultPortrait && theirs.defaultPortrait) mine.defaultPortrait = canonicalPortraitPath(theirs.defaultPortrait);

    const mineAt = Number(mine.portraitsAt) || 0;
    const theirsAt = Number(theirs.portraitsAt) || 0;
    const [newer, older] = theirsAt > mineAt ? [theirs, mine] : [mine, theirs];

    const newerImages = uniquePaths([...(newer.images || []), newer.imageUrl]);
    const newerDropped = uniquePaths(newer.droppedImages);
    const olderImages = uniquePaths([...(older.images || []), older.imageUrl]);
    const olderDropped = uniquePaths(older.droppedImages);

    const dropped = uniquePaths([...olderDropped.filter(p => !newerImages.includes(p)), ...newerDropped]);
    const gone = new Set(dropped);
    // The order the user knows: this copy's list first, then what only the other copy had.
    const mineImages = uniquePaths([...(mine.images || []), mine.imageUrl]);
    const images = uniquePaths([...mineImages, ...newerImages, ...olderImages.filter(p => !newerDropped.includes(p))])
        .filter(p => !gone.has(p));

    mine.droppedImages = dropped;
    mine.images = images;
    mine.imageUrl = canonicalPortraitPath(newer.imageUrl);
    if (newer.portraitsAt !== undefined) mine.portraitsAt = newer.portraitsAt;
    normalizePortraits(mine);

    return JSON.stringify([mine.imageUrl, mine.images, mine.droppedImages, mine.portraitsAt, mine.defaultPortrait]) !== before;
}

/**
 * Merges the portraits saved in the characters file into the list about to be written over it, card by card (by id).
 * This is what stops a second open tab from wiping a portrait the first one added: the tab that writes last used to
 * write its own, older, list of portraits for every card.
 *
 * @param {object[]} list     the live characters, changed in place
 * @param {object[]} fromFile the characters as the file has them
 * @returns {number} how many cards changed
 */
export function mergeStoredPortraits(list, fromFile) {
    const byId = new Map();
    for (const c of Array.isArray(fromFile) ? fromFile : []) if (c && c.id) byId.set(c.id, c);
    let changed = 0;
    for (const card of Array.isArray(list) ? list : []) {
        const theirs = card && card.id ? byId.get(card.id) : null;
        if (theirs && mergePortraits(card, theirs)) changed++;
    }
    return changed;
}

/**
 * This card's own portrait files (named after its id) that it does not list and never had removed: a portrait whose
 * listing was lost. Gallery pictures and anything in `exclude` are never taken.
 *
 * @param {object} card
 * @param {string[]} paths files on disk, as "/user/images/<folder>/<file>"
 * @param {Set<string>} [exclude]
 */
export function lostOwnPortraits(card, paths, exclude = new Set()) {
    if (!card || !card.id) return [];
    const prefix = ownPortraitPrefix(card);
    const listed = new Set([...(card.images || []), card.imageUrl, ...(card.droppedImages || [])].map(canonicalPortraitPath));
    return uniquePaths(paths).filter(p => baseName(p).startsWith(prefix) && !listed.has(p) && !exclude.has(p));
}

/**
 * Gives every card back the portrait files named after its id that it lost. A card with no portrait in use starts
 * using the newest one found.
 *
 * @returns {{ added: number, characters: number }}
 */
export function recoverOwnPortraits(cards, paths, { exclude = new Set(), now = Date.now() } = {}) {
    let added = 0;
    let characters = 0;
    for (const card of Array.isArray(cards) ? cards : []) {
        const lost = lostOwnPortraits(card, paths, exclude);
        if (!lost.length) continue;
        for (const p of lost) addPortrait(card, p, { use: false, now });
        if (!card.imageUrl) setCurrentPortrait(card, lost[lost.length - 1], now);
        added += lost.length;
        characters++;
    }
    return { added, characters };
}

/* ---- generic enemies --------------------------------------------------------------- */

/**
 * The id a generic enemy class's portraits are kept under: its world type and its class id, both of which stay the
 * same when the class is renamed. Portraits are kept beside the class (settings.enemyPortraits[key]) rather than on
 * it, so saving the class's numbers can never write an older portrait list over a newer one, and deleting a class
 * and making it again under the same name gets its portraits back.
 */
export function enemyPortraitKey(typeId, classId) {
    return `enemy-${String(typeId ?? '')}-${String(classId ?? '')}`.replace(/[^\w-]+/g, '_').slice(0, 80);
}

/** The enemies' portrait records as stored: { key: { id: key, name, imageUrl, images, droppedImages?, portraitsAt? } }. */
export function normalizeEnemyPortraits(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
        if (!value || typeof value !== 'object') continue;
        const holder = {
            id: key,
            name: str(value.name).replace(/\s+/g, ' ').trim().slice(0, 80),
            imageUrl: value.imageUrl,
            images: value.images,
        };
        if (value.droppedImages) holder.droppedImages = value.droppedImages;
        if (Number.isFinite(Number(value.portraitsAt)) && value.portraitsAt) holder.portraitsAt = Number(value.portraitsAt);
        normalizePortraits(holder);
        if (holder.imageUrl || holder.images.length || holder.droppedImages) out[key] = holder;
    }
    return out;
}

/**
 * Merges another copy of the enemies' portrait records into this one (changed in place), record by record, the same
 * way a character's portraits are merged.
 *
 * @returns {number} how many records changed or were added
 */
export function mergeEnemyPortraitMaps(mine, theirs) {
    let changed = 0;
    for (const [key, value] of Object.entries(normalizeEnemyPortraits(theirs))) {
        if (mine[key]) { if (mergePortraits(mine[key], value)) changed++; }
        else { mine[key] = value; changed++; }
    }
    return changed;
}

/** Everything that holds portraits: the characters, the player's records and the generic enemy classes. */
export function portraitHolders(settings) {
    return [...(settings?.characters || []), ...Object.values(settings?.personaData || {}), ...Object.values(settings?.enemyPortraits || {})]
        .filter(h => h && typeof h === 'object');
}

/** Every path a card, a persona, an enemy class, the face pool or a gallery points at, written the stored way. */
export function referencedPortraitPaths(settings) {
    const out = new Set();
    const add = (v) => { const p = canonicalPortraitPath(v); if (p) out.add(p); };
    const holders = portraitHolders(settings);
    for (const h of holders) {
        if (!h || typeof h !== 'object') continue;
        add(h.imageUrl);
        add(h.defaultPortrait);
        add(h.teaPortrait);
        for (const p of h.images || []) add(p);
        for (const e of Array.isArray(h.gallery) ? h.gallery : []) add(e?.file);
    }
    for (const e of settings?.defaultImages || []) add(e?.src);
    return out;
}

/**
 * Whether anything other than this card's own portrait list points at a file: another card or persona (its portraits,
 * its fallback face or its gallery), the face pool, or this card's gallery or fallback face. Before this, deleting a
 * portrait only looked at other cards' portraits, so a file the face pool also used was deleted out from under it.
 */
export function portraitUsedElsewhere(path, card, settings) {
    const p = canonicalPortraitPath(path);
    if (!p) return false;
    const holders = portraitHolders(settings);
    for (const h of holders) {
        if (!h || typeof h !== 'object') continue;
        if (canonicalPortraitPath(h.defaultPortrait) === p) return true;
        // Chosen for Tea Time and Share a Meal, by this card or another.
        if (canonicalPortraitPath(h.teaPortrait) === p) return true;
        if ((Array.isArray(h.gallery) ? h.gallery : []).some(e => canonicalPortraitPath(e?.file) === p)) return true;
        if (h === card) continue;
        if (canonicalPortraitPath(h.imageUrl) === p) return true;
        if ((h.images || []).some(i => canonicalPortraitPath(i) === p)) return true;
    }
    return (settings?.defaultImages || []).some(e => canonicalPortraitPath(e?.src) === p);
}

/**
 * Loose files in the portrait folders that nothing points at, best guesses for this card first: its own id-named
 * files, then files carrying its name the old way, then the rest (newest first within each).
 *
 * @param {object} card
 * @param {string[]} paths files on disk, oldest first, as "/user/images/<folder>/<file>"
 * @param {object} settings
 * @returns {{ path: string, reason: 'own'|'name'|'removed'|'other' }[]}
 */
export function lostPortraitCandidates(card, paths, settings) {
    const used = referencedPortraitPaths(settings);
    const own = card ? ownPortraitPrefix(card) : null;
    const byName = card && card.name ? characterImagePrefix(card.name) : null;
    const removed = new Set((card?.droppedImages || []).map(canonicalPortraitPath));
    const rank = { own: 0, name: 1, removed: 2, other: 3 };
    const out = [];
    const all = uniquePaths(paths);
    all.forEach((p, i) => {
        if (used.has(p)) return;
        const file = baseName(p);
        let reason = 'other';
        if (own && file.startsWith(own)) reason = 'own';
        else if (byName && file.startsWith(byName)) reason = 'name';
        else if (removed.has(p)) reason = 'removed';
        out.push({ path: p, reason, order: i });
    });
    out.sort((a, b) => rank[a.reason] - rank[b.reason] || b.order - a.order);
    return out.map(({ path, reason }) => ({ path, reason }));
}

/** The key a picture's bytes are remembered under, per owner: the same picture on two cards is two files, one each. */
export function ownedHashKey(owner, key) {
    return `${ownerKey(owner)}:${key}`;
}

/**
 * Which of a card's listed portraits are byte-for-byte copies of an earlier one in the list.
 *
 * @param {{ path: string, key: string }[]} entries in list order; key is a content key ('' when it could not be read)
 * @returns {string[]} the later copies
 */
export function duplicatePortraits(entries) {
    const seen = new Set();
    const copies = [];
    for (const { path, key } of Array.isArray(entries) ? entries : []) {
        if (!key) continue;
        if (seen.has(key)) copies.push(canonicalPortraitPath(path));
        else seen.add(key);
    }
    return copies;
}
