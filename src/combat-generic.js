/**
 * Generic enemies (fork): fighters with no character card, made from a class you define once per
 * world type. A Hollow, an Adjuchas or a Gillian in Bleach, a demonic beast in Fire Emblem, a Titan
 * in Attack on Titan: each is a class with the world's own stats, and a fight can hold several of
 * them, of one class or mixed ("three Hollows and an Adjuchas").
 *
 *   settings.combatEnemies = { <typeId>: [ { id, name, note, stats, meta, profs, abilities, weapon } ] }
 *
 * A class holds only the numbers it was given: the rest come from the world's defaults, as they
 * do for a character with no sheet. In a fight each one is a stand-in record (generic: true) that
 * is never saved: no XP, no status and no proficiency ranks are kept for it, and the fight's
 * history still names it.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

import { normalizeWeapon } from './combat-store.js';
import { isMov } from './combat-mov.js';

export const MAX_GENERIC_CLASSES = 60;
/** The most of one class in a single fight. */
export const MAX_GENERIC_COUNT = 8;
/** The most fighters on the far side once generic enemies are in it (cards and generics together). */
export const MAX_GENERIC_SIDE = 8;
export const GENERIC_ID_PREFIX = 'generic:';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const text = (v, max = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A short id from a name: "Adjuchas Class" -> "adjuchas-class". */
export function genericSlug(name) {
    return text(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'enemy';
}

/** A class, repaired. Numbers stay numbers, blanks are dropped so the world's default shows through. */
export function normalizeGenericClass(raw) {
    const c = obj(raw);
    const name = text(c.name) || 'Enemy';
    const stats = {};
    for (const [id, v] of Object.entries(obj(c.stats))) {
        if (v === '' || v === null || v === undefined) continue;
        const n = Number(v);
        if (Number.isFinite(n)) stats[String(id)] = n;
    }
    const meta = {};
    for (const [id, v] of Object.entries(obj(c.meta))) {
        if (v === '' || v === null || v === undefined) continue;
        meta[String(id)] = typeof v === 'number' ? v : text(v, 120);
    }
    const profs = {};
    for (const [id, held] of Object.entries(obj(c.profs))) {
        const rank = typeof held === 'object' && held ? held.rank : held;
        if (rank === '' || rank === null || rank === undefined) continue;
        profs[String(id)] = { rank: String(rank), xp: 0 };
    }
    return {
        id: text(c.id, 60) || genericSlug(name),
        name,
        note: text(c.note, 300),
        stats,
        meta,
        profs,
        abilities: Array.isArray(c.abilities) ? [...new Set(c.abilities.map(String).filter(Boolean))] : [],
        weapon: normalizeWeapon(c.weapon),
        // A boss: marked as one wherever it is shown, and in the story's report.
        ...(c.boss === true ? { boss: true } : {}),
        // Whose map figure it has while it has none of its own: a monster made for a mission (mission-make.js).
        ...(text(c.like) ? { like: text(c.like) } : {}),
    };
}

/** The classes of one world type, repaired, ids unique. */
export function normalizeGenericList(raw) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
        const cls = normalizeGenericClass(item);
        let id = cls.id;
        for (let n = 2; seen.has(id); n++) id = `${cls.id}-${n}`;
        seen.add(id);
        out.push({ ...cls, id });
        if (out.length >= MAX_GENERIC_CLASSES) break;
    }
    return out;
}

/** The whole library: { typeId: [classes] }. */
export function normalizeGenericLibrary(raw) {
    const out = {};
    for (const [typeId, list] of Object.entries(obj(raw))) {
        const clean = normalizeGenericList(list);
        if (clean.length || (Array.isArray(list) && !list.length)) out[typeId] = clean;
    }
    return out;
}

/** Replaces the class with the same id, or adds it when there is none. Returns the new list. */
export function saveGenericClass(list, cls) {
    const clean = normalizeGenericList(list);
    const next = normalizeGenericClass(cls);
    const at = clean.findIndex(c => c.id === next.id);
    if (at >= 0) { clean[at] = next; return clean; }
    return addGenericClass(clean, next);
}

/** Adds a class as a new one, with an id of its own even when the name is taken. Returns the new list. */
export function addGenericClass(list, cls) {
    const clean = normalizeGenericList(list);
    const next = normalizeGenericClass({ ...cls, id: genericSlug(cls?.name) });
    let id = next.id;
    for (let n = 2; clean.some(c => c.id === id); n++) id = `${next.id}-${n}`;
    if (clean.length >= MAX_GENERIC_CLASSES) return clean;
    return [...clean, { ...next, id }];
}

export function removeGenericClass(list, id) {
    return normalizeGenericList(list).filter(c => c.id !== id);
}

/** A new class for a world type, starting from the world's defaults so every box has a number in it. */
export function blankGenericClass(type, name = 'New enemy') {
    const stats = {};
    for (const s of type?.stats || []) {
        if (s.defaultFrom || isMov(s)) continue;
        const d = Number(s.default ?? s.scale?.min);
        if (Number.isFinite(d)) stats[s.id] = d;
    }
    return normalizeGenericClass({ name, stats });
}

/** The combat sheet a class fights with, in the shape a character's sheet has (full health, no history). */
export function genericSheet(cls) {
    const c = normalizeGenericClass(cls);
    return {
        stats: { ...c.stats }, meta: { ...c.meta }, profs: structuredClone(c.profs), pools: {}, growth: {}, unknown: {},
        history: [], weapon: c.weapon ? { ...c.weapon } : null, status: null, abilities: [...c.abilities], xp: 0, level: null,
    };
}

/** The bosses of a world's own list that somebody's changed list does not have (by id or name). */
export function missingBosses(list, own) {
    const have = new Set(normalizeGenericList(list).flatMap(c => [c.id, c.name.toLowerCase()]));
    return normalizeGenericList(own).filter(c => c.boss && !have.has(c.id) && !have.has(c.name.toLowerCase()));
}

/** Whether a record or fighter id is a generic enemy. */
export function isGeneric(recordOrId) {
    if (typeof recordOrId === 'string') return recordOrId.startsWith(GENERIC_ID_PREFIX);
    return Boolean(recordOrId?.generic);
}

/** The picks, repaired against the classes there are: [{ classId, count }], counts 1..MAX_GENERIC_COUNT. */
export function tidyGenericPicks(picks, classes) {
    const ids = new Set((classes || []).map(c => c.id));
    const out = [];
    for (const p of Array.isArray(picks) ? picks : []) {
        if (!p || !ids.has(p.classId)) continue;
        const count = Math.max(1, Math.min(MAX_GENERIC_COUNT, Math.floor(Number(p.count)) || 1));
        out.push({ classId: p.classId, count });
    }
    return out;
}

/** How many enemies the picks make. */
export function genericCount(picks) {
    return (picks || []).reduce((n, p) => n + (Math.max(0, Math.floor(Number(p.count)) || 0)), 0);
}

/**
 * The picks as stand-in records, one per enemy, named so you can tell them apart: a class picked
 * once is its own name ("Adjuchas"), several are numbered ("Hollow 1", "Hollow 2", "Hollow 3").
 * The same class picked on two rows counts on from the first. A name already in the fight (a
 * character called Hollow) gets a letter after it. Ids are stable for the same picks.
 *
 * @param {{classId:string,count:number}[]} picks
 * @param {object[]} classes The world's classes.
 * @param {object} type The world type (for its dataKey).
 * @param {{ taken?: string[], limit?: number, imageOf?: (classId: string) => string }} [opts] imageOf: the class's
 *   portrait, so each enemy of a class fights with it.
 * @returns {object[]} Records: { id, name, generic: true, classId, className, note, imageUrl, combat }
 */
export function expandGenericPicks(picks, classes, type, opts = {}) {
    const byId = new Map((classes || []).map(c => [c.id, normalizeGenericClass(c)]));
    const tidy = tidyGenericPicks(picks, classes);
    const totals = new Map();
    for (const p of tidy) totals.set(p.classId, (totals.get(p.classId) || 0) + p.count);
    const taken = new Set((opts.taken || []).map(n => String(n).trim().toLowerCase()));
    const limit = Number(opts.limit) > 0 ? Math.floor(Number(opts.limit)) : Infinity;
    const seen = new Map();
    const out = [];
    const dataKey = type?.dataKey || type?.id || 'generic';
    for (const p of tidy) {
        const cls = byId.get(p.classId);
        for (let i = 0; i < p.count && out.length < limit; i++) {
            const n = (seen.get(cls.id) || 0) + 1;
            seen.set(cls.id, n);
            let name = totals.get(cls.id) > 1 ? `${cls.name} ${n}` : cls.name;
            if (taken.has(name.toLowerCase())) {
                let k = 0;
                const base = name;
                do { name = `${base} ${String.fromCharCode(66 + k)}`; k++; } while (taken.has(name.toLowerCase()) && k < 24);
            }
            taken.add(name.toLowerCase());
            out.push({
                id: `${GENERIC_ID_PREFIX}${cls.id}:${n}`,
                name,
                generic: true,
                classId: cls.id,
                className: cls.name,
                ...(cls.boss ? { boss: true } : {}),
                ...(cls.like ? { like: cls.like } : {}),
                note: cls.note,
                imageUrl: typeof opts.imageOf === 'function' ? String(opts.imageOf(cls.id) || '') : '',
                combat: { version: 2, types: { [dataKey]: genericSheet(cls) }, conditions: [], dead: false },
            });
        }
    }
    return out;
}

/** "3 Hollows and an Adjuchas" style summary of picks, for the setup screen. */
export function genericSummary(picks, classes) {
    const names = new Map((classes || []).map(c => [c.id, c.name]));
    const totals = new Map();
    for (const p of tidyGenericPicks(picks, classes)) totals.set(p.classId, (totals.get(p.classId) || 0) + p.count);
    const parts = [...totals].map(([id, n]) => `${n} ${names.get(id)}`);
    if (parts.length <= 1) return parts.join('');
    return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
