import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * Moving the expression sprites from Who's showing (the wand menu beside the chat box): the list steps aside, a bar with the size and
 * Done placing shows with no menu open, and placing always ends, leaving nothing on the page that catches taps. And the Scene pane's
 * own button, which folds the WorldKit menu instead.
 */
const t = await setup({ device: 'phone' });
const d = t.document;
const FOLDERS = { Mira: 1, Tomas: 1, Wren: 1 };      // Odo has no pictures
globalThis.fetch = async (url) => {
    const name = new URL(url, 'http://localhost/').searchParams.get('name');
    return { ok: true, json: async () => (FOLDERS[name] ? [{ label: 'neutral', path: `/characters/${name}/neutral.png` }] : []) };
};
globalThis.Image = class { set src(v) { queueMicrotask(() => { this.naturalWidth = 200; this.naturalHeight = 300; this.onload?.(); }); } };
const wand = d.createElement('div');
wand.id = 'extensionsMenu';
d.body.append(wand);

const { getSettings } = await t.load('src/settings.js');
const cast = await t.load('src/scene-cast.js');
const sprites = await t.load('src/scene-sprites.js');
const ui = await t.load('src/ui-scene-sprites.js');
const fold = await t.load('src/menu-fold.js');
const bus = globalThis.__eventSource;

const settle = async (ms = 0) => {
    for (let k = 0; k < 4; k++) { t.advance(k ? 0 : ms); await new Promise(r => setImmediate(r)); }
};
const popups = globalThis.__popups = [];
const popup = () => popups.at(-1);
const closed = () => popups.every(p => !p.dlg.isConnected);
const bar = () => d.querySelector('.sillynpc-placing-bar');
const stage = () => d.getElementById('worldkit-sprite-stage');
const sprite = (id) => stage()?.querySelector(`.wk-sprite[data-id="${id}"]:not(.wk-sprite-leaving)`);
const place = () => getSettings().scene.sprites.place;
const line = (name) => [...popup().dlg.querySelectorAll('.sillynpc-sprite-who-line')].find(l => l.querySelector('span').textContent === name);
const move = (name) => line(name).querySelector(`[aria-label="Move ${name}"]`);
const placeAll = () => popup().dlg.querySelector('.sillynpc-sprite-who-place');
const catching = () => Boolean(stage()?.classList.contains('wk-placing'));

async function reset({ people = ['Mira', 'Tomas', 'Odo'], chatId = 'chat-1' } = {}) {
    sprites.setPlacing(false);
    fold.registerMenuFold(null);
    fold.forgetFold();
    popups.splice(0).forEach(p => p.dlg.remove());
    d.body.classList.remove('waifuMode');
    const s = getSettings();
    s.enabled = true;
    s.characters = ['Mira', 'Tomas', 'Odo', 'Wren'].map(n => ({ id: n.toLowerCase(), name: n, aliases: [], images: [], category: '', statusOverrides: {} }));
    s.scene = { ...(s.scene || {}), enabled: true };
    globalThis.__ctx.chatId = chatId;
    for (const k of Object.keys(globalThis.__ctx.chatMetadata)) delete globalThis.__ctx.chatMetadata[k];
    globalThis.__ctx.chatMetadata.sillynpc_cast = s.characters.map(c => c.id);
    globalThis.__ctx.chat = [{ name: 'Teller', is_user: false, mes: people.map(n => `⟦${n}⟧ Hello.`).join('\n') }];
    cast.noteSpeakers(people, 0);
    Object.assign(sprites.spriteSettings(), { enabled: true, place: {}, maxShown: 5, source: 'none' });
    sprites.pickSprite('');
    sprites.syncSceneSprites();
    await settle(400);
}
async function openList() {
    d.getElementById('worldkit_sprites_wand').click();
    await settle();
    assert.ok(popup()?.dlg.isConnected, 'the list is open');
}
const drag = (el, dx, dy) => {
    const init = { clientX: 100, clientY: 400, pointerId: 1, pointerType: 'touch', button: 0 };
    t.fire(el, 'pointerdown', init);
    t.fire(el, 'pointermove', { ...init, clientX: 100 + dx, clientY: 400 + dy });
    return () => t.fire(el, 'pointerup', { ...init, clientX: 100 + dx, clientY: 400 + dy });
};

test('from the chat: open the list, press Move and resize, drag with a finger, change the size, press Done placing', async () => {
    await reset();
    const before = t.listeners().total;
    await openList();
    t.tap(placeAll());
    await settle();
    assert.ok(closed(), 'the list steps aside');
    assert.ok(bar() && catching());
    assert.equal(bar().querySelector('select').value, '', 'starts on everyone');
    drag(sprite('mira'), 40, -25)();
    await settle(10);
    assert.deepEqual(place().mira, { x: 40, y: 25, scale: 100, flip: false });
    assert.equal(bar().querySelector('select').value, 'mira', 'the size is now for the one touched');
    t.tap(bar().querySelector('[title=Bigger]'));
    assert.equal(place().mira.scale, 105);
    t.tap(t.button(bar(), 'Done placing'));
    await settle(10);
    assert.equal(bar(), null);
    assert.equal(catching(), false, 'the sprites let taps through again');
    assert.equal(sprites.isPlacing(), false);
    assert.equal(place().mira.x, 40, 'the place is kept');
    assert.equal(t.listeners().total, before, 'nothing is left listening on the page');
});

test('a person\'s own Move starts on them, and Reset on the bar puts just them back', async () => {
    await reset();
    place().mira = { x: 9, y: 0, scale: 100, flip: false };
    place().tomas = { x: 30, y: 0, scale: 150, flip: false };
    await openList();
    t.tap(move('Tomas'));
    await settle(10);
    assert.equal(bar().querySelector('select').value, 'tomas');
    assert.ok(sprite('tomas').classList.contains('wk-sprite-picked'));
    const back = t.button(bar(), 'Reset');
    assert.equal(back.disabled, false);
    t.tap(back);
    await settle(10);
    assert.deepEqual(Object.keys(place()), ['mira']);
    assert.equal(back.disabled, true);
    assert.equal(bar().querySelector('input[type=range]').value, '100');
});

test('in the list: reset one person, then everyone', async () => {
    await reset();
    place().mira = { x: 9, y: 0, scale: 100, flip: false };
    place().tomas = { x: 30, y: 0, scale: 150, flip: false };
    await openList();
    const one = () => line('Mira').querySelector('[aria-label^="Reset Mira"]');
    assert.equal(line('Odo').querySelector('[aria-label^="Reset"]'), null, 'nothing to reset for someone never moved');
    t.tap(one());
    assert.deepEqual(Object.keys(place()), ['tomas']);
    assert.equal(one(), null);
    const all = t.button(popup().dlg, 'Reset everyone');
    t.tap(all);
    assert.deepEqual(place(), {});
    assert.equal(all.disabled, true);
});

test('someone with no sprite on the page says why, and cannot be pressed for nothing', async () => {
    await reset();
    await openList();
    assert.equal(move('Mira').disabled, false);
    assert.equal(move('Odo').disabled, true);
    assert.match(line('Odo').textContent, /no pictures in "Odo"/);
    const tick = line('Mira').querySelector('input');
    tick.checked = false;
    t.fire(tick, 'change');
    await settle(10);
    assert.match(line('Mira').textContent, /off in this chat/);
    assert.equal(move('Mira').disabled, true);
    assert.equal(placeAll().disabled, false, 'Tomas is still there');
    t.tap(t.button(popup().dlg, 'Switch everyone off'));
    await settle(10);
    assert.equal(placeAll().disabled, true);
    assert.match(popup().dlg.textContent, /nothing to move/);
    t.tap(t.button(popup().dlg, 'Show everyone'));
    await settle(10);
    assert.equal(placeAll().disabled, false);
    assert.ok(!/nothing to move/.test(popup().dlg.textContent));
    sprites.spriteSettings().maxShown = 1;
    sprites.scheduleDraw(0);
    await settle(10);
    assert.match(popup().dlg.textContent, /not shown: only 1 at once/);
});

test('closing the list with Done starts nothing', async () => {
    await reset();
    await openList();
    popup().completeAffirmative();
    await settle(10);
    assert.equal(bar(), null);
    assert.equal(sprites.isPlacing(), false);
});

test('Escape ends placing, and that press does not reach SillyTavern, which would stop the reply', async () => {
    await reset();
    await openList();
    t.tap(placeAll());
    await settle(10);
    let seen = 0;
    const onKey = () => { seen++; };
    d.addEventListener('keydown', onKey);
    t.key('Escape', { target: d.body });
    assert.deepEqual([bar(), catching(), seen], [null, false, 0]);
    t.key('Escape', { target: d.body });
    assert.equal(seen, 1, 'the next Escape is SillyTavern\'s again');
    d.removeEventListener('keydown', onKey);
});

test('a reply arriving in the middle of a drag does not pull the sprite back, and a newcomer can be placed too', async () => {
    await reset({ people: ['Mira', 'Tomas'] });
    await openList();
    t.tap(placeAll());
    await settle(10);
    const el = sprite('mira');
    const letGo = drag(el, 50, 0);
    const held = el.style.left;
    globalThis.__ctx.chat.push({ name: 'Teller', is_user: false, mes: '⟦Wren⟧ Good evening.' });
    cast.noteSpeakers(['Wren'], 1);
    await bus.emit('CHARACTER_MESSAGE_RENDERED', 1);
    await settle(100);
    assert.equal(el.style.left, held);
    letGo();
    await settle(10);
    assert.equal(place().mira.x, 50);
    assert.ok(bar() && sprite('wren'), 'still placing, with Wren there');
    assert.ok([...bar().querySelectorAll('option')].some(o => o.value === 'wren'));
});

test('a drag the device cuts short keeps the last place, and a second finger does nothing', async () => {
    await reset();
    await openList();
    t.tap(placeAll());
    await settle(10);
    const el = sprite('mira');
    drag(el, 30, 0);
    t.fire(el, 'pointerdown', { clientX: 300, clientY: 100, pointerId: 2, pointerType: 'touch', button: 0 });
    t.fire(el, 'pointermove', { clientX: 390, clientY: 100, pointerId: 2, pointerType: 'touch' });
    t.fire(el, 'pointerup', { clientX: 390, clientY: 100, pointerId: 2, pointerType: 'touch' });
    assert.ok(el.classList.contains('wk-sprite-dragging'), 'the first finger still holds it');
    t.fire(el, 'pointercancel', { clientX: 0, clientY: 0, pointerId: 1 });
    assert.deepEqual(place().mira, { x: 30, y: 0, scale: 100, flip: false });
});

test('the picked person is switched off, then nobody is left: the bar says so and Done is still there', async () => {
    await reset({ people: ['Mira', 'Tomas'] });
    await openList();
    t.tap(move('Mira'));
    await settle(10);
    sprites.setHiddenInChat('mira', true);
    await settle(10);
    assert.equal(sprites.pickedSprite(), '');
    sprites.setHiddenInChat('tomas', true);
    await settle(10);
    assert.match(bar().textContent, /Nobody is shown right now/);
    t.tap(t.button(bar(), 'Done placing'));
    assert.equal(bar(), null);
});

test('another chat ends placing; the same chat read again does not', async () => {
    await reset();
    await openList();
    t.tap(placeAll());
    await settle(10);
    await bus.emit('CHAT_CHANGED', 'chat-1');
    await settle(900);
    assert.ok(bar());
    globalThis.__ctx.chatId = 'chat-2';
    await bus.emit('CHAT_CHANGED', 'chat-2');
    await settle(900);
    assert.deepEqual([bar(), sprites.isPlacing(), catching()], [null, false, false]);
});

test('switching the sprites off, or opening the WorldKit menu, ends placing', async () => {
    await reset();
    await openList();
    t.tap(placeAll());
    await settle(10);
    fold.menuOpened();
    assert.deepEqual([bar(), sprites.isPlacing()], [null, false]);
    await openList();
    t.tap(placeAll());
    await settle(10);
    assert.ok(bar());
    sprites.spriteSettings().enabled = false;
    sprites.syncSceneSprites();
    assert.deepEqual([bar(), stage(), sprites.isPlacing()], [null, null, false]);
});

test('the bar is at the top, low in Visual Novel mode, and follows a turned phone; asking again makes no second bar', async () => {
    await reset();
    await openList();
    t.tap(placeAll());
    await settle(10);
    assert.equal(bar().style.top, '44px');
    d.body.classList.add('waifuMode');
    t.setDevice('phone', { width: 844, height: 390 });
    assert.equal(bar().style.top, `${390 - 12}px`, 'jsdom gives the bar no height');
    t.setDevice('phone');
    assert.equal(bar().style.top, `${844 - 12}px`);
    await openList();
    t.tap(move('Tomas'));
    await settle(10);
    assert.equal(d.querySelectorAll('.sillynpc-placing-bar').length, 1);
    assert.equal(bar().querySelector('select').value, 'tomas');
});

/** The menu's side of folding, as ui-manage.js registers it. */
function fakeMenu() {
    const m = { state: 'open', bar: null };
    fold.registerMenuFold({ fold: (b) => { m.state = 'folded'; m.bar = b; return true; }, unfold: () => { m.state = 'open'; } });
    return m;
}

test('the Scene pane\'s own button still folds the menu and opens it again', async () => {
    await reset();
    const menu = fakeMenu();
    const pane = d.createElement('div');
    d.body.append(pane);
    ui.renderSpriteSection(pane, { makeSwitch: () => d.createElement('input') });
    const btn = pane.querySelector('[data-place-toggle]');
    btn.click();
    assert.deepEqual([menu.state, bar(), btn.textContent.trim()], ['folded', null, 'Done placing']);
    menu.bar.actions[0].run();
    assert.deepEqual([menu.state, sprites.isPlacing(), btn.textContent.trim()], ['open', false, 'Place them by hand']);
    btn.click();
    fold.unfoldMenu();
    assert.equal(sprites.isPlacing(), true, 'Open the menu does not stop it');
    btn.click();
    assert.deepEqual([menu.state, sprites.isPlacing()], ['open', false]);
    btn.click();
    fold.menuClosed();
    assert.equal(sprites.isPlacing(), false, 'closing the menu does');
    assert.equal(pane.querySelector('.sillynpc-sprite-who-place'), null, 'the list in the pane is as it was');
    pane.remove();
});

test('with the menu already folded to its bar, that bar is used, and the menu stays folded at the end', async () => {
    await reset();
    const menu = fakeMenu();
    fold.foldMenu({ text: 'Folded' });
    await openList();
    t.tap(placeAll());
    await settle(10);
    assert.equal(bar(), null, 'no second bar');
    assert.equal(menu.bar.actions[0].label, 'Done placing');
    menu.bar.actions[0].run();
    assert.deepEqual([menu.state, sprites.isPlacing(), menu.bar.actions.length], ['folded', false, 0]);
});
