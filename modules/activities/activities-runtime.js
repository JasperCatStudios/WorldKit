import { cardNamed, finder, followNames, keyedCards, keyOf, resolveCanonicalName } from '../../src/who.js';
import { getCurrentPersonaKey } from '../../src/status-logic.js';
import { withTime } from '../../src/result-injection.js';
import { getContext } from '../../../../../extensions.js';
import { getSettings, saveSettings } from '../../src/settings.js';
import { term } from '../../src/activity-terms.js';
import { queueResult, replaceResult, armResult, resultStatus, clearResult } from '../../src/result-runtime.js';
import { requestOnConnection } from '../../src/connections.js';
import { contextBlocks } from '../../src/context-blocks.js';
import { cognitionForVoice, voiceSkips } from '../../src/cognition-voice.js';
import { DIALOGUE_RULE, dialogueOnly, speakLine } from '../../src/spoken-line.js';
import { hasVoiceFor } from '../../src/tts.js';
import { addRecord, rivalryBlock } from '../../src/rivalry.js';
import { dbItemNamed, toInventoryItem } from '../../src/item-database.js';
import { canExamine } from '../../src/activity-terms.js';
import { giveItemFor, takeItemFor, getInventory, databaseItems, inventorySettings, isLockedName } from '../../src/inventory.js';
import { vitalsStore, vitalsSettings, getVitals, setVitalFor } from '../../src/vitals.js';
import { energyCostOf, canAfford, afterSpend, spentText } from '../../src/activity-energy-core.js';
import { restoreValue, hungerAfter, hungerText } from '../../src/activity-hunger-core.js';
import { ladderOf, rungIndex } from '../../src/combat-roles.js';
import { rankTier } from '../../src/craft/craft-core.js';
import { findPerson as findVitalsPerson } from '../../src/vitals-core.js';
import { normalizeKnownStore, mergeKnown, teaPool, snackPool } from '../../src/activity-tea-core.js';
import { kitAssetUrl } from '../../src/kit-store.js';
import { matchPref } from '../../src/likes-core.js';
import { assetCandidates, entryFor } from '../../src/activity-assets.js';
import { ASSET_MANIFEST } from '../../src/activity-assets-manifest.js';
import { recordTalk } from '../../src/talk-store.js';
import { newTalkId } from '../../src/talk-log.js';
import { combatPrefs, activeCombatType, isMarkedPersona, isCombatDisabled } from '../../src/combat-access.js';
import { getTypeData, hasTypeData } from '../../src/combat-store.js';
import { playerRecord } from '../../src/ui-starter-sheet.js';
import { calendarAdd, calendarDays } from '../../src/calendar-link.js';
import { addXp, setRank, setStat, visibleProfs } from '../../src/combat-edit.js';
import { levelUpReport } from '../../src/combat-level.js';
import { levelingSettings } from '../../src/leveling.js';
import { likesPromptText } from '../../src/likes-core.js';
import { playSound, playLoop, stopLoop, stopLoops, setLoopVolume, loadSoundMap, loadMapAt } from '../../src/sound-runtime.js';
import { betterGrade } from '../../src/mission-core.js';
import { sceneClock } from '../shim.js';
import {
    normalizeActivitySettings, presetFor,
} from '../../src/activity-config-core.js';
import {
    normalizeActivityStore, dayKey, examAttemptsToday, noteExamAttempt, normalizeDiscoveries, normalizeJournal, normalizeMissionLog, normalizeTrophies, normalizeMissionDead,
} from '../../src/activity-store-core.js';
import { groupInstruction, parseGroupReply } from '../../src/group-talk.js';
import { profileText } from '../../src/profile-text.js';
import { buildGroupRequest, buildTalkRequest, cannedLine, talkDecision, cooldownOk, hasBuiltIn } from '../../src/activity-talk-core.js';
import { activityRecord, activityTalkEntry, activityReport, timeWords } from '../../src/activity-record.js';
import { recordActivity } from '../../src/cognition.js';
import { chatDeaths, deathsOn, noteDeaths, noteReturn } from '../../src/cognition-deaths.js';
import {
    applyProfXp, unlocksFor, applyUnlocks, progressLine, recordPlay, noteCooked, xpToRung,
} from '../../src/activity-progress-core.js';
import { describeState } from '../../src/activity-memory-core.js';
import { normalizeBests, noteBest } from '../../src/activity-drill-moves-core.js';
import { noteFound } from '../../src/craft/discovery-core.js';
import { noteCatches } from '../../src/activity-fishing-core.js';
import { BUILT_IN_PRESETS } from '../../src/activity-presets.js';
import { makeBoard, abilityOf, highScoreKey, boardId, passedText, pickChallenger } from '../../src/activity-board-core.js';
import { runnerOf, trainStat } from '../../src/activity-stat-core.js';
import { touchStreak, streakView, streakBonus, boostXp, runText, totalText } from '../../src/activity-streak-core.js';

/**
 * Activities, the SillyTavern side (fork): settings, the chat's activity record, who can be a partner,
 * the partner's talk, and what a finished activity writes (history, XP, items, Cognition, story report). The rules are in
 * the src/activity-*-core.js files; this file only connects them to SillyTavern.
 */

const STORE_KEY = 'sillynpc_activities';
const KNOWN_KEY = 'sillynpc_tea_known';


export const userName = () => String(getContext()?.name1 || 'Player');

/** The saved settings, repaired in place so the object a screen holds is the saved one. */
export function activitySettings() {
    const root = getSettings();
    if (!root.activities || typeof root.activities !== 'object' || Array.isArray(root.activities)) root.activities = {};
    Object.assign(root.activities, normalizeActivitySettings(root.activities));
    return root.activities;
}

export function saveActivitySettings() {
    activitySettings();
    saveSettings();
}

/** The preset in force: the one picked, else the one for the active combat type, else Generic. */
export function activePreset() {
    const s = activitySettings();
    let typeId = '';
    try { typeId = combatPrefs().activeType || ''; } catch { /* combat not set up */ }
    return presetFor({ presetId: s.presetId, typeId, builtIns: BUILT_IN_PRESETS, userPresets: s.presets });
}

/** Which world the games dress themselves for: the active combat type's id ('fe', 'bleach', 'bc', 'aot' or somebody's own), or ''. */
export function worldId() {
    try { return activeCombatType()?.id || ''; } catch { return ''; }
}

/** Streaks, tastes and leaderboards are kept by name: they follow the card when it, its faction or a namesake changes that name. */
function followPeople(store, meta) {
    const low = (n) => String(n).trim().toLowerCase();
    const rename = (o, from, to) => {
        const had = o && Object.keys(o).find(k => low(k) === low(from));
        if (!had) return;
        const spelled = had === low(had) && had !== from ? low(to) : to;
        if (o[spelled] === undefined) o[spelled] = o[had];
        delete o[had];
    };
    const places = () => [...Object.values(store.streaks).map(s => s.with), ...Object.values(store.boards).map(b => b.beaten), meta[KNOWN_KEY]].filter(Boolean);
    const names = new Map();
    for (const o of places()) for (const n of Object.keys(o)) if (!names.has(low(n)) || n !== low(n)) names.set(low(n), n);
    if (!names.size && !store.who.length) return;
    const changed = followNames(store.who, [...names.values()], {
        copy: (name) => {
            const was = places().map(o => { const k = Object.keys(o).find(x => low(x) === low(name)); return k ? { [k]: o[k] } : null; });
            meta.worldkit_before_ids = [...(meta.worldkit_before_ids || []), { store: 'activities', at: Date.now(), record: structuredClone({ name, was }) }].slice(-60);
        },
        move: (from, to) => { for (const o of places()) rename(o, from, to); },
    });
    if (changed) saveStore();
}

/** This chat's activity record (streaks, garden, exam attempts), or null with no chat open. */
export function activityStore() {
    const ctx = getContext();
    const meta = ctx?.chatMetadata;
    if (!meta || !ctx.chatId) return null;
    const store = meta[STORE_KEY] = normalizeActivityStore(meta[STORE_KEY]);
    followPeople(store, meta);
    return store;
}

export const saveStore = () => getContext()?.saveMetadataDebounced?.();

/**
 * Who can be the partner: every Worldkit character except who you are playing, cards with the persona box ticked and the ones switched off for combat,
 * and the chat's current character if it is not one of them.
 * @returns {{ name: string, id: string, avatar: string }[]}
 */
export function partnerList() {
    const me = userName().toLowerCase();
    const out = [];
    const f = finder();
    // Somebody with the player's name is the player, unless one of the cards is marked as theirs: then the others are other people.
    for (const c of f.all) {
        if (isMarkedPersona(c) || isCombatDisabled(c) || c === f.own) continue;
        if (!f.own && String(c.name).trim().toLowerCase() === me) continue;
        out.push({ name: f.keyOf(c), id: c.id, avatar: c.imageUrl || '' });
    }
    const current = resolveCanonicalName(String(getContext()?.name2 || '').trim());
    if (current && !out.some(p => p.name.toLowerCase() === current.toLowerCase()) && current.toLowerCase() !== me) {
        out.unshift({ name: current, id: current, avatar: '' });
    }
    return out;
}

/** The card for a name, or null. */
export const cardOf = (name) => cardNamed(name);

/** The proficiencies the active combat type has, narrowed to the ones the preset's Study names. */
export function studySubjects(preset) {
    const type = activeCombatType();
    if (!type) return [];
    const want = new Set(preset?.study?.profs || []);
    // A preset that names none (the generic one) lets Study train any proficiency of the active combat type.
    return (type.proficiencies || []).filter(p => !want.size || want.has(p.id)).map(p => ({ id: p.id, label: p.label }));
}

/** Every proficiency of the active combat type, as { id, label } (empty with no combat type). */
export function allSubjects() {
    const type = activeCombatType();
    return type ? (type.proficiencies || []).map(p => ({ id: p.id, label: p.label })) : [];
}

/** The proficiencies of the active combat type that are in this list of ids, as { id, label }. */
export function subjectsOf(ids) {
    const type = activeCombatType();
    if (!type) return [];
    const want = new Set(ids || []);
    return (type.proficiencies || []).filter(p => want.has(p.id)).map(p => ({ id: p.id, label: p.label }));
}

let warnedNoVoice = false;

/**
 * Reads the player's own line aloud in their voice, when voices and auto-speak are on. If their character has no voice
 * (and no default voice is set), it says so once instead of staying silent without a reason.
 */
export function speakAsPlayer(text) {
    try {
        const s = getSettings();
        if (!s.ttsEnabled || s.ttsSpeakModules === false || !text) return;
        const me = userName();
        if (hasVoiceFor(me)) { speakLine(me, text, { save: false }); return; }
        if (!warnedNoVoice) {
            warnedNoVoice = true;
            toastr.info(`${me} has no voice yet, so your lines are not read aloud. Pick one on their Worldkit page, or set a default voice.`, 'Worldkit');
        }
    } catch { /* speech is optional */ }
}

/** Today's day key: the story's date when the chat has one, else the device's. */
export function currentDay() {
    return dayKey(sceneClock(undefined, 'activities')?.dateText || '');
}

/** Whether energy costs apply: the Vitals Tracker is on and tracks energy, and the Activities setting is on. */
export function energyActive() {
    try {
        const v = vitalsSettings();
        return Boolean(v.enabled && v.track?.energy !== false && activitySettings().vitalsOn);
    } catch { return false; }
}

/** The player's energy in this chat (0 to 100), or null when it is not known yet. */
/**
 * The player's (or, with `who`, a character's) tier (0 novice to 4 master) in a crafting skill, from its rank on the active combat type's ladder. 0 when there is no
 * combat type, no such skill, or the player has no combat sheet yet.
 */
export function craftTier(profId, who = '') {
    try {
        const type = activeCombatType();
        const prof = type && profId ? (type.proficiencies || []).find(p => p.id === profId) : null;
        const record = prof ? (who ? cardOf(who) : playerRecord()) : null;
        if (!prof || !record || !hasTypeData(record, type.dataKey)) return 0;
        const ladder = ladderOf(type, prof.ladder);
        const rank = getTypeData(record, type.dataKey)?.profs?.[profId]?.rank;
        return rankTier(rank == null ? -1 : rungIndex(ladder, rank), (ladder?.rungs || []).length);
    } catch { return 0; }
}

/** The player's combat sheet for the world, or null with no world or no sheet. */
export function playerSheet() {
    const type = activeCombatType();
    const record = playerRecord();
    return type && record && hasTypeData(record, type.dataKey) ? getTypeData(record, type.dataKey) : null;
}
/** The player's card for the drills, with what is written about them: their linked lorebook entry and their persona's description. */
export function playerCard() {
    const record = playerRecord();
    let persona = '';
    try { persona = String(getContext()?.substituteParams?.('{{persona}}') || '').replace('{{persona}}', ''); } catch { /* told by the card alone */ }
    return { ...(record || { name: userName() }), about: [record ? profileText(record) : '', persona].filter(Boolean).join('\n') };
}
/** The skills the player has: the ones of their people, and whatever else they hold. All of the world's without a sheet. */
export function ownSubjects() {
    const sheet = playerSheet();
    return sheet ? visibleProfs(activeCombatType(), sheet).map(p => ({ id: p.id, label: p.label })) : allSubjects();
}

/** What somebody's combat sheet brings to a run (the player's, or with `who` a character's); see runnerOf. `skill` is a skill's id. */
export function runnerFor(skill, who = '') {
    const type = activeCombatType();
    const record = who ? cardOf(who) : playerRecord();
    return runnerOf(type, type && record && hasTypeData(record, type.dataKey) ? getTypeData(record, type.dataKey) : null, craftTier(skill, who));
}

/** The one of these skills somebody is best at (the first when none is trained), as { id, label }, or null when the world has none of them. */
export function bestSkillOf(ids, who = '') {
    const own = (ids || []).map(id => allSubjects().find(p => p.id === id)).filter(Boolean);
    const at = (p) => { const k = skillStanding(p.id, who); return k ? k.rankIndex + k.xp / 1e6 : -1; };
    return own.reduce((best, p) => (at(p) > at(best) ? p : best), own[0]) || null;
}

/**
 * Where a skill stands for the player (or someone else): its ladder and the position of the current rank (-1 for none), or null
 * when there is no skill, ladder or combat sheet. For the exam, which is always for the next rank.
 */
export function skillStanding(profId, who = '') {
    try {
        const type = activeCombatType();
        const prof = type && profId ? (type.proficiencies || []).find(p => p.id === profId) : null;
        const record = prof ? (who ? cardOf(who) : playerRecord()) : null;
        if (!prof || !record || !hasTypeData(record, type.dataKey)) return null;
        const ladder = ladderOf(type, prof.ladder);
        if (!ladder?.rungs?.length) return null;
        const rank = getTypeData(record, type.dataKey)?.profs?.[profId]?.rank;
        const index = rank == null ? -1 : rungIndex(ladder, rank);
        const xp = Math.max(0, Number(getTypeData(record, type.dataKey)?.profs?.[profId]?.xp) || 0);
        return { label: prof.label, rungs: [...ladder.rungs], rankIndex: index, xp, needXp: xpToRung(index + 1) };
    } catch { return null; }
}

/** Whether this partner may examine in this skill, by the preset's rule (any partner, a tag, or a rank in the skill). */
export function mayExamine(preset, partnerName, profId, minRank = 0) {
    if (activitySettings().debugMode) return true;
    const card = cardOf(partnerName);
    const standing = skillStanding(profId, partnerName);
    return canExamine(preset, { tags: card?.tags, rank: standing ? standing.rankIndex : -1 }, { minRank });
}

/** How many exam attempts this skill has had today, and a way to count one (kept in the chat). */
export function examAttemptsNow(profId) {
    return examAttemptsToday(activityStore(), profId, currentDay());
}
export function countExamAttempt(profId) {
    const store = activityStore();
    if (!store) return;
    store.exams = noteExamAttempt(store, profId, currentDay()).exams;
    saveStore();
}

/** The inventory item for a credential, from the item database when it is there (its note and kind), else a plain one. */
export function credentialItem(name) {
    try {
        const db = dbItemNamed(databaseItems(), name);
        if (db) return toInventoryItem(db, 1);
    } catch { /* no database yet */ }
    return { name, qty: 1, kind: 'Consumable', note: '' };
}

/** Whether eating restores hunger: the Vitals Tracker is on and tracks hunger, and the Activities setting is on. */
export function hungerActive() {
    try {
        const v = vitalsSettings();
        return Boolean(v.enabled && v.track?.hunger !== false && activitySettings().vitalsOn);
    } catch { return false; }
}

export function playerEnergy() {
    try {
        const p = getVitals(userName());
        const e = Number(p?.energy);
        return p && Number.isFinite(e) ? e : null;
    } catch { return null; }
}

/**
 * What an activity costs and whether the player can pay it now. Without the Vitals Tracker nothing costs anything and nothing is
 * blocked; an energy that is not known yet never blocks.
 * @returns {{ active: boolean, cost: number, energy: number|null, ok: boolean }}
 */
export function energyStatus(activity) {
    if (activitySettings().debugMode) return { active: false, cost: 0, energy: null, ok: true };
    const active = energyActive();
    const cost = active ? energyCostOf(activity, activitySettings()) : 0;
    const energy = active ? playerEnergy() : null;
    return { active, cost, energy, ok: !active || canAfford(energy, cost) };
}

/** The activity kinds that train a skill and so earn the streak bonus. */
const TRAINING_KINDS = ['memory', 'mastermind', 'drill', 'flight', 'archery', 'rhythm', 'chain', 'dodge', 'quest'];

/**
 * What the screens show about an activity's streak: the days in a row (overall and with this partner), how many times in all,
 * and for a skill-training activity the bonus the next play earns.
 * @returns {{ run: number, withRun: number, total: number, withTotal: number, doneToday: boolean, trains: boolean, bonus: number, text: string, withText: string }}
 */
export function activityStreakInfo(activity, partner) {
    const store = activityStore();
    const v = streakView(store?.streaks, activity.id, partner, currentDay());
    const trains = TRAINING_KINDS.includes(activity.kind);
    // Today's play extends the run by one when it was not done yet today.
    const next = v.doneToday ? v.run : v.run + 1;
    const bonus = trains ? streakBonus(next) : 0;
    return {
        run: v.run, withRun: v.withRun, total: v.total, withTotal: v.withTotal, doneToday: v.doneToday, trains, bonus,
        text: [runText(v.run), totalText(v.total)].filter(Boolean).join(' · '),
        withText: [runText(v.withRun), totalText(v.withTotal)].filter(Boolean).join(' · '),
    };
}

/** The sound map the activities use: the one typed in the Activities pane, else the world preset's, else the Content Kit's activity sounds. */
export function activeSoundMap() {
    return activitySettings().soundMapUrl || activePreset().soundMap || kitAssetUrl('sounds/activities/map.json');
}

/**
 * Starts the music loop (tea time) when music is on. It must follow a tap, because browsers refuse sound otherwise, so it is
 * called from the button that starts the activity. A map without the tag, or no map, is silent.
 */
export function startMusic(tag) {
    const s = activitySettings();
    if (!s.musicOn || !tag) return;
    Promise.resolve(playLoop(tag, { volume: s.musicVolume, mapUrl: activeSoundMap() })).catch(() => { });
}

/** Fades the music out. Safe to call when nothing plays. */
export function stopMusic() {
    try { stopLoops(); } catch { /* sound is optional */ }
}

/** Applies the music volume setting to music that is already playing. */
export function refreshMusicVolume(tag) {
    try { if (tag) setLoopVolume(tag, activitySettings().musicVolume); } catch { /* sound is optional */ }
}

/** Reads the sound map ahead of time, so the music can start at once from the tap that opens the activity. */
export function preloadSounds() {
    try {
        Promise.resolve(loadSoundMap()).catch(() => { });
        Promise.resolve(loadMapAt(activeSoundMap())).catch(() => { });
    } catch { /* sound is optional */ }
}

/** Plays a sound by id: from the main map, the activity sounds, or the Content Kit's effects library. A missing map or tag is silent. */
export function sfx(name) {
    try {
        Promise.resolve(playSound(name, { mapUrl: activeSoundMap() }))
            .then(played => played || String(name).startsWith('activity_') || playSound(name, { mapUrl: kitAssetUrl('sounds/effects/map.json') })).catch(() => { });
    } catch { /* sound is optional */ }
}

let looping = '';
/** Keeps one looping effect going (a reel, a sizzle, a stir), or stops it with ''. Not music, so the music switch does not matter. */
export function loopSfx(name) {
    if (name === looping) return;
    try {
        if (looping) stopLoop(looping, { fadeMs: 150 });
        if (name) Promise.resolve(playLoop(name, { mapUrl: activeSoundMap() })).catch(() => { });
    } catch { /* sound is optional */ }
    looping = name;
}

/* ------------------------------------------------------------------ talk */

let lastAskAt = 0;
let lastSpokeAt = 0;

/** What the settings say about one beat right now: 'model', 'canned' or 'skip' (see talkDecision). */
function decide(beat) {
    const s = activitySettings();
    return talkDecision({
        beat, talkOn: s.talkOn, showTalk: s.showTalk, cannedLines: s.cannedLines, cooldownSec: s.talkCooldownSec, lastAskAt, now: Date.now(),
    });
}

/** Whether the partner would say anything for this beat right now (so a screen can skip the "..." and the wait). */
export function talkAllowed(beat) {
    return decide(beat) !== 'skip';
}

/**
 * What the people talking remember and know, from Cognition ('' when that is off). `shown`: how many of the story's last messages the
 * request carries. Enemies and other names Cognition does not know are left out by it.
 */
export function activityCognition(names, talkSoFar = [], playerText = '', shown = activitySettings().contextMessages) {
    const said = talkSoFar.slice(-6).map(l => `${l.who}: ${l.text}`).concat(playerText ? `${userName()}: ${playerText}` : []).join('\n');
    return cognitionForVoice('activities', { voices: names, said, shown });
}

/**
 * One line from the partner. Never throws. Returns { text, canned }; text is '' when nothing is to be said (a beat held back by the
 * cooldown, the table talk switched off, or a moment with no model to voice it).
 * With the partner's talk off, or after a failed request, a beat falls back to a built-in line if that setting allows it.
 * `event` (for the 'moment' beat) says what just happened.
 */
export async function askPartner({ partner, label, beat, stateText = '', playerText = '', talkSoFar = [], outcome = '', event = '' }) {
    const s = activitySettings();
    const mode = decide(beat);
    const none = { text: '', canned: false };
    const canned = () => (s.cannedLines && hasBuiltIn(beat) ? { text: cannedLine(beat, outcome), canned: true } : none);
    if (mode === 'skip') return none;
    if (mode === 'canned') { lastAskAt = Date.now(); return canned(); }
    lastAskAt = Date.now();
    try {
        const ctx = getContext();
        const chat = (ctx?.chat || []).filter(m => !m.is_system).slice(-Math.max(0, s.contextMessages));
        const story = chat.map(m => `${m.name}: ${m.mes}`).join('\n\n');
        const card = cardOf(partner);
        const req = buildTalkRequest({
            partner, user: userName(), activity: label.toLowerCase(), beat, stateText, playerText, talkSoFar, event,
            words: { cursedTile: term(activePreset(), 'cursedTile') },
            story, blocks: contextBlocks('activities', { skip: voiceSkips('activities') }), cognition: await activityCognition([partner], talkSoFar, playerText), rivalry: rivalryBlock(partner, userName()),
            likes: card ? likesPromptText(card.prefs) : '', rule: DIALOGUE_RULE,
        });
        const raw = await requestOnConnection('activitiesProfileId', req.system, req.user, s.talkTokens);
        const line = dialogueOnly(raw, partner);
        if (!line) return canned();
        // Spoken aloud only when enough time has passed since the last spoken line, so quick moments do not talk over each other.
        if (cooldownOk(lastSpokeAt, Date.now(), s.speakCooldownSec)) { speakLine(partner, line, { save: false }); lastSpokeAt = Date.now(); }
        return { text: line, canned: false };
    } catch (err) {
        console.warn('[Worldkit] activity talk failed', err);
        return canned();
    }
}

/**
 * Several people answering at once, in one request. Never throws. Returns [{ who, text }], empty when nobody says anything.
 * `enemies` ({ name, note }) are those of the names who are not friends; `others` is everybody who must not be spoken for.
 */
export async function askGroup({ names, enemies = [], others = [], label, stateText = '', playerText, talkSoFar = [] }) {
    const s = activitySettings();
    if (decide('chat') !== 'model') return [];
    lastAskAt = Date.now();
    try {
        const me = userName();
        const chat = (getContext()?.chat || []).filter(m => !m.is_system).slice(-Math.max(0, s.contextMessages));
        const req = buildGroupRequest({
            names, user: me, activity: label.toLowerCase(), enemies, stateText, playerText, talkSoFar,
            people: names.filter(n => !enemies.some(e => e.name === n)).map(n => { const card = cardOf(n); return { name: n, about: card ? String(profileText(card) || '') : '' }; }),
            story: chat.map(m => `${m.name}: ${m.mes}`).join('\n\n'), blocks: contextBlocks('activities', { skip: voiceSkips('activities') }), rule: DIALOGUE_RULE,
            cognition: await activityCognition(names, talkSoFar, playerText), how: groupInstruction(names, me),
        });
        const raw = await requestOnConnection('activitiesProfileId', req.system, req.user, Math.max(Number(s.talkTokens) || 0, Math.min(700, 110 * names.length)));
        const out = parseGroupReply(raw, names, { also: [me, 'You', ...others].filter(n => !names.includes(n)) }).map(l => ({ who: l.who, text: dialogueOnly(l.text, l.who) })).filter(l => l.text);
        for (const l of out) if (!enemies.some(e => e.name === l.who)) speakLine(l.who, l.text, { save: false });
        if (out.length) lastSpokeAt = Date.now();
        return out;
    } catch (err) {
        console.warn('[Worldkit] group talk failed', err);
        return [];
    }
}

/* ------------------------------------------------------------------ settling */

/** The dangerous characters for a prompt block, as the other modules clean them. */
const safe = (text) => String(text).replace(/\|/g, '/').replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }');

/**
 * Writes what any finished activity leaves behind: the history records, the partner's Cognition memory, XP and
 * ranks, play tally, an item, and the story report. Never throws; returns the lines to show on the result panel.
 *
 * rewards: { grade, profXp?, partnerProfXp?, levelXp?, knowledge?, item?: { name, qty, kind, note } }
 * @param {{ activityId: string, label: string, partner: string, subject?: string, summary: string, rewards: object, lines: {who:string,text:string}[], extra?: string[] }} a
 * @returns {string[]}
 */
/** A birthday makes the experience half as much again, for both. */
const birthdayRewards = (r) => {
    const out = { ...r };
    for (const k of ['profXp', 'levelXp', 'partnerProfXp', 'partnerLevelXp']) if (out[k] > 0) out[k] = Math.ceil(out[k] * 1.5);
    return out;
};
/** The activity by id: the preset's, else a registered one (its own energy cost and minutes count too). */
function activityById(id) {
    const own = (activePreset().activities || []).find(a => a.id === id);
    if (own) return own;
    try { return globalThis.window?.WorldkitActivities?.list?.().find(a => a.id === id) || null; } catch { return null; }
}

export function settleActivity({ activityId, label, partner, subject = '', summary, rewards, lines, extra: extraReport = [], winners = [], partners = [], lost = [], onReport = null, took = null }) {
    const s = activitySettings();
    const user = userName();
    const shown = [];
    const extra = [...extraReport];
    const grade = rewards.grade === 'failed' ? 'poor' : rewards.grade;
    // An empty partner means the activity was played alone.
    const alone = !String(partner || '').trim();
    // Most activities are for two. A mission names everybody who came (partners), the first of them as the partner.
    const company = alone ? [] : [...new Set([partner, ...partners])];
    // Whoever died on the way (lost, by name) is in the records and the story, and takes nothing home.
    const living = company.filter(n => !lost.includes(n));
    try {
        const id = newTalkId();
        const at = Date.now();
        const date = sceneClock(undefined, 'activities')?.dateText || '';
        // The calendar, when it is linked: a birthday counts more, and the day is part of the report.
        const today = calendarDays('activities')?.today || [];
        const birthdays = living.filter(n => today.some(x => x.kind === 'birthday' && x.personId === cardOf(n)?.id));
        if (birthdays.length) {
            rewards = birthdayRewards(rewards);
            extra.push(`It is ${birthdays.join("'s and ")}'s birthday today, and this meant more than on any other day.`);
            shown.push(`${birthdays.join(' and ')}: a birthday, so it counts more.`);
        }
        const fair = today.find(x => x.kind === 'festival');
        if (fair) extra.push(`It was the day of ${fair.name}.`);
        // Played alone there is nobody to record a game against and no talk to keep.
        if (!alone) {
            try { addRecord(activityRecord({ id, label, user, partners: company, at, summary, winners })); } catch (err) { console.warn('[Worldkit] could not record the activity', err); }
            recordTalk('activities', activityTalkEntry({ id, at, label, activity: activityId, outcome: grade, user, partners: company, date, lines, result: summary }));
            // Cognition: the partner's memory of it and a moment toward you, once per partner per in-story day.
            for (const name of living) {
                const kept = recordActivity({ partner: name, label: birthdays.includes(name) ? `${label} on their birthday` : label, grade, date, day: dayKey(date), lines });
                if (kept) shown.push(kept);
            }
        }

        // The streak: today counts, and a skill-training activity pays a bonus for the days in a row.
        let streakRun = 0;
        const streakStore = activityStore();
        if (streakStore) {
            const touched = touchStreak(streakStore.streaks, activityId, partner, dayKey(date));
            streakStore.streaks = touched.streaks;
            streakRun = touched.run;
            saveStore();
            if (touched.newDay && touched.run > 1) shown.push(`${runText(touched.run)} for ${label}.`);
        }
        const trains = Boolean(subject) && (rewards.profXp || 0) > 0;
        const profXp = trains ? boostXp(rewards.profXp, streakRun) : (rewards.profXp || 0);

        const type = activeCombatType();
        const mine = playerRecord();
        if (s.xpOn && type && (rewards.profXp || rewards.levelXp)) {
            const ups = [];
            const rose = [];   // who went up a rank or a level: on the result as well as in the story
            let gained = 0;
            const credit = (record, name, profXp, levelXp) => {
                if (!record || !hasTypeData(record, type.dataKey)) return;
                const rankUps = [];
                if (subject && profXp > 0) {
                    const res = applyProfXp(record, type, subject, profXp);
                    if (res.ok) rankUps.push(...res.rankUps);
                }
                const learned = rankUps.length ? applyUnlocks(record, type, unlocksFor(getTypeData(record, type.dataKey), type)).added : [];
                const line = progressLine({ name, type, rankUps, learned });
                if (line) { extra.push(line); rose.push(name === user ? progressLine({ name: 'You', type, rankUps, learned }) : line); }
                if (levelXp > 0) {
                    const out = addXp(record, type, levelXp, Date.now(), levelingSettings());
                    if (record === mine) gained = out.gained || 0;
                    if (out.levelsGained) { ups.push({ name, from: out.level - out.levelsGained, level: out.level }); rose.push(`${name === user ? 'You' : name} reached level ${out.level}!`); }
                }
            };
            credit(mine, user, profXp, rewards.levelXp || 0);
            for (const name of living) credit(cardOf(name), name, name === partner ? rewards.partnerProfXp || 0 : 0, rewards.partnerLevelXp || 0);
            if (ups.length) {
                const report = safe(levelUpReport(ups));
                if (report) queueResult('levelup', report, { append: true });
            }
            if (!mine || !hasTypeData(mine, type.dataKey)) shown.push('You have no combat sheet, so no XP was kept.');
            else {
                if (trains && streakBonus(streakRun) > 0) shown.push(`Streak bonus: +${streakBonus(streakRun)}% skill XP.`);
                if (subject && profXp) shown.push(`+${profXp} XP in ${(type.proficiencies || []).find(p => p.id === subject)?.label || 'your subject'}${gained ? `, +${gained} level XP` : ''}`);
                else if (gained) shown.push(`+${gained} XP`);
            }
            shown.push(...rose);
        }
        // A good run trains the stat it used: a point at a time, at most once a day for each person.
        if (rewards.trainStat && s.statTraining && s.xpOn && type) {
            const stat = (type.stats || []).find(x => x.id === rewards.trainStat.stat);
            const train = (record, name) => {
                if (!stat || !record || !hasTypeData(record, type.dataKey)) return;
                const had = getTypeData(record, type.dataKey)?.stats?.[stat.id];
                const value = had === undefined || had === null || had === '' || !Number.isFinite(Number(had)) ? Number(stat.default) || 0 : Number(had);
                const kept = record.statTraining?.[type.dataKey] || {};
                const out = trainStat(kept[stat.id], stat, value, rewards.trainStat.points, currentDay());
                if (out.full) return;
                record.statTraining = { ...(record.statTraining || {}), [type.dataKey]: { ...kept, [stat.id]: out.held } };
                const whose = name === user ? 'Your' : `${name}'s`;
                if (out.to > out.from && setStat(record, type, stat.id, out.to).ok) {
                    shown.push(`${whose} ${stat.label} rose from ${out.from} to ${out.to}!`);
                    extra.push(`${name}'s ${stat.label} has improved with training.`);
                } else shown.push(out.held.points >= out.need ? `${whose} ${stat.label} training is full for today: play on another day to raise it.` : `${whose} ${stat.label} training: ${out.held.points} of ${out.need}.`);
            };
            try { train(mine, user); if (rewards.trainStat.partner && !alone) train(cardOf(partner), partner); } catch (err) { console.warn('[Worldkit] could not train the stat', err); }
        }
        // A passed exam raises the skill by one rank (the credential itself comes through rewards.items below).
        if (rewards.promote?.prof && mine && type && hasTypeData(mine, type.dataKey)) {
            try {
                const prof = (type.proficiencies || []).find(p => p.id === rewards.promote.prof);
                const ladder = prof ? ladderOf(type, prof.ladder) : null;
                const held = getTypeData(mine, type.dataKey)?.profs?.[prof?.id]?.rank;
                const next = ladder?.rungs?.[(held == null ? -1 : rungIndex(ladder, held)) + 1];
                if (next && setRank(mine, type, prof.id, next).ok) shown.push(`${prof.label} rose to rank ${next}.`);
            } catch (err) { console.warn('[Worldkit] could not raise the rank', err); }
        }
        if (mine) mine.actStats = recordPlay(mine.actStats, activityId, grade, rewards.knowledge || 0);
        if (mine && rewards.recipeId) mine.actStats = noteCooked(mine.actStats, activityId, rewards.recipeId);
        if (mine && rewards.knowledge > 0) shown.push(`+${rewards.knowledge} ${term(activePreset(), 'knowledge').toLowerCase()}`);

        if (s.itemsOn) {
            // What was used up (the ingredients of a dish) goes first, then what the activity made.
            for (const used of rewards.consume || []) {
                try { takeItemFor(user, used.name, used.qty); } catch (err) { console.warn('[Worldkit] could not take an ingredient', err); }
            }
            const made = [...(rewards.items || []), ...(rewards.item ? [rewards.item] : [])];
            for (const it of made) {
                try {
                    giveItemFor(user, it, { award: true });
                    shown.push(`You received ${it.qty > 1 ? `${it.qty} x ` : ''}${it.name}${it.note ? ` (${it.note})` : ''}.`);
                    extra.push(`${user} came away with ${it.qty > 1 ? `${it.qty} ` : ''}${it.name}${it.note ? ` (${it.note.replace(/[.\s]+$/, '')})` : ''}.`);
                } catch (err) { console.warn('[Worldkit] could not give the item', err); }
            }
        }

        // The energy it cost (only while the Vitals Tracker is on and tracks energy).
        if (energyActive() && !s.debugMode) {
            const act = activityById(activityId);
            const cost = energyCostOf(act, s);
            const before = playerEnergy();
            if (cost > 0 && before !== null) {
                const after = afterSpend(before, cost);
                setVitalFor(user, 'energy', after);
                shown.push(spentText(before, after));
            }
            // The partner spends the same amount, when they have a vitals record (nobody is added to the tracker for this).
            for (const name of cost > 0 ? living : []) {
                try {
                    const theirEnergy = Number(getVitals(name)?.energy);
                    if (getVitals(name) && Number.isFinite(theirEnergy)) {
                        const left = afterSpend(theirEnergy, cost);
                        setVitalFor(name, 'energy', left);
                        shown.push(`${name}: ${spentText(theirEnergy, left).toLowerCase()}`);
                    }
                } catch { /* the partner's vitals are optional */ }
            }
        }

        // Hunger from eating (a shared meal): the player and the partner both eat, while the Vitals Tracker tracks hunger.
        const eat = restoreValue(rewards.restore?.hunger);
        if (eat && hungerActive()) {
            try {
                const mine = getVitals(user);
                const before = Number(mine?.hunger);
                if (mine && Number.isFinite(before)) {
                    const after = hungerAfter(before, eat);
                    setVitalFor(user, 'hunger', after);
                    shown.push(hungerText(before, after));
                }
                if (!alone) {
                    const theirs = getVitals(partner);
                    const theirBefore = Number(theirs?.hunger);
                    if (theirs && Number.isFinite(theirBefore)) {
                        const left = hungerAfter(theirBefore, eat);
                        setVitalFor(partner, 'hunger', left);
                        shown.push(`${partner}: ${hungerText(theirBefore, left).toLowerCase()}`);
                    }
                }
            } catch (err) { console.warn('[Worldkit] could not update hunger', err); }
        }

        const act = activityById(activityId);
        const minutes = took !== null ? took : Number.isFinite(Number(act?.minutes)) ? act.minutes : s.activityMinutes;
        // The story's clock moves by what the activity says it took, once; the real time it was played is not added on top.
        const counted = calendarAdd('activities', minutes);
        if (counted) extra.push('The story time already counts this activity.');
        // Added to a report that has not gone yet: two activities before one story reply both reach it.
        const report = safe(activityReport({ label, user, partners: company, grade, extra, minutes, lost, told: took !== null }));
        // Kept per report, so a mission's length changed afterwards corrects only what this report added.
        if (counted) countedFor.set(report, minutes);
        queueResult('activities', report, { append: true });
        if (onReport) onReport(report); else lastReport = report;
        saveSettings();
    } catch (err) {
        console.warn('[Worldkit] could not settle the activity', err);
    }
    return shown;
}

/** The story minutes the calendar added for each report, so a later change of length adds only the difference. */
const countedFor = new Map();
let lastReport = '';
/** The report of the activity that was just settled, once: for the Send to story button under its result. */
export function takeReport() { const r = lastReport; lastReport = ''; return r; }

/** Study: the rune memory game's settle step. */
export function settleStudy({ partner, label, subject, game, rewards, lines, activityId = 'study', summary = '', winners = [] }) {
    return settleActivity({
        activityId, label, partner, subject, lines, winners,
        summary: summary || `${label}${partner ? ` with ${partner}` : ' alone'}: ${describeState(game, { cursedTile: term(activePreset(), 'cursedTile') })}.`,
        rewards,
    });
}

/* ------------------------------------------------------------------ tea: what is known, the tea list, what can be brought */

/** What this chat has learned about each guest's tastes: { guest: [{ cat, value, side }] }. */
export function teaKnown() {
    const ctx = getContext();
    const meta = ctx?.chatMetadata;
    if (!meta || !ctx.chatId) return {};
    meta[KNOWN_KEY] = normalizeKnownStore(meta[KNOWN_KEY]);
    return meta[KNOWN_KEY];
}

/** Adds what a session revealed to this chat's record. Returns the entries that were new. */
export function rememberTaste(guest, entries) {
    const ctx = getContext();
    const meta = ctx?.chatMetadata;
    if (!meta || !ctx.chatId || !entries?.length) return [];
    const { store, added } = mergeKnown(meta[KNOWN_KEY], guest, entries);
    meta[KNOWN_KEY] = store;
    if (added.length) saveStore();
    return added;
}

/** The item database's items (with a builtIn flag on the examples) for the recipe creator; empty when the database cannot be read. */
export function creatorItems() {
    try { return databaseItems(); } catch { return []; }
}

/** The tea names for the picker: the item database's items in the preset's tea category, else the preset's own short list. */
export function teaNames(preset) {
    const want = String(preset?.tea?.category || 'Tea').toLowerCase();
    let names = [];
    try { names = databaseItems().filter(i => String(i.category).toLowerCase() === want).map(i => i.name); } catch { /* no database yet */ }
    // Every tea any character in the cast has a taste for is on the list too, so no guest's favourite is missing.
    const cast = (getSettings().characters || []).map(c => c?.prefs);
    return teaPool(names, cast, preset?.tea?.fallback || []);
}

/** The snacks to choose from: the preset's own tea-time snacks plus every food the cast has a taste for. */
export function snackNames(preset) {
    const cast = (getSettings().characters || []).map(c => c?.prefs);
    return snackPool(cast, preset?.tea?.snacks || []);
}

/** Addresses that did not load this session, so a missing picture is asked for once. */
const missingArt = new Set();
const foundArt = new Map();

/**
 * The places a picture may be found, best first (see src/activity-assets.js): the user's folder for this world, the user's folder
 * for every world, the preset's art base, the installed Content Kit. `key` is a manifest key (src/activity-assets-manifest.js) and
 * `vars` fills its file-name placeholders, e.g. { sprite: 'berry' }.
 */
export function artUrls(key, vars = {}) {
    const entry = entryFor(ASSET_MANIFEST, key);
    if (!entry) return [];
    let preset = null;
    try { preset = activePreset(); } catch { /* no preset yet */ }
    return assetCandidates(entry, vars, {
        world: preset?.id || '',
        presetBase: preset?.assets?.base || '',
        kitFile: (rel) => kitAssetUrl(`art/activities/${rel}`),
    });
}

/**
 * Puts a picture in an <img>, trying each place in turn; when none has it, calls onMissing (the screen then shows a plain
 * icon instead, so a missing art folder never breaks anything). A place that failed once this session is skipped next time.
 */
export function loadArt(img, key, vars, onMissing) {
    const all = artUrls(key, vars);
    const known = foundArt.get(`${key}|${JSON.stringify(vars)}`);
    const urls = (known ? [known] : []).concat(all.filter(u => u !== known && !missingArt.has(u)));
    if (!urls.length) { onMissing?.(); return; }
    let at = 0;
    img.addEventListener('error', () => {
        missingArt.add(urls[at]);
        at += 1;
        if (at < urls.length) img.src = urls[at]; else onMissing?.();
    });
    img.addEventListener('load', () => { foundArt.set(`${key}|${JSON.stringify(vars)}`, urls[at]); });
    img.src = urls[0];
}

/* ------------------------------------------------------------------ cooking, fishing and gardening */

/**
 * Whether activities use the inventory: the Inventory tracker is on and the Activities item setting is on. When it is off,
 * cooking needs and uses no ingredients (every dish can be cooked, nothing is taken from the pack).
 */
export function inventoryActive() {
    try { return Boolean(getSettings().enabled) && Boolean(inventorySettings().enabled) && Boolean(activitySettings().itemsOn); } catch { return false; }
}

/** The player's inventory as [{ name, qty }] (empty with no chat). */
export function packItems() {
    try { return (getInventory(userName())?.items || []).filter(i => i?.name).map(i => ({ name: i.name, qty: i.qty || 1, note: i.note || '' })); } catch { return []; }
}

/** Gives items to the player right now (a harvest). Never throws. */
export function giveItemsNow(items) {
    if (!activitySettings().itemsOn) return;
    for (const it of items || []) { try { giveItemFor(userName(), it, { award: true }); } catch (err) { console.warn('[Worldkit] could not give the item', err); } }
}

/** Takes one item from the player (a seed). Never throws. */
export function takeItemNow(name, qty = 1) {
    if (!activitySettings().itemsOn) return;
    try { takeItemFor(userName(), name, qty); } catch (err) { console.warn('[Worldkit] could not take the item', err); }
}

/**
 * Uses up one of an item at the end of a tea or a meal, and says so for the result. '' when nothing was taken: the inventory is off, the
 * item is no longer in the pack, or it is one only an exam awards. Never throws.
 */
export function useOneUp(name) {
    if (!name || !inventoryActive() || isLockedName(name)) return '';
    const held = () => packItems().filter(i => i.name.trim().toLowerCase() === String(name).trim().toLowerCase()).reduce((n, i) => n + i.qty, 0);
    const before = held();
    if (before < 1) return '';
    takeItemNow(name, 1);
    const left = held();
    return left < before ? `Used up: ${name}${left ? ` (${left} left)` : ''}.` : '';
}

/** The mission being played in this chat, or null; and saving it, after every step. */
export const missionRun = () => activityStore()?.mission || null;
export function saveMissionRun(run) {
    const store = activityStore();
    if (!store) return;
    store.mission = run;
    saveStore();
}

/** Another length of story time for a mission that was just settled: in its report, wherever that is kept. Returns the new report. */
export function retimeMission(report, minutes) {
    const next = withTime(report, minutes > 0 ? timeWords(minutes) : '');
    replaceResult('activities', report, next);
    const had = countedFor.get(report);
    if (had !== undefined) {
        countedFor.delete(report);
        const moved = minutes >= 0 && minutes !== had && calendarAdd('activities', minutes - had);
        countedFor.set(next, moved ? minutes : had);
    }
    const store = activityStore();
    const entry = store?.missionLog?.findLast(m => m.report === report);
    if (entry) { entry.report = next; saveStore(); }
    return next;
}

/** A drawn mission given in the story, waiting to be played. */
export const missionOffer = () => activityStore()?.missionOffer || null;
export function saveMissionOffer(offer) {
    const store = activityStore();
    if (!store) return false;
    store.missionOffer = offer;
    saveStore();
    return true;
}

/** The best rating of each mission in this chat, by its key; and noting one more. */
export const missionBest = () => activityStore()?.missionBest || {};
export function noteMission(key, grade, score) {
    const store = activityStore();
    if (!store) return;
    const had = store.missionBest[key];
    store.missionBest[key] = { grade: betterGrade(had?.grade || '', grade), score: Math.max(had?.score || 0, score), times: (had?.times || 0) + 1 };
    saveStore();
}

/** Who died on a mission in this chat, as the player said: { id, name, from, at }. And saying so, or taking it back. */
export function missionDead() {
    const kept = activityStore()?.missionDead || [];
    if (!deathsOn()) return kept;
    // Cognition keeps who died in the whole story: whoever died in a reply or a fight stays home too, and whoever it says lives comes along.
    const dead = chatDeaths();
    const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
    const here = kept.filter(p => !p.noted || dead.some(d => same(d.who, p.name)));
    const more = dead.filter(d => !here.some(p => same(p.name, d.who))).map((d) => { const c = cardOf(d.who); return c?.id ? { id: c.id, name: keyOf(c), from: d.from || d.place || 'the story', at: 0, noted: true } : null; }).filter(Boolean);
    return [...here, ...more];
}
export function markDead(everyone, from) {
    const store = activityStore();
    if (!store || !everyone.length) return;
    const noted = deathsOn();
    noteDeaths(everyone.map(p => p.name), { from, by: 'mission' });
    const people = everyone.filter(p => p.id !== 'player');
    store.missionDead = normalizeMissionDead([...(store.missionDead || []), ...people.map(p => ({ id: p.id, name: p.name, from, at: Date.now(), noted }))]);
    saveStore();
}
export function bringBack(id) {
    const store = activityStore();
    if (!store) return;
    const who = missionDead().find(p => p.id === id);
    if (who && deathsOn()) noteReturn(who.name);
    store.missionDead = (store.missionDead || []).filter(p => p.id !== id);
    saveStore();
}

/** The trophy shelf of this chat: rewards of missions when there is no inventory to put them in. And putting some on it. */
export const trophies = () => activityStore()?.trophies || [];
export function shelveTrophies(items, from) {
    const store = activityStore();
    if (!store || !items.length) return;
    store.trophies = normalizeTrophies([...(store.trophies || []), ...items.map(i => ({ ...i, from, at: Date.now() }))]);
    saveStore();
}

/** The missions finished in this chat, oldest first; and one more. */
export const missionLog = () => activityStore()?.missionLog || [];
export function logMission(entry) {
    const store = activityStore();
    if (!store) return;
    store.missionLog = normalizeMissionLog([...(store.missionLog || []), { at: Date.now(), date: sceneClock(undefined, 'activities')?.dateText || '', ...entry }]);
    saveStore();
}

/**
 * Where the player's high scores are kept: under their persona's picture file, as the trackers do, so two personas with the
 * same name each have their own and a renamed one keeps theirs. Scores kept under the name move over once; what was there
 * stays as a copy.
 */
function playerScores(s) {
    const old = highScoreKey(worldId(), userName());
    let file = '';
    try { file = getCurrentPersonaKey() || ''; } catch { /* no persona yet */ }
    if (!file) return old;
    const key = highScoreKey(worldId(), `file:${file}`);
    const all = s.highScores || {};
    if (!all[key] && all[old]) {
        const { [old]: was, ...rest } = all;
        s.highScores = { ...rest, [highScoreKey(worldId(), `was:${userName()}`)]: was, [key]: structuredClone(was) };
        saveActivitySettings();
    }
    return key;
}

/** The player's best score for a drill or a run: the one kept across chats, or this chat's own from before those were kept. Null when there is none. */
export function drillBest(drillId) {
    const id = boardId(drillId);
    const s = activitySettings();
    const mine = playerScores(s); // first: it may move the scores
    const kept = normalizeBests(s.highScores?.[mine])[id] || null;
    const here = normalizeBests(activityStore()?.bests)[id] || null;
    return kept && here ? (here.points > kept.points ? here : kept) : kept || here;
}

/** The leaderboard of a game in this world: everybody with a combat sheet, by their real skill and stats, and the player's best. */
export function boardFor({ board, profs = [], top, partner = '', taste = '' }) {
    try {
        const type = activeCombatType();
        const me = userName();
        const gone = new Set(missionDead().map(d => String(d?.name || '').toLowerCase()));
        const people = !type ? [] : keyedCards().filter(c => c?.name && !isMarkedPersona(c) && String(c.name).trim().toLowerCase() !== me.toLowerCase() && !isCombatDisabled(c) && !gone.has(String(c.name).toLowerCase()) && hasTypeData(c, type.dataKey)).map((c) => {
            const held = getTypeData(c, type.dataKey)?.profs || {};
            const rank = Math.max(0, ...profs.map((id) => { const p = (type.proficiencies || []).find(x => x.id === id); const ladder = p && ladderOf(type, p.ladder); const r = held[id]?.rank; return !ladder?.rungs?.length || r == null ? 0 : (rungIndex(ladder, r) + 1) / ladder.rungs.length; }));
            return { name: c.name, ability: abilityOf({ rank, taste: taste ? matchPref(c.prefs, 'activity', taste) : null, ...(({ speed, handling }) => ({ speed, handling }))(runnerOf(type, getTypeData(c, type.dataKey))) }) };
        });
        const mine = drillBest(board);
        return makeBoard({ board: `${type?.id || ''}|${board}`, people, player: mine ? { name: me, points: mine.points } : null, top, keep: partner, beaten: activityStore()?.boards?.[boardId(board)]?.beaten || {} });
    } catch (err) { console.warn('[Worldkit] could not make the leaderboard', err); return null; }
}

/** Records a finished drill run against the best score. Returns { isBest, previous }. */
/** After a new best: whose score it beat, for the story (nothing while that is switched off). Also remembers the board for this chat. */
export function scoreNews({ board, label, profs = [], top, partner = '', taste = '' }, record, points) {
    const id = boardId(board);
    const b = boardFor({ board, profs, top, partner, taste });
    // Asked for after the board: each call to activityStore gives a new, repaired record, and only the newest is saved.
    const store = activityStore();
    if (!store || !id) return [];
    const beaten = store.boards[id]?.beaten || {};
    store.boards = { ...store.boards, [id]: { label, profs, taste, top: Math.round(top), beaten } };
    saveStore();
    if (!record.isBest || !b || !activitySettings().scoreStory) return [];
    const text = passedText({ all: b.all, player: userName(), label, before: record.previous?.points || 0, after: points, partner, beaten });
    return text ? [text] : [];
}

const RIVAL_CHANCE = 0.2;
/** Once per story day, perhaps: somebody near the player on one of their boards beats their score, and the next reply hears of it. */
export function maybeBeaten(rng = Math.random) {
    try {
        const s = activitySettings();
        if (!s.enabled || !s.rivalScores) return null;
        const store = activityStore();
        const boards = Object.entries(store?.boards || {});
        const day = currentDay();
        if (!boards.length || store.rivalDay === day) return null;
        store.rivalDay = day;
        saveStore();
        if (rng() >= RIVAL_CHANCE) return null;
        const [id, meta] = boards[Math.min(boards.length - 1, Math.floor(rng() * boards.length))];
        const b = boardFor({ board: id, profs: meta.profs, taste: meta.taste, top: meta.top });
        const who = b && pickChallenger({ all: b.all, top: meta.top, rng });
        if (!who) return null;
        const mine = b.all.find(r => r.me).points;
        const now = activityStore();
        now.boards[id].beaten = { ...meta.beaten, [who.name.trim().toLowerCase()]: { points: who.points, day } };
        saveStore();
        const label = meta.label || 'an activity';
        const report = safe(`[Activity news: ${label}]\n${who.name} beat ${userName()}'s best score in ${label}, ${who.points} points to ${mine}. ${who.name} may bring it up, or word of it may get around.`);
        // Anything else that waits unsent stays the player's to send; this then goes along with it.
        const { pending, armed, mode } = resultStatus('activities');
        if (queueResult('activities', report, { force: true, append: true }) && (!pending || armed) && mode !== 'always') armResult('activities', true);
        globalThis.toastr?.info(`${who.name} beat your best score in ${label}: ${who.points} to ${mine}.`, 'Activities');
        return { ...who, board: id, report };
    } catch (err) { console.warn('[Worldkit] could not decide about the leaderboard', err); return null; }
}

export function saveDrillBest(drillId, run) {
    const s = activitySettings();
    const previous = drillBest(drillId);
    const store = activityStore();
    const score = { points: run.points, combo: run.bestCombo ?? run.bestChain };
    const isBest = score.points > (previous?.points || 0);
    const inChat = noteBest(store?.bests, drillId, score, currentDay());
    if (store && inChat.isBest) { store.bests = inChat.bests; saveStore(); }
    // And across chats, for this player in this world (an older chat's better score comes along).
    const key = playerScores(s);
    const kept = noteBest(s.highScores?.[key], drillId, isBest ? score : previous || score, currentDay());
    if (kept.isBest) { s.highScores = { ...(s.highScores || {}), [key]: kept.bests }; saveActivitySettings(); }
    return { isBest, previous };
}

/** The hidden recipes of a craft found by experimenting in this chat (their ids). */
export function craftDiscoveries(craftId) {
    return normalizeDiscoveries(activityStore()?.discoveries)[String(craftId ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30)] || [];
}

/** Keeps a found recipe. Returns the craft's found list. */
export function saveDiscovery(craftId, recipeId) {
    const store = activityStore();
    const id = String(craftId ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
    const all = normalizeDiscoveries(store?.discoveries);
    all[id] = noteFound(all[id], recipeId);
    if (store) { store.discoveries = all; saveStore(); }
    return all[id];
}

/** The fish journal of this chat: { [fish name]: { count, best, first } }. */
export function fishJournal() {
    return normalizeJournal(activityStore()?.journal);
}

/** Notes a fishing session's catches in the journal. Returns { newKinds, records }. */
export function saveFishJournal(results) {
    const store = activityStore();
    const out = noteCatches(normalizeJournal(store?.journal), results, currentDay());
    if (store) { store.journal = normalizeJournal(out.journal); saveStore(); }
    return { newKinds: out.newKinds, records: out.records };
}

/** This chat's garden. */
export function gardenState() {
    return activityStore()?.garden || { plots: [], next: 1 };
}

/** Saves the garden in the chat. */
export function saveGarden(garden) {
    const store = activityStore();
    if (!store) return;
    store.garden = garden;
    saveStore();
}

const hashOf = (name) => { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };

/** The fish that can be caught: the preset's, plus every fish item in the item database (steady, from its name). */
export function fishTable(preset) {
    const list = (preset?.harvest?.fish || []).map(f => ({ ...f }));
    try {
        for (const item of databaseItems().filter(i => String(i.category).toLowerCase() === 'fish')) {
            if (list.some(f => f.name.toLowerCase() === item.name.toLowerCase())) continue;
            const h = hashOf(item.name);
            list.push({ name: item.name, weight: 8, difficulty: 1 + (h % 3), size: 2 + (h % 5) });
        }
    } catch { /* no database yet */ }
    return list;
}

/**
 * The seeds that can be planted now: the free ones, and any seed in the pack (the preset's, or a seed item of the item database).
 * @returns {{ seed: object, qty: number|null }[]} qty is null for a free seed
 */
export function availableSeeds(preset) {
    const pack = packItems();
    const have = (name) => pack.filter(i => i.name.toLowerCase() === name.toLowerCase()).reduce((n, i) => n + i.qty, 0);
    const out = [];
    const known = new Set();
    for (const seed of preset?.harvest?.seeds || []) {
        known.add(seed.name.toLowerCase());
        if (seed.free || !inventoryActive()) out.push({ seed, qty: null });
        else if (have(seed.name) > 0) out.push({ seed, qty: have(seed.name) });
    }
    try {
        for (const item of databaseItems().filter(i => String(i.category).toLowerCase() === 'seeds')) {
            if (known.has(item.name.toLowerCase()) || have(item.name) < 1) continue;
            const h = hashOf(item.name);
            out.push({
                seed: { name: item.name, produce: item.name.replace(/\s+seeds?$/i, ''), needs: 1 + (h % 3), yield: 2, kind: /flower/i.test(item.name) ? 'plant' : 'food' },
                qty: have(item.name),
            });
        }
    } catch { /* no database yet */ }
    return out;
}

/** What the player can bring to a guest: the items in their inventory in this chat. `spent`: whether one is used up by it (useOneUp). */
export function bringChoices() {
    try {
        const on = inventoryActive();
        return (getInventory(userName())?.items || []).filter(i => i?.name).map(i => ({ name: i.name, qty: i.qty, spent: on && !isLockedName(i.name) }));
    } catch { return []; }
}

/** Whether the guest is in a low mood (halves positive gains): a plainly gloomy mood word held fairly strongly. */
export function guestLowMood(name) {
    try {
        const store = vitalsStore();
        const p = store && findVitalsPerson(store, name);
        if (!p) return false;
        const gloomy = /\b(sad|gloomy|miserable|depress|upset|angry|furious|anxious|grief|despair|sorrow|bitter|hurt)/i.test(p.mood?.word || '');
        return gloomy && (p.mood?.level || 0) >= 40;
    } catch { return false; }
}
