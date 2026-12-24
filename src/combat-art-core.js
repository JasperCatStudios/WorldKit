/**
 * Combat art, the rules (fork). Pure, so node can test it; the runtime is combat-art.js, the settings view ui-combat-art.js.
 *
 * A picture plays as a short cut-in over the fight when something happens in it, with a sound from the sound maps. A
 * moment that has no picture shows nothing and plays nothing.
 *
 * The pictures are files in one folder, user/images/worldkit-combat-art/ (SillyTavern lists and serves one folder there),
 * named WHO.WHAT.ext:
 *
 *   WHO    a character's name as the fight shows it ("Seraphina", "Ichigo Kurosaki"), a generic enemy's class name, or
 *          "any" for anyone
 *   WHAT   a moment:  attack  crit  hurt  defend  evade  protect
 *          or the name of an ability, a weapon or an action ("Bolganone", "Killing Edge", "Getsuga Tensho"), which is
 *          shown in place of the attack (or the defend or evade) picture whenever it is used
 *   ext    webp, png, gif, jpg, jpeg or avif (animated webp and gif play)
 *
 * A number before the extension makes a variant ("Seraphina.attack.2.webp"); one of them is picked each time. Case, spaces,
 * dashes and accents do not matter: "kido_bolt", "Kidō Bolt" and "kido-bolt" are the same WHAT.
 *
 * Which picture a moment uses, best first:
 *   1. the person's own picture for the ability, weapon or action used        Seraphina.bolganone.webp
 *   2. the person's own picture for the moment (a crit falls back to attack)  Seraphina.crit.webp, Seraphina.attack.webp
 *   3. a picture of the ability, weapon or action for anyone                  any.bolganone.webp
 *   4. a picture of the moment for anyone                                     any.hurt.webp
 * With none of these, nothing is shown and nothing is played.
 *
 * A world can name its own look (settings `look`, "War"). There a person's files with the look in brackets come before
 * their plain ones, for abilities and moments alike: "Edelgard (War).attack.webp" before "Edelgard.attack.webp". What has
 * no picture in that look uses the plain one, and other worlds never see the look's files.
 *
 * Which sound plays with it, best first: your pick for that picture (who and what), your pick for the ability for
 * anyone, a sound that fits the ability's name (fire, thunder, bow, lance...), your pick for the moment, the moment's
 * default. "none" is silence. A sound the maps do not have is skipped.
 */

export const ART_FOLDER = 'worldkit-combat-art';
export const ART_BASE = `/user/images/${ART_FOLDER}/`;
export const ANYONE = 'any';

export const ART_KINDS = Object.freeze(['attack', 'crit', 'hurt', 'defend', 'evade', 'protect']);
export const ART_KIND_LABELS = Object.freeze({
    attack: 'Attack', crit: 'Critical hit', hurt: 'Hurt', defend: 'Defend', evade: 'Evade', protect: 'Protect',
});
export const ART_EXTENSIONS = Object.freeze(['webp', 'png', 'gif', 'jpg', 'jpeg', 'avif']);

/** The sound each moment plays when nothing better is picked: names in the Content Kit's sound maps. */
export const DEFAULT_KIND_SOUNDS = Object.freeze({
    attack: 'sword_swing',
    crit: 'critical_hit',
    hurt: 'punch_hit',
    defend: 'sword_on_shield',
    evade: 'cloth_fast_movement',
    protect: 'shield_block',
});

/** How long each moment stays up, in milliseconds, at normal speed. */
export const KIND_MS = Object.freeze({ attack: 1100, crit: 1500, hurt: 800, defend: 950, evade: 900, protect: 1000 });
export const SPEEDS = Object.freeze({ slow: 1.4, normal: 1, fast: 0.6 });

/** Most cut-ins one turn can show (a turn with follow-ups and counters can have many moments). */
export const MAX_CUES = 6;

export const ART_DEFAULTS = Object.freeze({
    enabled: true,       // nothing shows without pictures, so on costs nothing
    sound: true,         // play a sound with each picture
    watched: true,       // in fights you only watch, too
    speed: 'normal',
    kindSounds: {},      // moment -> sound name ('' is the default, 'none' is silence)
    picks: {},           // "who|what" -> sound name, for one picture or (who "any") an ability for anyone
    look: '',            // this world's own look ("War"): files named WHO (War).WHAT come first here
    specials: [],        // named specials: { whoName, name, on: [what] } (see normalizeSpecial)
});

/** Most specials kept, and most moments or abilities one special plays on. */
export const MAX_SPECIALS = 200;
export const MAX_SPECIAL_ON = 16;

/**
 * A special: art you name yourself ("Bankai", "Senbonzakura Kageyoshi") for one person or anyone, and the moments or
 * abilities it plays on. Its picture is the file WHO.NAME (like an ability's), and the cut-in shows its name.
 * `on` holds slugs of abilities, actions, weapons or moments; empty means its own name (a special named after an
 * ability plays when that ability is used). Null when it has no name.
 */
export function normalizeSpecial(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const name = String(r.name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const what = artSlug(name);
    if (!what || ART_KINDS.includes(what)) return null;
    const whoName = String(r.whoName ?? r.who ?? '').trim().slice(0, 80) || ANYONE;
    const on = [...new Set((Array.isArray(r.on) ? r.on : []).map(artSlug).filter(Boolean))].slice(0, MAX_SPECIAL_ON);
    return { whoName, who: artSlug(whoName) || ANYONE, name, what, on: on.length ? on : [what] };
}

/** Adds a special or puts it in place of the one with the same person and name. Returns the new list. */
export function saveSpecial(list, special) {
    const s = normalizeSpecial(special);
    if (!s) return Array.isArray(list) ? list : [];
    const rest = (Array.isArray(list) ? list : []).map(normalizeSpecial).filter(Boolean).filter(x => !(x.who === s.who && x.what === s.what));
    return [...rest, s].slice(-MAX_SPECIALS);
}

/** Takes one special off the list (by person and name). */
export function removeSpecial(list, whoName, name) {
    const who = artSlug(whoName) || ANYONE;
    const what = artSlug(name);
    return (Array.isArray(list) ? list : []).map(normalizeSpecial).filter(Boolean).filter(x => !(x.who === who && x.what === what));
}

/** A look's name as a file name can hold it, without brackets of its own. */
export function lookName(v) {
    return String(v ?? '').replace(/[\\/:*?"<>|()[\].\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim();
}

/** The WHO of a person's files in a look: "Edelgard (War)". The plain name without a look, or when it is in there already. */
export function lookWho(whoName, look) {
    const l = lookName(look);
    const who = String(whoName ?? '').trim() || ANYONE;
    return l && !new RegExp(`\\(${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)$`, 'i').test(who) ? `${who} (${l})` : who;
}

const SOUND_NAME = /^[a-z0-9_]{1,60}$/;

/** A file-safe key: lower case, accents gone, anything else one underscore. Matches the ability ids of a world type. */
export function artSlug(name) {
    return String(name ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

/** A sound name as the sound maps compare it ('' when it is not one). 'none' stays 'none'. */
function soundName(v) {
    const s = String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return SOUND_NAME.test(s) ? s : '';
}

export function normalizeArtSettings(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const kindSounds = {};
    for (const kind of ART_KINDS) {
        const s = soundName(r.kindSounds?.[kind]);
        if (s) kindSounds[kind] = s;
    }
    const picks = {};
    const rawPicks = r.picks && typeof r.picks === 'object' && !Array.isArray(r.picks) ? r.picks : {};
    for (const [key, value] of Object.entries(rawPicks).slice(0, 2000)) {
        const [who, what, extra] = String(key).split('|');
        const k = `${artSlug(who)}|${artSlug(what)}`;
        const s = soundName(value);
        if (extra === undefined && artSlug(who) && artSlug(what) && s) picks[k] = s;
    }
    return {
        enabled: r.enabled !== false,
        sound: r.sound !== false,
        // The battle map's own switch. Until it is used it follows the other, as the two were one before.
        mapSound: typeof r.mapSound === 'boolean' ? r.mapSound : r.sound !== false,
        watched: r.watched !== false,
        speed: Object.prototype.hasOwnProperty.call(SPEEDS, r.speed) ? r.speed : ART_DEFAULTS.speed,
        kindSounds,
        picks,
        look: lookName(r.look),
        specials: (Array.isArray(r.specials) ? r.specials : []).reduce((list, x) => saveSpecial(list, x), []),
    };
}

/**
 * How many times the usual size a map figure is drawn, from the end of its file name: Renji.attack.x2.5.webp is 2.5. For a
 * weapon that reaches far, and for somebody who towers over the rest. 1 when the name does not say.
 */
const SIZE_MARK = /\.x(\d(?:\.\d{1,2})?)$/i;
export function figureSize(file) {
    const name = decodeURIComponent(String(file ?? '').split(/[?#]/)[0].split('/').pop().replace(/%(?![0-9a-f]{2})/gi, '%25'));
    const size = Number(SIZE_MARK.exec(name.replace(/\.[A-Za-z0-9]+$/, ''))?.[1]);
    return size ? Math.max(0.5, Math.min(4, size)) : 1;
}

/**
 * Reads one file name. Returns { who, what, whoName, whatName, variant, ext } (who and what as slugs, the names as written) or null when the name does not follow
 * WHO.WHAT[.N].ext. A name with dots in it ("Dr. Mori.attack.webp") keeps them in WHO. A doubled extension
 * ("Seraphina.attack.png.png", what an older SillyTavern makes of a name it is sent with its extension) counts once.
 *
 * `known` (optional): what a picture can be for besides the moments (ability, action and weapon names). With it, a name
 * written WHO_WHAT[_N].ext is read too: SillyTavern's own save turns every dot of a name into an underscore, so the first
 * uploads from the Combat Art tab were saved as "Seraphina_attack.png". WHAT must then be a moment or one of `known`.
 */
export function parseArtFileName(file, known = null) {
    let name = String(file ?? '').split('/').pop();
    const twice = /^(.+)\.([A-Za-z0-9]+)\.([A-Za-z0-9]+)$/.exec(name);
    if (twice && twice[2].toLowerCase() === twice[3].toLowerCase() && ART_EXTENSIONS.includes(twice[3].toLowerCase())) name = `${twice[1]}.${twice[3]}`;
    const m = /^(.+)\.([A-Za-z0-9]+)$/.exec(name);
    if (!m || !ART_EXTENSIONS.includes(m[2].toLowerCase())) return null;
    const bare = m[1].replace(SIZE_MARK, '');
    const parts = (bare.includes('.') ? bare : m[1]).split('.');
    if (parts.length < 2 && known) return parseUnderscored(m[1], m[2].toLowerCase(), known);
    let variant = 1;
    if (parts.length >= 3 && /^\d{1,3}$/.test(parts[parts.length - 1])) variant = Number(parts.pop());
    if (parts.length < 2) return null;
    const whatName = parts.pop().trim();
    const whoName = parts.join('.').trim();
    const what = artSlug(whatName);
    const who = artSlug(whoName);
    if (!who || !what) return null;
    return { who, what, whoName, whatName, variant, ext: m[2].toLowerCase() };
}

/** WHO_WHAT[_N]: the longest moment or known name that ends the name is WHAT, the rest is WHO. */
function parseUnderscored(stem, ext, known) {
    const whats = [...new Set([...ART_KINDS, ...[...known].map(artSlug)].filter(Boolean))].sort((a, b) => b.length - a.length);
    let base = stem;
    let variant = 1;
    const v = /^(.+?)_(\d{1,3})$/.exec(base);
    if (v) { base = v[1]; variant = Number(v[2]); }
    const slug = artSlug(base);
    for (const what of whats) {
        if (!slug.endsWith(`_${what}`) || slug.length <= what.length + 1) continue;
        // Cut the same number of name parts off the written name, so WHO keeps its spaces and capitals.
        const cut = what.split('_').length;
        const words = base.split(/_/);
        if (words.length <= cut) continue;
        const whoName = words.slice(0, words.length - cut).join('_').trim();
        const whatName = words.slice(words.length - cut).join(' ').trim();
        const who = artSlug(whoName);
        if (!who || artSlug(whatName) !== what) continue;
        // The save turned the dots in WHO into underscores too ("Dr. Mori" became "Dr_ Mori").
        return { who, what, whoName: whoName.replace(/_/g, '.'), whatName, variant, ext };
    }
    return null;
}

/** The address of a file in the art folder. */
export function artFileUrl(file, base = ART_BASE) {
    return `${base}${encodeURIComponent(String(file))}`;
}

/**
 * The index of the folder: "who|what" -> [addresses], variants in order. Files that do not follow the naming are
 * listed in `ignored`, so the settings view can say why a picture never shows.
 * @param {string[]} files file names as SillyTavern lists them
 */
export function buildArtIndex(files, base = ART_BASE, known = null) {
    const byKey = new Map();
    const ignored = [];
    const found = [];
    for (const file of Array.isArray(files) ? files : []) {
        if (typeof file !== 'string') continue;
        const p = parseArtFileName(file, known);
        if (!p) { ignored.push(file); continue; }
        const key = `${p.who}|${p.what}`;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push({ variant: p.variant, url: artFileUrl(file, base), file });
        found.push({ ...p, file, url: artFileUrl(file, base) });
    }
    const index = new Map();
    for (const [key, list] of byKey) index.set(key, list.sort((a, b) => a.variant - b.variant).map(x => x.url));
    return { index, files: found, ignored };
}

/** The file name a picture is saved under, without its extension: the name as typed (made safe), then the moment. */
export function artFileStem(whoName, what, variant = 1) {
    const who = String(whoName ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || ANYONE;
    const w = artSlug(what);
    return `${who}.${w}${variant > 1 ? `.${variant}` : ''}`;
}

/** The next free variant number for who and what, given the folder's index. */
export function nextVariant(index, whoName, what) {
    const have = index?.get?.(`${artSlug(whoName)}|${artSlug(what)}`) || [];
    return have.length + 1;
}

/* ---- from a turn to its moments ---------------------------------------------------- */

const uniq = (list) => [...new Set(list.filter(Boolean))];

/** Labels of the passives of one trigger that a fighter has, as slugs. */
function passiveSlugs(fighter, trigger) {
    const own = Array.isArray(fighter?.abilities) ? fighter.abilities : [];
    return new Set(own.filter(a => a?.kind === 'passive' && a.trigger === trigger).map(a => artSlug(a.label)));
}

/** What an action can be found under: the ability's id, the label shown (a weapon's name), the proficiency. */
function actionKeys(event) {
    const key = String(event?.action ?? '');
    const id = key.startsWith('ability:') ? key.slice(8) : (key && key !== 'weapon' && key !== 'unarmed' ? key : '');
    return uniq([artSlug(id), artSlug(event?.label), artSlug(event?.prof)]);
}

/**
 * The moments of one turn, in the order they happen: { kind, actor, keys, label, side }. `keys` are what the moment can
 * be found under besides its kind, best first (a fired passive like "Astra" before the attack it rode on).
 *
 * @param {{ events?: object[] }} turn what takeTurn or autoTurn returned
 * @param {Record<string, object>} fighters the fight's fighters by id
 */
export function cuesForTurn(turn, fighters = {}) {
    const out = [];
    const sideOf = (id) => fighters?.[id]?.side || '';
    for (const e of Array.isArray(turn?.events) ? turn.events : []) {
        if (!e || e.skip || e.flee || e.tool || e.passive) continue;
        if (e.guard) {
            out.push({ kind: 'protect', actor: e.actor, keys: ['guard'], label: e.label || 'Guard', side: sideOf(e.actor) });
            continue;
        }
        if (e.actor === e.target) {
            // Something done to oneself: a brace, a dodge, a defensive ability. Healing alone has no moment.
            const keys = e.action === 'defend' || e.action === 'evade' || e.action === 'heal' ? [] : actionKeys(e);
            const evading = e.evading > 0 || e.action === 'evade';
            const bracing = e.braced > 0 || e.action === 'defend';
            const kind = evading ? 'evade' : (bracing || keys.length ? 'defend' : '');
            // A defensive ability that only heals or changes form shows its own picture, never the plain defend one.
            if (kind) out.push({ kind, actor: e.actor, keys, label: e.label || '', side: sideOf(e.actor), ...(evading || bracing ? {} : { keysOnly: true }) });
            continue;
        }
        // Healing a friend shows its own picture or none: it is no blow.
        if (e.support && e.healed > 0) { out.push({ kind: 'attack', actor: e.actor, keys: actionKeys(e), label: e.label || '', side: sideOf(e.actor), keysOnly: true }); continue; }
        // A strike: the one who struck, then the one struck.
        const attacker = fighters?.[e.actor];
        const target = fighters?.[e.target];
        const passives = (Array.isArray(e.passives) ? e.passives : []).map(artSlug);
        const firedAttack = passives.filter(p => passiveSlugs(attacker, 'attack').has(p));
        const firedDefend = passives.filter(p => passiveSlugs(target, 'defend').has(p));
        const crit = e.band === 'crit';
        // Somebody else the same attack caught: it has been shown already, so only what it did to them is.
        if (!e.splash) out.push({
            kind: crit ? 'crit' : 'attack', actor: e.actor,
            keys: uniq([...firedAttack, ...(e.riposte ? ['riposte'] : []), ...(e.counter && !e.riposte ? [artSlug(e.label), 'counter'] : []), ...actionKeys(e)]),
            label: crit ? 'Critical!' : (e.label || ''), side: sideOf(e.actor),
        });
        if (e.guarded) out.push({ kind: 'protect', actor: e.target, keys: ['guard'], label: 'Protect', side: sideOf(e.target) });
        if (e.evaded) out.push({ kind: 'evade', actor: e.target, keys: [], label: 'Evaded', side: sideOf(e.target) });
        else if (Number(e.blocked) > 0 && Number(e.damage) <= 0) out.push({ kind: 'defend', actor: e.target, keys: firedDefend, label: firedDefend.length ? labelOf(target, firedDefend[0]) : 'Blocked', side: sideOf(e.target) });
        else if (Number(e.taken) > 0 || Number(e.damage) > 0) {
            // A blow that still landed after a brace or a shield passive: the defend picture if one fired by name, else hurt.
            if (firedDefend.length) out.push({ kind: 'defend', actor: e.target, keys: firedDefend, label: labelOf(target, firedDefend[0]), side: sideOf(e.target) });
            out.push({ kind: 'hurt', actor: e.target, keys: [], label: e.down ? 'Down' : '', side: sideOf(e.target) });
        }
    }
    return out.slice(0, MAX_CUES);
}

function labelOf(fighter, slug) {
    const a = (fighter?.abilities || []).find(x => artSlug(x?.label) === slug);
    return a?.label || slug.replace(/_/g, ' ');
}

/* ---- from a moment to its picture and sound --------------------------------------- */

/**
 * The picture for one moment, or null.
 * @param {Map<string, string[]>} index from buildArtIndex
 * @param {{ kind: string, keys?: string[], keysOnly?: boolean }} cue
 * @param {string[]} names the person's names, best first (their name, then a generic enemy's class)
 * @param {() => number} [rng]
 * @param {object[]} [specials] the named specials (normalizeArtSettings): one that is for this person (or anyone) and
 *   plays on one of the moment's abilities or on the moment itself comes first, with its own name as the label
 * @param {string} [look] the world's own look: its files come before the plain ones. `who` in the answer stays the person,
 *   so a sound picked for them holds in every look.
 * @returns {{ url: string, who: string, what: string, label?: string } | null}
 */
export function resolveCue(index, cue, names = [], rng = Math.random, specials = [], look = '') {
    if (!index || !cue?.kind) return null;
    const faces = (w) => (lookName(look) ? [artSlug(lookWho(w, look)), w] : [w]);
    const who = uniq(names.map(artSlug));
    const keys = uniq((cue.keys || []).map(artSlug));
    const kinds = cue.keysOnly ? [] : cue.kind === 'crit' ? ['crit', 'attack'] : [cue.kind];
    const triggers = new Set([...keys, ...(cue.keysOnly ? [] : [cue.kind])]);
    // The person's own specials first, then those for anyone; within each, the order they were made.
    for (const w of [...who, ANYONE]) {
        for (const sp of (specials || []).map(normalizeSpecial).filter(Boolean)) {
            if (sp.who !== w || !sp.on.some(t => triggers.has(t))) continue;
            const list = faces(sp.who).map(f => index.get(`${f}|${sp.what}`)).find(l => l?.length);
            if (list) return { url: list[Math.floor(rng() * list.length) % list.length], who: sp.who, what: sp.what, label: sp.name };
        }
    }
    const tries = [];
    const add = (w, whats) => { for (const f of faces(w)) for (const k of whats) tries.push([w, k, f]); };
    for (const w of who) add(w, keys);
    for (const w of who) add(w, kinds);
    add(ANYONE, keys);
    add(ANYONE, kinds);
    for (const [w, k, f] of tries) {
        const list = index.get(`${f}|${k}`);
        if (list?.length) return { url: list[Math.floor(rng() * list.length) % list.length], who: w, what: k };
    }
    return null;
}

/** Words in an ability's name and the sound in the Content Kit that fits them. First match wins. */
export const SOUND_HINTS = Object.freeze([
    [['heal', 'cure', 'recover', 'physic', 'mend', 'staff', 'restore'], 'healing_staff'],
    [['fire', 'flame', 'blaze', 'bolganone', 'ragnarok', 'ember', 'inferno', 'burn'], 'fire_magic'],
    [['thunder', 'lightning', 'bolt', 'thoron', 'spark', 'storm'], 'thunder_magic'],
    [['wind', 'gale', 'excalibur', 'cyclone', 'tornado', 'gust'], 'wind_magic'],
    [['dark', 'miasma', 'shadow', 'nosferatu', 'luna', 'void', 'curse'], 'dark_magic'],
    [['kido', 'hado', 'bakudo', 'spell', 'magic', 'mana'], 'kido_spell_cast'],
    [['cero', 'bala', 'blast', 'beam', 'getsuga', 'wave'], 'energy_blast_fire'],
    [['arrow', 'bow', 'shot', 'archery'], 'bow_draw_fire'],
    [['lance', 'spear', 'pike', 'javelin', 'thrust'], 'lance_thrust'],
    [['axe', 'hatchet', 'halberd', 'cleave'], 'battle_axe_hit'],
    [['gun', 'pistol', 'rifle', 'revolver'], 'pistol_shot'],
    [['punch', 'fist', 'strike', 'blow', 'hakuda', 'unarmed', 'hand', 'kick', 'brawl'], 'punch_hit'],
    [['sword', 'blade', 'edge', 'katana', 'slash', 'zanjutsu', 'zanpakuto', 'saber', 'rapier', 'cut'], 'sword_swing'],
    [['dragon'], 'dragon_roar'],
]);

/** A sound that fits one of these names, or ''. Only attacks and defending abilities get a hint. */
export function hintedSound(keys, kind) {
    if (kind === 'hurt' || kind === 'evade') return '';
    for (const key of keys || []) {
        const words = artSlug(key).split('_');
        for (const [hints, sound] of SOUND_HINTS) if (hints.some(h => words.includes(h))) return sound;
    }
    return '';
}

/**
 * The sound for a moment whose picture was found, or '' for none.
 * @param {{ kind: string, keys?: string[] }} cue
 * @param {{ who: string, what: string }} match from resolveCue
 * @param {object} settings normalizeArtSettings
 * @param {(name: string) => boolean} has whether the sound maps have a sound
 */
export function soundForCue(cue, match, settings, has = () => true) {
    const s = normalizeArtSettings(settings);
    if (!s.sound || !match) return '';
    const keys = uniq((cue?.keys || []).map(artSlug));
    // Your picks can say 'none'; a fitting sound comes before your pick for the whole moment, so a sword sound picked
    // for every attack does not drown out a fire spell.
    const order = [
        s.picks[`${match.who}|${match.what}`],
        ...keys.map(k => s.picks[`${ANYONE}|${k}`]),
        hintedSound(keys, cue.kind),
        s.kindSounds[cue.kind],
        DEFAULT_KIND_SOUNDS[cue.kind],
    ];
    for (const p of order) {
        if (p === 'none') return '';
        if (p && has(p)) return p;
    }
    return '';
}

/** How long a moment stays up. */
export function cueMs(kind, speed = 'normal') {
    return Math.round((KIND_MS[kind] || 1000) * (SPEEDS[speed] || 1));
}

/** Pictures in the index for one person (and for anyone), grouped for the settings view: [{ who, whats: [what] }]. */
export function indexSummary(index) {
    const by = new Map();
    for (const key of index?.keys?.() || []) {
        const [who, what] = key.split('|');
        if (!by.has(who)) by.set(who, []);
        by.get(who).push(what);
    }
    return [...by.entries()].sort((a, b) => (a[0] === ANYONE) - (b[0] === ANYONE) || a[0].localeCompare(b[0]))
        .map(([who, whats]) => ({ who, whats: whats.sort((a, b) => (ART_KINDS.indexOf(a) + 1 || 99) - (ART_KINDS.indexOf(b) + 1 || 99) || a.localeCompare(b)) }));
}

/* ---- adding pictures --------------------------------------------------------------- */

/** The pictures already in one slot (who and what), as files from buildArtIndex. */
export function slotFiles(files, whoName, what) {
    const who = artSlug(whoName);
    const w = artSlug(what);
    return (files || []).filter(f => f.who === who && f.what === w).sort((a, b) => a.variant - b.variant);
}

/**
 * What a batch of picked files would be saved as, before anything is saved. A file named after a moment or an ability
 * ("attack.png", "Bolganone.webp", "hurt 2.png") goes to the person picked; one already named WHO.WHAT ("Seraphina.crit.png")
 * keeps its own WHO. Names that match nothing this world knows are skipped, so a typo never sits there unused.
 *
 * @param {string[]} names the picked files' names
 * @param {string} whoName the person picked ('any' for anyone)
 * @param {object[]} files the folder's files (buildArtIndex)
 * @param {Iterable<string>} known what a picture can be for besides the moments: ability, action and weapon names
 * @param {string} [look] the look they are for: every one is saved under WHO (look)
 * @returns {{ name: string, who: string, whoName: string, what: string, status: 'new'|'taken'|'skip', reason?: string }[]}
 */
export function planUploads(names, whoName, files = [], known = [], look = '') {
    const knownSet = new Set([...ART_KINDS, ...[...known].map(artSlug)].filter(Boolean));
    const seen = new Set();
    return (names || []).map((name) => {
        const raw = String(name ?? '');
        const m = /^(.+)\.([A-Za-z0-9]+)$/.exec(raw.split('/').pop());
        if (!m || !ART_EXTENSIONS.includes(m[2].toLowerCase())) return { name: raw, who: '', whoName: '', what: '', status: 'skip', reason: 'not a webp, png, gif, jpg or avif picture' };
        let who = whoName;
        let whatName = m[1].replace(/[\s_-]*\d{1,3}$/, '').trim() || m[1];
        const full = parseArtFileName(raw);
        if (full && !knownSet.has(artSlug(m[1])) && knownSet.has(full.what)) { who = full.whoName; whatName = full.whatName; }
        who = lookWho(who, look);
        const what = artSlug(whatName);
        if (!knownSet.has(what)) return { name: raw, who: artSlug(who), whoName: who, what, status: 'skip', reason: 'not a moment, ability, action or weapon of this world' };
        const key = `${artSlug(who)}|${what}`;
        const taken = seen.has(key) || slotFiles(files, who, what).length > 0;
        seen.add(key);
        return { name: raw, who: artSlug(who), whoName: who, what, status: taken ? 'taken' : 'new' };
    });
}

/**
 * What to send SillyTavern's /api/images/upload for one picture. SillyTavern's own saveBase64AsFile is not used: it
 * turns every dot of the name into an underscore, and WHO.WHAT needs its dots. The server takes the last extension off
 * the name it is sent and puts the format on, so the name goes with its extension and comes back as written.
 * @returns {{ ch_name: string, filename: string, format: string }}
 */
export function uploadRequest(whoName, what, variant, format) {
    return { ch_name: ART_FOLDER, filename: `${artFileStem(whoName, what, variant)}.${format}`, format };
}

/** The file name in the path the upload answers with ("user/images/worldkit-combat-art/Seraphina.attack.png", either slash). */
export function savedFileName(path) {
    const last = String(path ?? '').split(/[\\/]/).pop() || '';
    try { return decodeURIComponent(last); } catch { return last; }
}
