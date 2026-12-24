/**
 * Reads a mission (fork). A mission is only data, so a world or a person can add one without code; anything missing or
 * wrong falls back to something safe, and what cannot be played is left out.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { TESTS, RATING_PARTS } from './mission-core.js';

/** The kinds of place that can have names of their own. */
export const ROOM_KINDS = Object.freeze(['entrance', 'fight', 'treasure', 'rest', 'event', 'boss']);
export const MISSION_LOOKS = Object.freeze(['cave', 'stone', 'forest', 'sand', 'town']);

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && String(v ?? '').trim() !== '' ? Math.min(hi, Math.max(lo, Number(v))) : d);
const slug = (v) => text(v, 60).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

function readLoot(raw) {
    return list(raw).slice(0, 40).map((r) => {
        const q = typeof r === 'string' ? { item: r } : obj(r);
        const item = text(q.item, 60);
        const min = Math.round(num(q.min, 1, 99, 1));
        return item ? { item, weight: num(q.weight, 0.01, 1000, 1), min, max: Math.round(num(q.max, min, 99, min)), kind: text(q.kind, 24) || 'Item', note: text(q.note, 120) } : null;
    }).filter(Boolean);
}

function readOutcome(raw, fallback) {
    const r = obj(raw);
    return {
        text: text(r.text, 240) || fallback, ...(r.loot ? { loot: true } : {}), ...(r.fight ? { fight: true } : {}),
        ...(num(r.heal, 0, 1, 0) ? { heal: num(r.heal, 0, 1, 0) } : {}), ...(num(r.hurt, 0, 1, 0) ? { hurt: num(r.hurt, 0, 1, 0) } : {}),
    };
}

function readEvents(raw) {
    return list(raw).slice(0, 30).map((r) => {
        const options = list(obj(r).options).slice(0, 4).map((o) => {
            const label = text(obj(o).label, 60);
            return label ? { label, test: Object.hasOwn(TESTS, o.test) ? o.test : '', good: readOutcome(o.good, 'It works.'), bad: readOutcome(o.bad, 'It does not work.') } : null;
        }).filter(Boolean);
        return text(obj(r).text, 300) && options.length ? { text: text(r.text, 300), options } : null;
    }).filter(Boolean);
}

/** Names for places, by kind. A dungeon made before maps were drawn for every run had them on its spots. */
function readRooms(raw, spots) {
    const r = obj(raw);
    return Object.fromEntries(ROOM_KINDS.map((k) => {
        const all = [...[r[k]].flat(), ...list(spots).filter(s => obj(s).kind === k).map(s => s.name)].map(n => text(n, 40)).filter(Boolean);
        return [k, [...new Set(all)].slice(0, 20)];
    }).filter(([, l]) => l.length));
}

/**
 * A mission repaired, or null when it cannot be played.
 * @param {object[]} [classes] the world's enemies. Ones it does not have are left out; with none left, those nearest to the
 *   mission's level stand in, so a mission survives a list somebody changed.
 */
export function readMission(raw, classes = []) {
    const r = obj(raw);
    const name = text(r.name, 60);
    const id = slug(r.id || name);
    if (!id) return null;
    const level = Math.round(num(r.level, 1, 999, 1));
    const known = new Set(classes.map(c => c.id));
    const levelOf = (c) => Number(c.meta?.level) || 1;
    const near = [...classes].sort((a, b) => Math.abs(levelOf(a) - level) - Math.abs(levelOf(b) - level));
    let enemies = list(r.enemies).map(e => (typeof e === 'string' ? { id: e } : obj(e))).filter(e => known.has(e.id))
        .map(e => ({ id: e.id, weight: num(e.weight, 0.01, 1000, 1), ...(num(e.max, 1, 8, 0) ? { max: Math.round(num(e.max, 1, 8, 0)) } : {}) }));
    if (!enemies.length) enemies = near.slice(0, 3).map(c => ({ id: c.id, weight: 1 }));
    if (!enemies.length) return null;
    const wanted = typeof r.boss === 'string' ? { id: r.boss } : obj(r.boss);
    const boss = known.has(wanted.id) ? wanted.id : [...near.slice(0, 6)].sort((a, b) => levelOf(b) - levelOf(a))[0].id;
    const guards = num(wanted.guards, 0, 4, null);
    return {
        id, name: name || id, level, blurb: text(r.blurb, 240), enemies, boss: { id: boss, ...(guards === null ? {} : { guards: Math.round(guards) }) },
        fightMaps: list(r.fightMaps).map(m => text(m, 40).toLowerCase()).filter(Boolean).slice(0, 10),
        ...(num(r.hours, 0.5, 720, null) === null ? {} : { hours: num(r.hours, 0.5, 720, null) }),
        look: MISSION_LOOKS.includes(r.look) ? r.look : 'cave', rooms: readRooms(r.rooms, r.spots),
        loot: readLoot(r.loot), rare: readLoot(r.rare), events: readEvents(r.events), goal: text(r.goal, 40),
        rating: Object.fromEntries(Object.keys(RATING_PARTS).filter(k => num(obj(r.rating)[k], 0, 1000, null) !== null).map(k => [k, num(r.rating[k], 0, 1000, 0)])),
    };
}

/** What a world calls things. Anything it leaves out is the plain word. */
export function readWords(raw) {
    const r = obj(raw);
    return {
        title: text(r.title, 40) || 'Missions', one: text(r.one, 40) || 'Mission', rest: text(r.rest, 40) || 'Camp',
        event: text(r.event, 40) || 'Something here', treasure: text(r.treasure, 40) || 'Treasure', boss: text(r.boss, 40) || 'Boss',
        ratings: Object.fromEntries(['S', 'A', 'B', 'C', 'D'].map(g => [g, text(obj(r.ratings)[g], 40) || g])),
    };
}

/** The missions of a world: the ones somebody made, then the ones it comes with, by level. One of yours with the same id wins. */
export function missionsFor(pack, classes, own = []) {
    const out = new Map();
    for (const raw of [...list(own), ...list(pack?.missions)]) {
        const m = readMission({ ...obj(pack?.shared), ...obj(raw) }, classes);
        if (m && !out.has(m.id)) out.set(m.id, m);
    }
    return [...out.values()].sort((a, b) => a.level - b.level);
}
