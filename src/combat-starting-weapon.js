import { gearRules, kindOf, ladderFor, tierOf, defaultName, effectiveGear } from './combat-gear.js';
import { ladderOf, rungIndex } from './combat-roles.js';
import { addItem, visibleProfs } from './combat-edit.js';

/**
 * A starting weapon for whoever carries none (fork), chosen by who they are: what they are trained with first, then their
 * group (its name, their faction, what is written about them) and what the others of that group carry. A soldier of a rifle
 * army gets a rifle, a noble a saber, a shopkeeper a knife.
 *
 * Works from the kinds of weapon a world has, so an own world needs nothing set up. It never replaces a weapon, and never
 * gives one back to somebody whose weapon was taken away or put down by hand. A beast or a master of
 * bare hands gets the world's own fists, and somebody whose spells are far better than their blade gets the spells alone.
 *
 * Pure: no DOM, no SillyTavern imports. The caller saves settings.
 */

/** [the weapon, by its id and name; who would carry it, by the words of their background]. */
const CLUES = [
    [/odm.?blade/i, /scout|survey corps|cadet|104th|garrison|military police/i],
    [/rifle|long gun|musket/i, /marley|warrior|infantry|soldier|marine|volunteer/i],
    [/pistol/i, /interior|gunslinger/i],
    [/saber|sabre|sword|rapier|zanpakut/i, /king|queen|royal|noble|\blords?\b|\blady\b|reiss|knight|commander|hizuru|samurai|soul reaper|shinigami|arrancar|fracci/i],
    [/knife|dagger/i, /civilian|underground|thief|thug|assassin|doctor|merchant|priest|religious|cook|villager|servant|child|slither/i],
    [/\bbow\b|spirit_bow/i, /hunter|archer|quincy/i],
    [/\baxe\b/i, /bandit|brigand|woodcutter|lumber|pirate/i],
    [/lance|spear/i, /guard\b|sentinel|cavalry|pegasus|wyvern/i],
    [/staff/i, /healer|cleric|bishop|monk/i],
    [/tome/i, /mage\b|scholar|sorcer|warlock/i],
    [/grimoire/i, /magic knight|black bulls|golden dawn|clover/i],
    [/claw/i, /beast|wolf/i],
];

/** Groups that fight with their bodies. */
const BARE = /hollow|mod soul|beast/i;

const isWeapon = (kind) => Boolean(kind?.prof) && ['hand', 'focus', 'natural'].includes(kind.slot);
const has = (rules, gear) => (gear?.items || []).some(i => !i.tool && isWeapon(kindOf(rules, i.kind)));
const plain = (html) => String(html ?? '').slice(0, 600);

/**
 * What to give somebody, or [] when they have a weapon or it was taken from them.
 * @param {object} type the world's rules
 * @param {object} record the character
 * @param {{ others?: object[], about?: string }} [known] the other characters of the world, and what is written about this one
 * @returns {{ slot: 'main'|'focus', item: { name: string, kind: string, tier: string } }[]}
 */
export function startingWeapons(type, record, { others = [], about = '' } = {}) {
    const data = record?.combat?.types?.[type.dataKey];
    if (!data) return [];
    const rules = gearRules(type);
    if (has(rules, effectiveGear(type, data))) return [];
    if ((data.history || []).some(h => /^(equip|gear)\./.test(String(h?.target || '')) && !h.to)) return [];

    const group = [record.category, ...Object.values(data.meta || {}).filter(v => typeof v === 'string')].filter(Boolean).join(' ');
    const text = plain(about);
    // What the rest of the group carries, and the world as a whole.
    const seen = {};
    let all = 0;
    let kin = 0;
    for (const o of others) {
        if (o === record) continue;
        const theirs = o?.combat?.types?.[type.dataKey];
        const kinds = new Set((theirs?.gear?.items || []).filter(i => !i.tool).map(i => i.kind));
        if (!kinds.size) continue;
        const near = Boolean(record.category) && o.category === record.category;
        all++;
        if (near) kin++;
        for (const k of kinds) { seen[k] ??= [0, 0]; seen[k][0]++; if (near) seen[k][1]++; }
    }
    const open = new Set(visibleProfs(type, data).map(p => p.id));
    const rank = (kind) => {
        const prof = (type.proficiencies || []).find(p => p.id === kind.prof);
        return prof ? Math.max(0, rungIndex(ladderOf(type, prof.ladder), data.profs?.[prof.id]?.rank)) : 0;
    };
    const score = (kind) => {
        const words = `${kind.id} ${kind.label}`;
        const clue = CLUES.filter(([what]) => what.test(words));
        const [w, k] = seen[kind.id] || [0, 0];
        const fits = (clue.some(([, who]) => who.test(group)) ? 1.5 : 0) + (clue.some(([, who]) => who.test(text)) ? 0.5 : 0);
        // What the others carry counts for somebody who can use it. With nothing to go by, the simplest weapon.
        const usual = rank(kind) > 0 || fits ? (kin >= 3 ? k / kin : 0) + (all ? w / all * 0.3 : 0) : 0;
        return rank(kind) + fits + usual - kind.power * 0.02;
    };
    const best = (list) => list.map(kind => ({ kind, at: score(kind) })).sort((a, b) => b.at - a.at)[0]?.kind;
    const make = (kind) => {
        const tier = tierOf(ladderFor(rules, kind), '');
        return { name: defaultName(kind, tier), kind: kind.id, tier: tier?.id || '' };
    };
    const kinds = rules.kinds.filter(isWeapon);
    const main = best(kinds.filter(k => k.slot === 'hand' && open.has(k.prof)));
    const fists = kinds.filter(k => k.slot === 'natural').sort((a, b) => a.power - b.power)[0];
    const focus = best(kinds.filter(k => k.slot === 'focus' && open.has(k.prof) && rank(k) > 0));
    // Bare hands: for a beast, for a master of them, and where the world has no weapon somebody like this would use.
    const ladder = fists && ladderOf(type, (type.proficiencies || []).find(p => p.id === fists.prof)?.ladder);
    const bare = fists && (!main || BARE.test(record.category || '')
        || rank(fists) > rank(main) && rank(fists) >= ladder.rungs.length / 2 && !kinds.some(k => k.slot === 'hand' && k.prof === fists.prof));
    const out = [];
    if (focus && (bare || rank(focus) > (main ? rank(main) : 0))) out.push({ slot: 'focus', item: make(focus) });
    // Somebody whose spells are far better than their blade fights with the spells.
    const caster = out.length && main && rank(focus) >= rank(main) + 2;
    if (bare) out.unshift({ slot: 'main', item: make(fists) });
    else if (main && !caster && (rank(main) > 0 || !out.length)) out.unshift({ slot: 'main', item: make(main) });
    return out;
}

/** Puts them on the sheet and in hand. Returns the names of what was given. */
export function giveWeapons(type, record, known, at = Date.now()) {
    return startingWeapons(type, record, known).map(({ slot, item }) => addItem(record, type, item, { equip: slot }, at)).filter(r => r.ok).map(r => r.item.name);
}
