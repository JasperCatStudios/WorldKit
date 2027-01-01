# Worldkit User Guide

Worldkit is an extension for SillyTavern, the program you use for roleplay chats with an AI.

Worldkit makes a chat feel like a living world. Characters get their own portraits and coloured speech. Small hidden helpers, called **trackers**, read each reply and keep notes on feelings, relationships, health and belongings. A phone lets you text characters, there are table games, and there is a combat system. Almost everything is optional, and most of it is switched off until you turn it on.

---

## Table of contents

1. [How to read this guide](#how-to-read-this-guide)
2. [Getting started](#getting-started)
3. [Characters and dialogue](#characters-and-dialogue)
4. [Worlds](#worlds)
5. [Trackers](#trackers)
   - [What a tracker is](#what-a-tracker-is)
   - [Internal States](#internal-states)
   - [Vitals](#vitals)
   - [Inventory](#inventory)
   - [Cognition](#cognition)
   - [Looks](#looks)
6. [Slash commands](#slash-commands)
   - [Chocolate chip cookie tutorial](#chocolate-chip-cookie-tutorial)
   - [Gold commands](#gold-commands)
   - [Phone commands](#phone-commands)
7. [Phone](#phone)
8. [Games](#games)
9. [Combat](#combat)
10. [Scene](#scene)
11. [Prompts tab](#prompts-tab)
12. [Connections tab](#connections-tab)
13. [Vectors](#vectors)
14. [Lore & Scenes](#lore--scenes)
15. [Writing Rules](#writing-rules)
16. [Appearance](#appearance)
17. [Content Kit](#content-kit)
18. [Activities](#activities)
19. [Advanced](#advanced)
20. [Troubleshooting](#troubleshooting)
21. [Credits and licences](#credits-and-licences)
22. [Where to get help](#where-to-get-help)

---

## How to read this guide

- **Bold** text is a name you will see on a menu or button.
- `Code` text is something you type, such as a command.
- Each feature has the same parts: what it is, why you might want it, how to turn it on, how to use it, what you will see, what the settings do, and tips.

A few words used throughout:

- **Chat**: one conversation with a character in SillyTavern.
- **Model**: the AI that writes replies.
- **Connection profile**: a saved choice of which AI service a helper should use. More on this in the [Connections tab](#connections-tab) section.
- **Prompt**: the instructions Worldkit sends to a model. More on this in the [Prompts tab](#prompts-tab) section.
- **Regex**: a pattern for finding text. You do not need to write any to use Worldkit. Worldkit's own looks are built on them.
- **JSON**: a structured text format. Some helpers ask the model to answer in it. You will never need to write it.

---

## Getting started

### What is on by default

Most of Worldkit is off until you switch it on. In the code, the main switch for the whole extension is on by default. Individual features are off by default, including:

- the **Inventory** tracker (its master switch is off by default);
- the **Phone**, **Games** and **Combat** modules;
- **Vectors** (its master switch, see the [Vectors](#vectors) section, off by default).

**Cognition is on by default.** It sends one more request after each reply, on your main API until you pick another connection under **Connections → Cognition**. If your API costs money or counts requests, pick a small or local model there, or switch **Use Cognition** off in **Cognition settings** (see [Cognition](#cognition)). The **Activities** hub (the green button) is on by default too.

The main dialogue formatting setting, **Dialogue Format** on the Writing Rules page, is on by default. This is what makes Worldkit recognise who is speaking. Turning it on or off is covered in the [Writing Rules](#writing-rules) section.

### Where the Worldkit menu is

1. Look for the **Extensions** button in SillyTavern. It looks like a stack of blocks.
2. Find the Worldkit entry in the list.
3. Open it. A menu with tabs opens. The menu is searchable: there is a search box above each page, so you can type a setting's name instead of hunting for it.

Worldkit also adds a few buttons to the chat area: a **wand menu** entry (the magic wand button in the chat bar) with entries for the games, combat and phone windows, and floating buttons for those windows.

### The tabs

The menu has these tabs, in this order:

| Tab | What it is for |
| --- | --- |
| *Story* | |
| **Timeline** | The story scene by scene, with what each person took from it, the **Story record**, and who died. |
| **Secrets** | Every secret of the chat in one list, to find, change, add or delete. |
| **Characters** | Your character cards. Each opens on six tabs: **Overview**, **Mind**, **Secrets**, **Relationships**, **Combat and items** and **Details**. |
| **Family and groups** | The family tree, and the groups of your world with how they get on. |
| **Trackers** | Internal States, Vitals and Inventory. |
| **Lore & Scenes** | Whole texts, pasted or picked from a lorebook, that come back when the story touches on them. |
| *World* | |
| **Worlds** | Your worlds, saved states, and import and export. |
| **World rules** | What a world's characters are made of: stats, races, ranks, skills, and how a fight is rolled. |
| **Library** | Every technique, weapon, item and enemy of this world, with one search over all of them. |
| **Make from a wiki** | Fills a world from a fan wiki in five steps. |
| *Play* | |
| **Phone**, **Games**, **Combat**, **Activities**, **Scene** | One page each, with its switch at the top and its own settings below. |
| *Look* | |
| **Appearance** | How speech looks: dividers, spacing, avatar shapes and sizes, and the faces used for strangers. |
| **Writing Rules** | How Worldkit reads speaker names and the dialogue format, and the ban list. |
| **Voices** | Characters read aloud: the voice engine, and how it reads. |
| *Setup* | |
| **Connections** | Which AI connection each helper uses, and **Shared context**: how much of your persona and memory the phone, games and fights may send. |
| **Cognition settings** | What is kept about the story's people, how it is read, and what is sent to the story. |
| **Vectors** | Optional memory search over the story. |
| **Prompts** | Every instruction Worldkit sends to a model, and what each costs. |
| **Content Kit** | Download the Worldkit-Content repository, import pieces of it, and remove them again. |
| **Advanced** | The master switch, logging, backups, and the menu's size. |

### What the Look, Connections and Prompts tabs are for

- **Look**: how the trackers are drawn. It is a choice near the top of the Internal States, Vitals and Inventory pages and in Cognition's **Reading the story** box, and one choice applies to all of them, Cognition's tracker included. See [Looks](#looks).
- **Connections**: which AI connection each helper uses. Leave an entry on **Main API (same as chat)** and the helper uses the connection you are already chatting with. See [Connections tab](#connections-tab).
- **Prompts**: the text Worldkit sends to a model. You can read it, change it, or go back to the built-in text. See [Prompts tab](#prompts-tab).

### A first setup in five steps

1. Open the Worldkit menu and go to **Writing Rules**. Check that the **Dialogue Format** switch is on.
2. Go to **Characters**. Open a character who speaks in the chat and give them a card (see [Characters and dialogue](#characters-and-dialogue)).
3. Send a message and check that the speaker's name now has a portrait and coloured speech.
4. Only then switch on a tracker. Start with one, such as **Internal States**.
5. Go to **Connections** and choose a connection for that tracker, or leave it on **Main API**.

---

## Characters and dialogue

### What it is

Worldkit reads the speaker name at the start of each line of a reply and draws the speaker with a portrait, a coloured speech block and a divider. Characters with a card get their own look. Speakers without a card get an automatic colour and a face from a pool.

### Why you might want it

It makes a group scene easy to follow at a glance, because each speaker has a distinct colour and face.

### Turn it on

1. Open the Worldkit menu and go to **Writing Rules**.
2. Make sure the **Dialogue Format** switch is on.
3. Speaker detection is set on the same page, under **How Speakers Are Read** (see [Writing Rules](#writing-rules)).

### How to use it

1. Send a message in a chat. Wait for the reply.
2. Look at the speaker's name in the reply. If the reply uses the speaker format Worldkit asks for, the line is recognised.
3. Click the speaker's name or portrait in the chat. What happens depends on the speaker:
   - If you click **your own portrait**, your player sheet opens.
   - If the speaker has a **card**, the character editor opens.
   - If the speaker has **no card**, you are asked whether to **create a character card**. Alternatively, you can link the name to a character that already exists (this is called an **alias**).
4. In the character editor, you can upload a portrait image, choose an accent colour, and save. A character can keep several portraits: the arrows on the picture step through them. **Find lost**, under the picture, shows portrait files that no character uses (for example from a character you deleted and made again) and puts back the ones you tick.
5. Go to **Characters** to see every character, sort them into categories, and edit their details.

### What you will see

- A portrait beside each speaker's lines.
- A coloured speech block (the colour depends on your settings).
- A divider between blocks of speech.
- For speakers with no card, an automatic colour and a face from the stranger pool.

### Settings explained

These are on the **Characters** tab and the **Appearance** tab. Where a setting is on another tab, it is noted.

- **Image fit**: **Show full image** keeps the whole picture. **Fill avatar (crop)** fills the frame and crops the edges.
- **Speech color**: the colour used for the character's dialogue.
- **Advanced colors**: **Dialogue text**, **Border accent** and **Background highlight**, each set separately.
- **Name patterns (aliases)**: other names this character may be called in the chat. There is a **Regex** checkbox that makes an alias use a pattern instead of plain text. Use this sparingly.
- **Faces for Strangers**: see the sub-section below.
- **Colour Speakers Without A Card** (on **Appearance**): colours speakers that have no card.
- **Hide Default Speaker Names** (on **Appearance**): hides the plain name at the start of the line, so only the styled block shows.

#### Dialogue gradients

A gradient paints a character's dialogue text with more than one colour.

- In the character editor, open the gradient editor for that character.
- Choose a shape: linear, radial or conic.
- Choose 2 to 5 colour stops. There are 15 presets to start from.
- Optionally turn on a slow drift, so the colours move.

The gradient model is adapted from the Dialogue Colors extension, which is MIT licensed (see [Credits and licences](#credits-and-licences)).

#### Factions

A faction is a group, such as a guild or a house. Characters in a faction take the faction's colours. Factions are grouped by world.

- Use the **Factions in this chat** panel on the **Characters** tab to turn factions on or off for the current chat.
- Hidden factions are not applied to the chat.

#### Characters with the same name

Two cards may share a name, for example a Kisuke in "Timeline 0" and another in "Timeline 58". The **faction** tells them apart, and each keeps their own portraits, colors, voice, health, inventory, memories, phone texts and streaks.

- WorldKit goes by the faction written with the name ("Kisuke (Timeline 0)"), then by who is in the scene, then by the factions switched on in this chat.
- When none of that settles it, a small box asks, for example, **Which Kisuke is in this story?** with the portraits. Pick one and it is remembered for this chat. You can carry on writing while it waits.
- When two of them are in one scene, the story model is asked to write the faction with the name. With one of them around, the prompt stays as it was.
- **Characters with the same name**, at the top of the Characters tab, shows them all and lets you change who the plain name means in this chat. Two cards with the same name **and** the same faction are probably one character added twice; they can be compared side by side there before you delete either.
- Information saved under the plain name moves to the right character on its own, and a copy of how it was is kept first. When it could belong to several of them, it stays where it is until you say whose it is.
- New pictures go in a folder for that character. Pictures you already have stay where they are.

#### Roster categories

Categories sort characters into groups such as worlds, factions or scenes. You can limit a chat to only the categories it needs.

- On the **Characters** tab, use **New Category** to make a category.
- Drag characters into a category, or use the bulk selection to move several at once.
- **Sync All** looks through your lorebooks for an entry matching each character that is not linked yet (by name, alias or keyword), links the ones it finds and says how many. It is greyed out when nothing needs linking.

#### Import and export of characters

- **Import Character** brings in a character card.
- Select characters and use **Export selected** to save them as a file. Portraits and lorebook entries travel with the card.
- Keep character files private if they contain characters you have made for your own use.

#### Likes and dislikes

The **Likes** tab, under a character's **Details**, holds the teas, foods, activities and gifts they like and dislike, their favourite meal, how they take feedback on their work, and a note.

- Press a box to see what there is, and type to search. Teas, foods, gifts and the favourite meal come from the [Library](#items-and-presets), activities from the activities of the world. The items that fit are shown first; typing searches the whole database.
- If you type an item the database does not have, the list offers to add it. You can change its name and category first. **Add and pick it** saves it in the Library and picks it; **Don't add it** changes nothing.
- A dish you can cook that is marked **not in the database yet** makes the same offer.
- A chip with a dashed edge was saved earlier and is not in the database. It still counts. Press its **+** to add it, or its **x** to remove it.
- **Suggest from lore** shows what the model found as chips with a tick and a cross. Ticking one that the database does not have makes the same offer.

Where they are used:

- **Activities**: the teas, foods and gifts you bring at Tea Time and Share a Meal, a favourite or liked dish when you cook, the scores on the leaderboards, and what your partner says.
- **The main story**: one line for each character in the scene who has something set.
- **Phone texts and Buzz**: a line for whoever writes.

At most 6 of each kind are sent to the story, texts and Buzz. A character with nothing set adds nothing. The ticks under **Who is told**, at the end of the Likes tab, switch each place off, for every character. **Writing Rules**, **Likes and Dislikes** has the same ticks, the place in the prompt, and a preview.

#### Lorebook links

A lorebook is a set of notes SillyTavern can draw on. You can link a character to a lorebook entry. Worldkit then reads who the character is from that entry.

#### Faces for Strangers

When a speaker has no card, Worldkit draws a face from a pool of portraits.

1. Go to **Appearance** and find **Faces For Strangers**.
2. Click **Add faces** and choose images.
3. Give each face a **tag** (for example, `guard`). A guard then draws from the guard faces.
4. Set **Gender** to **unsorted**, **female** or **male**.
5. Remove a face with its **X** button.

Settings:

- **A Stranger Is Somebody New After**: how many messages must pass before a stranger is treated as a new person and given a new face. The default is 12.
- **Redraw every face in this chat**: picks new faces for every stranger in the chat.

A stranger keeps the same face for as long as they keep appearing.

### Tips and gotchas

- If a chat is not being decorated, check that the **Dialogue Format** switch on **Writing Rules** is still on. A persona or preset that asks the model for a different layout is the usual cause.
- Speakers are only recognised when the reply uses the speaker format. A reply in a different layout is not decorated.
- Importing a character can replace existing data if you choose a full backup. Read the confirmation carefully (see [Advanced](#advanced)).

---

## Worlds

### What it is

A **world** is a saved set of characters and settings for one story or setting. You can keep several worlds, switch between them, save the state of a world at a point in time, and move worlds in and out of files.

### Why you might want it

If you play in more than one setting, a world keeps each one separate, so a fantasy cast does not spill into a modern one.

### Turn it on

Worldkit's worlds are always available. Open the Worldkit menu and go to **Worlds**.

### How to use it

**Switching worlds**

1. Go to **Worlds**.
2. In the list of worlds, click the radio button beside the world you want. The world marked **(in use)** is the current one.
3. A chat keeps the world it was started in. With a chat open, you are asked whether it moves to the new world, as after a time skip. If not, opening that chat again brings its own world back.

**Creating a world**

1. Click **New World**.
2. Give it a name. The new world starts from the defaults with nobody in it.
3. Add characters to it from the **Characters** tab.

**Setting a default world (the star button)**

1. In the world list, click the **star** button beside a world.
2. That world is now marked **(default)**. It will open every time SillyTavern starts.
3. Click the star again to clear the default.

**Saving a state**

1. Scroll to the section headed **Saved states of "<name>"**.
2. Click **Save state now**.
3. Worldkit writes the state to a file in your SillyTavern user files folder.

**Restoring a state**

1. In the **Saved states** section, find the state you want.
2. Click **Restore**.
3. Confirm with **Restore this saved state?**.
4. Worldkit saves the current state first, labelled **Before restore**, so you can go back.

**Exporting and importing a world**

1. To export, click the export button beside a world. It saves the world as a JSON file.
2. To import, click **Import JSON** and choose the file.
3. Importing a file that has no name, or is missing its settings, is refused.

**Deleting**

- Delete a world with its delete button. You cannot delete the world that is in use. Switch to another world first.
- Deleting a saved state removes it permanently.

### What you will see

- A table of worlds. Each row shows the world's name, how many characters it holds (for example, **Characters (4)**), and labels such as **(in use)** and **(default)**.
- A list of saved states under the world you chose.

### Settings explained

- **Automatic save interval (minutes)**: saves a state automatically at this interval. It is set to 0 (off) by default. Automatic saves are labelled **Automatic** and are silent.
- **Saved states kept**: how many states are kept. Older ones are removed when this number is passed. The default is 5.

Both of these are on the **Worlds** page.

### Tips and gotchas

- Saved states are files. If you move your SillyTavern folder, keep the files with it.
- Deleting the world that is the default also clears the default.

### Library

**What it is.** The **Library** page holds every technique, weapon, item and enemy of the world you are in. Techniques, weapons and enemies belong to the [world rules](#combat) in use; items belong to the world itself.

**Finding something.** Type in **Search everything in the Library**. It looks through all four lists at once, in names and in descriptions. Press a result to open it. With the box empty, the tabs **Techniques**, **Weapons**, **Items** and **Enemies** show one list each.

**Who has it.** Under an open technique, weapon or item are the characters who have it. Press a name to open their page, press **×** to take it from them, or pick somebody in **Give it to…**. An item is given in the chat that is open, so without a chat this part is not shown. A weapon somebody already carries is their own copy: changing it in the Library does not change theirs.

- **Techniques:** the fields most techniques need are shown first; the rest are under **More fields**.
- **Weapons:** your own named weapons first, then the ones that come with the world. **Tiers**, **Weapon kinds** and **Tools** fold open under **How weapons work here**.
- **Items:** see [Items and presets](#items-and-presets).
- **Enemies:** enemies with no character card, for fights and missions.

### Make from a wiki

Fills a world from a fan wiki such as `dragonball.fandom.com`, one step at a time. Press a step at the top, or **Back** and **Next**; what was read is kept while you go between them.

1. **Wiki:** type its address and press **Connect**. Pick the connection that reads it here too; a small, fast model is enough.
2. **Rules:** use world rules you have, copy a set to change, or read new ones from the wiki and save them. Characters need saved rules, because their combat sheets are written for them.
3. **Items:** find pages about equipment and items, read them, and untick what you do not want. You can skip this step.
4. **Characters:** list a category, tick who to read, and press **Read**.
5. **Add:** what was read, with the buttons that add it to the world. Apart from rules you save in step 2, nothing is added before this.

---

## Trackers

### What a tracker is

A **tracker** is a small helper that reads each new reply and keeps notes. The notes appear in a section under the message, so you can see them without leaving the chat. The tracker's notes are also sent back to the story, so the model can keep them in mind.

Each tracker:

- is off until you switch it on;
- reads replies on a connection you choose (see [Connections tab](#connections-tab));
- keeps its notes **per chat**, so each chat has its own notes;
- has its own reader instructions, in the [Prompts tab](#prompts-tab).

There are three trackers: **Internal States**, **Vitals** and **Inventory**. The **Look** choice changes how they are drawn. **Cognition** has its own tab and is covered below. It took over Open Threads, which has been removed.

The Bond Tracker has been removed. Relationships are now kept by Cognition, below. Old bond records in your chats are deleted when you open them, and the old bond looks are removed from your regex scripts.

### Turn on any tracker

1. Open the Worldkit menu and go to **Trackers**.
2. Switch on the tracker's first switch, such as **Track Inventory** or **Track Vitals**.
3. If you want the tracker to read replies on its own, check **When ... Update** and choose a timing (see below).

---

### Internal States

**What it is.** Notes on what each character thinks and feels, written after each reply and shown in its own section under the message.

**Why you might want it.** It keeps characters' inner states consistent between scenes.

**Turn it on.** Open **Trackers**, then find the **Internal States** block. Switch on **Internal States** for the characters you want.

**How to use it.**

1. Open **Characters**, choose a character, and open the **Details** tab.
2. Find the **Internal States** toggle and switch it on for that character.
3. Send a message. The reply's section under the message shows the character's states.
4. Set the connection for this tracker on the **Connections** tab, under **Internal states**.

**What you will see.** A section under each reply, listing each tracked character's current thoughts and feelings.

**Settings explained.**

- **Internal States** (toggle, per character): turns tracking on for that character.
- **Reply Budget**: how much the reader may write back, in tokens. A token is a small piece of text. The default is 3000.
- **Earlier Messages Read**: how many earlier messages the reader sees, for context.
- **Tell The Story Model The State**: if on, the states are also sent to the model that writes the reply.
- **What It Keeps**: a switch for each part of the block: NPC Agendas, NPC Locations, Chekhov's Gun, Body Scale, Internal Thoughts, GM's Notebook, World Sim, and Physics, Engine And World. A part that is off is not written, not shown to the writer and not told to the story model. All are on to begin with. When Cognition or the Scene Header is on and keeps the same thing, the page says so, and one button switches those parts off. The switches work with your own instructions too, as long as the section titles are the same.
- **NPC Locations**: keeps the NPC LOCATIONS section (where every named character is and what they are doing). It is left out by itself while Explore is on and keeps track of where people are (see [Explore](#explore-walking-on-maps-of-the-places)), so the story model hears one of the two. Switch off Explore, or its **Keep track of where people are**, and Internal States writes its locations again.

The help text for the feature mentions agendas, thoughts, body scale, Chekhov (a plant that must pay off later), a GM notebook (a running record kept by a game master) and world simulation.

**Tips and gotchas.**

- Internal States are written after the reply (the default timing).
- Each tracker shows once per reply, in its labelled section. If the reply's own text also has that tracker's block (an older chat, or the story model wrote one), the copy in the text is hidden. The saved message is not changed, and with **Internal States** written in the reply it shows as before.
- If you turn off the tracker, nothing is read or changed, but the states already recorded are kept.

---

### Vitals

**What it is.** Health, hunger, energy and mood for the people you choose, shown with bars.

**Why you might want it.** It keeps wounds, hunger and tiredness consistent across a long story.

**Turn it on.** Open **Trackers** and the **Vitals** block. Switch on **Track Vitals**.

**How to use it.**

1. Switch on **Track Vitals**.
2. Choose when vitals update under **When Vitals Update**.
3. Choose whose vitals go into the story under **Send To The Story For**.
4. Switch **Include Your Persona** on if you want your own vitals tracked.
5. Set the connection for vitals under **Connections**, in the **Vitals** entry.
6. Send a message and check the bars under the reply.

**What you will see.** A small block with bars for health, hunger, energy and mood, for each tracked person.

**Settings explained.**

- **Track Vitals**: master switch.
- **When Vitals Update**: when the reader runs (the choices are not all verified; the timing used is the same kind as the other trackers, after the reply).
- **Include Your Persona**: whether your character is tracked.
- **Reply Budget**: about how much the reader may write back. 600 is enough.
- **Earlier Messages Read**: messages the reader is shown for context.
- **Send To The Story For**, **Prompt Position** and **Prompt Role**: where and how the vitals are placed in the story prompt. These are advanced settings. The **Prompt Role** is the role the message is sent as (for example, system).

**Tips and gotchas.**

- The reader's instructions are in the [Prompts tab](#prompts-tab), under **Tracker prompts**.
- Use **Preview** if you want to see what is sent to the story.
- **Fights and missions use Vitals health when it is on.** A fight or a mission starts from each person's Vitals health in this chat and writes what is left back, so a wound in the story is there in the fight and the fight's wound is there in the story. The status grade on the character card is left alone while Vitals has health, so a fight in one chat does not hurt anybody in another. Vitals is never needed: with it off, or with health not tracked, fights and missions use the status grade as before.

---

### Inventory

**What it is.** A record of what each person carries and how much money they have. Items and money are kept **per chat**.

**Why you might want it.** It stops items vanishing or appearing for no reason, and keeps your purse consistent.

**Turn it on.** Open **Trackers**, then the **Inventory Tracker** page. Switch on **Track Inventory**.

**How to use it.**

1. Switch on **Track Inventory**.
2. Under **When Inventory Updates**, choose **After The Reply** (a separate request reads each reply) or **Only When I Press Update** (nothing happens by itself).
3. Under **Who and what**, leave **Track Other Characters** off to track only you (the default). Turn it on to also keep packs for characters the reader knows from the scene.
4. Leave **Track Money** on to keep a purse. Type the name of the money in **Currency Name**. Examples are Gold, Credits, Crowns and Caps. The name can be up to 24 characters.
5. Under **Packs in this chat**, click **Start your own pack** if your pack has not appeared yet.
6. To add an item by hand, use the row at the bottom of a pack: type the **Item**, set the quantity, type a **Kind** (for example, Weapon or Tool), and click **Add**.
7. To remove a whole stack, click **Drop** beside it.
8. To set money by hand, type a number in the purse box beside a person's name.
9. Click **Read the latest reply now** to read the newest reply straight away.
10. To see exactly what is sent to the story, click **Preview what is sent**.

**What you will see.** A card for each pack. Each card shows the person's name (with **(you)** for you), the money, and a line for each item in this form:

`item name x quantity [kind] - note`

A person with nothing carries the message **Carrying nothing.**

**Settings explained.**

- **Track Inventory**: master switch. Off means no requests, no changes, and nothing sent to the story. Items already recorded are kept.
- **When Inventory Updates**: described in step 2 above.
- **Track Other Characters**: off by default. Only you are tracked until it is on.
- **Track Money**: keeps a purse.
- **Currency Name**: the name shown for money in the block, the story prompt and the reader.
- **Most Items Per Person** (advanced): the most items one person may carry. The default is 60.
- **Reply Budget** (advanced): about how much the reader may write back. 800 is enough.
- **Earlier Messages Read** (advanced): messages the reader sees for context. The default is 4.
- **Send To The Story For** (advanced): whose inventory goes into the story prompt each turn.

#### Items and presets

**What it is.** A list of named items (a Healing Potion, a Silver Ring) that you can give to anyone with one click or one command, instead of typing the kind and note every time. A **preset** is a bundle of items and money handed over together, such as a Traveller's Pack.

**What comes with Worldkit.** Ten example items (Healing Potion, Antidote, Torch, Rope, Lockpick, Waterskin, Bread Loaf, Iron Key, Silver Ring, Old Map) and three example presets (**Traveller's Pack**, **Healer's Satchel**, **Thief's Tools**). They are small on purpose, and they cannot be deleted.

**Where it is.** **Library**, then **Items**. It belongs to the world, so it is there whether inventory tracking is on or off. **Trackers, Inventory** has an **Open the Library** button that goes straight to it.

**How to use it.**

1. **Items** is a list beside an editor. Pick a category to narrow the list, or use the search at the top of the Library. Click an item to see and change it on the right.
2. Change any field and click **Save item**. A built-in item you change keeps your version in its place, tagged **edited**; **Undo my edit** brings the original back. Your own items have **Delete**.
3. Click **+ New item** to add one: name, category, price, what it sells for, uses, grade, stats, who it belongs to and a description, plus **Locked** (only an activity hands it out) and **Illegal**. Click **Add to the database**.
4. **Give to me** on an item, or on a preset card, puts it into your pack in the open chat. (It is greyed out when no chat is open.)
5. Under **Presets**, click **+ New preset**. Type a name, an optional line about it, an optional amount of money, and one item per line with a number after it, for example `Healing Potion x3`. Names that exist in the database get their kind and note filled in; other names are added as plain items. Click **Add preset**. Every preset has **Edit**; yours have **Delete**, and an edited built-in has **Undo my edit**.
6. Under a character's **Combat and items**, open the **Inventory** tab. Below the item boxes, type a name in **From the item database** and press Enter (or click the book button) to give that item. The **Give a preset...** dropdown hands over a whole preset. This works for any character, not only you.

**Big item lists come from the Content Kit.** The large item list in the content pack (hundreds of items and several presets) is not built in. Open the **Content Kit** tab, open **Item databases** and click **Import**. The items are added to **Yours** and can be searched, given and deleted like your own. Importing again replaces them in place; it never makes copies.

**What goes in the pack.** The item's category becomes its **Kind**, and its description (with any stats) becomes its **note**, cut to fit 120 characters.
- **Prompt Position** and **Prompt Role** (advanced): where and how the inventory is placed in the story prompt.

**Tips and gotchas.**

- The inventory is kept per chat. To use it, a chat must be open. Without a chat open, the pack area says **Open a chat to see its inventory.**
- The reader only proposes changes (something found, bought, used or lost). You can edit anything by hand.
- The tracker can be off and you can still add items by hand. The slash commands work either way (see [Slash commands](#slash-commands)).
- The **Look** choice above these settings changes only how the block is drawn.

---

### Cognition

**What it is.** What each person in the chat remembers, knows and keeps secret, and how each one sees the others. It replaces the old Bond Tracker and Memory. It is kept per chat. In the Worldkit menu it is the **Timeline**, **Secrets** and **Family and groups** pages, the **Mind**, **Secrets** and **Relationships** tabs of each character, and **Cognition settings**. It also took over Open Threads: promises, debts and plans are its **Open loops**.

**Work in progress.** Cognition reads the story, keeps who knows what, who keeps which secret and who believes something untrue, and sends it to the story model before each reply. It is new, so how it reads and what it sends may still change.

**How to use it.**

1. Open a chat, then open the **Timeline**.
2. Its **Scenes** tab shows the story scene by scene. The scenes are on the left, newest first, under the day they happened; press a day to fold or open it. Press a scene and the right side shows it: **What happened** on top, then what each person who was there took from it. On a phone the scenes come first, and **All scenes** takes you back to them.
   - **Scenes** come from the place and day in your scene headers. A hunt, a game or another activity is a scene of its own, by its name. **Without a scene**, at the end of the list, holds everything that came from no scene, so nothing is out of reach. A scene called **Place not noted** has a day but no place: its messages' headers name none. Its page says which messages it came from, in stretches: read each (**Read the messages**, or open it in the Story record), then press one of the places from just before or after it, or type one and press **Save**. Entries kept before Cognition took the place from the header get it by themselves, once, when the chat opens.
   - **What was said** lists the words said aloud in the scene, as "Ichigo said: …", and **Details** the small facts kept with what happened. Seen through one person's eyes they become **What Reina heard said** and **Details Reina knows**: only what that person took part in or saw, never what they slept through or were kept out of. Thoughts are never kept as something said; a thought can still change how that person sees someone, in their own mind. What was said also goes to the story with the events that fit your newest message.
   - **Clear this scene from someone's mind.** With one person's face pressed, **Scene actions** also holds **Clear this scene from <name>'s mind** and **Clear every scene from <name>'s mind**. A box says what goes for that person only (their memories, what they know and their moments of it) and what stays: the story record keeps the scene, and what happened stays for everyone else, with relationships, unfinished business and the chat's messages. It only stops that person recalling it, it can't be undone, and reading those messages again later could bring it back.
   - **Scene actions**, beside the scene's name, holds **Read or fix the story record** (opens the same scene in the **Story record**) and **Delete this scene**. Delete first shows what goes, for everyone (its events, memories, things known, moments and unfinished business), and what stays (the chat's messages, relationships and every other scene); only **Delete the scene and its … entries** deletes it, and it can't be undone. Reading those messages again later can bring the scene back.
3. **Who was here**, on each scene, has a face for each person in it. Press a face to see the scene through their eyes: only what that person remembers and knows of it. **Everyone** shows everyone's side again. Nothing in the story changes, only what you see. The gold bar over the entries says in words whose eyes you are seeing through. **Someone else** finds a person who wasn't there, by a name, another name or a group, with the people who remember most offered first. With one person picked, the list on the left shows only their scenes and says so; **Show everyone's** goes back.
   - To add someone who was in the scene but was missed, press **Add someone** among the faces, pick them, and say how they were part of it: **Took part**, **Saw or heard part** (and which part), **Was told later** (and by whom), or **There, but knew nothing**. Then pick their side of it: **Cognition reads the scene for them** (it reads that scene's messages for that one person, on Cognition's connection, and keeps their memories and anything they believe that is not what happened), **I'll write it** (a memory form opens on the scene), **Both** or **Nothing yet**. Press **Add … to the scene**, and the scene opens as they saw it. An activity has no messages to read, so only writing it is offered there, and your own character keeps no memories, so only how you were there is asked.
   - **Add your own**, at the top of the list, writes something in yourself, one step at a time: what it is (**A memory**, **Something they know**, **A secret**, **How they see someone** or **Unfinished business**), whose mind it goes in (search by name, another name or a group; for a secret, who keeps it), which scene it belongs to (the scene on show is offered first; **No scene** is for what they always knew), then the form. **Add** keeps it as yours and opens it where it went, in that person's mind. The same choices are also under a scene's entries once a face is pressed (**Write into … mind**).
4. **Scenes** and **People**, above the list, sort the same entries two ways. **Scenes** is scene by scene. **People** lists the people the entries are about: press one, and the page is **Everything kept about** them. The heading says whose mind it is, such as **Uryu, in Grimmjow's mind**. **Who is close to …** puts everyone who holds something about them on rings round them: the warmer they feel, the nearer the middle, and the colour round a face is the kind of tie (romance, family, friends, protectors, rivals, curious, other; the chips above show only one kind). A faint face has no view of them yet. Press a face to see only that person's memories and beliefs (the gold bar says so, for example that Grimmjow's belief about Uryu is Grimmjow's, not Uryu's), with how they see them beside it: the kind of tie, the words, how warm (from -100 to 100), how it changed, and **Edit how … sees …**. **Everyone** goes back to all of them, and **Find someone by name** finds anyone who is not on the rings. The warmth is read from the story each time a view changes; a view from before that is guessed from its words until then, and says so. It can be set by hand as **Warmth** when editing a view. **See the whole scene** goes back to a scene, and **All people** to the list on a phone.
   - Each part of a person's page (**Who is close to …**, **Seen now as**, **Secrets** and the scenes) folds: press its heading to close or open it. **Secrets** lists the secrets that person keeps, then the ones about them that others keep, each with who keeps it, its scene (or no scene) and whether you wrote it or the Family tree did. Press one to **Edit** or **Delete secret** it there; a Family tree secret deleted here, and its cover story, are not written into this chat again. **Add a secret … keeps** opens Add your own for them.
   - On the timeline of scenes, open a scene and press **Mark important** to make it stand out: a gold dot that gently pulses and a gold edge on the card. Other scenes keep their day's colour. The setting **Important Scenes** (under what is sent to the story) says what the mark does: **Only the look** (the default), **Sent before others** (its memories and events are picked first) or **Always sent** (they go whenever its people are in the scene, while the room allows).
   - A **first meeting** shows as two joined rings in the two people's own colours, with an edge that fades from one to the other. It is found from words that say they met, or marked by hand: with one mind picked, press **Where … first met** on a scene. Where the story has no first meeting of the two, the timeline offers **Add how they first met**: write where and what happened (the day is optional), and it becomes a scene of its own at the start of their story. Nothing is asked of you if you leave it.
   - Under **Seen now as**, the heading **Scenes with** them (or **Scenes in Grimmjow's mind about** them) keeps the scenes apart, with how many scenes and entries there are. The scenes run down a line, newest first, under the day they happened. Each scene's dot is bigger the more is kept from it, its bar shows what kind (memories in gold, things known in blue, moments in pink), and its faces show who keeps something. Press a scene to open it where it is; its entries open as anywhere else, with **Edit** and **Remove** in their cards.
   - **Clear what everyone keeps about … here**, in an open scene (or **Clear what Grimmjow keeps about … here** with one face pressed), first shows what goes: those people's memories, things known and moments about that person from that scene. The story record keeps the scene, and what happened, how everyone sees them now, unfinished business and the chat's messages stay. It can't be undone, and reading those messages again later could bring it back.
5. Press an entry to see all of it, with its buttons. There are six kinds:
   - **Memories**: what someone remembers, each with a kind, a title, bars for how much it matters and how strongly it was felt, the feelings as chips, a summary, the words said, and Because, Then, Still, Where and When when they are known. **Full account** opens what happened in more detail; the exact words come after it, under **Words said**. **Also remembered by** names everyone else who keeps a memory of the same event.
   - **Knowledge**: what someone knows happened, with how much they know (all, part, a suspicion, a rumour), how they came to know it, a bar for how sure they are, and **Others**: a chip for everyone else the event touches, saying how they stand (keeps it secret, was there, knows, knows part, suspects, did not know). For something someone said, set **Kind** to **Something someone said** and pick **Said by**; **What they believe, if different** keeps a wrong belief.
   - **Relationships**: how someone sees someone else, in the scene where it last changed. Open, the pair stands side by side, one view per direction (Ichigo → Seraphina, Seraphina → Ichigo). **Edit** sets a side's status, feelings and summary; **Put back** returns it to the state before. The **Family**, **Platonic**, **Romance** and **Guidance** switches apply to both sides, unless **Not mutual** is ticked: then the two sides feel differently on purpose, such as Ichigo longing for Seraphina while she sees him as a friend. Each side gets its own **Platonic**, **Romance** and **Guidance** (Ichigo's side with Romance on, Seraphina's side Platonic), **Family** still covers both, the reader is told to keep the sides apart instead of making them match, and the story is told that it is not mutual.
   - **Moments**: small things that passed between two people.
   - **Secrets**: what someone keeps hidden, with chips for who keeps it, who else knows and how, and who did not know it happened (crossed out).
   - **Unfinished business**: what someone knows of that is not settled yet, with Made by, Toward, About and Due, and chips for who knows of it. See **Unfinished business** below.
6. **Filter**, above the scenes, shows only one kind of entry, with filters of its own (such as the kind of memory, how much they know, or still open), and changes the order. The button counts what is set, so a short list is never a surprise.
7. With one person picked, **Write into …'s mind**, under the entries, writes something down for them by hand: a memory, something they know, how they see someone, a secret or unfinished business. It goes in the scene that is open. **Save …'s mind as a file** and **Forget … in this chat** are there too, for everything kept about that one person. Each entry's own buttons say what they do: **Edit**, **Take back** (what the reader added), **Save as file**, and **Remove from …'s mind**, which takes it out of that one person's mind and nobody else's.
8. The two buttons at the top right work on the whole chat. **Read & export** is for reading the story: **Catch up**, **Whole chat** and **Read again**, then **Export this chat**, **Import** (adds a file to this chat), **Replace** (swaps this chat's Cognition for the file's), **Set known ties** and **Someone died**. **Settings** opens the **Cognition settings** page: **Sending Cognition to the story**, **Story record settings**, **Phone, activities and combat**, **Reading the story**, **Tidying up** and **Families and groups**.

**The Secrets page.** Secrets have a place of their own, apart from the timeline, so you find one without knowing its scene. Type a word or a name to find one, pick whose secrets to see, or put those the fewest people know first. Press a secret to **Edit** it, to say **Who knew**, to **Delete** it, or to **Open in the timeline**. **Add a secret** writes a new one. A character's own **Secrets** tab shows the ones they keep, the ones of others they know, and the ones about them that are kept from them.

The Timeline's other tabs are **Story record** and, once someone has died, **Who died**. **Family tree** and **Groups** are on the **Family and groups** page. Each is described below.

**Picking people.** Every place that asks for people (**Who took part**, **Whose secret**, **Who else knows of it**) is a search box, so a world with hundreds of characters stays easy: type part of a name or an alias and press **Enter** or click a name. The people picked show as chips; the cross on a chip takes that person off. **Said by**, **Told by** and each line under **Words said** are picked the same way, so a name is always a real character. For someone with no card, type their name and pick the line **someone with no card**. That keeps them as an unlisted name.

**Memory kinds.** Each memory has one kind: **Experience** (something that happened to them), **Bond** (a moment that brought them closer to someone), **Conflict** (a fight or a falling out), **Revelation** (when they learned something that changed things), **Loss**, **Achievement**, **Routine** (something they do again and again), **Belief** (something they hold true about the world or themselves), **Goal** and **Fear**. **Scene** and **Understanding** are the two kept shapes, for a whole scene and for a summed-up view of someone. The reader picks the kind as it reads.

- **Sort old memories.** Memories from before the kinds have a dashed badge with a guess. When there are any, **Read & export** on the Timeline has **Sort old memories**: the Cognition connection picks the kind of each, 20 at a time. Only the kind changes, and **Undo the last change** under **Tidying up** puts back each batch.

**Unfinished business** (once called Open loops). Promises, threats, debts, deadlines, plans and open questions that are not settled yet. The reader catches one only when the reply has the words it was made in, and keeps those words.

- **Who knows of it.** Whoever made it, whoever it is toward, and whoever saw or heard it. Each loop goes once, near the top of the block, naming who in the scene knows of it; one that everyone knows of names nobody. **Loops Per Person** sets how many go, and the **Open Loops** switch under **Sending Cognition to the story** turns them off. **Open Loops Kept** and **Settled Loops Kept** (advanced) set how many a chat keeps; pinned loops and ones you wrote are never trimmed.
- **How one ends.** When a reply shows it **kept**, **broken**, **dropped** or **ran out**, the reader settles it, with an undo under the reply. By hand, **Settle** on the row does the same, and a settled loop can be opened again. **Pin** always sends it while it is open. A loop the newest messages talk about is shown to the reader first, however old it is, so it can be settled.
- **When its time runs out.** A loop with a time ("by Friday", "in three days") notes the story day it was made on and how many days it has. Once the story is past that, it is settled as **ran out**, with an undo. The story day is the scene's own date: the scene clock, or a date written in the message ("September 20, 2012"). A date far from the story's, like a birthday someone mentions, is not taken for today. A chat that never gives a scene date counts by the day each message was sent. Once a chat has a scene date, it keeps counting by it and never mixes in send dates. A loop with no time, or in a chat with no dates at all, ends only when the story shows it, or by hand. Pinned loops never run out.
- **Maybe stale.** A loop nobody has talked about for 50 messages (**Maybe Stale After**, advanced) is marked **Maybe stale** wherever it shows. **Close it** settles it as dropped, and **Keep it** counts again from now. It stays open until you choose. A loop that runs out on a story day, and a pinned one, is never marked.
- **Old threads.** The first time you open a chat that had Open Threads, its threads are moved in as unfinished business that everyone knows of. The old Threads settings for how many are kept carry over.

**Re-reading an older chat.** Press **Read & export** at the top of the Timeline. **Read the last N messages not read yet**, then **Catch up**, reads the latest messages that were never read, oldest first. **Whole chat** reads every message of the chat that was never read. Each message keeps its own undo, as if it had been read after its reply.

- **Its own connection.** It runs on **Connections → Cognition re-read**, or on the Cognition profile when that is empty. It never runs on your main API, since a whole chat can be many requests. Any model works.
- **Batches.** Several messages go in one request, as many as the profile's context size holds (from its preset), up to **Re-read Messages per Request**. When the preset gives no size, set **Re-read Context Size** under Reading the story. A message the model leaves out is read again on its own.
- **Online APIs.** When the profile looks like an online API, WorldKit tells you how many requests it will take (and that the he-and-she fix and the relationship checks can add up to as many again) and asks first, since they can cost money and count toward rate limits. It waits a few seconds between requests.
- **Stopping.** **Stop** ends it after the request it is on. It also stops when you open another chat, and after three failed requests in a row. When it stops on its own, the line under the buttons says after which message and why, and stays there while the menu redraws. Press the button again to go on from there.
- **Relationships too.** Every **Check Relationships Every** messages it reads, it runs the relationship check on the same connection, as after each reply.
- **Read again.** **Read again** reads the latest N messages anew, read before or not, and each new reading replaces what that message's old one kept. Use it when earlier readings missed people or memories. It asks first.
- **The screen while it reads.** Only what changed is redrawn: a row that did not change stays as it is, with its folds, and a form you have open stays open.
- **Long chats.** A chat keeps the undo of its last 400 reads. An older message whose undo was let go still counts as read, so a re-read never reads it twice.
- **One limit.** In a chat that was read partway, the older messages read now count as recent for a while, because they are kept after the newer ones.

**Minds without the rest.** **Settings → Sending Cognition to the story → Minds** off stops reading replies for memories and stops sending anyone's mind, while the Story record goes on being written and sent, older details included. What is recorded stays, and the Minds tab still shows it.

**Story record.** One running account of the whole chat, sent in place of the older messages, so a very long story fits. It goes as a timeline: one entry for each scene, each with its **Date**, **Location**, **Who** was there and **What happened**, the date and place taken from your scene headers. It does the work of a summary extension, so use one or the other: with both on, the story goes twice, and the tab says so. It is off until you switch it on (**Cognition → Story record settings → Write And Send It**).

- **Its own connection.** It is written on **Connections → Cognition story so far**, else on the Cognition re-read or the Cognition profile, never on your main API. A bigger model than the one that reads each reply is worth it here; one that does not think first is much faster.
- **An older chat.** Press **Catch up** on the **Story record** tab once. It takes about one request for every seven or eight messages, plus a few to shorten the oldest. **Stop** keeps what is written. After that a scene is written by itself now and then, after a reply.
- **Your chat is not changed.** With **Leave Out Older Messages** on, the messages in the record are not sent. They are not hidden, and switching it off sends them all again. **Also Hide Them In The Chat** hides them in SillyTavern too, as /hide does, so the chat shows which ones are left out; they are shown again when their scene is taken out or written again, and messages you hid yourself are never touched.
- **Newest Messages Kept Whole** always go word for word: about 22,000 tokens of them, or, with **Keep The Newest Whole** set to messages, that many messages. After those, the newest messages wait until there is enough for a scene, so a few more can go whole.
- **Where it goes.** At the start of the chat, before or after the story string, some messages back in the chat, or **Only where {{cognition_record}} is**: put that macro in your prompt (a story string, an author's note, a prompt of your own) and the record goes there. With macro only and no macro, the record goes nowhere, and the messages it covers are still left out. **Role** says who it is said by.
- **What the last reply sent.** Under the bar on the **Story record** tab: how many messages went word for word and about how many tokens, how many older ones were left out or hidden, how much the record took, and how big each layer is (**Full scenes**, **Scene lines**, **Days**). **See what is sent** shows the record exactly as {{cognition_record}} gives it.
- **Short versions, in layers.** When the record outgrows **Room For The Record**, the oldest scenes get one short line each (about a quarter of the scene), still with their own date, place and who; when those outgrow it too, the oldest days become one entry per day. The newest two parts always stay in full. **What Is Sent** can be set to **Every scene in full**, which never shortens anything. Short versions from before this was so are written again by themselves, a few requests, and until then the full scenes are sent.
- **Shorter, not only short.** The oldest scenes are sent as a shorter version. The full scenes are kept: when your newest message touches on something the short version left out, those sentences come back (**Room For Older Details**). With the **Cognition** vectors on they are found by meaning, so you can say it in other words; without them only shared words find them. The recall agent helps most when a long message mentions something in passing. In a long message each question you ask is searched on its own. The agent is told who is in the story, so "the bald one" can become a name. Of the small Ollama models tried on a long English chat, `mxbai-embed-large` found the most.
- **Secrets.** What only some people know is marked with who knows it, and the story model is told that the account is for the narrator and not for the characters.

**Reading and fixing the record.** The **Story record** tab of the Timeline lists it scene by scene, each with its place and day from your scene headers and the messages it covers. Without scene headers it goes by message numbers. A long scene is told in several parts, and short ones can share one.

- **Finding a scene.** **Jump to a scene** lists them all. **Find a word or a message number** takes either. **Needs a look** and **Fixed by you** show only those.
- **Fixing it.** Open a scene and tap the sentence that is wrong. The message it most likely came from is shown above it. Write what it should say and press **Save the fix**, or **Take it out**. **Edit the whole scene** is for more than one sentence, or for something it left out.
- **The fix is what is sent.** A short version told from the old words is set aside at once and the full scenes go in its place, so the mistake is not sent again. A few seconds later a new short version is written from your words when the record needs the room, usually one request. A short version you changed yourself is only replaced when you say so.
- **Also check these.** Memories, beliefs, secrets, relationships and unfinished business are kept apart from the record, so a fix lists those that may hold the same mistake, and other sentences of the record too. When you swapped one name or wording for another, the same swap is proposed. What was read from the same messages comes ticked. A belief does not, since someone may be wrong on purpose, and neither does anything you wrote yourself, anything from another scene, or anything kept under the name that was wrong: new words do not move a memory to someone else, so **Open it** takes you there. **Change the wording** lets you write your own. Quotes are never changed. Older memories kept in the chat's memory file are not listed.
- **Undo** takes back your last fix, short version and linked records included, and then the one before, until you leave the chat.
- **An edited message.** Edit a message the record already tells of, and its scene says so. **Write this again from the messages** shows the new words next to the old ones, one request, and changes nothing until you press **Use the new one**. If you went on to another scene meanwhile, **See the new words** waits on this one. **It is still right** takes the mark away. Edits made before this version cannot be seen.
- **Show the short version** shows the line that is sent for this scene (or the day's entry it is part of). **Write it again** has it made anew, and **Edit it** changes it by hand.
- **Take this scene out** sends its messages word for word again until it is written anew. **Erase the whole record**, in the settings, takes everything out. Delete a message and the scenes follow; open a branch and those about what had not happened yet are gone from it.

**A character's mind.** Open a character and press **Mind**. Below their memories are their unfinished business and what they know. The top shows what that one character remembers in the open chat, a story day at a time, newest first. The line under the name says which chat it is.

- **A day.** Each scene stands under its place, with what stayed with the character, who was there, and whom the character came to see differently. A full day shows the eight memories that matter most, with a button for the rest. **Open this scene in Cognition** goes to that scene in the Cognition menu, where a memory can be put right, undone or deleted; this page only shows them.
- **Before the story.** The first button holds the character's backstory: what they already remember when a story starts. Press **Add a memory**, write it with names, and say when it was and who it is about if you like. It is kept on the character, so every chat has it, old ones too, and it needs no reading. It is only on this page, not in the Cognition menu.
- **When it reaches the story.** Backstory goes to the story under that character's own name, so nobody else knows it, and by the same rules as other memories: when it fits what is being said or names who it is about. Tick **Matters a lot** for one that should come up more often. The phone, activities and fights get it too.
- **Leave out of this chat** keeps one piece out of the open chat only. **Delete** removes it everywhere.
- **With no chat open** only the backstory shows. The card you play has none, since what you remember is up to you.
- **Moving it.** Backstory goes along in an exported character file and in a full backup. Importing a file without any leaves what the card has.

**Relationships.** A character's **Relationships** tab shows everyone close to them, the warmest nearest the middle. Press a face, or find anyone by name, and both sides open: how it was **Before the story**, and how it is **Now**. **Edit** changes both. Below are their family and their groups, each group with how it is doing on the right; groups are changed on their own page, which a press on the name opens.

**Known ties.** **Before the story** is who someone already is to others when the story starts: "Byleth is Jeralt's son". The first time the two share a chat, the pair starts as father and son, never as strangers. A family word (son, sister, aunt) also turns on the family lock. Press **Set known ties** under **Read & export** on the Timeline, or **Set ties in this chat now** where ties show with no chat open, to start those pairs in the open chat. A pair that already exists is left alone. A tie to your persona is saved by name, so it follows you to a new install.

**Apps.** A character's **Details** have an **Apps** tab with a switch for each phone app they use: **Spark** (off until you switch it on, and only for adults, 18 or over) and **Buzz** (on until you switch it off). More apps will get their switch here too. Your own profile has the Spark switch. The switches go along in character files.

**Family trees and groups.** Optional, for worlds with written canon. Both are on the **Family and groups** page. Everyone is in one family tree, whatever their category, so Sitri added as Byleth's mother shows on Sitri's page too, and a family can span categories. Trees kept per category before are joined into the one tree the first time it opens; people are matched by card and groups by name. Add a parent, a partner or a child, by card or by a typed name for someone with no card. Press someone in the tree to change the link (birth, adoptive, step or guardian; married, engaged, separated or widowed), mark it secret with who knows (picked by name) and a cover story, or remove it. A group is a group such as a house, an order or a crew, and it can sit inside a bigger one: a member of the Knights of Seiros counts as in the Church of Seiros too.
- **The Family tree tab.** **Family tree** shows the whole tree. **Category** narrows it to one category's people and their parents, partners and children (on the **Groups** tab, to the groups that have someone from it); **Everyone** shows it all. **Family of** shows one person's family instead: their **Close family** (parents, siblings, children, grandparents, aunts, uncles and cousins) or **Everyone related**. **Show only this family** in a person's panel does the same. Edits always go to the one tree. The tree draws parents above their children, partners side by side, a solid line for birth and marriage, a dashed one for step, adoptive and former partners, and a dotted one for a secret link. Use **−** and **+** (or Ctrl and the mouse wheel) to zoom, press and drag anywhere off a card to move around the tree, and **Fit all** to see everyone. The tree makes its own room: each time you add or change someone it is set out again for the width there is, lines keep clear of the cards and of each other, and the zoom fits itself until you set it with **−** or **+** (**Fit all** hands it back). Someone unknown is a small card that says only what they are; point at it for whose. Press a person to see their close family, add a parent, partner, child or sibling from the cast (or by a typed name for someone with no card), mark that they died, or take them out of the tree. With nobody picked, **Add to the tree** finds anyone in the cast. When the chat has story changes, **This chat's story** shows the tree as this story has it.
- **More family.** Add to someone's family can now add a brother or sister, a stepbrother or stepsister, an aunt or uncle (on the side of the parent you pick) and a cousin (a child of the aunt or uncle you pick), as well as parents, partners and children. Tick **Unknown** for someone nobody knows yet, of any kind (an unknown father, sibling, aunt or cousin), and set how many to add several at once, such as ten unknown siblings: they hold that place in the tree, never reach the story, and can be named later with **This is them** in their panel. When a sibling, aunt, uncle or cousin needs someone in between who is not in the tree, an unknown person is added there for you.
- **Family names.** Each family with no link to another is drawn on its own, with room around it and its name above it. The name starts as the last name most of its people share; press it to pick your own, such as House Blaiddyd.
- **Secret relationships.** Any two people can have one, whether the tree links them or not. Press someone in the tree, press **Secret relationship**, press the other person, press what they really are to each other and press **Keep it secret**. The same button above the tree starts with nobody picked. **Who knows?** starts with the two of them: press a name to add or take off anyone, the two themselves included, or search for someone else. The panel says what everyone else is left with: what the two openly are (cousins to everyone, brothers in truth), your cover story if you write one, or nothing. When a secret needs people in between, such as the parent two secret brothers share, those links are kept secret too. A child can have two parents everyone believes in and two secret ones.
- **Changing a secret.** Press the lock beside someone in a person's family, or a line under **Secrets in the tree** (shown with nobody picked), and the same panel opens filled in. **No longer a secret** lets everyone know; **Remove** takes the relationship out and leaves what the two openly are. Secrets show as dotted purple lines; point at one to see what it is and who knows.
- **The tree and the groups as files of their own.** **Export tree** and **Import tree** on the Family tree tab save and add just the family tree; **Export groups** and **Import groups** on the Groups tab do the same for the groups, their conflicts, where they stand and what they think of people. An import adds what is missing and changes nothing already there, and a whole families file works on either tab, which takes only its own part.
- **Fill from lore.** On the Family tree tab, a character with a linked lorebook entry has **Fill from lore** in their panel. **Read the lore** sends that entry to the Cognition connection, which lists the family links (parents, children, partners, siblings, and who has died) and the groups it states. Each comes as a line to tick, and anything already in the tree is left out. **Add ticked** adds only the lines you ticked; a relative with no card joins as a name. A sibling needs one of the character's parents in the tree first.
- **The Groups tab.** It opens on a list: each group with the groups inside it, its members' faces, and who it is at odds with. Press one for its page: what it is about and its members first, then **Friends and enemies**, **What they think of people**, **Ranks** and **More**. **Show the map** draws the groups as circles instead. There, each group shows its members' portraits around its name. A group with groups inside it, or more than 8 people, is a ring with a thick border, and its smaller groups sit inside. Press a group to see and change its name, kind, what it is about, other names, which group it sits inside and its members with their roles. Double-click a ring (or press **Open**) to go inside it; the trail at the top goes back. Zoom works as on the family tree: **−**, **+**, Ctrl and the mouse wheel, and **Fit all**, which the tab also does the first time it opens; drag the board's bottom corner to make it taller. The legend above the board says what a dotted border (a secret group), a dashed portrait (no card), a faded portrait (a former member), a number (a rank) and crossed swords (a conflict) mean. **Find a person** lights up the groups someone is in. **New group** and **Group inside** add one; **Remove group** says first who leaves it and where the groups inside it go.
- **Ranks in a group.** Ranks are optional, so a group of friends can go without. Tick **Members have a rank** under **Ranks** on a group's page and each member gets a rank, 1 the highest (two people can share one, and a member can have none). The members are then listed, and their portraits drawn, highest rank first with the number on each portrait, and the story is told each member's rank. Untick it and the ranks are kept but not used.
- **How two groups get on.** **Friends and enemies** on a group's page has one menu for each other group: At war, Feud, Rivals, Distrust, Hostile, Cold, Neutral, Warm, Close or Allied. The line under it says what the story is told, so you see at once what a change does. With a chat open it changes that chat; **Save to world** makes it the start of every story, and with no chat open you change the world itself. What a conflict is about, how heated it is and whether it is secret are under **Details**. The story gets a conflict only when members of both sides are in the scene, or one side is there and the other is named. A story can start, change or end one by itself.
- **How it changes.** **Details**, under each pair, also has a bar and whether it got better or worse lately. It changes when the story shows members of one group act for it toward another (listed under the reply, with undo), and by hand with **Raise** and **Lower**, by how much and why. **Add another group…** starts one for a group that has none yet. **History** lists every change with its own undo, and holds **Starts at**: where the two stand when any story begins, from -100 to 100. Changes stay in their chat; a swipe, a regenerate or a deleted message takes back what that reply did, and nothing you did by hand. **Save to world** makes where they stand now the start for every story. The story gets it in words, never the number, and only when both sides are in the scene or one is there and the other is named; a secret group's standing reaches only its members. **Show standing** draws a dotted line between groups that get on well or badly. If the standing and a conflict say opposite things, the panel offers to change the conflict, and changes nothing by itself. **Fights Change Standing**, **Truces Change Standing** and **Wars Change Standing**, under **Sending Cognition to the story**, are off until you switch them on.
- **Reputation: what a group thinks of one person.** Under **What they think of people** on a group's page, everyone it has an opinion of, you first: Honored, Liked, Neutral, Disliked or Hated. It works as Standing does: the reader notes when the story shows someone win or lose the group's respect, **Raise** and **Lower** change it by hand, **History** undoes one change or sets where every story starts, and **Save to world** keeps it for every story. Type a name and press **Add** for someone new; people with no card can have a reputation too. The group's members have it in mind when that person is there or was just named, and the person knows it when someone of the group is; a secret group's stays with its members. **Reputation**, under **Sending Cognition to the story**, switches it off.
- **Reputation and standing in the Cognition tracker.** The tracker under a reply shows each change that reply made, with a bar, the word for where it is now, the reason and an undo. Under the newest reply, **Where things stand** also lists up to six of the strongest reputations and standings, yours first (**Show Where Things Stand** switches the list off). They are drawn by regexes like the rest of the tracker, in every look. The **Cognition Context Saver** keeps all of it out of old messages in the prompt.
- **Who died in this story.** When a reply shows a named person die, Cognition notes who, how, and the scene's date, time and place when the reply has a scene header. The tracker shows it under **Died in this story**, with an undo, and the **Who died** tab lists everyone. While everybody is alive there is no tab, no list and nothing sent; **Someone died**, under **Read & export** on the Timeline, adds a death by hand. The story, the phone, activities and fights are told who is dead, so nobody brings them back by mistake. If someone turns out to be alive, the next reading notes it, or press **Alive again**. A death also shows in the family tree, in this chat only, and that person is not asked along on missions. A swipe or a deleted message takes back what that reply noted. **Who Died**, under **Sending Cognition to the story**, switches it off.
- **What the recall agent can find.** Every public group has one note that says what it is, where it sits, what it is about, who is in it and its open conflicts, shown under **What the recall agent can find** on the Groups tab. The search and the recall agent can find it by meaning, and then the group comes in for its members in the scene, with who else is in it. A secret group has no such note.
- **What the story gets.** Plain sentences, such as "Sitri is Byleth's parent", only when they matter: the two are in the scene, one of them is named (by name, or by a word like "mother"), or, with Cognition vectors on, the talk is close to it. **Family and Groups Per Person** sets how many lines one person gets.
- **Groups people in the scene share.** When two or more people in the scene are in the same group, you included, the story is told once, at the top of the Cognition block, without anyone naming it: who of them is in it, what kind of group it is, their roles, and **what it is about**. For example: "Dimitri and Dedue are both in Blue Lions, a house inside Officers Academy. Dimitri is the house leader. What it is: the students from Faerghus." Fill in what a group is about and its roles, because a name alone gives the story little to use. The story is told that the group is part of who they are to each other, not that it has to mention it. These lines take nothing from **Family and Groups Per Person**, unless that is 0, which sends none. Up to six groups go in, the ones talked about and the ones most of them share first, and the first three say what they are about. A secret group is marked as a secret its members there keep, and it is not sent when none of them is there. You count when your persona's name is the name or an alias of a card in the group.
- **Family links and secrets.** Family links also start relationships, like ties, and a secret becomes something its keepers know, with the cover story believed by everyone else.
- **Each story keeps its own changes.** A wedding, a birth, a death or someone joining or leaving a group found while reading a reply is a story change of that chat only, shown under the reply with its own undo. Two chats from the same canon can go different ways. A profile's Family tab has a **This chat's story** view. **Save to world** makes one change canon for every story.
- **Files.** **Export this chat**, under **Read & export** on the Timeline, also carries the tree, groups and conflicts (a character's file, the parts that touch them), and **Import** adds what is missing to the tree without changing what is there. Open **Families and groups** in **Cognition settings** (the trees and groups themselves are on the **Family tree** and **Groups** tabs): **Export story changes** and **Import story changes** carry one chat's changes into another chat, with how its groups stand, and **Export families** and **Import families** save or add the whole tree and groups. A character file carries the family links and groups that touch its characters.
- **A chat's own copy.** What happens in a story already stays in its chat, but an edit you make by hand changes the world's default, for every chat. With a chat open, tick **This chat has its own copy of the family tree and groups** on the Family tree or Groups tab, and your edits there stay in that chat too. While it is on, later changes to the default do not reach that chat. Untick it to go back to the default; that deletes the copy, so export it first if you want to keep it. **Save to world** still puts one story change into the default. A tree from the Content Kit always goes into the default.
- **Switching it off.** **Family Trees** and **Groups** are under **Sending Cognition to the story**. A character with no tree or groups is never affected.

**Names, not pronouns.** Records always use names. When a field you write holds he, she or they, the first **Save** says so, and a second **Save** keeps it as written. Quotes are left as said.

**Sending it to the story.** Open **Cognition settings**, then **Sending Cognition to the story** and check that **Use Cognition** is on. It is on by default in a new install; if you used WorldKit before, your own setting is kept. Reading the story takes one more request for each reply, on the connection you pick under **Connections → Cognition**, or your main API when none is picked. Before each reply, each person in the scene gets a section of their own: how they see the others who are there, and the memories of theirs that fit. A person never sees someone else's section, and a shared line is known only to the people it names.

- **Whole memories only.** A memory that fits is sent whole: title, summary, the holder's account, the words said, and what it still changes. One that does not fit the room is left out, never cut.
- **How memories are picked.** Each memory is ranked by how much it matters, whether its trigger words are in the last messages, how recent it is, and how strongly it is felt. Each person first gets a little room of their own (**Room Kept For Each Person**), so nobody is crowded out; the rest goes to the best matches of anyone.
- **With Vectors.** Switch on **Cognition** in the Vectors menu as well, and the meaning of the last messages counts too. A memory then goes only when it is close in meaning, pinned, or matters a great deal (80 or more); a trigger word alone never sends one while vectors are on, though it still lifts one that goes. With vectors off, trigger words count as before. A memory is searched by what it is about, never by its quotes: words someone said cannot pull a memory in, but a memory that is picked brings its quotes with it. The defaults suit a small embedding model such as qwen3-embedding 0.6B.
- **Secrets and what each person knows.** Each secret, fact and piece of unfinished business goes once, near the top, and names who in the scene knows it and how: "Secret: … Kept by Ichigo. Knows: Rukia (told by Renji). Saw part: Byakuya (the arrival of the group)." Anyone it does not name does not know it. Someone else's secret is listed only while one of its keepers is in the scene. **Secrets and Knowledge Per Person** sets how many facts each person picks; a fact picked by several people still goes once, so a full scene costs far fewer tokens. A view only one person holds (a lie they told, something they believe that is not true) stays in their own section, and the same view held by several people goes once with their names.
- **Memories several people share.** When two people in the scene remember the same event, it goes once under **Remembered together**, with each person's own side (their words, what it still changes, what they felt) under it. A date shared by a run of one person's memories is written once.
- **Cause and result.** The reader now notes what led to each memory and what came of it, and the block adds them as "Because:" and "Then:" lines, about 15 tokens a memory. **Cause And Result** under **Sending Cognition to the story** turns them off. Memories read before this have none; **Read again** fills them in. You can also write them on a memory by hand.
- **Your persona's card.** A card marked as a persona (the persona box on its profile, or the OC category when the box was never set) with your persona's name is you: Cognition reads that name as you and names you once. Memories already kept under the card go in a section of their own, marked as the player's, for context only.
- **The wait for the recall agent.** A reply waits up to a minute for it, then goes on without it (**Agent Time Limit**, under **Sending Cognition to the story**). SillyTavern's Stop button shows while it works: press it to go on without the agent, and once more to stop the reply itself.
- **Room for memories.** Memories always keep at least 40% of **Room For The Block**. When the scene is full, what is known and still open is cut first (least wanted first), then the "Lately" moments, then secrets, then how people see each other. How someone sees your persona always goes in. **Room For The Block** starts at 4000 tokens, about what VectFox sends, and a block still at the old 1200 grows to 4000 once. **Most Memories** (10 to start) caps the memories in the whole block, as VectFox caps its events; one that several people share counts once. Each person first gets their best one, by relevance, until half of that is used; then the recall agent's finds go in; then the rest by relevance.
- **Preview what is sent** shows the block exactly as the next reply would get it.

**Phone, activities and combat.** The phone, the activities and the fights write their own requests, so each gets a small Cognition block of its own, about whoever is speaking there: what they remember, how they see you and the others present, their family and groups, and what they know. A contact who was not in the last scene still remembers you, and no longer sees what the people in that scene keep to themselves.

- **Secrets.** One person speaking gets their own secrets, with a line saying never to tell them to someone who does not know. When several people answer in one request (a group chat on the phone, a word to everyone in a fight), secrets are left out, because one model voicing several people cannot keep them apart.
- **Room.** Each place has its own size, for one person and for a group. On the phone the block gives way first when a request runs out of room, to half its size, before any of the story or the texts go.
- **Search By Meaning** finds the memories closest to what is being said, with the Cognition vectors on. It starts off in combat, where people speak several times a turn.
- **Preview** shows what one person, or several at once, would get in a place now, with its tokens. The phone's own **View the prompt** shows it inside the whole request.
- **Switched off**, a place gets a copy of the story's block instead, as before.

**Reading the story.** Open **Cognition settings**, then **Reading the story**. With **Use Cognition** on, WorldKit reads each reply on its own connection (**Connections → Cognition**), so nothing waits on the story model. A small, fast model is enough, local or online; pick whichever you like.

- **Read Each Reply.** After each reply it notes what happened, who took part and who saw or heard which part, each character's own memories of it with the words said, and moments between two people. Your persona keeps no memories.
- **The relationship check.** Every few replies (**Check Relationships Every**), and when you press **Check relationships now**, it judges how people see each other, and only where something passed between the two: a moment they shared, or something they both took part in. Being in the same room is not enough. Only someone who is in the newest reply's scene can change how they see somebody, so a character who is only talked about never does. A character who is there can still come to feel something new about someone who is not. Each change has to come with words from the story that show it, and one without them is not kept. Every pair gets an answer, even "no change", so a model that says nothing is noticed. A pair with a known tie starts from it and never becomes strangers, and a family or platonic pair never turns romantic. Your own side is never changed.
- **Activities.** With **Activities Change Bonds** on (the default), finishing an activity with somebody asks once, in a short request of its own, whether it changed how they see you. The change belongs to that activity: under **Relationships** it says which activity made it, with an undo that takes back only that, and it never shows under a reply. Off, activities change no bond; they are still remembered. A scene's check never judges by an activity, on or off.
- **Who knows what.** Everyone who took part in something knows it, and someone who saw only part of it knows that part. When the reply shows a secret being kept, the event is marked as that person's secret. When someone is told, overhears or works out something, even something from earlier in the chat, it is noted as what that person learned, and from whom. Your persona keeps no such notes.
- **Who knew.** When the reader gets it wrong (someone asleep listed as knowing), press **Who knew** on what someone knows or on a secret (open it on the **Secrets** page). Each person the event touches has a row: **Took part, and knows**, **Was there but did not know** (asleep, hidden from), **Saw or heard part of it** with what they caught, **Was told or found out later** with who told them, or **Does not know**. **Add someone…** brings in anyone else. Someone set as not knowing stays in the event but drops out of the secret's line, and **Save** first asks whether to delete their memories of it too. **Check again** has the reader look at that message once more with what it knows now and replace what it read before; for a message too old for that, change the rows by hand. Your persona's card counts as you, so it shows once.
- **Lies and wrong beliefs.** When someone says something the reply shows is false, or that may be false, it is kept as a claim: who said it and who heard it. The one who lied is reminded of the lie and of who here still believes it. Someone who believes it has it as true in their own section, never marked as wrong, so the story model does not let it slip. Someone who doubts it is noted as not believing it. When someone finds out the truth, the old belief is marked out of date and kept; undo brings it back. A wrong idea that nobody said aloud is kept the same way.
- **Names, never pronouns.** Everything kept names each person. The reader also says each person's pronouns, so a he or she that can only mean one person named there is replaced with the name. With **Fix He And She** on, the notes that are still unclear go back to the same model in one short request, to be written with names; only a rewrite with no he, she or they left is used. Anything still unclear is not kept.
- **Asleep or unaware.** Someone something is done to or near while asleep, unconscious or not noticing is never counted as knowing it, and keeps no memory of it, until a later message shows them finding out.
- **Speaker tags and OOC notes.** The reader goes by WorldKit's speaker tags to tell who speaks: a short tag such as ⟦Toshiro⟧ is read as the one card it fits (Toshiro Hitsugaya). A paragraph that opens with **OOC:**, **(OOC**, **[OOC** or **((**, and any ((aside)) in a line, is not part of the story and is not read. A note whose he or she WorldKit still cannot place is kept as written, since who it is about is in its own fields; **Drop Unclear Pronouns** in the settings drops such notes instead.
- **Internal States go with the reply.** With **Send Internal States** on (the default), the reader also gets that reply's Internal States block (thoughts, moods, agendas, whereabouts), as context only: it helps tell who feels what and who is where, but nothing is kept from it alone, and a private thought counts as known only to its thinker. For a new reply, WorldKit waits up to a minute and a half for a block still being written. An Internal States block written inside the reply is never read as story.
- **How each character feels now.** With **Check Emotions** on (the default), each character who speaks in a reply gets an emotion label from SillyTavern's own Expressions classifier, using whatever Expressions is set to (Local, Extras, LLM or WebLLM). The reply is split by its speaker tags, so Seraphina and Ichigo each get their own. The newest label per person is kept with the chat. Before the next reply, the recall agent is told how the people in the scene feel ("Seraphina: embarrassment") and may search for an earlier time someone felt that way, and a memory whose feelings match how its holder feels now ranks a little higher. Neutral counts for nothing. With Expressions set to LLM, at most 3 speakers are labelled per reply, since each label is one more request on your main API. With Expressions off or set to None, nothing is checked. A swiped or regenerated reply's labels are dropped, and each person feels as in the reply before.
- **Under each message.** A **Cognition** tracker, laid out like Internal States, Vitals and Inventory, shows what was kept from that message. The dropdown over the lines sorts them **By character**, **By activity** or **By kind**, and is remembered. **By character**, each entry stands once, under the person it belongs to; a line under everyone else it is about says where, and its arrow shows everything about that person. **By activity**, each thing that happened is a heading with what came of it below, and what fits none is under **Also from this reply**. The second dropdown shows one person only, for that reply. **By kind** groups them as before: **Settled this turn** first (unfinished business that message settled or that ran out), then **Unfinished business** (new from that message), **Remembered**, **Happened**, **Learned**, **Views**, **Lately** and **Story changes**. Its title line counts each group. The newest message's tracker is open; press the title of any to fold or open it. It is drawn in the same **Look** as the other trackers (see [Looks](#looks)): Cozy Parchment, Persona HUD, Tactical Glass or the default, and the **Look** choice is in **Reading the story** too. Each line has a pencil that puts it right there (see below) and its own undo (something settled becomes unfinished again), and the bar has buttons to read the message again and to check relationships now. A loop made in the few messages before is offered to the reader first, and a request meant for right now ("call her for me") closes as soon as the next reply shows it being done. The brain button in each message's menu reads any message, yours too.
- **Putting a line right.** Press the pencil beside a line, change what is wrong in the form that opens under it, and press **Save**. It works under every reply, not only the newest, and the rest of what an entry holds is under **More**.
  - **Remembered**: who remembers it, the title and the words. **Happened**: the words, who was there and who knows, and whose secret it is. For something said: the words, who said it, who heard it and whether it is true.
  - **Learned**: who learned it, what, from whom, how much, and what they wrongly believe. **Views**: who sees whom, and how. **Lately**: the words, the two people and the feelings. If a view was about two other people, pick them, and the first two go back to how they were.
  - **Unfinished business**: the words, the kind, who made it and toward whom, who knows and when it is due. **Settled this turn**: how it ended and why.
  - **Reputation** and **How groups stand**: who or which groups, up or down, how much and why. **Story changes** and **Died in this story**: who, what and how.
  - **Where things stand** is the sum of every change so far, so its pencil adds one more change, up or down. To put an older change right, use the reply it came from or the Groups tab.
- **A fix lasts.** It is what is kept, searched and sent to the story from then on. Reading that message again keeps your version and does not bring the wrong one back beside it. It belongs to its reply: a swipe takes it along and brings it back, the undo beside it removes the entry, and deleting or regenerating the reply removes it too. What you type stays while other replies are read, and in another chat it waits until you come back. A fix changes that one entry: if a memory and an event tell the same mistake, put both right.
- **Swipes, regenerates and deletes** take back what that reply added, of every kind, before the next one is written, so the story is never told of it. That goes for what it changed as well: business it settled is open again, a view goes back to how it was, the story's day goes back, and so does how each person feels. Its entries leave the calendar too. Swiping back brings it all back without asking the model again. A swipe that fails, or is stopped before it wrote anything, brings back what the reply before it had, and deleting a swipe shows what the reply that is left kept.
  - **What stays**, because it belongs to no reply: what you added or changed on these pages, standings you raised or lowered by hand, relationships that come from the ties on your characters' profiles, summaries you applied under **Tidying up**, and events you made or saved in the calendar.
  - **Removed unfinished business stays removed.** Reading its reply again, or swiping back to it, does not bring it back.

**Tidying up.** Open **Tidying up** in **Cognition settings** and press **Find what to tidy**. Nothing changes until you apply a suggestion, and **Undo the last change** puts back the last one.

- **Merge**: memories of one person that tell the same thing become one, keeping every line said, trigger and feeling. Different people's memories, and memories of two different events, are never merged.
- **Mark out of date**: an older rumor, suspicion or belief about something the person now knows better stops going to the story, but stays on record. A rumor is never turned into fact.
- **Sum up**: when one person has many memories of another, **Write a draft** has the Cognition connection write one lasting understanding from that person's side, with up to three lines really said. Look it over, then **Apply this** or **Discard**. The memories it sums up stay; they go to the story only when they matter more than the summary.

**From Activities.** While **Use Cognition** is on, an activity done with someone leaves that person a memory of it, with up to two lines said during it, and a shared moment with your persona. This happens once per person for each day in the story. Tea Time also tells the guest how the guest sees your persona.

**In the character list.** Sort by **Most shared with you first** to put the people who share the most moments with your persona at the top.

**Shared with other modules.** **WorldKit Cognition** is added to the memory that the Phone, Games and other modules send, next to VectFox and Summaryception.

**On the profile.** The **Relationships** card shows how this character and your persona see each other in the open chat, and the character's other relationships.

---

### Looks

**What it is.** The way the trackers are drawn. There are four choices.

**Why you might want it.** To make the trackers match the feel of your story.

**The four choices.**

- **Default - Freaky Frankenstein**: Worldkit draws the plain block and leaves the styling to the regexes you have imported into SillyTavern (the Freaky Frankenstein preset's, plus the Worldkit ones from the Content Kit).
- **Cozy Parchment**: a warm, paper-like look.
- **Persona HUD**: a heads-up display look.
- **Tactical Glass Telemetry**: a glassy, instrument-panel look.

**Turn it on.** Open any of **Internal States**, **Vitals** or **Inventory** and find the **Look** picker at the top of the page, or open **Cognition settings**, open **Reading the story**, and find **Look** under **Show Under Each Reply**.

**How to use it.**

1. Open **Trackers**.
2. Choose a look from the **Look** dropdown on any one of these pages.
3. The change applies to every tracker at once (Internal States, Vitals, Inventory and the Cognition tracker), and the blocks already under your replies are redrawn.

**What you will see.** The tracker blocks change colour, border and font. In every look the sections of Internal States start folded: tap one to open it, and tap the title to fold the whole block. Non-default looks load a few fonts from the web (Anton, Crimson Pro, Inter and JetBrains Mono). If your computer is offline, the fonts may not load.

**Tips and gotchas.**

- The Default look keeps the plain text. Use it if you want the trackers styled by the regexes you have imported.
- The regex files for the looks are in the separate Worldkit-Content repository (see [Credits and licences](#credits-and-licences)). You do not need them to use the built-in looks.

---

## Hidden identities (secret alter egos and disguises)

![Jeritza linked to the Death Knight on the Identity tab](images/character-disguise.png)

**What it is.** Two character cards linked as one secret person: an alter ego, a disguise, a double life. Each card keeps its own image, lore and sheet. While either of the two is in the scene, the story model is told never to reveal the link, together with a prompt you wrote for that identity.

**Turn it on.** Open **Writing Rules**, find **Hidden Identities**, and choose when to send it. It is **Off** until you do.

**How to use it.** Example with two made-up cards, **Alma** and **Gray Rider**, who are secretly one person.

1. Open Alma's page, press **Details** and then **Identity**.
2. Next to **Alma is secretly**, pick **Gray Rider**.
3. In **Prompt for Alma**, write how this identity behaves: how she speaks, what she hides, what she must never do or say.
4. Click **Link Gray Rider back**, then open Gray Rider's profile, **Identity** tab, and write that card's own prompt. The two prompts are separate, so the alter ego can be written very differently from the person behind it.
5. Under **Writing Rules**, **Hidden Identities**, set **Send it** to **Always, while one of them is in the scene**. Use **Random** to bring the secret up only now and then, with a chance and a cooldown.
6. Click **Preview what is sent for this card** on a profile, or **Preview what would be sent now** in Writing Rules, to read exactly what the model will get.

**Revealed to.** On the same tab, **Revealed to** lists the characters who already know the truth. Pick names with **Add someone who knows...**; click the **x** on a name to take it off. They are named to the story model as knowing the secret and keeping it from everyone else, speaking of it only privately. It is one secret, so a name on either card of the pair counts. With nobody listed, the secret is kept from every character.

**With Cognition.** While **Use Cognition** is on, each linked pair is also kept in Cognition as a secret the two share, and everyone under **Revealed to** is noted as knowing it. Change the link or the list and Cognition follows before the next reply.

**What is sent.** The general instruction (editable, with **Restore default**), then the card's own prompt. In both, `<<name>>` is the card in the scene and `<<other>>` the one they secretly are. A card is only sent while it is in the scene, and only when its link points to a card that exists. If both are in the scene, both blocks are sent.

**Placement.** The same choices as the other injections: in SillyTavern's prompt list, or in the chat at a depth, with a role.

**Tips and gotchas.**

- A link that is not mirrored only works from the side that has it. Use **Link ... back** so both cards are covered.
- Linked characters travel in character packs by the other card's name, so import both cards.
- A swipe or a regenerate of the same reply rolls again, so a random chance can come out differently; the cooldown is wound back so the replaced roll does not count.

---

## Slash commands

### What they are

Slash commands are typed into the chat box and start with `/`. The commands in Worldkit change an inventory by hand, and send phone texts or contacts with the next reply.

### Rules that apply to every inventory command

- **A chat must be open.** The inventory is kept per chat. Without one, the command stops with **Open a chat first: the inventory is kept per chat.**
- The commands work **even when the Inventory tracker is switched off**. What is already recorded is kept.
- **`name=` is optional** and defaults to you. Use it to name another character, such as `name=Ana`.
- Names of characters and items are typed exactly as they appear in the Inventory page.

### Command list

| Command | What it does |
| --- | --- |
| `/inventory-add` (alias `/inv-add`) | Adds an item. Optional `amount=`, `kind=`, `note=`. |
| `/inventory-remove` (alias `/inv-remove`) | Removes an item. `amount=all` removes the whole stack. |
| `/inventory-preset` (alias `/inv-preset`) | Gives a character every item and the money in an item preset. Optional `name=` and `times=`. |
| `/inventory-presets` (alias `/inv-presets`) | Lists the presets you can give. |
| `/gold-add` (alias `/money-add`) | Adds money. |
| `/gold-remove` (alias `/money-remove`) | Takes money away (never below zero). |
| `/phone-send-texts` | Manual mode only: sends your recent phone texts with the next reply. |
| `/phone-bring-contacts` | Manual mode only: has your phone contacts arrive in the next scene. |

### Item preset examples

Presets come from the **Library** (see [Items and presets](#items-and-presets)).

- `/inventory-presets` lists them, for example **Traveller's Pack (4 items, 20 gold); Healer's Satchel (2 items); Thief's Tools (3 items, 5 gold)**.
- `/inventory-preset Traveller's Pack` gives the pack to you.
- `/inventory-preset name=Ana Healer's Satchel` gives it to Ana.
- `/inventory-preset name=Ana times=2 Healer's Satchel` gives Ana two of everything in it.
- A partial name works when it fits only one preset: `/inventory-preset thief` gives Thief's Tools.
- If the name fits no preset, or fits several, the command says so and lists the presets.
- `/inventory-add` also uses the database: if the item name exactly matches a database item (for example `/inventory-add name=Ana Torch`), its kind and note are filled in. A `kind=` or `note=` you type wins.

### Chocolate chip cookie tutorial

This tutorial adds a chocolate chip cookie to Ana's pack, shows it, and removes it. The cookie is Mira's favourite. Follow the steps in order, in a chat that is open.

**Step 1. Add the cookie.**

1. Click in the chat box at the bottom of the screen.
2. Type the command below and press Enter.

   `/inventory-add name=Ana amount=1 kind=consumable note="Mira's favorite cookie" chocolate chip cookie`

3. The chat shows a message such as **Ana now has chocolate chip cookie x1.**

Things to notice in that command:

- `name=Ana` says whose pack to use.
- `amount=1` says how many.
- `kind=consumable` is the kind shown in brackets.
- `note="Mira's favorite cookie"` is the note. Because it has spaces, it must be in **quotes**.
- The item name, `chocolate chip cookie`, goes **last**, after all the named parts.

**Step 2. Check it in the menu.**

1. Open the Worldkit menu and go to **Trackers**, then **Inventory**.
2. Under **Packs in this chat**, find Ana's card.
3. You should see a line like this:

   `chocolate chip cookie x1 [consumable] - Mira's favorite cookie`

**Step 3. Remove the cookie.**

1. Click in the chat box again.
2. Type the command below and press Enter. Notice there are **no brackets** around the item name.

   `/inventory-remove name=Ana amount=1 chocolate chip cookie`

3. The chat shows a message such as **Ana no longer has chocolate chip cookie.**

**Step 4. Use a shorter name (optional).**

A partial name also works, as long as it matches only one item. If Ana carried only one item with "cookie" in its name, this command would remove it:

`/inventory-remove name=Ana amount=1 cookie`

Other things to know:

- Brackets or quotes around the item name are ignored. `[chocolate chip cookie]` and `"chocolate chip cookie"` both work.
- If nothing matches, the message says what the character has, for example: **Ana has no "cookie". They have: Healing Potion.** If they carry nothing, it says **They carry nothing.**
- If a partial name matches more than one item, the command does not guess. It stops with the same "has no ..." message and lists what the character has. Type more of the name (the exact wording for this case is from the code, not tested in a chat).

**Step 5. The common mistake: a note without quotes.**

Suppose you type the note without quotes, and with brackets in the item name:

`/inventory-add name=Ana amount=1 note=Mira's favorite cookie (chocolate chip cookie)`

The command stops reading the note at the first space. The note becomes only `Mira's`, and the rest is added to the item name. The result is an item named `favorite cookie (chocolate chip cookie)`.

To fix it:

1. Open **Trackers**, then **Inventory**, and find the item in Ana's pack. It will be listed with its full, odd name.
2. Remove it by typing that name exactly as the Inventory page shows it. For example:

   `/inventory-remove name=Ana amount=1 favorite cookie (chocolate chip cookie)`

3. Add it again with the note in quotes, as in Step 1.

Note: the rule that a note with spaces must be in quotes comes from how SillyTavern splits a command into parts. That behaviour is SillyTavern's and was not tested here.

### Gold commands

The money is kept per character, and its name is set in **Trackers**, then **Inventory**, under **Currency Name**.

1. To add 30 to Ana's purse, type:

   `/gold-add name=Ana 30`

   The chat shows Ana's new total, such as **Ana now has 30 Gold.** (Your currency name is used. The message shows the total after the change, not the amount added.)

2. To take 15 away from Ana, type:

   `/gold-remove name=Ana 15`

3. Money never goes below zero. If Ana has 10 and you remove 15, she ends with 0.
4. Leave out `name=` to change your own purse: `/gold-add 30`.

The amount must be a whole number of 1 or more. An amount such as `0` or `2.5` is refused with the message **Give a whole amount of 1 or more.**

### Phone commands

These two commands only work in **Manual** mode. See the [Phone](#phone) section for how to choose that mode.

- **`/phone-send-texts`**: sends your recent phone texts along with your next reply. Type `/phone-send-texts cancel` to cancel a pending send, or `/phone-send-texts status` to see what is pending.
- **`/phone-bring-contacts`**: has your phone contacts arrive in the next scene. It takes the same `cancel` and `status` arguments.
- **`/phone-invite`**: has somebody text you an invite or a mission request now. It works in every invites mode but **Off**. Add a name to choose who writes (`/phone-invite Mira`), or `activity` or `mission` to ask for one kind.

### Tips and gotchas

- Use `amount=all` with `/inventory-remove` to take the whole stack at once.
- Item names must match. Use the Inventory page to check the exact name.
- Typing the wrong character name, such as `name=Anna` when the character is `Ana`, may create a new, empty pack under the wrong name. Check the spelling.

---

## Phone

![A selfie in the Phone](images/phoneselfie.png)

### What it is

A messenger window where your characters text you, and sometimes start conversations on their own. Photos and voice notes can also appear in the messages.

Worldkit's phone is adapted from the RPG-Phone module (see [Credits and licences](#credits-and-licences)). Some text in the phone still uses the names of the original project, such as "Rabbit Hole", "RPG Diary" or "Lens". These are not features of Worldkit.

### Why you might want it

It gives your characters a life outside the scene, so messages arrive between chats.

### Turn it on

1. Open the Worldkit menu and go to **Phone**.
2. Switch it on at the top of the page.
3. A round phone button appears at the bottom-right of the screen (it is set 20 pixels from the bottom and from the right).
4. Choose a **Connection** for the phone on the **Connections** tab, under **Phone**. The phone's own connection picker is not shown in the phone settings.

### How to use it

1. Click the phone button to open the phone. It always opens on its **home screen**, with **Messages**, **Contacts**, **Buzz** and **Spark**, the story's time, and who has texted you. Click the button again, or the **–** in the phone's top corner, to put the phone away.
2. Every app is on the phone's own screen. **Home** at the bottom of every screen goes back to the home screen, and the back arrow at the top goes back one step. With the Bubbles skin, the back arrow, Home and – are in the small bar under a conversation.
3. **Messages** lists your conversations, the newest first, with what was said last and how many texts are new. Open one to read and write. **New message** opens Contacts. **New group** makes a group chat: name it, tick 2 to 8 people (search by name or faction), and press **Create**. The group's conversation opens, and everyone in it can answer, each under their own name.
4. **Contacts** lists every character in this chat. Search by name or faction, and sort by **Online first**, **By faction** or **A to Z**.
5. Click a character to open a conversation and type a message.
6. When a character texts while you are not in their conversation, a notification shows and a sound plays (see [Notifications](#notifications)). Messages on the home screen shows how many are new. While the phone is put away, the phone button shows it.
7. To send a photo, use the photo option in the conversation.
8. To set how characters start conversations, use **Initiative** (see below).

#### Contacts

- **Online at random.** People come online and go offline at random a few times each story day (night, morning, afternoon and evening). Only someone who is online texts you first. **About how many are online at once, %** under **Initiative** sets the share (30 by default).
- **Muting.** Everyone can text you unless you mute them. The switch on each row mutes or unmutes that person. A muted person never texts you first and is left out of invites and other texts that come by themselves. You can still write to them.
- **Saved contacts and numbers.** The star saves someone as a contact. Someone you have not saved shows as a phone number, such as (555) 014-2271, until you save them. When an unsaved person texts you, they are listed under **New numbers**, and the conversation shows a **Not in your contacts** bar with **Save** and **Mute**. When you first update, everyone you had switched on or had a conversation with is saved for you.
- **Who texts first.** Someone texts first only when they are online, not muted, not with you in the scene, and you already know them: you have a conversation, you saved them, you were with them lately, or you share a group (when Cognition is on). At most three people a day text you for the first time, so 200 characters do not all write at once.
- **Profile.** The card button on a row opens that person's profile: favourite them (favourites sort first), **Message**, **Call**, **Mute**, add them to one of your groups or start a **New group with them**, see the pictures they sent, or save or remove them. A call is a voice message they answer out loud, so **Call** works only when **Speak them in the contact's voice** is on under **Voice notes**.
- **Factions switched off for this chat stay off the phone.** If you limit this chat to certain categories in the Characters menu, people in the other factions are not in Contacts, do not text you and are left out of invites. Switch the faction back on in the Characters menu to bring them back.

#### Notifications

- **What you see.** A small card with the app's icon, who it is from and the first words. With the phone out it is on the phone's screen, under the header. With the phone put away, or in a conversation with the Bubbles skin, it is at the top of the page. It never covers the message box, and it goes by itself after a few seconds. It waits while the mouse is on it or while another window is in front.
- **Press it** to open the conversation, the post, the match or your likes. The **x** closes it.
- **What notifies you.** Every text from someone, texts sent from the story included. On **Buzz**: replies to your posts and to your replies, posts that mention you by name, and reactions to your posts. On **Spark**: likes, matches, message requests, messages and dates. Other people's ordinary posts don't notify you; they only count on Buzz's icon.
- **No crowd.** Several texts from one person are one notification with one sound. Likes are gathered, and each app shows them at most once every ten minutes, with a softer sound. A text or a reply goes ahead of a like.
- **The conversation you are reading** gets the sound and no card. A post or a Spark chat you have open gets neither.
- **Muted and blocked people** never notify you. During quiet hours (under **Initiative**, by the story's clock) notifications come without a sound, except when somebody answers what you just wrote. While the phone is switched off, nothing shows or plays.
- **Turn it off** in the phone settings, under **Notifications**: **Show notifications**, **Play a sound with them**, and a switch each for Messages, Buzz and Spark. The numbers on the icons stay. If you had switched off notifications or the sound before, they are still off.
- **While another window is in front**, the browser shows its own notification too, if you allowed that when you enabled the phone.
- **No sound yet?** Browsers keep a page silent until you have clicked or typed on it once.

#### Buzz, the social app

- **The home page.** At the top you write a post, or press the picture button to post a picture. Under it are the people **Online now** (tap one for their page), the post with the **Most reactions** once there are a few, the feed, and **Who to follow**. **Make posts now** has people post at once (one AI request). Before anyone has posted, the page says how posts come. Without an AI connected nobody can write, but you can still post, react, follow people and look at their pages. Your own picture beside the box opens your page. Your picture is the portrait on your WorldKit profile, or your SillyTavern persona's avatar when you have not set one; your page lists every post you made in this chat.
- **Who is on it.** Everybody on the phone in the chat, unless Buzz is switched off in the **Apps** tab of their profile. Somebody switched off never posts, replies or shows on Buzz, and their old posts are hidden while it is off.
- **What it is.** People in Contacts who are online post on Buzz about what just happened in the main story, sometimes with a picture from their WorldKit gallery, and reply to each other. The feed has **For you** (everyone) and **Following** (people you follow, and your own posts).
- **Following someone.** Press **Follow** beside the name on a post or a reply, on a person's page, under **Who to follow**, or in the **...** box. Press it again to undo it. **Find people**, near the top of the home page (and **Find people to follow** on your own page), lists everyone on Buzz with a search box and a button for each; **Following** there shows only the people you follow. Your saved contacts are followed too, unless you unfollow them.
- **People in your groups are followed for you.** With Cognition and its **Groups** on, you follow the people who share a group with the character you play. They are marked, for example **In Rowing Club with you**. Everyone in a group you are in yourself counts. The groups inside it and the bigger ones around it count only up to 20 people in all, so a squad brings its army but not a whole country. It keeps up when someone joins or leaves, or when you play another persona, and it never takes away a follow you pressed yourself. Anyone you unfollow stays unfollowed, and so does anyone you ever muted or blocked, until you press **Follow**. Secret groups and secret members, your own secret memberships included, are left out, so a follow never gives them away. Your persona needs to be in the group on the Groups tab. **Follow people in my groups**, at the top of that list and in the Buzz settings, switches it off.
- **Story events stay out of sight.** Buzz never lists the story's events. The people posting are given what they know in the prompt: the main story lines that involve them, and Cognition when it is on. People who reply are given the same, a shorter part each when two of them answer. So the posts read as people talking.
- **Remembering older posts.** Off to start with: **Vectors**, **Buzz** (also at the end of the phone settings). See [Vectors](#vectors).
- **Posts, replies and pages.** The box at the top writes a post of your own, and two people who are online may reply: one who knows you when there is one, and anyone else. **From your gallery** adds a picture from your persona's Gallery tab, and **Upload one** adds a new one (it is kept in that gallery too). People who reply react to the picture, and with vision on they see the picture itself. Open a post to read its replies and answer; the person you answer replies. Tap a name to see their pictures and posts, follow them, message them, or mute or block them.
- **Who is on it.** Everyone in this chat can post, reply and react, not only your groups or contacts. Factions switched off for the chat are left out.
- **Mute and block.** Press **...** on a post or a reply, or open the person's page. **Mute** hides their posts, replies and reactions; they can still text you. **Block** does that and stops them texting you first too. It is the same as muting them in Contacts, and shows there as Muted. **Muted and blocked**, at the end of Buzz's home page and on your own page, lists everyone and undoes either one. Their posts and conversation come back.
- **Reactions.** **React** under a post, or on a picture on someone's page, opens six reactions: 👍 Like, ❤️ Love, 😂 Haha, 😮 Wow, 😢 Sad and 😠 Angry. Pick one, pick another to change it, or pick the same one again to take it back. The button shows the post's top reactions and the total, and a line under the post shows who reacted with what. Every minute or so, someone online may react to a post from the last two days, with no AI request. Friends from a good group lean to love and like on your posts, people who dislike you lean to haha and angry, and a post's mood counts too: a sad post gets sad reactions and no laughs, except from people who dislike you. Anything people write, replies included, always goes through the phone's connection. The random reactions have a switch in the settings.
- **Settings** (phone settings, **Buzz, the social app**): **When people post** (after main story events; after events and at random times, about every set number of story hours; or only when you press **Make posts now**), how many posts each event gets, gallery pictures, **Only what they would know**, whether they reply, and **Follow people in my groups automatically**. Each batch of posts is one AI request.

#### Spark, the dating app

- **Who is on it.** Only characters you have switched Spark on for, which is your word that they are adults, 18 or over: the **Spark** switch in the **Apps** tab of their profile, or **Spark**, **Me**, **Choose who is on Spark**, which sets the same switch. A picture marked **Dating app photo** in their Gallery tab says so when Spark is still off for them. No age is ever asked for or shown. Factions switched off for this chat, muted people and the dead are left out. Your own character needs the same switch in the Apps tab of your profile; if it is off, Spark shows the tick box. Cards ticked as adults before the Apps tab came in are on Spark as they were.
- **Swiping.** Drag a card right to like and left to pass, use the buttons, or press the right and left arrow keys. Tap the sides of a photo for the next one. The speech bubble sends a note with your like. Each person writes their own profile the first time they come up, in their own voice. Under their name is the place and faction on their card.
- **Photos.** In a character's **Gallery** tab, open a picture and tick **Dating app photo**. All their marked pictures show on their card, newest first. Somebody without any shows their portrait. NSFW pictures are never used. Your own are on the **Me** page, where you can also upload one, write about yourself and pick what you are looking for.
- **Likes and requests.** People decide on you as they really would, from their card, what they know of the story and how they feel about you. If they like you too, it is a match. If not, you hear nothing. People also find you by themselves: they like you, or write first as a **message request**, which you can accept, decline or block. **See if anyone likes me now** and **Ask them to decide now** do it at once.
- **Dates.** In a chat, **Ask out** lets you pick a **Casual fling**, a **Serious date** or **Just friends**, with a place and a time. They can say no, and they can ask you: a card shows the plan, with **Accept** and **Not this time**. With Explore on, **Map** shows a place it knows. Somebody you matched with knows of an agreed date in their texts too.
- **Answering in your own words.** You can also just write back. Their next reply reads whether you clearly said yes or no, with no extra AI request, and the card says so with an **Undo**. A question, a joke or a maybe leaves the invitation open, and its buttons stay by the message box. If they suggest another place or time, that is a new card to answer.
- **Dates and the story.** A date you both agree on goes to the story with its next reply, once. The card says whether the story knows yet. **Call it off** ends an agreed date, and tells the story if it had heard of it; the same goes for a date either of you calls off in the chat, and for unmatching. A new plan with the same place or the same time takes the place of the old one. To choose each time yourself, switch off **Send dates to the story by themselves** in the settings and use **Send to story** on the card. Dates agreed before this was added are not sent by themselves.
- **An invitation that showed as raw text**, such as `[serious | The Pier | 6:00 PM]`, turns into a card by itself when you open Spark in that chat. If you had already answered it, press **Accept** or **Not this time** once; that sends no message.
- **What they remember.** In a chat they are given your last 30 messages, what they know of the story, and the Cognition memories that fit what you just wrote. Older messages come back only with **Vectors**, **Spark** on (off to start with), and only to that same person. See [Vectors](#vectors).
- **Unmatch and block.** Press **...** on a card or in a chat. **Unmatch** ends the chat for good, and what Vectors remembered of it is deleted; people can unmatch you too. **Block** also takes them off Buzz and stops their texts; undo it in Contacts, where they show as Muted.
- **Settings** (phone settings, **Spark, the dating app**): switch it off, choose whether agreed dates go to the story by themselves (on at first), whether people come by themselves or only when you ask, and **How often people use Spark**: **Rarely**, **Now and then**, **Regularly** (the default), **Often** or **All the time**. A preset sets how often somebody likes you, writes or asks you out, the most a day, and how readily they ask for dates. **My own numbers** lets you set all three. The busier presets use more AI requests. Matches, chats and likes belong to the open chat.

### What you will see

- A phone window with a home screen, your conversations, contacts, Buzz and a wallpaper. On a small screen it fills the page, and the corner buttons are hidden until you put it away. While WorldKit asks which of two same-named characters you mean, it ends above the message box, so you can go on writing.
- An unread badge on the phone button when messages arrive while the phone is closed, and a notification at the top of the page.
- Texts from characters in the conversation.

### Settings explained

These are in **Phone**.

- **Enable the phone**: master switch for the phone.
- **Language**: English or Russian.
- **Skins**: Bubbles, Cute, Gothic, Lace and Classic. Each changes the look of the phone.
- **Wallpaper**: the picture behind the phone.
- **Generation**, **Memory**: how the phone's messages are written and remembered.
- **Initiative**: when characters start texts on their own.
  - **They text first**: switch on to allow it.
  - **Pause min**: the minimum pause between their unprompted texts.
  - **Per day at most**: the most unprompted texts per day.
  - **Quiet hours**: times when they do not text.
  - **People who dislike you text too**: on to start with. With Cognition on, people in a group that sees you as Disliked or Hated, or who see you as an enemy, text you now and then with something to say: a jab, a warning, a grudge. They never invite you to anything or ask you along on a mission. **About one every** (240 minutes to start with) and **At most a day** (2) set how often. They keep to the pause and the most a day above, and to quiet hours. With Cognition off, nobody is known to dislike you, so none come.
- **Notifications**: whether they show, whether they sound, and which apps notify you (see [Notifications](#notifications)).
- **Let characters see the photos I send**: if on, characters can see photos you send.

#### Invites and mission requests

People text you to do an activity together, or ask you along on a mission. Under the text are **Accept** and **Not now**.

- **Accept** on an invite opens that activity with them. **Accept** on a mission request keeps the mission under **Missions**, marked as from them, and opens it. The story is not told about the request: the texts are where it was given.
- **Not now** answers them with a short text from you, and nothing opens.
- With Explore on, a text can carry a pin of the place to meet. Tap it to open the map on that place, with **Go there**.

Who can write: somebody you texted, did an activity with or saw in the last 40 messages of the story within the last days you set, and, with Cognition's **Groups** on, somebody in a group with you. A group counts while it does not see you as Disliked or Hated, and the person does not see you as an enemy. Your persona needs a card in the family tree for groups to count. Nobody in the scene with you texts, nobody who died, and nobody who dislikes you (they text other things: see **People who dislike you text too** above).

It needs the **Activities** module on and a chat open. Mission requests also need a world with missions and your sheet.

- **How they come**:
  - **At random**: about one every so many minutes on average (180 to start with).
  - **Every so often**: one each time so many minutes have passed (240 to start with). These are minutes of the story when it keeps a clock, else real ones.
  - **Only when I ask**: none come by themselves. Use **Ask for plans** in the phone's magic wand menu (the open contact writes), **Send one now** in the settings, or `/phone-invite`.
  - **Off**: none come and none can be asked for.
- **At most a day**: 3 to start with. Quiet hours count too, except for one you ask for.
- **Invites to activities**, **Mission requests**, **A map pin of where to meet** and **People in a group with you** can each be switched off.

#### Texts from the story

Sometimes the story model has somebody text you in the middle of a reply. With this on, the text arrives in their chat on the phone, with the story's time, and counts as new. The story shows a small line in its place, such as **Mira texted you**. Press it to open the chat.

- **Put texts the story writes on the phone**: on at first, and it only works while the phone is on. It adds a short instruction to the story prompt that asks for this form, one line for each text: `[TEXT Mira > Jessie: Running late]`. You can write a text this way yourself when you edit a reply.
- **Also texts written another way**: catches a line that is plainly a text, such as **Text from Mira:** with the words after it, or 📱 Mira: with the words. Anything less sure stays in the story.
- **A wrong one**: the turn-back arrow beside the line shows the words in the story again and takes the text off the phone. The phone button beside those words moves it back.
- **What stays in the story**: a text between two other people, a text written in your name, a text from somebody without a WorldKit character, from somebody muted or switched off for this chat, and a name that two characters share when nothing says which one is meant. The words show in the story.
- **Group chats**: a text to a group chat by its name lands there, when the sender is in it.
- **Swipes, regenerates, edits and deletes**: the phone follows. A text leaves with its reply and comes back with it, as read as it was. A text you answered stays with your answer. One you deleted on the phone stays deleted.
- The saved reply keeps the words as the model wrote them, so the story model knows the text was sent and is not told twice. Replies from before you had this are not searched.
- Switched off, nothing is asked for or read. Texts that already arrived stay.

#### Sending phone texts to the main chat

These settings choose how phone texts reach the story. The modes are:

- **Off**: nothing is sent.
- **Manual**: a button sends them when you press it, or you use `/phone-send-texts`.
- **Random**: each reply has a chance of including them.
- **Always**: every reply includes them.

#### Phone contacts enter the next scene

When this is on, contacts from the phone can appear in the next scene.

#### Voices

Under **Voices**, switch voices on and choose a **Voice Engine**:

| Engine | Address | Delivery tags |
|---|---|---|
| AllTalk | usually `http://localhost:7851` | None: only the words are read |
| Chatterbox | usually `http://localhost:8004` | The ones listed below |
| ElevenLabs | through SillyTavern | All, with Eleven v3, v4 and v4 Turbo |

- On a phone or another computer, use the LAN address of the computer the engine runs on, not `localhost`.
- Voices belong to an engine. Choose the engine first, then pick each character's voice on their page.
- Every line a character says has a **Read aloud** button right after the words. It reads only that line. Press it again to stop. A line that has been read before plays at once. The Combat, Games and Activities windows have the same button in their talk.

**Chatterbox and delivery tags.** A tag makes the voice more or less intense. Whether you also hear a real whisper, or a laugh or a sigh before the words, depends on the Chatterbox server you run. These tags are sent to it:

- Much stronger: shout, angry, snarl, sobbing, cry, seething, pleading, scared, defiant
- Stronger: excited, laugh, command, bite, sneer, trembling, ominous, nervous, playful, teasing
- Calmer: whisper, murmur, hushed, breathy, intimate, sigh, tired, resigned, steady, dreamy, wistful
- Flat: deadpan

While Chatterbox is the engine, the story model is told to use only these. **Tonal Typography** marks the others as not used. This needs a Chatterbox server that takes a `tone`; another server reads the plain words.

#### Voice notes

Voice notes are read by the voice engine chosen under **Voices** (see [Voices](#voices)).

- **Speak new ones right away**: reads new voice notes aloud as they arrive.

#### Photos from characters

Characters can send photos.

- **Draw the photos they send**: turns on drawing.
- **As soon as they arrive**: draws each photo immediately.
- **Answer picture requests in plain words**: a character's request for a photo is answered in plain text.
- **API type**, **Image API URL**, **key**, **model**: the image service and how to reach it. These depend on the service you use.
- **Style**, **Styles list**, **Photo prompt**: how photos look. The photo prompt is editable in the [Prompts tab](#prompts-tab), under **Phone prompts**.
- ComfyUI settings are also present for those who use ComfyUI.

#### Life photos

People share photos of what is around them: their dinner, a view, a stray cat, a kettle that broke. Never of people, so these need no character pictures or LoRAs. The AI that writes the post or the text also describes the photo, so there is no extra text request, and everyone who answers knows what it shows.

- **Share life photos** (phone settings, **Life photos**): off at first. It needs a NanoGPT key saved in SillyTavern (API Connections, NanoGPT). Only models that NanoGPT's subscription includes can be picked. A subscription had 100 pictures a day in December 2026; without one, NanoGPT takes them from your balance.
- **With posts on Buzz**: at most two posts of each batch may have one. The post is up at once and the photo appears when it is drawn, in about ten seconds.
- **With texts they send by themselves**: with the chance you set. A gallery picture or a random picture goes first when one is due. The turn button on the photo takes it again.
- **At most a day**: 30 at first, for everyone together, counted by NanoGPT's day (UTC). When they are used up, posts and texts go on without photos.
- **Look**: the style, such as *anime style illustration, painted background art, clean line art, soft natural light*. **Take a test photo** draws one to look at, and counts as one.
- When a photo fails, the post keeps its words, a text shows a button to try again, the settings say why, and none is drawn by itself for an hour.
- The pictures are files in `user/images/worldkit-life`. The settings of your character pictures are not used or changed.

### Tips and gotchas

- The phone and its messages cost AI requests. Check the **Connections** and **Advanced** pages if you want to control costs.
- The Phone System Prompt, which tells the model how to write texts, is in the [Prompts tab](#prompts-tab), under **Phone prompts**.
- If a character does not appear in **Contacts**, check that the character's faction is not switched off for this chat in the Characters menu.
- The `/phone-send-texts` and `/phone-bring-contacts` commands only work in Manual mode.

---

## Games

### What it is

Table games you can play with a character: chess, cards, dice and similar games, with table talk during play.

### Why you might want it

It gives a scene something to do, and the characters react to the game.

### Turn it on

1. Open the Worldkit menu and go to **Games**.
2. Switch it on at the top of the page.
3. A games button is added to the screen. The wand menu also has a games entry.

### How to use it

1. Open the games window from the games button or the wand menu.
2. Choose a game from the list: Chess, 21 (Blackjack), Poker (5-card), Whist, Battleship (6x6), Tic-Tac-Toe, Rock-Paper-Scissors, Dice "Pig" (rolling a 1 wipes your turn total, so bank before you lose it) and Spin the Bottle.
3. Play as the instructions in the window describe. Chess uses a standard chess library (chess.js, BSD licensed).
4. To send the result of a game to the story, use **Result injection** (see below).

### What you will see

A games window with the board or cards, and the table talk from the characters. The board is drawn as large as fits, so you never scroll; a long list, such as who can sit at the table, turns into pages. On a phone the game fills the screen, and **Open chat** at the bottom lays the talk over it.

### Settings explained

- **Enable Games**: the switch at the top of the **Games** page.
- **Connection**: which connection the table talk uses. Choose it in **Connections**, under **Games**. Leave it on **Main API** to use the chat's connection.
- **Result injection**: a panel that sends a game's result to the story. Its modes are described below.

#### Result injection (games and combat)

The result of a game or fight can be sent to the story. The panel offers these modes, in this order: **off**, **always**, **random** and **manual**. Off clears any result waiting to be sent. There is a **Preview** button that shows what would be sent now. What is sent says that you chose to play it, that the engine settled how it went, that it is finished, and that the reply has to tell it now. That part is always there; the wording box is only about how to tell it.

**Did anyone die?** After a fight, everyone with a name who went down is listed under the result. They recover, unless you press **Died**. A death then goes in the fight's report and in Cognition's **Who died** list. A spar never asks, and removing the fight from the history takes its deaths back.

### Tips and gotchas

- The games and their table talk cost AI requests, like any other reply.
- If the games button does not appear, check that the Games module is switched on.

---

## Combat

![A four against four fight, set up and under way](images/combat-setup.png)
![A fight in progress](images/combat.png)
![The result, with experience and rank gains](images/combat-result.png)

### What it is

A system for fights and sparring, run by a world's **world rules** (once called world types). Worldkit ships with rules inspired by Fire Emblem, Bleach, Black Clover and Attack on Titan, and you can write your own.

### Why you might want it

It gives fights a structure, so that stats, abilities and gear mean something in the story.

### Turn it on

1. Open the Worldkit menu and go to **Combat**.
2. Switch it on at the top of the page.
3. A combat button is added to the screen, and the wand menu has a combat entry.

### How to use it

**Starting a fight**

1. Open the combat window.
2. At the top, choose **Fight** (you take the turns) or **Watch** (you pick two teams and spectate).
3. The battlefield shows everybody on the tile they will start from: your side at the bottom, theirs at the top. The arrows and the list above it change the battlefield. With **Any battlefield** one is rolled for you, and **Another** rolls again.
4. Tap a **+** to add somebody to that side: up to four characters each. **Add a generic enemy**, beside the battlefield (under it on a phone), adds an enemy with no character card to theirs: pick its type, then set how many. Those you added are listed under it; **Take out** (**Take out all** when there are several) removes that type, and tapping one enemy and pressing **Take out** removes just one. Tap a figure to change who it is, their weapon and their tools, or to take them out.
5. Open **Options** for the **Stakes** (**Spar**: you lose by running out of guard, then yield; **Fight**: health), the **Difficulty**, the extra rules, everybody's condition, and spectators.
6. You can talk to anybody there before the fight, beside the battlefield (under it on a phone).
7. Press **Start battle**. If somebody has no combat sheet yet, it stays off until you make one just above it: **Automatic** gives balanced stats, about equal to your other characters of that level, or pick a preset (Strong, Swift, Guardian, Magic), what they fight with, and their level.
8. On a map, tap or drag your people, then choose what they do. Without a map, pick an action on your turn, and click **Continue** when it is someone else's.
9. When the fight ends, click **New fight** to start another.

**Your actions on a turn**

- **Attacks, abilities and spells**: what your sheet and weapon offer.
- **Defend**: brace, so the next blow against you does less damage. How much comes from your defense stat.
- **Evade**: a chance that the next blow misses you completely. It comes from your evasion (or speed).
- **Heal**: recover a fifth of your health, twice a fight, real fights only.
- **Guard (name)**: shown once for each ally who is still standing. You stand in front of them. Until your next turn, every blow aimed at that ally is rolled against **you** instead: the attacker's attack against your defense, your defending abilities, and your brace, exactly as if they had chosen you. The first blow is braced as well, and the ally is untouched. A fighter card shows **Guarding (name)** while it holds. Guard counts as a brace or dodge, so you cannot use it twice in a row or more than twice in five turns.
- **Tools** from your belt, and **Run** (real fights only).

**World rules, and making your own**

World rules live in the WorldKit menu, under **World rules**: one list of every set, built-in and yours. Each world uses one set, and several worlds can share it. The Combat page's **Overview** shows which rules this world uses, with a button to change them.

1. In **World rules**, click **Use in this world** on a set to pick it for the world you are in.
2. To make your own, click **+ New world rules** and choose where they start: a blank starter, a copy of rules you have, **Make from a wiki**, or a file someone shared. Give them a name and click **Start editing**.
3. Fill in the parts: the world, stats, damage kinds, roles, pools, ranks and skills, techniques, weapons and tools, and factions with their colours. **Save world rules** sits at the top and the bottom of the editor, and the line beside the top one says what still stops it from saving.
4. What you type is kept as you go. Leaving the editor, switching tabs, closing the window or reloading never loses it: World rules shows **Not saved yet** with **Continue** and **Discard** until you save or throw it away.
5. **Undo my changes** on a set takes back your techniques and weapons for it, made in the Library.

**The Combat page**

**Overview** (rules in use, fight defaults for stakes and difficulty, old numbers to copy over, how the rules fill each role), **Roster**, **Combat art**, **Map figures**, **Battle maps** and **Story results**. Every tab follows the rules this world uses. Techniques, weapons and enemies are in the [Library](#library).

**Enemies that come with a world**

Fire Emblem, Bleach, Black Clover and Attack on Titan each bring a list of bandits, soldiers and monsters, so there is somebody to fight before you make anything. Each has a note saying who it is a match for. Change, copy or delete them under **Library, Enemies**; from your first change on, the list is yours.

The Fire Emblem list has two halves. The first is for school days, on the scale the game starts its students on (Strength about 10). The second, from Veteran Soldier on, is for the war years, on the scale of characters who have grown as far as they can (Strength about 60). If your sheets sit somewhere else, make your own or change these.

**Bosses**

Every world has bosses among its generic enemies, each with a set of skills. They are under **Bosses** in the list beside the battlefield and carry a red **Boss** mark in the fight. Whoever waits at the end of a mission is marked too. If you changed a world's enemies before, your list was left alone: press **Add bosses** (it says how many) under **Library, Enemies** to get them. Any class of your own becomes a boss with the **Boss** box.

**What the story is told**

**Send to story** passes on the whole fight, round by round: which skill fired and what it did, wards that caught a blow, who was moved where, and which enemy was a boss, with its skills. Only a very long fight (over 24,000 characters) loses lines, and then from its middle, never the end.

**Portraits for generic enemies**

Under **Library, Enemies**, open a class: its portrait is at the top, with the same buttons a character's has (**Browse...**, the wand to generate, the arrows, the bin, **Find lost**). Every enemy of that class fights with it. A class's portraits are kept by its world and its id, not its name, so renaming the class keeps them, and deleting a class and making it again under the same name brings them back. Saving the class's numbers never changes its portrait. They are protected like character portraits: two open copies of SillyTavern do not lose each other's, and **Delete all character portraits** leaves them alone.

**Sending the result to the story**

1. Use the **Result injection** panel, as described under [Games](#games).
2. Choose a mode. Use **Preview** to see what would be sent.

### What you will see

A combat window with the people in the fight, their stats, and the turn order. When a fight begins, the **Begin** button is shown. When it ends, **New fight** and **Continue** appear.

### Settings explained

- **Enable Combat**: the switch at the top of the **Combat** page.
- **Connection**: the connection used for generating combat stats from lore, and for the table talk during a fight. Choose it on **Connections**, under **Combat**.
- **World rules**: the rules a fight follows, picked in **World rules**. The built-in ones are Fire Emblem, Bleach, Black Clover and Attack on Titan. If you had made or imported Attack on Titan rules under the same id, the built-in ones take their place; abilities you added or changed and named gear of your own are kept as your changes to it.

#### Leveling

Fights give experience points (XP), and enough XP raises a character's level. The settings are under **Combat**, **Leveling**:

- **XP for level 2**: the XP it takes to go from level 1 to level 2.
- **Extra XP per level**: added to what each later level takes. 0 means every level takes the same.
- **XP per enemy**: what a fight gives for each enemy on the other side. 0 turns XP off.
- **Highest level**: nobody levels past this. 0 means no limit.
- **XP by difficulty, %**: how much of the XP each difficulty level gives.
- **Back to the starting numbers**: resets all of these.
- **Stats, sections and gear lists** in the type editor: what each world type measures, and what each character can carry (exact stat names are set by you).
- **Result injection**: see [Games](#games).

#### The battle map

A fight can be played on a map, in phases, like Fire Emblem Heroes. Pick a **Battlefield** at the top of the setup screen (Fight or Watch). Until you do, every fight is on a different map. **No map** keeps the turn list. The choice is remembered. In a real fight anybody you steer can also **Run**, with the chance shown on the button; who gets away is out of the fight.

- The map is 6 tiles wide and 8 tall. Your side starts at the bottom and moves first, everyone once and in any order; then theirs. **You steer everyone on your side**, or let them fight by themselves with **Auto**.
- **Tap** one of your people: blue tiles are where they can go, red ones what they can strike. Tap a tile to stand there, then choose an action or **Wait**. Tap a foe to walk into reach and see the forecast; tap them again to strike. Or press an attack or spell first: it aims at the nearest foe it can reach. A **blue arrow** shows the way they will walk, and a **red arrow** goes from where they will stand to the foe: straight beside them, in a bow from further off. The red button then says what is done and to whom (**Attack: Thief**) and does it; the other buttons change to another attack. When nobody is close enough, the line above the buttons says so. You can also **drag** someone onto a tile or a foe. With the keyboard: arrows, Enter, Escape.
- **Moving** goes by **MOV**, a stat on the sheet beside HP and the others: the number of steps in one turn, from 1 to 5. Left blank, it comes from the class: 2 for most people and for flyers, 1 in heavy armour, 3 for the quick (assassins, dancers, grapplers and the like, and classes trained to ride). Type a number to change it; levels never do. A forest costs 2 steps, though anybody may always take one step into it. Mountains and water are only for flyers, who pay 1 step for everything. Nobody passes walls or foes. Riding makes no other difference.
- **Reach** goes by weapon: blades and fists 1, bows exactly 2, magic, guns, whips, gadgets and thrown weapons 1 or 2. Whoever is struck and still stands strikes back, if their own weapon reaches.
- **Danger area** shows every tile the other side could strike next. **Close-ups** shows each blow as a close-up scene when it lands; off is quicker. **Fast** speeds the animations up. Each says whether it is on. Guarding a friend works only side by side. There is no running from a map: **Fall back** gives up the field.

To make a map of your own, open **Combat**, **Battle maps**. **New map** starts an empty one: pick **Forest**, **Mountain**, **Water**, **Wall** or **Open ground**, then tap or drag over the tiles, and choose its **Look**. **Add a picture...** takes any picture seen from above, cuts it to the shape of the board, and lets you mark the ground the same way. **Copy left to right** and **Copy bottom to top** make the halves match. The page warns you when part of a map is cut off or a side has nowhere to start. **Fight here** picks the map for the next fight; **Share...** saves a drawn map as a file somebody else can open with **Open a shared map...**. The maps that came with WorldKit are changed by making a copy.

**Fire Emblem rules between weapons and classes** (that world only, with or without a map):

- **The weapon triangle**: swords beat axes, axes beat lances, lances beat swords. The strong side hits more often (+2) and a fifth harder, the weak side less often (-2) and a fifth softer. The weapon in hand counts, not what else somebody has trained.
- **Weapons made against somebody** strike half again as hard: an Armorslayer, Hammer or Mace against heavy armour, where they also ignore half the defence; a Horseslayer against riders; a Rapier against both; bows against fliers. Against anybody else they are ordinary weapons. A weapon you write yourself does the same when its description says so: `Deals bonus damage to armored units` (or cavalry, flying, dragon, monster).
- `Works as magic damage` (Levin Sword, Bolt Axe) uses Magic against Resistance. `Strikes twice` (Brave weapons, gauntlets) adds a second, lighter blow.
- **Weapons with a price or a gift** (real fights only, never in a spar). The numbers count for less than the weapon's text says, because a fight here lasts longer than in the games; the hint on the Attack button gives the real ones.
  - **Devil weapons** take about 3% of their wielder's health after each attack. A **Relic** does the same to somebody without a crest; any crest protects them. This never fells anybody.
  - **Venin weapons** poison whoever they wound: 8% of their health at the start of each of their next three turns. It does not add up and cannot fell. Healing from a friend, an ability or the belt ends it; catching your breath does not. On the map a poisoned figure's bar has a violet edge.
  - **Blessed weapons and the saints' weapons** give back about 2% health as each turn comes, 4% with the crest the weapon belongs to. The Sword of Seiros also gives back 15% of the damage it does.
  - A weapon you write yourself does the same, in every world: `Deals 10 damage to the user after combat`, `Inflicts poison`, `Restores 10% of the user's health at the start of their turn`, `Restores half the damage dealt`.
- **The class type** is the small hexagon by everybody's name and figure: a boot for infantry, a shield for heavy armour, a horse for cavalry, wings for fliers. It comes from the class. A Great Knight counts as both cavalry and armour.
- **Rally and Dance** are abilities for a friend standing next to you, and take your turn. A **Rally** raises stats until your side's next turn (without a map, until the friend has had their next turn). A **Dance** or **Song** lets a friend who has already acted act again; Dancers and Songstresses always have it, and nobody can dance for a dancer. To make one of your own, choose the kind **For a friend** in the ability editor.
- **Area attacks** catch more than the foe you aim at. That foe takes the whole blow. Each of the others takes about 40% of it, with a roll of their own, and does not strike back. Friends are never caught. On the map the tiles it covers turn **orange**, everybody else it would catch is marked, and the forecast names them. In the turn list the button's hint says how many more it catches. There are four shapes:
  - **Burst**: the four tiles around your target (Meteor, Blizzard, Thunder God's Roar, a thunder spear). Without a map: one more foe.
  - **Blast**: everything within two tiles of your target (Ragnarok, Goryūtenmetsu, Licht Regen). Without a map: up to two more.
  - **Line**: everybody in line with your target, as far as the attack reaches (Thoron, Getsuga Tenshō, the big ceros, Leo Rugiens). Without a map: one more.
  - **All around**: every foe within its reach of you (Windsweep, Wide Sweep, Mana Zone, Steam Burst). Without a map: up to two more.

  In Black Clover the big spell of each of the ten elements has one. A Titan is only caught by what can cut it: a thunder spear gives each Titan beside the target one cut. To give an ability of your own an area, or take one away, use **Catches** in **Techniques**.
- **What an ability really does** is written out when you point at it: how much, how often for this character, and when. These lines are made from its rules, so they are right for your own abilities too.
- **Luna** ignores half of the foe's defence, and **Sol** gives back half of the damage as health. The chance is a quarter of Dexterity: 10% at 40, 20% at 80. They are **specials**: one blow carries one of them at most. In **Techniques** you can tick **A special** and set **Ignores defence** on an ability of your own.
- **A weapon's Special** is a passive ability that whoever holds the weapon has.
- **Moves (map only)**: a support ability can put a friend somewhere else. Fire Emblem has five: **Shove** (1 tile away from you), **Smite** (2 tiles, or 1 when the second is not free), **Swap** (you trade places), **Reposition** (to your other side) and **Draw Back** (you step back and they come along). Stand beside the friend and press the button with their name; its tooltip says where they will end up. It takes your turn, and they keep theirs. It needs free ground they can stand on, and Titans cannot be moved. Friends the computer plays use these to pull somebody badly hurt out of reach. Smite used to be a punch: that art is now called **Bombard**.
- **Stores**, **Pays out** and **Binds** can be given to any ability in **Techniques**. A ward that *stores* keeps a share of what it blocks: you carry it, and the more you carry the fewer steps you have and the easier you are to hit. A blow that *pays out* adds all of it and frees you. A blow that *binds* may cost whoever it hurts their next turn: they cannot move, strike back or give chase, and are easier to hit until it has passed. They always get a turn of their own before they can be bound again. **Reaches** says how many tiles off an ability can be used.
- **Bleach**: a fight starts with the blade sealed. **Release** lets it go one step further (Shikai, Bankai, Resurrección, Fullbring, Complete Fullbring), once a turn, and does not use the turn. Flash steps decide how far somebody moves. Anybody trained in Kidō, Bakudō or Zanjutsu knows a few spells and sword forms by their rank, on top of the abilities you pick.
- **Fire Emblem**: somebody with the ability **Beast Form** or **Demonic Beast** can turn once a fight (**Become: ...**). It is free, lasts until the fight is over, changes their stats and puts claws in their hands. A home-made ability can do the same. A picture named after them and the form (`Edgar Beast.idle.webp`) is used when there is one.

How far a weapon reaches is as in Fire Emblem:

| Weapon | Tiles |
|---|---|
| Swords, lances, axes, daggers, fists | 1 |
| Bows | 2, not next to you. Longbow and Magic Bow 2 to 3, Mini Bow and crossbows 1 to 2 |
| Tomes and staves | 1 to 2. Thoron and Death 1 to 3, Meteor and Bolting 3 to 5 |
| Thrown: Javelin, Short Spear, Spear, Hand Axe, Short Axe, Tomahawk, throwing knives, shuriken | 1 to 2 |
| Magic blades: Levin Sword, Bolt Axe, Flame Lance, Arrow of Indra, Light Brand, Runesword, Wind Sword, Sword of the Creator, Ragnell and others | 1 to 2 |
| Your own | 1 to 2 when its description says `can be thrown`, `range 1-2` or `hits from a distance` |

Somebody who carries weapons but has none in hand takes out the one they are best with when a fight starts (in a spar, a training one), and somebody who carries none is lent a plain one of that kind. Their sheet is not changed. Whoever you unequipped yourself fights with empty hands.

Chains, whips and swords that come apart reach one or two tiles. WorldKit goes by the weapon's name (`chain`, `whip sword`, Zabimaru), or by its description when that says the blade extends or comes apart in segments. A sealed zanpakuto is a plain sword until it is released.

Pictures are optional. Without them the maps are drawn and people are their portraits. To add figures, open **Combat**, **Map figures**: pick who, then tap **Standing**, **Ready**, **Attack** or **Hurt** and choose the picture. **Add several...** takes a whole batch named `Seraphina.idle.webp`, `Seraphina.attack.webp` and so on. **When** gives someone another figure for a kind of weapon or a form. **Folder** says where they are kept; it is `combat-sprites` until you change it. Changing it moves nothing, it only looks in the other folder.

**Make a figure...** needs one picture: somebody's body parts, laid out on a see-through sheet. Pick who the figures are for, press the button, then **Use a body picture**. WorldKit moves it with its own movements and draws the weapon. Under **Moves like** choose how they fight: sword, lance, axe, bow, dagger, tome, staff or fists. You see all four poses moving before you save. Everything happens in your browser and nothing is sent anywhere.

**The layout.** **Save the empty layout** gives you a sheet (512 by 288) with a box for every part: three heads along the top, chest and waist beside them, then arms and legs, then hands. The red dot is where the part turns. Draw everybody facing right, on foot, limbs hanging down. Anything outside the boxes, such as a cape, is not used. A larger sheet is fine as long as these boxes stay where they are.

**Something sits wrong.** Open **Something looks wrong? Adjust the parts**, choose the part and drag a box around the right piece, or leave the part out.

**A weapon of your own.** **Use a weapon picture** takes one picture of any size, standing upright with the handle at the bottom. A plain background is taken off, and the weapon is scaled and put in the hand. It must be the kind the movements are for: a sword picture for Sword. For a tome, one book is enough, or a closed one on the left and an open one on the right.

**Game files you got yourself.** Instead of WorldKit's movements you can use an `.ssbp` animation (SpriteStudio 5, file version 3) with the pictures of the body parts beside it. Unzip the download, press **Choose a game folder** and pick somebody from the list. Weapon pictures are often a separate download; choose that folder too. **Body** puts another figure's body, or your loose picture, on the chosen movements. WorldKit comes with no such files. People who ride are drawn sitting, so their legs look wrong on the movements for people on foot.

You can also put the files in your data under `user/images/` yourself:

| File | What it is |
| --- | --- |
| `combat-sprites/Seraphina.idle.webp` | Seraphina's figure. Also `ready`, `attack` and `hurt`. Square, see-through, **facing right**. Several squares side by side in one picture play as a movement. |
| `combat-sprites/Seraphina.attack.x2.webp` | The same, drawn twice as large (`x1.5`, `x2.5`, up to `x4`) in a picture with that much more room around her: for a chain that reaches far, or somebody who towers over the rest |
| `combat-sprites/Seraphina Bankai.idle.webp` | Seraphina while in the form called Bankai |
| `combat-sprites/Seraphina bow.idle.webp` | Seraphina while she fights with a bow; any of the ways of fighting below works |
| `combat-sprites/Paladin.idle.webp` | Anyone of that class with no figure of their own |
| `combat-sprites/sword.idle.webp` | Anyone else who fights that way: `sword`, `lance`, `axe`, `bow`, `dagger`, `fists`, `tome`, `staff`, `greatsword`, `gun`, `whip`, `gadget`, `beast`, `breath` |
| `combat-sprites/horse lance.idle.webp` | The same for soldiers who ride, fly or wear heavy armour: `horse`, `pegasus`, `wyvern` or `armor` and a way of fighting. Read from their class, else from their name ("Imperial Cavalier") |
| `combat-sprites/bow.shot.webp` | What flies to the target, pointing right: `bow`, `gun`, an ability by its name or an element. Without it a bow or gun has a drawn streak |
| `combat-sprites/Cero.beam.webp` | What reaches from one fighter to the other at once, pointing right, by an ability's name. It is stretched to the distance |
| `combat-sprites/fire.effect.webp` | What a blow looks like as it lands: an ability by its name, an element (`fire`, `thunder`, `ice`, `water`, `wind`, `earth`, `plant`, `light`, `dark`, `poison`, `blood`, `space`, `illusion`, `anti`), a way of fighting, or `slash`, `pierce`, `blow`, `magic`. `slash crit` for a critical hit, `block`, `heal`, `ward`, `defend`, `release` |
| `worldkit-battle-maps/Old Bridge.map.webp` | A battlefield, 6 by 8 tiles (540 by 720 fits exactly). Mark its woods, water and walls under **Battle maps**. A set of maps can bring its ground along in `user/files/worldkit-battle-maps.json`: `{ "old_bridge": ["..f...", ...] }`, eight rows of six, `f` forest, `m` mountain, `w` water, `#` wall. |
| `worldkit-battle-maps/Old Bridge.scene.webp` | What stands behind the fighters in a scene there; `any.scene.webp` for every map |

With the **Content Kit** the map has effects and sounds for every element, for weapons, healing, guarding and more. WorldKit uses the kit's battle maps, figures, effects, combat art and sounds by itself, whatever it holds. Either download the whole kit, or choose the packs **Battle Effects**, **Common** and **Effects**. A picture of your own with the same name goes first. **Sound: on/off** above the map is for the map's own sounds only; combat art has its own switch. They do not need the story's Sound Effects to be on.

To use one set of battle maps in every profile, download the whole kit and put them in `local/maps/` in its folder (`public/scripts/extensions/third-party/Worldkit-Content/`), named as above, with their ground in `local/maps/ground.json`. Then run `node tools/build-local.mjs` there. That folder is never part of the kit's repository, and updating the kit leaves it alone. **Removing the kit deletes it**, so keep a copy.

You can also give the map sounds of your own with a sound pack in `data/<your user>/user/files/worldkit-battle-sounds/`: a `map.json` like any other sound map, with names such as `battle_slash`, `battle_fire`, `battle_swing`, `battle_bow_swing`, `battle_miss`, `battle_block`, `battle_heal`, `battle_crit`, `battle_down`, `battle_step`, `battle_phase_player`, `battle_phase_foe` and `battle_victory`. An ability's own name works too (`battle_thoron`). These go before the Content Kit's.

The way a weapon moves is read from its kind and name (boots fight like fists, a chain like a whip) and only decides the figure, the icon and the reach. What it does stays with your weapon rules and abilities.

#### Bodies with a weak spot

Some foes cannot be worn down: a Titan, a golem, a machine. World rules can give an ability a **body**, and whoever has that ability fights like this:

- **Ordinary blows only cut it.** The number over it says how far you are ("Cut 1/2"). Some weapons cannot cut it at all and glance off. Armoured bodies need a strong blow or one that pierces.
- **Enough cuts open the weak spot** ("Nape open!"). A move aimed at the weak spot then takes most or all of its health. Aimed at a closed one, only a perfect hit gets through, at half its worth.
- **Its wounds close** on each of its own turns, so go in together: one opens it, the next one strikes.
- **It can seize somebody.** They lose their turn, and on its next turn it bites down. Any friend who cuts it first sets them free.
- **Somebody can turn into one** in the middle of a fight, with a full bar of health for that form. In a spar nobody does.

Such a fight is not stretched or shortened to a set length: it uses the numbers on the sheets, and the setup screen judges it by how often your side would win. In world rules the keys are `body` on a passive ability, `weak`, `cut`, `pierce`, `grab` and `bite` in the effect of an active one, and `health` in `turns`.

The Content Kit's **Battle Effects** pack has pictures for all of this. Your own go in `combat-sprites/` as `Body Cut.effect.webp`, `Weak Open.effect.webp`, `Weak Struck.effect.webp`, `Seized.effect.webp`, `Titan Bite.effect.webp`, `Titan Release.effect.webp`, `Titan.effect.webp` and `Steam.effect.webp`. Guns sound like what they are called: pistol, revolver, rifle, musket, sniper, shotgun, machine gun or silenced.

#### Combat art

A picture can play over the fight, with a sound, when someone attacks, lands a critical hit, is hurt, defends, evades or protects a friend, or uses an ability that has its own picture. **A moment with no picture shows nothing and plays nothing**, so a fight without art is just as it was. Tap a picture to skip it.

Everything is under **Combat**, **Combat Art**:

- **Show Combat Art In Fights**, **Play A Sound With Each Picture**, **Also In Fights You Watch** and **Speed**.
- **This World's Own Look** (optional): for a world where people look different, like a war after a time skip. Type a name, such as `War`, while you are in that world. **Look** then appears beside **Pictures for**, with two sets: the ones only this world uses, and the ones every world shares. A faded tile is the shared picture, which plays until you add one for the look. Files are named `Seraphina (War).attack.webp`. A sound picked for a picture holds in both.
- **Pictures for**: pick a person (a character, your persona, a generic enemy class, or Anyone). Their six moments show as tiles, then their own abilities and gear. Tap an empty tile to add its picture; on a phone this opens your photos. Tap a full tile to replace its picture or add another one beside it (you are asked which first, with the old and new side by side). **Play** shows the picture with its sound (the WorldKit menu folds to a small bar at the top while it plays, so you see it over the chat, and opens again by itself when it is done), the list under it picks its sound, and the play button next to the list plays just the sound. The bin on a picture (or **Delete** under it) deletes it after one question; with several pictures in one tile you tick which ones go.
- **Add several...**: pick many pictures at once, named after the moments or abilities (`attack.png`, `crit.png`, `hurt.png`, `Bolganone.png`, or `Seraphina.attack.png` for someone else). You see what each file will become before anything is saved, and are asked whether to replace or keep both where a picture is already there. Names that match nothing are skipped and listed.
- **Another ability, action or weapon...**: a picture for any of the world's abilities, actions or named weapons, or a name you type.
- **Specials** (under each person's tiles): **Create a special...** names your own art, like Bankai, picks its picture and ticks when it plays: any of the six moments, the person's own abilities and gear, or any ability, action or weapon of the world. With nothing ticked it plays when an ability with its own name is used. In a fight a special comes before the plain picture for those moments, in gold, with its name across the screen. Tap it to change when it plays or its picture; **Remove** asks first, and deletes its picture only if you leave that ticked. A special made for Anyone plays for everyone.
- **Sounds of abilities and attacks**: every ability, action and weapon of the world with the sound it plays, a list to change it, and a play button to hear it.
- **Sound of each moment**: the sound a moment plays when nothing better fits, each with a play button.

Every picture is saved under the name a fight looks for, so nothing has to be renamed by hand. Pictures added before this was fixed were saved as `Seraphina_attack.png` (SillyTavern's own save turns dots into underscores); those are read too, so they need no renaming.

The pictures live in your SillyTavern data at `data/<your user>/user/images/worldkit-combat-art/`, so they are part of your data backup. You can also copy files there yourself, named `WHO.WHAT.webp` (png, gif, jpg and avif work too; animated webp and gif play):

| File | When it plays |
| --- | --- |
| `Seraphina.attack.webp` | Seraphina attacks |
| `Seraphina.crit.webp` | Seraphina lands a critical hit (without one, her attack picture is used) |
| `Seraphina.hurt.webp` | Seraphina is hit |
| `Seraphina.defend.webp` | Seraphina braces, or a blow is blocked by her shield ability |
| `Seraphina.evade.webp` | Seraphina dodges, or a blow misses her because she dodged |
| `Seraphina.protect.webp` | Seraphina guards a friend, or steps in front of a blow meant for them |
| `Seraphina.Bolganone.webp` | Seraphina uses Bolganone (instead of her attack picture); works for any ability, action or weapon name |
| `any.Bolganone.webp` | anyone uses Bolganone and has no picture of their own for it |
| `any.hurt.webp` | anyone is hurt and has no hurt picture of their own |
| `Seraphina.attack.2.webp` | a second attack picture: one of them is picked each time |
| `Brigand.attack.webp` | a generic enemy, by its class name |

Case, spaces, dashes and accents in the name do not matter (`Kidō Bolt`, `kido bolt` and `kido_bolt` are the same). A passive that fires on a blow (for example Astra) uses its own picture if there is one.

The sounds come from the sound maps: the one picked under **Writing Rules**, **Sound Effects**, then the Content Kit's sound effects library and common sounds. Without a pick, an ability whose name says what it is gets a sound that fits (fire, thunder, wind, dark, heal, bow, lance, axe, sword, punch, kidō, cero), and otherwise the moment's sound: attack `sword_swing`, critical hit `critical_hit`, hurt `punch_hit`, defend `sword_on_shield`, evade `cloth_fast_movement`, protect `shield_block`.

### Tips and gotchas

- The type editor is for building your own rules. You do not need it for the built-in worlds.
- Combat and table talk cost AI requests. Set the Combat connection to a cheaper one if you want to control costs.

---

## Scene

The Scene module reads where and when the story is from the scene header at the top of a reply, for example:

`[ Time 07:24 AM | Friday, May 01, 1180 | 📍 Harbour Inn - Common Room | Drizzle ]`

Turn it on in **Scene**. It is off by default, and while it is off it does nothing at all.

- **Status** shows the place, the weather (a kind such as rain or snow, with light, moderate or heavy), the time, and which message they came from. With no header in the chat, the time is your device's and the place stays the last one known.
- **Location map** is one list of places for every world. A place has a name, an optional world label (only for sorting and for **Match places of**), a parent (a room inside a building), other names (aliases), and a picture. Tick **Regex** on an alias to write a regular expression instead.
- **How a place is matched**: a name or alias must equal the whole place text or one part of it. "Harbour Inn - Common Room" has the parts "Harbour Inn" and "Common Room", so a place called Common Room inside Harbour Inn wins over Harbour Inn itself. A parent's name never matches its children. When two places match equally well, nothing is picked and the status says so; give one of them an extra alias.
- **Test a place** shows which place a text would match, and why.
- **Places and backgrounds** (its own switch, also off by default) puts the matched place's picture on the chat, or its parent's if it has none. Pictures come from SillyTavern's backgrounds folder. A background you locked yourself in a chat is left alone.
- **Import** and **Export** save the map as a file. Importing adds new places and keeps the ones you already have.

Other parts of Worldkit can read the scene too.

The switch at the top turns the whole module on or off; while it is off the page shows only that switch and one line. Under it the page has four groups, **Time** (Calendar), **Places** (Places and backgrounds, Explore maps), **Looks** (Weather effects, Expression sprites) and **Help** (Where this gets its information). Each part has its own switch first in its header: switching it on opens it, switching it off folds its settings away, and a tap on its title opens or closes it at any time. On a phone one part is open at a time. What you opened stays open until SillyTavern is reloaded.

### Calendar

The **Calendar** part gives each chat a story clock, ties it to your real time, and knows birthdays, holidays and events. It is off by default, and while it is off nothing about your prompts changes. It works beside **Scene Header**: the header in a reply still says what time it is, and the calendar follows it.

**How story time passes.** Two choices, each off until you set it.

- **While I play**: the story model decides (with **Tell the story model** on, it is told the time the last message ended and to move time on as long as the scene takes, and the calendar follows its header); or **Set time per message** adds the same story minutes with every message, however long you take to write it: your message, and then the reply, so with 10 minutes a reply takes place 10 minutes after your message and the next message of yours 10 minutes after that (the header of the reply is told to show its own time, also while **Tell the story model** is off; a few minutes more there are not counted, but the calendar follows when the scene skips ahead by more than 15 minutes, or by more than your set time if that is longer); or time runs along with your real time at the speed you pick. With a speed, one message never adds more than an hour, so a pause cannot skip a day.
- **While I am away**: say what **one real week** is in the story, such as 1 day, 2 weeks or 4 weeks. The ready presets are **Slow**, **Short**, **Medium** and **Long**; set your own, give it a name and press **Save as preset** to keep it. A break starts after 30 minutes and can jump at most 92 story days; both numbers can be changed.

**Coming back after a break.** The time passes by itself. A small bar above the chat box says how much, and one tap changes it: a night, **Until next morning**, another length, or **Stay in the scene** to take it back. Under **More** you can say what you did in that time and whether you were together or apart. The bar goes away with your next message. If you would rather choose before any time passes, tick **Ask me each time before any time passes**. A jump is kept with its message, so a swipe is told the same, and a branch keeps its own time.

**Tell the story model** adds one short line with each reply, and more after a break: how long it was, and what came and went meanwhile. The wording for a short, a day-long, a week-long and a longer break is under **The words it gets**; **Restore the original** brings a text back.

**The calendar window.** Open it with **Open the calendar**, from the wand menu beside the chat box, or with the calendar button on the Explore map. It shows the story's month. Tap a day to see it or to **Add** something of your own: a holiday, a festival, a one-off or something that happens every week, for this chat only or for every chat. **Hold time** makes the clock stand still, and **Set the date** puts it where you want it: pick the month, then type the day and the year. Any year works as the story writes it, such as 850 or 12, never read as 1950 or 2012. When you set it back (up to a month), the fights, games, activities and Cognition entries (memories and what happened) dated the day that was wrong move to the new day at once, and a note says which, with **Put back**. Only that one day moves, and only what was written while the calendar stood on it: entries from messages written before the calendar was on, or on another day of the story, keep their day, so a chat that really was on that day weeks before is left alone. Unfinished business keeps its due day, and scenes already written in the Story record keep theirs. When you type a later day, or one further back, the note only offers to move them. When a reply's header jumps more than a year ahead, the window asks before it goes there. When the clock passes midnight, the next reply is told that a new day has begun and which date to write in its header.

**Birthdays and events.** A birthday is set on the character's own **Birthday** tab, with who knows about it: everybody, only some, or nobody. **Pick a ready list** offers birthdays and holidays for Fire Emblem: Three Houses, Bleach, Black Clover and Attack on Titan. Nothing is added until you tick it, and dates that sources disagree on carry a question mark and start unticked. Your own events can be saved to a file and read from one. **Month names of this world** shows a world's own month names beside the normal ones.

**Use it in other modules.** Four switches, all off at first.

- **Phone**: texts know the real gap since the last one, birthdays and festivals.
- **Activities**: what you do takes story time, a birthday counts more, and a festival stands in front.
- **Cognition**: promises run out by the calendar, and the calendar shows them. What Cognition keeps from a reply is dated by the calendar's day for that reply, so a header that kept yesterday's date past midnight does not count.
  - Any unfinished business with a day it runs out on is shown on that day, marked **From Cognition**. It goes when its reply is swiped away, regenerated or deleted, and comes back when you swipe back, also while the calendar is open.
  - The pencil beside one puts it right there: the words, the people, when it is due and the day itself. The bin removes it (tap it twice) from the calendar, from Cognition and from what the story is told, for good. What people remember of that moment is an entry of its own under the reply, and stays.
  - **Make it an event** copies it into an event of your own. That one stays, whatever becomes of the promise; change or delete it like your other events.
- **Explore and weather**: maps and the weather's time of day go by the calendar's clock.

### Weather effects and the performance test

The **Weather effects** part of the Scene pane draws the scene's weather over the chat. It needs the Scene module on, and it is off by default; while the switch in its header is off nothing is drawn or running.

- **Density** sets how many particles are drawn. New phone and tablet installs start lower than computers.
- **Low power** draws fewer particles and skips the extras. **Automatic low power** turns it on by itself when the device asks for reduced motion or the battery is low.
- **Weathers** lists every effect with an on/off switch. The badge says how hard it is on the device: **light** is easy, **medium** is fine on most devices, **heavy** can slow a phone, so heavy ones start off. When a weather is off, the nearest lighter one is drawn instead (a storm becomes rain, rain becomes drizzle, and so on). A weather with a density limit says "drawn at most N%".
- The line under the main switch says what is being shown now, and, underneath, why: the weather text the scene has (it comes from the header), what that was read as (for example "rain, light"), and what is actually drawn. If nothing shows, this says why ("no weather text in the header", "Rain is switched off in the list below", and so on).

**Where the weather comes from.** The weather, the date, the time and the place all come from the header the story model writes at the top of every reply, such as `[ 🕰️ Time 07:24 AM | 🗓️ Friday, February 07, 1182 | 📍 Harbour Inn - Common Room | 🌧️ Heavy rain, 48 °F ]`. Nothing extra is asked of any model. The weather is the part after the place; extra words after the temperature are fine. With no weather in the header, no weather is drawn. Plain words are enough: "light rain", "hazy sun", "sunny, light breeze". A hazy sun is drawn as a light clear sky, and a wind in the words ("light breeze") becomes a light wind on top of the weather.

**Try a weather.** To see an effect without waiting for the story, pick a weather, intensity, time of day and wind and press **Preview it**; it is drawn now even if the scene has none, until you press **Stop previewing** or reload. In **Try some words**, type words such as "light rain" to see what they are read as, and press **Preview these words** to draw them. The main switch must be on to see a preview.

**Performance test.** Press **Run the performance test** (or choose **Weather performance test** in the wand menu next to the chat box). The test screen tries every weather at three densities, lightest first, a few seconds each, and measures how smoothly the device draws it. It works even when the Scene module or the Weather switch is off.

- It stops by itself if the frame rate collapses, frames stop arriving, or memory grows too much. You can press **Stop** or **Close** at any time. Keep the screen in front: if the page is hidden the test pauses and you choose to resume or stop.
- If a past test ended because the page froze or was closed by the system, the next test says which weather and density it was on and runs in safe mode at a lower density.
- The results list each step as good, fair or poor, and the highest density that stayed smooth for each weather. **Copy results** copies them as text. **Disable the ones that struggled** applies them at once. The last result is kept on this device.

**Turn off the ones this device struggles with** (in the Scene pane) applies the last saved test: weathers that were poor at every density are switched off, and weathers that were only smooth at a lower density get a limit. It tells you what it changed in the line below the button. You can switch any of them back on in the list.


### Explore: walking on maps of the places

Explore lets your character walk around a top-down picture of the place the story is in, beside the chat. On a phone or a tablet it is a sheet over the bottom of the chat; the arrow on its bar folds it up under the top bar, so the chat box is free to type in.

**Switch it on.** **Scene**, the switch in the header of **Explore maps** (the Scene module must be on). The teal **Explore** button (a compass) then opens and closes the map. It needs a chat open.

**Maps belong to places.** Each place in the Scene's location map can have one map: a square picture seen from above. Open **Maps of the places** and press **Add map pictures**: each picture becomes the map of the place with its name (or one of its other names), or of a new place named after the file. So the Blue Lions classroom's map and the Blue Lions classroom's chat background are the same place. Maps made with the old Explore activity move onto Scene places by themselves the first time they are read; the old file is kept.

**Drawing on a map** (open a place under **Maps of the places**):

- **Wall** and **Floor**: drag over what cannot be walked on.
- **Door**: choose the place it leads to, then tap where it is. A door can lead to a place that has no map yet.
- **To do**: choose an activity, then tap where it is done. People are often busy there.
- **Seat**: tap a chair or a bench. Some people sit in the seats, and **Sit down** puts you in the nearest free one. Anybody sitting shows as their portrait.
- **In front**: drag a box over a part of the picture that is in front of people, such as a desk or an arch. It is drawn again over them.
- **Start**, **Size of people**, **Under a roof** (no weather falls there when the weather is on the map) and **Often here**.
- **Never on these maps** keeps enemies and people from elsewhere away.

**Walking.** Tap the ground to walk there, a person to go up to them, a blue mark to go through a door. The arrow keys walk too. The map shows who is where and what they are doing: busy at something to do, together with somebody, or sitting. **Places** lists every place with who is there and what they are doing.

**People.** Talking is done in the chat. Go up to somebody to see what they are up to, then **Invite along** (they walk with you), **Join in** with what they are doing, or invite them to tea, a meal or a spar (these open the activity, and leaving it brings you back to the map).

**Where people are.** With **Keep track of where people are** on (it is, once Explore is on), a short request after each reply reads where everybody is and what they are doing, with the same location rule Internal States uses and the places of your maps (with their other names) to choose from. The map then puts people where the story has them; whoever is in the scene of the chat is where the story is. Somebody somewhere no map shows is **Off this map**: they are in none of its places, and **Places** lists them under **Off these maps** with where they are. Somebody the story has not placed, or **Unknown**, turns up in different places, unless they have a starting place (below). What was read is kept on each reply, so a swipe has its own. The story model is told the last known places, Cognition reads them with the Internal States block, and Internal States leaves its own NPC LOCATIONS out meanwhile. The request runs on the **Explore: where people are** connection (Connections tab), else the Internal States one. People move when a reading comes in, but not while you are walking or sitting.

**Where people start.** A character's **Details** have a **Starting place** tab. Search your places, also those on maps inside maps, and press one: Explore then has the character there until the story puts them somewhere, instead of at random. It is one place for a character, kept on their card and in character files.

- **Who decides.** Whoever is in the scene is where the story is, and whoever walks the map with you is with you. Then the story's last word on somebody counts, also when a later reading lost track of them. Only somebody the story never placed is at their starting place. Changing it later does not move somebody the story has placed.
- **What the story is told.** While **Keep track of where people are** is on, the story model hears who in this chat is still at their starting place, and the request that reads where people are goes by it too. With it off, only the map uses it.
- **Without one** nothing changes: they turn up in different places, or where a map has them under **Often here**.
- **A place that is renamed** in the Scene keeps its characters. If it is deleted, or this world does not have it, the tab says so and they are placed as if they had none; it counts again when a place of that name is back. A place that is only a name on the world map has to be picked again after a new name.
- **A place on no map** can be picked: the story is told they are there, and the map lists them under **Off these maps**.
- The dead and people under **Never on these maps** stay off the map, wherever they start.

**The story follows, both ways.** When a reply's scene header names another place that has a map, the map goes there. When you walk through a door, invite somebody or pick another place, the story hears it with your next reply (shown under the map until then).

**Maps from the Content Kit.** Map packs (under **Explore maps** in the Content Kit) can be walked on at once: nothing has to be added. A pack's place becomes the map of your Scene place with the same name, or another name for it; one your Scene does not have stands on its own, without filling your list. Your own maps always win. To change a kit map, open it in **Maps of the places** and press **Change this map**: that makes a copy of your own, and deleting the copy brings the kit's back.

**The world map.** **World** shows one picture of the whole world with a pin for each place: a face where somebody is, a gold ring where you are. Tap a pin to see who is there and what they are doing, then **Go there**. A place with a map of its own opens its room. A place without one works too: the story is told you went there, and you can meet people and invite them from the card. The arrow keys choose a pin, your action button goes there, and the magnifying glasses, a finger or the mouse move the picture. To make one, press **Edit map** and open **World map**: add a picture, or start without one, choose a place and tap where it is. **Another place...** pins a place by its name only. If you downloaded the whole Content Kit, a world map it has for your world is there at once; otherwise **Get one from the Content Kit** fetches it.

**Maps inside maps.** A square, brown pin has a map of its own: tapping it opens that map, such as a town on the map of a continent. The button at the top left (or Backspace) goes back out, and World always opens on the map you are in. To make one, tap a pin and choose **Add a map inside** on its card, or **Add its map** in the list under **Edit map**, **World map**. Maps can go four deep.

**Making a new world.** Without a world map, **World** offers **Make a world map**, and a guide leads you through it: type your places, one on each line, with a dash in front of a place that is inside the one above it. Add a picture or go on without one, then tap where each place is. Maps inside maps follow by themselves. You can skip a place, undo a tap or stop at any time; what is on the map stays. **Add several places** under **Edit map**, **World map** does the same for a map you have. WorldKit does not draw the pictures: the Content Kit has a ComfyUI workflow for that.

**What it is like.** Each map has a line for what the place is like. When you go there, the story is told it with the next reply, together with who is there. **Do not tell it** on the map's card takes the note back.

**Keys and zoom.** The arrow keys or W A S D walk while the map has the focus, and your action button (Space, or the one chosen in the Activities settings) does what is near. The two magnifying glasses, or two fingers, bring the map closer. People who are not busy take a few steps now and then, unless your device asks for less motion.

**Each world has its own maps.** The Scene's places change with the world profile, and so do the maps. Maps made before Explore moved here are brought over the first time you open Explore in a world they were made for.

**Background and weather.** **While a map is open, the place and its weather show** either **on the chat** (the place's background, and weather over the chat, as without Explore) or **on the map** (the weather falls on the map, and the chat background is left as it is). The weather is only ever drawn in one of the two.

**Visual Novel mode.** Explore steps aside while SillyTavern's Visual Novel mode is on, and says so. The button there switches it off; SillyTavern's User Settings switch it on again.

The maps are kept in `user/files/worldkit-explore.json`, the pictures in `user/images/worldkit-explore`.

### Expression sprites

The **Expression sprites** part of the Scene pane shows a sprite outside the chat for everyone in the scene, the way SillyTavern's Character Expressions shows the sprite of the card you chat with, except that a group scene gets one sprite per person, side by side. It needs the Scene module on, and it is off by default; while the switch in its header is off nothing is drawn, read or asked.

**Who shows.** The people in the scene, as Worldkit tracks them for everything else: a speaker tag (`⟦Seraphina⟧`, or `[[Seraphina]]`) in a reply puts that person in, an alias in the tag counts as the card, and and someone who has not spoken for three messages steps out. Only people with a Worldkit card get a sprite; the status line under the switch says, for each person in the scene, which folder their sprite comes from, which expression is shown and why, or why nobody is drawn.

**Who's showing.** In a crowded scene you choose who stands beside the chat. **Who's showing in this scene** in the pane, and **Who's showing** in the wand menu beside the chat box (quicker on a phone), list everyone in the scene with a tick each: untick someone to take their sprite off, and the others move up to fill the room under **Most shown at once**. **Show everyone** puts them all back and **Switch everyone off** clears the row so you can tick just the few you want. A switch is kept with the chat, since who crowds one scene says nothing about another story; someone new who joins the scene shows until you untick them. When someone has no sprite on the page, the list opened from the wand menu says why beside their name.

**Moving and resizing them from the chat.** Open the wand menu, **Who's showing**, and press **Move and resize the sprites**, or **Move** beside one person to start with them. The list closes and a small bar shows: at the top of the screen, or over the chat in Visual Novel mode. Drag a sprite with the mouse or a finger, tap one (or pick a name) to change its **Size**, and press **Done placing**. Pressing Escape, going to another chat, opening the WorldKit menu or switching the sprites off ends it too, and everyone stays where you put them. **Reset** on the bar puts the picked person back; in the list, the round arrow beside someone who was moved does the same, and **Reset everyone's place** does it for everybody. Places are each person's own and count in every chat.

**Where the pictures come from.** Each card uses a SillyTavern sprite folder, the same folders Character Expressions uploads to (`characters/<folder>/` in your SillyTavern data). Set it under **Each person**, **Sprite folder**; left empty, the folder named after the character is used. Any number of characters can use one folder. A character file you export or import carries the folder's name, not the pictures. After changing sprites in Character Expressions press **Read the sprite folders again**.

**Adding pictures from WorldKit (handy on a phone).** With a big cast, type in the search box above **Each person** to find someone by name, other name or category; the list keeps the search while you work in it. Under **Each person**, press **Sprites: add or change pictures**. It shows the 28 expressions as tiles, each with its picture or an empty slot. Tap a tile to pick a picture from your device for that expression. **Upload several** takes many pictures at once and puts each where its file name says (`joy.png` to joy, `anger-2.png` to anger, `smug.png` to a custom smug); a picture whose name is no expression is left out and listed. Pictures go into the person's sprite folder through SillyTavern's own upload, so Character Expressions sees them too, and a folder that does not exist yet is made.

- Nothing is replaced without asking. When an expression already has a picture you choose **Replace** (the old picture is deleted) or **Add as another** (both are kept, and the old one stays the one shown). Upload several lists every picture it would replace and offers **Only add the new ones**.
- Nothing is deleted except by the bin on a tile, which names the file and asks first. A deleted picture cannot be brought back from WorldKit.
- When others use the same folder (the Seraphina test cast all do), the panel says so: a change shows for all of them. **Give <name> a folder of their own** points that person at a new folder named after them, and leaves the shared pictures as they are.

**Moving portraits.** Someone with a moving portrait (added on their **Gallery** tab, the same one Tea Time and Share a Meal use) stands beside the chat with that instead of a sprite folder. They breathe and blink, their mouth moves for a new line, and each of the 28 expressions shows as the nearest face the portrait has: neutral, happy, angry, sad, surprised or blushing. Six people move at once at most, and anyone past that shows the still face. With reduced motion on they hold still. **Moving portraits for those who have one**, under **Brightness, moves and marks**, switches it off. The portrait beside the dialogue is not changed by any of this.

**Which expression.** Each person's own newest lines decide it:
- **Each person's own lines, by SillyTavern's classifier, and their delivery tags** asks the classifier Character Expressions is set to use (Local, Extras, LLM or WebLLM) about each person in the scene who speaks in a reply. With Cognition's **Check Emotions** on, its label for each speaker is used instead, so nothing is asked twice. With an LLM classifier at most three speakers are asked per reply, since each is one more request. A delivery tag in the same lines (`[excited]`, `[cry]`, `[anger]`) wins over the classifier, since the story model chose it for that line.
- **Delivery tags only** reads the tags and asks nothing.
- **Always the fallback** shows the fallback expression (neutral unless you pick another).

A label the folder has no sprite for falls back to the nearest one of the 28 (happy becomes joy), then to the fallback, then to neutral.

**Big animated pictures on a phone.** Any picture SillyTavern takes works, and making it smaller is never required. Animated expressions of several MB each can be slow on mobile data or an older phone, so lighter copies help there. `tools/shrink-sprites.py` in the WorldKit folder makes them for a whole folder at once (it needs Python and Pillow, `pip install pillow`): `python shrink-sprites.py "Seraphina" "Seraphina small"`. The copies are 720 pixels tall with every second frame, and your originals are only read. `--height`, `--keep-every` and `--quality` change that. Then add the copies with **Sprites: add or change pictures**. Without Python, any program or site that resizes animated WebP does the same: about 720 pixels tall, 12 to 15 frames a second, quality 75, saved as WebP with its see-through background.

**Custom expressions.** Character Expressions keeps a list of custom expressions beside the 28, and WorldKit uses the same list. Add one under **Custom expressions** (a to z, numbers, - and _, and not starting with one of the 28, which are SillyTavern's own rules), or in Character Expressions; both see it, though SillyTavern's own settings show a new one after their next redraw. A custom expression gets a tile in every person's Sprites, an upload named after it (`smug.png`) goes to it, a tag such as `[smug]` picks it, and it can be the fallback. An LLM classifier is offered the custom expressions the way Character Expressions offers them; the Local classifier only knows the 28. Removing one asks first and only takes it off the list: its pictures stay in every folder. Where a folder has no picture for a custom expression, the nearest of the 28 is shown (smug shows pride).

**Placing them.** **Side** puts the row left of the chat, right of the chat, or across the whole width behind the chat; a side with no room (a phone) uses the whole width. **Line up**, **Height**, **Spacing** (below zero they overlap; a row too wide for its side is squeezed to fit), **Move the row sideways** and **Raise the row** place the row as a whole. **Order** is the order they joined, by name, or your own order, set with the arrows under **Each person**. **Most shown at once** (5 by default, and 5 is recommended on a phone) keeps whoever spoke most recently. Whoever spoke last is drawn on top, and **Brighten whoever spoke last** dims the others.

**Sizes hold while people speak.** A new expression, a reply being written or a change of speaker resizes nobody. Every expression is drawn at its person's own height, whatever the shape of its picture, so a very wide one can reach past their place at the sides. What changes a size is your own settings (**Height**, each person's **Size**), the window, and how many people a crowded row has to fit: when somebody new joins, everyone gets a little smaller, and somebody who steps out keeps their room until they have been quiet for 12 messages, so the others don't grow and shrink as people come and go. If one expression still looks bigger, its picture is drawn closer up than the others.

Each person also has their own **Size**, **Move sideways**, **Move up** and **Mirror**. **Place them by hand** (the same as **Move and resize the sprites** in **Who's showing**, above) lets you drag a sprite on the page (with a finger on a phone; the sprites come in front of the chat while you place them) and resize it with **Size** on the bar the menu folds to, so you see the change as you make it: tap a sprite (or pick a name, or **Everyone**), then use the slider or its - and + buttons. The mouse wheel over a sprite works too; each person keeps the place you give them until you press **Reset** (theirs) or **Reset everyone's place**. The WorldKit menu folds to a small bar at the top while you place them, so the page can be seen and the sprites dragged; press **Done placing** on the bar (or in the menu) when finished, or **Open the menu** to go back to the settings without stopping. Closing the menu, or pressing Escape, also ends placing, so the sprites never keep catching taps. Any time, the fold button beside the menu's close button folds it the same way. **Hide SillyTavern's own expression sprite while these show** (on by default) stops the card you chat with being drawn twice when Character Expressions is on too.

**Visual Novel mode.** SillyTavern's Visual Novel mode (User Settings) moves the chat into a strip along the bottom of the screen, on a phone too. The sprites follow it by themselves: the row spans the whole width, in the middle, and by default stands on top of the chat strip so everyone is seen whole (**In Visual Novel mode, Stand**). **Behind the chat strip** makes them tall and lets the chat cover their legs, the way SillyTavern's own Visual Novel sprites look; on a phone that hides most of them, so keep **On top of the chat strip** there. **Height in Visual Novel mode** sizes them. When there are more people than fit across, they are made smaller rather than piled on top of each other. Switching Visual Novel mode on or off, or turning a phone, lays them out again.

To try it: turn on Visual Novel mode in SillyTavern's User Settings, open a chat with the test cast, and have a reply tag two or three of them. On a phone, open the same chat in the phone's browser with Visual Novel mode on; the row stands above the chat strip, and **Who's showing** in the wand menu picks who is on and moves them.

**Moves and marks.** Each has its own switch under **Brightness, moves and marks**. They are light: nothing loops, and a move plays once when an expression changes. With reduced motion on (on the device, or in SillyTavern's settings) only fades are kept.
- **A small move when the expression changes**: a hop for joy and excitement, a shake for anger, a slow sink for sadness and grief, a lean for admiration and love, a jolt for surprise and fear. None of them changes the sprite's size.
- **A mark beside the head**: a heart for love, sparkles for joy, a sweat drop for nerves, an anger mark, a question mark, an exclamation mark or a tear. It fades after a few seconds unless **Keep the marks showing** is on; **Mark size**, **Mark height** and **Mark sideways** place it. The marks are built in and work for every character. To use your own, press **Marks: use my own pictures** and tap a mark: your pictures go into one sprite folder (**Marks folder**, "WorldKit overlays" unless you change it), named after the mark (`heart.png`, `tear.png`). A picture named after a feeling (`smug.png`) is used for that feeling alone. The bin takes your picture away and the built-in mark shows again.

**Trying it with Seraphina.** SillyTavern installs its sample character Seraphina with 28 expression sprites. `docs/examples/seraphina-sprite-cast.characters.json` is a test cast of four people who all use them: Seraphina, Elowen (alias "Elowen the Herbalist"), Thalia ("Sir Thalia") and Mira ("Mira the Bard"). Import it under **Characters, Import characters**, add them to a chat's cast, turn on the Scene module and **Expression sprites**, then have the story model write a reply such as this one (or edit the last reply into it):

```
⟦Seraphina⟧ [caring]"You're hurt. Sit, let me look at that."[/caring]
⟦Elowen the Herbalist⟧ [excited]"A visitor! I brought willow bark!"[/excited]
⟦Sir Thalia⟧ (Another stranger in the glade.)
⟦Mira the Bard⟧ [laugh]"Don't mind Thalia."[/laugh]
```

All four stand beside the chat, each with their own expression from the same 28 pictures.


## Prompts tab

### What a prompt is

A **prompt** is a set of instructions Worldkit sends to a model. The model reads it before writing a reply or a tracker update. Each prompt has a **recommended text**, which is what Worldkit uses by default.

The **Prompts** tab lists every prompt that applies to your current setup. Each prompt also shows the reply budget it uses, and the count of its text.

### The Default and My own dropdown

Each prompt has a dropdown at the top right.

- **Default** shows the built-in prompt.
- **My own** is what you get when you type in the box. Your text is kept separately, so you can switch between Default and My own without losing either.
- Some prompts also have extra templates. They appear in the dropdown between Default and My own.

**How to use it.**

1. Go to **Prompts**.
2. Find the prompt you want to change.
3. To look at the built-in text, leave the dropdown on **Default**.
4. To change it, click in the box and type. The dropdown changes to **My own** on its own.
5. To go back, choose **Default** in the dropdown.

The note under each box says: "Default is the built-in prompt. Type in the box and it becomes My own."

### Phone prompts and Tracker prompts

- **Phone prompts** is a collapsible group, closed by default. It holds the phone's prompts, such as the **Phone System Prompt** and the prompts for selfies, drawings, objects and picture style.
- **Tracker prompts** is also a collapsible group. It holds the reader instructions for Vitals and Inventory, and others.
- Some prompts are also shown in the page where they are used. The note says "Also in ..." and shows where. Editing in either place is the same edit.

### The main prompts

- **Dialogue Format**: the instruction that asks the model for the speaker format. Also on **Writing Rules**.
- **System Rules & Logic**: shown only in inline mode.
- **Internal States: Instructions And Template**: shown only when Internal States is set to be written after the reply.
- **Vitals: Reader Instructions**, **Inventory: Reader Instructions**: the readers' instructions.
- **Phone System Prompt**: tells the model how to write phone texts. It has the placeholders `<<user>>` and `<<contact>>`. A preset called **Short replies** is available.
- **Phone: Selfie Prompt**: the instruction for selfies. Its placeholders are `{NAME}`, `{LOOK}`, `{OUTFIT}`, `{EXPRESSION}`, `{BACKGROUND}`, `{POSE}`, `{TIME}`, `{REQUEST}`, `{SCENE}` and `{STYLE}`.
- **Phone: Picture Style**, **Phone: Drawing**, **Phone: Object** and the phone's time-of-day prompts: other photo and scene instructions.

### Placeholders

Some prompts contain words in angle brackets or braces, such as `<<user>>` or `{NAME}`. These are filled in when the prompt is sent. The count of the text counts the placeholders as written. The filled-in text, when it is sent, may be longer.

### Hidden prompts

At the bottom of the tab, a line lists prompts that are not shown because your setup does not send them. For example, a negative prompt for an image service may be hidden on a setup that does not use one. This is not a loss of the prompt.

### Tips and gotchas

- If you change a prompt, you can always return to the built-in text with **Default**.
- Some prompts have a recommended length. Longer text costs more on every request.
- The **Ban list** and its scan are on **Writing Rules**, not here.

---

## Connections tab

### What a connection is

A **connection** is the AI service a part of Worldkit uses. A **connection profile** is a saved choice of one of those services. Worldkit uses SillyTavern's Connection Manager to pick them. If the Connection Manager is not available, Worldkit uses your main API and says so on the page.

### What "Main API" means

**Main API (same as chat)** means the helper uses the connection you are chatting with. Leave an entry on this choice unless you want a cheaper or different model for that helper.

### How the page is laid out

- The page title is **Connections**. An introduction explains that anything left on **Main API** uses your chat connection.
- The trackers' connections sit together in a collapsible group called **Trackers**. It is open by default. Inside it are **Internal states**, **Vitals** and **Inventory**.
- Below the group are **Combat**, **Cognition**, **Ban scan**, **Phone** and **Games**.

The **Phone** and **Games** entries use the connection each module already has. Changing them here changes the same setting.

### How to use it

1. Open the Worldkit menu and go to **Connections**.
2. Find the helper you want (for example, **Vitals**).
3. Open its dropdown and choose a connection profile, or leave it on **Main API (same as chat)**.

### Tips and gotchas

- A helper on a different connection may cost a different amount. Check your AI service's prices.
- If a connection is not available, Worldkit falls back to your main API.
- The ban scan says **Empty means your main API**.

---

## Vectors

![Rivalry history and fight talk remembered](images/vectors-battle-history.png)
![The Ollama connection test](images/vectors-ollama.png)

### What it is

Optional memory search. Worldkit can remember the story and bring back related earlier messages when they matter.

### Why you might want it

For a long chat, the model may forget an early event. Vectors can bring back the related passage.

### Turn it on

1. Open the Worldkit menu and go to **Vectors**.
2. Switch on **Use Vectors (master switch)**.
3. Worldkit needs a search service for this. The page is titled **Ollama & Search**, so Ollama is the expected service.

### How to use it

1. Go to **Vectors** and switch on **Use Vectors (master switch)**.
2. In **Ollama & Search**, check the address of your service and test the connection (there is a test button).
3. Choose how many matches to bring back.
4. Click **Remember** to store the existing history, or leave **Remember Automatically** on so new messages are stored shortly after they are written.

5. To put an entry right (a wrong date, a wrong winner), press the **pencil** beside it in the list. It changes the entry itself, so the list and what the story is told both follow. What was said in a fight or game stays. Phone texts are changed in the phone.
6. The **magnifier** changes only the words an entry is found by, never the entry. If you corrected a fight or game only there before, a note under it offers to correct the entry too.

### What you will see

A status line for each kind of memory, saying whether it is searched and why it is not if it is not. For example, a message can say that the master switch "Use Vectors" is off.

### Settings explained

- **Use Vectors (master switch)**: turns memory search on or off.
- **Remember Automatically**: stores new and changed history a moment after it is written. Off means you press **Remember** yourself.
- **Matches Per Search**: how many related records one search brings back, from 1 to 30.
- **How Close A Match Must Be**: weaker matches are ignored. 0.25 is a suggested starting point for one embedding model.
- **Messages Searched With**: how many of the latest messages are used as the search text, from 1 to 20.
- **Search Time Limit**: a slow search is dropped, so it never holds up a reply.
- **Entries Per Request**: how many entries are sent to the search service at a time while remembering, from 1 to 50.
- **Keep Model Loaded**: asks the search service to keep the model in memory.

The page also has memory kinds for **Rivalry**, **Combat**, **Games**, **Phone**, **Buzz**, **Spark** and **Cognition**. Each kind has its own switch, off to start with, and its own settings.

### Buzz and Spark

- **Buzz**: remembers the posts and replies of the open chat. A post that matters comes back to the main story when somebody the scene is about can have seen it, and to people writing on Buzz. The story is told who can have seen it and who cannot. Nothing comes back from people you muted or blocked, or who are not on the phone in this chat.
- **Spark**: remembers your Spark chats, ten messages to a memory, a list for each person. They come back only to that person: in your Spark chat, when they are older than the last 30 messages, and in that person's own texts to you. They never go to the story, a group or anybody else.
- Both need the **Phone** module to be on. The bin forgets an entry without taking it off Buzz or Spark. Unmatching somebody, or deleting the SillyTavern chat, deletes what was remembered of it.
- Buzz keeps the newest 200 posts of other people in all chats together, and besides them your own newest 100, so a busy feed never pushes out what you wrote. Your posts stay yours when you rename your persona. Spark keeps the newest 120 messages of each chat. Older ones are gone from the phone, and from the vectors with them.

### What is kept where

| What | Where it is remembered |
|---|---|
| What happens in the story, feelings, families, circles | Cognition |
| Fights, games, and who won | Vectors (**Combat**, **Games**, **Rivalry**) |
| Phone texts, Buzz posts, Spark chats | Vectors (**Phone**, **Buzz**, **Spark**) |

Buzz posts and Spark chats are not copied into Cognition, so they are not told twice. When something from them happens in the story, such as a date, Cognition remembers it from there. With the talk of a fight or game brought back, its rivalry record is left out of that reply. A phone text that a reply already gets from **Send phone texts to the main chat**, or that the story wrote itself, is left out of what **Phone** brings back.

### Tips and gotchas

- Vectors runs its searches on a separate search service rather than through your chat's AI connection.
- Each memory kind sends only as many matches as its own number allows.

---

## Lore & Scenes

### What it is

A list of whole texts that come back when the story touches on them: a scene you kept, a place, a history. Paste a text of your own, or pick entries from a lorebook. When one is found, the story gets all of it. Nothing is ever cut.

### Why you might want it

A lorebook entry only fires when one of its keywords is said. Here any line in a long text can bring it back, even when the story says it in other words.

### Turn it on

1. Open the Worldkit menu and go to **Lore & Scenes**.
2. If it says that Vectors are off, press **Turn Vectors on**. It uses the same Ollama as the [Vectors](#vectors) page.

### How to use it

1. Press **Paste a text** and paste the whole thing. The title is taken from its first heading, and you can change it. Or press **Pick from a lorebook**, choose the book, tick the entries and press **Add**.
2. Under **Use it in**, choose **This chat only** or **Every chat**. You can change this later on each text.
3. Wait until it says **Ready to be found**.
4. To check, type something you might say under **Try it**. It shows what would be sent.

### What you will see

- Each text has a tick box (off keeps it but does not use it), whether it is ready, about how many tokens it costs, and buttons to read, edit, move or remove it.
- After a reply, a box at the top says which texts were sent, and which one was left out because there was no room.

### Settings explained

- **Room For These Texts**: how much of each story prompt they may take, 6,000 tokens to start with. A scene of 9,000 characters is about 2,300. A text goes in whole or not at all. One that can never fit says so in the list, with a button that makes enough room.
- **Most Texts At Once** (More settings): at most this many in one reply, 3 to start with.
- **How Close The Meaning Must Be** (More settings): raise it if texts come back that have little to do with the scene, and lower it if the right one does not come back.

### Tips and gotchas

- There is no length limit. A text is searched in small parts that follow its headings and bullets, so headings and bullets help.
- Your lorebooks are only read, never changed. Edit an entry in the lorebook and the change is followed here. If SillyTavern sends an entry because of its keywords, it is not sent a second time.
- Texts for this chat are kept in the chat's own file, so they go along when you rename, export or branch it. Texts for every chat are kept with Worldkit's settings. Clearing the vectors loses neither.
- When Ollama does not answer, your texts are kept and can still be found by their exact words. With Vectors off, nothing is sent.
- The story model is told that these are records for the narrator, and that a character only knows what they did, saw or were told.
- With the recall agent on (Cognition), what it looks for is searched here too.

---

## Writing Rules

### What it is

The rules for how Worldkit reads a reply, how it asks the model to format dialogue, and which words to ban.

### Why you might want it

To make the speaker format reliable, and to stop repeated or unwanted phrases.

### Turn it on

Open the Worldkit menu and go to **Writing Rules**. Each feature is a card under a heading: its switch comes first, then its name and what it does. Tap the name to open its settings.

| Heading | Cards |
| --- | --- |
| **Speakers** | Dialogue Format, How Speakers Are Read |
| **Scene** | Scene Header, Character Image Prompts |
| **Tags and sounds** | Delivery Tags, Hide Tags That Are Not On Your Lists, Sound Effects |
| **Characters** | Likes and Dislikes |
| **Secrets and twists** | Hidden Identities, Knives |
| **Repetition** | Ban List |

Inside a card, **What the model is told** holds the prompt and **Where it goes in the prompt** its place. Hidden Identities and Knives have a list instead of a switch, and the card shows what it is set to. You can set up a card that is off; a line in it says so. On a phone one card is open at a time.

### How to use it

1. Switch on **Dialogue Format** (on by default). It asks the model for the speaker line that Worldkit reads.
2. Open **How Speakers Are Read** and choose **Speaker Detection**. The choices are **Speaker Tag only**, **Tag and legacy styles** and **Legacy styles only (upstream)**. The default is the speaker tag only.
3. Set **Speaker Tag Brackets** (open and close), up to 8 characters each. They are greyed out with **Legacy styles only**, which does not read them.
4. Add words that are not speakers under **Not Speakers**, so that they are not read as names.
5. Switch on **Lenient Name Matching** to match names regardless of capital letters.
6. To ban phrases, switch on **Ban List** (see below).

### What you will see

When it works, each speaker's line is styled and drawn with their portrait.

### Settings explained

- **Dialogue Format** (Ask The Model To Format Dialogue): asks the model for the speaker format.
- **Manage In SillyTavern's Prompt List**: lets the dialogue prompt be managed from SillyTavern's own prompt list instead. Off by default.
- **Format Reminder Depth** (advanced): how far back the format reminder is placed in the story.
- **Ban List** (Stop The Model Repeating Itself): turns on the ban list. The ban list stops phrases the model keeps repeating. Off by default.
- **Scan Depth** (advanced): how far back the ban scan reads.
- **Speaker Detection**: described above.
- **Speaker Tag Brackets**: the characters that wrap the speaker name.
- **Not Speakers**: words never read as names.
- **Lenient Name Matching**: matches names without caring about capital letters.

#### The other cards on this page

- **Hidden Identities**: lets a character be known by another name, or not at all, to chosen people. See [Hidden identities](#hidden-identities-secret-alter-egos-and-disguises).
- **Likes and Dislikes**: tells the main story, phone texts and Buzz what the characters there like and dislike. On by default, and nothing is sent for a character with nothing set. See [Likes and dislikes](#likes-and-dislikes).
- **Scene Header**: the prompt that asks the model to open each reply with a place, weather and time line, which the [Scene](#scene) module and Explore read. It is on for new installs; an install from before this change keeps its own setting. Switch it off if your preset already asks for such a line.
- **Delivery Tags**: lets the model mark how a line is spoken (for example whispered), so the line can be styled and, with ElevenLabs or Chatterbox voices, performed. Each tag has its own style.
- **Sound Effects**: off by default. When on, the model is told the names of the sounds in your sound map and can write `[sfx:name]` in a reply. Each one shows as a small tappable chip under the text; you can also let a new reply play its sounds by itself. Set the map address (empty uses the Content Kit sound pack), the volume, and a **Play a sound** test button. The list of names costs tokens on every reply, and the token estimate is shown.
- **Hide Tags That Are Not On Your Lists**: hides tags the model makes up, like `[giggles nervously]`, in the chat and in what is sent back to the model. Your saved messages are not changed.
- **Character Image Prompts**: lists the saved image prompt of everyone in the last few messages, so the model reuses those tags when it writes an image prompt.
- **Knives**: when a saved twist is offered to the story. See [Knives](#knives).
- **Speak buttons** (set under **Voices**, not here): a button on each message reads it aloud. A line already saved shows a filled, green button so you know replaying it costs nothing.

#### The ban list

A ban list is a list of phrases you do not want the model to repeat. A **Ban scan** reads the chat for phrases to ban. The scan uses the connection chosen under **Ban scan** in **Connections**, or your main API if it is empty.

### Tips and gotchas

- A persona or preset that asks for a different layout is the usual reason the speaker format does not work. Check your preset.
- The dialogue format prompt is also in the [Prompts tab](#prompts-tab).

---

## Appearance

### What it is

How speech and portraits look in the chat.

### Why you might want it

To make the chat easy to read, and to match the look of your theme.

### Turn it on

Open the Worldkit menu and go to **Appearance**. Most settings are on the page.

### How to use it

1. Change **Menu Text Size** and **Tracker Text Size** to make the menu and the trackers easier to read.
2. Choose a **Speech Block Dividers** style.
3. Choose **Speech Block Spacing**.
4. Switch **Enable Colored Chat Blocks** on or off.
5. Choose **Character Coloring Logic**.
6. Switch **Colour Speakers Without A Card** on or off.
7. Choose **Chat Avatar Shape** and **Chat Avatar Size**.
8. Choose **Avatar Image Scaling**.
9. Switch **Hide Default Speaker Names** on or off.

### What you will see

The chat reflects each choice straight away.

### Settings explained

- **Menu Text Size** and **Tracker Text Size**: how big the text is in the menu and the trackers.
- **Speech Block Dividers**: **Subtle Fade** (the default), **Solid Accent**, **Dashed Line** or **No Dividers**.
- **Speech Block Spacing**: the space between blocks of speech.
- **Enable Colored Chat Blocks**: colours the speech blocks.
- **Character Coloring Logic**: **Text Only**, **Soft Background**, **Left Border Accent**, **Subtle Gradient** or **Full Highlight (Strong)**.
- **Colour Speakers Without A Card**: colours speakers who have no card.
- **Chat Avatar Shape**: **Sharp Square**, **Rounded Corners** (the default) or **Perfect Circle**.
- **Chat Avatar Size**: **Small** (44 pixels), **Medium** (64 pixels, the default), **Large** (96 pixels) or **Extra Large** (132 pixels).
- **Avatar Image Scaling**: **Fit within frame** or **Fill frame completely**.
- **Hide Default Speaker Names**: hides the plain name at the start of a line.
- **Faces For Strangers**: the pool of stranger portraits (see [Characters and dialogue](#faces-for-strangers)).

### Tips and gotchas

- The Moonlit Echoes theme is recommended by the Worldkit README for better visuals.
- Changing the look of a tracker is done in [Looks](#looks), not here.

---

## Content Kit

### What it is

A tab that lists what the separate **Worldkit-Content** repository has (sample worlds, character packs, a lorebook, item lists, scene maps, artwork, sounds, regex looks and picture workflows) and downloads only the pieces you choose. **Import** on a ComfyUI workflow saves it straight into your profile's own folder, `data/<your user>/user/workflows/`; pick it afterwards from the drop-down in the Phone's ComfyUI settings.

### Why you might want it

WorldKit works fully without it. Fights, the battle map, the terrain and the figures are drawn by WorldKit itself; pictures and sounds only dress them up.

### How to use it

1. Open the Worldkit menu and go to **Content Kit**. It asks GitHub for the list. Nothing is downloaded yet.
2. The page has a heading for each area: **Worlds and characters**, **Maps and pictures**, **Sounds and looks**, and **Workflows and tools**. Under a heading is a folding card for each kind of thing, such as **Worlds** or **Family trees and groups**, with a line saying what it is. A kind with nothing in it is not shown.
   - The end of a card's header says how many there are (**10**), or how many you have (**2 of 10 added**, **1 of 3 downloaded**), so you can see it without opening the card.
   - Tap the card to open it. A line with an **i** is advice. Each box under it is one thing, with its own buttons; a green edge and a tick mark the ones you have. A card stays open after an import and when you come back. On a phone one card is open at a time.
3. Press **Import** on a world, a character pack, a look and so on. (A look is a set of regex scripts: **Import all** adds the set, and **One script at a time** lists them.) That one file is fetched and goes into Worldkit. Pressing it again refreshes it and never makes a copy.
   - A **world with people and rules together** is added to your saved worlds, beside the one you are in, which is not changed. Open it under Worlds. To start it afresh, press **Remove** and import it again; that deletes what you played there.
   - **Family trees and groups** are for when you have the characters already. They go into the world you have open, for all its chats. Import the characters first: the trees find them by name. Nothing already in your tree is changed, and **Remove** takes out only what the file added.
4. Press **Download** on artwork or sounds. Only that pack is fetched. A big sound library asks which categories you want and fetches only those; **Change** lets you pick again.
5. **Tools** are programs for your own computer, under **Workflows and tools**, such as the **Expression Animator**, which makes expression pictures breathe, blink and talk. **Download** saves a zip where your browser keeps downloads, and **Guide** opens its instructions. Nothing is added to SillyTavern.
6. **Remove** takes it off again. For a pack, that deletes exactly the files it brought.
7. **Update** appears on a pack when a newer version is out.

**Downloading everything.** Open **Address and full download** at the top and press **Download everything**. SillyTavern fetches the whole repository with git, the same way **Extensions, Install extension** does. If you already have the whole kit it keeps working as before. To keep only parts of it, press **Delete download** there, then pick what you want.

### Tips and gotchas

- **Remove** on an imported piece finds things by name or id, so something of yours that shares a name with an imported character, item or place goes too. Read the list in the confirmation.
- Removing a character pack leaves its portrait files on disk. **Advanced, Delete all character portraits** clears those.
- Battle figures and maps you added yourself are never written over by a pack.
- Choosing pieces works with an address on github.com. GitHub answers a limited number of questions an hour; if it stops, wait a while. What you have keeps working.
- Chosen packs belong to one SillyTavern user. **Share with all users** is for the whole download.

---

## Activities

### What it is

A hub of things to do with a character, or alone, opened with the green floating button. Tabs: Leisure, Study, Crafting, Training and Missions.

### Turn it on or off

It is on by default. In **Activities**, **Activities on** switches the whole module off, and **Show the button** hides only the button.

### On the screen

Every activity fits the window without scrolling; only the chat and **How to play** scroll. A long list turns into pages, with arrows under it. On a phone an activity fills the whole screen, also sideways, and **Open chat** at the bottom lays the talk over it.

### What you can do

- **Tea Time:** pick a tea, steep it, pour it in the right moment, offer a plate or something from your pack (one is used up when you finish), and talk. The guest reacts to the tea, the food and the talk.
- **Cooking:** a busy kitchen with different steps for every dish, such as scaling, kneading, frying, grilling and seasoning. The **Recipe creator** builds a recipe from your items, has one written by your model, or takes one pasted from a chat. **Share a Meal** serves the dish to a character afterwards.
- **Share a Meal:** choose a dish and eat with somebody, no cooking needed. Food from your pack can go on the table too, and one you cooked well counts for more.
- **A portrait for the table:** in a character's **Details**, **Gallery**, **Tea Time and Share a Meal portrait** takes an upload or one of their pictures. The best size is 800 x 1200, upright. See [the portrait guide](ACTIVITIES.md#portraits-for-tea-time-and-share-a-meal).
- **Fishing and Gardening:** cast near a shadow, strike when the float goes under and keep the line's tension in the green; or keep plants happy three visits in a row, one visit on each day of your story. A caught fish can go into any recipe that asks for a fish.
- **Rhythm Duel:** a sparring bout to a beat, or to a song of your own from the music folder.
- **Skill Drills:** a drill for every skill of the world, weapons included. An exam uses the drills of its own skill.
- **Signs in a Row:** repeat a chain of signs that grows by one each time.
- **Survival Dodge:** stay out of everything that comes for 75 seconds.
- **Quest Run:** a run with a job to do, another one in each world: rescue villagers, bury souls, take a relic out of a dungeon, or carry orders on the gear.
- **Crafting:** alchemy and smithing.
- **Study:** a matching-pairs game that builds what a character knows.
- **Missions:** a dungeon for you and up to three others, on Easy, Normal or Hard. Climb a map that is new every time, choose your way past fights, elites, **?** places, treasure and camps, and beat the boss. Fights are in the Combat window. **Make a dungeon with AI** makes more. See [Missions](ACTIVITIES.md#missions).
- **Who can come:** anybody in the world. Only a card whose **Persona** box is ticked, or one with your persona's name, is left out, because that is you.
- **Done with someone:** the partner remembers it in Cognition, once a day in the story. See [From Activities](#cognition) under Cognition.
- **Your own activities:** see `docs/MAKE-AN-ACTIVITY.md`. **Customize** renames activities and terms for a world; see `docs/ASSETS-README.md` for art and sounds.

### Settings

The Activities pane groups its settings: **General** (on, button, How to play), **Table talk and the model** (talk, built-in lines, cooldowns, messages sent), **How the games play** (easier timing, study board, difficulty, controls, action keys), **Skills and energy** (XP, energy cost, story minutes) and **Music and sound** (music, volume, music folder, sound map address).

- Energy cost only works while the Vitals tracker is on and tracks energy.
- The sound map address points at a sound map file of your own. An example is in `docs/examples/sound-map-example.json`. A missing file is silent.

---

## Advanced

### What it is

The master switch, logging, backups, and the menu's size.

### Turn it on

Open the Worldkit menu and go to **Advanced**.

### How to use it

1. To see every setting, switch on **Show Every Setting**. Without it, the advanced settings on other pages are hidden.
2. To turn the whole extension on or off, use **Enable Worldkit**.
3. To make the menu bigger or smaller, set **Menu Width** and **Menu Height** (each from 20 to 100).
4. To save a full backup, click **Backup Export everything**.
5. To restore a backup, click **Import a backup** and choose the file. Read the warning first.
6. To clear every character's pictures, click **Delete all character portraits** under **Portraits**. It says how many files will go and asks first. Cards and their text stay, and so do the faces for strangers.
7. To tidy portraits, click **Check portraits** under **Portraits**. It puts back portrait files a character lost from its list, moves any portrait still kept inside the settings onto disk, and takes exact copies off each character's list. It deletes no files.

Portraits are saved in `user/images/world-kit`, named after the character's id (`<id>_portrait_<time>.png`), so renaming a character, or two characters sharing a name, never mixes up whose portrait is whose. Pictures saved by older versions are named after the character's name, or sit in `user/images/sillynpc` or `user/images/worldkit`; they stay where they are, keep working and are included when you delete all portraits. WorldKit makes `user/images/world-kit` only when it saves the first portrait, and never makes the old folders: if a fresh install of an earlier version left empty `sillynpc` or `worldkit` folders there, you can delete them by hand.

With SillyTavern open in two places at once (two tabs, or a phone and a computer), a portrait added in one is no longer lost when the other saves: before saving, Worldkit merges in the portraits the other one saved. The same goes for the faces for strangers: a copy of the pool is kept in `user/files/worldkit-faces.json`, so a face added in one place is not lost and a face taken out does not come back. Adding a picture that is already in the pool does not add it twice.

Your Worldkit characters are kept in their own file, `user/files/worldkit-characters.json` in your profile's folder, rather than inside SillyTavern's `settings.json`. A profile from an older version is moved over automatically the first time it loads. **Export everything** still includes the characters.

### What you will see

When **Show Every Setting** is on, extra fields appear on the other pages, marked as advanced.

### Settings explained

- **Enable Worldkit**: master switch for the whole extension.
- **Show Every Setting**: shows the advanced settings on every page.
- **Menu Width** and **Menu Height**: the size of the menu, from 20 to 100.
- **Backup**: **Export everything** saves all your Worldkit characters and settings to a file. **Import a backup** replaces them.
- **Log Requests To The Console**: writes each request to the browser console. Useful for finding problems, but noisy.

### Tips and gotchas

- **Importing a backup replaces all your Worldkit characters and settings.** The confirmation says: "This will overwrite your current Worldkit characters and settings." Export a backup first.
- Turning off **Enable Worldkit** is the master switch. Your characters and settings are kept while it is off.

---

## Troubleshooting

Each item says what you may see, and what to try. Items marked (code reading) were found from the code and have not been tested in a running copy.

- **The chat is not decorated (no portraits, no coloured speech).**
  Check **Writing Rules**, and make sure the **Dialogue Format** switch is on. Check that your persona or preset does not ask for a different layout.

- **A tracker does nothing.**
  Check that its master switch is on (for example **Track Inventory**). A tracker that is switched off does nothing. Check the connection on **Connections**.

- **A tracker's notes are missing or empty.**
  Check that a chat is open. Trackers keep notes per chat. Check the **Reply Budget**; if the reader's reply was cut short, raise it. Use **Read the latest reply now** (Inventory) to try again.

- **Items or money are not where I expect.**
  The inventory is kept per chat. Switch to the chat where you added them.

- **`/inventory-add` or `/inventory-remove` says "Open a chat first".**
  Open a chat. The inventory is kept per chat.

- **`/inventory-remove` says "has no ..." and lists what the character has.**
  The item name does not match. Type the name as it appears in **Trackers**, then **Inventory**. A partial name works only if it matches one item.

- **An item has a strange name, such as `favorite cookie (chocolate chip cookie)`.**
  A note was typed without quotes. See the [cookie tutorial](#chocolate-chip-cookie-tutorial), step 5.

- **A slash command is not recognised.**
  Check the spelling. The command names are `/inventory-add`, `/inventory-remove`, `/inventory-preset`, `/inventory-presets`, `/gold-add` and `/gold-remove`, with the aliases shown in the table.

- **The phone does not appear.**
  Check that the switch at the top of the **Phone** page is on.

- **The phone shows no characters.**
  Check that the characters are enabled for the phone.

- **Phone texts do not reach the story.**
  Check the mode under **Send phone texts to the main chat**. In Manual mode, use the button or `/phone-send-texts`.

- **Voice notes do not play.**
  Under **Voices**, press **Test**. Check that AllTalk or Chatterbox is running and that the address is correct. Use the computer's LAN address if you are on another device.

- **The Worlds page is empty or the star button does nothing.**
  (code reading) The page appears to use two functions for the default world without importing them. This would affect the world list whenever a world exists. Try the other buttons of the page. This has not been tested in a running copy.

- **Cognition shows nothing for an older chat.**
  Cognition fills up as the story goes. Press **Read & export** on the Timeline, then **Catch up**, to read earlier messages.

- **Cognition or trackers are slow.**
  Each one adds a request on every message. Turn off trackers you do not need, or set a cheaper connection.

- **A setting is missing.**
  Switch on **Show Every Setting** under **Advanced**.

- **Fonts or a look look wrong when offline.**
  The non-default looks load fonts from the web. Offline, they may not load.

- **The Worldkit menu is too small or too large.**
  Change **Menu Width** and **Menu Height** under **Advanced**.

---

## Credits and licences

Worldkit is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. The full text is in the `LICENSE` file. Notices and licence texts for the projects Worldkit builds on are in the `licenses` folder, with a table in `licenses/NOTICE.md`. The credits are in the README.

The optional **Worldkit-Content** repository holds sample worlds, character packs, a lorebook, regex scripts, sounds and artwork. It is separate, so installing Worldkit does not download it.

---

## Knives

A knife is a short story twist kept on a character: a secret, a debt, an old grudge. Open a character, press **Combat and items** and use the **Knives** tab to add, edit, delete and tick off twists. A ticked box means it has already gone to the story. A used twist shows a **Rearm** button that makes it available to the story again (deleting is separate and removes it for good); **Rearm all** does every twist at once.

- **Suggest knives** asks the model for new twists, optionally on a theme you type, and adds them to the list for you to review. Nothing is overwritten. It uses the **Knives** connection (Connections tab; empty means the main API), and its wording is the **Knives: Suggestion Instructions** entry in the Prompts tab.
- **Sending one to the story** is set under Writing Rules, in the Knives section. It has the same options as the combat result: Off (the default), Always, Random (a chance and a cooldown) or Manual, plus where the block sits in the prompt and the wording. When it fires, one random character who is in the scene and has an unused twist has one of them offered to the story model as a hidden turn of events, and it is marked used. The model is told to weave it in naturally and never to say it was prepared.
- Knives travel with a character pack as plain text. The used flags are left behind.

---

## Where to get help

Worldkit's project page is on GitHub at **https://github.com/JasperCatStudios/WorldKit**, the address in the extension's manifest. Use that page to report problems, ask questions, or look for updates; the README links to its pull requests page for contributions. The extension grew out of SillyNPC by BrutalKoala; see the credits above.
nTo report a bug, see [REPORTING-BUGS.md](REPORTING-BUGS.md).
