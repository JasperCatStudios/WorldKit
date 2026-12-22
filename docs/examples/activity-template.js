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
