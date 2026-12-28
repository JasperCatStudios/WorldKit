/**
 * Character image galleries (fork): the data, without the I/O.
 *
 * Each character card may carry a `gallery` list. It holds pictures that are not portraits: uploads and, later,
 * pictures the image generation API draws. Only paths and labels are stored, never picture data:
 *
 *   gallery: [{
 *     id: 'gi_…',
 *     file: '/user/images/world-kit-gallery/<character id>_<time>.png',
 *     category: 'selfie' | 'group' | 'object' | 'location',
 *     nsfw: false,                       // only Selfie and Group may carry it
 *     dating: true,                      // a dating app photo: shown on Spark, the phone's dating app; there only when on, never with nsfw
 *     people: [{ id: '<character id>' | 'player:<persona key>', box: { x, y, w, h } | null }],
 *     description: '',
 *     describedBy: 'hand' | 'phone',
 *     source: 'upload' | 'generated',
 *     gen: { api, workflow, prompt, seed } | null,
 *     addedAt: 0,
 *     sentAt: [],                        // the last times the phone sent it, newest last
 *   }]
 *
 * A box says where a person is in the picture, as parts of its width and height (0 to 1). Boxes are never drawn on
 * the picture: they are shown only in the editor's Tag mode, and the AI gets them as words (peopleLine).
 *
 * Pure: no DOM, no SillyTavern imports, so node can test it.
 */

export const GALLERY_FOLDER = 'world-kit-gallery';
export const GALLERY_PATH_PREFIX = `/user/images/${GALLERY_FOLDER}/`;

export const GALLERY_CATEGORIES = Object.freeze(['selfie', 'group', 'object', 'location']);
export const GALLERY_CATEGORY_LABELS = Object.freeze({ selfie: 'Selfie', group: 'Group', object: 'Object', location: 'Location' });
/** The categories that may carry the NSFW badge. */
export const NSFW_CATEGORIES = Object.freeze(['selfie', 'group']);

export const DESCRIPTION_MAX = 600;
export const SENT_KEEP = 20;
export const PEOPLE_MAX = 12;
export const GALLERY_MAX = 500;
/** A box smaller than this, in either direction, is a slip of the pointer and is dropped. */
export const BOX_MIN = 0.02;

export const PLAYER_PREFIX = 'player:';

const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const oneLine = (v) => str(v).replace(/\s+/g, ' ').trim();
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clamp01 = (v) => Math.min(1, Math.max(0, num(v)));

/** A new id for a gallery entry. */
export function newGalleryId(now = Date.now(), rand = Math.random) {
    return `gi_${now.toString(36)}${Math.floor(rand() * 1e8).toString(36)}`;
}

/** The file name (without extension) a character's gallery picture is written under: one folder, the id first. */
export function galleryFileName(owner, now = Date.now()) {
    const base = str(owner?.id || owner?.name || 'character').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'character';
    return `${base}_${now}`;
}

export function isGalleryPath(path) {
    // In the shared folder of before, or in the character's own (image-folders-core.js).
    return str(path).startsWith(GALLERY_PATH_PREFIX) || /^\/user\/images\/[A-Za-z0-9_-]+-[a-z0-9]{4,}\/[^/]+$/.test(str(path));
}

/**
 * Whether a gallery file can be shown as it is in an <img> of the phone: in the shared gallery folder, a character's own folder,
 * or any other folder under user/images (a gallery may hold pictures kept elsewhere: an older folder, a short card id), with no
 * quote, angle bracket, space or "..". The phone used to check isGalleryPath alone, so such a picture showed blank there.
 */
export function isShownImagePath(path) {
    const p = String(path ?? '');
    return /^\/user\/images\/[^"'<>\s\\]+$/.test(p) && !p.includes('..');
}

export function canBeNsfw(category) {
    return NSFW_CATEGORIES.includes(category);
}

/** A box as stored, or null when it is not one (missing, the wrong shape, or too small to mean anything). */
export function normalizeBox(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let x = clamp01(raw.x);
    let y = clamp01(raw.y);
    let w = num(raw.w);
    let h = num(raw.h);
    // A box dragged up or to the left arrives with a negative size: turn it the right way round.
    if (w < 0) { x = clamp01(x + w); w = -w; }
    if (h < 0) { y = clamp01(y + h); h = -h; }
    w = Math.min(w, 1 - x);
    h = Math.min(h, 1 - y);
    if (!(w >= BOX_MIN) || !(h >= BOX_MIN)) return null;
    const r = (n) => Math.round(n * 10000) / 10000;
    return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

/** The box two points make, in either order. */
export function boxFromPoints(a, b) {
    return normalizeBox({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
}

/**
 * The people in a picture as stored: one entry each, at most PEOPLE_MAX. An old plain list of ids reads as people
 * with no box. With `isKnown`, ids it does not know are dropped.
 */
export function normalizePeople(raw, isKnown = null) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
        const id = oneLine(typeof item === 'string' ? item : item?.id);
        if (!id || seen.has(id)) continue;
        if (isKnown && !isKnown(id)) continue;
        seen.add(id);
        out.push({ id, box: typeof item === 'object' && item ? normalizeBox(item.box) : null });
        if (out.length >= PEOPLE_MAX) break;
    }
    return out;
}

function normalizeGen(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const api = ['comfy', 'openai', 'openrouter', 'sd'].includes(raw.api) ? raw.api : '';
    if (!api) return null;
    return { api, workflow: oneLine(raw.workflow).slice(0, 200), prompt: str(raw.prompt).slice(0, 4000), seed: Math.trunc(num(raw.seed)) };
}

/**
 * One entry as stored, or null when it has no picture file. Rules: an unknown category becomes Selfie; the NSFW badge
 * is cleared on Object and Location; people are deduplicated (and, with `isKnown`, only known ids are kept); sentAt
 * keeps the last SENT_KEEP times.
 */
export function normalizeGalleryEntry(raw, { isKnown = null, now = Date.now() } = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const file = str(raw.file).trim();
    if (!file || !(file.startsWith('/user/images/') || file.startsWith('data:image/'))) return null;
    const category = GALLERY_CATEGORIES.includes(raw.category) ? raw.category : 'selfie';
    const nsfw = canBeNsfw(category) && raw.nsfw === true;
    const sentAt = (Array.isArray(raw.sentAt) ? raw.sentAt : []).map(Number).filter(Number.isFinite).sort((a, b) => a - b).slice(-SENT_KEEP);
    return {
        id: /^gi_[\w]+$/.test(str(raw.id)) ? raw.id : newGalleryId(now),
        file,
        category,
        nsfw,
        ...(raw.dating === true && !nsfw ? { dating: true } : {}),
        people: normalizePeople(raw.people, isKnown),
        description: str(raw.description).trim().slice(0, DESCRIPTION_MAX),
        describedBy: raw.describedBy === 'phone' ? 'phone' : 'hand',
        source: raw.source === 'generated' ? 'generated' : 'upload',
        gen: normalizeGen(raw.gen),
        addedAt: num(raw.addedAt, now) || now,
        sentAt,
    };
}

/** A whole gallery as stored: valid entries only, one per id and per file, at most GALLERY_MAX. */
export function normalizeGallery(raw, options = {}) {
    const out = [];
    const ids = new Set();
    const files = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
        const entry = normalizeGalleryEntry(item, options);
        if (!entry || files.has(entry.file)) continue;
        while (ids.has(entry.id)) entry.id = newGalleryId(entry.addedAt + ids.size + 1);
        ids.add(entry.id);
        files.add(entry.file);
        out.push(entry);
        if (out.length >= GALLERY_MAX) break;
    }
    return out;
}

/** A new entry for a picture just saved. */
export function makeGalleryEntry(file, { now = Date.now(), category = 'selfie', source = 'upload', gen = null, people = [], nsfw = false, dating = false } = {}) {
    return normalizeGalleryEntry({ file, category, source, gen, people, nsfw: nsfw === true, dating, addedAt: now }, { now });
}

/** The entry with another category; a badge the new one cannot carry is cleared. */
export function withCategory(entry, category) {
    const next = GALLERY_CATEGORIES.includes(category) ? category : 'selfie';
    return { ...entry, category: next, nsfw: canBeNsfw(next) && entry.nsfw === true };
}

/** The entry with the NSFW badge on or off. Object and Location never take it. */
export function withNsfw(entry, on) {
    const nsfw = canBeNsfw(entry.category) && on === true;
    const { dating, ...rest } = entry;
    return { ...rest, nsfw, ...(dating && !nsfw ? { dating: true } : {}) };
}

/** The entry marked as a dating app photo, or not. An NSFW picture never is one. */
export function withDating(entry, on) {
    const { dating, ...rest } = entry;
    return on === true && !entry.nsfw ? { ...rest, dating: true } : rest;
}

/** The pictures of a gallery that show on Spark, the phone's dating app: newest first. */
export function datingPhotos(gallery) {
    return (Array.isArray(gallery) ? gallery : []).filter(e => e?.dating === true && !e.nsfw && e.file).sort((a, b) => num(b.addedAt) - num(a.addedAt));
}

/** The entry with a person added (no box), or unchanged when they are already in it or it is full. */
export function withPerson(entry, id) {
    const key = oneLine(id);
    if (!key || entry.people.some(p => p.id === key) || entry.people.length >= PEOPLE_MAX) return entry;
    return { ...entry, people: [...entry.people, { id: key, box: null }] };
}

export function withoutPerson(entry, id) {
    return { ...entry, people: entry.people.filter(p => p.id !== id) };
}

/** The entry with a person's box set (adding the person when needed) or cleared (box null). */
export function withBox(entry, id, box) {
    const key = oneLine(id);
    if (!key) return entry;
    const b = box === null ? null : normalizeBox(box);
    if (box !== null && !b) return entry;
    const has = entry.people.some(p => p.id === key);
    if (!has && entry.people.length >= PEOPLE_MAX) return entry;
    const people = has ? entry.people.map(p => (p.id === key ? { ...p, box: b } : p)) : [...entry.people, { id: key, box: b }];
    return { ...entry, people };
}

/* ---- how the picture is told to the AI ----------------------------------------------- */

/** Where a box is across the picture: left, middle or right, by its centre. */
export function sideOf(box) {
    const centre = box.x + box.w / 2;
    if (centre < 0.36) return 'Left';
    if (centre > 0.64) return 'Right';
    return 'Middle';
}

/**
 * Who is where, as plain words for the AI, people with a box ordered left to right:
 *   "Left, nearest: Astrid. Right, further back: Agnes. Also in it: Mira."
 * Nearer means a bigger box. With one boxed person only the side is given. `nameOf(id)` turns an id into the name
 * the AI should read; an id it gives no name for is left out.
 */
export function peopleLine(entry, nameOf) {
    const named = (entry?.people || []).map(p => ({ ...p, name: oneLine(nameOf?.(p.id)) })).filter(p => p.name);
    const boxed = named.filter(p => p.box).map(p => ({ ...p, area: p.box.w * p.box.h }));
    boxed.sort((a, b) => (a.box.x + a.box.w / 2) - (b.box.x + b.box.w / 2));
    const parts = [];
    if (boxed.length) {
        const biggest = Math.max(...boxed.map(p => p.area));
        const depthMatters = boxed.length > 1 && boxed.some(p => p.area < biggest * 0.6);
        for (const p of boxed) {
            const depth = !depthMatters ? '' : p.area >= biggest * 0.85 ? ', nearest' : ', further back';
            parts.push(`${sideOf(p.box)}${depth}: ${p.name}.`);
        }
    }
    const loose = named.filter(p => !p.box).map(p => p.name);
    if (loose.length) parts.push(`${boxed.length ? 'Also in it' : 'In it'}: ${loose.join(', ')}.`);
    return parts.join(' ');
}

/** The whole picture as the AI reads it: its kind, who is where, and the description. */
export function describeForAI(entry, nameOf) {
    if (!entry) return '';
    const kind = { selfie: 'A selfie', group: 'A group picture', object: 'A picture of an object', location: 'A picture of a place' }[entry.category] || 'A picture';
    const who = peopleLine(entry, nameOf);
    const what = oneLine(entry.description);
    return [`${kind}.`, who, what].filter(Boolean).join(' ');
}

/* ---- the NSFW rule, in one place --------------------------------------------------- */

/**
 * Whether a picture may be sent or used. A safe picture always may. An NSFW one only when its owner and every
 * character tagged in it have NSFW on (`nsfwOn(id)`); the player is never asked.
 */
export function nsfwAllowed(entry, ownerId, nsfwOn) {
    if (!entry?.nsfw) return true;
    const ids = [ownerId, ...(entry.people || []).map(p => p.id)].filter(id => id && !String(id).startsWith(PLAYER_PREFIX));
    return ids.every(id => nsfwOn?.(id) === true);
}

/* ---- the grid ------------------------------------------------------------------------ */

export const GALLERY_FILTERS = Object.freeze(['all', ...GALLERY_CATEGORIES, 'dating', 'appears']);
export const NSFW_FILTERS = Object.freeze(['show', 'hide', 'only']);

/**
 * The pictures to show for a filter. `own` is the character's gallery; `appears` is pictures in other galleries that
 * tag this character, as [{ owner, entry }]. Newest first.
 */
export function filterGallery(own, { category = 'all', nsfw = 'show', appears = [] } = {}) {
    let list = category === 'appears'
        ? appears.map(a => ({ entry: a.entry, owner: a.owner, own: false }))
        : (own || []).map(entry => ({ entry, owner: null, own: true }));
    if (GALLERY_CATEGORIES.includes(category)) list = list.filter(x => x.entry.category === category);
    if (category === 'dating') list = list.filter(x => x.entry.dating);
    if (nsfw === 'hide') list = list.filter(x => !x.entry.nsfw);
    else if (nsfw === 'only') list = list.filter(x => x.entry.nsfw);
    return list.sort((a, b) => b.entry.addedAt - a.entry.addedAt);
}

/** Pictures in other characters' galleries that tag `id`, as [{ owner, entry }]. */
export function appearancesOf(id, characters) {
    const out = [];
    for (const owner of characters || []) {
        if (!owner || owner.id === id || !Array.isArray(owner.gallery)) continue;
        for (const entry of owner.gallery) if (entry?.people?.some(p => p.id === id)) out.push({ owner, entry });
    }
    return out;
}

/** Every gallery file any card points at, so a portrait cleanup never takes one. */
export function galleryPaths(holders) {
    const out = new Set();
    for (const h of holders || []) for (const e of Array.isArray(h?.gallery) ? h.gallery : []) if (e?.file) out.add(String(e.file));
    return out;
}

/* ---- the NSFW switch per character (kept in the phone's settings) -------------------- */

/** The phone's NSFW switches: character id → true. Anything else is off, so off is the default. */
export function normalizeNsfwSwitches(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, on] of Object.entries(raw)) {
        const key = String(id || '').trim();
        if (key && on === true && !key.startsWith(PLAYER_PREFIX)) out[key] = true;
    }
    return out;
}

/* ---- Describe: the phone's connection writes the description ------------------------ */

/**
 * The request Describe sends with the picture. The model is given who is where as words, so it
 * writes the names it is told and no pronouns.
 */
export function describeRequest(entry, nameOf) {
    const kind = { selfie: 'a selfie', group: 'a group picture', object: 'a picture of an object', location: 'a picture of a place' }[entry?.category] || 'a picture';
    const who = peopleLine(entry, nameOf);
    const system = 'You describe pictures for a story app. Do not roleplay, do not use a character voice, and do not add anything you cannot see.';
    const user = [
        `This is ${kind}.`,
        who ? `Who is in it, from the person who tagged it: ${who}` : '',
        'Describe what is in the attached picture in one to three plain sentences, at most 80 words.',
        who ? 'Use the names given, never he, she or they in their place, and say what each named person is doing.' : 'Do not guess anyone\'s name.',
        'Write only the description. If you cannot see an attached picture, answer exactly: NO IMAGE VISIBLE.',
    ].filter(Boolean).join('\n');
    return { system, user };
}

/**
 * The model's answer as a description: reasoning blocks and wrapping quotes taken off, one line,
 * at most DESCRIPTION_MAX characters. '' when the model says it saw no picture.
 */
export function cleanDescription(text) {
    let t = String(text ?? '')
        .replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, '')
        .replace(/^[\s\S]*<\/(think|thinking|reasoning)>/i, '')
        .replace(/^\s*(description|here is (a|the) description)\s*:\s*/i, '');
    t = oneLine(t).replace(/^["“'](.*)["”']$/s, '$1').trim();
    if (!t || /NO IMAGE VISIBLE/i.test(t)) return '';
    if (t.length > DESCRIPTION_MAX) {
        const cut = t.slice(0, DESCRIPTION_MAX);
        const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
        t = end > DESCRIPTION_MAX / 2 ? cut.slice(0, end + 1) : cut.trim();
    }
    return t;
}

/* ---- pictures the phone draws --------------------------------------------------------- */

/**
 * The WorldKit character a phone contact is, by name: the one character whose name matches, case
 * ignored. null when no one or more than one matches, so a picture never lands in the wrong gallery.
 */
export function characterByName(name, characters) {
    const want = oneLine(name).toLowerCase();
    if (!want) return null;
    const hits = (characters || []).filter(c => c && c.id && oneLine(c.name).toLowerCase() === want);
    return hits.length === 1 ? hits[0] : null;
}

/**
 * How a picture the phone drew is filed: a picture of the character is a Selfie with them in it; a
 * picture of a thing or a drawing is an Object. It is never marked NSFW here (phase 4 marks pictures
 * from an NSFW workflow).
 */
export function drawnPictureOptions(ownerId, { mode = 'character', api = '', prompt = '', workflow = '', nsfw = false } = {}) {
    const ofThem = mode !== 'object' && mode !== 'creative';
    return {
        category: ofThem ? 'selfie' : 'object',
        // the NSFW mark of the workflow that drew it; an object picture never carries it
        nsfw: ofThem && nsfw === true,
        source: 'generated',
        people: ofThem && ownerId ? [{ id: String(ownerId), box: null }] : [],
        gen: { api, workflow, prompt },
    };
}

/* ---- the phone sending gallery pictures --------------------------------------------- */

export const SEND_DEFAULTS = Object.freeze({ enabled: false, chance: 20, notWithinDays: 3 });
const DAY_MS = 24 * 60 * 60 * 1000;

/** The phone's "Send gallery pictures" settings as stored: off by default, a chance of 0 to 100, 0 to 30 days. */
export function normalizeGallerySending(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const whole = (v, lo, hi, d) => {
        const n = Math.round(Number(v));
        return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    };
    return {
        enabled: r.enabled === true,
        chance: whole(r.chance, 0, 100, SEND_DEFAULTS.chance),
        notWithinDays: whole(r.notWithinDays, 0, 30, SEND_DEFAULTS.notWithinDays),
    };
}

/**
 * The pictures a character may send now: allowed by the NSFW rule, of the category asked for (any when none is),
 * and not sent in the last `notWithinDays` days.
 */
export function sendablePictures(list, ownerId, nsfwOn, { now = Date.now(), notWithinDays = SEND_DEFAULTS.notWithinDays, category = '' } = {}) {
    const since = now - Math.max(0, Number(notWithinDays) || 0) * DAY_MS;
    return (Array.isArray(list) ? list : []).filter(e => e && e.file
        && (!category || e.category === category)
        && nsfwAllowed(e, ownerId, nsfwOn)
        && !(e.sentAt || []).some(t => t > since));
}

/** One of the sendable pictures, picked at random, or null when there is none. */
export function pickSendable(list, ownerId, nsfwOn, options = {}, rand = Math.random) {
    const pool = sendablePictures(list, ownerId, nsfwOn, options);
    if (!pool.length) return null;
    return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/** The entry with one more time it was sent; only the last SENT_KEEP are kept. */
export function withSent(entry, now = Date.now()) {
    return { ...entry, sentAt: [...(entry.sentAt || []), now].sort((a, b) => a - b).slice(-SENT_KEEP) };
}

/**
 * The phone message for a gallery picture: the photo tag holding what the AI reads of the picture, then the words
 * the character wrote with it. A photo tag the model wrote itself is replaced, its words kept.
 */
export function galleryPhotoText(entry, nameOf, words = '') {
    const seen = describeForAI(entry, nameOf).replace(/[[\]]/g, '').trim() || 'a photo';
    const rest = oneLine(words).replace(/\[\s*sent an? (?:photo|picture|pic|image|selfie)[^\]]*\]/gi, '').trim();
    return rest ? `[sent a photo: ${seen}] ${rest}` : `[sent a photo: ${seen}]`;
}

/** What the reply prompt tells the model about the picture it is sending. */
export function galleryPhotoPrompt(entry, nameOf) {
    const seen = describeForAI(entry, nameOf);
    return `You are sending a picture from your own phone's gallery with this text. The picture: ${seen} `
        + 'Write only the words that go with it, as a short text. Do not write a photo tag or describe the picture again: it is attached for you.';
}
