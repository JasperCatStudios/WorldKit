/**
 * Life photos (fork): people on the phone take pictures of what is around them (their dinner, a view, a stray cat, something
 * broken), never of themselves or anybody else. They go with posts on Buzz and with texts nobody asked for. The AI that writes
 * the post or the text describes the photo; NanoGPT draws it with one of the models its subscription includes, a number of
 * pictures a day. Pictures of characters stay with the phone's own picture connection.
 *
 * Pure: modules/phone/life-photos.js draws, saves and shows the settings.
 */

/** The picture models that a NanoGPT subscription includes (its own list, December 2026). No other model is ever asked. */
export const LIFE_MODELS = Object.freeze([['z-image-turbo', 'Z Image Turbo'], ['qwen-image', 'Qwen Image'], ['hidream', 'HiDream'], ['chroma', 'Chroma']]);
export const LIFE_STYLE = 'anime style illustration, painted background art, clean line art, soft natural light';
export const LIFE_DEFAULTS = Object.freeze({ enabled: false, model: 'z-image-turbo', buzz: true, texts: true, chance: 25, perDay: 30, style: LIFE_STYLE });
/** After a picture that failed, nothing is drawn by itself for this long. */
export const LIFE_PAUSE_MS = 60 * 60000;
/** At most so many photos in one batch of Buzz posts. */
export const LIFE_PER_BATCH = 2;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const whole = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : d; };
const flat = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function normalizeLife(raw) {
    const r = isObj(raw) ? raw : {}; const D = LIFE_DEFAULTS;
    return {
        enabled: r.enabled === true, model: LIFE_MODELS.some(([id]) => id === r.model) ? r.model : D.model,
        buzz: r.buzz !== false, texts: r.texts !== false,
        chance: whole(r.chance, 0, 100, D.chance), perDay: whole(r.perDay, 1, 100, D.perDay),
        style: typeof r.style === 'string' ? flat(r.style, 300) : D.style,
    };
}

/** What was drawn today, and the last failure. NanoGPT counts its days in UTC, so this does too. */
export function normalizeLifeState(raw, now = Date.now()) {
    const r = isObj(raw) ? raw : {}; const day = new Date(now).toISOString().slice(0, 10);
    return { day, count: r.day === day ? whole(r.count, 0, 1000, 0) : 0, failAt: Number(r.failAt) || 0, why: flat(r.why, 300) };
}

/** How many photos may still be taken by themselves now, for posts ('buzz') or texts. */
export function lifeLeft(cfg, state, kind, now = Date.now()) {
    const c = normalizeLife(cfg); const s = normalizeLifeState(state, now);
    if (!c.enabled || !c[kind] || (s.failAt && now - s.failAt < LIFE_PAUSE_MS)) return 0;
    return Math.max(0, c.perDay - s.count);
}

/** What the photo shows, or '' when it is a picture of a person after all: that is not for this. */
export function lifeShot(text) {
    const s = flat(String(text ?? '').replace(/[[\]]/g, ''), 600);
    return /\bselfies?\b|\bmirror (shot|pic|photo)|\b(photo|picture|portrait|pic|shot) of (myself|me|himself|herself|themselves|themself)\b/i.test(s) ? '' : s;
}

/** The words for the picture model (it reads 1200 characters). The look comes first and last, and the word photo is left out: with it the model draws a real photograph whatever the look says. */
export function lifeDrawPrompt(shot, style = LIFE_STYLE) {
    const look = flat(style, 300).replace(/[.\s]+$/, '');
    return [look ? `${look}.` : '', `${flat(shot, 600).replace(/[.\s]+$/, '')}.`, 'No people, no faces, no hands, no text, no watermark.', look ? `The whole picture is in this look: ${look.slice(0, 120)}.` : ''].filter(Boolean).join(' ').slice(0, 1200);
}

const WHAT = 'something from their own day or from what just happened: their food, a view, the weather, an animal, a room, a thing they made, found or broke. Never a person or a selfie. Describe only what can be seen, with the place and the light, in one or two sentences';

/** The line in the request for Buzz posts. `most`: how many posts may have one. */
export const lifeBuzzRule = (most) => (most > 0
    ? ` Up to ${most} of the posts may come with a photo that person just took, of ${WHAT}. Then end the post with it, like [photo: a bowl of rice with honey and cheese on a small kitchen table, evening sun through the window], and let the post go with it. One picture for each post at most.`
    : '');

/** With a text nobody asked for. */
export const LIFE_TEXT_PROMPT = `With this text you also send a photo you just took, of ${WHAT.replace(/their|they/g, (w) => (w === 'they' ? 'you' : 'your'))}. `
    + 'Write the first message as the photo: [sent a photo: what it shows], and after the bracket a few words of your own about it. It is about the reason you are writing, or simply something you wanted to show.';

/** A post's own [photo: ...], and the post without it. */
export function takePhotoTag(text) {
    const m = /\[\s*photo\s*:\s*([^\]]*)\]?/i.exec(String(text ?? ''));
    return m ? { text: String(text).replace(m[0], ' ').replace(/\s+/g, ' ').trim(), shot: lifeShot(m[1]) } : { text: String(text ?? ''), shot: '' };
}

/** The kind of picture in base64, by its first bytes. */
export const pictureFormat = (b64) => (/^iVBOR/.test(b64) ? 'png' : /^UklGR/.test(b64) ? 'webp' : 'jpg');
