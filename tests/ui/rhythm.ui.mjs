import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

const t = await setup({ device: 'desktop' });
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });
const win = await openWindow(t);
const { runRhythm } = await t.load('modules/activities/games/rhythm-ui.js');
const { stylesOf } = await t.load('src/activity-rhythm-core.js');
const { seeded } = await t.load('src/activity-harvest-core.js');
const main = () => win.main;
const settle = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await new Promise(r => setImmediate(r)); t.advance(150); } };
async function open(more = {}) {
    const p = runRhythm(win, { partner: '', activityId: 'rhythm', label: 'Rhythm Duel', style: stylesOf('')[0], difficulty: 'normal', world: '', bestKey: 'duel-spar-normal', rng: seeded(3), onLeave() {}, onAgain() {}, ...more });
    await settle();
    return p;
}

for (const device of ['desktop', 'phone']) {
    test(`${device}: a whole bout without music, pressed on the beat, ends with a good result`, async () => {
        t.setDevice(device);
        const h = await open();
        assert.equal(main().querySelectorAll('.snpc-pad').length, 4);
        const code = { up: 'ArrowUp', right: 'KeyD', down: 'ArrowDown', left: 'KeyA' };
        for (let i = 0; i < 9000 && !main().querySelector('.snpc-act-result'); i++) {
            for (const q of h.run.cues) if (!q.judged && !q.feint && Math.abs(h.now() - q.at) < 12) {
                if (device === 'phone') t.fire(main().querySelector(`.way-${q.dir}`), 'pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 }); else t.key(code[q.dir], { target: t.document.body });
            }
            t.advance(16);
        }
        assert.ok(h.run.perfect > 50 && h.run.miss < 3, `${h.run.perfect} perfect, ${h.run.miss} missed`);
        assert.match(main().querySelector('.snpc-act-result').textContent, /Not a scratch/);
    });
}

test('a song that cannot be played leaves the bout its own beat', async () => {
    t.setDevice('desktop');
    const h = await open({ song: { file: 'x.mp3', url: '/none/x.mp3' } });
    assert.ok(h && !h.run.music);
    assert.match(main().querySelector('.snpc-act-guide').textContent, /could not be played/);
    main().replaceChildren();
});

test('redraw: opened again and again, nothing doubles or stays behind', async () => {
    const before = await baseline(t);
    for (let i = 0; i < 6; i++) { await open(); assert.equal(main().querySelectorAll('.snpc-rhythm').length, 1); t.advance(400); }
    main().replaceChildren();
    const left = await leftovers(t, before);
    assert.equal(left.frames, 0);
    assert.equal(left.listeners, 0, JSON.stringify(left.by));
});
