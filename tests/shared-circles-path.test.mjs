import test from 'node:test';
import assert from 'node:assert/strict';
import { put } from './helpers/swipe-host.mjs';

/* The whole way a shared circle takes to the story: the settings, the chat, the scene and the tree, through the real files. */

const { getSettings } = await import('../src/settings.js');
const { cognitionSettings } = await import('../src/cognition.js');
const { buildCurrentCognition } = await import('../src/cognition-inject.js');
const { voiceBlock } = await import('../src/cognition-voice.js');
const { defaultWorld, saveDefaultWorld, makeChatCopy, dropChatCopy, canonWorld, saveCanonWorld } = await import('../src/cognition-kin.js');
const { noteSpeakers } = await import('../src/scene-cast.js');
const { personKey } = await import('../src/cognition-kin-core.js');

const s = getSettings();
s.enabled = true;
// The stand-in's player is Robin: here the parent, with a persona card.
s.characters = [{ id: 'rob', name: 'Robin', isPersona: true }, { id: 'osw', name: 'Oswin' }, { id: 'not', name: 'Notos' }];
s.cognition = { ...(s.cognition || {}), enabled: true, familyTrees: true, circles: true };
const k = personKey;
const circle = { id: 'st', name: 'The Stormbound Tide', kind: 'pirate crew', about: 'Smugglers who hide the hunted.', members: [{ key: k('rob'), role: 'captain' }, { key: k('osw') }, { key: k('not') }] };
saveDefaultWorld({ ...defaultWorld(), people: s.characters.map(c => ({ key: k(c.id), id: c.id, name: c.name })), parents: [{ parent: k('rob'), child: k('osw'), kind: 'birth' }], circles: [circle] });
put('Oswin and Notos mend a net by the fire.');
noteSpeakers(['Oswin', 'Notos'], 0);
put('I sit down with them.', { user: true });
const LINE = /- (Secret: )?Robin, Oswin and Notos are all in The Stormbound Tide, a pirate crew\. Robin is the captain\. What it is: Smugglers who hide the hunted\./;
const story = async () => (await buildCurrentCognition()).text;

test('never named in the chat, the shared circle reaches the story prompt once', async () => {
    assert.equal(cognitionSettings().enabled, true);
    const text = await story();
    assert.match(text, LINE);
    assert.equal(text.split('Stormbound Tide').length, 2);
    assert.match(text, /Robin is Oswin's parent\./);
});

test('and the phone, for the one who speaks', async () => {
    const out = await voiceBlock('phone', { voices: ['Oswin'], player: true });
    assert.match(out.text, /Robin and Oswin are both in The Stormbound Tide|Oswin and Robin are both in The Stormbound Tide/);
});

test('a chat with its own copy of the tree uses the copy', async () => {
    makeChatCopy();
    const copy = canonWorld();
    copy.circles[0].name = 'The Quiet Tide';
    saveCanonWorld('', copy);
    assert.match(await story(), /are all in The Quiet Tide, a pirate crew/);
    dropChatCopy();
    assert.match(await story(), LINE);
});

test('a secret circle goes the same way, marked secret, once', async () => {
    saveDefaultWorld({ ...defaultWorld(), circles: [{ ...circle, secret: true }] });
    const text = await story();
    assert.match(text, /- Secret: Robin, Oswin and Notos are all in The Stormbound Tide/);
    assert.equal(text.split('Stormbound Tide').length, 2);
    saveDefaultWorld({ ...defaultWorld(), circles: [circle] });
    assert.doesNotMatch(await story(), /secret/i, 'made open again, nothing calls it secret in the very next reply');
});

test('switched off, no circle is sent', async () => {
    s.cognition = { ...s.cognition, circles: false };
    assert.doesNotMatch(await story(), /Stormbound/);
    s.cognition = { ...s.cognition, circles: true };
});
