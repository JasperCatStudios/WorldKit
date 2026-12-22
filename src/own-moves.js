/**
 * WorldKit's own movements for the battle map's figures: one skeleton for people on foot and a few poses for each way of
 * fighting, written by hand here. With these a picture of somebody's body parts is enough to make a figure; no animation file
 * is needed. Pure. What comes out has the shape readSsbp gives (cells, anims, frame), so the same code draws both.
 *
 * The body picture is cut up the way chibi part sheets usually are:
 *   heads 128 x 128 along the top (calm, shouting, hurt), chest and waist right of them, then a row of arms and legs
 *   64 x 96 (right upper, right lower, left upper, left lower; the legs the same), then the hands 64 x 64 (right and left holding
 *   something, right and left open).
 */
import { POSE_SOURCES } from './ssbp-core.js';

export const OWN = 'own:';
/** Way of fighting -> the letters its weapon pictures have ('' for bare hands). */
export const OWN_STYLES = Object.freeze({ sword: 'sw', lance: 'lc', axe: 'ax', bow: 'bw', dagger: 'dg', tome: 'mg', staff: 'rd', fists: '' });
export const isOwnRig = (path) => String(path).startsWith(OWN) && Object.hasOwn(OWN_STYLES, String(path).slice(OWN.length));

/** The smallest picture the boxes fit on. */
export const OWN_SHEET = Object.freeze({ width: 512, height: 288 });

/* ---- the pieces: box in the picture, then the joint in the picture's pixels ------------------- */
const BODY = {
    head_N: [0, 0, 128, 128, 64, 96], head_A: [128, 0, 128, 128, 192, 96], head_D: [256, 0, 128, 128, 320, 96],
    body2: [384, 0, 128, 64, 440, 48], body1: [384, 64, 128, 64, 448, 112],
    arm_R1: [0, 128, 64, 96, 32, 160], arm_R2: [64, 128, 64, 96, 96, 160], arm_L1: [128, 128, 64, 96, 160, 160], arm_L2: [192, 128, 64, 96, 224, 160],
    leg_R1: [256, 128, 64, 96, 288, 160], leg_R2: [320, 128, 64, 96, 352, 160], leg_L1: [384, 128, 64, 96, 416, 160], leg_L2: [448, 128, 64, 96, 480, 160],
    hand_R_G: [0, 224, 64, 64, 32, 255], hand_L_G: [64, 224, 64, 64, 97, 254], hand_R_P: [128, 224, 64, 64, 159, 251], hand_L_P: [192, 224, 64, 64, 223, 253],
};
/** Where the drawing usually sits in its box, for a part cut from somewhere else. */
const MIDDLE = { head: { x: 62, y: 60 }, body2: { x: 60, y: 36 }, body1: { x: 64, y: 34 }, arm1: { x: 32, y: 44 }, arm2: { x: 32, y: 44 }, leg1: { x: 32, y: 46 }, leg2: { x: 33, y: 50 }, hand: { x: 32, y: 32 } };
/** Weapon pictures: the box, and where it is held. A sword points up, an arrow down, and a bow bends to the right. */
export const OWN_WEAPONS = Object.freeze({
    sw: [0, 0, 30, 145, 15, 117], lc: [0, 0, 31, 192, 16, 129], ax: [0, 0, 75, 143, 28, 106], bw: [0, 0, 64, 256, 57, 128], ar: [0, 0, 32, 144, 16, 16],
    dg: [0, 0, 38, 90, 19, 63], rd: [0, 0, 57, 189, 28, 94], mg: [0, 0, 56, 64, 8, 48], mg_open: [56, 0, 72, 64, 88, 48],
});

/* ---- the skeleton: part, what it hangs on, where (right, up) ---------------------------------- */
const BONES = [
    ['root', null, 0, 0], ['hips', 'root', 3, 70],
    ['leg_R1', 'hips', -7, -6], ['leg_R2', 'leg_R1', 0, -31], ['leg_L1', 'hips', 9, -6], ['leg_L2', 'leg_L1', 0, -31],
    ['body1', 'hips', 0, 0], ['body2', 'body1', -4, 16.5], ['head', 'body2', 1, 25.5],
    ['arm_R1', 'body2', -12, 16], ['arm_R2', 'arm_R1', 0, -24], ['hand_R', 'arm_R2', 0, -23], ['held_R', 'hand_R', 0, -3],
    ['arm_L1', 'body2', 15.5, 15], ['arm_L2', 'arm_L1', 0, -24], ['hand_L', 'arm_L2', 0, -23], ['held_L', 'hand_L', 0, -3],
];
const AT = new Map(BONES.map(([name], i) => [name, i]));
const THIGH = 31;
const SHIN = 32;
const BEHIND = ['arm_L1', 'arm_L2', 'held_L', 'hand_L', 'leg_L1', 'leg_L2', 'leg_R1', 'leg_R2', 'body1', 'body2'];
const ORDER = [...BEHIND, 'arm_R1', 'arm_R2', 'head', 'held_R', 'hand_R'];
const LEFT_FRONT = ['leg_L1', 'leg_L2', 'leg_R1', 'leg_R2', 'body1', 'body2', 'head', 'arm_L1', 'arm_L2', 'held_L', 'hand_L', 'arm_R1', 'arm_R2', 'held_R', 'hand_R'];

/* ---- the poses ----------------------------------------------------------------------------------
 * Every angle is as seen on the screen, not from the part above, so a pose can be read: for a limb 0 hangs down, 90 points ahead
 * (right), -90 back, 180 up. For what is held 0 points up, -90 ahead, 90 back. fR and fL are where the feet stand; the knees
 * follow. x and y move the hips. */
const STAND = {
    x: 0, y: 0, body: 0, chest: 0, head: 0, face: 'N', R1: -26, R2: -12, L1: 20, L2: 34, W: -100, V: 0, fR: [-9, 1], fL: [16, 1],
    openR: 0, openL: 0, book: 0, arrow: 1, front: 0,
};
const GUARD = { y: -5, body: -4, fR: [-17, 1], fL: [24, 1] };
const HURT = [
    [0, { face: 'D' }],
    [0.3, { x: -20, y: -5, arrow: 0, body: 15, chest: 18, head: 14, R1: -48, R2: -10, L1: 50, L2: 86, W: -70, fR: [-30, 1], fL: [12, 1], face: 'D' }],
    [0.65, { x: -18, y: -7, arrow: 0, body: 11, chest: 12, head: 8, R1: -40, R2: -8, L1: 42, L2: 76, W: -80, fR: [-30, 1], fL: [12, 1], face: 'D' }],
    [1, { x: -4, y: -3, body: 2, face: 'D' }],
];

const swing = (deep, back) => [      // over the head and down
    [0, {}],
    [0.3, { x: -10, y: -2, body: 9, chest: 12, head: 4, R1: -150, R2: -172, W: back, L1: 48, L2: 70, fR: [-20, 1], fL: [16, 1], front: 1 }],
    [0.42, { x: -11, y: -3, body: 11, chest: 14, head: 5, R1: -156, R2: -178, W: back + 12, L1: 52, L2: 76, fR: [-20, 1], fL: [16, 1], front: 1, face: 'A' }],
    [0.55, { x: 22, y: -10 - deep, body: -14, chest: -18, head: -6, R1: 62, R2: 58, W: -112, L1: -62, L2: -34, fR: [-22, 1], fL: [44, 1], front: 1, face: 'A' }],
    [0.74, { x: 24, y: -11 - deep, body: -16, chest: -21, head: -7, R1: 40, R2: 36, W: -128, L1: -66, L2: -38, fR: [-22, 1], fL: [44, 1], front: 1, face: 'A' }],
    [1, {}],
];

const MOVES = {
    sword: {
        idle: {},
        ready: { ...GUARD, R1: -34, R2: 38, W: -48, L1: 34, L2: 72 },
        attack: swing(0, 34),
    },
    axe: {
        idle: { W: -96 },
        ready: { ...GUARD, y: -6, R1: -40, R2: 20, W: 14, L1: 36, L2: 78 },
        attack: swing(5, 48),
    },
    lance: {
        idle: { W: -93, R1: -30, R2: -8 },
        ready: { ...GUARD, R1: -48, R2: 26, W: -84, L1: 24, L2: 74 },
        attack: [
            [0, {}],
            [0.32, { x: -14, y: -7, body: 5, chest: 8, R1: -84, R2: 8, W: -90, L1: 40, L2: 88, fR: [-26, 1], fL: [18, 1] }],
            [0.42, { x: -16, y: -8, body: 6, chest: 9, R1: -90, R2: 2, W: -90, L1: 40, L2: 88, fR: [-26, 1], fL: [18, 1], face: 'A' }],
            [0.52, { x: 28, y: -12, body: -13, chest: -16, head: -4, R1: 58, R2: 88, W: -91, L1: -64, L2: -36, fR: [-22, 1], fL: [52, 1], front: 1, face: 'A' }],
            [0.74, { x: 30, y: -12, body: -13, chest: -16, head: -4, R1: 62, R2: 90, W: -91, L1: -66, L2: -38, fR: [-22, 1], fL: [52, 1], front: 1, face: 'A' }],
            [1, {}],
        ],
    },
    dagger: {
        idle: { W: -104, R1: -22, R2: 6 },
        ready: { ...GUARD, y: -9, body: -8, R1: -30, R2: 62, W: -62, L1: 30, L2: 84 },
        attack: [
            [0, {}],
            [0.26, { x: -8, y: -12, body: -4, chest: 4, R1: -70, R2: 30, W: -84, L1: 48, L2: 92, fR: [-22, 1], fL: [20, 1], face: 'A' }],
            [0.4, { x: 32, y: -13, body: -16, chest: -18, head: -5, R1: 66, R2: 92, W: -92, L1: -66, L2: -38, fR: [-14, 1], fL: [54, 1], front: 1, face: 'A' }],
            [0.54, { x: 24, y: -10, body: -4, chest: 0, R1: 130, R2: 160, W: -10, L1: -60, L2: -30, fR: [-14, 1], fL: [54, 1], front: 1, face: 'A' }],
            [0.68, { x: 36, y: -14, body: -16, chest: -20, head: -6, R1: 40, R2: 44, W: -122, L1: -66, L2: -38, fR: [-14, 1], fL: [54, 1], front: 1, face: 'A' }],
            [1, {}],
        ],
    },
    fists: {
        idle: { R1: -20, R2: 10, L1: 18, L2: 44 },
        ready: { ...GUARD, y: -7, R1: -18, R2: 116, L1: 42, L2: 128 },
        attack: [
            [0, {}],
            [0.18, { x: 8, y: -8, body: -6, chest: -4, R1: -44, R2: 96, L1: 82, L2: 90, fL: [32, 1], face: 'A' }],
            [0.36, { x: -2, y: -9, body: 3, chest: 8, R1: -72, R2: 76, L1: 38, L2: 128, fL: [32, 1], face: 'A' }],
            [0.5, { x: 32, y: -12, body: -15, chest: -20, head: -5, R1: 74, R2: 90, L1: -6, L2: 96, fR: [-16, 1], fL: [52, 1], front: 1, face: 'A' }],
            [0.72, { x: 33, y: -12, body: -15, chest: -20, head: -5, R1: 76, R2: 91, L1: -8, L2: 94, fR: [-16, 1], fL: [52, 1], front: 1, face: 'A' }],
            [1, {}],
        ],
    },
    bow: {
        idle: { L1: 30, L2: 46, V: -34, R1: -22, R2: 2, W: 58 },
        ready: { ...GUARD, L1: 52, L2: 70, V: -14, R1: -24, R2: 66, W: 80, left: 1 },
        attack: [
            [0, {}],
            [0.2, { L1: 84, L2: 90, V: 0, R1: 20, R2: 96, W: 90, left: 1, fR: [-18, 1], fL: [26, 1] }],
            [0.42, { x: -4, body: 3, chest: 5, L1: 90, L2: 91, V: 0, R1: -74, R2: 104, W: 91, left: 1, fR: [-18, 1], fL: [26, 1] }],
            [0.56, { x: -5, body: 4, chest: 6, L1: 90, L2: 91, V: 0, R1: -80, R2: 104, W: 91, left: 1, fR: [-18, 1], fL: [26, 1], face: 'A' }],
            [0.6, { x: -1, body: 1, chest: 2, L1: 90, L2: 91, V: -6, R1: -92, R2: -40, W: 91, left: 1, arrow: 0, openR: 1, fR: [-18, 1], fL: [26, 1], face: 'A' }],
            [0.8, { x: -1, body: 1, chest: 2, L1: 86, L2: 88, V: -12, R1: -80, R2: -36, W: 91, left: 1, arrow: 0, openR: 1, fR: [-18, 1], fL: [26, 1] }],
            [1, { arrow: 0 }],
        ],
    },
    tome: {
        idle: { W: -82, R1: -22, R2: -4 },
        ready: { ...GUARD, y: -3, R1: -14, R2: 56, W: 4, book: 1, L1: 26, L2: 60, openL: 1, front: 1 },
        attack: [
            [0, {}],
            [0.3, { x: -8, y: -4, body: 6, chest: 8, head: 4, R1: -8, R2: 58, W: 6, book: 1, L1: 150, L2: 168, openL: 1, front: 1 }],
            [0.44, { x: -9, y: -5, body: 7, chest: 10, head: 5, R1: -8, R2: 58, W: 8, book: 1, L1: 158, L2: 176, openL: 1, front: 1, face: 'A' }],
            [0.55, { x: 14, y: -7, body: -9, chest: -12, head: -3, R1: -20, R2: 58, W: -4, book: 1, L1: 88, L2: 92, openL: 1, front: 1, fL: [38, 1], face: 'A' }],
            [0.78, { x: 14, y: -7, body: -9, chest: -12, head: -3, R1: -20, R2: 58, W: -4, book: 1, L1: 90, L2: 94, openL: 1, front: 1, fL: [38, 1], face: 'A' }],
            [1, {}],
        ],
    },
    staff: {
        idle: { W: -84, R1: -30, R2: -8 },
        ready: { ...GUARD, y: -3, R1: -10, R2: 64, W: -8, L1: 26, L2: 58, front: 1 },
        attack: [
            [0, {}],
            [0.28, { x: -4, y: -7, body: 3, R1: -10, R2: 50, W: 10, L1: 30, L2: 60, front: 1 }],
            [0.48, { x: 4, y: 0, body: -2, chest: -2, head: 6, R1: 118, R2: 150, W: -6, L1: 96, L2: 126, openL: 1, front: 1, face: 'A' }],
            [0.76, { x: 4, y: 0, body: -2, chest: -2, head: 6, R1: 122, R2: 154, W: -10, L1: 100, L2: 130, openL: 1, front: 1, face: 'A' }],
            [1, {}],
        ],
    },
};

/* ---- from poses to parts ------------------------------------------------------------------------ */
const TURNS = new Set(['R1', 'R2', 'L1', 'L2', 'W', 'V', 'body', 'chest', 'head']);
const near = (a) => ((a % 360) + 540) % 360 - 180;
const ease = (t) => t * t * (3 - 2 * t);

function between(a, b, t) {
    const out = {};
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const [p, q] = [a[key] ?? 0, b[key] ?? 0];
        if (Array.isArray(p)) out[key] = p.map((v, i) => v + (q[i] - v) * t);
        else if (TURNS.has(key)) out[key] = p + near(q - p) * t;      // the short way round
        else if (key === 'x' || key === 'y') out[key] = p + (q - p) * t;
        else out[key] = t < 0.5 ? p : q;                              // a face or a hand is one or the other
    }
    return out;
}

/** The pose at `t` (0 to 1) of a movement. */
function poseAt(style, pose, t) {
    const own = MOVES[style];
    const base = { ...STAND, ...own[pose === 'idle' ? 'idle' : 'ready'] };
    if (pose === 'idle' || pose === 'ready') {      // breathing: once in and out, so the row goes round without a jump
        const s = (1 - Math.cos(t * 2 * Math.PI)) / 2;
        const much = pose === 'idle' ? 1 : 1.5;
        return { ...base, y: base.y - 1.6 * s * much, chest: base.chest - 1.2 * s * much, R1: base.R1 - 2.5 * s, R2: base.R2 + 2 * s * much, L1: base.L1 + 2.5 * s, L2: base.L2 + 2 * s * much, W: base.W + 1.5 * s * much };
    }
    const keys = pose === 'hurt' ? HURT : own.attack;
    const next = Math.max(1, keys.findIndex(([at]) => at >= t));
    const [[from, a], [to, b]] = [keys[next - 1], keys[next]];
    return between({ ...base, ...a }, { ...base, ...b }, ease((t - from) / (to - from)));
}

/** Hip to foot with the knee ahead: the two angles. */
function knee(hipX, hipY, [footX, footY]) {
    const [dx, dy] = [footX - hipX, footY - hipY];
    const far = Math.min(THIGH + SHIN - 0.01, Math.max(8, Math.hypot(dx, dy)));
    const line = Math.atan2(dx, -dy);
    const bend = (one, other) => Math.acos(Math.max(-1, Math.min(1, (one * one + far * far - other * other) / (2 * one * far))));
    const deg = 180 / Math.PI;
    return [(line + bend(THIGH, SHIN)) * deg, (line - bend(SHIN, THIGH)) * deg];
}

const ANIMS = Object.freeze({ Idle: ['idle', 12], Ready: ['ready', 8], Attack1: ['attack', 12], Damage: ['hurt', 5] });

/** The skeleton and movements for one way of fighting, in the shape readSsbp gives. */
export function ownRig(style) {
    if (!Object.hasOwn(OWN_STYLES, style)) throw new Error(`There are no movements for ${style}.`);
    const cells = [];
    const put = (name, image, [x, y, w, h, jx, jy]) => cells.push({ name, image, x, y, w, h, px: (jx - x) / w - 0.5, py: (jy - y) / h - 0.5 }) - 1;
    const id = Object.fromEntries(Object.entries(BODY).map(([name, box]) => [name, put(name, 'body.png', box)]));
    for (const c of cells) c.at = MIDDLE[c.name.replace(/_.*[RL]|_[NAD]$|_[GP]$/, '').replace(/_[GP]$/, '')];
    const kind = OWN_STYLES[style];
    const held = kind ? put(kind === 'bw' ? 'bow' : 'weapon', `wep_${kind}.png`, OWN_WEAPONS[kind]) : -1;
    const second = kind === 'bw' ? put('arrow', 'wep_ar.png', OWN_WEAPONS.ar) : kind === 'mg' ? put('book', 'wep_mg.png', OWN_WEAPONS.mg_open) : -1;
    const parts = BONES.map(([name, parent], index) => ({ name, index, parent: parent ? AT.get(parent) : -1, ref: '' }));
    const anims = new Map(Object.entries(ANIMS).map(([name, [, n]]) => [name, { parts, n, fps: 10 }]));

    const frame = (name, n) => {
        const [pose, count] = ANIMS[name] || [];
        if (!pose || !(n >= 0 && n < count)) throw new Error(`There is no frame ${n} of ${name}.`);
        const p = poseAt(style, pose, pose === 'idle' || pose === 'ready' ? n / count : n / (count - 1));
        const [hx, hy] = [BONES[1][2] + p.x, BONES[1][3] + p.y];
        const [R, r] = knee(hx + BONES[AT.get('leg_R1')][2], hy + BONES[AT.get('leg_R1')][3], p.fR);
        const [L, l] = knee(hx + BONES[AT.get('leg_L1')][2], hy + BONES[AT.get('leg_L1')][3], p.fL);
        const seen = {      // the angle on the screen
            root: 0, hips: 0, leg_R1: R, leg_R2: r, leg_L1: L, leg_L2: l, body1: p.body, body2: p.chest || p.body, head: p.head,
            arm_R1: p.R1, arm_R2: p.R2, hand_R: p.R2, held_R: p.W, arm_L1: p.L1, arm_L2: p.L2, hand_L: p.L2, held_L: p.V,
        };
        const shows = {
            head: id[`head_${p.face}`], hand_R: id[p.openR ? 'hand_R_P' : 'hand_R_G'], hand_L: id[p.openL ? 'hand_L_P' : 'hand_L_G'],
            held_R: kind === 'bw' ? (p.arrow ? second : -1) : kind === 'mg' && p.book ? second : held, held_L: kind === 'bw' ? held : -1,
        };
        const order = p.left ? LEFT_FRONT : p.front ? [...BEHIND, 'head', 'arm_R1', 'arm_R2', 'held_R', 'hand_R'] : ORDER;
        return ['root', 'hips', ...order].map((part) => {
            const index = AT.get(part);
            const [, parent, x, y] = BONES[index];
            const cell = shows[part] ?? id[part] ?? -1;
            return {
                index, cell, visible: cell >= 0, x: part === 'hips' ? hx : x, y: part === 'hips' ? hy : y, rotZ: seen[part] - (parent ? seen[parent] : 0),
                scaleX: 1, scaleY: 1, opacity: 255, pivotX: 0, pivotY: 0, flipH: false, flipV: false,
            };
        });
    };
    return { cells, anims, frame };
}

/** Every pose the map knows has a movement here. */
export const ownMovesComplete = () => Object.values(POSE_SOURCES).every(([name, n]) => ANIMS[name]?.[1] === n);
