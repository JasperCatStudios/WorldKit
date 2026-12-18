import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorld, ensurePerson, personKey, oneWorldOf, groupView, groupCircles } from '../src/cognition-kin-core.js';

const k = (id, name) => personKey(id, name);
const cards = [
    { id: 'ich', name: 'Ichigo', category: 'Karakura Town' }, { id: 'isshin', name: 'Isshin', category: 'Soul Society' },
    { id: 'yuzu', name: 'Yuzu', category: 'Karakura Town' }, { id: 'uryu', name: 'Uryu', category: 'Quincy' },
    { id: 'ryuken', name: 'Ryuken', category: 'Quincy' },
];
function tree(people, extra) {
    const w = normalizeWorld({});
    for (const [id, name] of people) ensurePerson(w, { id, name });
    return normalizeWorld({ ...w, ...extra });
}

test('trees kept per group become one tree, with each person once', () => {
    const karakura = tree([['ich', 'Ichigo'], ['yuzu', 'Yuzu'], ['', 'Masaki']], {
        parents: [{ parent: k('', 'Masaki'), child: k('ich'), kind: 'birth' }, { parent: k('', 'Masaki'), child: k('yuzu'), kind: 'birth' }],
        circles: [{ id: 'a', name: 'Kurosaki Clinic', members: [{ key: k('ich') }] }],
    });
    const soul = tree([['isshin', 'Isshin'], ['ich', 'Ichigo']], {
        parents: [{ parent: k('isshin'), child: k('ich'), kind: 'birth' }],
        circles: [{ id: 'b', name: 'Kurosaki Clinic', members: [{ key: k('isshin') }] }],
    });
    const one = oneWorldOf({ 'Karakura Town': karakura, 'Soul Society': soul, '': {} });
    assert.equal(one.people.filter(p => p.key === k('ich')).length, 1);
    assert.equal(one.parents.length, 3);
    assert.equal(one.circles.length, 1);
    assert.equal(one.circles[0].members.length, 2);
});

test('the group filter shows the group and their close family, and the circles they are in', () => {
    const w = tree([['ich', 'Ichigo'], ['isshin', 'Isshin'], ['yuzu', 'Yuzu'], ['uryu', 'Uryu'], ['ryuken', 'Ryuken']], {
        parents: [
            { parent: k('isshin'), child: k('ich'), kind: 'birth' }, { parent: k('isshin'), child: k('yuzu'), kind: 'birth' },
            { parent: k('ryuken'), child: k('uryu'), kind: 'birth' },
        ],
        circles: [
            { id: 'gotei', name: 'Gotei 13' }, { id: 'ten', name: 'Squad Ten', parentId: 'gotei', members: [{ key: k('isshin') }] },
            { id: 'q', name: 'Quincy', members: [{ key: k('uryu') }, { key: k('ryuken') }] },
        ],
    });
    const quincy = groupView(w, cards, 'Quincy');
    assert.deepEqual(quincy.people.map(p => p.key).sort(), [k('ryuken'), k('uryu')]);
    assert.equal(quincy.parents.length, 1);
    const town = groupView(w, cards, 'Karakura Town');
    assert.ok(town.people.some(p => p.key === k('isshin')), 'a parent from another group still shows');
    assert.ok(!town.people.some(p => p.key === k('uryu')));
    assert.equal(groupView(w, cards, null), w);
    assert.deepEqual(groupCircles(w, cards, 'Soul Society').map(c => c.id).sort(), ['gotei', 'ten']);
    assert.deepEqual(groupCircles(w, cards, 'Quincy').map(c => c.id), ['q']);
    assert.equal(groupCircles(w, cards, null).length, 3);
});
