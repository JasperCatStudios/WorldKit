import { cardNamed, keyOf } from '../../src/who.js';
import { takeFigures } from '../../src/mission-carry.js';
import { bodyOf, isOpen } from '../../src/combat-body.js';
import { weightOf } from '../../src/combat-abilities.js';
import { areaText } from '../../src/combat-area.js';
import { abilityFactLines } from '../../src/combat-ability-facts.js';
import { queueResult, armResult, resultStatus } from '../../src/result-runtime.js';
import { getContext } from '../../../../../extensions.js';
import { eventSource, event_types } from '../../../../../../script.js';
import { getSettings, saveSettings } from '../../src/settings.js';
import { ensureButtonRow } from '../../src/floating-buttons.js';
import { whenNotPressed, redrawWhenIdle } from '../../src/ui-edit-guard.js';
import { getPlayerCard } from '../../src/status-logic.js';
import { hasTypeData, getTypeData } from '../../src/combat-store.js';
import { addXp } from '../../src/combat-edit.js';
import { profUsesFromLog, passiveProfsFor, combatProfXp, applyProfXp, unlocksFor, applyUnlocks, progressLine, PROF_XP_DEFAULTS } from '../../src/activity-progress-core.js';
import { renderLoadoutPicker } from '../../src/ui-gear.js';
import { levelUpReport, xpForFight } from '../../src/combat-level.js';
import { levelingSettings } from '../../src/leveling.js';
import { healthShare, healthText, keepHealth, restoreHealth, healthFromVitals } from '../../src/shared-health.js';
import { project } from '../../src/combat-roles.js';
import { wheelNote } from '../../src/combat-elements.js';
import { profileText } from '../../src/profile-text.js';
import { contextBlocks } from '../../src/context-blocks.js';
import { standingFromFight } from '../../src/cognition-kin.js';
import { noteDeaths, forgetFightDeaths } from '../../src/cognition-deaths.js';
import { cognitionForVoice, voiceSkips } from '../../src/cognition-voice.js';
import { requestOnConnection } from '../../src/connections.js';
import { DIALOGUE_RULE, dialogueOnly, speakLine, narrateAction } from '../../src/spoken-line.js';
import { addRecord, tallyAgainst, rivalryBlock } from '../../src/rivalry.js';
import { tallyText } from '../../src/rivalry-core.js';
import { openRivalryEditor } from '../../src/ui-rivalry.js';
import { rate, calibrate, hasBody, easeFor, easedFoe, SPAR_SHARE } from '../../src/combat-pace.js';
import { armPeople, playerRecord, sheetGate, withoutSheet } from '../../src/ui-starter-sheet.js';
import { buildPersonaWarning } from '../../src/ui-persona-warning.js';
import { activeCombatType, combatPrefs, personaRecordFor, isPersonaChar, isCombatDisabled, genericClasses, enemyPortraitUrl } from '../../src/combat-access.js';
import { expandGenericPicks, tidyGenericPicks, genericCount, isGeneric, GENERIC_ID_PREFIX, MAX_GENERIC_COUNT, MAX_GENERIC_SIDE } from '../../src/combat-generic.js';
import { lastTaggedSpeaker, sceneClock } from '../shim.js';
import { recordTalk } from '../../src/talk-store.js';
import { andList, sidesOfFight, talkEntry, fightRecord } from '../../src/combat-talk.js';
import { groupInstruction, parseGroupReply } from '../../src/group-talk.js';
import { newTalkId } from '../../src/talk-log.js';
import { attachCharacterFinder, rememberJoiners } from '../../src/character-find.js';
import { lineTools, editLine } from '../../src/talk-tools.js';
import {
    startFight, takeTurn, skipTurn, currentActor, living, offeredActions, canPay, autoTurn,
    activeAbilities, toolActions, fleeChance, attemptFlee, supportsOf, supportBlocked, defensiveLocked, isPoisoned,
} from '../../src/combat-fight.js';

import { playTurnArt, primeArt, artBusy, stopArt, whenArtDone } from '../../src/combat-art.js';
import { createBoard, pickMap, NO_MAP, weaponStyle } from '../../src/combat-map-core.js';
import { loadMapArt, allMaps, figuresOf } from '../../src/combat-map-art.js';
import { createMapView, setupBoard, showPose } from './combat-map.js';

import { unitBadge } from '../../src/ui-unit-badge.js';
import { paintFace } from '../../src/portrait-face.js';
import { PRODUCT_NAME } from '../../src/constants.js';
/**
 * The combat button, in the same corner row as the phone and the games (fork).
 *
 * It opens a small window: pick who you are fighting, spar or fight for real, and play the
 * turns. The numbers come from the world type picked under Modules → Combat. Pools are written
 * back onto a character who already has combat data. Someone running on the type's defaults
 * is not given a sheet just for stepping into a fight.
 */

const BANDS = { miss: 'Miss', stalemate: 'Stalemate', hit: 'Hit', strong: 'Strong hit', crit: 'Critical' };

let panel = null;
let session = null;
/** The fight being set up, as it now stands: who, what stakes, and what was said beforehand. Null when there is none. */
let ready = null;
/** Setup: 'play' to fight yourself, 'watch' to spectate others (fork). */
let setupMode = 'play';
/** Who is on each team on the watch setup screen, as character ids, and the two opt-in rules. */
let watchPick = { a: [], b: [], mode: 'fight', crowding: false, aiFlee: false };
/** Playing with a team (fork): allies at your side and foes beyond the first, as character ids, and the rules. */
let playPick = { allies: [], foes: [], generic: [], crowding: false, aiFlee: false };
/** Setup: whose panel is open, by their id in the fight; '+player' or '+foe' while adding somebody. */
let setupShown = '';
let optionsOpen = false;
/** The battlefield rolled for the next fight, and its dice: everybody starts where the setup screen shows them. */
let rolledMap = '';
let setupSeed = Date.now();
/** People chosen to look on, as character ids (fork). */
let spectatorPick = [];

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

function chatOpen() {
    const c = getContext();
    if (!c) return false;
    if (c.groupId) return true;
    return c.characterId !== undefined && c.characterId !== null;
}

function buttonRow() {
    return ensureButtonRow();
}

function difficultyRows(type) {
    const rows = type?.resolution?.difficulty;
    return Array.isArray(rows) && rows.length ? rows : [{ level: 2, mod: 0 }];
}

function characters() {
    return (getSettings().characters || []).filter(r => r?.name && !isCombatDisabled(r));
}

/** @returns {{ player: object, foes: object[], suggested: string }} */
function roster() {
    let player = null;
    try { player = getPlayerCard(); } catch { /* no persona yet */ }
    // A persona character with the player's name is the player: one set of stats, shared. The name is tried as the
    // player card has it and as SillyTavern's persona has it, and a persona-ticked character with either name is never
    // also offered as an opponent (it used to appear twice when the two spellings differed).
    const userNames = new Set();
    try { if (player?.name) userNames.add(String(player.name).trim().toLowerCase()); } catch { /* none */ }
    try { const n = getContext()?.name1; if (n) userNames.add(String(n).trim().toLowerCase()); } catch { /* none */ }
    if (player) player = personaRecordFor(player.name) || [...userNames].map(personaRecordFor).find(Boolean) || player;
    const foes = characters().filter(f => f !== player && !(isPersonaChar(f) && userNames.has(String(f.name).trim().toLowerCase())));
    let suggested = '';
    try {
        const last = lastTaggedSpeaker(getContext()?.chat);
        if (last?.name && foes.some(f => keyOf(f) === last.name)) suggested = last.name;
    } catch { /* chat not ready */ }
    return { player, foes, suggested };
}

function dataOf(record, type) {
    return record ? getTypeData(record, type.dataKey) : {};
}

/**
 * A fight starts at the health they carry (shared-health.js: this chat's Vitals health when the Vitals
 * Tracker is on, the status grade otherwise); everything else starts full. A generic enemy is always
 * at full health.
 */
function startData(record, type, carried = null) {
    const data = dataOf(record, type);
    if (carried) return { ...data, pools: carriedPools(data, type, carried) };
    const full = project({ ...data, pools: {} }, type).pools.health;
    const pools = {};
    if (full?.max > 0) pools.health = Math.max(1, Math.round(full.max * (record && !isGeneric(record) ? healthShare(record, type) : 1)));
    return { ...data, pools };
}

/** What a mission's party brings into its next fight: health, and what they fight with (mana, gas), as shares of full. */
function carriedPools(data, type, carried) {
    const full = project({ ...data, pools: {} }, type).pools;
    const pools = {};
    if (full.health?.max > 0) pools.health = Math.max(1, Math.round(full.health.max * carried.health));
    if (full.resource?.max > 0 && Number.isFinite(carried.resource)) pools.resource = Math.round(full.resource.max * carried.resource);
    return pools;
}

function persist(type, fighter, record) {
    // A generic enemy (no card) keeps nothing after the fight.
    if (!record || isGeneric(record) || !hasTypeData(record, type.dataKey)) return;
    const health = fighter.view.pools.health;
    if (!health || !(health.max > 0)) return;
    // The health left is what the fight leaves behind: Vitals health in this chat when the Vitals
    // Tracker has it, the grade otherwise (shared-health.js). It is measured against the pool the
    // fight started with, so a fight that took no health (a spar) changes nothing: turning health
    // into a pool and back is not exact, and it used to creep a rung after every such fight.
    const started = Math.max(1, Math.round(health.max * healthShare(record, type)));
    keepHealth(record, type, Math.max(0, health.cur) / health.max, { from: started / health.max, why: 'fight' });
}

/** One record for the whole fight: everyone on both sides, allies and every foe, and who watched. */
function recordFight() {
    const { state } = session;
    // One id for the fight, shared by this record and the fight's talk (keepTalk), so the story
    // prompt can tell they are the same fight and never sends it twice.
    if (!session.talkId) session.talkId = newTalkId();
    const record = fightRecord({ state, id: session.talkId, percentOf, spectators: session.spectators });
    if (!record) return;
    try { addRecord(record); } catch (err) { console.warn('[Worldkit] could not record the fight', err); }
    if (state.mode !== 'spar') standingFromFight({ fight: session.talkId, sideA: record.sideA, sideB: record.sideB, date: sceneClock(undefined, 'activities')?.dateText || '' });
}

/** Everyone who fought gets XP for each enemy, win or lose, spar or fight. Only a sheet can keep it. */
function awardXp() {
    const { state, type } = session;
    const rules = levelingSettings();
    session.xp = [];
    const ups = [];
    for (const fighter of Object.values(state.fighters)) {
        const enemies = Object.values(state.fighters).filter(f => f.side !== fighter.side).length;
        const record = session.records.get(fighter.id);
        if (isGeneric(record)) continue;   // a generic enemy has no sheet to keep XP on, and needs no line saying so
        if (!record || !hasTypeData(record, type.dataKey)) {
            session.xp.push({ name: fighter.name, none: true });
            continue;
        }
        const out = addXp(record, type, xpForFight(enemies, rules, session.diffLevel), Date.now(), rules);
        session.xp.push({ name: fighter.name, gained: out.gained, level: out.level, levelsGained: out.levelsGained });
        if (out.levelsGained) ups.push({ name: fighter.name, from: out.level - out.levelsGained, level: out.level });
    }
    saveSettings();
    // The level-ups go to the story on their own, with their own wording and placement (Modules, Combat). Several fights
    // before one reply are merged into ONE listing (the same person growing twice is one name), not one sentence per fight.
    if (ups.length) {
        if (!resultStatus('levelup').pending) waitingUps = new Map();
        for (const u of ups) {
            const had = waitingUps.get(u.name);
            waitingUps.set(u.name, had ? { name: u.name, from: Math.min(had.from, u.from), level: Math.max(had.level, u.level) } : { ...u });
        }
        const report = levelUpReport([...waitingUps.values()]).replace(/\|/g, '/').replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }');
        if (report) queueResult('levelup', report);
    }
}

/**
 * Proficiency XP from the fight (Activities module): each fighter's uses of a proficiency, counted from the log,
 * capped per proficiency, the losing side at half. A rank-up can unlock abilities. Runs once, right after the level XP.
 */
function awardProfXp() {
    const { state, type } = session;
    const cfg = getSettings().activities || {};
    if (cfg.combatProfXp === false) return;
    const rules = { perUse: cfg.combatProfXpPerUse ?? PROF_XP_DEFAULTS.perUse, cap: cfg.combatProfXpCap ?? PROF_XP_DEFAULTS.cap };
    const uses = profUsesFromLog(state.log);
    const lines = [];
    session.profXp = [];
    for (const fighter of Object.values(state.fighters)) {
        const record = session.records.get(fighter.id);
        if (!record || isGeneric(record) || !hasTypeData(record, type.dataKey)) continue;
        const won = !state.over || state.over.loser !== fighter.side;
        const xp = combatProfXp(uses[fighter.id], passiveProfsFor(getTypeData(record, type.dataKey), type), { won }, rules);
        const rankUps = [];
        for (const [profId, gain] of Object.entries(xp)) {
            const res = applyProfXp(record, type, profId, gain);
            if (res.ok) rankUps.push(...res.rankUps);
        }
        if (!Object.keys(xp).length) continue;
        const labelOf = (id) => (type.proficiencies || []).find(p => p.id === id)?.label || id;
        session.profXp.push(`${fighter.name}: ${Object.entries(xp).map(([id, g]) => `+${g} ${labelOf(id)}`).join(', ')}${rankUps.length ? ` (${rankUps.map(r => `${labelOf(r.prof)} ${r.to}`).join(', ')})` : ''}`);
        const learned = rankUps.length ? applyUnlocks(record, type, unlocksFor(getTypeData(record, type.dataKey), type)).added : [];
        const line = progressLine({ name: fighter.name, type, rankUps, learned });
        if (line) lines.push(line);
    }
    saveSettings();
    if (lines.length) queueResult('activities', lines.join(' ').replace(/\|/g, '/').replace(/\{\{/g, '{ {').replace(/\}\}/g, '} }'), { append: true });
}

/** Who has levelled since the last reply carried the level-up report (so several fights make one listing). */
let waitingUps = new Map();

function xpLines() {
    const level = (session?.xp || []).map(x => (x.none
        ? `${x.name}: no combat sheet, so no XP kept.`
        : `${x.name}: +${x.gained} XP${x.levelsGained ? `, level ${x.level}!` : ''}`));
    return [...level, ...(session?.profXp || [])];
}

/*
 * Fork: the fight's table talk, kept in the chat (talk-store.js) so the vectors can recall it.
 * Written when the fight ends and again for each line said after, under one id per fight.
 * A fight that is never finished is not kept.
 */
function keepTalk() {
    if (!session?.state?.over) return;
    try {
        if (!session.talkId) session.talkId = newTalkId();
        const entry = talkEntry({
            state: session.state, chat: session.chat, id: session.talkId, at: Date.now(),
            date: sceneClock(undefined, 'activities')?.dateText || '', spectators: session.spectators,
        });
        if (entry) recordTalk('combat', entry);
    } catch (err) { console.warn('[Worldkit] could not keep the fight talk', err); }
}

function persistAll() {
    if (!session?.state.over || session.saved) return;
    session.saved = true;
    awardXp();
    awardProfXp();
    // A fight of a mission belongs to it: the mission keeps the health and tells the story how it all went.
    if (session.mission) { keepTalk(); endMissionFight(); return; }
    recordFight();
    keepTalk();
    for (const fighter of Object.values(session.state.fighters)) {
        persist(session.type, fighter, session.records.get(fighter.id));
    }
}

/**
 * One turn by someone the player does not steer, played when the player presses Continue: a foe,
 * or (fork) an ally at the player's side, who chooses for themself. Nothing acts unseen.
 */
function playOneFoe() {
    if (!session || session.state.over) return null;
    const actor = currentActor(session.state);
    if (!actor || actor.id === 'player') return null;
    const turn = autoTurn(session.type, session.state);
    persistAll();
    return turn;
}

/**
 * Combat art (fork): the cut-ins of a turn, each with its sound. A moment with no picture shows and plays nothing.
 * Never in the way of the fight: the turn has already been played when its pictures show.
 */
function showArt(turn, watched = false) {
    if (!session || !turn?.events?.length) return undefined;
    const { state, records } = session;
    const namesOf = (id) => [state.fighters[id]?.name, records?.get(id)?.name, records?.get(id)?.className, records?.get(id)?.like].filter(Boolean);
    return playTurnArt(turn, { fighters: state.fighters, namesOf, watched }).catch(err => console.warn('[Worldkit] combat art failed', err));
}

/** Puts the fight on the battlefield picked at setup, if one was. Everything else about the fight stays the same. */
function openMap(map = nextMap()) {
    rolledMap = '';   // the next fight is somewhere else
    if (!session || !map) return;
    const mine = session;
    const { type, state } = session;
    const board = createBoard(state, map);
    const watched = Boolean(session.spectator);
    session.map = createMapView({
        type, state, board, watched,
        person: (id) => ({ names: [state.fighters[id].name, mine.records.get(id)?.name, mine.records.get(id)?.className, mine.records.get(id)?.like], words: lookWords(mine.records.get(id)), portrait: portraitOf(id) }),
        onTurn: () => { if (session === mine) persistAll(); },
        afterTurn: (turn) => {
            if (session !== mine) return;
            whenNotPressed(draw);
            // On a map several people act in a row: only the big moments get a word.
            if (turn && (watched ? worthAWord(turn) : turn.actor.id !== 'player' && isNotable(turn))) lineAfterTurn(turn);
            if (turn?.events?.some(e => e.flee)) fleeReaction(turn);
            if (turn) watcherLine(turn);
        },
        onIdle: () => { if (session === mine) whenNotPressed(draw); },
        cutIn: async (turn) => { if (session !== mine) return; await showArt(turn, watched); await whenArtDone(); },
        warn: (reason) => toastr.warning(reason, PRODUCT_NAME),
        scenes: { get: () => combatPrefs().mapScenes, set: (on) => { combatPrefs().mapScenes = on; saveSettings(); } },
    });
}

/** Reads the art folder as a fight starts and loads its fighters' pictures, so the first cut-in is not late. */
function primeFightArt() {
    if (!session) return;
    const names = [];
    for (const [id, f] of Object.entries(session.state.fighters)) names.push(f.name, session.records?.get(id)?.name, session.records?.get(id)?.className, session.records?.get(id)?.like);
    primeArt(names.filter(Boolean)).catch(() => {});
}

/** Puts these characters back to full health (Vitals 100 in this chat, or status S+), for a fresh test. Sheets they do not have stay unmade. */
function resetStatus(type, records) {
    let reset = 0;
    for (const r of records) {
        if (!r || isGeneric(r) || !hasTypeData(r, type.dataKey)) continue;
        if (restoreHealth(r, type)) reset++;
    }
    if (reset) saveSettings();
    return reset;
}

/** Pools that read as a condition, not a count: Health 97%, not 194/200. Resources stay numbers. */
const asPercent = (role) => role !== 'resource';

/** Whole percent; never 100 while hurt and never 0 while standing. */
function percentOf(cur, max) {
    if (!(max > 0)) return 0;
    const raw = (cur / max) * 100;
    if (cur >= max) return 100;
    if (cur <= 0) return 0;
    return Math.max(1, Math.min(99, Math.round(raw)));
}

/** What says how somebody looks when there is no picture of them. A person is a person, whatever their name: only generic enemies are read. */
const lookWords = (record) => (record?.generic ? [record.name, record.className, record.like].filter(Boolean).join(' | ') : ' ');

function portraitOf(id) {
    const record = session?.records.get(id);
    return typeof record?.imageUrl === 'string' ? record.imageUrl : '';
}

function fighterCard(fighter) {
    const card = el('div', `snpc-fight-person is-${fighter.side}${fighter.down ? ' is-down' : ''}`);
    const face = el('div', 'snpc-fight-face');
    paintFace(face, { portrait: portraitOf(fighter.id), words: lookWords(session.records.get(fighter.id)) || fighter.name, side: fighter.side });
    card.append(face);
    const info = el('div', 'snpc-fight-info');
    const name = el('div', 'snpc-fight-name', fighter.name);
    const badge = unitBadge(session.type, fighter.view);
    if (badge) name.prepend(badge);
    info.append(name);
    if (fighter.weaponName) {
        // The real weapon, with its tier when it is a tiered one (a default fist has none).
        const tier = fighter.loadout && !fighter.loadout.main.default ? fighter.loadout.main.tierLabel : '';
        info.append(el('div', 'snpc-fight-weapon', tier ? `${fighter.weaponName} · ${tier}` : fighter.weaponName));
    }
    for (const [role, pool] of Object.entries(fighter.view.pools)) {
        const row = el('div', 'snpc-fight-pool');
        row.append(el('span', 'snpc-fight-pool-label', pool.abbr || pool.label));
        const track = el('div', 'snpc-fight-track');
        const fill = el('div', 'snpc-fight-fill');
        const pct = pool.max > 0 ? Math.max(0, Math.min(100, (pool.cur / pool.max) * 100)) : 0;
        fill.style.width = `${pct}%`;
        if (pool.color) fill.style.background = pool.color;
        track.append(fill);
        row.append(track, el('span', 'snpc-fight-pool-num', asPercent(role) ? `${percentOf(pool.cur, pool.max)}%` : `${Math.round(pool.cur)}/${pool.max}`));
        info.append(row);
    }
    if (fighter.down) info.append(el('small', 'snpc-fight-downtag', fighter.fled ? 'Fled' : session.state.mode === 'spar' ? 'Yielded' : 'Down'));
    else if (fighter.held) info.append(el('small', 'snpc-fight-downtag', `Seized by ${session.state.fighters[fighter.held]?.name || 'the enemy'}`));
    else if (fighter.stun > 0) info.append(el('small', 'snpc-fight-downtag', 'Stunned'));
    else if ((fighter.effects || []).some(e => e.type === 'bind')) info.append(el('small', 'snpc-fight-downtag', 'Bound'));
    else if (isPoisoned(fighter)) info.append(el('small', 'snpc-fight-downtag', 'Poisoned'));
    else if (weightOf(fighter) > 0) info.append(el('small', 'snpc-fight-downtag', `Carries ${Math.round(weightOf(fighter) * 100)}%`));
    else if (fighter.guarding) info.append(el('small', 'snpc-fight-downtag', `Guarding ${session.state.fighters[fighter.guarding.id]?.name || ''}`.trim()));
    const body = !fighter.down && bodyOf(fighter.abilities);
    if (body) info.append(el('small', 'snpc-fight-downtag', isOpen(fighter, body) ? `The ${body.weak} lies open` : `Cuts ${fighter.cuts || 0}/${body.cuts}`));
    card.append(info);
    return card;
}

function describe(event) {
    if (event.skip) return event.reason;
    const actor = session.state.fighters[event.actor];
    const target = session.state.fighters[event.target];
    if (event.passive && event.mended !== undefined) return `${actor.name}'s wounds close${event.mended > 0 ? ` (cuts ${event.cuts}/${event.need})` : ''}${event.healed > 0 ? `, ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health back` : ''}.`;
    if (event.bite) return `${actor.name} bites down on ${target.name}: ${Math.max(1, Math.round((event.taken / Math.max(1, target.view.pools[event.pool]?.max || 1)) * 100))}% to ${event.pool}.${event.down ? ` ${target.name} falls.` : ''}`;
    const worn = () => `${Math.max(1, Math.round((event.taken / Math.max(1, actor.view.pools.health?.max || 1)) * 100))}%`;
    if (event.poison) return `Poison takes ${worn()} of ${actor.name}'s health.`;
    if (event.recoil) return `${event.label} takes its price: ${worn()} of ${actor.name}'s own health.`;
    if (event.passive) return `${actor.name} — ${event.label}: recovers ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health.`;
    const share = (who, n) => `${Math.max(1, Math.round((n / Math.max(1, who.view.pools.health?.max || 1)) * 100))}%`;
    // Running away (fork): the try, and how it went.
    if (event.flee) {
        if (event.escaped) return `${actor.name} runs for it (${event.chance}% chance) and gets away${event.clean ? ' clean' : ''}.`;
        if (event.cutDown) return `${actor.name} runs for it (${event.chance}% chance), but is cut down before getting clear.`;
        return `${actor.name} tries to run (${event.chance}% chance), but is caught and loses the turn.`;
    }
    // Tools from the belt (fork).
    if (event.tool) {
        const left = event.usesLeft > 0 ? ` (${event.usesLeft} left)` : ' (the last one)';
        const lead = `${actor.name} ${event.verb || 'uses'} ${event.label}${left}`;
        if (event.toolType === 'heal') return `${lead}: ${target.name} recovers ${share(target, event.healed || 0)} health${event.cured ? ', and the poison is gone' : ''}.`;
        if (event.toolType === 'smoke') return `${lead}: cover for ${target.name}.`;
        if (event.toolType === 'blind') return `${lead} at ${target.name}: ${event.landed ? 'blinded' : 'it misses'} (${event.chance}% chance).`;
        if (event.toolType === 'stun') return `${lead} at ${target.name}: ${event.landed ? 'stunned' : 'it misses'} (${event.chance}% chance).`;
        const hurt = event.taken > 0 ? `${BANDS[event.band] || event.band}, ${share(target, event.taken)} to ${event.pool}` : (BANDS[event.band] || event.band || 'no harm');
        return `${lead} at ${target.name}: ${hurt}${event.slowed ? ', slowed' : ''}.${event.down ? ` ${target.name} falls.` : ''}`;
    }
    if (event.guard) {
        return `${actor.name} stands guard over ${target.name}: blows aimed at ${target.name} go to ${actor.name} instead${event.braced > 0 ? `, and the first is braced (${Math.round(event.braced * 100)}% off)` : ''}.`;
    }
    if (event.support) {
        if (event.healed > 0) return `${actor.name} — ${event.label}: ${target.name} recovers ${Math.max(1, Math.round((event.healed / target.view.pools.health.max) * 100))}% health${event.cured ? ', and the poison is gone' : ''}.`;
        if (event.again) return `${actor.name} — ${event.label}: ${target.name} can act again.`;
        return `${actor.name} — ${event.label}: ${target.name} has ${andList(event.buffs.map(b => `${b.name} +${b.n}`))} for a turn.`;
    }
    if (event.ability && event.target === event.actor) {
        const bits = [];
        if (event.turned) return `${actor.name} turns: ${event.form}!`;
        if (event.release) return `${actor.name} releases ${event.label}: ${event.form}!`;
        if (event.form) bits.push(`takes up ${event.form}`);
        if (event.healed > 0) bits.push(`recovers ${Math.max(1, Math.round((event.healed / actor.view.pools.health.max) * 100))}% health`);
        if (event.cured) bits.push('is rid of the poison');
        if (event.braced > 0) bits.push(`braces against the next blow (${Math.round(event.braced * 100)}% off)`);
        if (event.evading > 0) bits.push('watches for a chance to dodge the next blow');
        return `${actor.name} — ${event.label}: ${bits.join(', ') || 'no effect'}.`;
    }
    const band = BANDS[event.band] || event.band;
    const how = event.weapon ? `${event.label}, ${event.weapon}` : event.label;
    const lead = event.parting ? `${actor.name} catches ${target.name} running (${event.label})` : event.riposte ? `${actor.name} ripostes the blow they turned aside` : event.counter ? `${actor.name} strikes back (${event.label})` : event.twice ? `${actor.name} strikes twice (${event.label})` : event.offhand ? `${actor.name} strikes again with the second blade (${event.label})` : event.follow ? `${actor.name} follows up` : `${actor.name} — ${how}`;
    if (event.splash && !(event.taken > 0) && !(event.cut > 0) && !event.blocked) return `${target.name} is caught in it too: ${event.body ? 'it glances off' : 'no harm done'}.`;
    const edge = event.advantage?.length ? ` (${event.advantage.join(', ')})` : '';
    const pool = target.view.pools[event.pool];
    const amount = pool && asPercent(event.pool) ? `${Math.max(1, Math.round((event.taken / pool.max) * 100))}%` : event.taken;
    const extras = [];
    if (event.passives?.length) extras.push(event.passives.join(', '));
    if (event.gearCrit) extras.push('finds a weak point');
    if (event.opening) extras.push('seizes the opening from the dodge');
    if (event.guarded) extras.push(`${target.name} steps in for ${session.state.fighters[event.guarded]?.name || 'a friend'}`);
    if (event.evaded) extras.push(`dodged: ${target.name} gains an opening`);
    if (event.blocked > 0) extras.push(`${event.blocked}% blocked`);
    if (event.healed > 0) extras.push(`recovers ${Math.max(1, Math.round((event.healed / target.view.pools.health.max) * 100))}% health`);
    if (event.paid) extras.push(`everything ${actor.name} had stored goes into it`);
    if (event.stored > 0) extras.push(`${target.name} keeps the force of it (${event.stored}% of what they can carry)`);
    if (event.cut > 0) extras.push(event.opened ? `the ${event.weakName} lies open` : `cut ${event.cuts}/${event.need}`);
    else if (event.body && !event.weak && event.band !== 'miss' && event.band !== 'stalemate') extras.push('it glances off');
    if (event.weak === 'struck') extras.push(`into the ${event.weakName}`);
    if (event.weak === 'closed') extras.push(`the ${event.weakName} is still covered`);
    if (event.freed) extras.push(`${session.state.fighters[event.freed]?.name || 'a friend'} is free`);
    if (event.seized) extras.push(`${target.name} is seized`);
    if (event.poisoned) extras.push(`${target.name} is poisoned`);
    if (event.bound) extras.push(`${target.name} is bound and loses the next turn`);
    if (event.drained > 0) extras.push(`${actor.name} drains ${Math.max(1, Math.round((event.drained / actor.view.pools.health.max) * 100))}% health`);
    const note = extras.length ? ` [${extras.join('; ')}]` : '';
    const blow = event.taken > 0 ? `${band}, ${amount} to ${event.pool}${edge}${note}.` : (event.blocked > 0 ? `${band}, blocked${edge}${note}.` : `${band}${edge}${note}.`);
    const end = event.down ? (session.state.mode === 'spar' ? ` ${target.name} yields.` : ` ${target.name} falls.`) : '';
    return `${event.splash ? `${target.name} is caught in it too` : lead}: ${blow}${end}`;
}

function outcomeWord(state) {
    const ran = state.order.map(id => state.fighters[id]).filter(f => f.fled).map(f => f.name);
    if (session?.spectator) {
        const won = state.order.map(id => state.fighters[id]).filter(f => f.side !== state.over.loser).map(f => f.name);
        if (state.over.fled) return `${andList(ran)} fled. ${andList(won)} held the field.`;
        return `${andList(won)} ${state.mode === 'spar' ? `win${won.length > 1 ? '' : 's'} the spar` : 'won the fight'}.${ran.length ? ` ${andList(ran)} fled.` : ''}`;
    }
    const youLost = state.over.loser === 'player';
    if (state.over.fled) return youLost ? 'You got away.' : 'They ran. The field is yours.';
    if (state.fighters.player?.fled) return youLost ? 'You got away; your side fell.' : 'You got away, and your side won.';
    return state.mode === 'spar'
        ? (youLost ? 'You yield.' : 'They yield.')
        : (youLost ? 'You fall.' : 'The fight is yours.');
}

/** The after-action report, as plain text for the chat. */
function reportText() {
    const { state, type } = session;
    const players = state.order.map(id => state.fighters[id]).filter(f => f.side === 'player');
    const foes = state.order.map(id => state.fighters[id]).filter(f => f.side === 'foe');
    const lost = state.over.loser === 'player' ? players : foes;
    const won = state.over.loser === 'player' ? foes : players;
    const names = (list) => list.map(f => f.name).join(' and ');
    const lines = [];
    lines.push(`[Combat report: ${state.mode === 'spar' ? 'sparring match' : 'fight'}, ${names(players)} against ${names(foes)}, ${type.name}]`);
    const rounds = `${state.round} round${state.round === 1 ? '' : 's'}`;
    const ran = [...players, ...foes].filter(f => f.fled);
    const fell = lost.filter(f => !f.fled);
    if (state.over.fled) {
        lines.push(`Result: ${names(lost.filter(f => f.fled))} fled from ${names(won)} after ${rounds}.${fell.length ? ` ${names(fell)} fell.` : ''}`);
    } else {
        lines.push(`Result: ${names(won)} won after ${rounds}. ${names(fell.length ? fell : lost)} ${state.mode === 'spar' ? 'yielded' : 'fell'}.`);
        if (ran.length) lines.push(`${names(ran)} fled the fight.`);
    }
    if (session.died?.size) lines.push(deathWord([...session.died].map(id => state.fighters[id].name)));
    for (const f of [...players, ...foes]) {
        const parts = [];
        for (const [role, pool] of Object.entries(f.view.pools)) {
            parts.push(`${pool.label} ${asPercent(role) ? `${percentOf(pool.cur, pool.max)}%` : `${Math.round(pool.cur)}/${pool.max}`}`);
        }
        lines.push(`${f.name}${f.weaponName ? ` (${f.weaponName})` : ''}: ${parts.join(', ')}.`);
    }
    // No XP or level lines here: the story is never told numbers or levels. Level-ups go on their own, in plain words (see awardXp).
    lines.push('Blow by blow:');
    for (const event of state.log) lines.push(`- ${describe(event)}`);
    return lines.join('\n');
}

const deathWord = (names) => `${andList(names)} died in this fight. ${names.length > 1 ? 'Their deaths are' : 'This death is'} real and final.`;

/** Who went down in a real fight and has a name: the player and anybody with a card. Nobody in a spar, and never a nameless enemy. */
function downInFight() {
    const { state } = session;
    if (state.mode === 'spar') return [];
    return state.order.map(id => state.fighters[id]).filter(f => !f.fled && f.view.pools.health?.cur <= 0 && (f.id === 'player' || (session.records.get(f.id) && !isGeneric(session.records.get(f.id)))));
}

/**
 * Under the result of a real fight that somebody went down in: did they die? They recover unless you say so. The story and
 * Cognition hear it. Null when everybody is still standing.
 */
function fallenBox() {
    const down = downInFight();
    if (!down.length) return null;
    if (!session.died) session.died = new Set();
    const box = el('div', 'snpc-fight-fallen');
    box.append(el('small', 'notes', 'Did anyone die? They recover, unless you say so.'));
    for (const f of down) {
        const row = el('div', 'snpc-fight-fallen-row');
        const pick = el('div', 'snpc-fight-fallen-pick');
        pick.setAttribute('role', 'radiogroup');
        pick.setAttribute('aria-label', f.name);
        for (const [label, died] of [['Recovers', false], ['Died', true]]) {
            const on = session.died.has(f.id) === died;
            const b = el('button', `menu_button${on ? ' is-chosen' : ''}${died ? ' is-death' : ''}`, label);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(on));
            b.addEventListener('click', () => sayDied(f, died));
            pick.append(b);
        }
        row.append(el('b', '', f.name), pick);
        box.append(row);
    }
    return box;
}

function sayDied(fighter, died) {
    if (!session || session.died.has(fighter.id) === died) return;
    const { state } = session;
    const foes = state.order.map(id => state.fighters[id]).filter(f => f.side !== fighter.side).map(f => f.name);
    if (died) {
        session.died.add(fighter.id);
        noteDeaths([fighter.name], { by: 'battle', fight: session.talkId, from: `in the fight against ${andList(foes)}` });
    } else {
        session.died.delete(fighter.id);
        forgetFightDeaths(session.talkId, fighter.name);
    }
    // The report still waits: it is written again. It went out already: the story hears the rest on its own.
    if (resultStatus('combat').pending) { session.reported = false; postReport(); return; }
    if (session.kept) queueResult('combat', died ? `[After the fight] ${deathWord([fighter.name])}` : `[After the fight] ${fighter.name} survived after all.`);
    draw();
}

/**
 * Keeps the fight's result for the story. It goes into the prompt of a story reply, the way the phone's texts do
 * (see src/result-runtime.js and the Combat tab in Modules); it is not posted in the chat.
 * @param {{ force?: boolean }} [options] force is the button: ask for it to go with the next reply.
 */
async function postReport({ force = false } = {}) {
    if (!session || session.posting) return;
    if (session.reported && !force) return;
    session.posting = true;
    const text = reportText()
        .replace(/\|/g, '/')
        .replace(/\{\{/g, '{ {')
        .replace(/\}\}/g, '} }');
    try {
        const kept = queueResult('combat', text, { force });
        session.reported = true;
        session.kept = kept;
        if (force) {
            if (kept) { armResult('combat', true); toastr.info('The next story reply will carry the combat result.', PRODUCT_NAME); }
            else toastr.warning('Could not keep the combat result for the story.', PRODUCT_NAME);
        }
    } catch (err) {
        console.error('[Worldkit] combat result failed', err);
        toastr.error('Could not keep the combat result for the story.', PRODUCT_NAME);
        if (session) session.failed = true;
    }
    if (session) session.posting = false;
    draw();
}

function drawBattle(body) {
    if (session.spectator) { drawWatch(body); return; }
    const { state, type } = session;
    if (session.map) { if (!session.map.root.isConnected) body.append(session.map.root); }
    else if (state.order.length > 2) {
        // A team fight (fork): your side and theirs, in two columns, as when watching.
        const teams = el('div', 'snpc-fight-teams');
        for (const [side, title] of [['player', 'Your side'], ['foe', 'Their side']]) {
            const col = el('div', 'snpc-fight-team');
            col.append(el('div', 'snpc-fight-team-title', `${title} (${living(state, side).length} standing)`));
            for (const id of state.order.filter(x => state.fighters[x].side === side)) col.append(fighterCard(state.fighters[id]));
            teams.append(col);
        }
        body.append(teams);
    } else {
        const head = el('div', 'snpc-fight-sides');
        const ids = state.order.slice().sort((a, b) => (state.fighters[a].side === 'player' ? -1 : 1) - (state.fighters[b].side === 'player' ? -1 : 1));
        ids.forEach((id, i) => {
            if (i === 1) head.append(el('div', 'snpc-fight-vs', 'VS'));
            head.append(fighterCard(state.fighters[id]));
        });
        body.append(head);
    }
    const rules = [state.crowding ? 'crowding' : '', state.aiFlee ? 'fighters may run' : ''].filter(Boolean);
    if (rules.length) body.append(el('small', 'snpc-fight-order', `Rules: ${rules.join(', ')}.`));

    if (session.spectators?.length) body.append(el('small', 'snpc-fight-order', `Watching: ${session.spectators.join(', ')}.`));
    if (session.pace && !session.map) body.append(el('small', 'snpc-fight-order', `${session.pace.label} fight, aiming for about ${Math.round(session.pace.target)} turns.`));
    const order = el('small', 'snpc-fight-order');
    if (!session.map) order.textContent = 'Order: ' + state.order
        .map(id => `${state.fighters[id].name} ${Math.round(state.initiative[id])}`)
        .join(' · ') + `  ·  round ${state.round}`;
    body.append(order);

    const log = el('div', 'snpc-fight-log');
    const lines = state.over ? state.log : state.log.slice(-12);
    if (!lines.length) log.append(el('p', 'notes', 'The fight is on. Take your turn.'));
    for (const event of lines) log.append(el('p', '', describe(event)));
    body.append(log);
    log.scrollTop = log.scrollHeight;
    // The last blow is shown before the result is.
    if (session.map?.busy()) return;

    if (state.over && session.mission) {
        const end = el('div', 'snpc-fight-result');
        end.append(el('p', 'snpc-fight-end', outcomeWord(state)));
        for (const line of xpLines()) end.append(el('small', 'snpc-fight-xp', line));
        const back = el('button', 'menu_button', 'Back to the mission');
        back.type = 'button';
        back.addEventListener('click', () => { const { onBack } = session.mission; const figures = takeFigures(panel?.querySelector('.wk-map-field')); closeFight(); onBack?.(figures); });
        const row = el('div', 'snpc-fight-actions');
        row.append(back);
        const box = el('div', 'snpc-fight-over');
        box.append(end, row);
        if (session.map) session.map.result(box); else body.append(box);
        return;
    }
    if (state.over) {
        const end = el('div', 'snpc-fight-result');
        end.append(el('p', 'snpc-fight-end', outcomeWord(state)));
        for (const line of xpLines()) end.append(el('small', 'snpc-fight-xp', line));
        end.append(el('small', 'notes', session.posting ? 'Keeping the combat result...'
            : session.reported ? (session.kept ? (resultStatus('combat').pending ? 'The combat result is waiting to go to the story (Modules, Combat has the settings).' : 'The combat result went to the story.') : 'The combat result is not being sent to the story (it is off in Modules, Combat).')
            : 'The combat result has not been kept.'));
        const fallen = fallenBox();
        if (fallen) end.append(fallen);
        const row = el('div', 'snpc-fight-actions');
        if (!session.posting) {
            const post = el('button', 'menu_button', 'Send result to the story');
            post.type = 'button';
            post.title = 'Put the result in the prompt of the next story reply now, whatever the mode is.';
            post.addEventListener('click', () => { session.failed = false; postReport({ force: true }); });
            row.append(post);
        }
        const again = el('button', 'menu_button', 'New fight');
        again.type = 'button';
        again.addEventListener('click', () => { stopArt(); keepTalk(); session?.map?.destroy(); session = null; draw(); });
        row.append(again);
        const box = el('div', 'snpc-fight-over');
        box.append(end, row);
        if (session.map) session.map.result(box); else body.append(box);
        if (!session.failed) postReport();
        return;
    }

    if (session.map) return;
    const actor = currentActor(state);
    if (!actor) return;
    if (actor.id !== 'player') {
        // Say whose turn it is and let the player start it, so nothing happens unseen. Allies (fork)
        // choose for themselves, the same way.
        const first = !state.log.length;
        const who = actor.side === 'player' ? `${actor.name} (with you)` : actor.name;
        body.append(el('p', 'snpc-fight-turn', first ? `${who} goes first.` : `${who}'s turn.`));
        const go = el('button', 'menu_button', first ? 'Begin' : 'Continue');
        go.type = 'button';
        go.addEventListener('click', () => { const turn = playOneFoe(); draw(); showArt(turn); lineAfterTurn(turn); watcherLine(turn); });
        const row = el('div', 'snpc-fight-actions');
        row.append(go);
        body.append(row);
        return;
    }
    const foes = living(state, 'foe');
    // Several foes (fork): the player picks whom to go for; the pick stays until they fall.
    const target = foes.find(f => f.id === session.targetId) || foes[0];
    if (!target) return;
    session.targetId = target.id;
    body.append(el('p', 'snpc-fight-turn', `${state.log.length ? 'Your turn' : 'You go first'}, against ${target.name}.`));
    if (foes.length > 1) {
        const aim = el('label', 'snpc-fight-field snpc-fight-target', 'Target');
        const pick = el('select', 'text_pole');
        for (const f of foes) pick.append(new Option(`${f.name} (${standing(f)})`, f.id));
        pick.value = target.id;
        pick.addEventListener('change', () => { session.targetId = pick.value; draw(); });
        aim.append(pick);
        body.append(aim);
    }
    const row = el('div', 'snpc-fight-actions');
    const mine = offeredActions(type, actor.view, actor.weapon, activeAbilities(actor), state.mode, actor.loadout, { generic: true, fighter: actor });
    if (!mine.length) row.append(el('p', 'notes', 'These world rules have no actions.'));
    for (const action of mine) {
        let affordable = canPay(actor.view, action);
        const fullHealth = action.key === 'heal' && actor.view.pools.health && actor.view.pools.health.cur >= actor.view.pools.health.max;
        if (fullHealth || action.locked) affordable = false;
        const button = el('button', `menu_button${action.ability ? ' is-ability' : ''}`, action.label);
        button.type = 'button';
        button.disabled = !affordable;
        const tip = [action.desc, ...(action.ability ? abilityFactLines(type, action, { onMap: false }) : [areaText(action)]), action.cost?.amount ? `Costs ${action.cost.amount} ${type.pools.find(p => p.role === action.cost.pool)?.label || action.cost.pool}.` : ''].filter(Boolean).join(' ');
        if (tip) button.title = tip;
        if (action.locked) button.title = action.locked;
        else if (fullHealth) button.title = 'You are not hurt.';
        else if (!affordable && action.cost?.amount) button.title = `Needs ${action.cost.amount} ${type.pools.find(p => p.role === action.cost.pool)?.label || action.cost.pool}. ${tip}`;
        button.addEventListener('click', () => {
            const result = takeTurn(type, state, action.key, target.id);
            if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
            persistAll();
            draw();
            showArt({ actor, events: result.events || [] });
            watcherLine({ actor, events: result.events || [] });
        });
        row.append(button);
    }
    // Guarding a friend: one button for each ally still standing. Same lock as a brace or a dodge.
    const lock = defensiveLocked(actor);
    for (const friend of living(state, 'player').filter(f => f.id !== actor.id && !f.fled)) {
        const button = el('button', 'menu_button is-guard', `Guard ${friend.name}`);
        button.type = 'button';
        button.disabled = Boolean(lock);
        button.title = lock || `Stand in front of ${friend.name}. Until your next turn, blows aimed at them are rolled against you instead (your defense and defending abilities), and the first is braced.`;
        button.addEventListener('click', () => {
            const result = takeTurn(type, state, 'guard', friend.id);
            if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
            persistAll();
            draw();
            showArt({ actor, events: result.events || [] });
            watcherLine({ actor, events: result.events || [] });
        });
        row.append(button);
    }
    // Rallies and dances: one button for each friend they can be done for.
    for (const support of supportsOf(actor, state.mode)) {
        for (const friend of living(state, 'player').filter(f => f.id !== actor.id && !f.fled)) {
            const why = supportBlocked(state, actor, support, friend);
            const button = el('button', 'menu_button is-ability is-support', `${support.label}: ${friend.name}`);
            button.type = 'button';
            button.disabled = Boolean(why);
            button.title = why || `${support.desc} Takes your turn.`;
            button.addEventListener('click', () => {
                const result = takeTurn(type, state, support.key, friend.id);
                if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
                persistAll();
                draw();
                showArt({ actor, events: result.events || [] });
                watcherLine({ actor, events: result.events || [] });
            });
            row.append(button);
        }
    }
    // The tool belt (fork): one use per turn, in place of an attack. Uses come back after the fight.
    for (const tool of toolActions(state, actor)) {
        const button = el('button', 'menu_button is-tool', `${tool.name} ×${tool.uses}`);
        button.type = 'button';
        button.disabled = !tool.usable;
        button.title = tool.usable ? `${tool.verb} ${tool.name}${tool.needsTarget ? ` at ${target.name}` : ''}. Takes your turn.` : tool.reason;
        button.addEventListener('click', () => {
            const result = takeTurn(type, state, tool.key, tool.needsTarget ? target.id : actor.id);
            if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
            persistAll();
            draw();
            showArt({ actor, events: result.events || [] });
            watcherLine({ actor, events: result.events || [] });
        });
        row.append(button);
    }
    // Running away (fork): real fights only. The chance is shown before the try.
    const odds = fleeChance(type, state, actor);
    if (odds) {
        const run = el('button', 'menu_button is-flee', `Run (${odds.chance}%)`);
        run.type = 'button';
        run.title = `Try to get away. ${odds.quickest ? `${odds.quickest.name} is the quickest after you. ` : ''}A narrow escape can cost a parting blow; a failed try loses the turn, but the next is easier.`;
        run.addEventListener('click', () => {
            const result = attemptFlee(type, state);
            if (!result.ok) { toastr.warning(result.reason, PRODUCT_NAME); return; }
            persistAll();
            draw();
            const turn = { actor, events: result.events || [] };
            showArt(turn);
            fleeReaction(turn);
            watcherLine(turn);
        });
        row.append(run);
    }
    const yieldBtn = el('button', 'menu_button', state.mode === 'spar' ? 'Yield' : 'Fall back');
    yieldBtn.type = 'button';
    yieldBtn.addEventListener('click', () => {
        actor.down = true;
        skipTurn(state, `${actor.name} yields.`);
        persistAll();
        draw();
    });
    row.append(yieldBtn);
    body.append(row);
}

/** The battlefield the next fight is on, or null for the turn list. When any will do it is rolled here, so what is shown is what is fought on. */
function nextMap() {
    const value = combatPrefs().playMap;
    if (value === NO_MAP) return null;
    const maps = allMaps();
    const picked = value && maps.find(m => m.id === value);
    if (picked) return picked;
    const rolled = maps.find(m => m.id === rolledMap) || pickMap(maps, '');
    rolledMap = rolled?.id || '';
    return rolled;
}

/** The computer needs a foe for you: who was last picked, or whoever the scene suggests. '' is nobody with a card. */
function firstFoe(foes, suggested, classes) {
    const kept = playPick.first;
    if (kept !== undefined && (kept === '' ? classes.length : foes.some(f => f.id === kept))) return kept;
    return (foes.find(f => keyOf(f) === suggested) || foes[0])?.id || '';
}

/**
 * Who is on the two sides as picked, for the screen that sets a fight up. Each side: { title, people, room, add }, each
 * of its people: { id (in the fight), record, swap?, drop? (may say whom to show next), pick? (their row of generic enemies) }.
 */
function setupSides(type, player, foes, suggested, classes) {
    if (setupMode === 'watch') {
        const cast = watchCast(player, foes);
        tidyPicks(cast);
        const byId = new Map(cast.map(r => [r.id, r]));
        const used = new Set([...watchPick.a, ...watchPick.b]);
        const side = (key, title) => ({
            title, cast, used, room: watchPick[key].length < MAX_TEAM && cast.some(r => !used.has(r.id)),
            add: (id) => { watchPick[key].push(id); return `${key}${watchPick[key].length}`; },
            people: watchPick[key].map((id, slot) => ({
                id: `${key}${slot + 1}`, record: byId.get(id),
                swap: (to) => { watchPick[key][slot] = to; },
                drop: watchPick[key].length > 1 ? () => { watchPick[key].splice(slot, 1); } : null,
            })),
        });
        return { player: side('a', 'Team A'), foe: side('b', 'Team B') };
    }
    const byId = new Map(foes.map(r => [r.id, r]));
    const tidy = (list, banned) => list.filter((id, i) => byId.has(id) && !banned.has(id) && list.indexOf(id) === i).slice(0, MAX_TEAM - 1);
    let first = firstFoe(foes, suggested, classes);
    playPick.foes = tidy(playPick.foes, new Set([first]));
    if (!first && playPick.foes.length) first = playPick.first = playPick.foes.shift();
    playPick.allies = tidy(playPick.allies, new Set([first, ...playPick.foes]));
    playPick.generic = tidyGenericPicks(playPick.generic, classes);
    const line = [first, ...playPick.foes].filter(Boolean);
    const setLine = (ids) => { playPick.first = ids[0] || ''; playPick.foes = ids.slice(1); };
    const used = new Set([...line, ...playPick.allies]);
    const generics = expandGenericPicks(playPick.generic, classes, type,
        { taken: [player.name, ...foes.map(f => f.name)], limit: MAX_GENERIC_SIDE - line.length, imageOf: (classId) => enemyPortraitUrl(type.id, classId) });
    // One generic enemy fewer, counted from those on the field; another of its type is shown next, if there is one.
    const dropGeneric = (classId) => {
        const left = generics.filter(r => r.classId === classId).length - 1;
        playPick.generic = playPick.generic.filter(p => p.classId !== classId || left > 0);
        const pick = playPick.generic.find(p => p.classId === classId);
        if (pick) pick.count = left;
        return pick ? `${GENERIC_ID_PREFIX}${classId}:${left}` : '';
    };
    const free = foes.some(r => !used.has(r.id));
    return {
        player: {
            title: 'Your side', cast: foes, used, room: playPick.allies.length < MAX_TEAM - 1 && free,
            add: (id) => { playPick.allies.push(id); return id; },
            people: [{ id: 'player', record: player }, ...playPick.allies.map((id, slot) => ({
                id, record: byId.get(id), swap: (to) => { playPick.allies[slot] = to; }, drop: () => { playPick.allies.splice(slot, 1); },
            }))],
        },
        foe: {
            title: 'Their side', cast: line.length < MAX_TEAM ? foes : [], used, classes, room: (line.length < MAX_TEAM && free) || (classes.length > 0 && line.length + genericCount(playPick.generic) < MAX_GENERIC_SIDE),
            add: (id) => { setLine([...line, id]); return id; },
            addClass: (classId) => {
                const had = playPick.generic.find(p => p.classId === classId && p.count < MAX_GENERIC_COUNT);
                if (had) had.count++; else playPick.generic.push({ classId, count: 1 });
                // The id expandGenericPicks gives the newest of its class.
                return `${GENERIC_ID_PREFIX}${classId}:${genericCount(playPick.generic.filter(p => p.classId === classId))}`;
            },
            dropClass: (classId) => { playPick.generic = playPick.generic.filter(p => p.classId !== classId); },
            people: [
                ...line.map((id, slot) => ({
                    id, record: byId.get(id), swap: (to) => setLine(line.map((x, i) => (i === slot ? to : x))), drop: () => setLine(line.filter(x => x !== id)),
                })),
                ...generics.map(record => ({ id: record.id, record, pick: playPick.generic.find(p => p.classId === record.classId), drop: () => dropGeneric(record.classId) })),
            ],
        },
    };
}

/**
 * The screen a fight is set up on, to fight or to watch: the battlefield with everybody where they will start, and
 * beside it whoever was tapped, with their weapon and tools. Nothing has begun until Start battle.
 */
function drawSetup(body) {
    const type = activeCombatType();
    const { player, foes, suggested } = type ? roster() : {};
    // Generic enemies (fork): classes with no character card, picked by how many of each.
    const classes = type ? genericClasses(type.id) : [];
    const problem = !type ? 'Pick world rules for this world in World Management, then come back.'
        : !player ? 'There is no persona to fight as yet.'
            : !foes.length && !classes.length ? 'There are no characters to fight. You can also add generic enemies under Modules, Combat, Generic Enemies.' : '';
    if (problem) { ready = null; body.append(el('p', 'notes', problem)); return; }

    { const warn = buildPersonaWarning(); if (warn) body.append(warn); }
    const button = (text, title, onClick, className = '') => {
        const b = el('button', `menu_button ${className}`.trim(), text);
        b.type = 'button';
        if (title) b.title = title;
        b.addEventListener('click', onClick);
        return b;
    };
    const modes = el('div', 'snpc-fight-modes');
    for (const [id, text, tip] of [['play', 'Fight', 'You take the turns'], ['watch', 'Watch', 'Pick two teams and spectate, talking to the fighters as it goes']]) {
        modes.append(button(text, tip, () => { setupMode = id; setupShown = ''; draw(); }, setupMode === id ? 'is-active' : ''));
    }
    modes.append(el('span', 'snpc-fight-type', type.name));
    body.append(modes);
    const watch = setupMode === 'watch';
    if (watch && watchCast(player, foes).length < 2) {
        ready = null;
        body.append(el('p', 'notes', 'Watching needs at least two characters.'));
        return;
    }

    const sides = setupSides(type, player, foes, suggested, classes);
    const everyone = [...sides.player.people, ...sides.foe.people];
    const adding = setupShown === '+player' ? 'player' : setupShown === '+foe' ? 'foe' : '';
    if (adding && !sides[adding].room) setupShown = '';
    if (!setupShown.startsWith('+') && !everyone.some(p => p.id === setupShown)) setupShown = everyone[0].id;
    const show = (id) => { setupShown = id; draw(); };

    /* ---- the stakes and the rest, which the fight is made of ---- */
    const guard = type.pools.some(p => p.role === 'guard');
    const levels = difficultyRows(type);
    const wanted = watch ? watchPick.mode : playPick.stakes || combatPrefs().playStakes || 'spar';
    const mode = guard && wanted === 'spar' ? 'spar' : 'fight';
    // The level last chosen, if this world has it; otherwise the even one.
    const level = levels.find(r => String(r.level) === String(playPick.diff || combatPrefs().playDifficulty)) || levels.find(r => !(Number(r.mod) || 0)) || levels[0];
    const pick = watch ? watchPick : playPick;
    const cast = watch ? watchCast(player, foes) : foes;
    const spectators = () => chosenSpectators(cast, everyone.map(p => p.record));
    const people = [...sides.player.people.map(p => ({ ...p, side: 'player' })), ...sides.foe.people.map(p => ({ ...p, side: 'foe' }))]
        .map(p => ({ id: p.id, name: keyOf(p.record) || 'You', side: p.side, basic: !isGeneric(p.record), data: startData(p.record, type) }));
    const foeRecords = sides.foe.people.map(p => p.record);
    const allyRecords = sides.player.people.slice(1).map(p => p.record);
    // Kept as one object from drawing to drawing: what was said before the fight, and a reply on its way, hang on it.
    ready = Object.assign(ready || {}, {
        type, mode, watch, player, crowding: pick.crowding, aiFlee: pick.aiFlee, spectators: spectators(),
        foe: foeRecords[0] || null, allies: allyRecords, more: foeRecords.slice(1),
        diffMod: watch ? 0 : Number(level?.mod) || 0, diffLevel: watch ? 0 : Number(level?.level) || 0,
        a: sides.player.people.map(p => p.record), b: foeRecords,
    });

    /* ---- the battlefield ---- */
    const stage = el('div', 'snpc-fight-stage');
    const value = combatPrefs().playMap;
    const map = nextMap();
    const choose = (id) => { combatPrefs().playMap = id; rolledMap = ''; saveSettings(); draw(); };
    const choices = ['', ...allMaps().map(m => m.id), NO_MAP];
    const at = Math.max(0, choices.indexOf(value));
    const step = (by) => choose(choices[(at + by + choices.length) % choices.length]);
    const names = el('select', 'text_pole');
    names.setAttribute('aria-label', 'Battlefield');
    names.append(new Option('Any battlefield', ''), ...allMaps().map(m => new Option(m.name, m.id)), new Option('No map: take turns in a list', NO_MAP));
    names.value = choices[at];
    names.addEventListener('change', () => choose(names.value));
    const bar = el('div', 'snpc-fight-stage-bar');
    bar.append(button('‹', 'The battlefield before', () => step(-1)), names, button('›', 'The next battlefield', () => step(1)));
    if (!at) bar.append(button('Another', 'Rolls for another battlefield', () => { const was = rolledMap; for (let i = 0; i < 20 && rolledMap === was; i++) { rolledMap = ''; nextMap(); } draw(); }));
    const state = people.some(p => p.side === 'foe') ? startFight(type, people, { mode, seed: setupSeed }) : null;
    stage.append(bar, setupBoard({
        type, state, map, shown: setupShown,
        person: (id) => { const r = everyone.find(p => p.id === id)?.record; return { names: [r?.name, r?.className, r?.like], words: lookWords(r), portrait: typeof r?.imageUrl === 'string' ? r.imageUrl : '' }; },
        onPick: show,
        add: { player: sides.player.room ? () => show('+player') : null, foe: sides.foe.room ? () => show('+foe') : null },
        alone: state ? null : { id: 'player', name: player.name || 'You' },
    }));
    stage.append(el('small', 'notes', !map ? 'Without a map everybody takes turns in a list.' : `${!at ? `${map.name}. ` : ''}${type.id === 'bleach' ? 'The rank in Hohō, Sonído or Hirenkyaku says how many steps somebody takes. From B they walk on air, over water and mountains; from S enemies cannot block them.' : 'MOV on the sheet says how many steps somebody takes. Forests cost 2; only flyers cross mountains and water.'}`));

    /* ---- whoever was tapped ---- */
    const who = el('div', 'snpc-fight-weapon-edit snpc-fight-who');
    if (setupShown.startsWith('+')) {
        const side = sides[setupShown.slice(1)];
        who.classList.add(setupShown === '+foe' ? 'is-foe' : 'is-player');
        who.append(el('div', 'snpc-fight-weapon-title', `Add to: ${side.title}`));
        const open = side.cast.filter(r => !side.used.has(r.id));
        if (open.length) {
            const select = charSelect(open, type, '');
            select.prepend(Object.assign(new Option('Pick somebody...', ''), { selected: true }));
            select.options[0].dataset.fixed = '1';
            select.addEventListener('change', () => { if (select.value) show(side.add(select.value)); });
            who.append(select);
            if (setupShown === '+player' && !watch) who.append(el('small', 'notes', 'On a map you steer everybody on your side. In a list they take their own turns.'));
        }
        who.append(button('Done', '', () => show(everyone[0].id)));
    } else {
        const p = everyone.find(x => x.id === setupShown);
        const mine = sides.player.people.includes(p);
        const side = mine ? sides.player : sides.foe;
        who.classList.add(mine ? 'is-player' : 'is-foe');
        const title = el('div', 'snpc-fight-who-head');
        title.append(el('b', '', keyOf(p.record) || 'You'), el('small', 'notes', side.title));
        if (p.drop) title.append(button('Take out', `Takes ${keyOf(p.record) || p.record.name} out of the fight`, () => { setupShown = p.drop() || ''; draw(); }));
        who.append(title);
        if (p.swap) {
            const label = el('label', 'snpc-fight-field', 'Who');
            const select = charSelect(side.cast.length ? side.cast : foes, type, p.record.id, side.used);
            select.addEventListener('change', () => { p.swap(select.value); if (!watch) setupShown = select.value; draw(); });
            label.append(select);
            who.append(label);
        }
        if (p.pick) {
            const label = el('label', 'snpc-fight-field', `How many: ${p.record.className}`);
            const count = el('input', 'text_pole');
            Object.assign(count, { type: 'number', min: '0', max: String(MAX_GENERIC_COUNT), value: String(p.pick.count) });
            count.addEventListener('change', () => {
                const n = Math.floor(Number(count.value)) || 0;
                if (n > 0) p.pick.count = n; else playPick.generic.splice(playPick.generic.indexOf(p.pick), 1);
                draw();
            });
            label.append(count);
            who.append(label);
        }
        if (p.id === 'player' && !hasTypeData(player, type.dataKey)) who.append(el('small', 'notes', 'You have no combat sheet for this world yet: make one below.'));
        who.append(isGeneric(p.record) ? genericGearNote(p.record, type) : renderLoadoutPicker(p.record, type, { mode, onChange: () => draw() }));
    }

    // Generic enemies (no character card) have a list of their own, there whoever was tapped and apart from the characters and their search.
    let enemies = null;
    if (sides.foe.addClass) {
        enemies = el('div', 'snpc-fight-add-enemy');
        const label = el('label', 'snpc-fight-field', 'Add a generic enemy');
        const full = foeRecords.length >= MAX_GENERIC_SIDE;
        const select = el('select', 'text_pole');
        select.append(new Option(!classes.length ? 'None yet: make some under Modules, Combat, Enemies' : full ? `Their side is full (${MAX_GENERIC_SIDE})` : 'Pick a type of enemy...', ''));
        for (const c of classes) { const o = new Option(c.name, c.id); o.title = c.note || ''; select.append(o); }
        select.disabled = !classes.length || full;
        select.addEventListener('change', () => { if (select.value) show(sides.foe.addClass(select.value)); });
        label.append(select);
        enemies.append(label);
        // Those already added, each type with a button that takes it out again.
        for (const pick of playPick.generic) {
            const name = classes.find(c => c.id === pick.classId)?.name || '';
            const row = el('div', 'snpc-fight-generic-row');
            row.append(el('span', '', `${name} × ${pick.count}`),
                button(pick.count > 1 ? 'Take out all' : 'Take out', `Takes every ${name} out of the fight`, () => { sides.foe.dropClass(pick.classId); draw(); }));
            enemies.append(row);
        }
    }

    /* ---- what is seldom changed ---- */
    const options = el('details', 'snpc-fight-options');
    options.open = optionsOpen;
    options.addEventListener('toggle', () => { optionsOpen = options.open; });
    const said = [mode === 'spar' ? 'Spar' : 'Fight', watch || !level ? '' : `level ${level.level}`, pick.crowding ? 'crowding' : '', pick.aiFlee ? 'fighters may run' : '', ready.spectators.length ? `${ready.spectators.length} watching` : ''].filter(Boolean);
    options.append(el('summary', '', `Options: ${said.join(', ')}`));
    const field = (text, select, onChange) => {
        const label = el('label', 'snpc-fight-field', text);
        select.addEventListener('change', () => { onChange(select.value); draw(); });
        label.append(select);
        options.append(label);
    };
    const stakes = el('select', 'text_pole');
    stakes.append(new Option('Spar: guard, then yield', 'spar'), new Option('Fight: health', 'fight'));
    stakes.options[0].disabled = !guard;
    stakes.value = mode;
    field('Stakes', stakes, (v) => { if (watch) watchPick.mode = v; else { playPick.stakes = v; combatPrefs().playStakes = v; saveSettings(); } });
    if (!watch && level) {
        const diff = el('select', 'text_pole');
        for (const r of levels) { const mod = Number(r.mod) || 0; diff.append(new Option(`Level ${r.level}${mod ? ` (${mod > 0 ? '+' : ''}${mod})` : ''}`, String(r.level))); }
        diff.value = String(level.level);
        field('Difficulty', diff, (v) => { playPick.diff = v; combatPrefs().playDifficulty = v; saveSettings(); });
    }
    const rules = ruleChecks(pick);
    rules.addEventListener('change', () => draw());
    options.append(rules);
    // Condition: what each of them is carrying in from earlier fights.
    const statusBox = el('div', 'snpc-fight-status');
    const check = button('Check status', '', () => {
        statusBox.replaceChildren();
        for (const { record } of everyone.filter(p => !isGeneric(p.record))) {
            statusBox.append(el('div', 'snpc-fight-status-row', `${keyOf(record) || 'You'}: ${healthText(record, type)}`));
        }
        if (everyone.some(p => isGeneric(p.record))) statusBox.append(el('div', 'snpc-fight-status-row', 'Generic enemies always start at full health.'));
    });
    const reset = button('Reset status', healthFromVitals() ? 'Puts everybody here back to full health (Vitals 100 in this chat). For when you are testing.' : 'Puts everybody here back to full health (S+). For when you are testing.', () => { resetStatus(type, everyone.map(p => p.record)); check.click(); });
    const condition = el('div', 'snpc-fight-actions');
    condition.append(check, reset);
    options.append(condition, statusBox);
    const rival = !watch && ready.foe && !isGeneric(ready.foe) ? ready.foe : null;
    if (rival) {
        const row = el('div', 'snpc-fight-history');
        row.append(el('small', 'snpc-fight-pace', `Against ${keyOf(rival)}: ${tallyText(tallyAgainst(keyOf(rival)))}.`), button('History', '', () => openRivalryEditor(keyOf(rival))));
        options.append(row);
    }
    const fighting = new Set(everyone.map(p => p.record.id));
    drawSpectatorPicker(options, cast.filter(r => !fighting.has(r.id)), () => { if (ready) ready.spectators = spectators(); });

    /* ---- how it will go, and off ---- */
    const foot = el('div', 'snpc-fight-foot');
    const words = [];
    if (state) {
        if (!watch) {
            // How hard this fight is, from level and the gap between their stats and yours.
            const r = hasBody(type, people) ? calibrate(type, people, { mode }) : rate(type, people);
            words.push(`${r.label}: about ${mode === 'spar' && !r.scale ? Math.max(2, Math.round(r.turns * SPAR_SHARE)) : Math.round(r.turns)} turns.`);
            // A world with an elemental wheel (Black Clover): how the two affinities meet. Nothing for the others.
            const wheel = wheelNote(type, project(people[0].data, type), project(people.find(p => p.side === 'foe').data, type), player.name || 'You', ready.foe.name);
            if (wheel) words.push(wheel);
        }
        const n = sides.player.people.length;
        const m = sides.foe.people.length;
        if (n > 1 || m > 1) words.push(`${n} against ${m}.${n !== m ? ' The side with fewer fighters has its back to the wall: a small edge for each foe more than it has friends.' : ''}`);
        const want = genericCount(playPick.generic);
        const came = foeRecords.filter(isGeneric).length;
        if (!watch && want > came) words.push(`Only ${came} of ${want} generic enemies can join: at most ${MAX_GENERIC_SIDE} on that side.`);
    } else words.push('Tap + at the top of the battlefield to add somebody to fight.');
    const start = button('Start battle', '', () => (watch ? beginWatch() : beginFight()), 'snpc-fight-start');
    // Nobody fights without a sheet: it is made here first.
    const gate = sheetGate(type, everyone.map(p => p.record), { level: Number(project(getTypeData(everyone[1]?.record, type.dataKey), type).metaRole('level')) || 1, onDone: () => draw() });
    start.disabled = !state || Boolean(ready.talking) || Boolean(gate);
    if (gate) { start.title = 'Make the combat sheets above first.'; }
    foot.append(start, el('small', 'snpc-fight-pace', words.join(' ')));

    const side = el('div', 'snpc-fight-side');
    side.append(who, ...(enemies ? [enemies] : []), options);
    const both = el('div', 'snpc-fight-setup');
    both.append(stage, side);
    body.append(both, ...(gate ? [gate] : []), foot);
    // Search and sort for every list of characters on this screen: it follows them as they are drawn.
    if (body.querySelector('select[data-chars]')) attachCharacterFinder(body, { place: (find) => who.prepend(find) });
}

/** A list of characters, those already fighting greyed out. */
function charSelect(cast, type, value, used = new Set()) {
    const select = el('select', 'text_pole');
    select.dataset.chars = '1';   // the search and sort bar orders and filters this list
    for (const r of cast) {
        const option = new Option(keyOf(r) + (hasTypeData(r, type.dataKey) ? '' : ' (no sheet yet)'), r.id);
        option.disabled = used.has(r.id) && r.id !== value;
        select.append(option);
    }
    if (value) select.value = value;
    return select;
}

/**
 * The fighters as startFight takes them. Their weapons come from their own sheets. With a team
 * (fork), allies join the player's side and further foes the other, each under their own id.
 */
function peopleFor(type, player, foe, allies = [], more = []) {
    return [
        { id: 'player', name: player.name || 'You', side: 'player', basic: true, data: startData(player, type) },
        ...allies.map(r => ({ id: r.id, name: keyOf(r), side: 'player', basic: !isGeneric(r), data: startData(r, type) })),
        { id: foe.id, name: keyOf(foe), side: 'foe', basic: !isGeneric(foe), data: startData(foe, type) },
        ...more.map(r => ({ id: r.id, name: keyOf(r), side: 'foe', basic: !isGeneric(r), data: startData(r, type) })),
    ];
}

/** What a generic enemy fights with: its class's own numbers, with nothing to equip. */
function genericGearNote(record, type) {
    const weapon = getTypeData(record, type.dataKey).weapon;
    const what = weapon?.name ? `its ${weapon.name}` : 'its basic attacks';
    return el('small', 'notes', `A ${record.className || 'generic enemy'} with no character card. It fights with ${what} and its class's numbers, at full health, and nothing about it is kept after the fight.${record.note ? ` ${record.note}` : ''}`);
}

/** Starts the fight as set up. */
function beginFight() {
    if (!ready?.foe || ready.watch || ready.talking) return;
    if (withoutSheet(ready.type, [ready.player, ready.foe, ...(ready.allies || []), ...(ready.more || [])]).length) { draw(); return; }
    const { type, player, foe, mode, diffMod, diffLevel } = ready;
    const allies = ready.allies || [];
    const more = ready.more || [];
    armPeople(type, [player, foe, ...allies, ...more]);
    const watchers = (ready.spectators || []).map(r => keyOf(r));
    const people = peopleFor(type, player, foe, allies, more);
    rememberJoiners([foe, ...allies, ...more].filter(r => r && !isGeneric(r)).map(r => keyOf(r)));   // for the "Picked lately first" order
    // The two opt-in rules (fork), off unless ticked on the setup screen.
    const rules = { crowding: Boolean(ready.crowding), aiFlee: Boolean(ready.aiFlee) };
    const pace = calibrate(type, people, { mode, diff: diffMod, ...rules });
    const state = startFight(type, people, { mode, diff: diffMod, seed: setupSeed, poolScale: pace.scale, ...rules });
    const openingChat = ready.chat || [];
    ready = null;
    setupSeed = Date.now();
    session = {
        type,
        state,
        pace,
        records: new Map([['player', player], [foe.id, foe], ...[...allies, ...more].map(r => [r.id, r])]),
        targetId: foe.id,
        spectators: watchers,
        diffLevel,
        chat: openingChat,
        talkTo: keyOf(foe),
        talking: false,
        saved: false,
        reported: false,
        posting: false,
        failed: false,
    };
    primeFightArt();
    openMap();
    draw();
}


/* ------------------------------------------------------------------- missions (fork) */

/** Takes the finished fight off the screen. */
function closeFight() {
    stopArt();
    keepTalk();
    session?.map?.destroy();
    session = null;
    panel?.classList.remove('is-open');
}

/** Tells the mission how its fight went, once, the moment it is decided. */
/** On the map the first rounds go into walking up to each other: a mission does not hold them against anybody. */
const WALK_ROUNDS = 3;
function endMissionFight() {
    const { state, records, mission, pace } = session;
    const people = {};
    for (const f of Object.values(state.fighters)) {
        if (f.side !== 'player') continue;
        const { health, resource } = f.view.pools;
        const dealt = state.log.reduce((n, e) => {
            const foe = state.fighters[e.target];
            return e.actor === f.id && foe?.side === 'foe' && e.taken > 0 ? n + e.taken / Math.max(1, foe.view.pools[e.pool]?.max || 1) : n;
        }, 0);
        people[f.id] = { health: health?.max > 0 ? Math.max(0, health.cur) / health.max : (f.down && !f.fled ? 0 : 1), resource: resource?.max > 0 ? resource.cur / resource.max : null, dealt };
    }
    try { mission.onEnd({ won: state.over.loser === 'foe', rounds: state.round, par: Math.max(1, (pace?.target || 0) / Math.max(1, records.size)) + (session.map ? WALK_ROUNDS : 0), people }); } catch (err) { console.error('[Worldkit] the mission did not take the result of its fight', err); }
}

/** The map figures of a mission's party and enemies, for its walks: { party, foes, show }. show is showPose of the battle map. */
export function missionFigures(party, foes) {
    const type = activeCombatType();
    const people = [...party.map(p => ({ id: p.id, record: p.record, side: 'player' })), ...foes.map(r => ({ id: r.id, record: r, side: 'foe' }))];
    const { fighters } = startFight(type, people.map(p => ({ id: p.id, name: keyOf(p.record), side: p.side, basic: p.side === 'player', data: startData(p.record, type) })), { mode: 'fight', seed: 1 });
    const look = ({ id, record, side }) => ({ id, name: keyOf(record), words: lookWords(record), side, style: weaponStyle(fighters[id]), portrait: typeof record.imageUrl === 'string' ? record.imageUrl : '', names: figuresOf(fighters[id], [record.className, record.like].filter(Boolean)) });
    return { party: people.filter(p => p.side === 'player').map(look), foes: people.filter(p => p.side === 'foe').map(look), show: showPose };
}

/**
 * The map figures of the player and these people, for exploring: by name, as showPose takes them. Somebody without a combat sheet,
 * or in a world without a combat type, has the picture in their name or their portrait.
 */
export function folkFigures(me, names) {
    const type = activeCombatType();
    const out = {};
    const wanted = [[me, playerRecord()], ...names.map(n => [n, cardNamed(n)])];
    for (const [name, record] of wanted) {
        // The art folder goes by the plain name: two of one name share it unless a picture has the faction in its name.
        const extra = [record?.name, record?.className, record?.like].filter(n => n && n !== name);
        const look = { name, words: record ? lookWords(record) : name, side: 'player', style: 'fists', portrait: typeof record?.imageUrl === 'string' ? record.imageUrl : '', names: [name, ...extra] };
        out[name] = look;
        if (!type || !record) continue;
        try {
            const { fighters } = startFight(type, [{ id: 'x', name, side: 'player', basic: true, data: startData(record, type) }], { mode: 'fight', seed: 1 });
            Object.assign(look, { style: weaponStyle(fighters.x), names: figuresOf(fighters.x, extra) });
        } catch (err) { console.warn(`[Worldkit] no combat look for ${name}`, err); }
    }
    return out;
}

/** Whether the fight this mission began is still going on; `show` brings its window back. */
export function missionFightOpen(token, show = false) {
    if (session?.mission?.token !== token || session.state.over) return false;
    if (show) openPanel();
    return true;
}

/**
 * Begins a fight of a mission in the Combat window: its people with the health they carry, its enemies at full health.
 * @param {{ token: string, party: { id: string, record: object, health: number, resource: number|null }[], foes: object[], level: number, maps: string[],
 *   later?: boolean, onEnd: (result: object) => void, onBack: (figures: object[]) => void }} m later: the window opens only with show(); figures: who stands, for carryOut; foes: records from expandGenericPicks; maps: words for the battlefields that suit
 * @returns {Promise<{ ok: boolean, reason?: string, show?: () => void }>}
 */
export async function beginMissionFight(m) {
    if (session && !session.state.over) return { ok: false, reason: 'There is still a fight going on in the Combat window. Finish it first.' };
    const type = activeCombatType();
    if (!type) return { ok: false, reason: 'Pick world rules for this world in World Management first.' };
    const bare = withoutSheet(type, m.party.map(p => p.record));
    if (bare.length) return { ok: false, reason: `${bare.map(r => r.name || 'You').join(', ')} needs a combat sheet for this world first.` };
    armPeople(type, m.party.map(p => p.record));
    const chat = getContext()?.chatId;
    await loadMapArt();
    if (getContext()?.chatId !== chat) return { ok: false, reason: 'The chat was changed.' };
    if (session && !session.state.over) return { ok: false, reason: 'There is still a fight going on in the Combat window. Finish it first.' };
    const people = [
        ...m.party.map(p => ({ id: p.id, name: keyOf(p.record) || 'You', side: 'player', basic: true, data: startData(p.record, type, p) })),
        ...m.foes.map(r => ({ id: r.id, name: keyOf(r), side: 'foe', basic: false, data: startData(r, type) })),
    ];
    const rows = difficultyRows(type);
    const row = rows.find(r => Number(r.level) === m.level) || rows.find(r => !Number(r.mod)) || rows[0];
    const diff = Number(row?.mod) || 0;
    const seed = Date.now();
    // Fewer people, weaker enemies: only as far as it takes (PARTY_SCALE in mission-core.js).
    const step = m.ease ? easeFor(type, people, { diff, ...m.ease }) : 0;
    for (const p of people) if (p.side === 'foe') p.data = easedFoe(type, p.data, step);
    const woundsStay = Boolean(m.ease?.woundsStay);
    const pace = calibrate(type, people, { mode: 'fight', diff, woundsStay });
    // What the party found on the way counts on top, so it is not taken into the measure (edgeHere in mission-core.js).
    for (const p of people) if (p.side === 'foe') p.data = easedFoe(type, p.data, Number(m.edge) || 0);
    const state = startFight(type, people, { mode: 'fight', diff, seed, poolScale: pace.scale, woundsStay });
    // The vanguard of a drawn mission goes in with their shield up: the first blow against them is halved.
    for (const p of m.party) if (p.front && state.fighters[p.id]) state.fighters[p.id].shield = Math.max(state.fighters[p.id].shield, 0.5);
    if (session) closeFight();
    ready = null;
    session = {
        type, state, pace, records: new Map([...m.party, ...m.foes.map(r => ({ id: r.id, record: r }))].map(p => [p.id, p.record])),
        targetId: m.foes[0]?.id, spectators: [], diffLevel: Number(row?.level) || 0, chat: [], talkTo: m.party.find(p => p.id !== 'player')?.record && keyOf(m.party.find(p => p.id !== 'player').record) || keyOf(m.foes[0]),
        talking: false, saved: false, reported: false, posting: false, failed: false, mission: { token: m.token, onEnd: m.onEnd, onBack: m.onBack },
    };
    primeFightArt();
    // A battlefield that suits the place, else any. Whoever plays in a list has no map here either.
    const all = allMaps();
    const suits = m.maps.map(w => all.filter(x => `${x.id} ${x.name}`.toLowerCase().includes(w))).find(l => l.length) || all;
    openMap(combatPrefs().playMap === NO_MAP ? null : suits[Math.floor(Math.random() * suits.length)]);
    if (!m.later) openPanel();
    return { ok: true, show: () => { if (session?.mission?.token === m.token) openPanel(); } };
}

/* ------------------------------------------------------------------- watching (fork) */

const MAX_TEAM = 4;
const SPEEDS = [['Slow', 3200], ['Normal', 1600], ['Fast', 600]];

/** Everyone who can be put in a fight to watch: the persona too, played by the computer. */
function watchCast(player, foes) {
    const all = [player, ...foes].filter(Boolean);
    return all.filter((r, i) => all.findIndex(x => x.id === r.id) === i);
}

/**
 * The two opt-in rules for a fight with more than one a side (fork), as checkboxes that write into
 * `pick` (playPick or watchPick). Both start unticked, so a fight is as it always was unless asked.
 */
function ruleChecks(pick) {
    const box = el('div', 'snpc-fight-rules');
    for (const [key, text, tip] of [
        ['crowding', 'Crowding', 'Friends who all go for the same foe in one round get in each other\'s way: each one already on them makes the next a little less likely to hit.'],
        ['aiFlee', 'Fighters may run', 'In a real fight, a computer-run fighter who is badly hurt, on the losing side, may try to get away.'],
    ]) {
        const label = el('label', 'checkbox_label snpc-fight-rule');
        const input = el('input');
        input.type = 'checkbox';
        input.checked = Boolean(pick[key]);
        input.addEventListener('change', () => { pick[key] = input.checked; });
        label.title = tip;
        label.append(input, el('span', '', text));
        box.append(label);
    }
    return box;
}

/** Teams as they stand, fixed up: only people who exist, nobody twice, at least one a side. */
function tidyPicks(cast) {
    const ids = new Set(cast.map(r => r.id));
    const taken = new Set();
    const clean = (list) => list.filter(id => ids.has(id) && !taken.has(id) && taken.add(id)).slice(0, MAX_TEAM);
    watchPick.a = clean(watchPick.a);
    watchPick.b = clean(watchPick.b);
    for (const side of ['a', 'b']) {
        if (watchPick[side].length) continue;
        const free = cast.find(r => !taken.has(r.id));
        if (free) { watchPick[side].push(free.id); taken.add(free.id); }
    }
}

/** Starts the watched fight as set up. */
function beginWatch() {
    if (!ready?.watch || ready.talking) return;
    if (withoutSheet(ready.type, [...ready.a, ...ready.b]).length) { draw(); return; }
    const { type, mode, a, b } = ready;
    armPeople(type, [...a, ...b]);
    const watchers = (ready.spectators || []).map(r => keyOf(r));
    const openingChat = ready.chat || [];
    const records = new Map();
    const people = [];
    a.forEach((r, i) => { records.set(`a${i + 1}`, r); people.push({ id: `a${i + 1}`, name: keyOf(r), side: 'player', basic: !isGeneric(r), data: startData(r, type) }); });
    b.forEach((r, i) => { records.set(`b${i + 1}`, r); people.push({ id: `b${i + 1}`, name: keyOf(r), side: 'foe', basic: !isGeneric(r), data: startData(r, type) }); });
    rememberJoiners([...a, ...b].map(r => keyOf(r)));
    const state = startFight(type, people, { mode, diff: 0, seed: setupSeed, poolScale: 1, crowding: Boolean(ready.crowding), aiFlee: Boolean(ready.aiFlee) });
    ready = null;
    setupSeed = Date.now();
    session = {
        type, state, pace: null, records, chat: openingChat, talkTo: '', talking: false, saved: false, reported: false, posting: false, failed: false,
        spectators: watchers, spectator: true, auto: false, speed: SPEEDS[1][1], chatter: 'notable', timer: null,
    };
    primeFightArt();
    openMap();
    draw();
}

function stopAuto() {
    if (session) session.auto = false;
    if (session?.timer) clearTimeout(session.timer);
    if (session) session.timer = null;
}

/** One turn of a watched fight: whoever's turn it is plays it, and may say a word. */
function watchStep() {
    if (!session?.spectator || session.state.over) return;
    if (session.map) { session.map.step(); return; }
    const turn = autoTurn(session.type, session.state);
    persistAll();
    // Never while a button is held: the press would end on a window drawn again under it (Pause
    // or Step then did nothing).
    whenNotPressed(draw);
    if (turn) showArt(turn, true);
    if (turn && worthAWord(turn)) lineAfterTurn(turn);
    if (turn) watcherLine(turn);
}

/** Whether this turn is worth a line from the one who took it, by the Chatter setting. */
function worthAWord(turn) {
    const mode = session.chatter;
    if (mode === 'off') return false;
    if (mode === 'every') return true;
    return isNotable(turn);
}

function scheduleAuto() {
    if (!session?.auto || session.state.over) return;
    session.timer = setTimeout(() => {
        if (!session?.auto) return;
        // Wait while someone is speaking (the reply to the viewer, or a fighter's line), and while combat art plays.
        if (!session.talking && !artBusy() && !session.map?.busy()) watchStep();
        scheduleAuto();
    }, session.speed);
}

function drawWatch(body) {
    const { state } = session;
    const teams = el('div', 'snpc-fight-teams');
    for (const [side, title] of [['player', 'Team A'], ['foe', 'Team B']]) {
        const col = el('div', 'snpc-fight-team');
        col.append(el('div', 'snpc-fight-team-title', `${title} (${living(state, side).length} standing)`));
        for (const id of state.order.filter(x => state.fighters[x].side === side).sort()) col.append(fighterCard(state.fighters[id]));
        teams.append(col);
    }
    if (!session.map) body.append(teams);
    else if (!session.map.root.isConnected) body.append(session.map.root);

    if (session.spectators?.length) body.append(el('small', 'snpc-fight-order', `Also watching: ${session.spectators.join(', ')}.`));
    const order = el('small', 'snpc-fight-order');
    order.textContent = `Round ${state.round}` + (state.over || session.map ? '' : `  ·  next: ${currentActor(state)?.name || '...'}`);
    body.append(order);

    const log = el('div', 'snpc-fight-log');
    const lines = state.over ? state.log : state.log.slice(-14);
    if (!lines.length) log.append(el('p', 'notes', 'Nothing has happened yet. Press Step or Play.'));
    for (const event of lines) log.append(el('p', '', describe(event)));
    body.append(log);
    log.scrollTop = log.scrollHeight;

    if (state.over && !session.map?.busy()) {
        stopAuto();
        const end = el('div', 'snpc-fight-result');
        end.append(el('p', 'snpc-fight-end', outcomeWord(state)));
        for (const line of xpLines()) end.append(el('small', 'snpc-fight-xp', line));
        end.append(el('small', 'notes', session.posting ? 'Keeping the combat result...'
            : session.reported ? (session.kept ? (resultStatus('combat').pending ? 'The combat result is waiting to go to the story (Modules, Combat has the settings).' : 'The combat result went to the story.') : 'The combat result is not being sent to the story (it is off in Modules, Combat).')
            : 'The combat result has not been kept.'));
        const fallen = fallenBox();
        if (fallen) end.append(fallen);
        const row = el('div', 'snpc-fight-actions');
        if (!session.posting) {
            const post = el('button', 'menu_button', 'Send result to the story');
            post.type = 'button';
            post.title = 'Put the result in the prompt of the next story reply now, whatever the mode is.';
            post.addEventListener('click', () => { session.failed = false; postReport({ force: true }); });
            row.append(post);
        }
        const again = el('button', 'menu_button', 'New fight');
        again.type = 'button';
        again.addEventListener('click', () => { stopArt(); keepTalk(); session?.map?.destroy(); session = null; draw(); });
        row.append(again);
        const box = el('div', 'snpc-fight-over');
        box.append(end, row);
        if (session.map) session.map.result(box); else body.append(box);
        if (!session.failed) postReport();
        return;
    }

    const row = el('div', 'snpc-fight-actions snpc-fight-watchbar');
    const step = el('button', 'menu_button', 'Step');
    step.type = 'button';
    step.title = 'Play one turn';
    step.disabled = session.auto;
    step.addEventListener('click', () => watchStep());
    const play = el('button', 'menu_button', session.auto ? 'Pause' : 'Play');
    play.type = 'button';
    play.addEventListener('click', () => {
        if (session.auto) stopAuto();
        else { session.auto = true; scheduleAuto(); }
        draw();
    });
    const speed = el('select', 'text_pole');
    for (const [label, ms] of SPEEDS) speed.append(new Option(label, String(ms)));
    speed.value = String(session.speed);
    speed.title = 'How long between turns';
    speed.addEventListener('change', () => { session.speed = Number(speed.value); });
    const chatter = el('select', 'text_pole');
    for (const [label, id] of [['Quiet', 'off'], ['Big moments', 'notable'], ['Every turn', 'every']]) chatter.append(new Option(`Chatter: ${label}`, id));
    chatter.value = session.chatter;
    chatter.title = 'How often a fighter says a line after their turn';
    chatter.addEventListener('change', () => { session.chatter = chatter.value; });
    const skip = el('button', 'menu_button', 'Skip to the end');
    skip.type = 'button';
    skip.title = 'Play the rest out at once';
    skip.addEventListener('click', () => {
        stopAuto();
        if (session.map) { if (!session.map.finish()) toastr.info('Wait for this turn to end, then press it again.', PRODUCT_NAME); return; }
        let guard = 0;
        while (!session.state.over && guard++ < 2000) autoTurn(session.type, session.state);
        persistAll();
        draw();
    });
    const leave = el('button', 'menu_button', 'Stop watching');
    leave.type = 'button';
    leave.title = 'Leave without a result: nothing is recorded';
    leave.addEventListener('click', () => { stopAuto(); stopArt(); session.map?.destroy(); session = null; draw(); });
    row.append(step, play, speed, chatter, skip, leave);
    body.append(row);
}


/* ------------------------------------------------------------ spectators (fork) */

const MAX_SPECTATORS = 6;

/**
 * "Spectators", for a fight you are in or one you watch: characters who look on. They are named in
 * the fight's history and talk (so a later scene can recall who saw it), can be talked to, and now
 * and then say a word about a big moment. They never fight and never count toward a result.
 * The picker redraws only itself, so the rest of the setup keeps what was chosen.
 */
function drawSpectatorPicker(body, candidates, onChange = () => {}) {
    const box = el('div', 'snpc-fight-spectators');
    const draw = () => {
        box.replaceChildren();
        onChange();
        const ids = new Set(candidates.map(r => r.id));
        spectatorPick = spectatorPick.filter((id, i) => ids.has(id) && spectatorPick.indexOf(id) === i).slice(0, MAX_SPECTATORS);
        box.append(el('div', 'snpc-fight-team-title', 'Spectators (optional)'));
        box.append(el('small', 'notes', 'People who watch from the side. They are written into the fight\'s history and can be talked to.'));
        spectatorPick.forEach((id, slot) => {
            const row = el('div', 'snpc-fight-team-row');
            const select = el('select', 'text_pole');
            select.dataset.chars = '1';
            for (const r of candidates) {
                const option = new Option(r.name, r.id);
                option.disabled = spectatorPick.includes(r.id) && r.id !== id;
                select.append(option);
            }
            select.value = id;
            select.addEventListener('change', () => { spectatorPick[slot] = select.value; draw(); });
            const del = el('button', 'menu_button', '×');
            del.type = 'button';
            del.title = 'Send them away';
            del.addEventListener('click', () => { spectatorPick.splice(slot, 1); draw(); });
            row.append(select, del);
            box.append(row);
        });
        const free = candidates.find(r => !spectatorPick.includes(r.id));
        if (spectatorPick.length < MAX_SPECTATORS && free) {
            const add = el('button', 'menu_button', '+ Add a spectator');
            add.type = 'button';
            add.addEventListener('click', () => { spectatorPick.push(free.id); draw(); });
            box.append(add);
        }
    };
    draw();
    body.append(box);
}

/** The spectators chosen, as records, leaving out anyone who is fighting. */
function chosenSpectators(candidates, fighters) {
    const out = [];
    for (const id of spectatorPick) {
        const r = candidates.find(c => c.id === id);
        if (r && !fighters.some(f => f.id === r.id) && !out.includes(r)) out.push(r);
    }
    return out;
}

/** Whether this turn was a big moment: someone fell, a critical, a passive, a counter, a heavy blow. */
function isNotable(turn) {
    return Boolean(turn?.events?.some((e) => {
        const target = session.state.fighters[e.target];
        const pool = target?.view.pools[e.pool];
        // Fork: a try at running, a parting blow and a stun that lands are big moments too.
        if (e.flee || e.parting || (e.tool && e.toolType === 'stun' && e.landed)) return true;
        return e.down || e.band === 'crit' || e.counter || e.passives?.length || (pool && e.taken / Math.max(1, pool.max) >= 0.2);
    }));
}

function fightSoFar() {
    const { state } = session;
    const people = state.order.map(id => `${state.fighters[id].name}: ${standing(state.fighters[id])}${state.fighters[id].down ? ', out of it' : ''}`).join('; ');
    const recent = state.log.slice(-6).map(describe).join('\n');
    return `[THE FIGHT SO FAR: round ${state.round}. ${people}.\n${recent}]`;
}

/**
 * What the people who speak now remember, how they see the others here and what they know, from Cognition ('' when that is off, and
 * for a fighter with no card). Everyone in the fight and at its side counts as there, and so does the player.
 */
function fightCognition(names) {
    const { state } = session;
    const said = state.log.slice(-6).map(describe).concat((session.chat || []).slice(-6).map(m => `${m.who}: ${m.text}`)).join('\n');
    return cognitionForVoice('combat', { voices: names, present: [...Object.values(state.fighters).map(f => f.name), ...(session.spectators || [])], said });
}

function watcherSystem(name, know = '') {
    const { state, type } = session;
    const record = cardNamed(name);
    const profile = record ? String(profileText(record) || '').slice(0, 2500) : '';
    const sides = sidesOfFight(state);
    const fighting = `${andList(sides.mine.map(f => f.name))} against ${andList(sides.foes.map(f => f.name))}`;
    return [
        ...contextBlocks('combat', { skip: voiceSkips('combat') }),
        `You are ${name}, watching ${state.mode === 'spar' ? 'a sparring match' : 'a real fight'} (${type.name}) between ${fighting}. `
        + 'You are standing to the side and are not fighting. Do not decide how any blow lands. ' + DIALOGUE_RULE,
        profile ? `[ABOUT ${name}:\n${profile}\n]` : '',
        know,
        fightSoFar(),
    ].filter(Boolean).join('\n\n');
}

/** Now and then, after a big moment, one of the spectators says a line about it (never over another speaker). */
async function watcherLine(turn) {
    const fight = session;   // a reply that lands after this fight ended goes nowhere, not into the next one
    if (!session?.spectators?.length || session.talking || !isNotable(turn)) return;
    // Every other big moment, so the side does not talk over the fight.
    session.notableCount = (session.notableCount || 0) + 1;
    if (session.notableCount % 2) return;
    session.watcherAt = ((session.watcherAt ?? -1) + 1) % session.spectators.length;
    const name = session.spectators[session.watcherAt];
    session.talking = true;
    drawChat();
    try {
        const know = await fightCognition([name]);
        if (session !== fight) return;
        const system = `${watcherSystem(name, know)}\n\n[React to what just happened in one short line, in your own voice.] ${DIALOGUE_RULE}`;
        const raw = await requestOnConnection('combatProfileId', system, `${name}:`, 120);
        const line = dialogueOnly(raw, name);
        if (session === fight && line) {
            session.chat.push({ who: name, text: line });
            speakLine(name, line);
        }
    } catch (err) {
        console.error('[Worldkit] spectator line failed', err);
    }
    if (session !== fight) return;
    session.talking = false;
    keepTalk();
    drawChat();
}


/* ----------------------------------------------------------------- table talk */

function chatCast() {
    const names = [];
    const add = (n) => { if (n && !names.includes(n)) names.push(n); };
    if (session?.spectator) {
        for (const f of Object.values(session.state.fighters)) add(f.name);
        for (const n of session.spectators || []) add(n);
        return names;
    }
    if (session) {
        for (const n of session.spectators || []) add(n);
        // Foes, and allies at your side (fork).
        for (const f of Object.values(session.state.fighters)) if (f.id !== 'player') add(f.name);
    }
    for (const c of getSettings().characters || []) add(keyOf(c));
    const me = session?.state.fighters.player?.name;
    return names.filter(n => n !== me);
}

function standing(f) {
    const h = f.view.pools.health;
    return h ? `${percentOf(h.cur, h.max)}% health` : 'unknown condition';
}

function chatSystem(name, know = '') {
    if (session.spectators?.includes(name)) return watcherSystem(name, know);
    const { state, type } = session;
    const record = cardNamed(name);
    const profile = record ? String(profileText(record) || '').slice(0, 2500) : '';
    const me = state.fighters.player?.name || 'the player';
    const recent = state.log.slice(-6).map(describe).join('\n');
    const people = state.order.map(id => `${state.fighters[id].name}: ${standing(state.fighters[id])}${state.fighters[id].down ? ', out of it' : ''}`).join('; ');
    return [
        ...contextBlocks('combat', { skip: voiceSkips('combat') }),
        (session.spectator
            ? `You are ${name}, in the middle of ${state.mode === 'spar' ? 'a sparring match' : 'a real fight'} (${type.name}). Someone is watching from the side and talking to you; they are not fighting. `
            : `You are ${name}, in the middle of ${state.mode === 'spar' ? 'a sparring match' : 'a real fight'} (${type.name}) with ${me} present. `)
        + 'Do not decide how any blow lands. ' + DIALOGUE_RULE,
        profile ? `[ABOUT ${name}:\n${profile}\n]` : '',
        know,
        rivalryBlock(name, me),
        `[THE FIGHT SO FAR: round ${state.round}. ${people}.\n${recent}]`,
    ].filter(Boolean).join('\n\n');
}

/** After an opponent's turn they say one line, dialogue only, in the table talk. */
async function lineAfterTurn(turn) {
    const fight = session;   // a reply that lands after this fight ended goes nowhere, not into the next one
    if (!session || !turn?.actor || session.talking) return;
    // Someone got away (fork): the word goes to one who stayed, not the one already gone.
    if (turn.events?.some(e => e.flee && e.escaped)) { fleeReaction(turn); return; }
    const { actor, events } = turn;
    const target = events.length ? session.state.fighters[events[0].target] : null;
    const what = events.length
        ? events.map(e => (e.flee || e.tool ? describe(e) : `${BANDS[e.band] || e.band}${e.taken > 0 ? `, took ${Math.round(e.taken / Math.max(1, session.state.fighters[e.target].view.pools[e.pool]?.max || 1) * 100)}% of ${e.pool}` : ''}`)).join('; ')
        : 'they could not act';
    session.talking = true;
    drawChat();
    try {
        const know = await fightCognition([actor.name]);
        if (session !== fight) return;
        const system = chatSystem(actor.name, know) + '\n\n'
            + `[You just took your turn against ${target?.name || 'them'}: ${what}.] `
            + 'Say one short line about it, in your own voice. ' + DIALOGUE_RULE;
        const raw = await requestOnConnection('combatProfileId', system, `${actor.name}:`, 120);
        const line = dialogueOnly(raw, actor.name);
        if (session === fight && line) {
            session.chat.push({ who: actor.name, text: line });
            speakLine(actor.name, line);
        }
    } catch (err) {
        console.error('[Worldkit] combat line failed', err);
    }
    if (session !== fight) return;
    session.talking = false;
    // Said after the fight ended: the kept talk gets it too.
    keepTalk();
    drawChat();
}

/**
 * After a try at running (fork): one who stays says a line about it. A friend of the runner speaks
 * first (left behind, or seeing them caught), else one of those they ran from. Never the player.
 */
async function fleeReaction(turn) {
    const fight = session;   // a reply that lands after this fight ended goes nowhere, not into the next one
    const ev = turn?.events?.find(e => e.flee);
    if (!session || !ev || session.talking) return;
    const runner = session.state.fighters[ev.actor];
    if (!runner) return;
    const stayed = Object.values(session.state.fighters).filter(f => f.id !== runner.id && f.id !== 'player' && !f.fled);
    const speaker = stayed.find(f => f.side === runner.side && !f.down) || stayed.find(f => f.side !== runner.side && !f.down);
    if (!speaker) return;
    const how = ev.escaped ? 'got away from the fight' : ev.cutDown ? 'was cut down trying to run' : 'tried to run and was caught';
    const whose = speaker.side === runner.side ? 'your own side' : 'the other side';
    session.talking = true;
    drawChat();
    try {
        const know = await fightCognition([speaker.name]);
        if (session !== fight) return;
        const system = chatSystem(speaker.name, know) + '\n\n'
            + `[${runner.name}, from ${whose}, just ${how}.] `
            + 'Say one short line about it, in your own voice. ' + DIALOGUE_RULE;
        const raw = await requestOnConnection('combatProfileId', system, `${speaker.name}:`, 120);
        const line = dialogueOnly(raw, speaker.name);
        if (session === fight && line) {
            session.chat.push({ who: speaker.name, text: line });
            speakLine(speaker.name, line);
        }
    } catch (err) {
        console.error('[Worldkit] flee reaction failed', err);
    }
    if (session !== fight) return;
    session.talking = false;
    keepTalk();
    drawChat();
}

/** Everyone in the fight who can be spoken to as a group: the fighters (not you) and the spectators. */
function groupNames() {
    const me = session.state.fighters.player?.name;
    const names = Object.values(session.state.fighters).map(f => f.name).filter(n => n !== me);
    for (const n of session.spectators || []) if (!names.includes(n)) names.push(n);
    return names;
}

/** Who answers: one person, everyone ('*'), or one team of a watched fight ('@player' / '@foe'). */
function talkTargets(to) {
    if (to === '*') return groupNames();
    if (to === '@player' || to === '@foe') return Object.values(session.state.fighters).filter(f => f.side === to.slice(1) && (session.spectator || f.id !== 'player')).map(f => f.name);
    return [to];
}

const GROUP_TALK_MAX = 8;
const isGroupTalk = (to) => to === '*' || to === '@player' || to === '@foe';

/** The system prompt for answering a whole group in one request: everyone's profile, the fight so far, how to reply. */
function groupChatSystem(names, me, know = '') {
    const { state, type } = session;
    const profiles = names.map((n) => {
        const record = cardNamed(n);
        const profile = record ? String(profileText(record) || '').slice(0, 900) : '';
        return profile ? `[ABOUT ${n}:\n${profile}\n]` : '';
    });
    return [
        ...contextBlocks('combat', { skip: voiceSkips('combat') }),
        `You are voicing ${andList(names)} in the middle of ${state.mode === 'spar' ? 'a sparring match' : 'a real fight'} (${type.name}). `
        + (session.spectator ? 'Someone is watching from the side and talking to them; they are not fighting. ' : `${me} is present. `)
        + 'Do not decide how any blow lands. ' + DIALOGUE_RULE,
        ...profiles,
        know,
        fightSoFar(),
        groupInstruction(names, me),
    ].filter(Boolean).join('\n\n');
}

/** One request for a whole group: they each answer in the same reply, which is split back out. */
async function groupReply(names, me) {
    const fight = session;
    const history = session.chat.slice(-10).map(m => `${m.who}: ${m.text}`).join('\n');
    const know = await fightCognition(names);
    if (session !== fight) return;
    const raw = await requestOnConnection('combatProfileId', groupChatSystem(names, me, know), history, Math.min(500, 110 * names.length));
    if (session !== fight) return;
    const lines = parseGroupReply(raw, names, { also: [me, ...Object.values(session.state.fighters).map(f => f.name), ...(session.spectators || [])].filter(n => !names.includes(n)) });
    if (!lines.length) { toastr.info('None of them had anything to say.', PRODUCT_NAME); return; }
    for (const { who, text } of lines) {
        const line = dialogueOnly(text, who);
        if (!line || !session) continue;
        session.chat.push({ who, text: line, reply: true });
        speakLine(who, line);
    }
}

async function sendTalk(text) {
    if (!session || session.talking || !text.trim()) return;
    const to = session.talkTo || chatCast()[0];
    if (!to) { toastr.info('Nobody to talk to.', PRODUCT_NAME); return; }
    if (!talkTargets(to).length) return;
    const me = session.state.fighters.player?.name || 'You';
    session.chat.push({ who: me, text: text.trim(), mine: true, to });
    await answerTalk(to);
}

/** The reply to the last thing the player said, to one person or a group. Its lines are marked `reply` so they can be regenerated. */
async function answerTalk(to) {
    const fight = session;   // a reply that lands after this fight ended goes nowhere, not into the next one
    if (!session || session.talking) return;
    const targets = talkTargets(to).slice(0, GROUP_TALK_MAX);
    if (!targets.length) return;
    const me = session.state.fighters.player?.name || 'You';
    session.talking = true;
    drawChat();
    try {
        if (isGroupTalk(to) && targets.length > 1) {
            // Everyone at once costs one request, not one each.
            await groupReply(targets, me);
        } else {
            const name = targets[0];
            const history = session.chat.slice(-8).map(m => `${m.who}: ${m.text}`).join('\n');
            const label = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const know = await fightCognition([name]);
            if (session !== fight) return;
            const reply = String(await requestOnConnection('combatProfileId', chatSystem(name, know),
                `${history}\n${name}:`, 300) || '').trim().replace(new RegExp(`^${label}\\s*:\\s*`, 'i'), '');
            const line = dialogueOnly(reply, name);
            if (session === fight) {
                session.chat.push({ who: name, text: line || '...', reply: true });
                if (line) speakLine(name, line);
            }
        }
    } catch (err) {
        console.error('[Worldkit] combat talk failed', err);
        toastr.error('They could not answer.', PRODUCT_NAME);
    }
    if (session !== fight) return;
    session.talking = false;
    keepTalk();
    drawChat();
}

async function sendReadyTalk(text) {
    const current = ready;
    if (!current || current.talking || !text.trim() || !current.talkTo) return;
    current.chat ||= [];
    current.chat.push({ who: 'You', text: text.trim(), mine: true, to: current.talkTo });
    await answerReadyTalk(current.talkTo);
}

async function answerReadyTalk(name) {
    const current = ready;
    if (!current || current.talking || !name) return;
    current.talking = true;
    draw();
    try {
        const records = current.watch ? [...current.a, ...current.b, ...(current.spectators || [])] : [current.foe, ...(current.allies || []), ...(current.more || []), ...(current.spectators || [])];
        const record = records.find(r => r && keyOf(r) === name);
        const profile = record ? String(profileText(record) || (isGeneric(record) ? `A ${record.className}. ${record.note || ''}` : '') || '').slice(0, 2500) : '';
        const history = current.chat.slice(-8).map(m => `${m.who}: ${m.text}`).join('\n');
        const know = await cognitionForVoice('combat', { voices: [name], present: records.filter(Boolean).map(r => keyOf(r)), said: history });
        const prompt = [...contextBlocks('combat', { skip: voiceSkips('combat') }), `You are ${name}, preparing for a ${current.mode === 'spar' ? 'spar' : 'fight'} in ${current.type.name}. The fight has not started. Respond in character without deciding the outcome. ${DIALOGUE_RULE}`, profile ? `[ABOUT ${name}:\n${profile}\n]` : '', know].filter(Boolean).join('\n\n');
        const reply = await requestOnConnection('combatProfileId', prompt, `${history}\n${name}:`, 300);
        const line = dialogueOnly(String(reply || ''), name);
        current.chat.push({ who: name, text: line || '...', reply: true });
        if (line) speakLine(name, line);
    } catch (err) { console.error('[Worldkit] preparation talk failed', err); toastr.error('They could not answer.', PRODUCT_NAME); }
    current.talking = false;
    if (ready === current) draw();
}

/** Drops the answer to the player's last line (the trailing `reply` lines) and returns that line, or null when there is no answer to redo. */
function takeBackReply(chat) {
    let i = chat.length;
    while (i > 0 && chat[i - 1].reply) i--;
    const mine = chat[i - 1];
    if (!mine?.mine || i === chat.length) return null;
    chat.length = i;
    return mine;
}

/** One line of table talk with its edit button, and a regenerate button when it is the last answer to the player. */
function talkBubble(chat, m, { busy, redraw, regen, persist }) {
    const row = el('div', `snpc-fight-bubble${m.mine ? ' is-mine' : ''}`);
    const body = el('span', '', m.text);
    row.append(el('b', '', m.who), body);
    if (!busy) {
        row.append(lineTools({
            narrate: m.mine ? undefined : narrateAction(m.who, m.text),
            edit: () => editLine(body, m.text, { onSave: (t) => { m.text = t; persist(); redraw(); }, onCancel: redraw }),
            regen: m.reply && m === chat[chat.length - 1] ? regen : undefined,
        }));
    }
    return row;
}

function drawReadyChat(pane) {
    const current = ready;
    current.chat ||= [];
    const records = current.watch ? [...current.a, ...current.b, ...(current.spectators || [])] : [current.foe, ...(current.allies || []), ...(current.more || []), ...(current.spectators || [])];
    const names = [...new Set(records.filter(Boolean).map(r => keyOf(r)).filter(Boolean))];
    pane.append(el('div', 'snpc-fight-chat-title', 'Before the fight'));
    const to = el('select', 'text_pole snpc-fight-chat-to');
    for (const name of names) to.append(new Option(`Talk to ${name}`, name));
    if (names.includes(current.talkTo)) to.value = current.talkTo;
    current.talkTo = to.value;
    to.addEventListener('change', () => { current.talkTo = to.value; });
    pane.append(to);
    const log = el('div', 'snpc-fight-chat-log');
    if (!current.chat.length) log.append(el('p', 'notes', 'Talk while preparing equipment.'));
    for (const m of current.chat) {
        log.append(talkBubble(current.chat, m, {
            busy: current.talking,
            redraw: () => draw(),
            persist: () => {},
            regen: () => { const mine = takeBackReply(current.chat); if (mine) answerReadyTalk(mine.to || current.talkTo); },
        }));
    }
    if (current.talking) log.append(el('p', 'notes', 'Typing...'));
    pane.append(log);
    const form = el('div', 'snpc-fight-chat-form');
    const input = el('input', 'text_pole'); input.placeholder = 'Say something...'; input.disabled = current.talking || !names.length;
    const send = el('button', 'menu_button', 'Send'); send.type = 'button'; send.disabled = input.disabled;
    const go = () => { const text = input.value; if (text.trim()) sendReadyTalk(text); };
    send.addEventListener('click', go); input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    form.append(input, send); pane.append(form);
}

let fightPanelTab = 'log';
function drawChat() {
    const pane = panel?.querySelector('.snpc-fight-chat');
    if (!pane) return;
    const roundLog = panel.querySelector('.snpc-fight-body > .snpc-fight-log') || pane.querySelector('.snpc-fight-log');
    pane.classList.toggle('is-hidden', !session && !ready);
    // What is half typed in Table talk survives the redraw (a watched fight redraws every turn).
    const typing = pane.querySelector('.snpc-fight-chat-form input');
    const draft = typing ? { text: typing.value, focus: document.activeElement === typing, from: typing.selectionStart, to: typing.selectionEnd } : null;
    pane.replaceChildren();
    if (!session) {
        if (!ready) return;
        drawReadyChat(pane);
        const input = pane.querySelector('.snpc-fight-chat-form input');
        if (draft?.text && !ready.talking) input.value = draft.text;
        return;
    }

    const tabs = el('div', 'snpc-fight-panel-tabs');
    const logTab = el('button', `menu_button${fightPanelTab === 'log' ? ' is-active' : ''}`, 'Round log');
    const chatTab = el('button', `menu_button${fightPanelTab === 'chat' ? ' is-active' : ''}`, 'Chat');
    for (const button of [logTab, chatTab]) button.type = 'button';
    logTab.addEventListener('click', () => { fightPanelTab = 'log'; drawChat(); });
    chatTab.addEventListener('click', () => { fightPanelTab = 'chat'; drawChat(); });
    tabs.append(logTab, chatTab);
    pane.append(tabs);
    if (roundLog) {
        roundLog.hidden = fightPanelTab !== 'log';
        pane.append(roundLog);
        // Moving the log here resets its scroll, so the newest lines are scrolled to only now.
        roundLog.scrollTop = roundLog.scrollHeight;
    }
    const chatArea = el('div', 'snpc-fight-chat-content');
    chatArea.hidden = fightPanelTab !== 'chat';
    pane.append(chatArea);
    const target = chatArea;
    target.append(el('div', 'snpc-fight-chat-title', 'Table talk'));
    const to = el('select', 'text_pole snpc-fight-chat-to');
    // Groups first: everyone in the fight, and in a watched fight each team on its own.
    const groups = [];
    if (groupNames().length > 1) groups.push(['*', 'Talk to everyone']);
    if (session.spectator) groups.push(['@player', 'Talk to Team A'], ['@foe', 'Talk to Team B']);
    else if (talkTargets('@player').length > 1) groups.unshift(['@player', 'Talk to the party']);
    for (const [value, label] of groups) to.append(new Option(label, value));
    for (const n of chatCast()) to.append(new Option(`Talk to ${n}`, n));
    const valid = (v) => groups.some(g => g[0] === v) || chatCast().includes(v);
    to.value = session.talkTo && valid(session.talkTo) ? session.talkTo : (chatCast()[0] || '');
    session.talkTo = to.value;
    to.addEventListener('change', () => { session.talkTo = to.value; });
    target.append(to);

    const log = el('div', 'snpc-fight-chat-log');
    if (!session.chat.length) log.append(el('p', 'notes', session.spectator ? 'Talk to the fighters while you watch.' : 'Say something to them while you fight.'));
    for (const m of session.chat) {
        log.append(talkBubble(session.chat, m, {
            busy: session.talking,
            redraw: () => drawChat(),
            persist: () => keepTalk(),
            regen: () => {
                const mine = takeBackReply(session.chat);
                if (mine) answerTalk(mine.to || session.talkTo).then(() => keepTalk());
            },
        }));
    }
    if (session.talking) log.append(el('p', 'notes', 'Typing...'));
    target.append(log);
    log.scrollTop = log.scrollHeight;

    const form = el('div', 'snpc-fight-chat-form');
    const input = el('input', 'text_pole');
    input.placeholder = 'Say something...';
    input.disabled = Boolean(session.talking);
    const send = el('button', 'menu_button', 'Send');
    send.type = 'button';
    send.disabled = Boolean(session.talking);
    const go = () => { const t = input.value; input.value = ''; sendTalk(t); };
    send.addEventListener('click', go);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    form.append(input, send);
    target.append(form);
    if (draft?.text) input.value = draft.text;
    if (draft?.focus && !input.disabled) {
        input.focus();
        try { input.setSelectionRange(draft.from ?? input.value.length, draft.to ?? input.value.length); } catch { /* not a text box */ }
    }
}

function draw() {
    if (!panel) return;
    const body = panel.querySelector('.snpc-fight-body');
    // The battle map stays where it is while the rest is drawn again: taking it out would cut a movement short.
    const keep = session?.map?.root;
    panel.classList.toggle('is-map', Boolean(keep));
    panel.classList.toggle('is-setup', !session);
    for (const node of [...body.childNodes]) if (node !== keep) node.remove();
    if (session) drawBattle(body);
    else drawSetup(body);
    drawChat();
}

function openPanel() {
    if (!panel) {
        panel = el('div', 'snpc-fight');
        panel.id = 'snpc-fight';
        const head = el('div', 'snpc-fight-head');
        head.append(el('span', '', 'Combat'));
        const close = el('button', 'snpc-fight-close', '×');
        close.type = 'button';
        close.title = 'Close';
        close.addEventListener('click', () => { if (session?.auto) { stopAuto(); draw(); } session?.map?.pause(); stopArt(); panel.classList.remove('is-open'); });
        // History is always one click away, in a fight or out of one: narrowed to the opponent when there is one.
        const hist = el('button', 'snpc-fight-histbtn', 'History');
        hist.type = 'button';
        hist.title = 'Past fights, spars and games in this chat';
        hist.addEventListener('click', () => {
            const foe = session ? Object.values(session.state.fighters).find(f => f.side === 'foe') : null;
            openRivalryEditor(foe?.name || '');
        });
        const tools = el('span', 'snpc-fight-tools');
        tools.append(hist, close);
        head.append(tools);
        const main = el('div', 'snpc-fight-main');
        main.append(el('div', 'snpc-fight-body'));
        main.append(el('div', 'snpc-fight-chat is-hidden'));
        panel.append(head, main);
        document.body.append(panel);
    }
    panel.classList.add('is-open');
    session?.map?.resume();
    draw();
    // The maps and figures as they are now: pictures may have been added since.
    if (!session) loadMapArt().then(() => { rolledMap = ''; redrawWhenIdle(panel.querySelector('.snpc-fight-body'), () => { if (!session) draw(); }); });
}

/** Shows or hides the corner button. Called when a chat opens and when Combat is switched. */
export function renderCombatButton() {
    const row = buttonRow();
    let btn = document.getElementById('snpc-combat-btn');
    if (!btn) {
        btn = el('div', 'rpg-floating-btn');
        btn.id = 'snpc-combat-btn';
        btn.title = 'Combat';
        btn.append(el('i', 'fa-solid fa-khanda'));
        btn.addEventListener('click', () => {
            if (panel?.classList.contains('is-open')) {
                // The same as the window's own ×: a watched fight left playing kept taking turns,
                // asking the model for lines and popping pictures over the chat with nobody watching.
                if (session?.auto) { stopAuto(); draw(); }
                session?.map?.pause();
                stopArt();
                panel.classList.remove('is-open');
            } else openPanel();
        });
        row.append(btn);
    }
    const show = combatPrefs().enabled && chatOpen();
    btn.style.display = show ? 'flex' : 'none';
    if (!show && panel) panel.classList.remove('is-open');
}

function endSession() {
    stopAuto();
    stopArt();
    session?.map?.destroy();
    session = null;
    ready = null;
    // A new chat has other people in it: the team picks start over.
    playPick = { allies: [], foes: [], generic: [], crowding: false, aiFlee: false };
    if (panel) panel.classList.remove('is-open');
}

jQuery(() => {
    renderCombatButton();
    eventSource.on(event_types.CHAT_CHANGED, () => { endSession(); renderCombatButton(); });
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => renderCombatButton());
});
