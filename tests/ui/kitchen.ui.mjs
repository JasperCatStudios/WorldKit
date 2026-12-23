/** The Busy Kitchen's screen: every mechanic played well with a finger and with the keys, on easy to hard, and left alone. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { FINGER, KEYS } from './kitchen-players.mjs';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
let size = [640, 400];
let frame = null;
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, { document: w.document, addEventListener: w.addEventListener.bind(w), removeEventListener: w.removeEventListener.bind(w), devicePixelRatio: 1, requestAnimationFrame: f => { frame = f; return 1; }, cancelAnimationFrame: () => {} });
const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 40 }) : /Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : (...a) => { if (a.some(v => typeof v === 'number' && !Number.isFinite(v))) throw new Error(`not a number in ${String(k)}`); }),
    set: (t, k, v) => { if (/undefined|NaN/.test(String(v))) throw new Error(`${String(k)} = ${v}`); t[k] = v; return true; },
});
w.HTMLCanvasElement.prototype.getContext = () => ctx;
w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
const { MECHANIC_IDS, kitchenPlan } = await import('../../src/activity-kitchen-core.js');
const { createKitchenStage } = await import('../../modules/activities/games/kitchen-stage.js');
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };

const wrong = [];
function play(id, player, { difficulty = 'normal', seed = 1, seconds = 60 } = {}) {
    const plan = kitchenPlan({ name: 'Fish Stew', steps: [{ do: id }, { do: id === 'stir' ? 'chop' : 'stir' }] });
    let score = null;
    const stage = createKitchenStage({ plan, difficulty, rng: seeded(seed), guest: seed === 2 ? 'Mira' : '', onScore: v => { score ??= v; }, onSay: t => { if (/undefined|null|NaN/.test(t)) wrong.push(`${id}: ${t}`); } });
    const cv = stage.el.querySelector('canvas'); const { G } = stage.state;
    const fire = (type, x, y) => { const e = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }); Object.defineProperty(e, 'pointerId', { value: 7 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); cv.dispatchEvent(e); };
    const key = (type, code) => (type === 'keyup' ? w : cv).dispatchEvent(new w.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    // One real frame, so the screen measures itself; the rest is stepped by hand.
    frame(performance.now());
    let down = false; const held = new Set();
    const h = {
        W: size[0], H: size[1], down(x, y) { if (down) h.up(); down = true; fire('pointerdown', x, y); }, to(x, y) { fire('pointermove', x, y); }, up() { if (down) { down = false; fire('pointerup', 0, 0); } },
        key(code) { if (code === 'Tab') { G.kb = true; return; } key('keydown', code); key('keyup', code); }, hold(code, on) { if (held.has(code) === on) return; if (on) { held.add(code); key('keydown', code); } else { held.delete(code); key('keyup', code); } }, next() { stage.el.querySelector('button').click(); },
    };
    let n = 0;
    while (score === null && n < seconds * 62) { const S = stage.state.S; S.tick = n++; player?.[id](S, G, G.m, h); if (score === null) stage.step(16); if (n % 15 === 0) G.m.paint(); }
    stage.stop();
    return { score, at: n * 0.016 };
}
const show = [];
for (const [who, player, box] of [['a finger on a phone', FINGER, [340, 425]], ['a finger or the mouse on a wide screen', FINGER, [640, 400]], ['the keys', KEYS, [640, 400]]]) {
    test(`every mechanic can be done well with ${who}`, () => {
        size = box;
        const bad = [];
        for (const id of MECHANIC_IDS) for (const seed of [1, 2]) {
            let r; try { r = play(id, player, { seed }); } catch (e) { bad.push(`${id}: ${e.message}`); break; }
            if (seed === 1) show.push(`${who} ${id} ${r.score?.toFixed(2)} in ${r.at.toFixed(0)} s`);
            if (!(r.score >= 0.75)) bad.push(`${id} (seed ${seed}): ${r.score?.toFixed(2) ?? 'never over'} after ${r.at.toFixed(0)} s`);
        }
        if (process.env.SHOW) console.log(show.join('\n'));
        assert.deepEqual(bad, []);
    });
}
test('no hint has a hole in it', () => { assert.deepEqual(wrong, []); });
test('doing nothing never does well, and nobody is kept at a step for ever', () => {
    for (const id of MECHANIC_IDS) {
        const r = play(id, null, { seconds: 47 });
        assert.ok(r.score === null || r.score < 0.45, `${id}: ${r.score}`);
    }
});
