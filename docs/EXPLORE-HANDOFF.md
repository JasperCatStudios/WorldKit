# Explore inside Scene: handoff (Dec 24, 2026)

Branch `explore-in-scene`, made from `heroescombat` at e8a2138 (the first Explore activity). `main` is untouched: the release updates are not done.

## First: merge heroescombat

`heroescombat` moved on while this was built: **0dcfcb7** ("Explore maps from the Content Kit, the next score to beat, and arrow keys that stay in the game") changed the old Activities Explore (`games/explore-ui.js`, `explore-editor.js`, `src/explore-core.js`, `src/explore-store.js`): Content Kit map packs (`setFromPack`, `withKit`, `explore/<pack>/explore.json` in worldkit-content), places with words and other names (`placeInWords`), sitting, and the story moving with you (`storyLine`, `isStoryLine`). It was not merged here. A trial merge conflicts in `modules/activities/explore-editor.js` and `games/explore-ui.js` (deleted here, changed there), `src/explore-core.js`, `src/explore-store.js`, `modules/activities/activities.css`, `tests/explore.test.mjs` and `tests/ui/explore.ui.mjs`. The plan: merge, keep this branch's Scene version of the panel and editor, and carry 0dcfcb7's Content Kit packs, place words and story line into `modules/scene/explore-dock.js` / `explore-editor.js` and `src/explore-*.js` (a pack's places would map onto Scene places by name, as `migrateSets` does). The rest of 0dcfcb7 (scores, arrow keys, drills) merges cleanly.

## What Jessie picked

1. Explore is part of the **Scene** module, not an Activities tile.
2. The map is **docked beside the chat** (a sheet on phones and tablets), **top-down only** (no side-scroller).
3. Each map belongs to a **Scene place**, so a place's map and its chat background go together.
4. A setting chooses where the place and its weather show while the map is open: **on the chat** (Scene's background and weather) or **on the map**. The weather is **never drawn twice** (performance).
5. **No talking on the map**: talking is done in the chat. The map shows where people are and what they are doing (busy at a thing to do, together, sitting), and lets you **invite** them.
6. Somebody **sitting shows as their portrait** (no sit sprite needed).
7. Explore must not break **Visual Novel mode**; it may simply step aside there.

## What is built

- `src/explore-core.js`: places gain `seats`, `fronts` (boxes of tiles drawn again over people) and `indoors`. New: `normalizeMaps`, `migrateSets` (old sets onto Scene places), `mapsFor` (the walkable set from Scene places of a world), `seatPeople`, `nearestSeat`, `freeSeats`, `busyPeople` (who is at a thing to do, who is together).
- `src/explore-store.js`: the file `user/files/worldkit-explore.json` is now version 2, `{ maps: { [sceneLocationId]: place }, away: { [world]: names } }`. An old file (sets) is moved over the first time it is read: each place goes to the Scene place of its name or alias, or a new Scene place; the old sets stay in the file as `oldSets`.
- `src/weather-fx-canvas.js`: the engine takes `host` (draw inside an element). `src/scene-weather.js`: `setWeatherHost(el, { indoor })` moves the one engine between the chat and the map; `weatherPlace()`.
- `src/scene-state.js`: `holdBackground(reason)` leaves the chat background alone while the map shows the place.
- `src/scene-locations.js`: `scene.explore = { enabled: false, look: 'scene' | 'map' }`.
- `modules/scene/explore.js` (always loaded with Scene): the Explore button, `syncExplore`, `toggleExplore`, `openExplore`, and the notes that tell the story with the next reply (`tellStory`, placed as an extension prompt `worldkit_explore`, cleared after the reply, left out of quiet and impersonate requests).
- `modules/scene/explore-dock.js` (loaded on first open): the panel. Follows Scene's place (and moves when a reply's header names another mapped place), doors tell the story, Places list with who and what, Invite along, Join in, invite to tea/meal/spar (opens the activity through `window.WorldkitActivities.openFromMap`, leaving it closes the activity window), Sit down / Stand up, parts in front, weather on the map, Visual Novel guard (a MutationObserver on body's `waifuMode` class), phone/tablet sheet (at 1000 px and under, SillyTavern's own mobile breakpoint) that folds to a bar under the top bar.
- `modules/scene/explore-editor.js`: the map maker (Scene pane fold **Maps of the places**, and the map's **Edit map** popup). Tools: Wall, Floor, Door (to any Scene place), To do, Seat, In front (drag a box), Start, Remove mark; Size of people, Under a roof, Often here, Never on these maps, Add map pictures, Share, Open a shared file.
- `modules/scene/explore-pane.js`: the Scene pane section (switch, the chat-or-map setting, Open the map, maps).
- Activities: the Explore tile now opens the map beside the chat (or says to switch it on in Scene). `games/explore-ui.js` and `explore-editor.js` were removed from Activities. CSS moved from `activities.css` to `modules/scene/scene.css`.
- Docs: USER-GUIDE has "Explore: walking on maps of the places" under Scene; ACTIVITIES and README point to it.

## Tests

- Unit: `node --test tests/*.test.mjs` (798 pass; `tests/explore.test.mjs` has the new ones).
- Screen tests (jsdom): `cd tests/ui && npm install`, then from the root `node --test --test-concurrency=1 tests/ui/*.ui.mjs` (97 pass). `tests/ui/explore.ui.mjs` runs desktop and phone, with and without pictures: opening on the story's place, doors and the story note, what people do, no Talk, Invite along, sitting portraits, parts in front, the weather in one place only (chat, map, back to chat), Visual Novel on and off while open and opening while on, opening and closing over and over and redraws with nothing left running (timers, frames, listeners), the story moving the map, the old sets moving over, and the map maker.
- Real SillyTavern 1.20.1 + Chromium 158 (in the cloud, not in the repo): 1366x768, 1920x1080, 768x1024, 390x844, 360x640, with and without pictures. All Explore checks passed at 1366, 768 and 390 after the fixes (panel on screen, chat column moves over on desktop, sheet on phone/tablet, fold leaves the chat box free, one weather canvas, Visual Novel on/off, follows the story, redraws). Weather on the map ran at 44 to 60 frames a second. The only page errors were SillyTavern's own at load (horde 500 with no internet, lib.js replaceChild), seen before Explore opens.

## Not done / to check on a real install

- Not tried in Jessie's own SillyTavern, with real combat figure art (people were drawn stand-ins and portraits in the tests) or with a real model reply after a door (the note is checked as placed, not read by a model).
- The desktop panel moves `#sheld` with CSS (`body.wk-exp-docked #sheld`); themes or MovingUI that place the chat themselves may need a look.
- On a phone the sheet sits under the floating buttons (z-index 2990 vs 3000), so the Explore button stays tappable.
- Firefox and Safari not tried.
- A sitting person with no portrait shows their first letter.

## Next idea (not built): a world map view

Jessie sent two overview pictures: the Mountain Monastery Academy (Fire Emblem) and Karakura Town (Bleach, which has no room maps yet). Proposal:

- A **world map** per world: one picture, with **places marked on it** in the map maker (tap to drop a pin, pick the Scene place it is). A pin can point to a place with or without a room map.
- In the panel, a **World** button above the room map shows the picture with the pins. Each pin shows **who is there now and what they are doing** (the same `whoIsWhere` + `busyPeople`), and the player's own pin.
- Tapping a pin **goes there**: the room map if it has one, otherwise the story is told you went there (as a door does) and the panel says the place has no room map yet. So Karakura works with the world map alone.
- Stored in `worldkit-explore.json` as `worlds: { [world]: { picture, pins: [{ x, y, place }] } }` (x and y in per cent, so any picture size works).
- The two pictures are in **worldkit-content**, branch `claude/project-thread-k4ja8d` (commit d93d89c), in `world-maps/` (`fire-emblem-mountain-monastery-academy.webp`, `bleach-karakura-town.webp`), kept out of `explore/` so a pack does not read them as places. Not merged into its main.
