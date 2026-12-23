/**
 * The built-in world presets for Activities (fork). A preset tells the module how to behave in a world: which activities
 * exist, what they and their roles are called (terms), the Study subjects, the brewing recipe, and the tea music.
 * Written in plain fantasy words: no character names, nothing copyrighted beyond the common names of the setting's own items
 * and classes. The module picks the preset whose `world` is the active combat type (see presetFor in
 * activity-config-core.js), unless the user picked one. The Generic preset is the default when none matches.
 *
 * Pure data: no DOM, no SillyTavern imports.
 */

import { withSteps } from './activity-craft-data.js';

/** The Fire Emblem world preset. The world is the built-in combat type 'fe'. */
export const FIRE_EMBLEM_PRESET = Object.freeze({
    format: 'worldkit-activities',
    version: 1,
    id: 'fire-emblem',
    name: 'Fire Emblem',
    world: 'fe',
    // No sound map is bundled. Point this (or the Activities pane) at your own map; a missing file is silent. See docs/examples/sound-map-example.json.
    soundMap: '',
    activities: [
        { id: 'study', label: 'Study', kind: 'memory', tab: 'study', icon: 'fa-book-open', blurb: 'Match the runes in the library. What you learn counts toward a class change.', solo: true },
        { id: 'potion', label: 'Brewing', kind: 'mastermind', off: true, tab: 'study', icon: 'fa-flask', blurb: 'Work out the recipe from the clues and brew a tonic.', solo: true },
        { id: 'tea', label: 'Tea Time', kind: 'tea', tab: 'leisure', icon: 'fa-mug-hot', blurb: 'Share a cup in the garden and see how the talk goes.' },
        { id: 'meal', label: 'Share a Meal', kind: 'meal', tab: 'leisure', icon: 'fa-bowl-food', blurb: 'Sit down in the dining hall and eat with somebody. No cooking needed.' },
        { id: 'alchemy', label: 'Alchemy', kind: 'craft', craft: 'alchemy', tab: 'crafting', icon: 'fa-flask', blurb: 'Choose herbs and water, grind, simmer and seal a tonic.', solo: true },
        { id: 'smithing', label: 'Smithing', kind: 'craft', craft: 'smithing', tab: 'crafting', icon: 'fa-hammer', blurb: 'Choose metal and a handle, heat the work and strike it on the beat.', solo: true },
        { id: 'cook', label: 'Cooking', kind: 'harvest', tab: 'crafting', icon: 'fa-utensils', blurb: 'Cook a dish by hand in the kitchen, then share the meal with your partner.', solo: true },
        { id: 'fish', label: 'Fishing', kind: 'harvest', tab: 'leisure', icon: 'fa-fish', blurb: 'Cast into the pond near a shadow, strike, and keep the line tight, but never too tight.', solo: true },
        { id: 'missions', label: 'Missions', kind: 'mission', tab: 'missions', icon: 'fa-dungeon', blurb: 'The month\'s mission: take up to three people, clear the way and be graded for it.', solo: true, minutes: 180 },
        { id: 'target', label: 'Target Practice', kind: 'drill', drill: 'target', tab: 'training', icon: 'fa-bullseye', blurb: 'Targets pop up and fade. Tap each one before it is gone.', solo: true },
        { id: 'moving', label: 'Moving Targets', kind: 'drill', drill: 'moving', tab: 'training', icon: 'fa-crosshairs', blurb: 'Targets run, pop up, swing and fly past. Hit them before they get away.', solo: true },
        { id: 'archery', label: 'Archery Range', kind: 'archery', tab: 'training', icon: 'fa-bullseye', blurb: 'Bow or fire magic, ten shots against your partner. Mind the distance and the wind.', solo: true },
        { id: 'flight', label: 'Flying and Riding', kind: 'flight', tab: 'training', icon: 'fa-horse', blurb: 'Take a pegasus, wyvern or horse through the rings before time runs out, or race.', solo: true },
        { id: 'rhythm', label: 'Sparring', kind: 'rhythm', tab: 'training', icon: 'fa-khanda', blurb: 'Parry on the beat with sword, lance, axe or fists. To its own beat, or to a song of yours.', solo: true },
        { id: 'chain', label: 'Tome Recitation', kind: 'chain', tab: 'training', icon: 'fa-book-open', blurb: 'Runes light up one after another. Recite them back, and the spell grows.', solo: true },
        { id: 'dodge', label: 'Mock Battle Gauntlet', kind: 'dodge', tab: 'training', icon: 'fa-shield-halved', blurb: 'Arrows, Bolganone and Thunder from every side. Stay on your feet for 75 seconds.', solo: true },
        { id: 'quest', label: 'Village Rescue', kind: 'quest', tab: 'training', icon: 'fa-house-fire', blurb: 'Reach the villages before they burn and lead the people to the monastery gate.', solo: true },
        { id: 'exam', label: 'Certification exam', kind: 'exam', tab: 'training', icon: 'fa-certificate', blurb: 'A graded set of drills. Pass to raise a skill one rank and earn a seal. A professor examines you.' },
        { id: 'garden', label: 'Gardening', kind: 'harvest', tab: 'leisure', icon: 'fa-seedling', blurb: 'Look after the greenhouse and come back later. Three good visits in a row and it is harvest time.', solo: true },
    ],
    // Study trains the magic-like skills. Without runes of its own the generic glyphs are used.
    study: { runes: [], profs: ['reason', 'faith', 'authority'] },
    potion: {
        recipe: 'Vulnerary',
        failed: 'Murky Brew',
        names: { red: 'Redroot', blue: 'Bluebell', green: 'Mint Leaf', yellow: 'Sunpetal', purple: 'Nightshade', orange: 'Ember Pepper', teal: 'Seagrass', pink: 'Rosehip' },
        profs: ['faith'],
    },
    // The teas come from the item database (the item pack in the Content Kit) and from the cast's tastes.
    tea: { category: 'Tea', music: 'activity_tea_music' },
    // The seals the exam hands out, by where the next rank sits on the skill's ladder (the Dark Seal is for one class, not a rank).
    exam: { tiers: ['Beginner', 'Intermediate', 'Advanced', 'Master'] },
    classChange: { mode: 'both', studyKnowledge: 100, rankGate: null },
    terms: {
        examiner: 'Professor', examinerPlural: 'Professors', examinerRule: 'partner',
        exam: 'Certification exam', examVerb: 'Sit the exam', passed: 'Certified',
        credential: 'Seal', credentialPlural: 'Seals',
        credentialTiers: ['Beginner', 'Intermediate', 'Advanced', 'Master', 'Dark'],
        classWord: 'Class', changeClass: 'Change class', knowledge: 'Knowledge', studyPlace: 'the library',
        tile: 'rune', cursedTile: 'cursed rune', gardenPlace: 'the greenhouse', fishingPlace: 'the pond',
        tea: 'tea', guest: 'guest',
    },
});

/**
 * The Bleach crafts: sewing (cloth, thread and buttons made into clothes and small goods) and gadgetry (shop inventions built from
 * reishi dust, wire and casings). Healing is done by kidō and special abilities and swords are not made, so neither is crafted.
 * Both use the shared craft engine: choose materials, prepare, tend (hold the gauge) and finish. Pure data.
 */

/** Sewing: cut the cloth along its lines, stitch the seams, sew on any buttons, and knot it off. */
const BL_SEAMS = [
    [[[0.25, 0.3], [0.75, 0.3]]],
    [[[0.25, 0.3], [0.75, 0.3]], [[0.75, 0.3], [0.75, 0.7]]],
    [[[0.25, 0.3], [0.75, 0.3], [0.75, 0.7]], [[0.25, 0.3], [0.25, 0.7], [0.75, 0.7]]],
];
const BL_SEWING_STEPS = (level, recipe) => [
    { id: 'cut', mech: 'slice', weight: 1, params: { lines: 2 + level }, art: { item: 'cloth' }, words: { title: 'Cut the cloth', hint: 'Swipe across each chalk line to cut along it.', done: 'Cleanly cut.' } },
    { id: 'stitch', mech: 'trace', weight: 3, params: { paths: BL_SEAMS[Math.min(2, level - 1)], width: Math.max(0.045, 0.068 - 0.007 * level), ink: false }, art: { surface: 'paper' }, words: { title: 'Stitch the seams', hint: 'Sew along each seam from its dot, staying on the line.', hintButton: 'Hold the button to sew along the seam; let go to pause.', done: 'Neat stitches.', action: 'Sew (hold)' } },
    ...((recipe?.slots || []).some(sl => (sl.tags || []).includes('trim')) ? [{ id: 'buttons', mech: 'assemble', weight: 1, params: { count: 2 + Math.min(2, level - 1) }, art: { surface: 'bench' }, words: { title: 'Sew on the buttons', hint: 'Press and drag each button to its mark. The lit one goes next.', hintButton: 'A marker sweeps across: press to stop it across, then press again to stop it down.', done: 'Buttons on.', action: 'Stop the marker' } }] : []),
    { id: 'knot', mech: 'stamp', weight: 1, params: { rings: 1, markR: 0.09 }, art: { surface: 'paper' }, words: { title: 'Knot it off', hint: 'Tap the knot just as the ring closes on it.', done: 'Knotted off.', action: 'Knot' } },
];

/** Gadgetry: seat the parts, wire the circuit, tune the charge, and seal the casing. */
const BL_CIRCUITS = [
    [[[0.25, 0.35], [0.5, 0.35], [0.5, 0.65]]],
    [[[0.25, 0.35], [0.5, 0.35], [0.5, 0.65]], [[0.5, 0.65], [0.75, 0.65], [0.75, 0.35]]],
    [[[0.25, 0.35], [0.5, 0.35], [0.5, 0.65]], [[0.5, 0.65], [0.75, 0.65], [0.75, 0.35]], [[0.25, 0.35], [0.25, 0.7], [0.5, 0.65]]],
];
const BL_GADGET_STEPS = (level) => [
    { id: 'seat', mech: 'assemble', weight: 1, params: { count: 2 + level }, art: { surface: 'bench' }, words: { title: 'Seat the parts', hint: 'Press and drag each part to its outline. The lit one goes next.', hintButton: 'A marker sweeps across: press to stop it across, then press again to stop it down.', done: 'Every part seated.', action: 'Stop the marker' } },
    { id: 'wire', mech: 'trace', weight: 1, params: { paths: BL_CIRCUITS[Math.min(2, level - 1)], width: 0.06, ink: false }, art: { surface: 'board' }, words: { title: 'Wire the circuit', hint: 'Draw along each wire from its dot, staying on the line.', hintButton: 'Hold the button to move along the wire; let go to pause.', done: 'Wired up.', action: 'Draw (hold)' } },
    { id: 'tune', mech: 'tune', weight: 2, params: { durationMs: 7000 + 1000 * level, drift: 0.2 + 0.04 * level, band: Math.max(0.07, 0.1 - 0.01 * level), surges: level - 1 }, art: { surface: 'board' }, words: { title: 'Tune the charge', hint: 'Press and drag: keep the ring on the glowing charge as it drifts.', hintButton: 'Hold the button to make the ring chase the charge.', done: 'The charge holds steady.', action: 'Hold to chase' } },
    { id: 'seal', mech: 'stamp', weight: 1, params: { rings: 1, markR: 0.09 }, art: { surface: 'board' }, words: { title: 'Seal the casing', hint: 'Tap the seal just as the ring closes on it.', done: 'Sealed.', action: 'Seal' } },
];

const BL_SEWING = {
    id: 'sewing',
    label: 'Sewing',
    icon: 'fa-scissors',
    prof: 'sewing',
    music: 'activity_craft_sewing_music',
    materialWeight: 0.3,
    properties: [
        { id: 'warmth', label: 'Warmth', mix: 'sum', max: 20, icon: 'fa-temperature-half' },
        { id: 'sturdiness', label: 'Sturdiness', mix: 'avg', max: 10, icon: 'fa-shield' },
        { id: 'fraying', label: 'Fraying', mix: 'max', max: 10, icon: 'fa-burst' },
    ],
    materials: [
        { id: 'cotton-cloth', name: 'Cotton Cloth', match: ['cotton cloth', 'cotton'], category: 'Cloth', props: { warmth: 3, sturdiness: 5, fraying: 2 }, tags: ['cloth'], tier: 1, starter: true, shape: '■', letter: 'C', color: '#e8e1d0' },
        { id: 'hemp-cloth', name: 'Hemp Cloth', match: ['hemp cloth', 'hemp'], category: 'Cloth', props: { warmth: 2, sturdiness: 6, fraying: 3 }, tags: ['cloth'], tier: 1, starter: true, shape: '▲', letter: 'H', color: '#b7a97a' },
        { id: 'plain-thread', name: 'Plain Thread', match: ['plain thread'], category: 'Thread', props: { warmth: 0, sturdiness: 5, fraying: 1 }, tags: ['thread'], tier: 1, starter: true, shape: '●', letter: 'T', color: '#d9d2c3' },
        { id: 'wooden-buttons', name: 'Wooden Buttons', match: ['wooden buttons', 'wooden button'], category: 'Trim', props: { warmth: 0, sturdiness: 4, fraying: 0 }, tags: ['trim'], tier: 1, starter: true, shape: '♣', letter: 'B', color: '#8b5a2b' },
        { id: 'wool-cloth', name: 'Wool Cloth', match: ['wool cloth', 'wool'], category: 'Cloth', props: { warmth: 7, sturdiness: 6, fraying: 1 }, tags: ['cloth', 'warm'], tier: 2, shape: '◆', letter: 'W', color: '#c9a98a' },
        { id: 'silver-buttons', name: 'Silver Buttons', match: ['silver buttons', 'silver button'], category: 'Trim', props: { warmth: 0, sturdiness: 7, fraying: 0 }, tags: ['trim', 'fine'], tier: 2, shape: '★', letter: 'V', color: '#d9e1ea' },
        { id: 'silk-cloth', name: 'Silk Cloth', match: ['silk cloth', 'silk'], category: 'Cloth', props: { warmth: 2, sturdiness: 4, fraying: 4 }, tags: ['cloth', 'fine'], tier: 3, shape: '♥', letter: 'S', color: '#e6b8d4' },
        { id: 'reishi-thread', name: 'Reishi Thread', match: ['reishi thread'], category: 'Thread', props: { warmth: 1, sturdiness: 9, fraying: 0 }, tags: ['thread', 'fine'], tier: 3, shape: '⬟', letter: 'R', color: '#9fc5e8' },
    ],
    effects: [
        { prop: 'fraying', stage: 'mech', param: 'ease', per: -0.03, from: 3, label: 'Frayed cloth: the seams are harder to keep straight.' },
        { prop: 'sturdiness', stage: 'mech', param: 'ease', per: 0.02, from: 6, label: 'Sturdy cloth: every step is a little easier.' },
    ],
    // Prepare the materials, then the hands-on steps: cut, stitch, sew on buttons, knot off.
    stages: [{ stage: 'prep', weight: 1 }, { stage: 'mech', weight: 4 }],
    terms: { tended: 'the stitching', craftVerb: 'Sew', workplace: 'the sewing room', prep: 'Cut', finish: 'Knot off' },
    recipes: withSteps(BL_SEWING_STEPS, 'sewing', [
        {
            id: 'cloth-pouch', name: 'Cloth Pouch', level: 1, desc: 'A small drawstring pouch. Any cloth and plain thread.',
            slots: [{ id: 'cloth', label: 'a cloth', tags: ['cloth'] }, { id: 'thread', label: 'thread', tags: ['thread'] }],
            targets: { sturdiness: { min: 3, ideal: [4, 8], max: 10 }, fraying: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Cloth Pouch', note: 'neatly stitched', qty: 2 }, good: { name: 'Cloth Pouch', note: 'well made' }, fair: { name: 'Cloth Pouch', note: 'a little crooked' }, poor: { name: 'Cloth Pouch', note: 'loose seams' }, failed: { name: 'Tangled Mess', note: 'a knot of thread' } },
        },
        {
            id: 'handkerchief', name: 'Handkerchief', level: 1, desc: 'A hemmed square of cloth. Any cloth will do.',
            slots: [{ id: 'cloth', label: 'a cloth', tags: ['cloth'] }, { id: 'thread', label: 'thread', tags: ['thread'] }],
            targets: { fraying: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Handkerchief', note: 'neatly hemmed', qty: 2 }, good: { name: 'Handkerchief', note: 'well made' }, fair: { name: 'Handkerchief', note: 'uneven hem' }, failed: { name: 'Tangled Mess', note: 'a knot of thread' } },
        },
        {
            id: 'scarf', name: 'Scarf', level: 2, desc: 'Long and warm. Two lengths of cloth and thread.',
            slots: [{ id: 'cloth', label: 'a cloth', tags: ['cloth'] }, { id: 'cloth2', label: 'more cloth', tags: ['cloth'] }, { id: 'thread', label: 'thread', tags: ['thread'] }],
            targets: { warmth: { min: 6, ideal: [7, 12], max: 16 }, fraying: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Scarf', note: 'soft and warm', qty: 1 }, good: { name: 'Scarf', note: 'well made' }, fair: { name: 'Scarf', note: 'a bit thin' }, poor: { name: 'Scarf', note: 'itchy' }, failed: { name: 'Tangled Mess', note: 'a knot of thread' } },
        },
        {
            id: 'stuffed-toy', name: 'Stuffed Toy', level: 2, desc: 'A small soft toy. Cloth, thread and buttons for the eyes.',
            slots: [{ id: 'cloth', label: 'a cloth', tags: ['cloth'] }, { id: 'thread', label: 'thread', tags: ['thread'] }, { id: 'trim', label: 'buttons', tags: ['trim'] }],
            targets: { sturdiness: { min: 4, ideal: [5, 9], max: 10 }, warmth: { ideal: [2, 8], max: 12 }, fraying: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Stuffed Toy', note: 'wonderfully cute', qty: 1 }, good: { name: 'Stuffed Toy', note: 'charming' }, fair: { name: 'Stuffed Toy', note: 'lopsided' }, failed: { name: 'Tangled Mess', note: 'a knot of thread' } },
        },
        {
            id: 'warm-coat', name: 'Warm Coat', level: 3, desc: 'A proper coat. Thick cloth, strong thread and buttons.',
            slots: [{ id: 'cloth', label: 'a thick cloth', tags: ['warm'] }, { id: 'cloth2', label: 'more cloth', tags: ['cloth'] }, { id: 'thread', label: 'strong thread', tags: ['thread'] }, { id: 'trim', label: 'buttons', tags: ['trim'] }],
            targets: { warmth: { min: 9, ideal: [11, 16], max: 20 }, sturdiness: { min: 5, ideal: [6, 10], max: 10 }, fraying: { ideal: [0, 3], max: 5 } },
            outputs: { perfect: { name: 'Warm Coat', note: 'finely tailored', qty: 1 }, good: { name: 'Warm Coat', note: 'well tailored' }, fair: { name: 'Warm Coat', note: 'ill-fitting' }, failed: { name: 'Tangled Mess', note: 'a knot of thread' } },
        },
        // Hidden recipes: not on the list until found by experimenting.
        {
            id: 'patchwork-quilt', name: 'Patchwork Quilt', level: 2, hidden: true, desc: 'Two kinds of cloth pieced together and quilted.',
            slots: [{ id: 'cloth', label: 'a soft cloth', materials: ['cotton-cloth'] }, { id: 'cloth2', label: 'a rough cloth', materials: ['hemp-cloth'] }, { id: 'thread', label: 'thread', tags: ['thread'] }],
            targets: { sturdiness: { min: 4, ideal: [5, 8], max: 10 } },
            outputs: { perfect: { name: 'Patchwork Quilt', note: 'beautifully pieced', qty: 1 }, good: { name: 'Patchwork Quilt', note: 'well made' }, fair: { name: 'Patchwork Quilt', note: 'a little uneven' }, failed: { name: 'Scraps', note: 'cut wrong' } },
        },
        {
            id: 'spirit-ribbon', name: 'Spirit Ribbon', level: 3, hidden: true, desc: 'A silk ribbon sewn with reishi thread. It shimmers.',
            slots: [{ id: 'cloth', label: 'a fine cloth', materials: ['silk-cloth'] }, { id: 'thread', label: 'a glowing thread', materials: ['reishi-thread'] }],
            targets: { fraying: { ideal: [0, 4], max: 5 } },
            outputs: { perfect: { name: 'Spirit Ribbon', note: 'shimmering', qty: 1 }, good: { name: 'Spirit Ribbon', note: 'well made' }, fair: { name: 'Spirit Ribbon', note: 'a little frayed' }, failed: { name: 'Scraps', note: 'cut wrong' } },
        },
    ]),
};

const BL_GADGETRY = {
    id: 'gadgetry',
    label: 'Gadgetry',
    icon: 'fa-gears',
    prof: 'gadgetry',
    music: 'activity_craft_gadgetry_music',
    materialWeight: 0.3,
    properties: [
        { id: 'charge', label: 'Charge', mix: 'sum', max: 20, icon: 'fa-bolt' },
        { id: 'precision', label: 'Precision', mix: 'avg', max: 10, icon: 'fa-crosshairs' },
        { id: 'instability', label: 'Instability', mix: 'max', max: 10, icon: 'fa-burst' },
    ],
    materials: [
        { id: 'reishi-dust', name: 'Reishi Dust', match: ['reishi dust', 'dust'], category: 'Reishi', props: { charge: 4, precision: 5, instability: 2 }, tags: ['reishi'], tier: 1, starter: true, shape: '●', letter: 'D', color: '#9fc5e8' },
        { id: 'copper-wire', name: 'Copper Wire', match: ['copper wire', 'wire'], category: 'Part', props: { charge: 2, precision: 6, instability: 1 }, tags: ['part', 'wire'], tier: 1, starter: true, shape: '▲', letter: 'W', color: '#cc7a3a' },
        { id: 'rice-paste', name: 'Rice Paste', match: ['rice paste', 'paste'], category: 'Binder', props: { charge: 1, precision: 7, instability: 0 }, tags: ['binder'], tier: 1, starter: true, shape: '♣', letter: 'P', color: '#f3efe0' },
        { id: 'tin-casing', name: 'Tin Casing', match: ['tin casing', 'casing'], category: 'Part', props: { charge: 0, precision: 4, instability: 0 }, tags: ['part', 'casing'], tier: 1, starter: true, shape: '■', letter: 'T', color: '#b0b8c0' },
        { id: 'reishi-crystal', name: 'Reishi Crystal', match: ['reishi crystal'], category: 'Reishi', props: { charge: 8, precision: 6, instability: 4 }, tags: ['reishi'], tier: 2, shape: '◆', letter: 'C', color: '#6fa8dc' },
        { id: 'spring-coil', name: 'Spring Coil', match: ['spring coil', 'coil'], category: 'Part', props: { charge: 3, precision: 8, instability: 2 }, tags: ['part'], tier: 2, shape: '⬟', letter: 'S', color: '#a0a8b0' },
        { id: 'clear-shard', name: 'Clear Shard', match: ['clear shard', 'shard'], category: 'Reishi', props: { charge: 6, precision: 9, instability: 1 }, tags: ['reishi', 'fine'], tier: 3, shape: '★', letter: 'H', color: '#e8f4ff' },
        { id: 'hollow-residue', name: 'Hollow Residue', match: ['hollow residue', 'residue'], category: 'Reishi', props: { charge: 10, precision: 2, instability: 8 }, tags: ['reishi', 'volatile'], tier: 3, shape: '♥', letter: 'R', color: '#7b4a8c' },
    ],
    effects: [
        { prop: 'instability', stage: 'mech', param: 'drift', per: 0.1, from: 3, label: 'An unstable build: the charge will drift.' },
        { prop: 'precision', stage: 'mech', param: 'ease', per: 0.03, from: 6, label: 'A precise build: every step is a little easier.' },
    ],
    // Prepare the materials, then the hands-on steps: seat the parts, wire it, tune the charge, seal the casing.
    stages: [{ stage: 'prep', weight: 1 }, { stage: 'mech', weight: 4 }],
    terms: { tended: 'the tuning', craftVerb: 'Build', workplace: 'the back room of the shop', prep: 'Assemble', finish: 'Seal' },
    recipes: withSteps(BL_GADGET_STEPS, 'workshop', [
        {
            id: 'soul-candy', name: 'Soul Candy', level: 1, desc: 'A small pill packed with spirit energy. Reishi and a binder.',
            slots: [{ id: 'reishi', label: 'reishi', tags: ['reishi'] }, { id: 'binder', label: 'a binder', tags: ['binder'] }],
            targets: { charge: { min: 3, ideal: [4, 9], max: 12 }, instability: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Soul Candy', note: 'potent and sweet', qty: 2 }, good: { name: 'Soul Candy', note: 'good quality' }, fair: { name: 'Soul Candy', note: 'a little weak' }, poor: { name: 'Soul Candy', note: 'crumbly' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'reiatsu-sensor', name: 'Reiatsu Sensor', level: 1, desc: 'Ticks faster near spirit energy. A part and some reishi.',
            slots: [{ id: 'part', label: 'a part', tags: ['part'] }, { id: 'reishi', label: 'reishi', tags: ['reishi'] }],
            targets: { precision: { min: 4, ideal: [5, 9], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Reiatsu Sensor', note: 'finely tuned', qty: 1 }, good: { name: 'Reiatsu Sensor', note: 'works well' }, fair: { name: 'Reiatsu Sensor', note: 'twitchy' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'barrier-charm', name: 'Barrier Charm', level: 2, desc: 'A charm that throws up a small barrier. Strong reishi in a sound casing.',
            slots: [{ id: 'reishi', label: 'reishi', tags: ['reishi'] }, { id: 'reishi2', label: 'more reishi', tags: ['reishi'] }, { id: 'casing', label: 'a casing', tags: ['casing'] }],
            targets: { charge: { min: 8, ideal: [10, 15], max: 19 }, precision: { min: 5, ideal: [6, 10], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Barrier Charm', note: 'rock steady', qty: 1 }, good: { name: 'Barrier Charm', note: 'holds well' }, fair: { name: 'Barrier Charm', note: 'flickers' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'spirit-lantern', name: 'Spirit Lantern', level: 3, desc: 'A lantern that glows with spirit energy. Needs a fine, steady build.',
            slots: [{ id: 'reishi', label: 'reishi', tags: ['reishi'] }, { id: 'reishi2', label: 'more reishi', tags: ['reishi'] }, { id: 'part', label: 'a part', tags: ['part'] }, { id: 'casing', label: 'a casing', tags: ['casing'] }],
            targets: { charge: { min: 10, ideal: [12, 17], max: 20 }, precision: { min: 6, ideal: [7, 10], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Spirit Lantern', note: 'glows beautifully', qty: 1 }, good: { name: 'Spirit Lantern', note: 'glows steadily' }, fair: { name: 'Spirit Lantern', note: 'dim' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        // Hidden recipes: not on the list until found by experimenting.
        {
            id: 'signal-charm', name: 'Signal Charm', level: 1, hidden: true, desc: 'A little charm that hums when a friend is near. Wire and paste.',
            slots: [{ id: 'wire', label: 'a wire', tags: ['wire'] }, { id: 'binder', label: 'a binder', tags: ['binder'] }],
            targets: { precision: { min: 5, ideal: [6, 9], max: 10 } },
            outputs: { perfect: { name: 'Signal Charm', note: 'hums clearly', qty: 2 }, good: { name: 'Signal Charm', note: 'works well' }, fair: { name: 'Signal Charm', note: 'faint' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'memory-replacer', name: 'Memory Replacer', level: 2, hidden: true, desc: 'A small device that fogs a memory. A crystal, a coil and a casing.',
            slots: [{ id: 'crystal', label: 'a strong reishi', materials: ['reishi-crystal'] }, { id: 'coil', label: 'a coil', materials: ['spring-coil'] }, { id: 'casing', label: 'a casing', tags: ['casing'] }],
            targets: { instability: { ideal: [0, 4], max: 5 } },
            outputs: { perfect: { name: 'Memory Replacer', note: 'works smoothly', qty: 1 }, good: { name: 'Memory Replacer', note: 'works well' }, fair: { name: 'Memory Replacer', note: 'leaves a headache' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
    ]),
};


/**
 * The Bleach sealing craft: paper charms written with a brush and sealed with a stamp. It is a hands-on craft: after the paper is
 * prepared, the player plays the recipe's steps (draw each stroke of the glyph along the guide, then press the seal on the mark).
 * Materials steer it through effects on the `mech` stage: crisp paper makes the lines easier, bleeding paper makes the brush thirstier.
 */
const BL_SEAL_STEPS = (glyph, rings, width, ink) => [
    { id: 'write', mech: 'trace', weight: 3, params: { glyph, width, inkPerUnit: ink }, art: { surface: 'paper' }, words: { title: 'Write the charm', hint: 'Draw each numbered stroke from its dot, staying on the line. Touch the ink well to dip when the ink runs low.', hintButton: 'Hold the button to draw the stroke; tap Dip ink when the ink runs low.', done: 'Neatly written.', action: 'Draw (hold)' } },
    { id: 'seal', mech: 'stamp', weight: 1, params: { rings, markR: 0.085 }, art: { surface: 'paper' }, words: { title: 'Press the seal', hint: 'Tap the seal mark just as the ring closes on it.', done: 'Sealed.', action: 'Stamp' } },
];

const BL_SEALING = {
    id: 'sealing',
    label: 'Sealing Tags',
    icon: 'fa-scroll',
    prof: 'calligraphy',
    music: 'activity_craft_sealing_music',
    materialWeight: 0.3,
    properties: [
        { id: 'potency', label: 'Potency', mix: 'sum', max: 20, icon: 'fa-bolt' },
        { id: 'crispness', label: 'Crispness', mix: 'avg', max: 10, icon: 'fa-pen-nib' },
        { id: 'bleed', label: 'Bleed', mix: 'max', max: 10, icon: 'fa-droplet' },
    ],
    materials: [
        { id: 'rice-paper', name: 'Rice Paper', match: ['rice paper'], category: 'Paper', props: { potency: 1, crispness: 6, bleed: 3 }, tags: ['paper'], tier: 1, starter: true, shape: '■', letter: 'P', color: '#f4ecd8' },
        { id: 'black-ink', name: 'Black Ink', match: ['black ink'], category: 'Ink', props: { potency: 3, crispness: 5, bleed: 2 }, tags: ['ink'], tier: 1, starter: true, shape: '●', letter: 'I', color: '#1d1a22' },
        { id: 'plain-cord', name: 'Plain Cord', match: ['plain cord'], category: 'Trim', props: { potency: 1, crispness: 4, bleed: 0 }, tags: ['cord'], tier: 1, starter: true, shape: '▲', letter: 'C', color: '#b7a97a' },
        { id: 'washi-paper', name: 'Washi Paper', match: ['washi paper'], category: 'Paper', props: { potency: 1, crispness: 8, bleed: 1 }, tags: ['paper', 'fine'], tier: 2, shape: '◆', letter: 'W', color: '#fbf6e6' },
        { id: 'cinnabar-ink', name: 'Cinnabar Ink', match: ['cinnabar ink'], category: 'Ink', props: { potency: 7, crispness: 6, bleed: 4 }, tags: ['ink', 'potent'], tier: 2, shape: '♣', letter: 'N', color: '#b3402d' },
        { id: 'red-cord', name: 'Red Cord', match: ['red cord'], category: 'Trim', props: { potency: 3, crispness: 6, bleed: 0 }, tags: ['cord', 'fine'], tier: 2, shape: '★', letter: 'R', color: '#c0504d' },
        { id: 'gilded-paper', name: 'Gilded Paper', match: ['gilded paper'], category: 'Paper', props: { potency: 3, crispness: 9, bleed: 0 }, tags: ['paper', 'fine'], tier: 3, shape: '♥', letter: 'G', color: '#e8cf8a' },
        { id: 'spirit-ink', name: 'Spirit Ink', match: ['spirit ink'], category: 'Ink', props: { potency: 10, crispness: 8, bleed: 2 }, tags: ['ink', 'potent'], tier: 3, shape: '⬟', letter: 'S', color: '#6fa8dc' },
    ],
    effects: [
        { prop: 'bleed', stage: 'mech', param: 'ink', per: 0.12, from: 3, label: 'A bleeding paper: the brush runs dry sooner.' },
        { prop: 'crispness', stage: 'mech', param: 'ease', per: 0.03, from: 5, label: 'Crisp paper: the lines are easier to draw.' },
        { prop: 'potency', stage: 'mech', param: 'ease', per: -0.02, from: 6, label: 'A strong ink: it is harder to keep steady.' },
    ],
    stages: [{ stage: 'prep', weight: 1 }, { stage: 'mech', weight: 4 }],
    terms: { craftVerb: 'Write', workplace: 'the writing desk', prep: 'Trim', finish: 'Seal' },
    recipes: [
        {
            id: 'plain-ward-tag', name: 'Plain Ward Tag', level: 1, desc: 'A simple charm of two strokes. Any paper and ink.',
            slots: [{ id: 'paper', label: 'paper', tags: ['paper'] }, { id: 'ink', label: 'ink', tags: ['ink'] }],
            targets: { crispness: { min: 3, ideal: [4, 9], max: 10 }, bleed: { ideal: [0, 4], max: 6 } },
            steps: BL_SEAL_STEPS('cross', 1, 0.065, 0.3), set: 'desk',
            outputs: { perfect: { name: 'Plain Ward Tag', note: 'cleanly written', qty: 2 }, good: { name: 'Plain Ward Tag', note: 'well written' }, fair: { name: 'Plain Ward Tag', note: 'a little smudged' }, poor: { name: 'Plain Ward Tag', note: 'faint' }, failed: { name: 'Blank Tag', note: 'the ink ran' } },
        },
        {
            id: 'calling-tag', name: 'Calling Tag', level: 1, desc: 'A flowing charm drawn in one stroke. Any paper and ink.',
            slots: [{ id: 'paper', label: 'paper', tags: ['paper'] }, { id: 'ink', label: 'ink', tags: ['ink'] }],
            targets: { crispness: { min: 3, ideal: [4, 9], max: 10 }, potency: { min: 2, ideal: [3, 10], max: 14 } },
            steps: BL_SEAL_STEPS('wave', 1, 0.07, 0.35), set: 'desk',
            outputs: { perfect: { name: 'Calling Tag', note: 'cleanly written', qty: 2 }, good: { name: 'Calling Tag', note: 'well written' }, fair: { name: 'Calling Tag', note: 'wobbly' }, failed: { name: 'Blank Tag', note: 'the ink ran' } },
        },
        {
            id: 'binding-tag', name: 'Binding Tag', level: 2, desc: 'A charm of three strokes, tied with cord. Needs a firm hand.',
            slots: [{ id: 'paper', label: 'paper', tags: ['paper'] }, { id: 'ink', label: 'ink', tags: ['ink'] }, { id: 'cord', label: 'a cord', tags: ['cord'] }],
            targets: { potency: { min: 5, ideal: [6, 12], max: 16 }, crispness: { min: 4, ideal: [5, 10], max: 10 }, bleed: { ideal: [0, 4], max: 6 } },
            steps: BL_SEAL_STEPS('peak', 2, 0.055, 0.32), set: 'desk',
            outputs: { perfect: { name: 'Binding Tag', note: 'holds firm', qty: 1 }, good: { name: 'Binding Tag', note: 'well made' }, fair: { name: 'Binding Tag', note: 'loose' }, failed: { name: 'Blank Tag', note: 'the ink ran' } },
        },
        {
            id: 'barrier-seal', name: 'Barrier Seal', level: 3, desc: 'A boxed charm of three strokes, sealed three times. Fine paper and strong ink.',
            slots: [{ id: 'paper', label: 'fine paper', tags: ['fine'] }, { id: 'ink', label: 'a strong ink', tags: ['potent'] }, { id: 'cord', label: 'a cord', tags: ['cord'] }],
            targets: { potency: { min: 8, ideal: [10, 16], max: 20 }, crispness: { min: 5, ideal: [6, 10], max: 10 }, bleed: { ideal: [0, 3], max: 5 } },
            steps: BL_SEAL_STEPS('box', 3, 0.05, 0.34), set: 'desk',
            outputs: { perfect: { name: 'Barrier Seal', note: 'flawless', qty: 1 }, good: { name: 'Barrier Seal', note: 'sound' }, fair: { name: 'Barrier Seal', note: 'weak in places' }, failed: { name: 'Blank Tag', note: 'the ink ran' } },
        },
    ],
};

/**
 * The Bleach gigai craft: a body built for a soul, from parts. It is a hands-on craft (its only stage is the recipe's script): seat the
 * parts on their outlines, wire the nerves along a circuit, tune the soul by keeping a ring on it as it drifts, and seat the core.
 * Materials steer it through effects on the \`mech\` stage: a good fit eases every step, an unstable build makes the soul drift more.
 */
const BL_GIGAI_WIRES = [
    [[0.25, 0.3], [0.25, 0.5], [0.45, 0.5]],
    [[0.45, 0.5], [0.65, 0.5], [0.65, 0.3]],
    [[0.45, 0.5], [0.45, 0.75], [0.7, 0.75]],
    [[0.7, 0.75], [0.8, 0.5], [0.65, 0.3]],
];

const BL_GIGAI_STEPS = (parts, wires, drift, band, surges) => [
    { id: 'seat', mech: 'assemble', weight: 1, params: { count: parts }, art: { surface: 'bench' }, words: { title: 'Seat the parts', hint: 'Press and drag each part to its outline. The lit one goes next.', hintButton: 'A marker sweeps across: press to stop it across, then press again to stop it down.', done: 'Every part seated.', action: 'Stop the marker' } },
    { id: 'wire', mech: 'trace', weight: 1, params: { paths: BL_GIGAI_WIRES.slice(0, wires), width: 0.06, ink: false }, art: { surface: 'board' }, words: { title: 'Wire the nerves', hint: 'Draw along each wire from its dot, staying on the line.', hintButton: 'Hold the button to move along the wire; let go to pause.', done: 'Wired up.', action: 'Draw (hold)' } },
    { id: 'tune', mech: 'tune', weight: 3, params: { durationMs: 11000, drift, band, surges }, art: { surface: 'board' }, words: { title: 'Tune the soul', hint: 'Press and drag: the ring moves as far as you drag. Keep it on the glowing soul.', hintButton: 'Hold the button to make the ring chase the glowing soul.', done: 'The soul settles.', action: 'Hold to chase' } },
    { id: 'core', mech: 'stamp', weight: 1, params: { rings: 1, markR: 0.09 }, art: { surface: 'board' }, words: { title: 'Seat the core', hint: 'Tap the mark just as the ring closes on it.', done: 'Core seated.', action: 'Seat it' } },
];

const BL_GIGAI = {
    id: 'gigai',
    label: 'Gigai Workshop',
    icon: 'fa-person',
    prof: 'gadgetry',
    music: 'activity_craft_gigai_music',
    materialWeight: 0.3,
    properties: [
        { id: 'vitality', label: 'Vitality', mix: 'sum', max: 20, icon: 'fa-heart-pulse' },
        { id: 'fit', label: 'Fit', mix: 'avg', max: 10, icon: 'fa-puzzle-piece' },
        { id: 'instability', label: 'Instability', mix: 'max', max: 10, icon: 'fa-burst' },
    ],
    materials: [
        { id: 'plain-frame', name: 'Plain Frame', match: ['plain frame'], category: 'Frame', props: { vitality: 1, fit: 6, instability: 0 }, tags: ['frame'], tier: 1, starter: true, shape: '■', letter: 'F', color: '#b9b2a4' },
        { id: 'cotton-stuffing', name: 'Cotton Stuffing', match: ['cotton stuffing'], category: 'Filler', props: { vitality: 1, fit: 7, instability: 0 }, tags: ['filler'], tier: 1, starter: true, shape: '●', letter: 'S', color: '#f1ece0' },
        { id: 'copper-wire', name: 'Copper Wire', match: ['copper wire'], category: 'Part', props: { vitality: 2, fit: 6, instability: 1 }, tags: ['wire'], tier: 1, starter: true, shape: '▲', letter: 'W', color: '#cc7a3a' },
        { id: 'rice-paste', name: 'Rice Paste', match: ['rice paste'], category: 'Binder', props: { vitality: 1, fit: 7, instability: 0 }, tags: ['binder'], tier: 1, starter: true, shape: '♣', letter: 'P', color: '#f3efe0' },
        { id: 'reishi-dust', name: 'Reishi Dust', match: ['reishi dust'], category: 'Reishi', props: { vitality: 4, fit: 5, instability: 2 }, tags: ['reishi'], tier: 1, starter: true, shape: '⬟', letter: 'D', color: '#9fc5e8' },
        { id: 'reishi-crystal', name: 'Reishi Crystal', match: ['reishi crystal'], category: 'Reishi', props: { vitality: 8, fit: 6, instability: 4 }, tags: ['reishi'], tier: 2, shape: '◆', letter: 'C', color: '#6fa8dc' },
        { id: 'spring-coil', name: 'Spring Coil', match: ['spring coil'], category: 'Part', props: { vitality: 3, fit: 8, instability: 2 }, tags: ['wire', 'fine'], tier: 2, shape: '★', letter: 'L', color: '#a0a8b0' },
        { id: 'clear-shard', name: 'Clear Shard', match: ['clear shard'], category: 'Reishi', props: { vitality: 6, fit: 9, instability: 1 }, tags: ['reishi', 'fine'], tier: 3, shape: '♥', letter: 'H', color: '#e8f4ff' },
        { id: 'hollow-residue', name: 'Hollow Residue', match: ['hollow residue'], category: 'Reishi', props: { vitality: 10, fit: 2, instability: 8 }, tags: ['reishi', 'volatile'], tier: 3, shape: '⬢', letter: 'R', color: '#7b4a8c' },
    ],
    effects: [
        { prop: 'instability', stage: 'mech', param: 'drift', per: 0.1, from: 3, label: 'An unstable build: the soul will drift more.' },
        { prop: 'fit', stage: 'mech', param: 'ease', per: 0.03, from: 6, label: 'A good fit: every step is a little easier.' },
        { prop: 'vitality', stage: 'mech', param: 'ease', per: -0.015, from: 8, label: 'A strong soul is harder to settle.' },
    ],
    stages: [{ stage: 'mech', weight: 1 }],
    terms: { craftVerb: 'Build', workplace: 'the workshop' },
    recipes: [
        {
            id: 'mod-soul-dummy', name: 'Mod Soul Dummy', level: 1, desc: 'A plain figure for a soul to rest in. A frame, stuffing and a little reishi.',
            slots: [{ id: 'frame', label: 'a frame', tags: ['frame'] }, { id: 'filler', label: 'stuffing', tags: ['filler'] }, { id: 'reishi', label: 'reishi', tags: ['reishi'] }],
            targets: { fit: { min: 4, ideal: [5, 9], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            steps: BL_GIGAI_STEPS(4, 2, 0.22, 0.1, 0), set: 'workshop',
            outputs: { perfect: { name: 'Mod Soul Dummy', note: 'sits up straight', qty: 1 }, good: { name: 'Mod Soul Dummy', note: 'well made' }, fair: { name: 'Mod Soul Dummy', note: 'a bit floppy' }, poor: { name: 'Mod Soul Dummy', note: 'lopsided' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'cloth-puppet', name: 'Cloth Puppet', level: 1, desc: 'A soft puppet that moves on wires. A frame, stuffing and some paste to hold it.',
            slots: [{ id: 'frame', label: 'a frame', tags: ['frame'] }, { id: 'filler', label: 'stuffing', tags: ['filler'] }, { id: 'binder', label: 'a binder', tags: ['binder'] }],
            targets: { fit: { min: 4, ideal: [5, 10], max: 10 }, instability: { ideal: [0, 3], max: 5 } },
            steps: BL_GIGAI_STEPS(4, 2, 0.2, 0.1, 0), set: 'workshop',
            outputs: { perfect: { name: 'Cloth Puppet', note: 'moves smoothly', qty: 1 }, good: { name: 'Cloth Puppet', note: 'well made' }, fair: { name: 'Cloth Puppet', note: 'a little stiff' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'practice-gigai', name: 'Practice Gigai', level: 2, desc: 'A body for a soul to practise in. Five parts, nerves of wire, and reishi to wake it.',
            slots: [{ id: 'frame', label: 'a frame', tags: ['frame'] }, { id: 'filler', label: 'stuffing', tags: ['filler'] }, { id: 'wire', label: 'wire', tags: ['wire'] }, { id: 'reishi', label: 'reishi', tags: ['reishi'] }],
            targets: { vitality: { min: 5, ideal: [6, 12], max: 16 }, fit: { min: 4, ideal: [5, 10], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            steps: BL_GIGAI_STEPS(5, 3, 0.28, 0.085, 2), set: 'workshop',
            outputs: { perfect: { name: 'Practice Gigai', note: 'moves naturally', qty: 1 }, good: { name: 'Practice Gigai', note: 'well made' }, fair: { name: 'Practice Gigai', note: 'moves stiffly' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
        {
            id: 'custom-gigai', name: 'Custom Gigai', level: 3, desc: 'A body made to measure. Six parts, fine wire and a strong, steady soul.',
            slots: [{ id: 'frame', label: 'a frame', tags: ['frame'] }, { id: 'wire', label: 'fine wire', tags: ['fine'] }, { id: 'reishi', label: 'reishi', tags: ['reishi'] }, { id: 'reishi2', label: 'a fine reishi', tags: ['reishi'] }],
            targets: { vitality: { min: 9, ideal: [11, 17], max: 20 }, fit: { min: 6, ideal: [7, 10], max: 10 }, instability: { ideal: [0, 4], max: 6 } },
            steps: BL_GIGAI_STEPS(6, 4, 0.32, 0.075, 3), set: 'workshop',
            outputs: { perfect: { name: 'Custom Gigai', note: 'indistinguishable from life', qty: 1 }, good: { name: 'Custom Gigai', note: 'convincing' }, fair: { name: 'Custom Gigai', note: 'a little uncanny' }, failed: { name: 'Fizzled Gadget', note: 'a failed build' } },
        },
    ],
};

/**
 * The Bleach world preset. The world is the built-in combat type 'bleach'. Everything world-specific lives here as data: the wording,
 * the kanji tiles, the drills (each trains one of the Bleach type's skills), the dishes, fish and seeds, and the promotion trial.
 * Names are the common ones of the setting; no character names.
 */
const BL_FISH = ['fish', 'trout', 'carp', 'loach', 'eel', 'ayu', 'koi', 'unagi', 'mackerel'];
const BL_VEG = ['daikon', 'radish', 'onion', 'potato', 'eggplant', 'edamame', 'spinach', 'cabbage', 'pumpkin', 'vegetable'];
const BL_FRUIT = ['persimmon', 'plum', 'peach', 'berry', 'fruit', 'apple'];

export const BLEACH_PRESET = Object.freeze({
    format: 'worldkit-activities',
    version: 1,
    id: 'bleach',
    name: 'Bleach',
    world: 'bleach',
    soundMap: '',
    activities: [
        { id: 'study', label: 'Study', kind: 'memory', tab: 'study', icon: 'fa-book-open', blurb: 'Match the kanji in the academy library. What you learn deepens your spiritual insight.', solo: true },
        { id: 'tea', label: 'Tea Time', kind: 'tea', tab: 'leisure', icon: 'fa-mug-hot', blurb: 'Share a cup of tea and a sweet, and see how the talk goes.' },
        { id: 'meal', label: 'Share a Meal', kind: 'meal', tab: 'leisure', icon: 'fa-bowl-food', blurb: 'Sit down to a meal with somebody, at a table laid by you. No cooking needed.' },
        { id: 'sewing', label: 'Sewing', kind: 'craft', craft: 'sewing', tab: 'crafting', icon: 'fa-scissors', blurb: 'Choose cloth, thread and buttons, cut, stitch and knot off a small good.', solo: true },
        { id: 'gadgetry', label: 'Gadgetry', kind: 'craft', craft: 'gadgetry', tab: 'crafting', icon: 'fa-gears', blurb: 'Assemble reishi, wire and casings into a shop invention, then tune and seal it.', solo: true },
        { id: 'sealing', label: 'Sealing Tags', kind: 'craft', craft: 'sealing', tab: 'crafting', icon: 'fa-scroll', blurb: 'Write a charm stroke by stroke with a brush and ink, then press the seal.', solo: true },
        { id: 'gigai', label: 'Gigai Workshop', kind: 'craft', craft: 'gigai', tab: 'crafting', icon: 'fa-person', blurb: 'Seat the parts, wire the nerves, tune the soul and seat the core.', solo: true },
        { id: 'cook', label: 'Cooking', kind: 'harvest', tab: 'crafting', icon: 'fa-utensils', blurb: 'Cook a dish in the kitchen, hands on, then share the meal with your partner.', solo: true },
        { id: 'fish', label: 'Fishing', kind: 'harvest', tab: 'leisure', icon: 'fa-fish', blurb: 'Cast into the river near a shadow, strike, and keep the line tight, but never too tight.', solo: true },
        { id: 'garden', label: 'Gardening', kind: 'harvest', tab: 'leisure', icon: 'fa-seedling', blurb: 'Look after the garden and come back later. Three good visits in a row and it is harvest time.', solo: true },
        { id: 'missions', label: 'Hollow hunts', kind: 'mission', tab: 'missions', icon: 'fa-dungeon', blurb: 'Take up to three people on a hunt: hollows, souls to protect, and a rating.', solo: true, minutes: 180 },
        { id: 'zanjutsu', label: 'Sword Practice', kind: 'drill', drill: 'zanjutsu', tab: 'training', icon: 'fa-khanda', blurb: 'Swipe the way the arrow points as the ring closes.', solo: true },
        { id: 'kido', label: 'Kidō Practice', kind: 'drill', drill: 'kido', tab: 'training', icon: 'fa-wand-sparkles', blurb: 'Trace the incantation through its points before it fizzles.', solo: true },
        { id: 'hoho', label: 'Flash Step Drill', kind: 'drill', drill: 'hoho', tab: 'training', icon: 'fa-wind', blurb: 'Step into the right lane on the beat.', solo: true },
        { id: 'moving', label: 'Hollow Targets', kind: 'drill', drill: 'moving', tab: 'training', icon: 'fa-crosshairs', blurb: 'Hollow masks run, pop up, swing and fly past. Hit them, and spare the lost souls.', solo: true },
        { id: 'archery', label: 'Kidō Range', kind: 'archery', tab: 'training', icon: 'fa-fire', blurb: 'Kidō or a spirit bow, ten shots against your partner. Mind the distance and the wind.', solo: true },
        { id: 'flight', label: 'Flash Step Run', kind: 'flight', tab: 'training', icon: 'fa-bolt', blurb: 'Run on the air over the Seireitei: collect the rings in time, or race.', solo: true },
        { id: 'rhythm', label: 'Sparring Kata', kind: 'rhythm', tab: 'training', icon: 'fa-khanda', blurb: 'Zanjutsu or hakuda on the beat; let the feints pass. To its own beat, or to a song of yours.', solo: true },
        { id: 'chain', label: 'Kidō Incantation', kind: 'chain', tab: 'training', icon: 'fa-wand-magic-sparkles', blurb: 'Seals light up one after another. Speak them back, and the incantation grows.', solo: true },
        { id: 'dodge', label: 'Cero Barrage', kind: 'dodge', tab: 'training', icon: 'fa-burst', blurb: 'An Arrancar has you in its sights. Do not be there for 75 seconds.', solo: true },
        { id: 'quest', label: 'Soul Burial', kind: 'quest', tab: 'training', icon: 'fa-ghost', blurb: 'Over the rooftops at night: send the lost souls on before they become Hollows.', solo: true },
        { id: 'exam', label: 'Promotion trial', kind: 'exam', tab: 'training', icon: 'fa-certificate', blurb: 'A graded set of drills. Pass to raise a skill one grade and earn a writ. A captain sets it.' },
    ],
    // Kanji for the matching game (demon/spirit art, way, slash, fist, step, bind, spirit, blade).
    study: { runes: ['鬼', '道', '斬', '拳', '歩', '縛', '霊', '刀'], meanings: { '鬼': 'demon', '道': 'way', '斬': 'cut', '拳': 'fist', '歩': 'step', '縛': 'bind', '霊': 'spirit', '刀': 'sword' }, profs: ['kido', 'bakudo', 'healing_kido'] },
    // The drills: each trains one of the Bleach skills (ids of the Bleach combat type).
    drills: {
        zanjutsu: { id: 'zanjutsu', label: 'Sword Practice', mechanic: 'swipe', prof: 'zanjutsu', rounds: 8, wobble: 0.25, speed: 1.05, ring: 0.95, blurb: 'Strike the way the arrow on the post points, just as the ring closes.', sound: 'sword_slash', terms: { mark: 'practice post', action: 'Strike', place: 'the dojo' } },
        kido: { id: 'kido', label: 'Kidō Practice', mechanic: 'sigil', prof: 'kido', rounds: 6, wobble: 0, speed: 1, ring: 1, blurb: 'Trace the incantation through its points in order before the spell fizzles.', sound: 'magic_cast', terms: { mark: 'incantation', action: 'Release', place: 'the training grounds' } },
        hoho: { id: 'hoho', label: 'Flash Step Drill', mechanic: 'beat', prof: 'hoho', rounds: 12, wobble: 0.6, speed: 1.1, ring: 0.85, blurb: 'Step into the right lane on the beat as each mark reaches the line.', sound: 'flash_step', terms: { mark: 'step', action: 'Step', place: 'the training grounds' } },
    },
    crafts: { sewing: BL_SEWING, gadgetry: BL_GADGETRY, sealing: BL_SEALING, gigai: BL_GIGAI },
    potion: { recipe: 'Soul Remedy', failed: 'Bitter Draught', names: {}, profs: [] },
    harvest: {
        recipes: [
            { id: 'misosoup', name: 'Miso Soup', needs: [], desc: 'Warm, salty and always possible.', restore: 16, steps: [{ do: 'chop', what: ['Tofu', 'Spring onion'] }, { do: 'pour', what: ['Water', 'Dashi'] }, { do: 'skim' }, { do: 'stir' }, { do: 'season', taste: 'salty' }], dish: 'stew' },
            { id: 'onigiri', name: 'Onigiri', needs: [], desc: 'Pressed rice with a pickled plum.', restore: 14, steps: [{ do: 'pour', what: ['Rice', 'Water'] }, { do: 'skim' }, { do: 'drain' }, { do: 'fold', what: ['Pickled plum'] }, { do: 'season', taste: 'salty' }], dish: 'rice' },
            { id: 'tamagoyaki', name: 'Tamagoyaki', needs: [], desc: 'A rolled sweet omelette.', restore: 12, steps: [{ do: 'crack' }, { do: 'whisk' }, { do: 'season', taste: 'sweet' }, { do: 'flip' }, { do: 'draw', what: ['Soy sauce'] }] },
            { id: 'shioyaki', name: 'Grilled Fish', needs: [{ label: 'a fish', any: BL_FISH, qty: 1 }], desc: 'Salted and grilled over coals.', restore: 28, steps: [{ do: 'scale', what: ['Fish'] }, { do: 'season', taste: 'salty' }, { do: 'grill', what: ['Fish'] }, { do: 'grate', what: ['Daikon'] }, { do: 'squeeze', what: ['Yuzu'] }] },
            { id: 'nabe', name: 'Fish Hotpot', needs: [{ label: 'a fish', any: BL_FISH, qty: 1 }, { label: 'a vegetable', any: BL_VEG, qty: 1 }], desc: 'A bubbling pot for sharing.', restore: 38 },
            { id: 'tempura', name: 'Vegetable Tempura', needs: [{ label: '2 vegetables', any: BL_VEG, qty: 2 }], desc: 'Light and crisp.', restore: 22 },
            { id: 'nimono', name: 'Simmered Vegetables', needs: [{ label: '2 vegetables', any: BL_VEG, qty: 2 }], desc: 'Slowly simmered in dashi.', restore: 20 },
            { id: 'fruitdango', name: 'Fruit Dango', needs: [{ label: '2 fruits', any: BL_FRUIT, qty: 2 }], desc: 'Sweet rice dumplings on a stick.', restore: 14, steps: [{ do: 'pound' }, { do: 'chop' }, { do: 'thread' }, { do: 'grill' }, { do: 'spread', what: ['Honey'] }] },
        ],
        fish: [
            { name: 'Dojo Loach', weight: 34, difficulty: 1, size: 1 },
            { name: 'Crucian Carp', weight: 28, difficulty: 1, size: 2 },
            { name: 'Ayu', weight: 20, difficulty: 2, size: 2 },
            { name: 'Rainbow Trout', weight: 10, difficulty: 2, size: 3 },
            { name: 'Koi', weight: 6, difficulty: 3, size: 5 },
            { name: 'Unagi', weight: 2, difficulty: 3, size: 6 },
        ],
        seeds: [
            { name: 'Wild Herb Seeds', produce: 'Wild Herbs', needs: 1, yield: 2, kind: 'plant', free: true },
            { name: 'Daikon Seeds', produce: 'Daikon', needs: 2, yield: 2, kind: 'food' },
            { name: 'Green Onion Seeds', produce: 'Green Onion', needs: 2, yield: 2, kind: 'food' },
            { name: 'Eggplant Seeds', produce: 'Eggplant', needs: 3, yield: 2, kind: 'food' },
            { name: 'Edamame Seeds', produce: 'Edamame', needs: 2, yield: 3, kind: 'food' },
            { name: 'Sweet Potato Seeds', produce: 'Sweet Potato', needs: 3, yield: 2, kind: 'food' },
            { name: 'Persimmon Seeds', produce: 'Persimmon', needs: 3, yield: 2, kind: 'food' },
            { name: 'Chrysanthemum Seeds', produce: 'Chrysanthemum', needs: 2, yield: 1, kind: 'plant' },
            { name: 'Cherry Blossom Seeds', produce: 'Cherry Blossom', needs: 3, yield: 1, kind: 'plant' },
        ],
    },
    tea: {
        category: 'Tea', music: 'activity_tea_music',
        snacks: ['Dango', 'Mochi', 'Taiyaki', 'Senbei', 'Daifuku', 'Anmitsu', 'Castella', 'Sweet Bean Bun', 'Onigiri', 'Matcha Cake'],
        fallback: ['Sencha', 'Genmaicha', 'Hojicha', 'Mugicha', 'Sobacha', 'Matcha'],
    },
    classChange: { mode: 'both', studyKnowledge: 100, rankGate: null },
    // The credentials the promotion trial hands out, by where the next grade sits on the E to SS ladder.
    exam: { tiers: ['Academy', 'Officer', 'Lieutenant', 'Captain'] },
    terms: {
        examiner: 'Captain', examinerPlural: 'Captains', examinerRule: 'partner',
        exam: 'Promotion trial', examVerb: 'Begin the trial', passed: 'Promoted',
        credential: 'Writ', credentialPlural: 'Writs',
        credentialTiers: ['Academy', 'Officer', 'Lieutenant', 'Captain'],
        classWord: 'Rank', changeClass: 'Change rank', knowledge: 'Spiritual insight', studyPlace: 'the academy library',
        tile: 'kanji', cursedTile: 'hollow mark', gardenPlace: 'the garden', fishingPlace: 'the river',
        tea: 'tea', guest: 'guest',
    },
});

/** Every built-in preset by id. presetFor() repairs each one, so nothing here needs to be perfect. */
export const BUILT_IN_PRESETS = Object.freeze({
    [FIRE_EMBLEM_PRESET.id]: FIRE_EMBLEM_PRESET,
    [BLEACH_PRESET.id]: BLEACH_PRESET,
});
