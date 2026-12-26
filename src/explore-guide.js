import { LEVELS } from './explore-world.js';
import { foldPlace } from './scene-locations.js';

/**
 * The guide that makes a world map (fork): the places as somebody types them, and the order in which they are put on the maps. Pure.
 */

/**
 * Places from text, one on a line. A dash (or two spaces, or a tab) in front puts a place inside the one above it, on a map of its own.
 * A list where every line has a dash is a plain list. A name counts once.
 * @returns {{ name: string, inside: object[] }[]}
 */
export function placesFromText(text) {
    const lines = String(text ?? '').split(/\r?\n/).map((raw) => {
        const [, lead, name] = raw.match(/^([\s\-–—*•]*)(.*)$/);
        return { deep: Math.floor(lead.replace(/\t/g, '  ').replace(/[^ ]\s?/g, '').length / 2) + (lead.match(/[^\s]/g) || []).length, name: name.replace(/\s+/g, ' ').trim().slice(0, 60) };
    }).filter(l => l.name).slice(0, 200);
    const least = Math.min(...lines.map(l => l.deep));
    const top = []; const open = [{ deep: -1, inside: top }]; const seen = new Set();
    for (const l of lines) {
        const key = foldPlace(l.name); if (!key || seen.has(key)) continue;
        seen.add(key);
        while (open.length > 1 && open.at(-1).deep >= l.deep - least) open.pop();
        // Deeper than maps can go: it stays beside the last one that fits.
        while (open.length > LEVELS + 1) open.pop();
        const place = { name: l.name, inside: [] };
        open.at(-1).inside.push(place); open.push({ deep: l.deep - least, inside: place.inside });
    }
    return top;
}

/** The maps to fill, the world itself first: whose map it is ('' for the world) and the places that go on it. */
export function guideMaps(places, inside = '') {
    if (!places.length) return [];
    return [{ inside, names: places.map(p => p.name) }, ...places.flatMap(p => guideMaps(p.inside, p.name))];
}
