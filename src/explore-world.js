import { foldPlace } from './scene-locations.js';
import { safePicture } from './explore-core.js';

/**
 * The world map of Explore (fork): one picture of a whole world with pins on it. A pin is a place: one of the Scene, one of a Content Kit
 * pack, or only a name. A pinned place needs no room map: going there still tells the story. Pins are in per cent, so any picture fits,
 * and there may be no picture at all. A pin may hold a world map of its own (`map`): a continent, a town on it, a school in the town. Pure.
 */
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cent = (v) => (Number.isFinite(Number(v)) ? Math.round(Math.max(0, Math.min(100, Number(v))) * 10) / 10 : null);

/** How many maps may lie inside each other, the outermost not counted. */
export const LEVELS = 4;

/** @returns {{ picture: string, pins: { x: number, y: number, place: string, name: string, map?: object }[] }|null} null when it is no world map */
export function normalizeWorld(raw, deep = 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const pins = [];
    for (const p of (Array.isArray(raw.pins) ? raw.pins : []).slice(0, 200)) {
        const pin = { x: cent(p?.x), y: cent(p?.y), place: text(p?.place, 80), name: text(p?.name, 60) };
        if (pin.x === null || pin.y === null || !(pin.place || pin.name)) continue;
        const map = deep < LEVELS ? normalizeWorld(p.map, deep + 1) : null;
        pins.push(map ? { ...pin, map } : pin);
    }
    return { picture: safePicture(raw.picture), pins };
}

export function normalizeWorlds(raw) {
    const out = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const [w, v] of Object.entries(raw).slice(0, 60)) { const m = normalizeWorld(v); if (m) out[text(w, 80)] = m; }
    return out;
}

/** The kit's world map for this world: one that names it, else one for these rules. `list` is world-maps/world-maps.json. */
export function kitWorldFor(list, world, type = '') {
    const all = (Array.isArray(list?.maps) ? list.maps : []).filter(m => m && typeof m === 'object' && /^[\w.-]+\.(webp|png|jpe?g|avif)$/i.test(m.picture || ''));
    const names = (m) => (Array.isArray(m.worlds) ? m.worlds : []);
    return all.find(m => world && names(m).includes(world)) || all.find(m => !names(m).length && type && m.type === type) || null;
}

/**
 * The pins with the places they stand for: by id, else by name or another exact name. What nobody knows keeps its name and gets an id of its own.
 * Two pins on one place: the first counts.
 */
export function resolvePins(world, locations) {
    const out = [];
    const called = (l) => [l.name, ...(l.aliases || []).filter(a => !a.isRegex).map(a => a.pattern)].map(foldPlace);
    for (const p of world?.pins || []) {
        const key = foldPlace(p.name);
        const loc = locations.find(l => l.id === p.place) || (key ? locations.find(l => foldPlace(l.name) === key) || locations.find(l => called(l).includes(key)) : null);
        if (!loc && !p.name) continue;
        const id = loc?.id || `pin:${key}`;
        if (!out.some(q => q.id === id)) out.push({ x: p.x, y: p.y, id, name: loc?.name || p.name, ...(p.map ? { map: p.map } : {}) });
    }
    return out;
}

/** The pins of a world map and of every map inside it, the outer ones first. A place on two maps counts where it is found first. */
export function allPins(world, locations) {
    const out = [];
    for (let row = [world]; row.length;) {
        const here = row.flatMap(m => resolvePins(m, locations));
        for (const p of here) if (!out.some(q => q.id === p.id)) out.push(p);
        row = here.map(p => p.map).filter(Boolean);
    }
    return out;
}

/**
 * One map of the world: `path` is the ids of the pins it lies in, from the outside in. A pin that is gone ends the way there.
 * @returns {{ map: object|null, path: string[], names: string[] }} names: what the maps on the way are called
 */
export function worldLevel(world, locations, path = []) {
    let map = world || null; const gone = []; const names = [];
    for (const id of path) {
        const p = resolvePins(map, locations).find(q => q.id === id);
        if (!p?.map) break;
        map = p.map; gone.push(id); names.push(p.name);
    }
    return { map, path: gone, names };
}

/** The way to the map a place is pinned on (the outermost one that has it), or null when it is on none. */
export function pathToPin(world, locations, id) {
    for (let row = [{ map: world, path: [] }]; row.length;) {
        const next = [];
        for (const { map, path } of row) {
            const pins = resolvePins(map, locations);
            if (pins.some(p => p.id === id)) return path;
            for (const p of pins) if (p.map) next.push({ map: p.map, path: [...path, p.id] });
        }
        row = next;
    }
    return null;
}

/** Every place a pin stands for: itself, and those on the maps inside it. */
export const pinHolds = (pin, locations) => [pin.id, ...(pin.map ? allPins(pin.map, locations).map(p => p.id) : [])];

/** A kit's world map with the maps inside its pins put in: there a pin says `map: "Garreg Mach"`, the name of another map of the list. */
export function withKitLevels(list, map, seen = []) {
    if (!map || typeof map !== 'object') return map;
    const been = [...seen, map.name];
    const pins = (Array.isArray(map.pins) ? map.pins : []).map((p) => {
        if (typeof p?.map !== 'string') return p;
        const { map: name, ...pin } = p;
        const inner = been.includes(name) || been.length > LEVELS ? null : (Array.isArray(list?.maps) ? list.maps : []).find(m => m?.name === name && /^[\w.-]+\.(webp|png|jpe?g|avif)$/i.test(m.picture || ''));
        return inner ? { ...pin, map: withKitLevels(list, inner, been) } : pin;
    });
    return { ...map, pins };
}

/** The pins of places without a room map, as places people can be in. */
export const pinPlaces = (pins, places) => pins.filter(p => !places.some(q => q.id === p.id)).map(p => ({ id: p.id, name: p.name, about: '', aliases: [], people: [], spots: [], seats: [], doors: [], fronts: [], picture: '', unmapped: true }));

/** The next pin from `from` in a direction (the arrow keys), or null. */
export function pinTowards(pins, from, dx, dy) {
    let best = null; let top = Infinity;
    for (const p of pins) {
        const x = p.x - from.x; const y = p.y - from.y; const along = x * dx + y * dy; const off = Math.abs(x * dy) + Math.abs(y * dx);
        if (along <= 0.5 || off > along * 2.5) continue;
        if (along + off * 1.5 < top) { top = along + off * 1.5; best = p; }
    }
    return best;
}
