/**
 * The built-in crafts (fork): a neutral alchemy craft that works in any world, written as data in the craft format
 * (see src/craft/craft-core.js). A world preset can bring its own crafts (its own materials, recipes, words, art and sounds), and
 * the Customize screen can rename things; nothing here is specific to a game. Plain fantasy names.
 *
 * EVERY craft ships a starting kit: its basic materials carry `starter: true` (always on the shelf, free and unlimited), enough to make
 * every level 1 recipe, so a new craft can be tried at once. Better materials come from the pack.
 *
 * Pure data; no imports.
 */


/**
 * Hands-on steps for the crafts (fork): every recipe carries a script of steps for the craft's `mech` stage (the shared step runner,
 * modules/activities/games/mech/runner.js), so a craft is played with the hands, not only with timing taps. Harder recipes have more
 * to do and less room for error. A recipe with its own `steps` keeps them.
 */
export function withSteps(make, set, recipes) {
    return recipes.map(r => (Array.isArray(r.steps) && r.steps.length ? r : { ...r, steps: make(r.level || 1, r), set }));
}

/** Alchemy: stir the cauldron, fill the vial to the line, keep the simmer steady, and seal it. */
export const ALCHEMY_STEPS = (level) => [
    { id: 'stir', mech: 'stir', weight: 2, params: { revs: 5 + level }, art: { vessel: 'saucepan', tool: 'spoon' }, words: { title: 'Stir the cauldron', hint: 'Stir in circles inside the pot. Not too slow, not too fast.', done: 'Smooth and even.', action: 'Stir' } },
    { id: 'fill', mech: 'pour', weight: 1, params: { target: 0.6, tol: Math.max(0.04, 0.08 - 0.01 * level) }, words: { title: 'Fill the vial', hint: 'Tip the flask to pour up to the line, then stop.', hintButton: 'Hold the button to pour; let go at the line.', done: 'Filled to the line.', action: 'Pour (hold)' } },
    { id: 'simmer', mech: 'tune', weight: 2, params: { durationMs: 7000 + 1000 * level, drift: 0.18 + 0.04 * level, band: Math.max(0.07, 0.11 - 0.01 * level), surges: level - 1 }, art: { surface: 'board' }, words: { title: 'Keep it simmering', hint: 'Press and drag: keep the ring on the glowing bubble as it drifts.', hintButton: 'Hold the button to make the ring chase the bubble.', done: 'A steady simmer.', action: 'Hold to chase' } },
    { id: 'seal', mech: 'stamp', weight: 1, params: { rings: 1, markR: 0.09 }, art: { surface: 'board' }, words: { title: 'Seal the vial', hint: 'Tap the cork just as the ring closes on it.', done: 'Sealed tight.', action: 'Seal' } },
];

/** Smithing (after the heat and strike stage): hammer the glowing spots, grind the edge, and quench it. */
export const SMITHING_STEPS = (level) => [
    { id: 'hammer', mech: 'stamp', weight: 3, params: { rings: 2 + level, markR: Math.max(0.065, 0.085 - 0.006 * level) }, art: { surface: 'board' }, words: { title: 'Hammer the glowing spots', hint: 'Tap each glowing spot just as the ring closes on it.', done: 'Well shaped.', action: 'Strike' } },
    { id: 'edge', mech: 'trace', weight: 2, params: { paths: [[[0.18, 0.6], [0.5, 0.5], [0.82, 0.4]]], width: Math.max(0.045, 0.07 - 0.007 * level), ink: false }, art: { surface: 'board' }, words: { title: 'Grind the edge', hint: 'Draw along the edge from its dot, staying on the line.', hintButton: 'Hold the button to run the edge along the stone.', done: 'A keen edge.', action: 'Grind (hold)' } },
    { id: 'quench', mech: 'pour', weight: 1, params: { target: 0.55, tol: 0.07 }, words: { title: 'Fill the quench tub', hint: 'Pour the water up to the line, then stop, so the work cools evenly.', hintButton: 'Hold the button to pour; let go at the line.', done: 'Quenched.', action: 'Pour (hold)' } },
];

export const GENERIC_ALCHEMY = Object.freeze({
    id: 'alchemy',
    label: 'Alchemy',
    icon: 'fa-flask',
    prof: 'alchemy',
    music: 'activity_craft_alchemy_music',
    materialWeight: 0.3,
    properties: [
        { id: 'potency', label: 'Potency', mix: 'sum', max: 24, icon: 'fa-bolt' },
        { id: 'purity', label: 'Purity', mix: 'avg', max: 10, icon: 'fa-droplet' },
        { id: 'volatility', label: 'Volatility', mix: 'max', max: 10, icon: 'fa-fire' },
    ],
    materials: [
        { id: 'meadow-herb', name: 'Meadow Herb', match: ['meadow herb', 'herb', 'herbs'], category: 'Herb', props: { potency: 5, purity: 6, volatility: 2 }, tags: ['herb'], tier: 1, starter: true, shape: '♣', letter: 'M', color: '#6aa84f' },
        { id: 'silver-moss', name: 'Silver Moss', match: ['silver moss', 'moss'], category: 'Herb', props: { potency: 4, purity: 7, volatility: 1 }, tags: ['herb'], tier: 1, starter: true, shape: '◆', letter: 'S', color: '#9fb4c7' },
        { id: 'moon-blossom', name: 'Moon Blossom', match: ['moon blossom', 'blossom'], category: 'Herb', props: { potency: 7, purity: 8, volatility: 2 }, tags: ['herb'], tier: 3, shape: '★', letter: 'B', color: '#b4a7d6' },
        { id: 'fire-pepper', name: 'Fire Pepper', match: ['fire pepper', 'pepper'], category: 'Herb', props: { potency: 6, purity: 3, volatility: 6 }, tags: ['herb', 'spice'], tier: 2, shape: '▲', letter: 'F', color: '#e06666' },
        { id: 'night-berry', name: 'Night Berry', match: ['night berry', 'berry'], category: 'Herb', props: { potency: 8, purity: 3, volatility: 7 }, tags: ['herb'], tier: 2, shape: '●', letter: 'N', color: '#674ea7' },
        { id: 'spring-water', name: 'Spring Water', match: ['spring water', 'water'], category: 'Liquid', props: { potency: 1, purity: 9, volatility: 0 }, tags: ['water', 'liquid'], tier: 1, starter: true, autofill: true, shape: '■', letter: 'W', color: '#4fa3d1' },
        { id: 'rain-water', name: 'Rain Water', match: ['rain water'], category: 'Liquid', props: { potency: 2, purity: 7, volatility: 1 }, tags: ['water', 'liquid'], tier: 1, starter: true, shape: '⬟', letter: 'R', color: '#76a5af' },
        { id: 'honey', name: 'Honey', match: ['honey'], category: 'Liquid', props: { potency: 2, purity: 8, volatility: 0 }, tags: ['liquid', 'sweet'], tier: 2, shape: '♥', letter: 'H', color: '#f1c232' },
    ],
    effects: [
        { prop: 'volatility', stage: 'mech', param: 'drift', per: 0.1, from: 3, label: 'A volatile mix: the simmer will wander.' },
        { prop: 'purity', stage: 'mech', param: 'ease', per: 0.03, from: 5, label: 'A pure mix: every step is a little easier.' },
        { prop: 'potency', stage: 'mech', param: 'ease', per: -0.02, from: 8, label: 'A strong mix: it is harder to keep steady.' },
    ],
    // Prepare the materials (a timing tap each; a partner takes one), then the hands-on steps of the recipe.
    stages: [{ stage: 'prep', weight: 1 }, { stage: 'mech', weight: 4 }],
    terms: { tended: 'the simmer', craftVerb: 'Brew', workplace: 'the workshop', prep: 'Grind', finish: 'Seal' },
    recipes: withSteps(ALCHEMY_STEPS, 'alchemy', [
        {
            id: 'healing-draught', name: 'Healing Draught', level: 1, desc: 'Closes small wounds. Any herb and some water.',
            slots: [{ id: 'base', label: 'a herb', tags: ['herb'] }, { id: 'liquid', label: 'a liquid', tags: ['water'] }, { id: 'extra', label: 'anything extra', optional: true }],
            targets: { potency: { min: 4, ideal: [6, 10], max: 14 }, volatility: { ideal: [0, 3], max: 5 } },
            outputs: { perfect: { name: 'Healing Draught', note: 'excellent quality', qty: 2 }, good: { name: 'Healing Draught', note: 'good quality' }, fair: { name: 'Healing Draught', note: 'weak' }, poor: { name: 'Healing Draught', note: 'barely holds together' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
        {
            id: 'soothing-tonic', name: 'Soothing Tonic', level: 1, desc: 'Calms the nerves. Needs a pure mix.',
            slots: [{ id: 'base', label: 'a herb', tags: ['herb'] }, { id: 'liquid', label: 'a sweet liquid', tags: ['liquid'] }],
            targets: { purity: { min: 5, ideal: [7, 10], max: 10 }, volatility: { ideal: [0, 3], max: 5 } },
            outputs: { perfect: { name: 'Soothing Tonic', note: 'excellent quality', qty: 2 }, good: { name: 'Soothing Tonic', note: 'good quality' }, fair: { name: 'Soothing Tonic', note: 'a little weak' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
        {
            id: 'antidote', name: 'Antidote', level: 2, desc: 'Clears most poisons. Strong and pure.',
            slots: [{ id: 'base', label: 'a herb', tags: ['herb'] }, { id: 'liquid', label: 'a liquid', tags: ['water'] }, { id: 'extra', label: 'a second herb', tags: ['herb'], optional: true }],
            targets: { potency: { min: 7, ideal: [9, 13], max: 17 }, purity: { min: 5, ideal: [6, 10], max: 10 }, volatility: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Antidote', note: 'excellent quality', qty: 2 }, good: { name: 'Antidote', note: 'good quality' }, fair: { name: 'Antidote', note: 'weak' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
        {
            id: 'stamina-tonic', name: 'Stamina Tonic', level: 3, desc: 'A fiery tonic. Strong, and it bites back.',
            slots: [{ id: 'base', label: 'a herb', tags: ['herb'] }, { id: 'spice', label: 'something fiery', tags: ['spice'] }, { id: 'liquid', label: 'a liquid', tags: ['liquid'] }],
            targets: { potency: { min: 9, ideal: [11, 16], max: 20 }, volatility: { ideal: [3, 7], max: 9 } },
            outputs: { perfect: { name: 'Stamina Tonic', note: 'excellent quality', qty: 2 }, good: { name: 'Stamina Tonic', note: 'good quality' }, fair: { name: 'Stamina Tonic', note: 'rough' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
        // Hidden recipes: not on the list until found by experimenting (see src/craft/discovery-core.js).
        {
            id: 'fire-breath-tonic', name: 'Fire Breath Tonic', level: 2, hidden: true, desc: 'A sweet, burning tonic that warms you through.',
            slots: [{ id: 'spice', label: 'something fiery', tags: ['spice'] }, { id: 'sweet', label: 'something sweet', tags: ['sweet'] }],
            targets: { volatility: { min: 3, ideal: [4, 7], max: 9 } },
            outputs: { perfect: { name: 'Fire Breath Tonic', note: 'excellent quality', qty: 2 }, good: { name: 'Fire Breath Tonic', note: 'good quality' }, fair: { name: 'Fire Breath Tonic', note: 'a little flat' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
        {
            id: 'moonlight-elixir', name: 'Moonlight Elixir', level: 3, hidden: true, desc: 'A pale, glowing draught. Two silver herbs and clear water.',
            slots: [{ id: 'blossom', label: 'a night flower', materials: ['moon-blossom'] }, { id: 'moss', label: 'a silver herb', materials: ['silver-moss'] }, { id: 'water', label: 'clear water', tags: ['water'] }],
            targets: { purity: { min: 6, ideal: [7, 10], max: 10 } },
            outputs: { perfect: { name: 'Moonlight Elixir', note: 'glowing softly', qty: 2 }, good: { name: 'Moonlight Elixir', note: 'good quality' }, fair: { name: 'Moonlight Elixir', note: 'dim' }, failed: { name: 'Murky Brew', note: 'a failed brew' } },
        },
    ]),
});

export const GENERIC_SMITHING = Object.freeze({
    id: 'smithing',
    label: 'Smithing',
    icon: 'fa-hammer',
    prof: 'smithing',
    music: 'activity_craft_smithing_music',
    materialWeight: 0.3,
    properties: [
        { id: 'mass', label: 'Mass', mix: 'sum', max: 20, icon: 'fa-weight-hanging' },
        { id: 'hardness', label: 'Hardness', mix: 'avg', max: 10, icon: 'fa-gem' },
        { id: 'brittleness', label: 'Brittleness', mix: 'max', max: 10, icon: 'fa-burst' },
    ],
    materials: [
        { id: 'iron-ingot', name: 'Iron Ingot', match: ['iron ingot', 'iron'], category: 'Metal', props: { mass: 5, hardness: 5, brittleness: 3 }, tags: ['metal'], tier: 1, starter: true, shape: '■', letter: 'I', color: '#9e9e9e' },
        { id: 'copper-ingot', name: 'Copper Ingot', match: ['copper ingot', 'copper'], category: 'Metal', props: { mass: 4, hardness: 3, brittleness: 1 }, tags: ['metal'], tier: 1, starter: true, shape: '●', letter: 'C', color: '#cc7a3a' },
        { id: 'steel-ingot', name: 'Steel Ingot', match: ['steel ingot', 'steel'], category: 'Metal', props: { mass: 5, hardness: 8, brittleness: 4 }, tags: ['metal'], tier: 2, shape: '◆', letter: 'S', color: '#6f8fb0' },
        { id: 'silver-ingot', name: 'Silver Ingot', match: ['silver ingot', 'silver'], category: 'Metal', props: { mass: 4, hardness: 4, brittleness: 2 }, tags: ['metal', 'fine'], tier: 3, shape: '★', letter: 'V', color: '#d9e1ea' },
        { id: 'oak-handle', name: 'Oak Handle', match: ['oak handle', 'handle'], category: 'Part', props: { mass: 2, hardness: 3, brittleness: 0 }, tags: ['handle'], tier: 1, starter: true, shape: '▲', letter: 'H', color: '#8b5a2b' },
        { id: 'leather-grip', name: 'Leather Grip', match: ['leather grip', 'leather'], category: 'Part', props: { mass: 1, hardness: 2, brittleness: 0 }, tags: ['handle', 'binding'], tier: 1, starter: true, shape: '♣', letter: 'L', color: '#a0522d' },
    ],
    effects: [
        { prop: 'brittleness', stage: 'work', param: 'drift', per: 0.1, from: 3, label: 'A brittle metal: the heat will wander.' },
        { prop: 'mass', stage: 'work', param: 'progress', per: 0.05, from: 7, label: 'A heavy piece: more strikes to shape it.' },
        { prop: 'hardness', stage: 'mech', param: 'ease', per: -0.03, from: 5, label: 'A hard metal: the hammering is trickier.' },
    ],
    // Prepare the metal, heat and strike it on the beat, then the hands-on steps: hammer the glowing spots, grind the edge, quench it.
    stages: [{ stage: 'prep', weight: 1 }, { stage: 'work', weight: 2 }, { stage: 'mech', weight: 3 }],
    terms: { worked: 'the metal', craftVerb: 'Forge', workplace: 'the forge', prep: 'Shape', finish: 'Quench' },
    recipes: withSteps(SMITHING_STEPS, 'forge', [
        {
            id: 'starter-dagger', name: 'Starter Dagger', level: 1, desc: 'A plain short blade. Any metal and any handle will do.',
            slots: [{ id: 'metal', label: 'a metal', tags: ['metal'] }, { id: 'grip', label: 'a handle', tags: ['handle'] }],
            targets: { mass: { min: 5, ideal: [6, 9], max: 12 }, brittleness: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Starter Dagger', note: 'finely made', qty: 1 }, good: { name: 'Starter Dagger', note: 'well made' }, fair: { name: 'Starter Dagger', note: 'rough' }, poor: { name: 'Starter Dagger', note: 'barely holds an edge' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
        {
            id: 'horseshoe', name: 'Horseshoe', level: 1, desc: 'Plain and useful. Any metal will do.',
            slots: [{ id: 'metal', label: 'a metal', tags: ['metal'] }],
            targets: { mass: { min: 3, ideal: [4, 7], max: 10 }, brittleness: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Horseshoe', note: 'finely made', qty: 2 }, good: { name: 'Horseshoe', note: 'well made' }, fair: { name: 'Horseshoe', note: 'uneven' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
        {
            id: 'plain-sword', name: 'Plain Sword', level: 2, desc: 'A proper blade. Two lengths of metal and a handle.',
            slots: [{ id: 'metal', label: 'a metal', tags: ['metal'] }, { id: 'metal2', label: 'more metal', tags: ['metal'] }, { id: 'grip', label: 'a handle', tags: ['handle'] }],
            targets: { mass: { min: 9, ideal: [11, 15], max: 19 }, hardness: { min: 3, ideal: [4, 7], max: 10 }, brittleness: { ideal: [0, 4], max: 6 } },
            outputs: { perfect: { name: 'Plain Sword', note: 'finely made', qty: 1 }, good: { name: 'Plain Sword', note: 'well made' }, fair: { name: 'Plain Sword', note: 'rough' }, poor: { name: 'Plain Sword', note: 'chipped' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
        {
            id: 'fine-sword', name: 'Fine Sword', level: 3, desc: 'Hard and keen. It needs a hard metal and a steady hand.',
            slots: [{ id: 'metal', label: 'a hard metal', tags: ['metal'] }, { id: 'metal2', label: 'more metal', tags: ['metal'] }, { id: 'grip', label: 'a handle', tags: ['handle'] }],
            targets: { mass: { min: 10, ideal: [12, 16], max: 20 }, hardness: { min: 5, ideal: [6, 9], max: 10 }, brittleness: { ideal: [0, 5], max: 7 } },
            outputs: { perfect: { name: 'Fine Sword', note: 'finely made', qty: 1 }, good: { name: 'Fine Sword', note: 'well made' }, fair: { name: 'Fine Sword', note: 'rough' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
        // Hidden recipes: not on the list until found by experimenting.
        {
            id: 'copper-bell', name: 'Copper Bell', level: 1, hidden: true, desc: 'A small bell on a leather strap. It rings true.',
            slots: [{ id: 'metal', label: 'a soft metal', materials: ['copper-ingot'] }, { id: 'strap', label: 'a strap', materials: ['leather-grip'] }],
            targets: { brittleness: { ideal: [0, 2], max: 3 } },
            outputs: { perfect: { name: 'Copper Bell', note: 'rings clear', qty: 1 }, good: { name: 'Copper Bell', note: 'well made' }, fair: { name: 'Copper Bell', note: 'a dull ring' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
        {
            id: 'silver-charm', name: 'Silver Charm', level: 3, hidden: true, desc: 'A fine charm of silver bound with copper.',
            slots: [{ id: 'silver', label: 'a fine metal', materials: ['silver-ingot'] }, { id: 'copper', label: 'a soft metal', materials: ['copper-ingot'] }],
            targets: { brittleness: { ideal: [0, 2], max: 4 } },
            outputs: { perfect: { name: 'Silver Charm', note: 'finely made', qty: 1 }, good: { name: 'Silver Charm', note: 'well made' }, fair: { name: 'Silver Charm', note: 'a little rough' }, failed: { name: 'Scrap Metal', note: 'ruined in the forge' } },
        },
    ]),
});

/** Every built-in craft by id. */
export const GENERIC_CRAFTS = Object.freeze({ [GENERIC_ALCHEMY.id]: GENERIC_ALCHEMY, [GENERIC_SMITHING.id]: GENERIC_SMITHING });
