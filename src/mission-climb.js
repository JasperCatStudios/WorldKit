/**
 * The map of a mission (fork): a climb. Floors of places from the start at the bottom to the boss at the top, with ways that
 * part and meet again. The party only goes forward, so choosing one way is letting the others go. Drawn anew for every run
 * and kept in it.
 *
 * Every way has as many stops, begins with a fight, passes treasure half way, and rests at a camp before the boss.
 *
 * Pure: no DOM, no SillyTavern imports. Chance is passed in.
 */

/** floors: stops before the boss; lanes: places side by side; ways: how many are drawn from the bottom to the top. */
export const CLIMBS = Object.freeze({
    easy: { floors: 6, lanes: 3, ways: 3, elites: 0, odds: { fight: 34, mystery: 40, rest: 12, treasure: 8 } },
    normal: { floors: 8, lanes: 4, ways: 4, elites: 1, odds: { fight: 38, mystery: 32, elite: 12, rest: 11, treasure: 5 } },
    hard: { floors: 10, lanes: 5, ways: 6, elites: 2, odds: { fight: 38, mystery: 30, elite: 16, rest: 10, treasure: 5 } },
});

/** Never two of these after each other. */
const APART = new Set(['elite', 'rest', 'treasure']);

function pick(weights, rng) {
    const list = Object.entries(weights).filter(([, n]) => n > 0);
    let at = rng() * list.reduce((n, [, w]) => n + w, 0);
    for (const [k, w] of list) { at -= w; if (at < 0) return k; }
    return list.at(-1)?.[0] || 'fight';
}

function drawOnce(rng, plan) {
    const { floors, lanes, ways, odds } = plan;
    const up = Array.from({ length: floors }, () => new Map());   // per floor: lane -> the lanes above it leads to
    const starts = [];
    for (let i = 0; i < ways; i++) {
        let lane = Math.floor(rng() * lanes);
        // The first two never begin at the same place: there is something to choose at once.
        if (i === 1 && lane === starts[0]) lane = (lane + 1 + Math.floor(rng() * (lanes - 1))) % lanes;
        starts.push(lane);
        for (let f = 0; f < floors; f++) {
            if (!up[f].has(lane)) up[f].set(lane, new Set());
            if (f === floors - 1) break;
            // One lane to either side at the most, and never across another way.
            const open = [lane - 1, lane, lane + 1].filter(to => to >= 0 && to < lanes && !(to !== lane && up[f].get(to)?.has(lane)));
            const to = open[Math.floor(rng() * open.length)];
            up[f].get(lane).add(to);
            lane = to;
        }
    }

    const kinds = up.map(() => new Map());
    const row = up.map(() => new Map());   // fights one after the other on the way here, at the most
    const chest = Math.floor(floors / 2);
    for (let f = 0; f < floors; f++) {
        for (const lane of [...up[f].keys()].sort((a, b) => a - b)) {
            const below = f ? [...up[f - 1]].filter(([, to]) => to.has(lane)).map(([l]) => l) : [];
            const before = below.map(l => kinds[f - 1].get(l));
            const beside = new Set(below.flatMap(l => [...up[f - 1].get(l)]).filter(l => l !== lane).map(l => kinds[f].get(l)).filter(Boolean));
            const fights = Math.max(0, ...below.map(l => row[f - 1].get(l)));
            let kind;
            if (f === 0) kind = 'fight';
            else if (f === floors - 1) kind = 'rest';
            else if (f === chest) kind = 'treasure';
            else {
                const can = Object.fromEntries(Object.entries(odds).filter(([k]) => !(APART.has(k) && before.includes(k))
                    && !(k === 'elite' && f < 2) && !(k === 'rest' && (f < 2 || f === floors - 2)) && !(k === 'treasure' && Math.abs(f - chest) === 1)
                    && !((k === 'fight' || k === 'elite') && fights >= 2)));
                const fresh = Object.fromEntries(Object.entries(can).filter(([k]) => !beside.has(k)));
                kind = pick(Object.keys(fresh).length ? fresh : can, rng);
            }
            kinds[f].set(lane, kind);
            row[f].set(lane, kind === 'fight' || kind === 'elite' ? fights + 1 : 0);
        }
    }
    return { up, kinds };
}

/**
 * @param {() => number} rng
 * @param {'easy'|'normal'|'hard'} difficulty
 * @param {Record<string, string[]>} [rooms] names for places, by kind
 * @returns {{ floors: number, spots: { id, x, y, kind, floor, name? }[], lines: [string, string][] }} lines go from the lower place to the higher
 */
export function drawClimb(rng, difficulty, rooms = {}) {
    const plan = CLIMBS[difficulty] || CLIMBS.normal;
    const count = (d, kind) => d.kinds.reduce((n, m) => n + [...m.values()].filter(k => k === kind).length, 0);
    let made;
    for (let i = 0; i < 60; i++) {
        made = drawOnce(rng, plan);
        if (count(made, 'elite') >= plan.elites && count(made, 'mystery') >= 2) break;
    }
    const names = Object.fromEntries(Object.entries(rooms).map(([k, list]) => [k, [...(list || [])]]));
    const named = (kind) => { const list = names[kind === 'elite' ? 'fight' : kind === 'mystery' ? 'event' : kind]; return list?.length ? { name: list.splice(Math.floor(rng() * list.length), 1)[0] } : {}; };
    const { floors, lanes } = plan;
    const height = (row) => Math.round((1 - (row + 0.55) / (floors + 2.2)) * 1000) / 1000;
    const id = (f, lane) => `${f + 1}-${lane + 1}`;
    const spots = [{ id: 'start', x: 0.5, y: height(0), kind: 'entrance', floor: 0, ...named('entrance') }];
    const lines = [];
    made.up.forEach((lanesUp, f) => {
        for (const [lane, to] of [...lanesUp].sort((a, b) => a[0] - b[0])) {
            const x = (lane + 0.5 + (rng() - 0.5) * 0.24) / lanes;
            spots.push({ id: id(f, lane), x: Math.round(x * 1000) / 1000, y: Math.round((height(f + 1) + (rng() - 0.5) * 0.018) * 1000) / 1000, kind: made.kinds[f].get(lane), floor: f + 1, ...named(made.kinds[f].get(lane)) });
            if (f === 0) lines.push(['start', id(0, lane)]);
            if (f === floors - 1) lines.push([id(f, lane), 'boss']);
            else for (const t of [...to].sort()) lines.push([id(f, lane), id(f + 1, t)]);
        }
    });
    spots.push({ id: 'boss', x: 0.5, y: height(floors + 1.25), kind: 'boss', floor: floors + 1, ...named('boss') });
    return { floors, spots, lines };
}
