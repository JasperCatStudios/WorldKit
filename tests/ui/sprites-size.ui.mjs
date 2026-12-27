import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './harness.mjs';

/*
 * An expression sprite keeps its size while people speak: a new expression, a reply being written, somebody pushed out by the
 * most-shown limit, and somebody quiet for a few messages who then speaks again. Only the sizes you set, the window and the number
 * of people change it. The page has no layout here, so what is read is the box each sprite is given.
 */
const t = await setup({ device: 'desktop' });
const d = t.document;
/** Every person's pictures, width by height: no two of the same shape. */
const PICTURES = {
    Mira: { neutral: [200, 300], joy: [420, 300], anger: [120, 300], surprise: [800, 1000] },
    Tomas: { neutral: [240, 300], joy: [150, 300], anger: [500, 300] },
    Wren: { neutral: [180, 300], joy: [390, 300] },
    Odo: { neutral: [300, 300], joy: [200, 300] },
    Pell: { neutral: [260, 300], joy: [200, 300] },
};
globalThis.fetch = async (url) => {
    const name = new URL(url, 'http://localhost/').searchParams.get('name');
    return { ok: true, json: async () => Object.keys(PICTURES[name] || {}).map(label => ({ label, path: `/characters/${name}/${label}.png` })) };
};
globalThis.Image = class {
    set src(v) {
        const [, name, label] = v.match(/characters\/(\w+)\/(\w+)\.png/);
        queueMicrotask(() => { [this.naturalWidth, this.naturalHeight] = PICTURES[name][label]; this.onload?.(); });
    }
};
const sheld = d.createElement('div');
sheld.id = 'sheld';
sheld.__rect = { left: 420, top: 40, width: 500, height: 740 };
d.body.append(sheld);

const { getSettings } = await t.load('src/settings.js');
const cast = await t.load('src/scene-cast.js');
const sprites = await t.load('src/scene-sprites.js');
const bus = globalThis.__eventSource;
const ctx = globalThis.__ctx;

const settle = async (ms = 200) => { for (let k = 0; k < 6; k++) { t.advance(k ? 0 : ms); await new Promise(r => setImmediate(r)); } };
const holder = (n) => d.querySelector(`.wk-sprite[data-id="${n.toLowerCase()}"]:not(.wk-sprite-leaving)`);
const size = (n) => { const h = holder(n); return h && `${h.style.width} x ${h.style.height}`; };
const sizes = (...names) => Object.fromEntries(names.map(n => [n, size(n)]));
const shows = (n) => holder(n)?.dataset.expression;
const NAMES = Object.keys(PICTURES);

/** One message, drawn as SillyTavern would: `lines` is [[name, tag]], or none for your own message. */
async function say(lines, { at = ctx.chat.length } = {}) {
    const mes = lines ? lines.map(([n, tag]) => `⟦${n}⟧ ${tag ? `[${tag}] ` : ''}Good evening.`).join('\n') : 'I nod.';
    ctx.chat[at] = { name: lines ? 'Teller' : 'You', is_user: !lines, mes };
    cast.noteSpeakers((lines || []).map(l => l[0]), at);
    await bus.emit(lines ? 'CHARACTER_MESSAGE_RENDERED' : 'USER_MESSAGE_RENDERED', at);
    await settle();
}
async function reset({ maxShown = 5, vn = false, device = 'desktop' } = {}) {
    t.setDevice(device, vn && device === 'desktop' ? { width: 700 } : {});
    d.body.classList.toggle('waifuMode', vn);
    sheld.__rect = device === 'phone' ? { left: 0, top: 500, width: 390, height: 344 } : { left: 420, top: vn ? 480 : 40, width: 500, height: vn ? 300 : 740 };
    d.getElementById('worldkit-sprite-stage')?.remove();
    const stage = d.createElement('div');
    stage.id = 'worldkit-sprite-stage';
    stage.__rect = { left: 0, top: 40, width: device === 'phone' ? 390 : 1280, height: device === 'phone' ? 804 : 760 };
    d.body.append(stage);
    const s = getSettings();
    s.enabled = true;
    s.characters = NAMES.map(n => ({ id: n.toLowerCase(), name: n, aliases: [], images: [], category: '', statusOverrides: {} }));
    s.scene = { ...(s.scene || {}), enabled: true };
    for (const k of Object.keys(ctx.chatMetadata)) delete ctx.chatMetadata[k];
    ctx.chatMetadata.sillynpc_cast = s.characters.map(c => c.id);
    ctx.chat = [];
    Object.assign(sprites.spriteSettings(), { enabled: true, place: {}, maxShown, maxShownSet: true, source: 'tags', heightPct: 55 });
    sprites.syncSceneSprites();
    await settle();
}

test('one person: a wider or narrower picture is shown in the same box', async () => {
    await reset();
    await say([['Mira']]);
    const before = size('Mira');
    for (const mood of ['joy', 'anger', 'surprise']) {
        await say([['Mira', mood]]);
        assert.equal(shows('Mira'), mood);
        assert.equal(size('Mira'), before, mood);
    }
});

for (const [where, opts] of [['beside the chat', {}], ['in Visual Novel mode', { vn: true }], ['on a phone in Visual Novel mode', { vn: true, device: 'phone' }]]) {
    test(`a crowded row ${where}: the speaker's new expression resizes nobody`, async () => {
        await reset(opts);
        await say([['Mira'], ['Tomas'], ['Wren'], ['Odo']]);
        assert.ok(sprites.spriteReport().shown[0].shrink < 1, 'the row was made to fit');
        const before = sizes('Mira', 'Tomas', 'Wren', 'Odo');
        for (const [who, mood] of [['Mira', 'joy'], ['Tomas', 'anger'], ['Mira', 'anger'], ['Wren', 'joy']]) {
            await say([[who, mood], ...['Mira', 'Tomas', 'Wren', 'Odo'].filter(n => n !== who).map(n => [n])]);
            assert.equal(shows(who), mood);
            assert.deepEqual(sizes('Mira', 'Tomas', 'Wren', 'Odo'), before, `${who}: ${mood}`);
        }
    });
}

test('while a reply is being written: the size holds from the first words to the last', async () => {
    await reset();
    await say([['Mira'], ['Tomas'], ['Wren'], ['Odo']]);
    const before = sizes('Mira', 'Tomas', 'Wren', 'Odo');
    const at = ctx.chat.length;
    for (const part of [[['Tomas']], [['Tomas', 'joy']], [['Tomas', 'joy'], ['Mira']], [['Tomas', 'joy'], ['Mira', 'joy']]]) {
        await say(part, { at });
        assert.deepEqual(sizes('Mira', 'Tomas', 'Wren', 'Odo'), before);
    }
});

test('somebody quiet for a few messages steps out and speaks again: the others neither grow nor shrink', async () => {
    await reset();
    await say([['Mira'], ['Tomas'], ['Wren'], ['Odo']]);
    const before = sizes('Mira', 'Tomas', 'Wren', 'Odo');
    await say(null);
    await say([['Mira'], ['Tomas'], ['Wren']]);
    await say(null);
    assert.equal(holder('Odo'), null, 'Odo stepped out');
    assert.deepEqual(size('Mira'), before.Mira, 'and nobody grew');
    await say([['Mira'], ['Odo']]);
    assert.deepEqual(sizes('Mira', 'Odo'), { Mira: before.Mira, Odo: before.Odo });
});

test('more people than may show: the size does not depend on which of them are kept', async () => {
    await reset({ maxShown: 4 });
    await say([['Odo'], ['Mira'], ['Tomas'], ['Wren'], ['Pell']]);
    assert.equal(holder('Odo'), null);
    const before = size('Mira');
    await say([['Mira'], ['Odo', 'joy']]);
    assert.ok(holder('Odo'));
    assert.equal(size('Mira'), before);
});

test('what still changes it: your Size, the row\'s Height, the window, and how many people there are', async () => {
    await reset();
    await say([['Mira'], ['Tomas'], ['Wren']]);
    const tall = () => parseFloat(holder('Mira').style.height);
    const three = tall();
    const others = sizes('Tomas', 'Wren');
    sprites.setSpriteScale('mira', 150);
    await settle();
    assert.ok(Math.abs(tall() - three * 1.5) <= 1);
    assert.deepEqual(sizes('Tomas', 'Wren'), others, 'theirs stays');
    await say([['Mira', 'joy']]);
    assert.ok(Math.abs(tall() - three * 1.5) <= 1, 'and your size holds when they speak');
    sprites.resetSpritePlace('mira');
    await say([['Mira'], ['Tomas'], ['Wren'], ['Odo'], ['Pell']]);
    const five = tall();
    assert.ok(five < three, 'two more people have to fit');
    for (const n of ['Odo', 'Pell']) sprites.setHiddenInChat(n.toLowerCase(), true);
    await settle();
    assert.equal(tall(), three, 'switched off by you: their room is free again');
    sprites.spriteSettings().heightPct = 30;
    sprites.scheduleDraw(0);
    await settle();
    assert.ok(tall() < three);
});

test('the room is kept for a while, not for good', async () => {
    await reset();
    await say([['Mira'], ['Tomas'], ['Wren'], ['Odo'], ['Pell']]);
    const crowd = parseFloat(holder('Mira').style.height);
    for (let i = 0; i < 6; i++) { await say(null); await say([['Mira']]); }
    assert.ok(parseFloat(holder('Mira').style.height) > crowd);
});
