import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroup, createGroupWith, groupReady, addMember, membersOf, MIN_GROUP_MEMBERS, MAX_GROUP_MEMBERS, GROUP_PREFIX } from '../src/phone-groups.js';

const known = ['Mira', 'Dedue', 'Annette', 'Felix', 'Ingrid', 'Sylvain', 'Ashe', 'Mercedes', 'Dimitri'];

test('groupReady says what is missing: a name, then enough people, then not too many', () => {
    assert.deepEqual(groupReady('', ['Mira', 'Dedue']), { ok: false, reason: 'Give the group a name.' });
    assert.equal(groupReady('Lions', ['Mira']).ok, false);
    assert.match(groupReady('Lions', ['Mira', 'mira ']).reason, new RegExp(`at least ${MIN_GROUP_MEMBERS}`));
    assert.deepEqual(groupReady('Lions', ['Mira', 'Dedue']), { ok: true });
    assert.equal(groupReady('Lions', known).ok, false, `more than ${MAX_GROUP_MEMBERS}`);
});

test('createGroupWith makes the group and adds its people in one go, with their names as written', () => {
    const groups = {};
    const out = createGroupWith(groups, '  Blue   Lions ', ['mira', 'Dedue'], { known });
    assert.equal(out.ok, true);
    assert.equal(out.id, `${GROUP_PREFIX}Blue Lions`);
    assert.deepEqual(out.members, ['Mira', 'Dedue']);
    assert.deepEqual(membersOf(groups, out.id, known), ['Mira', 'Dedue']);
});

test('createGroupWith leaves nothing behind when the name is taken or a person is not known', () => {
    const groups = {};
    createGroup(groups, 'Lions');
    assert.equal(createGroupWith(groups, 'lions', ['Mira', 'Dedue'], { known }).ok, false, 'name taken');
    assert.equal(createGroupWith(groups, 'Open', ['Mira', 'Dedue'], { taken: ['#group:open'], known }).ok, false, 'the open group chat');
    const bad = createGroupWith(groups, 'Eagles', ['Mira', 'Edelgard'], { known });
    assert.equal(bad.ok, false);
    assert.match(bad.reason, /Edelgard/);
    assert.deepEqual(Object.keys(groups), ['#group:Lions'], 'no empty group was made');
});

test('the older one-at-a-time way still works', () => {
    const groups = {};
    const g = createGroup(groups, 'Tea');
    assert.equal(addMember(groups, g.id, 'Annette', known).ok, true);
    assert.equal(addMember(groups, g.id, 'annette', known).ok, false);
});
