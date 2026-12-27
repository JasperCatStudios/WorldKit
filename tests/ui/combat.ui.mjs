import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setup, openWindow, baseline, leftovers } from './harness.mjs';

/*
 * Combat, as SillyTavern shows it: the Combat tab of the settings (every view of it), the fight window from its corner
 * button (set up, pick sides and maps, make sheets, start, the first turns, close) on a computer and a phone, opened and
 * closed over and over; and the boxing pad work, drawn in each world that has it, with no ring ropes in front of the
 * teacher. The corner button is drawn with jQuery's ready, which SillyTavern gives every extension, so the real jQuery runs.
 */
const require = createRequire(import.meta.url);
const t = await setup({ device: 'desktop' });
{ const m = require('jquery'); const jq = typeof m.fn === 'object' ? m : m(t.window); globalThis.$ = globalThis.jQuery = t.window.$ = t.window.jQuery = jq; }
globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) });
const errors = [];
const keep = (...a) => errors.push(a.map(String).join(' '));
const warn = console.warn; const fail = console.error; console.warn = keep; console.error = keep;
t.window.confirm = () => true;
globalThis.devicePixelRatio = t.window.devicePixelRatio = 1;
Object.defineProperty(t.document, 'hidden', { configurable: true, get: () => false });

const { getSettings, initSettings } = await t.load('src/settings.js');
initSettings();
getSettings().characters = [{ id: 'c1', name: 'Mira', category: 'Blue Lions' }, { id: 'c2', name: 'Dedue', category: 'Blue Lions' }];
globalThis.__ctx.chat = [{ name: 'Mira', is_user: false, mes: 'Hello.' }];
// SillyTavern's context has these; the partner's lines come back empty here.
globalThis.__ctx.generateRawData = async () => ''; globalThis.__ctx.generateQuietPrompt = async () => '';
const access = await t.load('src/combat-access.js');
access.setActiveCombatType('fe'); access.setCombatEnabled(true);
await t.load('modules/combat/combat.js');
const { getModulePane } = await t.load('src/module-panes.js');
const { makeSwitch } = await t.load('src/ui-scene-fold.js');
const settle = async (n = 6) => { for (let i = 0; i < n; i++) { t.advance(50); await new Promise(r => setImmediate(r)); } };
await settle();

const corner = () => t.document.getElementById('snpc-combat-btn');
const panel = () => t.document.querySelector('.snpc-fight');
const isOpen = () => Boolean(panel()?.classList.contains('is-open'));
const buttonsIn = (root) => [...root.querySelectorAll('button, .menu_button')];
const press = async (root, text) => { const b = buttonsIn(root).find(x => (typeof text === 'string' ? x.textContent.trim() === text : text.test(x.textContent.trim()))); assert.ok(b, `a "${text}" button`); b.click(); await settle(); return b; };

test('the Combat tab: its switch, and every view drawn once with nothing broken', async () => {
    const pane = t.document.createElement('div'); const head = t.document.createElement('div'); pane.append(head); t.document.body.append(pane);
    getModulePane('combat')(pane, { live: true, makeSwitch, head });
    assert.ok(head.querySelector('input[type="checkbox"]'), 'the tab has its switch');
    const views = [...pane.querySelectorAll('.sillynpc-combat-views button')].map(b => b.textContent.trim());
    assert.deepEqual(views, ['Overview', 'Roster', 'Techniques', 'Equipment', 'Enemies', 'Combat art', 'Map figures', 'Battle maps', 'Story results']);
    for (const name of views) {
        for (let i = 0; i < 2; i++) await press(pane.querySelector('.sillynpc-combat-views'), name);
        assert.equal(pane.querySelectorAll('.sillynpc-combat-body').length, 1, `${name}: one body`);
        assert.ok(pane.querySelector('.sillynpc-combat-body').textContent.trim().length > 0, `${name} shows something`);
        assert.equal(pane.querySelector('.sillynpc-combat-views .is-active').textContent.trim(), name);
        assert.doesNotMatch(pane.textContent, /undefined|\[object Object\]|NaN/, name);
    }
    // The switch hides the corner button and brings it back.
    const box = head.querySelector('input[type="checkbox"]');
    box.checked = false; t.fire(box, 'change'); await settle();
    assert.equal(corner().style.display, 'none');
    box.checked = true; t.fire(box, 'change'); await settle();
    assert.equal(corner().style.display, 'flex');
    pane.remove();
    assert.deepEqual(errors, []);
});

const { eventSource, event_types } = await t.load('../../../events.js');
/** A new chat ends whatever fight was set up or under way, as SillyTavern's chat switch does. */
const newChat = async () => { await eventSource.emit(event_types.CHAT_CHANGED); await settle(); };

for (const device of ['desktop', 'phone']) {
    test(`${device}: the fight window opens from its corner button, sets up, starts, takes turns and closes`, async () => {
        t.setDevice(device);
        await newChat();
        const before = await baseline(t);
        corner().click(); await settle();
        assert.ok(isOpen(), 'the window is open');
        assert.equal(t.document.querySelectorAll('.snpc-fight').length, 1, 'one window');
        assert.ok(panel().classList.contains('is-setup'), 'on the set-up screen: ' + panel().className + ' ' + panel().textContent.slice(0, 200));
        const p = panel();
        assert.match(p.textContent, /Fire Emblem/);
        for (const mode of ['Watch', 'Fight']) await press(p, mode);
        // The battlefields go round with the arrows.
        const field = () => p.textContent.match(/Any battlefield|Open field|River crossing|Mountain pass|Deep forest|Ruined fort|No map/)?.[0];
        const first = field(); await press(p, '›'); await press(p, '‹'); assert.equal(field(), first, 'back where it was');
        const make = buttonsIn(p).find(b => /^Make \d+ sheets?$/.test(b.textContent.trim()));
        if (make) { make.click(); await settle(); }
        assert.doesNotMatch(p.textContent, /undefined|\[object Object\]|NaN/);
        const start = buttonsIn(p).find(b => b.textContent.trim() === 'Start battle');
        assert.ok(start && !start.disabled, 'Start battle is ready');
        start.click(); await settle(20);
        assert.equal(panel().classList.contains('is-setup'), false, 'the fight has begun');
        assert.equal(t.document.querySelectorAll('.snpc-fight').length, 1, 'still one window');
        // Press the first few of the fight's own buttons, as a person would.
        for (let i = 0; i < 4; i++) {
            const move = buttonsIn(panel()).find(b => !b.disabled && b.offsetParent && !/×|History|Send|Retreat|Flee|End|Surrender|Give up/.test(b.textContent));
            if (!move) break;
            move.click(); await settle(10);
            assert.doesNotMatch(panel().textContent, /undefined|\[object Object\]|NaN/);
        }
        // Closed and opened again, the same fight comes back, in one window.
        for (let i = 0; i < 3; i++) {
            panel().querySelector('.snpc-fight-close').click(); await settle(10);
            assert.equal(isOpen(), false, 'closed with ×');
            corner().click(); await settle(10);
            assert.ok(isOpen()); assert.equal(panel().classList.contains('is-setup'), false, 'the fight is still there');
            assert.equal(t.document.querySelectorAll('.snpc-fight').length, 1);
        }
        corner().click(); await settle(10);
        assert.equal(isOpen(), false, 'the corner button closes it too');
        await newChat();
        const left = await leftovers(t, before);
        assert.ok(left.timers <= 0 && left.intervals <= 0 && left.frames <= 0 && left.listeners <= 0, JSON.stringify(left));
        assert.deepEqual(errors, []);
    });
}

test('an enemy with no character card is added from the list beside the battlefield, in a spar and in a fight', async () => {
    t.setDevice('desktop');
    for (const stakes of ['spar', 'fight']) {
        await newChat();
        access.combatPrefs().playStakes = stakes;
        corner().click(); await settle();
        const list = () => panel().querySelector('.snpc-fight-add-enemy select');
        const cls = access.genericClasses('fe')[0];
        const add = async () => { list().value = cls.id; t.fire(list(), 'change'); await settle(); };
        assert.ok(list() && !list().disabled, `${stakes}: the list is there`);
        panel().querySelector('.wk-map-add.is-foe').click(); await settle();
        assert.equal(panel().querySelectorAll('.snpc-fight-add-enemy select').length, 1, 'and on the + panel, once');
        assert.equal(list().options.length, access.genericClasses('fe').length + 1, 'with every type of enemy');
        await add();
        const count = () => panel().querySelector('.snpc-fight-who input[type="number"]');
        assert.equal(count()?.value, '1', 'the new enemy is shown, with how many');
        await add();
        assert.equal(count()?.value, '2', 'picked again, there are two');
        for (let i = 0; i < 12 && !list().disabled; i++) await add();
        assert.ok(list().disabled, 'their side fills up');
        const make = buttonsIn(panel()).find(b => /^Make \d+ sheets?$/.test(b.textContent.trim()));
        if (make) { make.click(); await settle(); }
        await press(panel(), 'Start battle'); await settle(20);
        assert.equal(panel().classList.contains('is-setup'), false, 'the fight has begun');
        assert.ok(panel().textContent.includes(`${cls.name} 2`), 'and they are in it');
        corner().click(); await settle(10);
        await newChat();
    }
    assert.deepEqual(errors, []);
});

test('generic enemies are taken out again: one from its own panel, a whole type from the list', async () => {
    t.setDevice('desktop');
    await newChat();
    corner().click(); await settle();
    const list = () => panel().querySelector('.snpc-fight-add-enemy select');
    const rows = () => [...panel().querySelectorAll('.snpc-fight-generic-row')].map(r => r.querySelector('span').textContent);
    const [one, two] = access.genericClasses('fe');
    const add = async (cls) => { list().value = cls.id; t.fire(list(), 'change'); await settle(); };
    const out = async (where, name) => { const b = buttonsIn(panel().querySelector(where)).find(x => x.textContent.trim() === name); assert.ok(b, `${name} is there`); b.click(); await settle(); };
    assert.equal(rows().length, 0, 'none to begin with');
    for (let i = 0; i < 12 && !list().disabled; i++) await add(one);
    const most = Number(rows()[0].split('× ')[1]);
    await out('.snpc-fight-who-head', 'Take out');
    assert.equal(list().disabled, false, 'there is room again after one is taken out');
    const left = Number(rows()[0].split('× ')[1]);
    assert.ok(left === most - 1 && panel().querySelector('.snpc-fight-who-head b').textContent.includes(one.name), 'one fewer, and another of them shown');
    await add(two);
    assert.equal(rows().length, 2);
    await out('.snpc-fight-generic-row', 'Take out all');
    assert.deepEqual(rows(), [`${two.name} × 1`], 'only the other type is left');
    await out('.snpc-fight-who-head', 'Take out');
    assert.deepEqual(rows(), [], 'and the last one goes too');
    assert.ok(panel().classList.contains('is-setup'));
    assert.doesNotMatch(panel().textContent, /undefined|NaN/);
    await newChat();
    assert.deepEqual(errors, []);
});

/* ---- boxing ------------------------------------------------------------------------------------------------------ */

// A drawing surface that remembers the colours of every line it strokes.
const strokes = [];
const make2d = () => {
    const o = { strokeStyle: '#000', fillStyle: '#000', lineWidth: 1, globalAlpha: 1, canvas: { width: 960, height: 540 } };
    return new Proxy(o, {
        get: (x, k) => {
            if (k === 'stroke') return () => strokes.push({ color: String(x.strokeStyle).toLowerCase(), width: x.lineWidth });
            if (k === 'measureText') return (s) => ({ width: String(s).length * 8 });
            if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
            if (k in x) return x[k];
            return () => ({ addColorStop() {} });
        },
        set: (x, k, v) => { x[k] = v; return true; },
    });
};
const ROPES = ['#8f2219', '#e0523f', '#a89f8c', '#fff6df', '#a5803c', '#ecd08a'];

for (const game of ['brawling', 'hakuda']) {
    test(`boxing (${game}): the pad work draws and plays, with no ring ropes in front of the teacher`, async () => {
        t.setDevice('desktop');
        const saved = t.window.HTMLCanvasElement.prototype.getContext;
        t.window.HTMLCanvasElement.prototype.getContext = function () { return (this.__2d ||= make2d()); };
        try {
            const win = await openWindow(t);
            const { runDrillGame } = await t.load('modules/activities/games/drill-game-ui.js');
            const { normalizeDrill } = await t.load('src/activity-drill-core.js');
            const { seeded } = await t.load('src/activity-harvest-core.js');
            strokes.length = 0;
            const h = runDrillGame(win, { partner: 'Mira', label: 'Pad Work', drill: normalizeDrill({ id: `g-${game}`, game }), difficulty: 'easy', subject: 'brawling', subjectLabel: 'Brawling', rng: seeded(3), onLeave() {}, onAgain() {} });
            for (let i = 0; i < 200 && !h.stage; i++) await settle(1);
            assert.ok(h.stage, 'the game is ready');
            win.main.querySelector('.snpc-dgame-card button').click();
            for (let i = 0; i < 120; i++) { if (i % 9 === 0) { t.fire(t.document.body, 'keydown', { code: 'Space', key: ' ' }); t.advance(40); t.fire(t.document.body, 'keyup', { code: 'Space', key: ' ' }); } t.advance(16); }
            assert.ok(h.run.state.t > 1, 'it runs');
            assert.ok(strokes.length > 50, `the stage is drawn (${strokes.length} lines)`);
            const ropes = strokes.filter(s => ROPES.includes(s.color));
            assert.deepEqual(ropes, [], 'no rope colours are drawn');
            win.main.replaceChildren(); t.advance(300);
            win.close?.();
        } finally { t.window.HTMLCanvasElement.prototype.getContext = saved; }
        assert.deepEqual(errors.filter(e => !/goes on without pictures/.test(e)), []);
    });
}

test.after(() => { console.warn = warn; console.error = fail; });
