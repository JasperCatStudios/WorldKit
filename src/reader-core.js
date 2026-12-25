/**
 * What the readers of a reply share (Vitals, Inventory, Internal States), fork: whose name the model meant, and how
 * long its answer may be. Pure: no DOM, no SillyTavern imports, so node can test it.
 */

const fold = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The name WorldKit keeps someone under, for the name a model wrote: "Renji Abarai" for the profile "Renji", or the other
 * way round. An exact name always wins, then a profile's own aliases, then a name that begins with the other one, whole
 * words only, and only when a single person fits. Anyone else keeps the name that was written.
 *
 * @param {string} written
 * @param {{ names?: string[], roster?: { idOf: Function, nameOf: Function }|null }} ctx names: the player, tracked people, profiles.
 */
export function keptName(written, { names = [], roster = null } = {}) {
    const n = fold(written);
    if (!n) return '';
    const list = [...new Map(names.filter(Boolean).map(x => [fold(x), String(x).trim()])).entries()];
    const exact = list.find(([k]) => k === n);
    if (exact) return exact[1];
    const id = roster?.idOf?.(written);
    if (id) return roster.nameOf(id) || String(written).trim();
    const near = list.filter(([k]) => n.startsWith(`${k} `) || k.startsWith(`${n} `));
    return near.length === 1 ? near[0][1] : String(written).trim();
}

/** An update with everyone under the name WorldKit keeps them by. */
export function withKeptNames(update, ctx) {
    return { ...update, people: (update?.people || []).map(p => ({ ...p, name: keptName(p?.name, ctx) })) };
}

/** Room for an answer about this many people: the setting is enough for six, each one more gets `each` tokens. */
export function readerBudget(maxTokens, people, each = 60) {
    return Number(maxTokens) + each * Math.max(0, Number(people || 0) - 6);
}

/**
 * Room for Internal States. Each update writes the whole block again, so an answer shorter than the block there is can
 * never be finished: at least that length (about 3 characters a token with its tags) and a quarter more, up to 16000.
 */
export function statesBudget(maxTokens, previousHtml) {
    const needed = Math.ceil(String(previousHtml ?? '').length / 3 * 1.25);
    return Math.max(Number(maxTokens) || 0, Math.min(16000, needed));
}
