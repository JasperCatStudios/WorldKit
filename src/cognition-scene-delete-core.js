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
