/**
 * Moving portraits (fork): the file they come in, and which face goes with a guest's reaction. Pure.
 *
 * A moving portrait is one JSON file: { format, rig, img }. There are two kinds.
 *
 * PICTURES (MOVING_FORMAT_PICTURES), made by the Expression Animator from ordinary expression pictures: a whole picture for each
 * face ('face-Happy'), and patches laid over it: half-closed and closed eyes ('eyes-Happy-1', '-2') and, if the owner painted them,
 * two open mouths ('mouth-Happy-1', '-2'). rig: width, height, head [middle x, top, height], faces { Happy: { eyes: box|null,
 * mouth: box|null } } with boxes [x0, y0, x1, y1], and motion { still: the height below which nothing moves, chest: [x, y, spread],
 * neck: [x, y where the head ends, y where the body begins] }.
 *
 * LAYERS (MOVING_FORMAT), cut by hand, so the hair can swing by itself: `img` holds the cut-out pictures as data addresses (the body, the head
 * without its front hair, the front hair, and for every face the face itself, half-closed and closed eyes, and two open mouths).
 * `rig` says how large the picture is, where the face, eyes and mouth sit in it, and which points it moves about. The art is the
 * owner's own and is never part of WorldKit; src/moving-portrait.js draws it.
 */

export const MOVING_FORMAT = 'worldkit-moving-portrait-1';
export const MOVING_FORMAT_PICTURES = 'worldkit-moving-portrait-2';
export const MOVING_MAX_BYTES = 12 * 1024 * 1024;

const REACTION_FACES = { delighted: ['Blush', 'Happy'], pleased: ['Happy'], neutral: ['Neutral'], uneasy: ['Sad', 'Surprised'], displeased: ['Angry', 'Sad'] };

/** The face for a reaction, from the ones the portrait has; its first one when nothing fits. */
export function faceForReaction(word, names) {
    return (REACTION_FACES[word] || ['Neutral']).find(n => names.includes(n)) || (names.includes('Neutral') ? 'Neutral' : names[0]);
}

/** The 28 expressions (scene-sprites-core.js) by the face that shows each best; the ones left out are calm enough for Neutral. */
const FEELING_FACES = {
    Happy: ['admiration', 'amusement', 'approval', 'caring', 'excitement', 'gratitude', 'joy', 'optimism', 'pride', 'relief'],
    Blush: ['desire', 'embarrassment', 'love'],
    Angry: ['anger', 'annoyance', 'disapproval', 'disgust'],
    Sad: ['disappointment', 'grief', 'remorse', 'sadness'],
    Surprised: ['confusion', 'fear', 'nervousness', 'realization', 'surprise'],
};

/** The face for an expression label: a face of that very name first, then the nearest, then Neutral, then its first one. */
export function faceForFeeling(label, names) {
    const want = String(label ?? '').toLowerCase();
    const near = Object.keys(FEELING_FACES).find(f => FEELING_FACES[f].includes(want));
    return names.find(n => n.toLowerCase() === want) || [near, near === 'Blush' ? 'Happy' : '', 'Neutral'].find(n => n && names.includes(n)) || names[0];
}

/** How long a line that is not read aloud keeps the mouth moving, in milliseconds. */
export const talkTime = (text) => Math.min(6000, Math.max(700, String(text ?? '').trim().length * 55));

const PICTURE = /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/;
const isBox = (b, w, h) => numbers(b, 4) && b[0] >= 0 && b[1] >= 0 && b[2] > b[0] && b[3] > b[1] && b[2] <= w && b[3] <= h;

/**
 * The part of a picture to show in a frame: it fills the frame, and comes closer when the head would be small (a whole figure in a
 * small frame). The head stays in view, a little below the top.
 * @param {{ width: number, height: number, head: number[] }} rig
 * @param {number} width the frame @param {number} height
 * @returns {{ x: number, y: number, w: number, h: number }} in picture pixels
 */
export function framePortrait(rig, width, height) {
    const [x, top, tall] = rig.head;
    const fill = Math.max(width / rig.width, height / rig.height);
    // The head is at least this much of the frame's height: more on a phone's small card.
    const want = height < 220 ? 0.42 : 0.24;
    const zoom = Math.max(fill, Math.min(want * height / tall, fill * 4));
    const w = width / zoom, h = height / zoom;
    const inside = (v, size, all) => Math.max(0, Math.min(all - size, v));
    return { x: inside(x - w / 2, w, rig.width), y: inside(top - h * 0.1, h, rig.height), w, h };
}

/** The checks for the kind made of whole pictures. */
function readPictures(raw) {
    const { width, height, head, faces, motion } = raw.rig;
    if (![width, height].every(v => v >= 64 && v <= 4096) || !numbers(head, 3) || !(head[2] > 0)) throw new Error('The moving portrait has no usable measurements.');
    if (!motion || !(motion.still > 0) || !numbers(motion.chest, 3) || !(motion.chest[2] > 0) || !numbers(motion.neck, 3) || !(motion.neck[2] > motion.neck[1])) throw new Error('The moving portrait does not say how it moves.');
    const names = Object.keys(faces || {}).filter(n => /^[A-Za-z]{1,24}$/.test(n)).slice(0, 40);
    if (!names.length) throw new Error('The moving portrait names no faces.');
    const img = {}, clean = {};
    const take = (key) => {
        if (!PICTURE.test(String(raw.img[key] || ''))) throw new Error(`The moving portrait is missing a picture (${key}).`);
        img[key] = raw.img[key];
    };
    for (const n of names) {
        take(`face-${n}`);
        clean[n] = { eyes: null, mouth: null };
        for (const part of ['eyes', 'mouth']) {
            const box = faces[n]?.[part];
            if (!box) continue;
            if (!isBox(box, width, height)) throw new Error('The moving portrait has no usable measurements.');
            take(`${part}-${n}-1`);
            take(`${part}-${n}-2`);
            clean[n][part] = box;
        }
    }
    return { kind: 'pictures', rig: { width, height, head, names, faces: clean, motion }, img };
}

const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

/** Checks a file and returns it clean, or throws a plain sentence saying what is wrong. Only embedded pictures are accepted. */
export function readMovingPack(raw) {
    if (raw?.format === MOVING_FORMAT_PICTURES && raw.rig && raw.img) return readPictures(raw);
    if (!raw || raw.format !== MOVING_FORMAT || !raw.rig || !raw.img) throw new Error('That file is not a WorldKit moving portrait.');
    const { size, face, eyes, mouth, names, motion } = raw.rig;
    if (!(size >= 64 && size <= 4096) || ![face, eyes, mouth].every(b => numbers(b, 4) && b[2] > b[0] && b[3] > b[1])) throw new Error('The moving portrait has no usable measurements.');
    if (!Array.isArray(names) || !names.length || !names.every(n => /^[A-Za-z]{1,24}$/.test(n))) throw new Error('The moving portrait names no faces.');
    const m = motion || {};
    if (!numbers(m.chest, 3) || !numbers(m.neck, 2) || !numbers(m.nose, 4) || !numbers(m.back, 3) || !numbers(m.hair, 2)
        || !(m.rise > 0) || !Array.isArray(m.wisps) || m.wisps.length > 8 || !m.wisps.every(w => numbers(w, 4))) throw new Error('The moving portrait does not say how it moves.');
    const img = {};
    for (const key of ['body', 'head', 'strands', ...names.flatMap(n => [`face-${n}`, `eyes-${n}-1`, `eyes-${n}-2`, `mouth-${n}-1`, `mouth-${n}-2`])]) {
        if (!PICTURE.test(String(raw.img[key] || ''))) throw new Error(`The moving portrait is missing a picture (${key}).`);
        img[key] = raw.img[key];
    }
    return { kind: 'layers', rig: { size, face, eyes, mouth, names: [...names], motion: m }, img };
}
