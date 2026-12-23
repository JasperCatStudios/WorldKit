# WorldKit plan: Cognition in phone, combat and activities, and circle standing

Written Dec 22, 2026. The live copy, which may be newer, is the Claude Doc https://claude.ai/artifact/19LfFGV2Xhp2se2TBqCcUa.

## Summary

The phone, combat and activities already get a Cognition block today, but it is the main story’s block from the last reply, built for whoever was in that scene. This plan gives each of them its own small block, built for the person who is speaking, and adds a standing score between circles that is kept as a list of gains and losses, so undo, swipes and deletes stay exact.

Work happens on the branch `cognition-standing` (made from MajorUpdate at ab10f38). No feature code is written yet. The improved activity guide is on that branch as `docs/MAKE-AN-ACTIVITY.md`.

### Decisions

All seven were decided by Jessie on Dec 21, 2026: each one goes with the suggestion in the last column.

| Decision | Options | Chosen (decided by Jessie, Dec 21) |
| --- | --- | --- |
| How standing is kept between two circles | One shared score per pair, or each circle’s own view of the other | One shared score per pair. It is half the data, and easier for a small model to read and to change. |
| How standing reads in prompts | Words (“cold, worse lately”) or numbers (“-35”) | Words. Numbers show only in the Circles tab. |
| What changes standing by itself | Only the reading pass after each reply, or also fights, truces and wars | Start with the reading pass and hand edits. Add fights and truces as a switch, off by default. |
| Secrets in replies with several voices (a group text thread, a group combat chat) | Leave secrets out, or send them with the “each person knows only their own” line | Leave them out. One request with several voices cannot keep secrets apart reliably. |
| A person’s standing with a circle (the player’s reputation with a house) | Now, later, or never | Later. The data model leaves room for it, so it costs nothing to add. Asked for and built on Dec 23, 2026 (`src/cognition-reputation-core.js`), with a place for both in the Cognition tracker. |
| Internal States in the phone, combat and activities | Keep out, or send | Keep out. It is the whole cast’s agendas and secrets in one block. |
| Searching memories by meaning for each request | On or off per place | On for the phone and activities, off for combat lines, which come many times a turn. |

## What happens today

Every side module copies the main story’s memory slots into its own prompt, and the Cognition slot is one of them. That copy is the cause of most of the gaps below.

| Where | What it sends now | Problem |
| --- | --- | --- |
| `src/context-blocks.js` `extensionMemoryBlock()` | Every extension slot whose key starts with `contextMemoryKeys` (default `3_vectfox, summaryception, worldkit_cognition`), cut at 6000 characters | The cut can land mid-line. The Cognition part is the block for the last story scene, not for the person speaking. |
| Phone: `modules/phone/phone.js` `buildRequest()` | Persona, that memory copy, the clock, the story tail, the text thread | A contact who was not in the last scene gets nothing about themselves, and does see the scene people’s secrets. The trimming loop shortens the story tail and the thread, never the memory copy. |
| Activities: `activities-runtime.js` `askPartner()` and `tea-persona.js` | The same copy, passed to `buildTalkRequest()` in `src/activity-talk-core.js` | Each block is clipped to 1500 characters there, so the Cognition part is usually cut in the middle. |
| Combat: `combat-window.js` `watcherSystem()`, `chatSystem()`, `groupChatSystem()`, the ready-talk prompt | The same copy, plus the fighter’s profile and `rivalryBlock()` | Same targeting and secrets problem. Nothing from a fight goes back into Cognition. |
| Internal States (`src/internal-states.js`) | Its slot key `sillynpc-internal-states` is not in the list | Good as it is: it is the whole cast’s agendas and secrets. |

What can be reused:

- `buildCognitionBlock()` in `src/cognition-recall-core.js` is pure and takes any list of people as the scene. It already handles budgets, secrets per holder, family and circle lines and open loops.
- `buildCurrentCognition()` in `src/cognition-inject.js` shows the runtime steps: roster, recent text, vector search, archived memories, feelings, kin lines.
- Circles live per world in the settings (`cognition-circles-core.js`), with conflicts between circles (`cognition-conflicts-core.js`: a kind and a heat of low, medium or high). A chat’s own changes are `kinChanges` records laid over that canon (`cognition-kin-story-core.js`).
- Undo already works by records: what a read adds is noted with `noteAdded()`, and `revertRead()` takes it back on a swipe, a regenerate or a delete. Records with no read behind them (hand edits, activities) are never taken back.

Two things to fix on the way:

- `reconcileWithChat()` in `src/cognition-store-core.js` renames the source keys of events, knowledge, memories, relationships, moments and loops after a delete, but not of `kinChanges`. A story change can then point at the wrong message.
- The light reading pass already gets the circles list (`buildLightPrompt()` in `src/cognition-extract-core.js`, rules in `KIN_RULES`), so standing changes can ride on the same request with no extra model call.

Three small fixes for activity files, found while checking the Intimacy Simulator file. They fit with Step 0:

- `runScript()` in `modules/activities/activities-scripts.js` marks a file “Loaded” even when it has a syntax error, because a script tag’s error event fires only when the file cannot be fetched. It should count registrations before and after, and say “ran but added no activity” or show the browser’s error for that file.
- A drop-in activity gets no signal when its window closes or Play again starts a new run, so a timer it forgets keeps running and can call `settle()` later, out of sight. `buildCustomApi()` in `activities-custom.js` could add `api.alive()` and `api.onEnd(fn)`, and ignore `settle()` once the window is closed.
- `api.win.onSay` keeps the handler of the last game that set one, so typing in a custom activity can reach an earlier built-in game’s handler. `showCustom()` in `activities.js` should clear it before each run.

## Part A: Cognition in the phone, combat and activities

Each request gets a block built for the people who speak in it, from what they remember, how they see the others present, their family and circle lines and the open loops they know of. The main story keeps its own block exactly as it is.

### Who each block is for

| Place and request | Voices (holders) | Also present (relationships, shared circles) | Default budget |
| --- | --- | --- | --- |
| Phone, one contact | The contact | The player | 800 tokens |
| Phone, group thread | Every member | The player | 1000 tokens in all |
| Activity talk, tea | The partner | The player | 400 tokens |
| Combat, a line after a turn or a watcher’s line | That one person | Fighters on both sides and the watchers | 300 tokens |
| Combat, group chat and talk before the fight | Everyone answering | Fighters and watchers | 600 tokens |

The player is never a holder here: the player’s own memories stay out, because nobody in these requests may know them.

### How the block is built

1. **Pure core, new file `src/cognition-voice-core.js`.** `buildVoiceBlock(store, roster, { voices, present, recentText, similarity, kin, feelings, budget, group })` calls `buildCognitionBlock()` with `scene = voices + present` and a new option `holders: voices`, so only the voices get sections. It sets a small `inject` for side places (at most 3 memories each, 2 known facts, 1 open loop, 2 family or circle lines) and a heading that fits: “\[WHAT MIRA REMEMBERS, AND HOW MIRA SEES THE OTHERS HERE\]”. One change in `cognition-recall-core.js`: `buildCognitionBlock()` takes `holders` and `heading`, and by default works as now.
2. **Runtime, new file `src/cognition-voice.js`.** `cognitionForVoice(place, { voices, present, said })` returns the text, or ‘’ when Cognition or that place’s switch is off. It maps names to roster IDs with `cognitionRoster().idOf()`, takes the recent text from the place’s own talk (the last texts of the thread, the activity talk so far, the last fight lines) plus the main chat’s last messages, and reuses the steps of `buildCurrentCognition()`: `searchCognition()` when that place’s search is on, `archivedCandidates()` and `archivedMemories()`, `feelingsForRecall()`, and `kinLinesForBlock()` with the voices and present people as the scene. The recall agent is not used here, since it costs a model call.
3. **A short cache.** The same place, voices and recent text within 60 seconds, with no Cognition change in between (`cognitionRevision()` from `src/cognition-rev.js`), reuse the last block. Combat lines come several times a turn and need this.

### Who knows what

- **One voice:** only that person’s section, the facts and open loops they know of, and their own secrets. A line under the block says: “These are yours. Never say a secret to someone who does not know it.”
- **Several voices in one request:** each voice gets a section, the existing line “Each person knows only what is written under their own name” stays, and by default “Secrets:” lines are left out (decision above).
- **Circles and family:** read with the speaker as the viewer, so a secret circle or a secret membership shows only to its members and leaders, as `canSee()` already rules.
- **Hidden identities and claims:** unchanged, they already come through each holder’s knowledge rows.
- **Internal States:** never sent to these places.

### Where it goes in each prompt

| Place | Function | Change |
| --- | --- | --- |
| Phone | `buildRequest()` in `modules/phone/phone.js` | Add the block to `head` after the persona. The trimming loop may shrink it to half its budget before it drops story lines. The prompt viewer shows it, since it is part of the message. |
| Activities | `askPartner()` in `activities-runtime.js`, `tea-persona.js` | Pass it as its own field `cognition` to `buildTalkRequest()`, which clips it at its budget on a line end instead of at 1500 characters. |
| Combat | `watcherSystem()`, `chatSystem()`, `groupChatSystem()`, ready talk in `combat-window.js` | Add it after the profile. |
| All three | `extensionMemoryBlock()` in `src/context-blocks.js` | Takes `skip: ['worldkit_cognition']` while that place has its own block, so it is not sent twice. Its 6000-character cut moves to a line end. |

### Settings and screens

- `src/cognition-settings-core.js`: a new `places` group, `{ phone, activities, combat }`, each with `on`, `budget` and `search`. Defaults as in the tables above.
- `src/ui-cognition.js`, Cognition settings: a “Use in the phone, combat and activities” box with the three switches and budgets, and a Preview that builds the block for a picked place and person and shows its tokens.

### Feeding back (optional, after the rest)

- A finished fight gives each named fighter and watcher a memory of it, once per fight, like `recordActivity()` does for activities. The hook is where `talkEntry()` and `fightRecord()` are saved in `combat-window.js`. Undoing a fight removes those memories.
- Phone texts stay out of Cognition’s reading for now. Reading them would need its own undo for edited and deleted texts.

## Part B: Social standing between circles

Standing is a score from -100 to 100 for a pair of circles, kept as a starting value in the world plus a list of gains and losses in each chat. The score shown is always the start plus the sum of the list, so taking one change away is exact and never needs a saved “before”.

### Data

In the world record (canon, beside `circles` and `conflicts`, in `cognition-kin-core.js` `normalizeWorld()`):

```
standing: [{ id, a, b, score, note }]     // a, b: circle IDs; one entry per pair
```

In each chat’s Cognition store, a new record kind in `KINDS` of `src/cognition-store-core.js`:

```
standing: [{ id, world, a, b, delta, size, why, by, story_order, source, at }]
// a, b: circle names (as kinChanges keep names); delta: -30..30;
// size: small | big | huge; by: read | hand | fight | truce | import
```

The score is clamped once, after the sum, so the order of changes never matters. A chat over 500 changes folds its oldest into a per-pair carried value (`store.standingBase`), which keeps the totals right.

### Bands and steps

| Score | Band (the word prompts use) |
| --- | --- |
| 60 to 100 | Close |
| 20 to 59 | Warm |
| -19 to 19 | Neutral |
| -59 to -20 | Cold |
| -100 to -60 | Hostile |

A change is given in words and turned into a number: small is 5, big is 15, huge is 30, up or down. A trend word (better lately, worse lately) comes from the changes in the last 20 steps of story order.

### What changes it

1. **The reading pass after a reply.** `KIN_RULES` and `KIN_SHAPE` in `cognition-kin-story-core.js` get a `standing` list: `{ "circle": "Blue Lions", "with": "Black Eagles", "change": "down", "size": "small", "why": "a public insult at the duel" }`. Rule for the model: only when members act for their circle toward the other circle, at most two per message. `applyStandingPass()` (new, in the standing core) checks both circles exist in that world, as `conflictChange()` does, and keeps each with `addRecord()` and `noteAdded()`, so the read owns it.
2. **By hand** in the Circles tab: Raise or Lower with a size and a reason. These have no read, so no swipe or delete takes them away.
3. **Switches, off by default:** a fight between members of the two circles (down, small), a truce story change (up, big), a war story change (down, huge). A truce or war change and its standing change come from the same read, so they are undone together.

When a pair’s band crosses into Hostile while a conflict between them says Allied (or the other way), the Circles tab shows a suggestion to change the conflict. It never changes it by itself.

### How it shows

- **Circles tab** (`renderCirclesTab()` and `circleSide()` in `src/ui-cognition-family.js`): a Standing box in each circle’s side panel, one row per other circle with a bar, the band and the trend, Raise and Lower buttons, and a History fold of changes newest first: story date, +15 or -5, why, and where it came from (a link to the message, “by hand”, “after the fight with Felix”), each with Undo.
- **The board:** the line between two circles gets the band in its tooltip, and its colour follows the band when no conflict line is drawn.
- **Under each reply:** the Cognition section lists standing changes that reply made, with undo, through a new entry beside `kinChange` in the kinds list of `cognition-extract.js` and `addedByMessage()`.

### How it feeds prompts

`kinBlockLines()` in `src/cognition-kin-recall-core.js` adds one line when people from both circles are present, or one circle is present and the other was named lately: “Blue Lions and Black Eagles: cold, worse lately (a public insult at the duel).” It counts in `kinPerCharacter`, goes once even when several people share it, and a pair with a secret circle shows only to that circle’s members. The Part A blocks get it the same way.

### Undo, swipes, regenerate, delete, edits

| What happens | What standing does |
| --- | --- |
| Swipe to another reply | `readsOfOtherSwipes()` and `revertRead()` take that swipe’s changes away. Swiping back reuses the saved answer and adds them again. |
| Regenerate | The regenerate cleanup reverts the reads of the reply being replaced, as now. |
| Delete a message | `reconcileWithChat()` reverts its reads. The rename step gets `standing` and `kinChanges` added, so later changes keep pointing at the right message. |
| Undo under a reply | `undoOne(store, 'standing', id)`. |
| Edit a message and read again | The new read replaces the old one, as for every other kind. |
| Hand edits | Kept through all of the above. |
| Fight undone | Changes with that fight’s event id are removed. |

### Files and import

- **World file** (`worldToFile()`, `worldFromFile()`, `mergeWorld()` in `cognition-kin-core.js`): the canon `standing` list, by circle names. Older files with no list load as all Neutral.
- **Story changes file** (`storyChangesToFile()`, `storyChangesFromFile()`): a new `standing` field beside `changes`, keeping `STORY_FILE_VERSION` at 1. Older WorldKit reads the file and skips the field, and newer WorldKit reads older files.
- **Save to world:** adds the chat’s sum to the canon score for each pair and clears those changes from the chat, as a kinChange made canon does.
- **Renaming a circle** adds the old name to its aliases, so changes kept by name still find it. Deleting a circle warns how many standing entries go with it, like `conflictsGoWarning()`.
- **Card transfer** (`cognition-transfer-core.js`) counts standing changes in its summary line.

## Order of work

Fourteen steps, each one commit that leaves WorldKit working, with its own tests. Part A comes first because Part B’s prompt lines reuse its blocks.

| Step | Work | Files | Test |
| --- | --- | --- | --- |
| 0 | Groundwork: `kinChanges` in the rename step, line-end cuts for the memory copy and the activity clip | `cognition-store-core.js`, `context-blocks.js`, `activity-talk-core.js` | `turn-reconcile.test.mjs`: delete above a story change keeps its key. New test of the line-end cut. |
| 1 | `holders` and `heading` options | `cognition-recall-core.js` | `recall.test.mjs`: with no options the block is the same as before, byte for byte. |
| 2 | Voice core | new `cognition-voice-core.js` | New `voice.test.mjs` on the 10-person test world in `tests/fixtures`: one voice sees no one else’s secrets; group leaves secrets out; budgets hold. |
| 3 | Voice runtime, cache, settings | new `cognition-voice.js`, `cognition-settings-core.js`, `context-blocks.js` | Settings normalize test; cache test with a fake revision. |
| 4 | Phone | `modules/phone/phone.js` | Smoke script with the stubs in project files (`mkstubs.mjs`): the prompt viewer text has the contact’s block and no Cognition copy. |
| 5 | Activities and tea | `activities-runtime.js`, `tea-persona.js`, `activity-talk-core.js` | `buildTalkRequest()` test: the block is whole and inside its budget. |
| 6 | Combat | `modules/combat/combat-window.js` | Smoke: a watcher line and a group chat prompt each carry the right voices. |
| 7 | Settings box and Preview | `ui-cognition.js` | Smoke: the Preview shows a block and a token count. |
| 8 | Standing core: normalize, sum, bands, trend, fold, files, merge | new `cognition-standing-core.js` | New `standing.test.mjs`: sums, clamps, bands, fold keeps totals, file round trip. |
| 9 | Store and world: new kind, rename step, world record, world file | `cognition-store-core.js`, `cognition-kin-core.js` | `store.test.mjs`, `kin.test.mjs`, `turn-reconcile.test.mjs` (delete, swipe, regenerate each take back only their own change). |
| 10 | Reading pass | `cognition-kin-story-core.js`, `cognition-extract-core.js`, `cognition-extract.js` | `extract.test.mjs` with canned answers, including what small models get wrong: an unknown circle, a number instead of a word, a circle paired with itself. |
| 11 | Circles tab and the section under replies | `ui-cognition-family.js`, `cognition-section-core.js` | Smoke: Raise, Lower, Undo and the History fold; `cognition-section.test.mjs`. |
| 12 | Prompt lines | `cognition-kin-recall-core.js` | `shared-block.test.mjs`: the line goes once, secret pairs only to members. |
| 13 | Switches for fights and truces, conflict suggestion, story file, transfer | `combat-window.js`, `cognition-kin.js`, `cognition-transfer-core.js` | `kin-story.test.mjs`, `relations-transfer.test.mjs`, `combat-undo.test.mjs`. |

Each step also runs the whole suite (`node --test tests/*.test.mjs`, 373 tests pass on MajorUpdate today) and the load check (`node --input-type=module --check` on every changed file). After steps 7 and 13, Jessie tries the branch in SillyTavern before anything goes to MajorUpdate.

## Risks

| Risk | What it would look like | How the plan handles it |
| --- | --- | --- |
| Small local models get confused by long blocks | Replies that quote memories or mix people up | Small budgets per place, words instead of numbers, a Preview to check |
| A secret reaches the wrong voice | A contact mentions something only another character knows | One-voice blocks by default; group requests leave secrets out; tests for both |
| Slower replies | Each phone reply waits for a memory search | Search switch per place, the 60-second cache, combat search off by default |
| A change undone twice or not at all | Standing drifts after swipes and deletes | Sum of records, no saved “before”; tests for each case in the table above |
| A renamed or merged circle loses its history | Changes stop counting | Old names become aliases; merge moves the changes |
| Going back to an older WorldKit | The older version saves the store without the `standing` list | Say so in the release notes; the story changes file keeps its version, so an export first keeps the changes |
| Two places writing the same chat | Phone, combat and the story save the store at once | Reads only in Part A; Part B writes through `changeCognition()` like every other kind |
