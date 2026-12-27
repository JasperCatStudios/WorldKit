import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/scene-sprites-core.js';
import { normalizeCastStore, stepCast } from '../src/scene-cast-core.js';
import { splitBySpeaker } from '../src/cognition-emotion-core.js';

/*
 * Scene sprites: four WorldKit characters who all use SillyTavern's own Seraphina sprites (one folder, 28 expressions),
 * put in and out of the scene by the speaker tags in a short chat, then laid out beside the chat.
 */

const fixture = JSON.parse(readFileSync(new URL('./fixtures/seraphina-sprites.json', import.meta.url), 'utf8'));
const pack = JSON.parse(readFileSync(new URL('../docs/examples/seraphina-sprite-cast.characters.json', import.meta.url), 'utf8'));
const marker = { open: '⟦', close: '⟧' };

/** Name or alias to the card, the way status-logic's findCardForName does it (plain aliases only here). */
const cardFor = (name) => {
    const n = String(name || '').trim().toLowerCase();
    return fixture.cast.find(c => c.name.toLowerCase() === n)
        || fixture.cast.find(c => (c.aliases || []).some(a => a.pattern.toLowerCase() === n)) || null;
};
/** What chat.js hands the scene cast for one message: the tagged speakers, as their card names (strangers as written). */
const speakersOf = (message) => splitBySpeaker(message.mes, marker, '').map(p => cardFor(p.name)?.name || p.name);

/** The cast after each message, as scene-cast.js keeps it (grace of three messages, the default). */
function castAfterEach(chat) {
    const store = normalizeCastStore({});
    return chat.map((m, i) => { stepCast(store, speakersOf(m), i, 3); return store.present.map(p => p.name); });
}

test('Seraphina\'s folder has SillyTavern\'s 28 default expressions, and every one is found for every character', () => {
    assert.equal(S.SPRITE_LABELS.length, 28);
    assert.deepEqual(fixture.sprites.map(s => s.label).sort(), [...S.SPRITE_LABELS].sort());
    const sharing = fixture.cast.filter(c => c.spriteFolder);
    assert.equal(sharing.length, 4);
    for (const card of sharing) {
        assert.equal(S.folderFor(card), 'Seraphina');
        for (const label of S.SPRITE_LABELS) {
            const hit = S.chooseSprite(fixture.sprites, label);
            assert.equal(hit.label, label);
            assert.equal(hit.path, `/characters/Seraphina/${label}.png?t=20261219`);
        }
    }
    // A card with no folder of its own uses the folder named after it, as SillyTavern names a character's folder.
    assert.equal(S.folderFor({ name: 'Vesper' }), 'Vesper');
    assert.equal(S.folderFor({ name: 'Vesper', spriteFolder: '/Seraphina/winter/' }), 'Seraphina/winter');
});

test('the speaker tags put people in the scene and take them out after three messages away', () => {
    const casts = castAfterEach(fixture.chat);
    assert.deepEqual(casts[0], [], 'a reply with no tags puts nobody in');
    assert.deepEqual(casts[2], ['Seraphina']);
    assert.deepEqual(casts[3], ['Seraphina'], 'your own message does not take her out');
    // An alias in the tag is the card: "Elowen the Herbalist" and "Sir Thalia" join as Elowen and Thalia.
    assert.deepEqual(casts[4], ['Seraphina', 'Elowen', 'Thalia', 'Guard']);
    assert.deepEqual(casts[5], ['Seraphina', 'Elowen', 'Thalia', 'Guard', 'Mira']);
    assert.deepEqual(casts[7], ['Seraphina', 'Thalia', 'Mira'], 'Elowen and the guard have been away three messages');
    assert.deepEqual(casts[8], ['Seraphina']);
});

test('drawing the same message again does not move the clock', () => {
    const store = normalizeCastStore({});
    stepCast(store, ['Seraphina'], 0);
    for (let i = 0; i < 5; i++) assert.equal(stepCast(store, ['Seraphina'], 0).changed, false);
    assert.equal(store.tick, 1);
    stepCast(store, [], 1); stepCast(store, [], 2);
    assert.deepEqual(store.present.map(p => p.name), ['Seraphina']);
    assert.deepEqual(stepCast(store, [], 3).left, ['Seraphina']);
});

test('only people with a card get a sprite; a stranger in the scene is passed over', () => {
    const present = castAfterEach(fixture.chat)[5];
    const people = present.map(n => cardFor(n)).filter(Boolean).map(c => ({ id: c.id, name: c.name, card: c }));
    assert.deepEqual(people.map(p => p.name), ['Seraphina', 'Elowen', 'Thalia', 'Mira']);
    const shown = S.orderCast(people, S.normalizeSpriteSettings({}));
    assert.deepEqual(shown.map(p => p.name), ['Seraphina', 'Elowen', 'Thalia', 'Mira']);
});

test('each person\'s expression comes from their own newest lines', () => {
    const upTo = (n) => fixture.chat.slice(0, n + 1);
    const resolve = (n) => cardFor(n)?.name || '';
    const parts = S.latestParts(upTo(5), { marker, resolve });
    const label = (name) => {
        const part = parts.get(name.toLowerCase());
        return S.pickLabel({ tagged: part ? { label: S.labelFromTags(part.text), messageId: part.messageId } : null });
    };
    assert.equal(parts.get('elowen').messageId, 4);
    assert.equal(parts.get('thalia').messageId, 5, 'her line in message 5, not her thought in message 4');
    assert.equal(parts.has('guard'), false, 'a stranger has no card to resolve to');
    assert.ok(parts.get('mira').at < parts.get('thalia').at, 'Thalia speaks after Mira in message 5, so she spoke last');
    assert.equal(S.latestSpeaker(['c_mira', 'c_thalia'], new Map([['c_mira', parts.get('mira').at], ['c_thalia', parts.get('thalia').at]])), 'c_thalia');
    assert.equal(label('Elowen'), 'excitement');
    assert.equal(label('Thalia'), 'sadness');
    assert.equal(label('Mira'), 'amusement');
    assert.equal(label('Seraphina'), 'neutral', 'her newest lines (message 4) carry no tag');
    assert.equal(S.pickLabel({ tagged: { label: S.labelFromTags(S.latestParts(upTo(2), { marker, resolve }).get('seraphina').text), messageId: 2 } }), 'caring');
});

test('the newer of the classifier\'s label and a tag wins, a tag in the same message too; with neither, the fallback', () => {
    assert.equal(S.pickLabel({ classified: { label: 'joy', messageId: 4 }, tagged: { label: 'anger', messageId: 6 } }), 'anger');
    assert.equal(S.pickLabel({ classified: { label: 'joy', messageId: 6 }, tagged: { label: 'anger', messageId: 4 } }), 'joy');
    assert.equal(S.pickLabel({ classified: { label: 'joy', messageId: 6 }, tagged: { label: 'anger', messageId: 6 } }), 'anger', 'a tag in the same message was chosen for that line');
    assert.equal(S.pickLabel({}), 'neutral');
    assert.equal(S.pickLabel({ fallback: 'curiosity' }), 'curiosity');
});

test('tags and classifier words map onto the 28 labels', () => {
    assert.equal(S.labelFromTags('[whisper]"Quiet."[/whisper] [scared]"Run!"[/scared]'), 'fear');
    assert.equal(S.labelFromTags('[whisper]"Quiet."[/whisper]'), '', 'a delivery that is no feeling');
    assert.equal(S.labelFromTags('[/excited]'), '', 'a closing tag is not read');
    assert.equal(S.labelForWord('happy'), 'joy');
    assert.equal(S.labelForWord('embarrassed'), 'embarrassment');
    assert.equal(S.labelForWord('shout'), 'anger');
    // A label the folder lacks falls back to its family, then the fallback, then neutral, then any sprite.
    assert.equal(S.chooseSprite(fixture.sprites, 'happy').label, 'joy');
    assert.equal(S.chooseSprite(fixture.sprites, 'zzz', 'relief').label, 'relief');
    const two = [{ label: 'pout', path: '/characters/X/pout.png' }, { label: 'neutral', path: '/characters/X/neutral-2.png' }, { label: 'neutral', path: '/characters/X/neutral.png' }];
    assert.equal(S.chooseSprite(two, 'joy').path, '/characters/X/neutral.png', 'the file named exactly after the label is the main one');
    assert.equal(S.chooseSprite([{ label: 'pout', path: '/p.png' }], 'joy').path, '/p.png');
    assert.equal(S.chooseSprite([], 'joy'), null);
});

test('spacing, alignment, offsets and each person\'s nudge place the row', () => {
    const area = { left: 0, width: 1000 };
    const items = ['a', 'b', 'c'].map(key => ({ key, width: 200, height: 300 }));
    const at = (o) => S.layoutSprites({ area, items, ...o }).map(p => p.left);
    assert.deepEqual(at({ spacing: 50 }), [150, 400, 650], 'centred: 700 wide in 1000');
    assert.deepEqual(at({ spacing: 50, align: 'start' }), [0, 250, 500]);
    assert.deepEqual(at({ spacing: 50, align: 'end' }), [300, 550, 800]);
    assert.deepEqual(at({ spacing: -100 }), [300, 400, 500], 'below zero they overlap');
    assert.deepEqual(at({ spacing: 50, offsetX: 40 }), [190, 440, 690]);
    const nudged = S.layoutSprites({ area, items, spacing: 50, offsetY: 10, place: { b: { x: -30, y: 25 } } });
    assert.equal(nudged[1].left, 370);
    assert.equal(nudged[1].bottom, 35);
    assert.equal(nudged[0].bottom, 10);
    // Too wide for the side: squeezed to fit by overlapping, starting at the side's edge.
    const wide = S.layoutSprites({ area: { left: 100, width: 500 }, items, spacing: 80 });
    assert.equal(wide[0].left, 100);
    assert.equal(wide[2].left + wide[2].width, 600);
    assert.ok(wide.every(p => p.squeezed));
});

test('the side beside the chat, and the whole width when that side has no room', () => {
    const box = { viewport: 1920, chatLeft: 560, chatRight: 1360 };
    assert.deepEqual(S.spriteArea('left', box), { left: 0, width: 560, side: 'left' });
    assert.deepEqual(S.spriteArea('right', box), { left: 1360, width: 560, side: 'right' });
    assert.deepEqual(S.spriteArea('screen', box), { left: 0, width: 1920, side: 'screen' });
    assert.equal(S.spriteArea('left', { viewport: 400, chatLeft: 0, chatRight: 400 }).side, 'screen', 'a phone');
});

test('order: as they joined, by name, your own; and whoever spoke last is kept when there are too many', () => {
    const people = fixture.cast.slice(0, 4).map(c => ({ id: c.id, name: c.name }));
    const names = (o, spoke) => S.orderCast(people, S.normalizeSpriteSettings(o), spoke).map(p => p.name);
    assert.deepEqual(names({}), ['Seraphina', 'Elowen', 'Thalia', 'Mira']);
    assert.deepEqual(names({ order: 'name' }), ['Elowen', 'Mira', 'Seraphina', 'Thalia']);
    assert.deepEqual(names({ order: 'custom', customOrder: ['c_mira', 'c_seraphina'] }), ['Mira', 'Seraphina', 'Elowen', 'Thalia']);
    const spoke = new Map([['c_seraphina', 8], ['c_thalia', 5], ['c_mira', 5], ['c_elowen', 4]]);
    assert.deepEqual(names({ maxShown: 2 }, spoke), ['Seraphina', 'Thalia']);
    const ids = people.map(p => p.id);
    assert.deepEqual(S.moveInOrder([], ids, 'c_mira', -1), ['c_seraphina', 'c_elowen', 'c_mira', 'c_thalia']);
    assert.deepEqual(S.moveInOrder([], ids, 'c_seraphina', -1), ids, 'the first cannot go further left');
    const z = S.stackOrder(ids, spoke);
    assert.equal(z.get('c_seraphina'), 4, 'the last to speak is on top');
    assert.equal(z.get('c_elowen'), 1);
    assert.equal(S.latestSpeaker(ids, spoke), 'c_seraphina');
});

test('settings: an empty object is every default (off), and numbers are kept in range', () => {
    const d = S.normalizeSpriteSettings({});
    assert.equal(d.enabled, false);
    assert.equal(d.area, 'left');
    assert.equal(d.heightPct, 55);
    assert.equal(d.maxShown, 5, 'five at once by default');
    assert.equal(S.normalizeSpriteSettings({ maxShown: 6 }).maxShown, 5, 'the first version\'s default of 6 becomes 5');
    assert.equal(S.normalizeSpriteSettings({ maxShown: 6, maxShownSet: true }).maxShown, 6, 'a 6 you chose stays');
    assert.equal(S.normalizeSpriteSettings({ maxShown: 9 }).maxShown, 9);
    assert.equal(d.source, 'classifier');
    assert.equal(d.fallback, 'neutral');
    const odd = S.normalizeSpriteSettings({ enabled: true, area: 'up', heightPct: 400, spacing: -9999, maxShown: 0, fallback: 'smug',
        place: { c_mira: { x: 12.4, scale: 1000, flip: true }, c_elowen: { x: 0, y: 0, scale: 100 } } });
    assert.equal(odd.enabled, true);
    assert.equal(odd.area, 'left');
    assert.equal(odd.heightPct, 100);
    assert.equal(odd.spacing, -600);
    assert.equal(odd.maxShown, 1);
    assert.equal(odd.fallback, 'smug', 'a custom expression can be the fallback');
    assert.deepEqual(odd.place, { c_mira: { x: 12, y: 0, scale: 300, flip: true } }, 'a placement left at its default is not kept');
    assert.equal(S.cleanFolder('../secrets'), '');
    assert.equal(S.cleanFolder(' \\Seraphina\\winter\\ '), 'Seraphina/winter');
});

test('the example cast file imports as four characters who share the Seraphina sprites', () => {
    assert.equal(pack.format, 'worldkit-characters');
    assert.equal(pack.version, 1);
    assert.deepEqual(pack.characters.map(c => c.name), ['Seraphina', 'Elowen', 'Thalia', 'Mira']);
    assert.ok(pack.characters.every(c => S.folderFor(c) === 'Seraphina'));
    // The fixture's cast is the same four, with the same aliases.
    for (const c of pack.characters) {
        const f = fixture.cast.find(x => x.name === c.name);
        assert.deepEqual(c.aliases.map(a => a.pattern), f.aliases.map(a => a.pattern));
    }
});

test('uploading: a file goes to the expression its name says, and replacements are listed before anything is sent', () => {
    assert.equal(S.labelFromFileName('joy.png'), 'joy');
    assert.equal(S.labelFromFileName('Anger-2.PNG'), 'anger');
    assert.equal(S.labelFromFileName('photos/love.smile.webp'), 'love');
    assert.equal(S.labelFromFileName('IMG_2041.jpg'), '');
    const existing = fixture.sprites.filter(x => ['joy', 'anger'].includes(x.label));
    const plan = S.planUploads([{ name: 'joy.png' }, { name: 'fear.png' }, { name: 'joy-2.png' }, { name: 'IMG_2041.jpg' }, { name: 'notes.txt' }, { name: 'anger.webp' }], existing);
    assert.deepEqual(plan.uploads.map(u => [u.index, u.label]), [[0, 'joy'], [1, 'fear'], [5, 'anger']]);
    assert.deepEqual(plan.replacing, ['joy', 'anger'], 'joy and anger already have pictures, so they are asked about');
    assert.deepEqual(plan.skipped.map(x => x.name), ['joy-2.png', 'IMG_2041.jpg', 'notes.txt']);
    // Replace keeps the expression's own name; Add as another takes the next free number.
    const paths = ['/characters/Seraphina/joy.png?t=1', '/characters/Seraphina/joy-2.png?t=1'];
    assert.equal(S.spriteNameFor('joy', paths, 'replace'), 'joy');
    assert.equal(S.spriteNameFor('joy', paths, 'add'), 'joy-3');
    assert.equal(S.spriteNameFor('fear', paths, 'add'), 'fear');
});

test('the 28 tiles of a folder, and who else a change to it reaches', () => {
    const slots = S.expressionSlots([...fixture.sprites.filter(x => x.label !== 'grief'), { label: 'joy', path: '/characters/Seraphina/joy-2.png' }, { label: 'smirk', path: '/characters/Seraphina/smirk.png' }]);
    assert.equal(slots.length, 29, 'the 28, then a label of the folder\'s own');
    const withCustom = S.expressionSlots(fixture.sprites, ['smug', 'pout']);
    assert.deepEqual(withCustom.slice(28).map(x => [x.label, x.path, x.custom]), [['smug', '', true], ['pout', '', true]], 'custom expressions get empty tiles after the 28');
    assert.equal(slots.find(x => x.label === 'grief').path, '', 'an empty slot');
    const joy = slots.find(x => x.label === 'joy');
    assert.equal(joy.count, 2);
    assert.equal(joy.path, '/characters/Seraphina/joy.png?t=20261219', 'the main file is shown');
    assert.deepEqual(slots.at(-1), { label: 'smirk', path: '/characters/Seraphina/smirk.png', count: 1, custom: true });
    const cards = fixture.cast;
    assert.deepEqual(S.sharingFolder(cards, 'Seraphina', 'c_elowen'), ['Seraphina', 'Thalia', 'Mira']);
    assert.deepEqual(S.sharingFolder(cards, 'Vesper', 'c_vesper'), []);
});

test('custom expressions: SillyTavern\'s naming rules, tags, uploads and the kept labels', () => {
    assert.deepEqual(S.spriteLabels(['Smug', 'smug', 'joy', 'bad!name', 'pout_2']).slice(28), ['smug', 'pout_2']);
    assert.equal(S.checkCustomName('smug', []).ok, true);
    assert.equal(S.checkCustomName('Smug', ['smug']).ok, false, 'already there');
    assert.equal(S.checkCustomName('joyful', []).ok, false, 'starts with one of the 28, which SillyTavern refuses');
    assert.equal(S.checkCustomName('smug face', []).ok, false, 'no spaces');
    const labels = S.spriteLabels(['smug', 'pout_2']);
    assert.equal(S.labelFromTags('[smug]"Of course."[/smug]', labels), 'smug');
    assert.equal(S.labelFromTags('[smug]"Of course."[/smug]'), 'pride', 'without the custom one, smug is the nearest of the 28');
    assert.equal(S.labelFromTags('[pout_2]"Fine."', labels), 'pout_2');
    const plan = S.planUploads([{ name: 'smug.png' }, { name: 'smug-2.png' }, { name: 'pout.png' }], [], labels);
    assert.deepEqual(plan.uploads.map(u => u.label), ['smug']);
    assert.deepEqual(plan.skipped.map(x => x.name), ['smug-2.png', 'pout.png']);
    const sprites = [...fixture.sprites, { label: 'smug', path: '/characters/Seraphina/smug.png' }];
    assert.equal(S.chooseSprite(sprites, 'smug').path, '/characters/Seraphina/smug.png');
    assert.equal(S.chooseSprite(fixture.sprites, 'smug', 'smug').label, 'pride', 'a folder without a smug picture shows the nearest of the 28');
    assert.equal(S.pickLabel({ classified: { label: 'Smug', messageId: 3 } }), 'smug');
    const moods = S.withMoods({}, [{ id: 'c_mira', label: 'pout_2' }], 5, 1);
    assert.deepEqual(moods, { c_mira: { label: 'pout_2', messageId: 5, at: 1 } }, 'a custom label is kept as it is');
    assert.deepEqual(S.withMoods(moods, [], 5), {}, 'a swiped reply takes its labels with it');
});

test('switching people off in a crowded scene makes room for the others under the most-shown limit', () => {
    const people = fixture.cast.slice(0, 4).map(c => ({ id: c.id, name: c.name }));
    const settings = S.normalizeSpriteSettings({ maxShown: 2 });
    const spoke = new Map([['c_seraphina', 8], ['c_thalia', 5], ['c_mira', 5.5], ['c_elowen', 4]]);
    assert.deepEqual(S.orderCast(S.splitHidden(people, []).on, settings, spoke).map(p => p.name), ['Seraphina', 'Mira']);
    let hidden = S.withHidden([], 'c_mira', true);
    hidden = S.withHidden(hidden, 'c_seraphina', true);
    const { on, off } = S.splitHidden(people, hidden);
    assert.deepEqual(off.map(p => p.name), ['Seraphina', 'Mira']);
    assert.deepEqual(S.orderCast(on, settings, spoke).map(p => p.name), ['Elowen', 'Thalia'], 'the two switched off make room');
    hidden = S.withHidden(hidden, 'c_mira', false);
    assert.deepEqual(hidden, ['c_seraphina'], 'switched back on');
    assert.deepEqual(S.normalizeHidden(['a', 'a', 7, '', 'b']), ['a', 'b']);
});

/* ---- effects ---- */

test('moves and marks by feeling, and your own mark pictures ahead of the built-in ones', () => {
    assert.equal(S.moveFor('joy'), 'hop');
    assert.equal(S.moveFor('anger'), 'shake');
    assert.equal(S.moveFor('grief'), 'sink');
    assert.equal(S.moveFor('love'), 'lean');
    assert.equal(S.moveFor('surprise'), 'jolt');
    assert.equal(S.moveFor('neutral'), '');
    assert.equal(S.overlayFor('love'), 'heart');
    assert.equal(S.overlayFor('kiss'), 'heart');
    assert.equal(S.overlayFor('nervousness'), 'sweat');
    assert.equal(S.overlayFor('neutral'), '');
    const builtIn = S.overlayPicture('sadness', []);
    assert.equal(builtIn.kind, 'tear');
    assert.ok(builtIn.src.startsWith('data:image/svg+xml'));
    assert.equal(builtIn.own, false);
    const own = [{ label: 'tear', path: '/characters/WorldKit overlays/tear.png' }, { label: 'smug', path: '/characters/WorldKit overlays/smug.png' }];
    assert.deepEqual(S.overlayPicture('grief', own), { kind: 'tear', src: '/characters/WorldKit overlays/tear.png', own: true });
    assert.deepEqual(S.overlayPicture('smug', own), { kind: 'smug', src: '/characters/WorldKit overlays/smug.png', own: true }, 'a picture named after the feeling itself');
    assert.equal(S.overlayPicture('neutral', own), null);
    for (const kind of S.OVERLAY_KINDS) assert.ok(S.BUILTIN_OVERLAYS[kind], `a built-in ${kind}`);
});

test('effect switches: all off until you choose, and the ones that are gone are dropped', () => {
    const fx = S.normalizeSpriteSettings({ fx: { stepForward: true, faceSpeaker: true, drawnFacing: 'left', pairs: true } }).fx;
    assert.deepEqual(fx, { moves: false, overlays: false, overlayStay: false, overlaySize: 14, overlayY: 4, overlayX: 68, overlayFolder: 'WorldKit overlays' });
    assert.equal(S.normalizeSpriteSettings({ fx: { overlayFolder: '../x' } }).fx.overlayFolder, 'WorldKit overlays');
});

/* ---- SillyTavern's Visual Novel mode ---- */

test('Visual Novel mode: the row spans the width and stands on top of the chat strip, or behind it', () => {
    const s = S.normalizeSpriteSettings({ area: 'left', align: 'start', heightPct: 55 });
    assert.deepEqual(s.vn, { stand: 'above', heightPct: 95 });
    // A computer: the chat column in the middle; the stage 1000 high under the top bar.
    const desk = { viewport: 1920, stageHeight: 1000, chatLeft: 560, chatRight: 1360 };
    const normal = S.spriteStage(s, { ...desk, vn: false, chatTop: 0 });
    assert.deepEqual(normal, { area: { left: 0, width: 560, side: 'left' }, floor: 0, room: 550, align: 'start' });
    // Visual Novel mode: the chat is a strip 40% high along the bottom (its top 600 below the stage's top).
    const above = S.spriteStage(s, { ...desk, vn: true, chatTop: 600 });
    assert.deepEqual(above, { area: { left: 0, width: 1920, side: 'screen' }, floor: 400, room: 570, align: 'center' });
    const behind = S.spriteStage(S.normalizeSpriteSettings({ vn: { stand: 'behind' } }), { ...desk, vn: true, chatTop: 600 });
    assert.deepEqual(behind, { area: { left: 0, width: 1920, side: 'screen' }, floor: 0, room: 900, align: 'center' });
    // A phone in Visual Novel mode: the chat strip is full width; the row still stands above it.
    const phone = S.spriteStage(s, { vn: true, viewport: 390, stageHeight: 780, chatLeft: 0, chatRight: 390, chatTop: 470 });
    assert.equal(phone.floor, 310);
    assert.equal(phone.area.width, 390);
    // Laid out, every sprite's feet are on top of the chat strip, and the five fit across the phone.
    const items = ['a', 'b', 'c', 'd', 'e'].map(key => ({ key, width: phone.room * 0.66, height: phone.room }));
    const spots = S.layoutSprites({ area: phone.area, items, spacing: 0, align: phone.align, offsetY: phone.floor });
    assert.ok(spots.every(p => p.bottom === 310));
    assert.ok(spots[0].left >= 0 && spots[4].left + spots[4].width <= 391);
    assert.ok(spots.every((p, i) => i === 0 || p.left > spots[i - 1].left), 'each one a step right of the last, never behind it');
    // Too big for a phone (standing behind the chat, tall): made smaller so they still read left to right.
    const tall = ['a', 'b', 'c', 'd'].map(key => ({ key, width: 464, height: 702 }));
    const fit = S.layoutSprites({ area: { left: 0, width: 390 }, items: tall, spacing: 0 });
    assert.ok(fit.every(p => p.width <= 390 && p.height < 702));
    assert.ok(fit.every((p, i) => i === 0 || p.left > fit[i - 1].left));
    assert.equal(Math.round(fit[3].left + fit[3].width), 390);
    // A chat that fills the window leaves no room above it: they stand behind it instead of vanishing.
    assert.equal(S.spriteStage(s, { vn: true, viewport: 390, stageHeight: 780, chatTop: 40 }).floor, 0);
});

test('a custom expression cannot have a dash, which SillyTavern cuts the expression at', () => {
    assert.equal(S.checkCustomName('very-smug', []).ok, false);
    assert.equal(S.checkCustomName('very_smug', []).ok, true);
});

test('Visual Novel mode on a phone: two wide pictures stand side by side, not one behind the other', () => {
    const items = [{ key: 'anna', width: 335, height: 442 }, { key: 'bram', width: 390, height: 442 }];
    const area = { left: 0, width: 390 };
    const spots = S.layoutSprites({ area, items, overlap: 0.4 });
    const covered = (spots[0].left + spots[0].width - spots[1].left) / spots[0].width;
    assert.ok(covered <= 0.5, `the first is covered for ${covered}`);
    assert.ok(spots[0].left >= 0 && spots[1].left + spots[1].width <= 391);
    const one = S.layoutSprites({ area, items: items.slice(0, 1), overlap: 0.4 });
    assert.equal(one[0].height, 442, 'one person keeps their size');
});

test('a person made bigger by hand grows even where the row was made to fit, and the others keep their size', () => {
    const area = { left: 0, width: 390 };
    const at = (scale) => S.layoutSprites({ area, overlap: 0.4, items: [{ key: 'a', width: 335, height: 442, scale }, { key: 'b', width: 390, height: 442 }] });
    const [one, two] = [at(1), at(1.5)];
    assert.ok(one[0].shrink < 1, 'this row was made to fit');
    assert.ok(Math.abs(two[0].height - one[0].height * 1.5) <= 1);
    assert.equal(two[1].height, one[1].height);
});

test('Who\'s showing says why someone has no sprite, and nothing for those who have one', () => {
    assert.equal(S.whyNoSprite({ off: true, shown: false, missing: { crowd: 3 } }), 'off in this chat');
    assert.equal(S.whyNoSprite({ missing: { crowd: 3 } }), 'not shown: only 3 at once');
    assert.equal(S.whyNoSprite({ missing: { folder: 'Mira' } }), 'no pictures in "Mira"');
    assert.equal(S.whyNoSprite({ shown: true, missing: { folder: 'Mira' } }), '');
    assert.equal(S.whyNoSprite({}), '', 'not drawn yet: no reason is made up');
});

test('the room of a crowded row: the widest who may stand in it, whoever is shown', () => {
    assert.deepEqual(S.roomFor([100, 300, 0, 200, 250], 3), [300, 250, 200]);
    assert.deepEqual(S.roomFor([], 3), []);
    const area = { left: 0, width: 400 };
    const row = (keys, crowd) => S.layoutSprites({ area, crowd, items: keys.map(key => ({ key, width: { a: 300, b: 200, c: 250, d: 350 }[key], height: 400 })) });
    const crowd = S.roomFor([300, 200, 250, 350], 4);
    const all = row(['a', 'b', 'c', 'd'], crowd);
    assert.ok(all[0].shrink < 1);
    // d steps out: everyone else is as big as before, and the row still fits.
    const three = row(['a', 'b', 'c'], crowd);
    assert.deepEqual(three.map(p => p.height), [all[0].height, all[0].height, all[0].height]);
    assert.ok(three[2].left + three[2].width <= 401);
    // Without a crowd, or with one smaller than the row, the row itself is what has to fit, as before.
    assert.equal(row(['a', 'b', 'c', 'd'], [])[0].shrink, all[0].shrink);
    assert.equal(row(['a', 'b', 'c', 'd'], [10])[0].shrink, all[0].shrink);
});

test('nothing in the styles makes a sprite or a portrait in the chat swell: the moves only shift and tilt', () => {
    const css = readFileSync(new URL('../modules/scene/scene.css', import.meta.url), 'utf8');
    for (const move of Object.keys(S.MOVES)) {
        const frames = css.match(new RegExp(`@keyframes wk-sprite-${move} \\{.*`))?.[0];
        assert.ok(frames, move);
        assert.doesNotMatch(frames, /scale|matrix|zoom|width|height/, move);
    }
    assert.match(css, /\.wk-sprite-body img \{ width: auto; max-width: none; height: 100%;/, 'a picture is as tall as its place, whatever its shape');
    const main = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    for (const rule of main.match(/\.sillynpc-chat-avatar(:hover)? \{[^}]*\}/g)) assert.doesNotMatch(rule, /transform/);
});
