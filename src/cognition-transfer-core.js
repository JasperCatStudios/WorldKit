/**
 * WorldKit Cognition: carrying a chat's Cognition to another chat (fork).
 *
 * The store is per chat; a file is how it moves. An export holds the whole chat, one character
 * (what that character holds, and their relationships both ways), or a single memory. Character
 * IDs are not the same on another install, so the file also lists who each ID was by name, and
 * an import matches people by ID first and by name (or alias) second. The player is matched to
 * the player of the chat being imported into.
 *
 * Imported records belong to no message of the new chat, so a re-read, a swipe or a deleted
 * message never removes them. A record that is already here (same ID, or the same thing said
 * by the same holder) is skipped, so importing twice adds nothing.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import {
    normalizeStore, KINDS, isPlayerId, UNLISTED_PREFIX, nextOrder, findRelationship, newId, normalizeRules, emptyStore,
} from './cognition-store-core.js';
import { standingChangesFromFile } from './cognition-standing-core.js';
import { reputationChangesFromFile } from './cognition-reputation-core.js';

export const FILE_FORMAT = 'worldkit-cognition';
export const FILE_VERSION = 1;

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const KIND_NAMES = Object.keys(KINDS);

/** Every character ID a record mentions. */
function idsIn(kind, r) {
    if (kind === 'event') return [...r.participants, ...r.witnesses.map(w => w.id), ...(r.secret?.owners || [])];
    if (kind === 'knowledge') return [r.holder, r.source_char];
    if (kind === 'memory') return [r.holder];
    if (kind === 'loop') return [r.owes, r.to, ...r.aware];
    // These go by name.
    if (['kinChange', 'standing', 'reputation', 'death'].includes(kind)) return [];
    return [r.from, r.to];
}

/**
 * What to put in a file.
 * @param {object} store
 * @param {object} roster makeRoster(...): names the IDs.
 * @param {{ character?: string, memoryId?: string, now?: number }} [opts]
 *   character: only what that character holds and the relationships both ways (with the events
 *   those rows point at). memoryId: one memory (with its event).
 */
export function exportCognition(store, roster, { character = '', memoryId = '', now = Date.now() } = {}) {
    const s = normalizeStore(store, now);
    const out = emptyStore();
    delete out.reads;
    delete out.order;
    // The memory file's memories come in whole, through store.memories (see exportCognitionFile).
    delete out.archive;
    if (memoryId) {
        const m = s.memories.find(x => x.id === memoryId);
        if (m) out.memories.push(m);
    } else if (character) {
        out.memories = s.memories.filter(m => m.holder === character);
        out.knowledge = s.knowledge.filter(k => k.holder === character);
        out.relationships = s.relationships.filter(r => r.from === character || r.to === character);
        out.moments = s.moments.filter(m => m.from === character || m.to === character);
        out.loops = s.loops.filter(l => l.aware.includes(character));
    } else {
        for (const kind of KIND_NAMES) out[KINDS[kind].list] = s[KINDS[kind].list];
        out.standingBase = s.standingBase;
        out.reputationBase = s.reputationBase;
        out.lastDate = s.lastDate;
    }
    if (memoryId || character) {
        const wanted = new Set([...out.memories, ...out.knowledge, ...out.moments].map(r => r.event_id).filter(Boolean));
        out.events = s.events.filter(e => wanted.has(e.id));
    }
    // Which message something came from means nothing in another chat.
    // A quote's speaker goes out as a name, the way the story said it.
    const speaker = (q) => ({ ...q, speaker: roster.has(q.speaker) ? roster.nameOf(q.speaker) : q.speaker });
    const strip = (r) => ({
        ...r, source: { type: r.source.type === 'hand' ? 'hand' : 'import' }, changed_by: undefined,
        ...(Array.isArray(r.quotes) ? { quotes: r.quotes.map(speaker) } : {}),
    });
    for (const kind of KIND_NAMES) out[KINDS[kind].list] = out[KINDS[kind].list].map(strip);
    const people = {};
    for (const kind of KIND_NAMES) {
        for (const r of out[KINDS[kind].list]) {
            for (const id of idsIn(kind, r)) {
                if (!id || people[id]) continue;
                people[id] = { name: roster.nameOf(id) || '', player: isPlayerId(id) };
            }
        }
    }
    return { format: FILE_FORMAT, version: FILE_VERSION, exportedAt: now, scope: memoryId ? 'memory' : character ? 'character' : 'chat', people, ...out };
}

const lowerText = (s) => String(s || '').trim().toLowerCase();

/** Whether a record says the same thing as one already here. */
function sameRecord(kind, a, b) {
    if (a.id === b.id) return true;
    if (kind === 'memory') return a.holder === b.holder && lowerText(a.summary) === lowerText(b.summary) && (a.date || '') === (b.date || '');
    if (kind === 'knowledge') return a.holder === b.holder && a.event_id === b.event_id;
    if (kind === 'moment') return a.from === b.from && a.to === b.to && lowerText(a.text) === lowerText(b.text);
    if (kind === 'event') return lowerText(a.summary) === lowerText(b.summary) && (a.date || '') === (b.date || '');
    if (kind === 'loop') return a.kind === b.kind && lowerText(a.text) === lowerText(b.text);
    if (kind === 'kinChange') return ['world', 'op', 'who', 'with', 'name', 'circle', 'kind', 'role', 'heat'].every(f => lowerText(a[f]) === lowerText(b[f]));
    return false;
}

/**
 * Adds a Cognition file to a store.
 *
 * @param {object} store This chat's store (changed in place).
 * @param {object} data The file's contents.
 * @param {object} roster This chat's makeRoster(...).
 * @param {{ mode?: 'merge'|'replace', now?: number }} [opts] replace empties the store first.
 * @returns {{ ok: boolean, reason?: string, added: Record<string, number>, skipped: number, unknown: string[] }}
 *   unknown: names in the file that match nobody here; their records are left out.
 */
export function importCognition(store, data, roster, { mode = 'merge', now = Date.now() } = {}) {
    const empty = { added: {}, skipped: 0, unknown: [] };
    if (!isObj(data) || data.format !== FILE_FORMAT) return { ok: false, reason: 'That is not a WorldKit Cognition file.', ...empty };
    if (Number(data.version) > FILE_VERSION) return { ok: false, reason: 'That file was made by a newer WorldKit. Update WorldKit first.', ...empty };
    const file = normalizeStore(data, now);
    const people = isObj(data.people) ? data.people : {};

    // Map every ID in the file to an ID here.
    const map = new Map();
    const unknown = new Set();
    const resolve = (id) => {
        if (!id) return '';
        if (String(id).startsWith(UNLISTED_PREFIX)) return id;
        if (map.has(id)) return map.get(id);
        let here = '';
        const who = isObj(people[id]) ? people[id] : {};
        if (isPlayerId(id) || who.player) here = roster.player?.id || '';
        else if (roster.has(id)) here = id;
        else if (who.name) here = roster.idOf(who.name);
        if (!here) unknown.add(who.name || id);
        map.set(id, here);
        return here;
    };

    if (mode === 'replace') {
        for (const kind of KIND_NAMES) store[KINDS[kind].list] = [];
        // The memory file's older memories go too: its next write leaves out what the index no longer lists.
        if (store.archive) store.archive.index = [];
        store.reads = [];
        // The rest of what this chat had learned goes too, or it outlives the records it was about:
        // the tidy log's Undo would bring old records back, and messages counted as read would be
        // skipped by a catch-up although their records were just replaced.
        store.tidy = [];
        store.readKeys = [];
        store.standingBase = [];
        store.reputationBase = [];
        store.feelings = {};
        store.pronouns = {};
        store.clock = { day: '', kind: '' };
    }

    const added = Object.fromEntries(KIND_NAMES.map(k => [k, 0]));
    let skipped = 0;
    const eventIds = new Map();

    // Events first, so the rows that point at them can follow their new IDs.
    for (const kind of ['event', 'knowledge', 'memory', 'relationship', 'moment', 'kinChange', 'loop', 'standing', 'reputation', 'death']) {
        const list = store[KINDS[kind].list];
        for (const raw of file[KINDS[kind].list]) {
            const r = structuredClone(raw);
            let missing = false;
            const need = (id) => { const here = resolve(id); if (id && !here) missing = true; return here; };
            const may = (id) => resolve(id);
            if (kind === 'event') {
                r.participants = r.participants.map(may).filter(Boolean);
                r.witnesses = r.witnesses.map(w => ({ ...w, id: may(w.id) })).filter(w => w.id);
                if (r.secret) r.secret.owners = r.secret.owners.map(may).filter(Boolean);
            } else if (kind === 'knowledge' || kind === 'memory') {
                r.holder = need(r.holder);
                if (kind === 'knowledge') r.source_char = may(r.source_char);
                if (r.event_id) r.event_id = eventIds.get(r.event_id) || '';
                if (kind === 'knowledge' && !r.event_id) missing = true;
            } else if (kind === 'loop') {
                r.owes = may(r.owes);
                r.to = may(r.to);
                r.aware = r.aware.map(may).filter(Boolean);
            } else if (kind === 'standing' || kind === 'death') {
                // The fight it came from is not in this chat.
                r.fight = '';
            } else if (kind !== 'kinChange' && kind !== 'reputation') {
                r.from = need(r.from);
                r.to = need(r.to);
                if (r.event_id) r.event_id = eventIds.get(r.event_id) || '';
            }
            // Quote speakers are names, as said in the story, and travel as they are. One written as an
            // ID of the file's becomes that person's name here.
            if (r.quotes) r.quotes = r.quotes.map(q => (isObj(people[q.speaker]) && people[q.speaker].name ? { ...q, speaker: roster.nameOf(resolve(q.speaker)) || people[q.speaker].name || '' } : q));
            if (missing || ((kind === 'knowledge' || kind === 'memory') && isPlayerId(r.holder))) { skipped++; continue; }

            if (kind === 'relationship') {
                const have = findRelationship(store, r.from, r.to);
                if (have) {
                    // The words here stay; locks and romance from the file are added only where nothing is set.
                    // Field by field: what is set here (gates text, notMutual, a lock) is never replaced.
                    if (!have.rules.platonic && !have.rules.family && !have.rules.romance.on) {
                        const file = normalizeRules(r.rules);
                        have.rules = {
                            ...have.rules,
                            platonic: file.platonic,
                            family: file.family,
                            notMutual: have.rules.notMutual || file.notMutual,
                            romance: file.romance,
                            gates: have.rules.gates?.on || have.rules.gates?.text ? have.rules.gates : file.gates,
                        };
                    }
                    skipped++;
                    continue;
                }
            } else {
                const dupe = list.find(x => sameRecord(kind, x, r));
                if (dupe) {
                    if (kind === 'event') eventIds.set(raw.id, dupe.id);
                    skipped++;
                    continue;
                }
            }
            const oldId = r.id;
            if (list.some(x => x.id === r.id)) r.id = newId(KINDS[kind].prefix);
            if (kind === 'event') eventIds.set(oldId, r.id);
            r.source = { type: r.source?.type === 'hand' ? 'hand' : 'import' };
            r.changed_by = '';
            r.story_order = nextOrder(store);
            r.updated_at = now;
            list.push(KINDS[kind].norm(r, now));
            added[kind]++;
        }
    }
    if (!added.kinChange) delete added.kinChange;
    if (!added.loop) delete added.loop;
    if (!added.standing) delete added.standing;
    if (!added.reputation) delete added.reputation;
    if (!added.death) delete added.death;
    // What older gains and losses added up to: only for a pair that has none here, so a second import adds nothing.
    const older = standingChangesFromFile(store, file.standingBase.map(x => ({ ...x, folded: true }))).base;
    if (older.length) store.standingBase = [...(store.standingBase || []), ...older];
    const olderNames = reputationChangesFromFile(store, file.reputationBase.map(x => ({ ...x, folded: true }))).base;
    if (olderNames.length) store.reputationBase = [...(store.reputationBase || []), ...olderNames];
    if (mode === 'replace' && file.lastDate) store.lastDate = file.lastDate;
    return { ok: true, added, skipped, unknown: [...unknown].filter(Boolean) };
}

/** A short count of what an import added, for a toast. */
export function describeImport(result) {
    if (!result?.ok) return result?.reason || 'Nothing was imported.';
    const a = result.added;
    const parts = [];
    if (a.memory) parts.push(`${a.memory} ${a.memory === 1 ? 'memory' : 'memories'}`);
    if (a.knowledge) parts.push(`${a.knowledge} knowledge ${a.knowledge === 1 ? 'row' : 'rows'}`);
    if (a.relationship) parts.push(`${a.relationship} ${a.relationship === 1 ? 'relationship' : 'relationships'}`);
    if (a.moment) parts.push(`${a.moment} ${a.moment === 1 ? 'moment' : 'moments'}`);
    if (a.event) parts.push(`${a.event} ${a.event === 1 ? 'event' : 'events'}`);
    if (a.loop) parts.push(`${a.loop} unfinished business`);
    if (a.kinChange) parts.push(`${a.kinChange} ${a.kinChange === 1 ? 'story change' : 'story changes'} to families and circles`);
    if (a.standing) parts.push(`${a.standing} ${a.standing === 1 ? 'change' : 'changes'} in how circles stand`);
    if (a.death) parts.push(`${a.death} ${a.death === 1 ? 'death' : 'deaths'}`);
    if (a.reputation) parts.push(`${a.reputation} ${a.reputation === 1 ? 'change' : 'changes'} in reputation`);
    let text = parts.length ? `Added ${parts.join(', ')}.` : 'Nothing new to add.';
    if (result.skipped) text += ` ${result.skipped} already here or left out.`;
    if (result.unknown.length) text += ` Not in this chat: ${result.unknown.join(', ')}.`;
    return text;
}

