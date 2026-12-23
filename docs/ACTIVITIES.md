# Activities (beta)

> **Beta, not complete.** Activities is the newest part of Worldkit. It is switched on by default, and you can turn the whole thing off, button included, with **Activities on** in **Modules, Activities**. Some tiles say "Coming soon". More is planned with no dates promised. Expect changes, and please [report what you find](REPORTING-BUGS.md).

Activities is a hub (the green floating button) of things to do with a character, or alone. Finished activities can earn skill XP and cost a little energy.

![The Activities hub](images/activities-hub.png)

## Worlds

Activities fits itself to the combat type you are playing. Two worlds come ready made, and any other combat type gets the neutral set:

- **Fire Emblem:** classes, seals, a professor, the library, the greenhouse and the pond.
- **Bleach:** kanji tiles for Study, a captain who sets the promotion trial, writs as the credentials (Academy, Officer, Lieutenant, Captain), sword, kidō and flash step drills, Japanese dishes, river fish and garden seeds. Crafting is sewing (cloth, thread and buttons made into clothes and small goods), gadgetry (shop-style inventions such as Soul Candy and sensors built from reishi, wire and casings), sealing tags (write a paper charm stroke by stroke with a brush and ink, then press the seal) and the gigai workshop (seat the parts of a body, wire its nerves, tune the soul and seat the core), plus cooking. Healing and swords are not crafted, since kidō and special abilities do the healing. Skills climb the E to SS grade ladder, and the crafting skills sit on the same ladder.

You can copy either one under **Customize an activity** and change it for your own world.

## Working today

Every activity has a highlighted **What to do** box at the top. It always says the next thing to do, and how, in the words of your device (a finger on a phone, a mouse and keys on a computer).


- **Tea Time:** host a character at a table. Pick a tea, steep it, then hold to pour (or drag on the cup) and stop at the line. Matcha is whisked to a froth with side-to-side strokes. Offer a plate and talk in the chat. The guest reacts to the tea, the food and the talk.
- **Cooking:** a hands-on kitchen with mini-games for chopping, stirring, searing, seasoning, pouring and plating. A simpler three-tap version can be switched on. **Share a Meal** is not a tile of its own: cook with a partner picked, and when the dish is done press **Share it with** your partner to lay the table and eat together. It works in every world.
- **Fishing:** pick a lure and cast. A quick tap of the button, your action key or Space casts at once; to aim at the shallows, the reeds or deep water, hold the button or key and let go, or pull back on the pond. Each spot and lure brings different fish. A fish journal keeps your best catch of each kind.
- **Gardening:** plant and tend beds over several days. Tending opens the bed with a key to what needs doing, and the clock starts when you press Start: water dry soil, give sun or shade, and pull weeds, cell by cell. Some plants help their neighbours and some crowd them. Well-kept plants give an extra harvest.
- **Crafting:** alchemy, smithing, sewing and gadgetry, where you pick materials and play hands-on steps (stirring, pouring, drawing a glyph, seating parts, tuning a drifting target, pressing a seal); see [CRAFT-STEPS.md](CRAFT-STEPS.md). **Experiment** lets you try materials with no recipe and find hidden ones, and the recipe book shows a clue for each one not found yet.
- **Study:** a matching-pairs game with three board sizes and three difficulties. Play together, or take turns against your partner, who remembers what was turned over. **Pairs** can be switched from matching symbols to a symbol and its meaning (off by default).
- **Training drills:** short, repeatable practice for one skill. Each drill has its own move: tap when the mark is in the ring, hit targets that pop up and fade, hit a target that glides about the range (Moving Targets: tap or click it, or steer a crosshair with the arrow keys), swipe the way the blade comes, trace a sigil, or keep a beat. Hits in a row build a combo that speeds the drill up, the last rounds can be a spar against your partner, and your best score is kept. Drills are data, so a world can add its own. Phones get bigger targets and a slower pace.
- **Certification exam:** a graded set of drills for a skill's next rank, mixing the drill moves with twists (a feint, a faster pace, smaller targets). A scorecard fills in as you go, and a perfect test earns a second chance for a later miss. Pass every test to raise the skill by one rank and earn a credential (a seal, a badge, whatever the world calls it). Which credential depends on where the new rank sits on the skill's ladder. See [Who can examine](#who-can-examine) below.
- **Your own activities:** add a small activity file of your own. See [MAKE-AN-ACTIVITY.md](MAKE-AN-ACTIVITY.md).
- **Customize:** a world can rename activities and terms and change items, so the hub fits your story. Art and sounds are listed in [ASSETS-README.md](ASSETS-README.md).

![Tea Time](images/activities-tea.png)
![The kitchen](images/activities-kitchen.png)

## Not built yet

More drill kinds (a flying run, a riding course, spell chains, triage) are planned.

## The certification exam

The exam is for the **next rank** of one skill. It is a short run of drills, each harder than the last, and every test needs a share of the points. The first test you miss ends the exam, unless you earned a second chance with a perfect test and choose to use it. A pass raises the skill by one rank and gives the credential. A fail gives only a little XP.

- **Ready first:** a skill must already hold about half of the XP toward its next rank, so train it before you sit the exam.
- **Attempts:** one attempt per skill per story day.
- **Which credential:** the skill's ladder is cut into equal parts, one per credential tier the world names. Low ranks give the lowest tier. A world can list its own tiers.

### Who can examine

A world decides who may set the exam. Under **Modules, Activities, Customize an activity, Wording, People and exams**, pick **Who may examine**:

- **Any partner:** whoever you picked in the hub examines you. This is the default.
- **Only characters with a tag:** type the tag (for example `mentor`) in **Examiner tag**. Then add that tag to each examiner on their Worldkit page, in the **Tags** box (comma separated, not case sensitive). Nobody else can examine.
- **Only someone who holds the skill at that rank:** the partner must already hold the skill at the rank you are testing for.

You do not have to create a special character for any of these.

## Debug mode

**Modules, Activities, Debug mode (testing)** turns off the limits so you can test: energy costs, needing a partner, who may examine, exam readiness and the daily attempt limit. Turn it off to play normally.

## Settings

The pane in **Modules, Activities** is grouped into **General**, **Table talk and the model**, **How the games play**, **Skills and energy** and **Music and sound**.

- Energy cost only works while the Vitals tracker is on and tracks energy.
- The sound map address points at a sound map file of your own. An example with one sound is in [examples/sound-map-example.json](examples/sound-map-example.json). A missing file is silent.

More detail is in the [user guide](USER-GUIDE.md#activities-beta).
