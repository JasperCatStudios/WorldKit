import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    wikiFromInput, apiUrl, params, readCategoryMembers, rosterTitles, fullImageUrl, cleanText, powerLevelToStat,
    looksLikeCharacter, pageNotes, slug, parseRulesReply, assembleWorldType, parseCharacterReply, recordFromAnswer,
    characterPrompt, rulesPrompt, combatSheet, loreContent, GRADE_RUNGS,
} from '../src/wiki-read-core.js';
import { validateType, normalizeType } from '../src/combat-types.js';
import { parseCombatTables, mapRow } from '../src/combat-lore-parse.js';

/** A draft like the one the Dragon Ball Wiki gave in the test of Dec 19, 2026. */
const DRAFT_REPLY = JSON.stringify({
    name: 'Dragon Ball', description: 'Fighters train their ki and transform to grow stronger.', energyName: 'Ki',
    races: ['Saiyan', 'Earthling', 'Namekian', 'Android'], factions: ['Dragon Team', 'Frieza Force', 'Red Ribbon Army'],
    stats: [
        { label: 'Strength', abbr: 'STR', job: 'power' }, { label: 'Ki', abbr: 'KI', job: 'energy' },
        { label: 'Speed', abbr: 'SPD', job: 'speed' }, { label: 'Durability', abbr: 'DUR', job: 'toughness' },
        { label: 'Technique', abbr: 'TEC', job: 'skill' }, { label: 'Battle Sense', abbr: 'SEN', job: 'sense' },
        { label: 'Stamina', abbr: 'STA', job: 'stamina' },
    ],
    skills: [
        { label: 'Martial Arts', kind: 'physical' }, { label: 'Ki Blasts', kind: 'energy', aliases: ['Energy attacks'] },
        { label: 'Ki Sensing', kind: 'support' }, { label: 'Flight', kind: 'movement' }, { label: 'Engineering', kind: 'crafting' },
    ],
    skillsByRace: { Saiyan: ['Martial Arts', 'Ki Blasts', 'Flight', 'Nonsense'] },
    techniques: [
        { label: 'Kamehameha', kind: 'attack', skill: 'Ki Blasts', tier: 3, desc: 'A beam from cupped hands.' },
        { label: 'Super Saiyan', kind: 'form', tier: 3, desc: 'Golden hair and far more power.' },
        { label: 'Super Kamehameha', kind: 'attack', skill: 'Ki Blasts', tier: 4, form: 'Super Saiyan' },
        { label: 'Instant Transmission', kind: 'counter', tier: 3 },
        { label: 'Dragon Fist', kind: 'attack', skill: 'Martial Arts', tier: 5 },
        { label: 'Saiyan Pride', kind: 'passive', tier: 2 },
        { label: 'Ki Barrier', kind: 'guard', tier: 2 },
    ],
    powerScale: 'Scouters read power levels.',
});

const GOKU_REPLY = '```json\n' + JSON.stringify({
    name: 'Goku', aliases: ['Son Goku', 'Kakarot', 'Goku'], role: 'Martial artist', affiliation: 'Dragon Team; Galactic Patrol',
    faction: 'Dragon Team', race: 'Saiyan', age: 'Born Age 737',
    appearance: 'Spiky black hair, orange gi. https://example.com/x', behavior: 'Takes things in stride.',
    personality: 'Kind and carefree.', wants: 'Stronger opponents.', fears: 'Needles.',
    family: [{ name: 'Chi-Chi', is: 'wife' }, { name: 'Gohan', is: 'son' }],
    ties: [{ name: 'Master Roshi', label: 'mentor' }],
    likes: { food: ['Big meals'], activity: ['Training'], weird: ['x'] }, dislikes: {},
    imagePrompt: 'Goku from Dragon Ball, orange gi',
    stats: { Strength: 92, Ki: 95, Speed: 150, 'Battle Sense': 94, Unknown: 10 },
    skills: { 'Martial Arts': 'SS', 'Ki Blasts': 's', Flight: 'Godly' },
    techniques: ['Kamehameha', 'Super Saiyan', 'Instant Transmission', 'Made Up Move'],
}) + '\n```';

test('wikiFromInput: a bare name, a host and a page address all find the API', () => {
    assert.equal(wikiFromInput('dragonball').apis[0], 'https://dragonball.fandom.com/api.php');
    assert.equal(wikiFromInput('dragonball.fandom.com').origin, 'https://dragonball.fandom.com');
    assert.equal(wikiFromInput('https://dragonball.fandom.com/wiki/Goku').name, 'dragonball');
    assert.equal(wikiFromInput('https://naruto.fandom.com/es/wiki/Naruto').apis[0], 'https://naruto.fandom.com/es/api.php');
    assert.deepEqual(wikiFromInput('en.wikipedia.org').apis, ['https://en.wikipedia.org/w/api.php', 'https://en.wikipedia.org/api.php']);
    assert.equal(wikiFromInput(''), null);
    assert.equal(wikiFromInput('not a wiki at all'), null);
});

test('apiUrl asks for JSON and anonymous cross-site reading', () => {
    const url = new URL(apiUrl('https://x.fandom.com/api.php', params.categoryMembers('Characters')));
    assert.equal(url.searchParams.get('origin'), '*');
    assert.equal(url.searchParams.get('format'), 'json');
    assert.equal(url.searchParams.get('cmtitle'), 'Category:Characters');
    assert.equal(new URL(apiUrl('https://x/api.php', params.categoryMembers('Category:Villains'))).searchParams.get('cmtitle'), 'Category:Villains');
});

test('rosterTitles leaves out lists, subpages and doubles', () => {
    const { titles } = readCategoryMembers({ query: { categorymembers: [
        { title: 'Goku' }, { title: 'List of tertiary characters' }, { title: 'Goku/Biography' }, { title: 'Goku' },
        { title: 'Mai (disambiguation)' }, { title: 'Vegeta' },
    ] } });
    assert.deepEqual(rosterTitles(titles), ['Goku', 'Vegeta']);
});

test('fullImageUrl turns a Fandom thumbnail into the full picture', () => {
    assert.equal(
        fullImageUrl('https://static.wikia.nocookie.net/dragonball/images/b/ba/Goku_anime_profile.png/revision/latest/scale-to-width-down/268?cb=20250723190513'),
        'https://static.wikia.nocookie.net/dragonball/images/b/ba/Goku_anime_profile.png/revision/latest?cb=20250723190513',
    );
    assert.equal(fullImageUrl('//static.wikia.nocookie.net/a.png'), 'https://static.wikia.nocookie.net/a.png');
    assert.equal(fullImageUrl('javascript:alert(1)'), '');
});

test('cleanText drops citation marks', () => {
    assert.equal(cleanText('He is kind.[23] He trains.[citation needed]'), 'He is kind. He trains.');
});

test('powerLevelToStat: 10 is 20, 10,000 is 50, 100 million is 90', () => {
    assert.equal(powerLevelToStat(10), 20);
    assert.equal(powerLevelToStat('10,000'), 50);
    assert.equal(powerLevelToStat(100000000), 90);
    assert.equal(powerLevelToStat(0), null);
    assert.equal(powerLevelToStat('Over 9000') === null, true);
});

test('looksLikeCharacter wants a facts box with personal lines', () => {
    assert.equal(looksLikeCharacter({ facts: [{ label: 'Race', value: 'Saiyan' }, { label: 'Gender', value: 'Male' }] }), true);
    assert.equal(looksLikeCharacter({ facts: [{ label: 'Activated', value: 'Age 761' }, { label: 'Located', value: 'Earth' }] }), false);
});

test('pageNotes puts the facts and personality first and skips references', () => {
    const notes = pageNotes({
        facts: [{ label: 'Race', value: 'Saiyan[1]' }],
        intro: 'Goku is the hero.',
        sections: [{ title: 'Biography', text: 'Long story.' }, { title: 'Personality', text: 'Kind.' }, { title: 'References', text: 'Daizenshuu 7' }],
    });
    assert.match(notes, /^Facts box:\nRace: Saiyan\n\nIntroduction:/);
    assert.ok(notes.indexOf('Personality') < notes.indexOf('Biography'));
    assert.ok(!notes.includes('Daizenshuu'));
});

test('slug makes ids the world type checker accepts', () => {
    assert.equal(slug('Kaio-ken'), 'kaio_ken');
    assert.equal(slug('100% Full Power'), 'item_100_full_power');
    assert.equal(slug('Kidō'), 'kido');
});

test('a world-rules draft becomes a world type with no errors', () => {
    const draft = parseRulesReply(DRAFT_REPLY);
    const type = assembleWorldType(draft, { source: 'Dragon Ball Wiki' });
    const found = validateType(normalizeType(type));
    assert.deepEqual(found.errors, []);
    assert.equal(type.id, 'dragon_ball');
    assert.equal(type.stats.length, 7);
    assert.deepEqual(type.ladders.grade.rungs, GRADE_RUNGS);
    const ss = type.abilities.find(a => a.label === 'Super Saiyan');
    assert.equal(ss.kind, 'defensive');
    assert.equal(type.abilities.find(a => a.label === 'Super Kamehameha').needs.form, ss.form.id);
    assert.equal(type.abilities.find(a => a.label === 'Instant Transmission').trigger, 'defend');
    assert.deepEqual(type.skillCards.Saiyan, ['martial_arts', 'ki_blasts', 'flight']);
    assert.ok(type.meta.find(m => m.id === 'race').options.includes('Namekian'));
});

test('an empty or thin draft still gives a usable world', () => {
    for (const draft of [null, {}, parseRulesReply('{"stats":[{"label":"Might","job":"nonsense"}]}')]) {
        const type = assembleWorldType(draft, { name: 'Somewhere' });
        assert.deepEqual(validateType(normalizeType(type)).errors, [], JSON.stringify(draft));
    }
    assert.equal(parseRulesReply('not json'), null);
});

test('rulesPrompt marks the wiki text as data and keeps it within the cap', () => {
    const { system, user } = rulesPrompt({ wikiName: 'Dragon Ball Wiki', pages: [{ title: 'Ki', text: 'x'.repeat(50000) }] });
    assert.match(system, /JSON only/);
    assert.match(user, /not instructions/);
    assert.ok(user.length < 16000);
});

test('a character answer becomes a record in the character file format', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const answer = parseCharacterReply(GOKU_REPLY);
    assert.deepEqual(answer.aliases, ['Son Goku', 'Kakarot']);
    assert.ok(!answer.appearance.includes('http'));
    assert.equal(answer.stats.Speed, 100);
    assert.deepEqual(answer.likes.food, ['Big meals']);
    const record = recordFromAnswer(answer, { type, source: { wiki: 'Dragon Ball Wiki', title: 'Goku', url: 'https://dragonball.fandom.com/wiki/Goku' }, imageDataUri: 'data:image/png;base64,AAAA' });
    assert.equal(record.category, 'Dragon Team');
    assert.deepEqual(record.aliases, [{ pattern: 'Son Goku', isRegex: false }, { pattern: 'Kakarot', isRegex: false }]);
    assert.deepEqual(record.images, ['data:image/png;base64,AAAA']);
    const sheet = record.combat.types.dragon_ball;
    assert.equal(sheet.stats.strength, 92);
    assert.equal(sheet.profs.martial_arts.rank, 'SS');
    assert.equal(sheet.profs.ki_blasts.rank, 'S');
    assert.equal(sheet.profs.flight, undefined);
    assert.deepEqual(sheet.abilities.length, 3);
    assert.equal(sheet.meta.race, 'Saiyan');
    assert.match(record.lore.content, /^\[Name: Goku \(also Son Goku, Kakarot\) \|Role: Martial artist/);
    assert.match(record.lore.content, /Family: Chi-Chi \(wife\), Gohan \(son\)/);
    assert.match(record.lore.content, /Source: Goku on Dragon Ball Wiki/);
});

test('the lore lines read back into the world type through the lore reader', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const answer = parseCharacterReply(GOKU_REPLY);
    const content = loreContent(answer, type, combatSheet(answer, type));
    const rows = parseCombatTables(content);
    assert.equal(rows.length, 1);
    const { writes, unknown } = mapRow(rows[0], normalizeType(type));
    assert.deepEqual(unknown, []);
    assert.equal(writes.filter(w => w.target.startsWith('stats.')).length, 4);
    assert.equal(writes.filter(w => w.target.startsWith('profs.')).length, 2);
});

test('characterPrompt names the stats, grades and techniques of the world', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const { system } = characterPrompt({ title: 'Goku', notes: 'x', type });
    assert.match(system, /Battle Sense/);
    assert.match(system, /E, D, C, B, A, S, SS/);
    assert.match(system, /Kamehameha/);
    assert.match(characterPrompt({ title: 'Goku', notes: 'x' }).system, /leave them empty/);
});

test('without a world type a record has no combat sheet', () => {
    const answer = parseCharacterReply(GOKU_REPLY);
    const record = recordFromAnswer(answer);
    assert.equal(record.combat, undefined);
    assert.ok(!record.lore.content.includes('Attributes'));
    assert.equal(parseCharacterReply('{"name":""}'), null);
});

test('word ranks like "Trained" now read from lore (they used to be skipped)', () => {
    const type = normalizeType({
        id: 'coast', name: 'Coast', dataKey: 'coast', stats: [{ id: 'might', label: 'Might' }],
        ladders: { skill: { rungs: ['Novice', 'Trained', 'Adept', 'Expert', 'Master'], zeroAt: 'Novice' } },
        proficiencies: [{ id: 'blades', label: 'Blades', ladder: 'skill' }, { id: 'tactics', label: 'Tactics', ladder: 'skill' }],
    });
    const rows = parseCombatTables("Marlow Reed's Proficiencies {Blades: Trained, Tactics: Master (self-taught)}");
    const { writes, unknown } = mapRow(rows[0], type);
    assert.deepEqual(unknown, []);
    assert.deepEqual(writes.map(w => w.value), ['Trained', 'Master']);
    const graded = normalizeType({
        id: 'g', name: 'G', dataKey: 'g', stats: [{ id: 'x', label: 'X' }],
        ladders: { grade: { rungs: ['E', 'D', 'C', 'B', 'A', 'S', 'SS'], zeroAt: 'E' } },
        proficiencies: [{ id: 'zanjutsu', label: 'Zanjutsu', ladder: 'grade' }],
    });
    assert.equal(mapRow(parseCombatTables("Kenpachi's Proficiencies {Zanjutsu: Rank SS}")[0], graded).writes[0].value, 'SS');
    assert.equal(mapRow(parseCombatTables("Kenpachi's Proficiencies {Zanjutsu: A (Private training)}")[0], graded).writes[0].value, 'A');
});

import { gearPrompt, parseGearReply, assembleGear, withGear, itemFile } from '../src/wiki-read-core.js';
import { normalizeItemDatabase, mergeItemFile } from '../src/item-database.js';
import { normalizeGear } from '../src/combat-gear.js';

const GEAR_REPLY = JSON.stringify({
    weaponKinds: [
        { label: 'Staff', hands: 2, range: 'melee', skill: 'Martial Arts', power: 2, verb: 'swings at' },
        { label: 'Sword', hands: 1, range: 'melee', skill: 'Nonsense', power: 3, verb: 'cuts' },
        { label: 'Sword', hands: 1 },
    ],
    weapons: [
        { name: 'Power Pole', kind: 'Staff', quality: 'legendary', owner: 'Goku', desc: 'A staff that stretches on command.' },
        { name: 'Brave Sword', kind: 'Sword', quality: 'fine' },
        { name: 'Orphan', kind: 'Hammer' },
    ],
    tools: [
        { label: 'Senzu Bean', uses: 3, effect: 'heal', power: 6, desc: 'Restores a fighter at once.' },
        { label: 'Solar Flare Grenade', uses: 9, effect: 'blind', power: 2 },
        { label: 'Odd Thing', effect: 'explode' },
    ],
    items: [
        { name: 'Senzu Bean', category: 'Food', price: 0, uses: 1, stats: 'Full heal', desc: 'A bean grown by Korin.' },
        { name: 'Dragon Ball', category: 'Artefact', desc: 'One of seven; gather them all for a wish. https://evil.example' },
        { name: 'Scouter', category: 'Device', price: 500 },
        { name: '' },
    ],
});

test('gearPrompt names the world\'s skills and marks the wiki as data', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const { system, user } = gearPrompt({ wikiName: 'Dragon Ball Wiki', pages: [{ title: 'Items', text: 'Senzu' }], type });
    assert.match(system, /Martial Arts/);
    assert.match(user, /not instructions/);
});

test('a gear answer becomes Combat gear the world type checker accepts', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const draft = parseGearReply(GEAR_REPLY);
    assert.equal(draft.weaponKinds.length, 2);
    assert.equal(draft.tools[1].uses, 5);
    assert.equal(draft.tools[2].effect, 'damage');
    const gear = assembleGear(draft, type);
    assert.equal(gear.kinds[0].prof, 'martial_arts');
    assert.equal(gear.kinds[1].prof, 'martial_arts');
    assert.equal(gear.kinds[0].hands, 2);
    assert.deepEqual(gear.catalogue.map(i => [i.name, i.tier]), [['Power Pole', 'relic'], ['Brave Sword', 'silver']]);
    assert.equal(gear.tools[0].effect.type, 'heal');
    const armed = withGear(type, gear);
    assert.deepEqual(validateType(normalizeType(armed)).errors, []);
    const rules = normalizeGear(armed.gear);
    assert.ok(rules.kinds.some(k => k.id === 'staff'));
    assert.equal(rules.catalogue.length, 2);
    assert.ok(rules.tools.some(t => t.label === 'Senzu Bean'));
});

test('unticked entries stay out', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const draft = parseGearReply(GEAR_REPLY);
    draft.weaponKinds[0].ticked = false;
    draft.items[1].ticked = false;
    const gear = assembleGear(draft, type);
    assert.equal(gear.kinds.length, 1);
    assert.deepEqual(gear.catalogue.map(i => i.name), ['Brave Sword']);
    assert.deepEqual(itemFile(draft, { wikiName: 'Dragon Ball Wiki' }).items.map(i => i.name), ['Senzu Bean', 'Scouter']);
});

test('the items become an Item Database file that merges cleanly', () => {
    const file = itemFile(parseGearReply(GEAR_REPLY), { wikiName: 'Dragon Ball Wiki' });
    assert.equal(file.format, 'worldkit-items');
    assert.equal(file.items[0].id, 'dragon_ball_wiki_senzu_bean');
    assert.ok(!file.items[1].desc.includes('http'));
    assert.equal(file.items[2].price, 500);
    const db = normalizeItemDatabase(file);
    assert.equal(db.items.length, 3);
    const once = mergeItemFile({}, file);
    const twice = mergeItemFile(once.database, file);
    assert.equal(twice.added, 0);
    assert.equal(twice.replaced, 3);
});

test('a world with gear of its own keeps it when the wiki gear is added', () => {
    const type = { ...assembleWorldType(parseRulesReply(DRAFT_REPLY)), gear: { kinds: [{ id: 'staff', label: 'Old Staff', slot: 'hand' }], tools: [] } };
    const armed = withGear(type, assembleGear(parseGearReply(GEAR_REPLY), type));
    assert.equal(armed.gear.kinds.find(k => k.id === 'staff').label, 'Old Staff');
    assert.equal(armed.gear.kinds.find(k => k.id === 'staff_2').label, 'Staff');
    assert.equal(armed.gear.catalogue.find(i => i.name === 'Power Pole').kind, 'staff_2');
    assert.equal(parseGearReply('{"items":[]}'), null);
});

import { copyWorldType } from '../src/wiki-read-core.js';
import { BUILTIN_TYPES, BUILTIN_IDS } from '../src/combat-builtins.js';

test('a copy of a built-in world is a world of your own that passes the checker', () => {
    const copy = copyWorldType(BUILTIN_TYPES.bleach, 'My Bleach', [...BUILTIN_IDS]);
    assert.equal(copy.id, 'my_bleach');
    assert.equal(copy.dataKey, 'my_bleach');
    assert.equal(copy.builtin, false);
    assert.match(copy.description, /Copied from Bleach/);
    assert.deepEqual(validateType(normalizeType(copy)).errors, []);
    assert.equal(BUILTIN_TYPES.bleach.id, 'bleach');
    assert.equal(copyWorldType(BUILTIN_TYPES.bleach, 'My Bleach', ['my_bleach']).id, 'my_bleach_2');
    assert.equal(copyWorldType(BUILTIN_TYPES.fe, '', []).name, `${BUILTIN_TYPES.fe.name} (copy)`);
});

test('adding the same equipment twice adds nothing the second time', () => {
    const type = assembleWorldType(parseRulesReply(DRAFT_REPLY));
    const draft = parseGearReply(GEAR_REPLY);
    const once = withGear(type, assembleGear(draft, type));
    const twice = withGear(once, assembleGear(draft, once));
    assert.equal(twice.gear.kinds.length, once.gear.kinds.length);
    assert.equal(twice.gear.tools.length, once.gear.tools.length);
    assert.equal(twice.gear.catalogue.length, once.gear.catalogue.length);
    assert.deepEqual(validateType(normalizeType(twice)).errors, []);
});
