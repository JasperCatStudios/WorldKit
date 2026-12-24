import { BUILT_IN_PRESETS } from '../../src/activity-presets.js';
import { normalizeActionKey, actionKeyLabel } from '../../src/activity-config-core.js';
import { renderCustomize } from './activities-customize.js';
import { listSongs, addSong } from '../../src/music-folder.js';
import { cleanFolder } from '../../src/activity-rhythm-core.js';
import { renderScriptsSection } from './activities-scripts.js';
import { ACTIVITIES_CHANGED_EVENT } from '../../src/activity-registry.js';
import { activitySettings, saveActivitySettings, activePreset, stopMusic, refreshMusicVolume } from './activities-runtime.js';

/**
 * The Activities tab in Modules (fork): the module's switches and the world preset. Written as the other
 * module panes are: a row per setting, saved as it changes, nothing redrawn while typing. The connection the
 * partner talks on is chosen under Connections, and what a finished activity sends to the story is the panel
 * below this one.
 */

export { ACTIVITIES_CHANGED_EVENT };

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** Which group of the pane each setting belongs to, by its label. Anything not listed lands in General. */
const CATEGORIES = [
    ['general', 'General'],
    ['talk', 'Table talk and the model'],
    ['play', 'How the games play'],
    ['progress', 'Skills, energy and story'],
    ['sound', 'Music and sound'],
];
const CATEGORY_OF = {
    'Activities on': 'general', 'Show the button': 'general', 'Show How to play': 'general',
    'Show the table talk': 'talk', 'Built-in lines when the model is off': 'talk', 'The partner talks': 'talk',
    'Story messages sent': 'talk', 'Seconds between partner requests': 'talk', 'Seconds between spoken lines': 'talk',
    'Easier timing (assist)': 'play', 'Study board': 'play', 'Difficulty': 'play', 'Controls': 'play',
    'Action key': 'play',
    'Skill XP and levels': 'progress', 'Good runs train stats': 'progress', 'XP for skills used in fights': 'progress', 'Activities cost energy': 'progress',
    'Energy per activity': 'progress', 'Story minutes per activity': 'progress',
    'Activity music': 'sound', 'Music volume': 'sound', 'Sound map address': 'sound', 'Music folder': 'sound',
};

export function renderActivitiesPane(pane, { head, makeSwitch } = {}) {
    const s = activitySettings();
    const changed = () => { saveActivitySettings(); window.dispatchEvent(new CustomEvent(ACTIVITIES_CHANGED_EVENT)); };

    // The master switch sits in the pane's header like every other module's, where it is seen first.
    if (head && typeof makeSwitch === 'function') {
        head.append(makeSwitch(Boolean(s.enabled), (on) => { s.enabled = on; changed(); if (!on) stopMusic(); }));
    }

    const row = (label, control, hint) => {
        const wrap = el('div', 'sillynpc-setting-row');
        wrap.dataset.cat = CATEGORY_OF[label] || 'general';
        const l = el('label', 'sillynpc-setting-label', hint ? `${label} ⓘ` : label);
        if (hint) l.title = hint;
        // The control sits in its own box. The settings CSS stretches any label that is a direct child of a row, which
        // made the switches as wide as the pane; inside a box they keep their size, and selects get a sensible width.
        const box = el('div', 'snpc-act-ctl');
        box.style.cssText = 'flex: 0 0 auto; display: flex; justify-content: flex-end; max-width: 60%;';
        if (control.tagName === 'SELECT') control.style.minWidth = '13em';
        box.append(control);
        wrap.append(l, box);
        return wrap;
    };
    const toggle = (label, key, hint) => {
        const sw = makeSwitch ? makeSwitch(Boolean(s[key]), (on) => { s[key] = on; changed(); if (key === 'musicOn' && !on) stopMusic(); }) : (() => {
            const box = el('input');
            box.type = 'checkbox';
            box.checked = Boolean(s[key]);
            box.addEventListener('change', () => { s[key] = box.checked; changed(); });
            return box;
        })();
        return row(label, sw, hint);
    };
    const select = (key, options, hint, parse = (v) => v) => {
        const sel = el('select', 'text_pole');
        for (const [value, text] of options) sel.append(new Option(text, String(value)));
        sel.value = String(s[key]);
        sel.addEventListener('change', () => { s[key] = parse(sel.value); changed(); });
        return sel;
    };

    // Without a header to put it in (an older host), the master switch stays a row.
    if (!head || typeof makeSwitch !== 'function') pane.append(toggle('Activities on', 'enabled', 'Turns the whole module off, including its button.'));
    pane.append(
        toggle('Show the button', 'buttonShown', 'Hides the green floating button but keeps the module on.'),
        toggle('Show the table talk', 'showTalk', 'The Chat and Log tabs beside each activity. Off hides them (and nothing is asked of the model for them).'),
        toggle('Show How to play', 'showHowTo', 'The How to play tab beside each activity.'),
        toggle('Built-in lines when the model is off', 'cannedLines', 'Short ready-made lines for the partner at the start, the end and a few turning points when the partner\'s talk is off or a request fails. Off means silence instead. Moments (a fish bites, a harvest) never use built-in lines.'),
        toggle('The partner talks', 'talkOn', 'Off means short built-in lines and no requests to a model.'),
        toggle('Activity music', 'musicOn', 'Plays an activity\'s looping music from the sound map while it is open (each activity names its tag under Customize an activity; Tea Time uses its preset tag). Off means silence.'),
        toggle('Activities cost energy', 'vitalsOn', 'Each activity costs the player some energy, and one is refused when there is not enough. Only works while the Vitals Tracker is on and tracks energy.'),
        toggle('Debug mode (testing)', 'debugMode', 'For testing: ignores energy costs, the need for a partner, who may examine, and the exam readiness and daily attempt limits. Turn it off to play normally.'),
        toggle('Easier timing (assist)', 'assist', 'Everything that is played by hand gets a wider zone, a slower marker and more time.'),
        toggle('Skill XP and levels', 'xpOn', 'Finished activities add skill XP and a little level XP.'),
        toggle('Good runs train stats', 'statTraining', 'Flights, the Archery Range, the Rhythm Duel, the chain, dodging and quest games, fishing and cooking: a good run trains the stat it uses (races, duels, dodging and quests the speed, a range the handling or the magic, the chain the magic or power, the others the handling). With enough training the stat rises by one, at most once a day for each person.'),
        toggle('Beaten scores go in the story', 'scoreStory', 'When you set a new best in a drill or a run, its result also says whose score you beat and where you stand on the leaderboard.'),
        toggle('Missions are handed out in the story', 'missionOrders', 'Now and then, at most once per story day, somebody with the authority to do it gives you a drawn mission in your next reply: a captain, a commander, the archbishop. It then waits under Missions until you set out. Any drawn mission can also be sent to the story by hand.'),
        toggle('Others can beat your score', 'rivalScores', 'Now and then, at most once per story day, somebody near you on a leaderboard beats your score, and your next story reply hears about it. They keep that score until you win your place back.'),
        toggle('XP for skills used in fights', 'combatProfXp', 'Each fight adds XP to the skills the fighters used, so ranks grow from fighting too.'),
    );
    pane.append(
        row('Study board', select('pairs', [[4, 'Small (4 pairs)'], [8, 'Medium (8 pairs)'], [12, 'Large (12 pairs)']], '', Number)),
        row('Difficulty', select('difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]), 'Harder difficulties give more skill XP.'),
        row('Controls', select('controls', [['auto', 'Automatic'], ['pointer', 'Mouse or touch'], ['button', 'Action button or key']]), 'How crafts are played. The action button (the action key, Space or the on-screen button) works for every step and scores about the same.'),
    );

    // Action key: the key or mouse button that presses the big button in crafts and drills (the button itself always works by click or tap).
    const keyBtn = el('button', 'menu_button');
    keyBtn.type = 'button';
    keyBtn.style.minWidth = '9em';
    const keyReset = el('button', 'menu_button', 'Reset');
    keyReset.type = 'button';
    const showKey = () => { keyBtn.textContent = actionKeyLabel(s.actionKey); keyReset.disabled = s.actionKey === 'KeyA'; };
    keyBtn.addEventListener('click', () => {
        keyBtn.textContent = 'Press a key or mouse button... (Esc cancels)';
        const stop = () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onMouse, true); setTimeout(showKey, 0); };
        const take = (code) => { s.actionKey = normalizeActionKey(code); changed(); stop(); };
        const onKey = (e) => { e.preventDefault(); e.stopPropagation(); if (e.code === 'Escape') { stop(); return; } take(e.code); };
        const onMouse = (e) => { if (window.matchMedia?.('(pointer: coarse)').matches) { stop(); return; } e.preventDefault(); e.stopPropagation(); if (e.target === keyBtn) return; take(`Mouse${e.button}`); };
        document.addEventListener('keydown', onKey, true);
        setTimeout(() => document.addEventListener('mousedown', onMouse, true), 150);
    });
    keyReset.addEventListener('click', () => { s.actionKey = 'KeyA'; changed(); showKey(); });
    showKey();
    const keyBox = el('div');
    keyBox.style.cssText = 'display: flex; gap: 6px; align-items: center;';
    keyBox.append(keyBtn, keyReset);
    pane.append(row('Action button', keyBox, 'The key or mouse button that acts in every activity: shoot, reel, jump a fence, turn a tile, press the big button. Space always works too, and so do the mouse and your finger. In games steered with W A S D those letters steer, so there a key that is not one of them (F or E, for example) is handier. Click the button, then press what you want.'));
    const messages = el('input', 'text_pole');
    messages.type = 'number'; messages.min = '0'; messages.max = '30'; messages.style.width = '6em';
    messages.value = String(s.contextMessages);
    messages.addEventListener('change', () => { const v = Number(messages.value); if (Number.isFinite(v)) { s.contextMessages = Math.max(0, Math.min(30, Math.round(v))); changed(); } });
    pane.append(row('Story messages sent', messages, 'How many recent chat messages the partner is shown when they talk.'));

    const vol = el('input');
    vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.step = '5';
    vol.value = String(Math.round(s.musicVolume * 100));
    vol.setAttribute('aria-label', 'Music volume');
    vol.style.cssText = 'width: 9em;';
    vol.addEventListener('input', () => { s.musicVolume = Number(vol.value) / 100; changed(); refreshMusicVolume(activePreset().tea?.music); });
    pane.append(row('Music volume', vol, 'How loud the activity music is, on top of the sound-effects volume.'));

    const cost = el('input', 'text_pole');
    cost.type = 'number'; cost.min = '0'; cost.max = '100'; cost.style.width = '6em';
    cost.value = String(s.energyCost);
    cost.addEventListener('change', () => { const v = Number(cost.value); if (Number.isFinite(v)) { s.energyCost = Math.max(0, Math.min(100, Math.round(v))); changed(); } });
    pane.append(row('Energy per activity', cost, 'How much energy one activity takes, out of 100. A preset can give an activity its own cost. Only while the Vitals Tracker is on.'));

    const minutes = el('input', 'text_pole');
    minutes.type = 'number'; minutes.min = '0'; minutes.max = '600'; minutes.style.width = '6em';
    minutes.value = String(s.activityMinutes);
    minutes.addEventListener('change', () => { const v = Number(minutes.value); if (Number.isFinite(v)) { s.activityMinutes = Math.max(0, Math.min(600, Math.round(v))); changed(); } });
    pane.append(row('Story minutes per activity', minutes, 'How much story time an activity takes. It is added to the report the story model gets, with an instruction to let that time pass. 0 says nothing about time.'));

    const numberField = (key, label, hint, max = 300) => {
        const input = el('input', 'text_pole');
        input.type = 'number'; input.min = '0'; input.max = String(max); input.style.width = '6em';
        input.value = String(s[key]);
        input.addEventListener('change', () => { const v = Number(input.value); if (Number.isFinite(v)) { s[key] = Math.max(0, Math.min(max, Math.round(v))); changed(); } });
        pane.append(row(label, input, hint));
    };
    numberField('talkCooldownSec', 'Seconds between partner requests', 'The least time between two table-talk requests to the model, so a busy moment does not send one after another. The start, the end and your own typed messages are never held back. 0 means no limit.');
    numberField('speakCooldownSec', 'Seconds between spoken lines', 'The least time between two lines the partner speaks aloud (text-to-speech). The text still appears; only the voice waits. 0 means no limit.');

    // The music folder: its name, what is in it, and a button that puts songs there (from the phone too).
    const folderBox = el('div');
    folderBox.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: flex-end;';
    const folder = el('input', 'text_pole');
    folder.type = 'text'; folder.value = s.musicFolder; folder.style.cssText = 'width: 12em; margin: 0;';
    folder.setAttribute('aria-label', 'Music folder name');
    const picker = el('input');
    picker.type = 'file'; picker.multiple = true; picker.accept = 'audio/*,.mp3,.wav,.ogg,.flac,.aac,.m4a'; picker.hidden = true;
    const add = el('button', 'menu_button', 'Add songs');
    add.type = 'button';
    const songsNote = el('small', 'notes', '');
    songsNote.style.flexBasis = '100%';
    songsNote.setAttribute('aria-live', 'polite');
    const count = async (before = '') => {
        try { const n = (await listSongs(s.musicFolder)).length; songsNote.textContent = `${before}${n ? `${n} song${n === 1 ? '' : 's'}` : 'No songs yet'} in user/images/${s.musicFolder}`; }
        catch (err) { songsNote.textContent = `${before}The folder could not be read (${err.message || err}).`; }
    };
    folder.addEventListener('change', () => { s.musicFolder = cleanFolder(folder.value) || 'activity-music'; folder.value = s.musicFolder; changed(); void count(); });
    add.addEventListener('click', () => picker.click());
    picker.addEventListener('change', async () => {
        const files = [...picker.files]; picker.value = '';
        if (!files.length) return;
        add.disabled = true;
        let done = 0; const failed = [];
        for (const file of files) {
            songsNote.textContent = `Adding ${file.name} (${done + failed.length + 1} of ${files.length})...`;
            try { await addSong(s.musicFolder, file); done++; } catch (err) { failed.push(`${file.name}: ${err.message || err}.`); }
        }
        add.disabled = false;
        void count(`${done ? `${done} added. ` : ''}${failed.length ? `Not added: ${failed.join(' ')} ` : ''}`);
    });
    folderBox.append(folder, add, picker, songsNote);
    pane.append(row('Music folder', folderBox, 'Songs of your own for the games that can play to music, such as the Rhythm Duel. Optional: they work without. The folder is in your SillyTavern profile under user/images; put mp3, wav, ogg, flac, aac or m4a files there, or use Add songs.'));
    void count();

    const mapBox = el('input', 'text_pole');
    mapBox.type = 'text';
    mapBox.placeholder = 'Leave empty to use the Content Kit\'s';
    mapBox.style.cssText = 'width: 100%; min-width: 12em;';
    mapBox.value = s.soundMapUrl;
    mapBox.addEventListener('change', () => { s.soundMapUrl = mapBox.value.trim(); changed(); });
    pane.append(row('Sound map address', mapBox, 'A sound map just for activities: their music and effects. Left empty it is the world preset\'s, or the Content Kit\'s activity sounds. A missing file is silent.'));

    // Group the rows above under headings, in a fixed order.
    const rows = [...pane.children].filter((n) => n.dataset?.cat);
    for (const [cat, title] of CATEGORIES) {
        const inCat = rows.filter((n) => n.dataset.cat === cat);
        if (!inCat.length) continue;
        const h = el('h4', 'sillynpc-section-title', title);
        h.style.marginTop = '14px';
        pane.append(h, ...inCat);
    }

    // World preset.
    const presetSel = el('select', 'text_pole');
    presetSel.append(new Option('Pick by the active combat type', ''));
    presetSel.append(new Option('Generic', 'generic'));
    for (const p of Object.values(BUILT_IN_PRESETS)) presetSel.append(new Option(p.name, p.id));
    for (const [pid, p] of Object.entries(s.presets)) presetSel.append(new Option(String(p?.name || pid), String(p?.id || pid)));
    presetSel.value = s.presetId;
    if (presetSel.value !== s.presetId) presetSel.value = '';
    presetSel.addEventListener('change', () => { s.presetId = presetSel.value; changed(); note.textContent = noteText(); redrawCustomize?.(); });
    const note = el('small', 'notes');
    const noteText = () => `In use now: ${activePreset().name}.`;
    note.textContent = noteText();
    let redrawCustomize = null;
    pane.append(row('World preset', presetSel, 'A preset says which activities a world has and what they are called. With none, Generic is used.'), note);

    // Explore's maps belong to the Scene's places now.
    pane.append(el('p', 'notes', 'Explore\'s maps are part of the Scene module now: Modules, Scene, Explore maps.'));

    // Your own activities: add an activity file and it is registered for you.
    const scriptsHost = el('div');
    pane.append(scriptsHost);
    renderScriptsSection(scriptsHost, { changed });

    // Customize an activity: content only (names, words, lists), never the rules.
    const customizeHost = el('div');
    pane.append(customizeHost);
    redrawCustomize = renderCustomize(customizeHost, { changed: () => { changed(); note.textContent = noteText(); } });
}
