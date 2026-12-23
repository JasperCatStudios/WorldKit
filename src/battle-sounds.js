/**
 * What the battle map plays when it has no sound folder of its own: for each moment, the sounds of the Content Kit that
 * suit it, and how long to let them run (many are longer than a turn, so they fade out). Pure data: no browser here.
 * The names left are the ones the map asks for (combat-map-core.js, hitNames); a "crit" of an element is louder and longer.
 */
const S = (sounds, ms = 1500) => Object.freeze({ sounds: Object.freeze(sounds.split(' ')), ms });

export const BATTLE_SOUNDS = Object.freeze({
    // swinging, shooting, casting
    'swing': S('sword_swing sword_slash sword_slash_2', 900), 'fists swing': S('cloth_fast_movement', 700), 'beast swing': S('wolf_growl', 1000),
    'bow swing': S('bow_draw_fire bow_shot', 1100), 'gun swing': S('pistol_shot pistol_shot_02 pistol_shot_03 pistol_shot_04', 1000),
    'revolver swing': S('revolver_shot revolver_shot_02 revolver_shot_03 revolver_shot_04', 1100), 'rifle swing': S('lever_action_rifle musket_shot', 1400), 'musket swing': S('musket_shot', 1500),
    'sniper swing': S('sniper_rifle_shot sniper_rifle_shot_02 sniper_rifle_shot_03 sniper_rifle_shot_04', 1700), 'shotgun swing': S('shotgun_blast_pump shotgun_blast_pump_02 shotgun_blast_pump_03 shotgun_blast_pump_04', 1600),
    'machine gun swing': S('assault_rifle_burst assault_rifle_burst_02 assault_rifle_burst_03 submachine_gun', 1300), 'silenced swing': S('silenced_pistol silenced_pistol_02 silenced_pistol_03 silenced_pistol_04', 800),
    'tome swing': S('magic_cast', 1000), 'staff swing': S('magic_cast', 1000),
    'whip swing': S('chains_rattling', 1000), 'breath swing': S('dragon_roar', 1400), 'crit': S('critical_hit', 1500),
    // landing, by element
    'fire': S('fire_magic magic_fire'), 'fire crit': S('grenade_explosion explosion', 2200),
    'thunder': S('thunder_magic magic_lightning'), 'thunder crit': S('lightning_strike thunder_crack', 2200),
    'ice': S('magic_ice ice_blade_freeze'), 'ice crit': S('ice_blade_freeze', 2200),
    'water': S('splash ocean_wave_crash'), 'water crit': S('ocean_wave_crash', 2400),
    'wind': S('wind_magic magic_wind'), 'wind crit': S('wind_gust', 2200),
    'earth': S('rubble_impact'), 'earth crit': S('rubble_impact', 2400),
    'plant': S('branch_snap', 1000), 'plant crit': S('tree_falling', 2400),
    'light': S('kido_spell_cast energy_blast'), 'light crit': S('energy_blast_fire', 2000),
    'dark': S('dark_magic magic_dark'), 'dark crit': S('spiritual_pressure_crushing', 2200),
    'anti': S('energy_slash_wave'), 'anti crit': S('final_release_explosion', 2400),
    'space': S('dimension_rip warp_teleport'), 'illusion': S('soul_butterfly sting_soft'), 'blood': S('knife_stab', 900), 'poison': S('flesh_mutation'),
    'magic': S('energy_blast kido_spell_cast'),
    // landing, by weapon
    'slash': S('blade_hit blade_hit_2 sword_clash sword_clash_2 sword_clash_02 sword_clash_03 sword_clash_04', 900), 'pierce': S('arrow_hit lance_thrust', 900), 'blow': S('punch_hit punch', 900), 'axe': S('battle_axe_hit', 1000),
    'gun': S('bullet_ricochet arrow_hit', 700),
    // giants
    'titan swing': S('giant_monster_roar', 1500), 'titan': S('rubble_impact', 1300), 'titan crit': S('rubble_impact', 2400), 'titan bite': S('zombie_eating', 1500), 'seized': S('zombie_attack', 1400),
    'titan release': S('lightning_strike thunder_crack', 3000), 'titan step': S('tyrant_footsteps', 1200), 'titan down': S('tree_falling rubble_impact', 2600), 'odm step': S('falling_whoosh falling_whoosh_02 falling_whoosh_03', 900),
    'body cut': S('blade_hit_2 knife_stab', 900), 'weak open': S('critical_hit', 1500), 'weak struck': S('sword_slash_2', 1300), 'steam': S('campfire_extinguish food_sizzling', 1200),
    // arts of the Bleach world
    'cero': S('energy_blast_fire', 1900), 'bala': S('energy_blast_fire', 1000), 'getsuga': S('energy_slash_wave', 1800), 'kido': S('kido_spell_cast', 1600),
    'bankai': S('final_release_explosion', 3000), 'release': S('blade_release_transform', 2200),
    // what happens to somebody
    'heal': S('healing_staff magic_heal', 1700), 'ward': S('barrier', 1200), 'defend': S('sword_on_shield shield_block', 900), 'block': S('shield_block sword_on_shield', 900),
    'miss': S('cloth_fast_movement', 600), 'dodge': S('flash_step', 700), 'bound': S('chains_rattling', 1400), 'stun': S('sting_tension', 1400), 'smoke': S('campfire_extinguish', 1400),
    'low health': S('heartbeat_fast heartbeat', 2400), 'down': S('body_fall', 1200), 'rally': S('battle_cry', 1700), 'dance': S('bell_small', 1500),
    // the fight itself
    'start': S('war_horn horn_call', 2600), 'phase player': S('sting_soft', 1100), 'phase foe': S('drum_roll', 1300), 'victory': S('crowd_cheer crowd_cheering', 2800), 'defeat': S('bell_toll', 2400),
    'step': S('footsteps_grass', 800),
});

/** The sounds that suit the first of these names that has any, as { sounds, ms }, or null. `has` says which sounds there are. */
export function battleSound(names, has = () => true) {
    for (const n of names || []) {
        const row = Object.hasOwn(BATTLE_SOUNDS, String(n).toLowerCase()) ? BATTLE_SOUNDS[String(n).toLowerCase()] : null;
        const sounds = row ? row.sounds.filter(has) : [];
        if (sounds.length) return { sounds, ms: row.ms };
    }
    return null;
}
