import { calendarDays } from '../../src/calendar-link.js';
import { assistOn } from '../../src/touch-ease.js';
import { getContext } from '../../../../../extensions.js';
import { eventSource, event_types } from '../../../../../../script.js';
import { ensureButtonRow } from '../../src/floating-buttons.js';
import { registerModulePane } from '../../src/module-panes.js';
import { HUB_TABS } from '../../src/activity-config-core.js';
import { createRegistry, createRun, tilesForTab, CUSTOM_KIND } from '../../src/activity-registry.js';
import { buildCustomApi } from './activities-custom.js';
import { loadSavedScripts } from './activities-scripts.js';
import { term } from '../../src/activity-terms.js';
import { createActivityWindow } from './activity-window.js';
import { runStudy } from './games/memory-ui.js';
import { GENERIC_MEANINGS } from '../../src/activity-memory-core.js';
import { studyLook, lookWord } from '../../src/activity-study-looks.js';
import { DEFAULT_TERMS } from '../../src/activity-terms.js';
import { journalRows } from '../../src/activity-fishing-core.js';
import { runPotion } from './games/potion-ui.js';
import { runTea } from './games/tea-ui.js';
import { runFishing } from './games/fishing-ui.js';
import { runRhythm, rhythmHow } from './games/rhythm-ui.js';
import { runArcade, arcadeName, ARCADE } from './games/arcade-ui.js';
import { stylesOf, songName, TOP as topRhythm } from '../../src/activity-rhythm-core.js';
import { listSongs } from '../../src/music-folder.js';
import { kitchenPlan, KITCHEN_TOP } from '../../src/activity-kitchen-core.js';
import { RODS, LINES, unlocked, rodName, lineName, watersOf, TOP as topFishing } from '../../src/activity-tension-core.js';
import { runGarden } from './games/garden-ui.js';
import { runCraft } from './games/craft-ui.js';
import { runDrill } from './games/drill-ui.js';
import { runDrillGame } from './games/drill-game-ui.js';
import { mayPlayGame, topOfGame, gameText } from '../../src/drill-games/index.js';
import { runExam } from './games/exam-ui.js';
import { runArchery, archeryHow } from './games/archery-ui.js';
import { weaponsOf, topArchery } from '../../src/activity-archery-core.js';
import { runFlight, flightHow } from './games/flight-ui.js';
import { maybeBeaten } from './activities-runtime.js';
import { initActionButton } from '../../src/action-button.js';
import { boardCard } from './games/board.js';
import { topScore } from '../../src/activity-drill-moves-core.js';
import { mountsOf, topFlight } from '../../src/activity-flight-core.js';
import { runMissions, missionRequest, takeMissionRequest } from './games/mission-ui.js';
import { examTarget, examPlan, credentialName, examAllowed } from '../../src/activity-exam-core.js';
import { runKitchen } from './games/kitchen-ui.js';
import { runMeal } from './games/meal-ui.js';
import { normalizePrefs } from '../../src/likes-core.js';
import { availableRecipes, recipeBook, mealChoices } from '../../src/activity-harvest-core.js';
import { allRecipes } from '../../src/activity-recipe-creator-core.js';
import { renderRecipeCreator } from './activities-recipe-creator.js';
import { cookedCounts } from '../../src/activity-progress-core.js';
import { unknownKindHelp } from '../../src/activity-customize-core.js';
import { renderActivitiesPane, ACTIVITIES_CHANGED_EVENT } from './activities-pane.js';
import { attachCharacterFinder, rememberJoiners } from '../../src/character-find.js';
import { teaMenu, teaChoices, snackChoices } from '../../src/activity-tea-core.js';
import { isSpar } from '../../src/drill-presets.js';
import { drillSkills, drillsForSkill } from '../../src/activity-drill-core.js';
import { tiredText } from '../../src/activity-energy-core.js';
import {
    activitySettings, saveActivitySettings, activePreset, partnerList, cardOf, studySubjects, subjectsOf, userName,
    inventoryActive, missionOffer, missionDead, craftTier, drillBest, teaNames, snackNames, teaKnown, bringChoices, startMusic, stopMusic, preloadSounds, activityStreakInfo, energyStatus, allSubjects, ownSubjects, playerSheet, playerCard, skillStanding, mayExamine, examAttemptsNow, countExamAttempt, packItems, fishTable, fishJournal, missionRun, runnerFor, bestSkillOf, worldId,
} from './activities-runtime.js';

/**
 * The Activities module (fork): a fourth floating button that opens a hub of things to do together with a
 * character: tea, meals, cooking, crafting, study, drills, games and missions. The
 * button has its own colour (green) so the four are told apart at a glance; the window uses the same black
 * theme as Games and Combat. Loading is isolated by index.js, so a fault here takes nothing else with it.
 */

const BUTTON_ID = 'snpc-activities-btn';

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/** The value of "Play alone" in the partner picker. */
const ALONE = '__alone__';

let win = null;
let partnerName = '';
/** The activity was opened from Explore's map (beside the chat): leaving it closes the window, and the map is still there. */
let fromMap = false;
let currentTab = 'study';

/**
 * Drop-in activities: any script on the page can add an activity with window.WorldkitActivities.register({...}); see
 * src/activity-registry.js and docs/MAKE-AN-ACTIVITY.md. The hub reads this list each time it opens.
 */
const registry = createRegistry({ onChange: () => { try { window.dispatchEvent(new CustomEvent(ACTIVITIES_CHANGED_EVENT)); } catch { /* no window */ } } });
/**
 * What the phone's invites by text need (src/phone-invites-core.js): whether Activities is on, the tiles there are, opening
 * one with somebody, and the missions somebody can ask the player along on. The phone only reaches Activities through this,
 * so with Activities off or not loaded nothing of it runs.
 */
const invites = Object.freeze({
    on: () => Boolean(activitySettings().enabled) && chatOpen(),
    list: () => [...activePreset().activities, ...registry.list()].map(a => ({ id: a.id, label: a.label, kind: a.kind, icon: a.icon || '', off: a.off === true, soon: a.soon === true })),
    open: (id, partner) => openFromMap(id, partner),
    missionTile: () => activePreset().activities.find(a => a.kind === 'mission' && !a.off && !a.soon)?.id || '',
    missionRequest: (giver) => (invites.on() && invites.missionTile() ? missionRequest(giver) : null),
    takeMission: (offer) => takeMissionRequest(offer),
    waiting: () => missionOffer(),
    /** Who died in this chat: the dead send no texts. */
    dead: () => missionDead().map(p => p.name),
});
/** What a character's likes can be picked from (src/likes-sources.js): the world's activities and dishes, and its tea category. */
const tastes = () => {
    const preset = activePreset();
    return {
        activities: [...preset.activities, ...registry.list()].filter(a => a.label && !a.off && !a.soon && !a.unsupported).map(a => String(ARCADE[a.kind] ? arcadeName(a, worldId()) : a.label)),
        dishes: allRecipes(preset.harvest?.recipes, activitySettings().myRecipes).filter(r => r?.name).map(r => ({ name: r.name, desc: r.desc || '' })),
        teaCategory: String(preset.tea?.category || 'Tea'),
    };
};
try { window.WorldkitActivities = Object.freeze({ register: registry.register, unregister: registry.unregister, list: registry.list, openFromMap: (id, partner) => openFromMap(id, partner), invites, tastes }); } catch { /* no window */ }

/**
 * Opens an activity's setup screen by what it IS, not by its id: its kind, and for the harvest kind its mode (cook, fish or garden).
 * Returns false when nothing is built for it yet. A new kind is one entry here.
 */
function openActivity(a) {
    const harvest = { cook: showCookSetup, fish: showFishSetup, garden: showGardenScreen };
    const byKind = { memory: showStudySetup, mastermind: showPotionSetup, tea: showTeaSetup, meal: showMealChoice, harvest: harvest[a.mode], craft: showCraft, drill: showDrill, flight: showFlight, archery: showArchery, rhythm: showRhythm, chain: showArcade, dodge: showArcade, quest: showArcade, exam: showExam, mission: showMission, [CUSTOM_KIND]: showCustom };
    const open = byKind[a.kind];
    if (!open) return false;
    // Every screen after the menu has a Back button in the header.
    ensureWindow().setBack(true, fromMap ? 'Map' : 'Menu');
    open(a);
    // Any activity can name a looping music tag; the setup screens above stop earlier music first, so this starts after them.
    const track = a.music || (a.kind === 'craft' ? activePreset().crafts?.[a.craft]?.music : '');
    if (track) startMusic(track);
    return true;
}

const chatOpen = () => {
    const c = getContext();
    return Boolean(c && (c.groupId || (c.characterId !== undefined && c.characterId !== null)));
};

/** The drop-in activity on the screen, if any: ended when its window closes, the hub is drawn or it starts again. */
let customRun = null;
function endCustomRun() {
    const run = customRun;
    customRun = null;
    run?.end();
}

function ensureWindow() {
    if (win) return win;
    initActionButton(() => activitySettings().actionKey);
    win = createActivityWindow({ onClose: () => { fromMap = false; endCustomRun(); stopMusic(); }, onBack: () => backToMenu() });
    return win;
}

/** Who the player is with: a partner, or { alone: true } (also when there is nobody yet, because the puzzles can be played alone). */
function pickedPartner() {
    const alone = { name: '', id: ALONE, avatar: '', alone: true };
    // Nobody is picked until the player picks someone: the default is to go alone.
    if (!partnerName || partnerName === ALONE) return alone;
    const list = partnerList();
    if (!list.length) return alone;
    return list.find(p => p.name === partnerName) || list[0];
}

/** The list of who to do it with, "nobody" last. onPick runs after somebody else was picked. */
function partnerSelect(aria, nobody, onPick) {
    const select = el('select', 'snpc-act-select');
    select.setAttribute('aria-label', aria);
    // Marked for the search and sort bar; "nobody" is not a character, so it stays put whatever is typed.
    select.dataset.chars = '1';
    for (const p of partnerList()) select.append(new Option(p.name, p.name));
    const none = new Option(nobody, ALONE);
    none.dataset.fixed = '1';
    select.append(none);
    select.value = pickedPartner().alone ? ALONE : pickedPartner().name;
    partnerName = select.value;
    select.addEventListener('change', () => { partnerName = select.value; if (partnerName !== ALONE) rememberJoiners(partnerName); onPick(); });
    return select;
}

/**
 * Who trains you, on the training's own screen: the same choice as "With" in the hub. The screen is drawn again after a pick,
 * with what was already chosen in its other lists.
 */
function partnerRow(label, nobody, redraw) {
    const who = el('div', 'snpc-act-who');
    if (!partnerList().length) return who;
    const select = partnerSelect(label, nobody, () => {
        const main = ensureWindow().main;
        const lists = () => [...main.querySelectorAll('.snpc-act-setup select[aria-label]:not([data-chars]):not(.snpc-find-sort)')];
        const kept = new Map(lists().map(x => [x.getAttribute('aria-label'), x.value]));
        redraw();
        for (const x of lists()) {
            const old = kept.get(x.getAttribute('aria-label'));
            if (old === undefined || x.disabled || x.value === old || ![...x.options].some(o => o.value === old)) continue;
            x.value = old;
            x.dispatchEvent(new Event('change'));
        }
        main.querySelector('.snpc-act-who select[data-chars]')?.focus({ preventScroll: true });
    });
    who.append(field(label, select));
    attachCharacterFinder(who);
    return who;
}

/** Seats the partner (or the player alone) in the window's side panel. */
function seat(w, partner, sub) {
    const s = activitySettings();
    w.setPanels({ talk: s.showTalk, howTo: s.showHowTo });
    if (partner.alone) {
        w.setPartner(userName(), '', 'Playing alone');
        w.setSolo(true);
    } else {
        w.setPartner(partner.name, partner.avatar || cardOf(partner.name)?.imageUrl || '', sub);
        w.setSolo(false);
    }
}

/** Disables a Start button and says why when the player is too tired (only while the Vitals Tracker is on). */
function tiredGuard(activity, box, start) {
    const es = energyStatus(activity);
    if (es.ok) return;
    start.disabled = true;
    box.append(el('p', 'snpc-act-note is-small', `${tiredText(es.energy, es.cost)}. Rest first, or let the story pass some time.`));
}

/** A labelled select. */
function field(label, select) {
    const wrap = el('label', 'snpc-act-field-row');
    wrap.append(el('span', '', label), select);
    return wrap;
}

function toast(kind, message) {
    try { toastr[kind](message, 'Worldkit', { preventDuplicates: true }); } catch { /* toastr not there */ }
}

/* ------------------------------------------------------------------ views */

function showHub() {
    endCustomRun();
    stopMusic();
    if (fromMap) {
        // Back to the map, which stayed open beside the chat.
        fromMap = false;
        win?.close();
        return;
    }
    const w = ensureWindow();
    const preset = activePreset();
    w.setView('hub');
    w.setBack(false);
    w.setTitle('Activities', 'fa-seedling');
    w.userName = userName();

    const root = el('div', 'snpc-act-hub');
    const partners = partnerList();

    if (!chatOpen()) {
        root.append(el('p', 'snpc-act-note', 'Open a chat first: activities are shared with the people in your story.'));
        w.main.replaceChildren(root);
        return;
    }
    if (!partners.length) root.append(el('p', 'snpc-act-note', 'There is nobody to spend time with yet, but you can still play alone. Add a character in the Worldkit menu to share activities.'));

    // Who with.
    // Tiles depend on who it is with (some need a partner), so they are drawn again.
    const select = partnerSelect('Spend time with', 'Play alone', () => draw());
    const who = el('div', 'snpc-act-who');
    who.append(field('With', select));
    attachCharacterFinder(who);
    if (activitySettings().debugMode) root.append(el('p', 'snpc-act-note', 'Debug mode is on: energy, the partner requirement and exam limits are ignored.'));
    const energy = energyStatus({});
    if (energy.active && energy.energy !== null) who.append(el('small', 'snpc-act-energy', `Energy ${Math.round(energy.energy)}`));
    root.append(who);

    // The calendar, when it is linked: what today is, and the things to do it speaks of stand in front.
    const today = calendarDays('activities')?.today || [];
    if (today.length) {
        const note = el('p', 'snpc-act-streak-note');
        note.append(el('i', 'fa-solid fa-calendar-day'), document.createTextNode(` Today: ${today.map(x => `${x.name}${x.what ? ` (${x.what.replace(/\.$/, '')})` : ''}`).join(' · ')}`));
        root.append(note);
    }
    const dayText = today.map(x => `${x.name} ${x.what}`).join(' ').toLowerCase();
    const fitsToday = (a) => dayText && String(a.label || '').toLowerCase().split(/[^\p{L}]+/u).some(w => w.length > 3 && new RegExp(`(^|[^\\p{L}])${w}`, 'u').test(dayText));

    // Tabs.
    const tabs = el('div', 'snpc-act-hubtabs');
    tabs.setAttribute('role', 'tablist');
    const grid = el('div', 'snpc-act-tiles');
    const draw = () => {
        for (const b of tabs.children) {
            const on = b.dataset.tab === currentTab;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-selected', String(on));
        }
        grid.replaceChildren();
        let items = tilesForTab(preset.activities, registry.list(), currentTab);
        if (dayText) items = [...items.filter(fitsToday), ...items.filter(a => !fitsToday(a))];
        if (!items.length) grid.append(el('p', 'snpc-act-note', 'Nothing here yet.'));
        const alone = partnerName === ALONE;
        for (const a of items) {
            // Who examines is picked on the exam's own screen too.
            const needsPartner = alone && !a.solo && a.kind !== 'exam' && !a.unsupported && !activitySettings().debugMode;
            const es = energyStatus(a);
            // A mission already under way is taken up again, tired or not.
            const under = a.kind === 'mission' && Boolean(missionRun());
            const tired = !a.unsupported && !es.ok && !under;
            const tile = el('button', `snpc-act-tile-card${a.unsupported ? ' is-soon' : ''}${needsPartner || tired ? ' is-locked' : ''}`);
            tile.type = 'button';
            if (a.unsupported || needsPartner || tired) tile.setAttribute('aria-disabled', 'true');
            tile.append(el('i', `fa-solid ${a.icon}`));
            tile.append(el('strong', '', ARCADE[a.kind] ? arcadeName(a, worldId()) : a.label)); // the name the game has in this world, as in its window
            tile.append(el('small', '', a.unsupported ? `Unknown kind: ${a.kind}` : under ? 'A mission is under way. Go on with it.' : (a.blurb || '')));
            if (needsPartner) tile.append(el('small', 'snpc-act-lock', 'Needs a partner'));
            else if (tired) tile.append(el('small', 'snpc-act-lock', tiredText(es.energy, es.cost)));
            else if (!a.unsupported && es.active && es.cost > 0) tile.append(el('small', 'snpc-act-cost', `Costs ${es.cost} energy`));
            if (!a.unsupported) {
                const info = activityStreakInfo(a, alone ? '' : partnerName);
                if (info.text || info.bonus) {
                    const streak = el('small', 'snpc-act-streak');
                    streak.append(el('i', 'fa-solid fa-fire'));
                    const bits = [info.run > 0 ? `${info.text}` : info.text];
                    if (info.bonus) bits.push(`${info.doneToday ? 'Bonus today' : 'Bonus if you play today'}: +${info.bonus}% skill XP`);
                    streak.append(document.createTextNode(` ${bits.filter(Boolean).join(' · ')}`));
                    tile.append(streak);
                }
            }
            tile.addEventListener('click', () => {
                if (a.unsupported) { toast('info', unknownKindHelp(a.kind)); return; }
                if (needsPartner) { toast('info', `${a.label} needs someone to share it with. Pick a partner above.`); return; }
                if (tired) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); return; }
                if (!openActivity(a)) toast('info', `${a.label} cannot be opened: its preset names something this version does not have.`);
            });
            grid.append(tile);
        }
    };
    for (const [id, label] of HUB_TABS) {
        const b = el('button', 'snpc-act-hubtab', label);
        b.type = 'button';
        b.dataset.tab = id;
        b.setAttribute('role', 'tab');
        b.addEventListener('click', () => { currentTab = id; draw(); });
        tabs.append(b);
    }
    root.append(tabs, grid);
    w.main.replaceChildren(root);
    draw();
}

/** The streak line on a setup screen: days in a row with this partner, and the skill XP bonus a play earns today. */
function streakNote(activity, partner) {
    const info = activityStreakInfo(activity, partner.name);
    const parts = [];
    if (info.withText) parts.push(`With ${partner.name}: ${info.withText}`);
    else if (info.text) parts.push(`Overall: ${info.text}`);
    if (info.bonus) parts.push(`skill XP bonus today: +${info.bonus}%`);
    if (!parts.length) return null;
    const note = el('p', 'snpc-act-streak-note');
    note.append(el('i', 'fa-solid fa-fire'), document.createTextNode(` ${parts.join(' · ')}`));
    return note;
}

function showStudySetup(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    if (!partner) { showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-book-open');

    const look = studyLook(worldId(), preset.study.runes);
    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note',
        `${activity.label}${partner.alone ? ', playing alone' : ` with ${partner.name}`}. ${look ? `${look.blurb} ` : ''}Match the ${lookWord(look, 'tile', term(preset, 'tile'), DEFAULT_TERMS.tile)}s in pairs. A ${lookWord(look, 'cursedTile', term(preset, 'cursedTile'), DEFAULT_TERMS.cursedTile)} that turns up shuffles the board when you miss, `
        + `and every miss costs concentration. What you learn counts as ${term(preset, 'knowledge').toLowerCase()} toward a ${term(preset, 'classWord').toLowerCase()} change.`));

    const subjects = studySubjects(preset);
    const subject = el('select', 'snpc-act-select');
    subject.setAttribute('aria-label', 'Subject');
    for (const p of subjects) subject.append(new Option(p.label, p.id));
    if (!subjects.length) subject.append(new Option('General study', ''));
    subject.disabled = !subjects.length;

    const pairs = el('select', 'snpc-act-select');
    pairs.setAttribute('aria-label', 'Board size');
    for (const [n, text] of [[4, 'Small (4 pairs)'], [8, 'Medium (8 pairs)'], [12, 'Large (12 pairs)']]) pairs.append(new Option(text, String(n)));
    pairs.value = String(s.pairs);

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;

    // How to play: together (the usual game, with concentration) or against the partner, in turns.
    const play = el('select', 'snpc-act-select');
    play.setAttribute('aria-label', 'How to play');
    play.append(new Option(partner.alone ? 'On your own' : 'Together', 'together'));
    if (!partner.alone) play.append(new Option(`Against ${partner.name} (take turns)`, 'versus'));
    play.value = !partner.alone && s.studyVersus ? 'versus' : 'together';
    play.disabled = partner.alone;
    // The pairs: two of the same (as always) or, if chosen, a symbol and its meaning.
    const kind = el('select', 'snpc-act-select');
    kind.setAttribute('aria-label', 'Pairs');
    kind.append(new Option('Matching symbols', 'same'), new Option('A symbol and its meaning', 'meaning'));
    kind.value = s.studyPairs === 'meaning' ? 'meaning' : 'same';

    box.append(field('Subject', subject), field('Board', pairs), field('Difficulty', difficulty), field('Play', play), field('Pairs', kind));
    if (!subjects.length) box.append(el('p', 'snpc-act-note is-small', `No combat type with a matching skill is active, so this session earns ${term(preset, 'knowledge').toLowerCase()} but no skill XP.`));

    const row = el('div', 'snpc-act-row');
    const start = el('button', 'snpc-act-btn', 'Start');
    start.type = 'button';
    start.addEventListener('click', () => {
        s.pairs = Number(pairs.value);
        s.difficulty = difficulty.value;
        s.studyPairs = kind.value === 'meaning' ? 'meaning' : 'same';
        if (!partner.alone) s.studyVersus = play.value === 'versus';
        saveActivitySettings();
        const versus = !partner.alone && play.value === 'versus';
        seat(w, partner, versus ? `Studying against ${partner.name}` : 'Studying together');
        w.userName = userName();
        runStudy(w, {
            partner: partner.name, activityId: activity.id, label: activity.label, pairs: s.pairs, difficulty: s.difficulty,
            runes: preset.study.runes, look, subject: subject.value || '',
            versus, partnerTier: versus ? craftTier(subject.value || '', partner.name) : 0,
            meanings: s.studyPairs === 'meaning' ? { ...GENERIC_MEANINGS, ...(preset.study.meanings || {}) } : null,
            onLeave: () => showHub(),
            onAgain: () => showStudySetup(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(start, back);
    box.append(row);
    tiredGuard(activity, box, start);
    w.main.replaceChildren(box);
    start.focus();
}

/** Brewing: pick the difficulty (and a skill to train, when the preset names one), then start. */
function showPotionSetup(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    if (!partner) { showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-flask');

    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note',
        `${activity.label}${partner.alone ? ', playing alone' : ` with ${partner.name}`}. A recipe of four ingredients is hidden. Try combinations and read the answers (how many are right, and how many are in the right place) to work it out before you run out of tries.`));

    const subjects = subjectsOf(preset.potion.profs);
    const subject = el('select', 'snpc-act-select');
    subject.setAttribute('aria-label', 'Skill');
    for (const p of subjects) subject.append(new Option(p.label, p.id));
    if (!subjects.length) subject.append(new Option('No skill set for brewing', ''));
    subject.disabled = !subjects.length;

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const [d, text] of [['easy', 'Easy (6 ingredients, no repeats, 10 tries)'], ['normal', 'Normal (6 ingredients, repeats, 8 tries)'], ['hard', 'Hard (8 ingredients, repeats, 6 tries)']]) difficulty.append(new Option(text, d));
    difficulty.value = s.difficulty;

    box.append(field('Skill', subject), field('Difficulty', difficulty));
    const row = el('div', 'snpc-act-row');
    const start = el('button', 'snpc-act-btn', 'Start');
    start.type = 'button';
    start.addEventListener('click', () => {
        s.difficulty = difficulty.value;
        saveActivitySettings();
        seat(w, partner, 'Brewing together');
        w.userName = userName();
        runPotion(w, {
            partner: partner.name, activityId: activity.id, label: activity.label, difficulty: s.difficulty, names: preset.potion.names,
            recipe: preset.potion.recipe, failed: preset.potion.failed, subject: subject.value || '',
            onLeave: () => showHub(), onAgain: () => showPotionSetup(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(start, back);
    box.append(row);
    tiredGuard(activity, box, start);
    w.main.replaceChildren(box);
    start.focus();
}

/** Tea Time: straight to the table. The tea tins, the tea set and the plates are on it; the host chooses, makes, offers and talks. */
function showTeaSetup(activity) {
    stopMusic();
    preloadSounds();
    const w = ensureWindow();
    const preset = activePreset();
    const partner = pickedPartner();
    if (partner.alone) { toast('info', `${activity.label} needs a guest. Pick a partner first.`); showHub(); return; }
    const es = energyStatus(activity);
    if (!es.ok) { toast('info', `${tiredText(es.energy, es.cost)}. Rest first, or let the story pass some time.`); showHub(); return; }
    const teaWord = term(preset, 'tea');
    const teaPool = teaNames(preset);
    const foodPool = snackNames(preset);
    const known = teaKnown()[partner.name] || [];
    const prefs = cardOf(partner.name)?.prefs;
    const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
    const markOf = (cat, name) => {
        const hit = known.find(k => k.cat === cat && sameName(k.value, name));
        return hit ? (hit.side === 'likes' ? 'like' : 'dislike') : null;
    };
    /** A random spread: eight teas and four snacks (the likes of the guest are always among them). */
    const deal = () => ({
        teas: teaMenu(teaChoices(teaPool, prefs, { count: 8 }), known),
        snacks: snackChoices(foodPool, prefs, { count: 4 }).map(name => ({ name, mark: markOf('food', name) })),
    });
    const first = deal();
    seat(w, partner, `Sharing a ${teaWord}`);
    w.userName = userName();
    runTea(w, {
        partner: partner.name, activityId: activity.id, label: activity.label, preset, teas: first.teas, snacks: first.snacks, bringItems: bringChoices(),
        deal: (teaPool.length > 8 || foodPool.length > 4) ? deal : null, onLeave: () => showHub(), onAgain: () => showTeaSetup(activity),
    });
}

/** Share a Meal on its own: choose what goes on the table, from the pack or ready made, and sit down. */
function showMealChoice(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const partner = pickedPartner();
    if (partner.alone) { toast('info', `${activity.label} needs somebody to eat with. Pick a partner first.`); showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-bowl-food');
    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', `What will you and ${partner.name} eat? Any dish can be on the table, no cooking needed. One you cooked well yourself counts for more.`));
    const choices = mealChoices(allRecipes(preset.harvest.recipes, activitySettings().myRecipes), inventoryActive() ? packItems() : []);
    let chosen = choices[0]?.id || '';
    const list = el('div', 'snpc-act-recipes');
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-label', 'Choose a dish');
    const tiles = choices.map((c) => {
        const b = el('button', 'snpc-act-recipe');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.append(el('strong', '', c.recipe.name), el('small', '', c.recipe.desc || ''),
            el('small', 'snpc-act-recipe-needs', c.own ? `From your pack${c.note ? `, ${c.note}` : ''}. Uses 1 of ${c.qty}` : 'Ready made'));
        b.addEventListener('click', () => { chosen = c.id; mark(); });
        list.append(b);
        return b;
    });
    const mark = () => tiles.forEach((b, i) => { const on = choices[i].id === chosen; b.classList.toggle('is-chosen', on); b.setAttribute('aria-checked', String(on)); });
    mark();
    box.append(list);
    const row = el('div', 'snpc-act-row snpc-act-stickyrow');
    const start = el('button', 'snpc-act-btn', 'Sit down to eat');
    start.type = 'button';
    start.disabled = !choices.length;
    start.addEventListener('click', () => {
        const c = choices.find(x => x.id === chosen);
        if (!c) return;
        showMealSetup(activity, partner, c.recipe, c.grade, {
            activityId: activity.id, label: activity.label, bought: !c.own, again: 'Eat together again', uses: c.own ? c.recipe.name : '', onAgain: () => showMealChoice(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(start, back);
    box.append(row);
    tiredGuard(activity, box, start);
    w.main.replaceChildren(box);
    start.focus({ preventScroll: true });
}

/** The table itself, with the dish: from the step after cooking, or from Share a Meal (`own` says what differs there). */
function showMealSetup(activity, partner, recipe, grade, own = {}) {
    stopMusic();
    preloadSounds();
    const w = ensureWindow();
    const preset = activePreset();
    seat(w, partner, 'Sharing a meal');
    w.userName = userName();
    runMeal(w, {
        partner: partner.name, activityId: 'meal', label: 'Share a meal', preset, recipe, grade,
        onLeave: () => showHub(), onAgain: () => showCookSetup(activity), ...own,
    });
}

/** Cooking: choose a recipe (the ones you can cook now first), then play the three steps. */
function showCookSetup(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-utensils');

    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note',
        `${activity.label}${partner.alone ? ', cooking alone' : ` with ${partner.name}`}. Choose a dish and press Start cooking. Some need ingredients from your pack, which are used up; the simple ones need nothing. Then cook it by hand, one step at a time: every dish has its own.`));
    box.append(el('p', 'snpc-act-note is-small snpc-act-sharehint', partner.alone
        ? 'Share a Meal: cook with someone (pick a partner at the top of the hub) and you can serve them the dish when it is done.'
        : `Share a Meal: when the dish is done, press "Share it with ${partner.name}" to lay the table and eat together.${inventoryActive() ? ' That uses up one of what you cooked.' : ''}`));

    const tracked = inventoryActive();
    // The preset's dishes plus the ones the player made in the recipe creator.
    const dishes = allRecipes(preset.harvest.recipes, s.myRecipes);
    const rows = tracked ? availableRecipes(dishes, packItems()) : dishes.map(recipe => ({ recipe, missing: [], ok: true }));
    let chosen = rows.find(r => r.ok)?.recipe.id || '';
    const list = el('div', 'snpc-act-recipes');
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-label', 'Choose a dish');
    const stepLine = (recipe) => kitchenPlan(recipe).steps.map(x => x.title).join(' · ');
    const draw = () => {
        list.replaceChildren();
        for (const r of rows) {
            const b = el('button', `snpc-act-recipe${r.recipe.id === chosen ? ' is-chosen' : ''}${r.ok ? '' : ' is-missing'}`);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(r.recipe.id === chosen));
            b.setAttribute('aria-disabled', String(!r.ok));
            b.append(el('strong', '', r.recipe.name), el('small', '', r.recipe.desc || ''));
            const needs = r.recipe.needs.length === 0 ? 'No ingredients needed'
                : !tracked ? `Ingredients: ${r.recipe.needs.map(n => n.label).join(' and ')} (not tracked, the Inventory is off)`
                : r.ok ? `Uses ${r.recipe.needs.map(n => n.label).join(' and ')}`
                    : `Needs ${r.missing.map(m => `${m.label}${m.have ? ` (you have ${m.have})` : ''}`).join(' and ')}`;
            b.append(el('small', 'snpc-act-recipe-needs', needs), el('small', 'snpc-act-recipe-steps', stepLine(r.recipe)));
            b.addEventListener('click', () => {
                if (!r.ok) { toast('info', `${r.recipe.name}: ${needs}.`); return; }
                chosen = r.recipe.id;
                draw();
            });
            list.append(b);
        }
    };
    draw();
    box.append(list);

    // The recipe book: every dish, what it needs, how often you made it, and whose favourite it is.
    const book = el('details', 'snpc-act-book');
    book.append(el('summary', '', 'Recipe book'));
    const fillBook = () => {
        for (const old of [...book.querySelectorAll('.snpc-act-book-list')]) old.remove();
        const mine = cardOf(userName());
        const cards = partnerList().map(p => cardOf(p.name)).filter(Boolean);
        const entries = recipeBook(dishes, { made: cookedCounts(mine?.actStats, activity.id), pack: tracked ? packItems() : [], tracked, cards });
        const ul = el('ul', 'snpc-act-book-list');
        for (const e of entries) {
            const li = el('li', e.known ? 'is-known' : '');
            li.append(el('strong', '', e.name));
            if (e.desc) li.append(el('small', '', e.desc));
            li.append(el('small', '', e.needs.length ? `Ingredients: ${e.needs.join(', ')}` : 'No ingredients needed'));
            if (e.restore !== null) li.append(el('small', '', `Restores ${e.restore} hunger when eaten`));
            li.append(el('small', '', e.known ? `Cooked ${e.made} time${e.made === 1 ? '' : 's'}` : 'Not cooked yet'));
            if (tracked && !e.ok) li.append(el('small', 'snpc-act-lock', `You lack: ${e.missing.join(', ')}`));
            if (e.favoriteOf.length) li.append(el('small', 'snpc-act-streak', `Favourite meal of ${e.favoriteOf.join(', ')}`));
            ul.append(li);
        }
        book.append(ul);
    };
    book.addEventListener('toggle', () => { if (book.open) fillBook(); });
    box.append(book);
    box.append(renderRecipeCreator({ presetRecipes: preset.harvest.recipes, partner: partner.alone ? '' : partner.name, world: preset.label || '', onChange: () => showCookSetup(activity) }));

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;
    box.append(field('Difficulty', difficulty));
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.append(sheetLine(['cooking'], userName(), ''));
    box.append(sheet);
    const standings = el('div', '');
    const paintBoard = () => {
        const best = drillBest(`cook-${difficulty.value}`);
        const board = boardCard({ board: `cook-${difficulty.value}`, profs: ['cooking'], taste: `cooking ${activity.label}`, top: KITCHEN_TOP, partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points.`)] : []), ...(board ? [board] : []));
    };
    difficulty.addEventListener('change', paintBoard);
    paintBoard();

    const row = el('div', 'snpc-act-row');
    const start = el('button', 'snpc-act-btn', 'Start cooking');
    start.type = 'button';
    start.addEventListener('click', () => {
        const recipe = rows.find(r => r.recipe.id === chosen)?.recipe;
        if (!recipe) return;
        s.difficulty = difficulty.value;
        saveActivitySettings();
        seat(w, partner, 'Cooking together');
        w.userName = userName();
        runKitchen(w, {
            partner: partner.alone ? '' : partner.name, activityId: activity.id, label: activity.label, icon: activity.icon, recipe, difficulty: s.difficulty, tier: craftTier('cooking'), world: worldId(), bestKey: `cook-${s.difficulty}`,
            pack: tracked ? packItems() : null, prefs: partner.alone ? undefined : cardOf(partner.name)?.prefs, onLeave: () => showHub(), onAgain: () => showCookSetup(activity),
            onShare: partner.alone ? null : ({ recipe: made, grade }) => showMealSetup(activity, partner, made, grade, { uses: tracked ? made.name : '' }),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(start, back);
    box.append(row, standings);
    tiredGuard(activity, box, start);
    w.main.replaceChildren(box);
    start.focus();
}

/** Fishing: pick a rod and a line, how hard, and whether the partner fishes for the heavier catch, then go. */
const ROD_WORDS = { light: 'Bends with every lunge, reels in slowly.', allround: 'Some give, some pull.', heavy: 'Hauls fish in fast, but every lunge jolts the line.', master: 'Gives well, reels fast, steers best.' };
const LINE_WORDS = { fine: 'Hardly seen by fish, snaps the soonest.', standard: 'Holds most fish; the biggest are a little shy of it.', heavy: 'Almost nothing breaks it, but big fish keep away.', braid: 'The strongest, and not easy to see.' };
function showFishSetup(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-fish');
    const world = worldId();
    const table = fishTable(preset);
    const have = s.fishPoints || 0;
    if (!unlocked(RODS.find(g => g.id === s.fishRod) || { unlock: Infinity }, have)) s.fishRod = 'light';
    if (!unlocked(LINES.find(g => g.id === s.fishLine) || { unlock: Infinity }, have)) s.fishLine = 'standard';

    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', `Five casts${partner.alone ? '' : ` beside ${partner.name}`}: land the lure near a shadow, strike when the float goes right under, then keep the line tight but never too tight. Every fish you land goes in your pack.`));
    const gear = (list, name, words) => list.map(g => [g.id, name(world, g.id), unlocked(g, have) ? words[g.id] : `Opens at ${g.unlock.toLocaleString('en')} catch points (you have ${have.toLocaleString('en')}).`, !unlocked(g, have)]);
    const rods = choiceRow('Rod', gear(RODS, rodName, ROD_WORDS), () => s.fishRod, (v) => { s.fishRod = v; }, () => paint());
    const reels = choiceRow('Line', gear(LINES, lineName, LINE_WORDS), () => s.fishLine, (v) => { s.fishLine = v; }, () => paint());
    box.append(el('h4', 'snpc-act-subhead', 'Rod'), rods.group, el('h4', 'snpc-act-subhead', 'Line'), reels.group);

    // The fish journal: every kind in this world, caught or not yet.
    const rows = journalRows(fishJournal(), watersOf(table, world));
    const journal = el('details', 'snpc-act-book snpc-fish-journal');
    journal.append(el('summary', '', `Fish journal: ${rows.filter(r => r.caught).length} of ${rows.length} kinds caught`));
    const ul = el('ul', 'snpc-act-book-list');
    for (const r of rows) {
        const li = el('li', r.caught ? 'is-known' : '');
        li.append(el('strong', '', r.name), el('small', '', r.caught ? `Caught ${r.count} time${r.count === 1 ? '' : 's'}, the heaviest ${r.best} kg` : 'Not caught yet'));
        ul.append(li);
    }
    journal.append(ul);
    box.append(journal);
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.append(sheetLine([], userName(), ''), ...(partner.alone ? [] : [sheetLine([], partner.name, partner.name)]));
    box.append(sheet);

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;
    difficulty.addEventListener('change', () => { s.difficulty = difficulty.value; saveActivitySettings(); paint(); });
    box.append(field('Difficulty', difficulty));

    const contestBox = el('input');
    contestBox.type = 'checkbox';
    contestBox.checked = !partner.alone;
    contestBox.disabled = partner.alone;
    contestBox.setAttribute('aria-label', 'A contest with your partner');
    const contestRow = el('label', 'snpc-act-field-row');
    contestRow.append(el('span', '', 'Contest'), contestBox, el('small', 'snpc-act-note is-small', partner.alone ? 'Needs a partner.' : `${partner.name} fishes too, as well as their sheet says: the heavier catch wins.`));
    box.append(contestRow);

    const bestKey = () => `fish-${s.difficulty}`;
    const standings = el('div', '');
    function paint() {
        rods.paint(); reels.paint();
        const best = drillBest(bestKey());
        const board = boardCard({ board: bestKey(), profs: [], taste: `fishing ${activity.label}`, top: topFishing, partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points.`)] : []), ...(board ? [board] : []));
    }
    paint();

    const row = el('div', 'snpc-act-row');
    const start = el('button', 'snpc-act-btn', 'Go fishing');
    start.type = 'button';
    start.addEventListener('click', () => {
        seat(w, partner, 'Fishing together');
        w.userName = userName();
        runFishing(w, {
            partner: partner.alone ? '' : partner.name, activityId: activity.id, label: activity.label, icon: activity.icon, difficulty: s.difficulty, contest: contestBox.checked, table, world,
            rodId: s.fishRod, lineId: s.fishLine, me: runnerFor(''), them: partner.alone ? null : runnerFor('', partner.name), bestKey: bestKey(),
            onLeave: () => showHub(), onAgain: () => showFishSetup(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(start, back);
    box.append(row, standings);
    tiredGuard(activity, box, start);
    w.main.replaceChildren(box);
    start.focus();
}

/** How a character takes feedback (their Likes tab): { praise, critique, empathize, silence } of 'like' or 'dislike'. */
function feedbackOf(name) {
    try { return normalizePrefs(cardOf(name)?.prefs).feedback; } catch { return {}; }
}

/** A craft: the craft type is the preset's (or the built-in) one named by the activity; the skill tier comes from the player's rank. */
function showCraft(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    const craft = preset.crafts?.[activity.craft];
    if (!craft) { toast('warning', `${activity.label} has no craft data.`); showHub(); return; }
    seat(w, partner, craft.terms?.workplace ? `In ${craft.terms.workplace}` : activity.label);
    w.userName = userName();
    const again = () => {
        const now = energyStatus(activity);
        if (!now.ok) { toast('warning', `${tiredText(now.energy, now.cost)}. Rest first.`); showHub(); return; }
        start();
    };
    const start = () => runCraft(w, {
        partner: partner.name, activityId: activity.id, label: activity.label, craft, difficulty: s.difficulty, assist: assistOn(s),
        tier: craftTier(craft.prof), partnerTier: partner.alone ? 0 : craftTier(craft.prof, partner.name), partnerFeedback: partner.alone ? {} : feedbackOf(partner.name), pack: inventoryActive() ? packItems() : null, onLeave: () => showHub(), onAgain: again,
    });
    start();
}

/** A row of big buttons, one of them chosen: { group, paint }. `changed` is called after a press. */
function choiceRow(label, options, get, set, changed) {
    const group = el('div', 'snpc-fly-choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    const buttons = options.map(([id, name, blurb, locked]) => {
        const b = el('button', 'snpc-fly-choice');
        b.type = 'button';
        b.disabled = Boolean(locked);
        b.append(el('strong', '', name));
        if (blurb) b.append(el('small', '', blurb));
        b.addEventListener('click', () => { set(id); saveActivitySettings(); changed(); });
        group.append(b);
        return [id, b];
    });
    return { group, paint: () => { for (const [id, b] of buttons) { b.classList.toggle('is-chosen', get() === id); b.setAttribute('aria-pressed', String(get() === id)); } } };
}

/** One person's line: their skill and the stats that count. */
function sheetLine(profs, name, who) {
    const skill = bestSkillOf(profs, who);
    const at = skill && skillStanding(skill.id, who);
    const me = runnerFor(skill?.id || '', who);
    const parts = [...(skill ? [`${skill.label} ${at && at.rankIndex >= 0 ? at.rungs[at.rankIndex] : 'untrained'}`] : []), ...me.shown.map(x => `${x.label} ${x.value}`)];
    const p = el('p', '');
    p.append(el('strong', '', `${name}: `), me.shown.length ? parts.join(', ') : 'no combat sheet, so they do as anybody would');
    return p;
}

/** Ring Flight: pick what to ride, which game and how hard, see what the sheets bring, then go. */
function showFlight(activity) {
    stopMusic();
    const w = ensureWindow();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-wind');
    const mounts = mountsOf(worldId());
    if (!mounts.some(m => m.id === s.flightRide)) s.flightRide = mounts[0].id;

    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', activity.blurb));
    box.append(partnerRow('With', 'Nobody', () => showFlight(activity)));
    const choose = (...a) => choiceRow(...a, () => paint());
    const rides = choose('What to ride', mounts.map(m => [m.id, m.label, m.blurb]), () => s.flightRide, (v) => { s.flightRide = v; });
    const games = choose('The game', [['rings', 'Collect rings', 'As many as you can before time runs out.'], ['race', 'Race', partner.alone ? 'Two laps against the clock.' : `Two laps against ${partner.name}.`]], () => s.flightGame, (v) => { s.flightGame = v; });
    if (mounts.length > 1) box.append(rides.group);
    box.append(games.group);
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.setAttribute('aria-live', 'polite');
    box.append(sheet);

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;
    difficulty.addEventListener('change', () => { s.difficulty = difficulty.value; saveActivitySettings(); paint(); });
    box.append(field('Difficulty', difficulty));
    const updown = el('select', 'snpc-act-select');
    updown.setAttribute('aria-label', 'Up and down');
    updown.append(new Option('Up goes up', ''), new Option('Up goes down, like a plane', 'flip'));
    updown.value = s.flightInvert ? 'flip' : '';
    updown.addEventListener('change', () => { s.flightInvert = updown.value === 'flip'; saveActivitySettings(); });
    const updownRow = field('Up and down', updown);
    box.append(updownRow);

    const mountNow = () => mounts.find(m => m.id === s.flightRide) || mounts[0];
    const bestKey = () => `fly-${mountNow().id}-${s.flightGame}-${s.difficulty}`;
    const standings = el('div', '');
    const line = (name, who) => sheetLine(mountNow().profs, name, who);
    function paint() {
        rides.paint(); games.paint();
        updownRow.hidden = mountNow().move === 'ride';
        const best = drillBest(bestKey());
        sheet.replaceChildren(line(userName(), ''), ...(partner.alone ? [] : [line(partner.name, partner.name)]),
            el('p', 'snpc-act-note is-small', flightHow(mountNow())),
            ...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points (chain ${best.combo}).`)] : []));
        const board = boardCard({ board: bestKey(), profs: mountNow().profs, taste: activity.label, top: topFlight(mountNow().id, s.flightGame, s.difficulty), partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(board ? [board] : []));
    }
    paint();
    const row = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', 'Start');
    go.type = 'button';
    go.addEventListener('click', () => {
        const mount = mountNow();
        const skill = bestSkillOf(mount.profs);
        const theirs = partner.alone ? null : bestSkillOf(mount.profs, partner.name);
        seat(w, partner, activity.label);
        w.userName = userName();
        const start = () => runFlight(w, {
            partner: partner.alone ? '' : partner.name, activityId: activity.id, label: activity.label, icon: activity.icon, mount: mount.id, game: s.flightGame, difficulty: s.difficulty,
            subject: skill?.id || '', subjectLabel: skill?.label || '', me: runnerFor(skill?.id || ''), them: partner.alone ? null : runnerFor(theirs?.id || '', partner.name),
            bestKey: bestKey(), onLeave: () => showHub(), onAgain: () => showFlight(activity),
        });
        start();
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(go, back);
    box.append(row, standings);
    w.main.replaceChildren(box);
}

/** Rhythm Duel: pick what to spar with, a song or none, and how hard, then go. */
function showRhythm(activity) {
    stopMusic();
    const w = ensureWindow();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-music');
    const styles = stylesOf(worldId());
    // The first time: the one the player is best at.
    if (!styles.some(x => x.id === s.rhythmStyle)) s.rhythmStyle = [...styles].sort((a, b) => rankAt(b) - rankAt(a))[0].id;
    const now = () => styles.find(x => x.id === s.rhythmStyle) || styles[0];
    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', activity.blurb));
    box.append(partnerRow('With', 'Nobody', () => showRhythm(activity)));
    const arms = choiceRow('What to spar with', styles.map(x => [x.id, x.label, x.blurb]), () => s.rhythmStyle, (v) => { s.rhythmStyle = v; }, () => paint());
    if (styles.length > 1) box.append(arms.group);
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.setAttribute('aria-live', 'polite');
    box.append(sheet);
    const pickOne = (label, options, value, set) => {
        const sel = el('select', 'snpc-act-select');
        sel.setAttribute('aria-label', label);
        for (const [v, text] of options) sel.append(new Option(text, String(v)));
        sel.value = String(value);
        sel.addEventListener('change', () => { set(sel.value); saveActivitySettings(); paint(); });
        return sel;
    };
    const difficulty = pickOne('Difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], s.difficulty, (v) => { s.difficulty = v; });
    // The songs of the music folder; there is always the bout's own beat.
    let songs = [];
    const song = pickOne('Music', [['', 'None: it keeps its own beat']], '', (v) => { s.rhythmSong = v; s.rhythmSpeed = 'normal'; speed.value = 'normal'; });
    const speed = pickOne('Strikes', [['normal', 'On every beat'], ['half', 'Half as many'], ['double', 'Twice as many']], s.rhythmSpeed, (v) => { s.rhythmSpeed = v; });
    const length = pickOne('Length', [[60, 'One minute'], [120, 'Two minutes'], [0, 'The whole song']], s.rhythmSeconds, (v) => { s.rhythmSeconds = Number(v); });
    const speedRow = field('Strikes', speed); const lengthRow = field('Length', length);
    const songNote = el('p', 'snpc-act-note is-small', 'Looking for songs…');
    box.append(field('Difficulty', difficulty), field('Music', song), songNote, speedRow, lengthRow);
    listSongs(s.musicFolder).then((found) => {
        songs = found;
        for (const x of songs) song.append(new Option(songName(x.file), x.file));
        song.value = songs.some(x => x.file === s.rhythmSong) ? s.rhythmSong : '';
        songNote.textContent = songs.length ? '' : 'Songs are optional. Add some of your own under Modules, Activities, Music and sound, and the strikes follow their beat.';
    }).catch((err) => { console.warn('[Worldkit] could not read the music folder', err); songNote.textContent = 'The music folder could not be read, so there is no music this time.'; }).finally(() => paint());
    const bestKey = () => `duel-${now().id}-${s.difficulty}`;
    const standings = el('div', '');
    function paint() {
        arms.paint();
        songNote.hidden = !songNote.textContent;
        speedRow.hidden = lengthRow.hidden = !song.value;
        const best = drillBest(bestKey());
        sheet.replaceChildren(sheetLine(now().profs, userName(), ''), ...(partner.alone ? [] : [sheetLine(now().profs, partner.name, partner.name)]), el('p', 'snpc-act-note is-small', rhythmHow()),
            ...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points (streak ${best.combo}).`)] : []));
        const board = boardCard({ board: bestKey(), profs: now().profs, taste: `sparring ${activity.label}`, top: topRhythm, partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(board ? [board] : []));
    }
    paint();
    const row = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', 'Start');
    go.type = 'button';
    go.addEventListener('click', () => {
        const skill = bestSkillOf(now().profs);
        seat(w, partner, activity.label);
        w.userName = userName();
        void runRhythm(w, {
            partner: partner.alone ? '' : partner.name, activityId: activity.id, label: activity.label, icon: activity.icon, style: now(), difficulty: s.difficulty, world: worldId(),
            song: songs.find(x => x.file === song.value) || null, speed: s.rhythmSpeed, seconds: s.rhythmSeconds,
            subject: skill?.id || '', subjectLabel: skill?.label || '', me: runnerFor(skill?.id || ''), bestKey: bestKey(), onLeave: () => showHub(), onAgain: () => showRhythm(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(go, back);
    box.append(row, standings);
    w.main.replaceChildren(box);
}

/** Spell Chain, Survival Dodge and Quest Run: what this world makes of it, how hard, what the sheets bring, then go. */
function showArcade(activity) {
    stopMusic();
    const w = ensureWindow();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    w.setView('hub');
    const A = ARCADE[activity.kind]; const world = worldId(); const name = arcadeName(activity, world);
    w.setTitle(name, activity.icon || 'fa-gamepad'); const skin = A.skin(world);
    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', A.job(skin)));
    box.append(partnerRow('With', 'Nobody', () => showArcade(activity)));
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.setAttribute('aria-live', 'polite');
    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const [v, text] of [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]) difficulty.append(new Option(text, v));
    difficulty.value = s.difficulty;
    difficulty.addEventListener('change', () => { s.difficulty = difficulty.value; saveActivitySettings(); paint(); });
    const standings = el('div', '');
    // Each world has a game of its own, so each has a board of its own too.
    const bestKey = () => `${activity.kind}-${world || 'plain'}-${s.difficulty}`;
    function paint() {
        const best = drillBest(bestKey());
        sheet.replaceChildren(sheetLine(skin.profs, userName(), ''), ...(partner.alone ? [] : [sheetLine(skin.profs, partner.name, partner.name)]), el('p', 'snpc-act-note is-small', A.how(skin)),
            ...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points.`)] : []));
        const board = boardCard({ board: bestKey(), profs: skin.profs, taste: `${A.taste} ${name}`, top: A.top(world, s.difficulty), partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(board ? [board] : []));
    }
    paint();
    const row = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', 'Start');
    go.type = 'button';
    go.addEventListener('click', () => {
        const skill = bestSkillOf(skin.profs);
        seat(w, partner, name);
        w.userName = userName();
        void runArcade(w, {
            kind: activity.kind, partner: partner.alone ? '' : partner.name, activityId: activity.id, label: name, icon: activity.icon, difficulty: s.difficulty, world,
            subject: skill?.id || '', subjectLabel: skill?.label || '', me: runnerFor(skill?.id || ''), bestKey: bestKey(), onLeave: () => showHub(), onAgain: () => showArcade(activity),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(go, back);
    box.append(sheet, field('Difficulty', difficulty), row, standings);
    w.main.replaceChildren(box);
}

/** Archery Range: pick the weapon, how to aim and how hard, see what the sheets bring, then shoot. */
function showArchery(activity, drill = null) {
    stopMusic();
    const w = ensureWindow();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-bullseye');
    const all = weaponsOf(worldId()); const weapons = drill && all.some(x => x.id === drill.range) ? all.filter(x => x.id === drill.range) : all;
    // The first time: the one the player is best at.
    if (!weapons.some(x => x.id === s.archeryWeapon)) s.archeryWeapon = [...weapons].sort((a, b) => rankAt(b) - rankAt(a))[0].id;
    const now = () => weapons.find(x => x.id === s.archeryWeapon) || weapons[0];
    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    box.append(el('p', 'snpc-act-note', activity.blurb));
    box.append(partnerRow('With', 'Nobody', () => showArchery(activity, drill)));
    const arms = choiceRow('What to shoot with', weapons.map(x => [x.id, x.label, x.blurb]), () => s.archeryWeapon, (v) => { s.archeryWeapon = v; }, () => paint());
    const aims = choiceRow('How to aim', [['point', 'Point and hold', 'Move the sight, hold to draw, let go.'], ['pull', 'Pull back', 'Press on the target and pull the string back.'], ['taps', 'Two taps', 'Stop a moving line, then another.']], () => s.archeryAim, (v) => { s.archeryAim = v; }, () => paint());
    if (weapons.length > 1) box.append(arms.group);
    box.append(aims.group);
    const sheet = el('div', 'snpc-fly-sheet');
    sheet.setAttribute('aria-live', 'polite');
    box.append(sheet);
    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;
    difficulty.addEventListener('change', () => { s.difficulty = difficulty.value; saveActivitySettings(); paint(); });
    const help = el('select', 'snpc-act-select');
    help.setAttribute('aria-label', 'Aim help');
    help.append(new Option('On: the shot lands where you point', '1'), new Option('Off: judge the drop yourself', ''));
    help.value = s.archeryHelp ? '1' : '';
    help.addEventListener('change', () => { s.archeryHelp = help.value === '1'; saveActivitySettings(); paint(); });
    const helpRow = field('Aim help', help);
    box.append(field('Difficulty', difficulty), helpRow);
    const bestKey = () => `aim-${now().id}-${s.difficulty}`;
    const standings = el('div', '');
    function paint() {
        arms.paint(); aims.paint();
        helpRow.hidden = s.archeryAim === 'taps';
        const best = drillBest(bestKey());
        sheet.replaceChildren(sheetLine(now().profs, userName(), ''), ...(partner.alone ? [] : [sheetLine(now().profs, partner.name, partner.name)]),
            el('p', 'snpc-act-note is-small', archeryHow(s.archeryAim, s.archeryHelp)),
            ...(best ? [el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points (chain ${best.combo}).`)] : []));
        const board = boardCard({ board: bestKey(), profs: now().profs, taste: activity.label, top: topArchery(), partner: partner.alone ? '' : partner.name });
        standings.replaceChildren(...(board ? [board] : []));
    }
    paint();
    const row = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', 'Start');
    go.type = 'button';
    go.addEventListener('click', () => {
        const skill = bestSkillOf(now().profs);
        const theirs = partner.alone ? null : bestSkillOf(now().profs, partner.name);
        seat(w, partner, activity.label);
        w.userName = userName();
        runArchery(w, {
            partner: partner.alone ? '' : partner.name, activityId: activity.id, label: activity.label, icon: activity.icon, weapon: now().id, aim: s.archeryAim, help: s.archeryHelp, difficulty: s.difficulty,
            subject: skill?.id || '', subjectLabel: skill?.label || '', me: runnerFor(skill?.id || ''), them: partner.alone ? null : runnerFor(theirs?.id || '', partner.name),
            bestKey: bestKey(), onLeave: () => showHub(), onAgain: () => showArchery(activity, drill),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', () => { if (drill) showDrill(activity); else showHub(); });
    row.append(go, back);
    box.append(row, standings);
    w.main.replaceChildren(box);
}
const rankAt = (weapon) => { const k = bestSkillOf(weapon.profs); return k ? skillStanding(k.id)?.rankIndex ?? -1 : -1; };

/** A skill drill: pick what it trains (when the drill does not say) and how hard, then drill. The drill itself is preset data. */
function showDrill(activity, chosen = '') {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    const subjects = ownSubjects();
    const sheet = playerSheet();
    const card = playerCard();
    // The tile with all the drills of the world: one for each skill, and the player picks.
    const many = activity.drill === 'skills';
    const ids = Object.keys(preset.drills || {});
    // What the player's people cannot do is not offered: no cero for a Soul Reaper, no Relic without a Crest.
    const open = (d) => !d.game || mayPlayGame(d.game, sheet, card).ok;
    const known = ids.filter(id => open(preset.drills[id]) && (preset.drills[id].everyone || drillSkills(preset.drills[id]).some(p => subjects.some(q => q.id === p))));
    const choices = many ? (known.length ? known : ids) : [];
    const drillId = many ? [chosen, s.skillDrill].find(id => choices.includes(id)) || choices[0] : activity.drill;
    const drill = preset.drills?.[drillId];
    if (!drill) { toast('warning', `${activity.label} has no drill data.`); showHub(); return; }
    // The bow is trained where bows are shot.
    if (drill.range && !many) { showArchery(activity, drill); return; }
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-bullseye');

    const box = el('div', 'snpc-act-setup');
    { const sn = streakNote(activity, partner); if (sn) box.append(sn); }
    if (many) {
        const row = choiceRow('Which drill', choices.map(id => [id, preset.drills[id].label, drillSkills(preset.drills[id]).map(p => subjects.find(q => q.id === p)?.label).filter(Boolean).slice(0, 2).join(', ')]), () => drillId, (id) => { s.skillDrill = id; }, () => { showDrill(activity, s.skillDrill); w.main.querySelector('.snpc-fly-choice.is-chosen')?.focus({ preventScroll: true }); });
        row.paint();
        box.append(row.group);
    }
    box.append(el('p', 'snpc-act-note', `${drill.blurb || activity.blurb || ''} ${drill.game ? (partner.alone ? 'You train alone.' : `Your teacher: ${partner.name}.`) : drill.range ? '' : `${drill.rounds} rounds${partner.alone ? ', practising alone' : `, with ${partner.name}, and in the last three you ${isSpar(drill) ? 'spar against them' : 'work side by side'}`}.`}`.trim()));
    const bestKey = many ? `skill-${drillId}` : activity.id;
    const best = drillBest(bestKey);
    if (best) box.append(el('p', 'snpc-act-note is-small', `Your best here: ${best.points} points (combo ${best.combo}).`));

    box.append(partnerRow(drill.game ? 'Teacher' : 'With', drill.game ? 'No teacher' : 'Nobody', () => showDrill(activity, drillId)));

    // What it trains: the drill's own proficiency when it names one the combat type has, else any the player picks.
    const fits = subjects.filter(p => drillSkills(drill).includes(p.id));
    const fixed = fits.length === 1 ? fits[0] : null;
    const subject = el('select', 'snpc-act-select');
    subject.setAttribute('aria-label', 'Skill to train');
    if (fixed) subject.append(new Option(fixed.label, fixed.id));
    else for (const p of fits.length ? fits : subjects) subject.append(new Option(p.label, p.id));
    if (!subjects.length) subject.append(new Option('No skill (just practice)', ''));
    subject.disabled = Boolean(fixed) || !subjects.length;
    box.append(field('Trains', subject));

    const difficulty = el('select', 'snpc-act-select');
    difficulty.setAttribute('aria-label', 'Difficulty');
    for (const d of ['easy', 'normal', 'hard']) difficulty.append(new Option(d[0].toUpperCase() + d.slice(1), d));
    difficulty.value = s.difficulty;
    box.append(field('Difficulty', difficulty));

    const row = el('div', 'snpc-act-row');
    const go = el('button', 'snpc-act-btn', drill.range ? 'To the range' : 'Start the drill');
    go.type = 'button';
    go.addEventListener('click', () => {
        s.difficulty = difficulty.value;
        saveActivitySettings();
        if (drill.range) { showArchery(activity, drill); return; }
        seat(w, partner, drill.terms.place ? `At ${drill.terms.place}` : activity.label);
        w.userName = userName();
        const again = () => showDrill(activity, drillId);
        (drill.game ? runDrillGame : runDrill)(w, {
            data: sheet, card, taste: activity.label,
            partner: partner.alone ? '' : partner.name, activityId: activity.id, bestKey, label: many ? drill.label : activity.label, drill, difficulty: s.difficulty,
            subject: subject.value, subjectLabel: subject.selectedOptions[0]?.textContent || '', onLeave: () => showHub(), onAgain: again,
            // The partner's skill in what the drill trains sets how well they do in the spar at the end.
            partnerTier: partner.alone ? 0 : craftTier(subject.value, partner.name),
        });
    });
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    row.append(go, back);
    box.append(row);
    {
        const board = boardCard({ board: bestKey, profs: [drill.prof || subject.value].filter(Boolean), taste: activity.label, top: drill.game ? topOfGame(drill.game) : topScore(drill.rounds, drill.mechanic), partner: partner.alone ? '' : partner.name });
        if (board) box.append(board);
    }
    w.main.replaceChildren(box);
}

/**
 * The certification exam: the examiner is the partner, the exam is for the next rank of a skill, and it is a graded set of drills.
 * Every word (exam, examiner, credential) comes from the preset's terms.
 */
function showExam(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const s = activitySettings();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    const exam = term(preset, 'exam');
    const examiner = term(preset, 'examiner');
    const credential = term(preset, 'credential');
    w.setView('hub');
    w.setTitle(activity.label, activity.icon || 'fa-certificate');
    const box = el('div', 'snpc-act-setup');
    const back = el('button', 'snpc-act-btn is-quiet', 'Back');
    back.type = 'button';
    back.addEventListener('click', showHub);
    const finishScreen = (row) => { box.append(row); w.main.replaceChildren(box); };

    if (partner.alone && !s.debugMode) {
        box.append(el('p', 'snpc-act-note', `The ${exam.toLowerCase()} needs a ${examiner.toLowerCase()} to set it. ${partnerList().length ? 'Pick who examines you.' : 'Add a character in the Worldkit menu first.'}`));
        box.append(partnerRow(examiner, 'Nobody yet', () => showExam(activity)));
        const row = el('div', 'snpc-act-row'); row.append(back); finishScreen(row); return;
    }
    const drills = preset.drills || {};
    if (!Object.keys(drills).length) {
        box.append(el('p', 'snpc-act-note', 'This preset has no drills to set the exam from.'));
        const row = el('div', 'snpc-act-row'); row.append(back); finishScreen(row); return;
    }

    // Skills that can still go up a rank, and that this partner may examine.
    const options = [];
    for (const p of allSubjects()) {
        const standing = skillStanding(p.id);
        if (!standing) continue;
        const target = examTarget(preset, { rungs: standing.rungs, rankIndex: standing.rankIndex });
        if (!target.ok || !mayExamine(preset, partner.name, p.id, target.targetIndex)) continue;
        const allowed = examAllowed(preset, { xp: standing.xp, needXp: standing.needXp, attemptsToday: examAttemptsNow(p.id), debug: s.debugMode });
        options.push({ id: p.id, label: p.label, standing, target, allowed });
    }
    if (s.debugMode) box.append(el('p', 'snpc-act-note', 'Debug mode is on: the examiner, readiness and daily attempt limits are ignored.'));
    box.append(el('p', 'snpc-act-note',
        `${partner.alone ? 'No examiner (debug).' : `${partner.name} will examine you.`} Pick a skill: the ${exam.toLowerCase()} is for its next rank. Pass every test to rise one rank and earn the ${credential.toLowerCase()}.`));
    box.append(partnerRow(examiner, 'Nobody', () => showExam(activity)));
    if (!options.length) {
        box.append(el('p', 'snpc-act-note', `Nothing to take with ${partner.name}: no skill has a next rank, or ${partner.name} may not examine in it, or there is no combat sheet.`));
        const row = el('div', 'snpc-act-row'); row.append(back); finishScreen(row); return;
    }
    const subject = el('select', 'snpc-act-select');
    subject.setAttribute('aria-label', 'Skill to be examined in');
    for (const o of options) subject.append(new Option(o.allowed.ok ? o.label : `${o.label} (not available)`, o.id));
    box.append(field('Skill', subject));
    const info = el('p', 'snpc-act-note');
    const planFor = () => {
        const o = options.find(x => x.id === subject.value) || options[0];
        const plan = examPlan(preset, o.target, drillsForSkill(drills, o.id), drills);
        return { o, plan, name: credentialName(o.target.tierName, credential) };
    };
    const drawInfo = () => {
        const { o, plan, name } = planFor();
        const top = plan.length ? Math.max(...plan.map(t => t.need)) : 0;
        info.textContent = o.allowed.ok
            ? `${o.label}: ${o.target.fromRung || 'no rank'} to ${o.target.targetRung}. Earns a ${name}. ${plan.length} test${plan.length === 1 ? '' : 's'}, ${plan.some(t => t.mechanic) ? `each a different move, with a twist from the ${examiner.toLowerCase()} after the first,` : `${[...new Set(plan.map(t => (t.game ? gameText(t.game).name : 'shooting at the range')))].join(' and ')}, each harder than the last,`} and up to ${Math.round(top * 100)}% of the points to pass each. A perfect test earns a second chance.`
            : `${o.label}: ${o.allowed.reason}`;
        go.disabled = !o.allowed.ok;
    };
    const go = el('button', 'snpc-act-btn', term(preset, 'examVerb'));
    go.type = 'button';
    subject.addEventListener('change', drawInfo);
    drawInfo();
    box.append(info);

    const row = el('div', 'snpc-act-row');
    go.addEventListener('click', () => {
        const { o, plan, name } = planFor();
        countExamAttempt(o.id);
        seat(w, partner, partner.alone ? exam : `${exam} with ${partner.name}`);
        w.userName = userName();
        runExam(w, {
            examiner: partner.alone ? '' : partner.name, label: activity.label, activityId: activity.id, subject: o.id, subjectLabel: o.label,
            fromRung: o.target.fromRung, toRung: o.target.targetRung, credentialName: name, plan, drills,
            data: playerSheet(), card: playerCard(), me: runnerFor(o.id), aim: s.archeryAim,
            words: { exam, examiner, credential }, onLeave: () => showHub(), onAgain: () => showExam(activity),
        });
    });
    row.append(go, back);
    finishScreen(row);
}

/** Missions: choose one and a party, or go on with the one under way (games/mission-ui.js). */
function showMission(activity) {
    stopMusic();
    const w = ensureWindow();
    const es = energyStatus(activity);
    if (!es.ok && !missionRun()) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    w.userName = userName();
    runMissions(w, { activity, partner: pickedPartner(), seat, onLeave: () => showHub(), onAgain: () => showMission(activity) });
}

/**
 * An activity opened from Explore's map: what is done at a place, or with somebody met there. Leaving it closes this
 * window, back to the map.
 * @returns {boolean} whether it opened
 */
function openFromMap(activityId, partner = '') {
    if (!chatOpen() || !activitySettings().enabled) return false;
    const a = [...activePreset().activities, ...registry.list()].find(x => x.id === activityId);
    if (!a) return false;
    partnerName = partner || ALONE;
    if (partnerName !== ALONE) rememberJoiners(partnerName);
    fromMap = true;
    const w = ensureWindow();
    if (!w.isOpen()) w.open();
    if (!openActivity(a)) { fromMap = false; w.close(); return false; }
    return true;
}

/** A drop-in activity: seats the partner, checks the energy and hands the registered run function its api. */
function showCustom(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    const runner = registry.runnerOf(activity.id);
    if (!runner) { toast('info', `${activity.label} is no longer available.`); showHub(); return; }
    seat(w, partner, activity.label);
    w.userName = userName();
    const again = () => {
        // Playing again costs energy again: checked the way the tile checks it.
        const now = energyStatus(activity);
        if (!now.ok) { toast('warning', `${tiredText(now.energy, now.cost)}. Rest first.`); showHub(); return; }
        start();
    };
    const start = () => {
        endCustomRun();
        const run = createRun({ isOpen: () => w.isOpen(), onError: (err) => console.warn(`[Worldkit] activity "${activity.id}" failed while closing`, err) });
        customRun = run;
        w.resetTalk();
        // The last game's answer to typing must not reach this one: a file sets its own with api.win.onSay.
        w.onSay(null);
        w.setView('play');
        w.setTitle(activity.label, activity.icon);
        const api = buildCustomApi({ activity, win: w, partner, preset, leave: () => showHub(), restart: again, run });
        const fail = (err) => { console.error(`[Worldkit] activity "${activity.id}" failed`, err); if (!run.alive()) return; toast('error', `${activity.label} ran into a problem and was closed.`); showHub(); };
        try {
            const out = runner(api);
            if (out && typeof out.catch === 'function') out.catch(fail);
        } catch (err) { fail(err); }
    };
    start();
}

/** Gardening: straight into the garden (the plots are the screen). */
function showGardenScreen(activity) {
    stopMusic();
    const w = ensureWindow();
    const preset = activePreset();
    const partner = pickedPartner();
    const es = energyStatus(activity);
    if (!es.ok) { toast('warning', `${tiredText(es.energy, es.cost)}. Rest first.`); showHub(); return; }
    seat(w, partner, `In ${term(preset, 'gardenPlace')}`);
    w.userName = userName();
    runGarden(w, { partner: partner.name, activityId: activity.id, label: activity.label, preset, onLeave: () => showHub() });
}

/**
 * The header's Back button: throws the current screen away and shows the menu in a fresh window. A fresh window, not just the hub drawn
 * again, because a game still running (a timer, a key listener) sees the old window as closed and stops by itself.
 */
function backToMenu() {
    if (fromMap) { fromMap = false; endCustomRun(); stopMusic(); try { win?.destroy(); } catch { /* gone */ } win = null; return; }
    const old = win;
    win = null;
    endCustomRun();
    stopMusic();
    try { old?.destroy(); } catch { /* it may already be gone */ }
    const w = ensureWindow();
    w.open();
    showHub();
    // Focus the first control of the menu, not Close, so a stray Space or Enter does not close the window.
    try { w.root.querySelector('select, .snpc-act-hubtab')?.focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
}

function openHub(from) {
    const w = ensureWindow();
    if (w.isOpen()) { w.close(); return; }
    w.open(from);
    showHub();
}

/* ------------------------------------------------------------------ the button */

/** Shows or hides the corner button. Called when a chat opens and when the settings change. */
export function renderActivitiesButton() {
    const row = ensureButtonRow();
    let btn = document.getElementById(BUTTON_ID);
    if (!btn) {
        btn = el('div', 'rpg-floating-btn');
        btn.id = BUTTON_ID;
        btn.title = 'Activities';
        btn.setAttribute('role', 'button');
        btn.setAttribute('tabindex', '0');
        btn.setAttribute('aria-label', 'Activities');
        btn.append(el('i', 'fa-solid fa-seedling'));
        btn.addEventListener('click', () => openHub(btn));
        btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHub(btn); } });
        row.prepend(btn);
    }
    const s = activitySettings();
    const show = s.enabled && s.buttonShown && chatOpen();
    btn.style.display = show ? 'flex' : 'none';
    if (!show && win?.isOpen()) win.close();
}

registerModulePane('activities', renderActivitiesPane);

jQuery(() => {
    renderActivitiesButton();
    window.addEventListener(ACTIVITIES_CHANGED_EVENT, () => renderActivitiesButton());
    // The activity files the player added run again at every start; each registers its own tile.
    loadSavedScripts().catch(err => console.warn('[Worldkit] could not load the saved activity files', err));
    eventSource.on(event_types.CHAT_CHANGED, () => {
        // A new chat has other people in it: the window closes and the partner pick starts over.
        partnerName = '';
        fromMap = false;
        stopMusic();
        if (win?.isOpen()) win.close();
        renderActivitiesButton();
    });
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => { renderActivitiesButton(); maybeBeaten(); if (activitySettings().missionOrders) import('./games/mission-ui.js').then(m => m.maybeOrders()).catch(() => {}); });
});
