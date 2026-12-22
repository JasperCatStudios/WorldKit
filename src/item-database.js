/**
 * The Item Database (fork): named items anyone can be given from the Inventory, the way the Armoury
 * holds named weapons. Only a small example set is built in; big lists (such as the Fire Emblem: Three
 * Houses items) come from the Content Kit and are imported into your own items, which are kept in the
 * settings and can be added or deleted. Presets are named bundles of items (and money) that a slash
 * command or a button hands to a character in one go.
 *
 * Pure, so it is tested without SillyTavern. Nothing here touches a chat; inventory.js does that.
 */

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const whole = (v, lo, hi) => (Number.isFinite(Number(v)) && String(v ?? '').trim() !== '' ? clamp(Math.round(Number(v)), lo, hi) : null);
const line = (v, max) => String(v ?? '').replace(/[|<>\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const slug = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/** One database item with every field in range. Returns null when it has no name. */
export function normalizeDbItem(raw) {
    const name = line(raw?.name, 60);
    if (!name) return null;
    const item = { id: line(raw?.id, 60) || `my_${slug(name) || 'item'}`, name, category: line(raw?.category, 24) || 'Item' };
    const price = whole(raw?.price, 0, 99999999); if (price !== null) item.price = price;
    const sell = whole(raw?.sell, 0, 99999999); if (sell !== null) item.sell = sell;
    const uses = whole(raw?.uses, 1, 9999); if (uses !== null) item.uses = uses;
    const grade = whole(raw?.grade, 0, 9); if (grade !== null) item.grade = grade;
    const stats = line(raw?.stats, 80); if (stats) item.stats = stats;
    const owner = line(raw?.owner, 40); if (owner) item.owner = owner;
    // Locked: only ever handed out by an activity (a certification exam), never given or taken by hand.
    if (raw?.locked === true) item.locked = true;
    // Illegal: contraband in the story. A label the narrative sees; nothing in the code stops anyone holding it.
    if (raw?.illegal === true) item.illegal = true;
    item.desc = line(raw?.desc, 400);
    return item;
}

/** True when the item may only be awarded by an activity, never given or taken by hand. */
export const isLockedItem = (item) => item?.locked === true;

/** The database item with this name (case-insensitive, exact), or null. */
export function dbItemNamed(items, name) {
    const want = String(name ?? '').trim().toLowerCase();
    return want ? (items || []).find(i => String(i.name).toLowerCase() === want) || null : null;
}

/** One preset: a name, an optional gold amount, and items by id or by name. */
export function normalizePreset(raw) {
    const name = line(raw?.name, 40);
    if (!name) return null;
    const items = [];
    for (const entry of Array.isArray(raw?.items) ? raw.items : []) {
        const ref = line(entry?.ref ?? entry?.name, 60);
        if (!ref) continue;
        items.push({ ref, qty: whole(entry?.qty, 1, 999999) ?? 1 });
    }
    return { id: line(raw?.id, 60) || `preset_${slug(name) || 'new'}`, name, desc: line(raw?.desc, 200), gold: whole(raw?.gold, 0, 999999999) ?? 0, items };
}

/** The saved database block with only well-formed items and presets, ids made unique. */
export function normalizeItemDatabase(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const unique = (list, pick) => {
        const seen = new Set();
        const out = [];
        for (const entry of list) {
            const n = pick(entry);
            if (!n) continue;
            let id = n.id;
            for (let k = 2; seen.has(id); k++) id = `${n.id}_${k}`;
            seen.add(id);
            out.push({ ...n, id });
        }
        return out;
    };
    return {
        items: unique(Array.isArray(r.items) ? r.items : [], normalizeDbItem),
        presets: unique(Array.isArray(r.presets) ? r.presets : [], normalizePreset),
    };
}

/** A light example set that ships with the extension. It cannot be deleted; add your own, or import a list from the Content Kit. */
export const EXAMPLE_ITEMS = Object.freeze([
    { id: 'ex_healing_potion', name: 'Healing Potion', category: 'Potion', price: 50, sell: 15, uses: 1, desc: 'A red draught that closes small wounds.' },
    { id: 'ex_antidote', name: 'Antidote', category: 'Potion', price: 30, sell: 10, uses: 1, desc: 'Clears most common poisons.' },
    { id: 'ex_torch', name: 'Torch', category: 'Tool', price: 2, sell: 1, desc: 'Burns for a few hours.' },
    { id: 'ex_rope', name: 'Rope', category: 'Tool', price: 8, sell: 3, desc: 'Fifty feet of hemp rope.' },
    { id: 'ex_lockpick', name: 'Lockpick', category: 'Tool', price: 12, sell: 4, desc: 'A thin steel pick. Breaks if forced.' },
    { id: 'ex_waterskin', name: 'Waterskin', category: 'Supplies', price: 3, sell: 1, desc: 'Holds a day of water.' },
    { id: 'ex_bread', name: 'Bread Loaf', category: 'Food', price: 1, sell: 0, desc: 'Plain and filling.' },
    { id: 'ex_iron_key', name: 'Iron Key', category: 'Key', desc: 'Opens something nearby.' },
    { id: 'ex_silver_ring', name: 'Silver Ring', category: 'Trinket', price: 40, sell: 20, desc: 'A plain band with a worn inscription.' },
    { id: 'ex_old_map', name: 'Old Map', category: 'Trinket', desc: 'Faded, with one place circled in ink.' },
]);

/** Example presets that ship with the extension: bundles of the example items. They cannot be deleted. */
export const BUILTIN_PRESETS = Object.freeze([
    { id: 'preset_travellers_pack', name: 'Traveller\'s Pack', desc: 'The basics for a journey.', gold: 20,
        items: [{ ref: 'Bread Loaf', qty: 2 }, { ref: 'Waterskin', qty: 1 }, { ref: 'Torch', qty: 2 }, { ref: 'Rope', qty: 1 }] },
    { id: 'preset_healers_satchel', name: 'Healer\'s Satchel', desc: 'Remedies for the road.', gold: 0,
        items: [{ ref: 'Healing Potion', qty: 3 }, { ref: 'Antidote', qty: 2 }] },
    { id: 'preset_thief_tools', name: 'Thief\'s Tools', desc: 'For doors that are not yours.', gold: 5,
        items: [{ ref: 'Lockpick', qty: 3 }, { ref: 'Rope', qty: 1 }, { ref: 'Torch', qty: 1 }] },
]);

/** The example items first, then yours; an item of yours with an example's id replaces it. */
export function allDbItems(database) {
    const own = normalizeItemDatabase(database).items;
    const ownIds = new Set(own.map(i => i.id));
    return [...EXAMPLE_ITEMS.filter(i => !ownIds.has(i.id)).map(i => ({ ...normalizeDbItem(i), builtIn: true })), ...own.map(i => ({ ...i, builtIn: false }))];
}

/**
 * Reads an imported file ({ items, presets }) and adds it to the saved database. An item or preset with an id
 * already there is replaced in place, so importing twice never makes a copy.
 *
 * @returns {{ database: { items: object[], presets: object[] }, added: number, replaced: number }}
 */
export function mergeItemFile(database, file) {
    const have = normalizeItemDatabase(database);
    const incoming = normalizeItemDatabase(file);
    let added = 0;
    let replaced = 0;
    const merge = (list, news) => {
        const out = list.slice();
        for (const n of news) {
            const at = out.findIndex(x => x.id === n.id);
            if (at >= 0) { out[at] = n; replaced++; } else { out.push(n); added++; }
        }
        return out;
    };
    return { database: { items: merge(have.items, incoming.items), presets: merge(have.presets, incoming.presets) }, added, replaced };
}

/** Built-in presets first, then yours. */
export function allPresets(database) {
    const own = normalizeItemDatabase(database).presets;
    const ownIds = new Set(own.map(p => p.id));
    return [...BUILTIN_PRESETS.filter(p => !ownIds.has(p.id)).map(p => ({ ...normalizePreset(p), builtIn: true })), ...own.map(p => ({ ...p, builtIn: false }))];
}

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** The item a typed id or name means: an exact id or name, else the only item whose name contains it. Null when unsure. */
export function findDbItem(items, typed) {
    const want = String(typed ?? '').trim().toLowerCase();
    if (!want) return null;
    const exact = items.find(i => same(i.id, want) || same(i.name, want));
    if (exact) return exact;
    const near = items.filter(i => i.name.toLowerCase().includes(want));
    return near.length === 1 ? near[0] : null;
}

/** The preset a typed id or name means, with the same rule. */
export function findPreset(presets, typed) {
    const want = String(typed ?? '').trim().toLowerCase();
    if (!want) return null;
    const exact = presets.find(p => same(p.id, want) || same(p.name, want));
    if (exact) return exact;
    const near = presets.filter(p => p.name.toLowerCase().includes(want));
    return near.length === 1 ? near[0] : null;
}

/** The inventory item (name, qty, kind, note) a database item becomes. The note carries its stats and description. */
export function toInventoryItem(dbItem, qty = 1) {
    const bits = [];
    if (dbItem.illegal) bits.push('Illegal');
    if (dbItem.stats) bits.push(dbItem.stats);
    if (dbItem.desc) bits.push(dbItem.desc);
    return { name: dbItem.name, qty, kind: dbItem.category || '', note: line(bits.join('. '), 120) };
}

/**
 * What handing out a preset means: the items (looked up in the database, else just the name) and the gold.
 *
 * @returns {{ items: { name: string, qty: number, kind: string, note: string }[], gold: number }}
 */
export function resolvePreset(preset, dbItems) {
    const items = (preset?.items || []).map((entry) => {
        const found = findDbItem(dbItems, entry.ref);
        return found ? toInventoryItem(found, entry.qty) : { name: line(entry.ref, 60), qty: entry.qty, kind: '', note: '' };
    }).filter(item => !isLockedItem(dbItemNamed(dbItems, item.name))); // a preset never hands out a locked item
    return { items, gold: Number(preset?.gold) || 0 };
}

export { slug as itemSlug };

/**
 * Saves one item into the database: replaces the item with the same id (yours, or your edit of a built-in, which then
 * takes the built-in's place), or adds it. Returns the new database; never edits the one given.
 */
export function saveDbItem(database, raw) {
    const have = normalizeItemDatabase(database);
    const item = normalizeDbItem(raw);
    if (!item) return have;
    const at = have.items.findIndex(i => i.id === item.id);
    const items = have.items.slice();
    if (at >= 0) items[at] = item; else items.push(item);
    return { ...have, items };
}

/** Takes your item (or your edit of a built-in, which brings the built-in back) out of the database. */
export function removeDbItem(database, id) {
    const have = normalizeItemDatabase(database);
    return { ...have, items: have.items.filter(i => i.id !== id) };
}

/** The same for presets. */
export function savePreset(database, raw) {
    const have = normalizeItemDatabase(database);
    const preset = normalizePreset(raw);
    if (!preset) return have;
    const at = have.presets.findIndex(p => p.id === preset.id);
    const presets = have.presets.slice();
    if (at >= 0) presets[at] = preset; else presets.push(preset);
    return { ...have, presets };
}

export function removePreset(database, id) {
    const have = normalizeItemDatabase(database);
    return { ...have, presets: have.presets.filter(p => p.id !== id) };
}

/** Whether an item or preset of yours stands in for a built-in one (so deleting it brings the built-in back). */
export const editsBuiltIn = (id) => EXAMPLE_ITEMS.some(i => i.id === id) || BUILTIN_PRESETS.some(p => p.id === id);

/** An id for a new item of yours that is not taken. */
export function freeItemId(items, name) {
    const taken = new Set((items || []).map(i => i.id));
    const base = `my_${slug(name) || 'item'}`;
    let id = base;
    for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
    return id;
}

/** An id for a new preset that no preset (yours or built in) has, so adding one never replaces another. */
export function freePresetId(presets, name) {
    const taken = new Set((presets || []).map(p => p.id));
    const base = `preset_${slug(name) || 'new'}`;
    let id = base;
    for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
    return id;
}

/** Items matching a search (name, category, description, stats) and a category ('' for all), sorted by category then name. */
export function filterDbItems(items, { search = '', category = '' } = {}) {
    const want = String(search).trim().toLowerCase();
    return (items || [])
        .filter(i => !category || i.category === category)
        .filter(i => !want || [i.name, i.category, i.desc, i.stats, i.owner].some(v => String(v ?? '').toLowerCase().includes(want)))
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** The categories in use, with how many items each has, sorted by name. */
export function itemCategories(items) {
    const counts = new Map();
    for (const i of items || []) counts.set(i.category, (counts.get(i.category) || 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }));
}
