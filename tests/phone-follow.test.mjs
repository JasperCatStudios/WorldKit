import test from 'node:test';
import assert from 'node:assert/strict';
import { circleFollows, followState, openMembers, WIDE_MAX } from '../src/phone-follow-core.js';
import { normalizeCircles } from '../src/cognition-circles-core.js';

const m = (key, more = {}) => ({ key, role: '', ...more });
const many = (p, n) => Array.from({ length: n }, (_, i) => m(`${p}${i}`));
const got = (circles, player = 'me') => Object.fromEntries(circleFollows({ circles: normalizeCircles(circles), player }));

test('everybody in a circle with the player, whatever its size; former members, and the player, are not', () => {
    const out = got([{ id: 'a', name: 'Crew', members: [m('me'), m('ana'), m('bo', { role: 'former cook' }), ...many('x', 40)] }]);
    assert.equal(out.ana, 'Crew'); assert.equal(out.bo, undefined); assert.equal(out.me, undefined);
    assert.equal(Object.keys(out).length, 41);
    assert.deepEqual(got([{ id: 'a', name: 'Crew', members: [m('me', { role: 'former captain' }), m('ana')] }]), {}, 'the player left');
    assert.deepEqual(got([{ id: 'a', name: 'Crew', members: [m('ana')] }]), {}); assert.equal(circleFollows({}).size, 0);
});

test('bigger circles and the circles inside count up to WIDE_MAX people, and the smallest shared circle is named', () => {
    const tree = (extra) => [
        { id: 'army', name: 'Army', members: [m('general')] },
        { id: 'one', name: 'First Squad', parentId: 'army', members: [m('me'), m('ana')] },
        { id: 'two', name: 'Second Squad', parentId: 'army', members: [m('bo'), ...many('y', extra)] }];
    assert.deepEqual(got(tree(0)), { ana: 'First Squad', general: 'Army', bo: 'Army' });
    assert.equal(Object.keys(got(tree(WIDE_MAX - 4))).length, WIDE_MAX - 1, 'exactly the most');
    assert.deepEqual(got(tree(WIDE_MAX - 3)), { ana: 'First Squad' }, 'one more, and only the squad counts');
    // in the big circle itself: the others who are directly in it, not everybody below
    assert.deepEqual(got(tree(30), 'general'), {});
});

test('secrets stay out: a secret circle, a secret member, the player as one, and what hangs under a secret circle', () => {
    assert.deepEqual(got([{ id: 's', name: 'Hand', secret: true, members: [m('me'), m('ana')] }]), {});
    assert.deepEqual(got([{ id: 'c', name: 'Club', members: [m('me', { role: 'leader' }), m('ana', { secret: true }), m('bo')] }]), { bo: 'Club' }, 'even for a leader who knows');
    assert.deepEqual(got([{ id: 'c', name: 'Club', members: [m('me', { secret: true }), m('bo')] }]), {});
    const under = [{ id: 'p', name: 'Town', members: [m('ana')] }, { id: 's', name: 'Hand', secret: true, parentId: 'p', members: [m('bo')] }, { id: 'g', name: 'Shop', parentId: 's', members: [m('me'), m('cid')] }];
    assert.deepEqual(got(under), { cid: 'Shop' }, 'the way up goes through a secret');
    assert.deepEqual(got(under, 'ana'), {}, 'and so does the way down');
    assert.equal(openMembers(normalizeCircles(under), normalizeCircles(under)[0], { deep: true }).size, 1);
});

test('what was pressed wins, then Contacts, then a circle; muted once or switched off, a circle follows nobody', () => {
    assert.deepEqual(followState({ circle: 'Crew' }), { on: true, why: 'circle' });
    assert.deepEqual(followState({ circle: 'Crew', saved: true }), { on: true, why: 'saved' });
    assert.deepEqual(followState({ circle: 'Crew', saved: true, pressed: false }), { on: false, why: '' });
    assert.deepEqual(followState({ pressed: true, passed: true, auto: false }), { on: true, why: 'hand' });
    assert.equal(followState({ circle: 'Crew', passed: true }).on, false);
    assert.equal(followState({ circle: 'Crew', auto: false }).on, false);
    assert.equal(followState({}).on, false);
});
