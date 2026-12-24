import { MOV_STAT } from './combat-mov.js';
import { ROLE_SCHEMA_VERSION } from './combat-roles.js';
import { FE_ABILITIES, FE_SHARED } from './combat-abilities-fe.js';
import { BLEACH_ABILITIES, BLEACH_SHARED } from './combat-abilities-bleach.js';
import { FE_GEAR } from './combat-gear-fe.js';
import { FE_CLASSES } from './combat-classes-fe.js';
import { BLEACH_GEAR } from './combat-gear-bleach.js';
import { BC_ABILITIES } from './combat-abilities-bc.js';
import { BC_GEAR } from './combat-gear-bc.js';
import { AOT_ABILITIES, AOT_SHARED } from './combat-abilities-aot.js';
import { AOT_GEAR } from './combat-gear-aot.js';
import { BC_ELEMENTS, BC_AFFINITY_OPTIONS, BC_GRADES } from './combat-elements-bc.js';

/**
 * The combat world types that ship with the extension (fork).
 *
 * Data, not code: the engine reads roles, and these say which stat fills each one. Duplicate
 * one to make your own. Frozen, so nothing can edit a built-in by accident.
 *
 * The Bleach numbers are original, in the proportions of the series, and are not quoted from
 * any databook. The Fire Emblem ranks and the weapon triangle follow the series.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        for (const v of Object.values(obj)) deepFreeze(v);
    }
    return obj;
}

/* ------------------------------------------------------------------ Fire Emblem */

const FE = {
    format: 'worldkit-combat-type',
    version: 2,
    roleSchema: ROLE_SCHEMA_VERSION,
    id: 'fe',
    name: 'Fire Emblem',
    builtin: true,
    dataKey: 'fe',
    description: 'Weapon ranks E- to S+, the weapon triangle, d20 bands. Stats on 0 to 100.',
    stats: [
        { id: 'hp', label: 'Hit Points', abbr: 'HP', scale: { min: 0, max: 100 }, default: 30, aliases: ['HP'] },
        { id: 'str', label: 'Strength', abbr: 'STR', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'mag', label: 'Magic', abbr: 'MAG', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'dex', label: 'Dexterity', abbr: 'DEX', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'spd', label: 'Speed', abbr: 'SPD', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'ini', label: 'Initiative', abbr: 'INI', scale: { min: 0, max: 100 }, default: 20, defaultFrom: 'spd', aliases: ['Initiative'] },
        { id: 'lck', label: 'Luck', abbr: 'LCK', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'def', label: 'Defence', abbr: 'DEF', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'res', label: 'Resistance', abbr: 'RES', scale: { min: 0, max: 100 }, default: 20 },
        { id: 'cha', label: 'Charm', abbr: 'CHA', scale: { min: 0, max: 100 }, default: 20 },
        MOV_STAT,
    ],
    meta: [
        { id: 'class', label: 'Class', type: 'choice', options: FE_CLASSES, aliases: ['Class'] },
        { id: 'level', label: 'Level', type: 'number', min: 1, max: 40, default: 1, aliases: ['Level'] },
    ],
    modifier: { type: 'linear', center: 50, per: 10 },
    channels: [{ id: 'physical', label: 'Physical' }, { id: 'magic', label: 'Magic' }],
    roles: {
        attack: { physical: 'stat.str', magic: 'stat.mag' },
        defense: { physical: 'stat.def', magic: 'stat.res' },
        speed: 'stat.spd',
        initiative: 'stat.ini',
        accuracy: 'stat.dex',
        evasion: 'stat.spd + stat.lck/2',
        luck: 'stat.lck',
        presence: 'stat.cha',
        level: 'meta.level',
        class: 'meta.class',
    },
    pools: [
        { role: 'health', label: 'HP', abbr: 'HP', max: 'stat.hp', color: '#c0392b' },
        { role: 'guard', label: 'Energy', abbr: 'EN', max: '20 + stat.hp/5', color: '#2e86c1' },
    ],
    ladders: {
        rank: {
            rungs: ['E-', 'E', 'E+', 'D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+', 'S', 'S+'],
            zeroAt: 'E',
            bonusPerRung: 1,
        },
    },
    proficiencies: [
        { id: 'sword', label: 'Sword', ladder: 'rank', roles: ['weapon'], channel: 'physical', tags: ['melee', 'red'] },
        { id: 'lance', label: 'Lance', ladder: 'rank', roles: ['weapon'], channel: 'physical', tags: ['melee', 'blue'] },
        { id: 'axe', label: 'Axe', ladder: 'rank', roles: ['weapon'], channel: 'physical', tags: ['melee', 'green'] },
        { id: 'bow', label: 'Bow', ladder: 'rank', roles: ['weapon'], channel: 'physical', tags: ['ranged', 'bow'] },
        { id: 'brawling', label: 'Brawling', ladder: 'rank', roles: ['weapon'], channel: 'physical', tags: ['melee'] },
        { id: 'reason', label: 'Reason', ladder: 'rank', roles: ['magic'], channel: 'magic', tags: ['ranged', 'tome'] },
        { id: 'faith', label: 'Faith', ladder: 'rank', roles: ['magic', 'heal'], channel: 'magic', tags: ['tome'] },
        { id: 'authority', label: 'Authority', ladder: 'rank', roles: ['support'], channel: 'physical', rollRole: 'presence' },
        { id: 'riding', label: 'Riding', ladder: 'rank', roles: ['passive', 'movement'], grantsTag: { tag: 'mounted', from: 'C' } },
        { id: 'flying', label: 'Flying', ladder: 'rank', roles: ['passive', 'movement'], grantsTag: { tag: 'flying', from: 'C' } },
        { id: 'heavyArmor', label: 'Heavy Armor', ladder: 'rank', roles: ['passive', 'defense'], grantsTag: { tag: 'armored', from: 'C' } },
        // Crafting skills (no part in a fight): they rise by making things in the Crafting tab of the Activities hub.
        { id: 'alchemy', label: 'Alchemy', ladder: 'rank', roles: ['crafting'] },
        { id: 'smithing', label: 'Smithing', ladder: 'rank', roles: ['crafting'] },
        { id: 'cooking', label: 'Cooking', ladder: 'rank', roles: ['crafting'] },
    ],
    skillCards: null,
    /* The weapon triangle: swords (red) beat axes (green) beat lances (blue) beat swords. */
    advantage: [
        { if: "has(a,'red') && has(d,'green')", hit: 2, dmgMult: 1.2, label: 'Weapon triangle' },
        { if: "has(a,'green') && has(d,'blue')", hit: 2, dmgMult: 1.2, label: 'Weapon triangle' },
        { if: "has(a,'blue') && has(d,'red')", hit: 2, dmgMult: 1.2, label: 'Weapon triangle' },
        { if: "has(a,'green') && has(d,'red')", hit: -2, dmgMult: 0.8, label: 'Weapon triangle, weak side' },
        { if: "has(a,'blue') && has(d,'green')", hit: -2, dmgMult: 0.8, label: 'Weapon triangle, weak side' },
        { if: "has(a,'red') && has(d,'blue')", hit: -2, dmgMult: 0.8, label: 'Weapon triangle, weak side' },
        /* Made against somebody: half again the force, as in Heroes, once. An Armorslayer also goes through half the armour. */
        { if: "has(a,'vs_armored') && has(d,'armored')", hit: 0, dmgMult: 1.5, pierce: 0.5, group: 'effective', label: 'Effective against armour' },
        { if: "has(a,'vs_mounted') && has(d,'mounted')", hit: 0, dmgMult: 1.5, group: 'effective', label: 'Effective against cavalry' },
        { if: "(has(a,'bow') || has(a,'vs_flying')) && has(d,'flying')", hit: 0, dmgMult: 1.5, group: 'effective', label: 'Effective against fliers' },
        { if: "has(a,'vs_dragon') && has(d,'dragon')", hit: 0, dmgMult: 1.5, group: 'effective', label: 'Effective against dragons' },
        { if: "has(a,'vs_monster') && has(d,'monster')", hit: 0, dmgMult: 1.5, group: 'effective', label: 'Effective against monsters' },
        { if: "has(a,'vs_all')", hit: 0, dmgMult: 1.5, group: 'effective', label: 'Effective against everybody' },
        { if: "has(a,'tome') && has(d,'armored')", hit: 0, dmgMult: 1.2, label: 'Magic against armour' },
    ],
    actions: [
        { key: 'iron_sword', label: 'Iron Sword', prof: 'sword', power: 5 },
        { key: 'iron_lance', label: 'Iron Lance', prof: 'lance', power: 5 },
        { key: 'iron_axe', label: 'Iron Axe', prof: 'axe', power: 6 },
        { key: 'iron_bow', label: 'Iron Bow', prof: 'bow', power: 5 },
        { key: 'fire', label: 'Fire', prof: 'reason', power: 5, cost: { pool: 'guard', amount: 0 } },
    ],
    abilities: FE_ABILITIES,
    shared: FE_SHARED,
    gear: FE_GEAR,
    resolution: {
        mode: 'threshold',
        roll: 'd20 + diff + (a.prof.bonus - d.prof.bonus) + (a.speed >= d.speed + 15 ? 2 : (a.speed <= d.speed - 15 ? -2 : 0)) + a.mod.accuracy - d.mod.evasion + adv.hit',
        bands: [
            { upTo: 5, result: 'miss' },
            { upTo: 14, result: 'hit' },
            { upTo: 19, result: 'strong' },
            { upTo: 999, result: 'crit' },
        ],
        natural: { 1: 'miss', 20: 'crit' },
        damage: 'max(1, round((act.power + a.attack/3) * adv.dmgMult * band.mult - d.defense/3))',
        bandMult: { miss: 0, hit: 1, strong: 1.5, crit: 2 },
        initiative: 'a.initiative + d10',
        // Speed over the opponent's is the chance to strike twice.
        followUpChance: 'clamp((a.speed - d.speed) * 0.8, 0, 50)',
        difficulty: [
            { level: 1, mod: 1 }, { level: 2, mod: 0 }, { level: 3, mod: 0 },
            { level: 4, mod: -1 }, { level: 5, mod: -2 },
        ],
    },
    stakes: { injuries: false, death: false },
};

/* ----------------------------------------------------------------------- Bleach */

/** [id, label, roles, channel, rollRole, aliases] */
const BLEACH_PROFS = [
    ['zanjutsu', 'Zanjutsu', ['weapon'], 'physical', 'attack', ['Zanjutsu']],
    ['hakuda', 'Hakuda', ['weapon'], 'physical', 'attack', ['Hand-to-Hand']],
    ['hand_to_hand', 'Hand-to-Hand', ['weapon'], 'physical', 'attack', []],
    ['hierro', 'Hierro', ['defense'], 'physical', 'defense', []],
    ['durability', 'Durability', ['defense'], 'physical', 'defense', ['Defensive Resilience']],
    ['hoho', 'Hohō', ['movement'], 'physical', 'speed', ['Hoho', 'Shunpo']],
    ['sonido', 'Sonído', ['movement'], 'physical', 'speed', ['Sonido']],
    ['hirenkyaku', 'Hirenkyaku', ['movement'], 'physical', 'speed', []],
    ['mod_speed', 'Speed', ['movement'], 'physical', 'speed', []],
    ['mod_strength', 'Strength', ['weapon'], 'physical', 'attack', []],
    ['kido', 'Kidō – General', ['magic'], 'spiritual', 'attack', ['Kido', 'Kido (General)', 'Kidō', 'Kido - General']],
    ['bakudo', 'Bakudō', ['magic', 'support'], 'spiritual', 'attack', ['Bakudo']],
    ['healing_kido', 'Healing Kidō', ['magic', 'heal'], 'spiritual', 'attack', ['Healing Kido']],
    ['cero', 'Cero', ['magic'], 'spiritual', 'attack', []],
    ['bala', 'Bala', ['magic'], 'spiritual', 'attack', []],
    ['gintou', 'Gintō Usage', ['magic'], 'spiritual', 'attack', ['Ginto', 'Gintō']],
    ['reishi_manipulation', 'Reishi Manipulation', ['magic'], 'spiritual', 'attack', []],
    ['reiatsu_manipulation', 'Reiatsu Manipulation', ['magic'], 'spiritual', 'attack', []],
    ['archery', 'Archery', ['weapon'], 'spiritual', 'accuracy', []],
    ['aim_precision', 'Aim & Precision', ['support'], 'spiritual', 'accuracy', ['Aim and Precision']],
    ['pesquisa', 'Pesquisa', ['support'], 'spiritual', 'awareness', []],
    ['sensory', 'Sensory', ['support'], 'spiritual', 'awareness', []],
    ['strategic_analysis', 'Strategic Analysis', ['support'], 'spiritual', 'awareness', []],
    ['spiritual_awareness', 'Spiritual Awareness', ['support'], 'spiritual', 'awareness', []],
    ['combat_instinct', 'Combat Instinct', ['support'], 'physical', 'awareness', []],
    ['fullbring_control', 'Fullbring Control', ['magic'], 'spiritual', 'attack', []],
    ['object_resonance', 'Object Resonance', ['support'], 'spiritual', 'attack', []],
    ['combat_adaptation', 'Combat Adaptation', ['support'], 'physical', 'awareness', []],
    ['reiryoku_sensitivity', 'Reiryoku Sensitivity', ['support'], 'spiritual', 'awareness', []],
    ['barrier_generation', 'Barrier Generation', ['defense', 'magic'], 'spiritual', 'defense', []],
    ['healing_restoration', 'Healing/Restoration', ['heal', 'magic'], 'spiritual', 'attack', []],
    ['spiritual_projection', 'Spiritual Projection', ['magic'], 'spiritual', 'attack', []],
    ['defensive_resilience', 'Defensive Resilience', ['defense'], 'physical', 'defense', []],
];

const SHINIGAMI = ['bakudo', 'kido', 'hoho', 'hakuda', 'zanjutsu', 'healing_kido'];

const BLEACH = {
    format: 'worldkit-combat-type',
    version: 2,
    roleSchema: ROLE_SCHEMA_VERSION,
    id: 'bleach',
    name: 'Bleach',
    builtin: true,
    dataKey: 'bleach',
    description: 'Reiatsu-driven opposed rolls, grades E to SS, faction skill cards. Stats on 0 to 100.',
    stats: [
        { id: 'offense', label: 'Offense', abbr: 'OFF', scale: { min: 0, max: 100 }, default: 40, aliases: ['Attack'] },
        { id: 'defense', label: 'Defense', abbr: 'DEF', scale: { min: 0, max: 100 }, default: 40 },
        { id: 'mobility', label: 'Mobility', abbr: 'MOB', scale: { min: 0, max: 100 }, default: 40 },
        { id: 'initiative', label: 'Initiative', abbr: 'INI', scale: { min: 0, max: 100 }, default: 40, defaultFrom: 'mobility' },
        { id: 'kido', label: 'Kidō', abbr: 'KID', scale: { min: 0, max: 100 }, default: 40, aliases: ['Kido'] },
        { id: 'intellect', label: 'Intellect', abbr: 'INT', scale: { min: 0, max: 100 }, default: 40 },
        { id: 'endurance', label: 'Endurance', abbr: 'END', scale: { min: 0, max: 100 }, default: 40 },
        { id: 'reiatsu', label: 'Reiatsu', abbr: 'REI', scale: { min: 0, max: 100 }, default: 40 },
        // Nobody needs a number for it: it follows Intellect, until a sheet says otherwise. Somebody cursed can go below nothing.
        { id: 'luck', label: 'Luck', abbr: 'LUK', scale: { min: -100, max: 100 }, default: 40, defaultFrom: 'intellect' },
        // Steps on the map, earned by flash steps instead of a class. Same stat underneath, so a sheet can still set it.
        { ...MOV_STAT, label: 'Flash Step', abbr: 'STEP', aliases: [...MOV_STAT.aliases, 'MOV', 'Movement', 'Step'] },
    ],
    meta: [
        { id: 'level', label: 'Level', type: 'number', min: 1, max: 99, default: 1, aliases: ['Level'] },
        { id: 'tier', label: 'Tier', type: 'choice', options: ['S', 'A', 'B', 'C', 'D'], default: 'C' },
        {
            id: 'faction', label: 'Faction', type: 'choice', default: 'Shinigami',
            options: ['Shinigami', 'Arrancar', 'Vizard', 'Quincy', 'Mod Soul', 'Fullbringer', 'Spiritual Human'],
        },
    ],
    modifier: {
        type: 'table',
        table: [[10, -3], [25, -2], [40, -1], [60, 0], [75, 1], [85, 2], [95, 3], [1000000, 4]],
    },
    channels: [{ id: 'physical', label: 'Physical' }, { id: 'spiritual', label: 'Spiritual' }],
    // Shunpo, Sonído, Hirenkyaku: the better the step, the further it goes, over anything and at last past anybody.
    movement: { base: 2, ranks: { profs: ['hoho', 'sonido', 'hirenkyaku', 'mod_speed'], steps: { B: 3, S: 4 }, air: 'B', pass: 'S', ground: ['mod_speed'] } },
    roles: {
        attack: { physical: 'stat.offense', spiritual: 'stat.kido*0.7 + stat.reiatsu*0.3' },
        defense: { physical: 'stat.defense', spiritual: 'stat.defense*0.4 + stat.reiatsu*0.6' },
        speed: 'stat.mobility',
        initiative: 'stat.initiative',
        evasion: 'stat.mobility*0.8 + stat.intellect*0.2',
        accuracy: 'stat.intellect*0.5 + stat.mobility*0.5',
        awareness: 'stat.intellect',
        luck: 'stat.luck',
        presence: 'stat.reiatsu',
        endurance: 'stat.endurance',
        level: 'meta.level',
        tier: 'meta.tier',
        faction: 'meta.faction',
    },
    pools: [
        { role: 'health', label: 'Spirit Body', abbr: 'SB', max: '40 + stat.endurance*0.6 + stat.defense*0.2', color: '#c0392b' },
        { role: 'resource', label: 'Reiryoku', abbr: 'RYK', max: '20 + stat.reiatsu*0.8', color: '#5dade2' },
        { role: 'guard', label: 'Stamina', abbr: 'STA', max: '20 + stat.endurance*0.6', color: '#58d68d' },
    ],
    ladders: {
        grade: { rungs: ['E', 'D', 'C', 'B', 'A', 'S', 'SS'], zeroAt: 'E', bonusPerRung: 1 },
    },
    proficiencies: [
        ...BLEACH_PROFS.map(([id, label, roles, channel, rollRole, aliases]) => ({
            id, label, ladder: 'grade', roles, channel, rollRole, aliases,
        })),
        // Crafting skills (no part in a fight): they rise by making things in the Crafting tab of the Activities hub.
        { id: 'sewing', label: 'Sewing', ladder: 'grade', roles: ['crafting'] },
        { id: 'gadgetry', label: 'Gadgetry', ladder: 'grade', roles: ['crafting'] },
        { id: 'calligraphy', label: 'Calligraphy', ladder: 'grade', roles: ['crafting'] },
        { id: 'cooking', label: 'Cooking', ladder: 'grade', roles: ['crafting'] },
    ],
    skillCards: {
        Shinigami: SHINIGAMI,
        Arrancar: ['cero', 'bala', 'hierro', 'pesquisa', 'sonido', 'zanjutsu', 'hakuda'],
        Vizard: [...SHINIGAMI, 'cero', 'bala', 'hierro', 'pesquisa', 'sonido'],
        Quincy: ['reishi_manipulation', 'archery', 'hirenkyaku', 'strategic_analysis', 'aim_precision', 'gintou', 'durability', 'hand_to_hand'],
        'Mod Soul': ['mod_speed', 'mod_strength', 'reiatsu_manipulation', 'sensory'],
        Fullbringer: ['fullbring_control', 'object_resonance', 'combat_adaptation', 'reiatsu_manipulation', 'spiritual_awareness', 'durability', 'hand_to_hand'],
        'Spiritual Human': ['reiryoku_sensitivity', 'barrier_generation', 'healing_restoration', 'spiritual_projection', 'combat_instinct', 'defensive_resilience'],
    },
    /* Reading the Combat-Bleach lore table (six stats, 1 to 15) into this type. An approximation:
       the lore has no Kidō or Intellect as such, so Intelligence feeds Kidō and Wisdom Intellect. */
    loreImport: {
        statMap: {
            CON: ['endurance', 'defense'], STR: ['offense'], DEX: ['mobility', 'initiative'],
            WIS: ['intellect'], INT: ['kido'], CHA: ['reiatsu'],
        },
        scale: { from: [1, 15], to: [0, 100] },
    },
    advantage: [],
    actions: [
        { key: 'slash', label: 'Slash', prof: 'zanjutsu' },
        { key: 'strike', label: 'Strike', prof: 'hakuda' },
        { key: 'kido_bolt', label: 'Kidō Bolt', prof: 'kido', power: 2, cost: { pool: 'resource', amount: 10 } },
        { key: 'cero', label: 'Cero', prof: 'cero', power: 6, cost: { pool: 'resource', amount: 18 } },
        { key: 'bala', label: 'Bala', prof: 'bala', cost: { pool: 'resource', amount: 5 } },
        { key: 'spirit_shot', label: 'Spirit Shot', prof: 'spiritual_projection', power: 2, cost: { pool: 'resource', amount: 10 } },
    ],
    abilities: BLEACH_ABILITIES,
    shared: BLEACH_SHARED,
    gear: BLEACH_GEAR,
    resolution: {
        mode: 'opposed',
        roll: 'd20 + diff + a.mod.roll + a.prof.bonus',
        bands: [
            { upTo: 0, result: 'stalemate' },
            { upTo: 4, result: 'hit' },
            { upTo: 9, result: 'strong' },
            { upTo: 999, result: 'crit' },
        ],
        natural: { 20: 'crit' },
        // Power counts here too, so Cero and Getsuga Tenshō hit harder than a plain slash.
        damage: 'max(1, round(band.base + act.power + a.attack*0.25 - d.defense*0.15))',
        bandBase: { stalemate: 0, miss: 0, hit: 6, strong: 10, crit: 16 },
        initiative: 'a.initiative + d10',
        // Speed over the opponent's is the chance to strike twice, for a weaker second blow.
        followUpChance: 'clamp((a.speed - d.speed) * 0.2, 0, 10)',
        followUpMult: 0.5,
        difficulty: [
            { level: 1, mod: 1 }, { level: 2, mod: 0 }, { level: 3, mod: 0 },
            { level: 4, mod: -1 }, { level: 5, mod: -2 },
        ],
    },
    stakes: { injuries: false, death: false },
};

/* ------------------------------------------------------------------ Black Clover */

/** [id, label, roles, channel, rollRole, aliases]: the skills, each graded E to S. */
const BC_PROFS = [
    ['mana_sensory', 'Mana Sensory', ['support'], 'magic', 'awareness', ['Mana Sensing', 'Mana Sense', 'Sensory']],
    ['mana_control', 'Mana Control', ['magic'], 'magic', 'attack', ['Magic Control', 'Spellcasting']],
    ['reinforcement', 'Reinforcement Magic', ['weapon'], 'physical', 'attack', ['Reinforcement', 'Strengthening Magic']],
    ['creation', 'Creation Magic', ['magic'], 'magic', 'attack', ['Creation']],
    ['hand_to_hand', 'Hand-to-Hand Combat', ['weapon'], 'physical', 'attack', ['Hand-to-Hand', 'Melee', 'Swordsmanship', 'Martial Arts']],
    ['teamwork', 'Teamwork/Strategy', ['support'], 'magic', 'presence', ['Teamwork', 'Strategy', 'Teamwork / Strategy']],
    // Getting about: trained by Ring Flight, and never used to strike.
    ['broom', 'Broom Flight', ['support'], 'magic', 'awareness', ['Broom', 'Flying', 'Flight', 'Broom Riding']],
    ['riding', 'Riding', ['support'], 'physical', 'awareness', ['Horse Riding', 'Horsemanship']],
];

const BC = {
    format: 'worldkit-combat-type',
    version: 2,
    roleSchema: ROLE_SCHEMA_VERSION,
    id: 'bc',
    name: 'Black Clover',
    builtin: true,
    dataKey: 'bc',
    description: 'Grimoires, mana and the Elemental Interaction Wheel: opposed d20 rolls, grades E to S, Stage 9 to 0. Stats on 0 to 100.',
    stats: [
        { id: 'hp', label: 'Health', abbr: 'HP', scale: { min: 10, max: 100 }, default: 40, aliases: ['HP', 'Hit Points'] },
        { id: 'str', label: 'Strength', abbr: 'STR', scale: { min: 0, max: 100 }, default: 30 },
        { id: 'dex', label: 'Dexterity', abbr: 'DEX', scale: { min: 0, max: 100 }, default: 30 },
        { id: 'mag', label: 'Magic', abbr: 'MAG', scale: { min: 0, max: 100 }, default: 30, aliases: ['Magic Power', 'Mana'] },
        { id: 'spd', label: 'Speed', abbr: 'SPD', scale: { min: 0, max: 100 }, default: 30 },
        { id: 'lck', label: 'Luck', abbr: 'LCK', scale: { min: 0, max: 100 }, default: 30 },
        { id: 'cha', label: 'Charisma', abbr: 'CHA', scale: { min: 0, max: 100 }, default: 30, aliases: ['Charm'] },
        { id: 'def', label: 'Defense', abbr: 'DEF', scale: { min: 0, max: 100 }, default: 30, aliases: ['Defence'] },
        { id: 'res', label: 'Resistance', abbr: 'RES', scale: { min: 0, max: 100 }, default: 30, aliases: ['Magic Resistance'] },
        MOV_STAT,
    ],
    meta: [
        { id: 'grade', label: 'Grade', type: 'choice', options: [...BC_GRADES], default: 'C', aliases: ['Grade', 'Rank'] },
        {
            // No default: a sheet with no affinity is neutral on the wheel, never quietly Fire.
            id: 'affinity', label: 'Magic Affinity', type: 'choice', options: [...BC_AFFINITY_OPTIONS],
            aliases: ['Magic_Affinity', 'Magic Affinity', 'Affinity', 'Magic Type', 'Magic Attribute'],
        },
        { id: 'level', label: 'Level', type: 'number', min: 1, max: 100, default: 1, aliases: ['Level'] },
    ],
    modifier: {
        type: 'table',
        table: [[10, -3], [25, -2], [40, -1], [60, 0], [75, 1], [85, 2], [95, 3], [1000000, 4]],
    },
    channels: [{ id: 'physical', label: 'Physical' }, { id: 'magic', label: 'Magic' }],
    // Quick mages go further, and wind, lightning and spatial magic carry their caster. Wind and spatial mages cross anything.
    movement: { base: 2, max: 4, stat: { id: 'spd', steps: [[70, 3]] }, kinds: { meta: 'affinity', add: { wind: 1, lightning: 1, spatial: 1 }, fly: ['wind', 'spatial'] } },
    roles: {
        attack: { physical: 'stat.str', magic: 'stat.mag' },
        defense: { physical: 'stat.def', magic: 'stat.res' },
        speed: 'stat.spd',
        initiative: 'stat.spd*0.8 + stat.lck*0.2',
        accuracy: 'stat.dex',
        evasion: 'stat.spd*0.7 + stat.lck*0.3',
        luck: 'stat.lck',
        presence: 'stat.cha',
        awareness: 'stat.mag*0.5 + stat.dex*0.5',
        endurance: 'stat.hp*0.5 + stat.def*0.5',
        level: 'meta.level',
        tier: 'meta.grade',
    },
    pools: [
        { role: 'health', label: 'Health', abbr: 'HP', max: 'stat.hp', color: '#c0392b' },
        { role: 'resource', label: 'Mana', abbr: 'MP', max: '20 + stat.mag*0.8', color: '#8e44ad' },
        { role: 'guard', label: 'Stamina', abbr: 'STA', max: '20 + stat.hp*0.3 + stat.def*0.3', color: '#58d68d' },
    ],
    // One grade is +2 on the roll: the same step as an elemental advantage ("like one grade higher").
    ladders: {
        grade: { rungs: [...BC_GRADES], zeroAt: 'E', bonusPerRung: 2 },
    },
    proficiencies: BC_PROFS.map(([id, label, roles, channel, rollRole, aliases]) => ({
        id, label, ladder: 'grade', roles, channel, rollRole, aliases,
    })),
    skillCards: null,
    // No weapon triangle: magic matchups come from the elemental wheel below, read from both fighters.
    advantage: [],
    elements: BC_ELEMENTS,
    actions: [
        { key: 'strike', label: 'Strike', prof: 'hand_to_hand' },
        { key: 'body_blow', label: 'Reinforced Blow', prof: 'reinforcement' },
        // No nameless Spell: every spell somebody has is a button of its own (their abilities).
        { key: 'construct', label: 'Created Weapon', prof: 'creation' },
    ],
    abilities: BC_ABILITIES,
    gear: BC_GEAR,
    resolution: {
        mode: 'opposed',
        roll: 'd20 + diff + a.mod.roll + a.prof.bonus',
        bands: [
            { upTo: 0, result: 'stalemate' },
            { upTo: 4, result: 'hit' },
            { upTo: 9, result: 'strong' },
            { upTo: 999, result: 'crit' },
        ],
        natural: { 20: 'crit' },
        damage: 'max(1, round(band.base + act.power + a.attack*0.25 - d.defense*0.15))',
        bandBase: { stalemate: 0, miss: 0, hit: 6, strong: 10, crit: 16 },
        initiative: 'a.initiative + d10',
        followUpChance: 'clamp((a.speed - d.speed) * 0.2, 0, 10)',
        followUpMult: 0.5,
        difficulty: [
            { level: 1, mod: 1 }, { level: 2, mod: 0 }, { level: 3, mod: 0 },
            { level: 4, mod: -1 }, { level: 5, mod: -2 },
        ],
    },
    stakes: { injuries: false, death: false },
};

/* ------------------------------------------------------------------ Attack on Titan */

const AOT = {
    format: 'worldkit-combat-type',
    version: 2,
    roleSchema: ROLE_SCHEMA_VERSION,
    builtin: true,
    stats: [
        { id: 'hp', label: 'Health', abbr: 'HP', scale: { min: 1, max: 120 }, default: 30 },
        { id: 'str', label: 'Strength', abbr: 'STR', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'dex', label: 'Dexterity', abbr: 'DEX', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'con', label: 'Constitution', abbr: 'CON', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'int', label: 'Intelligence', abbr: 'INT', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'wis', label: 'Wisdom', abbr: 'WIS', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'cha', label: 'Charisma', abbr: 'CHA', scale: { min: 1, max: 30 }, default: 10 },
        { id: 'mov', label: 'Movement', abbr: 'MOV', scale: { min: 1, max: 5 }, default: 2, aliases: ['Mov', 'Move'] },
    ],
    proficiencies: [
        { id: 'odm', label: 'ODM Mobility', ladder: 'skill', roles: ['support'], rollRole: 'accuracy', channel: 'physical', aliases: ['ODM Mobility'] },
        { id: 'blades', label: 'Titan Combat', ladder: 'skill', roles: ['weapon'], rollRole: 'accuracy', channel: 'physical', aliases: ['Titan Combat'] },
        { id: 'guns', label: 'Marksmanship', ladder: 'skill', roles: ['weapon'], rollRole: 'accuracy', channel: 'physical', aliases: ['Marksmanship', 'Firearms', 'Archery'] },
        { id: 'mounted', label: 'Mounted Work', ladder: 'skill', roles: ['support'], rollRole: 'awareness', channel: 'physical', aliases: ['Mounted Work'] },
        { id: 'close', label: 'Close Combat', ladder: 'skill', roles: ['weapon'], rollRole: 'attack', channel: 'physical', aliases: ['Close Combat'] },
        { id: 'tactics', label: 'Field Tactics', ladder: 'skill', roles: ['support'], rollRole: 'awareness', channel: 'physical', aliases: ['Field Tactics'] },
        { id: 'support', label: 'Field Support', ladder: 'skill', roles: ['support'], rollRole: 'awareness', channel: 'physical', aliases: ['Field Support'] },
    ],
    id: 'aot',
    dataKey: 'aot',
    name: 'Attack on Titan',
    description: 'People fight people with an opposed d20. A Titan only dies by its nape: cuts from friends open it, its wounds close again every turn, and it seizes people. Titans come as generic enemies; those with a mind are boss fights.',
    meta: [
        { id: 'level', label: 'Level', type: 'number', min: 1, max: 30, default: 1 },
        { id: 'titan_size', label: 'Titan Size', type: 'choice', options: ['Unclassified', 'Small', 'Medium', 'Large'], default: 'Unclassified' },
        { id: 'titan_height', label: 'Titan Height (m)', type: 'number', min: 0, max: 60, default: 0 },
    ],
    channels: [{ id: 'physical', label: 'Physical' }],
    roles: { attack: { physical: 'stat.str' }, defense: { physical: 'stat.con' }, accuracy: 'stat.dex', initiative: 'stat.dex', speed: 'stat.dex', evasion: 'stat.dex', luck: '10', endurance: 'stat.con', awareness: 'stat.wis', presence: 'stat.cha', level: 'meta.level' },
    pools: [
        { role: 'health', label: 'Health', abbr: 'HP', max: 'stat.hp', color: '#a14d47' },
        { role: 'guard', label: 'Stamina', abbr: 'STA', max: '8 + stat.con', color: '#8aab74' },
        { role: 'resource', label: 'ODM Gas', abbr: 'GAS', max: '20', color: '#79a6b5' },
    ],
    modifier: { type: 'table', table: [[2, -5], [4, -4], [6, -3], [8, -2], [10, -1], [12, 0], [14, 1], [16, 2], [18, 3], [20, 4], [22, 5], [24, 6], [26, 7], [28, 8], [30, 9], [32, 10]] },
    ladders: { skill: { rungs: ['Untrained', 'Basic', 'Trained', 'Proficient', 'Advanced', 'Elite'], zeroAt: 'Untrained', bonusPerRung: 1 } },
    actions: [{ key: 'close_strike', label: 'Close Strike', prof: 'close', power: 0 }],
    resolution: { mode: 'opposed', roll: 'd20 + a.mod.roll + a.prof.bonus + diff + adv.hit', damage: 'max(1, band.base + act.power + a.mod.attack - d.mod.defense)', natural: { "20": 'crit' }, bands: [{ upTo: 0, result: 'stalemate' }, { upTo: 5, result: 'hit' }, { upTo: 10, result: 'strong' }, { upTo: 999, result: 'crit' }], bandBase: { hit: 5, strong: 8, crit: 12 }, initiative: 'a.initiative + d10', followUpChance: '0' },
    stakes: { injuries: false, death: false },
    skillCards: { skills: ['odm', 'blades', 'mounted', 'close', 'tactics', 'support'] },
    advantage: [],
    art: { factions: { titans: { label: 'Titans', bg: '#211916', panel: '#382921', accent: '#c97451', accent2: '#edb489', text: '#fff1e7' } } },
    movement: { base: 2, ranks: { profs: ['odm'], steps: { Trained: 3, Advanced: 4 }, air: 'Trained', pass: 'Advanced' } },
    abilities: AOT_ABILITIES,
    shared: AOT_SHARED,
    gear: AOT_GEAR,
};

export const BUILTIN_TYPES = deepFreeze({ fe: FE, bleach: BLEACH, bc: BC, aot: AOT });
export const BUILTIN_IDS = Object.freeze(Object.keys(BUILTIN_TYPES));
