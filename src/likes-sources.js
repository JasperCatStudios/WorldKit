import { databaseItems, itemDatabase, saveItemDatabase } from './inventory.js';
import { freeItemId, normalizeDbItem, saveDbItem } from './item-database.js';
import { itemNamed } from './likes-pick-core.js';
import { debugLog } from './constants.js';

/**
 * What the Likes tab picks from, as it is right now (fork): the open world's Item Database and activities. Read each time a list
 * opens, so a new world, a new item or a renamed activity is there without anything being drawn again.
 */

/** { items, dishes, activities, teaCategory }; see likes-pick-core.js. A part that cannot be read is empty. */
export function likeSources() {
    let items = [];
    try { items = databaseItems(); } catch (err) { debugLog('Likes: the Item Database could not be read', err); }
    let kit = null;
    // Activities is a module of its own: with it not loaded there are no activities to pick.
    try { kit = window.WorldkitActivities?.tastes?.() || null; } catch (err) { debugLog('Likes: the activities could not be read', err); }
    return { items, dishes: kit?.dishes || [], activities: kit?.activities || [], teaCategory: kit?.teaCategory || '' };
}

/**
 * Adds one item to the Item Database, or finds the one that already has that name.
 * @param {{ name: string, category: string, desc?: string }} raw
 * @returns {object|null} the item as saved, or null when it has no name
 */
export function addItemToDatabase(raw) {
    const have = databaseItems();
    const known = itemNamed(have, raw?.name);
    if (known) return known;
    const made = normalizeDbItem({ ...raw, id: freeItemId(have, raw?.name) });
    if (!made) return null;
    const db = itemDatabase();
    Object.assign(db, saveDbItem(db, made));
    saveItemDatabase();
    return made;
}
