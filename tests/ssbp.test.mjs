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

test('a body on another skeleton: by the names of the parts, or cut from a loose picture', async () => {
    const { wearFigure, wearPicture, rebox, nudge, misfit, isPlainRig, bodyImage } = await import('../src/ssbp-core.js');
    const cell = (name, x, y, w = 20, h = 20, image = 'tex/all.png') => ({ name, image, x, y, w, h, px: 0, py: 0 });
    const names = ['head_N', 'body1', 'body2', 'arm_R1', 'arm_L1', 'leg_R1', 'leg_L1'];
    const rig = [...names.map((n, i) => cell(n, i * 20, 0)), cell('acc_cape', 0, 20), cell('Wep_BaseR', 0, 0, 9, 9, 'tex/wep_sw.png')];

    const worn = wearFigure(rig, [cell('head_N', 5, 5), cell('body2', 6, 6), cell('Wep_BaseR', 1, 1, 9, 9, 'wep_ax.png')]);
    assert.deepEqual(worn.map(c => c.from), ['body', null, 'body', null, null, null, null, null, 'rig']);
    assert.equal(worn[8].image, 'tex/wep_sw.png', 'the weapon belongs to the movements');
    assert.equal(wearFigure([cell('body2A', 0, 0)], [cell('body2', 7, 0)])[0].x, 7);

    assert.equal(bodyImage(rig), 'tex/all.png');
    assert.deepEqual(wearPicture(rig, 120, 40).map(c => c.from), ['body', 'body', 'body', 'body', 'body', 'body', null, null, 'rig'], 'not outside the picture, and nobody else\'s cape');

    // The joint stays where it was, seen from the middle of the part.
    const old = { ...cell('hip', 0, 0, 40, 40), px: 0.25, py: -0.25 };
    const fresh = rebox(old, { x: 100, y: 50, w: 20, h: 10 }, { x: 10, y: 30 }, 2, 0);
    assert.deepEqual([(0.5 + fresh.px) * 20 - 10, (0.5 + fresh.py) * 10 - 5], [30 - 10 - 2, 10 - 30]);
    assert.equal(nudge(cell('a', 0, 0), 5, 0).px, -0.25);

    const solid = new Uint8Array(140 * 40);
    for (let i = 0; i < 7; i++) for (let y = 2; y < 18; y++) for (let x = 2; x < 18; x++) solid[y * 140 + i * 20 + x] = 1;
    assert.equal(misfit(rig, solid, 140, 40), 0);
    assert.ok(misfit(rig.map(c => ({ ...c, x: c.x + 7 })), solid, 140, 40) > 100);
    assert.equal(misfit(rig.slice(0, 2), solid, 140, 40), Infinity);

    assert.equal(isPlainRig('x/ch01_A_M_Normal.ssbp', rig), true);
    assert.equal(isPlainRig('x/ch01_A_F_Dragon.ssbp', rig), false);
    assert.equal(isPlainRig('x/ch01_A_M_Normal.ssbp', rig.slice(1)), false);
});

test('a weapon of any size is held where the first one was', async () => {
    const { fitWeapon } = await import('../src/ssbp-core.js');
    const { ownRig } = await import('../src/own-moves.js');
    const cell = ownRig('sword').cells.find(c => c.name === 'weapon');
    // A sword 20 wide and 300 tall, off the middle of a 200 by 400 picture.
    const [w, h] = [200, 400];
    const solid = new Uint8Array(w * h);
    for (let y = 50; y < 350; y++) for (let x = 120; x < 140; x++) solid[y * w + x] = 1;
    const asIs = fitWeapon(cell, 'sw', solid, w, h);
    assert.deepEqual(asIs.box, { x: 120, y: 50, w: 20, h: 300 });
    assert.ok(Math.abs(asIs.px) < 0.03);
    assert.ok(Math.abs((0.5 - asIs.py) * 300 - (0.5 - cell.py) * cell.h) < 0.01, 'as far from the pommel as before');
    const small = fitWeapon(cell, 'sw', solid, w, h, 150);
    assert.equal(small.scale, 0.5);
    assert.ok(Math.abs((0.5 - small.py) * 150 - (0.5 - cell.py) * cell.h) < 0.01);
    assert.equal(fitWeapon(cell, 'sw', new Uint8Array(w * h), w, h), null);
});

test('two books in one picture are told apart, one book does for both', async () => {
    const { fitWeapon } = await import('../src/ssbp-core.js');
    const { ownRig } = await import('../src/own-moves.js');
    const [shut, open] = ownRig('tome').cells.filter(c => /wep_mg/.test(c.image));
    const solid = new Uint8Array(100 * 40);
    const fill = (a, b) => { for (let y = 5; y < 35; y++) for (let x = a; x < b; x++) solid[y * 100 + x] = 1; };
    fill(5, 30);
    assert.deepEqual([fitWeapon(shut, 'mg', solid, 100, 40).box.x, fitWeapon(open, 'mg', solid, 100, 40).box.x], [5, 5]);
    fill(50, 95);
    assert.deepEqual([fitWeapon(shut, 'mg', solid, 100, 40).box.x, fitWeapon(open, 'mg', solid, 100, 40).box.x], [5, 50]);
});

test('a flat background goes, the same colour inside the weapon stays', async () => {
    const { clearBackground } = await import('../src/ssbp-core.js');
    const n = 20;
    const data = new Uint8ClampedArray(n * n * 4);
    const put = (x, y, c) => data.set([...c, 255], (y * n + x) * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) put(x, y, [0, 177, 64]);
    for (let y = 4; y < 16; y++) for (let x = 4; x < 16; x++) put(x, y, [40, 40, 60]);
    for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) put(x, y, [30, 150, 80]);
    assert.equal(clearBackground(data, n, n), true);
    const alpha = (x, y) => data[(y * n + x) * 4 + 3];
    assert.deepEqual([alpha(0, 0), alpha(3, 3), alpha(9, 9), alpha(6, 6)], [0, 0, 255, 255]);
    assert.equal(clearBackground(data, n, n), false, 'already cut out');
});
