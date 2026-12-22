/**
 * Enemies for everybody (fork): bandits, soldiers and monsters for each built-in world, ready to be picked in a fight.
 * They are shown until somebody changes the list; from then on the list is theirs (see genericClasses in combat-access.js).
 *
 * A row is: name, level, stats in the world's own order, skills, abilities, weapon [name, skill, extra power], extra details, note.
 * What each can take on is written in the note. Pure data.
 */
const STATS = {
    fe: ['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'cha'],
    bleach: ['offense', 'defense', 'mobility', 'kido', 'intellect', 'endurance', 'reiatsu'],
    bc: ['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'cha'],
};

const ROWS = {
    fe: [
        ['Bandit', 3, [48, 42, 5, 28, 28, 15, 26, 10, 15], { axe: 'D' }, [], ['Iron Axe', 'axe'], { class: 'Brigand' }, 'Alone, a fair first fight for a student.'],
        ['Bandit Archer', 3, [42, 36, 5, 38, 30, 18, 20, 12, 15], { bow: 'D' }, [], ['Iron Bow', 'bow'], { class: 'Archer' }, 'Stays behind the axes.'],
        ['Thief', 4, [42, 34, 5, 40, 48, 30, 20, 14, 18], { sword: 'D' }, [], ['Iron Dagger', 'sword'], { class: 'Thief' }, 'Quick, and not one to stand and fight.'],
        ['Bandit Chief', 8, [66, 56, 5, 40, 38, 24, 40, 18, 30], { axe: 'C+' }, ['smite'], ['Steel Axe', 'axe'], { class: 'Brigand' }, 'Leads a band. Hard for one student.'],
        ['Soldier', 6, [54, 44, 10, 38, 34, 24, 38, 20, 24], { lance: 'D+' }, [], ['Iron Lance', 'lance'], { class: 'Soldier' }, 'The rank and file of any army.'],
        ['Mage', 6, [44, 14, 50, 40, 36, 24, 18, 44, 26], { reason: 'D+' }, ['fiery_blast'], ['Fire', 'reason'], { class: 'Mage' }, 'Strikes from two tiles away.'],
        ['Priest', 6, [44, 14, 42, 36, 34, 34, 18, 48, 34], { faith: 'C' }, ['heal'], ['Nosferatu', 'faith'], { class: 'Priest' }, 'Keeps itself on its feet.'],
        ['Cavalier', 9, [60, 52, 10, 44, 44, 26, 44, 22, 30], { lance: 'C', riding: 'C' }, [], ['Iron Lance', 'lance'], { class: 'Cavalier' }, 'Covers ground fast.'],
        ['Armored Knight', 9, [66, 54, 5, 36, 22, 22, 62, 16, 28], { lance: 'C', heavyArmor: 'C' }, ['brace'], ['Steel Lance', 'lance'], { class: 'Armored Knight' }, 'Bring magic, or a hammer.'],
        ['Pegasus Knight', 9, [54, 46, 22, 46, 54, 34, 32, 40, 38], { lance: 'C', flying: 'C' }, [], ['Iron Lance', 'lance'], { class: 'Pegasus Knight' }, 'Flies over everything. Fears arrows.'],
        ['Veteran Soldier', 26, [76, 70, 14, 62, 56, 38, 66, 38, 40], { lance: 'B' }, ['tempest_lance'], ['Steel Lance', 'lance'], { class: 'Halberdier' }, 'War years. A match for nobody famous, a danger in numbers.'],
        ['Veteran Swordsman', 26, [72, 68, 14, 72, 72, 42, 54, 38, 42], { sword: 'B' }, ['windsweep'], ['Steel Sword', 'sword'], { class: 'Swordmaster' }, 'War years.'],
        ['Sniper', 26, [68, 68, 12, 80, 60, 42, 48, 36, 38], { bow: 'B' }, ['deadeye'], ['Steel Bow', 'bow'], { class: 'Sniper' }, 'War years.'],
        ['Warlock', 26, [64, 20, 78, 66, 54, 38, 34, 68, 42], { reason: 'B' }, ['thunder'], ['Thunder', 'reason'], { class: 'Warlock' }, 'War years.'],
        ['Paladin', 28, [80, 74, 20, 66, 66, 40, 64, 42, 48], { lance: 'B', riding: 'B' }, [], ['Silver Lance', 'lance'], { class: 'Paladin' }, 'War years. Shock cavalry.'],
        ['Fortress Knight', 28, [86, 76, 8, 54, 34, 34, 84, 30, 40], { axe: 'B', heavyArmor: 'B' }, ['fortress_stance'], ['Steel Axe', 'axe'], { class: 'Fortress Knight' }, 'War years. A wall that hits back.'],
        ['Wyvern Rider', 28, [80, 78, 10, 62, 64, 38, 68, 30, 42], { axe: 'B', flying: 'B' }, [], ['Steel Axe', 'axe'], { class: 'Wyvern Rider' }, 'War years. Bring a bow.'],
        ['Dark Mage of the Deep', 30, [72, 24, 84, 68, 60, 24, 42, 74, 30], { reason: 'A' }, ['fiery_blast'], ['Miasma', 'reason'], { class: 'Dark Bishop' }, 'Those who slither in the dark.'],
        ['Giant Wolf', 5, [54, 48, 5, 42, 56, 20, 26, 14, 10], { brawling: 'D+' }, [], ['Fangs', 'brawling'], { class: 'Monster (Wolf)', mov: 3 }, 'Hunts in packs of three.'],
        ['Giant Bat', 10, [60, 52, 20, 48, 58, 20, 30, 28, 10], { brawling: 'C' }, [], ['Fangs', 'brawling'], { class: 'Monster (Flier)', mov: 3 }, 'Comes out at night, over any wall.'],
        ['Giant Bird', 12, [68, 58, 10, 50, 60, 20, 36, 30, 10], { brawling: 'C' }, [], ['Talons', 'brawling'], { class: 'Monster (Flier)', mov: 3 }, 'Flies. Arrows bring it down.'],
        ['Demonic Beast', 20, [100, 78, 40, 48, 40, 18, 72, 46, 10], { brawling: 'B' }, ['pavise', 'fiery_blast'], ['Crushing Claws', 'brawling', 2], { class: 'Demonic Beast' }, 'Meant for a whole group of students.'],
        ['Golem', 30, [100, 88, 20, 54, 30, 20, 92, 60, 10], { lance: 'A' }, ['pavise', 'aegis'], ['Stone Lance', 'lance'], { class: 'Golem', mov: 1 }, 'Ancient guardian of the monastery. War years.'],
    ],
    bleach: [
        ['Hollow Spawn', 12, [30, 24, 40, 20, 16, 26, 22], { hand_to_hand: 'D' }, [], ['Teeth', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'Small, many, and a risk to people without powers.'],
        ['Hollow', 20, [42, 40, 40, 28, 22, 42, 34], { hand_to_hand: 'C' }, [], ['Claws', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'What a new Soul Reaper is sent after.'],
        ['Clawed Hollow', 22, [50, 36, 50, 24, 24, 38, 34], { hand_to_hand: 'C' }, ['iron_fist'], ['Hooked Claws', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 3 }, 'All blades and hurry.'],
        ['Toad Hollow', 24, [46, 54, 28, 34, 20, 60, 40], { hand_to_hand: 'C' }, ['hollow_regeneration'], ['Tongue', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'Slow, and takes a long time to put down.'],
        ['Scythe Hollow', 25, [54, 38, 48, 34, 32, 40, 42], { hand_to_hand: 'C' }, ['bloodlust'], ['Bone Scythe', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Feeds on what it cuts.'],
        ['Beaked Hollow', 26, [46, 44, 46, 44, 44, 44, 46], { bala: 'C' }, [], ['Beak', 'bala'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Spits bolts from a distance.'],
        ['Tentacle Hollow', 27, [48, 46, 34, 46, 48, 52, 48], { hand_to_hand: 'C' }, ['combat_instinct'], ['Tendril Whip', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Reaches further than it looks.'],
        ['Serpent Hollow', 28, [56, 46, 54, 36, 36, 48, 46], { hand_to_hand: 'B' }, [], ['Fangs', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 3 }, 'Comes up out of its own shadow.'],
        ['Stalker Hollow', 30, [58, 50, 58, 36, 42, 50, 48], { hand_to_hand: 'B' }, ['riposte_step'], ['Talons', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 3 }, 'Old enough to be cunning. For a seated officer.'],
        ['Gillian', 34, [56, 62, 24, 62, 20, 78, 70], { cero: 'B' }, ['cero_debil', 'hierro'], ['Cero', 'cero', 2], { faction: 'Arrancar', tier: 'B', mov: 1 }, 'A Menos Grande: slow, huge, and it has a cero. For a lieutenant.'],
        ['Adjuchas', 42, [68, 66, 64, 60, 60, 68, 70], { cero: 'B', hand_to_hand: 'A' }, ['cero_debil', 'hierro'], ['Claws', 'hand_to_hand', 4], { faction: 'Arrancar', tier: 'A', mov: 3 }, 'Thinks, leads and hunts. For a lieutenant with help.'],
        ['Vasto Lorde', 54, [92, 86, 88, 88, 84, 88, 95], { cero: 'S', hand_to_hand: 'A', sonido: 'S' }, ['gran_rey_cero', 'hierro', 'hollow_regeneration'], ['Claws', 'hand_to_hand', 7], { faction: 'Arrancar', tier: 'S' }, 'Captains only.'],
        ['Soul Reaper Recruit', 20, [40, 38, 42, 38, 40, 40, 38], { zanjutsu: 'D', kido: 'D', bakudo: 'E' }, [], ['Asauchi', 'zanjutsu'], { faction: 'Shinigami', tier: 'D' }, 'Fresh from the academy.'],
        ['Seated Soul Reaper', 32, [56, 52, 56, 52, 52, 54, 54], { zanjutsu: 'B', kido: 'C', bakudo: 'C', hoho: 'B' }, [], ['Zanpakutō', 'zanjutsu'], { faction: 'Shinigami', tier: 'C' }, 'An officer of the Thirteen.'],
        ['Arrancar Soldier', 36, [60, 60, 60, 54, 48, 60, 58], { zanjutsu: 'B', bala: 'C', sonido: 'B' }, ['hierro'], ['Zanpakutō', 'zanjutsu'], { faction: 'Arrancar', tier: 'B' }, 'A nameless number in white.'],
        ['Quincy Soldat', 34, [44, 48, 58, 66, 60, 50, 58], { archery: 'B', hirenkyaku: 'C' }, ['heilig_pfeil'], ['Spirit Bow', 'archery'], { faction: 'Quincy', tier: 'B' }, 'Shoots in ranks. Get close.'],
    ],
    bc: [
        ['Village Thug', 3, [42, 34, 22, 28, 30, 22, 28, 22, 15], { hand_to_hand: 'D' }, [], ['Club', 'hand_to_hand'], { grade: 'E', affinity: 'Fire Magic' }, 'A nuisance with a little magic.'],
        ['Bandit Mage', 8, [48, 34, 44, 38, 38, 26, 32, 34, 22], { mana_control: 'D' }, ['fire_minor'], ['Grimoire', 'mana_control'], { grade: 'D', affinity: 'Fire Magic' }, 'A first mission.'],
        ['Bandit Boss', 16, [68, 58, 58, 50, 48, 34, 56, 46, 40], { mana_control: 'C', reinforcement: 'C' }, ['earth_mid', 'crushing_blow'], ['Grimoire', 'mana_control'], { grade: 'C', affinity: 'Earth Magic' }, 'Hard for one new knight.'],
        ['Junior Magic Knight', 14, [54, 44, 54, 48, 50, 34, 42, 46, 38], { mana_control: 'C', reinforcement: 'D' }, ['wind_minor'], ['Grimoire', 'mana_control'], { grade: 'D', affinity: 'Wind Magic' }, 'Any squad, any mission.'],
        ['Senior Magic Knight', 26, [70, 58, 74, 66, 66, 42, 58, 64, 52], { mana_control: 'B', reinforcement: 'B' }, ['water_mid', 'mana_skin'], ['Grimoire', 'mana_control'], { grade: 'B', affinity: 'Water Magic' }, 'Knows the work.'],
        ['Diamond Soldier', 18, [60, 54, 58, 52, 50, 28, 56, 48, 30], { mana_control: 'C', creation: 'C' }, ['forged_arms'], ['Grimoire', 'mana_control'], { grade: 'C', affinity: 'Earth Magic' }, 'Drilled, and never alone.'],
        ['Midnight Sun Acolyte', 22, [60, 48, 70, 60, 62, 30, 46, 62, 36], { mana_control: 'B' }, ['light_mid'], ['Grimoire', 'mana_control'], { grade: 'C', affinity: 'Light Magic' }, 'A robe, a mask and a grudge.'],
        ['Dark Disciple', 34, [80, 68, 86, 74, 76, 26, 66, 74, 40], { mana_control: 'A', reinforcement: 'B' }, ['dark_major', 'mana_regeneration'], ['Grimoire', 'mana_control'], { grade: 'A', affinity: 'Dark Magic' }, 'Borrowed devil power. For a vice-captain.'],
        ['Mana Boar', 6, [58, 46, 10, 26, 42, 20, 36, 18, 10], { hand_to_hand: 'D' }, [], ['Tusks', 'hand_to_hand'], { grade: 'E', affinity: 'Earth Magic', mov: 3 }, 'Dinner, if it does not win.'],
        ['Mana Wolf', 9, [50, 46, 30, 42, 60, 24, 30, 26, 10], { hand_to_hand: 'C' }, [], ['Fangs', 'hand_to_hand'], { grade: 'D', affinity: 'Wind Magic', mov: 4 }, 'Hunts in packs.'],
        ['Carnivorous Vine', 12, [66, 48, 50, 44, 20, 20, 44, 40, 10], { mana_control: 'D' }, ['plant_minor', 'mana_regeneration'], ['Thorn Whip', 'hand_to_hand'], { grade: 'D', affinity: 'Plant Magic', mov: 1 }, 'Grows where a dungeon is.'],
        ['Dungeon Golem', 22, [88, 70, 30, 44, 26, 20, 80, 54, 10], { hand_to_hand: 'B', reinforcement: 'B' }, ['reinforced_guard'], ['Stone Fists', 'hand_to_hand'], { grade: 'C', affinity: 'Earth Magic', mov: 1 }, 'Magic goes in, fists do not.'],
        ['Fire Drake', 28, [90, 78, 76, 58, 62, 26, 72, 60, 20], { mana_control: 'B', hand_to_hand: 'B' }, ['fire_major'], ['Fangs', 'hand_to_hand'], { grade: 'B', affinity: 'Fire Magic', mov: 3 }, 'For a whole team.'],
        ['Lesser Devil', 30, [76, 74, 76, 66, 74, 10, 60, 60, 20], { mana_control: 'B', hand_to_hand: 'B' }, ['dark_mid', 'blood_feast'], ['Claws', 'hand_to_hand'], { grade: 'B', affinity: 'Dark Magic', mov: 3 }, 'From the first level below.'],
        ['High-Ranking Devil', 48, [96, 90, 96, 84, 90, 10, 82, 86, 40], { mana_control: 'S', hand_to_hand: 'A' }, ['dark_major', 'mana_zone', 'mana_regeneration'], ['Claws', 'hand_to_hand', 3], { grade: 'S', affinity: 'Dark Magic', mov: 4 }, 'Captains, and more than one of them.'],
    ],
};

/** The enemies a world comes with, shaped like the ones somebody makes (combat-generic.js). */
export function starterEnemies(typeId) {
    return (ROWS[typeId] || []).map(([name, level, stats, profs, abilities, [weapon, prof, power = 0], more, note]) => {
        const { mov, ...meta } = more;
        return {
            name, note, meta: { ...meta, level }, profs, abilities, weapon: { name: weapon, prof, power },
            stats: { ...Object.fromEntries(STATS[typeId].map((id, i) => [id, stats[i]])), ...(mov ? { mov } : {}) },
        };
    });
}
