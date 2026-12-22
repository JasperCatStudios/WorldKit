import test from 'node:test';
import assert from 'node:assert/strict';
import { readSsbp, piecesOf, poseFrames, listRigs, findPicture, weaponPictures, weaponFor, mainWeapon, SsbpError } from '../src/ssbp-core.js';

/** Writes a small animation by hand: a root, a body on it and a hand on the body. Nothing here is from a game. */
function build({ version = 3, parents = [-1, 0, 1], frames = 3, name = 'Idle' } = {}) {
    const b = new DataView(new ArrayBuffer(4096));
    let end = 32;
    const room = (n) => { const at = end; end += Math.ceil(n / 4) * 4; return at; };
    const str = (s) => { const at = room(s.length + 1); [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0))); return at; };
    const i16 = (o, ...v) => v.forEach((x, i) => b.setInt16(o + i * 2, x, true));
    const u32 = (o, ...v) => v.forEach((x, i) => b.setUint32(o + i * 4, x, true));
    const f32 = (o, ...v) => v.forEach((x, i) => b.setFloat32(o + i * 4, x, true));
    [...'SSPB'].forEach((c, i) => b.setUint8(i, c.charCodeAt(0)));
    u32(4, version);
    const cells = room(28);
    const map = room(8);
    u32(cells, str('body'), map); i16(cells + 8, 0, 5, 6, 20, 40); f32(cells + 20, 0, 0); u32(map + 4, str('tex/body.png'));
    const pack = room(16);
    const parts = room(28 * 3);
    parents.forEach((p, i) => { u32(parts + i * 28, str(`part${i}`)); i16(parts + i * 28 + 4, i, p); u32(parts + i * 28 + 16, str('')); });
    const init = room(80 * 3);
    parents.forEach((_, i) => { const o = init + i * 80; i16(o, i); i16(o + 8, i ? 0 : -1, i * 100, 0, 0, i === 2 ? 128 : 255); f32(o + 40, 1, 1); });
    const anim = room(32);
    const table = room(4 * Math.max(1, frames));
    u32(anim, str(name), init, table); i16(anim + 20, frames, 30);
    for (let n = 0; n < frames; n++) {
        const at = room(3 * 6 + 2 + 4);
        u32(table + n * 4, at);
        i16(at, 0); u32(at + 2, 1);                                    // the root shows nothing
        i16(at + 6, 1); u32(at + 8, 1 << 5 | 1 << 11); i16(at + 12, 50); f32(at + 14, 90);   // moved up 5, turned a quarter
        i16(at + 18, 2); u32(at + 20, 2);                              // mirrored
    }
    u32(pack, str('pack'), parts, anim); i16(pack + 12, 3, 1);
    u32(16, cells, pack); i16(28, 1, 1);
    return b.buffer.slice(0, end);
}
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4, `${a} is not ${b}`));

test('an animation: pieces hang on each other, turn and mirror', () => {
    const ss = readSsbp(build());
    assert.deepEqual([ss.cells[0].name, ss.cells[0].image, ss.cells[0].w, ss.cells[0].h], ['body', 'tex/body.png', 20, 40]);
    const [body, hand] = piecesOf(ss, 'Idle', 1);
    const at = ({ m }, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    near(at(body, 10, 20), [10, -5]);                 // its middle: 10 to the right, 5 up
    near(at(body, 10, 0), [-10, -5]);                 // a quarter turn to the left puts its top on the left
    near(at(hand, 10, 20), [10, -25]);                // 20 along the body, which now points up
    near(at(hand, 0, 20), [10, -35]);                 // mirrored: its left edge is where the right one would be
    assert.ok(Math.abs(hand.alpha - 128 / 255) < 1e-6);
});

test('poses: frames spread over the movement, and something for a file with other names', () => {
    const ss = readSsbp(build());
    assert.deepEqual(poseFrames(ss, 'idle'), { name: 'Idle', at: [0, 1, 2] });
    assert.equal(poseFrames(ss, 'attack'), null);
    assert.equal(poseFrames(readSsbp(build({ name: 'wave' })), 'idle').name, 'wave');
    assert.equal(poseFrames(readSsbp(build({ name: 'Attack2' })), 'attack').name, 'Attack2');
});

test('a wrong, old, cut or damaged file is refused in plain words and never hangs', () => {
    assert.throws(() => readSsbp(new ArrayBuffer(4)), /not an \.ssbp/);
    assert.throws(() => readSsbp(build({ version: 2 })), /version 2/);
    const good = build();
    for (let n = 32; n < good.byteLength; n += 12) {
        try { const ss = readSsbp(good.slice(0, n)); for (let k = 0; k < 3; k++) piecesOf(ss, 'Idle', k); } catch (err) { assert.ok(err instanceof SsbpError, err.stack); }
    }
    assert.throws(() => piecesOf(readSsbp(build({ parents: [2, 0, 1] })), 'Idle', 0), SsbpError, 'parts that hang on each other in a ring');
});

test('the chosen files: who is there, their pictures, their weapons', () => {
    const paths = ['A/Hero/ch01_Hero.ssbp', 'A/Hero/tex/Body.png', 'A/Two/ch02_a.ssbp', 'A/Two/ch02_b.ssbp', 'A/Two/_12_body.png', 'A/fx/hit.ssbp', 'W/wep_bw002.png', 'W/wep_bw001.png', 'W/wep_ar001.png', 'W/wep_ar002.png'];
    assert.deepEqual(listRigs(paths).map(r => r.label), ['Hero', 'Two: ch02_a', 'Two: ch02_b']);
    assert.deepEqual(listRigs(['x/hit.ssbp']).map(r => r.label), ['x']);
    assert.equal(findPicture(paths, paths[0], 'tex/body.png'), 'A/Hero/tex/Body.png');
    assert.equal(findPicture(paths, paths[2], 'tex/body.png'), 'A/Two/_12_body.png');
    assert.equal(findPicture(paths, paths[0], '../Two/none.png'), '');
    assert.equal(findPicture(['F/tex/b.png', 'F/ch1_Bat/tex/b.png'], 'F/ch1_Bat.ssbp', 'tex/b.png'), 'F/ch1_Bat/tex/b.png', 'its own folder comes first');
    assert.equal(findPicture(['F/tex/b.png', 'F/ch1_Bat/tex/b.png'], 'F/ch1.ssbp', 'tex/b.png'), 'F/tex/b.png');
    assert.equal(mainWeapon(['tex/wep_ar.png', 'tex/wep_bw.png', 'tex/face.png']), 'bw');
    assert.deepEqual(weaponPictures(paths, 'bw'), ['W/wep_bw001.png', 'W/wep_bw002.png']);
    assert.equal(weaponFor(paths, 'ar', 'W/wep_bw002.png'), 'W/wep_ar002.png');
    assert.equal(weaponFor(paths, 'ar'), 'W/wep_ar001.png');
    assert.equal(weaponFor(paths, 'bw', ''), '');
});
