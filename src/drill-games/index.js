import * as fe from './fe.js';
import * as bleach from './bleach.js';
import * as bc from './bc.js';
import { training } from './devil.js';
import { CRESTS } from './crests.js';
import { stars } from './kit.js';
import { TEXTS } from './texts.js';

/**
 * The drill games (fork): each skill has a game of its own instead of a mark to stop in the green. This file knows which there are, by
 * one id each: the rules (make, step, progress), the words, and who can play it. The screens are in games/drill-stage. No DOM here.
 */
const { sword, kata, dance, axe, brawling, armor, authority, reason, faith, relic } = fe;
const { zanjutsu, hakuda, kido, guard, healing, sensing, cero, fullbring } = bleach;
const { control, sense, skin, shaping, squad, riding } = bc;
/** The rules by id. */
export const DRILLS = { sword, kata, dance, axe, brawling, armor, authority, reason, faith, relic, zanjutsu, hakuda, kido, guard, healing, sensing, cero, fullbring, control, sense, skin, shaping, squad, riding, training };
export const isDrillGame = (id) => typeof id === 'string' && Object.hasOwn(DRILLS, id);
/** The world whose pictures a game has. */
export const worldOfGame = (id) => (Object.hasOwn(fe, id) ? 'fe' : id === 'training' ? 'devil' : Object.hasOwn(bleach, id) ? 'bleach' : 'bc');

/** The activity's difficulties and the kit's. */
export const LEVEL_OF = { easy: 'relaxed', normal: 'normal', hard: 'hard' };

const fill = (text, teacher) => String(text || '').replaceAll('{teacher}', teacher || 'your teacher').replace(/(^|[.!?:] )your teacher/g, '$1Your teacher');
/** The words of a game, with the teacher's name in them. */
export function gameText(id, teacher = '') {
    const t = TEXTS[id];
    return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? v.map(x => fill(x, teacher)) : fill(v, teacher)]));
}

/* ---- who can play what --------------------------------------------------------------------------- */

const has = (rx, ...texts) => rx.test(texts.map(x => (typeof x === 'string' ? x : JSON.stringify(x ?? ''))).join(' '));
/** Whom the Officers Academy knows as bearers, for cards that do not carry their Crest as an ability yet. By first name. */
const BEARERS = { byleth: 'flame', sothis: 'flame', edelgard: 'seiros', rhea: 'seiros', jeralt: 'seiros', dimitri: 'blaiddyd', claude: 'riegan', felix: 'fraldarius', rodrigue: 'fraldarius', sylvain: 'gautier', annette: 'dominic', ingrid: 'daphnel', judith: 'daphnel', bernadetta: 'indech', mercedes: 'lamine', jeritza: 'lamine', ferdinand: 'cichol', seteth: 'cichol', linhardt: 'cethleann', flayn: 'cethleann', lorenz: 'gloucester', hilda: 'goneril', lysithea: 'charon', catherine: 'charon', marianne: 'beast', hanneman: 'indech', yuri: 'aubin', balthus: 'chevalier', constance: 'noa', hapi: 'timotheos' };
/** The Crest somebody bears, as an id of crests.js: from their sheet, their card, what is written about them (card.about), else as a known bearer. '' for none. */
export function crestOf(data, card = null) {
    return crestIn(data) || crestIn([card?.tags, card?.aliases]) || crestTold(card?.about) || BEARERS[String(card?.name || '').trim().toLowerCase().split(/\s+/)[0]] || '';
}
/** A Crest told as theirs in a text ("Crest: Major Crest of Seiros", "bears the Crest of Noa"), not one that is only spoken of. */
function crestTold(text) {
    for (const [said] of String(text || '').matchAll(/(?:\bcrest(?: required)?\W{1,4}|\b(?:major|minor) |\b(?:possess(?:es)?|bears?|bearer of|carries) )[^.\n|]{0,30}\bcrest of (?:the )?[a-z]+/gi)) { const id = crestIn(said); if (id) return id; }
    return '';
}
function crestIn(data) {
    const found = /\bcrest[ _](?:of[ _](?:the[ _])?)?(?:major_|minor_)?([a-z]+)/gi;
    for (const [, name] of JSON.stringify(data ?? '').matchAll(found)) {
        const id = Object.keys(CRESTS).find(k => k === name.toLowerCase() || (name.toLowerCase().startsWith(k) && k.length > 3));
        if (id) return id;
    }
    return '';
}
/** How somebody hardens their body: Hierro for an Arrancar, Blut Vene for a Quincy, their Reiatsu for everybody else. */
export const guardOf = (data) => { const people = data?.meta?.faction || ''; return /arrancar|espada|hollow/i.test(people) ? 'hierro' : /quincy|sternritter/i.test(people) ? 'blut' : 'reiatsu'; };

const NEEDS = {
    relic: { ok: (data, card) => Boolean(crestOf(data, card)), why: 'Only for those who bear a Crest.' },
    cero: { ok: (data, card) => has(/arrancar|espada|hollow|vi[sz](or|ar)e?d/i, data?.meta?.faction, card?.category, card?.tags) || Object.hasOwn(data?.profs || {}, 'cero'), why: 'Only for Arrancar, Hollows and Visored.' },
    fullbring: { ok: (data, card) => has(/fullbring/i, data?.meta?.faction, card?.category, card?.tags) || Object.hasOwn(data?.profs || {}, 'fullbring_control'), why: 'Only for Fullbringers.' },
    training: { ok: (data, card) => has(/devil|anti.?magic/i, data, card?.tags, card?.category, card?.aliases) || /^(asta|nacht|liebe)\b/i.test(card?.name || ''), why: 'Only for those who are bound to a devil.' },
};
/** Whether somebody can train with this game: { ok, why }. data: their sheet for the world, card: their character card. */
export function mayPlayGame(id, data, card) {
    const need = NEEDS[id];
    return !need || need.ok(data, card) ? { ok: true, why: '' } : { ok: false, why: need.why };
}

/** What a game needs to know of its player: the Crest that is traced, the way the body is hardened. */
export const gameOptions = (id, data, card) => (id === 'relic' ? { crest: crestOf(data, card) || 'flame' } : id === 'guard' ? { kin: guardOf(data) } : {});

/* ---- what it is worth ------------------------------------------------------------------------------ */

/**
 * A finished game as ten rounds of a drill: 'perfect', 'good' or 'miss' each, so that grades, rewards and exams count it like
 * every other drill. Three stars make a perfect grade, two a good one, one a fair one; a lost game is a poor one.
 */
export function resultsOf(s) {
    const share = Math.max(0, Math.min(1, (s.good - s.slips * 0.5) / Math.max(1, s.total)));
    const n = stars(s);
    // The share runs evenly through each star, so an exam that asks for 72% can tell a good game from a very good one.
    const between = (a, b, x, y) => x + (y - x) * Math.max(0, Math.min(1, (share - a) / (b - a)));
    const worth = n === 3 ? between(0.85, 1, 0.9, 1) : n === 2 ? between(0.6, 0.85, 0.65, 0.89) : n === 1 ? between(0.3, 0.6, 0.4, 0.64) : between(0, 0.3, 0, 0.35);
    let points = Math.max(0, Math.min(20, n ? Math.ceil(worth * 20 - 1e-9) : Math.floor(worth * 20)));
    if (n === 2) points = Math.min(17, points); if (n === 1) points = Math.min(12, points);
    return Array.from({ length: 10 }, () => { const q = points >= 2 ? 2 : points; points -= q; return ['miss', 'good', 'perfect'][q]; });
}
/** A very good score in each game, for the leaderboards. */
const TOPS = { sword: 1400, kata: 1550, dance: 1550, axe: 1600, brawling: 2300, armor: 650, authority: 2550, reason: 1650, faith: 2900, relic: 930, zanjutsu: 1400, hakuda: 2300, kido: 2200, guard: 1500, healing: 2900, sensing: 600, cero: 950, fullbring: 2000, control: 1250, sense: 600, skin: 1500, shaping: 360, squad: 1070, riding: 1300, training: 1850 };
export const topOfGame = (id) => TOPS[id] || 1500;
