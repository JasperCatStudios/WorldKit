import { removeRecord } from './cognition-store-core.js';

/**
 * WorldKit Cognition: deleting a whole scene of the Minds page (Jessica, Dec 31). A scene is what layOut (cognition-scenes-core.js) put
 * under one place and day: its events, and the memories, knowledge, moments, loops and secrets kept from it. All of those go, for everyone.
 * Relationships stay: a view runs across many scenes, and deleting it would take every moment of the pair with it. The chat's messages
 * stay too, so reading them again could bring the scene back.
 */

const ids = (scene, kind) => [...new Set(scene.entries.filter(e => e.kind === kind).map(e => e.r.id))];

/**
 * What deleting a scene takes and what it leaves, counted from a laid-out scene.
 * @returns {{ ids: { events: string[], memories: string[], moments: string[], loops: string[] }, events: number, secrets: number,
 *   memories: number, knowledge: number, moments: number, loops: number, total: number, relationships: number, from: number|null, until: number|null }}
 */
export function sceneDeleteParts(scene) {
    const events = scene.events.filter(e => !e.secret).map(e => e.id);
    const secrets = scene.events.filter(e => e.secret).map(e => e.id);
    const out = {
        ids: { events: [...events, ...secrets], memories: ids(scene, 'memory'), moments: ids(scene, 'moment'), loops: ids(scene, 'loop') },
        events: events.length, secrets: secrets.length,
        memories: ids(scene, 'memory').length,
        knowledge: ids(scene, 'knowledge').length,
        moments: ids(scene, 'moment').length,
        loops: ids(scene, 'loop').length,
        relationships: ids(scene, 'relationship').length,
        from: scene.from, until: scene.until,
    };
    out.total = out.events + out.secrets + out.memories + out.knowledge + out.moments + out.loops;
    return out;
}

/** Whether a scene can be deleted: a real scene (not "Place and day not noted") with something in it that would go. */
export const canDeleteScene = (scene) => Boolean(scene?.key) && sceneDeleteParts(scene).total > 0;

/**
 * Deletes what sceneDeleteParts named, by ID, from a store (a copy changeCognition hands over). An event takes everyone's knowledge
 * of it with it (removeRecord). Returns how many records went.
 */
export function deleteSceneParts(store, partIds) {
    const before = store.events.length + store.knowledge.length + store.memories.length + store.moments.length + store.loops.length;
    for (const id of partIds.events || []) removeRecord(store, 'event', id);
    for (const id of partIds.memories || []) removeRecord(store, 'memory', id);
    for (const id of partIds.moments || []) removeRecord(store, 'moment', id);
    for (const id of partIds.loops || []) removeRecord(store, 'loop', id);
    return before - (store.events.length + store.knowledge.length + store.memories.length + store.moments.length + store.loops.length);
}

const n = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : '');
/** The parts in words, for the confirm box: "2 events, 1 memory, 2 things known". */
export function partsInWords(p) {
    return [n(p.events, 'event', 'events'), n(p.secrets, 'secret', 'secrets'), n(p.memories, 'memory', 'memories'), n(p.knowledge, 'thing known', 'things known'),
        n(p.moments, 'moment', 'moments'), n(p.loops, 'piece of unfinished business', 'pieces of unfinished business')].filter(Boolean).join(', ');
}

/* ---- clearing scenes from one person's mind (Jessica, Dec 31) ------------------------------------------------------------ */

/*
 * What one person took from a scene goes, and nothing else: their own memories, what they know of it, and the moments they had toward
 * someone there. They stop recalling the scene. What happened stays for everyone else, the story record keeps the scene, relationships
 * (which run across scenes) and unfinished business (which others share) stay, and so do the chat's messages, so reading them again could
 * bring it back.
 */

const mine = (scene, who, kind) => [...new Set(scene.entries.filter(e => e.kind === kind && e.who === who).map(e => e.r.id))];

/** What clearing scenes from someone's mind takes: { ids: { memories, knowledge, moments }, memories, knowledge, moments, total }. */
export function forgetParts(scenes, who) {
    const ids = { memories: [], knowledge: [], moments: [] };
    for (const scene of scenes.filter(Boolean)) {
        ids.memories.push(...mine(scene, who, 'memory'));
        ids.knowledge.push(...mine(scene, who, 'knowledge'));
        ids.moments.push(...mine(scene, who, 'moment'));
    }
    for (const k of Object.keys(ids)) ids[k] = [...new Set(ids[k])];
    const out = { ids, memories: ids.memories.length, knowledge: ids.knowledge.length, moments: ids.moments.length };
    out.total = out.memories + out.knowledge + out.moments;
    return out;
}

/** Takes what forgetParts named out of a store (a copy changeCognition hands over). Returns how many records went. */
export function forgetSceneParts(store, partIds) {
    const count = () => store.knowledge.length + store.memories.length + store.moments.length + (store.archive?.index?.length || 0);
    const before = count();
    for (const id of partIds.memories || []) removeRecord(store, 'memory', id);
    for (const id of partIds.knowledge || []) removeRecord(store, 'knowledge', id);
    for (const id of partIds.moments || []) removeRecord(store, 'moment', id);
    return before - count();
}

/** "2 memories, 1 thing known and 1 moment". */
export function forgetInWords(p) {
    const parts = [n(p.memories, 'memory', 'memories'), n(p.knowledge, 'thing known', 'things known'), n(p.moments, 'moment', 'moments')].filter(Boolean);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
}
