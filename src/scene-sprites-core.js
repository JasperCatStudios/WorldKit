import { splitBySpeaker, FEELING_FAMILIES, stemOf } from './cognition-emotion-core.js';

/**
 * Scene sprites, the rules (fork). Pure: no DOM and no SillyTavern imports, so node can test it. The browser side is
 * scene-sprites.js, the settings section ui-scene-sprites.js.
 *
 * SillyTavern's Character Expressions shows one sprite for the card you are chatting with, beside the chat. WorldKit's
 * cast is many people voiced by one card, so this shows a sprite for each of them who is in the scene (scene-cast.js,
 * from the speaker tags), side by side, with their expression from their own newest lines.
 *
 * The pictures are SillyTavern's own sprite folders (characters/<folder>/<label>.png, read with /api/sprites/get), so a
 * folder is never copied: any number of WorldKit characters can name the same one, as the Seraphina test cast does.
 * Pictures are added and deleted only through SillyTavern's own sprite endpoints, and only after asking (see the end of
 * this file); WorldKit never renames or moves a sprite file.
 */

/** SillyTavern's 28 default expression labels, the ones Seraphina's sprites are named after. */
export const SPRITE_LABELS = Object.freeze([
    'admiration', 'amusement', 'anger', 'annoyance', 'approval', 'caring', 'confusion', 'curiosity', 'desire',
    'disappointment', 'disapproval', 'disgust', 'embarrassment', 'excitement', 'fear', 'gratitude', 'grief', 'joy',
    'love', 'nervousness', 'optimism', 'pride', 'realization', 'relief', 'remorse', 'sadness', 'surprise', 'neutral',
]);

/**
 * A label as kept: lower case, and only what SillyTavern allows in a custom expression's name (a to z, 0 to 9, - and
 * _), or '' for anything else. A classifier that answers in words ("Joy") is read the same way.
 */
export function normLabel(raw) {
    const s = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, '_');
    return /^[a-z0-9_-]{1,40}$/.test(s) ? s : '';
}

/** The expressions on offer: the 28, then your custom expressions from Character Expressions, each once. */
export function spriteLabels(custom = []) {
    const extra = (Array.isArray(custom) ? custom : []).map(normLabel).filter(l => l && !SPRITE_LABELS.includes(l));
    return [...SPRITE_LABELS, ...new Set(extra)];
}

/**
 * Whether a name can be a new custom expression, by SillyTavern's own rules: a to z, 0 to 9, - and _ only; not one of
 * the 28 and not starting with one (SillyTavern reads "joyful.png" as joy); not one already there.
 * @returns {{ ok: boolean, name: string, reason: string }}
 */
export function checkCustomName(raw, custom = []) {
    const name = String(raw ?? '').trim().toLowerCase();
    if (!name) return { ok: false, name, reason: 'Type a name first.' };
    if (!/^[a-z0-9_-]+$/.test(name)) return { ok: false, name, reason: 'Use only letters a to z, numbers, - and _ (no spaces).' };
    if (SPRITE_LABELS.includes(name) || SPRITE_LABELS.some(x => name.startsWith(x))) return { ok: false, name, reason: `"${name}" is one of the 28 expressions or starts with one, which SillyTavern does not allow for a custom expression.` };
    if ((custom || []).map(x => String(x).toLowerCase()).includes(name)) return { ok: false, name, reason: `"${name}" is already a custom expression.` };
    return { ok: true, name, reason: '' };
}

export const SPRITE_AREAS = Object.freeze(['left', 'right', 'screen']);
export const SPRITE_ALIGNS = Object.freeze(['center', 'start', 'end']);
export const SPRITE_ORDERS = Object.freeze(['joined', 'name', 'custom']);
/** Where an expression comes from: SillyTavern's classifier (or Cognition's, which is the same one), delivery tags, or always the fallback. */
export const SPRITE_SOURCES = Object.freeze(['classifier', 'tags', 'none']);

/** How many sprites show at once unless you choose otherwise, and how many a phone has room for. */
export const MAX_SHOWN_DEFAULT = 5;
export const MAX_SHOWN_PHONE = 5;

/** How far back the chat is read for each person's newest lines. */
export const LINES_LOOKBACK = 40;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, lo, hi, dflt) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, Math.round(n)));
};
const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);

/** One character's own placement: a nudge from their place in the row, a size and a mirror. */
export function repairPlacement(raw) {
    const p = isObj(raw) ? raw : {};
    return { x: num(p.x, -3000, 3000, 0), y: num(p.y, -2000, 2000, 0), scale: num(p.scale, 20, 300, 100), flip: p.flip === true };
}

/** Whether a placement is the default one (and so need not be kept). */
export const isDefaultPlacement = (p) => !p || (p.x === 0 && p.y === 0 && p.scale === 100 && !p.flip);

/**
 * The settings, repaired in place (a reference taken earlier stays live). An empty object is every default, which is off.
 * Kept under settings.scene.sprites.
 */
export function repairSpriteSettings(raw) {
    const s = isObj(raw) ? raw : {};
    s.enabled = s.enabled === true;
    s.area = pick(s.area, SPRITE_AREAS, 'left');
    s.align = pick(s.align, SPRITE_ALIGNS, 'center');
    s.heightPct = num(s.heightPct, 15, 100, 55);
    s.spacing = num(s.spacing, -600, 600, 0);
    s.offsetX = num(s.offsetX, -3000, 3000, 0);
    s.offsetY = num(s.offsetY, -2000, 2000, 0);
    // Five by default, which is also what a phone has room for. A 6 nobody chose is the first version's default, so it
    // becomes 5; a number you set yourself (maxShownSet) stays.
    s.maxShownSet = s.maxShownSet === true;
    if (!s.maxShownSet && s.maxShown === 6) s.maxShown = MAX_SHOWN_DEFAULT;
    s.maxShown = num(s.maxShown, 1, 12, MAX_SHOWN_DEFAULT);
    s.order = pick(s.order, SPRITE_ORDERS, 'joined');
    s.customOrder = Array.isArray(s.customOrder) ? [...new Set(s.customOrder.filter(id => typeof id === 'string' && id))] : [];
    s.source = pick(s.source, SPRITE_SOURCES, 'classifier');
    // Any label, a custom expression's too; a fallback with no picture in a folder falls to neutral there (chooseSprite).
    s.fallback = normLabel(s.fallback) || 'neutral';
    s.focusLatest = s.focusLatest !== false;
    s.dim = num(s.dim, 0, 90, 30);
    s.hideSillyTavern = s.hideSillyTavern !== false;
    s.fx = repairSpriteFx(s.fx);
    const place = isObj(s.place) ? s.place : {};
    s.place = {};
    for (const [id, p] of Object.entries(place)) {
        if (!id || id.length > 80) continue;
        const fixed = repairPlacement(p);
        if (!isDefaultPlacement(fixed)) s.place[id] = fixed;
    }
    return s;
}

/** A fresh, repaired copy (for tests and for reading without touching). */
export function normalizeSpriteSettings(raw) {
    return repairSpriteSettings(isObj(raw) ? JSON.parse(JSON.stringify(raw)) : {});
}

/**
 * The SillyTavern sprite folder a card uses: its own Sprite folder field, or else a folder named after the card, the
 * way SillyTavern names a character's own folder. "Seraphina" and "Seraphina/winter" (a subfolder) are both folders.
 */
export function folderFor(card) {
    const own = String(card?.spriteFolder ?? '').trim().replace(/^\/+|\/+$/g, '');
    if (own) return own;
    return String(card?.name ?? '').trim();
}

/** A sprite folder name as typed, cleaned: no leading or trailing slashes, no "..", at most 200 characters. */
export function cleanFolder(raw) {
    const s = String(raw ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (s.split('/').some(part => part === '..' || part === '.')) return '';
    return s.slice(0, 200);
}

/* ---- which expression -------------------------------------------------------------------------------------- */

/** Delivery tags (and ElevenLabs' emotion tags) that are no word of a feeling family, to the nearest label. */
const TAG_WORDS = Object.freeze({
    shout: 'anger', snarl: 'anger', seething: 'anger', mad: 'anger', aggressive: 'anger', ominous: 'anger',
    sneer: 'disapproval', critical: 'disapproval', bite: 'annoyance', bitter: 'annoyance', stressed: 'nervousness',
    cry: 'sadness', sobbing: 'sadness', wistful: 'sadness', resigned: 'disappointment', sigh: 'disappointment',
    pleading: 'fear', trembling: 'fear', threatened: 'fear', vulnerable: 'nervousness', uncertain: 'confusion',
    flirtatious: 'desire', intimate: 'love', reverent: 'admiration', defiant: 'pride', powerful: 'pride', command: 'pride',
    repelled: 'disgust', laugh: 'amusement', giggle: 'amusement', dreamy: 'joy', startled: 'surprise', amazed: 'surprise',
    steady: 'neutral', deadpan: 'neutral', bored: 'neutral', tired: 'neutral', busy: 'neutral',
});

/**
 * The label nearest a word: one of the 28 or of `labels` (your custom expressions) itself, a delivery tag's, or the
 * feeling family it belongs to. '' when none.
 */
export function labelForWord(word, labels = SPRITE_LABELS) {
    const w = normLabel(word);
    if (!w) return '';
    if (SPRITE_LABELS.includes(w) || (labels || []).includes(w)) return w;
    if (TAG_WORDS[w]) return TAG_WORDS[w];
    const stem = stemOf(w);
    if (stem.length < 3) return '';
    for (const [label, words] of Object.entries(FEELING_FAMILIES)) {
        if (words.some(x => stemOf(x) === stem)) return label;
    }
    return '';
}

/**
 * The feeling a person's lines show by their tags: the last opening tag, [excited], [anger] or a custom [smug], that names one.
 * Closing tags ([/excited]) and tags that name no feeling ([whisper]) are passed over.
 */
export function labelFromTags(text, labels = SPRITE_LABELS) {
    const tags = [...String(text ?? '').matchAll(/\[([A-Za-z][A-Za-z0-9 _-]{0,30})\]/g)].map(m => m[1]);
    for (let i = tags.length - 1; i >= 0; i--) {
        const label = labelForWord(tags[i], labels);
        if (label) return label;
    }
    return '';
}

/**
 * Each person's newest lines in the chat: for every name a speaker tag gives (resolved to their card name by
 * `resolve`), the text of their part in the newest message they speak in.
 *
 * @param {object[]} chat SillyTavern's chat array
 * @param {{ marker?: { open: string, close: string }, resolve?: (name: string) => string, lookback?: number }} [options]
 * @returns {Map<string, { name: string, text: string, messageId: number, at: number }>} keyed by the lower-cased card name
 */
export function latestParts(chat, { marker = {}, resolve = (n) => n, lookback = LINES_LOOKBACK } = {}) {
    const out = new Map();
    const list = Array.isArray(chat) ? chat : [];
    const stop = Math.max(0, list.length - Math.max(1, lookback));
    for (let i = list.length - 1; i >= stop; i--) {
        const m = list[i];
        if (!m || m.is_system) continue;
        // Text before the first tag belongs to nobody in the cast (the narrator card, or you).
        const parts = splitBySpeaker(String(m.mes ?? ''), marker, '');
        parts.forEach((part, n) => {
            const name = String(resolve(part.name) || '').trim();
            const key = name.toLowerCase();
            if (!name || out.has(key)) return;
            // `at` orders speakers within one message too: whoever speaks later in it spoke more recently.
            out.set(key, { name, text: part.text, messageId: i, at: i + (n + 1) / (parts.length + 1) });
        });
    }
    return out;
}

/**
 * Which label to show: the newer of what the classifier said and what the tags say, else the fallback.
 * A classified label and a tagged one from the same message: the tag's, since the story model chose it for that line.
 *
 * @param {{ classified?: { label: string, messageId: number }|null, tagged?: { label: string, messageId: number }|null, fallback?: string }} input
 */
export function pickLabel({ classified = null, tagged = null, fallback = 'neutral' } = {}) {
    const c = classified?.label ? { label: normLabel(classified.label), at: Number(classified.messageId ?? -1) } : null;
    const t = tagged?.label ? { label: normLabel(tagged.label), at: Number(tagged.messageId ?? -1) } : null;
    if (c?.label && t?.label) return t.at >= c.at ? t.label : c.label;
    return c?.label || t?.label || fallback || 'neutral';
}

/**
 * The sprite to show for a label from a folder's list ({ label, path }[], as /api/sprites/get gives it). A label the
 * folder lacks falls back to its feeling family's label, then to the fallback, then to neutral, then to the first
 * sprite there is. Of several sprites for one label, the one named exactly after it is the main one.
 *
 * @returns {{ label: string, path: string, mirrored: boolean }|null}
 */
export function chooseSprite(sprites, label, fallback = 'neutral') {
    const list = (Array.isArray(sprites) ? sprites : []).filter(s => s && s.label && s.path);
    if (!list.length) return null;
    const of = (l) => {
        const all = list.filter(s => String(s.label).toLowerCase() === l);
        if (!all.length) return null;
        const base = (p) => String(p).split('?')[0].split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
        return all.find(s => base(s.path) === l) || all[0];
    };
    const wanted = normLabel(label);
    for (const l of [wanted, labelForWord(pairAction(wanted)?.action || wanted), normLabel(fallback), 'neutral']) {
        if (!l) continue;
        const h = of(l);
        if (h) return { label: l, path: h.path, mirrored: false };
    }
    return { label: String(list[0].label).toLowerCase(), path: list[0].path, mirrored: false };
}

/** A message number from a map or a plain object of them, or undefined. */
const spokeAt = (m, k) => {
    const v = m instanceof Map ? m.get(k) : m?.[k];
    return Number.isFinite(v) ? v : undefined;
};

/* ---- who shows, in which order ----------------------------------------------------------------------------- */

/**
 * The people to draw, in order from left to right: everyone in the scene who has a card, in the order they joined,
 * by name, or in your own order; at most `maxShown` of them, keeping whoever spoke most recently when there are more.
 *
 * @param {{ id: string, name: string }[]} people the scene's cast with their cards, in the order they joined
 * @param {{ order: string, customOrder: string[], maxShown: number }} settings
 * @param {Map<string, number>|Record<string, number>} [lastSpoke] lower-cased name to the message they last spoke in
 */
export function orderCast(people, settings, lastSpoke = new Map()) {
    const spoke = (p) => {
        const v = spokeAt(lastSpoke, p.id) ?? spokeAt(lastSpoke, String(p.name).toLowerCase());
        return Number.isFinite(v) ? v : -1;
    };
    const list = (people || []).filter(p => p?.id && p?.name);
    let kept = list;
    const max = Math.max(1, settings?.maxShown ?? MAX_SHOWN_DEFAULT);
    if (list.length > max) {
        const recent = list.map((p, i) => ({ p, i, at: spoke(p) })).sort((a, b) => b.at - a.at || a.i - b.i).slice(0, max);
        const keep = new Set(recent.map(r => r.p.id));
        kept = list.filter(p => keep.has(p.id));
    }
    if (settings?.order === 'name') return [...kept].sort((a, b) => a.name.localeCompare(b.name));
    if (settings?.order === 'custom') {
        const rank = new Map((settings.customOrder || []).map((id, i) => [id, i]));
        return kept.map((p, i) => ({ p, i })).sort((a, b) => (rank.get(a.p.id) ?? 1e6 + a.i) - (rank.get(b.p.id) ?? 1e6 + b.i)).map(x => x.p);
    }
    return kept;
}

/** The order the custom list should hold after moving one person a step left (-1) or right (+1). */
export function moveInOrder(customOrder, ids, id, step) {
    const order = [...(customOrder || []).filter(x => ids.includes(x)), ...ids.filter(x => !(customOrder || []).includes(x))];
    const i = order.indexOf(id);
    const j = i + step;
    if (i < 0 || j < 0 || j >= order.length) return order;
    [order[i], order[j]] = [order[j], order[i]];
    return order;
}

/* ---- where each one goes ----------------------------------------------------------------------------------- */

/**
 * The area beside the chat that the row of sprites sits in, from the window's width and the chat column's edges.
 * When the chosen side has no room (a phone, or a chat as wide as the window), the whole width is used.
 *
 * @param {'left'|'right'|'screen'} area
 * @param {{ viewport: number, chatLeft: number, chatRight: number }} box
 * @returns {{ left: number, width: number, side: string }}
 */
export function spriteArea(area, { viewport, chatLeft, chatRight }) {
    const vw = Math.max(0, Number(viewport) || 0);
    const left = Math.max(0, Math.min(vw, Number(chatLeft) || 0));
    const right = Math.max(left, Math.min(vw, Number(chatRight) || vw));
    const room = (w) => w >= 120;
    if (area === 'left' && room(left)) return { left: 0, width: left, side: 'left' };
    if (area === 'right' && room(vw - right)) return { left: right, width: vw - right, side: 'right' };
    return { left: 0, width: vw, side: 'screen' };
}

/**
 * Where each sprite goes. The row is laid out left to right with `spacing` pixels between sprites (negative overlaps
 * them), aligned in the area, then moved by the row's offset and each sprite's own nudge. A row wider than the area is
 * squeezed to fit by overlapping, the way SillyTavern's group sprites do, before any offset or nudge is added.
 *
 * @param {{ area: { left: number, width: number }, items: { key: string, width: number, height: number }[],
 *   spacing?: number, align?: string, offsetX?: number, offsetY?: number,
 *   place?: Record<string, { x: number, y: number }>, gaps?: Map<string, number> }} input sizes already scaled
 * @returns {{ key: string, left: number, bottom: number, width: number, height: number, squeezed: boolean }[]}
 */
export function layoutSprites({ area, items, spacing = 0, align = 'center', offsetX = 0, offsetY = 0, place = {}, gaps = new Map() }) {
    const list = (items || []).filter(i => i && i.key);
    if (!list.length) return [];
    const widths = list.map(i => Math.max(0, Number(i.width) || 0));
    const sum = widths.reduce((a, b) => a + b, 0);
    // The gap after each sprite: the row's spacing, or a pair's own (gaps, keyed by the left one of the two).
    let after = list.map((item, i) => (i === list.length - 1 ? 0 : (gaps.has(item.key) ? Number(gaps.get(item.key)) || 0 : Number(spacing) || 0)));
    let total = sum + after.reduce((a, b) => a + b, 0);
    let squeezed = false;
    const aw = Math.max(0, Number(area?.width) || 0);
    if (total > aw && list.length > 1) {
        // Squeezed evenly: every gap shrinks by the same amount, so a pair stays closer than the rest.
        const cut = (total - aw) / (list.length - 1);
        after = after.map((g, i) => (i === list.length - 1 ? 0 : g - cut));
        total = aw;
        squeezed = true;
    }
    const a = Number(area?.left) || 0;
    let x = align === 'start' ? a : align === 'end' ? a + aw - total : a + (aw - total) / 2;
    if (squeezed) x = a;
    x += Number(offsetX) || 0;
    const out = [];
    list.forEach((item, i) => {
        const nudge = place?.[item.key] || {};
        out.push({
            key: item.key,
            left: Math.round(x + (Number(nudge.x) || 0)),
            bottom: Math.round((Number(offsetY) || 0) + (Number(nudge.y) || 0)),
            width: Math.round(widths[i]),
            height: Math.round(Math.max(0, Number(item.height) || 0)),
            squeezed,
        });
        x += widths[i] + after[i];
    });
    return out;
}

/**
 * Which sprite is drawn over which: whoever spoke most recently on top, then the others by how recently they spoke.
 * @returns {Map<string, number>} key to a z-index from 1
 */
export function stackOrder(keys, lastSpoke = new Map()) {
    const at = (k) => {
        const v = spokeAt(lastSpoke, k) ?? spokeAt(lastSpoke, String(k).toLowerCase());
        return Number.isFinite(v) ? v : -1;
    };
    const sorted = (keys || []).map((k, i) => ({ k, i, t: at(k) })).sort((a, b) => a.t - b.t || a.i - b.i);
    return new Map(sorted.map((x, i) => [x.k, i + 1]));
}

/** The key of whoever spoke last among those shown, or ''. */
export function latestSpeaker(keys, lastSpoke = new Map()) {
    let best = '';
    let bestAt = -1;
    for (const k of keys || []) {
        const v = spokeAt(lastSpoke, k) ?? spokeAt(lastSpoke, String(k).toLowerCase());
        if (Number.isFinite(v) && v > bestAt) { best = k; bestAt = v; }
    }
    return best;
}

/* ---- adding and removing sprites --------------------------------------------------------------------------- */

/*
 * Uploads go through SillyTavern's own sprite endpoint (/api/sprites/upload), the one Character Expressions uses, so a
 * sprite added here is the same file Character Expressions shows. That endpoint replaces a file of the same name
 * without asking, so the asking happens before: every replacement is listed and confirmed first, and nothing is
 * deleted except by a Delete that names the file and everyone who uses the folder.
 */

/** The image types SillyTavern takes as sprites. */
export const SPRITE_FILE_TYPES = Object.freeze(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp']);

/** A file name without its folder and extension. */
const stemOfFile = (name) => String(name ?? '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '');

/** A file's extension, lower-cased with its dot, or ''. */
export const extensionOf = (name) => {
    const m = /\.[^.\\/]+$/.exec(String(name ?? ''));
    return m ? m[0].toLowerCase() : '';
};

/**
 * The expression a sprite file is for, read from its name the way SillyTavern reads it (joy.png, joy-2.png and
 * joy.smile.png are all joy), or '' when the name is none of the 28 nor of `labels` (your custom expressions).
 */
export function labelFromFileName(name, labels = SPRITE_LABELS) {
    const base = stemOfFile(name).toLowerCase().trim();
    const label = base.match(/^(.+?)(?:[-\\.].*?)?$/)?.[1] ?? base;
    return SPRITE_LABELS.includes(label) || (labels || []).includes(label) ? label : '';
}

/** The file name (without extension) a sprite is kept under: the label to replace, or the next free "label-N" to add one. */
export function spriteNameFor(label, existingPaths, mode = 'replace') {
    if (mode !== 'add') return label;
    const taken = new Set((existingPaths || []).map(p => stemOfFile(String(p).split('?')[0]).toLowerCase()));
    if (!taken.has(label)) return label;
    for (let n = 2; ; n++) if (!taken.has(`${label}-${n}`)) return `${label}-${n}`;
}

/**
 * The expressions as slots for a folder: the 28, then your custom expressions (each with its main sprite, or none, and
 * how many files it has), then any other labels the folder holds.
 * @returns {{ label: string, path: string, count: number, custom: boolean }[]}
 */
export function expressionSlots(sprites, custom = []) {
    const list = (Array.isArray(sprites) ? sprites : []).filter(s => s && s.label && s.path);
    const offered = spriteLabels(custom);
    const labels = [...offered, ...[...new Set(list.map(s => String(s.label).toLowerCase()))].filter(l => !offered.includes(l)).sort()];
    return labels.map(label => {
        const files = list.filter(s => String(s.label).toLowerCase() === label);
        const main = files.find(s => stemOfFile(String(s.path).split('?')[0]).toLowerCase() === label) || files[0];
        return { label, path: main?.path || '', count: files.length, custom: !SPRITE_LABELS.includes(label) };
    });
}

/**
 * What uploading several files at once would do, before anything is sent: each file goes to the expression its name
 * says (joy.png to joy), a second file for one expression in the same batch and a file whose name is no expression
 * are left out with the reason, and the expressions that already have a sprite are listed as the ones it would replace.
 *
 * @param {{ name: string }[]} files
 * @param {{ label: string, path: string }[]} existing the folder's sprites now
 * @returns {{ uploads: { index: number, name: string, label: string }[], skipped: { name: string, reason: string }[], replacing: string[] }}
 */
export function planUploads(files, existing, labels = SPRITE_LABELS) {
    const have = new Set((existing || []).filter(s => s?.label).map(s => String(s.label).toLowerCase()));
    const uploads = [];
    const skipped = [];
    const used = new Set();
    (files || []).forEach((f, index) => {
        const name = String(f?.name ?? '');
        if (!SPRITE_FILE_TYPES.includes(extensionOf(name))) { skipped.push({ name, reason: 'not a picture SillyTavern takes' }); return; }
        const label = labelFromFileName(name, labels);
        if (!label) { skipped.push({ name, reason: 'the name is no expression (name it joy.png, anger.png, or after a custom expression)' }); return; }
        if (used.has(label)) { skipped.push({ name, reason: `another file in this batch is already for ${label}` }); return; }
        used.add(label);
        uploads.push({ index, name, label });
    });
    return { uploads, skipped, replacing: uploads.filter(u => have.has(u.label)).map(u => u.label) };
}

/** The other characters (by name) who use the same sprite folder, so a change to it is said to reach them too. */
export function sharingFolder(cards, folder, exceptId = '') {
    const f = String(folder ?? '').toLowerCase();
    return (cards || []).filter(c => c?.name && c.id !== exceptId && folderFor(c).toLowerCase() === f).map(c => c.name);
}

/* ---- the classifier's labels, kept with the chat ------------------------------------------------------------ */

/** The kept labels, repaired: `{ [cardId]: { label, messageId, at } }`, the newest 60. Custom labels survive. */
export function normalizeMoods(raw) {
    if (!isObj(raw)) return {};
    const rows = [];
    for (const [id, v] of Object.entries(raw)) {
        if (!id || id.length > 80 || !isObj(v)) continue;
        const label = normLabel(v.label);
        if (!label) continue;
        rows.push([id, { label, messageId: Number.isInteger(v.messageId) && v.messageId >= 0 ? v.messageId : -1, at: Number.isFinite(v.at) ? v.at : 0 }]);
    }
    rows.sort((a, b) => b[1].at - a[1].at);
    return Object.fromEntries(rows.slice(0, 60));
}

/** The labels with one reply's added (`[{ id, label }]`), after dropping what that reply said before. */
export function withMoods(moods, labels, messageId, at = Date.now()) {
    const out = Object.fromEntries(Object.entries(moods || {}).filter(([, v]) => v?.messageId !== messageId));
    for (const { id, label } of labels || []) {
        const l = normLabel(label);
        if (id && l) out[id] = { label: l, messageId, at };
    }
    return normalizeMoods(out);
}

/* ---- who you switched off --------------------------------------------------------------------------------- */

/**
 * The people you switched off, kept with the chat (a big scene in one story says nothing about another): card ids,
 * each once, at most 500.
 */
export function normalizeHidden(raw) {
    return [...new Set((Array.isArray(raw) ? raw : []).filter(id => typeof id === 'string' && id && id.length <= 80))].slice(0, 500);
}

/** The hidden list with one person switched on (false) or off (true). */
export function withHidden(hidden, id, off) {
    const list = normalizeHidden(hidden).filter(x => x !== id);
    if (off && id) list.push(id);
    return list;
}

/**
 * The scene's people split into the ones that may show and the ones you switched off. The most-shown limit is applied
 * afterwards to the first group only, so switching someone off makes room for someone else.
 */
export function splitHidden(people, hidden) {
    const off = new Set(normalizeHidden(hidden));
    return { on: (people || []).filter(p => !off.has(p.id)), off: (people || []).filter(p => off.has(p.id)) };
}

/* ---- effects: facing the speaker, stepping forward, small moves and overlays ------------------------------- */

/** Each effect's switch, and how the pictures are drawn (which way they face). An empty object is every default. */
export function repairSpriteFx(raw) {
    const f = isObj(raw) ? raw : {};
    f.faceSpeaker = f.faceSpeaker === true;
    f.drawnFacing = f.drawnFacing === 'left' ? 'left' : 'right';
    f.stepForward = f.stepForward !== false;
    f.moves = f.moves === true;
    f.overlays = f.overlays === true;
    f.overlayStay = f.overlayStay === true;
    f.overlaySize = num(f.overlaySize, 6, 40, 14);
    f.overlayY = num(f.overlayY, -20, 80, 4);
    f.overlayFolder = cleanFolder(f.overlayFolder) || 'WorldKit overlays';
    f.pairs = f.pairs !== false;
    f.pairGap = num(f.pairGap, -400, 200, -40);
    // Off by default: most halves of a pair are drawn for their own side (a hand on the cheek is not a mirror image).
    f.pairMirror = f.pairMirror === true;
    return f;
}

/*
 * Pairs: two people side by side, each showing their own half of one action. The halves are different pictures that
 * fit together (in a kiss one has a hand on the other's cheek), named
 *     <action>_lead_<facing>   the one who does it, e.g. kiss_lead_right
 *     <action>_follow_<facing> the other, e.g. kiss_follow_left
 * where facing is the way the picture looks: the one on the left of the two faces right. A reply starts a pair with a
 * tag in the lead's lines naming the partner, [kiss:Elowen]; it lasts while that tag is in the lead's newest lines.
 */

/** A pair half's label read back: "kiss_lead_right" is { action: 'kiss', role: 'lead', facing: 'right' }. Null otherwise. */
export function pairAction(label) {
    const m = /^(.+)_(lead|follow)_(left|right)$/.exec(normLabel(label));
    return m ? { action: m[1], role: m[2], facing: m[3] } : null;
}

/** The label of one half: pairLabel('kiss', 'lead', 'right') is kiss_lead_right. */
export const pairLabel = (action, role, facing) => `${normLabel(action)}_${role}_${facing}`;

/** The pair tags in a person's lines, [kiss:Elowen] or [hold_hand: Mira], newest last. */
export function pairTags(text) {
    return [...String(text ?? '').matchAll(/\[\s*([A-Za-z][A-Za-z0-9 _-]{0,30}?)\s*:\s*([^\]\n:]{1,60}?)\s*\]/g)]
        .map(m => ({ action: normLabel(m[1]), partner: m[2].trim() }))
        // A sound tag ([sfx:thunder]) and an out-of-character note ([OOC: ...]) are never a pair.
        .filter(t => t.action && t.partner && t.action !== 'sfx' && t.action !== 'ooc');
}

/**
 * The pairs in the scene now: each person whose newest lines carry a pair tag naming someone else who is shown leads
 * a pair with them. The newest lines win when a person would be in two pairs.
 *
 * @param {{ key: string, text: string, at: number }[]} people the shown people's newest lines
 * @param {(name: string) => string} keyOf a partner's name or other name to a shown person's key, or ''
 * @returns {{ lead: string, follow: string, action: string }[]}
 */
export function findPairs(people, keyOf) {
    const taken = new Set();
    const out = [];
    for (const p of [...(people || [])].sort((a, b) => (b.at ?? -1) - (a.at ?? -1))) {
        if (!p?.key || taken.has(p.key)) continue;
        const tags = pairTags(p.text);
        for (let i = tags.length - 1; i >= 0; i--) {
            const follow = keyOf(tags[i].partner);
            if (!follow || follow === p.key || taken.has(follow)) continue;
            out.push({ lead: p.key, follow, action: tags[i].action });
            taken.add(p.key); taken.add(follow);
            break;
        }
    }
    return out;
}

/**
 * Which way round a pair stands and which picture each half shows. The lead stands on the left (facing right) unless
 * only the other way round has more of the two pictures. A half with no picture is null: that person shows their
 * own expression instead. With `mirror` on, a half drawn only for the other facing is used mirrored.
 *
 * @param {string} action
 * @param {{ label: string, path: string }[]} leadSprites
 * @param {{ label: string, path: string }[]} followSprites
 * @returns {{ leadLeft: boolean, lead: { label: string, path: string, mirrored: boolean }|null, follow: { label: string, path: string, mirrored: boolean }|null }}
 */
export function planPair(action, leadSprites, followSprites, { mirror = false } = {}) {
    const find = (list, label) => (Array.isArray(list) ? list : []).find(x => String(x?.label).toLowerCase() === label && x.path) || null;
    const half = (list, role, facing) => {
        const hit = find(list, pairLabel(action, role, facing));
        if (hit) return { label: pairLabel(action, role, facing), path: hit.path, mirrored: false };
        if (!mirror) return null;
        const other = find(list, pairLabel(action, role, facing === 'right' ? 'left' : 'right'));
        return other ? { label: pairLabel(action, role, facing), path: other.path, mirrored: true } : null;
    };
    const a = { leadLeft: true, lead: half(leadSprites, 'lead', 'right'), follow: half(followSprites, 'follow', 'left') };
    const b = { leadLeft: false, lead: half(leadSprites, 'lead', 'left'), follow: half(followSprites, 'follow', 'right') };
    const count = (x) => Number(Boolean(x.lead)) + Number(Boolean(x.follow));
    return count(b) > count(a) ? b : a;
}

/**
 * The row with each pair standing together: the partner moves next to the lead, on the side the pair stands.
 * @param {string[]} keys the row, left to right
 * @param {{ lead: string, follow: string, leadLeft: boolean }[]} pairs
 */
export function arrangePairs(keys, pairs) {
    let row = [...(keys || [])];
    for (const p of pairs || []) {
        if (!row.includes(p.lead) || !row.includes(p.follow)) continue;
        row = row.filter(k => k !== p.follow);
        const i = row.indexOf(p.lead);
        row.splice(p.leadLeft ? i + 1 : i, 0, p.follow);
    }
    return row;
}

/**
 * Which way each sprite should look to face whoever spoke last: everyone left of the speaker looks right, everyone
 * right of them looks left. The speaker, and the two halves of a pair (which face each other), are left out.
 *
 * @param {{ key: string, left: number, width: number }[]} spots the laid-out row
 * @param {string} speaker the key of whoever spoke last, or ''
 * @param {Set<string>} [skip] keys to leave alone
 * @returns {Map<string, 'left'|'right'>}
 */
export function faceToward(spots, speaker, skip = new Set()) {
    const out = new Map();
    const sp = (spots || []).find(s => s.key === speaker);
    if (!sp) return out;
    const centre = (s) => s.left + s.width / 2;
    for (const s of spots) {
        if (s.key === speaker || skip.has(s.key)) continue;
        out.set(s.key, centre(s) < centre(sp) ? 'right' : 'left');
    }
    return out;
}

/** The small move a sprite makes when its expression changes, by feeling. '' for none. */
export const MOVES = Object.freeze({
    hop: ['joy', 'excitement', 'amusement', 'optimism', 'gratitude', 'pride', 'relief', 'approval', 'dance', 'high_five'],
    shake: ['anger', 'annoyance', 'disgust', 'disapproval', 'punch', 'slap'],
    sink: ['sadness', 'grief', 'disappointment', 'remorse'],
    lean: ['admiration', 'love', 'caring', 'desire', 'curiosity'],
    jolt: ['surprise', 'fear', 'nervousness', 'realization', 'embarrassment', 'confusion'],
});

export function moveFor(label) {
    const l = normLabel(label);
    const base = pairAction(l)?.action || l;
    for (const [move, labels] of Object.entries(MOVES)) if (labels.includes(base) || labels.includes(labelForWord(base))) return move;
    return '';
}

/** The overlay above the head, by feeling. '' for none (neutral, and feelings with no mark). */
export const OVERLAYS = Object.freeze({
    heart: ['love', 'desire', 'caring', 'admiration', 'kiss', 'hug', 'cuddle', 'hold_hand', 'hold_hands'],
    sparkle: ['joy', 'excitement', 'pride', 'optimism', 'gratitude', 'approval', 'amusement', 'dance', 'high_five'],
    sweat: ['nervousness', 'embarrassment', 'fear', 'relief'],
    anger: ['anger', 'annoyance', 'disgust', 'disapproval'],
    question: ['confusion', 'curiosity'],
    exclaim: ['surprise', 'realization'],
    tear: ['sadness', 'grief', 'remorse', 'disappointment'],
});
export const OVERLAY_KINDS = Object.freeze(Object.keys(OVERLAYS));

export function overlayFor(label) {
    const l = normLabel(label);
    const base = pairAction(l)?.action || l;
    for (const [kind, labels] of Object.entries(OVERLAYS)) if (labels.includes(base) || labels.includes(labelForWord(base))) return kind;
    return '';
}

const svg = (body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`)}`;
/** One built-in mark for each kind, drawn with SVG so one set works for every character and costs nothing to load. */
export const BUILTIN_OVERLAYS = Object.freeze({
    heart: svg('<path d="M32 56 C8 40 4 26 12 16 C19 8 29 11 32 19 C35 11 45 8 52 16 C60 26 56 40 32 56Z" fill="#ff4f7b" stroke="#fff" stroke-width="3"/>'),
    sparkle: svg('<g fill="#ffd54a" stroke="#fff" stroke-width="2"><path d="M24 6 L29 23 L46 28 L29 33 L24 50 L19 33 L2 28 L19 23Z"/><path d="M48 32 L51 41 L60 44 L51 47 L48 56 L45 47 L36 44 L45 41Z"/></g>'),
    sweat: svg('<path d="M34 6 C44 22 52 32 52 42 A18 18 0 0 1 16 42 C16 32 24 22 34 6Z" fill="#7cc8ff" stroke="#fff" stroke-width="3"/><path d="M26 42 A8 8 0 0 0 32 50" stroke="#fff" stroke-width="3" fill="none"/>'),
    anger: svg('<g stroke="#ff3b30" stroke-width="7" stroke-linecap="round" fill="none"><path d="M10 24 Q24 24 24 10"/><path d="M54 24 Q40 24 40 10"/><path d="M10 40 Q24 40 24 54"/><path d="M54 40 Q40 40 40 54"/></g>'),
    question: svg('<text x="32" y="52" font-size="54" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#ffd54a" stroke="#fff" stroke-width="2">?</text>'),
    exclaim: svg('<text x="32" y="54" font-size="56" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="#ff9f0a" stroke="#fff" stroke-width="2">!</text>'),
    tear: svg('<path d="M32 8 C40 24 46 32 46 40 A14 14 0 0 1 18 40 C18 32 24 24 32 8Z" fill="#5ab0ff" stroke="#fff" stroke-width="3"/>'),
});

/**
 * The picture for a feeling's overlay: your own picture named after the feeling itself (smug.png) or after its kind
 * (heart.png) in the overlay folder, else the built-in mark. Null when the feeling has no overlay and no picture.
 * @param {{ label: string, path: string }[]} own the overlay folder's pictures
 * @returns {{ kind: string, src: string, own: boolean }|null}
 */
export function overlayPicture(label, own = []) {
    const l = normLabel(label);
    const list = (Array.isArray(own) ? own : []).filter(x => x?.label && x?.path);
    const find = (name) => list.find(x => String(x.label).toLowerCase() === name);
    const exact = l && find(l);
    if (exact) return { kind: l, src: exact.path, own: true };
    const kind = overlayFor(l);
    if (!kind) return null;
    const mine = find(kind);
    return mine ? { kind, src: mine.path, own: true } : { kind, src: BUILTIN_OVERLAYS[kind], own: false };
}
