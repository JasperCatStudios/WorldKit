import { abilityChance } from './combat-math.js';
import { madeAgainst } from './combat-weapon-traits.js';
import { AREA_SHAPES } from './combat-area.js';
import { MOVES, isMove } from './combat-moves.js';

/**
 * Abilities (fork): the things a character can do beyond the plain actions of a world type.
 *
 * A world type lists them under type.abilities. Each has a kind:
 *
 *   passive    never chosen. It may fire by chance when its trigger comes up:
 *                trigger 'attack'    the owner strikes      effect.dmgMult multiplies the blow
 *                trigger 'defend'    the owner is struck    effect.block is the share negated,
 *                                                           effect.heal the share of health regained
 *                trigger 'turnStart' the owner's turn opens effect.heal
 *   active     chosen on the owner's turn, pays its cost, and strikes like an action:
 *                prof, power, and optionally effect.dmgMult
 *   defensive  chosen on the owner's turn, aimed at themselves:
 *                effect.block braces against the next blow, effect.heal restores health
 *
 *   support    chosen on the owner's turn, for a friend next to them:
 *                effect.buff raises their stats for a turn, { str: 12, mov: 1 }; effect.again lets them act again
 *
 *   effect.ignoreDef  on an active or an attack passive: this share of the other's defence does not count
 *   proc: true        on an attack passive: a special of the Luna and Sol sort. One blow carries at most one of them: they are
 *                     rolled before it, in the type's order, and the first that fires is the one
 *
 *   effect.store    on a ward or a defend passive: this share of what it turns aside is kept. What is kept weighs its
 *                   owner down (fewer steps, easier to hit) until a blow lets it go again
 *   effect.payout   on an active: the blow carries what was kept, this many times over, and the weight is gone
 *   effect.bind     on an active: the chance that whoever it hurts is bound: they lose their next turn, and get one of their own before they can be bound again
 *
 *   effect.area     on an active: whoever stands near the one it is aimed at is caught as well: 'burst', 'blast', 'line' or
 *                   'around' (combat-area.js)
 *
 *   body            on a passive: ordinary blows only cut it, and a weak spot has to be opened (combat-body.js). effect.weak,
 *                   effect.cut, effect.pierce and effect.grab on an active go with it
 *
 * type.shared (optional): what everybody trained in something knows without picking it, see sharedAbilities.
 *
 * classes (optional): classes that have it without it being picked (a Dancer dances).
 *
 * needs (optional, any kind): what a held weapon must be for the ability to work, by name, kind, tier
 * ladder and tier (see holdsFor in combat-gear.js). One that names a weapon comes with that weapon.
 *
 * chance is a formula over the owner's roles, 0 to 100 (for example a role over four, plus five).
 * It is read through the same formula engine as everything else, so no stat is named here.
 *
 * Healing never happens in a spar: the engine drops it whatever the type says.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** Most abilities one character can have equipped. */
export const MAX_ABILITIES = 5;

export const ABILITY_KINDS = Object.freeze(['passive', 'active', 'defensive', 'support']);
export const ABILITY_TRIGGERS = Object.freeze(['attack', 'defend', 'turnStart']);

const num = (v) => Number(v) || 0;

export function abilityList(type) {
    return Array.isArray(type?.abilities) ? type.abilities : [];
}

/** The abilities a character holds, as type entries, in the type's order. Unknown ids are dropped. */
export function resolveAbilities(type, ids) {
    const have = new Set(Array.isArray(ids) ? ids.map(String) : []);
    return abilityList(type).filter(a => have.has(a.id)).slice(0, MAX_ABILITIES);
}

/** Whether an ability does any healing. */
export const heals = (a) => num(a?.effect?.heal) > 0;

/** How much of its health the owner has lost, 0 (untouched) to 1 (nothing left). */
export function missingShare(view) {
    const h = view?.pools?.health;
    return h && h.max > 0 ? Math.max(0, Math.min(1, 1 - h.cur / h.max)) : 0;
}

/**
 * The multiplier an effect puts on a blow: its own, grown by how hurt the owner is
 * (missingBonus 1 means a blow is doubled by the time the owner has nothing left).
 */
export function blowMult(effect, view) {
    return (num(effect?.dmgMult) || 1) * (1 + num(effect?.missingBonus) * missingShare(view));
}

/**
 * Passives for one trigger. Those that only give health back are left out of a spar. One with whenBelow only
 * counts while the owner's health is under that share (0.5: below half).
 */
export function passivesFor(abilities, trigger, mode, view) {
    return (abilities || []).filter(a => a.kind === 'passive' && a.trigger === trigger
        && !(mode === 'spar' && (heals(a) || num(a.effect?.drain) > 0) && !['block', 'dmgMult', 'counter', 'missingBonus', 'ignoreDef'].some(k => num(a.effect?.[k])))
        && (!num(a.whenBelow) || !view || (1 - missingShare(view)) < num(a.whenBelow)));
}

/**
 * Forms (fork): states a fighter enters during a fight that change which abilities they have.
 * `needs` covers what a held weapon allows, which is fixed when the fight starts; a form is entered
 * by an action mid-fight (a Resurrección, a mask, a union), so it needs its own rule.
 *
 *   form: { id, label, swap }   on a defensive ability: using it puts its user in that form
 *   turns: { id, label, weapon: { name, kind }, stats, health }   (health: the form has a full bar of its own)   on a passive: once a fight, free, its owner turns into this until the end
 *   needs: { form: id }         an ability only usable while in that form
 *   swap: true                  while in the form, every ability that does not need it is put away
 *                               (passives too); without swap the form only adds its own
 *
 * A fighter in no form has every ability that needs no form, which with no form data anywhere is
 * all of them, so worlds without forms are untouched.
 *
 * @param {object[]} abilities the fighter's abilities, as gated at the start of the fight
 * @param {{ id: string, swap?: boolean }|null} form the form they are in, or null
 */
export function formAbilities(abilities, form) {
    const list = Array.isArray(abilities) ? abilities : [];
    if (!list.some(a => a?.needs?.form || a?.form)) return list;
    if (!form?.id) return list.filter(a => !a?.needs?.form);
    return list.filter((a) => {
        if (a?.form?.id === form.id) return false; // already in it
        if (a?.needs?.form) return a.needs.form === form.id;
        return !form.swap;
    });
}

/** The abilities offered as turn choices, shaped like actions. No healing in a spar. */
export function abilityActions(abilities, mode) {
    const out = [];
    for (const a of abilities || []) {
        if (a.kind === 'passive' || a.kind === 'support') continue;
        if (a.kind === 'defensive') {
            if (mode === 'spar' && heals(a)) continue;
            out.push({
                key: `ability:${a.id}`, label: a.label, ability: true, self: true, cost: a.cost, effect: a.effect || {}, desc: a.desc,
                ...(a.form?.id ? { form: { id: String(a.form.id), label: String(a.form.label || a.label), swap: Boolean(a.form.swap) } } : {}),
            });
        } else {
            out.push({
                key: `ability:${a.id}`, label: a.label, ability: true, prof: a.prof, power: num(a.power),
                channel: a.channel, cost: a.cost, effect: a.effect || {}, desc: a.desc,
                ...(Array.isArray(a.range) ? { range: a.range } : {}),
                ...(madeAgainst(a.desc).length ? { vs: madeAgainst(a.desc) } : {}),
                // An elemental spell's own element, for a world with an elemental wheel (combat-elements.js).
                ...(a.element ? { element: a.element } : {}),
            });
        }
    }
    return out;
}

/**
 * Whether an ability can close somebody else's wounds: healing done for a friend (kind support), or a healing art that also
 * works on its caster (kind defensive, in a category of healing). A crest or a body that mends itself is not one.
 */
export const mendsOthers = (a) => heals(a) && (a.kind === 'support' || (a.kind === 'defensive' && !a.form && /heal|medic|recover/i.test(a.category || '')));

/** What can be done for a friend, shaped like actions. They take the turn, and go to somebody on the same side. */
export function supportActions(abilities) {
    return (abilities || []).filter(a => a.kind === 'support' || mendsOthers(a)).map(a => (a.kind === 'support' ? {
        key: `ability:${a.id}`, label: a.label, ability: true, support: true, cost: a.cost, effect: a.effect || {}, desc: a.desc,
        ...(Array.isArray(a.range) ? { range: a.range } : {}),
    } : {
        // The same art, on somebody else: `mend:` keeps it apart from casting it on oneself.
        key: `mend:${a.id}`, label: a.label, ability: true, support: true, cost: a.cost, effect: { heal: a.effect.heal },
        desc: `Gives back up to ${Math.round(a.effect.heal * 100)}% of a friend's health.`, ...(Array.isArray(a.range) ? { range: a.range } : {}),
    }));
}

/** Those of a type's abilities that come with a class. */
export function classAbilities(type, cls) {
    const name = String(cls || '').trim().toLowerCase();
    return name ? abilityList(type).filter(a => (a.classes || []).some(c => String(c).toLowerCase() === name)) : [];
}

/**
 * What training alone gives: [{ prof, among, list: [[ability id, rank], ...] }], easiest first. From each set somebody
 * has one, out of the `among` best their rank allows, and always the same one, so not everybody casts the same spell.
 * What they already picked is not given twice.
 */
export function sharedAbilities(type, view, name, have = []) {
    const own = new Set(have.map(a => a.id));
    let seed = 7;
    for (const ch of String(name || '')) seed = (seed * 31 + ch.codePointAt(0)) >>> 0;
    const out = [];
    for (const set of type?.shared || []) {
        const prof = view?.prof?.(set.prof);
        const rungs = type.ladders?.[(type.proficiencies || []).find(p => p.id === set.prof)?.ladder]?.rungs || [];
        if (!prof?.rank) continue;
        const known = set.list.filter(([, rank]) => rungs.indexOf(rank) <= rungs.indexOf(prof.rank)).slice(-(set.among || 1)).filter(([id]) => !own.has(id));
        const pick = known.length && abilityList(type).find(a => a.id === known[seed % known.length][0]);
        if (pick) { out.push(pick); own.add(pick.id); }
    }
    return out;
}

/* ---- blows kept and given back -------------------------------------------------------------- */

const holdsUpTo = (fighter) => (Number(fighter?.view?.pools?.health?.max) || 0) / 2;

/** How heavy what they keep is, 0 to 1. Full is half of their own health. */
export function weightOf(fighter) {
    const most = holdsUpTo(fighter);
    return fighter?.stored > 0 && most > 0 ? Math.min(1, fighter.stored / most) : 0;
}

/** Keeps a share of what was turned aside. Returns how much more they carry now. */
export function keepBlow(fighter, amount) {
    const before = fighter.stored || 0;
    fighter.stored = Math.min(holdsUpTo(fighter), before + Math.max(0, num(amount)));
    return fighter.stored - before;
}

/** What a blow with this effect would let go. */
export const payoutOf = (effect, fighter) => num(effect?.payout) * (fighter?.stored || 0);

/** Whether somebody can give others another turn. Nobody can give them one: two dancers would never stop. */
export const refreshes = (abilities) => (abilities || []).some(a => a.kind === 'support' && a.effect?.again);

/** Rolls an ability's chance with the fight's own random source. */
export function fires(ability, ownerView, otherView, rng) {
    if (!ability.chance) return true;
    const pct = Math.max(0, Math.min(100, abilityChance(ability.chance, ownerView, otherView)));
    return rng() * 100 < pct;
}

/** Attack passives that have to be known before the blow is worked out. */
export const goesFirst = (a) => Boolean(a.proc) || num(a.effect?.ignoreDef) > 0;

/** The chance as a whole percent, for display. */
export function chancePercent(ability, ownerView, otherView) {
    if (!ability.chance) return 100;
    return Math.round(Math.max(0, Math.min(100, abilityChance(ability.chance, ownerView, otherView))));
}

/** Validation for one type's abilities: [{ errors, warnings }] folded by the caller. */
export function validateAbilities(type, validateExpr) {
    const errors = [];
    const warnings = [];
    const seen = new Set();
    const profIds = new Set((type.proficiencies || []).map(p => p.id));
    const pools = new Set((type.pools || []).map(p => p.role));
    for (const a of abilityList(type)) {
        const name = `Ability "${a?.id || a?.label || '?'}"`;
        if (!a?.id) { errors.push('An ability has no id.'); continue; }
        if (seen.has(a.id)) errors.push(`${name} is listed twice.`);
        seen.add(a.id);
        if (!ABILITY_KINDS.includes(a.kind)) errors.push(`${name} has an unknown kind.`);
        if (a.kind === 'passive' && !ABILITY_TRIGGERS.includes(a.trigger)) errors.push(`${name} needs a trigger: attack, defend or turnStart.`);
        if (a.chance) {
            const check = validateExpr(String(a.chance), { names: () => true, calls: ['has'] });
            if (!check.ok) errors.push(`${name} chance: ${check.error}`);
        } else if (a.kind === 'passive') warnings.push(`${name} has no chance, so it always fires.`);
        if (a.prof && !profIds.has(a.prof)) errors.push(`${name} uses an unknown proficiency.`);
        if (a.cost?.pool && !pools.has(a.cost.pool)) errors.push(`${name} is paid from a pool the type does not have.`);
        if (heals(a) && Array.isArray(a.modes) && a.modes.includes('spar')) warnings.push(`${name} heals; healing is skipped in a spar whatever it says.`);
        const e = a.effect || {};
        if (num(a.whenBelow) < 0 || num(a.whenBelow) > 1) errors.push(`${name} whenBelow must be between 0 and 1.`);
        if (num(e.missingBonus) < 0 || num(e.missingBonus) > 5) errors.push(`${name} missingBonus must be between 0 and 5.`);
        if (num(e.drain) < 0 || num(e.drain) > 1) errors.push(`${name} drain must be between 0 and 1.`);
        if (num(e.ignoreDef) < 0 || num(e.ignoreDef) > 1) errors.push(`${name} ignoreDef must be between 0 and 1.`);
        if (num(e.ignoreDef) > 0 && !(a.kind === 'active' || (a.kind === 'passive' && a.trigger === 'attack'))) errors.push(`${name} goes past defence with a blow, so it must be active or an attack passive.`);
        if (a.proc && !(a.kind === 'passive' && a.trigger === 'attack')) errors.push(`${name} is a special of a blow, so it must be an attack passive.`);
        if (num(e.counter) < 0 || num(e.counter) > 3) errors.push(`${name} counter must be between 0 and 3.`);
        if (num(e.counter) > 0 && !(a.kind === 'passive' && a.trigger === 'defend')) errors.push(`${name} counter only works on a defend passive.`);
        if (a.element !== undefined && typeof a.element !== 'string') errors.push(`${name} element must be a name.`);
        if (a.needs !== undefined) {
            const n = a.needs;
            if (!n || typeof n !== 'object' || Array.isArray(n)) errors.push(`${name} needs must be an object.`);
            else {
                for (const k of ['weapon', 'kind', 'together']) if (n[k] !== undefined && !(Array.isArray(n[k]) && n[k].every(x => typeof x === 'string' && x))) errors.push(`${name} needs.${k} must be a list of names.`);
                for (const k of ['tier', 'ladder', 'form']) if (n[k] !== undefined && typeof n[k] !== 'string') errors.push(`${name} needs.${k} must be a name.`);
                if (!n.weapon?.length && !n.together?.length && !n.kind?.length && !n.tier && !n.ladder && !n.form) warnings.push(`${name} has an empty needs, so it is never held back.`);
                if (typeof n.form === 'string' && n.form && !abilityList(type).some(x => x?.form?.id === n.form)) warnings.push(`${name} needs the form "${n.form}", which no ability enters.`);
            }
        }
        if (a.turns !== undefined) {
            const t = a.turns;
            if (a.kind !== 'passive') errors.push(`${name} turns its owner into something, so it must be passive.`);
            if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id || typeof t.label !== 'string' || !t.label) errors.push(`${name} turns needs an id and a label.`);
            else if (!t.weapon?.name || !(type?.gear?.kinds || []).some(k => k?.id === t.weapon?.kind)) errors.push(`${name} turns needs a weapon with a name and a kind this world has.`);
            else if (t.health !== undefined && !(num(t.health) > 0)) errors.push(`${name} turns needs a health above 0, or none.`);
            else for (const [id, n] of Object.entries(t.stats || {})) if (!(type.stats || []).some(x => x.id === id) || !Number.isFinite(n)) errors.push(`${name} turns has a stat "${id}" this world does not have, or no number for it.`);
        }
        if (a.form !== undefined) {
            if (!a.form || typeof a.form !== 'object' || typeof a.form.id !== 'string' || !a.form.id) errors.push(`${name} form needs an id.`);
            else if (a.kind !== 'defensive') errors.push(`${name} enters a form, so it must be defensive (used on its owner).`);
        }
        if (e.move !== undefined && (a.kind !== 'support' || !isMove(e.move))) errors.push(`${name} move must be one of ${Object.keys(MOVES).join(', ')}, on a support ability.`);
        if (a.kind === 'support') {
            const stats = new Set((type.stats || []).map(s => s.id));
            const ids = Object.keys(e.buff || {});
            if (!e.again && !ids.length && !heals(a) && !e.move) errors.push(`${name} does nothing for a friend: give it a buff, healing or a move, or let them act again.`);
            for (const id of ids) if (!stats.has(id)) errors.push(`${name} raises "${id}", which the type has no stat for.`);
        }
        for (const [k, most] of [['store', 1], ['payout', 3], ['bind', 1]]) if (num(e[k]) < 0 || num(e[k]) > most) errors.push(`${name} ${k} must be between 0 and ${most}.`);
        if (e.area !== undefined && !Object.hasOwn(AREA_SHAPES, String(e.area))) errors.push(`${name} area must be one of ${Object.keys(AREA_SHAPES).join(', ')}.`);
        if (e.area && a.kind !== 'active') errors.push(`${name} catches others with a blow, so it must be active.`);
        if (num(e.store) > 0 && !(num(e.block) > 0)) errors.push(`${name} stores what it blocks, so it must block something.`);
        if ((num(e.payout) > 0 || num(e.bind) > 0) && a.kind !== 'active') errors.push(`${name} pays out or holds with a blow, so it must be active.`);
        if (a.body !== undefined) {
            const b = a.body;
            if (a.kind !== 'passive' || !b || typeof b !== 'object' || !(num(b.cuts) >= 1)) errors.push(`${name} is a body, so it must be passive and say how many cuts open it.`);
            else for (const id of b.cutBy || []) if (!profIds.has(id)) errors.push(`${name} can be cut by "${id}", a proficiency the type does not have.`);
        }
        if ((e.weak || num(e.cut) > 0 || num(e.grab) > 0) && a.kind !== 'active') errors.push(`${name} strikes a weak spot, cuts or seizes, so it must be active.`);
        if (num(e.grab) < 0 || num(e.grab) > 1 || num(e.bite) < 0 || num(e.bite) > 1) errors.push(`${name} grab and bite must be between 0 and 1.`);
        if (num(e.drain) > 0 && a.kind === 'defensive') errors.push(`${name} drain needs a blow to take from.`);
    }
    return { errors, warnings };
}
