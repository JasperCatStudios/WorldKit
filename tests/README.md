# Tests

Run them from the repository root with `node --test tests/*.test.mjs` (Node 22 or newer). No packages are needed.

Only pure files are tested here: they import nothing from SillyTavern and touch no page. Anything that does is tried by hand in SillyTavern.

`fixtures/cast.json` is a test world of ten characters plus the player. `fixtures/chat-monastery.json` is a short chat in SillyTavern's message format (with `send_date` and swipes), written for these tests.
