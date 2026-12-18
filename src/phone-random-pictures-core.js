/**
 * The phone drawing a picture of its own now and then (fork), the pure part.
 *
 * With "Send generated pictures" on, an unprompted text may come with a picture the character just
 * took, drawn by the phone's picture connection. It runs only after that connection passed a check
 * (ComfyUI's Check button, or a picture drawn without error), a failed random picture turns it off
 * until the next passed check, and each character sends at most `perDay` a day. On ComfyUI one
 * workflow is picked at random from the ticked pool, an NSFW one only for a character with NSFW on.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const whole = (v, lo, hi, d) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export const RANDOM_DEFAULTS = Object.freeze({ enabled: false, chance: 10, perDay: 3, pool: [] });
export const POOL_MAX = 30;

/** A saved workflow's file name as the pool keeps it, or '' when it is not one. */
function poolFile(v) {
    const s = String(v ?? '').trim();
    return /^[^\\/:*?"<>|]{1,80}\.json$/i.test(s) ? s : '';
}

/** The settings as stored: off by default; the pool holds saved workflow files, each marked SFW or NSFW. */
export function normalizeRandomPictures(raw) {
    const r = isObj(raw) ? raw : {};
    const seen = new Set();
    const pool = [];
    for (const item of Array.isArray(r.pool) ? r.pool : []) {
        const file = poolFile(item?.file);
        if (!file || seen.has(file)) continue;
        seen.add(file);
        pool.push({ file, nsfw: item.nsfw === true });
        if (pool.length >= POOL_MAX) break;
    }
    return {
        enabled: r.enabled === true,
        chance: whole(r.chance, 0, 100, RANDOM_DEFAULTS.chance),
        perDay: whole(r.perDay, 1, 20, RANDOM_DEFAULTS.perDay),
        pool,
    };
}

/** The last check of the picture connection: which mode, whether it passed, and when. */
export function normalizeImageCheck(raw) {
    const r = isObj(raw) ? raw : {};
    return { mode: String(r.mode || ''), ok: r.ok === true, at: Number.isFinite(Number(r.at)) ? Number(r.at) : 0 };
}

/**
 * Whether random pictures may be drawn now, and if not, why, in plain words.
 * @param {{ cfg: object, check: object, mode: string, drawing: boolean, ready: boolean }} input
 *   mode: the phone's picture mode now; drawing: picture drawing is on; ready: the connection is filled in
 */
export function randomReady({ cfg, check, mode, drawing, ready }) {
    const c = normalizeRandomPictures(cfg);
    const k = normalizeImageCheck(check);
    if (!c.enabled) return { ok: false, why: 'Send generated pictures is off.' };
    if (!drawing) return { ok: false, why: 'Picture drawing is off in the phone settings.' };
    if (!ready) return { ok: false, why: 'The picture connection is not filled in yet.' };
    if (k.mode !== mode || !k.at) return { ok: false, why: 'The picture connection has not passed a check yet. Press Check for ComfyUI, or draw one picture by hand.' };
    if (!k.ok) return { ok: false, why: 'The last random picture failed to draw, so random pictures wait for the next passed check. Press Check for ComfyUI, or draw one picture by hand.' };
    return { ok: true, why: '' };
}

/** Whether this character may get one more random picture today. `state` is the phone's per-contact state. */
export function underDailyCap(state, day, perDay) {
    const st = isObj(state) ? state : {};
    const count = st.randomDay === day ? Number(st.randomCount) || 0 : 0;
    return count < perDay;
}

/** The per-contact state after one more random picture today. */
export function countRandom(state, day) {
    const st = isObj(state) ? state : {};
    const count = st.randomDay === day ? Number(st.randomCount) || 0 : 0;
    return { ...st, randomDay: day, randomCount: count + 1 };
}

/**
 * One workflow from the pool, at random; NSFW ones only when `nsfwOn`. Null when none may be used.
 * @returns {{ file: string, nsfw: boolean } | null}
 */
export function pickWorkflow(pool, nsfwOn, rand = Math.random) {
    const usable = normalizeRandomPictures({ pool }).pool.filter(w => nsfwOn || !w.nsfw);
    if (!usable.length) return null;
    return usable[Math.min(usable.length - 1, Math.floor(rand() * usable.length))];
}

/** What the reply prompt tells the model about the picture it sends. */
export const RANDOM_PICTURE_PROMPT = 'With this text you also send a photo you just took of yourself. '
    + 'Make your first message a photo message: [sent a photo: a vivid description of what the picture shows], then a few words of your own.';
