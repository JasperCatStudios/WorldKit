import { weightOf } from './combat-abilities.js';
import {
    jot, RELEASE, wantsRelease, supportsOf, supportBlocked, mendFor, MEND_AT, endRallies, rallied, takeTurn, living, offeredActions, canPay, activeAbilities, chooseAction, expectedDamage, toolActions, passTurn, counterStrike, attemptFlee, wantsToFlee, isBound, isHelpless, lostTurn, areaWorth, openTurn, payForWeapon,
} from './combat-fight.js';
import { areaId, inArea } from './combat-area.js';
import { moveSpots } from './combat-moves.js';
import { artSlug, figureSize } from './combat-art-core.js';
import { bodyOf } from './combat-body.js';
import { clampMov, classFlies, classMov } from './combat-mov.js';

/**
 * The battle map, the rules (fork): a small board, 6 wide and 8 tall, laid over the fight engine.
 *
 * The engine (combat-fight.js) still rolls every blow. This only says where everyone stands, how far they move, whom
 * they can reach, whose phase it is, and what a computer-run fighter does with all that:
 *
 *   phases     your side moves and acts in any order, then theirs, instead of the initiative order
 *   movement   the MOV stat (combat-mov.js): the steps a fighter may take in a turn, 1 to 5, mostly 2
 *   terrain    '.' open ground   'f' forest (2 steps)   'm' mountain and 'w' water (only flyers cross)
 *              '#' wall (nobody). One step onto ground they can enter is always allowed, whatever it costs.
 *   reach      blades and fists 1, bows exactly 2, spells, guns, whips and thrown weapons 1 or 2; an action may say its own
 *              with `range: [min, max]`
 *   answers    whoever is attacked and still stands strikes back, when their own weapon reaches
 *
 * Pure: no DOM, no SillyTavern imports.
 */

export const COLS = 6;
export const ROWS = 8;
export const TERRAIN = Object.freeze({
    '.': 'Open ground', f: 'Forest', m: 'Mountain', w: 'Water', '#': 'Wall',
});

/** The maps that come with the module. They are drawn, not pictures. */
export const BUILTIN_MAPS = Object.freeze([
    { id: 'plains', name: 'Open field', rows: ['......', '..f...', '......', '.f..m.', '.m..f.', '......', '...f..', '......'] },
    { id: 'river', name: 'River crossing', rows: ['..f...', '......', '..m..f', 'w.ww.w', 'w.ww.w', 'f..m..', '......', '...f..'] },
    { id: 'pass', name: 'Mountain pass', rows: ['......', '.m..m.', 'mm..mm', 'm.f..m', 'm..f.m', 'mm..mm', '.m..m.', '......'] },
    { id: 'forest', name: 'Deep forest', rows: ['......', '.f.ff.', 'f..f..', '..f..f', 'f..f..', '..f..f', '.ff.f.', '......'] },
    { id: 'fort', name: 'Ruined fort', rows: ['......', '.#..#.', '.#..#.', '......', '..##..', '......', '.#..#.', '......'] },
].map(m => Object.freeze({ ...m, rows: Object.freeze(m.rows) })));

/** How a drawn map can look. */
export const MAP_LOOKS = Object.freeze({ grass: 'Grassland', snow: 'Snow', desert: 'Desert', stone: 'Castle floor', cave: 'Cave', night: 'Night' });
const MOST_DRAWN = 100;

/** Maps drawn in the editor, or read from a shared file: [{ id, name, look, rows }]. Anything that is not one is left out. */
export function normalizeDrawnMaps(raw) {
    const out = [];
    const ids = new Set();
    for (const m of Array.isArray(raw) ? raw : []) {
        if (!m || typeof m !== 'object' || !Array.isArray(m.rows)) continue;
        const name = String(m.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'My map';
        let id = /^own:[a-z0-9_]{1,40}$/.test(m.id) ? m.id : `own:${out.length + 1}`;
        for (let n = 2; ids.has(id); n++) id = `own:${out.length + 1}_${n}`;
        ids.add(id);
        out.push({ id, name, look: Object.hasOwn(MAP_LOOKS, m.look) ? m.look : 'grass', rows: normalizeRows(m.rows) });
        if (out.length === MOST_DRAWN) break;
    }
    return out;
}

/** The same ground with one half copied onto the other: 'sides' left to right, 'ends' bottom to top. */
export function mirrorRows(rows, way) {
    const r = normalizeRows(rows);
    if (way === 'ends') return r.map((row, y) => (y < ROWS / 2 ? r[ROWS - 1 - y] : row));
    return r.map(row => { const half = row.slice(0, COLS / 2); return half + [...half].reverse().join(''); });
}

/** What is wrong with a map, in plain words. Nothing here stops it from being used. */
export function mapProblems(rows) {
    const r = normalizeRows(rows);
    const main = mainGround(r);
    const out = [];
    const walkable = r.join('').split('').filter(c => stepCost(c) < Infinity).length;
    if (main.size < 16) out.push('There is very little room to walk: a team fight may not fit.');
    if (walkable > main.size) out.push(`${walkable - main.size} open tile${walkable - main.size === 1 ? ' is' : 's are'} cut off. Only flyers get there.`);
    const has = (ys) => ys.some(y => [...Array(COLS).keys()].some(x => main.has(keyOf(x, y))));
    if (main.size && !has([ROWS - 1, ROWS - 2])) out.push('Your side has nowhere to start at the bottom.');
    if (main.size && !has([0, 1])) out.push('The foes have nowhere to start at the top.');
    return out;
}

/** What the Battlefield setting says for a fight without a map. Empty is a different map each time. */
export const NO_MAP = 'list';

/** The battlefield for a fight: the picked one; none for the turn list; else any, your own pictures before the drawn ones. */
export function pickMap(maps, value, random = Math.random) {
    if (value === NO_MAP) return null;
    const picked = value && maps.find(m => m.id === value);
    if (picked) return picked;
    const own = maps.filter(m => m.image || m.drawn);
    const from = own.length ? own : maps;
    return from[Math.min(from.length - 1, Math.floor(random() * from.length))] || null;
}

/** Eight rows of six known letters, whatever was given: anything unknown or missing is open ground. */
export function normalizeRows(rows) {
    const list = Array.isArray(rows) ? rows : [];
    return Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => {
        const c = String(list[y] ?? '')[x];
        return Object.prototype.hasOwnProperty.call(TERRAIN, c) ? c : '.';
    }).join(''));
}

export const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const keyOf = (x, y) => `${x},${y}`;
export const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const NEIGHBOURS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** What a step onto this ground costs, or Infinity when it cannot be entered. */
export function stepCost(ground, flying = false) {
    if (ground === '#') return Infinity;
    if (flying) return 1;
    if (ground === 'm' || ground === 'w') return Infinity;
    return ground === 'f' ? 2 : 1;
}

/* ---- the fighters ------------------------------------------------------------------ */

/** How far a fighter goes in a turn: their MOV, or what their class gives when there is none on the sheet. */
export function movOf(fighter) {
    const view = fighter?.view;
    // Held where they stand, or slowed by the weight of the blows they kept (combat-abilities.js).
    if ((fighter?.effects || []).some(e => e.type === 'bind')) return 0;
    const heavy = Math.floor(weightOf(fighter) * 2);
    if (heavy) return Math.max(1, movOf({ ...fighter, stored: 0 }) - heavy);
    return clampMov(view?.mov) ?? classMov(view?.meta?.class || fighter?.className, view?.tags);
}

/** Whether a fighter flies over everything but walls. */
export function flies(fighter) {
    const view = fighter?.view;
    return view?.flies ?? classFlies(view?.meta?.class || fighter?.className, view?.tags);
}

/** Weapons of Fire Emblem's kind that strike next to you or two tiles off: thrown ones, and blades that let magic loose. */
const THROWN = new RegExp([
    'javelin|short spear|^spear$|spear of light|hand axe|short axe|tomahawk|throwing|chakram|shuriken|kunai|boomerang',
    'levin|bolt axe|flame lance|arrow of indra|light brand|rune ?sword|runes? sword|wind sword|wind edge|storm sword|sonic sword|tempest blade|blaze sword|shockstick',
    'creator|ragnell|alondite|gradivus|siegfried|raijinto|sword beam',
].join('|'), 'i');
/** The same, said in what is written about a weapon. */
const REACHES = /\bcan be thrown\b|\bthrowing (kni(fe|ves)|axe|spear|dagger|weapon)|\brange:?\s*1\s*(-|–|to)\s*2\b|\b(hits?|strikes?|attacks?|reach(es)?)\b[^.]{0,30}\b(from|at) (a )?(range|distance|afar)\b|\btwo (tiles|spaces) away\b/i;
/** Spells that reach further than the rest. The great storms cannot be cast at somebody near. */
/** Zanpakutō that strike from where their owner stands, once released: petals, ash, chains, frost. The one that lengthens goes further. */
const RELEASED_REACH = [[/shins[oō]/i, [1, 3]], [/senbonzakura|haineko|kazeshini|zabimaru|sode no shirayuki|hy[oō]rinmaru|tobiume|ry[uū]jin jakka|suzumushi|itegumo/i, [1, 2]]];
const FAR_SPELLS = [[/\b(meteor|bolting|blizzard storm)\b/i, [3, 5]], [/\b(thoron|death|physic|fortify)\b/i, [1, 3]]];
const BOWS = /bow|archery/i;

/**
 * How a weapon looks and moves, whatever the world calls it: the icon over a fighter and the figure used for them. What
 * it does (damage, traits, what it cancels) stays with the world's own weapon kinds and abilities. Each style that has
 * no figure of its own borrows the one after it.
 */
export const WEAPON_STYLES = Object.freeze({
    sword: '', lance: '', axe: '', bow: '', dagger: '', fists: '', tome: '', staff: '',
    greatsword: 'axe', gun: 'bow', whip: 'sword', gadget: 'dagger', beast: 'fists', breath: 'tome',
});
const WHIPS = /\b(whip|chain|flail|ribbon|lash)s?\b|whip.?(sword|blade)|(sword|blade).?whip|(snake|segmented|extending|serpent).?(sword|blade)|zabimaru|urumi/i;
const STYLE_WORDS = [
    ['gun', /\b((shot|hand|machine )?gun|pistol|rifle|revolver|musket|carbine|sniper|flintlock|firearm|cannon|blaster)s?\b/i], ['whip', WHIPS],
    ['greatsword', /great ?sword|claymore|zweihander|demon.slayer|odachi|cleaver/i], ['gadget', /\b(trap|gadget|bomb|grenade|device)s?\b/i],
    ['beast', /\b(titan|beast|fangs?|talons?|claws?|teeth|tusks?|beak|tongue|tendrils?)\b/i], ['breath', /\bbreath\b|dragonstone/i],
    ['bow', /bow\b|archery/i], ['dagger', /dagger|knife|kunai|shuriken|\bfans?\b|bookmark|sickle/i],
    ['lance', /lance|spear|javelin|trident|halberd|naginata|scythe/i], ['axe', /\baxe|hammer|mace\b|\bclub|\bbat\b/i],
    ['fists', /fist|gauntlet|brawl|hakuda|hand.to.hand|hand_to_hand|unarmed|reinforcement|strength|\bboots?\b|glove|\bbrazo\b/i],
    ['sword', /sword|blade|zanpakut|zanjutsu|katana|rapier|sab(re|er)/i], ['staff', /staff|faith|healing/i],
    ['tome', /tome|grimoire|kid[oō]|reason|magic|mana|creation|cero|bala|gint|reishi|reiatsu|fullbring/i],
];
const styleOf = (words) => {
    for (const w of words) for (const [style, re] of STYLE_WORDS) if (re.test(w)) return style;
    return '';
};
/** Kinds that can be any shape: a pair of boots, a chain, a spear made of water. Their name says more than they do. */
const ANY_SHAPE = /fullbring|zanpakut|grimoire|spirit|creation|anti.?magic/i;

/** A blade that comes apart or lengthens, said in the words written about it. One still sealed is only a sword. */
const LETS_OUT = /\b(chain|whip|segment(ed|s)?|extend(s|ing|able)?|telescop\w*)\b[^.]{0,40}\b(swords?|blades?|sections?|plates?)\b|\b(swords?|blades?|sections?|plates?)\b[^.]{0,40}\b(chain|whip|segment(ed|s)?|extend(s|ing|able)?|telescop\w*)\b/i;
const SEALED = /^(sealed|asauchi)$/i;

export function weaponStyle(fighter) {
    const style = styleOfFighter(fighter);
    const main = fighter?.loadout?.main;
    if (!main || main.default || fighter?.form?.label) return style;
    if (style === 'whip' && SEALED.test(main.tier || '') && /zanpakut/i.test(`${main.kind} ${main.kindLabel}`)) return 'sword';
    return ['sword', 'greatsword'].includes(style) && !SEALED.test(main.tier || '') && (WHIPS.test(main.name || '') || LETS_OUT.test(main.desc || '')) ? 'whip' : style;
}

function styleOfFighter(fighter) {
    const main = fighter?.loadout?.main;
    const focus = fighter?.loadout?.focus;
    const best = (fighter?.view?.profs || []).filter(p => p.rankIndex >= 0 && (p.roles.includes('weapon') || p.roles.includes('magic')))
        .sort((a, b) => b.rankIndex - a.rankIndex)[0];
    const kinds = main && !main.default ? [main.kind, main.kindLabel] : [];
    const words = [
        // A form comes first: a blade let loose as a bow is a bow.
        fighter?.form?.label, ...(ANY_SHAPE.test(kinds.join(' ')) ? [main.name] : []), ...kinds, ...(kinds.length ? [main.name] : []),
        fighter?.weapon?.prof, fighter?.weapon?.name, ...(main?.default && /hakuda/i.test(main.kind || '') && focus ? [main.kind] : []), ...(focus ? [focus.name, focus.kind, focus.kindLabel] : []), best?.id, best?.label, main?.kind,
    ].filter(Boolean).map(String);
    return styleOf(words) || 'fists';
}

/** What a soldier rides or wears, by the words in their class or their name. Winged mounts come first: a Pegasus Knight is no horseman. */
const BUILDS = [
    ['wyvern', /wyvern|dracoknight|malig|dragon ?(knight|rider)/i], ['pegasus', /pegas|falcon ?knight|falcoknight|kinshi|sky ?knight|winged/i],
    ['horse', /cavalier|cavalry|paladin|(great|bow|dark|holy|mage|gold|silver|free) ?knight|troubadour|valkyrie|mounted|horse|\brider|nomad/i],
    ['armor', /armou?r|fortress|\bgeneral\b|\bbaron\b|emperor/i],
];
/** horse, pegasus, wyvern, armor, or '' for somebody on foot. */
export function soldierBuild(fighter) {
    for (const text of [fighter?.view?.meta?.class, fighter?.name]) {
        for (const [build, re] of BUILDS) if (re.test(String(text || ''))) return build;
    }
    return '';
}

/**
 * Whose pictures to look for, best first: them in the form they are in, them with this kind of weapon, them, their class,
 * a soldier who rides (with `mounts`) or wears what they do with the same kind of weapon, a soldier on foot with it.
 */
export function figureNames(fighter, extra = [], { mounts = false } = {}) {
    const style = weaponStyle(fighter);
    const form = fighter?.form?.label || fighter?.form?.id;
    // On foot unless riders are asked for: a Cavalier is the soldier on foot with the same weapon. How far they move is not changed by it.
    const wears = soldierBuild(fighter);
    const build = mounts || wears === 'armor' ? wears : '';
    const kin = WEAPON_STYLES[style];
    return [
        // Then the form alone: whoever becomes an Armored Titan looks like one.
        form ? `${fighter.name} ${form}` : '', form || '', fighter?.name ? `${fighter.name} ${style}` : '', fighter?.name, ...extra, fighter?.view?.meta?.class,
        build ? `${build} ${style}` : '', build && kin ? `${build} ${kin}` : '', style, kin,
    ].filter(Boolean);
}

const HIT_KIND = Object.freeze({
    sword: 'slash', greatsword: 'slash', axe: 'slash', whip: 'slash', lance: 'pierce', dagger: 'pierce', bow: 'pierce', gun: 'pierce',
    fists: 'blow', beast: 'blow', gadget: 'blow', tome: 'magic', staff: 'magic', breath: 'fire',
});
const ELEMENT_WORDS = [
    ['anti', /anti.?magic|black (meteorite|divider)/i],
    ['fire', /thunder spear|fire|flame|burn|\bbolganone|ragnarok|meteor|magma|lava|explo|inferno|ash\b/i], ['thunder', /thunder|lightning|levin|bolt axe|thoron|bolting|electr|spark|shock/i],
    ['ice', /\bice|icicle|blizzard|frost|fimbulvetr|freez|snow|hyou|glacier/i], ['water', /water|torrent|\bsea\b|\baqua|\btid(e|al)\b/i],
    ['wind', /\bwind|cutting gale|excalibur|gale\b|tornado|storm|\bair\b/i], ['earth', /\bearth|\bstone\b|\brock\b|\bsand\b|quake|boulder/i],
    ['plant', /\bplant|\bvine|\bthorn|\btree\b/i], ['poison', /poison|venom|toxi/i],
    ['dark', /^dark/i], ['space', /spatial|dimension|gravity|time magic/i], ['illusion', /illusion|mirage|phantom|nightmare/i], ['blood', /\bblood/i],
    ['light', /light|nosferatu|seraphim|\baura\b|abraxas|holy|star\b|sun\b/i],
    ['dark', /dark|miasma|\bmire\b|swarm|banshee|death|hades|luna\b|shadow|cero|curse/i],
];
/** What an element borrows its picture and sound from when it has none of its own. */
const LIKE = Object.freeze({ water: 'ice', anti: 'dark', space: 'dark' });

/**
 * What a blow looks and sounds like, best first: its own name, its element, then the kind of weapon. A miss, a block and
 * healing have names of their own. Names without a picture or a sound are passed over by the caller.
 */
export function hitNames(event, fighter) {
    if (!event) return [];
    // A ward put up is seen on whoever put it up.
    if (event.ability && event.braced > 0 && event.target === event.actor) return [event.label, /bakud[oō]/i.test(event.label) ? 'Bakudo' : '', 'ward'].filter(Boolean);
    if (event.braced > 0 && event.target === event.actor) return ['defend'];
    if (event.evading > 0) return ['dodge'];
    if (event.poison) return ['poison'];
    if (event.recoil) return ['dark'];
    // A blade let loose, or another form taken up: seen on whoever did it.
    if (event.release) return [`${event.label} ${event.form}`, event.form, TITAN.test(event.form || '') ? 'titan release' : '', TITAN.test(event.form || '') ? 'thunder crit' : '', 'release'].filter(Boolean);
    // Wounds of a body that close, and a blow that glances off one (combat-body.js). A cut takes no health, and is a hit all the same.
    if (event.mended !== undefined) return event.healed > 0 || event.mended > 0 ? ['steam', ...(event.healed > 0 ? ['heal'] : [])] : [];
    if (event.bite) return ['titan bite', 'pierce crit', 'pierce'];
    if (event.body && !event.cut && !(event.taken > 0) && !['miss', 'stalemate'].includes(event.band)) return ['block'];
    if (!(event.taken > 0) && !(event.cut > 0)) {
        if (event.healed > 0) return [event.label, 'heal'].filter(Boolean);
        return event.evaded ? ['dodge', 'miss'] : [event.blocked > 0 ? 'block' : 'miss'];
    }
    // What a blow does to a body with a weak spot is seen before what it was made with.
    const giant = event.weak === 'struck' ? 'weak struck' : event.cut > 0 ? 'body cut' : event.seized ? 'seized' : '';
    const style = weaponStyle(fighter);
    const element = elementOf(event, fighter);
    // A spell of no element is a spell all the same, whatever is in the other hand.
    const plain = !element && isMagic(event, fighter) ? 'magic' : '';
    const kinds = [element, LIKE[element], plain, isTitan(fighter) && !GUNS.test(event.label || '') ? 'titan' : '', GUNS.test(event.label || '') ? 'gun' : '', style, HIT_KIND[style]].filter(Boolean);
    return [event.label, ...ownNames(event, fighter), giant, ...kinds.flatMap(k => (event.band === 'crit' ? [`${k} crit`, k] : [k]))].filter(Boolean);
}

const TITAN = /\btitan\b/i;
const GUNS = /\bguns?\b/i;
const isTitan = (fighter) => TITAN.test(`${fighter?.form?.label || ''} ${fighter?.loadout?.main?.name || ''} ${fighter?.weapon?.name || ''}`);

/** Arts that go by many names and look alike: one picture serves them all. They are loosed from where their owner stands. */
const ARTS = [['Cero', /\bcero\b/i], ['Bala', /\bbala\b/i], ['Getsuga', /getsuga/i], ['Card', /\bcards?\b/i], ['Bakudo', /bakud[oō]/i], ['Reishi Arrow', /pfeil|licht regen|sprenger|kojaku/i], ['Kido', /had[oō]\b|had[oō] |kid[oō] bolt/i], ['Spirit Shot', /spirit shot/i]];
const artOf = (label) => ARTS.find(([, re]) => re.test(String(label || '')))?.[0] || '';
/** What a blow is called besides its label: the family of its art, or the weapon a plain attack is made with and its kind. */
function ownNames(event, fighter) {
    const main = event.action === 'weapon' && event.weapon ? fighter?.loadout?.main : null;
    return [artOf(event.label), main?.name, main?.kindLabel].filter(Boolean);
}

const elementIn = (text) => (text ? ELEMENT_WORDS.find(([, re]) => re.test(String(text)))?.[0] || '' : '');
const isMagic = (event, fighter) => Boolean(event.prof && !event.tier && fighter?.view?.prof?.(event.prof)?.roles?.includes('magic'));

/** The element of a blow: what it is said to be, its name, the weapon's, then for a plain spell the caster's own magic. '' for none. */
export function elementOf(event, fighter = null) {
    for (const w of [event.element, event.label, event.offhand ? '' : event.weapon]) {
        const found = elementIn(w);
        if (found) return found;
    }
    // "Lightning Magic & Fire Magic": the first is the one they are known for.
    return isMagic(event, fighter) ? elementIn(String(fighter?.view?.meta?.affinity || '').split(/[&,/]/)[0]) : '';
}

/** The guns that sound like themselves, the most particular first. */
const GUN_KINDS = [['silenced', /silence|suppress/i], ['shotgun', /shotgun|scatter/i], ['sniper', /sniper|marksman|anti-titan/i], ['machine gun', /machine ?gun|\bsmg\b|gatling|assault/i], ['revolver', /revolver|magnum/i], ['musket', /musket|flintlock|blunderbuss/i], ['rifle', /rifle|carbine|long gun/i]];
const gunOf = (event, fighter) => { const said = `${event?.label || ''} ${event?.weapon || ''} ${fighter?.loadout?.main?.name || ''} ${fighter?.weapon?.name || ''}`; return GUN_KINDS.find(([, re]) => re.test(said))?.[0] || ''; };

/** What is heard as a blow is made: a spell is cast, whatever its caster holds. */
export function swingNames(event, fighter) {
    const style = GUNS.test(event?.label || '') ? 'gun' : weaponStyle(fighter);
    const gun = style === 'gun' ? gunOf(event, fighter) : '';
    // A gun is heard as a gun however well it is aimed.
    if (event?.band === 'crit' && style !== 'gun') return ['crit'];
    return [gun && `${gun} swing`, style !== 'gun' && isTitan(fighter) ? 'titan swing' : '', event?.element || isMagic(event || {}, fighter) ? 'tome swing' : '', `${style} swing`, 'swing'].filter(Boolean);
}

/** What is heard as somebody moves: a giant's tread, a soldier on wires, or feet. */
export function stepNames(fighter) {
    const worn = Object.values(fighter?.loadout || {}).map(g => g?.name || '').join(' ');
    return [isTitan(fighter) ? 'titan step' : /\bodm\b/i.test(worn) ? 'odm step' : '', 'walk', 'step'].filter(Boolean);
}

/** What is heard as somebody falls. */
export const downNames = (fighter) => [isTitan(fighter) ? 'titan down' : '', 'down'].filter(Boolean);

const SHOOTS = new Set(['bow', 'gun']);
const CASTS = new Set(['tome', 'staff', 'breath']);

/**
 * How a blow gets to its target. null: whoever strikes goes up to them. Else they stand where they are, and
 * { names, bolt }: whose picture flies across (NAME.beam.webp from one to the other, or NAME.shot.webp, best first), and whether something flies without one.
 * `far`: they are more than one tile apart. A spell needs no bolt: it happens where the target is.
 */
export function shotOf(event, fighter, far = false) {
    const style = weaponStyle(fighter);
    const shoots = SHOOTS.has(style);
    if (!shoots && !CASTS.has(style) && !artOf(event.label) && !event.element && (!far || style === 'whip')) return null;
    const element = elementOf(event, fighter);
    const bolt = shoots || (!CASTS.has(style) && !element);
    return { names: [event.label, ...ownNames(event, fighter), element, LIKE[element], style, bolt ? 'bow' : ''].filter(Boolean), bolt };
}

const STYLE_RANGE = Object.freeze({ gun: [1, 2], whip: [1, 2], gadget: [1, 2], breath: [1, 2] });

/** How far an action reaches, as [nearest, farthest]. Things done to oneself reach only oneself. */
export function actionRange(fighter, action) {
    if (!action || action.self) return [0, 0];
    if (action.key === 'guard' || (action.support && !action.range)) return [1, 1];
    if (action.tool || String(action.key || '').startsWith('tool:')) return [0, 2];
    if (Array.isArray(action.range) && action.range.length === 2) {
        const lo = Math.max(0, Math.round(Number(action.range[0]) || 0));
        return [lo, Math.max(lo, Math.round(Number(action.range[1]) || 0))];
    }
    if (action.key === 'unarmed') return [1, 1];
    const prof = fighter?.view?.prof?.(action.prof) || null;
    const tags = prof?.tags || [];
    // The weapon in hand decides for a weapon attack: in some worlds a bow is used with a skill that is not a bow's.
    const held = action.weapon ? `${fighter?.loadout?.main?.kind || ''} ${fighter?.loadout?.main?.kindLabel || ''}` : '';
    const main = action.weapon ? fighter?.loadout?.main : null;
    if (main && /zanpakut/i.test(main.kind || '') && !SEALED.test(main.tier || '')) {
        const far = RELEASED_REACH.find(([re]) => re.test(main.name || ''));
        if (far) return [...far[1]];
    }
    const special = action.weapon ? STYLE_RANGE[weaponStyle(fighter)] : null;
    if (special) return [...special];
    if (/spirit.?bow/i.test(held)) return [2, 3];
    if (BOWS.test(held) || BOWS.test(prof?.id || '') || tags.includes('bow')) {
        const bow = fighter?.weaponName || '';
        return /long ?bow|magic bow/i.test(bow) ? [2, 3] : /mini ?bow|crossbow/i.test(bow) ? [1, 2] : [2, 2];
    }
    if (prof?.roles?.includes('magic') || tags.includes('ranged')) return [...(FAR_SPELLS.find(([re]) => re.test(action.label || ''))?.[1] || [1, 2])];
    if ((action.weapon || action.key === 'weapon') && (THROWN.test(String(fighter?.weaponName || '').trim()) || REACHES.test(fighter?.loadout?.main?.desc || ''))) return [1, 2];
    return [1, 1];
}

/** Every attack this fighter could make now, with its reach: [{ action, range }]. */
export function attacksOf(type, state, fighter) {
    return offeredActions(type, fighter.view, fighter.weapon, activeAbilities(fighter), state.mode, fighter.loadout)
        .filter(a => !a.self && canPay(fighter.view, a)).map(action => ({ action, range: actionRange(fighter, action) }));
}

const within = (d, [lo, hi]) => d >= lo && d <= hi;

/* ---- the board --------------------------------------------------------------------- */

/** The largest piece of ground that can be walked from end to end, so nobody starts cut off from the fight. */
function mainGround(rows) {
    const seen = new Set();
    let best = new Set();
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            if (seen.has(keyOf(x, y)) || stepCost(rows[y][x]) === Infinity) continue;
            const part = new Set([keyOf(x, y)]);
            const queue = [[x, y]];
            while (queue.length) {
                const [cx, cy] = queue.pop();
                for (const [dx, dy] of NEIGHBOURS) {
                    const k = keyOf(cx + dx, cy + dy);
                    if (!inside(cx + dx, cy + dy) || part.has(k) || stepCost(rows[cy + dy][cx + dx]) === Infinity) continue;
                    part.add(k);
                    queue.push([cx + dx, cy + dy]);
                }
            }
            for (const k of part) seen.add(k);
            if (part.size > best.size) best = part;
        }
    }
    return best;
}

/** Where a side starts, best tile first: from its own edge inwards, and from the middle out. */
const startSpots = (side) => Array.from({ length: ROWS }, (_, i) => (side === 'player' ? ROWS - 1 - i : i)).flatMap(y => [2, 3, 1, 4, 0, 5].map(x => [x, y]));

/** The tile the next one to join a side would stand on, on foot, or null when it is full. */
export function nextSpot(rows, units, side) {
    const ground = mainGround(rows);
    const spot = startSpots(side).find(([x, y]) => ground.has(keyOf(x, y)) && !Object.values(units).some(u => u.x === x && u.y === y));
    return spot ? { x: spot[0], y: spot[1] } : null;
}

/**
 * Lays a fight out on a map: your side along the bottom, theirs along the top. The fight then runs in phases, and the
 * engine asks the board who can be reached.
 * @param {object} state from startFight
 * @param {{ id?: string, name?: string, rows: string[] }} map
 */
export function createBoard(state, map) {
    const rows = normalizeRows(map?.rows);
    const ground = mainGround(rows);
    const units = {};
    const taken = new Set();
    for (const side of ['player', 'foe']) {
        const spots = startSpots(side);
        const people = state.order.map(id => state.fighters[id]).filter(f => f.side === side)
            .sort((a, b) => (b.id === 'player') - (a.id === 'player'));
        for (const f of people) {
            const flying = flies(f);
            const spot = spots.find(([x, y]) => ground.has(keyOf(x, y)) && !taken.has(keyOf(x, y)) && stepCost(rows[y][x], flying) < Infinity)
                || spots.find(([x, y]) => !taken.has(keyOf(x, y)) && stepCost(rows[y][x], flying) < Infinity)
                || spots.find(([x, y]) => !taken.has(keyOf(x, y)));
            taken.add(keyOf(...spot));
            units[f.id] = { id: f.id, x: spot[0], y: spot[1], flying, passes: Boolean(f.view?.passes), steps: movOf(f), acted: false };
        }
    }
    const board = { mapId: map?.id || '', name: map?.name || '', rows, units, phase: 'player', turn: 1, opened: [] };
    state.tactical = true;
    state.hasActed = (id) => units[id].acted;
    state.reach = (fromId, toId, action) => canReach(state, board, fromId, toId, action);
    // Who else an attack catches (combat-area.js), from where they stand or from the tile they mean to strike from.
    state.inArea = (fromId, atId, id, action, from) => {
        const spot = units[id];
        return Boolean(spot) && inArea(areaId(action), from || units[fromId], units[atId], spot, actionRange(state.fighters[fromId], action));
    };
    state.shiftFor = (actorId, friendId, kind, doIt = false) => shiftFriend(state, board, actorId, friendId, kind, doIt);
    state.round = 1;
    openPhase(state, board, true);
    return board;
}

/**
 * Moves a friend about (combat-moves.js), or with doIt false only says where it would put them. Null when there is no room.
 * @returns {{ id: string, from: { x: number, y: number }, to: { x: number, y: number }, friend?: boolean }[] | null} those who change tiles
 */
export function shiftFriend(state, board, actorId, friendId, kind, doIt = false) {
    const [me, friend] = [board.units[actorId], board.units[friendId]];
    if (!me || !friend) return null;
    const stands = (who, x, y) => {
        const there = inside(x, y) && unitAt(state, board, x, y);
        return inside(x, y) && stepCost(board.rows[y][x], (who === 'me' ? me : friend).flying) < Infinity && (!there || there === me || there === friend);
    };
    const spots = moveSpots(kind, me, friend, stands);
    if (!spots) return null;
    const moved = [{ unit: friend, to: spots.friend, friend: true }, { unit: me, to: spots.me }].filter(m => m.to.x !== m.unit.x || m.to.y !== m.unit.y)
        .map(m => ({ id: m.unit.id, from: { x: m.unit.x, y: m.unit.y }, to: { ...m.to }, ...(m.friend ? { friend: true } : {}) }));
    if (doIt) for (const m of moved) Object.assign(board.units[m.id], m.to);
    return moved;
}

/** Whether one fighter, where they stand, reaches another with this action. */
export function canReach(state, board, fromId, toId, action) {
    const a = board.units[fromId];
    const b = board.units[toId];
    return Boolean(a && b) && within(distance(a, b), actionRange(state.fighters[fromId], action));
}

/** The one standing on a tile, or null. The fallen are off the map. */
export function unitAt(state, board, x, y) {
    return Object.values(board.units).find(u => u.x === x && u.y === y && !state.fighters[u.id].down) || null;
}

/**
 * Where a fighter can end their move: Map of "x,y" -> { x, y, cost, from }. Friends can be passed but not stood on;
 * foes block the way, except for somebody too quick to be blocked. Their own tile is always in it.
 */
export function reachable(state, board, id) {
    const unit = board.units[id];
    const side = state.fighters[id].side;
    const best = new Map([[keyOf(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, from: null }]]);
    const open = [best.get(keyOf(unit.x, unit.y))];
    while (open.length) {
        open.sort((a, b) => a.cost - b.cost);
        const at = open.shift();
        if (best.get(keyOf(at.x, at.y)) !== at) continue;
        for (const [dx, dy] of NEIGHBOURS) {
            const x = at.x + dx;
            const y = at.y + dy;
            if (!inside(x, y)) continue;
            const cost = at.cost + stepCost(board.rows[y][x], unit.flying);
            // The first step is always theirs: with a MOV of 1 a forest is slow, not closed.
            if (cost === Infinity || (cost > unit.steps && (at.from !== null || !unit.steps)) || (best.get(keyOf(x, y))?.cost ?? Infinity) <= cost) continue;
            const there = unitAt(state, board, x, y);
            if (there && !unit.passes && state.fighters[there.id].side !== side) continue;
            const node = { x, y, cost, from: keyOf(at.x, at.y) };
            best.set(keyOf(x, y), node);
            open.push(node);
        }
    }
    const out = new Map();
    for (const [k, n] of best) {
        const there = unitAt(state, board, n.x, n.y);
        out.set(k, { ...n, stop: !there || there.id === id });
    }
    return out;
}

/** The tiles walked to get to one of the reachable ones, first to last (the start included). */
export function pathTo(reach, x, y) {
    const out = [];
    for (let k = keyOf(x, y); k && reach.has(k) && out.length < COLS * ROWS; k = reach.get(k).from) out.unshift({ x: reach.get(k).x, y: reach.get(k).y });
    return out;
}

/** Every tile a fighter could strike this turn after moving, as a Set of "x,y". */
export function threatTiles(type, state, board, id, reach = reachable(state, board, id), action = null) {
    const ranges = action ? [actionRange(state.fighters[id], action)] : attacksOf(type, state, state.fighters[id]).map(a => a.range);
    const out = new Set();
    for (const n of reach.values()) {
        if (!n.stop) continue;
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (ranges.some(r => within(distance(n, { x, y }), r))) out.add(keyOf(x, y));
    }
    return out;
}

/** The tiles an attack at this foe would catch besides theirs, made from a tile, as a Set of "x,y". Empty for an attack with no area. */
export function areaTiles(state, board, id, targetId, from, action) {
    const out = new Set();
    const at = board.units[targetId];
    if (!at || !areaId(action)) return out;
    const range = actionRange(state.fighters[id], action);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if ((x === at.x && y === at.y) || (x === from.x && y === from.y) || board.rows[y][x] === '#') continue;
        if (inArea(areaId(action), from, at, { x, y }, range)) out.add(keyOf(x, y));
    }
    return out;
}

/** The danger area: every tile somebody on this side could strike next. */
export function dangerArea(type, state, board, side) {
    const out = new Set();
    for (const f of living(state, side)) for (const k of threatTiles(type, state, board, f.id)) out.add(k);
    return out;
}

/**
 * The tile to attack somebody from: the one asked for when it will do, else one they cannot answer from, else the
 * nearest. Null when no reachable tile is in range. With an action, only that one's reach counts.
 */
export function attackTile(type, state, board, id, targetId, reach = reachable(state, board, id), prefer = null, action = null) {
    const me = state.fighters[id];
    const foe = state.fighters[targetId];
    const at = board.units[targetId];
    const mine = action ? [actionRange(me, action)] : attacksOf(type, state, me).map(a => a.range);
    const theirs = answersOf(type, state, foe);
    const good = (n) => n.stop && mine.some(r => within(distance(n, at), r));
    const asked = prefer && reach.get(keyOf(prefer.x, prefer.y));
    if (asked && good(asked)) return { x: asked.x, y: asked.y };
    let best = null;
    let score = Infinity;
    for (const n of reach.values()) {
        if (!good(n)) continue;
        const s = (theirs.some(r => within(distance(n, at), r)) ? 100 : 0) + n.cost;
        if (s < score) { best = n; score = s; }
    }
    return best && { x: best.x, y: best.y };
}

/** The reaches somebody can strike back at: their attacks that cost nothing. */
function answersOf(type, state, fighter) {
    if (isHelpless(fighter) || bodyOf(activeAbilities(fighter))?.slow) return [];
    return offeredActions(type, fighter.view, fighter.weapon, [], state.mode, fighter.loadout)
        .filter(a => !a.self && !(a.cost?.amount)).map(a => actionRange(fighter, a));
}

/** Whether somebody struck from this tile could strike back. */
export function canAnswer(type, state, board, targetId, from) {
    return answersOf(type, state, state.fighters[targetId]).some(r => within(distance(board.units[targetId], from), r));
}

/* ---- phases ------------------------------------------------------------------------ */

const otherSide = (side) => (side === 'player' ? 'foe' : 'player');

/**
 * A phase opens: everyone on that side may act again, except the stunned and the bound, who lose it. What poison and
 * weapons do as it opens is in board.opened, for a screen to show. The first phase of a fight opens on nobody's wounds.
 */
function openPhase(state, board, first = false) {
    state.round = board.turn;
    if (!first) for (const f of living(state, board.phase)) board.opened.push(...openTurn(state, f));
    for (const f of living(state, board.phase)) {
        const unit = board.units[f.id];
        unit.acted = false;
        endRallies(f);
        unit.steps = movOf(f);
        if (!isHelpless(f)) continue;
        const bound = isBound(f);
        if (f.stun > 0) f.stun--;
        unit.acted = true;
        jot(state, lostTurn(f, bound));
        passTurn(state, f.id);
        if (bound) f.brokeLoose = true;
    }
}

/** Those on the side whose phase it is who have not acted yet. */
export function waiting(state, board) {
    return state.over ? [] : living(state, board.phase).filter(f => !board.units[f.id].acted);
}

/** Hands the field to the other side. A side with nobody able to act (all stunned) is passed over. */
export function endPhase(state, board) {
    board.opened = [];
    for (const f of waiting(state, board)) { board.units[f.id].acted = true; passTurn(state, f.id); }
    for (let i = 0; i < 4 && !state.over; i++) {
        if (board.phase === 'foe') board.turn++;
        board.phase = otherSide(board.phase);
        openPhase(state, board);
        if (waiting(state, board).length) return;
    }
}

/** The action of running from the field. Whoever gets away is out of the fight, not fallen. */
export const FLEE = 'flee';

/**
 * One fighter's whole turn: move, then act (or wait, with no action). An action that cannot be done leaves them where
 * they were, with their turn still to take.
 * @param {{ to?: { x: number, y: number }, action?: string, targetId?: string }} order
 * @returns {{ ok: boolean, reason?: string, path?: object[], events?: object[], phaseOver?: boolean }}
 */
export function actOnMap(type, state, board, id, { to, action, targetId } = {}) {
    const unit = board.units[id];
    const fighter = state.fighters[id];
    if (state.over) return { ok: false, reason: 'The fight is over.' };
    if (!unit || fighter.down || fighter.side !== board.phase || unit.acted) return { ok: false, reason: 'They cannot act now.' };
    // Letting a blade loose takes no time: they stay where they are, and still have their turn.
    if (action === RELEASE) {
        state.turn = state.order.indexOf(id);
        const out = takeTurn(type, state, RELEASE, id);
        return out.ok ? { ok: true, free: true, path: [], events: out.events, phaseOver: false } : out;
    }
    const reach = reachable(state, board, id);
    const goal = to || unit;
    const spot = reach.get(keyOf(goal.x, goal.y));
    if (!spot?.stop) return { ok: false, reason: 'They cannot get there.' };
    const path = pathTo(reach, goal.x, goal.y);
    const before = { x: unit.x, y: unit.y };
    unit.x = goal.x;
    unit.y = goal.y;
    let events = [];
    if (action) {
        state.turn = state.order.indexOf(id);
        const out = action === FLEE ? attemptFlee(type, state) : takeTurn(type, state, action, targetId ?? id);
        if (!out.ok) { Object.assign(unit, before); return { ok: false, reason: out.reason }; }
        events = [...(out.events || [])];
        // Whoever was struck answers, once: a riposte or a countering ability is already an answer. A tool is not a blow.
        const struck = action !== FLEE && events.find(e => e.actor === id && e.target !== id && !e.guard && !e.tool && !e.passive && !e.support);
        if (struck && !events.some(e => e.counter && e.target === id)) events.push(...counterStrike(type, state, struck.target, id));
        // What the weapon asks for the blow comes last, and never fells its wielder.
        if (struck) events.push(...payForWeapon(state, id, struck));
    } else passTurn(state, id);
    unit.acted = true;
    // Somebody was danced for, or goes further than before.
    for (const e of events) {
        if (!e.support) continue;
        if (e.again) board.units[e.target].acted = false;
        if (e.buffs?.some(b => b.id === 'mov')) board.units[e.target].steps = movOf(state.fighters[e.target]);
    }
    const phaseOver = !state.over && !waiting(state, board).length;
    return { ok: true, path, events, phaseOver };
}

/* ---- the computer's side ----------------------------------------------------------- */

const poolOf = (state, f) => (state.mode === 'spar' && f.view.pools.guard ? f.view.pools.guard : f.view.pools.health);
const edgeOf = (state, f) => (f.side === 'player' ? state.diff : -state.diff);

/** Steps from every tile to the nearest foe for this way of moving, over the ground alone (nobody blocks). */
function marchMap(state, board, id) {
    const { flying } = board.units[id];
    const out = new Map();
    const open = living(state, otherSide(state.fighters[id].side)).map(f => ({ x: board.units[f.id].x, y: board.units[f.id].y, d: 0 }));
    for (const n of open) out.set(keyOf(n.x, n.y), 0);
    while (open.length) {
        open.sort((a, b) => a.d - b.d);
        const at = open.shift();
        // Walking the other way: the cost is that of the tile being left for this one.
        const cost = at.d === 0 ? 1 : stepCost(board.rows[at.y][at.x], flying);
        for (const [dx, dy] of NEIGHBOURS) {
            const x = at.x + dx;
            const y = at.y + dy;
            if (!inside(x, y) || stepCost(board.rows[y][x], flying) === Infinity) continue;
            const d = at.d + cost;
            if (d >= (out.get(keyOf(x, y)) ?? Infinity)) continue;
            out.set(keyOf(x, y), d);
            open.push({ x, y, d });
        }
    }
    return out;
}

/**
 * What a computer-run fighter does: the attack worth most (the share of the foe's health it should take, more when it
 * should fell them, less for what comes back), or, with nobody in reach, a step towards the nearest foe.
 * @returns {{ to: { x: number, y: number }, action?: string, targetId?: string }}
 */
export function planTurn(type, state, board, id) {
    const me = state.fighters[id];
    const unit = board.units[id];
    const reach = reachable(state, board, id);
    if (wantsRelease(state, me)) return { to: { x: unit.x, y: unit.y }, action: RELEASE, targetId: id };
    // Somebody is in its hand: it stays where it is and bites down (combat-body.js).
    if (me.holding && state.fighters[me.holding] && !state.fighters[me.holding].down) {
        const any = offeredActions(type, me.view, me.weapon, activeAbilities(me), state.mode, me.loadout).find(a => a.self || within(distance(unit, board.units[me.holding]), actionRange(me, a)));
        if (any) return { to: { x: unit.x, y: unit.y }, action: any.key, targetId: any.self ? id : me.holding };
    }
    const h = me.view.pools.health;
    if (state.mode === 'fight' && h?.max > 0 && h.cur / h.max < 0.35) {
        const salve = toolActions(state, me).find(t => t.usable && t.effect.type === 'heal');
        if (salve) return { to: { x: unit.x, y: unit.y }, action: salve.key, targetId: id };
    }
    if (wantsToFlee(type, state, me)) return { to: { x: unit.x, y: unit.y }, action: FLEE };
    const best = bestStrike(type, state, board, id, reach);
    const help = planSupport(type, state, board, id, reach, best?.value || 0);
    if (help) return help;
    if (best) {
        const act = chooseAction(type, me.view, me.weapon, {
            me, foe: best.foe, mode: state.mode, diff: edgeOf(state, me), rng: state.rng,
            allow: a => a.self || within(best.d, actionRange(me, a)),
            others: a => areaWorth(type, state, me, best.foe, a, edgeOf(state, me), f => poolOf(state, f)?.max, best.to).worth,
        });
        if (act) return { to: best.to, action: act.key, targetId: act.self ? id : best.foe.id };
    }
    const march = marchMap(state, board, id);
    const far = (n) => march.get(keyOf(n.x, n.y)) ?? 100 + Math.min(...living(state, otherSide(me.side)).map(f => distance(n, board.units[f.id])));
    const goal = [...reach.values()].filter(n => n.stop).reduce((a, b) => (far(b) < far(a) || (far(b) === far(a) && b.cost < a.cost) ? b : a));
    return { to: { x: goal.x, y: goal.y } };
}

/** The best somebody could do for a friend from here: a dance for one who has more to gain by it, or a rally with no foe in reach. */
function planSupport(type, state, board, id, reach, mine) {
    const me = state.fighters[id];
    const acts = supportsOf(me, state.mode);
    if (!acts.length) return null;
    const stops = [...reach.values()].filter(n => n.stop).sort((a, b) => a.cost - b.cost);
    const unit = board.units[id];
    const here = { x: unit.x, y: unit.y };
    // Somebody badly hurt comes first, unless one blow would end a foe.
    if (state.mode !== 'spar' && mine < 1) {
        const share = (f) => { const h = f.view.pools.health; return h?.max > 0 ? h.cur / h.max : 1; };
        for (const friend of living(state, me.side).filter(f => f.id !== id && share(f) < MEND_AT).sort((a, b) => share(a) - share(b))) {
            const mend = mendFor(me, friend);
            const spot = mend && stops.find(n => within(distance(n, board.units[friend.id]), actionRange(me, mend)));
            if (spot) return { to: { x: spot.x, y: spot.y }, action: mend.key, targetId: friend.id };
        }
    }
    // Somebody badly hurt who has had their turn and could be struck: out of reach with them, unless one blow would end a foe.
    const movers = mine < 1 ? acts.filter(a => a.effect.move && canPay(me.view, a)) : [];
    const share = (f) => { const p = poolOf(state, f); return p?.max > 0 ? p.cur / p.max : 1; };
    const hurt = movers.length ? living(state, me.side).filter(f => f.id !== id && board.units[f.id].acted && share(f) < MEND_AT).sort((a, b) => share(a) - share(b)) : [];
    const danger = hurt.length ? dangerArea(type, state, board, otherSide(me.side)) : null;
    for (const friend of hurt) {
        const at = board.units[friend.id];
        if (!danger.has(keyOf(at.x, at.y))) continue;
        for (const spot of stops) {
            if (distance(spot, at) !== 1) continue;
            Object.assign(unit, { x: spot.x, y: spot.y });
            const act = movers.find((a) => {
                if (supportBlocked(state, me, a, friend)) return false;
                const to = state.shiftFor(id, friend.id, a.effect.move).find(m => m.friend).to;
                return !danger.has(keyOf(to.x, to.y));
            });
            Object.assign(unit, here);
            if (act) return { to: { x: spot.x, y: spot.y }, action: act.key, targetId: friend.id };
        }
    }
    let best = null;
    for (const friend of living(state, me.side)) {
        if (friend.id === id) continue;
        const spot = stops.find(n => distance(n, board.units[friend.id]) === 1);
        if (!spot) continue;
        // Asked as if they already stood there.
        Object.assign(unit, { x: spot.x, y: spot.y });
        const value = bestStrike(type, state, board, friend.id, reachable(state, board, friend.id))?.value || 0;
        const open = acts.filter(a => !supportBlocked(state, me, a, friend));
        Object.assign(unit, here);
        const dance = value > mine && open.find(a => a.effect.again);
        const fresh = !dance && !(mine > 0) && value > 0 && !board.units[friend.id].acted && !Object.keys(rallied(friend)).length;
        const act = dance || (fresh ? open.filter(a => a.effect.buff).sort((a, b) => rallyWorth(friend, b) - rallyWorth(friend, a))[0] : null);
        if (act && (!best || value > best.value)) best = { value, plan: { to: { x: spot.x, y: spot.y }, action: act.key, targetId: friend.id } };
    }
    return best?.plan || null;
}

/** How much a rally does for this friend's own blows: strength for a sword arm, magic for a mage. */
function rallyWorth(friend, action) {
    const magic = friend.view.prof(friend.holds)?.channel === 'magic';
    const b = action.effect.buff;
    return (b[magic ? 'mag' : 'str'] || 0) * 3 + (b.spd || 0) + (b.dex || 0) * 0.5 + (b.def || 0) * 0.5 + (b.res || 0) * 0.5 + (b.lck || 0) * 0.1 + (b.mov || 0);
}

const NOBODY = Object.freeze({ worth: 0, felled: 0 });

/** The blow worth most from any tile in reach: { value, to, foe, d }, or null with nobody in reach. */
function bestStrike(type, state, board, id, reach) {
    const me = state.fighters[id];
    const stops = [...reach.values()].filter(n => n.stop);
    const attacks = attacksOf(type, state, me);
    const myPool = Math.max(1, poolOf(state, me)?.cur || 1);
    let best = null;
    for (const foe of living(state, otherSide(me.side))) {
        const at = board.units[foe.id];
        const left = Math.max(1, poolOf(state, foe)?.cur || 1);
        const back = isHelpless(foe) || bodyOf(activeAbilities(foe))?.slow ? [] : offeredActions(type, foe.view, foe.weapon, [], state.mode, foe.loadout)
            .filter(a => !a.self && !(a.cost?.amount)).slice(0, 1)
            .map(a => ({ range: actionRange(foe, a), hurt: expectedDamage(type, foe, me, a, edgeOf(state, foe)) / myPool }));
        for (const { action, range } of attacks) {
            const share = expectedDamage(type, me, foe, action, edgeOf(state, me)) / left;
            for (const n of stops) {
                const d = distance(n, at);
                if (!within(d, range)) continue;
                const answer = back.reduce((m, b) => (within(d, b.range) ? Math.max(m, b.hurt) : m), 0);
                const more = areaId(action) ? areaWorth(type, state, me, foe, action, edgeOf(state, me), f => poolOf(state, f)?.cur, n) : NOBODY;
                const value = Math.min(1, share) + (share >= 1 ? 0.6 : 0) + more.worth + more.felled * 0.6 - 0.35 * Math.min(1, answer) * (share >= 1 ? 0.4 : 1) - 0.01 * n.cost;
                if (!best || value > best.value + 1e-9) best = { value, to: { x: n.x, y: n.y }, foe, d };
            }
        }
    }
    return best;
}

/**
 * The next fighter of this phase takes their turn by themselves. The phase is not handed over here, so a screen can
 * show the turn first: call endPhase when phaseOver is set.
 * @returns {{ actor: object, path: object[], events: object[], phaseOver: boolean } | null} null when nobody is waiting
 */
export function autoStep(type, state, board) {
    // Whoever rallies goes first, whoever dances last: there is somebody to do it for. Whoever carries people off goes late too.
    const able = waiting(state, board).map(f => ({ f, acts: supportsOf(f, state.mode).filter(a => a.effect.buff || a.effect.again || a.effect.move) }));
    const rank = ({ acts }) => (acts.some(a => a.effect.again) ? 2 : acts.some(a => a.effect.buff) ? 0 : acts.length ? 1.5 : 1);
    const actor = able.sort((a, b) => rank(a) - rank(b))[0]?.f;
    if (!actor) return null;
    let out = actOnMap(type, state, board, actor.id, planTurn(type, state, board, actor.id));
    if (!out.ok) out = actOnMap(type, state, board, actor.id, {});
    return { actor, path: out.path || [], events: out.events || [], phaseOver: Boolean(out.phaseOver) };
}

/** Plays the rest out at once. Stops after maxTurns, should two sides be unable to get at each other. */
export function playOut(type, state, board, maxTurns = 200) {
    while (!state.over && board.turn <= maxTurns) if (autoStep(type, state, board)?.phaseOver !== false) endPhase(state, board);
    return Boolean(state.over);
}

/* ---- pictures ---------------------------------------------------------------------- */

/** What a figure on the map can be shown doing, with what stands in when there is no picture of it. */
export const POSES = Object.freeze({ idle: ['idle'], attack: ['attack', 'ready', 'idle'], hurt: ['hurt', 'idle'], ready: ['ready', 'idle'] });

/**
 * The pictures of one pose for one fighter, in order (several are the frames of a movement): their own first, then
 * their class's, then the kind of weapon they fight with. Empty when there are none.
 * @param {Map<string, string[]>} index from buildArtIndex (combat-art-core.js), WHO.POSE[.N].ext
 * @param {string[]} names best first
 */
export const DEFAULT_SPRITE_FOLDER = 'combat-sprites';

/** A folder name that is safe to use under user/images/: one folder, plain characters. Empty or unusable gives the usual one. */
export function spriteFolderName(text) {
    return String(text ?? '').replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) || DEFAULT_SPRITE_FOLDER;
}

/**
 * What a batch of picked files becomes: WHO.POSE.webp names its own person, POSE.webp is for whoever is shown.
 * [{ name, who, pose, size }], pose empty when the name says no pose.
 */
export function planFigures(names, shown) {
    return (names || []).map((name) => {
        const size = figureSize(name);
        const parts = String(name ?? '').split(/[\\/]/).pop().replace(/\.x\d(\.\d{1,2})?(?=\.[A-Za-z0-9]+$)/i, '').split('.');
        const okay = parts.length > 1 && ['webp', 'png', 'gif', 'jpg', 'jpeg', 'avif'].includes(parts.pop().toLowerCase());
        const pose = okay ? parts.pop().trim().toLowerCase() : '';
        return { name, who: parts.join('.').trim() || shown, pose: Object.hasOwn(POSES, pose) ? pose : '', size };
    });
}

export function spriteFor(index, names, pose) {
    for (const who of names.map(artSlug).filter(Boolean)) {
        for (const p of POSES[pose] || [pose]) {
            const list = index?.get?.(`${who}|${p}`);
            if (list?.length) return list;
        }
    }
    return [];
}

/* ---- the arrows of a turn being planned, in tiles ---------------------------------------------- */

const at2 = (n) => Math.round(n * 1000) / 1000;
/** An arrowhead with its point at (x, y), looking along (dx, dy). */
function arrowHead(x, y, dx, dy, long, wide) {
    const l = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / l, dy / l];
    const [bx, by] = [x - ux * long, y - uy * long];
    return [[x, y], [bx - uy * wide, by + ux * wide], [bx + uy * wide, by - ux * wide]].map(p => p.map(at2).join(',')).join(' ');
}

/**
 * The arrow along the way somebody walks: a line through the middles of the tiles, with its head in the last.
 * @param {{ x: number, y: number }[]} path from pathTo
 * @returns {{ points: string, head: string }} both empty when nobody moves
 */
export function walkArrow(path) {
    if (!path || path.length < 2) return { points: '', head: '' };
    const mid = path.map(n => [n.x + 0.5, n.y + 0.5]);
    const [end, before] = [mid[mid.length - 1], mid[mid.length - 2]];
    const [dx, dy] = [end[0] - before[0], end[1] - before[1]];
    // The line stops inside the head, so its round end does not stick out of the point.
    const line = [...mid.slice(0, -1), [end[0] - dx * 0.12, end[1] - dy * 0.12]];
    return { points: line.map(p => p.map(at2).join(',')).join(' '), head: arrowHead(end[0] + dx * 0.24, end[1] + dy * 0.24, dx, dy, 0.42, 0.27) };
}

/**
 * The arrow from where somebody will stand to the one they strike: straight beside them, a bow over the tiles between from further off.
 * @returns {{ d: string, head: string }} the path of the line, and the points of its head
 */
export function aimArrow(from, to) {
    const [ax, ay, bx, by] = [from.x + 0.5, from.y + 0.5, to.x + 0.5, to.y + 0.5];
    const long = Math.hypot(bx - ax, by - ay);
    if (!long) return { d: '', head: '' };
    const [ux, uy] = [(bx - ax) / long, (by - ay) / long];
    const far = Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 1;
    const rise = far ? Math.min(0.9, long * 0.28) : 0;
    // Sideways to the line, and first the way that goes up, or to the right when the line itself is upright.
    let [nx, ny] = [uy, -ux];
    if (ny > 0 || (Math.abs(ny) < 1e-9 && nx < 0)) [nx, ny] = [-nx, -ny];
    const inside = (bend) => [0.2, 0.35, 0.5, 0.65, 0.8].every((t) => {
        const x = ax + (bx - ax) * t + nx * bend * 4 * t * (1 - t);
        const y = ay + (by - ay) * t + ny * bend * 4 * t * (1 - t);
        return x > 0.1 && y > 0.1 && x < COLS - 0.1 && y < ROWS - 0.1;
    });
    // At the edge of the field it bends the other way, or less.
    const bend = [rise, -rise, rise / 2, -rise / 2].find(inside) || 0;
    const c = [(ax + bx) / 2 + nx * bend * 2, (ay + by) / 2 + ny * bend * 2];
    const start = [ax + (c[0] - ax) * 0.3 / Math.hypot(c[0] - ax, c[1] - ay), ay + (c[1] - ay) * 0.3 / Math.hypot(c[0] - ax, c[1] - ay)];
    const inLong = Math.hypot(bx - c[0], by - c[1]);
    const [vx, vy] = [(bx - c[0]) / inLong, (by - c[1]) / inLong];
    const tip = [bx - vx * 0.12, by - vy * 0.12];
    const end = [tip[0] - vx * 0.28, tip[1] - vy * 0.28];
    return { d: `M${start.map(at2).join(',')}Q${c.map(at2).join(',')} ${end.map(at2).join(',')}`, head: arrowHead(tip[0], tip[1], vx, vy, 0.4, 0.25) };
}
