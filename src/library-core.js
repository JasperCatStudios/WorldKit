/**
 * The Library's plain half (fork): finding something in every list of a world at once, and who has a thing. Data in and out, no screen.
 */

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Every typed word has to be somewhere in the name or the words under it. A name that starts with what was typed comes first, then a name
 * that holds it, then the rest.
 * @param {{ kind: string, id: string, name: string, words?: string }[]} entries
 */
export function searchLibrary(entries, query) {
    const q = fold(query).trim();
    if (!q) return [];
    const words = q.split(/\s+/);
    const score = (e) => {
        const name = fold(e.name);
        if (name.startsWith(q)) return 0;
        if (name.includes(q)) return 1;
        const all = `${name} ${fold(e.words)}`;
        return words.every(w => all.includes(w)) ? 2 : -1;
    };
    return entries.map(e => [score(e), e]).filter(([s]) => s >= 0)
        .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(([, e]) => e);
}

const same = (a, b) => fold(a).trim() === fold(b).trim();

/** Whether a sheet has a technique. */
export const hasAbility = (sheet, id) => Boolean(sheet?.abilities?.includes(id));

/** The weapon of this name a sheet carries, or null. A given weapon is a copy, so the name is what the two share. */
export const carriedWeapon = (sheet, name) => sheet?.gear?.items?.find(i => !i.tool && same(i.name, name)) || null;

/** Who in a chat's inventories carries an item: [{ name, qty }]. */
export const carriersOf = (people, itemName) => (people || []).flatMap((p) => {
    const item = (p.items || []).find(i => same(i.name, itemName));
    return item ? [{ name: p.name, qty: item.qty || 1 }] : [];
});
