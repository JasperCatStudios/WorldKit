import { foldPlace, ancestorsOf } from './scene-locations.js';
import { resolvePins } from './explore-world.js';
import { OFF_MAP, placesOf, lastPlaces, locationsIn, isUnknownPlace, personFinder, readLocations, foldName } from './npc-locations-core.js';

/**
 * Where a character starts (fork): the starting place on their profile, which Explore goes by until the story has put them somewhere.
 *
 * It is kept on the card (char.startPlace), so two people of one name each have their own:
 *   { id, name, inside }   the place's id, its name when it was chosen, and what it lies in ("Fodlan / Garreg Mach")
 * The id finds a place that was renamed; the name finds one that was made again, or that another install has.
 *
 * Who wins: the scene of the chat, then what the story last said, then the starting place. The map, the request that reads where
 * people are and what the story is told all go by the functions here, so they agree. Somebody without a starting place is left
 * exactly as before. Pure: no DOM, no SillyTavern imports.
 */

/** Told on the event bus when a starting place was set or taken away: the open map moves them. */
export const START_PLACE_EVENT = 'worldkit_explore_start_place';

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** A name to compare. A name with no Latin letters folds to nothing in foldPlace, so it is compared as it is written. */
const same = (v) => foldPlace(v) || text(v, 200).toLowerCase();

/** The field of a card, repaired, or null when there is none. A file may give only a name. */
export function normalizeStartPlace(raw) {
    const r = typeof raw === 'string' ? { name: raw } : raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = { id: text(r.id, 120), name: text(r.name, 80), inside: text(r.inside, 200) };
    return out.name ? out : null;
}

/** For a character file: without the id, which means nothing in another install. {} when there is none. */
export function startPlaceForExport(raw) {
    const s = normalizeStartPlace(raw);
    return s ? { startPlace: { name: s.name, ...(s.inside ? { inside: s.inside } : {}) } } : {};
}

/**
 * Every place somebody can start in, in this world: those of Explore's maps (rooms and pins, also on maps inside maps), then the
 * Scene's other places, which no map shows.
 * @param {{ places: object[], locations: object[], worldMap: object|null, world?: string }} o places: exploreSet's places with all their names (placesCalled)
 * @returns {{ id: string, name: string, aliases: string[], inside: string, mapped: boolean }[]}
 */
export function startChoices({ places = [], locations = [], worldMap = null, world = '' } = {}) {
    const here = locations.filter(l => l?.name && (!l.world || !world || l.world === world));
    const byId = new Map(here.map(l => [l.id, l]));
    // What a pin lies in: the pins on the way to its map.
    const pinned = new Map();
    for (let row = [{ map: worldMap, way: [] }]; row.length;) {
        const next = [];
        for (const { map, way } of row) for (const p of resolvePins(map, here)) {
            if (!pinned.has(p.id)) pinned.set(p.id, way);
            if (p.map) next.push({ map: p.map, way: [...way, p.name] });
        }
        row = next;
    }
    const insideOf = (id) => {
        const loc = byId.get(id);
        const above = loc ? ancestorsOf(here, loc).map(a => a.name).filter(Boolean).reverse() : [];
        return (above.length ? above : pinned.get(id) || []).join(' / ').slice(0, 200);
    };
    const out = places.map(p => ({ id: p.id, name: p.name, aliases: p.aliases || [], inside: insideOf(p.id), mapped: true }));
    const have = new Set(out.map(p => p.id));
    for (const l of here) if (!have.has(l.id)) out.push({ id: l.id, name: l.name, aliases: (l.aliases || []).filter(a => a?.pattern && !a.isRegex).map(a => String(a.pattern)), inside: insideOf(l.id), mapped: false });
    return out;
}

/** The choices that match what was typed: every word somewhere in the name, another name or what the place lies in; names first. */
export function searchChoices(choices, query) {
    const words = text(query, 100).toLowerCase().split(' ').filter(Boolean).map(w => foldName(w) || w);
    if (!words.length) return choices;
    const plain = (v) => `${foldName(v)} ${String(v ?? '').toLowerCase()}`;
    const inName = []; const rest = [];
    for (const c of choices) {
        const name = plain(c.name); const all = [c.name, ...c.aliases, c.inside].map(plain).join(' ');
        if (words.every(w => name.includes(w))) inName.push(c); else if (words.every(w => all.includes(w))) rest.push(c);
    }
    return [...inName, ...rest];
}

/**
 * The place a card's starting place is now.
 * @returns {{ place: object|null, why: ''|'gone'|'several' }} why: it is no place of this world, or several places have its name
 */
export function findStart(raw, choices) {
    const s = normalizeStartPlace(raw);
    if (!s) return { place: null, why: '' };
    const kept = s.id && choices.find(c => c.id === s.id);
    if (kept) return { place: kept, why: '' };
    const key = same(s.name);
    let fits = choices.filter(c => same(c.name) === key);
    if (!fits.length) fits = choices.filter(c => c.aliases.some(a => same(a) === key));
    if (fits.length > 1) { const there = fits.filter(c => same(c.inside) === same(s.inside)); if (there.length === 1) fits = there; }
    return fits.length === 1 ? { place: fits[0], why: '' } : { place: null, why: fits.length ? 'several' : 'gone' };
}

/** How a place is written to a model: its name, with what it lies in when another place has the same name. */
const written = (place, choices) => (place.inside && choices.some(c => c !== place && same(c.name) === same(place.name)) ? `${place.name} (in ${place.inside})` : place.name);

/**
 * The starting places that count now, by person.
 * @param {{ name: string, card: object|null }[]} people name: as Explore knows them (with the faction where two share a name)
 * @returns {Record<string, { id: string, name: string, words: string, mapped: boolean }>}
 */
export function startsOf(people, choices) {
    const out = {};
    for (const { name, card } of people) {
        const { place } = card?.startPlace ? findStart(card.startPlace, choices) : { place: null };
        if (place) out[name] = { id: place.id, name: place.name, words: written(place, choices), mapped: place.mapped };
    }
    return out;
}

const line = (name, said) => `- ${name} | Location: ${said}`;

/**
 * The last known places before a message, with the starting places put to use. For somebody who has one: the story's last word on
 * them counts, also when the newest reading lost them or says Unknown; only somebody the story never placed is where they start.
 * Without starting places this is lastPlaces, letter for letter.
 * @returns {{ text: string, starting: string[] }} starting: who is still where they start
 */
export function currentPlaces(chat, end, people, starts = {}) {
    const newest = lastPlaces(chat, end);
    const left = new Set(people.filter(n => Object.hasOwn(starts, n)));
    if (!left.size) return { text: newest, starting: [] };
    const who = personFinder(people);
    const lines = [];
    for (const row of newest.split('\n')) {
        const [read] = locationsIn(row);
        const name = read && who(read.name);
        if (name && left.has(name)) {
            if (isUnknownPlace(read.said)) continue;
            left.delete(name);
        }
        if (row) lines.push(row);
    }
    let newestSeen = false;
    for (let i = Math.min(end, chat?.length ?? 0) - 1; i >= 0 && left.size; i--) {
        const record = placesOf(chat[i]);
        if (!record?.text) continue;
        if (!newestSeen) { newestSeen = true; continue; }
        for (const read of locationsIn(record.text)) {
            const name = who(read.name);
            if (name && left.has(name) && !isUnknownPlace(read.said)) { left.delete(name); lines.push(line(name, read.said)); }
        }
    }
    return { text: lines.join('\n'), starting: [...left] };
}

/**
 * Where the map has people (whoIsWhere's `known`): readLocations of what the story said, and the starting places.
 * @param {{ chat: object[], people: string[], starts: object, findPlace: Function, tracking: boolean }} o tracking: whether replies are
 *   read for where people are; without it only the starting places are known
 */
export function knownPlaces({ chat = [], people = [], starts = {}, findPlace, tracking = true }) {
    const { text: said, starting } = tracking ? currentPlaces(chat, chat.length, people, starts) : { text: '', starting: people.filter(n => Object.hasOwn(starts, n)) };
    const known = readLocations(said, people, findPlace);
    for (const [name, k] of Object.entries(known)) {
        const s = Object.hasOwn(starts, name) ? starts[name] : null;
        if (!s) continue;
        k.firm = true;
        // Two places of one name: the model can only write the name, and the one they start in is the one meant.
        if (s.mapped && k.where && k.where !== s.id && same(k.said.split(',')[0].replace(/\(in .*$/, '')) === same(s.name)) k.where = s.id;
    }
    for (const name of starting) {
        const s = starts[name];
        known[name] = { where: s.mapped ? s.id : '', off: !s.mapped, unknown: false, doing: '', said: s.mapped ? s.words : `${OFF_MAP}, ${s.words}`, firm: true };
    }
    return known;
}

/** Who starts where, one line for a place: "- Library: Mira, Dedue". */
export function startLines(starting, starts) {
    const by = new Map();
    for (const n of starting) { const s = starts[n]; if (s) by.set(s.id, { words: s.words, names: [...(by.get(s.id)?.names || []), n] }); }
    return [...by.values()].map(p => `- ${p.words}: ${p.names.join(', ')}`).join('\n');
}

/** What the story model is told of people it has not placed yet. '' when there are none. */
export function startsNote(starting, starts) {
    const lines = startLines(starting, starts);
    return lines ? '### STARTING PLACES (people the story has not placed yet)\n'
        + `${lines}\n`
        + 'Until the story shows them somewhere else, that is where each of them is. Do not place them anywhere else without a reason in the story. This does not bring them into the scene.' : '';
}

/**
 * A reading without the lines that only say a starting place back: nobody spoke of that person, so the story has not placed them,
 * and a starting place changed later must still count.
 * @param {string} read locationLines' text
 * @param {{ people: string[], starting: string[], starts: object, findPlace: Function, spokenOf: (name: string) => boolean }} o
 */
export function withoutEchoes(read, { people, starting, starts, findPlace, spokenOf }) {
    if (!starting.length) return read;
    const who = personFinder(people); const waiting = new Set(starting);
    return String(read).split('\n').filter((row) => {
        const [at] = locationsIn(row); const name = at && who(at.name);
        if (!name || !waiting.has(name) || spokenOf(name)) return true;
        const s = starts[name]; const k = readLocations(row, people, findPlace)[name];
        if (k.unknown) return false;
        return s.mapped ? !(k.where === s.id || same(at.said.split(',')[0].replace(/\(in .*$/, '')) === same(s.name)) : !(k.off && same(at.said).includes(same(s.name)));
    }).join('\n');
}

/** Whether a text speaks of somebody by one of these names, or by the first name alone. */
export function speaksOf(names, words) {
    const all = ` ${foldName(words)} `;
    return names.some((n) => {
        const key = foldName(n); const first = key.split(' ')[0];
        // A script without spaces between words is looked for anywhere.
        return Boolean(key) && (/^[\x20-\x7e]+$/.test(key) ? all.includes(` ${key} `) || (first.length > 2 && all.includes(` ${first} `)) : all.includes(key));
    });
}
