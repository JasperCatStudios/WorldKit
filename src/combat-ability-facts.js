import { AREA_SHAPES } from './combat-area.js';
import { chancePercent } from './combat-abilities.js';
import { MOVES, isMove } from './combat-moves.js';
import { madeAgainst } from './combat-weapon-traits.js';

/**
 * What an ability really does, in plain sentences made from its own data (fork). The description is flavour and may say
 * what it likes; these lines cannot drift away from the rules, and abilities somebody made themselves get them too.
 *
 * Pure: no DOM, no SillyTavern imports.
 */

const pct = (n) => `${Math.round((Number(n) || 0) * 100)}%`;
const WHOM = { armored: 'armour', mounted: 'cavalry', flying: 'fliers', dragon: 'dragons', monster: 'monsters', all: 'everybody' };
const WHEN = { attack: 'when they strike', defend: 'when they are struck', turnStart: 'as their turn comes' };

/** "STR +12, MOV +1" from { str: 12, mov: 1 }. */
export const buffWords = (type, buff) => Object.entries(buff || {})
    .map(([id, n]) => `${(type?.stats || []).find(s => s.id === id)?.abbr || id} ${n > 0 ? '+' : ''}${n}`).join(', ');

/** The effect alone, one sentence for each thing it does. */
export function effectFacts(type, a, { onMap = true } = {}) {
    const e = a?.effect || {};
    const out = [];
    const n = (k) => Number(e[k]) || 0;
    if (n('dmgMult') && n('dmgMult') !== 1) out.push(`The blow does x${n('dmgMult')} damage.`);
    if (n('missingBonus') > 0) out.push(`Up to x${Math.round((1 + n('missingBonus')) * 100) / 100} damage, the more health is lost.`);
    if (n('ignoreDef') > 0) out.push(`Ignores ${pct(e.ignoreDef)} of the foe's defence.`);
    if (n('drain') > 0) out.push(`Gives back ${pct(e.drain)} of the damage as health (not in a spar).`);
    if (n('payout') > 0) out.push(`Adds what was stored, x${n('payout')}.`);
    if (n('bind') > 0) out.push(`${pct(e.bind)} chance that whoever it hurts loses their next turn.`);
    if (n('grab') > 0) out.push(`${pct(e.grab)} chance to seize whoever it hurts, and bite for ${pct(e.bite || 0.5)} of their health.`);
    if (e.weak) out.push('Goes for the weak spot of a body that has one.');
    if (n('cut') > 0) out.push(`Counts as ${n('cut')} cut${n('cut') === 1 ? '' : 's'} on such a body${e.pierce ? ', armoured or not' : ''}.`);
    if (n('block') > 0) out.push(a.kind === 'passive' ? `Blocks ${pct(e.block)} of the blow.` : `Blocks ${pct(e.block)} of the next blow.`);
    if (n('store') > 0) out.push(`Stores ${pct(e.store)} of what it blocks.`);
    if (n('counter') > 0) out.push(`Strikes back at ${pct(e.counter)} strength.`);
    if (n('heal') > 0) out.push(`Heals ${pct(e.heal)} of full health (not in a spar).`);
    if (n('evade') > 0) out.push(`${pct(e.evade)} chance to dodge the next blow.`);
    if (e.buff && Object.keys(e.buff).length) out.push(`${buffWords(type, e.buff)} for a friend, for a turn.`);
    if (isMove(e.move)) out.push(`${MOVES[e.move].where} Only on a battlefield map.`);
    if (e.again) out.push('A friend who has acted may act again.');
    const area = AREA_SHAPES[e.area];
    if (area) out.push(`Also catches ${onMap ? area.where : area.others === 1 ? 'one more foe' : `up to ${area.others} more foes`}, at ${pct(area.share)} strength.`);
    const vs = a?.kind === 'active' || a?.vs ? (a.vs || madeAgainst(a.desc)) : [];
    if (vs.length) out.push(`Made against ${vs.map(id => WHOM[id] || id).join(' and ')}.`);
    return out;
}

/**
 * Everything, passives with when they fire and how often.
 * @param {object} type the world type
 * @param {object} a an ability, or the action made from one
 * @param {{ view?: object, onMap?: boolean }} [opts] view: a projected fighter, to say the chance in percent
 */
export function abilityFactLines(type, a, { view = null, onMap = true } = {}) {
    const out = effectFacts(type, a, { onMap });
    if (a?.turns) out.push(`Turns into ${a.turns.label} once a fight${buffWords(type, a.turns.stats) ? `: ${buffWords(type, a.turns.stats)}` : ''}.`);
    if (a?.kind !== 'passive' || !out.length || a.turns) return out;
    let odds = '';
    if (a.chance) { try { odds = view ? `${chancePercent(a, view, view)}% chance` : `Chance ${a.chance}`; } catch { odds = `Chance ${a.chance}`; } }
    const below = Number(a.whenBelow) > 0 ? `, under ${pct(a.whenBelow)} health` : '';
    out.push(`${odds || 'Always'} ${WHEN[a.trigger] || ''}${below}.${a.proc ? ' One such special for each blow.' : ''}`);
    return out;
}
