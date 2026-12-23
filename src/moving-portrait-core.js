/**
 * Moving portraits (fork): the file they come in, and which face goes with a guest's reaction. Pure.
 *
 * A moving portrait is one JSON file: { format, rig, img }. `img` holds the cut-out pictures as data addresses (the body, the head
 * without its front hair, the front hair, and for every face the face itself, half-closed and closed eyes, and two open mouths).
 * `rig` says how large the picture is, where the face, eyes and mouth sit in it, and which points it moves about. The art is the
 * owner's own and is never part of WorldKit; src/moving-portrait.js draws it.
 */

export const MOVING_FORMAT = 'worldkit-moving-portrait-1';
export const MOVING_MAX_BYTES = 12 * 1024 * 1024;

const REACTION_FACES = { delighted: ['Blush', 'Happy'], pleased: ['Happy'], neutral: ['Neutral'], uneasy: ['Sad', 'Surprised'], displeased: ['Angry', 'Sad'] };

/** The face for a reaction, from the ones the portrait has; its first one when nothing fits. */
export function faceForReaction(word, names) {
    return (REACTION_FACES[word] || ['Neutral']).find(n => names.includes(n)) || (names.includes('Neutral') ? 'Neutral' : names[0]);
}

/** How long a line that is not read aloud keeps the mouth moving, in milliseconds. */
export const talkTime = (text) => Math.min(6000, Math.max(700, String(text ?? '').trim().length * 55));

const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

/** Checks a file and returns it clean, or throws a plain sentence saying what is wrong. Only embedded pictures are accepted. */
export function readMovingPack(raw) {
    if (!raw || raw.format !== MOVING_FORMAT || !raw.rig || !raw.img) throw new Error('That file is not a WorldKit moving portrait.');
    const { size, face, eyes, mouth, names, motion } = raw.rig;
    if (!(size >= 64 && size <= 4096) || ![face, eyes, mouth].every(b => numbers(b, 4) && b[2] > b[0] && b[3] > b[1])) throw new Error('The moving portrait has no usable measurements.');
    if (!Array.isArray(names) || !names.length || !names.every(n => /^[A-Za-z]{1,24}$/.test(n))) throw new Error('The moving portrait names no faces.');
    const m = motion || {};
    if (!numbers(m.chest, 3) || !numbers(m.neck, 2) || !numbers(m.nose, 4) || !numbers(m.back, 3) || !numbers(m.hair, 2)
        || !(m.rise > 0) || !Array.isArray(m.wisps) || m.wisps.length > 8 || !m.wisps.every(w => numbers(w, 4))) throw new Error('The moving portrait does not say how it moves.');
    const img = {};
    for (const key of ['body', 'head', 'strands', ...names.flatMap(n => [`face-${n}`, `eyes-${n}-1`, `eyes-${n}-2`, `mouth-${n}-1`, `mouth-${n}-2`])]) {
        if (!/^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/.test(String(raw.img[key] || ''))) throw new Error(`The moving portrait is missing a picture (${key}).`);
        img[key] = raw.img[key];
    }
    return { rig: { size, face, eyes, mouth, names: [...names], motion: m }, img };
}
