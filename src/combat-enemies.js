/**
 * Enemies for everybody (fork): bandits, soldiers and monsters for each built-in world, ready to be picked in a fight.
 * They are shown until somebody changes the list; from then on the list is theirs (see genericClasses in combat-access.js).
 *
 * A boss (`boss: true` among the extra details) is marked as one and has a set of skills; `like` is whose map figure it borrows.
 * A row is: name, level, stats in the world's own order, skills, abilities, weapon [name, skill, extra power], extra details, note.
 * What each can take on is written in the note. Pure data.
 */
const STATS = {
    fe: ['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'cha'],
    bleach: ['offense', 'defense', 'mobility', 'kido', 'intellect', 'endurance', 'reiatsu'],
    bc: ['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'cha'],
    aot: ['hp', 'str', 'dex', 'con', 'int', 'wis', 'cha'],
};

const ROWS = {
    fe: [
        // School days: the scale the game starts its students on (Strength about 10), so a new class has a fair fight.
        ['Bandit', 1, [25, 10, 1, 6, 5, 3, 4, 1, 3], { axe: 'E' }, [], ['Training Axe', 'axe'], { class: 'Brigand' }, 'Alone, a fair first fight for a student.'],
        ['Bandit Archer', 1, [23, 9, 1, 8, 6, 4, 3, 2, 3], { bow: 'E' }, [], ['Training Bow', 'bow'], { class: 'Archer' }, 'Stays behind the axes.'],
        ['Thief', 2, [23, 9, 1, 8, 10, 7, 3, 2, 4], { sword: 'E' }, [], ['Iron Dagger', 'sword'], { class: 'Thief' }, 'Quick, and not one to stand and fight.'],
        ['Soldier', 2, [27, 10, 2, 7, 6, 4, 6, 2, 5], { lance: 'E+' }, [], ['Iron Lance', 'lance'], { class: 'Soldier' }, 'The rank and file of any army.'],
        ['Mage', 3, [22, 3, 11, 7, 6, 4, 3, 7, 5], { reason: 'E+' }, [], ['Fire', 'reason'], { class: 'Mage' }, 'Strikes from two tiles away.'],
        ['Priest', 3, [23, 3, 9, 7, 6, 6, 3, 9, 7], { faith: 'D' }, ['heal'], ['Nosferatu', 'faith'], { class: 'Priest' }, 'Keeps itself on its feet.'],
        ['Cavalier', 5, [29, 11, 2, 7, 8, 5, 7, 3, 6], { lance: 'D', riding: 'D' }, [], ['Iron Lance', 'lance'], { class: 'Cavalier' }, 'Covers ground fast.'],
        ['Pegasus Knight', 5, [26, 10, 5, 8, 11, 6, 5, 8, 7], { lance: 'D', flying: 'D' }, [], ['Iron Lance', 'lance'], { class: 'Pegasus Knight' }, 'Flies over everything. Fears arrows.'],
        ['Armored Knight', 6, [32, 12, 1, 6, 3, 4, 12, 2, 5], { lance: 'D', heavyArmor: 'D' }, [], ['Iron Lance', 'lance'], { class: 'Armored Knight' }, 'Bring magic, or a hammer.'],
        ['Bandit Chief', 6, [34, 14, 1, 8, 8, 5, 8, 3, 6], { axe: 'D' }, ['bombard'], ['Steel Axe', 'axe'], { class: 'Brigand' }, 'Leads a band. Hard for one student.'],
        ['Greatsword Soldier', 8, [36, 16, 2, 8, 6, 5, 10, 4, 6], { sword: 'D+' }, ['bombard'], ['Greatsword', 'sword', 2], { class: 'Mercenary' }, 'Slow, and one swing is enough. For two students.'],
        ['Giant Wolf', 3, [26, 10, 1, 8, 11, 4, 4, 2, 2], { brawling: 'E+' }, [], ['Fangs', 'brawling'], { class: 'Monster (Wolf)', mov: 3 }, 'Hunts in packs of three.'],
        ['Giant Bat', 4, [27, 10, 4, 9, 11, 4, 5, 5, 2], { brawling: 'D' }, [], ['Fangs', 'brawling'], { class: 'Monster (Flier)', mov: 3 }, 'Comes out at night, over any wall.'],
        ['Giant Bird', 6, [31, 12, 2, 9, 11, 4, 7, 5, 2], { brawling: 'D' }, [], ['Talons', 'brawling'], { class: 'Monster (Flier)', mov: 3 }, 'Flies. Arrows bring it down.'],
        ['Demonic Beast', 12, [70, 18, 8, 9, 7, 4, 14, 8, 2], { brawling: 'D+' }, [], ['Crushing Claws', 'brawling', 2], { class: 'Demonic Beast' }, 'Meant for a whole group of students.'],
        // The war: the scale of characters who have grown as far as they can.
        ['Veteran Soldier', 26, [76, 70, 14, 62, 56, 38, 66, 38, 40], { lance: 'B' }, ['tempest_lance'], ['Steel Lance', 'lance'], { class: 'Halberdier' }, 'War years. A match for nobody famous, a danger in numbers.'],
        ['Veteran Swordsman', 26, [72, 68, 14, 72, 72, 42, 54, 38, 42], { sword: 'B' }, ['windsweep'], ['Steel Sword', 'sword'], { class: 'Swordmaster' }, 'War years.'],
        ['Sniper', 26, [68, 68, 12, 80, 60, 42, 48, 36, 38], { bow: 'B' }, ['deadeye'], ['Steel Bow', 'bow'], { class: 'Sniper' }, 'War years.'],
        ['Warlock', 26, [64, 20, 78, 66, 54, 38, 34, 68, 42], { reason: 'B' }, ['thunder'], ['Thunder', 'reason'], { class: 'Warlock' }, 'War years.'],
        ['Paladin', 28, [80, 74, 20, 66, 66, 40, 64, 42, 48], { lance: 'B', riding: 'B' }, [], ['Silver Lance', 'lance'], { class: 'Paladin' }, 'War years. Shock cavalry.'],
        ['Fortress Knight', 28, [86, 76, 8, 54, 34, 34, 84, 30, 40], { axe: 'B', heavyArmor: 'B' }, ['fortress_stance'], ['Steel Axe', 'axe'], { class: 'Fortress Knight' }, 'War years. A wall that hits back.'],
        ['Wyvern Rider', 28, [80, 78, 10, 62, 64, 38, 68, 30, 42], { axe: 'B', flying: 'B' }, [], ['Steel Axe', 'axe'], { class: 'Wyvern Rider' }, 'War years. Bring a bow.'],
        ['Dark Mage of the Deep', 30, [72, 24, 84, 68, 60, 24, 42, 74, 30], { reason: 'A' }, ['fiery_blast'], ['Miasma', 'reason'], { class: 'Dark Bishop' }, 'Those who slither in the dark.'],
        ['Dire Wolf', 28, [78, 70, 8, 68, 84, 32, 48, 30, 14], { brawling: 'B' }, [], ['Fangs', 'brawling'], { class: 'Monster (Wolf)', mov: 3 }, 'War years. Grown fat on battlefields, and still in packs.'],
        ['Greater Demonic Beast', 36, [190, 104, 50, 66, 54, 26, 88, 60, 12], { brawling: 'A' }, ['pavise', 'fiery_blast'], ['Crushing Claws', 'brawling', 3], { class: 'Demonic Beast' }, 'War years. Meant for a whole group.'],
        // Bosses: each with skills of its own. The first two are for school days, the rest for the war.
        ['Bandit King', 10, [48, 18, 2, 12, 9, 6, 11, 5, 8], { axe: 'C' }, ['luna', 'wrath', 'fiery_blast', 'renewal'], ['Steel Axe', 'axe', 1], { class: 'Warrior', boss: true, like: 'Bandit Chief' }, 'Every band on the road answers to him. For a group of students.'],
        ['Black Rider', 16, [41, 17, 5, 12, 11, 5, 13, 8, 7], { lance: 'B', riding: 'C' }, ['luna', 'vantage', 'tempest_lance', 'pavise'], ['Steel Lance', 'lance', 2], { class: 'Paladin', boss: true, like: 'Cavalier' }, 'A masked rider who looks for strong opponents. For a group of students and their teacher.'],
        ['Enemy General', 36, [128, 78, 20, 63, 48, 36, 83, 44, 53], { axe: 'A', heavyArmor: 'A' }, ['luna', 'pavise', 'fiery_blast', 'dauntless', 'fortress_stance'], ['Silver Axe', 'axe', 2], { class: 'Great Knight', boss: true, like: 'Fortress Knight' }, 'War years. Commands the field and does not leave it.'],
        ['Blade Saint', 37, [120, 81, 22, 86, 85, 46, 61, 48, 53], { sword: 'A' }, ['sol', 'vantage', 'windsweep', 'frenzied_slash', 'quick_riposte'], ['Silver Sword', 'sword', 2], { class: 'Swordmaster', boss: true, like: 'Veteran Swordsman' }, 'War years. Heals on every cut that lands well.'],
        ['Archmage of the Deep', 38, [103, 23, 80, 69, 57, 26, 46, 77, 36], { reason: 'A' }, ['sol', 'aegis', 'meteor', 'thoron', 'miracle'], ['Miasma', 'reason', 2], { class: 'Gremory', boss: true, like: 'Dark Mage of the Deep' }, 'War years. Rains fire on whole groups.'],
        ['Ancient Demonic Beast', 42, [230, 110, 60, 76, 58, 28, 98, 74, 12], { brawling: 'A' }, ['luna', 'pavise', 'aegis', 'renewal', 'bombard'], ['Crushing Claws', 'brawling', 4], { class: 'Demonic Beast', boss: true, like: 'Greater Demonic Beast' }, 'War years. Meant for a whole army\'s best.'],
        ['Golem', 38, [170, 104, 20, 66, 36, 24, 102, 62, 10], { lance: 'A' }, ['pavise', 'aegis'], ['Stone Lance', 'lance'], { class: 'Golem', mov: 1 }, 'Ancient guardian of the monastery. War years.'],
    ],
    bleach: [
        ['Hollow Spawn', 12, [25, 20, 33, 16, 13, 21, 18], { hand_to_hand: 'D' }, [], ['Teeth', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'Small, many, and a risk to people without powers.'],
        ['Hollow', 20, [31, 30, 30, 21, 16, 31, 25], { hand_to_hand: 'C' }, [], ['Claws', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'What a new Soul Reaper is sent after.'],
        ['Clawed Hollow', 22, [37, 27, 37, 18, 18, 28, 25], { hand_to_hand: 'C' }, ['iron_fist'], ['Hooked Claws', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 3 }, 'All blades and hurry.'],
        ['Toad Hollow', 24, [34, 40, 21, 25, 15, 44, 30], { hand_to_hand: 'C' }, ['hollow_regeneration'], ['Tongue', 'hand_to_hand'], { faction: 'Arrancar', tier: 'D', mov: 2 }, 'Slow, and takes a long time to put down.'],
        ['Scythe Hollow', 25, [43, 30, 38, 27, 26, 32, 34], { hand_to_hand: 'C' }, ['bloodlust'], ['Bone Scythe', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Feeds on what it cuts.'],
        ['Beaked Hollow', 26, [40, 38, 40, 38, 38, 38, 40], { bala: 'C' }, [], ['Beak', 'bala'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Spits bolts from a distance.'],
        ['Tentacle Hollow', 27, [45, 43, 32, 43, 45, 49, 45], { hand_to_hand: 'C' }, ['combat_instinct'], ['Tendril Whip', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 2 }, 'Reaches further than it looks.'],
        ['Serpent Hollow', 28, [47, 39, 45, 30, 30, 40, 39], { hand_to_hand: 'B' }, [], ['Fangs', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 3 }, 'Comes up out of its own shadow.'],
        ['Stalker Hollow', 30, [53, 46, 53, 33, 39, 46, 44], { hand_to_hand: 'B' }, ['riposte_step'], ['Talons', 'hand_to_hand'], { faction: 'Arrancar', tier: 'C', mov: 3 }, 'Old enough to be cunning. For a seated officer.'],
        ['Gillian', 34, [53, 58, 23, 58, 19, 73, 66], { cero: 'B' }, ['cero_debil', 'hierro'], ['Cero', 'cero', 2], { faction: 'Arrancar', tier: 'B', mov: 1 }, 'A Menos Grande: slow, huge, and it has a cero. For a lieutenant.'],
        ['Adjuchas', 42, [78, 76, 74, 69, 69, 78, 80], { cero: 'B', hand_to_hand: 'A' }, ['cero_debil', 'hierro'], ['Claws', 'hand_to_hand', 4], { faction: 'Arrancar', tier: 'A', mov: 3 }, 'Thinks, leads and hunts. For a lieutenant with help.'],
        ['Vasto Lorde', 54, [100, 96, 99, 99, 94, 99, 100], { cero: 'S', hand_to_hand: 'A', sonido: 'S' }, ['gran_rey_cero', 'hierro', 'hollow_regeneration'], ['Claws', 'hand_to_hand', 7], { faction: 'Arrancar', tier: 'S' }, 'Captains only.'],
        // Bosses: each with skills of its own.
        ['Hollow Pack Leader', 32, [58, 50, 54, 44, 46, 56, 50], { hand_to_hand: 'B', cero: 'C' }, ['bloodlust', 'hollow_regeneration', 'riposte_step', 'cero_debil'], ['Talons', 'hand_to_hand', 1], { faction: 'Arrancar', tier: 'B', mov: 3, boss: true, like: 'Stalker Hollow' }, 'The one the others follow. For a seated officer with help.'],
        ['Menos Overlord', 44, [82, 84, 56, 80, 60, 92, 88], { cero: 'A', hand_to_hand: 'B' }, ['hierro', 'hollow_regeneration', 'cero_sincronizado', 'cero_oscuras', 'tough_a'], ['Cero', 'cero', 4], { faction: 'Arrancar', tier: 'A', mov: 1, boss: true, like: 'Gillian' }, 'A Gillian that ate the rest of its forest. For lieutenants, or a captain.'],
        ['Arrancar Commander', 52, [91, 89, 91, 87, 82, 91, 91], { zanjutsu: 'A', cero: 'A', sonido: 'A' }, ['hierro', 'reiatsu_burst', 'desperate_flash', 'cero_oscuras', 'gran_rey_cero'], ['Zanpakutō', 'zanjutsu', 3], { faction: 'Arrancar', tier: 'S', boss: true, like: 'Arrancar Soldier' }, 'Has soldiers in white of its own. For captains.'],
        ['Renegade Captain', 52, [89, 84, 87, 89, 87, 84, 89], { zanjutsu: 'S', kido: 'A', bakudo: 'A', hoho: 'A' }, ['shunpo', 'reiatsu_burst', 'berserk_reiatsu', 'hado_raikoho', 'danku'], ['Zanpakutō', 'zanjutsu', 3], { faction: 'Shinigami', tier: 'S', boss: true, like: 'Seated Soul Reaper' }, 'Left the Thirteen with everything they taught. For captains.'],
        ['Soul Reaper Recruit', 20, [29, 27, 30, 27, 29, 29, 27], { zanjutsu: 'D', kido: 'D', bakudo: 'E' }, [], ['Asauchi', 'zanjutsu'], { faction: 'Shinigami', tier: 'D' }, 'Fresh from the academy.'],
        ['Seated Soul Reaper', 32, [49, 46, 49, 46, 46, 48, 48], { zanjutsu: 'B', kido: 'C', bakudo: 'C', hoho: 'B' }, [], ['Zanpakutō', 'zanjutsu'], { faction: 'Shinigami', tier: 'C' }, 'An officer of the Thirteen.'],
        ['Arrancar Soldier', 36, [56, 56, 56, 51, 45, 56, 55], { zanjutsu: 'B', bala: 'C', sonido: 'B' }, ['hierro'], ['Zanpakutō', 'zanjutsu'], { faction: 'Arrancar', tier: 'B' }, 'A nameless number in white.'],
        ['Quincy Soldat', 34, [39, 42, 51, 58, 53, 44, 51], { archery: 'B', hirenkyaku: 'C' }, ['heilig_pfeil'], ['Spirit Bow', 'archery'], { faction: 'Quincy', tier: 'B' }, 'Shoots in ranks. Get close.'],
    ],
    bc: [
        // Bosses: each with skills of its own.
        ['Dungeon Warden', 28, [104, 82, 60, 58, 44, 24, 88, 68, 14], { hand_to_hand: 'B', reinforcement: 'B', mana_control: 'B' }, ['earth_major', 'crushing_blow', 'mana_regeneration', 'mana_sensing'], ['Stone Fists', 'hand_to_hand', 1], { grade: 'B', affinity: 'Earth Magic', mov: 2, boss: true, like: 'Dungeon Golem' }, 'Stands before the treasure room. For a whole team.'],
        ['Midnight Sun Commander', 38, [86, 70, 92, 82, 86, 38, 68, 82, 56], { mana_control: 'A', reinforcement: 'B' }, ['light_major', 'mana_surge', 'counter_spell', 'ki_sense', 'barrier_dome'], ['Grimoire', 'mana_control', 2], { grade: 'A', affinity: 'Light Magic', boss: true, like: 'Midnight Sun Acolyte' }, 'Acolytes kneel to this one. For a vice-captain and company.'],
        ['Fallen Captain', 46, [91, 78, 93, 87, 85, 39, 78, 85, 62], { mana_control: 'S', reinforcement: 'A', hand_to_hand: 'A' }, ['fire_major', 'mana_surge', 'last_stand', 'mana_sensing', 'elemental_barrier'], ['Grimoire', 'mana_control', 3], { grade: 'S', affinity: 'Fire Magic', boss: true, like: 'Senior Magic Knight' }, 'Once wore a captain\'s cloak. For captains.'],
        ['Arch-Devil', 56, [100, 96, 100, 90, 94, 10, 90, 92, 50], { mana_control: 'S', hand_to_hand: 'S' }, ['dark_major', 'blood_feast', 'mana_surge', 'mana_regeneration', 'counter_spell'], ['Claws', 'hand_to_hand', 4], { grade: 'S', affinity: 'Dark Magic', mov: 4, boss: true, like: 'High-Ranking Devil' }, 'Several captains, and a prayer.'],
        ['Village Thug', 3, [42, 34, 22, 28, 30, 22, 28, 22, 15], { hand_to_hand: 'D' }, [], ['Club', 'hand_to_hand'], { grade: 'E', affinity: 'Fire Magic' }, 'A nuisance with a little magic.'],
        ['Bandit Mage', 8, [48, 34, 44, 38, 38, 26, 32, 34, 22], { mana_control: 'D' }, ['fire_minor'], ['Grimoire', 'mana_control'], { grade: 'D', affinity: 'Fire Magic' }, 'A first mission.'],
        ['Bandit Boss', 16, [68, 58, 58, 50, 48, 34, 56, 46, 40], { mana_control: 'C', reinforcement: 'C' }, ['earth_mid', 'crushing_blow', 'surpassing_limits'], ['Grimoire', 'mana_control'], { grade: 'C', affinity: 'Earth Magic', boss: true }, 'Hard for one new knight.'],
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
    aot: [
        ['Crawler Titan', 1, [30, 17, 14, 13, 3, 8, 3], { close: 'Trained' }, ['titan_small', 'titan_lunge', 'titan_swipe'], ['Titan Reach', 'close', 5], { id: 'crawler-titan', titan_size: 'Small', titan_height: 3, mov: 3 }, '3 m, on all fours, quick. For two soldiers.'],
        ['Scrambler Titan', 1, [34, 18, 14, 14, 3, 8, 3], { close: 'Trained' }, ['titan_small', 'titan_swipe', 'titan_grab'], ['Titan Reach', 'close', 5], { id: 'scrambler-titan', titan_size: 'Small', titan_height: 5, mov: 2 }, '5 m, long arms, uneven gait. For two soldiers.'],
        ['Roaming Titan', 1, [45, 19, 12, 16, 3, 8, 3], { close: 'Proficient' }, ['titan_medium', 'titan_grab', 'titan_swipe'], ['Titan Reach', 'close', 5], { id: 'roaming-titan', titan_size: 'Medium', titan_height: 7, mov: 2 }, '7 m, steady. It bares its back when it reaches. For three soldiers.'],
        ['Loping Titan', 1, [46, 18, 13, 15, 3, 8, 3], { close: 'Proficient' }, ['titan_medium', 'titan_lunge', 'titan_grab'], ['Titan Reach', 'close', 5], { id: 'loping-titan', titan_size: 'Medium', titan_height: 9, mov: 3 }, '9 m, an Abnormal that runs. For three or four soldiers.'],
        ['Heavy Titan', 1, [60, 19, 8, 17, 3, 8, 3], { close: 'Proficient' }, ['titan_large', 'titan_stomp', 'titan_swipe'], ['Titan Reach', 'close', 5], { id: 'heavy-titan', titan_size: 'Large', titan_height: 12, mov: 1 }, '12 m, broad and slow to turn. For four soldiers.'],
        ['Longreach Titan', 1, [64, 19, 9, 17, 3, 8, 3], { close: 'Proficient' }, ['titan_large', 'titan_grab', 'titan_stomp'], ['Titan Reach', 'close', 5], { id: 'longreach-titan', titan_size: 'Large', titan_height: 15, mov: 2 }, '15 m, long arms. For four soldiers.'],
        ['Smiling Titan', 1, [62, 19, 9, 17, 3, 8, 3], { close: 'Proficient' }, ['titan_large', 'titan_grab', 'titan_swipe'], ['Titan Reach', 'close', 5], { id: 'smiling-titan', titan_size: 'Large', titan_height: 14, mov: 2 }, '14 m, and it never stops smiling. For four soldiers.'],
        // Bosses: each with skills of its own. A Titan still only falls to its nape.
        ['Pack-Leader Titan', 1, [60, 20, 14, 17, 6, 10, 3], { close: 'Proficient' }, ['titan_medium', 'titan_lunge', 'titan_grab', 'titan_swipe', 'titan_stomp'], ['Titan Reach', 'close', 6], { id: 'pack-leader-titan', titan_size: 'Medium', titan_height: 10, mov: 3, boss: true, like: 'Loping Titan' }, '10 m, an Abnormal that others trail behind. For a full squad.'],
        ['Towering Abnormal', 1, [84, 21, 10, 19, 5, 9, 3], { close: 'Advanced' }, ['titan_large', 'titan_lunge', 'titan_grab', 'titan_stomp', 'titan_swipe'], ['Titan Reach', 'close', 6], { id: 'towering-abnormal', titan_size: 'Large', titan_height: 17, mov: 2, boss: true, like: 'Longreach Titan' }, '17 m, and it leaps. For two squads.'],
        ['Interior Squad Captain', 1, [46, 15, 18, 15, 14, 15, 13], { odm: 'Elite', guns: 'Elite', close: 'Advanced' }, ['pistol_volley', 'eye_shot', 'squad_call', 'field_medicine'], ['Anti-Personnel ODM Pistols', 'guns', 4], { id: 'interior-captain', boss: true, like: 'Interior Squad Gunner' }, 'Has hunted soldiers for years. For a veteran squad.'],
        ['Marleyan Commander', 1, [46, 15, 16, 16, 15, 16, 17], { guns: 'Elite', close: 'Advanced' }, ['eye_shot', 'squad_call', 'field_medicine'], ['Marleyan Rifle', 'guns', 6], { id: 'marleyan-commander', boss: true, like: 'Marleyan Soldier' }, 'Never fights without a line of rifles.'],
        ['Trainee', 1, [26, 11, 12, 12, 10, 11, 10], { odm: 'Trained', blades: 'Trained', close: 'Trained' }, ['odm_guard', 'nape_strike'], ['ODM Blades', 'blades', 1], { id: 'trainee' }, 'Fresh from the training corps.'],
        ['Garrison Soldier', 1, [30, 12, 13, 13, 11, 12, 11], { odm: 'Proficient', blades: 'Trained', close: 'Trained' }, ['odm_guard', 'nape_strike'], ['ODM Blades', 'blades', 2], { id: 'garrison-soldier' }, 'Holds the wall.'],
        ['Survey Scout', 1, [33, 13, 15, 14, 11, 13, 11], { odm: 'Advanced', blades: 'Proficient', close: 'Proficient' }, ['odm_guard', 'nape_strike', 'squad_call'], ['ODM Blades', 'blades', 2], { id: 'survey-scout' }, 'Lived through at least one expedition.'],
        ['Military Policeman', 1, [29, 12, 12, 12, 11, 11, 11], { guns: 'Trained', close: 'Trained' }, ['eye_shot'], ['Long Gun', 'guns', 4], { id: 'military-police' }, 'A long gun and little practice.'],
        ['Interior Squad Gunner', 1, [33, 13, 15, 14, 12, 13, 10], { odm: 'Advanced', guns: 'Advanced', close: 'Proficient' }, ['odm_guard', 'pistol_volley', 'eye_shot'], ['Anti-Personnel ODM Pistols', 'guns', 3], { id: 'interior-gunner' }, 'Anti-personnel ODM gear. Trained to hunt soldiers.'],
        ['Marleyan Soldier', 1, [30, 12, 13, 13, 11, 12, 10], { guns: 'Proficient', close: 'Trained' }, ['eye_shot'], ['Marleyan Rifle', 'guns', 5], { id: 'marleyan-soldier' }, 'A rifleman from across the sea.'],
        ['Underground Thug', 1, [26, 12, 12, 12, 9, 10, 9], { close: 'Trained' }, [], ['Knife', 'close', 1], { id: 'underground-thug' }, 'A knife and nothing to lose.'],
    ],
};

/** The enemies a world comes with, shaped like the ones somebody makes (combat-generic.js). */
export function starterEnemies(typeId) {
    return (ROWS[typeId] || []).map(([name, level, stats, profs, abilities, [weapon, prof, power = 0], more, note]) => {
        const { id, mov, boss, like, ...meta } = more;
        return {
            ...(id ? { id } : {}), ...(boss ? { boss } : {}), ...(like ? { like } : {}), name, note, meta: { ...meta, level }, profs, abilities, weapon: { name: weapon, prof, power },
            stats: { ...Object.fromEntries(STATS[typeId].map((id, i) => [id, stats[i]])), ...(mov ? { mov } : {}) },
        };
    });
}
