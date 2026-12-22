import test from 'node:test';
import assert from 'node:assert/strict';
import { ownRig, isOwnRig, ownMovesComplete, OWN_STYLES, OWN_SHEET, OWN_WEAPONS } from '../src/own-moves.js';
import { ownWeapon } from '../src/own-weapons.js';
import { piecesOf, poseFrames, wearPicture, wearFigure, isCommonPart, weaponKind, POSE_SOURCES } from '../src/ssbp-core.js';

const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const joint = (c) => [(0.5 + c.px) * c.w, (0.5 + c.py) * c.h];

test('our own movements: every way of fighting has all four poses, whole and in one piece', () => {
    assert.ok(ownMovesComplete());
    for (const style of Object.keys(OWN_STYLES)) {
        const ss = ownRig(style);
        for (const pose of Object.keys(POSE_SOURCES)) {
            const plan = poseFrames(ss, pose);
            for (const n of plan.at) {
                const pieces = piecesOf(ss, plan.name, n);
                const names = pieces.map(p => ss.cells[p.cell].name);
                for (const part of ['body1', 'body2', 'arm_R1', 'arm_R2', 'arm_L1', 'arm_L2', 'leg_R1', 'leg_R2', 'leg_L1', 'leg_L2']) assert.equal(names.filter(x => x === part).length, 1, `${style} ${pose} ${n} ${part}`);
                assert.equal(names.filter(x => x.startsWith('head_')).length, 1);
                assert.equal(names.filter(x => x.startsWith('hand_')).length, 2);
                assert.ok(pieces.flatMap(p => p.m).every(Number.isFinite));
            }
        }
    }
    assert.throws(() => ownRig('spoon'));
    assert.throws(() => ownRig('constructor'));
    assert.equal(isOwnRig('own:bow'), true);
    assert.equal(isOwnRig('own:toString'), false);
    assert.equal(isOwnRig('a/own:bow.ssbp'), false);
});

test('our own movements: feet stay on the ground and nobody jumps between two frames', () => {
    for (const style of Object.keys(OWN_STYLES)) {
        const ss = ownRig(style);
        for (const [name, n] of Object.values(POSE_SOURCES)) {
            let before = null;
            for (let i = 0; i < n; i++) {
                const spots = {};
                for (const p of piecesOf(ss, name, i)) {
                    const c = ss.cells[p.cell];
                    if (/^leg_.2$/.test(c.name)) {
                        const [jx, jy] = joint(c);
                        const [, y] = at(p.m, jx, jy + 32);
                        assert.ok(Math.abs(y) < 9, `${style} ${name} ${i}: a foot at ${y.toFixed(1)}`);
                    }
                    if (/^(body|leg)/.test(c.name)) spots[c.name] = at(p.m, ...joint(c));
                }
                if (before) for (const k of Object.keys(spots)) assert.ok(Math.hypot(spots[k][0] - before[k][0], spots[k][1] - before[k][1]) < 46, `${style} ${name} ${i} ${k}`);
                before = spots;
            }
        }
    }
});

test('our own movements take a loose picture or another figure, and the arrow leaves the bow', () => {
    const { cells } = ownRig('sword');
    const body = cells.filter(c => !weaponKind(c.image));
    assert.ok(body.every(isCommonPart));
    assert.ok(body.every(c => c.at), 'a place for a part cut from elsewhere');
    assert.ok(wearPicture(cells, OWN_SHEET.width, OWN_SHEET.height).filter(c => !weaponKind(c.image)).every(c => c.from === 'body'));
    const worn = wearFigure(cells, [{ name: 'hand_R', image: 'x.png', x: 3, y: 0, w: 9, h: 9, px: 0, py: 0 }]);
    assert.equal(worn.find(c => c.name === 'hand_R_G').x, 3, 'a figure that calls its hand something else');
    const bow = ownRig('bow');
    const arrows = Array.from({ length: 12 }, (_, i) => piecesOf(bow, 'Attack1', i).some(p => bow.cells[p.cell].name === 'arrow'));
    assert.equal(arrows[0], true);
    assert.equal(arrows[11], false);
    assert.equal(arrows.filter((a, i) => i && a !== arrows[i - 1]).length, 1);
});

test('drawn weapons are as large as the boxes they are cut from', () => {
    for (const kind of [...Object.values(OWN_STYLES), 'ar'].filter(Boolean)) {
        const w = ownWeapon(kind);
        assert.ok(w.svg.startsWith('<svg'), kind);
        for (const [x, y, bw, bh] of [OWN_WEAPONS[kind], OWN_WEAPONS[`${kind}_open`]].filter(Boolean)) assert.ok(x + bw <= w.width && y + bh <= w.height, kind);
    }
    assert.equal(ownWeapon('constructor'), null);
});
