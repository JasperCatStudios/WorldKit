/**
 * WorldKit Cognition: where what was kept took place (fork).
 *
 * A reading takes its place from the 📍 of the message's scene header, as it takes its date. What was kept before that has none when the
 * model wrote no place on an event: those scenes show as "Place not noted". fillPlaces puts the header's place on them once. A chat with
 * no place in its headers can be put right by hand on the scene's own page: placeRuns finds the stretches of messages to name, with
 * places to suggest, and setPlaceAt keeps the place that is picked.
 *
 * Only events, memories and moments carry a place. What someone knows goes with its event; a view, unfinished business and a secret
 * go with whatever else was read from their message (groupIndex in cognition-group-core.js).
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const LISTS = ['events', 'memories', 'moments'];
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const messageOf = (r) => (r?.source?.type === 'chat' && Number.isInteger(r.source.messageId) ? r.source.messageId : null);

/**
 * Gives every event, memory and moment read from the chat with no place one: its event's, else the place something else read from its
 * message has (where it is shown now), else the place of its message's header. A place already there is never changed.
 * @param {object} store
 * @param {(messageId: number) => string} placeAt the header's place for a message ('' for none)
 * @returns {number} how many were given one
 */
export function fillPlaces(store, placeAt) {
    const asked = new Map();
    const at = (id) => { if (!asked.has(id)) asked.set(id, clean(placeAt(id))); return asked.get(id); };
    const events = new Map((store?.events || []).map(e => [e.id, e]));
    // Where each message's scene is now, so what is shown there already stays in it: its first event or memory with a place.
    const shown = new Map();
    for (const list of ['events', 'memories']) for (const r of store?.[list] || []) {
        const id = messageOf(r);
        if (id !== null && clean(r.place) && !shown.has(id)) shown.set(id, clean(r.place));
    }
    let n = 0;
    for (const list of LISTS) {
        for (const r of store?.[list] || []) {
            if (clean(r.place)) continue;
            const id = messageOf(r);
            if (id === null) continue;
            const place = (list === 'events' ? '' : clean(events.get(r.event_id)?.place)) || shown.get(id) || at(id);
            if (!place) continue;
            r.place = place;
            n++;
        }
    }
    return n;
}

/**
 * Gives a place to what was read from these messages and has none: its events, memories and moments, and the events of what someone
 * learned there. A place already there stays.
 * @returns {number} how many were given one
 */
export function setPlaceAt(store, messageIds, place) {
    const where = clean(place);
    if (!where) return 0;
    const ids = new Set(messageIds);
    const events = new Map((store?.events || []).map(e => [e.id, e]));
    const out = new Set();
    for (const list of LISTS) for (const r of store?.[list] || []) if (!clean(r.place) && ids.has(messageOf(r))) out.add(r);
    for (const k of store?.knowledge || []) {
        const ev = ids.has(messageOf(k)) ? events.get(k.event_id) : null;
        if (ev && !clean(ev.place)) out.add(ev);
    }
    for (const r of out) r.place = where;
    return out.size;
}

const isPlaced = (scene) => Boolean(scene?.key) && !scene.activity && !scene.key.startsWith('|');
/** A scene with a day but no place: "Place not noted". */
export const lacksPlace = (scene) => Boolean(scene?.key) && !scene.activity && scene.key.startsWith('|');

const messageOfEntry = (r) => {
    const changed = r?.changed_by ? Number.parseInt(r.changed_by, 10) : NaN;
    return Number.isInteger(changed) ? changed : messageOf(r);
};

/**
 * The stretches of messages a scene with no place was read from, for naming each by hand. Its messages are one stretch until a
 * message whose entries have a place comes between them. Each comes with the places to suggest: those of its headers, then the place
 * just before it and just after it in the story.
 * @param {{ entries: object[], scenes: Map }} laid layOut(store)
 * @param {string} key the scene's key
 * @param {(messageId: number) => string} [placeAt] the header's place for a message
 * @returns {{ from: number, until: number, ids: number[], count: number, suggest: string[] }[]}
 */
export function placeRuns(laid, key, placeAt = () => '') {
    const scene = laid?.scenes?.get(key);
    if (!lacksPlace(scene)) return [];
    const mine = new Map();
    const note = (id) => { if (id !== null) mine.set(id, (mine.get(id) || 0) + 1); };
    for (const e of scene.entries) note(messageOfEntry(e.r));
    for (const e of scene.events) note(messageOf(e));
    // Where every other message of the story is, by the scenes its entries went to.
    const placed = new Map();
    for (const s of laid.scenes.values()) {
        if (!isPlaced(s)) continue;
        const name = clean(s.events.find(e => clean(e.place))?.place || s.entries.find(e => clean(e.r.place))?.r.place) || s.name;
        for (const r of [...s.entries.map(e => e.r), ...s.events]) {
            const id = messageOfEntry(r);
            if (id !== null && !mine.has(id) && !placed.has(id)) placed.set(id, name);
        }
    }
    const around = [...placed.keys()].sort((a, b) => a - b);
    const ids = [...mine.keys()].sort((a, b) => a - b);
    const runs = [];
    for (const id of ids) {
        const last = runs.at(-1);
        if (last && !around.some(p => p > last.until && p < id)) { last.until = id; last.ids.push(id); last.count += mine.get(id); continue; }
        runs.push({ from: id, until: id, ids: [id], count: mine.get(id), suggest: [] });
    }
    for (const run of runs) {
        const before = around.filter(p => p < run.from).at(-1);
        const after = around.find(p => p > run.until);
        const said = [...run.ids.map(id => clean(placeAt(id))), before === undefined ? '' : placed.get(before), after === undefined ? '' : placed.get(after)];
        run.suggest = [...new Set(said.filter(Boolean))].slice(0, 6);
    }
    return runs;
}
