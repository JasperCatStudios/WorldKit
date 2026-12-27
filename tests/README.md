# Tests

Run them from the repository root with `node --test tests/*.test.mjs` (Node 22 or newer). No packages are needed.

Only pure files are tested here: they import nothing from SillyTavern and touch no page.

`tests/ui` holds screen tests for the activities, Explore, starting places, the phone, the calendar and what Cognition puts in it, combat, the Likes tab, Lore & Scenes, moving the expression sprites from Who's showing and keeping their size while people speak, Cognition's Story record and Family tree secrets, putting a line right in the tracker under a reply, correcting an entry in the Vectors lists, and what moves along when the calendar is set back. They draw each screen in a fake page (jsdom), use it as a desktop and as a phone, and check for redraw bugs: that a screen stops its timers and drops its listeners once it leaves the page, and is never drawn twice. The phone and the combat window draw with jQuery, as SillyTavern gives every extension, so those tests load the real jQuery. They need two packages: run `npm install` in `tests/ui`, then `node --test --test-concurrency=1 tests/ui/*.ui.mjs` from the root. They cannot show how a screen looks (colours, sizes, layout): that is tried by hand in SillyTavern.

`helpers/swipe-host.mjs` is a stand-in SillyTavern that swipes in the order the real one does. `swipe-trackers.test.mjs` runs the real trackers and Cognition on it, and `fix-swipes.test.mjs` entries put right under their reply. `swipe-clears.test.mjs` and `delete-clears.test.mjs` go through every kind of entry with `helpers/full-story.mjs`: what a swipe, a regenerate, a delete or a deleted swipe takes back, and what stays. `newest-message.test.mjs` sends messages on it in SillyTavern's own order, where a message is still in the message box when WorldKit starts to look things up. `states-block.test.mjs` gives Internal States the blocks models really write, with a section tag missing or one too many, and checks which are kept.

`fixtures/cast.json` is a test world of ten characters plus the player. `fixtures/chat-monastery.json` is a short chat in SillyTavern's message format (with `send_date` and swipes), written for these tests.
