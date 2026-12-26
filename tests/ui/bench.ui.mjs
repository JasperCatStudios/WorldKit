/** The workbench crafts' screens: every step played well with a finger and with the action button, on easy to hard, left alone, and turned round. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { FINGER, KEYS, ORDINARY } from './bench-players.mjs';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
let size = [640, 400];
let frame = null;
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
const w = dom.window;
const heard = new Map();
for (const [name, target] of [['window', w], ['document', w.document]]) {
    const add = target.addEventListener.bind(target); const drop = target.removeEventListener.bind(target);
    target.addEventListener = (type, fn, o) => { if (/nwsapi/.test(new Error().stack || '')) { add(type, fn, o); return; } heard.set(`${name}:${type}`, (heard.get(`${name}:${type}`) || new Set()).add(fn)); add(type, fn, o); };
    target.removeEventListener = (type, fn, o) => { heard.get(`${name}:${type}`)?.delete(fn); drop(type, fn, o); };
}
const listeners = () => [...heard.values()].reduce((n, s) => n + s.size, 0);
Object.assign(globalThis, { window: w, document: w.document, devicePixelRatio: 1, requestAnimationFrame: f => { frame = f; return 1; }, cancelAnimationFrame: () => { frame = null; } });
// A canvas that draws nothing, but refuses a number that is not one.
const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 40 }) : /Gradient/.test(String(k)) ? (...a) => { if (a.some(v => !Number.isFinite(v))) throw new Error(`not a number in ${String(k)}`); return { addColorStop() {} }; } : (...a) => { if (a.some(v => typeof v === 'number' && !Number.isFinite(v))) throw new Error(`not a number in ${String(k)}`); }),
    set: (t, k, v) => { if (/undefined|NaN/.test(String(v))) throw new Error(`${String(k)} = ${v}`); t[k] = v; return true; },
});
w.HTMLCanvasElement.prototype.getContext = () => ctx;
w.HTMLCanvasElement.prototype.toDataURL = () => '';
w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
const { createBench } = await import('../../modules/activities/games/bench/bench.js');
const GAMES = {
    gigai: (await import('../../modules/activities/games/bench/gigai.js')).GIGAI,
    sealing: (await import('../../modules/activities/games/bench/sealing.js')).SEALING,
    gadgetry: (await import('../../modules/activities/games/bench/gadgetry.js')).GADGETRY,
    sewing: (await import('../../modules/activities/games/bench/sewing.js')).SEWING,
};
const { BUILT_IN_PRESETS } = await import('../../src/activity-presets.js');
const { normalizeCraft, slotAccepts } = await import('../../src/craft/craft-core.js');
const CRAFTS = BUILT_IN_PRESETS.bleach.crafts;
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
const madeOf = (id, r) => { const c = normalizeCraft(CRAFTS[id]); return { id: r.id, name: r.name, level: r.level, slots: r.slots, materials: r.slots.map(s => c.materials.find(m => slotAccepts(s, m))) }; };
const recipesOf = (id) => normalizeCraft(CRAFTS[id]).recipes;

/** Plays a whole craft; player is null for somebody who only starts each step and then does nothing. */
function play(id, recipe, player, { difficulty = 'normal', seed = 1, touch = false, seconds = 300, during = null } = {}) {
    let over = null; const said = [];
    const bench = createBench({ game: GAMES[id], made: madeOf(id, recipe), difficulty, touch, assist: touch, rng: seeded(seed), onSay: (t, how) => said.push(t, how), onOver: (scores, steps) => { over = Object.fromEntries(steps.map((s, i) => [s.id, scores[i]])); } });
    const cv = bench.el.querySelector('canvas'); w.document.body.append(bench.el); frame(performance.now());
    const { state } = bench; const u = () => Math.min(...size) / 100; let at = [50, 50];
    const fire = (type, x, y) => { at = [x, y]; const e = new w.MouseEvent(type, { clientX: (x - 50) * u() + size[0] / 2, clientY: (y - 50) * u() + size[1] / 2, bubbles: true, cancelable: true }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: touch ? 'touch' : 'mouse' }); cv.dispatchEvent(e); };
    const key = (type) => cv.dispatchEvent(new w.KeyboardEvent(type, { code: 'Space', bubbles: true, cancelable: true })); let down = false; let held = false;
    const h = { down(x, y) { if (down) h.up(); down = true; fire('pointerdown', x, y); }, to(x, y) { fire('pointermove', x, y); }, up(...p) { if (down) { down = false; fire('pointerup', ...(p.length ? p : at)); } }, hold(on) { if (on !== held) { held = on; key(on ? 'keydown' : 'keyup'); } }, tap() { h.hold(false); h.hold(true); h.hold(false); }, next() { bench.el.querySelector('button').click(); } };
    let n = 0; let was = null;
    while (!over && n < seconds * 62) {
        if (was !== state.play) { was = state.play; h.up(); h.hold(false); }
        if (state.play && state.gate && n % 30 === 29) { if (player === KEYS || player === ORDINARY.keys) h.tap(); else { h.down(50, 98); h.up(); } }
        else if (state.play && !state.gate && state.wait <= 0 && player) { const S = state.play.S; S.tick = (S.tick ?? -1) + 1; player[GAMES[id].steps(madeOf(id, recipe))[state.at].id](S, state.play, state.b, h); }
        bench.run(16); if (n % 20 === 0) bench.paint(); during?.(n, bench); n++;
    }
    bench.stop(); bench.el.remove();
    return { over, said, seconds: n * 0.016 };
}
const only = process.env.CRAFT ? [process.env.CRAFT] : Object.keys(GAMES);
for (const id of only) {
    for (const [who, player, box, touch] of [['a finger on a phone', FINGER, [340, 520], true], ['the mouse on a computer', FINGER, [900, 540], false], ['the action button', KEYS, [900, 540], false]]) {
        test(`${id}: every recipe can be made well with ${who}`, () => {
            size = box; const bad = [];
            for (const recipe of recipesOf(id)) for (const [difficulty, seed] of [['easy', 1], ['normal', 2], ['hard', 3]]) {
                const { over, said, seconds } = play(id, recipe, player, { difficulty, seed, touch });
                if (process.env.SHOW) console.log(who, recipe.id, difficulty, seconds.toFixed(0), 's', JSON.stringify(over, (k, v) => (typeof v === 'number' ? Math.round(v * 100) : v)));
                if (!over) { bad.push(`${recipe.id} ${difficulty}: never over`); continue; }
                for (const [step, v] of Object.entries(over)) if (!(v >= (difficulty === 'hard' ? 0.6 : 0.72))) bad.push(`${recipe.id} ${difficulty} ${step}: ${v.toFixed(2)}`);
                if (said.some(t => /undefined|null|NaN/.test(t))) bad.push(`${recipe.id}: a hole in the words`);
            }
            assert.deepEqual(bad, []);
        });
    }
    test(`${id}: somebody ordinary, a little late and a little off, still makes something`, () => {
        const bad = [];
        for (const [who, player] of [['finger', ORDINARY.finger], ['action button', ORDINARY.keys]]) for (const recipe of recipesOf(id).filter((r, i, all) => i === 0 || r.level > all[i - 1].level)) for (const seed of [4, 5]) {
            size = [900, 540]; const { over } = play(id, recipe, player, { seed });
            if (process.env.SHOW) console.log('ordinary', who, recipe.id, JSON.stringify(over, (k, v) => (typeof v === 'number' ? Math.round(v * 100) : v)));
            if (!over) { bad.push(`${who} ${recipe.id}: never over`); continue; }
            const all = Object.values(over); if (all.reduce((a, v) => a + v, 0) / all.length < 0.45) bad.push(`${who} ${recipe.id}: ${JSON.stringify(over)}`);
        }
        assert.deepEqual(bad, []);
    });
    test(`${id}: doing nothing never does well`, () => {
        size = [900, 540]; const { over } = play(id, recipesOf(id)[0], null, { seconds: 60 });
        assert.ok(!over || Object.values(over).every(v => v < 0.45), JSON.stringify(over));
    });
    test(`${id}: a phone turned round in the middle changes nothing, and nothing is left behind`, () => {
        size = [340, 520]; const before = listeners(); const recipe = recipesOf(id)[0];
        const { over } = play(id, recipe, FINGER, { touch: true, during: (n) => { if (n % 200 === 199) size = size[0] < size[1] ? [560, 240] : [340, 520]; if (n % 200 === 199) frame?.(performance.now()); } });
        assert.ok(over && Object.values(over).every(v => v > 0.6), JSON.stringify(over)); assert.equal(listeners(), before);
    });
}
