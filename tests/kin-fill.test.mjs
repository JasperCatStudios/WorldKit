import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeWorld, personKey } from '../src/cognition-kin-core.js';
import { fillPrompt, parseFillReply, fillSuggestions, applyFill, resolveName } from '../src/cognition-kin-fill-core.js';

const world = () => normalizeWorld(JSON.parse(readFileSync(new URL('./fixtures/brindlemoor-kin.json', import.meta.url), 'utf8')));
const cards = [{ id: 'c1', name: 'Mara Quill' }, { id: 'c2', name: 'Oren Quill' }, { id: 'c3', name: 'Tobin Reed', aliases: [{ pattern: 'Toby' }] }];

test('fill prompt: plain rules, the character and the notes', () => {
    const { system, user } = fillPrompt({ name: 'Mara Quill', text: 'Mara is the daughter of Oren.', people: ['Oren Quill'], circles: ['Ferry Guild'] });
    assert.match(system, /JSON only/);
    assert.match(system, /Never work out whether someone is a man or a woman/);
    assert.match(user, /Character: Mara Quill/);
    assert.match(user, /Oren Quill/);
    assert.match(user, /Ferry Guild/);
    assert.match(user, /daughter of Oren/);
});

test('fill reply: repaired, unknown kinds fall back, repeats dropped', () => {
    const p = parseFillReply('```json\n{"family":[{"who":"Oren","is":"parents","kind":"bio"},{"who":"Oren","is":"parent"},{"who":"Lise","is":"partner","kind":"ex","died":true},{"who":"","is":"child"},{"who":"Pell","is":"cousin"}],"circles":[{"name":"Lamplighters","kind":"guild","role":""},{"name":"lamplighters"}]}\n```');
    assert.deepEqual(p.family, [
        { who: 'Oren', is: 'parent', kind: 'birth', died: false },
        { who: 'Lise', is: 'partner', kind: 'ex', died: true },
    ]);
    assert.deepEqual(p.circles, [{ name: 'Lamplighters', kind: 'guild', inside: '', role: 'member' }]);
    assert.equal(parseFillReply('no json here'), null);
});

test('names: card, alias, first name, tree, else a name only', () => {
    const w = world();
    assert.deepEqual(resolveName('oren quill', w, cards), { id: 'c2', name: 'Oren Quill' });
    assert.deepEqual(resolveName('Toby', w, cards), { id: 'c3', name: 'Tobin Reed' });
    assert.deepEqual(resolveName('Tobin', w, cards), { id: 'c3', name: 'Tobin Reed' });
    assert.deepEqual(resolveName('Quill', w, cards).id, '');
    assert.deepEqual(resolveName('Nobody Here', w, cards), { id: '', name: 'Nobody Here' });
    const nameOnly = w.people.find(p => !p.id && p.name.includes(' '));
    if (nameOnly) assert.equal(resolveName(nameOnly.name.split(' ')[0], w, []).name, nameOnly.name, 'a first name finds a name-only person');
});

test('suggestions skip what is there, and only ticked ones are added', () => {
    const w = normalizeWorld({});
    const me = { id: 'c1', name: 'Mara Quill' };
    const parsed = parseFillReply({
        family: [{ who: 'Oren', is: 'parent' }, { who: 'Lise Marsh', is: 'partner', kind: 'ex', died: true }, { who: 'Pell', is: 'sibling' }],
        circles: [{ name: 'Lamplighters', kind: 'guild', role: 'apprentice' }],
    });
    const list = fillSuggestions(w, me, parsed, cards);
    assert.deepEqual(list.map(s => s.text), [
        "Oren Quill is Mara Quill's parent.",
        'Mara Quill is formerly with Lise Marsh (no card), who has died.',
        "Pell (no card) is Mara Quill's sibling (needs a parent of Mara Quill in the tree).",
        'Mara Quill is an apprentice of Lamplighters (a new guild).',
    ]);
    // Tick the parent, the sibling and the circle, not the partner.
    const res = applyFill(w, me, [list[0], list[2], list[3]]);
    assert.equal(res.added, 3);
    assert.deepEqual(res.problems, []);
    const mara = personKey('c1', 'Mara Quill');
    const oren = personKey('c2', 'Oren Quill');
    assert.ok(w.parents.some(l => l.parent === oren && l.child === mara));
    assert.ok(w.parents.some(l => l.parent === oren && l.child === personKey('', 'Pell')), 'the sibling shares the parent');
    assert.equal(w.partners.length, 0);
    assert.ok(!w.people.some(p => p.name === 'Lise Marsh'));
    assert.equal(w.circles[0].members[0].role, 'apprentice');
    // Asking again suggests only the partner left out.
    assert.deepEqual(fillSuggestions(w, me, parsed, cards).map(s => s.item.who || s.item.name), ['Lise Marsh']);
});

test('a sibling with no parent in the tree says why, and adds nobody', () => {
    const w = normalizeWorld({});
    const me = { id: 'c1', name: 'Mara Quill' };
    const list = fillSuggestions(w, me, parseFillReply({ family: [{ who: 'Pell', is: 'sibling' }] }), cards);
    const res = applyFill(w, me, list);
    assert.equal(res.added, 0);
    assert.match(res.problems[0], /add a parent of Mara Quill first/);
    assert.deepEqual(w.people.map(p => p.name), [], 'nobody left with no link');
});

test('a new circle goes inside a known one; a known circle is joined', () => {
    const w = world();
    const town = w.circles.find(c => !c.parentId && c.name === 'Town Council') || w.circles[0];
    const me = { id: '', name: 'Hedda Brine' };
    const list = fillSuggestions(w, me, parseFillReply({ circles: [{ name: 'Lock Wardens', kind: 'watch', inside: town.name }, { name: town.name, role: 'clerk' }] }), []);
    assert.match(list[1].text, new RegExp(`Hedda Brine is a clerk of ${town.name}\\.$`));
    applyFill(w, me, list);
    const made = w.circles.find(c => c.name === 'Lock Wardens');
    assert.equal(made.parentId, town.id);
    assert.ok(town.members.some(m => m.key === personKey('', 'Hedda Brine') && m.role === 'clerk'));
});
