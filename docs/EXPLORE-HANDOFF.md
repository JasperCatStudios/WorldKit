# Explore inside Scene: handoff (Dec 24, 2026)

Branch `explore-in-scene`, made from `heroescombat` at e8a2138 (the first Explore activity). `main` is untouched: the release updates are not done.

## Merged with heroescombat

The merge is done. Carried into the Scene files: Content Kit packs (`withKitMaps` puts them onto Scene places by name, nothing is saved until one is changed), what a place is like and its other names, the story's cast being where the story is, zoom, strolling, and the action button. `storyLine` and `sendMove` are gone: `tellStory(text, there)` does it. The maps file is version 3: one list per world profile (`systems`), because the Scene's places are swapped with the profile. Reads wait for saves. On a phone WorldKit's floating buttons are hidden while the sheet is up (they covered the map); fold it or close it to get them back.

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
- `src/explore-store.js`: the file `user/files/worldkit-explore.json` was version 2 here (now 3, see above), `{ maps: { [sceneLocationId]: place }, away: { [world]: names } }`. An old file (sets) is moved over the first time it is read: each place goes to the Scene place of its name or alias, or a new Scene place; the old sets stay in the file as `oldSets`.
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
- Firefox and Safari not tried.
- A sitting person with no portrait shows their first letter.

## The world map (built)

- `src/explore-world.js`: the rules (pins, finding their places, the kit's map for a world, arrow keys). `modules/scene/explore-worldview.js`: the picture with its pins. `modules/scene/explore-worldeditor.js`: its part of the map maker.
- Saved per profile and world label: `systems[profile].worlds[world] = { picture, pins: [{ x, y, place, name }] }`, x and y in per cent. A pin finds its place by id, then by name or another name; one nobody knows keeps its name.
- A pinned place without a room map is a place in `set.all` of the panel: people can be there, the story can move there, and the panel stays on the world map (`hereId` is where the player is, `place` the last room).
- A tap on a pin shows its card first; **Go there** travels, so nobody leaves by accident.
- The Content Kit brings `world-maps/world-maps.json` (`{ maps: [{ name, type, worlds, picture, pins }] }`). A whole download is read where it is; otherwise the map maker fetches it from GitHub as a copy of your own.
- Tests: `tests/explore-world.test.mjs` and the world map tests in `tests/ui/explore.ui.mjs`.

## Where people are (built)

- `src/npc-locations-core.js` (pure): the Internal States location rule and NPC LOCATIONS section, shared by both; `promptWithoutLocations` / `blockWithoutLocations`; `exploreTracksPlaces(settings)` (WorldKit, Scene, Explore and `scene.explore.track` on) and `statesTrackPlaces` (`internalStatesLocations !== false` and Explore not tracking); Explore's prompt (`EXPLORE_PLACES_SYSTEM`, `explorePlacesPrompt` with PLACES + Off this map + Unknown, PEOPLE, who the Scene says is in the scene), `locationLines`, `readLocations` (a place none of the maps lists is off the map), `lastPlaces`, `placesNote`.
- `modules/scene/explore-track.js` (lazy): after each reply (and swipe) one request on `exploreProfileId`, else `internalStatesProfileId`; kept in `message.extra.worldkit_explore_places[swipe] = { text, at }`; emits `worldkit_explore_places_read`.
- `modules/scene/explore.js`: starts the read, and places `worldkit-explore-places` (the last known places) at the Internal States depth.
- `src/explore-core.js` `whoIsWhere(set, people, seed, story, known)`: the scene's cast first, then where the story says, off-map people nowhere, the rest drawn as before.
- Dock: places with Scene aliases (`placesCalled`), story's "doing" on the card, **Off these maps** in Places, people regroup when a reading arrives (after a walk; not while sitting).
- Internal States: built-in or own prompt loses the Locations rule and section while Explore tracks; the previous state and the story note lose the section too. Cognition's `statesTextOf` adds Explore's reading as `NPC LOCATIONS (Explore)` and waits for it.
- Tests: `tests/npc-locations.test.mjs`, `tests/ui/explore-track.ui.mjs`.

## Starting places (Dec 27, 2026)

- `src/start-place-core.js` (pure): `char.startPlace = { id, name, inside }`, found by id, then by name. `currentPlaces` (the last known places with the story's older word for somebody the newest reading lost, and who is still where they start), `knownPlaces` (for `whoIsWhere`), `startsNote` (the story), `withoutEchoes` (a reading that only says a starting place back is not kept, so changing it later still works).
- `src/ui-start-place.js`: the **Starting place** tab of the profile. Emits `START_PLACE_EVENT`; the open map follows.
- `explore-track.js` `startsFor`, `storyPlaces`; `explore.js` `applyStartPlaces` (async, on GENERATION_STARTED, only when somebody has one). Without starting places the prompts are letter for letter as before.
- Tests: `tests/start-place.test.mjs`, `tests/ui/start-place.ui.mjs`.
