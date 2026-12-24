/**
 * Exploring (fork): the rules. A set is a list of places for one or more worlds; a place is a picture seen from above. Everything but
 * the picture is optional: with nothing marked, the whole place can be walked on, people stand about in it, and it is reached
 * from the list of places. Walls, doors, things to do and who is often there make it better. Pure, so it can be tested.
 */
import { foldPlace } from './scene-locations.js';

export const SIDE = 24;
export const MAX_HERE = 5;
export const EXPLORE_FORMAT = 'worldkit-explore';

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (v) => text(v, 80).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);
const whole = (v) => (Number.isInteger(Number(v)) && String(v ?? '').trim() !== '' && Number(v) >= 0 && Number(v) < SIDE ? Number(v) : null);
const list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max);
const names = (v, max) => [...new Set(list(v, max).map(n => text(n, 80)).filter(Boolean))];

/** A picture of this SillyTavern (your own, or of a Content Kit) or a plain web address: a shared set cannot bring anything else in. */
export const safePicture = (v) => { const s = String(v ?? '').trim().slice(0, 500); return /^(\/?user\/images\/|\/scripts\/extensions\/third-party\/|https?:\/\/)[^\s"'()<>\\]+$/i.test(s) && !s.includes('..') ? s : ''; };

/** "blueLions_dorm2" is "Blue Lions dorm 2". */
export function placeName(file) {
    const s = String(file ?? '').replace(/\.[^.]*$/, '').replace(/[._-]+/g, ' ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/\s+/g, ' ').trim().slice(0, 60);
    return s ? s[0].toUpperCase() + s.slice(1) : 'New place';
}

/** What a place's name says there is to do in it, as [kind of activity, id it usually has]. */
const GUESSES = [
    [/(pond|\blake|\briver|\bpier|\bdock|fishing)/i, 'fish'], [/(green ?house|garden)/i, 'garden'], [/(court ?yard|terrace|\btea\b)/i, 'tea'],
    [/(dining|mess hall|tavern|\binn(?!er)|tankard|restaurant|cafe|ramen|\bbar\b)/i, 'meal'], [/(kitchen|dining)/i, 'cook'],
    [/(library|class ?room|\bstudy|archive|scholar)/i, 'study'], [/\b(training|dojo|arena|practice|barracks)/i, 'archery'], [/\b(training|dojo|arena|practice)/i, 'rhythm'],
    [/\b(armou?ry|smith|forge)/i, 'smithing'], [/(infirmary|clinic|alchem|\blab\b|laboratory)/i, 'alchemy'], [/\b(stable|aerie|paddock)/i, 'flight'], [/(gates?\b|mission|guild)/i, 'missions'],
];
export const guessSpots = (name) => GUESSES.filter(([re]) => re.test(String(name ?? ''))).map(([, activity]) => ({ activity, label: '', x: null, y: null }));

const at = (o) => { const x = whole(o?.x); const y = whole(o?.y); return x === null || y === null ? { x: null, y: null } : { x, y }; };

export function normalizePlace(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const name = text(r.name, 60);
    const id = slug(r.id || name);
    if (!name || !id) return null;
    const rows = list(r.rows, SIDE).map(s => String(s ?? ''));
    return {
        id, name, picture: safePicture(r.picture),
        rows: Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (_, x) => (rows[y]?.[x] === '#' ? '#' : '.')).join('')),
        // How big people are drawn: 1 is right for a room seen from close by.
        size: Math.max(0.4, Math.min(2, Number(r.size) || 1)),
        start: at(r.start),
        doors: list(r.doors, 24).map(d => ({ ...at(d), to: slug(d?.to) })).filter(d => d.x !== null && d.to),
        spots: list(r.spots, 24).map(s => ({ ...at(s), activity: slug(s?.activity), label: text(s?.label, 40) })).filter(s => s.activity),
        people: names(r.people, 40),
        // What it is like, for the talks and the story; other names the story may use for it; where one can sit.
        about: text(r.about, 300),
        aliases: names(r.aliases, 12),
        seats: list(r.seats, 60).map(at).filter(s => s.x !== null),
    };
}

export function normalizeSet(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const name = text(r.name, 60) || 'My maps';
    const places = [];
    for (const p of list(r.places, 200).map(normalizePlace).filter(Boolean)) {
        // Two places of one name keep apart: "courtyard" and "courtyard-2".
        const base = p.id;
        for (let n = 2; places.some(q => q.id === p.id); n++) p.id = `${base}-${n}`;
        places.push(p);
    }
    return { id: slug(r.id || name) || 'maps', name, worlds: names(r.worlds, 40), type: slug(r.type), away: names(r.away, 100), places };
}

export function normalizeSets(raw) {
    const out = [];
    for (const s of list(raw?.sets, 60).map(normalizeSet)) {
        const base = s.id;
        for (let n = 2; out.some(q => q.id === s.id); n++) s.id = `${base}-${n}`;
        out.push(s);
    }
    return out;
}

/** The sets of this world: the ones made for it, then those for every world of its kind (its combat rules), then those for all. */
export const setsFor = (sets, world, type = '') => {
    const full = sets.filter(s => s.places.length);
    const named = full.filter(s => s.worlds.includes(String(world ?? '')));
    const kind = slug(type);
    return [...named, ...full.filter(s => !s.worlds.length && s.type && s.type === kind), ...full.filter(s => !s.worlds.length && !s.type)];
};

/* ------------------------------------------------------------------ packs of the Content Kit */

const FOLDER_TYPES = [[/^(fire-?emblem|fe)/, 'fe'], [/^bleach/, 'bleach'], [/^(black-?clover|bc)/, 'bc'], [/^(attack-?on-?titan|aot)/, 'aot']];

/**
 * A folder of pictures as a set. Its explore.json (`raw`) is optional: every picture it does not speak of is a place named after its
 * file, and the folder's name says which kind of world it is for.
 * @param {string} path 'explore/fire-emblem'
 * @param {string[]} files the pictures in it
 * @param {(rel: string) => string} url where a file of the kit is read from
 */
export function setFromPack(path, files, raw, url) {
    const folder = String(path).split('/').pop();
    const r = raw && typeof raw === 'object' ? raw : {};
    const fileOf = (p) => files.find(f => f === p?.picture) || '';
    const said = list(r.places, 200);
    const used = new Set(said.map(fileOf));
    const extra = files.filter(f => !used.has(f)).map(f => ({ name: placeName(f), picture: f, spots: guessSpots(placeName(f)) }));
    const type = r.type ?? FOLDER_TYPES.find(([re]) => re.test(folder.toLowerCase()))?.[1] ?? '';
    return normalizeSet({ ...r, id: r.id || folder, name: r.name || placeName(folder), type, worlds: [], places: [...said, ...extra].map(p => ({ ...p, picture: fileOf(p) ? url(`${path}/${fileOf(p)}`) : '' })) });
}

/** Your own sets, then those of the kit you have not made your own: one you changed is kept as yours, under the same id. */
export const withKit = (own, kit) => [...own, ...kit.filter((k, i) => !own.some(s => s.id === k.id) && kit.findIndex(q => q.id === k.id) === i)];

/* ------------------------------------------------------------------ the story */

/**
 * The place the story's own words mean ("Garreg Mach - Dining Hall"), or null. A part that is just its name counts before a name
 * somewhere in the words, the last part before the first (it is the most exact), and a longer name before a shorter.
 */
export function placeInWords(places, words) {
    const parts = String(words ?? '').split(/\s[-–—]\s|[,;:>/|()\n]/).map(foldPlace).filter(Boolean);
    const all = ` ${foldPlace(words)} `;
    let best = null; let top = 0;
    for (const p of places) for (const n of [p.name, ...p.aliases].map(foldPlace)) {
        if (n.length < 3) continue;
        const part = parts.lastIndexOf(n);
        const score = part >= 0 ? 10000 + part * 100 + n.length : all.includes(` ${n} `) ? n.length : 0;
        if (score > top) { top = score; best = p; }
    }
    return best;
}

/** The report that takes the story to where the player is. */
export function storyLine({ user, place, company = '', others = [] }) {
    const also = others.filter(n => n !== company);
    return `${user}${company ? ` and ${company}` : ''} ${company ? 'have' : 'has'} gone to: ${place.name}.${place.about ? ` ${place.about.replace(/([^.!?])$/, '$1.')}` : ''}${also.length ? ` Also there: ${also.join(', ')}.` : ' Nobody else is there.'} The scene goes on there.`;
}

/** Whether a line is such a report. */
export const isStoryLine = (line) => /^.+ (has|have) gone to: .+ The scene goes on there\.$/.test(line);

/** A set read from a shared file: { ok, set } or { ok: false, reason }. */
export function readShared(json) {
    let raw = null;
    try { raw = typeof json === 'string' ? JSON.parse(json) : json; } catch { return { ok: false, reason: 'This file is not readable JSON.' }; }
    if (raw?.format !== EXPLORE_FORMAT || !raw.set) return { ok: false, reason: 'This file does not hold Explore maps.' };
    const set = normalizeSet(raw.set);
    return set.places.length ? { ok: true, set } : { ok: false, reason: 'There are no places in this file.' };
}

/* ------------------------------------------------------------------ walking */

export const isFree = (place, x, y) => x >= 0 && y >= 0 && x < SIDE && y < SIDE && place.rows[y][x] !== '#';

/** The free tile nearest to one. Never null: a place that is all wall can be walked everywhere. */
export function nearestFree(place, x, y, taken = []) {
    let best = null; let far = Infinity;
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
        if (!isFree(place, i, j) || taken.some(t => t.x === i && t.y === j)) continue;
        const d = (i - x) ** 2 + (j - y) ** 2;
        if (d < far) { far = d; best = { x: i, y: j }; }
    }
    return best || { x: Math.max(0, Math.min(SIDE - 1, x)), y: Math.max(0, Math.min(SIDE - 1, y)) };
}

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Every tile that can be walked to from one, with where each was come from. No cutting of corners. */
function spread(place, from) {
    const came = new Map([[from.y * SIDE + from.x, -1]]);
    const queue = [[from.x, from.y]];
    for (const [x, y] of queue) {
        for (const [dx, dy] of AROUND) {
            const [i, j] = [x + dx, y + dy];
            const k = j * SIDE + i;
            if (!isFree(place, i, j) || came.has(k) || (dx && dy && !(isFree(place, i, y) && isFree(place, x, j)))) continue;
            came.set(k, y * SIDE + x);
            queue.push([i, j]);
        }
    }
    return came;
}

/** The way from one tile to another, or to the nearest that can be reached; without the first tile. */
export function walkWay(place, from, to) {
    const came = spread(place, from);
    let goal = null; let far = Infinity;
    for (const k of came.keys()) {
        const d = (k % SIDE - to.x) ** 2 + (Math.floor(k / SIDE) - to.y) ** 2;
        if (d < far) { far = d; goal = k; }
    }
    const way = [];
    for (let k = goal; k !== -1 && k !== from.y * SIDE + from.x; k = came.get(k)) way.unshift({ x: k % SIDE, y: Math.floor(k / SIDE) });
    return way;
}

/** Where somebody comes in: by the door that leads back to where they were, else the start, else the middle of the bottom. */
export function entryOf(place, fromId = '') {
    const door = place.doors.find(d => d.to === fromId);
    const s = door || (place.start.x !== null ? place.start : place.doors[0]) || { x: SIDE / 2, y: SIDE - 5 };
    if (!door) return nearestFree(place, s.x, s.y);
    // One step in from the door, so that arriving does not lead straight out again.
    return nearestFree(place, s.x, s.y, place.doors);
}

/* ------------------------------------------------------------------ who is where */

export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return h >>> 0; }

/** Who may be met on these maps: everybody but those the set keeps away (an enemy, somebody from another land). */
export const welcome = (set, people) => { const away = new Set(set.away.map(n => n.toLowerCase())); return people.filter(n => !away.has(n.toLowerCase())); };

/**
 * Who is in every place at one time: everybody is in one place only. Somebody who is often somewhere is there two times out of
 * three; otherwise, like everybody else, they are anywhere. A full place sends the next one on.
 * @param {{ place: string, names: string[] }|null} story where the story is and who is in its scene: they are there, whatever the time
 * @returns {Record<string, string[]>} by place id
 */
export function whoIsWhere(set, people, seed, story = null) {
    const out = Object.fromEntries(set.places.map(p => [p.id, []]));
    if (!set.places.length) return out;
    const order = [...new Set(people)].map(n => [hash(`${seed}|who|${n}`), n]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    const cast = new Set(story && out[story.place] ? story.names.map(n => n.toLowerCase()) : []);
    for (const [, name] of order) if (cast.has(name.toLowerCase()) && out[story.place].length < MAX_HERE + 3) out[story.place].push(name);
    for (const [h, name] of order) {
        if (cast.has(name.toLowerCase())) continue;
        const key = name.toLowerCase();
        const usual = set.places.filter(p => p.people.some(n => n.toLowerCase() === key));
        const pool = usual.length && h % 3 ? usual : set.places;
        const first = hash(`${seed}|where|${name}`);
        for (let i = 0; i < pool.length; i++) {
            const p = pool[(first + i) % pool.length];
            if (out[p.id].length < MAX_HERE) { out[p.id].push(name); break; }
        }
    }
    return out;
}

/** Where the people in a place stand: apart from each other, off the doors, and only where the player can walk to. */
export function standing(place, people, seed, entry) {
    const came = spread(place, entry);
    const tiles = [...came.keys()].map(k => ({ x: k % SIDE, y: Math.floor(k / SIDE) }))
        // Off the edge, where half of them would be cut away.
        .filter(t => t.x > 0 && t.x < SIDE - 1 && t.y > 1 && t.y < SIDE - 1 && Math.hypot(t.x - entry.x, t.y - entry.y) > 2.5 && !place.doors.some(d => Math.hypot(d.x - t.x, d.y - t.y) < 2));
    const out = [];
    const free = place.seats.filter(s => Math.hypot(s.x - entry.x, s.y - entry.y) > 1);
    for (const name of people) {
        // About half of them sit, where there are seats.
        const h = hash(`${seed}|${place.id}|sit|${name}`);
        if (free.length && h % 2) { out.push({ name, ...free.splice((h >>> 1) % free.length, 1)[0], sits: true }); continue; }
        const ranked = tiles.map(t => [hash(`${seed}|${place.id}|${name}|${t.x},${t.y}`), t]).sort((a, b) => a[0] - b[0]).map(r => r[1]);
        const spot = [3.5, 2, 1].map(gap => ranked.find(t => out.every(o => Math.hypot(o.x - t.x, o.y - t.y) >= gap))).find(Boolean);
        if (spot) out.push({ name, ...spot });
    }
    return out;
}

/** The activity of this world a spot stands for: by its id, else the first of the kind that id has elsewhere. */
export function spotActivity(spot, activities, kindOf = () => '') {
    const open = activities.filter(a => !a.soon && !a.off && a.kind !== 'explore');
    const kind = kindOf(spot.activity);
    return open.find(a => a.id === spot.activity) || (kind && kind !== 'harvest' && kind !== 'craft' && kind !== 'drill' ? open.find(a => a.kind === kind) : null) || null;
}
