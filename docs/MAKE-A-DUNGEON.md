# Make a dungeon

How a mission is made, by the model or by hand, and the prompt that is used. How missions are played is in [ACTIVITIES.md](ACTIVITIES.md#missions).

## With the button

1. Open **Activities**, the Missions tab, and the missions of your world.
2. Press **Make a dungeon with AI**. Say what it should be like, pick a level, and choose whether it may invent monsters.
3. Press **Make it**. It is one request to the connection picked for **Activities** (Connections). Empty means your main API.

The new dungeon is chosen on the list. **Remove** takes it out again. Up to 30 are kept for each world's rules.

## From a chat

An assistant character, or any chat model, can write one with you in a conversation:

1. In the same form, open **Paste a dungeon from a chat** and press **Copy my enemies**. Give that list to the assistant: a dungeon can only use enemies you have, or new ones made like them.
2. Talk it over. When you like it, let it write the JSON.
3. Paste the JSON in the box and press **Add it**. A forgotten bracket is mended. `level` in the JSON is optional; without it the level in the form counts.

### What to write

- Name a place and what is wrong with it: *A flooded crypt under an old chapel*, *A closed-down shopping arcade where hollows gather after dark*.
- One idea is enough. Add a wish for the boss, or for the monsters, if you have one.
- Set the level near your party's. Up to 30 enemies near that level are offered to the model.

### Which model

Any model that can write JSON. Tried on 2026-12-22 on a 16 GB graphics card, two dungeons each (Bleach, and the Fire Emblem example below):

| Model (Ollama) | Result |
|---|---|
| gemma4:12b | **Best.** Both playable and in style, 22 to 30 seconds. One had brackets missing, which WorldKit mends |
| qwen3:8b | One playable, plainer. One broken beyond mending: press Try again |
| qwen3.5:4b | Both playable in 20 seconds, but dull, and few room names |

To use a local one, make a Connection Profile in SillyTavern for Ollama or KoboldCpp and pick it for Activities. Give it room: about 9,000 tokens of context, and up to 5,000 for the answer. Turn thinking off if the model has it.

## Who does what

- **The model** picks the name, the look, monsters, boss, room names, events and finds.
- **WorldKit** draws the map, a new one for every visit (`src/mission-climb.js`): floors with ways that part and meet, and the boss at the top. The room names are handed out to fitting places. There is always a way to the boss. Keepsakes are the same for every dungeon (`src/mission-keepsakes.js`).
- **A new monster** (three at most) takes the numbers, weapon and figure of an enemy you have: weaker x0.85, same x1, stronger x1.15, boss x1.3. It is added to **Combat, Generic Enemies**, where you can change it or give it a picture.
- **Mended by itself:** forgotten brackets, an answer cut off at the end, names written like `shadow-stalker`, events with no way out, enemies that do not exist or are far above the level (more than half again, plus 4).

## The prompt

This is what is sent, here for Fire Emblem at level 8. It is built by `buildDungeonRequest` in `src/mission-make.js`; change it there. You can also paste it into any chat model.

System:

````text
You design one monthly mission for a role-playing game set in: Fire Emblem: Three Houses. It is a place a small party explores room by room, with fights, finds, small events and a boss at the end.

Answer with one JSON object and nothing else. Write short, plain, concrete sentences that fit the setting. Do not use named characters of the story.

Its shape:
{
 "name": "up to 5 words", "blurb": "one or two sentences: what is wrong there, and why somebody has to go",
 "look": one of ["cave","stone","forest","sand","town"],
 "newMonsters": [{ "name": "", "like": "id of the listed enemy it fights and looks like", "strength": "weaker" | "same" | "stronger" | "boss", "note": "one short sentence" }],
 "monsters": ["3 or 4 ids from the list, or names of your new monsters"],
 "boss": "one id or new name, the strongest one",
 "rooms": { "fight": ["6 room names of 2 to 4 words"], "treasure": ["4"], "event": ["4"], "rest": ["2"], "boss": "1 name", "entrance": ["2"] },
 "events": [ 4 of { "text": "what the party finds, one or two sentences", "options": [ 2 or 3 of { "label": "what to do, 2 to 5 words", "test": one of ["force","quick","wits","charm","tough",""], "good": { "text": "", "loot": true or false, "heal": 0 to 0.2 }, "bad": { "text": "", "hurt": 0 to 0.15, "fight": true or false } } ] } ],
 "loot": [ 5 of { "item": "", "kind": "Material, Consumable, Valuable...", "note": "a few words" } ],
 "rare": [ 2 of the same ],
 "goal": "what there is to count, 2 or 3 words, such as Rooms searched"
}

Invent at most 3 new monsters, and only where the list has nothing that fits. "test" is what an option takes: force, quick, wits, charm or tough; "" always works.
````

User:

````text
Level: about 8.

The enemies of this world (id: name, level, note):
greatsword-soldier: Greatsword Soldier, level 8, Slow, and one swing is enough. For two students.
armored-knight: Armored Knight, level 6, Bring magic, or a hammer.
bandit-chief: Bandit Chief, level 6, Leads a band. Hard for one student.
giant-bird: Giant Bird, level 6, Flies. Arrows bring it down.
cavalier: Cavalier, level 5, Covers ground fast.
pegasus-knight: Pegasus Knight, level 5, Flies over everything. Fears arrows.
giant-bat: Giant Bat, level 4, Comes out at night, over any wall.
demonic-beast: Demonic Beast, level 12, Meant for a whole group of students.
mage: Mage, level 3, Strikes from two tiles away.
priest: Priest, level 3, Keeps itself on its feet.
giant-wolf: Giant Wolf, level 3, Hunts in packs of three.
thief: Thief, level 2, Quick, and not one to stand and fight.
soldier: Soldier, level 2, The rank and file of any army.
bandit: Bandit, level 1, Alone, a fair first fight for a student.
bandit-archer: Bandit Archer, level 1, Stays behind the axes.

What is wanted: A flooded crypt under an old chapel
````

## By hand

A mission is data. The ones WorldKit comes with are in `src/mission-packs.js`: copy one there and change it. Yours are in the settings under `combatMissions`, by world rules. `src/mission-data.js` checks every mission and says in `readMission` what each field may be. Names for places go in `rooms`: `{ fight: [...], treasure: [...], event: [...], rest: [...], boss: [...], entrance: [...] }`. There is no map to write.

Pictures for the walk between rooms: see [Pictures for the walk](ACTIVITIES.md#pictures-for-the-walk).
