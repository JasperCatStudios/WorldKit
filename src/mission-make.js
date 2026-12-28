/**
 * A dungeon made by the model (fork). It chooses what the place is, who lives there, the names, events and rewards. The map is
 * drawn for every run (mission-climb.js), so there is always a way to the boss.
 * A monster it invents takes the numbers and the figure of one the world has, a little weaker or stronger.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { TESTS } from './mission-core.js';
import { MISSION_LOOKS, ROOM_KINDS } from './mission-data.js';

export const MAX_OWN_MISSIONS = 30;
const MAX_NEW = 3;
const STRENGTH = Object.freeze({ weaker: 0.85, same: 1, stronger: 1.15, boss: 1.3 });
const FIGHT_MAPS = Object.freeze({
    cave: ['cave', 'ruin', 'forest'], stone: ['dungeon', 'fort', 'ruin', 'castle'], forest: ['forest', 'plains'], sand: ['desert', 'sand', 'pass'], town: ['town', 'street', 'plains'],
});

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const plain = (v) => text(v, 80).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "Shadow Stalker", "shadow-stalker" and "shadow_stalker" are one name. */
const same = (a, b) => plain(a) !== '' && plain(a) === plain(b);
/** Small models write names like ids: shadow-stalker is shown as Shadow Stalker. */
const nameOf = (v, max) => { const n = text(v, max); return /^[a-z0-9]+([-_ ][a-z0-9]+)*$/.test(n) ? n.replace(/[-_ ]+/g, ' ').replace(/(^| )[a-z]/g, c => c.toUpperCase()) : n; };
/** An event always has a way out that costs nothing. */
const withWayOut = (raw) => {
    const e = obj(raw);
    const options = list(e.options).slice(0, 3);
    return !options.length || options.some(o => !Object.hasOwn(TESTS, obj(o).test)) ? e : { ...e, options: [...options, { label: 'Leave it alone', test: '', good: { text: 'The party moves on.' }, bad: {} }] };
};
const levelOf = (c) => Number(c?.meta?.level) || 1;

/** The enemies that suit a level: none far above it. With hardly any left, the nearest ones. */
function suited(classes, level) {
    const near = [...classes].sort((a, b) => Math.abs(levelOf(a) - level) - Math.abs(levelOf(b) - level));
    const fit = near.filter(c => levelOf(c) <= level * 1.5 + 4);
    return fit.length >= 3 ? fit : near.slice(0, 5);
}

/* ----------------------------------------------------------------- the asking */

/**
 * What the model is asked.
 * @param {{ world: string, words: object, classes: object[], level: number, wish?: string, invent?: boolean, taken?: string[] }} o
 * @returns {{ system: string, user: string }}
 */
export function buildDungeonRequest({ world, words, classes, level, wish = '', invent = true, taken = [] }) {
    const known = suited(classes, level).slice(0, 30);
    const system = [
        `You design one ${words.one.toLowerCase()} for a role-playing game set in: ${world}. It is a place a small party explores room by room, with fights, finds, small events and a boss at the end.`,
        'Answer with one JSON object and nothing else. Write short, plain, concrete sentences that fit the setting. Do not use named characters of the story.',
        `Its shape:
{
 "name": "up to 5 words", "blurb": "one or two sentences: what is wrong there, and why somebody has to go",
 "look": one of ${JSON.stringify(MISSION_LOOKS)},
 "newMonsters": [${invent ? '{ "name": "", "like": "id of the listed enemy it fights and looks like", "strength": "weaker" | "same" | "stronger" | "boss", "note": "one short sentence" }' : ''}],
 "monsters": ["3 or 4 ids from the list${invent ? ', or names of your new monsters' : ''}, no bosses"],
 "boss": "one id${invent ? ' or new name' : ''}, the strongest one",
 "rooms": { "fight": ["6 room names of 2 to 4 words"], "treasure": ["4"], "event": ["4"], "rest": ["2"], "boss": "1 name", "entrance": ["2"] },
 "events": [ 4 of { "text": "what the party finds, one or two sentences", "options": [ 2 or 3 of { "label": "what to do, 2 to 5 words", "test": one of ${JSON.stringify([...Object.keys(TESTS), ''])}, "good": { "text": "", "loot": true or false, "heal": 0 to 0.2 }, "bad": { "text": "", "hurt": 0 to 0.15, "fight": true or false } } ] } ],
 "loot": [ 5 of { "item": "", "kind": "Material, Consumable, Valuable...", "note": "a few words" } ],
 "rare": [ 2 of the same ],
 "goal": "what there is to count, 2 or 3 words, such as Rooms searched"
}`,
        invent ? `Invent at most ${MAX_NEW} new monsters, and only where the list has nothing that fits. "test" is what an option takes: force, quick, wits, charm or tough; "" always works.` : 'Use only the enemies on the list, and leave newMonsters empty.',
    ].join('\n\n');
    const user = [
        `Level: about ${level}.`,
        `The enemies of this world (id: name, level, note):\n${known.map(c => `${c.id}: ${c.name}, level ${levelOf(c)}${c.boss ? ', a boss' : ''}${c.note ? `, ${text(c.note, 90)}` : ''}`).join('\n')}`,
        taken.length ? `There already are: ${taken.slice(0, 30).join('; ')}. Make something different.` : '',
        `What is wanted: ${text(wish, 600) || 'surprise me.'}`,
    ].filter(Boolean).join('\n\n');
    return { system, user };
}

/**
 * JSON with a bracket forgotten, put in or closed: the usual slip of a small model, also when its answer was cut off.
 * Returns the object, or null when it is more broken than that.
 */
export function mendJson(raw) {
    const from = String(raw ?? '').replace(/<think[\s\S]*?<\/think>/gi, '');
    const start = from.indexOf('{');
    if (start < 0) return null;
    const open = [];
    let out = '';
    let quoted = false;
    for (let i = start; i < from.length; i++) {
        const c = from[i];
        if (quoted) {
            out += c;
            if (c === '\\') out += from[++i] ?? '';
            else if (c === '"') quoted = false;
            continue;
        }
        if (c === '"') quoted = true;
        else if (c === '{' || c === '[') {
            // A new object where a name should be: the one before it was never closed.
            if (c === '{' && open.at(-1) === '}' && /,\s*$/.test(out)) { out = out.replace(/,\s*$/, '},'); open.pop(); }
            open.push(c === '{' ? '}' : ']');
        } else if (c === ':' && open.at(-1) === ']' && /,\s*"(?:[^"\\]|\\.)*"\s*$/.test(out)) {
            // A name in the middle of a list: the list was never closed.
            out = out.replace(/,\s*("(?:[^"\\]|\\.)*")\s*$/, '],$1');
            open.pop();
        } else if (c === '}' || c === ']') {
            if (!open.includes(c)) continue;
            // A list of the dungeon itself, closed after each of its objects: with another object coming, it is still open.
            if (c === ']' && open.length === 2 && open[1] === ']' && /^\s*,\s*\{/.test(from.slice(i + 1, i + 200))) continue;
            while (open.at(-1) !== c) out += open.pop();
            open.pop();
        }
        out += c;
        if (!open.length) break;
    }
    if (quoted) out += '"';
    // Cut off in the middle of a name or before its value: that much is dropped.
    if (open.length) out = out.replace(/[,:\s]+$/, '').replace(/([{,])\s*"[^"]*"$/, (all, b) => (open.at(-1) === '}' ? (b === '{' ? '{' : '') : all));
    out = (out + open.reverse().join('')).replace(/,\s*([}\]])/g, '$1');
    try { const v = JSON.parse(out); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

/** An invented monster: the numbers of the one it is like, weaker or stronger, under its own name. */
export function monsterFrom(raw, classes, level) {
    const r = obj(raw);
    const name = nameOf(r.name, 40);
    if (!name || classes.some(c => same(c.name, name))) return null;
    const fit = suited(classes, level);
    const base = fit.find(c => c.id === r.like || same(c.name, r.like)) || fit[0];
    if (!base) return null;
    const by = STRENGTH[r.strength] || 1;
    return {
        ...structuredClone(base), boss: r.strength === 'boss', id: '', name, note: text(r.note, 200) || base.note, like: base.like || base.name,
        stats: Object.fromEntries(Object.entries(base.stats || {}).map(([k, v]) => [k, Number.isInteger(v) ? Math.max(v > 0 ? 1 : 0, Math.round(v * by)) : v * by])),
        meta: { ...base.meta, ...(base.meta?.level !== undefined ? { level: Math.max(1, Math.round(levelOf(base) * by)) } : {}) },
    };
}

/**
 * The model's answer as a mission, not yet checked by readMission, and the monsters to add first.
 * A monster is written into the mission by name until it is saved: `finish(ids)` puts in the ids they were given.
 * @returns {{ monsters: object[], finish: (idOf: (name: string) => string) => object } | null}
 */
export function dungeonFrom(answer, { classes, level, taken = [] }) {
    const r = obj(answer);
    const name = nameOf(r.name, 60);
    if (!name) return null;
    const fit = suited(classes, level);
    const monsters = [];
    for (const raw of list(r.newMonsters)) {
        const m = monsters.length < MAX_NEW && monsterFrom(raw, classes, level);
        if (m && !monsters.some(x => same(x.name, m.name))) monsters.push(m);
    }
    const given = obj(r.rooms);
    const rooms = Object.fromEntries(ROOM_KINDS.map(k => [k, [given[k]].flat().map(n => nameOf(n, 40)).filter(Boolean)]));
    const base = text(name, 50).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'dungeon';
    let id = `own-${base}`;
    for (let n = 2; taken.includes(id); n++) id = `own-${base}-${n}`;
    const look = MISSION_LOOKS.includes(r.look) ? r.look : 'cave';
    const finish = (idOf) => {
        const find = (v) => { const w = typeof v === 'string' ? v : obj(v).id || obj(v).name; return fit.find(c => c.id === w || same(c.name, w))?.id || monsters.find(m => same(m.name, w)) && idOf(monsters.find(m => same(m.name, w)).name) || ''; };
        const bosses = new Set(fit.filter(c => c.boss).map(c => c.id));
        const enemies = [...new Set(list(r.monsters).map(find).filter(id => id && !bosses.has(id)))].slice(0, 6);
        return {
            rooms, id, name, level, blurb: text(r.blurb, 240), look, fightMaps: FIGHT_MAPS[look],
            enemies: enemies.map(e => ({ id: e, weight: 1 })), boss: { id: find(r.boss) },
            events: list(r.events).map(withWayOut), loot: list(r.loot), rare: list(r.rare), goal: text(r.goal, 40),
        };
    };
    return { monsters, finish };
}
