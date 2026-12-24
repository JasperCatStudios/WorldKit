/**
 * The missions each world comes with (fork), and what it calls them. Pure data, read by mission-data.js. The enemies are
 * the world's own generic ones (combat-enemies.js, or the list of a world somebody made), by id.
 *
 * No maps here: one is drawn for every run (mission-climb.js).
 */

const item = (name, kind, note, weight = 1, min = 1, max = min) => ({ item: name, kind, note, weight, min, max });
const way = (label, test, good, bad) => ({ label, test, good, bad });

/** Things any dungeon has. A world puts its own beside them. */
const EVENTS = [
    { text: 'A heavy door blocks the way to a side room. The wood is old, the iron is not.', options: [
        way('Force it open', 'force', { text: 'It gives with a crack. Somebody left in a hurry and left things behind.', loot: true }, { text: 'It holds, and a shoulder pays for it.', hurt: 0.1 }),
        way('Work the lock', 'quick', { text: 'A click, and it swings open without a sound.', loot: true }, { text: 'The lock jams for good.' }),
        way('Leave it', '', { text: 'Some doors are shut for a reason.' }, {}),
    ] },
    { text: 'Somebody is lying against the wall, hurt and alone.', options: [
        way('Calm them and see to the wound', 'charm', { text: 'They breathe easier, and share what they had with them.', loot: true }, { text: 'They panic, and the noise carries.', fight: true }),
        way('Carry them out of danger', 'tough', { text: 'It is a long way back and forth, but they are safe.', heal: 0.05 }, { text: 'They are safe. Your back is not.', hurt: 0.1 }),
    ] },
    { text: 'The floor ahead has fallen in. Something glints on the far side.', options: [
        way('Jump across', 'quick', { text: 'A clean landing, and it was worth the jump.', loot: true }, { text: 'A short fall and a hard landing.', hurt: 0.12 }),
        way('Look for the safe way round', 'wits', { text: 'There is a ledge, if you know where to look.', loot: true }, { text: 'An hour of looking, and nothing.' }),
    ] },
    { text: 'Tracks cross the path here. They are fresh.', options: [
        way('Read them and lie in wait', 'wits', { text: 'They walk right past you, and drop something as they run.', loot: true }, { text: 'They were waiting for you instead.', fight: true }),
        way('Move on quietly', 'quick', { text: 'Not a sound. There is time to catch your breath.', heal: 0.1 }, { text: 'A stone rolls. Heads turn.', fight: true }),
    ] },
    { text: 'A spring of clear water runs out of the rock.', options: [
        way('Drink', 'tough', { text: 'Cold and clean. Everybody feels better for it.', heal: 0.2 }, { text: 'It was not clean.', hurt: 0.08 }),
        way('Look where it comes from first', 'wits', { text: 'Safe, and there is something wedged under the stone.', heal: 0.1, loot: true }, { text: 'Hard to say. Better not.' }),
    ] },
    { text: 'Loose rock above, and it has begun to move.', options: [
        way('Hold it while the others pass', 'force', { text: 'Everybody is through, and the slide has laid something bare.', loot: true }, { text: 'It holds long enough, but only just.', hurt: 0.15 }),
        way('Run', 'quick', { text: 'The dust settles behind you.' }, { text: 'Almost fast enough.', hurt: 0.12 }),
    ] },
];

export const MISSION_PACKS = Object.freeze({
    bc: {
        words: { title: 'Dungeon raids', one: 'Dungeon raid', rest: 'Mana spring', ratings: { S: '5 stars', A: '4 stars', B: '3 stars', C: '2 stars', D: '1 star' } },
        shared: {
            hours: 24, goal: 'Good deeds for the squad', events: [...EVENTS,
                { text: 'A seal of old magic hums on the wall. The mana around it is thick.', options: [
                    way('Break the seal', 'force', { text: 'It bursts, and a hidden niche opens.', loot: true }, { text: 'It bursts in your face.', hurt: 0.14 }),
                    way('Read the runes', 'wits', { text: 'The words come together. The wall folds away.', loot: true }, { text: 'The runes fade before the last line.' }),
                ] }],
            loot: [item('Mana Crystal', 'Material', 'Hums faintly in the hand.', 4, 1, 2), item('Healing Potion', 'Potion', 'A red draught that closes small wounds.', 3), item('Magic Tool Parts', 'Material', 'For somebody who builds magic tools.', 2, 1, 2), item('Old Yul Coins', 'Treasure', 'Worth something to a collector.', 2, 2, 6)],
            rare: [item('Loose Grimoire Page', 'Treasure', 'A page of a spell nobody has cast for a long time.', 3), item('Magic Tool: Sealing Lantern', 'Tool', 'Keeps small spirits away while it burns.', 1), item('Dungeon Relic', 'Treasure', 'The Magic Knights pay well for these.', 2)],
        },
        missions: [
            { id: 'boar-hollow', name: 'The Boar Hollow', level: 8, look: 'forest', fightMaps: ['forest', 'plains'], blurb: 'Mana beasts have nested under a village wood, and the harvest cannot wait.', enemies: [{ id: 'mana-boar', weight: 3 }, { id: 'mana-wolf', weight: 3 }, { id: 'village-thug', weight: 1 }], boss: { id: 'carnivorous-vine' } },
            { id: 'newfound-dungeon', name: 'A Dungeon Come to Light', level: 20, look: 'stone', fightMaps: ['cave', 'dungeon', 'ruin', 'fort'], blurb: 'It rose out of the ground overnight on the border. Diamond is on its way too.', enemies: [{ id: 'carnivorous-vine', weight: 3, max: 2 }, { id: 'diamond-soldier', weight: 3 }, { id: 'dungeon-golem', weight: 1, max: 1 }, { id: 'mana-wolf', weight: 2 }], boss: { id: 'fire-drake', guards: 0 } },
            { id: 'masks-in-the-mist', name: 'Masks in the Mist', level: 30, look: 'sand', fightMaps: ['fort', 'ruin', 'pass'], blurb: 'Acolytes have gathered at a ruin where the mist never lifts. Something answers them.', enemies: [{ id: 'midnight-sun-acolyte', weight: 4 }, { id: 'dark-disciple', weight: 1, max: 1 }, { id: 'bandit-mage', weight: 2 }], boss: { id: 'lesser-devil' } },
        ],
    },
    bleach: {
        words: { title: 'Hollow hunts', one: 'Hollow hunt', rest: 'Quiet corner', event: 'A presence' },
        shared: {
            hours: 6, goal: 'Souls protected', loot: [item('Soul Candy', 'Item', 'One tablet, one soul out of its body.', 3), item('Spirit Particles', 'Material', 'Gathered reishi in a small jar.', 4, 1, 3), item('Hollow Mask Shard', 'Material', 'White, and lighter than bone.', 3, 1, 2), item('Bandages', 'Medicine', 'From the Fourth Division.', 2, 1, 2)],
            rare: [item('Whole Hollow Mask', 'Treasure', 'It did not break. Twelfth Division would like a word.', 2), item('Dense Reishi Crystal', 'Material', 'Heavy with spirit energy.', 2), item('Reward Writ', 'Document', 'Good for a bounty in the Seireitei.', 1)],
            events: [
                { text: 'A lost soul stands at the crossing, its chain already short.', options: [
                    way('Talk to it until it is ready', 'charm', { text: 'It smiles, and lets go.', heal: 0.05 }, { text: 'It does not hear you, but something else does.', fight: true }),
                    way('Get it away from here', 'quick', { text: 'Safe, and in time.', loot: true }, { text: 'A claw comes out of the dark first.', hurt: 0.1 }),
                ] },
                { text: 'A child who can see you is standing where the hunt will pass.', options: [
                    way('Send it home', 'charm', { text: 'It nods, and presses something into your hand.', loot: true }, { text: 'It screams.', fight: true }),
                    way('Stand between it and the dark', 'tough', { text: 'Nothing gets past you.' }, { text: 'Nothing gets past you. Not all of it bounces off.', hurt: 0.12 }),
                ] },
                { text: 'The air tears a little. Something is trying to come through.', options: [
                    way('Force it shut', 'force', { text: 'It closes with a sound like cloth.', loot: true }, { text: 'It opens instead.', fight: true }),
                    way('Work out what it is following', 'wits', { text: 'A lure, hidden under the kerb. Broken now.', loot: true }, { text: 'Too late to tell.', hurt: 0.08 }),
                ] },
                { text: 'A plus is bound to the place where it died, and will not leave.', options: [
                    way('Find what it is waiting for', 'wits', { text: 'A letter, under the floor. It reads it, and goes.', loot: true }, { text: 'It cannot remember either.' }),
                    way('Perform the burial', '', { text: 'A tap on the forehead, and light.' }, {}),
                ] },
            ],
        },
        missions: [
            { id: 'night-patrol', name: 'Night Patrol', level: 20, look: 'town', fightMaps: ['town', 'street', 'karakura', 'plains'], blurb: 'Too many hollows for one quiet town. Something is drawing them in.', enemies: [{ id: 'hollow-spawn', weight: 3 }, { id: 'hollow', weight: 3 }, { id: 'clawed-hollow', weight: 1 }], boss: { id: 'serpent-hollow' } },
            { id: 'rukongai-lanterns', name: 'Lanterns Out in Rukongai', level: 25, look: 'town', fightMaps: ['rukongai', 'village', 'town', 'street'], blurb: 'In one of the far districts the lanterns go out house by house, and nobody says who was inside.', enemies: [{ id: 'hollow', weight: 3 }, { id: 'clawed-hollow', weight: 3 }, { id: 'toad-hollow', weight: 1 }, { id: 'scythe-hollow', weight: 1, max: 1 }], boss: { id: 'tentacle-hollow' },
                events: [
                    { text: 'An old man will not open his door. Something is breathing on the roof above him.', options: [
                        way('Talk him out quietly', 'charm', { text: 'He comes, and brings what he had hidden.', loot: true }, { text: 'He shouts. The roof answers.', fight: true }),
                        way('Go up and look', 'quick', { text: 'Gone already. It left something behind.', loot: true }, { text: 'It was waiting for that.', hurt: 0.1 }),
                    ] },
                    { text: 'Three children are drawing water, and none of them will say why they are alone.', options: [
                        way('Carry the buckets for them', 'force', { text: 'They share their food with you.', heal: 0.08 }, { text: 'The well is deeper than your back is strong.', hurt: 0.06 }),
                        way('Ask what they saw', 'wits', { text: 'They show you where it sleeps by day, and what it keeps there.', loot: true }, { text: 'They run.' }),
                        way('See them to the next district', '', { text: 'Nobody goes missing on this street tonight.' }, {}),
                    ] },
                    { text: 'A lantern still burns in an empty house. It smells of nothing at all.', options: [
                        way('Put it out', 'tough', { text: 'The cold runs up your arm and stops there. It was a lure.', loot: true }, { text: 'The cold does not stop.', hurt: 0.12 }),
                        way('Leave it burning', '', { text: 'Some lights are better watched from outside.' }, {}),
                    ] },
                ] },
            { id: 'mask-factory', name: 'The Empty Hospital', level: 28, look: 'stone', fightMaps: ['hospital', 'fort', 'town'], blurb: 'Nobody has gone in for years. This month, nobody has come out.', enemies: [{ id: 'scythe-hollow', weight: 2 }, { id: 'beaked-hollow', weight: 2 }, { id: 'toad-hollow', weight: 1 }, { id: 'tentacle-hollow', weight: 2 }], boss: { id: 'gillian', guards: 1 } },
            { id: 'cedar-woods', name: 'The Woods Past the Last District', level: 32, look: 'forest', fightMaps: ['forest', 'woods', 'trees', 'plains'], blurb: 'The road out of Rukongai ends among cedars. A patrol went in to find out what the hollows are fleeing from.', enemies: [{ id: 'stalker-hollow', weight: 3 }, { id: 'serpent-hollow', weight: 2 }, { id: 'beaked-hollow', weight: 2 }, { id: 'scythe-hollow', weight: 1 }], boss: { id: 'gillian', guards: 1 },
                events: [
                    { text: 'A small shrine leans under the roots. Its rope has been bitten through.', options: [
                        way('Tie the rope again', 'quick', { text: 'The wood goes quiet around you.', heal: 0.08 }, { text: 'It snaps, and the quiet with it.', fight: true }),
                        way('Read the old seal', 'wits', { text: 'It says what was kept here, and where the offerings are.', loot: true }, { text: 'It is worn to nothing.' }),
                    ] },
                    { text: 'A Soul Reaper of the lost patrol sits against a cedar, sword across the knees.', options: [
                        way('Bind the wounds', 'wits', { text: 'You get a nod, and what is left of the supplies.', loot: true }, { text: 'It takes long, and something hears it.', fight: true }),
                        way('Carry the wounded to the road', 'force', { text: 'Light, for somebody so stubborn.' }, { text: 'Not light at all.', hurt: 0.08 }),
                        way('Send a hell butterfly', '', { text: 'The Fourth Division is on its way.' }, {}),
                    ] },
                    { text: 'The path forks around a tree with claw marks far above your head.', options: [
                        way('Climb up and look', 'quick', { text: 'From here you see it, and it does not see you. There is a nest too.', loot: true }, { text: 'The branch goes first.', hurt: 0.1 }),
                        way('Go by the feeling of it', 'tough', { text: 'The pressure is worse to the left. You go right.' }, { text: 'It is on both sides.', fight: true }),
                    ] },
                ] },
            { id: 'white-sands', name: 'Under the White Sands', level: 38, look: 'sand', fightMaps: ['hueco', 'desert', 'sand', 'pass'], blurb: 'The forest of Menos has a floor, and something has begun to rule it.', enemies: [{ id: 'stalker-hollow', weight: 3 }, { id: 'serpent-hollow', weight: 2 }, { id: 'gillian', weight: 1, max: 1 }], boss: { id: 'adjuchas' } },
        ],
    },
    aot: {
        words: { title: 'Expeditions', one: 'Expedition', rest: 'Supply stop', event: 'Decision', treasure: 'Abandoned supplies', boss: 'Target' },
        shared: {
            hours: 48, goal: 'Lives brought home', loot: [item('Gas Canister', 'Supplies', 'Full, and the valve still works.', 4), item('Spare Blades', 'Supplies', 'A pair, still sharp.', 4, 1, 2), item('Field Rations', 'Food', 'Hard, dry and very welcome.', 3, 1, 3), item('Bandages', 'Medicine', 'Clean ones.', 2, 1, 2)],
            rare: [item('Thunder Spear Parts', 'Material', 'Headquarters has been asking for these.', 1), item('Field Notes on Titans', 'Document', 'Somebody wrote until the end.', 3), item('Officer\'s Medal', 'Treasure', 'It should go home to a family.', 2)],
            events: [
                { text: 'A flare goes up on the right flank. Red smoke.', options: [
                    way('Ride to help', 'quick', { text: 'You are there in time, and they share what they carry.', loot: true }, { text: 'You are there. So are they.', fight: true }),
                    way('Hold formation', 'wits', { text: 'The formation turns as one, and nobody is lost.', heal: 0.05 }, { text: 'The smoke thins out, and nobody answers.' }),
                ] },
                { text: 'A supply cart lies on its side, the horse still in harness.', options: [
                    way('Right the cart', 'force', { text: 'Up it goes, and most of the load is whole.', loot: true }, { text: 'The axle snaps back.', hurt: 0.1 }),
                    way('Calm the horse first', 'charm', { text: 'She stands still for you, and there is time to unload.', loot: true }, { text: 'She bolts, and the noise carries.', fight: true }),
                ] },
                { text: 'Three scouts are sheltering in a cellar. One of them cannot walk.', options: [
                    way('Carry him', 'tough', { text: 'He is lighter than he looks, and he knows a short way.', heal: 0.05 }, { text: 'It is a long way with that weight.', hurt: 0.1 }),
                    way('Talk them into moving', 'charm', { text: 'They get up. All three.', loot: true }, { text: 'They will not leave him, and they will not be quiet.', fight: true }),
                ] },
                { text: 'The bridge is half gone, and the river is high.', options: [
                    way('Swing across on the gear', 'quick', { text: 'Anchors hold. Everybody is over.' }, { text: 'An anchor slips.', hurt: 0.12 }),
                    way('Look for a ford', 'wits', { text: 'Shallow water, and an old camp beside it.', loot: true }, { text: 'Wet to the neck and none the wiser.', hurt: 0.05 }),
                ] },
            ],
        },
        missions: [
            { id: 'first-ride', name: 'Beyond the Gate', level: 1, look: 'forest', fightMaps: ['plains', 'forest', 'field'], blurb: 'A short ride out to a village that stopped sending word.', enemies: [{ id: 'crawler-titan', weight: 3 }, { id: 'scrambler-titan', weight: 3 }, { id: 'roaming-titan', weight: 1, max: 1 }], boss: { id: 'loping-titan', guards: 0 } },
            { id: 'giant-trees', name: 'The Forest of Giant Trees', level: 2, look: 'forest', fightMaps: ['forest', 'trees'], blurb: 'High branches, long lines, and something large between the trunks.', enemies: [{ id: 'roaming-titan', weight: 3, max: 2 }, { id: 'loping-titan', weight: 2, max: 1 }, { id: 'scrambler-titan', weight: 3 }], boss: { id: 'longreach-titan', guards: 0 } },
            { id: 'fallen-district', name: 'The Fallen District', level: 3, look: 'town', fightMaps: ['town', 'street', 'fort'], blurb: 'The supply depot is still full. So are the streets.', enemies: [{ id: 'roaming-titan', weight: 3, max: 2 }, { id: 'heavy-titan', weight: 1, max: 1 }, { id: 'crawler-titan', weight: 2 }], boss: { id: 'smiling-titan', guards: 1 } },
        ],
    },
    fe: {
        words: { title: 'Missions', one: 'Monthly mission', rest: 'Camp', ratings: { S: 'Splendid', A: 'Excellent', B: 'Well done', C: 'Passable', D: 'We shall speak later' } },
        shared: {
            hours: 24, goal: 'People helped', events: EVENTS,
            loot: [item('Smithing Stone', 'Material', 'For mending and forging.', 4, 1, 2), item('Vulnerary', 'Medicine', 'Closes a wound in the field.', 3), item('Iron Ore', 'Material', 'Rough, but sound.', 2, 1, 3), item('Provisions', 'Food', 'Bread, cheese and something dried.', 2, 1, 2)],
            rare: [item('Black-Sand Steel', 'Material', 'A smith would trade a good deal for this.', 2), item('Steel Sword', 'Weapon', 'Well kept.', 1), item('Bullion', 'Treasure', 'Heavy, and worth its weight.', 2)],
        },
        missions: [
            { id: 'bandits-on-the-road', name: 'Bandits on the Road', level: 3, look: 'forest', fightMaps: ['plains', 'forest', 'pass'], blurb: 'Merchants are being robbed a day from the monastery. The church would like it to stop.', enemies: [{ id: 'bandit', weight: 4 }, { id: 'bandit-archer', weight: 2 }, { id: 'thief', weight: 2 }], boss: { id: 'bandit-chief' } },
            { id: 'beasts-below', name: 'What Howls Below', level: 8, look: 'cave', fightMaps: ['cave', 'ruin', 'forest'], blurb: 'The sealed tunnels are not as empty as the old maps say.', enemies: [{ id: 'giant-wolf', weight: 3 }, { id: 'giant-bat', weight: 3 }, { id: 'giant-bird', weight: 1 }], boss: { id: 'demonic-beast', guards: 0 } },
            { id: 'the-lost-fort', name: 'The Lost Fort', level: 28, look: 'stone', fightMaps: ['fort', 'castle', 'keep'], blurb: 'War years. A border fort changed hands in one night, and nobody saw an army.', enemies: [{ id: 'veteran-soldier', weight: 3 }, { id: 'veteran-swordsman', weight: 2 }, { id: 'sniper', weight: 2 }, { id: 'warlock', weight: 1 }, { id: 'dire-wolf', weight: 2 }], boss: { id: 'golem', guards: 1 } },
        ],
    },
});

/** A world with no missions of its own still has these: its own enemies, picked by their level. */
export function plainPack(classes = []) {
    const levels = classes.map(c => Number(c.meta?.level) || 1).sort((a, b) => a - b);
    const at = (p) => levels[Math.min(levels.length - 1, Math.floor(p * levels.length))] || 1;
    const shared = {
        events: EVENTS, goal: 'People helped',
        loot: [item('Healing Potion', 'Potion', 'A red draught that closes small wounds.', 3), item('Rope', 'Tool', 'Fifty feet of hemp rope.', 2), item('Old Coins', 'Treasure', 'Nobody minted these lately.', 3, 2, 6)],
        rare: [item('Silver Ring', 'Trinket', 'A plain band with a worn inscription.', 1), item('Old Map', 'Trinket', 'Faded, with one place circled in ink.', 1)],
    };
    return {
        words: {}, shared,
        missions: [
            { id: 'the-old-burrow', name: 'The Old Burrow', level: at(0.2), look: 'cave', fightMaps: ['cave', 'forest'], blurb: 'Something has moved into the hill, and it does not keep to itself.' },
            { id: 'the-ruined-hall', name: 'The Ruined Hall', level: at(0.6), look: 'stone', fightMaps: ['fort', 'ruin'], blurb: 'Lights have been seen in a hall that has stood empty for years.' },
        ],
    };
}

export const packFor = (typeId, classes) => (Object.hasOwn(MISSION_PACKS, typeId) ? MISSION_PACKS[typeId] : plainPack(classes));
