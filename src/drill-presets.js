/**
 * The skill drills of each world (fork): every skill of a built-in combat type has one that suits it, and an exam in a skill is made
 * of its own drills. Data only. `prof` is the skill it is for, `profs` others it also trains. A drill is one of three things:
 *   game     a drill game of src/drill-games (`examGame` when the exam has another one)
 *   range    a weapon of the Archery Range
 *   mechanic its usual move, and `moves` the moves that fit it, which the exam goes through (riding is never tested by shooting)
 * `extra`: beside the skills, never in an exam (a Crest, a devil). `everyone`: open to those without the skill, too.
 */
const drill = (id, label, mechanic, moves, prof, profs, blurb, terms, more = {}) => Object.freeze({ id, label, mechanic, moves: [mechanic, ...moves], prof, profs, blurb, terms, rounds: 10, ...more });
/** The words; `hit` is what is done to a mark that pops up, and `icon` how that mark looks (a Font Awesome name). */
const t = (mark, action, place, hit = '', icon = '') => ({ mark, action, place, ...(hit ? { hit } : {}), ...(icon ? { icon } : {}) });
/** A drill that is a game of its own. */
const game = (id, label, which, prof, profs, blurb, place, more = {}) => Object.freeze({ id, label, game: which, prof, profs, blurb, terms: t('mark', 'Begin', place), rounds: 10, ...more });
const set = (...list) => Object.freeze(Object.fromEntries(list.map(d => [d.id, d])));

/** The drills of moves whose last rounds are a spar. In every other one (healing, riding, the kitchen, a shooting range) the partner works beside the player. */
const SPARS = new Set(['close']);
export const isSpar = (drill) => SPARS.has(drill?.id);

export const WORLD_DRILLS = Object.freeze({
    fe: set(
        game('sword', 'Sword Drill', 'sword', 'sword', [], 'A mock battle: slash with the blue of the blade, and parry.', 'the training grounds'),
        game('lance', 'Lance Kata', 'kata', 'lance', [], 'Step by step after your teacher, and a clean thrust at the end.', 'the training grounds', { examGame: 'dance' }),
        game('axe', 'Axe Drill', 'axe', 'axe', [], 'Lift it all the way, and bring the blue blade down on the crowd.', 'the training grounds'),
        game('bow', 'Bow Drill', '', 'bow', [], 'Ten shots at the Archery Range, with wind and targets that move.', 'the archery range', { range: 'longbow' }),
        game('brawling', 'Pad Work', 'brawling', 'brawling', [], 'Left, right, left: hit the pad that lights up, and slip the swings.', 'the training grounds'),
        game('reason', 'Rune Links', 'reason', 'reason', [], 'Link matching runes to cast black magic at what is coming.', 'the training grounds'),
        game('faith', 'Infirmary Duty', 'faith', 'faith', [], 'Match the ailments to clear them away, patient by patient.', 'the infirmary'),
        game('authority', 'Battle Orders', 'authority', 'authority', [], 'Gather a battalion under your banner and lead the charge.', 'the training field'),
        drill('riding', 'Riding Course', 'beat', ['swipe'], 'riding', [], 'Keep the gait and take each fence on the beat.', t('fence', 'Jump', 'the stables'), { speed: 1.05, wobble: 0.3 }),
        drill('flying', 'Flying Manoeuvres', 'swipe', ['beat', 'track'], 'flying', [], 'Bank the way the arrow points as the gust arrives.', t('gust', 'Bank', 'the sky over the monastery'), { speed: 1.1 }),
        game('heavyarmor', 'Shield Wall', 'armor', 'heavyArmor', [], 'March to the gate in full plate, through arrows, charges and fire.', 'the training grounds'),
        drill('smithing', 'Hammer Practice', 'beat', [], 'smithing', [], 'Hammer blows in rhythm: the right spot on the beat.', t('glowing bar', 'Strike', 'the smithy'), { speed: 0.9 }),
        drill('alchemy', 'Careful Measures', 'popup', ['sigil'], 'alchemy', [], 'Catch every flask before it boils over.', t('measure', 'Stop', 'the greenhouse', 'Catch', 'fa-flask'), { speed: 0.9, ring: 0.9 }),
        drill('cooking', 'Kitchen Rush', 'popup', ['beat'], 'cooking', [], 'Take every pan off the fire before it burns.', t('pan', 'Take', 'the kitchen', 'Take', 'fa-fire-burner')),
        game('relic', 'Crest Mastery', 'relic', '', ['sword', 'lance', 'axe', 'bow', 'brawling'], 'Trace your Crest until your Hero\'s Relic answers.', 'the Holy Tomb', { extra: true }),
    ),
    bleach: set(
        game('zanjutsu', 'Zanjutsu Practice', 'zanjutsu', 'zanjutsu', [], 'Slash with the blue of the blade, and let their claws slide off it.', 'the dojo'),
        game('kido', 'Kidō Practice', 'kido', 'kido', ['bakudo', 'gintou', 'reishi_manipulation', 'reiatsu_manipulation', 'calligraphy'], 'Bind them with Bakudō, chant, and let the Hadō go.', 'the training grounds'),
        drill('hoho', 'Flash Step Drill', 'beat', ['swipe', 'popup'], 'hoho', ['sonido', 'hirenkyaku', 'mod_speed'], 'Step into the right lane on the beat as each mark reaches the line.', t('step', 'Step', 'the training grounds', 'Reach', 'fa-shoe-prints'), { rounds: 12, wobble: 0.6, speed: 1.1, ring: 0.85, sound: 'flash_step' }),
        game('hakuda', 'Hakuda Pads', 'hakuda', 'hakuda', ['hand_to_hand', 'mod_strength', 'combat_instinct', 'combat_adaptation'], 'Left, right, left: hit the pad that lights up, and slip the swings.', 'the dojo'),
        game('guard', 'Iron Guard', 'guard', 'hierro', ['durability', 'defensive_resilience', 'barrier_generation', 'reiatsu_manipulation'], 'Bring your spirit energy to where the blow will land.', 'the training grounds', { everyone: true }),
        game('healing', 'Relief Station', 'healing', 'healing_kido', ['healing_restoration'], 'Match the ailments to clear them away, patient by patient.', 'the relief station'),
        game('cero', 'Cero Practice', 'cero', 'cero', ['bala'], 'Hold the beam and sweep it across the whole pack.', 'the sands'),
        game('spiritbow', 'Spirit Bow Drill', '', 'archery', ['aim_precision'], 'Ten arrows of light at the Archery Range.', 'the range', { range: 'spirit' }),
        game('sensing', 'Sensing Practice', 'sensing', 'sensory', ['pesquisa', 'spiritual_awareness', 'reiryoku_sensitivity', 'spiritual_projection', 'strategic_analysis'], 'Lights out: a pulse shows who is near, for a moment.', 'the training grounds'),
        game('fullbring', 'Resonance Practice', 'fullbring', 'fullbring_control', ['object_resonance'], 'Wake the soul of a thing, swing it, throw it.', 'the hideout'),
        drill('handwork', 'Steady Hands', 'sigil', ['popup'], 'sewing', ['gadgetry', 'cooking'], 'Small careful work: follow the line from point to point.', t('stitch', 'Stop', 'the workshop', 'Set', 'fa-thumbtack'), { speed: 0.9, ring: 0.9 }),
    ),
    bc: set(
        game('manacontrol', 'Mana Control', 'control', 'mana_control', [], 'Lead a thin, steady flow of mana through the wild.', 'the training yard'),
        game('manasense', 'Mana Sensing', 'sense', 'mana_sensory', [], 'Blindfolded: a pulse shows whose mana is near.', 'the training yard'),
        game('reinforce', 'Mana Skin', 'skin', 'reinforcement', [], 'Bring your mana skin to where the blow will land.', 'the training yard'),
        game('creation', 'Spell Shaping', 'shaping', 'creation', [], 'Draw what the moment needs in one line.', 'the training yard'),
        game('handtohand', 'Pad Work', 'brawling', 'hand_to_hand', [], 'Left, right, left: hit the pad that lights up, and slip the swings.', 'the training yard'),
        game('squadorders', 'Squad Tactics', 'squad', 'teamwork', [], 'The right squad mate in each lane, before the enemies arrive.', 'the squad base'),
        drill('broom', 'Broom Manoeuvres', 'swipe', ['beat', 'track'], 'broom', [], 'Lean the way the arrow points as the gust arrives.', t('gust', 'Lean', 'the sky over the base'), { speed: 1.1 }),
        game('riding', 'Riding Course', 'riding', 'riding', [], 'Fences, logs and streams: time every leap.', 'the meadow'),
        game('devil', 'Devil Training', 'training', '', ['hand_to_hand', 'reinforcement', 'teamwork'], 'Fight as one with your devil, all the way to the Devil Union.', 'the training hall', { extra: true }),
    ),
    aot: set(
        drill('odm', 'Anchor Practice', 'beat', ['swipe', 'popup'], 'odm', [], 'Fire the hooks on the beat, left, middle and right.', t('anchor', 'Hook', 'the training forest', 'Hook', 'fa-anchor'), { speed: 1.1 }),
        drill('blades', 'Nape Cuts', 'swipe', ['track'], 'blades', [], 'Cut along the arrow just as the nape is open.', t('nape', 'Cut', 'the training forest'), { sound: 'sword_slash', speed: 1.05 }),
        drill('guns', 'Rifle Drill', 'track', ['popup'], 'guns', [], 'Wooden Titans swing out and back. Fire before they are gone.', t('target', 'Fire', 'the rifle range'), { rounds: 12, wobble: 0.6 }),
        drill('mounted', 'Mounted Drill', 'beat', ['swipe'], 'mounted', [], 'Keep the gait and take each fence on the beat.', t('fence', 'Jump', 'the drill field'), { wobble: 0.3 }),
        drill('close', 'Takedowns', 'swipe', ['popup', 'beat'], 'close', [], 'Turn their weight the way the arrow points.', t('hold', 'Throw', 'the drill field', 'Break', 'fa-hand-back-fist'), { sound: 'activity_punch_combo' }),
        drill('tactics', 'Formation Signals', 'sigil', ['popup', 'beat'], 'tactics', [], 'Pass the signal down the line in the right order.', t('signal', 'Fire', 'the drill field', 'Answer', 'fa-flag'), { rounds: 7 }),
        drill('support', 'Triage', 'popup', ['sigil'], 'support', [], 'The wounded come in. Reach each one before it is too late.', t('patient', 'Treat', 'the field station', 'Treat', 'fa-user-injured')),
    ),
});
