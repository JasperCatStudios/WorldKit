import test from 'node:test';
import assert from 'node:assert/strict';
import {
    LOCATIONS_RULE, LOCATIONS_SECTION, OFF_MAP, UNKNOWN, EXPLORE_PLACES_SYSTEM, explorePlacesPrompt, locationLines, readLocations,
    promptWithoutLocations, blockWithoutLocations, exploreTracksPlaces, statesTrackPlaces, placesNote, lastPlaces, PLACES_KEY,
} from '../src/npc-locations-core.js';
import { normalizePlace, normalizeSet, whoIsWhere, placeInWords } from '../src/explore-core.js';
import { normalizeSceneSettings } from '../src/scene-locations.js';

// The part of the Internal States template around its locations, as internal-states.js builds it.
const template = [
    'RULES',
    '- Agendas: assign each named NPC an agenda.',
    LOCATIONS_RULE,
    "- Chekhov's Gun: format [BULLET: desc].",
    '',
    'TEMPLATE',
    '<details>',
    '  <summary>🎬 INTERNAL STATES (Turn: [ct]) </summary>',
    '',
    '  <details>',
    '    <summary>👤 NPC AGENDAS</summary>',
    '    - <b>[NPC Name]</b> | Agenda: [task]',
    '  </details>',
    '',
    ...LOCATIONS_SECTION,
    '',
    "<details><summary>🔫 CHEKHOV'S GUN</summary>- <b>Active:</b> None</details>",
    '</details>',
].join('\n');

test('Internal States without its locations: the rule and the section go, the rest stays as it was', () => {
    const out = promptWithoutLocations(template);
    assert.doesNotMatch(out, /NPC LOCATIONS|Locations:|\| Location:/);
    assert.match(out, /- Agendas: assign each named NPC an agenda\.\n- Chekhov's Gun/);
    // One blank line between the sections that are left, as the template asks.
    assert.match(out, / {2}<\/details>\n\n<details><summary>🔫 CHEKHOV'S GUN/);
    assert.match(out, /NPC AGENDAS/);
    assert.equal(promptWithoutLocations(out), out, 'safe to run twice');

    const block = '<details><summary>🎬 INTERNAL STATES (Turn: 4)</summary>\n<details><summary>👤 NPC AGENDAS</summary>- <b>Mira</b> | Agenda: bread</details>\n\n<details>\n<summary>👤 NPC LOCATIONS</summary>\n- <b>Mira</b> | Location: Library, reading\n</details>\n\n<details><summary>🌎 WORLD SIM</summary>x</details>\n</details>';
    const kept = blockWithoutLocations(block);
    assert.doesNotMatch(kept, /NPC LOCATIONS|Library/);
    assert.match(kept, /NPC AGENDAS[\s\S]*WORLD SIM/);
});

test('Internal States tracks locations unless switched off, and never while Explore tracks them', () => {
    const on = { enabled: true, scene: { enabled: true, explore: { enabled: true } } };
    assert.equal(exploreTracksPlaces(on), true, 'Explore tracks by default once it is on');
    assert.equal(statesTrackPlaces(on), false);
    assert.equal(statesTrackPlaces({ ...on, scene: { enabled: true, explore: { enabled: false } } }), true, 'Explore off: Internal States keeps them');
    assert.equal(statesTrackPlaces({ ...on, scene: { enabled: true, explore: { enabled: true, track: false } } }), true, 'Explore without its tracking: Internal States keeps them');
    assert.equal(statesTrackPlaces({ ...on, scene: { enabled: false, explore: { enabled: true } } }), true, 'the Scene module off');
    assert.equal(statesTrackPlaces({ internalStatesLocations: false }), false, 'switched off');
    assert.equal(statesTrackPlaces({}), true, 'on by default');
    assert.equal(normalizeSceneSettings({}).explore.track, true);
    assert.equal(normalizeSceneSettings({ explore: { track: false } }).explore.track, false);
});

test("Explore's request uses Internal States' own location rule and line, with the map's places, off the map and unknown", () => {
    assert.ok(EXPLORE_PLACES_SYSTEM.includes(LOCATIONS_RULE));
    assert.ok(EXPLORE_PLACES_SYSTEM.includes('- <b>[NPC Name]</b> | Location: [coords/scene, current activity]'));
    assert.ok(EXPLORE_PLACES_SYSTEM.includes('👤 NPC LOCATIONS'));
    const user = explorePlacesPrompt({ places: [{ name: 'Library', aliases: ['archives'] }, { name: 'Courtyard' }], people: ['Mira', 'Dedue'], present: ['Mira'], scene: 'Library', previous: '- Mira | Location: Courtyard, idle', latest: 'Mira walks to the library.', speaker: 'Mira' });
    assert.match(user, /PLACES:\n- Library \(also: archives\)\n- Courtyard\n- Off this map\n- Unknown/);
    assert.match(user, /PEOPLE: Mira, Dedue/);
    assert.match(user, /IN THE SCENE NOW \(at Library\): Mira/);
    assert.match(user, /PREVIOUS LOCATIONS:\n- Mira \| Location: Courtyard, idle/);
    assert.match(user, /LATEST MESSAGE \(Mira\):\nMira walks to the library\./);
    assert.match(explorePlacesPrompt({ latest: 'x' }), /\(none yet/);
});

test('the reply is read into plain lines, however it is dressed', () => {
    const reply = '<think>where is everyone</think>\n```html\n<details>\n<summary>👤 NPC LOCATIONS</summary>\n- <b>Mira</b> | Location: Library, reading by the window<br>- <b>Dedue</b> | Location: Off this map, on the road to Duscur\n- Annette | Location: Unknown\n</details>\n```';
    assert.equal(locationLines(reply), '- Mira | Location: Library, reading by the window\n- Dedue | Location: Off this map, on the road to Duscur\n- Annette | Location: Unknown');
    assert.equal(locationLines('Sorry, I cannot.'), '');
});

test('the lines say who is in which place of the map, who is off it, and who nobody can place', () => {
    const places = [normalizePlace({ id: 'library', name: 'Library', aliases: ['archives'] }), normalizePlace({ id: 'yard', name: 'Courtyard' })];
    const find = (w) => placeInWords(places, w);
    const people = ['Mira', 'Dedue Molinaro', 'Annette', 'Mercedes', 'Felix'];
    const k = readLocations([
        '- Mira | Location: Garreg Mach - Archives, reading',
        '- Dedue | Location: Off this map, on the road to Duscur',
        '- Annette | Location: Unknown',
        '- Mercedes | Location: The cathedral, praying',
        '- Somebody Else | Location: Courtyard, idle',
        '- Felix | Location: Courtyard',
    ].join('\n'), people, find);
    assert.deepEqual(k.Mira, { where: 'library', off: false, unknown: false, doing: 'reading', said: 'Garreg Mach - Archives, reading' });
    assert.equal(k['Dedue Molinaro'].off, true, 'a first name finds the one person of that name');
    assert.equal(k['Dedue Molinaro'].doing, 'on the road to Duscur');
    assert.deepEqual([k.Annette.unknown, k.Annette.off, k.Annette.where], [true, false, '']);
    assert.equal(k.Mercedes.off, true, 'a place none of the maps shows is off the map');
    assert.equal(k.Felix.where, 'yard');
    assert.equal(k['Somebody Else'], undefined, 'only people Explore knows');
    assert.equal(OFF_MAP, 'Off this map'); assert.equal(UNKNOWN, 'Unknown');
});

test('who is where: the story first, then where it says people are, and only the rest are drawn', () => {
    const set = normalizeSet({ places: [{ id: 'library', name: 'Library' }, { id: 'yard', name: 'Courtyard' }, { id: 'hall', name: 'Hall' }] });
    const people = ['Mira', 'Dedue', 'Annette', 'Mercedes', 'Felix'];
    const known = { Mira: { where: 'hall', off: false }, Dedue: { where: '', off: true }, Annette: { where: '', off: false, unknown: true }, Felix: { where: 'library', off: false } };
    for (const seed of ['d1', 'd2', 'd3']) {
        const at = whoIsWhere(set, people, seed, { place: 'yard', names: ['Felix'] }, known);
        assert.ok(at.hall.includes('Mira'), seed);
        assert.ok(at.yard.includes('Felix'), 'the scene of the story counts first');
        assert.ok(!Object.values(at).flat().includes('Dedue'), 'off the map is in none of its places');
        assert.equal(Object.values(at).flat().filter(n => n === 'Annette' || n === 'Mercedes').length, 2, 'not known: drawn somewhere as before');
    }
    assert.deepEqual(whoIsWhere(set, people, 'd1'), whoIsWhere(set, people, 'd1', null, {}), 'with nothing known, nothing changes');
});

test('the last known places are on the replies, and the story model is told them', () => {
    const chat = [
        { mes: 'a', extra: { [PLACES_KEY]: { 0: { text: '- Mira | Location: Library, reading' } } } },
        { mes: 'b', is_user: true },
        { mes: 'c', swipe_id: 1, extra: { [PLACES_KEY]: { 0: { text: 'old swipe' } } } },
    ];
    assert.equal(lastPlaces(chat), '- Mira | Location: Library, reading', 'a swipe without a reading of its own has none');
    assert.equal(lastPlaces(chat, 0), '');
    assert.match(placesNote(lastPlaces(chat)), /^### WHERE PEOPLE ARE \(last known, tracked separately\)\n- Mira \| Location: Library, reading\nUse this as ground truth/);
    assert.equal(placesNote(''), '');
});
