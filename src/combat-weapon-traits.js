/**
 * What a weapon does beyond its numbers, read from the words written about it (fork): "Deals bonus damage to armored
 * units", "Works as magic damage", "strikes twice consecutively". A weapon somebody wrote themselves works the same way.
 *
 *   vs      whom it is made against: 'armored', 'mounted', 'flying', 'dragon', 'monster', 'all'
 *   magic   its blows are magic: the wielder's magic against the other's resistance
 *   twice   it strikes twice when its wielder attacks
 *   poison  a blow with it that hurts leaves poison behind
 *   drain   the share of the damage it does that its wielder gets back as health
 *   recoil  { share, crestless } what an attack with it costs its wielder, as a share of their health. crestless: only
 *           somebody without a crest pays it
 *   mend    { share, crest, crestShare } the health it gives back as its wielder's turn comes, and what it gives to
 *           somebody with the crest it is tied to
 *
 * "10 damage" is read as a tenth of their health, as health is a share here. Then all of these count for less than
 * written (PACE): a fight here lasts many more turns than in the games, and at full strength a healing relic won every
 * one of them while a Devil Axe was worse than an iron one.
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

/** What a price, healing and draining are worth here beside what is written on the weapon. */
export const PACE = Object.freeze({ recoil: 0.3, mend: 0.2, drain: 0.3 });

const RECOIL = /\bdeals? (\d+)(?:%| damage)[^.;]*?\bto (the user|its user|its wielder|the wielder|them) after (combat|each attack|every attack|attacking)\b/i;
const MEND = /\b(?:restores?|recovers?|heals?) (\d+(?:\.\d+)?)% ?([^.;]*(?:\.\d+[^.;]*)*)\bat the start of\b/i;
const share = (n, pace) => Math.round(Math.min(50, Math.max(0, Number(n) || 0)) * pace * 10) / 1000;

/** What it costs its wielder to attack with it, or null. */
function recoilOf(words) {
    const m = words.match(RECOIL);
    if (!m || !share(m[1], PACE.recoil)) return null;
    const before = words.slice(0, m.index).split('.').pop();
    return { share: share(m[1], PACE.recoil), crestless: /\b(does not have|without|has no) a crest\b/i.test(before + m[0]) };
}

/** What it gives back as its wielder's turn comes, or null. The relics name a crest, and give more to who has it. */
function mendOf(words) {
    const m = words.match(MEND);
    if (!m) return null;
    const crest = m[2].match(/no Crest of ([\p{L} ]+?)\)/iu)?.[1] || '';
    const minor = m[2].match(/(\d+)% \(Minor Crest/i)?.[1];
    return { share: share(m[1], PACE.mend), ...(crest ? { crest, crestShare: share(minor ?? m[1], PACE.mend) } : {}) };
}

/** @param {{ name?: string, desc?: string }} weapon */
export function weaponTraits(weapon) {
    const words = ownWords(weapon?.desc);
    // What a relic does to somebody without a crest is written after the art it grants.
    const recoil = recoilOf(String(weapon?.desc || ''));
    const mend = mendOf(words);
    const vs = new Set(madeAgainst(words));
    for (const [re, whom] of BY_NAME) if (re.test(String(weapon?.name || '').trim())) for (const w of whom) vs.add(w);
    return {
        vs: [...vs],
        magic: /\b(works as|deals|does|counts as) magic(al)? damage\b/i.test(words),
        twice: /\b(strikes?|hits?|attacks?) twice\b/i.test(words),
        poison: /\b(inflicts? poison|poisons (the |its |their |a )?(foe|enemy|target|victim|whoever|anyone|anybody))/i.test(words),
        drain: /\(damage dealt \/ 2\)|\bhalf (of )?the damage (dealt|it does|done)\b/i.test(words) ? share(50, PACE.drain) : 0,
        ...(recoil ? { recoil } : {}),
        ...(mend ? { mend } : {}),
    };
}
