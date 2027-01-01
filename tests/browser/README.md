# Redraw checks in a real SillyTavern

These look for screens that keep an old copy of themselves, freeze, will not close, lose what you type, double their
lists or jump when something else changes. Run them after an update that touched the menus.

**Use a throwaway copy of SillyTavern, never your own.** They add made-up characters and press nearly everything.

1. Start a spare SillyTavern with its own data folder and this extension in it, for example
   `node server.js --port 8123 --browserLaunchEnabled false --dataRoot /tmp/st-data --disableCsrf`
2. Install [Playwright](https://playwright.dev) where these files can find it, with its Chromium.
3. Set `WK_THROWAWAY=yes`. `ST_URL`, `CHROMIUM` (path to a browser) and `WK_SHOTS` (a folder for pictures) are optional.

```
node setup.mjs                      # once: the made-up cast
node cases.mjs                      # bugs that happened before (about 40 seconds)
node random.mjs 1 90                # 90 seconds of random presses in the menu
WIN=combat node random.mjs 2 90     # or activities, games, phone
node crawl.mjs characters library   # page by page; a few minutes for the larger tabs
PHONE=1 node cases.mjs              # the same at phone size

W=1280 node scene-redraw.mjs        # the Scene page and the calendar window: redraws, order, fit (also W=390, W=360)
W=390 node writing-rules.mjs         # the Writing Rules page: order, switches, typing, search, fit (also W=1280, W=360, and API=textgenerationwebui)
W=390 node phone-home.mjs            # the phone's screens in every skin: Home and Back, fit, typing, scrolling, another chat (also W=1280, W=360)
W=390 node buzz-follow.mjs           # following on Buzz: posts, replies, the people page, circles, another persona (also W=1280, W=360)
W=390 node ask-box.mjs               # which of two same-named characters: the message box stays free, every answer can be read (also W=1280, W=360)
W=390 node likes.mjs                 # the Likes tab: lists whole on the screen, picking, the offer to the database, and what the story, texts and Buzz are sent (also W=1280, W=360; needs mock-model.mjs)
W=390 node family-secret.mjs         # the Family tree: a secret for any two people, changing one, what the story is told, and that no line runs over a card (also W=1280, W=360)
W=390 node story-record.mjs          # Cognition, Story record: finding and fixing a scene, what else is offered, undo, edited messages, short versions (also W=1280, W=360; needs mock-model.mjs)
W=390 node lore-scenes.mjs           # Lore & Scenes: pasting, a lorebook, typing and scrolling through a redraw, Try it, another chat, and that the message being sent is what is looked up (also W=1280, W=360; the last part needs mock-model.mjs)
W=390 node mission-chest.mjs         # a chest in a mission: what it says, that it fits, and that the choice follows
W=390 node kit-worlds.mjs            # the Content Kit after switching worlds: Import, Update and Remove are the open world's (also W=1280)
WK_KIT=<clone of Worldkit-Content> W=390 node kit-page.mjs   # every card of the Content Kit: import, update, remove, fit, jumps (also W=1280)
W=360 node game-results.mjs          # table games: what a finished game says, and that nothing of the last one stays behind (also W=1280)
node calendar-pane.mjs              # the calendar's settings (PHONE=1 as well)
node calendar-window.mjs            # breaks, the bar, the window (PHONE=1 as well)
node mock-model.mjs &               # a stand-in model on port 8198, for the two below
node calendar-prompts.mjs           # what the model is sent with the calendar off, on, and off again; run it alone
node calendar-links.mjs             # phone, activities, Cognition and Explore, each link by itself
```

`cases.mjs` prints `FAIL` for a bug. `crawl.mjs` lists what it noticed: a token count that changed or WorldKit's own
"are you sure" window is not a bug. `random.mjs` names the last presses before anything that went wrong. `crawl.mjs` opens every part of a page at once, which on a computer without a graphics card shows as `SLOW` on the
Scene page; `scene-redraw.mjs` opens them one at a time, as a person does. The checks share one set of settings, so run
`calendar-prompts.mjs` by itself.
