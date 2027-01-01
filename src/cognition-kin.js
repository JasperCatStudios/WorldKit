import { eventSource } from '../../../../events.js';
import { deadNow, backNow, whoKey } from './cognition-deaths-core.js';
import { getContext } from '../../../../st-context.js';
import { finder } from './who.js';
import { getSettings, saveSettings } from './settings.js';
import { offerDownload } from './utils.js';
import { debugLog } from './constants.js';
import {
    cognitionSettings, cognitionStore, cognitionRoster, castCharacters, currentPlayerId, saveCognitionStore, changeCognition,
    liveKinChanges, liveDeaths, COGNITION_CHANGED_EVENT,
} from './cognition.js';
import { normalizeWorld, kinNames, kinTies, worldToFile, worldFromFile, mergeWorld, worldHasKin, oneWorldOf, partOf, addedTo, stillThere, takeOut, copyFits } from './cognition-kin-core.js';
import {
    storyWorld, saveChangeToWorld, storyChangesToFile, storyChangesFromFile, syncKinSecrets,
} from './cognition-kin-story-core.js';
import { kinBlockLines, sharedCircles, kinFactRecords, kinNamesForAgent } from './cognition-kin-recall-core.js';
import { addRecord, editRecord, removeRecord, undoOne } from './cognition-store-core.js';
import { standingsOf, fightPairs, dropFightStanding, addToStart, dropStandingChanges, STANDING_SIZES, standingKey } from './cognition-standing-core.js';
import { reputationsOf, setReputationStart, reputationStart, dropReputationChanges, reputationKey } from './cognition-reputation-core.js';
import { circleByName } from './cognition-circles-core.js';
import { bumpCognitionRevision } from './cognition-rev.js';
import { conflictBetween, normalizeConflict } from './cognition-conflicts-core.js';
import { setStandingStart } from './cognition-standing-core.js';
import { tieChoice, tiePlan, reputationScore } from './cognition-group-tie-core.js';

/**
 * WorldKit Cognition family trees and circles, the SillyTavern side (fork): where each world's
 * canon lives (settings.worldKin), the open chat's story changes laid over it, and the hooks
 * the rest of Cognition calls. Every rule is in cognition-kin-*-core.js and
 * cognition-circles-core.js.
 */

/** Whether either feature is on. */
export function kinOn() {
    const s = cognitionSettings();
    return { family: s.familyTrees, circles: s.circles, any: s.familyTrees || s.circles };
}

/*
 * Everyone is in one family tree, with its circles (Jessie, Dec 18: "one family tree for
 * everyone with groups as a filter"). A character's category is a group the tabs can filter by,
 * not a world of its own. The `world` arguments below are kept for the callers and not used.
 * Trees saved per category before are laid into the one tree the first time it is read.
 */
const ALL = '';

/** Lays trees kept per category into the one tree, once. Returns whether anything moved. */
function oneTree() {
    const s = getSettings();
    if (!s.worldKin || typeof s.worldKin !== 'object' || Array.isArray(s.worldKin)) s.worldKin = {};
    if (!Object.keys(s.worldKin).some(k => k !== ALL)) return false;
    s.worldKin = { [ALL]: oneWorldOf(s.worldKin) };
    saveSettings();
    return true;
}

/** The groups characters can be in (the category register), for the group filter. */
export function worldList() {
    const s = getSettings();
    const names = new Set((s.categories || []).filter(Boolean));
    for (const c of s.characters || []) if (c?.category) names.add(c.category);
    return [...names].sort((a, b) => a.localeCompare(b));
}

/** Every character, since everyone is in the one tree. */
export function cardsOf(_world) {
    const all = (getSettings().characters || []).filter(c => c?.id && c.name);
    const f = finder();
    // Cards that share a name go by their name and faction here too, so a relative is never the wrong one of them.
    return f.groups.length ? all.map(c => (f.isVersioned(c) ? { ...c, name: f.keyOf(c) } : c)) : all;
}

/*
 * A chat can have its own copy of the tree and circles, kept in the chat. While it has one, every
 * read and every edit in that chat uses the copy, and the world's default is left alone. The copy
 * is the whole world record, so whatever a record comes to hold is in it too.
 */
const COPY_KEY = 'worldkit_kin_copy';

/** The open chat's metadata, or null with no chat. */
function chatMeta() {
    const context = getContext();
    return context?.chatId ? context.chatMetadata || null : null;
}

/** The open chat's own copy, when it has one that was made from the world that is open. */
function chatCopy() {
    const copy = chatMeta()?.[COPY_KEY];
    return copyFits(copy, getSettings().activeSystem) ? copy : null;
}

/** 'none' with no chat open, 'on' with a copy, 'other' when the copy is from another world, else 'off'. */
export function chatCopyState() {
    const meta = chatMeta();
    if (!meta) return { state: 'none', from: '' };
    if (chatCopy()) return { state: 'on', from: '' };
    return meta[COPY_KEY]?.world ? { state: 'other', from: meta[COPY_KEY].from || '' } : { state: 'off', from: '' };
}

const announce = () => { bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT); };

/** Gives the open chat its own copy of the world's tree and circles. */
export function makeChatCopy() {
    const meta = chatMeta();
    if (!meta) throw new Error('Open a chat first.');
    meta[COPY_KEY] = { version: 1, from: getSettings().activeSystem || '', made: Date.now(), world: structuredClone(defaultWorld()) };
    getContext().saveMetadataDebounced?.();
    announce();
}

/** Drops the open chat's copy: the chat reads the world's default again. Its story changes stay. */
export function dropChatCopy() {
    const meta = chatMeta();
    if (!meta) return;
    delete meta[COPY_KEY];
    getContext().saveMetadataDebounced?.();
    announce();
}

/** The tree every edit and read goes to: the open chat's own copy when it has one, else the world's default. */
export function canonWorld(_world) {
    const copy = chatCopy();
    if (!copy) return defaultWorld();
    copy.world = normalizeWorld(copy.world);
    return copy.world;
}

/** Saves the tree canonWorld() gave, where it came from. */
export function saveCanonWorld(_world, rec) {
    const copy = chatCopy();
    if (!copy) { saveDefaultWorld(rec); return; }
    copy.world = normalizeWorld(rec);
    getContext().saveMetadataDebounced?.();
    announce();
}

/** The world's default tree, repaired: what every chat with no copy of its own starts from. */
export function defaultWorld() {
    oneTree();
    const s = getSettings();
    const rec = normalizeWorld(s.worldKin[ALL]);
    s.worldKin[ALL] = rec;
    return rec;
}

/** Saves the world's default tree, and lets the open chat follow (ties, secrets, the vectors). */
export function saveDefaultWorld(rec) {
    oneTree();
    getSettings().worldKin[ALL] = normalizeWorld(rec);
    saveSettings();
    bumpCognitionRevision(); eventSource.emit(COGNITION_CHANGED_EVENT);
}

/** The tree as the open chat's story has it (canon with this chat's story changes). */
export function chatWorld(_world) {
    // A change read before the one tree may still name its group; it goes in all the same.
    const changes = liveKinChanges().map(c => ((c.world || '') === ALL ? c : { ...c, world: ALL }));
    const cards = cardsOf(ALL);
    const story = storyWorld(canonWorld(ALL), changes, ALL, cards);
    // Read without replacing the store: this runs while a reading holds it.
    const store = liveDeaths();
    if (!store.deaths.length || !cognitionSettings().deaths) return story;
    // Whoever died in this chat (cognition-deaths-core.js) and is in the tree shows as dead there, and alive when they came back.
    const key = whoKey(cognitionRoster());
    const { keyOf } = kinNames(story.world, cards);
    const inTree = (who) => story.world.people.some(p => p.key === keyOf(who));
    const back = new Set(backNow(store, key).map(d => key(d.who)));
    const died = deadNow(store, key).filter(d => !d.kin && inTree(d.who)).map(d => ({ id: d.id, op: 'death', who: d.who, world: ALL }));
    if (!died.length && !back.size) return story;
    return storyWorld(canonWorld(ALL), [...changes.filter(c => c.op !== 'death' || !back.has(key(c.who))), ...died], ALL, cards);
}

/** The open chat's story changes, oldest first. */
export function storyChanges(_world = null) {
    return liveKinChanges().slice().sort((a, b) => a.story_order - b.story_order);
}

/** The tree when it has anything, as this chat has it: '' to { world, nameOf, keyOf }. */
export function chatWorlds() {
    const out = new Map();
    const { world } = chatWorld(ALL);
    if (worldHasKin(world) || world.circles.length) out.set(ALL, { world, ...kinNames(world, cardsOf(ALL)) });
    return out;
}

/** Where someone is in the trees: everyone is in the one tree. */
export function worldOfId(_id) {
    return ALL;
}

/** The ties the trees write, for applyKnownTies. Empty while family trees are off. */
export function kinTiesForChat() {
    if (!kinOn().family) return [];
    const roster = cognitionRoster();
    const out = [];
    for (const [, rec] of chatWorlds()) out.push(...kinTies(rec.world, roster, rec.nameOf));
    return out;
}

/**
 * The family and circle facts for the block: { kin: each person's own lines, shared: the circles people here are in together }.
 * `most`: at most this many lines a person, when fewer than the setting. `named`, `voices` and `short` (less room) as sharedCircles has them.
 */
export function kinLinesForBlock({ scene, recentText, similarity, threshold, most: only = null, secrets = true, named = [], voices = null, short = false }) {
    const on = kinOn();
    if (!on.any) return { kin: null, shared: [] };
    const most = Math.min(cognitionSettings().inject.kinPerCharacter, only ?? Infinity);
    const base = {
        worlds: new Map([...chatWorlds()].map(([name, rec]) => [name, { ...rec, standings: on.circles ? chatStandings(rec.world) : null, reputations: reputationOn() ? chatReputations(rec.world) : null }])),
        worldOf: worldOfId, roster: cognitionRoster(), scene, recentText, similarity, threshold, secrets,
    };
    const shared = on.circles && most > 0 ? sharedCircles({ ...base, named, voices, ...(short ? { most: 2, full: 1, aboutMax: 160 } : {}) }) : [];
    return { kin: kinBlockLines({ ...base, most, shared, family: on.family, circles: on.circles }), shared };
}

/** The scene's close family and circle names, for the recall agent (phase R2 of the VectFox plan). */
export function kinNamesForScene(scene) {
    if (!kinOn().any) return [];
    return kinNamesForAgent({ worlds: chatWorlds(), worldOf: worldOfId, roster: cognitionRoster(), scene });
}

/** Fact records for the Cognition vector collection. */
export function kinVectorEntries() {
    const on = kinOn();
    if (!on.any || !cognitionSettings().enabled) return [];
    const out = [];
    for (const [name, rec] of chatWorlds()) out.push(...kinFactRecords(name, rec.world, rec.nameOf, on));
    return out;
}

/** Keeps the secrets of every world in step with this chat's cast. */
export function syncKinKnowledge() {
    try {
        if (!cognitionSettings().enabled) return null;
        const on = kinOn();
        const worlds = on.any ? [...chatWorlds()].map(([name, rec]) => {
            const world = structuredClone(rec.world);
            if (!on.family) { world.parents = []; world.partners = []; }
            if (!on.circles) world.circles = [];
            return { name, world, nameOf: rec.nameOf };
        }) : [];
        const cast = new Set([...castCharacters().map(c => String(c.id)), currentPlayerId()]);
        // Taken last: reading the worlds must not replace the store this changes.
        const store = cognitionStore();
        if (!store) return null;
        const result = syncKinSecrets(store, worlds, cognitionRoster(), { cast });
        if (result.added || result.removed || result.updated) saveCognitionStore();
        return result;
    } catch (err) { debugLog('Cognition family sync failed', err); return null; }
}

/* ---- story changes ------------------------------------------------------------------------ */

/** Takes one story change out of this chat. */
export const removeStoryChange = (id) => changeCognition(s => removeRecord(s, 'kinChange', id));

/** Makes one story change canon, and takes it out of this chat (it is in canon now). */
export function saveStoryChangeToWorld(id) {
    const store = cognitionStore();
    const change = store?.kinChanges.find(c => c.id === id);
    if (!change) return false;
    const made = { ...change, world: ALL };
    // The chat's own copy gets it as well: the change leaves the chat's list below.
    if (chatCopy()) saveCanonWorld(ALL, saveChangeToWorld(canonWorld(ALL), made, cardsOf(ALL)));
    saveDefaultWorld(saveChangeToWorld(defaultWorld(), made, cardsOf(ALL)));
    changeCognition(s => removeRecord(s, 'kinChange', id));
    return true;
}

/* ---- how circles stand with each other ----------------------------------------------------- */

/** Every pair's standing as the open chat has it, by standingKey of the circle IDs (standingsOf). */
export const chatStandings = (world = chatWorld(ALL).world) => standingsOf(world, cognitionStore());

/** Raises (way 1) or lowers (way -1) two circles' standing in this chat. No read holds it, so no swipe or delete takes it back. */
export function changeStandingByHand(nameA, nameB, { way, size = 'small', why = '' }) {
    if (!cognitionStore()) throw new Error('Open a chat first.');
    return changeCognition(s => addRecord(s, 'standing', {
        world: ALL, a: nameA, b: nameB, delta: way * STANDING_SIZES[size], size, why, date: s.lastDate || '', by: 'hand', source: { type: 'hand' },
    }));
}

/* How two groups get on, as one choice (cognition-group-tie-core.js). With a chat open it is set for that chat, whatever its story or the
   world says, and "Save to world" keeps it for every story; with none open it is set in the world. */

/** What a hand-picked state writes down as its reason, so the next pick takes its place instead of adding to a list. */
const SET_BY_HAND = 'Set by you';
const nameIn = (world, id) => (id ? world.circles.find(c => c.id === id)?.name || '' : '');
const sameName = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase();
/** Whether a story change is about the conflict of these two groups, either way round ('' for outsiders). */
const aboutTie = (c, a, b) => (c.op === 'conflict' || c.op === 'truce') && ((sameName(c.circle, a) && sameName(c.with, b)) || (Boolean(b) && sameName(c.circle, b) && sameName(c.with, a)));
/** Moves a score to `target` with one change by hand: an earlier pick by hand, when it is the newest change, is replaced. */
function moveByHand(store, kind, entry, target, raw) {
    const last = entry?.changes?.[0];
    let now = (entry?.start || 0) + (entry?.sum || 0);
    if (last?.by === 'hand' && last.why === SET_BY_HAND) { removeRecord(store, kind, last.id); now -= last.delta; }
    for (let left = target - now; left;) {
        const delta = Math.max(-200, Math.min(200, left));
        addRecord(store, kind, { ...raw, delta, why: SET_BY_HAND, date: store.lastDate || '', by: 'hand', source: { type: 'hand' } });
        left -= delta;
    }
}

/** The chat's tree, its standings, and what two groups are to each other in it. */
export function groupTie(a, b) {
    const { world } = chatWorld(ALL);
    const conflict = conflictBetween(world.conflicts, a, b);
    const entry = b ? chatStandings(world).get(standingKey(a, b)) || null : null;
    return { world, conflict, entry, choice: tieChoice(conflict, entry?.score || 0) };
}

/** Sets how two groups get on (b '' for everyone outside a). Returns whether it is so afterwards. */
export function setGroupTieByHand(a, b, choice) {
    const had = groupTie(a, b);
    const plan = tiePlan(choice, had.entry?.score || 0);
    if (!plan || !nameIn(had.world, a) || (b && !nameIn(had.world, b))) return false;
    if (!cognitionStore()) {
        const rec = normalizeWorld(structuredClone(canonWorld(ALL)));
        const x = conflictBetween(rec.conflicts, a, b);
        if (!plan.conflict) rec.conflicts = rec.conflicts.filter(y => y !== x);
        else if (x) x.kind = plan.conflict;
        else rec.conflicts.push(normalizeConflict({ a, b, kind: plan.conflict }));
        if (b) setStandingStart(rec, a, b, { score: plan.score });
        saveCanonWorld(ALL, rec);
        return true;
    }
    const [na, nb] = [nameIn(had.world, a), nameIn(had.world, b)];
    changeCognition((s) => {
        // What was picked by hand before goes, so picking back and forth leaves no trail; what the story did stays, under the new pick.
        const mine = s.kinChanges.filter(c => c.source?.type === 'hand' && aboutTie(c, na, nb));
        const note = [...mine].reverse().find(c => c.op === 'conflict') || null;
        for (const c of mine) removeRecord(s, 'kinChange', c.id);
        const now = conflictBetween(chatWorld(ALL).world.conflicts, a, b);
        const add = (raw) => addRecord(s, 'kinChange', { world: ALL, circle: na, with: nb, ...raw, source: { type: 'hand' } });
        if (!plan.conflict) { if (now) add({ op: 'truce' }); }
        else if (now?.kind !== plan.conflict || note) add({ op: 'conflict', kind: plan.conflict, heat: note?.heat || '', note: note?.note || '' });
        if (b && plan.score !== (had.entry?.score || 0)) moveByHand(s, 'standing', had.entry, plan.score, { world: ALL, a: na, b: nb });
    });
    return groupTie(a, b).choice === choice;
}

/** What a conflict is about and how heated it is, where it can be changed: this chat's own change of it, else the world's. */
export function setConflictDetails(a, b, { about, heat }) {
    const { world, conflict } = groupTie(a, b);
    if (!conflict) return false;
    const [na, nb] = [nameIn(world, a), nameIn(world, b)];
    if (cognitionStore()) {
        return Boolean(changeCognition((s) => {
            const mine = s.kinChanges.filter(c => c.op === 'conflict' && aboutTie(c, na, nb)).sort((x, y) => y.story_order - x.story_order)[0];
            const patch = { ...(about === undefined ? {} : { note: about }), ...(heat === undefined ? {} : { heat }) };
            return mine ? editRecord(s, 'kinChange', mine.id, patch)
                : addRecord(s, 'kinChange', { world: ALL, op: 'conflict', circle: na, with: nb, kind: conflict.kind, heat: conflict.heat, note: conflict.about, ...patch, source: { type: 'hand' } });
        }));
    }
    const rec = normalizeWorld(structuredClone(canonWorld(ALL)));
    Object.assign(conflictBetween(rec.conflicts, a, b), about === undefined ? {} : { about }, heat === undefined ? {} : { heat });
    saveCanonWorld(ALL, rec);
    return true;
}

/** What this chat made of two groups, still to be saved to the world: its conflict changes and its standing. */
export function chatTieChanges(a, b) {
    const { world, entry } = groupTie(a, b);
    const [na, nb] = [nameIn(world, a), nameIn(world, b)];
    return { conflicts: storyChanges().filter(c => aboutTie(c, na, nb)), standing: entry?.sum || 0 };
}
/** Makes it how every story starts, and takes it out of this chat. */
export function saveGroupTieToWorld(a, b) {
    const { conflicts, standing } = chatTieChanges(a, b);
    for (const c of conflicts) saveStoryChangeToWorld(c.id);
    if (b && standing) saveStandingToWorld(a, b);
    return Boolean(conflicts.length || standing);
}

/** Sets what a group thinks of someone, as one choice: in the open chat, else where every story starts. */
export function setReputationBandByHand(who, circleId, band) {
    const { world } = chatWorld(ALL);
    const keyOf = whoKeys();
    const entry = chatReputations(world).get(reputationKey(circleId, keyOf(who))) || null;
    const target = reputationScore(band, entry?.score || 0);
    const circle = nameIn(world, circleId);
    if (target === null || !circle) return false;
    if (!cognitionStore()) {
        const rec = normalizeWorld(structuredClone(canonWorld(ALL)));
        setReputationStart(rec, who, circleId, { score: target }, keyOf);
        saveCanonWorld(ALL, rec);
        return true;
    }
    if (target !== (entry?.score || 0)) changeCognition(s => moveByHand(s, 'reputation', entry, target, { who, circle }));
    return true;
}

/** Takes one gain or loss out of this chat. */
export const undoStanding = (id) => changeCognition(s => undoOne(s, 'standing', id));

/** Makes what this chat made of a pair part of where every story starts, and takes the changes out of this chat. */
export function saveStandingToWorld(a, b) {
    const { world } = chatWorld(ALL);
    const entry = chatStandings(world).get(standingKey(a, b));
    if (!entry?.sum) return false;
    const [na, nb] = [a, b].map(id => world.circles.find(c => c.id === id)?.name || '');
    const put = (rec) => { const next = normalizeWorld(structuredClone(rec)); return addToStart(next, na, nb, entry.sum) ? next : null; };
    const copy = chatCopy() ? put(canonWorld(ALL)) : null;
    const main = put(defaultWorld());
    if (chatCopy() ? !copy : !main) throw new Error('One of these circles is only in this chat\'s story. Add it to the world first.');
    if (copy) saveCanonWorld(ALL, copy);
    if (main) saveDefaultWorld(main);
    changeCognition(s => dropStandingChanges(s, world.circles, a, b));
    return true;
}

/**
 * A finished fight between members of two circles: they get on a little worse, when that is switched on. `fight` is the fight's
 * id, so removing its record takes this back (forgetFightStanding). sideA and sideB are names.
 */
export function standingFromFight({ fight, sideA, sideB, date = '' }) {
    try {
        const s = cognitionSettings();
        if (!s.enabled || !s.circles || !s.standing.fights || !fight || !cognitionStore()) return 0;
        const { world } = chatWorld(ALL);
        const { keyOf } = kinNames(world, cardsOf(ALL));
        const keys = (names) => names.map(n => keyOf(n)).filter(Boolean);
        const pairs = fightPairs(world.circles, keys(sideA), keys(sideB));
        if (!pairs.length || cognitionStore().standing.some(x => x.fight === fight)) return 0;
        const nameOf = (id) => world.circles.find(c => c.id === id).name;
        const why = `${sideA[0]} and ${sideB[0]} fought`;
        changeCognition(st => { for (const [a, b] of pairs) addRecord(st, 'standing', { world: ALL, a: nameOf(a), b: nameOf(b), delta: -STANDING_SIZES.small, size: 'small', why, date, by: 'fight', fight, source: { type: 'activity' } }); });
        return pairs.length;
    } catch (err) { debugLog('Cognition: the fight changed no standing', err); return 0; }
}

/** A fight's date was put right: what it did to standings is dated the same. */
export function redateFightStanding(fight, date) {
    if (fight && cognitionStore()?.standing.some(x => x.fight === fight && x.date !== date)) changeCognition((s) => { for (const x of s.standing) if (x.fight === fight) x.date = date; });
}

/** The record of a fight was removed: what it did to standings goes too. */
export function forgetFightStanding(fight) {
    if (fight && cognitionStore()?.standing.some(x => x.fight === fight)) changeCognition(s => dropFightStanding(s, fight));
}

/** A circle that is being removed takes this chat's changes about it along. Called while the circle is still there. */
export function forgetStandingOf(circleId) {
    const { world } = chatWorld(ALL);
    if (cognitionStore()) changeCognition(s => { dropStandingChanges(s, world.circles, circleId); dropReputationChanges(s, world.circles, circleId); });
}

/* ---- what circles think of people ------------------------------------------------------------ */

/** Whether reputations are read and sent. */
export const reputationOn = () => { const s = cognitionSettings(); return s.circles && s.standing.reputation; };

/** One key for all of a person's names: their roster ID (the player's too), or the name when nobody has it. */
export function reputationWho(name) {
    const n = String(name ?? '').replace(/\s+/g, ' ').trim();
    return cognitionRoster().idOf(n) || n.toLowerCase();
}
/** The same, with the roster made once, for a whole list. */
const whoKeys = () => { const r = cognitionRoster(); return (n) => r.idOf(n) || String(n ?? '').trim().toLowerCase(); };

/** Everyone's reputation as the open chat has it (reputationsOf), by circle ID and roster ID. */
export const chatReputations = (world = chatWorld(ALL).world) => reputationsOf(world, cognitionStore(), whoKeys());

/** Raises (way 1) or lowers (way -1) what a circle thinks of someone in this chat. No read holds it, so no swipe takes it back. */
export function changeReputationByHand(who, circle, { way, size = 'small', why = '' }) {
    if (!cognitionStore()) throw new Error('Open a chat first.');
    return changeCognition(s => addRecord(s, 'reputation', {
        who, circle, delta: way * STANDING_SIZES[size], size, why, date: s.lastDate || '', by: 'hand', source: { type: 'hand' },
    }));
}

/** Takes one gain or loss out of this chat. */
export const undoReputation = (id) => changeCognition(s => undoOne(s, 'reputation', id));

/** Makes what this chat made of someone's name with a circle where every story starts, and takes the changes out of this chat. */
export function saveReputationToWorld(who, circleId) {
    const { world } = chatWorld(ALL);
    const keyOf = whoKeys();
    const entry = chatReputations(world).get(reputationKey(circleId, keyOf(who)));
    if (!entry?.sum) return false;
    const circleName = world.circles.find(c => c.id === circleId)?.name || '';
    const put = (rec) => {
        const next = normalizeWorld(structuredClone(rec));
        const circle = circleByName(next.circles, circleName);
        if (!circle) return null;
        setReputationStart(next, entry.who, circle.id, { score: (reputationStart(next, entry.who, circle.id, keyOf)?.score || 0) + entry.sum }, keyOf);
        return next;
    };
    const copy = chatCopy() ? put(canonWorld(ALL)) : null;
    const main = put(defaultWorld());
    if (chatCopy() ? !copy : !main) throw new Error('This circle is only in this chat\'s story. Add it to the world first.');
    if (copy) saveCanonWorld(ALL, copy);
    if (main) saveDefaultWorld(main);
    changeCognition(s => dropReputationChanges(s, world.circles, circleId, who, keyOf));
    return true;
}

const date = () => new Date().toISOString().slice(0, 10);

/** Saves this chat's story changes (one world's, or all) as a file. Returns how many. */
export function exportStoryChanges(world = null) {
    const store = cognitionStore();
    if (!store) throw new Error('Open a chat first.');
    const file = storyChangesToFile(store.kinChanges, { world: null, store });
    const count = file.changes.length + file.standing.length + file.reputation.length;
    if (!count) return 0;
    offerDownload(file, `worldkit-story-changes-${date()}.json`);
    return count;
}

function pickFile() {
    return new Promise((resolve, reject) => {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = '.json,application/json';
        picker.onchange = async () => {
            const f = picker.files?.[0];
            if (!f) { resolve(null); return; }
            try { resolve(await f.text()); } catch (err) { reject(err); }
        };
        picker.click();
    });
}

/** Asks for a story-changes file and brings it into this chat, into `world` when given. */
export async function importStoryChanges(world = null) {
    const store = cognitionStore();
    if (!store) throw new Error('Open a chat first.');
    const text = await pickFile();
    if (text === null) return null;
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'That file is not JSON.', added: 0, skipped: 0 }; }
    const result = changeCognition(s => storyChangesFromFile(s, data, { world: ALL }));
    return result;
}

/* ---- the world's canon as a file ------------------------------------------------------- */

/** Saves one world's tree and circles as a file, by name. */
export function exportWorldKin(world) {
    const rec = canonWorld(world);
    const { nameOf } = kinNames(rec, cardsOf(world));
    const data = { format: 'worldkit-families', version: 1, exported: Date.now(), world: '', ...worldToFile(rec, nameOf) };
    offerDownload(data, `worldkit-families-${date()}.json`);
}

/** Lays a families file over one world's canon: what is missing is added, nothing is changed. */
export async function importWorldKin(world) {
    const text = await pickFile();
    if (text === null) return null;
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'That file is not JSON.' }; }
    if (!data || data.format !== 'worldkit-families') return { ok: false, reason: 'That is not a WorldKit families file.' };
    const before = canonWorld(world);
    const merged = mergeWorld(before, worldFromFile(data, cardsOf(world)));
    saveCanonWorld(world, merged);
    return {
        ok: true,
        people: merged.people.length - before.people.length,
        links: merged.parents.length + merged.partners.length - before.parents.length - before.partners.length,
        circles: merged.circles.length - before.circles.length,
    };
}

/* ---- a families file from the Content Kit ------------------------------------------------- */

const isFamilies = (data) => data?.format === 'worldkit-families';

/** How many people of a families file have a card in the open world: { people, here }. Null when it is no such file. */
export function familiesFit(data) {
    if (!isFamilies(data)) return null;
    const people = worldFromFile(data, cardsOf(ALL)).people;
    return { people: people.length, here: people.filter(p => p.id).length };
}

/** Adds a families file to the open world's default tree and remembers what it brought, under the kit's name for the file. */
export function addKitFamilies(file, data) {
    if (!isFamilies(data)) throw new Error('That is not a WorldKit families file.');
    const before = defaultWorld();
    const merged = mergeWorld(before, worldFromFile(data, cardsOf(ALL)));
    const s = getSettings();
    const known = s.kitFamilies && typeof s.kitFamilies === 'object' && !Array.isArray(s.kitFamilies) ? s.kitFamilies : {};
    // An earlier list counts only while something of it is here: another world may have been opened since.
    s.kitFamilies = { ...known, [file]: addedTo(before, merged, stillThere(before, known[file]) ? known[file] : {}) };
    saveDefaultWorld(merged);
    return {
        links: merged.parents.length + merged.partners.length - before.parents.length - before.partners.length,
        circles: merged.circles.length - before.circles.length,
    };
}

/** How many links and circles a kit file brought that are still in the open world. */
export const kitFamiliesHere = (file) => stillThere(defaultWorld(), getSettings().kitFamilies?.[file]);

/** Takes out what a kit file brought, and nothing else. */
export function removeKitFamilies(file) {
    const s = getSettings();
    const before = defaultWorld();
    const n = stillThere(before, s.kitFamilies?.[file]);
    saveDefaultWorld(takeOut(before, s.kitFamilies?.[file]));
    delete s.kitFamilies?.[file];
    saveSettings();
    return n;
}

/* ---- the family tree and the circles, each as a file of its own ---------------------------- */

const PARTS = {
    tree: { format: 'worldkit-family-tree', file: 'worldkit-family-tree', label: 'family tree' },
    circles: { format: 'worldkit-circles', file: 'worldkit-circles', label: 'circles' },
};

/** Saves the family tree alone ('tree') or the circles alone ('circles') as a file. Returns how many items. */
export function exportKinPart(part) {
    const P = PARTS[part];
    const rec = canonWorld(ALL);
    const { nameOf } = kinNames(rec, cardsOf(ALL));
    const data = partOf(worldToFile(rec, nameOf), part);
    const count = part === 'tree' ? data.parents.length + data.partners.length : data.circles.length;
    if (!count) return 0;
    offerDownload({ format: P.format, version: 1, exported: Date.now(), ...data }, `${P.file}-${date()}.json`);
    return count;
}

/**
 * Asks for a family tree or circles file (a whole families file works too, and only its part is
 * read) and adds what is missing. Nothing already here is changed.
 */
export async function importKinPart(part) {
    const P = PARTS[part];
    const text = await pickFile();
    if (text === null) return null;
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, reason: 'That file is not JSON.' }; }
    if (!data || ![P.format, 'worldkit-families'].includes(data.format)) {
        const other = Object.values(PARTS).find(x => x.format === data?.format);
        return { ok: false, reason: other ? `That is a ${other.label} file. Import it on the ${other === PARTS.tree ? 'Family tree' : 'Groups'} tab.` : `That is not a WorldKit ${P.label} file.` };
    }
    const before = canonWorld(ALL);
    const merged = mergeWorld(before, worldFromFile(partOf(data, part), cardsOf(ALL)));
    saveCanonWorld(ALL, merged);
    return {
        ok: true,
        people: merged.people.length - before.people.length,
        links: merged.parents.length + merged.partners.length - before.parents.length - before.partners.length,
        secrets: merged.pairSecrets.length - before.pairSecrets.length,
        circles: merged.circles.length - before.circles.length,
        conflicts: merged.conflicts.length - before.conflicts.length,
    };
}

/**
 * The families part of a character file: for each world of the characters going out, the
 * links and circles that touch them, by name.
 */
export function kinForCharacterFile(characters) {
    const out = {};
    const ids = new Set(characters.map(c => c.id));
    for (const world of [ALL]) {
        const rec = defaultWorld();
        const keys = new Set(rec.people.filter(p => p.id && ids.has(p.id)).map(p => p.key));
        if (!keys.size) continue;
        const { keyOf } = kinNames(rec, cardsOf(world));
        // The links of the people going out, and the name-only people they reach.
        const part = normalizeWorld({
            people: rec.people,
            parents: rec.parents.filter(l => keys.has(l.parent) || keys.has(l.child)),
            partners: rec.partners.filter(l => keys.has(l.a) || keys.has(l.b)),
            circles: rec.circles.map(c => ({ ...c, members: c.members.filter(m => keys.has(m.key)) }))
                .filter(c => c.members.length || rec.circles.some(x => x.parentId === c.id)),
            // The conflicts and standings between the circles that go out (normalizing drops the rest).
            conflicts: rec.conflicts,
            standing: rec.standing,
            reputation: rec.reputation.filter(x => keys.has(keyOf(x.who))),
        });
        const used = new Set([...part.parents.flatMap(l => [l.parent, l.child]), ...part.partners.flatMap(l => [l.a, l.b]), ...part.circles.flatMap(c => c.members.map(m => m.key))]);
        part.people = part.people.filter(p => used.has(p.key) || keys.has(p.key));
        if (!part.parents.length && !part.partners.length && !part.circles.some(c => c.members.length)) continue;
        out[world] = worldToFile(part, kinNames(rec, cardsOf(world)).nameOf);
    }
    return out;
}

/**
 * Lays the families part of a file ({ [world]: worldToFile(...) }) over each world's canon: what
 * is missing is added, nothing is changed. Does not save the settings.
 * @returns {{ people: number, links: number, circles: number, conflicts: number }} what was added
 */
export function mergeFamilies(data, { toDefault = false } = {}) {
    const copy = toDefault ? null : chatCopy();
    const n = { people: 0, links: 0, circles: 0, conflicts: 0, changed: false };
    for (const [, file] of Object.entries(data && typeof data === 'object' && !Array.isArray(data) ? data : {})) {
        const before = copy ? canonWorld(ALL) : defaultWorld();
        const merged = mergeWorld(before, worldFromFile(file, cardsOf(ALL)));
        n.people += merged.people.length - before.people.length;
        n.links += merged.parents.length + merged.partners.length - before.parents.length - before.partners.length;
        n.circles += merged.circles.length - before.circles.length;
        n.conflicts += merged.conflicts.length - before.conflicts.length;
        // Secrets, members of a circle already here and family names count as changes too,
        // though they add no person, link or circle: the caller saves when anything changed.
        if (JSON.stringify(merged) !== JSON.stringify(before)) n.changed = true;
        if (copy) copy.world = merged; else getSettings().worldKin[ALL] = merged;
    }
    if (n.changed) bumpCognitionRevision();
    eventSource.emit(COGNITION_CHANGED_EVENT);
    return n;
}

/** Brings the families part of a character file in, after its characters were added. */
export function kinFromCharacterFile(data) {
    return mergeFamilies(data, { toDefault: true }).links;
}

/**
 * The families part of a whole chat's Cognition file: the canon tree, circles and conflicts of
 * every world of this chat's cast, by name. The chat's own story changes travel as records.
 */
export function kinForChatFile() {
    const out = {};
    for (const world of [ALL]) {
        const rec = canonWorld(world);
        if (!rec.people.length && !rec.circles.length) continue;
        out[world] = worldToFile(rec, kinNames(rec, cardsOf(world)).nameOf);
    }
    return out;
}
