import { attachPages } from '../../../src/fit-screen.js';
import { getContext } from '../../../../../../extensions.js';
import { getSettings, saveSettings } from '../../../src/settings.js';
import { activeCombatType, combatPrefs, genericClasses, enemyPortraitUrl, personaRecordFor } from '../../../src/combat-access.js';
import { addGenericClassFor } from '../../../src/combat-access.js';
import { requestOnConnection } from '../../../src/connections.js';
import { parseJsonReply, describeBadReply } from '../../../src/cognition-extract-core.js';
import { getTypeData } from '../../../src/combat-store.js';
import { expandGenericPicks, genericSheet, genericSummary } from '../../../src/combat-generic.js';
import { healthShare, keepHealth } from '../../../src/shared-health.js';
import { project } from '../../../src/combat-roles.js';
import { rate, calibrate, hasBody, easedFoe } from '../../../src/combat-pace.js';
import { andList } from '../../../src/combat-talk.js';
import { dbItemNamed, toInventoryItem } from '../../../src/item-database.js';
import { databaseItems } from '../../../src/inventory.js';
import { rememberJoiners, attachCharacterFinder } from '../../../src/character-find.js';
import { packFor } from '../../../src/mission-packs.js';
import { buildDungeonRequest, dungeonFrom, mendJson, MAX_OWN_MISSIONS } from '../../../src/mission-make.js';
import { readMission, missionsFor, readWords } from '../../../src/mission-data.js';
import { readWalkPictures, playWalk, sceneFor, calm } from '../../../src/mission-walk.js';
import { playChest, playCut } from '../../../src/mission-arrive.js';
import { carryIn, carryOut } from '../../../src/mission-carry.js';
import { loadMapArt } from '../../../src/combat-map-art.js';
import { paintFace } from '../../../src/portrait-face.js';
import * as core from '../../../src/mission-core.js';
import { keepsakeOf } from '../../../src/mission-keepsakes.js';
import { partyScale, fitFoe, onlyOpenedBy } from '../../../src/mission-balance.js';
import { sheetGate, playerRecord, armPeople } from '../../../src/ui-starter-sheet.js';
import { healerOf } from '../../../src/combat-healers.js';
import { missionMinutes } from '../../../src/mission-orders.js';
import { runDrawn, drawnFightOpen, giveOne, dealRequest } from './mission-draw.js';
import { missionStory, dropOrders, pastMissions, trophyShelf, askFallen, theDead } from './mission-story.js';
import {
    missionOffer, saveMissionOffer, currentDay, saveStore, partnerList, cardOf, userName, askPartner, askGroup, settleActivity, inventoryActive, missionRun, saveMissionRun, missionBest, noteMission, logMission, shelveTrophies, missionDead, markDead, activityStore, activitySettings, saveActivitySettings,
} from '../activities-runtime.js';

/**
 * Missions (fork): the screens. Choosing a mission, how hard and with whom; the dungeon map; the result. The rules are in
 * src/mission-core.js, the missions in src/mission-packs.js, and a fight is played in the Combat window.
 * The run is saved in the chat after every step, so it can be left and taken up again.
 */

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const button = (text, onClick, className = 'snpc-act-btn') => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
};
const icon = (name) => { const i = el('i', `fa-solid ${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
const chatId = () => getContext()?.chatId;
const showsWalk = () => activitySettings().missionWalk !== false;
const percent = (n) => (n <= 0 ? 0 : Math.max(1, Math.round(n * 100)));

const ICONS = { entrance: 'fa-door-open', fight: 'fa-khanda', elite: 'fa-skull-crossbones', treasure: 'fa-box-open', rest: 'fa-campground', mystery: 'fa-question', event: 'fa-comment-dots', bargain: 'fa-hand-holding', boss: 'fa-skull' };
const KIND_WORDS = { entrance: 'Entrance', fight: 'Fight', elite: 'Elite', mystery: 'Unknown place', bargain: 'An offer' };
const PART_WORDS = { finished: 'Finished', standing: 'Nobody fell', health: 'Health left', speed: 'Speed', explored: 'Explored' };

/** The Combat window is a module of its own: it is asked for only when a fight begins. */
const combat = () => import('../../combat/combat-window.js');

/** Draws a screen again without losing where somebody was: the scroll, and the control the keyboard was on. */
function keepPlace(main, redraw) {
    const controls = () => [...main.querySelectorAll('button, select, input, textarea')];
    const had = document.activeElement;
    const at = main.contains(had) ? controls().indexOf(had) : -1;
    const group = at >= 0 ? had.closest('[role="radiogroup"]')?.getAttribute('aria-label') : '';
    redraw();
    if (at < 0) return;
    const same = group && [...main.querySelectorAll('[role="radiogroup"]')].find(g => g.getAttribute('aria-label') === group)?.querySelector('[aria-checked="true"]');
    const all = controls();
    (same || all[Math.min(at, all.length - 1)])?.focus({ preventScroll: true });
}

/** What was chosen on the setup screen, and how the map was left, for as long as the page is open. */
const picked = { mission: '', difficulty: 'normal', party: null };
let art = null;
let walking = false;
/** The scene the party walked into, while there is something to do in it: { root, key }. */
let still = null;
const view = { run: '', y: null, at: '', keep: '' };

/** The world as missions see it: its rules, enemies, words and missions. */
function world() {
    const type = activeCombatType();
    if (!type) return null;
    const classes = genericClasses(type.id);
    const pack = packFor(type.id, classes);
    return { type, classes, words: readWords(pack.words), missions: missionsFor(pack, classes, getSettings().combatMissions?.[type.id]) };
}

const bestKey = (w, mission, difficulty) => `${w.type.id}/${mission.id}/${difficulty}`;

/** The record somebody of the party fights with: the player's persona card, or a character's card. */
const recordOf = (id) => (id === 'player' ? playerRecord() || { id: 'player', name: userName() } : (getSettings().characters || []).find(c => c.id === id) || null);
const viewOf = (w, record) => project({ ...(getTypeData(record, w.type.dataKey) || {}), pools: {} }, w.type);
/** What the enemies of a mission are multiplied by for these people (ids) at this difficulty. */
const scaleFor = (w, mission, ids, difficulty) => partyScale(w.type, ids.map(id => getTypeData(recordOf(id), w.type.dataKey)),
    mission.enemies.map(e => w.classes.find(c => c.id === e.id)).filter(Boolean).map(genericSheet), difficulty);
/** Whether the enemies here are ended only by a weak spot, like Titans. */
/** How well somebody heals others: 0, 1, or 2 for a strong healer. */
const healsOf = (w, record) => { const data = getTypeData(record, w.type.dataKey); return data ? healerOf(w.type, data, record.name).level : 0; };
const giants = (w, mission) => hasBody(w.type, [...mission.enemies, mission.boss].map(e => w.classes.find(c => c.id === e.id)).filter(Boolean).map(c => ({ data: genericSheet(c) })));
const runScale = (w, mission, run) => scaleFor(w, mission, run.party.map(p => p.id), run.difficulty);
const foeRecords = (w, ids, scale, taken = []) => {
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    const records = expandGenericPicks([...counts].map(([classId, count]) => ({ classId, count })), w.classes, w.type, { taken, imageOf: (classId) => enemyPortraitUrl(w.type.id, classId) });
    for (const r of records) r.combat = { ...r.combat, types: { ...r.combat?.types, [w.type.dataKey]: fitFoe(w.type, getTypeData(r, w.type.dataKey), scale) } };
    return records;
};
const spotOfBoss = (mission, run) => core.spotOf(mission, run.at)?.kind === 'boss';
const foesText = (w, ids) => genericSummary([...new Set(ids)].map(classId => ({ classId, count: ids.filter(x => x === classId).length })), w.classes);

/** How the party does at a kind of test: who is best at it and their chance. The enemies of the mission set the bar. */
function bestAt(w, mission, run, test) {
    const stat = core.testStat(w.type, test);
    const bars = !stat ? [] : mission.enemies.map(e => w.classes.find(c => c.id === e.id)).filter(Boolean).map(c => project(fitFoe(w.type, genericSheet(c), runScale(w, mission, run)), w.type).stats[stat.id]);
    const bar = bars.reduce((a, b) => a + b, 0) / Math.max(1, bars.length);
    let best = null;
    for (const p of core.standing(run)) {
        const record = recordOf(p.id);
        const chance = stat && record ? core.testChance(viewOf(w, record).stats[stat.id], bar) : 0.5;
        if (!best || chance > best.chance) best = { person: p, chance, stat };
    }
    return best;
}

/**
 * @param {object} win the activity window
 * @param {{ activity: object, partner: { name: string, alone: boolean }, onLeave: () => void, seat: (win: object, partner: object, sub: string) => void }} ctx
 */
export function runMissions(win, ctx) {
    const w = world();
    const stop = (text) => {
        const box = el('div', 'snpc-act-setup');
        box.append(el('p', 'snpc-act-note', text), button('Back', ctx.onLeave, 'snpc-act-btn is-quiet'));
        win.setView('hub');
        win.setTitle(ctx.activity.label, ctx.activity.icon || 'fa-dungeon');
        win.main.replaceChildren(box);
    };
    if (!w) return stop('Pick world rules for this world first, in World Management. Missions are fought by them.');
    if (!w.missions.length) return stop('This world has no enemies yet. Make some under Modules, Combat, Generic Enemies.');
    if (!combatPrefs().enabled) {
        stop('Combat is switched off. Turn it on under Modules, Combat to explore dungeons: they are fought there. A drawn mission can be settled with dice.');
        const card = offerCard(win, ctx, w);
        win.main.firstChild.lastChild.before(...(card ? [card] : []), button('Draw a mission', () => startDrawn(win, ctx, w)));
        return;
    }

    const run = missionRun();
    const full = run && run.typeId === w.type.id && w.missions.find(m => m.id === run.missionId);
    if (full && core.runFits(full, run) && run.party.every(p => recordOf(p.id))) {
        const mission = core.onMap(full, run);
        // Come in from the menu, which has cleared the seat and the talk: both are set up again.
        view.run = '';
        // Over, but the rewards are not given out yet: the page was closed while they were being chosen.
        if (run.over) return drawEnd(win, ctx, w, mission, run);
        if (!run.fighting) return drawMap(win, ctx, w, mission, run);
        // A fight that went with the page is let go: it can be begun again, or the mission given up.
        return combat().then(({ missionFightOpen }) => {
            if (!missionFightOpen(`${run.id}:${run.fighting}`)) { core.dropFight(run); saveMissionRun(run); }
            drawMap(win, ctx, w, mission, run);
        });
    }
    return drawSetup(win, ctx, w, run ? 'The mission you were on is not there any more (the world, or somebody in the party, has changed), so it was let go.' : '');
}

/** The quick way: everything is drawn, and played with dice (mission-draw.js). */
const kitFor = (w) => ({
    recordOf, combat, showsWalk, foeRecords, scaleFor, viewOf, giants, levelOf: (record) => { try { return Number(viewOf(w, record).metaRole('level')) || 0; } catch { return 0; } },
});
const startDrawn = async (win, ctx, w, offer = null) => (await drawnFightOpen(combat)) ? win.close() : runDrawn(win, { ...ctx, onSetup: () => runMissions(win, ctx) }, w, kitFor(w), offer);

/** The mission that was given in the story and still waits, when everybody and everything it needs is still there. */
function offerHere(w) {
    const o = missionOffer();
    const mission = o?.typeId === w.type.id && w.missions.find(m => m.id === o.missionId);
    const gone = new Set(missionDead().map(p => p.id));
    if (!mission || !o.run.squad.every(p => !gone.has(p.id) && recordOf(p.id)) || !o.run.foes.every(f => w.classes.some(c => c.id === f.classId))) return null;
    return { mission, run: o.run, giver: o.giver };
}

/** The card of a mission that was given in the story. */
function offerCard(win, ctx, w) {
    const offer = offerHere(w);
    if (!offer) return null;
    const card = el('div', 'wk-mission-offer');
    const row = el('div', 'snpc-act-row');
    row.append(button('Set out', () => startDrawn(win, ctx, w, offer)), button('Turn it down', () => {
        if (!window.confirm(`Turn down "${offer.mission.name}"? The story is not told.`)) return;
        saveMissionOffer(null);
        dropOrders();
        runMissions(win, ctx);
    }, 'snpc-act-btn is-quiet'));
    card.append(el('strong', '', `${offer.giver ? `From ${offer.giver}` : 'Given in the story'}: ${offer.mission.name}`), el('span', '', offer.mission.blurb), el('small', '', `With ${andList(offer.run.squad.map(p => (p.id === 'player' ? 'you' : p.name)))}`), row);
    return card;
}

const ORDERS_CHANCE = 0.15;
/** With the setting on: now and then, at most once a story day, somebody with the authority hands out a mission by themselves. */
export function maybeOrders(rng = Math.random) {
    try {
        const s = activitySettings();
        const store = activityStore();
        if (!s.enabled || !s.missionOrders || !store || store.missionOffer || store.ordersDay === currentDay() || missionRun()) return null;
        store.ordersDay = currentDay();
        saveStore();
        const w = rng() < ORDERS_CHANCE ? world() : null;
        const given = w && giveOne(w, kitFor(w));
        if (given) toastr.info(`Your next reply brings a mission: ${given.name}${given.giver ? `, from ${given.giver}` : ''}. It waits under Missions.`, 'Worldkit');
        return given;
    } catch (err) { console.warn('[Worldkit] could not hand out a mission', err); return null; }
}

/**
 * A mission for somebody to ask the player along on by text, not kept yet: { typeId, missionId, giver, run, at, name, blurb, what },
 * or null when none can be given now (no world, no sheet, no mission, or one under way already).
 */
export function missionRequest(giver) {
    try {
        if (!activityStore() || missionRun()) return null;
        const w = world();
        return w ? dealRequest(w, kitFor(w), giver) : null;
    } catch (err) { console.warn('[Worldkit] could not draw a mission to ask for', err); return null; }
}

/**
 * Keeps a mission asked for by text as the one waiting under Missions, in place of any other that waits. The story is not
 * told: the texts are where it was given. False when no chat is open or the world has no such mission any more.
 */
export function takeMissionRequest(offer) {
    const w = world();
    if (!w || !offer || offer.typeId !== w.type.id || !w.missions.some(m => m.id === offer.missionId)) return false;
    dropOrders();
    return saveMissionOffer({ typeId: offer.typeId, missionId: offer.missionId, giver: offer.giver || '', run: offer.run, at: Date.now() });
}

/* ------------------------------------------------------------------ choosing */

function drawSetup(win, ctx, w, note = '') {
    if (note) saveMissionRun(null);
    win.setView('hub');
    win.setTitle(w.words.title, ctx.activity.icon || 'fa-dungeon');
    const gone = new Set(missionDead().map(p => p.id));
    const people = partnerList().map(p => cardOf(p.name)).filter(c => c?.id && !gone.has(c.id));
    if (!picked.party) picked.party = [];
    if (!ctx.partner.alone && !picked.party.length) { const c = cardOf(ctx.partner.name); if (c?.id) picked.party.push(c.id); }
    picked.party = picked.party.filter((id, i, all) => people.some(p => p.id === id) && all.indexOf(id) === i).slice(0, core.PARTY_MAX - 1);
    const full = w.missions.find(m => m.id === picked.mission) || w.missions[0];
    picked.mission = full.id;
    const mission = core.atDifficulty(full, picked.difficulty);
    const again = () => keepPlace(win.main, () => drawSetup(win, ctx, w));
    const best = missionBest();

    const box = el('div', 'snpc-act-setup wk-mission-setup');
    // With the world read again: new enemies and missions may have come.
    box.wkRefresh = () => keepPlace(win.main, () => runMissions(win, ctx));
    if (note) box.append(el('p', 'snpc-act-note', note));
    const quick = button('', () => startDrawn(win, ctx, w), 'wk-mission-card wk-draw-entry');
    quick.append(icon('fa-dice-d20'), el('strong', '', 'Draw a mission'), el('small', '', 'The quick way: a random squad and mission, one fight, and a rank for everybody.'));
    const make = button('', () => { making.open = !making.open; again(); }, `wk-mission-card wk-draw-entry wk-make-entry${making.open ? ' is-open' : ''}`);
    make.setAttribute('aria-expanded', String(making.open));
    make.append(icon('fa-wand-magic-sparkles'), el('strong', '', making.busy ? 'Your dungeon is being made...' : 'Make a dungeon with AI'), el('small', '', `A new dungeon with its own monsters, written by ${connectionName()}.`));
    const given = offerCard(win, ctx, w);
    if (given) box.append(given);
    const entries = el('div', 'wk-mission-entries');
    entries.append(quick, make);
    box.append(entries);
    if (making.open) box.append(makerForm(win, ctx, w, full));
    box.append(el('h4', '', 'Explore a dungeon'));
    const cards = el('div', 'wk-mission-cards');
    cards.setAttribute('role', 'radiogroup');
    cards.setAttribute('aria-label', w.words.one);
    for (const m of w.missions) {
        const card = button('', () => { picked.mission = m.id; again(); }, `wk-mission-card${m === full ? ' is-chosen' : ''}`);
        card.setAttribute('role', 'radio');
        card.setAttribute('aria-checked', String(m === full));
        const names = m.enemies.map(e => w.classes.find(c => c.id === e.id)?.name).filter(Boolean);
        card.append(el('strong', '', m.name), el('small', 'wk-mission-level', 'Made for your party'), el('span', '', m.blurb), el('small', '', `Likely: ${names.join(', ')}`));
        const got = core.DIFFICULTIES.map(d => [d, best[bestKey(w, m, d.id)]]).filter(([, b]) => b).map(([d, b]) => `${d.label} ${w.words.ratings[b.grade]}`);
        card.append(el('small', 'wk-mission-best', got.length ? `Best: ${got.join(' · ')}` : 'Not finished yet'));
        cards.append(card);
    }
    box.append(cards);
    if (ownMissions(w.type.id).some(m => m.id === full.id)) {
        const row = el('div', 'snpc-act-row');
        row.append(button(`Remove ${full.name}`, () => {
            if (!window.confirm(`Remove "${full.name}"? Monsters made for it stay under Combat, Generic Enemies.`)) return;
            saveOwn(w.type.id, ownMissions(w.type.id).filter(m => m.id !== full.id));
            picked.mission = '';
            runMissions(win, ctx);
        }, 'snpc-act-btn is-quiet'));
        box.append(row);
    }

    box.append(el('h4', '', 'Difficulty'));
    const levels = el('div', 'wk-mission-levels');
    levels.setAttribute('role', 'radiogroup');
    levels.setAttribute('aria-label', 'Difficulty');
    for (const d of core.DIFFICULTIES) {
        const b = button('', () => { picked.difficulty = d.id; again(); }, `wk-mission-card${d.id === mission.difficulty ? ' is-chosen' : ''}`);
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(d.id === mission.difficulty));
        b.append(el('strong', '', d.label), el('small', '', `${core.floorsOf(d.id)} stops, then the ${w.words.boss.toLowerCase()}`),
            el('small', '', { easy: 'Fewer enemies, a short climb', normal: 'More ways to choose from, and elites', hard: 'More enemies, the longest climb, the most ways' }[d.id]));
        levels.append(b);
    }
    box.append(levels);

    box.append(el('h4', '', `Who comes along (${picked.party.length} of ${core.PARTY_MAX - 1})`));
    const party = el('div', 'wk-mission-party');
    const chip = (record, drop) => {
        const level = Number(viewOf(w, record).metaRole('level')) || 0;
        const c = el('div', 'wk-mission-person');
        c.append(face(record), el('b', '', record.name), el('small', '', [level ? `Level ${level}` : '', healsOf(w, record) ? 'Healer' : '', `${percent(healthShare(record, w.type))}% health`].filter(Boolean).join(' · ')));
        if (drop) { const x = button('×', drop, 'wk-mission-drop'); x.setAttribute('aria-label', `${record.name} stays behind`); c.append(x); }
        return c;
    };
    const player = recordOf('player');
    party.append(chip(player));
    for (const id of picked.party) party.append(chip(recordOf(id), () => { picked.party = picked.party.filter(x => x !== id); again(); }));
    box.append(party);
    const free = people.filter(p => !picked.party.includes(p.id));
    if (picked.party.length < core.PARTY_MAX - 1 && free.length) {
        const select = el('select', 'snpc-act-select');
        select.dataset.chars = '1';
        select.setAttribute('aria-label', 'Add somebody');
        const first = new Option('Add somebody...', '');
        first.dataset.fixed = '1';
        select.append(first, ...free.map(p => new Option(p.name, p.id)));
        select.value = '';
        select.addEventListener('change', () => { if (select.value) { picked.party.push(select.value); again(); } });
        const row = el('div', 'snpc-act-who');
        row.append(select);
        box.append(row);
        attachCharacterFinder(row);
    }

    if (!picked.party.length) box.append(el('p', 'snpc-act-note', 'Alone, it is a mission for one: enemies come one at a time (two at most on Hard), the boss has no guards, they are easier to beat, and a rest gives back more.'));
    else if (picked.party.length === 1) box.append(el('p', 'snpc-act-note', 'For two, there are fewer enemies and a somewhat easier fight.'));

    // What waits at the end, measured against this party.
    const words = [`The ${w.words.boss.toLowerCase()} here:`];
    try {
        const foes = [mission.boss.id, ...Array(core.guardsFor(mission, picked.party.length + 1, giants(w, mission))).fill(mission.enemies[0].id)];
        const sides = [
            ...['player', ...picked.party].map(id => ({ id, side: 'player', data: { ...getTypeData(recordOf(id), w.type.dataKey), pools: {} } })),
            ...foeRecords(w, foes, scaleFor(w, mission, ['player', ...picked.party], picked.difficulty)).map(r => ({ id: r.id, side: 'foe', data: easedFoe(w.type, getTypeData(r, w.type.dataKey), core.scaleOf(picked.party.length + 1).ease) })),
        ];
        const { label } = hasBody(w.type, sides) ? calibrate(w.type, sides, { mode: 'fight' }) : rate(w.type, sides);
        words.push({ Easy: 'easy for this party.', Medium: 'an even fight for this party.', Hard: 'hard for this party.', Boss: 'far above this party. Bring more people, or choose an easier difficulty.' }[label] || '');
        // A Titan falls only to whoever can open its nape: an easier difficulty would not help there.
        const gate = label === 'Boss' && onlyOpenedBy(w.type, sides.filter(s => s.side === 'foe').map(s => s.data));
        if (gate) words.splice(1, 9, `this party has next to no chance. Only a blow to the open ${gate.weak} brings it down, and that takes ${gate.cutBy.join(' or ')}. Bring somebody who has it.`);
        if (label === 'Boss' || label === 'Hard') box.append(el('p', 'snpc-act-note wk-mission-warn', words.join(' ')));
        else box.append(el('p', 'snpc-act-note', words.join(' ')));
    } catch (err) { console.warn('[Worldkit] could not measure the mission', err); }
    if (!activityStore()) box.append(el('p', 'snpc-act-note wk-mission-warn', 'Open a chat first: a mission is kept in it.'));

    const row = el('div', 'snpc-act-row');
    const go = button('Set out', () => {
        const members = ['player', ...picked.party].map((id) => {
            const record = recordOf(id);
            return { id, name: record.name, heals: healsOf(w, record), health: healthShare(record, w.type), resource: viewOf(w, record).pools.resource?.max > 0 ? 1 : null };
        });
        armPeople(w.type, members.map(p => recordOf(p.id)));
        rememberJoiners(members.slice(1).map(p => p.name));
        const run = core.startRun(mission, members, { giants: giants(w, mission), id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}` });
        run.typeId = w.type.id;
        run.log = [];
        saveMissionRun(run);
        drawMap(win, ctx, w, core.onMap(full, run), run);
    });
    // Nobody sets out without a combat sheet.
    const gate = sheetGate(w.type, ['player', ...picked.party].map(recordOf), { level: mission.level, onDone: again });
    if (gate) box.append(gate);
    go.disabled = !activityStore() || Boolean(gate);
    if (gate) go.title = 'Make the combat sheets above first.';
    row.append(go, button('Back', ctx.onLeave, 'snpc-act-btn is-quiet'));
    box.append(row);
    const past = pastMissions(w.words);
    if (past) box.append(past);
    const memory = theDead(again);
    if (memory) box.append(memory);
    const shelf = trophyShelf();
    if (shelf) box.append(shelf);
    win.main.replaceChildren(box);
}

/* ------------------------------------------------------------------ making one */

const ownMissions = (typeId) => { const v = getSettings().combatMissions?.[typeId]; return Array.isArray(v) ? v : []; };
function saveOwn(typeId, list) {
    const s = getSettings();
    if (!s.combatMissions || typeof s.combatMissions !== 'object' || Array.isArray(s.combatMissions)) s.combatMissions = {};
    s.combatMissions[typeId] = list;
    saveSettings();
}

/** What was typed, kept while the form is open and closed. */
const making = { open: false, busy: false, problem: '', wish: '', level: '', invent: true, paste: false, pasted: '' };

/** The connection Activities use, by name: the one picked for them, else the main API. */
function connectionName() {
    const id = getSettings().activitiesProfileId;
    const profile = id && (getContext()?.extensionSettings?.connectionManager?.profiles || []).find(p => p.id === id);
    return profile?.name ? `the Activities connection (${profile.name})` : 'your main API connection';
}

/** The form for making a new one with the model. */
function makerForm(win, ctx, w, chosen) {
    const box = el('div', 'wk-mission-maker');
    const wish = el('textarea', 'text_pole');
    wish.rows = 3;
    wish.maxLength = 600;
    wish.placeholder = 'What should it be like? A flooded crypt with drowned knights... Leave it empty for a surprise.';
    wish.setAttribute('aria-label', 'What should it be like?');
    wish.value = making.wish;
    wish.addEventListener('input', () => { making.wish = wish.value; });
    const level = el('input', 'text_pole');
    Object.assign(level, { type: 'number', min: '1', max: '999', value: making.level || String(Number(viewOf(w, recordOf('player')).metaRole('level')) || chosen.level) });
    level.addEventListener('input', () => { making.level = level.value; });
    const levelBox = el('label', 'wk-mission-makerfield', 'Level ');
    levelBox.append(level);
    const invent = el('input');
    invent.type = 'checkbox';
    invent.checked = making.invent;
    invent.addEventListener('change', () => { making.invent = invent.checked; });
    const inventBox = el('label', 'wk-mission-makerfield');
    inventBox.append(invent, document.createTextNode(' It may invent monsters'));
    const status = el('p', 'snpc-act-note is-small', making.busy ? 'Being made. This can take a minute.' : making.problem || `One request to ${connectionName()}. Pick another under Modules, Activities. A new map is drawn for every visit, with more ways on Normal and Hard.`);
    status.setAttribute('role', 'status');
    const go = button(making.busy ? 'Being made...' : making.problem ? 'Try again' : 'Make it', async () => {
        if (ownMissions(w.type.id).length >= MAX_OWN_MISSIONS) { status.textContent = `There are already ${MAX_OWN_MISSIONS} of yours. Remove one first.`; return; }
        if (making.busy) return;
        making.busy = true;
        making.problem = '';
        go.disabled = true;
        go.textContent = 'Being made...';
        status.textContent = 'Being made. This can take a minute.';
        let problem = '';
        try {
            const made = await makeDungeon(w, { wish: wish.value, level: levelIn(level.value), invent: invent.checked });
            problem = made.problem || '';
            if (made.mission) {
                picked.mission = made.mission.id;
                making.open = false;
                making.wish = '';
                toastr.success(`${made.mission.name} is ready.${made.monsters.length ? ` New: ${andList(made.monsters)}.` : ''}`, 'Worldkit');
            }
        } catch (err) {
            console.warn('[Worldkit] a dungeon could not be made', err);
            problem = `The model could not be reached (${String(err?.message || err).slice(0, 120)}).`;
        }
        making.busy = false;
        making.problem = problem;
        // The menu may have been drawn again meanwhile, so it is the menu on the screen that is brought up to date. Whoever
        // has gone on to something else is left there: it is on the list next time.
        const here = [...document.querySelectorAll('.wk-mission-setup')].find(n => n.wkRefresh);
        here?.wkRefresh();
    });
    go.disabled = making.busy;
    const foot = el('div', 'snpc-act-row');
    foot.append(levelBox, inventBox, go);
    box.append(wish, foot, status, pasteForm(win, ctx, w, () => levelIn(level.value)));
    return box;
}

const levelIn = (v) => Math.min(999, Math.max(1, Math.round(Number(v)) || 1));

/** A dungeon written in a chat, by an assistant card or any other model: its JSON is pasted here. */
function pasteForm(win, ctx, w, levelNow) {
    const box = el('details', 'wk-mission-paste');
    box.open = making.paste;
    box.addEventListener('toggle', () => { making.paste = box.open; });
    const area = el('textarea', 'text_pole');
    area.rows = 4;
    area.placeholder = '{ "name": "...", "monsters": [...] }';
    area.setAttribute('aria-label', 'The dungeon, as JSON');
    area.value = making.pasted;
    area.addEventListener('input', () => { making.pasted = area.value; });
    const status = el('p', 'snpc-act-note is-small', 'An assistant can write one for you in a chat. Copy your enemies and give them to it first, then paste its answer here.');
    status.setAttribute('role', 'status');
    const copy = button('Copy my enemies', async () => {
        const list = buildDungeonRequest({ world: '', words: w.words, classes: w.classes, level: levelNow() }).user.split('\n\n').slice(0, 2).join('\n\n');
        const words = `World: ${[w.type.label, getSettings().activeSystem].filter(Boolean).join(', ')}\n${list}`;
        try { await navigator.clipboard.writeText(words); status.textContent = 'Copied. Paste it into the chat with your assistant.'; } catch {
            // No clipboard, as on a phone without https: shown here to be copied by hand.
            area.value = words;
            area.select();
            status.textContent = 'The browser did not allow copying. The list is in the box above: copy it from there.';
        }
    }, 'snpc-act-btn is-quiet');
    const add = button('Add it', () => {
        if (ownMissions(w.type.id).length >= MAX_OWN_MISSIONS) { status.textContent = `There are already ${MAX_OWN_MISSIONS} of yours. Remove one first.`; return; }
        if (!area.value.trim()) { status.textContent = 'Paste a dungeon first.'; area.focus(); return; }
        const answer = parseJsonReply(area.value) || mendJson(area.value);
        const made = answer ? addDungeon(w, answer, levelIn(answer.level || levelNow())) : { problem: 'That is not a dungeon. Copy everything from the first { to the last }.' };
        if (!made.mission) { status.textContent = made.problem; return; }
        picked.mission = made.mission.id;
        Object.assign(making, { open: false, paste: false, pasted: '' });
        toastr.success(`${made.mission.name} is ready.${made.monsters.length ? ` New: ${andList(made.monsters)}.` : ''}`, 'Worldkit');
        keepPlace(win.main, () => runMissions(win, ctx));
    });
    const row = el('div', 'snpc-act-row');
    row.append(copy, add);
    box.append(el('summary', '', 'Paste a dungeon from a chat'), area, row, status);
    return box;
}

/** Asks for a dungeon and adds it. */
async function makeDungeon(w, { wish, level, invent }) {
    const request = buildDungeonRequest({ world: [w.type.label, getSettings().activeSystem].filter(Boolean).join(', '), words: w.words, classes: w.classes, level, wish, invent, taken: w.missions.map(m => m.name) });
    const raw = await requestOnConnection('activitiesProfileId', request.system, request.user, 5000);
    const answer = parseJsonReply(raw) || mendJson(raw);
    if (!answer) return { problem: `That did not work: ${describeBadReply(raw)}.` };
    return addDungeon(w, { ...answer, ...(invent ? {} : { newMonsters: [] }) }, level);
}

/** Saves the new monsters of a written dungeon, and then the dungeon. */
function addDungeon(w, answer, level) {
    const plan = dungeonFrom(answer, { classes: w.classes, level, taken: w.missions.map(m => m.id) });
    if (!plan) return { problem: 'There is no dungeon in it: it has no name. Try again.' };
    const ids = new Map();
    for (const m of plan.monsters) {
        const before = new Set(genericClasses(w.type.id).map(c => c.id));
        const saved = addGenericClassFor(w.type.id, m);
        // A full list takes no more: the one it is like stands in.
        ids.set(m.name, saved && !before.has(saved.id) ? saved.id : w.classes.find(c => c.name === m.like)?.id || '');
    }
    const mission = plan.finish(name => ids.get(name) || '');
    if (!readMission(mission, genericClasses(w.type.id))) return { problem: 'The dungeon could not be played. Try again.' };
    saveOwn(w.type.id, [...ownMissions(w.type.id), mission]);
    return { mission, monsters: plan.monsters.map(m => m.name) };
}

function face(record) {
    const f = el('span', 'wk-mission-face');
    paintFace(f, { portrait: typeof record?.imageUrl === 'string' ? record.imageUrl : '', words: ' ' });
    return f;
}

/* ------------------------------------------------------------------ the map */

const HELP = [
    { title: 'The map', text: 'Climb from the bottom to the boss at the top. Tap a glowing place to go there. There is no way back down, so choosing one way is letting the others go. Look ahead before you choose.' },
    { title: 'The places', text: 'Crossed blades are a fight. A skull with crossed bones is an elite: tougher, but it always leaves a keepsake. A box is treasure. A tent is a camp. A ? can be anything: a choice to make, an offer with a catch, treasure or an ambush.' },
    { title: 'Keepsakes', text: 'They help by themselves for as long as the mission lasts, and stay behind when it ends. They are never in the inventory. Tap one above the map to read what it does.' },
    { title: 'Rewards', text: 'What you bring home. Fights, ? places and the boss leave them, and after the boss you choose one more: the better your rating, the better the choices. They go to your inventory, or to the trophy shelf when it is off.' },
    { title: 'Camps', text: 'Good for one thing: a rest, time with somebody, or a look ahead. A rest gives the most health. On top of that, every camp can revive one of the fallen, and with a healer still standing, everybody. A strong healer gets them up with more health. Somebody you spent time with gets back up at once, one time, when they fall.' },
    { title: 'Fights', text: 'Enemies close the way on until they are beaten. The fight is played in the Combat window, and health carries over to the next one. Win, and everybody standing catches their breath. Whoever falls is out until a camp. Lose with somebody still standing, and you are driven back a step.' },
    { title: 'Talking', text: 'Choose above the text box who hears you: one person, the party, or everyone here, which takes in the enemies in front of you. Whoever has something to say answers.' },
    { title: 'Getting out', text: 'You can turn back wherever no enemies stand, and keep the rewards you found. If everybody falls, they are lost.' },
    { title: 'The rating', text: 'Beating the boss counts most. The rest is for keeping everybody on their feet, health left, fights that do not drag on, and what you dared on the way: elites, treasure, ? places, and time with somebody at a camp.' },
];

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

/** The ways of the map, as dotted lines: gone, open now, still possible, and out of reach. */
function drawWays(mission, run, ways, ahead) {
    const at = Object.fromEntries(mission.spots.map(s => [s.id, [s.x * 100, s.y * 100]]));
    const root = svg('svg', { viewBox: '0 0 100 100', class: 'wk-mission-ground', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    for (const [a, b] of mission.lines) {
        const gone = run.seen.includes(a) && run.seen.includes(b);
        const cls = gone ? ' is-gone' : a === run.at && ways.includes(b) ? ' is-open' : ahead.has(a) ? '' : ' is-lost';
        root.append(svg('line', { x1: at[a][0], y1: at[a][1], x2: at[b][0], y2: at[b][1], 'vector-effect': 'non-scaling-stroke', class: `wk-mission-way${cls}` }));
    }
    return root;
}

/** A keepsake as something to tap: its picture, name and what it does. */
function keepsakeCard(id, onClick) {
    const k = keepsakeOf(id);
    const b = button('', onClick, `wk-keep-card is-${k.tier}`);
    b.append(icon(k.icon), el('strong', '', k.name), el('small', '', k.text));
    return b;
}

/** What the party carries, above the map. Tapping one tells what it does. */
function keepsakeRow(run) {
    const box = el('div', 'wk-keep-row');
    const told = el('p', 'wk-keep-told');
    told.setAttribute('role', 'status');
    if (!run.keeps.length) { box.append(el('small', '', 'No keepsakes yet. Treasure, elites and ? places have them.')); return box; }
    const all = run.keeps.filter(x => keepsakeOf(x.id));
    const tell = () => {
        const x = all.find(y => y.id === view.keep);
        const k = x && keepsakeOf(x.id);
        told.replaceChildren(...(k ? [el('b', '', k.name), document.createTextNode(` ${k.text}${x.used ? ' Used up.' : ''}`)] : []));
        told.hidden = !k;
        for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.keep === view.keep));
    };
    for (const x of all) {
        const k = keepsakeOf(x.id);
        const b = button('', () => { view.keep = view.keep === x.id ? '' : x.id; tell(); }, `wk-keep is-${k.tier}${x.used ? ' is-used' : ''}`);
        b.dataset.keep = x.id;
        b.title = `${k.name}: ${k.text}`;
        b.setAttribute('aria-label', `${k.name}${x.used ? ', used up' : ''}`);
        b.append(icon(k.icon));
        box.append(b);
    }
    box.append(told);
    tell();
    return box;
}
const keepText = (ids) => andList(ids.map(id => keepsakeOf(id)?.name).filter(Boolean));

function drawMap(win, ctx, w, mission, run, news = '') {
    // A mission begun before somebody lost their sheet, or before sheets were asked for.
    const gate = sheetGate(w.type, core.standing(run).map(p => recordOf(p.id)), { level: mission.level, onDone: () => drawMap(win, ctx, w, mission, run, news) });
    if (gate) { const box = el('div', 'snpc-act-setup'); box.append(el('h3', '', mission.name), gate); win.main.replaceChildren(box); return; }
    const chat = chatId();
    const save = () => saveMissionRun(run);
    const alive = () => win.isOpen() && chatId() === chat;
    const redraw = (text = '') => {
        const had = document.activeElement;
        const mine = !had || had === document.body || win.main.contains(had);
        drawMap(win, ctx, w, mission, run, text);
        // The keyboard goes on from what can be done here, or from the place itself. Somebody typing is left alone.
        if (mine) (win.main.querySelector('.wk-mission-card-here .snpc-act-row button') || win.main.querySelector('.wk-mission-spot.is-here'))?.focus({ preventScroll: true });
    };
    const say = (text) => { run.log = [...(run.log || []), text].slice(-40); win.addLine('', text, 'system'); };
    const step = (text) => { say(text); save(); redraw(text); };
    if (view.run !== run.id) {
        Object.assign(view, { run: run.id, y: null, at: '', keep: '' });
        const mate = run.party.find(p => p.id !== 'player');
        win.resetTalk();
        // Pictures and figures as they are now: some may have been added since.
        art = Promise.all([loadMapArt(), readWalkPictures()]).catch(() => {});
        ctx.seat(win, mate ? { name: mate.name, avatar: recordOf(mate.id)?.imageUrl || '', alone: false } : { name: '', alone: true }, mission.name);
        if (run.party.length > 2) win.setPartner(andList(run.party.filter(p => p.id !== 'player').map(p => p.name)), recordOf(mate.id)?.imageUrl || '', mission.name);
        win.setHelp(HELP);
        for (const text of run.log || []) win.addLine('', text, 'system');
    }
    // Who hears you: one of them, the party, or everybody here with the enemies. One request, and only when you speak.
    const mates = core.standing(run).filter(p => p.id !== 'player').map(p => p.name);
    const near = core.foesHere(run).length ? foeRecords(w, core.foesHere(run), runScale(w, mission, run), run.party.map(p => p.name)) : [];
    win.setTalkTo([
        ...(mates.length > 1 ? [['@party', 'Talk to the party']] : []),
        ...(near.length && mates.length ? [['*', 'Talk to everyone here']] : []),
        ...mates.map(n => [n, `Talk to ${n}`]),
    ]);
    win.onSay(async (text, { to = '' } = {}) => {
        const names = to === '*' ? [...mates, ...near.map(r => r.name)].slice(0, 8) : to === '@party' ? mates : mates.includes(to) ? [to] : mates.slice(0, 1);
        if (!names.length) { win.addLine('', 'Nobody is left standing to answer.', 'system'); return; }
        const place = core.spotOf(mission, run.at);
        const stateText = `${mission.name}: ${mission.blurb} ${place.name ? `They are at: ${place.name}. ` : ''}The party: ${run.party.map(p => `${p.name} ${p.health > 0 ? `${percent(p.health)}% health` : 'has fallen'}`).join(', ')}. ${near.length ? `In front of them: ${near.map(r => r.name).join(', ')}. ` : ''}${(run.log || []).slice(-5).join(' ')}`;
        const round = win.talkNo?.();
        win.addLine(names.length > 1 ? 'They' : names[0], '...', 'typing');
        const said = names.length > 1
            ? await askGroup({ names, enemies: near.filter(r => names.includes(r.name)).map(r => ({ name: r.name, note: r.note || '' })), others: run.party.map(p => p.name), label: w.words.one, stateText, playerText: text, talkSoFar: win.talk() })
            : [{ who: names[0], text: (await askPartner({ partner: names[0], label: w.words.one, beat: 'chat', playerText: text, talkSoFar: win.talk(), stateText }))?.text }];
        if (!win.isOpen() || !alive() || win.talkNo?.() !== round) return;
        win.removeTyping();
        for (const l of said) if (l.text) win.addLine(l.who, l.text, 'bot');
    });
    win.setView('play');
    win.setTitle(`${mission.name} (${core.difficultyOf(run.difficulty).label})`, ctx.activity.icon || 'fa-dungeon');

    const spot = core.spotOf(mission, run.at);
    const ways = core.openWays(mission, run);
    const ahead = core.stillAhead(mission, run);
    const kindWord = (kind) => KIND_WORDS[kind] || w.words[kind];
    /** What a place shows as: an unknown one as itself, until it is known. */
    const faceOf = (s) => (core.isKnown(run, s) ? core.kindAt(run, s) : 'mystery');

    /* ---- the map ---- */
    const frame = el('div', 'wk-mission-frame');
    const port = el('div', 'wk-mission-port');
    const map = el('div', `wk-mission-map is-${mission.look}`);
    // The whole map fits the frame when its places still have room to be tapped; else it is this high, and Up and Down look along it.
    map.style.setProperty('--floors', String(mission.floors + 2.2));
    map.append(drawWays(mission, run, ways, ahead));
    // From the start upward, so the keyboard and a screen reader go the way the party goes.
    for (const s of mission.spots) {
        const kind = faceOf(s);
        const open = ways.includes(s.id);
        const here = s.id === run.at;
        const been = run.seen.includes(s.id);
        const b = button('', () => {
            if (!open || walking || !alive()) return;
            const hidden = kind === 'mystery';
            // Settled and saved first, shown after: closing the window half way loses nothing.
            core.moveTo(mission, run, s.id);
            save();
            walk(arrivalAt(s, hidden)).then(arrived);
        }, `wk-mission-spot is-${s.kind}${open ? ' is-open' : ''}${here ? ' is-here' : ''}${been ? ' is-been' : ahead.has(s.id) ? '' : ' is-lost'}`);
        b.style.left = `${s.x * 100}%`;
        b.style.top = `${s.y * 100}%`;
        b.setAttribute('aria-label', `${kindWord(kind)}${s.name && kind !== 'mystery' ? `: ${s.name}` : ''}, ${s.floor ? `stop ${s.floor}` : 'the start'}${here ? ', you are here' : open ? ', you can go here' : been ? ', done' : ahead.has(s.id) ? '' : ', out of reach'}`);
        b.title = kindWord(kind);
        if (!open) { b.setAttribute('aria-disabled', 'true'); if (!here) b.tabIndex = -1; }
        const dot = el('span', 'wk-mission-dot');
        dot.append(icon(been && !here && !['entrance', 'boss'].includes(s.kind) ? 'fa-check' : ICONS[kind]));
        b.append(dot);
        if (here) { const who = el('span', 'wk-mission-here'); for (const p of core.standing(run)) who.append(face(recordOf(p.id))); b.append(who); }
        map.append(b);
    }
    port.append(map);
    frame.append(port);
    dragToMove(port);
    const look = el('div', 'wk-mission-look');
    for (const [name, label, by] of [['fa-chevron-up', 'Look further up', -1], ['fa-chevron-down', 'Look further down', 1]]) {
        const b = button('', () => { port.scrollTop += by * port.clientHeight * 0.6; }, 'wk-mission-lookto');
        b.setAttribute('aria-label', label);
        b.append(icon(name));
        look.append(b);
    }
    frame.append(look);
    const legend = el('p', 'wk-mission-legend');
    for (const kind of ['fight', ...(mission.spots.some(s => s.kind === 'elite') ? ['elite'] : []), 'mystery', 'treasure', 'rest', 'boss']) { const one = el('span'); one.append(icon(ICONS[kind]), document.createTextNode(` ${kindWord(kind)}`)); legend.append(one); }

    /* ---- what is here ---- */
    const card = el('div', 'wk-mission-card-here');
    card.setAttribute('aria-live', 'polite');
    const acts = el('div', 'snpc-act-row');
    const title = el('h4');
    title.append(icon(ICONS[core.kindAt(run, spot)]), document.createTextNode(` ${spot.name || kindWord(core.kindAt(run, spot))}`));
    card.append(title);
    if (news) card.append(el('p', 'wk-mission-news', news));
    const things = core.thingsHere(mission, run);
    if (things.includes('offer')) {
        card.append(el('p', '', run.offer.length > 1 ? 'Take one. It helps for the rest of this mission.' : 'It helps for the rest of this mission.'));
        const cards = el('div', 'wk-keep-cards');
        for (const id of run.offer) cards.append(keepsakeCard(id, () => { if (core.takeOffer(run, id)) step(`Taken: ${keepText([id])}.`); }));
        card.append(cards);
        acts.append(button('Take none', () => { if (core.takeOffer(run)) step('Everything is left where it was.'); }, 'snpc-act-btn is-quiet'));
    }
    if (things.includes('fight')) {
        const foes = core.foesHere(run);
        card.append(el('p', '', `In the way: ${foesText(w, foes)}.${spot.kind === 'elite' ? ' Tougher than most. Beating them always leaves a keepsake.' : ''}`));
        const go = button(run.fighting ? 'Back to the fight' : 'Fight', async () => {
            go.disabled = true;
            if (walking) return;
            // Straight from the scene. One that isn't there (the page was loaded again) is put up first; a fight that is going on is only shown.
            if (!showsWalk() || calm()) await fight();
            else if (run.fighting) await playCut(w.type.id, fight);
            else { const scene = still?.key === hereKey() ? still.root : await walk(arrivalAt(spot, false), 0); still = null; if (scene) return arrived(scene); await fight(); }
            if (win.isOpen()) redraw();
        });
        acts.append(go);
    }
    if (things.includes('loot')) {
        card.append(el('p', '', 'Nobody has opened it yet.'));
        acts.append(button('Open it', async () => {
            if (walking || !alive()) return;
            const eyes = bestAt(w, mission, run, 'wits');
            const out = core.openChest(mission, run, { chance: eyes?.chance ?? 0.5 });
            const trap = out.trap && !out.spotted ? 'A trap! ' : out.trap ? `${eyes.person.name} sees the trap in time. ` : '';
            const news = `${trap}The treasure is open.${out.loot.length ? ` To bring home: ${lootText(out.loot)}.` : ''}`;
            // Kept first, shown after, as with a walk.
            say(news);
            save();
            if (showsWalk() && !calm() && frame.isConnected) {
                walking = true;
                try {
                    const scene = sceneFor(mission, w.type.id);
                    const over = still?.key === hereKey();
                    if (over) for (const old of still.root.querySelectorAll('.wk-arr')) old.remove();
                    await playChest(frame, { typeId: w.type.id, items: out.loot.map(i => (i.qty > 1 ? `${i.qty} x ${i.name}` : i.name)), trap: !out.trap ? '' : out.spotted ? 'seen' : 'sprung', word: core.chestWord(run), over, scene: over ? '' : scene.back || scene.mid || '' });
                } catch (err) { console.warn('[Worldkit] the chest could not be shown', err); } finally { walking = false; }
            }
            if (alive()) redraw(news);
        }));
    }
    if (things.includes('event')) {
        const event = mission.events[run.holds[run.at].event];
        card.append(el('p', '', event.text));
        event.options.forEach((o, i) => {
            const by = o.test ? bestAt(w, mission, run, o.test) : null;
            const b = button(o.label, () => {
                const out = core.tryEvent(mission, run, i, { chance: by?.chance ?? 1, who: by?.person.id || '' });
                step(`${by ? `${by.person.name}: ` : ''}${out.text}${out.keeps.length ? ` Found a keepsake: ${keepText(out.keeps)}.` : ''}${out.loot.length ? ` To bring home: ${lootText(out.loot)}.` : ''}${out.fight ? ' It comes to a fight.' : ''}`);
            });
            if (by) b.append(el('small', '', ` ${by.person.name}${by.stat ? `, ${by.stat.label || by.stat.id}` : ''} ${Math.round(core.eventChance(run, by.chance) * 100)}%`));
            acts.append(b);
        });
    }
    if (things.includes('bargain')) {
        const id = core.bargainHere(run);
        card.append(el('p', '', 'Something lies here that nobody should have left behind. It would help, but there is a catch.'));
        const cards = el('div', 'wk-keep-cards');
        cards.append(keepsakeCard(id, () => { if (core.takeBargain(mission, run, true)) step(`Taken: ${keepText([id])}.`); }));
        card.append(cards);
        acts.append(button('Leave it there', () => { if (core.takeBargain(mission, run, false)) step('It stays where it lies.'); }, 'snpc-act-btn is-quiet'));
    }
    if (things.includes('revive')) {
        const by = core.healerUp(run);
        card.append(el('p', '', by ? `${by.id === 'player' ? 'You can' : `${by.name} can`} see to all of the fallen, whatever else you do here.` : 'There is time to see to one of the fallen, whatever else you do here.'));
        for (const p of run.party.filter(x => x.health <= 0)) acts.append(button(`Revive ${p.name}`, () => { if (core.revive(mission, run, p.id)) step(`${by ? `${by.id === 'player' ? 'You heal' : `${by.name} heals`} ${p.name}, who` : p.name} is back on their feet.`); }));
    }
    if (things.includes('rest')) campCard();
    // Before the first step there is nothing to bring home: no button there, where a second tap on Set out could land. Give up asks first.
    if (things.includes('leave') && (run.boss || run.seen.length > 1)) {
        const quiet = !run.boss && ways.length;
        acts.append(button(run.boss ? 'Finish the mission' : 'Turn back and leave', () => {
            if (!run.boss && !window.confirm('Are you sure you want to leave the mission? You keep the rewards you found, for a lower rating.')) return;
            if (!core.leave(mission, run)) return;
            save();
            finish();
        }, `snpc-act-btn${quiet || things.length > 1 ? ' is-quiet' : ''}`));
    }
    if (things.length === 1 && things[0] === 'leave') card.append(el('p', 'snpc-act-note is-small', run.boss ? 'It is done. Time to go home.' : spot.kind === 'entrance' ? 'Choose the first place on the map.' : 'Done here. Choose where to go on the map.'));
    card.append(acts);

    /** A camp: a rest, time with somebody, or a look ahead. One of them. */
    function campCard() {
        const gives = `${Math.round(core.restHeal(run) * 100)}%`;
        card.append(el('p', '', 'A fire, and a quiet hour. There is time for one thing.'));
        const cards = el('div', 'wk-keep-cards');
        const choice = (name, title, text, onClick) => { const b = button('', onClick, 'wk-keep-card is-camp'); b.append(icon(name), el('strong', '', title), el('small', '', text)); cards.append(b); };
        choice('fa-bed', 'Rest', `Everybody gets ${gives} health back${run.party.some(p => p.resource !== null) ? ', and all of what they fight with' : ''}.`, () => { if (core.camp(mission, run, 'rest').ok) step('The party rests.'); });
        for (const p of core.standing(run).filter(x => x.id !== 'player')) {
            choice('fa-mug-hot', `Sit with ${p.name}`, `A talk by the fire. ${p.name} gets back up at once, one time, when they fall. Everybody gets a little health back.`, () => {
                title.lastChild.textContent = ` By the fire with ${p.name}`;
                const row = el('div', 'snpc-act-row');
                for (const t of core.CAMP_TALK) row.append(button(t.label, () => sit(p, t)));
                row.append(button('Something else', () => redraw(), 'snpc-act-btn is-quiet'));
                cards.replaceWith(row);
                row.firstChild.focus({ preventScroll: true });
            });
        }
        // Only when there is something to find out: it takes the place of a rest.
        if (core.unknownAhead(mission, run).length) choice('fa-binoculars', 'Look ahead', 'Somebody scouts the way: what the ? places of the next 3 floors hold. Everybody gets a little health back.', () => { const out = core.camp(mission, run, 'scout'); if (out.ok) step(out.found ? `The way ahead is clearer: ${out.found} unknown ${out.found === 1 ? 'place is' : 'places are'} known now.` : 'Somebody scouts ahead. There is nothing unknown on the next floors.'); });
        card.append(cards);
    }

    /** Time with somebody: settled first, then they answer, in the talk beside the map. */
    async function sit(p, talk) {
        const before = win.talk();
        if (!alive() || !core.camp(mission, run, 'bond', p.id).ok) return;
        step(`You sit with ${p.name} by the fire.`);
        win.addLine(userName(), talk.say, 'user');
        const round = win.talkNo?.();
        win.addLine(p.name, '...', 'typing');
        const said = await askPartner({
            partner: p.name, label: w.words.one, beat: 'chat', playerText: talk.say, talkSoFar: before,
            stateText: `${mission.name}: ${mission.blurb} The party has made camp and it is quiet. ${userName()} sits down beside ${p.name} by the fire, just the two of them. ${(run.log || []).slice(-6).join(' ')}`,
        }).catch(() => null);
        if (!win.isOpen() || !alive() || win.talkNo?.() !== round) return;
        win.removeTyping();
        if (said?.text) win.addLine(p.name, said.text, 'bot'); else win.addLine('', talk.quiet.replace('{name}', p.name), 'system');
    }

    /* ---- the party ---- */
    const party = el('div', 'wk-mission-party');
    for (const p of run.party) {
        const c = el('div', `wk-mission-person${p.health > 0 ? '' : ' is-down'}`);
        const bar = el('span', 'wk-mission-bar');
        const fill = el('span');
        fill.style.width = `${percent(p.health)}%`;
        bar.append(fill);
        const pool = w.type.pools.find(x => x.role === 'resource');
        c.append(face(recordOf(p.id)), el('b', '', p.name), bar, el('small', '', p.health > 0 ? `${percent(p.health)}%${p.resource !== null && pool ? ` · ${pool.abbr || pool.label} ${Math.round(p.resource * 100)}%` : ''}` : 'Fallen'));
        party.append(c);
    }
    const foot = el('div', 'wk-mission-foot');
    foot.append(el('small', '', `To bring home: ${run.loot.length ? lootText(run.loot) : 'nothing yet'}`));
    const seen = el('label', 'wk-mission-walkbox');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = activitySettings().missionWalk !== false;
    box.addEventListener('change', () => { activitySettings().missionWalk = box.checked; saveActivitySettings(); });
    seen.append(box, document.createTextNode(' Show the walk'));
    foot.append(seen);
    if (!run.fighting) foot.append(button('Give up', () => {
        if (!window.confirm('Are you sure you want to give up the mission? The rewards you found are lost.')) return;
        if (core.giveUp(run)) { save(); finish(); }
    }, 'wk-mission-giveup'));

    const root = el('div', 'wk-mission');
    // What is asked here lies in the screen itself, along its lower edge: the scene, or the map when there is none.
    const plain = things.every(t => t === 'leave');
    card.classList.toggle('is-plain', plain);
    if (still) {
        const { root: scene, key } = still;
        if (key === hereKey() && !plain) {
            const peek = button('Map', () => { const off = frame.classList.toggle('is-peek'); peek.setAttribute('aria-pressed', String(off)); }, 'wk-mission-peek');
            peek.setAttribute('aria-pressed', 'false');
            frame.append(scene, peek);
        } else {
            still = null;
            if (key.startsWith(`${run.id}:`) && !calm()) { frame.append(scene); Promise.race([scene.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'both' }).finished, new Promise(r => setTimeout(r, 700))]).finally(() => scene.remove()); } else scene.remove();
        }
    }
    // More than the frame has room for is turned into pages. The keepsakes to choose from begin on the first one.
    const inner = el('div', 'wk-mission-card-in');
    inner.append(...card.childNodes);
    card.append(inner);
    attachPages(inner, { key: () => `${run.id}:${run.at}:${things.join()}`, loose: '.wk-keep-cards' });
    frame.append(card);
    root.append(keepsakeRow(run), frame, legend, party, foot);
    // The map stays where it was looked at; the first time, and after a step, where the party stands is in sight.
    win.main.replaceChildren(root);
    // Where the party stands is in sight, a little below the middle: what matters is above it.
    const y = spot.y * map.offsetHeight - Math.max(port.clientHeight * 0.4, Math.min(port.clientHeight * 0.68, port.clientHeight - card.offsetHeight - 60));
    port.scrollTop = view.at === run.at && view.y !== null ? view.y : y;
    const lookNeeded = () => { look.hidden = port.scrollHeight <= port.clientHeight + 1; };
    lookNeeded();
    if (typeof ResizeObserver === 'function') new ResizeObserver(lookNeeded).observe(port);
    view.at = run.at;
    view.y = port.scrollTop;
    port.addEventListener('scroll', () => { view.y = port.scrollTop; }, { passive: true });

    /** What the walk to a place ends with. hidden: nobody knew what was there. */
    function arrivalAt(s, hidden) {
        const kind = core.kindAt(run, s);
        const note = s.name || '';
        if (kind === 'fight' || kind === 'elite' || kind === 'boss') {
            const foes = core.foesHere(run);
            if (!foes.length) return null;
            return { kind, hidden, word: kind === 'boss' ? kindWord('boss') : hidden ? 'Ambush!' : kind === 'elite' ? 'Elite fight!' : 'Fight!', note: foesText(w, foes) };
        }
        return ['treasure', 'event', 'bargain', 'rest'].includes(kind) ? { kind, hidden, word: kindWord(kind), note } : null;
    }
    function hereKey() { return `${run.id}:${run.at}`; }
    /** The walk is over: into the fight it ended in, or on with what there is to do in the scene. */
    async function arrived(scene) {
        if (!alive()) { scene?.remove(); return; }
        if (scene && core.thingsHere(mission, run).includes('fight')) {
            walking = true;
            try { await carryIn(scene, w.type.id, fight); } finally { walking = false; }
            if (win.isOpen()) redraw();
            return;
        }
        still = scene ? { root: scene, key: hereKey() } : null;
        redraw();
    }
    /** Gives back the scene it ended in, when there is something there. */
    async function walk(arrive, ms) {
        if (!showsWalk() || calm()) return null;
        walking = true;
        try {
            await Promise.race([art, new Promise(r => setTimeout(r, 1500))]);
            const { missionFigures } = await combat();
            const people = core.standing(run).map(p => ({ id: p.id, record: recordOf(p.id) }));
            const figures = missionFigures(people, foeRecords(w, core.foesHere(run), runScale(w, mission, run), people.map(p => p.record.name)));
            if (frame.isConnected) return await playWalk(frame, { mission, typeId: w.type.id, back: false, arrive, stay: Boolean(arrive), meanwhile: core.foesHere(run).length ? prepare : null, ...(ms === undefined ? {} : { ms }), ...figures });
        } catch (err) { console.warn('[Worldkit] the walk could not be shown', err); } finally { walking = false; }
        return null;
    }

    let made = null;
    /** The fight here, worked out once: ahead of time while the walk still plays, or when it is asked for. */
    const prepare = () => { made ||= makeFight(); return made; };
    async function fight() {
        const show = await prepare();
        made = null;
        if (!show) return false;
        win.close();
        show();
        return true;
    }
    /** Gives what shows it, or null when it could not begin. */
    async function makeFight() {
        try {
            const { beginMissionFight, missionFightOpen } = await combat();
            const token = () => `${run.id}:${run.fighting}`;
            if (run.fighting && missionFightOpen(token())) return () => missionFightOpen(token(), true);
            // The page was loaded again in the middle of it: the fight starts over, with the health from before.
            core.dropFight(run);
            const no = core.beginFight(run);
            const place = run.at;
            const foes = foeRecords(w, core.foesHere(run), runScale(w, mission, run), run.party.map(p => p.name));
            // Whoever waits at the end is marked as the boss, whatever class they are.
            const chief = spotOfBoss(mission, run) && foes.find(r => r.classId === mission.boss.id);
            for (const r of foes) if (r === chief) r.boss = true; else delete r.boss;
            const out = await beginMissionFight({
                token: token(), foes, later: true, level: core.difficultyOf(run.difficulty).level,
                ease: core.fightTerms(mission, run), edge: core.edgeHere(mission, run), maps: mission.fightMaps,
                party: core.standing(run).map(p => ({ id: p.id, record: recordOf(p.id), health: p.health, resource: p.resource })),
                onEnd: (result) => {
                    if (chatId() !== chat) return;
                    const names = foesText(w, run.holds[place].foes);
                    const done = core.endFight(mission, run, { ...result, no });
                    if (!done.ok) return;
                    const fell = `${done.fell.length ? ` ${andList(done.fell)} fell.` : ''}${done.back?.length ? ` ${andList(done.back)} got back up.` : ''}`;
                    const text = done.won ? `${names} beaten.${fell}${done.keeps.length ? ` A keepsake: ${keepText(done.keeps)}.` : ''}${done.loot.length ? ` To bring home: ${lootText(done.loot)}.` : ''}`
                        : done.retreat ? `Driven back by ${names}.${fell}` : `${names} beat the whole party.`;
                    say(text);
                    run.news = text;
                    saveMissionRun(run);
                },
                onBack: (figures) => {
                    const under = () => {
                        win.open();
                        if (run.over) { finish(); return null; }
                        const text = run.news || '';
                        delete run.news;
                        redraw(text);
                        return win.main.querySelector('.wk-mission-spot.is-here');
                    };
                    if (showsWalk() && !calm()) carryOut(w.type.id, figures || [], under); else under();
                },
            });
            if (!out.ok) { core.dropFight(run); save(); toastr.warning(out.reason, 'Worldkit'); return null; }
            save();
            return out.show;
        } catch (err) {
            console.error('[Worldkit] the fight of a mission could not begin', err);
            core.dropFight(run);
            save();
            toastr.error('The fight could not begin.', 'Worldkit');
            return null;
        }
    }

    function finish() { drawEnd(win, ctx, w, mission, run); }
}

const lootText = (items) => items.map(i => (i.qty > 1 ? `${i.qty} x ${i.name}` : i.name)).join(', ') || 'nothing';

/** The map can be dragged, with a mouse or a finger. A drag never counts as a tap on a place. */
function dragToMove(port) {
    let from = null;
    let moved = false;
    port.addEventListener('pointerdown', (e) => { if (e.button === 0) { from = [e.clientX, e.clientY, port.scrollLeft, port.scrollTop]; moved = false; } });
    port.addEventListener('pointermove', (e) => {
        if (!from) return;
        if (!(e.buttons & 1)) { from = null; return; }
        if (!moved && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) return;
        moved = true;
        port.scrollLeft = from[2] - (e.clientX - from[0]);
        port.scrollTop = from[3] - (e.clientY - from[1]);
    });
    port.addEventListener('pointerup', () => { from = null; });
    port.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}

/* ------------------------------------------------------------------ the result */

/** After the boss there is something to choose first. What was chosen is saved, so a reload goes on from there. */
function drawEnd(win, ctx, w, mission, run) {
    const prizes = core.prizesOf(mission, run);
    const left = prizes ? prizes.take - prizes.taken.length : 0;
    if (!left) {
        const fallen = core.fallenOf(run);
        if (!fallen.length || run.judged) return drawResult(win, ctx, w, mission, run);
        saveMissionRun(run);
        const done = (ids, over) => { run.dead = ids; if (over) run.judged = true; saveMissionRun(run); };
        return askFallen(win, {
            title: mission.name, dead: run.dead || [], onChange: (ids) => done(ids, false), onDone: (ids) => { done(ids, true); drawResult(win, ctx, w, mission, run); },
            people: fallen.map(p => { const url = recordOf(p.id)?.imageUrl; return { id: p.id, name: p.name, picture: typeof url === 'string' ? url : '' }; }),
        });
    }
    saveMissionRun(run);
    win.setView('hub');
    win.setTitle(mission.name, ctx.activity.icon || 'fa-dungeon');
    const rated = core.rateRun(mission, run);
    const box = el('div', 'snpc-act-result wk-mission-result wk-mission-prizes');
    box.append(el('h3', '', 'Mission complete'), el('p', '', `${w.words.ratings[rated.grade]}, ${rated.score} of 100. ${left > 1 ? `Choose ${left} rewards` : prizes.taken.length ? 'Choose one more reward' : 'Choose a reward'} to bring home.`));
    const cards = el('div', 'wk-keep-cards');
    prizes.items.forEach((it, i) => {
        if (prizes.taken.includes(i)) return;
        const rare = mission.rare.some(r => r.item === it.name);
        const b = button('', () => { if (core.takePrize(run, i)) { saveMissionRun(run); drawEnd(win, ctx, w, mission, run); } }, `wk-keep-card is-${rare ? 'rare' : 'common'}`);
        b.append(icon(rare ? 'fa-star' : 'fa-gift'), el('strong', '', it.qty > 1 ? `${it.qty} x ${it.name}` : it.name), el('small', '', [it.kind, it.note].filter(Boolean).join('. ')));
        cards.append(b);
    });
    box.append(cards);
    win.main.replaceChildren(box);
}

/**
 * What the run left each of the party with goes back to where health is kept (shared-health.js):
 * this chat's Vitals health when the Vitals Tracker is on, the status grade otherwise. The dead are
 * dead in Vitals; whoever fell and was brought home is alive, on 1. A small change is left out: each
 * fight turns health into a pool and back, which is not exact.
 */
function keepPartyHealth(w, party, dead) {
    for (const p of party) {
        try { keepHealth(recordOf(p.id), w.type, Math.max(0, Number(p.health) || 0), { dead: dead.has(p.id), why: 'mission', tolerance: 0.02 }); } catch (err) { console.warn('[Worldkit] could not keep the health of', p.name, err); }
    }
}

function drawResult(win, ctx, w, mission, run) {
    const out = core.settleRun(mission, run);
    const goal = core.goalCount(mission, run);
    // Taken off the chat before anything is handed out: a reload can never hand it out again.
    saveMissionRun(null);
    if (run.over !== 'fallen') noteMission(bestKey(w, mission, run.difficulty), out.grade, out.score);
    const db = (() => { try { return databaseItems(); } catch { return []; } })();
    const items = out.loot.map((i) => { const known = dbItemNamed(db, i.name); return known ? toInventoryItem(known, i.qty) : { name: i.name, qty: i.qty, kind: i.kind, note: i.note }; });
    const shelved = items.length > 0 && !inventoryActive();
    if (shelved) shelveTrophies(items, mission.name);
    const mates = run.party.filter(p => p.id !== 'player').map(p => p.name);
    const sat = [...new Set(run.bonds)];
    const fallen = core.fallenOf(run);
    const dead = fallen.filter(p => (run.dead || []).includes(p.id));
    const quit = core.gaveUp(run);
    const how = quit ? 'gave it up before the end' : { won: `reached the end of it and beat ${foesText(w, [mission.boss.id])}`, left: 'turned back before the end', fallen: dead.length ? 'did not make it through' : 'did not make it through and had to be brought home' }[run.over];
    const story = [
        `${andList(run.party.map(p => p.name))} went on a mission together: ${mission.name}. ${mission.blurb} They ${how}.`,
        ...(run.over === 'fallen' && !dead.length && !quit ? [] : core.fallenStory(fallen, dead.map(p => p.id), andList)),
        sat.length ? `On the way, ${userName()} sat by the fire with ${andList(sat)} for a while.` : '',
        out.best && mates.length ? `${out.best} was the MVP.` : '',
    ].filter(Boolean);
    const about = [mission, { difficulty: run.difficulty, over: run.over }];
    let report = '';
    const shown = settleActivity({
        onReport: (text) => { report = text; }, took: missionMinutes(about[0], { ...about[1], choice: activitySettings().missionTime }),
        activityId: ctx.activity.id, label: w.words.one, partner: mates[0] || '', partners: mates.slice(1), lost: dead.map(p => p.name), lines: win.talk(),
        summary: `${mission.name} (${core.difficultyOf(run.difficulty).label}): ${w.words.ratings[out.grade]}.`,
        extra: story, rewards: { grade: { S: 'perfect', A: 'good', B: 'good', C: 'fair', D: 'poor' }[out.grade], levelXp: out.xp, partnerLevelXp: out.xp, items: inventoryActive() ? items : [] },
    });
    logMission({ name: mission.name, difficulty: run.difficulty, over: quit ? 'quit' : run.over, grade: out.grade, score: out.score, with: mates, died: dead.map(p => p.name).join(', '), loot: items.length ? lootText(items) : '', report });
    markDead(dead.map(p => (p.id === 'player' ? { ...p, name: userName() } : p)), mission.name);
    keepPartyHealth(w, run.party, new Set(dead.map(p => p.id)));
    saveSettings();
    picked.party = null;
    view.run = '';

    const box = el('div', 'snpc-act-result wk-mission-result');
    box.append(el('h3', '', quit ? 'Mission given up' : { won: 'Mission complete', left: 'Turned back', fallen: 'The party has fallen' }[run.over]));
    const grade = el('p', 'wk-mission-grade');
    grade.append(el('b', '', w.words.ratings[out.grade]), el('small', '', ` ${out.score} of 100`));
    box.append(grade);
    const table = el('dl', 'wk-mission-parts');
    for (const p of out.parts) table.append(el('dt', '', PART_WORDS[p.id]), el('dd', '', `${p.points} of ${p.of}`));
    if (goal.of && mission.goal) table.append(el('dt', '', mission.goal), el('dd', '', `${goal.did} of ${goal.of}`));
    box.append(table);
    const list = el('ul');
    if (dead.length) list.append(el('li', '', `Died: ${andList(dead.map(p => p.name))}`));
    if (out.best && mates.length) list.append(el('li', '', `MVP: ${out.best}`));
    if (run.over === 'fallen' && run.loot.length) list.append(el('li', '', 'The rewards you found were lost on the way.'));
    if (run.keeps.length) list.append(el('li', '', `Keepsakes that helped: ${keepText(run.keeps.map(x => x.id))}.`));
    if (shelved) list.append(el('li', '', `On your trophy shelf: ${lootText(items)}.`));
    for (const line of shown) list.append(el('li', '', line));
    box.append(list);
    const row = el('div', 'snpc-act-row');
    if (report) box.append(missionStory(report, about));
    row.append(button('Another mission', ctx.onAgain), button('Back to the hub', ctx.onLeave, 'snpc-act-btn is-quiet'));
    box.append(row);
    win.main.replaceChildren(box);
}
