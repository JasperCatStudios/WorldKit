/**
 * Bodies that ordinary blows cannot kill (fork): a Titan, or anything else with one weak spot that friends have to open.
 *
 * A passive ability holds it, so a world without one plays exactly as before:
 *
 *   body: {
 *     cuts      how many cuts open the weak spot
 *     heal      how many of them close again on each of its own turns
 *     regen     the share of its health that comes back on each of its own turns
 *     cutBy     the proficiencies whose blows cut it; every other blow glances off
 *     hard      only a strong blow, or one made to pierce, cuts it (plate, crystal)
 *     weak      what the weak spot is called ("nape")
 *     share     { hit, strong, crit }: how much of its whole health a blow to the open weak spot takes
 *     slow      it does not strike back when it is attacked
 *   }
 *
 * and three effects on active abilities go with it:
 *
 *   effect.weak   the blow is aimed at the weak spot. With the spot closed only a perfect one gets through, at half its worth.
 *                 With effect.cut beside it, it opens that many cuts on the way in: what the very best do alone
 *   effect.cut    how many cuts this blow makes whatever it is made with (an arrow to the eye); with `pierce`, plate too
 *   effect.grab   the chance that whoever it hurts is seized: they lose their turn, and on its next turn it bites down for
 *                 effect.bite of their health. Any friend whose blow cuts it first sets them free
 *
 * Against another body everything is ordinary: two Titans simply hurt each other.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const num = (v) => Number(v) || 0;
const SHARE = Object.freeze({ hit: 0.6, strong: 1, crit: 1 });
/** Aiming at a weak spot that is still closed, and at one that lies open. */
export const CLOSED_HIT = -4;
export const OPEN_HIT = 2;

/** A body as a world file may write it, or null. */
export function normalizeBody(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const within = (v, lo, hi, or) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Number(v))) : or);
    const s = raw.share && typeof raw.share === 'object' ? raw.share : {};
    return {
        cuts: Math.round(within(raw.cuts, 1, 12, 2)), heal: Math.round(within(raw.heal, 0, 12, 1)), regen: within(raw.regen, 0, 1, 0),
        cutBy: (Array.isArray(raw.cutBy) ? raw.cutBy : []).map(String).slice(0, 12), hard: Boolean(raw.hard), slow: Boolean(raw.slow),
        weak: String(raw.weak || 'weak spot').slice(0, 40),
        share: Object.fromEntries(Object.keys(SHARE).map(k => [k, within(s[k], 0, 1, SHARE[k])])),
    };
}

/** The body somebody has, from the abilities they have right now, or null. */
export const bodyOf = (abilities) => (abilities || []).find(a => a?.kind === 'passive' && a.body)?.body || null;

export const isOpen = (fighter, body, action = null) => (fighter?.cuts || 0) + (action?.effect?.weak && (!body.hard || action.effect.pierce) ? num(action.effect.cut) : 0) >= body.cuts;

/** How many cuts a blow of this strength makes. */
export function cutsOf(body, action, band) {
    if (!(band === 'hit' || band === 'strong' || band === 'crit')) return 0;
    const own = num(action?.effect?.cut);
    if (!own && !body.cutBy.includes(action?.prof)) return 0;
    if (body.hard && band === 'hit' && !action?.effect?.pierce) return 0;
    return (own || 1) + (band === 'crit' ? 1 : 0);
}

/** The share of its health a blow to the weak spot takes. */
export const weakShare = (body, band, open) => (open ? num(body.share[band]) : band === 'crit' ? num(body.share.crit) / 2 : 0);

/** What aiming at the weak spot does to the roll. */
export const weakHit = (fighter, body, action) => (action?.effect?.weak ? (isOpen(fighter, body, action) ? OPEN_HIT : CLOSED_HIT) : 0);

/**
 * What a blow that landed does to a body: { damage, cut, opened, weak }. Changes the cuts, not the health.
 * @param {number} max the size of the pool the blow would come out of
 */
export function strikeBody(fighter, body, action, band, max) {
    const open = isOpen(fighter, body, action);
    if (action?.effect?.weak) {
        const share = weakShare(body, band, open);
        // It rears up: whoever wants another try has to open it again.
        const own = open ? 0 : Math.min(body.cuts - (fighter.cuts || 0), !body.hard || action.effect.pierce ? num(action.effect.cut) : 0);
        fighter.cuts = open && share > 0 ? 0 : (fighter.cuts || 0) + own;
        return { damage: share > 0 ? Math.max(1, Math.ceil(max * share)) : 0, cut: own, opened: false, weak: share > 0 ? 'struck' : 'closed' };
    }
    const cut = Math.min(body.cuts - (fighter.cuts || 0), cutsOf(body, action, band));
    if (cut > 0) fighter.cuts = (fighter.cuts || 0) + cut;
    return { damage: 0, cut: Math.max(0, cut), opened: !open && isOpen(fighter, body), weak: '' };
}

/** What a blow is worth to somebody choosing one, in health of `max`: a cut is worth more the nearer it is to opening. */
export function worthOf(fighter, body, action, odds, max) {
    const open = isOpen(fighter, body, action);
    const bands = ['hit', 'strong', 'crit'];
    if (action?.effect?.weak) return bands.reduce((n, b) => n + (odds[b] || 0) * weakShare(body, b, open), 0) * max;
    const p = bands.reduce((n, b) => n + (odds[b] || 0) * Math.min(2, cutsOf(body, action, b)), 0);
    if (!p) return 0;
    // Somebody is in its hand: any cut at all gets them out.
    const free = fighter.holding ? 0.5 * Math.min(1, p) : 0;
    return (free + (open ? 0.02 : 0.12 + 0.2 * ((fighter.cuts || 0) + 1) / body.cuts) * Math.min(1.5, p)) * max;
}
