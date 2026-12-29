import test from 'node:test';
import assert from 'node:assert/strict';
import { activityOf, groupIndex, namesOf, peopleOf, peopleIn, byCharacter, byEvent, sceneOf, byHeading, shortNames, NOBODY } from '../src/cognition-group-core.js';
import { cognitionBlockHtml } from '../src/cognition-section-core.js';
import { applyThemeRegexes, applyDefaultRegexes, dressNewLines, THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL } from '../src/tracker-themes.js';
import { normalizeCognitionSettings } from '../src/cognition-settings-core.js';

const NAMES = { a: 'Oswin', b: 'Maribel', k0: 'Kisuke (Timeline 0)', k5: 'Kisuke (Timeline 58)', you: 'Robin' };
const nameOf = (id) => NAMES[id] || '';
const ev = { id: 'e1', kind: 'event', summary: 'Oswin and Robin mended the wheel', participants: ['a', 'you'], place: 'Ferrymoor - The Old Mill - Loft', date: 'May 2', source: { type: 'chat', messageId: 4 } };
const store = { events: [ev], memories: [] };
const index = groupIndex(store);

test('who an entry is about: whoever it belongs to first, one ID each, names looked up or kept', () => {
    const o = { events: index.events, canon: (id) => (id === 'card' ? 'you' : id), idOf: (n) => (n === 'Oswin' ? 'a' : '') };
    assert.deepEqual(peopleOf('memory', { holder: 'b', event_id: 'e1' }, o), ['b', 'a', 'you']);
    assert.deepEqual(peopleOf('moment', { from: 'card', to: 'you' }, o), ['you']);
    assert.deepEqual(peopleOf('event', { ...ev, kind: 'claim', by: 'b', witnesses: [{ id: 'k0' }] }, o), ['b', 'a', 'you'], 'a witness is not counted');
    assert.deepEqual(peopleOf('death', { who: 'Bram' }, o), ['name:Bram']);
    assert.deepEqual(peopleOf('reputation', { who: 'Oswin' }, o), ['a']);
    assert.deepEqual(peopleOf('kinChange', { op: 'conflict', who: 'x' }, o), []);
    assert.deepEqual(peopleOf('standing', { a: 'Millers' }, o), []);
});

const it = (id, ...who) => ({ id, who });
const people = (x) => x.who;

test('by character every entry stands once, and the others it is about are led to it', () => {
    const items = [it(1, 'a', 'b'), it(2, 'a'), it(3, 'b', 'you'), it(4)];
    const groups = byCharacter(items, { people, nameOf });
    assert.deepEqual(groups.flatMap(g => g.items.map(x => x.id)).sort(), [1, 2, 3, 4]);
    assert.deepEqual(groups.map(g => [g.title, g.count, g.also?.count || 0]), [['Maribel', 2, 1], ['Oswin', 2, 0], ['Robin', 1, 1], [NOBODY, 1, 0]]);
    assert.deepEqual(groups[0].also.under, ['Oswin']);
    const only = byCharacter(items, { people, nameOf, only: 'b' });
    assert.deepEqual(only.map(g => g.items.map(x => x.id)), [[1, 3]]);
});

test('two characters of one name stay two', () => {
    const items = [it(1, 'k0'), it(2, 'k5'), it(3, 'k5')];
    assert.deepEqual(byCharacter(items, { people, nameOf }).map(g => [g.title, g.count]), [['Kisuke (Timeline 58)', 2], ['Kisuke (Timeline 0)', 1]]);
    assert.deepEqual(peopleIn(items, people, nameOf).map(p => p.id), ['k5', 'k0']);
    const roster = { player: { id: 'you', name: 'Robin' }, people: [{ id: 'you', name: 'Robin', player: true }, { id: 'c', name: 'robin' }], nameOf: (id) => ({ you: 'Robin', c: 'robin' })[id] || '' };
    const say = namesOf(roster, { names: { gone: 'Bram' } });
    assert.deepEqual([say('you'), say('c'), say('gone')], ['Robin (you)', 'robin', 'Bram']);
});

test('by activity an entry goes with its event, else the one that fits it best, else with none', () => {
    const e = (id, summary, ...who) => ({ kind: 'event', record: { id, summary }, who });
    const m = (text, event_id, ...who) => ({ kind: 'moment', record: { text, event_id }, who });
    const items = [e('e1', 'Oswin comforts Robin with tea', 'a', 'you'), e('e2', 'Oswin and Robin study the map', 'a', 'you'),
        m('kept with it', 'e2', 'b'), m('Oswin pours Robin the tea', '', 'a', 'you'), m('Oswin nods at Robin', '', 'a', 'you'), m('Maribel waits', '', 'b')];
    const groups = byEvent(items, { people, words: (x) => x.record.text || '', names: ['Oswin', 'Robin'] });
    assert.deepEqual(groups.map(g => [g.head?.record.id || null, g.items.map(x => x.record.text)]), [
        ['e1', ['Oswin pours Robin the tea']], ['e2', ['kept with it']], [null, ['Oswin nods at Robin', 'Maribel waits']]]);
});

test('a scene is a place and a day, taken from the event or the message when the entry has none', () => {
    const at = (kind, r) => sceneOf(kind, r, index);
    assert.equal(at('event', ev).title, 'The Old Mill, Loft · May 2');
    assert.equal(at('memory', { place: 'The Old Mill, loft', date: 'May 2' }).key, at('event', ev).key, 'with or without the town');
    assert.equal(at('moment', { event_id: 'e1' }).key, at('event', ev).key);
    assert.equal(at('relationship', { changed_by: '4:0', source: { messageId: 1 } }).key, at('event', ev).key);
    assert.deepEqual(byHeading([{ r: {} }, { r: ev }], x => at('event', x.r)).map(g => g.title), ['The Old Mill, Loft · May 2', 'No scene noted']);
    assert.equal(shortNames(['A', 'B', 'C', 'D']), 'A, B and 2 others');
});

test('what came of an activity stands under it, by the name it was saved with', () => {
    const source = { type: 'activity', key: 'day-1' };
    const ix = groupIndex({
        memories: [{ holder: 'a', title: 'Hollow hunt', date: 'May 2', source }], moments: [{ id: 'm1', from: 'a', to: 'you', date: 'May 2', source }],
        reads: [{ key: 'act:m1', pass: 'activity', label: 'Hollow hunt' }],
    });
    const want = { key: 'activity|hollow hunt|may 2', title: 'Hollow hunt (activity) · May 2', name: 'Hollow hunt', day: 'May 2', activity: true };
    assert.deepEqual(sceneOf('memory', { holder: 'a', title: 'Hollow hunt', date: 'May 2', source }, ix), want);
    assert.deepEqual(sceneOf('moment', { from: 'a', to: 'you', date: 'May 2', source }, ix), want);
    assert.deepEqual(sceneOf('relationship', { from: 'a', to: 'you', changed_by: 'act:m1', source: { type: 'chat', messageId: 4 } }, ix), want);
    assert.equal(activityOf({ from: 'a', changed_by: '4:0', source: { type: 'activity', key: 'act:m1', label: 'Hollow hunt' } }, ix), null, 'the story changed it since');
    assert.equal(activityOf({ holder: 'a', source: { type: 'chat' } }, ix), null);
});

test('the heading of an activity is drawn in every look, with its own slot, and a Custom look made before it gets the default one', () => {
    const { html, rows } = cognitionBlockHtml([{ head: { text: 'Oswin | hid <it>' }, rows: [{ who: 'Oswin remembers', text: 'the ring' }] }, { head: { text: 'Nothing came of it' }, rows: [] }]);
    assert.equal(rows.length, 3);
    for (const out of [...[THEME_PARCHMENT, THEME_PERSONA, THEME_TACTICAL].map(t => applyThemeRegexes(html, 'cognition', t)), applyDefaultRegexes(html, 'cognition'), dressNewLines(html.replace('<details>', '<details open>'), html, 'cognition')]) {
        assert.doesNotMatch(out, /COGACT|undefined/);
        assert.match(out, /Oswin \/ hid &lt;it&gt;/);
        assert.ok(out.includes('data-cog-ref="0"') && out.includes('data-cog-ref="2"'));
    }
});

test('the choice is kept, and mended when it is none of the three', () => {
    assert.equal(normalizeCognitionSettings({}).groupBy, 'character');
    assert.equal(normalizeCognitionSettings({ groupBy: 'activity' }).groupBy, 'activity');
    assert.equal(normalizeCognitionSettings({ groupBy: 'toString' }).groupBy, 'character');
});
