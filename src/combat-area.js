/**
 * Attacks that catch more than the one they are aimed at (fork).
 *
 * effect.area on an active ability names a shape. The one aimed at takes the whole blow, exactly as without it. Then
 * every other foe the shape catches takes a lesser one of their own: rolled against their own defense, and weaker by
 * the shape's share. Friends are never caught. What else the blow does (binding, draining, seizing, a second swing)
 * stays between the two it was aimed between, and nobody at the edge of a blast strikes back for it.
 *
 *   burst    the four tiles around the one aimed at
 *   blast    everything within two tiles of the one aimed at
 *   line     everybody on the straight line through the one aimed at, as far as the attack reaches
 *   around   everybody the attack reaches from where its user stands
 *
 * Without a map there are no tiles, so each shape says how many more it catches at most (`others`).
 *
 * Pure: no DOM, no SillyTavern imports.
 */
export const AREA_SHAPES = Object.freeze({
    burst: Object.freeze({ label: 'Burst', share: 0.4, others: 1, where: 'foes beside the one you aim at' }),
    blast: Object.freeze({ label: 'Blast', share: 0.4, others: 2, where: 'foes within two tiles of the one you aim at' }),
    line: Object.freeze({ label: 'Line', share: 0.4, others: 1, where: 'foes in line with the one you aim at' }),
    around: Object.freeze({ label: 'All around', share: 0.4, others: 2, where: 'every foe within its reach' }),
});

export const areaId = (action) => (Object.hasOwn(AREA_SHAPES, action?.effect?.area ?? '') && !action.self ? action.effect.area : '');
export const areaOf = (action) => AREA_SHAPES[areaId(action)] || null;

/** What the area does, in a sentence: on the map by tiles, elsewhere by number. */
export function areaText(action, onMap = false) {
    const a = areaOf(action);
    if (!a) return '';
    const whom = onMap ? a.where : a.others === 1 ? 'one more foe' : `up to ${a.others} more foes`;
    return `${a.label}: also catches ${whom}, at ${Math.round(a.share * 100)}% strength.`;
}

const far = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Whether a tile is in the area of an attack made from one tile at another. The two tiles themselves are for the caller.
 * @param {[number, number]} range how near and how far the attack reaches
 */
export function inArea(shape, from, at, tile, range) {
    if (shape === 'burst') return far(at, tile) <= 1;
    if (shape === 'blast') return far(at, tile) <= 2;
    if (shape === 'around') return far(from, tile) >= range[0] && far(from, tile) <= range[1];
    if (shape !== 'line') return false;
    // The line runs from the middle of one tile through the middle of the other, and catches a tile it passes well inside.
    const [dx, dy] = [at.x - from.x, at.y - from.y];
    const [tx, ty] = [tile.x - from.x, tile.y - from.y];
    const long = Math.hypot(dx, dy);
    if (!long || tx * dx + ty * dy <= 0) return false;
    return far(from, tile) <= Math.max(range[1], far(from, at)) && Math.abs(tx * dy - ty * dx) / long < 0.5;
}

/**
 * The blow the others take: the same roll and power, without what belongs to the one aimed at. A blow that cuts a giant
 * open still nicks the giants beside it, once.
 */
export function splashAction(action) {
    const { dmgMult, missingBonus, ignoreDef, cut, pierce } = action.effect || {};
    return { ...action, effect: { ...(dmgMult ? { dmgMult } : {}), ...(missingBonus ? { missingBonus } : {}), ...(ignoreDef ? { ignoreDef } : {}), ...(cut > 0 ? { cut: 1, ...(pierce ? { pierce } : {}) } : {}) } };
}
