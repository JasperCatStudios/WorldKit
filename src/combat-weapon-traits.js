/**
 * What a weapon does beyond its numbers, read from the words written about it (fork): "Deals bonus damage to armored
 * units", "Works as magic damage", "strikes twice consecutively". A weapon somebody wrote themselves works the same way.
 *
 *   vs      whom it is made against: 'armored', 'mounted', 'flying', 'dragon', 'monster', 'all'
 *   magic   its blows are magic: the wielder's magic against the other's resistance
 *   twice   it strikes twice when its wielder attacks
 *
 * What `vs` is worth is the world's business (its advantage rules, tags "vs_armored" and so on). Pure.
 */

const WHOM = [
    ['armored', /armou?r/i], ['mounted', /caval|mounted|horse|rider/i], ['flying', /fl(y|ier|yer)|pegas|wyvern/i],
    ['dragon', /dragon|wyrm/i], ['monster', /monster|beast|demon/i], ['all', /\ball\b/i],
];
/** Known by name alone, in every game that has them. */
const BY_NAME = [
    [/^(armou?r ?slayer|hammer|heavy spear|mace|armou?r ?smasher)\+?$/i, ['armored']], [/^(horse ?slayer|ridersbane|zanbato)\+?$/i, ['mounted']],
    [/^rapier\+?$/i, ['armored', 'mounted']], [/^(wyrm|dragon) ?slayer\+?$/i, ['dragon']],
];
const AGAINST = /\b(?:bonus damage|extra damage|effective(?: damage)?|strong)\s+(?:to|against|versus|vs\.?)\s+([^.;:]+)/gi;

/** Whom these words say something is made against. */
export function madeAgainst(text) {
    const out = new Set();
    for (const [, whom] of String(text || '').matchAll(AGAINST)) for (const [id, re] of WHOM) if (re.test(whom)) out.add(id);
    return [...out];
}

/** The part of a description that is about the weapon itself, not about an art or a crest it comes with. */
const ownWords = (desc) => String(desc || '').split(/\bCombat art\b[^.:]*:|\bGrants\b/i)[0];

/** @param {{ name?: string, desc?: string }} weapon */
export function weaponTraits(weapon) {
    const words = ownWords(weapon?.desc);
    const vs = new Set(madeAgainst(words));
    for (const [re, whom] of BY_NAME) if (re.test(String(weapon?.name || '').trim())) for (const w of whom) vs.add(w);
    return {
        vs: [...vs],
        magic: /\b(works as|deals|does|counts as) magic(al)? damage\b/i.test(words),
        twice: /\b(strikes?|hits?|attacks?) twice\b/i.test(words),
    };
}
