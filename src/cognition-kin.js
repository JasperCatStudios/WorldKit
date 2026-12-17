import { eventSource } from '../../../../events.js';
import { getSettings, saveSettings } from './settings.js';
import { offerDownload } from './utils.js';
import { debugLog } from './constants.js';
import {
    cognitionSettings, cognitionStore, cognitionRoster, castCharacters, currentPlayerId, saveCognitionStore, changeCognition,
    liveKinChanges, COGNITION_CHANGED_EVENT,
} from './cognition.js';
import { normalizeWorld, kinNames, kinTies, worldToFile, worldFromFile, mergeWorld, worldHasKin } from './cognition-kin-core.js';
import {
    storyWorld, saveChangeToWorld, storyChangesToFile, storyChangesFromFile, syncKinSecrets,
} from './cognition-kin-story-core.js';
import { kinBlockLines, kinFactRecords, kinNamesForAgent } from './cognition-kin-recall-core.js';
import { removeRecord } from './cognition-store-core.js';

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

/** The worlds characters can be in (the category register), with "" for no world. */
export function worldList() {
    const s = getSettings();
    const names = new Set((s.categories || []).filter(Boolean));
    for (const c of s.characters || []) if (c?.category) names.add(c.category);
    for (const w of Object.keys(s.worldKin || {})) if (w) names.add(w);
    return [...names].sort((a, b) => a.localeCompare(b));
}

/** The characters of one world. */
export function cardsOf(world) {
    return (getSettings().characters || []).filter(c => c?.id && c.name && (c.category || '') === (world || ''));
}

/** One world's canon, repaired. */
export function canonWorld(world) {
    const s = getSettings();
    if (!s.worldKin || typeof s.worldKin !== 'object' || Array.isArray(s.worldKin)) s.worldKin = {};
    const rec = normalizeWorld(s.worldKin[world || '']);
    s.worldKin[world || ''] = rec;
    return rec;
}

/** Saves one world's canon, and lets the open chat follow (ties, secrets, the vectors). */
export function saveCanonWorld(world, rec) {
    const s = getSettings();
    if (!s.worldKin || typeof s.worldKin !== 'object') s.worldKin = {};
    s.worldKin[world || ''] = normalizeWorld(rec);
    saveSettings();
    eventSource.emit(COGNITION_CHANGED_EVENT);
}

/** One world as the open chat's story has it (canon with this chat's story changes). */
export function chatWorld(world) {
    return storyWorld(canonWorld(world), liveKinChanges(), world || '', cardsOf(world));
}

/** The open chat's story changes for one world (every world with null), oldest first. */
export function storyChanges(world = null) {
    return liveKinChanges().filter(c => world === null || (c.world || '') === (world || '')).sort((a, b) => a.story_order - b.story_order);
}

/** Every world that has a tree or circles, as this chat has it: name to { world, nameOf, keyOf }. */
export function chatWorlds() {
    const out = new Map();
    const names = new Set([...Object.keys(getSettings().worldKin || {}), ...liveKinChanges().map(c => c.world || '')]);
    for (const name of names) {
        const { world } = chatWorld(name);
        if (!worldHasKin(world) && !world.circles.length) continue;
        out.set(name, { world, ...kinNames(world, cardsOf(name)) });
    }
    return out;
}

/**
 * The world of someone in this chat: a card's category. The player has none of their own, so
 * the player belongs to the world most of the cast is in.
 */
export function worldOfId(id) {
    if (id === currentPlayerId()) {
        const count = new Map();
        for (const c of castCharacters()) count.set(c.category || '', (count.get(c.category || '') || 0) + 1);
        return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    }
    return (getSettings().characters || []).find(c => c?.id === id)?.category || '';
}

/** The ties the trees write, for applyKnownTies. Empty while family trees are off. */
export function kinTiesForChat() {
    if (!kinOn().family) return [];
    const roster = cognitionRoster();
    const out = [];
    for (const [, rec] of chatWorlds()) out.push(...kinTies(rec.world, roster, rec.nameOf));
    return out;
}

/** The Family and Circles lines for the block. */
export function kinLinesForBlock({ scene, recentText, similarity, threshold }) {
    const on = kinOn();
    if (!on.any) return null;
    const most = cognitionSettings().inject.kinPerCharacter;
    return kinBlockLines({
        worlds: chatWorlds(), worldOf: worldOfId, roster: cognitionRoster(), scene, recentText, similarity, threshold, most,
        family: on.family, circles: on.circles,
    });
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
        if (result.added || result.removed) saveCognitionStore();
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
    const world = change.world || '';
    saveCanonWorld(world, saveChangeToWorld(canonWorld(world), change, cardsOf(world)));
    changeCognition(s => removeRecord(s, 'kinChange', id));
    return true;
}

const slug = (s) => String(s || 'world').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'world';
const date = () => new Date().toISOString().slice(0, 10);

/** Saves this chat's story changes (one world's, or all) as a file. Returns how many. */
export function exportStoryChanges(world = null) {
    const store = cognitionStore();
    if (!store) throw new Error('Open a chat first.');
    const file = storyChangesToFile(store.kinChanges, { world });
    if (!file.changes.length) return 0;
    offerDownload(file, `worldkit-story-changes-${slug(world ?? 'all')}-${date()}.json`);
    return file.changes.length;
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
    const result = changeCognition(s => storyChangesFromFile(s, data, { world }));
    return result;
}

/* ---- the world's canon as a file ------------------------------------------------------- */

/** Saves one world's tree and circles as a file, by name. */
export function exportWorldKin(world) {
    const rec = canonWorld(world);
    const { nameOf } = kinNames(rec, cardsOf(world));
    const data = { format: 'worldkit-families', version: 1, exported: Date.now(), world: world || '', ...worldToFile(rec, nameOf) };
    offerDownload(data, `worldkit-families-${slug(world)}-${date()}.json`);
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

/**
 * The families part of a character file: for each world of the characters going out, the
 * links and circles that touch them, by name.
 */
export function kinForCharacterFile(characters) {
    const out = {};
    const ids = new Set(characters.map(c => c.id));
    for (const world of new Set(characters.map(c => c.category || ''))) {
        const rec = canonWorld(world);
        const keys = new Set(rec.people.filter(p => p.id && ids.has(p.id)).map(p => p.key));
        if (!keys.size) continue;
        // The links of the people going out, and the name-only people they reach.
        const part = normalizeWorld({
            people: rec.people,
            parents: rec.parents.filter(l => keys.has(l.parent) || keys.has(l.child)),
            partners: rec.partners.filter(l => keys.has(l.a) || keys.has(l.b)),
            circles: rec.circles.map(c => ({ ...c, members: c.members.filter(m => keys.has(m.key)) }))
                .filter(c => c.members.length || rec.circles.some(x => x.parentId === c.id)),
            // The conflicts between the circles that go out (normalizing drops the rest).
            conflicts: rec.conflicts,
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
export function mergeFamilies(data) {
    const n = { people: 0, links: 0, circles: 0, conflicts: 0 };
    for (const [world, file] of Object.entries(data && typeof data === 'object' && !Array.isArray(data) ? data : {})) {
        const before = canonWorld(world);
        const merged = mergeWorld(before, worldFromFile(file, cardsOf(world)));
        n.people += merged.people.length - before.people.length;
        n.links += merged.parents.length + merged.partners.length - before.parents.length - before.partners.length;
        n.circles += merged.circles.length - before.circles.length;
        n.conflicts += merged.conflicts.length - before.conflicts.length;
        getSettings().worldKin[world || ''] = merged;
    }
    if (n.people || n.links || n.circles || n.conflicts) eventSource.emit(COGNITION_CHANGED_EVENT);
    return n;
}

/** Brings the families part of a character file in, after its characters were added. */
export function kinFromCharacterFile(data) {
    return mergeFamilies(data).links;
}

/**
 * The families part of a whole chat's Cognition file: the canon tree, circles and conflicts of
 * every world of this chat's cast, by name. The chat's own story changes travel as records.
 */
export function kinForChatFile() {
    const out = {};
    const worlds = new Set([...castCharacters().map(c => c.category || ''), ...liveKinChanges().map(c => c.world || '')]);
    for (const world of worlds) {
        const rec = canonWorld(world);
        if (!rec.people.length && !rec.circles.length) continue;
        out[world] = worldToFile(rec, kinNames(rec, cardsOf(world)).nameOf);
    }
    return out;
}
