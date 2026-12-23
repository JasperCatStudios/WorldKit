# Make your own activity

You can add a new activity to the Activities hub with one `.js` file. It shows up as a tile in the tab you choose, with the same partner choice, energy cost, streaks and Customize card as the built-in activities. The file draws the game; WorldKit does the bookkeeping (XP, items, the story report, and the partner's memory of it in Cognition).

> An activity file runs like a SillyTavern extension and can do anything one can. Only add files you trust.

This page has three parts:

1. **Adding a file** (for you).
2. **Asking a model to write one** (for you).
3. **The writer's rules** (for whoever writes the file, you or a model). Give a model everything from [The writer's rules](#the-writers-rules) to the end of the page.

## 1. Adding a file

### See it working first

1. Open the WorldKit menu, then **Modules → Activities**.
2. Scroll to **Your own activities** and press **Try the example**. It adds a small game called Quick Cast. The list shows `Quick Cast (example)  ✓ loaded`.
3. Open the **Activities** hub (the green floating button), go to the **Leisure** tab and press the **Quick Cast** tile.
4. Remove it again with **Remove** next to it in the list, then refresh the page.

### Add your own

1. In **Modules → Activities → Your own activities**, press **Add an activity file** and pick your `.js` file. WorldKit saves a copy, runs it at once, and runs it again every time the page starts.
2. Open the hub and look in the tab the file names. The tile should be there.
3. To change it later, edit the file and add it again. The same file name replaces the old copy.

### Check a file before you add it

Open SillyTavern, press **F12**, open the **Console** tab, paste the whole file and press Enter.

- **Nothing red:** the file is fine to add. (Pasting it also adds the tile until the next refresh.)
- **Red `SyntaxError`:** the file has a typing mistake on the line it names, often a text in quotes broken across two lines. Fix that line, or paste the error back to the model.
- **Red `TypeError` when you press the tile:** the game uses something WorldKit does not give it. See [Common mistakes](#common-mistakes).

The list can say `✓ loaded` even when the file has a typing mistake, because the browser reports that it read the file, not that it worked. When there is no tile after adding, check the file as above.

### If something does not work

- **The list says `✗` with a reason:** the file could not be read. The console (F12) has `[Worldkit]` lines with details.
- **Loaded but no tile:** check the file in the console as above. Then check the tab named in `tab`. If the world preset already has an activity with the same `id`, the preset's wins: pick another `id`.
- **The tile says "Needs a partner":** the activity has `solo: false` and nobody is picked. Pick someone in the hub, or set `solo: true`.
- **Removed it but the tile is still there:** refresh the page.
- **Where is the saved copy?** In your SillyTavern user files folder as `worldkit-activity-<name>.js.txt` (SillyTavern does not store `.js` files, so it is kept as text and run from there).

## 2. Asking a model to write one

Small local models (Qwen, Llama, Mistral and the like) do best when they change a working file instead of writing one from nothing. So:

1. Give the model everything from [The writer's rules](#the-writers-rules) to the end of this page. It already holds the template.
2. Describe your game in a few plain sentences: what the player does each turn, what is measured, and how it ends.
3. Use this request, with your description in it:

```text
Write one WorldKit activity file. Follow every rule in "The writer's rules" exactly.
Start from the template. Change only the lines marked CHANGE and the parts marked GAME.
Keep the safe frame (alive, stopTimer, finish) as it is.
The game: <your description here>
Answer with the whole file in ONE code block, from (function () { to })();
Put nothing before or after the code block. No explanations.
```

4. Copy the whole answer into a `.js` file. Some chat sites split one file over several boxes, and their Copy button takes only one box, so check that the file starts with `(function () {` and ends with `})();`. Then check it in the console (section 1). If there is a red error, paste the error and the line it names back to the model and ask it to fix only that.
5. A low temperature (0.2 to 0.4) gives fewer typing mistakes.

## The writer's rules

Everything from here to the end is for whoever writes the file.

### What the file is

- One plain JavaScript file, run as a classic browser script. **No `import`, no `export`, no `require`, no TypeScript, no JSX.**
- It registers one activity with `window.WorldkitActivities.register({ ... })` and does nothing else on the page.
- Wrap it exactly like the template: `(function () { ... })();` with `register()` called at the end.
- When you answer in a chat, put the whole file in one code block, with nothing before or after it.

### The rules

1. **Every text in quotes is on one line.** Never press Enter inside `'...'` or `"..."`. For a long text, join parts with `+`, or use backticks. For a new paragraph inside one text, write `\n\n`.
2. **Draw only inside `api.win.main`, and start with `api.win.main.replaceChildren(root)`.** Never `appendChild` to `main` directly (the hub is still drawn there), never touch `document.body` or anything outside.
3. **`api.partner` is a name, a string.** It is `''` when the player is alone. There is no `api.partner.name`, `.gender` or `.avatar`. Use `api.partner || 'your partner'`.
4. **Never guess a partner's gender.** Write the partner's name, or "they".
5. **End the game in one function, `finish()`, that runs once:** set `ended = true`, stop every timer, then `api.talk('end', ...)`, then `api.settle({...})` exactly once, then `api.result({...})` with the lines `settle` returned.
6. **Every timer stops when the game ends or the window closes.** Keep the id of every `setInterval`, `setTimeout` and `requestAnimationFrame`, and start each tick with `if (!alive()) { stop; return; }`, where `alive()` is `!ended && api.win.isOpen() && root.isConnected`.
7. **No key listeners on `window` or `document`.** They stay after the game. Focus your main button instead (`button.focus()`): Enter and Space press it. If you need another key, listen on your own `root` and ignore key presses that come from a `button` or `input`.
8. **Use WorldKit's look.** Buttons get `className = 'snpc-act-btn'`, a row of buttons `'snpc-act-row'`, text `'snpc-act-note'`, the outer box `'snpc-act-setup'`. The window is dark: never set a white or light background, and never set a dark text colour.
9. **A meter's fill goes inside its track:** `track.append(fill)`, then `box.append(label, track)`. Set only `fill.style.width`.
10. **`api.result({ again })` is the text of the Play again button**, such as `'Play again'`. `extra` is a short text. Neither is `true`, `false` or an object.
11. **Only the names below exist on `api`.** Anything else is `undefined` and throws when called.
12. **Keep the game small:** one screen, a few buttons, under about 200 lines.

### What `run(api)` receives

| Name | Type | What it is |
|---|---|---|
| `api.win.main` | element | Where the game is drawn. Start with `api.win.main.replaceChildren(root)`. |
| `api.win.setHelp(sections)` | function | The How to play tab: `[{ title: 'The goal', text: 'One line of text.' }]`. |
| `api.win.isOpen()` | function → boolean | False once the player closed the window. |
| `api.alive()` | function → boolean | False once this run is over: the window was closed, the player left for the hub, or Play again started a new run. |
| `api.onEnd(fn)` | function | Runs `fn()` once when this run is over, however it ends. Stop timers and remove listeners here. |
| `api.win.onSay(fn)` | function | Optional. `fn(text)` runs when the player types to the partner; answer with `api.talk('chat', { player: text })`. |
| `api.partner` | string | The partner's name, `''` when alone. |
| `api.alone` | boolean | True when the player plays alone. |
| `api.userName` | string | The player's name. |
| `api.activity` | object | This activity: `id`, `label`, `tab`, `icon`, `blurb`. |
| `api.term(key)` | function → string | A world word, such as `api.term('knowledge')`. |
| `api.settings` | object | The player's Activities settings: `difficulty`, `assist`, `actionKey` (a key code such as `'KeyA'`). Read only. |
| `api.rng()` | function → number | A random number from 0 to 1. |
| `api.talk(beat, detail)` | function → promise | The partner says a short line in the side panel. `beat`: `'start'`, `'moment'`, `'end'` or `'chat'`. `detail`: `{ state, event, outcome, player }`, each a short text. Never throws, never needs `await`, may say nothing. |
| `api.settle(result)` | function → array of texts | Records the game, pays XP, writes the story report and the partner's memory. Call once. See below. |
| `api.result(card)` | function | Shows the result card with Play again and Back to the hub: `{ title, grade, extra, lines, again }`. Replaces everything in `main`. |
| `api.sfx(tag)` | function | Plays a sound tag, such as `'activity_tea_good'`. A tag with no sound is silent. |
| `api.music(tag)` | function | Starts a looping tag, or stops music with `api.music('')`. The tile's own `music` starts by itself. |
| `api.loadArt(img, key, vars, onMissing)` | function | Puts a built-in picture in an `<img>`. See [Pictures](#pictures-and-sounds). |
| `api.inventory` | object | `{ active, items(), give(items), take(name, qty) }`. Use only when `api.inventory.active` is true. |
| `api.leave()` | function | Back to the hub. |
| `api.restart()` | function | Play again (costs energy again). |

**`api.settle(result)`** takes:

| Field | Type | Meaning |
|---|---|---|
| `grade` | text | `'perfect'`, `'good'`, `'fair'`, `'poor'` or `'failed'`. |
| `summary` | text | One sentence for the story report, such as `'Campfire Talk with Mira: the mood ended at 80.'` |
| `levelXp` | number | XP for the player's level, usually 2 to 15. |
| `profXp`, `subject` | number, text | Skill XP in a skill of the world's combat type. Leave both out unless you know the skill's id. |
| `partnerProfXp` | number | Skill XP for the partner in `subject`. |
| `items` | list | `[{ name: 'Trout', qty: 1 }]` given to the player when the Activities item setting is on. |
| `consume` | list | `[{ name: 'Bait', qty: 1 }]` taken from the player. |
| `winners` | list of names | Who won, for the record. Leave out when nobody won. |

The registration takes: `id` (lower case letters, numbers, dashes), `label`, `tab` (`'leisure'`, `'study'`, `'crafting'` or `'training'`), `icon` (a Font Awesome name starting with `fa-`), `blurb`, `solo` (true when it can be played alone), and optionally `music` (a looping sound tag), `energy` (0 to 100) and `minutes` (story minutes, 0 to 600), and `run`.

### The template

This file works as it is. Copy it, change the four lines marked CHANGE, and rewrite the parts marked GAME. It is also in the extension folder as `docs/examples/activity-template.js`.

```js
// WorldKit activity template: "Campfire Talk", a small choice game with two meters and a round timer.
// Copy this file, change the four lines marked CHANGE, and replace the parts inside run(api) marked GAME.
// Everything else (the wrapper, alive(), finish()) is the safe frame: keep it.
// The rules and the full api list are in docs/MAKE-AN-ACTIVITY.md.

(function () {
    'use strict';

    function run(api) {
        const win = api.win;
        const who = api.partner || 'your partner';   // api.partner is a name string ('' when alone)

        // ---- the safe frame: one flag, one timer, one check -------------------------------
        let ended = false;
        let timer = null;
        const root = document.createElement('div');
        root.className = 'snpc-act-setup';
        win.main.replaceChildren(root);              // replace, never append: the hub was drawn here
        const alive = () => !ended && win.isOpen() && root.isConnected;
        const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };

        // Help: each text is ONE string on ONE line. Use \n\n inside it for a new paragraph.
        win.setHelp([
            { title: 'The goal', text: 'Keep the mood high around the campfire. Each round, pick one thing to do.' },
            { title: 'Meters', text: 'Mood is how the evening feels. Energy is how much you have left. Some choices cost energy.\n\nA round lasts 10 seconds. If you do not pick, the round passes.' },
        ]);

        // ---- GAME: state -------------------------------------------------------------------
        const ROUNDS = 6;
        const ROUND_SECONDS = 10;
        const state = { round: 1, mood: 40, energy: 100, left: ROUND_SECONDS };
        const CHOICES = [
            { label: 'Tell a story', mood: 12, energy: -20, event: 'told a long story' },
            { label: 'Ask a question', mood: 8, energy: -8, event: 'asked a question' },
            { label: 'Sit quietly', mood: 2, energy: 10, event: 'sat quietly by the fire' },
        ];

        // ---- GAME: the screen -------------------------------------------------------------
        const status = document.createElement('p');
        status.className = 'snpc-act-note';
        const moodBar = makeMeter('Mood', '#d9822b');
        const energyBar = makeMeter('Energy', '#3f9b5a');
        const log = document.createElement('p');
        log.className = 'snpc-act-note is-small';
        const row = document.createElement('div');
        row.className = 'snpc-act-row';
        const buttons = CHOICES.map((choice) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'snpc-act-btn';
            b.textContent = choice.label;
            b.addEventListener('click', () => pick(choice));
            row.append(b);
            return b;
        });
        root.append(status, moodBar.box, energyBar.box, row, log);

        // A meter: a track with the fill INSIDE it, and a label above it.
        function makeMeter(name, colour) {
            const box = document.createElement('div');
            box.style.margin = '8px 0';
            const label = document.createElement('div');
            const track = document.createElement('div');
            track.style.cssText = 'height:14px;border:1px solid #a4947d;border-radius:7px;overflow:hidden;';
            const fill = document.createElement('div');
            fill.style.cssText = `height:100%;width:0%;background:${colour};transition:width .3s;`;
            track.append(fill);                       // the fill goes inside the track
            box.append(label, track);
            return { box, set(value) { label.textContent = `${name}: ${Math.round(value)}`; fill.style.width = `${Math.max(0, Math.min(100, value))}%`; } };
        }

        function draw() {
            status.textContent = `Round ${state.round} of ${ROUNDS}. ${state.left} seconds left.`;
            moodBar.set(state.mood);
            energyBar.set(state.energy);
            buttons.forEach((b, i) => { b.disabled = state.energy + CHOICES[i].energy < 0; });
        }

        // ---- GAME: the rules --------------------------------------------------------------
        function pick(choice) {
            if (!alive()) return;
            state.mood = Math.max(0, Math.min(100, state.mood + choice.mood));
            state.energy = Math.max(0, Math.min(100, state.energy + choice.energy));
            log.textContent = `You ${choice.event}.`;
            api.sfx('activity_tea_good');
            api.talk('moment', { event: `${api.userName} ${choice.event}`, state: `mood ${state.mood} of 100` });
            nextRound();
        }

        function nextRound() {
            if (state.round >= ROUNDS) { finish(); return; }
            state.round += 1;
            state.left = ROUND_SECONDS;
            draw();
        }

        timer = setInterval(() => {
            if (!alive()) { stopTimer(); return; }    // the window was closed or left: stop
            state.left -= 1;
            if (state.left <= 0) { log.textContent = 'The round passed in silence.'; state.mood = Math.max(0, state.mood - 5); nextRound(); return; }
            draw();
        }, 1000);

        draw();
        buttons[0].focus();                           // Enter and Space press a focused button: no key listener needed
        api.talk('start', { state: 'sitting down by the campfire' });

        // ---- the safe frame: the one way the game ends ------------------------------------
        function finish() {
            if (ended) return;
            ended = true;
            stopTimer();
            const grade = state.mood >= 85 ? 'perfect' : state.mood >= 65 ? 'good' : state.mood >= 40 ? 'fair' : 'poor';
            api.talk('end', { outcome: grade, state: `the evening ended with mood ${state.mood}` });
            const lines = api.settle({
                grade,
                summary: `${api.activity.label}${api.partner ? ` with ${api.partner}` : ' alone'}: the mood ended at ${state.mood}.`,
                levelXp: 4 + Math.round(state.mood / 20),
            });
            api.result({ title: `Mood ${state.mood}`, grade, lines, again: 'Sit down again' });
        }
    }

    function register() {
        window.WorldkitActivities.register({
            id: 'campfire-talk',          // CHANGE: unique, lower case letters, numbers and dashes
            label: 'Campfire Talk',       // CHANGE: the name on the tile
            tab: 'leisure',               // CHANGE: 'leisure', 'study', 'crafting' or 'training'
            icon: 'fa-fire',              // CHANGE: a Font Awesome name that starts with fa-
            blurb: 'Keep the mood up by the fire.',
            solo: true,
            minutes: 30,
            run,
        });
    }

    // WorldKit may load after this file: register now if it is there, else when the page is ready.
    if (window.WorldkitActivities) register();
    else window.addEventListener('load', register, { once: true });
})();
```

### Common mistakes

These come from real files that failed.

| Wrong | What happens | Right |
|---|---|---|
| A text in quotes broken over two lines | The whole file fails with `SyntaxError`, and no tile shows | Keep it on one line, or join parts with `+` |
| `main.appendChild(title)` | The hub's tiles stay above the game | `api.win.main.replaceChildren(root)`, then add to `root` |
| `api.partner.name`, `api.partner.gender` | Shows "undefined" | `api.partner` is the name |
| `'She reacts...'` / `'He reacts...'` picked by a guessed gender | Wrong for many characters | Use the name: `` `${who} smiles.` `` |
| `bar.append(label); bar.append(track); bar.append(fill)` | The fill sits beside its bar | `track.append(fill)` |
| `window.addEventListener('keydown', ...)` | The key keeps working after the game, and Space types in the chat box also fires it | Focus your button, or listen on `root` |
| A `setInterval` stopped only when the game is won or lost | After the window closes, the game keeps running out of sight (a `settle` it makes then is ignored) | `if (!alive()) { stopTimer(); return; }` in every tick, or `api.onEnd(stopTimer)` |
| `function endGame(win, reason)` | The name `win` hides `api.win` inside it | Use other names: `finish(won)` |
| `api.result({ again: true, extra: { score: 5 } })` | A button that reads "true" and a line with "[object Object]" | `again: 'Play again'`, `extra: '5 points'` |
| `api.loadArt(img, 'bedroom_scene', {}, (err) => { if (err) ... else show })` | The key is not a WorldKit picture, so nothing shows; on success the callback is never called | Built-in keys only; put the `<img>` in the page first and hide it in `onMissing` |
| `settle({ bonds: 1 })` | Does nothing | Leave it out: the partner's memory is automatic |
| `settle({ subject: 'Intimacy', profXp: 5 })` | No skill XP, since that skill does not exist | Leave `subject` and `profXp` out |
| `settle({ winners: [api.partner.name] })` | A winner called "undefined" | `winners: [api.partner]`, only when there is a partner |
| Light backgrounds like `#f9f9f9` | Pale text on a pale box, unreadable | No background colours, or dark ones |
| `import` or `export` at the top | `SyntaxError` | Plain script, wrapped like the template |
| The answer split over two code boxes, and only the second one copied | `SyntaxError: Unexpected token '}'`, because `(function () {` was left behind | One code block for the whole file; copy all of it |
| A button that runs `startGame()` again without `api.restart()` | A second game runs inside the first, with two timers | Use the result card's Play again |

### Checklist

Go through every line before handing the file over.

- [ ] No text in quotes runs over two lines.
- [ ] No `import`, `export` or `require`. The file is wrapped in `(function () { ... })();` and ends with the `register` lines of the template.
- [ ] The whole file is in one code block: its first line of code is `(function () {` and its last is `})();`.
- [ ] `id` is lower case with dashes, `tab` is one of the four tabs, `icon` starts with `fa-`.
- [ ] `run(api)` starts with `api.win.main.replaceChildren(root)` and draws only inside `root`.
- [ ] Every `api.` name used is in the table above.
- [ ] `api.partner` is used as a text, with `|| 'your partner'` where a name is shown.
- [ ] No he or she for the partner.
- [ ] Every timer is stopped in `finish()` and stops itself when `alive()` is false.
- [ ] No key listener on `window` or `document`.
- [ ] `finish()` runs once and calls `api.settle` once, then `api.result` with `lines` from `settle`.
- [ ] `grade` is one of the five words. `again` and `extra` are texts.
- [ ] `win.setHelp` texts are one line each.
- [ ] Buttons use `snpc-act-btn`; no white or light backgrounds.

## The partner remembers it (Cognition)

You don't call anything for this. When an activity played with a partner reaches `api.settle(...)`, WorldKit gives that partner a memory of it and a shared moment with the player, with up to two lines said during it from `api.talk(...)`. It happens once per partner for each day in the story, and only while **Use Cognition** is on. The lines `settle` returns then include "*Name* will remember this." Played alone, nothing goes to Cognition.

Files written before this may still pass `bonds: [...]` to `settle`. That field does nothing now, and the file still works.

## Pictures and sounds

- **Pictures:** `api.loadArt(img, key, vars, onMissing)` looks up a key from [ASSETS-README.md](ASSETS-README.md), such as `'tea.tabletop'`, in your world's art folder, your own art folder and the Content Kit. It sets `img.src` when it finds one and calls `onMissing()` (with nothing passed) when none exists. Put the `<img>` in the page first, and hide it in `onMissing`. For a picture of your own, put it in `user/images/worldkit-art/activities/` and set `img.src = '/user/images/worldkit-art/activities/your-file.webp'`, with `img.onerror = () => img.remove();`.
- **The partner's picture** already shows at the top of the side panel. The file does not need to draw it.
- **Sounds:** tags from your sound map, such as `activity_tea_good`, `activity_tea_bad`, `activity_study_match`, `activity_study_miss`, `activity_potion_success`, `activity_potion_fail` and `activity_cook_done`. A missing tag is silent.
- **Music:** set `music: 'your_loop_tag'` in the registration and it plays while the activity is open. For a built-in activity, give it a tag under **Modules → Activities → Customize an activity → Music loop**. The **Activity music** switch and volume in the Activities settings apply to all of them.
