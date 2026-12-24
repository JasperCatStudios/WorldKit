/**
 * The skill drills of each world (fork): every skill of a built-in combat type has one that suits it, and an exam in a skill is made
 * of its own drills. Data only. `prof` is the skill it is for, `profs` others it also trains, `mechanic` its usual move, and
 * `moves` the moves that fit it, which the exam goes through (a sword is never tested by shooting).
 */
const drill = (id, label, mechanic, moves, prof, profs, blurb, terms, more = {}) => Object.freeze({ id, label, mechanic, moves: [mechanic, ...moves], prof, profs, blurb, terms, rounds: 10, ...more });
/** The words; `hit` is what is done to a mark that pops up, and `icon` how that mark looks (a Font Awesome name). */
const t = (mark, action, place, hit = '', icon = '') => ({ mark, action, place, ...(hit ? { hit } : {}), ...(icon ? { icon } : {}) });
const set = (...list) => Object.freeze(Object.fromEntries(list.map(d => [d.id, d])));

/** The drills whose last rounds are a spar. In every other one (healing, riding, the kitchen, a shooting range) the partner works beside the player. */
const SPARS = new Set(['sword', 'lance', 'axe', 'brawling', 'heavyarmor', 'zanjutsu', 'hakuda', 'guard', 'reinforce', 'handtohand', 'close']);
export const isSpar = (drill) => SPARS.has(drill?.id);

export const WORLD_DRILLS = Object.freeze({
    fe: set(
        drill('sword', 'Sword Drill', 'swipe', ['beat', 'target'], 'sword', [], 'Cut the way the arrow points, just as the ring closes.', t('practice post', 'Cut', 'the training grounds'), { sound: 'sword_slash', speed: 1.05 }),
        drill('lance', 'Lance Drill', 'target', ['swipe', 'track'], 'lance', [], 'Thrust through the ring as it swings past.', t('ring', 'Thrust', 'the training grounds'), { sound: 'activity_lance_thrust', wobble: 0.35, ring: 0.95 }),
        drill('axe', 'Axe Drill', 'beat', ['target', 'swipe'], 'axe', [], 'Heavy chops in rhythm: the right post on the beat.', t('post', 'Chop', 'the training grounds'), { sound: 'activity_axe_swing', speed: 0.9 }),
        drill('bow', 'Bow Drill', 'track', ['popup', 'target'], 'bow', [], 'Targets run and swing past. Loose before they are gone.', t('target', 'Loose', 'the archery range'), { rounds: 12, wobble: 0.6 }),
        drill('brawling', 'Pad Work', 'popup', ['beat', 'swipe'], 'brawling', [], 'Your partner shows the pads. Hit each one while it is up.', t('pad', 'Punch', 'the training grounds', 'Punch', 'fa-hand-fist'), { sound: 'activity_punch_combo', speed: 1.1 }),
        drill('reason', 'Black Magic Drill', 'sigil', ['target', 'track'], 'reason', [], 'Draw the circle in order before the spell fizzles.', t('magic circle', 'Cast', 'the training grounds'), { sound: 'magic_cast', rounds: 7 }),
        drill('faith', 'Triage', 'popup', ['sigil', 'target'], 'faith', [], 'The wounded come in. Reach each one before it is too late.', t('patient', 'Heal', 'the infirmary', 'Heal', 'fa-user-injured'), { sound: 'magic_cast' }),
        drill('authority', 'Battle Orders', 'sigil', ['popup', 'beat'], 'authority', [], 'Draw the formation on the field map in the right order.', t('formation', 'Order', 'the knights\' hall', 'Order', 'fa-flag'), { rounds: 7 }),
        drill('riding', 'Riding Course', 'beat', ['target', 'swipe'], 'riding', [], 'Keep the gait and take each fence on the beat.', t('fence', 'Jump', 'the stables'), { speed: 1.05, wobble: 0.3 }),
        drill('flying', 'Flying Manoeuvres', 'swipe', ['beat', 'track'], 'flying', [], 'Bank the way the arrow points as the gust arrives.', t('gust', 'Bank', 'the sky over the monastery'), { speed: 1.1 }),
        drill('heavyarmor', 'Shield Wall', 'swipe', ['beat', 'target'], 'heavyArmor', [], 'Turn the shield to where the blow comes from.', t('blow', 'Block', 'the training grounds'), { speed: 0.9, ring: 0.9 }),
        drill('smithing', 'Hammer Practice', 'target', ['beat'], 'smithing', [], 'Strike while the metal is under the hammer.', t('glowing bar', 'Strike', 'the smithy'), { speed: 0.9 }),
        drill('alchemy', 'Careful Measures', 'target', ['sigil', 'popup'], 'alchemy', [], 'Stop each pour at the line.', t('measure', 'Stop', 'the greenhouse', 'Catch', 'fa-flask'), { speed: 0.9, ring: 0.9 }),
        drill('cooking', 'Kitchen Rush', 'popup', ['beat', 'target'], 'cooking', [], 'Take every pan off the fire before it burns.', t('pan', 'Take', 'the kitchen', 'Take', 'fa-fire-burner')),
    ),
    bleach: set(
        drill('zanjutsu', 'Sword Practice', 'swipe', ['beat', 'target'], 'zanjutsu', [], 'Strike the way the arrow on the post points, just as the ring closes.', t('practice post', 'Strike', 'the dojo'), { rounds: 8, wobble: 0.25, speed: 1.05, ring: 0.95, sound: 'sword_slash' }),
        drill('kido', 'Kidō Practice', 'sigil', ['target', 'track'], 'kido', ['bakudo', 'gintou', 'reishi_manipulation', 'reiatsu_manipulation', 'calligraphy'], 'Trace the incantation through its points in order before the spell fizzles.', t('incantation', 'Release', 'the training grounds'), { rounds: 6, sound: 'magic_cast' }),
        drill('hoho', 'Flash Step Drill', 'beat', ['swipe', 'popup'], 'hoho', ['sonido', 'hirenkyaku', 'mod_speed'], 'Step into the right lane on the beat as each mark reaches the line.', t('step', 'Step', 'the training grounds', 'Reach', 'fa-shoe-prints'), { rounds: 12, wobble: 0.6, speed: 1.1, ring: 0.85, sound: 'flash_step' }),
        drill('hakuda', 'Hakuda Pads', 'popup', ['beat', 'swipe'], 'hakuda', ['hand_to_hand', 'mod_strength', 'combat_instinct', 'combat_adaptation'], 'Your partner shows the pads. Hit each one while it is up.', t('pad', 'Strike', 'the dojo', 'Strike', 'fa-hand-fist'), { sound: 'activity_punch_combo', speed: 1.1 }),
        drill('guard', 'Iron Guard', 'swipe', ['beat', 'target'], 'hierro', ['durability', 'defensive_resilience', 'barrier_generation'], 'Turn your guard to where the blow comes from.', t('blow', 'Guard', 'the training grounds'), { speed: 0.95 }),
        drill('healing', 'Relief Station', 'popup', ['sigil', 'target'], 'healing_kido', ['healing_restoration'], 'The wounded come in. Reach each one before it is too late.', t('patient', 'Heal', 'the relief station', 'Heal', 'fa-user-injured'), { sound: 'magic_cast' }),
        drill('cero', 'Cero Practice', 'target', ['track', 'popup'], 'cero', ['bala'], 'Gather the light and let go when it is full.', t('charge', 'Release', 'the sands'), { sound: 'magic_cast' }),
        drill('spiritbow', 'Spirit Bow Drill', 'track', ['popup', 'target'], 'archery', ['aim_precision'], 'Targets run and swing past. Loose before they are gone.', t('target', 'Loose', 'the range'), { rounds: 12, wobble: 0.6 }),
        drill('sensing', 'Sensing Practice', 'popup', ['sigil', 'track'], 'sensory', ['pesquisa', 'spiritual_awareness', 'reiryoku_sensitivity', 'spiritual_projection', 'strategic_analysis'], 'Find each presence before it hides again.', t('presence', 'Point', 'the training grounds', 'Find', 'fa-ghost')),
        drill('fullbring', 'Resonance Practice', 'target', ['sigil', 'beat'], 'fullbring_control', ['object_resonance'], 'Pull as the soul of the thing answers.', t('resonance', 'Pull', 'the hideout')),
        drill('handwork', 'Steady Hands', 'target', ['sigil', 'popup'], 'sewing', ['gadgetry', 'cooking'], 'Small careful work: stop exactly at the mark.', t('stitch', 'Stop', 'the workshop', 'Set', 'fa-thumbtack'), { speed: 0.9, ring: 0.9 }),
    ),
    bc: set(
        drill('manacontrol', 'Mana Control', 'target', ['sigil', 'track'], 'mana_control', [], 'Hold the mana, and let go inside the ring.', t('mana', 'Release', 'the training yard'), { sound: 'magic_cast' }),
        drill('manasense', 'Mana Sensing', 'popup', ['track', 'beat'], 'mana_sensory', [], 'Feel each spark of mana before it fades.', t('spark', 'Point', 'the training yard', 'Catch', 'fa-star')),
        drill('reinforce', 'Mana Skin', 'swipe', ['beat', 'target'], 'reinforcement', [], 'Bring the mana to where the blow lands.', t('blow', 'Guard', 'the training yard')),
        drill('creation', 'Spell Shaping', 'sigil', ['target', 'popup'], 'creation', [], 'Draw the shape in order before it falls apart.', t('shape', 'Create', 'the training yard', 'Finish', 'fa-gem'), { rounds: 7, sound: 'magic_cast' }),
        drill('handtohand', 'Pad Work', 'popup', ['beat', 'swipe'], 'hand_to_hand', [], 'Your partner shows the pads. Hit each one while it is up.', t('pad', 'Punch', 'the training yard', 'Punch', 'fa-hand-fist'), { sound: 'activity_punch_combo', speed: 1.1 }),
        drill('squadorders', 'Squad Tactics', 'sigil', ['popup', 'beat'], 'teamwork', [], 'Put everybody in place, in the right order.', t('position', 'Order', 'the squad base', 'Fill', 'fa-flag'), { rounds: 7 }),
        drill('broom', 'Broom Manoeuvres', 'swipe', ['beat', 'track'], 'broom', [], 'Lean the way the arrow points as the gust arrives.', t('gust', 'Lean', 'the sky over the base'), { speed: 1.1 }),
        drill('riding', 'Riding Course', 'beat', ['target', 'swipe'], 'riding', [], 'Keep the gait and take each fence on the beat.', t('fence', 'Jump', 'the meadow'), { wobble: 0.3 }),
    ),
    aot: set(
        drill('odm', 'Anchor Practice', 'beat', ['swipe', 'popup'], 'odm', [], 'Fire the hooks on the beat, left, middle and right.', t('anchor', 'Hook', 'the training forest', 'Hook', 'fa-anchor'), { speed: 1.1 }),
        drill('blades', 'Nape Cuts', 'swipe', ['target', 'track'], 'blades', [], 'Cut along the arrow just as the nape is open.', t('nape', 'Cut', 'the training forest'), { sound: 'sword_slash', speed: 1.05 }),
        drill('guns', 'Rifle Drill', 'track', ['popup', 'target'], 'guns', [], 'Wooden Titans swing out and back. Fire before they are gone.', t('target', 'Fire', 'the rifle range'), { rounds: 12, wobble: 0.6 }),
        drill('mounted', 'Mounted Drill', 'beat', ['target', 'swipe'], 'mounted', [], 'Keep the gait and take each fence on the beat.', t('fence', 'Jump', 'the drill field'), { wobble: 0.3 }),
        drill('close', 'Takedowns', 'swipe', ['popup', 'beat'], 'close', [], 'Turn their weight the way the arrow points.', t('hold', 'Throw', 'the drill field', 'Break', 'fa-hand-back-fist'), { sound: 'activity_punch_combo' }),
        drill('tactics', 'Formation Signals', 'sigil', ['popup', 'beat'], 'tactics', [], 'Pass the signal down the line in the right order.', t('signal', 'Fire', 'the drill field', 'Answer', 'fa-flag'), { rounds: 7 }),
        drill('support', 'Triage', 'popup', ['target', 'sigil'], 'support', [], 'The wounded come in. Reach each one before it is too late.', t('patient', 'Treat', 'the field station', 'Treat', 'fa-user-injured')),
    ),
});
