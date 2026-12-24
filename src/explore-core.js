/**
 * Exploring (fork): the rules. A set is a list of places for one or more worlds; a place is a picture seen from above. Everything but
 * the picture is optional: with nothing marked, the whole place can be walked on, people stand about in it, and it is reached
 * from the list of places. Walls, doors, things to do and who is often there make it better. Pure, so it can be tested.
 */
export const SIDE = 24;
export const MAX_HERE = 5;
export const EXPLORE_FORMAT = 'worldkit-explore';

const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (v) => text(v, 80).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);
const whole = (v) => (Number.isInteger(Number(v)) && String(v ?? '').trim() !== '' && Number(v) >= 0 && Number(v) < SIDE ? Number(v) : null);
const list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max);
const names = (v, max) => [...new Set(list(v, max).map(n => text(n, 80)).filter(Boolean))];

/** Only a picture of this SillyTavern or a plain web address: a shared set cannot bring anything else in. */
export const safePicture = (v) => { const s = String(v ?? '').trim().slice(0, 500); return /^(\/?user\/images\/|https?:\/\/)[^\s"'()<>\\]+$/i.test(s) && !s.includes('..') ? s : ''; };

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
        // Chairs, benches: where somebody sits. One tile each.
        seats: list(r.seats, 40).map(at).filter((t, i, all) => t.x !== null && all.findIndex(o => o.x === t.x && o.y === t.y) === i),
        // Parts of the picture drawn again over the people (a desk, an arch, a tree's crown): whole tiles, x and y the top left.
        fronts: list(r.fronts, 24).map(boxOf).filter(Boolean),
        // Under a roof: weather drawn on the map stays outside.
        indoors: r.indoors === true,
    };
}

/** A box of whole tiles inside the place, or null. */
function boxOf(raw) {
    const x = whole(raw?.x); const y = whole(raw?.y);
    if (x === null || y === null) return null;
    const w = Math.max(1, Math.min(SIDE - x, Math.round(Number(raw?.w) || 1)));
    const h = Math.max(1, Math.min(SIDE - y, Math.round(Number(raw?.h) || 1)));
    return { x, y, w, h };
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
    return { id: slug(r.id || name) || 'maps', name, worlds: names(r.worlds, 40), away: names(r.away, 100), places };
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

/** The sets of this world: the ones made for it first, then those for every world. */
export const setsFor = (sets, world) => {
    const own = sets.filter(s => s.places.length && s.worlds.includes(String(world ?? '')));
    return [...own, ...sets.filter(s => s.places.length && !s.worlds.length)];
};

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
 * @returns {Record<string, string[]>} by place id
 */
export function whoIsWhere(set, people, seed) {
    const out = Object.fromEntries(set.places.map(p => [p.id, []]));
    if (!set.places.length) return out;
    const order = [...new Set(people)].map(n => [hash(`${seed}|who|${n}`), n]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    for (const [h, name] of order) {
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
    for (const name of people) {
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

/* ------------------------------------------------------------------ sitting */

/** The seats of a place nobody is on. */
export const freeSeats = (place, taken = []) => place.seats.filter(t => !taken.some(o => o.x === t.x && o.y === t.y));

/** The free seat that is the shortest walk away, or null. */
export function nearestSeat(place, from, taken = []) {
    const seats = freeSeats(place, taken);
    if (!seats.length) return null;
    const came = spread(place, from);
    const steps = (t) => { let n = 0; for (let k = t.y * SIDE + t.x; came.has(k) && came.get(k) !== -1 && n < 999; k = came.get(k)) n++; return came.has(t.y * SIDE + t.x) ? n : 999 + Math.hypot(t.x - from.x, t.y - from.y); };
    return seats.map(t => [steps(t), t]).sort((a, b) => a[0] - b[0])[0][1];
}

/**
 * Some of the people in a place sit down: about half, one each to a seat, by the same draw as where they stand. The rest
 * keep their spot. A seat is a tile of its own, so a chair marked on a wall can be sat on and not walked over.
 * @returns {{ name: string, x: number, y: number, sitting: boolean }[]}
 */
export function seatPeople(place, standingList, seed) {
    const left = [...place.seats];
    return standingList.map((p) => {
        if (!left.length || hash(`${seed}|sit|${place.id}|${p.name}`) % 2) return { ...p, sitting: false };
        const i = hash(`${seed}|seat|${p.name}`) % left.length;
        const [seat] = left.splice(i, 1);
        return { name: p.name, x: seat.x, y: seat.y, sitting: true };
    });
}

/* ------------------------------------------------------------------ the maps of Scene places */

/**
 * Explore's maps belong to the places of the Scene module: one map for a place, kept under the place's id. The file
 * holds { maps: { [placeId]: place }, away: { [world]: names } }.
 */
export function normalizeMaps(raw) {
    const maps = {};
    const src = raw?.maps && typeof raw.maps === 'object' && !Array.isArray(raw.maps) ? raw.maps : {};
    for (const [id, m] of Object.entries(src).slice(0, 400)) {
        const key = String(id ?? '').trim().slice(0, 80);
        const place = key ? normalizePlace({ ...(m || {}), id: key, name: text(m?.name, 60) || key }) : null;
        if (place) { place.id = key; maps[key] = place; }
    }
    const away = {};
    const a = raw?.away && typeof raw.away === 'object' && !Array.isArray(raw.away) ? raw.away : {};
    for (const [world, list_] of Object.entries(a).slice(0, 60)) away[text(world, 80)] = names(list_, 100);
    return { maps, away };
}

/**
 * The old sets of Explore, moved onto Scene places: each place goes to the Scene place of its name (or one of its other
 * names), or to a new one that `add` makes. Doors lead to the Scene places their places went to. Nothing is lost: what
 * cannot be placed is reported.
 * @param {object[]} sets normalized sets
 * @param {{ find: (name: string, world: string) => string|null, add: (name: string, world: string) => string }} places
 * @returns {{ maps: Record<string, object>, away: Record<string, string[]>, moved: number, added: string[] }}
 */
export function migrateSets(sets, { find, add }) {
    const maps = {}; const away = {}; const added = []; let moved = 0;
    for (const set of sets) {
        const world = set.worlds[0] || '';
        const ids = new Map();
        for (const p of set.places) {
            let id = find(p.name, world);
            if (!id || maps[id]) { id = add(p.name, world); added.push(p.name); }
            ids.set(p.id, id);
        }
        for (const p of set.places) {
            const id = ids.get(p.id);
            maps[id] = { ...p, id, doors: p.doors.map(d => ({ ...d, to: ids.get(d.to) || '' })).filter(d => d.to) };
            moved++;
        }
        if (set.away.length) away[world] = [...new Set([...(away[world] || []), ...set.away])];
    }
    return { maps, away, moved, added };
}

/**
 * What the walking needs, made from the Scene places: the places that have a map, in this world (or with no world label),
 * each named as the Scene names it, and who is kept away in this world.
 * @param {{ maps: Record<string, object>, away: Record<string, string[]> }} store
 * @param {{ id: string, name: string, world: string }[]} locations
 */
export function mapsFor(store, locations, world = '') {
    const w = String(world ?? '');
    const places = locations
        .filter(l => store.maps[l.id] && (!l.world || !w || l.world === w))
        .map(l => ({ ...store.maps[l.id], id: l.id, name: l.name || store.maps[l.id].name }));
    const ids = new Set(places.map(p => p.id));
    for (const p of places) p.doors = p.doors.filter(d => ids.has(d.to) || locations.some(l => l.id === d.to));
    return { id: 'scene', name: 'Scene places', worlds: w ? [w] : [], away: [...(store.away[w] || []), ...(w ? (store.away[''] || []) : [])], places };
}

/* ------------------------------------------------------------------ what people are doing */

/**
 * What the people in a place are busy with, so the map shows it: one at each thing to do there (training at the range,
 * fishing at the pond) about two times out of three, some of the rest in twos, together. Somebody sitting stays put.
 * By the same draw as where they stand, so it changes when people move about (twice a day of the story).
 * @param {object} place
 * @param {{ name: string, x: number, y: number, sitting?: boolean }[]} people
 * @param {{ x: number|null, y: number|null, activity: string }[]} spots the place's things to do that are open in this world
 * @returns {{ name: string, x: number, y: number, sitting: boolean, doing: string, with: string }[]}
 */
export function busyPeople(place, people, spots, seed) {
    const out = people.map(p => ({ ...p, sitting: Boolean(p.sitting), doing: '', with: '' }));
    const taken = () => out.map(p => ({ x: p.x, y: p.y }));
    const free = out.filter(p => !p.sitting).sort((a, b) => hash(`${seed}|busy|${a.name}`) - hash(`${seed}|busy|${b.name}`));
    for (const s of spots.filter(s => s.x !== null)) {
        if (!free.length || hash(`${seed}|spot|${place.id}|${s.activity}|${s.x},${s.y}`) % 3 === 0) continue;
        const p = free.shift();
        const others = taken().filter(t => t.x !== p.x || t.y !== p.y);
        const at = nearestFree(place, s.x + 1, s.y, [...others, ...place.doors, { x: s.x, y: s.y }]);
        Object.assign(p, at, { doing: s.activity });
    }
    while (free.length >= 2) {
        const a = free.shift();
        if (hash(`${seed}|pair|${a.name}`) % 2) continue;
        const b = free.shift();
        const others = taken().filter(t => (t.x !== a.x || t.y !== a.y) && (t.x !== b.x || t.y !== b.y));
        const at = nearestFree(place, a.x + 1, a.y, [...others, { x: a.x, y: a.y }, ...place.doors]);
        Object.assign(b, at, { with: a.name });
        a.with = b.name;
    }
    return out;
}
