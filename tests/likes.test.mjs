import test from 'node:test';
import assert from 'node:assert/strict';
import {
    PREF_CATEGORIES, PROMPT_PER_KIND, normalizePrefs, hasPrefs, addPref, matchPref, likesPromptText, likesStoryBlock, likesCardLine,
    normalizeLikesSettings, buildPrefsRequest, parsePrefSuggestion, prefsForExport, prefsFromRecord,
} from '../src/likes-core.js';
import { pickOptions, searchOptions, categoryFor, itemNamed, isKnown, splitPrefs, missingLikes, withKnownLikes, choicesFor, cleanName } from '../src/likes-pick-core.js';
import { teaPool, normalizeKnownStore } from '../src/activity-tea-core.js';
import { characterPrompt } from '../src/wiki-read-core.js';

const items = [
    { name: 'Sencha', category: 'Tea' }, { name: 'Rose Petal Blend', category: 'Tea' }, { name: 'Dango', category: 'Sweets' }, { name: 'Miso Soup', category: 'Dish' },
    { name: 'Floral Adornment', category: 'Gift' }, { name: 'Iron Shield', category: 'Equipment' }, { name: 'Captain Writ', category: 'Credential', locked: true }, { name: 'Tea Set', category: 'Furniture' },
];
const sources = { items, dishes: [{ name: 'Miso Soup' }, { name: 'Fish Hotpot', desc: 'A pot.' }], activities: ['Fishing', 'Kidō Practice', 'Sparring Kata'], teaCategory: 'Tea' };
const names = (list) => list.map(o => o.name);

test('topics are gone, and an old card or file that holds them still loads', () => {
    assert.ok(!PREF_CATEGORIES.includes('topic'));
    const old = { version: 1, likes: { tea: ['Mint'], topic: ['Training'] }, dislikes: { topic: ['Politics'] }, note: '' };
    const p = normalizePrefs(old);
    assert.deepEqual(p.likes, { tea: ['Mint'], food: [], activity: [], gift: [] });
    assert.ok(!JSON.stringify([p, likesPromptText(old), prefsForExport(old), buildPrefsRequest({ name: 'A' }), characterPrompt({ title: 'A', notes: '' })]).toLowerCase().includes('topic'));
    assert.equal(prefsFromRecord({ prefs: old }).action, 'set');
    const only = { likes: { topic: ['Music'] }, dislikes: {} };
    assert.equal(hasPrefs(only), false);
    assert.equal(prefsFromRecord({ prefs: only }).action, 'keep', 'a file with only topics does not empty the card');
    assert.deepEqual(prefsForExport(only), {});
    assert.deepEqual(normalizeKnownStore({ Ann: [{ cat: 'topic', value: 'x', side: 'likes' }, { cat: 'tea', value: 'Mint', side: 'likes' }] }), { Ann: [{ cat: 'tea', value: 'Mint', side: 'likes' }] });
});

test('the story block: one line for each person with something set, once, and nothing at all when nobody has', () => {
    assert.equal(likesStoryBlock([]), '');
    assert.equal(likesStoryBlock([{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo', prefs: normalizePrefs(null) }, { id: 'c', name: 'Cy', prefs: { likes: { topic: ['x'] } } }]), '');
    const block = likesStoryBlock([{ id: 'a', name: 'Ann', prefs: { likes: { tea: ['Mint'] }, feedback: { critique: 'like' } } }, { id: 'b', name: 'Bo' }, { id: 'a', name: 'Ann', prefs: { likes: { tea: ['Mint'] } } }]);
    assert.equal(block.split('\n').length, 2);
    assert.match(block, /- Ann: Likes: Mint\. Responds well to: critique\.\]$/);
    assert.ok(!block.includes('Bo'));
});

test('long lists are cut for the prompt, never for activities', () => {
    let p = normalizePrefs(null);
    for (let i = 0; i < 20; i++) p = addPref(p, 'likes', 'gift', `Gift ${i}`).prefs;
    assert.equal(likesCardLine('Ann', p).match(/Gift \d+/g).length, PROMPT_PER_KIND);
    assert.equal(likesPromptText(p).match(/Gift \d+/g).length, 20);
    assert.equal(likesCardLine('Ann', null), '');
});

test('the switches: all on by default, and broken settings are repaired', () => {
    assert.deepEqual(normalizeLikesSettings(undefined), { enabled: true, story: true, phone: true, buzz: true, position: 'chat', depth: 4, role: 'system' });
    assert.deepEqual(normalizeLikesSettings({ enabled: false, story: false, position: 'toString', depth: 999, role: 7 }), { enabled: false, story: false, phone: true, buzz: true, position: 'chat', depth: 50, role: 'system' });
});

test('each picker shows its own kind, and dishes to cook come first for the favourite meal', () => {
    const shown = (kind) => names(searchOptions(pickOptions(kind, sources), ''));
    assert.deepEqual(shown('tea'), ['Rose Petal Blend', 'Sencha']);
    assert.deepEqual(shown('gift'), ['Floral Adornment']);
    assert.deepEqual(shown('food').sort(), ['Dango', 'Fish Hotpot', 'Miso Soup']);
    assert.deepEqual(shown('meal').slice(0, 2).sort(), ['Fish Hotpot', 'Miso Soup']);
    assert.equal(pickOptions('meal', sources).find(o => o.name === 'Fish Hotpot').add, true, 'a dish the database lacks has to be added first');
    assert.equal(pickOptions('meal', sources).find(o => o.name === 'Miso Soup').add, false);
    assert.deepEqual(shown('activity'), ['Fishing', 'Kidō Practice', 'Sparring Kata']);
    assert.deepEqual(names(pickOptions('tea', { items: [{ name: 'Barley', category: 'Cha' }], teaCategory: 'cha' }).filter(o => o.fits)), ['Barley'], 'a world with its own word for tea');
    assert.deepEqual(pickOptions('tea', {}), []);
});

test('searching: accents and case do not matter, other categories come last, locked items never show', () => {
    assert.deepEqual(names(searchOptions(pickOptions('activity', sources), 'kido')), ['Kidō Practice']);
    assert.deepEqual(names(searchOptions(pickOptions('tea', sources), 'TEA')), ['Rose Petal Blend', 'Sencha', 'Tea Set']);
    assert.deepEqual(names(searchOptions(pickOptions('gift', sources), 'iron')), ['Iron Shield']);
    assert.deepEqual(searchOptions(pickOptions('gift', sources), 'writ'), []);
    assert.deepEqual(searchOptions(pickOptions('tea', sources), 'zzz'), []);
});

test('a new item gets a category the database already uses when there is one', () => {
    assert.equal(categoryFor('tea', sources), 'Tea');
    assert.equal(categoryFor('tea', { items: [], teaCategory: '' }), 'Tea');
    assert.equal(categoryFor('meal', sources), 'Dish');
    assert.equal(categoryFor('meal', { items: [] }), 'Food');
    assert.equal(categoryFor('food', { items: [{ name: 'Bread Loaf', category: 'Food' }] }), 'Food');
    assert.equal(categoryFor('gift', { items: [] }), 'Gift');
    assert.equal(cleanName('  Rice | <b>ball\n '), 'Rice b ball');
});

test('suggestions and wiki likes: known ones as the world writes them, missing items apart, unknown activities dropped', () => {
    const raw = { likes: { tea: ['sencha', 'Moon tea'], activity: ['kidō practice', 'Knitting'], topic: ['x'] }, dislikes: { food: ['dango'] }, favoriteMeal: 'Big meals' };
    const { prefs, missing } = splitPrefs(raw, sources);
    assert.deepEqual(prefs.likes, { tea: ['Sencha'], food: [], activity: ['Kidō Practice'], gift: [] });
    assert.deepEqual(prefs.dislikes.food, ['Dango']);
    assert.equal(prefs.favoriteMeal, '');
    assert.deepEqual(missing, [{ kind: 'tea', side: 'likes', value: 'Moon tea' }, { kind: 'meal', side: '', value: 'Big meals' }]);
    const records = [{ name: 'Ann', prefs: raw }, { name: 'Bo', prefs: { likes: { tea: ['moon tea'] } } }, { name: 'Cy' }];
    assert.deepEqual(missingLikes(records, sources).map(m => [m.value, m.who]), [['Moon tea', ['Ann', 'Bo']], ['Big meals', ['Ann']]]);
    const none = withKnownLikes(records, sources);
    assert.equal('prefs' in none[1], false, 'nothing is slipped in, and no empty prefs that would clear a card');
    assert.deepEqual(withKnownLikes(records, sources, ['Moon tea'])[1].prefs.likes.tea, ['Moon tea']);
    assert.equal(none[2], records[2]);
});

test('saved values keep working whether or not the database has them', () => {
    const p = normalizePrefs({ likes: { tea: ['Jasmine'] } });
    assert.equal(isKnown('tea', 'Jasmine', sources), false);
    assert.equal(matchPref(p, 'tea', 'Iced jasmine tea'), 'like');
    assert.ok(teaPool(['Sencha'], [p]).includes('Jasmine'));
    assert.equal(itemNamed(items, 'rose-petal blend').name, 'Rose Petal Blend');
    const long = 'A very long name for a tea that is more than forty characters';
    assert.deepEqual(addPref(null, 'likes', 'tea', long.slice(0, 60)).prefs.likes.tea, [long.slice(0, 60).trim()]);
});

test('a leaderboard finds a liked activity by the name it was picked under', () => {
    const p = (a) => ({ likes: { activity: [a] } });
    assert.equal(matchPref(p('Sparring Kata'), 'activity', 'sparring Sparring Kata'), 'like');
    assert.equal(matchPref(p('Sparring'), 'activity', 'sparring Sparring Kata'), 'like', 'and by the plain word, as before');
    assert.equal(matchPref(p('Kidō Practice'), 'activity', 'Kidō Practice'), 'like');
    assert.equal(matchPref(p('Fishing'), 'activity', 'cooking Cooking'), null);
});

test('the lore request names what there is to pick, and its answer is read', () => {
    const { user } = buildPrefsRequest({ name: 'Ann', profile: 'x', choices: choicesFor(sources) });
    assert.match(user, /- tea: .*Sencha/);
    assert.match(user, /- activity: Fishing, Kidō Practice/);
    assert.ok(!user.includes('Iron Shield'));
    assert.deepEqual(parsePrefSuggestion('ok {"likes":{"tea":["Sencha"],"topic":["x"]}}').likes.tea, ['Sencha']);
});
