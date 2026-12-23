# Tests

Run them from the repository root with `node --test tests/*.test.mjs` (Node 22 or newer). No packages are needed.

Only pure files are tested here: they import nothing from SillyTavern and touch no page.

`tests/ui` holds screen tests for the activities. They draw each activity in a fake page (jsdom), play it as a desktop and as a phone, and check for redraw bugs: that a screen stops its timers and drops its listeners once it leaves the page. They need one package: run `npm install` in `tests/ui`, then `node --test --test-concurrency=1 tests/ui/*.ui.mjs` from the root. Anything else is tried by hand in SillyTavern.

`fixtures/cast.json` is a test world of ten characters plus the player. `fixtures/chat-monastery.json` is a short chat in SillyTavern's message format (with `send_date` and swipes), written for these tests.
