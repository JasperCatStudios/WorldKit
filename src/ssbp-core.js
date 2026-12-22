/**
 * Reads SpriteStudio 5 binary animations (.ssbp, version 3) and says how to draw a frame. Pure, so node can test it; the
 * drawing is modules/combat/figure-maker.js.
 *
 * Some games keep a figure as pictures of body parts and an .ssbp with the skeleton and the movements. Somebody who has such
 * files can turn them into figures for the battle map. WorldKit brings none: this is only the reader.
 *
 * The file comes from anywhere, so nothing in it is trusted: a wrong offset throws, and a loop in the skeleton ends.
 */

const KEYS = [   // one bit each, read in this order; H flags carry no value
    ['cell', 3, 'h'], ['x', 4, 'h'], ['y', 5, 'h'], ['z', 6, 'h'], ['pivotX', 7, 'f'], ['pivotY', 8, 'f'], ['rotX', 9, 'f'], ['rotY', 10, 'f'],
    ['rotZ', 11, 'f'], ['scaleX', 12, 'f'], ['scaleY', 13, 'f'], ['opacity', 14, 'h'], ['sizeX', 17, 'f'], ['sizeY', 18, 'f'], ['u', 19, 'f'],
    ['v', 20, 'f'], ['uvRot', 21, 'f'], ['us', 22, 'f'], ['vs', 23, 'f'], ['radius', 24, 'f'], ['iKey', 25, 'h'], ['iStart', 26, 'h'],
    ['iEnd', 27, 'h'], ['iSpeed', 28, 'f'], ['iLoop', 29, 'h'], ['iFlags', 30, 'h'],
];
const COLOR = 1 << 15;
const VERTEX = 1 << 16;
const MOST = 20000;

export class SsbpError extends Error {}

/**
 * @param {ArrayBuffer} buffer
 * @returns {{ cells: object[], anims: Map<string, object>, frame: (name: string, n: number) => object[] }}
 */
export function readSsbp(buffer) {
    const d = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    const i16 = (o) => d.getInt16(o, true);
    const u32 = (o) => d.getUint32(o, true);
    const f32 = (o) => d.getFloat32(o, true);
    const count = (n) => { if (n < 0 || n > MOST) throw new SsbpError('The file is damaged.'); return n; };
    const decoder = new TextDecoder();
    const text = (o) => {
        const end = bytes.indexOf(0, o);
        if (o >= bytes.length || end < 0) throw new SsbpError('The file is damaged.');
        return decoder.decode(bytes.subarray(o, end));
    };
    const safely = (work) => {
        try { return work(); } catch (err) { throw err instanceof RangeError ? new SsbpError('The file is damaged or cut short.') : err; }
    };

    if (buffer.byteLength < 32 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'SSPB') throw new SsbpError('That is not an .ssbp animation.');
    if (u32(4) !== 3) throw new SsbpError(`This .ssbp is version ${u32(4)}. Only version 3 can be read.`);

    const { cells, anims } = safely(() => {
        const cells = [];
        for (let i = 0, at = u32(16); i < count(i16(28)); i++, at += 28) {
            cells.push({
                name: text(u32(at)), image: text(u32(u32(at + 4) + 4)),
                x: i16(at + 10), y: i16(at + 12), w: i16(at + 14), h: i16(at + 16), px: f32(at + 20), py: f32(at + 24),
            });
        }
        const anims = new Map();
        for (let p = 0, at = u32(20); p < count(i16(30)); p++, at += 16) {
            const [partsAt, animsAt] = [u32(at + 4), u32(at + 8)];
            const parts = [];
            for (let i = 0, o = partsAt; i < count(i16(at + 12)); i++, o += 28) {
                parts.push({ name: text(u32(o)), index: i16(o + 4), parent: i16(o + 6), ref: text(u32(o + 16)).split('/').pop() });
            }
            for (let i = 0, o = animsAt; i < count(i16(at + 14)); i++, o += 32) {
                anims.set(text(u32(o)), { parts, init: u32(o + 4), frames: u32(o + 8), n: count(i16(o + 20)), fps: i16(o + 22) });
            }
        }
        return { cells, anims };
    });

    /** The parts of one frame, in drawing order. */
    const frame = (name, n) => safely(() => {
        const anim = anims.get(name);
        if (!anim || !(n >= 0 && n < anim.n)) throw new SsbpError(`There is no frame ${n} of ${name}.`);
        const init = new Map();
        for (let i = 0; i < anim.parts.length; i++) {
            const o = anim.init + i * 80;
            init.set(i16(o), {
                cell: i16(o + 8), x: i16(o + 10), y: i16(o + 12), z: i16(o + 14), opacity: i16(o + 16),
                pivotX: f32(o + 20), pivotY: f32(o + 24), rotZ: f32(o + 36), scaleX: f32(o + 40), scaleY: f32(o + 44),
            });
        }
        const start = u32(anim.frames + n * 4);
        let at = start;
        const out = [];
        for (let i = 0; i < anim.parts.length; i++) {
            const index = i16(at);
            const flags = u32(at + 2);
            at += 6;
            if (!init.has(index) || flags >>> 31) throw new SsbpError(`The movement ${name} cannot be read.`);
            const p = { ...init.get(index), index, visible: !(flags & 1), flipH: Boolean(flags & 2), flipV: Boolean(flags & 4) };
            for (const [key, bit, kind] of KEYS) {
                if (!(flags & (1 << bit))) continue;
                p[key] = kind === 'h' ? i16(at) : f32(at);
                at += kind === 'h' ? 2 : 4;
            }
            if (flags & COLOR) {
                const which = d.getUint16(at, true) >> 8;
                at += 2 + 8 * (which & 16 ? 1 : [1, 2, 4, 8].filter(b => which & b).length);
            }
            if (flags & VERTEX) {
                const which = d.getUint16(at, true);
                at += 2 + 4 * [1, 2, 4, 8].filter(b => which & b).length;
            }
            p.x /= 10;
            p.y /= 10;
            out.push(p);
        }
        // A frame ends where the next one starts (padded to 4). A layout read wrongly cannot pass this.
        if (n + 1 < anim.n) {
            const next = u32(anim.frames + (n + 1) * 4);
            if (next !== start && !(next - at >= 0 && next - at < 4)) throw new SsbpError(`The movement ${name} cannot be read.`);
        }
        return out;
    });
    return { cells, anims, frame };
}

/* ---- where every piece goes -------------------------------------------------------------- */

/** Matrices as a canvas takes them: x' = a x + c y + e, y' = b x + d y + f. */
export const multiply = ([a, b, c, d, e, f], [A, B, C, D, E, F]) => [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];

function placed(p) {
    const r = p.rotZ * Math.PI / 180;
    const [c, s] = [Math.cos(r), Math.sin(r)];
    return [c * p.scaleX, s * p.scaleX, -s * p.scaleY, c * p.scaleY, p.x, p.y];
}

/** Glows and auras are not part of the figure. */
export const isEffect = (cell) => cell.image.includes('eff_') || cell.name.includes('Aura');

/**
 * Every piece of a frame, back to front: { cell, m, alpha }. `m` takes the piece's own pixels (0,0 its top left corner) to the
 * figure's space, y down, with 0,0 between the feet.
 */
export function piecesOf(ss, name, n) {
    const out = [];
    const draw = (animName, at, view, fade, depth) => {
        const parts = new Map(ss.anims.get(animName).parts.map(p => [p.index, p]));
        const state = ss.frame(animName, at);
        const by = new Map(state.map(p => [p.index, p]));
        const world = new Map();
        const place = (i, above = 0) => {
            if (!world.has(i)) {
                const p = by.get(i);
                if (!p || above > parts.size) throw new SsbpError('The skeleton in the file is damaged.');
                const parent = parts.get(i)?.parent ?? -1;
                const under = parent >= 0 ? place(parent, above + 1) : { m: [1, 0, 0, 1, 0, 0], alpha: 1 };
                world.set(i, { m: multiply(under.m, placed(p)), alpha: under.alpha * p.opacity / 255 });
            }
            return world.get(i);
        };
        for (const p of state) {
            const { m, alpha } = place(p.index);
            const ref = parts.get(p.index)?.ref;
            if (p.visible && ss.anims.has(ref) && depth < 3 && alpha > 0.01) {
                // A movement inside the movement (a cape, a horse's tail): its own clock, going round between two of its frames.
                const first = p.iStart ?? 0;
                const last = Math.min(p.iEnd ?? 1e6, ss.anims.get(ref).n - 1);
                const step = Math.trunc(Math.max(0, at - (p.iKey ?? 0)) * Math.abs(p.iSpeed ?? 1));
                draw(ref, Math.min(last, first + step % Math.max(1, last - first + 1)), multiply(view, m), fade * alpha, depth + 1);
                continue;
            }
            const cell = ss.cells[p.cell];
            if (!p.visible || !cell || alpha * fade <= 0.01 || cell.w <= 0 || cell.h <= 0) continue;
            const [ax, ay] = [(0.5 + cell.px + p.pivotX) * cell.w, (0.5 + cell.py + p.pivotY) * cell.h];
            let own = multiply(m, [1, 0, 0, -1, -ax, ay]);
            if (p.flipH) own = multiply(own, [-1, 0, 0, 1, cell.w, 0]);
            if (p.flipV) own = multiply(own, [1, 0, 0, -1, 0, cell.h]);
            out.push({ cell: p.cell, m: multiply(view, own), alpha: Math.min(1, alpha * fade) });
        }
    };
    draw(name, n, [1, 0, 0, -1, 0, 0], 1, 0);
    return out;
}

/* ---- the four poses ------------------------------------------------------------------------ */

/** pose: the movement it is made of, and the most squares it gets. */
export const POSE_SOURCES = Object.freeze({ idle: ['Idle', 12], ready: ['Ready', 8], attack: ['Attack1', 12], hurt: ['Damage', 5] });

const half = (v) => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r; };

/** Which movement and which of its frames make a pose. Null when the file has nothing for it. */
export function poseFrames(ss, pose) {
    const [want, most] = POSE_SOURCES[pose];
    const names = [...ss.anims.keys()];
    const name = ss.anims.has(want) ? want : names.find(n => n.startsWith(want.slice(0, 4))) || (pose === 'idle' ? names[0] : '');
    const n = ss.anims.get(name)?.n || 0;
    if (!n) return null;
    const count = Math.min(n, most);
    const loops = pose === 'idle' || pose === 'ready';
    return { name, at: Array.from({ length: count }, (_, i) => half(loops ? i * n / count : i * (n - 1) / Math.max(1, count - 1))) };
}

/* ---- finding things among the chosen files --------------------------------------------------- */

const baseName = (path) => String(path).split('/').pop();
const folderOf = (path) => String(path).split('/').slice(0, -1).join('/');
const numbered = /^_\d+_/;

/** The figures among the files: { path, label }. Files named ch... are people; without any, every animation is offered. */
export function listRigs(paths) {
    const all = paths.filter(p => /\.ssbp$/i.test(p));
    const people = all.filter(p => /^ch\d/i.test(baseName(p).replace(numbered, '')));
    const list = people.length ? people : all;
    const perFolder = new Map();
    for (const p of list) perFolder.set(folderOf(p), (perFolder.get(folderOf(p)) || 0) + 1);
    return list.map((path) => {
        const folder = baseName(folderOf(path));
        const file = baseName(path).replace(/\.ssbp$/i, '');
        return { path, label: folder && perFolder.get(folderOf(path)) === 1 ? folder : `${folder ? `${folder}: ` : ''}${file}` };
    }).sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The chosen file that holds a picture the .ssbp asks for, or ''. It is in a folder named like the .ssbp (downloads with several
 * animations in one place), or where the .ssbp says, or right beside it with a number in front.
 */
export function findPicture(paths, rig, image) {
    const folder = folderOf(rig);
    const at = (start) => {
        const steps = [];
        for (const part of `${start}/${image.replace(/\\/g, '/')}`.split('/')) { if (part === '..') steps.pop(); else if (part && part !== '.') steps.push(part); }
        return steps.join('/').toLowerCase();
    };
    const wants = [at(rig.replace(/\.ssbp$/i, '')), at(folder)];
    for (const want of wants) { const found = paths.find(p => p.toLowerCase() === want); if (found) return found; }
    return paths.find(p => folderOf(p) === folder && baseName(p).replace(numbered, '').toLowerCase() === baseName(wants[1])) || '';
}

/** The two letters that say what kind of weapon a picture is (sw, ln, ax, bw...), or ''. */
export const weaponKind = (path) => /wep_([a-z]{2})[^/]*$/i.exec(String(path))?.[1].toLowerCase() || '';

/** The weapon pictures for a figure, the plainest first. */
export function weaponPictures(paths, kind) {
    const list = paths.filter(p => /\.png$/i.test(p) && kind && weaponKind(p) === kind);
    const plain = (p) => (new RegExp(`wep_${kind}001\\.png$`, 'i').test(p) ? 0 : 1);
    return list.sort((a, b) => plain(a) - plain(b) || baseName(a).localeCompare(baseName(b)));
}

/** What a figure fights with, of all it holds: a bow and not its arrow, a weapon and not a charm worn beside it. */
export function mainWeapon(images) {
    const kinds = [...new Set(images.map(weaponKind).filter(Boolean))];
    return kinds.find(k => k !== 'ar' && k !== 'ac') || kinds[0] || '';
}

/**
 * The picture for a weapon piece of kind `kind`. `chosen`: the weapon picked, '' for empty hands, null for the plainest one. An
 * arrow goes with its bow by number.
 */
export function weaponFor(paths, kind, chosen = null) {
    if (chosen === '') return '';
    if (chosen && weaponKind(chosen) === kind) return chosen;
    const list = weaponPictures(paths, kind);
    const number = kind === 'ar' && /wep_bw(\d+)/i.exec(chosen || '')?.[1];
    return (number && list.find(p => new RegExp(`wep_ar${number}\\.png$`, 'i').test(p))) || list[0] || '';
}

/* ---- somebody whose own animation is not there: their body on another figure's skeleton --------- */

/** What the two letters of a weapon mean, for the list. */
export const WEAPON_WORDS = Object.freeze({ sw: 'sword', lc: 'lance', ax: 'axe', bw: 'bow', dg: 'dagger', mg: 'tome', rd: 'staff' });

/** Names some skeletons have for a part others call something else. */
const ALIAS = { body2A: 'body2', body1A: 'body1', body2_re: 'body2', body1_re: 'body1', NewCell: 'body2', hand_G: 'hand_R_G', hand_P: 'hand_R_P', hand_R: 'hand_R_G', hand_L: 'hand_L_G' };
const isBody = (cell) => !weaponKind(cell.image) && !isEffect(cell);

/**
 * Another figure's parts on this skeleton, by the parts' names. A part the other one does not have is left out (`from` null);
 * weapons stay. `from` says whose picture a cell is cut from: 'body' or 'rig'.
 */
export function wearFigure(cells, body) {
    const own = new Map(body.filter(isBody).map(c => [c.name, c]));
    return cells.map((c) => {
        if (!isBody(c)) return { ...c, from: 'rig' };
        const part = own.get(c.name) || own.get(ALIAS[c.name]) || own.get(Object.keys(ALIAS).find(k => ALIAS[k] === c.name && own.has(k)));
        return part ? { ...part, name: c.name, from: 'body' } : { ...c, from: null };
    });
}

/** The picture most parts of a skeleton are cut from: where a loose picture of somebody goes. */
export function bodyImage(cells) {
    const count = new Map();
    for (const c of cells) if (isBody(c)) count.set(c.image, (count.get(c.image) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

/**
 * The parts every figure has in the same place of its picture, and a rider's horse. Capes, hair, belts and shields are each
 * figure's own: cut from somebody else's picture they would be scraps of something else.
 */
const COMMON = /^(head|body|arm|hand|leg)_?\w*$|^hip$|^H_|^acc_H_(arm|leg)|^tail_\d/;
export const isCommonPart = (cell) => COMMON.test(cell.name);

/** An ordinary fighter's skeleton: not a dragon, a change of shape or a pair, and with a body that has the usual parts. */
export function isPlainRig(path, cells) {
    if (/Trans|Dragon|Pair|Weapon|Boss/i.test(baseName(path))) return false;
    const names = new Set(cells.map(c => c.name));
    return ['head_N', 'body1', 'body2', 'arm_R1', 'arm_L1', 'leg_R1', 'leg_L1'].every(n => names.has(n));
}

/** A loose picture on this skeleton: these games lay the parts out alike, so the same boxes are cut from it. */
export function wearPicture(cells, width, height) {
    const main = bodyImage(cells);
    return cells.map((c) => {
        if (!isBody(c)) return { ...c, from: 'rig' };
        const fits = isCommonPart(c) && c.image === main && c.x >= 0 && c.y >= 0 && c.x + c.w <= width && c.y + c.h <= height;
        return { ...c, from: fits ? 'body' : null };
    });
}

/**
 * A part cut from another box of the picture. It goes where the skeleton's own part sits: `at` is the middle of that part inside
 * its cell. dx and dy move it, in pixels.
 */
export function rebox(cell, box, at = null, dx = 0, dy = 0) {
    const [w, h] = [Math.max(1, box.w), Math.max(1, box.h)];
    const middle = at || { x: cell.w / 2, y: cell.h / 2 };
    return { ...cell, x: box.x, y: box.y, w, h, px: ((0.5 + cell.px) * cell.w - middle.x - dx) / w, py: ((0.5 + cell.py) * cell.h - middle.y - dy) / h, from: 'body' };
}

/** Moves a part without another box. */
export const nudge = (cell, dx, dy) => (cell.w > 0 && cell.h > 0 ? { ...cell, px: cell.px - dx / cell.w, py: cell.py - dy / cell.h } : cell);

/**
 * How badly a skeleton's boxes fit a picture, 0 being perfect: parts cut through, boxes with nothing in them, and drawing no box
 * covers. `solid` has one byte a pixel, 1 where the picture shows something.
 */
export function misfit(cells, solid, width, height) {
    const main = bodyImage(cells);
    const boxes = new Map();
    for (const c of cells) if (isBody(c) && isCommonPart(c) && c.image === main && c.w > 0 && c.h > 0) boxes.set([c.x, c.y, c.w, c.h].join(), c);
    if (boxes.size < 5) return Infinity;
    const seen = new Uint8Array(width * height);
    let cut = 0;
    let empty = 0;
    for (const { x, y, w, h } of boxes.values()) {
        if (x < 0 || y < 0 || x + w > width || y + h > height) { empty++; continue; }
        let any = false;
        for (let r = y; r < y + h; r++) {
            const from = r * width + x;
            for (let i = from; i < from + w; i++) if (solid[i]) { any = true; seen[i] = 1; }
        }
        if (!any) { empty++; continue; }
        for (let c = x; c < x + w; c++) {
            if (y && solid[y * width + c] && solid[(y - 1) * width + c]) cut++;
            if (y + h < height && solid[(y + h - 1) * width + c] && solid[(y + h) * width + c]) cut++;
        }
        for (let r = y; r < y + h; r++) {
            if (x && solid[r * width + x] && solid[r * width + x - 1]) cut++;
            if (x + w < width && solid[r * width + x + w - 1] && solid[r * width + x + w]) cut++;
        }
    }
    let missed = 0;
    for (let i = 0; i < seen.length; i++) if (solid[i] && !seen[i]) missed++;
    return cut + empty * 40 + missed / 20;
}

/* ---- a weapon picture of any size in a hand made for another one ------------------------------ */

/** The box around what shows, inside [x0, x1): { x, y, w, h } or null. `solid` has one byte a pixel. */
function solidBox(solid, width, height, x0 = 0, x1 = width) {
    let [l, t, r, b] = [width, height, -1, -1];
    for (let y = 0; y < height; y++) for (let x = x0; x < x1; x++) if (solid[y * width + x]) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = y; }
    return r < 0 ? null : { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}

/** The books of a tome picture, left to right: the closed one, then the open one. One picture can be of one book only. */
function books(solid, width, height) {
    const all = solidBox(solid, width, height);
    if (!all) return [];
    let gap = null;
    for (let x = all.x, from = -1; x <= all.x + all.w; x++) {
        const empty = x < all.x + all.w && !Array.from({ length: height }, (_, y) => solid[y * width + x]).some(Boolean);
        if (empty) { if (from < 0) from = x; } else { if (from >= 0 && x - from > (gap?.n || 0)) gap = { at: from, n: x - from }; from = -1; }
    }
    return gap ? [solidBox(solid, width, height, 0, gap.at), solidBox(solid, width, height, gap.at, width)].filter(Boolean) : [all];
}

/**
 * Where a hand made for one weapon holds a picture of another. The cell knows how far from its lower end the first one is
 * held; so is the new one, in the middle of its handle there. A bow is held at its back, half way up.
 * @param {object} cell the weapon cell of the skeleton
 * @param {string} kind sw, lc, ax, dg, rd, bw, mg
 * @param {Uint8Array} solid one byte a pixel
 * @param {number|null} length how long the weapon should be drawn, null for as it is (pictures from the game share one scale)
 * @returns {{ box: object, scale: number, px: number, py: number } | null} the piece to cut, how much to scale it, its turning point
 */
export function fitWeapon(cell, kind, solid, width, height, length = null) {
    const piece = kind === 'mg' ? (() => { const all = books(solid, width, height); return all[cell.x > 8 ? 1 : 0] || all[0]; })() : solidBox(solid, width, height);
    if (!piece) return null;
    const scale = length ? length / Math.max(piece.w, piece.h) : 1;
    if (kind === 'mg') return { box: piece, scale, px: cell.px, py: cell.py };
    if (kind === 'bw') {
        const back = cell.w * (0.5 - cell.px);      // from the hand to the right edge
        return { box: piece, scale, px: 0.5 - Math.min(0.5, back / (piece.w * scale)), py: cell.py };
    }
    const below = Math.min(cell.h * (0.5 - cell.py), piece.h * scale * 0.55);
    const row = piece.y + piece.h - below / scale;
    const near = Math.max(2, piece.h * 0.03);
    let [sum, n] = [0, 0];
    for (let y = Math.max(piece.y, Math.floor(row - near)); y <= Math.min(piece.y + piece.h - 1, row + near); y++) {
        for (let x = piece.x; x < piece.x + piece.w; x++) if (solid[y * width + x]) { sum += x + 0.5; n++; }
    }
    const middle = n ? sum / n : piece.x + piece.w / 2;
    return { box: piece, scale, px: (middle - piece.x) / piece.w - 0.5, py: 0.5 - below / (piece.h * scale) };
}

/**
 * Takes a flat background off a picture, in place: everything of the corners' colour that can be reached from the edge, and
 * holes of exactly that colour (between a bow and its string). The weapon may have the same colour in it. False when the
 * picture has no flat background, or is already cut out.
 * @param {Uint8ClampedArray} data RGBA
 */
export function clearBackground(data, width, height) {
    const corners = [0, width - 1, (height - 1) * width, height * width - 1].map(i => i * 4);
    if (corners.some(i => data[i + 3] < 200)) return false;
    const base = [0, 1, 2].map(k => corners.map(i => data[i + k]).sort((a, b) => a - b)[1]);
    const off = (i) => Math.hypot(data[i] - base[0], data[i + 1] - base[1], data[i + 2] - base[2]);
    if (corners.filter(i => off(i) > 40).length > 1) return false;
    const gone = new Uint8Array(width * height);
    const open = [];
    const reach = (p) => { if (!gone[p] && off(p * 4) < 70) { gone[p] = 1; open.push(p); } };
    for (let x = 0; x < width; x++) { reach(x); reach((height - 1) * width + x); }
    for (let y = 0; y < height; y++) { reach(y * width); reach(y * width + width - 1); }
    while (open.length) {
        const p = open.pop();
        const x = p % width;
        if (x > 0) reach(p - 1);
        if (x < width - 1) reach(p + 1);
        if (p >= width) reach(p - width);
        if (p < width * (height - 1)) reach(p + width);
    }
    for (let p = 0; p < gone.length; p++) if (!gone[p] && off(p * 4) < 22) gone[p] = 1;
    // The edge is a mix of both: as much of the background as is in it goes, colour and all.
    for (let p = 0; p < gone.length; p++) {
        const i = p * 4;
        if (gone[p]) { data[i + 3] = 0; continue; }
        const x = p % width;
        const beside = (x > 0 && gone[p - 1]) || (x < width - 1 && gone[p + 1]) || (p >= width && gone[p - width]) || (p + width < gone.length && gone[p + width]);
        const d = beside ? off(i) : 999;
        if (d >= 170) continue;
        const keep = Math.max(0.1, d / 170);
        for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, (data[i + k] - base[k] * (1 - keep)) / keep));
        data[i + 3] = Math.round(data[i + 3] * keep);
    }
    return true;
}
