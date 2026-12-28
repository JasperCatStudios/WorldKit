import { mulberry32 } from './combat-formula.js';
import { project } from './combat-roles.js';
import { resolveAttack, rollInitiative, grantsFollowUp, previewOdds, abilityChance } from './combat-math.js';
import { resolveAbilities, abilityList, abilityActions, passivesFor, fires, heals, blowMult, formAbilities, supportActions, classAbilities, refreshes, goesFirst, sharedAbilities, weightOf, keepBlow, payoutOf } from './combat-abilities.js';
import { resolveLoadout, releaseSteps, drawWeapon, weaponName, gearRules, gatedAbilities } from './combat-gear.js';
import { bodyOf, strikeBody, worthOf, weakHit, weakShare, cutsOf, isOpen } from './combat-body.js';
import { resolveStyle } from './combat-style.js';
import { unarmedAttack, buildGearActions } from './combat-weapons.js';
import { areaOf, splashAction } from './combat-area.js';

/**
 * One fight (fork): who goes when, what they may do, and where the damage lands.
 *
 * Built on resolveAttack. A world type still supplies the rolls, the bands, the actions and
 * the follow-up rule; this only keeps the order and the pools. Sparring spends the guard
 * pool and stops when it is gone. A real fight spends armour, then health.
 *
 * The battle is not written onto the character here. The window does that, and only for a
 * character who already has combat data.
 *
 * Later phases (fork), each new and switched on only by what a fight is given, so a fight without
 * them replays exactly as before:
 *   crowding     opts.crowding: several on one target get in each other's way (teams.crowding)
 *   tools        the belt: `tool:<itemId>` actions, uses counted per fight (never written back)
 *   fleeing      attemptFlee: a roll against the pursuers' speed and luck (gear flee numbers);
 *                opts.aiFlee lets the computer's fighters run when a fight is lost
 *   effects      blind, cover (smoke), slow and stun, from tools, lasting a number of own turns
 *   weapons      poison, a price for the wielder, health back: what a weapon's own words say (combat-weapon-traits.js),
 *                in a real fight only. Nothing is rolled for them
 *   forms        an ability with `form` changes which abilities its user has (combat-abilities.js)
 *   a map        state.tactical: the map (combat-map-core.js) says whose turn it is, so a turn that ends does not
 *                move the order on; state.reach(fromId, toId, action) says who can be reached with what
 *
 * Pure: no DOM, no SillyTavern imports.
 */

/** The abilities a fighter can use right now: all of them, or what their current form allows. */
export function activeAbilities(fighter) {
    return formAbilities(fighter?.abilities, fighter?.form || null);
}

/** Proficiencies this combatant may actually use: the faction card, plus anything they hold. */
function visibleProfIds(type, view) {
    const cards = type.skillCards;
    const faction = view.meta?.faction;
    const card = cards && faction && Array.isArray(cards[faction]) ? new Set(cards[faction]) : null;
    const ids = new Set();
    for (const p of type.proficiencies || []) {
        if (!card || card.has(p.id) || view.prof(p.id)?.rank) ids.add(p.id);
    }
    return ids;
}

/**
 * Actions this combatant can choose. Trained weapons and spells come first. With none, every
 * action on their card is offered untrained, so a fight can still start.
 */
/** What you can always do on your turn, whatever you hold: brace, dodge and (real fights only) recover. */
export const HEAL_USES = 2;
const clamp01 = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** How much of the next blow a brace turns away: the world's defense, so a sturdier fighter shrugs off more. */
export function defendShare(view) {
    const def = Number(view?.role?.('defense')) || 0;
    return Math.round(clamp01(0.25 + def * 0.008, 0.25, 0.75) * 100) / 100;
}

/** The chance a dodge turns the next blow aside: the world's evasion (or speed), so a quick fighter slips more. */
export function evadeChance(view) {
    const ev = Number(view?.role?.('evasion')) || Number(view?.role?.('speed')) || 0;
    return Math.round(clamp01(0.15 + ev * 0.01, 0.15, 0.7) * 100) / 100;
}

/** The three things anyone can do on a turn, with numbers that come from this fighter's own stats. */
function genericFor(view) {
    const block = defendShare(view);
    const evade = evadeChance(view);
    return {
        defend: { key: 'defend', label: 'Defend', self: true, generic: true, effect: { block }, desc: `Brace: the next blow against you does ${Math.round(block * 100)}% less damage (from your defense).` },
        evade: { key: 'evade', label: 'Evade', self: true, generic: true, effect: { evade }, desc: `Dodge: a ${Math.round(evade * 100)}% chance the next blow misses you completely (from your evasion).` },
        heal: { key: 'heal', label: 'Heal', self: true, generic: true, effect: { heal: 0.2 }, desc: `Catch your breath and recover a fifth of your health. ${HEAL_USES} times a fight.` },
    };
}

/**
 * Attacking with what you have when nothing is held. Built by the gear rules (combat-weapons.js) from
 * the world's own unarmed kind; if a world offers none usable, the first weapon attack stands in.
 */
export function unarmedAction(type, view) {
    const own = unarmedAttack(type);
    if (own) return own;
    const weaponProfs = new Set((view?.profs || []).filter(p => p.roles.includes('weapon')).map(p => p.id));
    const basis = (type.actions || []).find(a => weaponProfs.has(a.prof)) || (type.actions || [])[0];
    if (!basis) return null;
    return { key: 'unarmed', label: 'Attack', prof: basis.prof, power: Math.max(1, Math.round((Number(basis.power) || 0) * 0.6)), channel: basis.channel, desc: 'Strike with what you have.' };
}

/**
 * Why a fighter may not brace or dodge right now, or '' when they may. Never twice in a row, and never
 * more than two in any five turns: it is better than most moves but cannot be done every turn.
 */
export function defensiveLocked(fighter) {
    const turns = fighter?.turns || 0;
    const history = fighter?.defHistory || [];
    if (history.includes(turns - 1)) return 'You just braced or dodged. Attack, or use an ability, before you do it again.';
    if (history.filter(t => t >= turns - 4).length >= 2) return 'You cannot keep falling back: two braces or dodges in five turns is the limit.';
    return '';
}

/**
 * Defend, Evade and (a real fight only, a couple of times, and never for the computer) Heal, for this
 * fighter. Defend and Evade carry a locked reason while the limit above holds.
 */
/** Letting a weapon loose in the middle of a fight, for ladders that say so (Shikai, then Bankai). Costs no turn. */
export const RELEASE = 'release';

/** Whether the computer's fighter lets their weapon loose now: once blows have been traded, never before. */
export function wantsRelease(state, actor) {
    const r = actor?.release;
    if (!r?.steps.length || r.round === state.round) return false;
    return state.log.some(e => e.taken > 0) && (r.steps[0].id !== r.last || state.round > 2 || healthShare(actor) < 0.6);
}

/** Puts the weapon, its attacks and the abilities that need it at a tier. */
function holdAt(type, fighter, tier, label) {
    const { data, ladder, picked, weapon, mode } = fighter.release;
    const loadout = resolveLoadout(type, data, { weapon, held: { ladder, tier } });
    const kept = gatedAbilities(gearRules(type), abilityList(type), picked, loadout).filter(ab => !Array.isArray(ab.modes) || ab.modes.includes(mode));
    fighter.loadout = loadout;
    fighter.gearActions = buildGearActions(type, loadout);
    fighter.abilities = kept;
    fighter.weaponName = weaponName(loadout);
    fighter.form = label ? { id: tier, label } : null;
    fighter.plain.sig = `${fighter.release.sig}|${tier}`;
    fighter.refresh();
}

/**
 * Turning into something else in the middle of a fight, for anybody whose abilities hold `turns`: a beast, a dragon, a
 * demon. The sheet is read again with the form's own stats and its claws in hand, used as well as the weapon that was put
 * away. The pools stay the ones the fight is played with.
 */
function takeForm(type, fighter) {
    const { form, picked, mode, data } = fighter.release;
    const was = fighter.plain.view, held = fighter.loadout?.main;
    const stats = { ...was.stats };
    for (const [id, n] of Object.entries(form.stats || {})) stats[id] = Math.max(1, (Number(stats[id]) || 0) + n);
    const profs = { ...(data.profs || {}) };
    const rank = (id) => was.prof?.(id)?.rankIndex ?? -1;
    const kind = gearRules(type).kinds.find(k => k.id === form.weapon.kind);
    if (kind && held?.prof && rank(held.prof) > rank(kind.prof) && data.profs?.[held.prof]) profs[kind.prof] = { ...data.profs[held.prof] };
    const item = { id: 'form', name: form.weapon.name, kind: form.weapon.kind, tier: held && !held.default && held.tier ? held.tier : 'iron' };
    const next = { ...data, stats, profs, gear: { items: [item], equipped: { main: 'form', off: null, focus: null }, belt: [] } };
    delete next.weapon;
    const loadout = resolveLoadout(type, next, {});
    fighter.loadout = loadout;
    fighter.gearActions = buildGearActions(type, loadout);
    fighter.abilities = gatedAbilities(gearRules(type), abilityList(type), picked, loadout).filter(ab => !ab.turns && (!Array.isArray(ab.modes) || ab.modes.includes(mode)));
    fighter.weapon = { name: loadout.main.name, prof: loadout.main.prof, power: 0 };
    fighter.weaponName = weaponName(loadout);
    fighter.holds = loadout.main.prof;
    fighter.form = { id: form.id, label: form.label };
    // A form that is a body of its own (a Titan) comes with a full bar of health of its own.
    if (Number(form.health) > 0 && was.pools.health) was.pools.health = { ...was.pools.health, cur: Number(form.health), max: Number(form.health) };
    fighter.plain = { view: { ...project(next, type), pools: was.pools }, sig: `${fighter.release.sig}|form:${form.id}`, data: next };
    fighter.refresh();
}

function letLoose(type, state, actor) {
    const r = actor.release;
    if (!r?.steps.length) return { ok: false, reason: 'There is nothing left to release.' };
    if (r.round === state.round) return { ok: false, reason: 'One release a round.' };
    const step = r.steps.shift();
    r.round = state.round;
    r.spent = true;
    if (r.form) takeForm(type, actor); else holdAt(type, actor, step.id, step.label);
    const events = [{ ...(r.form ? { turned: true } : {}), actor: actor.id, target: actor.id, action: RELEASE, label: actor.weaponName || step.label, ability: true, release: true, healed: 0, braced: 0, pool: 'health', band: '', taken: 0, down: false, form: step.label }];
    jot(state, ...events);
    return { ok: true, free: true, events };
}

export function genericActions(mode = 'fight', fighter = null, computer = false) {
    const g = genericFor(fighter?.view);
    const lock = defensiveLocked(fighter);
    const out = [lock ? { ...g.defend, locked: lock } : g.defend, lock ? { ...g.evade, locked: lock } : g.evade];
    const next = !computer && fighter?.release?.steps[0];
    const form = fighter?.release?.form;
    if (next) out.unshift({ key: RELEASE, label: form ? `Become: ${next.label}` : `Release: ${next.label}`, self: true, generic: true, free: true, ability: true, desc: form ? `${form.desc || 'They turn, until the fight is over.'} Does not take the turn.` : 'The blade shows its next form. Does not take the turn. One release a turn.', ...(fighter.release.spent ? { locked: 'One release a turn.' } : {}) });
    if (!computer && mode !== 'spar' && !(fighter && (fighter.healUses || 0) >= HEAL_USES)) out.push(g.heal);
    return out;
}

/**
 * @param {{ player?: boolean, fighter?: object }} [options] player: the person at the screen is choosing, so
 *   Defend, Evade and Heal are offered too (the computer's fighters keep choosing among attacks).
 */
export function offeredActions(type, view, weapon, abilities = [], mode = 'fight', loadout = null, options = {}) {
    const out = offeredAttacks(type, view, weapon, abilities, mode, loadout);
    // The player's own choices, and the computer's too: everybody has the same moves.
    return options.generic || options.player ? [...out, ...genericActions(mode, options.fighter || { view }, Boolean(options.computer))] : out;
}

function offeredAttacks(type, view, weapon, abilities = [], mode = 'fight', loadout = null) {
    const visible = visibleProfIds(type, view);
    const actions = (type.actions || []).filter(a => !a.prof || visible.has(a.prof));
    const held = new Set(view.profs
        .filter(p => p.rankIndex >= 0 && (p.roles.includes('weapon') || p.roles.includes('magic')))
        .map(p => p.id));
    const trained = actions.filter(a => held.has(a.prof));
    const pool = trained.length ? trained : actions;
    // A weapon names the proficiency it is used with: only that kind of action is offered.
    const withWeapon = weapon?.prof ? pool.filter(a => a.prof === weapon.prof) : [];
    const gear = loadout ? buildGearActions(type, loadout) : null;
    // Somebody with no magic at all, and no training in it, casts nothing from the book they carry.
    if (gear) gear.focus = gear.focus.filter(a => view.prof?.(a.prof)?.rankIndex >= 0 || view.role('attack', a.channel || view.prof?.(a.prof)?.channel) > 0);
    // A weapon in hand that the world has no basic attack for (gauntlets) has its own: nobody boxes and shoots a bow.
    // What comes from the body and needs no weapon or book (a cero, a spirit shot) is there whatever they hold.
    const itemProfs = new Set(gearRules(type).kinds.map(k => k.prof).filter(Boolean));
    const innate = trained.filter(a => a.cost?.amount > 0 && held.has(a.prof) && !itemProfs.has(a.prof) && view.prof?.(a.prof)?.roles?.includes('magic'));
    const basics = withWeapon.length ? withWeapon : gear?.weapon ? [] : pool;
    const base = [...basics, ...innate.filter(a => !basics.includes(a)), ...abilityActions(abilities, mode)];
    // Holding a weapon: its own attack, named after it, stands in for the world's basic one.
    // Holding nothing: the weapons the world lists are not theirs to swing. One plain Attack stands in for them.
    if (loadout && gear && !gear.weapon && (!weapon?.prof || loadout.main?.sheathed)) {
        const weaponProfs = new Set((view.profs || []).filter(p => p.roles.includes('weapon')).map(p => p.id));
        const rest = base.filter(a => a.ability || !weaponProfs.has(a.prof));
        const fists = unarmedAction(type, view);
        const kept = [...(fists ? [fists] : []), ...rest.filter(a => !gear.replaces.has(a.key) && !gear.byKey.has(a.key)), ...gear.focus];
        return kept;
    }
    if (!gear || (!gear.weapon && !gear.focus.length)) return base;
    const rest = base.filter(a => !gear.replaces.has(a.key) && !gear.byKey.has(a.key));
    return [...(gear.weapon ? [gear.weapon] : []), ...rest, ...gear.focus];
}

/** Whether the combatant can pay the action's cost from a pool they have. */
export function canPay(view, action) {
    const cost = action?.cost;
    const amount = Number(cost?.amount) || 0;
    if (!amount) return true;
    const pool = view?.pools?.[cost.pool];
    return Boolean(pool) && pool.cur >= amount;
}

/**
 * An action's power for this fighter. A weapon action already carries the weapon's own power; any
 * other action adds the old weapon bonus, as it always has.
 */
function actionPower(action, fighter) {
    return (Number(action.power) || 0) + (action.weapon ? 0 : (Number(fighter.weapon?.power) || 0));
}

/**
 * Whom a blow is made against: what the action itself says, and what the weapon in hand does when the action is done
 * with it (an art with an Armorslayer is still an Armorslayer's).
 */
function madeFor(fighter, action, off = null) {
    if (off) return off.vs || [];
    const weapon = fighter.gearActions?.weapon;
    const held = !action.weapon && weapon?.vs && action.prof === weapon.prof ? weapon.vs : [];
    return [...(action.vs || []), ...held];
}

/** One blow as the roll reads it. */
const blowOf = (fighter, action, off = null, ignored = 0) => ({
    prof: action.prof, power: off ? off.power : actionPower(action, fighter), channel: action.channel,
    ...(action.element && !off ? { element: action.element } : {}), vs: madeFor(fighter, action, off),
    ...(ignored > 0 || action.effect?.ignoreDef > 0 ? { ignoreDef: Math.max(ignored, Number(action.effect?.ignoreDef) || 0) } : {}),
});

/** The weapon's numbers for expected damage: its hit and multiplier, but not the crit die. */
function gearForPreview(action) {
    return action.gear ? { hit: action.gear.hit, crit: 0, mult: action.gear.mult } : null;
}

const oddsCache = new Map();

/** The body somebody's blows meet (combat-body.js), or null: they have none, or the one who strikes is built the same. */
export function bodyFor(attacker, target) {
    const body = bodyOf(activeAbilities(target));
    return body && !bodyOf(activeAbilities(attacker)) ? body : null;
}

/** Whoever this fighter holds is free again. */
function letGo(state, holder) {
    const held = holder?.holding && state.fighters[holder.holding];
    if (holder) holder.holding = null;
    if (!held) return '';
    held.held = null;
    held.stun = 0;
    return held.id;
}

/** A blow against a body, put on the event it becomes: the cuts it makes, or what it takes from the open weak spot. */
function meetBody(state, actor, target, action, band, damage) {
    const body = bodyFor(actor, target);
    if (!body) return null;
    if (!(damage > 0)) return { damage: 0, note: {} };
    const max = target.view.pools[state.mode === 'spar' && target.view.pools.guard ? 'guard' : 'health']?.max || 1;
    const out = strikeBody(target, body, action, band, max);
    const freed = (out.cut > 0 || out.damage > 0) ? letGo(state, target) : '';
    return { damage: out.damage, note: { body: true, cut: out.cut, cuts: target.cuts || 0, need: body.cuts, weakName: body.weak, ...(out.opened ? { opened: true } : {}), ...(out.weak ? { weak: out.weak } : {}), ...(freed ? { freed } : {}) } };
}

/** What a body does as its own turn comes: wounds close. */
function mendBody(state, actor, events) {
    const body = bodyOf(activeAbilities(actor));
    if (!body) return;
    const before = actor.cuts || 0;
    // Somebody alone has no friend to cut again before the wounds close, so in a mission for one they stay (opts.woundsStay).
    actor.cuts = Math.max(0, before - (state.woundsStay ? 0 : body.heal));
    const gain = state.mode !== 'spar' && body.regen > 0 ? healFighter(actor, body.regen) : 0;
    if (before > actor.cuts || gain > 0) events.push({ actor: actor.id, target: actor.id, passive: true, mended: before - actor.cuts, label: 'Wounds close', healed: gain, cuts: actor.cuts, need: body.cuts, pool: 'health', band: '', taken: 0, down: false });
}

/** Somebody still in its hand when its turn comes: it bites down. Takes the turn, and nothing is rolled. */
function biteDown(state, actor, events) {
    const held = state.fighters[actor.holding];
    if (!held || held.down || held.held !== actor.id) { letGo(state, actor); return false; }
    const role = state.mode === 'spar' && held.view.pools.guard ? 'guard' : 'health';
    const applied = applyDamage(held, Math.ceil((held.view.pools[role]?.max || 1) * (actor.bite || 0.5)), state.mode);
    letGo(state, actor);
    events.push({ actor: actor.id, target: held.id, action: 'bite', label: 'Bites down', bite: true, follow: false, band: 'strong', damage: applied.taken, advantage: [], pool: applied.pool, taken: applied.taken, down: applied.down, passives: [], blocked: 0, healed: 0, drained: 0 });
    return true;
}

/** Expected damage of one action, cached: it depends on the two sheets, not on how hurt anyone is. */
export function expectedDamage(type, me, foe, action, diff) {
    const body = bodyFor(me, foe);
    if (body) {
        const at = diff + weakHit(foe, body, action);
        const k = `body|${type.id}|${me.sig}|${foe.sig}|${action.key}|${at}`;
        if (!oddsCache.has(k)) oddsCache.set(k, previewOdds(type, me.view, foe.view, blowOf(me, action), { diff: at, holds: foe.holds, gear: gearForPreview(action) }).odds);
        return worthOf(foe, body, action, oddsCache.get(k), foe.view.pools.health?.max || 1);
    }
    const key = `${type.id}|${me.sig}|${foe.sig}|${action.key}|${diff}`;
    if (!oddsCache.has(key)) {
        const out = previewOdds(type, me.view, foe.view, blowOf(me, action), { diff, holds: foe.holds, gear: gearForPreview(action) });
        if (oddsCache.size > 4000) oddsCache.clear();
        oddsCache.set(key, out.expected);
    }
    return oddsCache.get(key) * blowMult(action.effect, me.view) + (oddsCache.get(key) > 0 ? payoutOf(action.effect, me) * 0.7 : 0);
}

/**
 * The share of a grab's bite the computer counts on: a friend may cut its victim free first. With a random source it feels
 * surer at one time than at another, so a giant now strikes and now reaches.
 */
const GRAB_TRUST = Object.freeze([0.3, 1]);

/** What seizing somebody is worth beside the blow itself, as a share of their health: the bite that may follow. */
function grabWorth(type, me, foe, action, diff, rng) {
    const grab = Number(action.effect?.grab) || 0;
    if (!(grab > 0) || me.holding || foe.held || bodyOf(activeAbilities(foe))) return 0;
    const key = `grab|${type.id}|${me.sig}|${foe.sig}|${action.key}|${diff}`;
    if (!oddsCache.has(key)) oddsCache.set(key, previewOdds(type, me.view, foe.view, blowOf(me, action), { diff, holds: foe.holds, gear: gearForPreview(action) }).odds);
    const odds = oddsCache.get(key);
    const lands = ['hit', 'strong', 'crit'].reduce((n, b) => n + (odds[b] || 0), 0);
    const [least, most] = GRAB_TRUST;
    return lands * grab * (Number(action.effect.bite) || 0.5) * (least + (most - least) * (typeof rng === 'function' ? rng() : 0.5));
}

/** What binding somebody is worth beside the blow itself: the turn they would lose, as a share of my own health. */
function bindWorth(type, me, foe, action, diff, spared) {
    const bind = Number(action.effect?.bind) || 0;
    if (!(bind > 0) || !canBeBound(foe)) return 0;
    const key = `bind|${type.id}|${me.sig}|${foe.sig}|${action.key}|${diff}`;
    if (!oddsCache.has(key)) oddsCache.set(key, previewOdds(type, me.view, foe.view, blowOf(me, action), { diff, holds: foe.holds, gear: gearForPreview(action) }).odds);
    const odds = oddsCache.get(key);
    return ['hit', 'strong', 'crit'].reduce((n, b) => n + (odds[b] || 0), 0) * bind * spared;
}

/**
 * What one blow of this action is likely to do right now, for a screen that shows it before it is struck.
 * @returns {{ hit: number, crit: number, min: number, max: number, expected: number, pool: string }} hit and crit are shares
 */
export function forecast(type, state, fromId, toId, action) {
    const me = state.fighters[fromId];
    const foe = state.fighters[toId];
    const body = bodyFor(me, foe);
    const out = previewOdds(type, me.view, foe.view, blowOf(me, action), { holds: foe.holds, diff: playerDiff(state, me) + effectHit(me, foe) + (body ? weakHit(foe, body, action) : 0), gear: gearForPreview(action) });
    const mult = blowMult(action.effect, me.view);
    const hit = 1 - (out.odds.miss || 0) - (out.odds.stalemate || 0);
    const paid = payoutOf(action.effect, me);
    if (body) {
        const pool = state.mode === 'spar' && foe.view.pools.guard ? 'guard' : 'health';
        const max = foe.view.pools[pool]?.max || 1;
        const open = isOpen(foe, body, action);
        const bands = ['hit', 'strong', 'crit'].filter(b => out.odds[b] > 0);
        const shares = action.effect?.weak ? bands.map(b => [out.odds[b], weakShare(body, b, open) * max]) : [];
        const through = shares.filter(([, n]) => n > 0);
        return {
            hit: action.effect?.weak ? through.reduce((n, [p]) => n + p, 0) : bands.reduce((n, b) => n + (cutsOf(body, action, b) > 0 ? out.odds[b] : 0), 0),
            crit: out.odds.crit || 0, min: Math.min(...through.map(([, n]) => n), max) * (through.length ? 1 : 0), max: Math.max(0, ...through.map(([, n]) => n)),
            expected: shares.reduce((n, [p, d]) => n + p * d, 0), pool, body, cuts: foe.cuts || 0, open, weak: Boolean(action.effect?.weak),
        };
    }
    return {
        hit, crit: out.odds.crit || 0,
        min: out.damage.min * mult + (out.damage.min > 0 ? paid : 0), max: out.damage.max * mult + paid, expected: out.expected * mult + paid * hit,
        pool: state.mode === 'spar' && foe.view.pools.guard ? 'guard' : 'health',
    };
}

/** How much a cost hurts: spending a tenth of a pool is cheap, spending most of it is not. */
function costFactor(view, action) {
    const amount = Number(action?.cost?.amount) || 0;
    if (!amount) return 1;
    const pool = view.pools[action.cost.pool];
    if (!pool || !(pool.max > 0)) return 1;
    return 1 / (1 + 0.75 * (amount / pool.max));
}

/** Whether one fighter can reach another with an action. Always, in a fight without a map. */
function inReach(state, from, to, action) {
    return typeof state?.reach !== 'function' || Boolean(state.reach(from.id, to.id, action));
}

/**
 * Everybody else an attack aimed at this foe would catch (combat-area.js). On a map its tiles say who, from where the
 * attacker stands or, asked ahead of a move, from another tile. Without one it is the next few still standing.
 * A giant is only caught by what can cut it.
 */
export function areaTargets(state, actor, target, action, from = null) {
    const area = areaOf(action);
    if (!area || !target) return [];
    const others = livingOf(state, target.side).filter(f => f.id !== target.id && f.id !== actor.id && (Number(action.effect.cut) > 0 || !bodyFor(actor, f)));
    if (typeof state.inArea === 'function') return others.filter(f => state.inArea(actor.id, target.id, f.id, action, from));
    const at = state.order.indexOf(target.id);
    const turn = (f) => (state.order.indexOf(f.id) - at + state.order.length) % state.order.length;
    return others.sort((a, b) => turn(a) - turn(b)).slice(0, area.others);
}

/** What the others caught in it add to an attack: { worth, felled }, worth as shares of what each has (`of` says how much that is). */
export function areaWorth(type, state, actor, target, action, diff, of, from = null) {
    const area = areaOf(action);
    const out = { worth: 0, felled: 0 };
    if (!area) return out;
    const blow = splashAction(action);
    for (const f of areaTargets(state, actor, target, action, from)) {
        const share = expectedDamage(type, actor, f, blow, diff) * area.share / Math.max(1, of(f));
        out.worth += Math.min(1, share);
        if (share >= 1) out.felled++;
    }
    return out;
}

/** The best expected damage an attacker could do to a defender right now. */
function bestExpected(type, attacker, defender, diff, mode, abilities = activeAbilities(attacker)) {
    const acts = offeredActions(type, attacker.view, attacker.weapon, abilities, mode, attacker.loadout)
        .filter(a => !a.self && canPay(attacker.view, a));
    return acts.reduce((m, a) => Math.max(m, expectedDamage(type, attacker, defender, a, diff)), 0);
}

/**
 * What an opponent does when it is their turn.
 *
 * Given the two fighters (extra = { me, foe, mode, diff }) every choice is worth a share of
 * somebody's health, and the best one wins:
 *   an attack     the damage it is expected to do, as a share of the foe's pool
 *   a brace       the blow it is expected to take off the next hit, as a share of mine
 *   a heal        the health it would put back (a real fight only), as a share of mine
 * each discounted by what it costs against the pool it is paid from, so the biggest move is
 * not simply spent first. Without the fighters it falls back to the hardest hit by power.
 * Null when nothing is affordable.
 */
export function chooseAction(type, view, weapon, extra = {}) {
    const { me, foe, mode = 'fight', diff = 0, rng } = extra;
    const all = offeredActions(type, view, weapon, me ? activeAbilities(me) : undefined, mode, me?.loadout,
        me ? { generic: true, computer: true, fighter: me } : {}).filter(a => canPay(view, a) && (!extra.allow || extra.allow(a)));
    // Bracing and dodging are chosen by the fighter's combat style (below), not by comparing blows.
    const acts = all.filter(a => !a.generic);
    const guards = all.filter(a => a.generic && !a.locked);
    if (!acts.length) return guards[0] || null;
    const attacks = acts.filter(a => !a.self);
    const selfActs = acts.filter(a => a.self);
    if (!attacks.length) return selfActs[0] || null;
    if (!me || !foe) {
        return attacks.reduce((best, act) => ((Number(act.power) || 0) > (Number(best.power) || 0) ? act : best));
    }

    // Which pool a blow lands on in this kind of fight.
    const hit = mode === 'spar' && view.pools.guard ? 'guard' : 'health';
    const mineMax = Math.max(1, me.view.pools[hit]?.max || 1);
    const theirMax = Math.max(1, foe.view.pools[hit]?.max || 1);
    const incoming = bestExpected(type, foe, me, -diff, mode);

    const valueOf = (act) => {
        const worth = costFactor(view, act);
        if (!act.self) return (expectedDamage(type, me, foe, act, diff) / theirMax + bindWorth(type, me, foe, act, diff, incoming / mineMax) + grabWorth(type, me, foe, act, diff, rng) + (extra.others?.(act) || 0)) * worth;
        let v = 0;
        const block = Number(act.effect?.block) || 0;
        const heal = Number(act.effect?.heal) || 0;
        if (block > 0 && !(me.shield > 0)) {
            // Bracing is worth more the more hurt I am; at full strength it mostly wastes a turn.
            const pool = me.view.pools[hit];
            const hurt = pool && pool.max > 0 ? 1 - pool.cur / pool.max : 0;
            v += ((incoming * block) / mineMax) * (0.25 + 0.75 * hurt);
        }
        if (heal > 0 && mode !== 'spar') {
            const h = me.view.pools.health;
            if (h) v += Math.min(h.max - h.cur, Math.round(h.max * heal)) / Math.max(1, h.max);
        }
        if (act.form) {
            // Entering a form is worth what it adds to the best blow, over the next couple of turns.
            const inForm = formAbilities(me.abilities, act.form);
            const gain = bestExpected(type, me, foe, diff, mode, inForm) - bestExpected(type, me, foe, diff, mode);
            v += Math.max(0, gain) * 2 / theirMax;
        }
        return v * 0.95 * worth;
    };

    // First the style: a chance to brace or dodge instead, shaped by how hurt they are and how hard the
    // next blow is expected to land. Only with a random source, so a fight with a seed replays exactly.
    if (guards.length && typeof rng === 'function') {
        const style = me.style || { defend: 0, evade: 0 };
        const pool = me.view.pools[hit];
        const hurt = pool && pool.max > 0 ? 1 - pool.cur / pool.max : 0;
        const danger = incoming / mineMax;
        const urge = Math.min(1.6, Math.max(0.3, 0.4 + 1.2 * hurt + 1.5 * danger));
        const want = (key) => {
            if (!guards.some(g => g.key === key)) return 0;
            if (key === 'defend' && me.shield > 0) return 0;
            if (key === 'evade' && me.evade > 0) return 0;
            return Math.min(0.9, Math.max(0, ((Number(style[key]) || 0) / 100) * urge * 0.65));
        };
        const pd = want('defend');
        const pe = want('evade');
        const p = 1 - (1 - pd) * (1 - pe);
        if (p > 0 && rng() < p) {
            const key = rng() * (pd + pe) < pd ? 'defend' : 'evade';
            const g = guards.find(x => x.key === key);
            if (g) return g;
        }
    }

    let best = null;
    let bestValue = -1;
    for (const act of acts) {
        const v = valueOf(act);
        if (v > bestValue + 1e-9) { best = act; bestValue = v; }
    }
    return best || attacks[0];
}

/** The side that opposes this one. */
const otherSide = (side) => (side === 'player' ? 'foe' : 'player');

/**
 * Team fights (fork). Anyone may fight on either side, one to four a side (see gear teams). The
 * outnumbered get their back to the wall: for each foe more than they have friends standing, a
 * bonus to hit and to damage, capped. Even sides, and every 1 against 1, get nothing.
 * @returns {{ hit: number, mult: number }}
 */
export function teamEdge(type, state, actor) {
    const wall = gearRules(type).teams.backToWall;
    const extra = Math.min(Math.max(0, wall.max || 0), Math.max(0, living(state, otherSide(actor.side)).length - living(state, actor.side).length));
    return { hit: extra * (wall.hitPerFoe || 0), mult: 1 + extra * (wall.multPerFoe || 0) };
}

/**
 * Crowding (fork, a fight started with crowding on): bodies on one side get in each other's way.
 * Each friend who has already gone for the same target this round costs the next attacker
 * teams.crowding.hitPerAttacker on the roll, down to teams.crowding.max. The first attacker on a
 * target is never crowded, so 1 against 1 and spread-out teams are untouched.
 * @returns {number} a roll modifier, 0 or below
 */
export function crowdPenalty(type, state, actor, target) {
    if (!state?.crowding || !actor || !target) return 0;
    const rule = gearRules(type).teams.crowding;
    const engaged = state.engaged?.round === state.round ? state.engaged.by[target.id] || [] : [];
    const friends = engaged.filter(id => id !== actor.id && state.fighters[id]?.side === actor.side).length;
    const per = Number(rule.hitPerAttacker) || 0;
    const floor = Math.min(0, Number(rule.max) || 0);
    return Math.max(floor, friends * per) || 0;
}

/** Notes that this fighter went for that target this round, for crowding. */
function engage(state, actor, target) {
    if (!state.crowding) return;
    if (state.engaged?.round !== state.round) state.engaged = { round: state.round, by: {} };
    const list = state.engaged.by[target.id] || (state.engaged.by[target.id] = []);
    if (!list.includes(actor.id)) list.push(actor.id);
}

/**
 * What lasting effects do to one blow's roll: the attacker's blindness, and the cover (smoke) the
 * defender stands in. 0 when neither has any, which is every fight without tools.
 */
export function effectHit(attacker, defender) {
    let hit = 0;
    for (const e of attacker?.effects || []) if (e.type === 'blind') hit += Number(e.hit) || 0;
    for (const e of defender?.effects || []) {
        if (e.type === 'cover') hit += Number(e.hit) || 0;
        if (e.type === 'bind') hit += 3;
    }
    // Somebody carrying the weight of the blows they kept is slow to get out of the way.
    hit += Math.floor(weightOf(defender) * 3);
    return hit;
}

/** Caught in a binding (effect.bind): their next turn is lost. */
export const isBound = (fighter) => (fighter?.effects || []).some(e => e.type === 'bind');

/** Stunned or bound: no turn, no answering blow, no chase. */
export const isHelpless = (fighter) => fighter?.stun > 0 || isBound(fighter);

/**
 * Whether a binding could take hold now. Whoever has just lost a turn to one gets a turn of their own
 * before the next (brokeLoose, cleared in endTurn), so nobody is kept out of a whole fight.
 */
const canBeBound = (fighter) => !isHelpless(fighter) && !fighter.brokeLoose;

/** A lasting effect on a fighter. It wears off after `turns` of that fighter's own turns. */
function addEffect(state, fighter, effect) {
    if (!fighter.effects) fighter.effects = [];
    fighter.effects.push({ ...effect, left: Math.max(1, Math.round(Number(effect.left) || 1)), at: state.turnNo || 0 });
}

/** One of their own turns has ended: effects count down. One put on during this very turn does not. */
function tickEffects(state, fighter) {
    if (!fighter?.effects?.length) return;
    // On a map a rally lasts until its side's next phase (endRallies), however many turns are taken before that.
    for (const e of fighter.effects) if (e.at !== (state.turnNo || 0) && !(state.tactical && e.type === 'buff')) e.left--;
    const kept = fighter.effects.filter(e => e.left > 0);
    const rallied = kept.length < fighter.effects.length && fighter.effects.some(e => e.type === 'buff' && e.left <= 0);
    fighter.effects = kept;
    if (rallied) fighter.refresh?.();
}

/** What a fighter's rallies add up to: { str: 12 }. The same stat raised twice counts once, at the larger. */
export function rallied(fighter) {
    const out = {};
    for (const e of fighter?.effects || []) if (e.type === 'buff') for (const [id, n] of Object.entries(e.buff)) out[id] = Math.max(out[id] ?? -Infinity, n);
    return out;
}

/** Reads the sheet again with the rallies on it. The pools stay the ones the fight is played with. */
function rally(type, fighter) {
    const add = rallied(fighter);
    const ids = Object.keys(add);
    if (!ids.length) { fighter.view = fighter.plain.view; fighter.sig = fighter.plain.sig; return; }
    const base = fighter.plain.view;
    const stats = { ...base.stats };
    for (const id of ids) stats[id] = (Number(stats[id]) || 0) + add[id];
    fighter.view = { ...project({ ...fighter.plain.data, stats }, type), pools: base.pools };
    fighter.sig = `${fighter.plain.sig}+${JSON.stringify(add)}`;
}

/** On a map: a side's phase opens, and what it was rallied with is over. */
export function endRallies(fighter) {
    if (!fighter?.effects?.some(e => e.type === 'buff')) return;
    fighter.effects = fighter.effects.filter(e => e.type !== 'buff');
    fighter.refresh?.();
}

/* ---- what a weapon does beyond its blow (fork) -------------------------------------- */

/** Poison: this share of their health as each of their next turns comes. It never fells anybody, and does not add up. */
export const POISON = Object.freeze({ share: 0.08, turns: 3 });

export const isPoisoned = (fighter) => (fighter?.effects || []).some(e => e.type === 'poison');

/** The weapon a blow was struck with: the second blade, the one in hand, or none for a spell or a bite. */
function struckWith(fighter, action, off = null) {
    if (off) return off;
    const weapon = fighter.gearActions?.weapon;
    return weapon && (action.weapon || action.action === 'weapon' || (weapon.prof && action.prof === weapon.prof)) ? weapon : null;
}

/** Takes health and leaves at least one point: the price of a weapon, or poison. Returns what was taken. */
function wearDown(fighter, share) {
    const pool = fighter.view.pools.health;
    if (!pool || fighter.down) return 0;
    const taken = Math.max(0, Math.min(pool.cur - 1, Math.max(1, Math.round(pool.max * share))));
    pool.cur -= taken;
    return taken;
}

/** A blow with a poisoned weapon went in. A giant's body does not notice. */
function envenom(state, target, weapon, taken) {
    if (!weapon?.poison || state.mode === 'spar' || !(taken > 0) || target.down || bodyOf(activeAbilities(target))) return false;
    target.effects = (target.effects || []).filter(e => e.type !== 'poison');
    addEffect(state, target, { type: 'poison', left: POISON.turns });
    return true;
}

/** Healing from a friend, an ability or the belt washes poison out. */
function cleanse(fighter) {
    if (!isPoisoned(fighter)) return false;
    fighter.effects = fighter.effects.filter(e => e.type !== 'poison');
    return true;
}

const ownEvent = (fighter, more) => ({ actor: fighter.id, target: fighter.id, passive: true, pool: 'health', band: '', healed: 0, taken: 0, down: false, ...more });

/**
 * What a weapon asks of its wielder once an attack with it is over, hit or miss: a Devil Axe of anybody, a Relic of
 * somebody without a crest. `blow` is the attack's action or its event.
 * @returns {object[]} the events, not yet in the log
 */
function weaponPrice(state, actor, blow) {
    const recoil = state.mode !== 'spar' && !actor.down && struckWith(actor, blow)?.recoil;
    if (!recoil || (recoil.crestless && (actor.abilities || []).some(ab => ab.category === 'Crests'))) return [];
    const taken = wearDown(actor, recoil.share);
    return taken > 0 ? [ownEvent(actor, { recoil: true, label: actor.weaponName || 'The weapon', taken })] : [];
}

/** On a map the price is paid after the answer to the blow: actOnMap asks for it. */
export function payForWeapon(state, id, blow) {
    const events = weaponPrice(state, state.fighters[id], blow);
    jot(state, ...events);
    return events;
}

/**
 * A fighter's turn comes, whether or not they can use it: poison works, then the weapon in hand gives back health.
 * @returns {object[]} the events, already in the log
 */
export function openTurn(state, fighter) {
    if (state.mode === 'spar' || !fighter || fighter.down) return [];
    const events = [];
    if (isPoisoned(fighter)) {
        const taken = wearDown(fighter, POISON.share);
        if (taken > 0) events.push(ownEvent(fighter, { poison: true, label: 'Poison', taken }));
    }
    const crest = (name) => (fighter.abilities || []).some(ab => ab.category === 'Crests' && ab.label === `Crest of ${name}`);
    const best = Math.max(0, ...(fighter.gearActions?.mend || []).map(m => (m.crest && crest(m.crest) ? m.crestShare : m.share)));
    const healed = healFighter(fighter, best);
    if (healed > 0) events.push(ownEvent(fighter, { label: fighter.weaponName || 'The weapon', healed }));
    jot(state, ...events);
    return events;
}

/** The share of their health a fighter has left (1 when the world has no health pool). */
function healthShare(fighter) {
    const h = fighter.view.pools.health;
    return h && h.max > 0 ? h.cur / h.max : 1;
}

/** A side's standing health, as a share of what it started with in all. */
function sideShare(state, side) {
    let cur = 0;
    let max = 0;
    for (const f of state.order.map(id => state.fighters[id]).filter(x => x.side === side)) {
        const h = f.view.pools.health;
        if (!h) continue;
        max += h.max;
        if (!f.down) cur += h.cur;
    }
    return max > 0 ? cur / max : 1;
}

/** When a computer-run fighter runs: below this share of their health ... */
const RUN_BELOW = 0.2;
/** ... with their side's standing health under this share of the other side's (outnumbered, or not). */
const RUN_GAP_OUTNUMBERED = 0.6;
const RUN_GAP_EVEN = 0.3;

/**
 * Whether a computer-run fighter turns to run (a fight started with aiFlee only): real fights
 * only, badly hurt, their side clearly losing, and a fair chance of getting away. One who is not
 * outnumbered needs to be losing by much more before they give up the field (balance sims: an
 * even duel should seldom end in running).
 */
export function wantsToFlee(type, state, actor) {
    if (!state?.aiFlee || state.mode !== 'fight' || !actor) return false;
    if (healthShare(actor) >= RUN_BELOW) return false;
    const mine = sideShare(state, actor.side);
    const theirs = sideShare(state, otherSide(actor.side));
    const outnumbered = livingOf(state, otherSide(actor.side)).length > livingOf(state, actor.side).length;
    if (mine >= theirs * (outnumbered ? RUN_GAP_OUTNUMBERED : RUN_GAP_EVEN)) return false;
    const odds = fleeChance(type, state, actor);
    return Boolean(odds) && odds.chance >= 30;
}

/** A healing tool a computer-run fighter would reach for now: in a real fight, below a third of their health. */
function healTool(state, actor) {
    if (state.mode !== 'fight' || healthShare(actor) >= 0.35) return null;
    return toolActions(state, actor).find(t => t.usable && t.effect.type === 'heal') || null;
}

/**
 * Who this fighter goes for when nobody is choosing for them: the opponent they would hurt most,
 * counted as a share of that opponent's health, with the badly hurt favoured (finishing a wounded
 * foe beats chipping a fresh one). Deterministic. Null when nobody opposes them.
 */
export function pickTarget(type, state, actor) {
    const hit = state.mode === 'spar' && actor.view.pools.guard ? 'guard' : 'health';
    let best = null;
    let bestScore = -1;
    for (const foe of living(state, otherSide(actor.side))) {
        const pool = foe.view.pools[hit];
        const max = Math.max(1, pool?.max || 1);
        const hurt = pool ? 1 - pool.cur / max : 0;
        const score = bestExpected(type, actor, foe, state.diff * (actor.side === 'player' ? 1 : -1), state.mode) / max + 0.5 * hurt;
        if (score > bestScore + 1e-9) { best = foe; bestScore = score; }
    }
    return best;
}

/**
 * The current fighter takes their turn by themselves: the computer's best choice against the
 * opponent they would pick. A fighter with nothing they can do (or nobody to hit) stands down.
 * @returns {{ actor: object, events: object[] } | null} null when the fight is over
 */
export function autoTurn(type, state) {
    if (!state || state.over) return null;
    const actor = currentActor(state);
    if (!actor) return null;
    if (wantsRelease(state, actor)) {
        const out = takeTurn(type, state, RELEASE, actor.id);
        if (out.ok) return { actor, events: out.events };
    }
    // New choices, each switched on by what the fight was given: running away, and the belt.
    if (wantsToFlee(type, state, actor)) {
        const out = attemptFlee(type, state);
        return { actor, events: out.events || [] };
    }
    const salve = healTool(state, actor);
    if (salve) {
        const out = takeTurn(type, state, salve.key, actor.id);
        if (out.ok) return { actor, events: out.events || [] };
    }
    const help = chooseSupport(type, state, actor);
    if (help) {
        const out = takeTurn(type, state, help.action.key, help.targetId);
        if (out.ok) return { actor, events: out.events || [] };
    }
    const target = pickTarget(type, state, actor);
    const action = target ? chooseAction(type, actor.view, actor.weapon, {
        me: actor, foe: target, mode: state.mode, diff: playerDiff(state, actor), rng: state.rng,
        others: act => areaWorth(type, state, actor, target, act, playerDiff(state, actor), f => f.view.pools[state.mode === 'spar' && f.view.pools.guard ? 'guard' : 'health']?.max).worth,
    }) : null;
    if (!target || !action) {
        actor.down = true;
        skipTurn(state, `${actor.name} has nothing they can do.`);
        return { actor, events: [] };
    }
    const out = takeTurn(type, state, action.key, target.id);
    return { actor, events: out.events || [] };
}

function spend(fighter, action) {
    const amount = Number(action?.cost?.amount) || 0;
    if (!amount) return;
    const pool = fighter.view.pools[action.cost.pool];
    if (pool) pool.cur = Math.max(0, pool.cur - amount);
}

/**
 * Puts damage on the pools that matter for this kind of fight.
 * Sparring: the guard pool, and they yield at 0. A real fight: armour, then health.
 * @returns {{ pool: string, taken: number, down: boolean }}
 */
function applyDamage(fighter, amount, mode) {
    const left = Math.max(0, Math.round(Number(amount) || 0));
    const pools = fighter.view.pools;
    if (mode === 'spar' && pools.guard) {
        const taken = Math.min(pools.guard.cur, left);
        pools.guard.cur -= taken;
        const down = pools.guard.cur <= 0;
        fighter.down = down;
        return { pool: 'guard', taken, down };
    }
    let rest = left;
    if (pools.armor && rest > 0) {
        const taken = Math.min(pools.armor.cur, rest);
        pools.armor.cur -= taken;
        rest -= taken;
    }
    if (pools.health && rest > 0) pools.health.cur = Math.max(0, pools.health.cur - rest);
    const down = (pools.health?.cur ?? 1) <= 0;
    fighter.down = down;
    return { pool: 'health', taken: left, down };
}

function livingOf(state, side) {
    return state.order.map(id => state.fighters[id]).filter(f => f.side === side && !f.down);
}

/** The combatant whose turn it is, or null when the fight is over. */
export function currentActor(state) {
    if (!state || state.over) return null;
    return state.fighters[state.order[state.turn]] || null;
}

/** Combatants on a side who have not yielded or fallen. */
export function living(state, side) {
    return livingOf(state, side);
}

function checkOver(state) {
    const sides = [...new Set(state.order.map(id => state.fighters[id].side))];
    for (const side of sides) {
        if (!livingOf(state, side).length) {
            // The last of a side to leave got away rather than fell: the side fled the field.
            const ranOff = state.justFled && state.fighters[state.justFled]?.side === side;
            state.over = ranOff ? { loser: side, fled: true } : { loser: side };
            return true;
        }
    }
    return false;
}

/**
 * Moves the turn to the next combatant still standing. A full lap starts the next round. A stunned or bound
 * fighter's turn passes at once (written in the log), and the turn moves on again.
 */
function advance(state) {
    const n = state.order.length;
    for (let hop = 0; hop <= n * 4; hop++) {
        if (checkOver(state)) return;
        let moved = false;
        for (let step = 1; step <= n; step++) {
            const idx = (state.turn + step) % n;
            if (!state.fighters[state.order[idx]].down) {
                if (idx <= state.turn) state.round++;
                state.turn = idx;
                moved = true;
                break;
            }
        }
        const next = state.fighters[state.order[state.turn]];
        if (moved) openTurn(state, next);
        if (!moved || !isHelpless(next)) return;
        const bound = isBound(next);
        if (next.stun > 0) next.stun--;
        // A guard holds until its owner next acts; a turn lost to a stun counts as that turn.
        if (next.guarding) { if (next.guarding.fresh) next.guarding.fresh = false; else next.guarding = null; }
        state.turnNo = (state.turnNo || 0) + 1;
        jot(state, lostTurn(next, bound));
        tickEffects(state, next);
        if (bound) next.brokeLoose = true;
    }
}

/** The current fighter's turn is over: their effects count down and the next one is up. */
function endTurn(state, actor) {
    if (actor) actor.brokeLoose = false;
    // A guard holds until its owner next acts: it is "fresh" through the turn it was declared, and lapses at the end of the next.
    if (actor?.guarding) { if (actor.guarding.fresh) actor.guarding.fresh = false; else actor.guarding = null; }
    if (actor?.release) actor.release.spent = false;
    if (actor) tickEffects(state, actor);
    state.turnNo = (state.turnNo || 0) + 1;
    // On a map the phases say who is next, not the initiative order.
    if (state.tactical) checkOver(state);
    else {
        // A dance: the friend goes next, and then the order goes on from the dancer.
        if (state.resumeAt !== undefined) { state.turn = state.resumeAt; delete state.resumeAt; }
        const next = state.encore ? state.order.indexOf(state.encore) : -1;
        delete state.encore;
        if (next >= 0 && !checkOver(state)) { state.resumeAt = state.turn; state.turn = next; } else advance(state);
    }
    state.justFled = null;
}

/** The line in the log for a turn somebody could not take. */
export function lostTurn(fighter, bound) {
    return {
        actor: fighter.id, skip: true, ...(bound ? { heldFast: true } : { stunned: true }),
        reason: bound ? `${fighter.name} is bound and cannot act.` : `${fighter.name} is stunned and loses the turn.`,
    };
}

/** On a map: this fighter's turn ends without an action (they moved, or waited). Nothing is written in the log. */
export function passTurn(state, id) {
    const actor = state?.fighters?.[id];
    if (!state || state.over || !actor || actor.down) return false;
    endTurn(state, actor);
    return true;
}

/** A whole side gives up at once: they yield (a spar) or fall back (a fight). */
export function concede(state, side, reason) {
    if (!state || state.over) return false;
    const left = livingOf(state, side);
    for (const f of left) f.down = true;
    if (left.length) jot(state, { actor: left[0].id, skip: true, reason: reason || `${left[0].name}'s side gives up the field.` });
    return checkOver(state);
}

/**
 * What a brace and the wards of whoever is struck leave of a lesser blow: one at the edge of an area, or an answer on a
 * map. The dodge is kept for a blow meant for them.
 * @returns {{ damage: number, blocked: number, notes: string[] }} blocked as a share
 */
function softened(state, attacker, struck, damage) {
    const notes = [];
    let blocked = 0;
    if (!(damage > 0)) return { damage, blocked, notes };
    if (struck.shield > 0) { blocked = struck.shield; struck.shield = 0; struck.shieldStore = 0; notes.push('braced'); }
    for (const ab of passivesFor(activeAbilities(struck), 'defend', state.mode, struck.view)) {
        const ward = Number(ab.effect?.block) || 0;
        if (!(ward > 0) || !fires(ab, struck.view, attacker.view, state.rng)) continue;
        blocked = Math.max(blocked, Math.min(1, ward));
        notes.push(ab.label);
    }
    return { damage: Math.round(damage * (1 - blocked)), blocked, notes };
}

/**
 * On a map: the one who was attacked strikes back, with the best attack that costs nothing and reaches. A blow of
 * its own, with no follow-up and no turn spent. Nothing when they cannot (down, stunned, bound, out of reach).
 * @returns {object[]} the events, already in the log
 */
export function counterStrike(type, state, fromId, toId) {
    const from = state?.fighters?.[fromId];
    const to = state?.fighters?.[toId];
    if (!from || !to || state.over || from.down || to.down || isHelpless(from)) return [];
    if (bodyOf(activeAbilities(from))?.slow) return [];
    const back = offeredActions(type, from.view, from.weapon, [], state.mode, from.loadout)
        .find(x => !x.self && !(x.cost?.amount) && inReach(state, from, to, x));
    if (!back) return [];
    const r = resolveAttack(type, from.view, to.view, blowOf(from, back), { holds: to.holds, rng: state.rng, diff: playerDiff(state, from) + effectHit(from, to), gear: back.gear });
    const soft = softened(state, from, to, r.damage);
    const met = meetBody(state, from, to, back, r.band, soft.damage);
    const applied = applyDamage(to, met ? met.damage : soft.damage, state.mode);
    const weapon = struckWith(from, back);
    const poisoned = envenom(state, to, weapon, applied.taken);
    const drained = weapon?.drain && state.mode !== 'spar' ? healPoints(from, applied.taken * weapon.drain) : 0;
    const event = {
        actor: from.id, target: to.id, action: back.key, label: back.label, counter: true, answered: true,
        ...(back.prof ? { prof: back.prof } : {}),
        weapon: from.weaponName || '', follow: false, band: r.band, total: r.total, natural: r.natural,
        damage: soft.damage, advantage: r.element ? [...r.advantage.labels, r.element.label] : r.advantage.labels,
        pool: applied.pool, taken: applied.taken, down: applied.down, passives: soft.notes, blocked: Math.round(soft.blocked * 100), healed: 0, drained,
        ...(poisoned ? { poisoned: true } : {}),
        ...(met ? met.note : {}),
    };
    jot(state, event);
    checkOver(state);
    return [event];
}

/**
 * Starts a fight.
 *
 * @param {object} type World type.
 * @param {{ id: string, name: string, side: 'player'|'foe', data: object, weapon?: object }[]} people
 * @param {{ seed?: number, rng?: () => number, mode?: 'spar'|'fight', diff?: number, poolScale?: number,
 *   crowding?: boolean, aiFlee?: boolean }} [opts]
 *   diff is the player's edge. It is added to their rolls and taken off their opponent's.
 *   crowding turns on the crowding rule (crowdPenalty); aiFlee lets computer-run fighters run away
 *   (wantsToFlee). Both are off unless given.
 */
export function startFight(type, people, opts = {}) {
    const seed = (Number(opts.seed) || 0) >>> 0;
    const rng = typeof opts.rng === 'function' ? opts.rng : mulberry32(seed || 1);
    const mode = opts.mode === 'fight' ? 'fight' : 'spar';
    const fighters = {};
    const rolled = [];
    const poolScale = Number(opts.poolScale) > 0 ? Number(opts.poolScale) : 1;
    for (const p of people) {
        const view = project(p.data, type);
        // Pools are sized for the fight's intended length. Health shows as a percentage, so this never reads as a bigger number.
        if (poolScale !== 1) {
            for (const role of ['health', 'guard', 'armor']) {
                const pool = view.pools[role];
                if (!pool) continue;
                pool.max = Math.max(1, Math.round(pool.max * poolScale));
                pool.cur = pool.cur > 0 ? Math.min(pool.max, Math.max(1, Math.round(pool.cur * poolScale))) : 0;
            }
        }
        const loadout = resolveLoadout(type, p.weapon ? p.data : drawWeapon(type, p.data, mode, { basic: p.basic }), { weapon: p.weapon });
        const gearActions = buildGearActions(type, loadout);
        // What comes with a class, or with training, is theirs without being picked.
        const picked = resolveAbilities(type, p.data?.abilities);
        for (const ab of classAbilities(type, p.data?.meta?.classCustom || view.meta?.class)) if (!picked.some(x => x.id === ab.id)) picked.push(ab);
        picked.push(...sharedAbilities(type, view, p.name, picked));
        const gated = gatedAbilities(gearRules(type), abilityList(type), picked, loadout);
        const fighter = {
            id: p.id, name: p.name, side: p.side === 'player' ? 'player' : 'foe', view, down: false, ...(p.boss ? { boss: true } : {}),
            // A fighter who holds gear but was given no old-style weapon still names a proficiency, so the
            // weapon is the attack and the world's other basic attacks are not offered beside it.
            weapon: p.weapon || (loadout.main.default ? null : { name: loadout.main.name, prof: loadout.main.prof, power: 0 }),
            loadout, gearActions,
            // What they hold, in words, for the screen and the report: only when they really hold something.
            weaponName: loadout.main.default ? (p.weapon?.name || '') : weaponName(loadout),
            abilities: gated.filter(ab => !Array.isArray(ab.modes) || ab.modes.includes(mode)),
            shield: 0,
            stored: 0,
            evade: 0,
            healUses: 0,
            // How this fighter chooses when the computer plays them (see combat-style.js), and the
            // turn counters that limit bracing and dodging.
            style: resolveStyle(view, p.data?.style, { class: view.meta?.class }),
            turns: 0,
            defHistory: [],
            opening: null,
            sig: JSON.stringify([p.data?.stats, p.data?.meta, p.data?.profs, p.data?.abilities, p.weapon, loadout.main, loadout.off, loadout.focus]),
            // Fork: lasting effects, a stun, running away, a form, and the belt's uses for this fight.
            effects: [],
            stun: 0,
            fled: false,
            fleeTries: 0,
            form: null,
            toolUses: Object.fromEntries((loadout.tools || []).map(t => [t.itemId, Math.max(0, Number(t.uses) || 0)])),
        };
        // What they fight with, for rules between weapons: the one they would strike back with.
        fighter.holds = offeredActions(type, view, fighter.weapon, [], mode, loadout).find(a => !a.self && !(a.cost?.amount))?.prof || '';
        fighter.plain = { view, sig: fighter.sig, data: p.data };
        fighter.refresh = () => rally(type, fighter);
        // A blade that is let loose in a fight starts it sealed.
        const steps = releaseSteps(type, loadout, picked.find(a => a.release)?.release);
        if (steps.length) {
            const ladder = loadout.main.ladder;
            fighter.release = { steps, last: steps.length > 1 ? steps[steps.length - 1].id : '', round: 0, ladder, picked, weapon: p.weapon, mode, sig: fighter.sig, data: p.weapon ? p.data : drawWeapon(type, p.data, mode, { basic: p.basic }) };
            holdAt(type, fighter, gearRules(type).ladders[ladder].release.from, '');
        }
        const turns = !steps.length && picked.find(a => a.turns)?.turns;
        if (turns) {
            const id = turns.id || 'form';
            fighter.release = { steps: [{ id, label: turns.label }], last: id, form: { ...turns, id }, round: 0, picked, mode, sig: fighter.sig, data: p.data || {} };
            fighter.abilities = fighter.abilities.filter(a => !a.turns);
        }
        if (mode === 'spar' && view.pools.guard) fighter.down = view.pools.guard.cur <= 0;
        else fighter.down = (view.pools.health?.cur ?? 1) <= 0;
        fighters[p.id] = fighter;
        rolled.push({ id: p.id, init: rollInitiative(type, view, rng) });
    }
    rolled.sort((a, b) => b.init - a.init || String(a.id).localeCompare(String(b.id)));
    const state = {
        typeId: type.id,
        poolScale,
        woundsStay: Boolean(opts.woundsStay),
        mode,
        diff: Number(opts.diff) || 0,
        seed,
        rng,
        round: 1,
        order: rolled.map(r => r.id),
        initiative: Object.fromEntries(rolled.map(r => [r.id, r.init])),
        turn: 0,
        fighters,
        log: [],
        over: null,
        // Fork: rules a fight is started with. Both off unless asked for, so older fights replay the same.
        crowding: Boolean(opts.crowding),
        aiFlee: Boolean(opts.aiFlee),
        engaged: null,
        turnNo: 0,
        justFled: null,
    };
    const first = rolled.findIndex(r => !fighters[r.id].down);
    state.turn = first < 0 ? 0 : first;
    checkOver(state);
    return state;
}

function playerDiff(state, actor) {
    return actor.side === 'player' ? state.diff : -state.diff;
}

/** Puts back a number of health points, up to the maximum. Returns what was gained. */
function healPoints(fighter, points) {
    const pool = fighter.view.pools.health;
    if (!pool) return 0;
    const gain = Math.max(0, Math.min(pool.max - pool.cur, Math.round(points)));
    pool.cur += gain;
    return gain;
}

function healFighter(fighter, share) {
    const pool = fighter.view.pools.health;
    if (!pool || !(share > 0)) return 0;
    const gain = Math.max(0, Math.min(pool.max - pool.cur, Math.round(pool.max * share)));
    pool.cur += gain;
    return gain;
}

/**
 * One combatant's action: pay, strike, and a follow-up when the type allows and the target
 * is still standing. Then the turn passes.
 *
 * Abilities go through here too: a chosen one is an action named "ability:<id>", and passives
 * roll from the fight's own random source after the attack roll, so a seed still replays.
 *
 * @returns {{ ok: boolean, reason?: string, events?: object[] }}
 */
export function takeTurn(type, state, actionKey, targetId) {
    if (!state || state.over) return { ok: false, reason: 'The fight is over.' };
    const actor = currentActor(state);
    if (!actor) return { ok: false, reason: 'Nobody is left to act.' };
    if (String(actionKey).startsWith('tool:')) return useTool(type, state, actor, String(actionKey).slice(5), targetId);
    if (actionKey === RELEASE) return letLoose(type, state, actor);
    if (actionKey === 'guard') return guardAlly(state, actor, targetId);
    const support = supportActions(activeAbilities(actor)).find(a => a.key === actionKey);
    if (support) return supportAlly(type, state, actor, support, targetId);
    const action = actor.gearActions?.byKey.get(actionKey)
        || [...(type.actions || []), ...abilityActions(activeAbilities(actor), state.mode)].find(a => a.key === actionKey)
        || (actionKey === 'unarmed' ? unarmedAction(type, actor.view) : null)
        || genericActions('fight', actor).find(a => a.key === actionKey);
    if (!action) {
        const held = String(actionKey).startsWith('ability:') && actor.abilities.find(x => `ability:${x.id}` === actionKey);
        if (held && state.mode === 'spar' && heals(held)) return { ok: false, reason: 'There is no healing in a spar.' };
        return { ok: false, reason: 'That is not an action.' };
    }
    if (!canPay(actor.view, action)) return { ok: false, reason: 'Not enough left to pay for that.' };
    if (action.self && state.mode === 'spar' && Number(action.effect?.heal) > 0) {
        return { ok: false, reason: 'There is no healing in a spar.' };
    }
    const target = action.self ? actor : state.fighters[targetId];
    if (!action.self && (!target || target.side === actor.side || target.down)) {
        return { ok: false, reason: 'Pick someone still standing on the other side.' };
    }
    if (!action.self && !inReach(state, actor, target, action)) return { ok: false, reason: 'They are out of reach.' };
    const opened = [];
    const defensive = Boolean(action.generic && (action.key === 'defend' || action.key === 'evade'));
    if (defensive) {
        const lock = defensiveLocked(actor);
        if (lock) return { ok: false, reason: lock };
    }
    if (actor.cuts > 0 || actor.holding || bodyOf(activeAbilities(actor))) {
        const first = [];
        mendBody(state, actor, first);
        if (actor.holding && biteDown(state, actor, first)) {
            actor.turns = (actor.turns || 0) + 1;
            jot(state, ...first);
            endTurn(state, actor);
            return { ok: true, events: first };
        }
        opened.push(...first);
    }
    // A dodge or a brace lasts until this fighter next acts; an opening from a dodge is spent on this turn's attack.
    actor.evade = 0;
    const turnIndex = actor.turns || 0;
    actor.turns = turnIndex + 1;
    if (defensive) (actor.defHistory ||= []).push(turnIndex);
    const opening = !action.self ? actor.opening : null;
    if (!action.self) actor.opening = null;

    const events = [...opened];
    const foeView = action.self ? actor.view : target.view;

    // The turn opens: passives that heal.
    if (state.mode !== 'spar') {
        for (const ab of passivesFor(activeAbilities(actor), 'turnStart', state.mode, actor.view)) {
            if (!fires(ab, actor.view, foeView, state.rng)) continue;
            const gain = healFighter(actor, Number(ab.effect?.heal));
            if (gain > 0) events.push({ actor: actor.id, target: actor.id, passive: true, label: ab.label, healed: gain, pool: 'health', band: '', taken: 0, down: false });
        }
    }

    spend(actor, action);

    if (action.self) {
        const block = Number(action.effect?.block) || 0;
        let healed = 0;
        if (block > 0) { actor.shield = Math.max(actor.shield, Math.min(1, block)); actor.shieldStore = Number(action.effect?.store) || 0; }
        const evade = Number(action.effect?.evade) || 0;
        if (evade > 0) actor.evade = Math.min(1, evade);
        if (action.key === 'heal') actor.healUses = (actor.healUses || 0) + 1;
        if (Number(action.effect?.heal) > 0) healed = healFighter(actor, Number(action.effect.heal));
        // Catching your breath does not draw poison out; an ability that heals does.
        const cured = healed > 0 && action.key !== 'heal' && cleanse(actor);
        // A form: from now on their abilities are the form's (see formAbilities).
        if (action.form) actor.form = { ...action.form };
        events.push({
            actor: actor.id, target: actor.id, action: action.key, label: action.label, ability: true,
            ...(action.prof ? { prof: action.prof } : {}),
            healed, braced: block > 0 ? block : 0, ...(evade > 0 ? { evading: evade } : {}), pool: 'health', band: '', taken: 0, down: false,
            ...(action.form ? { form: action.form.label } : {}), ...(cured ? { cured: true } : {}),
        });
        jot(state, ...events);
        endTurn(state, actor);
        return { ok: true, events };
    }

    const followMult = Number(type.resolution?.followUpMult) || 1;
    // hand: 'off' is the second blade of a pair (or a separate off-hand weapon): a lesser strike.
    const aimed = target;
    const strike = (follow, hand = 'main') => {
        // A friend standing guard steps in: the blow is rolled against them (their defense, their brace, their
        // defending abilities) and lands on them. Looked at again for every strike, so a follow-up finds them gone if they fell.
        const target = guardianOf(state, aimed) || aimed;
        const off = hand === 'off' ? actor.gearActions?.off : null;
        const edge = teamEdge(type, state, actor);
        // Crowding and lasting effects: both 0 in a fight that has neither, so the roll is as it was.
        const press = crowdPenalty(type, state, actor, target) + effectHit(actor, target) + (opening ? opening.hit : 0);
        // Specials of the Luna and Sol sort are settled before the blow, and it carries one of them at most.
        const first = [];
        for (const ab of passivesFor(activeAbilities(actor), 'attack', state.mode, actor.view).filter(goesFirst)) {
            if (ab.proc && first.some(x => x.proc)) continue;
            if (fires(ab, actor.view, target.view, state.rng)) first.push(ab);
        }
        const ignored = Math.max(0, ...first.map(ab => Number(ab.effect?.ignoreDef) || 0));
        const dealt = blowOf(actor, action, off, ignored);
        const result = resolveAttack(type, actor.view, target.view, dealt, { holds: target.holds, rng: state.rng, diff: playerDiff(state, actor) + edge.hit + press + (bodyFor(actor, target) ? weakHit(target, bodyFor(actor, target), action) : 0), gear: off ? off.gear : action.gear });
        let damage = result.damage;
        const notes = [];
        let braceUsed = false;
        let dodgedBlow = false;
        // A dodge in hand: one chance to turn the blow aside completely.
        if (damage > 0 && target.evade > 0) {
            const dodged = state.rng() < target.evade;
            target.evade = 0;
            // A clean dodge leaves the attacker off balance: the dodger's next attack finds an opening.
            if (dodged) { damage = 0; notes.push('evaded'); target.opening = { hit: 3, mult: 1.25 }; dodgedBlow = true; }
        }
        let blocked = 0;
        const weapon = struckWith(actor, action, off);
        let drain = (Number(action.effect?.drain) || 0) + (weapon?.drain || 0);
        let firedDefend = [];
        let kept = 0;
        let paid = 0;
        let bound = false;
        if (damage > 0) {
            let mult = blowMult(action.effect, actor.view) * (follow ? followMult : 1) * edge.mult * (opening ? opening.mult : 1);
            for (const ab of passivesFor(activeAbilities(actor), 'attack', state.mode, actor.view)) {
                if (goesFirst(ab) ? !first.includes(ab) : !fires(ab, actor.view, target.view, state.rng)) continue;
                mult *= blowMult(ab.effect, actor.view);
                drain += Number(ab.effect?.drain) || 0;
                notes.push(ab.label);
            }
            paid = payoutOf(action.effect, actor);
            if (paid > 0) actor.stored = 0;
            damage = Math.max(1, Math.round(damage * mult + paid));
            const whole = damage;
            let keeps = 0;
            if (target.shield > 0) { blocked = target.shield; keeps = target.shieldStore || 0; target.shield = 0; target.shieldStore = 0; notes.push('braced'); braceUsed = true; }
            // Each defending passive is rolled once; what it does (block, heal, counter) all follows from that roll.
            firedDefend = passivesFor(activeAbilities(target), 'defend', state.mode, target.view)
                .filter(ab => fires(ab, target.view, actor.view, state.rng));
            for (const ab of firedDefend) {
                const share = Number(ab.effect?.block) || 0;
                if (share > 0) { blocked = Math.max(blocked, Math.min(1, share)); keeps = Math.max(keeps, Number(ab.effect?.store) || 0); notes.push(ab.label); }
            }
            if (blocked > 0) damage = Math.round(damage * (1 - blocked));
            if (keeps > 0) kept = keepBlow(target, (whole - damage) * keeps);
        }
        const met = meetBody(state, actor, target, action, result.band, damage);
        if (met) damage = met.damage;
        const applied = applyDamage(target, damage, state.mode);
        if (target.down && target.holding) letGo(state, target);
        let seized = false;
        if (applied.taken > 0 && !target.down && Number(action.effect?.grab) > 0 && !actor.holding && !target.held && !bodyOf(activeAbilities(target)) && state.rng() < Number(action.effect.grab)) {
            actor.holding = target.id;
            actor.bite = Number(action.effect.bite) || 0.5;
            target.held = actor.id;
            target.stun = Math.max(target.stun || 0, 1);
            seized = true;
        }
        if (applied.taken > 0 && !target.down && Number(action.effect?.bind) > 0 && canBeBound(target) && state.rng() < Number(action.effect.bind)) {
            addEffect(state, target, { type: 'bind', left: 1 });
            bound = true;
        }
        const poisoned = envenom(state, target, weapon, applied.taken);
        let healed = 0;
        let drained = 0;
        if (state.mode !== 'spar' && damage > 0) {
            if (drain > 0) drained = healPoints(actor, damage * drain);
            if (!target.down) {
                for (const ab of firedDefend) {
                    if (!heals(ab)) continue;
                    healed += healFighter(target, Number(ab.effect.heal));
                    if (!notes.includes(ab.label)) notes.push(ab.label);
                }
            }
        }
        events.push({
            actor: actor.id, target: target.id, action: action.key, label: off ? off.name : action.label,
            ...(action.prof ? { prof: action.prof } : {}),
            // A weapon attack is already named after the weapon; other actions keep the weapon beside them.
            weapon: actor.weaponName || '', follow, band: result.band,
            ...(action.element && !off ? { element: action.element } : {}),
            ...(action.weapon ? { tier: actor.loadout.main.tierLabel } : {}),
            ...(off ? { offhand: true, ...(off.again ? { twice: true } : {}) } : {}),
            ...(result.gearCrit ? { gearCrit: true } : {}), total: result.total, natural: result.natural,
            damage, margin: result.margin, advantage: result.element ? [...result.advantage.labels, result.element.label] : result.advantage.labels,
            pool: applied.pool, taken: applied.taken, down: applied.down,
            passives: notes, blocked: Math.round(blocked * 100), healed, drained,
            ...(damage > 0 && dealt.ignoreDef > 0 ? { ignored: Math.round(dealt.ignoreDef * 100) } : {}),
            ...(opening ? { opening: true } : {}),
            ...(dodgedBlow ? { evaded: true } : {}),
            ...(kept > 0 ? { stored: Math.round(weightOf(target) * 100) } : {}),
            ...(paid > 0 ? { paid: true } : {}),
            ...(bound ? { bound: true } : {}),
            ...(poisoned ? { poisoned: true } : {}),
            ...(seized ? { seized: true } : {}),
            ...(met ? met.note : {}),
            ...(target !== aimed ? { guarded: aimed.id } : {}),
        });
        // A brace that turned a blow aside is answered at once: a riposte at the defender's own best free attack.
        if (braceUsed && result.damage > 0 && !target.down && !actor.down && !isBound(target)) {
            const back = offeredActions(type, target.view, target.weapon, [], state.mode, target.loadout).find(x => !x.self && !(x.cost?.amount) && inReach(state, target, actor, x));
            if (back) {
                const r = resolveAttack(type, target.view, actor.view, blowOf(target, back), { holds: actor.holds, rng: state.rng, diff: playerDiff(state, target) + effectHit(target, actor), gear: back.gear });
                const dealt = r.damage > 0 ? Math.max(1, Math.round(r.damage * 0.6)) : 0;
                const hitBack = applyDamage(actor, bodyFor(target, actor) ? 0 : dealt, state.mode);
                events.push({
                    actor: target.id, target: actor.id, action: back.key, label: 'Riposte', counter: true, riposte: true,
                    ...(back.prof ? { prof: back.prof } : {}),
                    weapon: target.weaponName || '', follow: false, band: r.band, total: r.total, natural: r.natural,
                    damage: dealt, advantage: [], pool: hitBack.pool, taken: hitBack.taken, down: hitBack.down,
                    passives: [], blocked: 0, healed: 0, drained: 0,
                });
            }
        }
        // A counter: the one who was struck hits back at once, with the best attack that costs nothing.
        // Not at someone a riposte has just put down.
        if (damage > 0 && !target.down && !actor.down && !isBound(target)) {
            for (const ab of firedDefend) {
                const strength = Number(ab.effect?.counter) || 0;
                if (!(strength > 0)) continue;
                const back = offeredActions(type, target.view, target.weapon, [], state.mode, target.loadout).find(x => !x.self && !(x.cost?.amount) && inReach(state, target, actor, x));
                if (!back) continue;
                const r = resolveAttack(type, target.view, actor.view, blowOf(target, back), { holds: actor.holds, rng: state.rng, diff: playerDiff(state, target) + effectHit(target, actor), gear: back.gear });
                const dealt = r.damage > 0 ? Math.max(1, Math.round(r.damage * strength)) : 0;
                const hitBack = applyDamage(actor, bodyFor(target, actor) ? 0 : dealt, state.mode);
                events.push({
                    actor: target.id, target: actor.id, action: back.key, label: ab.label, counter: true,
                    ...(back.prof ? { prof: back.prof } : {}),
                    weapon: back.weapon ? '' : (target.weaponName || ''), follow: false, band: r.band, total: r.total, natural: r.natural,
                    damage: dealt, advantage: [], pool: hitBack.pool, taken: hitBack.taken, down: hitBack.down,
                    passives: [], blocked: 0, healed: 0, drained: 0,
                });
                break;
            }
        }
    };
    strike(false);
    // A second blade and a follow-up are part of the same pass at a body: one pass, one cut.
    const pass = Boolean(bodyFor(actor, target));
    if (!pass && action.weapon && actor.gearActions?.off && !target.down && !actor.down) strike(false, 'off');
    if (!pass && !target.down && !actor.down && grantsFollowUp(type, actor.view, target.view, state.rng)) strike(true);
    if (areaOf(action) && !actor.down) {
        // Everybody else it catches: a blow of its own for each, the lesser for being at the edge of it.
        const share = areaOf(action).share;
        const blow = splashAction(action);
        const edge = teamEdge(type, state, actor);
        for (const other of areaTargets(state, actor, aimed, action)) {
            // Somebody who stepped in front of the blow has had theirs.
            if (events.some(e => e.actor === actor.id && e.target === other.id)) continue;
            const body = bodyFor(actor, other);
            const r = resolveAttack(type, actor.view, other.view, blowOf(actor, blow), { holds: other.holds, rng: state.rng, diff: playerDiff(state, actor) + edge.hit + effectHit(actor, other) + (opening ? opening.hit : 0), gear: action.gear });
            let damage = r.damage > 0 ? Math.max(1, Math.round(r.damage * blowMult(blow.effect, actor.view) * edge.mult * (opening ? opening.mult : 1) * share)) : 0;
            const soft = softened(state, actor, other, damage);
            const { notes, blocked } = soft;
            damage = soft.damage;
            const met = body ? meetBody(state, actor, other, blow, r.band, damage) : null;
            if (met) damage = met.damage;
            const applied = applyDamage(other, damage, state.mode);
            if (other.down && other.holding) letGo(state, other);
            events.push({
                actor: actor.id, target: other.id, action: action.key, label: action.label, splash: true,
                ...(action.prof ? { prof: action.prof } : {}), ...(action.element ? { element: action.element } : {}),
                weapon: '', follow: false, band: r.band, total: r.total, natural: r.natural, damage, margin: r.margin, advantage: [],
                pool: applied.pool, taken: applied.taken, down: applied.down,
                passives: notes, blocked: Math.round(blocked * 100), healed: 0, drained: 0, ...(met ? met.note : {}),
            });
        }
    }
    if (!state.tactical) events.push(...weaponPrice(state, actor, action));
    engage(state, actor, target);
    jot(state, ...events);
    endTurn(state, actor);
    return { ok: true, events };
}

/** Who is standing guard over this fighter right now, or null. */
export function guardianOf(state, fighter) {
    if (!fighter) return null;
    for (const id of state.order) {
        const f = state.fighters[id];
        if (f && f.id !== fighter.id && f.side === fighter.side && !f.down && !f.fled && f.guarding?.id === fighter.id && inReach(state, f, fighter, { key: 'guard' })) return f;
    }
    return null;
}

/**
 * Guard a friend: a turn spent standing in front of them. Until the guard next acts, every blow aimed at the friend is
 * rolled against the guard instead - the same roll as any attack, the attacker against the one who chose to guard, with
 * their defense and their defending abilities - and the first of them meets a brace as well. The lock on braces and
 * dodges applies, because this is one.
 *
 * @returns {{ ok: boolean, reason?: string, events?: object[] }}
 */
function guardAlly(state, actor, allyId) {
    const ally = state.fighters[allyId];
    if (!ally || ally.id === actor.id || ally.side !== actor.side || ally.down || ally.fled) {
        return { ok: false, reason: 'Pick a friend who is still standing.' };
    }
    if (!inReach(state, actor, ally, { key: 'guard' })) return { ok: false, reason: 'Stand next to them to guard them.' };
    const lock = defensiveLocked(actor);
    if (lock) return { ok: false, reason: lock };
    actor.evade = 0;
    const turnIndex = actor.turns || 0;
    actor.turns = turnIndex + 1;
    (actor.defHistory ||= []).push(turnIndex);
    const block = defendShare(actor.view);
    actor.shield = Math.max(actor.shield || 0, block);
    actor.guarding = { id: ally.id, fresh: true };
    const events = [{
        actor: actor.id, target: ally.id, action: 'guard', label: 'Guard', guard: true, braced: block,
        pool: 'health', band: '', taken: 0, down: false,
    }];
    jot(state, ...events);
    endTurn(state, actor);
    return { ok: true, events };
}

/** What a fighter can do for a friend, whether or not one is near. */
export const supportsOf = (fighter, mode = 'fight') => supportActions(activeAbilities(fighter)).filter(a => mode !== 'spar' || !(a.effect.heal > 0));

/** Writes events into the fight's log, each with the round it happened in, so the report can tell one round from the next. */
export function jot(state, ...events) {
    for (const e of events) { if (e.round === undefined) e.round = state.round; state.log.push(e); }
}

/** Why this cannot be done for that friend, or '' when it can. */
export function supportBlocked(state, actor, action, ally) {
    if (!ally || ally.id === actor.id || ally.side !== actor.side || ally.down || ally.fled) return 'Pick a friend who is still standing.';
    if (!canPay(actor.view, action)) return 'Not enough left to pay for that.';
    if (!inReach(state, actor, ally, action)) return action.range?.[1] > 1 ? 'They are too far away.' : 'Stand next to them first.';
    if (action.effect.move) {
        if (typeof state.shiftFor !== 'function') return 'That needs a battlefield map.';
        if (ally.held) return `${ally.name} is held fast.`;
        if (bodyOf(activeAbilities(ally))) return `${ally.name} is too big to move.`;
        if (!state.shiftFor(actor.id, ally.id, action.effect.move)) return 'There is no room for that here.';
    }
    if (action.effect.heal > 0) {
        if (state.mode === 'spar') return 'There is no healing in a spar.';
        if (healthShare(ally) >= 1 && !action.effect.buff && !action.effect.again) return `${ally.name} is not hurt.`;
    }
    if (action.effect.again) {
        if (refreshes(ally.abilities)) return `${ally.name} is a dancer too: nobody can dance for them.`;
        if (ally.stun > 0) return `${ally.name} is stunned.`;
        if (isBound(ally)) return `${ally.name} is bound.`;
        if (typeof state.hasActed === 'function' && !state.hasActed(ally.id)) return `${ally.name} has not acted yet.`;
        if (state.resumeAt !== undefined) return 'One dance at a time.';
    }
    return '';
}

/** Below this share of their health somebody on a computer-run healer's side is mended first. */
export const MEND_AT = 0.5;

/** The healing that is worth it for a friend: the smallest that fills them up, else the strongest. Null when none can be paid for. */
export function mendFor(actor, ally) {
    const lost = 1 - healthShare(ally);
    const can = supportsOf(actor).filter(a => a.effect.heal > 0 && canPay(actor.view, a)).sort((a, b) => a.effect.heal - b.effect.heal);
    return can.find(a => a.effect.heal >= lost) || can[can.length - 1] || null;
}

/** A turn spent on a friend: healing closes their wounds, a rally raises their stats until their next turn is over, a dance has them act again. */
function supportAlly(type, state, actor, action, allyId) {
    const ally = state.fighters[allyId];
    const reason = supportBlocked(state, actor, action, ally);
    if (reason) return { ok: false, reason };
    actor.evade = 0;
    actor.turns = (actor.turns || 0) + 1;
    spend(actor, action);
    const healed = healFighter(ally, Number(action.effect.heal) || 0);
    const cured = healed > 0 && cleanse(ally);
    const buff = action.effect.buff || null;
    if (buff) { addEffect(state, ally, { type: 'buff', buff: { ...buff }, label: action.label, left: 1 }); ally.refresh(); }
    if (action.effect.again && !state.tactical) state.encore = ally.id;
    const moved = action.effect.move ? state.shiftFor(actor.id, ally.id, action.effect.move, true) : null;
    const names = buff ? Object.entries(buff).map(([id, n]) => ({ id, name: (type.stats || []).find(s => s.id === id)?.abbr || id.toUpperCase(), n })) : [];
    const events = [{
        actor: actor.id, target: ally.id, action: action.key.replace(/^mend:/, 'ability:'), label: action.label, support: true, buffs: names, again: Boolean(action.effect.again), ...(healed > 0 ? { healed } : {}), ...(cured ? { cured: true } : {}),
        ...(moved ? { move: action.effect.move, moved } : {}),
        pool: 'health', band: '', taken: 0, down: false,
    }];
    jot(state, ...events);
    endTurn(state, actor);
    return { ok: true, events };
}

/**
 * Whether a computer-run fighter would rather help a friend, in a fight without a map: healing for one who is badly hurt, a dance for somebody who hits harder
 * than they do, now and then a rally for one who has none. Nothing is rolled for those who can do neither.
 */
function chooseSupport(type, state, actor) {
    const acts = supportsOf(actor);
    if (!acts.length || state.tactical) return null;
    const foes = livingOf(state, otherSide(actor.side));
    const friends = livingOf(state, actor.side).filter(f => f.id !== actor.id && !f.fled);
    if (!foes.length || !friends.length) return null;
    if (state.mode !== 'spar') {
        const worst = friends.filter(f => healthShare(f) < MEND_AT).sort((a, b) => healthShare(a) - healthShare(b))[0];
        const mend = worst && mendFor(actor, worst);
        // Not when one more blow would end a foe: that spares more than it costs.
        const ends = mend && foes.some(foe => bestExpected(type, actor, foe, playerDiff(state, actor), state.mode) >= (foe.view.pools.health?.cur ?? Infinity));
        if (mend && !ends && !supportBlocked(state, actor, mend, worst)) return { action: mend, targetId: worst.id };
    }
    const worth = (f) => Math.max(...foes.map(foe => bestExpected(type, f, foe, playerDiff(state, f), state.mode)));
    const mine = worth(actor);
    const best = friends.map(f => ({ f, v: worth(f) })).sort((a, b) => b.v - a.v)[0];
    if (best.v <= mine) return null;
    const dance = acts.find(a => a.effect.again && !supportBlocked(state, actor, a, best.f));
    if (dance) return { action: dance, targetId: best.f.id };
    const rallies = acts.filter(a => a.effect.buff && !supportBlocked(state, actor, a, best.f));
    if (!rallies.length || Object.keys(rallied(best.f)).length || state.rng() >= 0.4) return null;
    return { action: rallies[Math.floor(state.rng() * rallies.length)], targetId: best.f.id };
}

/** Passes the turn when a combatant has nothing they can do. */
export function skipTurn(state, reason) {
    if (!state || state.over) return { ok: false, reason: 'The fight is over.' };
    const actor = currentActor(state);
    jot(state, { actor: actor?.id, skip: true, reason: reason || 'Cannot act.' });
    endTurn(state, actor);
    return { ok: true };
}

/* ---- tools on the belt (fork) ------------------------------------------------------- */

const OFFENSIVE = new Set(['damage', 'blind', 'stun']);

/**
 * The belt as turn choices for one fighter: a `tool:<itemId>` action per tool, with how many uses
 * are left in this fight and whether it can be used now. Uses are counted per fight: the belt is
 * full again for the next one, and nothing is written back to the sheet. No tool works in a spar.
 * @returns {{ key: string, itemId: string, label: string, name: string, verb: string, effect: object,
 *   uses: number, usable: boolean, reason: string, needsTarget: boolean }[]}
 */
export function toolActions(state, fighter) {
    const out = [];
    for (const t of fighter?.loadout?.tools || []) {
        const uses = Number(fighter.toolUses?.[t.itemId]) || 0;
        const e = t.effect || {};
        let reason = '';
        if (state?.mode === 'spar') reason = 'Tools stay on the belt in a spar.';
        else if (uses <= 0) reason = 'Used up for this fight.';
        else if (e.type === 'heal' && !needsHealing(state, fighter, e)) reason = 'Nobody it would help is hurt.';
        out.push({
            key: `tool:${t.itemId}`, itemId: t.itemId, label: t.name, name: t.name, verb: t.verb || 'uses', effect: e,
            uses, usable: !reason, reason, needsTarget: OFFENSIVE.has(e.type) && (e.area || 'one') === 'one', tool: true,
        });
    }
    return out;
}

function needsHealing(state, fighter, e) {
    const who = e.area === 'self' || !e.area ? [fighter] : livingOf(state, fighter.side);
    return who.some(f => { const h = f.view.pools.health; return h && h.cur < h.max; });
}

/** A tool's chance (0 to 100): a number, a formula over a (the user) and d (the target), or sure. */
function toolChance(e, user, target) {
    if (e.chance === undefined || e.chance === null || e.chance === '') return 100;
    const pct = typeof e.chance === 'string' ? abilityChance(e.chance, user.view, target.view) : Number(e.chance);
    return Math.max(0, Math.min(100, Number(pct) || 0));
}

/** The channel a thrown tool hits through: the world's first (its physical one). */
const toolChannel = (type) => (type.channels || [])[0]?.id;

/**
 * Uses a tool from the belt in place of an attack. Damage tools roll like a blow with the tool's
 * power and no weapon; blind and stun roll their chance; smoke covers the user's side (harder to
 * hit, easier to get away); a salve heals. Then the turn passes.
 */
function useTool(type, state, actor, itemId, targetId) {
    const tool = toolActions(state, actor).find(t => t.itemId === itemId);
    if (!tool) return { ok: false, reason: 'That is not on the belt.' };
    if (!tool.usable) return { ok: false, reason: tool.reason };
    const e = tool.effect;
    const area = e.area || 'one';
    let targets;
    if (OFFENSIVE.has(e.type)) {
        if (area === 'one') {
            const t = state.fighters[targetId];
            if (!t || t.side === actor.side || t.down) return { ok: false, reason: 'Pick someone still standing on the other side.' };
            targets = [t];
        } else targets = livingOf(state, otherSide(actor.side));
    } else targets = area === 'self' ? [actor] : livingOf(state, actor.side);
    targets = targets.filter(t => t === actor || inReach(state, actor, t, tool));
    if (!targets.length) return { ok: false, reason: 'Nobody is in reach of that.' };

    actor.toolUses[itemId] = Math.max(0, (Number(actor.toolUses[itemId]) || 0) - 1);
    const events = [];
    const base = { actor: actor.id, tool: true, toolType: e.type, label: tool.name, verb: tool.verb, usesLeft: actor.toolUses[itemId] };
    for (const t of targets) {
        const ev = { ...base, target: t.id, band: '', taken: 0, damage: 0, pool: 'health', down: false, landed: true };
        if (e.type === 'damage') {
            const r = resolveAttack(type, actor.view, t.view, { prof: '', power: Number(e.power) || 0, channel: toolChannel(type) },
                { rng: state.rng, diff: playerDiff(state, actor) + effectHit(actor, t) });
            const applied = applyDamage(t, bodyFor(actor, t) ? 0 : r.damage, state.mode);
            Object.assign(ev, { band: r.band, total: r.total, natural: r.natural, damage: r.damage, pool: applied.pool, taken: applied.taken, down: applied.down });
            if (Number(e.slow) > 0 && !t.down) { addEffect(state, t, { type: 'slow', slow: Number(e.slow), left: e.turns || 1 }); ev.slowed = Number(e.slow); }
        } else if (e.type === 'blind' || e.type === 'stun') {
            const pct = toolChance(e, actor, t);
            ev.chance = Math.round(pct);
            ev.landed = state.rng() * 100 < pct;
            if (ev.landed && e.type === 'blind') addEffect(state, t, { type: 'blind', hit: Number(e.hit ?? -3), left: e.turns || 1 });
            if (ev.landed && e.type === 'stun') t.stun = Math.max(t.stun || 0, Math.max(1, Math.round(Number(e.turns) || 1)));
        } else if (e.type === 'smoke') {
            addEffect(state, t, { type: 'cover', hit: Number(e.hit ?? -3), flee: Number(e.flee) || 0, left: e.turns || 1 });
        } else if (e.type === 'heal') {
            ev.healed = healFighter(t, Number(e.share) || 0.25);
            if (ev.healed > 0 && cleanse(t)) ev.cured = true;
        }
        events.push(ev);
    }
    jot(state, ...events);
    endTurn(state, actor);
    return { ok: true, events };
}

/* ---- running away (fork) ------------------------------------------------------------ */

/** How quick and lucky a fighter is, for a chase: speed, plus half their luck where the world has one. */
function agility(view) {
    const read = (id) => { try { return Number(view.role(id)) || 0; } catch { return 0; } };
    return read('speed') + 0.5 * read('luck');
}

/**
 * The odds of getting away, before the roll. The gear's flee numbers:
 *   base + perSpeed x (my agility - the quickest pursuer's) + perCover x friends who stay (two at most)
 *   + the cover smoke gives + perTry x earlier tries - perExtraFoe x each pursuer after the first,
 * kept between min and max. A pursuer who is stunned or bound does not chase; one slowed is slower.
 * Null in a spar (there you yield) or when the fight is over.
 * @returns {{ chance: number, pursuers: object[], quickest: object|null } | null}
 */
export function fleeChance(type, state, actor) {
    if (!state || state.over || state.mode === 'spar' || !actor || actor.down) return null;
    const r = gearRules(type).flee;
    const pursuers = livingOf(state, otherSide(actor.side)).filter(f => !isHelpless(f));
    let quickest = null;
    let best = -Infinity;
    for (const p of pursuers) {
        const slow = (p.effects || []).filter(e => e.type === 'slow').reduce((s, e) => s + (Number(e.slow) || 0), 0);
        const a = agility(p.view) - slow;
        if (a > best) { best = a; quickest = p; }
    }
    const mine = agility(actor.view);
    const friends = Math.min(2, livingOf(state, actor.side).filter(f => f !== actor).length);
    const smoke = Math.max(0, ...(actor.effects || []).filter(e => e.type === 'cover').map(e => Number(e.flee) || 0));
    const raw = r.base
        + (quickest ? r.perSpeed * (mine - best) : 0)
        + r.perCover * friends
        + smoke
        + r.perTry * (actor.fleeTries || 0)
        - r.perExtraFoe * Math.max(0, pursuers.length - 1);
    const chance = pursuers.length ? Math.round(Math.max(r.min, Math.min(r.max, raw))) : 100;
    return { chance, pursuers, quickest };
}

/**
 * The current fighter tries to run. One roll against fleeChance:
 *   missed        they are caught: the turn is lost, and the next try is easier (perTry)
 *   made it       they get away; unless it was clean (cleanMargin under the chance), the quickest
 *                 pursuer lands a parting blow at partingMult first, and one that drops them ends it
 * A fighter who gets away is out of the fight (fled), not fallen. When the last of a side runs,
 * the fight is over and that side fled (state.over.fled).
 * @returns {{ ok: boolean, reason?: string, events?: object[], escaped?: boolean }}
 */
export function attemptFlee(type, state) {
    if (!state || state.over) return { ok: false, reason: 'The fight is over.' };
    const actor = currentActor(state);
    if (!actor) return { ok: false, reason: 'Nobody is left to act.' };
    const odds = fleeChance(type, state, actor);
    if (!odds) return { ok: false, reason: 'There is no running from a spar: yield instead.' };
    const r = gearRules(type).flee;
    const roll = state.rng() * 100;
    const events = [];
    const ev = { actor: actor.id, target: actor.id, flee: true, chance: odds.chance, band: '', taken: 0, pool: 'health', down: false };
    if (roll >= odds.chance) {
        actor.fleeTries = (actor.fleeTries || 0) + 1;
        events.push({ ...ev, escaped: false });
    } else {
        const clean = odds.chance - roll >= r.cleanMargin;
        const chaser = odds.quickest;
        if (!clean && chaser) {
            const back = offeredActions(type, chaser.view, chaser.weapon, [], state.mode, chaser.loadout).find(x => !x.self && !(x.cost?.amount));
            if (back) {
                const hit = resolveAttack(type, chaser.view, actor.view, { prof: back.prof, power: actionPower(back, chaser), channel: back.channel },
                    { rng: state.rng, diff: playerDiff(state, chaser) + effectHit(chaser, actor), gear: back.gear });
                const dealt = hit.damage > 0 ? Math.max(1, Math.round(hit.damage * r.partingMult)) : 0;
                const applied = applyDamage(actor, bodyFor(chaser, actor) ? 0 : dealt, state.mode);
                events.push({
                    actor: chaser.id, target: actor.id, action: back.key, label: back.label, parting: true,
                    weapon: back.weapon ? '' : (chaser.weaponName || ''), follow: false, band: hit.band, total: hit.total, natural: hit.natural,
                    damage: dealt, advantage: [], pool: applied.pool, taken: applied.taken, down: applied.down,
                    passives: [], blocked: 0, healed: 0, drained: 0,
                });
            }
        }
        if (actor.down) events.push({ ...ev, escaped: false, cutDown: true });
        else {
            actor.fled = true;
            actor.down = true;
            state.justFled = actor.id;
            events.push({ ...ev, escaped: true, clean });
        }
    }
    jot(state, ...events);
    endTurn(state, actor);
    return { ok: true, events, escaped: Boolean(actor.fled) };
}
